package cn.bugstack.ai.domain.agent.service.chat;

import com.google.adk.agents.BaseAgent;
import com.google.adk.agents.SequentialAgent;
import com.google.adk.agents.LoopAgent;
import com.google.adk.events.Event;
import com.google.genai.types.Part;

import java.util.List;

/** 选择明确的输出节点，只提取用户可见正文。 */
public final class ChatStreamSupport {
    private ChatStreamSupport() { }

    public static String outputAgent(BaseAgent root, String configuredName) {
        if (configuredName != null && !configuredName.isBlank()) {
            BaseAgent output = root.findAgent(configuredName);
            if (output == null || !output.subAgents().isEmpty()) {
                throw new IllegalArgumentException("runner.output-agent-name 必须指向工作流中的具体回答节点");
            }
            for (BaseAgent parent = output.parentAgent(); parent != null; parent = parent.parentAgent()) {
                if (parent instanceof LoopAgent) {
                    throw new IllegalArgumentException("循环节点会重复输出，请在循环结束后添加独立的最终回答节点");
                }
            }
            return configuredName;
        }
        BaseAgent output = root;
        while (output instanceof SequentialAgent && !output.subAgents().isEmpty()) {
            List<? extends BaseAgent> children = output.subAgents();
            output = children.get(children.size() - 1);
        }
        if (!output.subAgents().isEmpty()) {
            throw new IllegalArgumentException("该工作流需要通过 runner.output-agent-name 指定最终回答节点");
        }
        return output.name();
    }

    public static String text(Event event) {
        if (event.content().isEmpty()) return "";
        StringBuilder text = new StringBuilder();
        for (Part part : event.content().get().parts().orElse(List.of())) {
            if (!part.thought().orElse(false) && part.functionCall().isEmpty() && part.functionResponse().isEmpty()) {
                part.text().ifPresent(text::append);
            }
        }
        return text.toString();
    }
}
