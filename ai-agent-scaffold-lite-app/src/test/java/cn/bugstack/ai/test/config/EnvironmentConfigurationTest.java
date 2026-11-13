package cn.bugstack.ai.test.config;

import cn.bugstack.ai.domain.agent.model.valobj.AiAgentConfigTableVO;
import org.junit.Test;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.env.SystemEnvironmentPropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;

import java.io.IOException;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

import static org.junit.Assert.assertEquals;

/** Bind the packaged Agent resources using dummy environment credentials; no API calls. */
public class EnvironmentConfigurationTest {

    @Test
    public void shouldResolveModelAndMcpCredentialsForEveryAgentConfiguration() throws IOException {
        verify("test-agent.yml", "testAgent01", "OPENAI_API_KEY", "BAIDU_SEARCH_API_KEY");
        verify("only-one-agent.yml", "testAgent03", "OPENAI_API_KEY", "BAIDU_SEARCH_API_KEY");
        verify("demo.yml", "demoAgent", "DEMO_OPENAI_API_KEY", "DEMO_BAIDU_SEARCH_API_KEY");
        verify("parallel_research_app.yml", "testAgent02", "RESEARCH_OPENAI_API_KEY",
                "RESEARCH_BAIDU_SEARCH_API_KEY");
    }

    private void verify(String resource, String table, String modelVariable, String searchVariable)
            throws IOException {
        verify(resource, table, modelVariable, searchVariable, null);
    }

    @Test
    public void shouldOverrideBaiduMapTimeoutFromEnvironment() throws IOException {
        verify("test-agent.yml", "testAgent01", "OPENAI_API_KEY", "BAIDU_SEARCH_API_KEY", "60000");
    }

    private void verify(String resource, String table, String modelVariable, String searchVariable,
                        String mapTimeout) throws IOException {
        MockEnvironment environment = new MockEnvironment();
        Map<String, Object> dummyCredentials = new HashMap<>(Map.of(
                modelVariable, "dummy-model-value",
                searchVariable, "dummy-search-value",
                "BAIDU_MAP_API_KEY", "dummy-map-value"));
        if (mapTimeout != null) {
            dummyCredentials.put("BAIDU_MAP_MCP_TIMEOUT_MS", mapTimeout);
        }
        environment.getPropertySources().addFirst(
                new SystemEnvironmentPropertySource("test-environment", dummyCredentials));
        for (PropertySource<?> source : new YamlPropertySourceLoader()
                .load(resource, new ClassPathResource("agent/" + resource))) {
            environment.getPropertySources().addLast(source);
        }

        // Bind credential-bearing sections; demo.yml also contains instructional workflow values.
        String prefix = "ai.agent.config.tables." + table.toLowerCase(Locale.ROOT) + ".module";
        Binder binder = Binder.get(environment);
        var api = binder.bind(prefix + ".ai-api", Bindable.of(AiAgentConfigTableVO.Module.AiApi.class)).get();
        var model = binder.bind(prefix + ".chat-model", Bindable.of(AiAgentConfigTableVO.Module.ChatModel.class)).get();
        assertEquals(resource, "dummy-model-value", api.getApiKey());
        for (var tool : model.getToolMcpList()) {
            if (tool.getSse() == null) {
                continue;
            }
            String expectedEndpoint = "baidu-map".equals(tool.getSse().getName())
                    ? "sse?ak=dummy-map-value" : "sse?api_key=dummy-search-value";
            assertEquals(resource, expectedEndpoint, tool.getSse().getSseEndpoint());
            if ("baidu-map".equals(tool.getSse().getName())) {
                assertEquals(resource, Integer.valueOf(mapTimeout == null ? "30000" : mapTimeout),
                        tool.getSse().getRequestTimeout());
            }
        }
    }
}
