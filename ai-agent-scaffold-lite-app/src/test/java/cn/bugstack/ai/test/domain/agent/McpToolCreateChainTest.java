package cn.bugstack.ai.test.domain.agent;

import cn.bugstack.ai.domain.agent.model.valobj.AiAgentConfigTableVO;
import cn.bugstack.ai.domain.agent.service.armory.matter.mcp.client.AbstractToolMcpCreateService;
import cn.bugstack.ai.domain.agent.service.armory.matter.mcp.client.factory.DefaultMcpClientFactory;
import org.junit.Test;
import org.springframework.ai.tool.ToolCallback;

import java.util.ArrayList;
import java.util.List;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;

public class McpToolCreateChainTest {

    @Test
    public void shouldPassRequestToMatchingHandler() throws Exception {
        List<String> visits = new ArrayList<>();
        ToolCallback[] expected = new ToolCallback[0];

        AbstractToolMcpCreateService localHandler = handler("local", visits, toolMcp -> null != toolMcp.getLocal(), null);
        AbstractToolMcpCreateService sseHandler = handler("sse", visits, toolMcp -> null != toolMcp.getSse(), expected);
        AbstractToolMcpCreateService stdioHandler = handler("stdio", visits, toolMcp -> null != toolMcp.getStdio(), null);

        DefaultMcpClientFactory factory = new DefaultMcpClientFactory(List.of(localHandler, sseHandler, stdioHandler));

        AiAgentConfigTableVO.Module.ChatModel.ToolMcp toolMcp = new AiAgentConfigTableVO.Module.ChatModel.ToolMcp();
        toolMcp.setSse(new AiAgentConfigTableVO.Module.ChatModel.ToolMcp.SSEServerParameters());

        ToolCallback[] actual = factory.buildToolCallback(toolMcp);

        assertArrayEquals(expected, actual);
        assertEquals(List.of("local", "sse"), visits);
    }

    private AbstractToolMcpCreateService handler(String name,
                                                 List<String> visits,
                                                 Matcher matcher,
                                                 ToolCallback[] result) {
        return new AbstractToolMcpCreateService() {
            @Override
            protected boolean supports(AiAgentConfigTableVO.Module.ChatModel.ToolMcp toolMcp) {
                visits.add(name);
                return matcher.matches(toolMcp);
            }

            @Override
            protected ToolCallback[] doBuildToolCallback(AiAgentConfigTableVO.Module.ChatModel.ToolMcp toolMcp) {
                return result;
            }
        };
    }

    @FunctionalInterface
    private interface Matcher {
        boolean matches(AiAgentConfigTableVO.Module.ChatModel.ToolMcp toolMcp);
    }

}
