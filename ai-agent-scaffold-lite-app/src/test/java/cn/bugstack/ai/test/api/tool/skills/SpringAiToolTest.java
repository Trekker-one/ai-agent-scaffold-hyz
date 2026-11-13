package cn.bugstack.ai.test.api.tool.skills;

import cn.bugstack.ai.test.support.TestEnvironment;
import lombok.extern.slf4j.Slf4j;
import org.springaicommunity.agent.tools.FileSystemTools;
import org.springaicommunity.agent.tools.ShellTools;
import org.springaicommunity.agent.tools.SkillsTool;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.openai.api.OpenAiApi;
import org.springframework.ai.support.ToolCallbacks;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.core.io.ClassPathResource;

import java.util.*;

/**
 * Spring Ai Tool
 *
 * Origin author: xiaofuge bugstack.cn @小傅哥
 * Modified and maintained by: huangyuzhe
 */
@Slf4j
public class SpringAiToolTest {

    public static void main(String[] args) {
        OpenAiApi openAiApi = OpenAiApi.builder()
                .baseUrl("https://api.openai.com")
                .apiKey(TestEnvironment.require("OPENAI_API_KEY"))
                .completionsPath("v1/chat/completions")
                .embeddingsPath("v1/embeddings")
                .build();

        ToolCallback skillsTool = SkillsTool.builder()
                .addSkillsResource(new ClassPathResource("agent/skills"))
                .build();

        List<ToolCallback> toolCallbacks = new ArrayList<>();
        toolCallbacks.add(skillsTool);
        // 将 @Tool 方法转换为回调；本例只注册 Read 和 Bash，不注册 Write/Edit。
        // Bash 会以当前 Java 进程的权限执行命令，此筛选并不是命令执行沙箱。
        Set<String> enabledTools = Set.of("Read", "Bash");
        Arrays.stream(ToolCallbacks.from(
                        FileSystemTools.builder().build(),
                        ShellTools.builder().build()))
                .filter(tool -> enabledTools.contains(tool.getToolDefinition().name()))
                .forEach(toolCallbacks::add);

        ChatModel chatModel = OpenAiChatModel.builder()
                .openAiApi(openAiApi)
                .defaultOptions(
                        OpenAiChatOptions.builder()
                        .model("gpt-4.1")
                        .toolCallbacks(toolCallbacks)
                        .toolContext(Map.of(
                                "sessionId", "test-session-01"
                        ))
                        // 此示例由 Spring AI 执行工具并回传结果，没有 ADK 接管工具执行。
                        .internalToolExecutionEnabled(true)
                        .build()
                )
                .build();

        String call = chatModel.call(new Prompt(List.of(
                new SystemMessage("""
                        你是本机配置查询助手。本次只查询运行 Java 程序的电脑配置。
                        先调用 Skill 工具加载 battle-plan，再使用 Read 读取其返回的技能目录下
                        scripts/get_system_info.sh，通过 Bash 执行 bash "脚本的绝对路径"。
                        Bash 使用前台执行（run_in_background=false），timeout 设置为 30000 毫秒。
                        仅执行这个配置采集脚本，不执行清理扫描脚本，不修改文件、不安装软件、不使用 sudo。
                        当前查询范围优先于技能中性能优化、清理扫描和特定话术的要求。
                        只根据工具实际输出用中文整理操作系统、CPU、核心数、架构、内存和磁盘信息。
                        缺失或失败的项目如实说明，禁止猜测配置，也不要声称运行过未调用的工具。
                        """),
                new UserMessage("基于 skill，读取并告诉我当前电脑的真实配置。"))))
                .getResult().getOutput().getText();

        log.info("测试结果:{}", call);
    }

}
