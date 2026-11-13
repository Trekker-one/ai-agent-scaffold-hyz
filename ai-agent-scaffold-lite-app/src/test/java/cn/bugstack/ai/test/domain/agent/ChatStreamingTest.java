package cn.bugstack.ai.test.domain.agent;

import cn.bugstack.ai.domain.agent.model.valobj.AiAgentRegisterVO;
import cn.bugstack.ai.domain.agent.service.armory.factory.DefaultArmoryFactory;
import cn.bugstack.ai.domain.agent.service.armory.matter.patch.MySpringAI;
import cn.bugstack.ai.domain.agent.service.chat.ChatService;
import cn.bugstack.ai.domain.agent.service.chat.ChatStreamSupport;
import cn.bugstack.ai.trigger.http.AgentServiceController;
import com.google.adk.agents.LlmAgent;
import com.google.adk.agents.ParallelAgent;
import com.google.adk.agents.LoopAgent;
import com.google.adk.agents.SequentialAgent;
import com.google.adk.events.Event;
import com.google.adk.models.LlmRequest;
import com.google.adk.models.LlmResponse;
import com.google.adk.runner.InMemoryRunner;
import com.google.genai.types.Content;
import com.google.genai.types.Part;
import io.reactivex.rxjava3.core.Flowable;
import io.reactivex.rxjava3.processors.PublishProcessor;
import io.reactivex.rxjava3.subscribers.TestSubscriber;
import org.junit.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.model.StreamingChatModel;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockAsyncContext;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import reactor.core.publisher.Flux;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.awaitility.Awaitility.await;
import static org.junit.Assert.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;

/** 真正的 ADK/Spring AI 适配器及 MVC SSE 测试，不依赖外部模型或数据库。 */
public class ChatStreamingTest {
    @Test
    public void shouldEmitDeltasBeforeCompletionAndCancelModelSubscription() {
        AtomicBoolean cancelled = new AtomicBoolean();
        MySpringAI model = model(Flux.concat(Flux.just(chunk("你好。")), Flux.never())
                .doOnCancel(() -> cancelled.set(true)));
        TestSubscriber<LlmResponse> subscriber = model.generateContent(llmRequest(), true).test();
        subscriber.assertValueCount(1).assertNotComplete();
        assertTrue(subscriber.values().get(0).partial().orElse(false));
        assertFalse(subscriber.values().get(0).turnComplete().orElse(true));
        subscriber.cancel();
        assertTrue(cancelled.get());
    }

    @Test
    public void shouldAggregatePunctuationAndNewlinesIntoOneFinalSnapshot() {
        List<LlmResponse> responses = model(Flux.just(chunk("你好。"), chunk("\n世界！")))
                .generateContent(llmRequest(), true).toList().blockingGet();
        assertEquals(3, responses.size());
        assertTrue(responses.get(0).partial().orElse(false));
        assertTrue(responses.get(1).partial().orElse(false));
        assertFalse(responses.get(2).partial().orElse(true));
        assertEquals("你好。\n世界！", responses.get(2).content().get().parts().get().get(0).text().get());
    }

    @Test
    public void shouldEmitToolCallOnlyAsCompleteResponse() {
        AssistantMessage message = new AssistantMessage("", Map.of(), List.of(
                new AssistantMessage.ToolCall("tool-1", "function", "lookup", "{\"query\":\"test\"}")));
        List<LlmResponse> responses = model(Flux.just(new ChatResponse(List.of(new Generation(message)))))
                .generateContent(llmRequest(), true).toList().blockingGet();
        assertEquals(1, responses.size());
        assertFalse(responses.get(0).partial().orElse(true));
        assertEquals("lookup", responses.get(0).content().get().parts().get().get(0).functionCall().get().name().get());
    }

    @Test
    public void shouldStreamOnlyLastPipelineAgentAndKeepCompleteOutputInSession() {
        LlmAgent writer = agent("writer", "草稿");
        LlmAgent reviewer = agent("reviewer", "审查");
        LlmAgent answer = LlmAgent.builder().name("answer").outputKey("final_answer")
                .model(model(Flux.just(chunk("最终。"), chunk("\n回答")))).build();
        InMemoryRunner runner = new InMemoryRunner(SequentialAgent.builder().name("pipeline")
                .subAgents(writer, reviewer, answer).build(), "streamTest");
        ChatService service = service(runner);
        String sessionId = service.createSession("test", "admin");
        List<Event> events = service.handleMessageStream("test", "admin", sessionId, "测试")
                .toList().blockingGet();
        assertEquals(3, events.size());
        assertTrue(events.stream().allMatch(event -> "answer".equals(event.author())));
        assertEquals(List.of("最终。", "\n回答", "最终。\n回答"), events.stream().map(ChatStreamSupport::text).toList());
        assertEquals("最终。\n回答", runner.sessionService().getSession("streamTest", "admin", sessionId, Optional.empty())
                .blockingGet().state().get("final_answer"));
    }

    @Test
    public void shouldRequireExplicitOutputForParallelWorkflow() {
        ParallelAgent parallel = ParallelAgent.builder().name("parallel").subAgents(agent("one", "1"), agent("two", "2")).build();
        assertThrows(IllegalArgumentException.class, () -> ChatStreamSupport.outputAgent(parallel, null));
        assertEquals("two", ChatStreamSupport.outputAgent(parallel, "two"));
        assertThrows(IllegalArgumentException.class, () -> ChatStreamSupport.outputAgent(parallel, "missing"));
        LoopAgent loop = LoopAgent.builder().name("loop").subAgents(agent("repeated", "结果")).maxIterations(2).build();
        assertThrows(IllegalArgumentException.class, () -> ChatStreamSupport.outputAgent(loop, "repeated"));
    }

    @Test
    public void shouldExcludeThoughtText() {
        Event event = Event.builder().author("answer").content(Content.builder().role("model")
                .parts(Part.builder().text("内部思考").thought(true).build(), Part.fromText("用户正文")).build()).build();
        assertEquals("用户正文", ChatStreamSupport.text(event));
    }

    @Test
    public void shouldSendDeltaOverHttpBeforeWorkflowCompletes() throws Exception {
        PublishProcessor<Event> source = PublishProcessor.create();
        MockMvc mvc = mvc(source);
        MvcResult result = start(mvc);
        await().atMost(Duration.ofSeconds(3)).until(source::hasSubscribers);
        source.onNext(event("你好。", true));
        await().atMost(Duration.ofSeconds(3)).until(() -> body(result).contains("event:delta"));
        assertTrue(result.getRequest().isAsyncStarted());
        assertFalse(body(result).contains("event:done"));
        source.onNext(event("\n世界", true));
        source.onNext(event("你好。\n世界", false));
        source.onComplete();
        result.getAsyncResult(3000);
        MvcResult completed = mvc.perform(asyncDispatch(result)).andReturn();
        assertEquals(200, completed.getResponse().getStatus());
        assertTrue(completed.getResponse().getContentType().startsWith("text/event-stream"));
        assertEquals("no", completed.getResponse().getHeader("X-Accel-Buffering"));
        assertEquals(2, occurrences(body(completed), "event:delta"));
        assertEquals(1, occurrences(body(completed), "event:snapshot"));
        assertEquals(1, occurrences(body(completed), "event:done"));
        assertTrue(body(completed).contains("你好。\\n世界"));
    }

    @Test
    public void shouldSendStructuredErrorAfterPartialAnswer() throws Exception {
        MockMvc mvc = mvc(Flowable.concat(Flowable.just(event("部分回答", true)), Flowable.error(new IllegalStateException("测试中断"))));
        MvcResult result = start(mvc);
        result.getAsyncResult(3000);
        String text = body(mvc.perform(asyncDispatch(result)).andReturn());
        assertTrue(text.contains("部分回答"));
        assertTrue(text.contains("event:error"));
        assertFalse(text.contains("event:done"));
    }

    @Test
    public void shouldRejectEmptyAnswerInsteadOfSendingDone() throws Exception {
        MockMvc mvc = mvc(Flowable.empty());
        MvcResult result = start(mvc);
        result.getAsyncResult(3000);
        String text = body(mvc.perform(asyncDispatch(result)).andReturn());
        assertTrue(text.contains("event:error"));
        assertTrue(text.contains("没有返回回答"));
        assertFalse(text.contains("event:done"));
    }

    @Test
    public void shouldCancelUpstreamWhenClientCompletesConnection() throws Exception {
        AtomicBoolean cancelled = new AtomicBoolean();
        PublishProcessor<Event> source = PublishProcessor.create();
        MvcResult result = start(mvc(source.doOnCancel(() -> cancelled.set(true))));
        await().atMost(Duration.ofSeconds(3)).until(source::hasSubscribers);
        ((MockAsyncContext) result.getRequest().getAsyncContext()).complete();
        await().atMost(Duration.ofSeconds(3)).until(cancelled::get);
    }

    private static MySpringAI model(Flux<ChatResponse> chunks) {
        return new MySpringAI((StreamingChatModel) prompt -> chunks, "test-model");
    }
    private static ChatResponse chunk(String text) { return new ChatResponse(List.of(new Generation(new AssistantMessage(text)))); }
    private static LlmAgent agent(String name, String text) {
        return LlmAgent.builder().name(name).model(model(Flux.just(chunk(text)))).build();
    }
    private static LlmRequest llmRequest() {
        return LlmRequest.builder().contents(List.of(Content.builder().role("user").parts(Part.fromText("你好")).build())).build();
    }
    private static ChatService service(InMemoryRunner runner) {
        ChatService service = new ChatService();
        ReflectionTestUtils.setField(service, "defaultArmoryFactory", new DefaultArmoryFactory() {
            @Override public AiAgentRegisterVO getAiAgentRegisterVO(String id) {
                return AiAgentRegisterVO.builder().agentId(id).appName("streamTest").runner(runner).build();
            }
        });
        return service;
    }
    private static Event event(String text, boolean partial) {
        return Event.builder().author("answer").partial(partial).content(Content.fromParts(Part.fromText(text))).build();
    }
    private static MockMvc mvc(Flowable<Event> source) {
        AgentServiceController controller = new AgentServiceController();
        ReflectionTestUtils.setField(controller, "chatService", new ChatService() {
            @Override public Flowable<Event> handleMessageStream(String agentId, String userId, String sessionId, String message) { return source; }
        });
        return MockMvcBuilders.standaloneSetup(controller).build();
    }
    private static MvcResult start(MockMvc mvc) throws Exception {
        return mvc.perform(post("/api/v1/chat_stream").contentType(MediaType.APPLICATION_JSON).accept(MediaType.TEXT_EVENT_STREAM)
                .content("{\"agentId\":\"test\",\"userId\":\"admin\",\"sessionId\":\"session\",\"message\":\"你好\"}"))
                .andExpect(request().asyncStarted()).andReturn();
    }
    private static String body(MvcResult result) { return new String(result.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8); }
    private static int occurrences(String text, String word) { return (text.length() - text.replace(word, "").length()) / word.length(); }
}
