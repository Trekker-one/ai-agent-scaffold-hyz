package cn.bugstack.ai.trigger.http;

import cn.bugstack.ai.domain.agent.service.chat.ChatStreamSupport;
import com.google.adk.events.Event;
import io.reactivex.rxjava3.core.Flowable;
import io.reactivex.rxjava3.disposables.CompositeDisposable;
import io.reactivex.rxjava3.schedulers.Schedulers;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/** SSE 生命周期、正文增量与完整快照。所有正文事件按顺序在 IO 调度器上处理。 */
@Slf4j
public class ChatSseEmitter extends SseEmitter {
    private final CompositeDisposable subscriptions = new CompositeDisposable();
    private final AtomicBoolean closed = new AtomicBoolean();
    private final StringBuilder content = new StringBuilder();
    private boolean snapshotSeen;

    public ChatSseEmitter() {
        super(180000L);
        onCompletion(this::cancel);
        onError(error -> cancel());
        onTimeout(() -> fail(new IllegalStateException("回答超时，请重新发送。")));
    }

    @Override
    protected void extendResponse(ServerHttpResponse response) {
        super.extendResponse(response);
        response.getHeaders().setCacheControl("no-cache, no-transform");
        response.getHeaders().set("X-Accel-Buffering", "no");
    }

    public void start(Flowable<Event> source) {
        try {
            frame("status", Map.of("message", "智能体正在处理，稍后开始生成回答…"));
        } catch (IOException error) {
            cancel(); completeWithError(error); return;
        }
        subscriptions.add(Flowable.interval(10, 10, TimeUnit.SECONDS)
                .subscribe(tick -> {
                    if (!closed.get()) send(SseEmitter.event().comment("keep-alive"));
                }, error -> { cancel(); completeWithError(error); }));
        subscriptions.add(source.subscribeOn(Schedulers.io()).observeOn(Schedulers.io(), false, 32)
                .subscribe(this::accept, this::fail, this::finish));
    }

    private synchronized void accept(Event event) throws IOException {
        if (closed.get()) return;
        if (event.errorCode().isPresent() || event.errorMessage().filter(text -> !text.isBlank()).isPresent()
                || event.interrupted().orElse(false)) {
            throw new IllegalStateException("模型执行失败，请稍后重试。");
        }
        if (!event.functionCalls().isEmpty() || !event.functionResponses().isEmpty()) {
            content.setLength(0);
            snapshotSeen = false;
            frame("snapshot", Map.of("content", ""));
            frame("status", Map.of("message", "智能体正在使用工具…"));
            return;
        }
        String text = ChatStreamSupport.text(event);
        if (text.isEmpty()) return;
        if (event.partial().orElse(false)) {
            if (snapshotSeen) {
                content.setLength(0);
                frame("snapshot", Map.of("content", ""));
                snapshotSeen = false;
            }
            content.append(text);
            frame("delta", Map.of("text", text));
        } else {
            // 完整聚合事件覆盖正文，不能当成增量再次追加。
            content.setLength(0);
            content.append(text);
            snapshotSeen = true;
            frame("snapshot", Map.of("content", text));
        }
    }

    private synchronized void finish() {
        if (closed.get()) return;
        if (content.toString().isBlank()) {
            fail(new IllegalStateException("智能体没有返回回答，请重新发送。")); return;
        }
        try {
            frame("done", Map.of("content", content.toString()));
            cancel(); complete();
        } catch (IOException | IllegalStateException error) { cancel(); completeWithError(error); }
    }

    private synchronized void fail(Throwable error) {
        if (closed.get()) return;
        log.warn("流式回答结束：{}", error.toString());
        try {
            String message = error instanceof IllegalArgumentException || error instanceof IllegalStateException
                    ? error.getMessage() : "生成回答失败，请稍后重试。";
            frame("error", Map.of("message", message == null ? "生成回答失败，请稍后重试。" : message));
        } catch (IOException | IllegalStateException ignored) {
            // 客户端可能已断开，取消上游即可。
        } finally { cancel(); complete(); }
    }

    private void frame(String event, Map<String, String> data) throws IOException {
        if (!closed.get()) send(SseEmitter.event().name(event).data(data, MediaType.APPLICATION_JSON));
    }

    private void cancel() {
        closed.set(true);
        subscriptions.dispose();
    }
}
