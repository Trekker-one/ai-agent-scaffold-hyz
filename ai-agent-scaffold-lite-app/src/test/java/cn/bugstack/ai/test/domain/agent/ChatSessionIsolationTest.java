package cn.bugstack.ai.test.domain.agent;

import cn.bugstack.ai.domain.agent.model.valobj.AiAgentRegisterVO;
import cn.bugstack.ai.domain.agent.service.armory.factory.DefaultArmoryFactory;
import cn.bugstack.ai.domain.agent.service.chat.ChatService;
import com.google.adk.agents.BaseAgent;
import com.google.adk.agents.InvocationContext;
import com.google.adk.events.Event;
import com.google.adk.runner.InMemoryRunner;
import com.google.adk.sessions.Session;
import com.google.genai.types.Content;
import com.google.genai.types.Part;
import io.reactivex.rxjava3.core.Flowable;
import org.junit.Before;
import org.junit.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/** 使用真实的 ADK 内存会话与本地确定性 Agent，不启动 Spring 或调用模型 API。 */
public class ChatSessionIsolationTest {

    private ChatService chatService;
    private Map<String, AiAgentRegisterVO> agents;

    @Before
    public void setUp() {
        agents = Map.of("A", registration("A"), "B", registration("B"));
        chatService = new ChatService();
        ReflectionTestUtils.setField(chatService, "defaultArmoryFactory", new DefaultArmoryFactory() {
            @Override
            public AiAgentRegisterVO getAiAgentRegisterVO(String agentId) {
                return agents.get(agentId);
            }
        });
    }

    @Test
    public void shouldCreateIndependentConversationsForSameUserAndAgent() {
        String first = chatService.createSession("A", "admin");
        chatService.handleMessage("A", "admin", first, "第一段对话");

        String second = chatService.createSession("A", "admin");

        assertNotEquals("新建对话必须创建新的会话", first, second);
        assertTrue(session("A", "admin", second).events().isEmpty());
        assertFalse(session("A", "admin", first).events().isEmpty());
    }

    @Test
    public void shouldChatAfterSwitchingAgentsAndResumeOriginalConversation() {
        String sessionA = chatService.createSession("A", "admin");
        assertEquals(List.of("reply-A"), chatService.handleMessage("A", "admin", sessionA, "你好 A"));

        String sessionB = chatService.createSession("B", "admin");
        assertEquals(List.of("reply-B"), chatService.handleMessage("B", "admin", sessionB, "你好 B"));

        assertNotEquals(sessionA, sessionB);
        assertNotNull(session("A", "admin", sessionA));
        assertNotNull(session("B", "admin", sessionB));
        assertNull(session("B", "admin", sessionA));
        assertNull(session("A", "admin", sessionB));
        assertEquals(List.of("reply-A"), chatService.handleMessage("A", "admin", sessionA, "继续 A 的对话"));
        assertEquals(List.of("reply-B"), chatService.handleMessageStream("B", "admin", sessionB, "继续 B 的对话")
                .map(Event::stringifyContent).toList().blockingGet());
    }

    @Test
    public void shouldKeepSessionsScopedToTheirUser() {
        String adminSession = chatService.createSession("A", "admin");
        String otherSession = chatService.createSession("A", "other");

        assertNotEquals(adminSession, otherSession);
        assertNull(session("A", "other", adminSession));
        assertNull(session("A", "admin", otherSession));
        assertEquals(List.of("reply-A"), chatService.handleMessage("A", "other", otherSession, "你好"));
    }

    private Session session(String agentId, String userId, String sessionId) {
        AiAgentRegisterVO registration = agents.get(agentId);
        return registration.getRunner().sessionService()
                .getSession(registration.getAppName(), userId, sessionId, Optional.empty()).blockingGet();
    }

    private AiAgentRegisterVO registration(String agentId) {
        BaseAgent agent = new BaseAgent("agent_" + agentId, "Session regression test", List.of(), List.of(), List.of()) {
            @Override
            protected Flowable<Event> runAsyncImpl(InvocationContext context) {
                return Flowable.just(Event.builder()
                        .author(name())
                        .invocationId(context.invocationId())
                        .content(Content.builder().role("model").parts(Part.fromText("reply-" + agentId)).build())
                        .build());
            }

            @Override
            protected Flowable<Event> runLiveImpl(InvocationContext context) {
                return Flowable.empty();
            }
        };
        String appName = "testApp" + agentId;
        return AiAgentRegisterVO.builder().agentId(agentId).appName(appName)
                .runner(new InMemoryRunner(agent, appName)).build();
    }
}
