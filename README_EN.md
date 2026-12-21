# AI Agent Scaffold Lite

[简体中文](README.md) | **English**

A lightweight AI Agent learning project built with Java and Spring Boot.

This project explores the design and implementation of an AI Agent scaffold, including configuration-driven Agent assembly, multi-Agent workflows, MCP tools, Skills, session management, and streaming conversations.

> The tutorials and architectural ideas behind this project come from [Xiao Fu Ge's bugstack.cn](https://bugstack.cn/). This repository builds on those tutorials with personal experiments, debugging, and feature extensions. Thanks to Xiao Fu Ge for the learning materials.

## Overview

The project uses a multi-module Maven structure and draws on Domain-Driven Design (DDD) and hexagonal architecture.

Models, prompts, tools, and workflows are defined in YAML. At startup, the application reads the configuration, assembles models, tools, Agents, workflows, and Runners, and registers the resulting Agents in the Spring container.

Current capabilities include:

- Creating and running Agents with Google ADK
- Model integration through Spring AI
- OpenAI and OpenAI-compatible APIs
- YAML-based Agent configuration
- Single-Agent and multi-Agent workflows
- Sequential workflows
- Parallel workflows
- Loop workflows
- Local tools
- SSE MCP tools
- Stdio MCP tools
- Skills directories
- Session management
- Standard and streaming conversations
- A static frontend UI with demo sign-in, Agent switching, and stop-generation controls
- A chain of responsibility for creating MCP tools

## Technology Stack

| Technology | Purpose |
|---|---|
| Java 17 | Application language |
| Spring Boot 3.4.3 | Application framework |
| Spring AI | Model integration and tool calling |
| Google ADK 0.5.0 | Agent creation, workflows, and runtime |
| LangChain4j | Java components for LLM applications |
| MCP | Protocol for integrating external tools |
| Spring AI Agent Utils | Agent tools, including Skills support |
| Maven | Multi-module builds |
| RxJava / Reactor | Asynchronous and streaming processing |
| DDD | Module organization and domain modeling |

## Project Structure

```text
ai-agent-scaffold-lite
├── ai-agent-scaffold-lite-api
│   └── Public interfaces, request DTOs, and response DTOs
│
├── ai-agent-scaffold-lite-app
│   ├── Spring Boot entry point
│   ├── Application configuration
│   ├── Agent YAML configuration
│   └── Tests
│
├── ai-agent-scaffold-lite-domain
│   ├── Agent domain models
│   ├── Agent assembly services
│   ├── Chat services
│   ├── Agent workflow nodes
│   ├── MCP tool creation
│   └── Skills tool creation
│
├── ai-agent-scaffold-lite-trigger
│   └── HTTP endpoints and inbound adapters
│
├── ai-agent-scaffold-lite-infrastructure
│   └── Repository, DAO, Gateway, and infrastructure extensions
│
├── ai-agent-scaffold-lite-types
│   └── Shared constants, exceptions, and response codes
│
└── docs
    ├── dev-ops/nginx/html
    │   └── Frontend UI (HTML / CSS / JavaScript)
    └── prompt
        └── Page requirements and API integration documentation
```

## Agent Assembly Flow

At startup, Agents are assembled through the following steps:

```text
Agent YAML configuration
        ↓
AiAgentAutoConfigProperties
        ↓
AiAgentAutoConfig
        ↓
IArmoryService
        ↓
ArmoryService
        ↓
RootNode
        ↓
AiApiNode
        ↓
ChatModelNode
        ↓
AgentNode
        ↓
AgentWorkflowNode
        ↓
RunnerNode
        ↓
AiAgentRegisterVO
        ↓
Registration in the Spring container
```

When a user sends a message, the application retrieves the Agent Runner from the Spring container using `agentId`, creates or retrieves a session, and runs the Agent workflow.

## Agent Configuration

Agent configuration files are located in:

```text
ai-agent-scaffold-lite-app/src/main/resources/agent
```

Example configuration:

```yaml
ai:
  agent:
    config:
      tables:
        demoAgent:
          app-name: demoAgent
          agent:
            agent-id: 100001
            agent-name: Example Agent
            agent-desc: An example AI Agent
          module:
            ai-api:
              base-url: https://api.openai.com
              api-key: ${OPENAI_API_KEY}
              completions-path: v1/chat/completions
              embeddings-path: v1/embeddings

            chat-model:
              model: gpt-4.1

            agents:
              - name: AssistantAgent
                description: A general-purpose AI assistant
                instruction: |
                  You are a helpful AI assistant.
                  Please answer the user's questions clearly and accurately.

            runner:
              agent-name: AssistantAgent
```

Import the Agent configurations you want to enable in `application-dev.yml`:

```yaml
spring:
  config:
    import:
      - classpath:agent/only-one-agent.yml
```

## Multi-Agent Workflows

The project supports three predefined workflow types.

### Sequential

Sub-Agents run sequentially in the configured order:

```text
Agent A → Agent B → Agent C
```

```yaml
agent-workflows:
  - type: sequential
    name: CodePipelineAgent
    description: A workflow for generating, reviewing, and refactoring code
    sub-agents:
      - CodeWriterAgent
      - CodeReviewerAgent
      - CodeRefactorerAgent
```

### Parallel

Multiple sub-Agents run concurrently:

```text
             ┌→ Agent A
Root Agent ──┼→ Agent B
             └→ Agent C
```

Useful for parallel searches, information gathering, and analysis from multiple perspectives.

### Loop

Sub-Agents run repeatedly up to the configured maximum iteration count:

```text
Agent A → Agent B
   ↑         │
   └─────────┘
```

Useful for iterative processes such as code generation and review, or content generation and validation.

## MCP Tools

The project supports three ways to integrate tools.

### Local Tool

Call Java methods annotated with `@Tool` directly in the current JVM:

```yaml
tool-mcp-list:
  - local:
      name: myToolCallbackProvider
```

### SSE MCP

Connect to a remote MCP server over HTTP and SSE:

```yaml
tool-mcp-list:
  - sse:
      name: remote-search
      base-uri: https://example.com/mcp/
      sse-endpoint: sse
      request-timeout: 5000
```

Useful for search, maps, and remote SaaS tools.

### Stdio MCP

Start a local MCP subprocess and communicate through standard input and output:

```yaml
tool-mcp-list:
  - stdio:
      name: local-filesystem
      request-timeout: 30
      server-parameters:
        command: node
        args:
          - /absolute/path/to/mcp-server.js
        env:
          LOG_LEVEL: INFO
```

Useful for file access, command execution, Git, and local database tools.

## Skills

Skills provide instructions and supporting resources that an Agent can load when needed.

The project's Skills directory is:

```text
ai-agent-scaffold-lite-app/src/main/resources/agent/skills
```

Example configuration:

```yaml
tool-skills-list:
  - type: resource
    path: agent/skills
```

Each Skill can contain:

```text
skill-name
├── SKILL.md
├── reference.md
└── scripts
```

`SKILL.md` describes the Skill's purpose, usage, and steps. The `scripts` directory can contain scripts required to perform the task.

## API Endpoints

The default backend port is:

```text
8091
```

### List Agents

```http
GET /api/v1/query_ai_agent_config_list
```

### Create a Session

```http
POST /api/v1/create_session
Content-Type: application/json
```

Example request:

```json
{
  "agentId": "100003",
  "userId": "test-user"
}
```

### Standard Chat

```http
POST /api/v1/chat
Content-Type: application/json
```

Example request:

```json
{
  "agentId": "100003",
  "userId": "test-user",
  "sessionId": "your-session-id",
  "message": "Hello, please introduce yourself"
}
```

### Streaming Chat

```http
POST /api/v1/chat_stream
Content-Type: application/json
Accept: text/event-stream
```

The request fields are the same as for standard chat. The frontend UI uses this endpoint to display responses incrementally, supports stopping generation, and preserves received text if the stream is interrupted.

## Quick Start

### Prerequisites

- JDK 17 or later
- Maven 3.8+
- IntelliJ IDEA
- Access to a model API
- Python 3, if you use the local static server to preview the frontend UI

### Configure API Keys

Configuration files and Java examples read API keys from environment variables. Keep real values in the Git-ignored local file `.env.local`; the shareable template is [.env.example](.env.example). After cloning, run these commands in the project root:

```bash
test -f .env.local || cp .env.example .env.local
chmod 600 .env.local
```

Fill in the variables you need in `.env.local`. Do not put real values in `.env.example`:

| Usage | Environment variables |
|---|---|
| Default `test-agent.yml` and `only-one-agent.yml` | `OPENAI_API_KEY`, `BAIDU_SEARCH_API_KEY`; `test-agent.yml` also needs `BAIDU_MAP_API_KEY` |
| Optional `demo.yml` | `DEMO_OPENAI_API_KEY`, `DEMO_BAIDU_SEARCH_API_KEY` |
| Optional `parallel_research_app.yml` | `RESEARCH_OPENAI_API_KEY`, `RESEARCH_BAIDU_SEARCH_API_KEY` |
| `ApiTest` | `ITEDUS_TEST_API_KEY` |
| LangChain4j examples and `docs/dev-ops/api/curl.sh` | `LANGCHAIN4J_API_KEY`; the MCP example also needs `LANGCHAIN4J_BAIDU_SEARCH_API_KEY` |

The original examples used different keys, so they have separate variables. Configure only the variables required by the Agents or examples you run. YAML uses placeholders such as `${OPENAI_API_KEY}`; Java examples use `System.getenv()` and report the variable name when it is missing.

**Spring Boot does not automatically load `.env.local`.** Start the backend through [scripts/with-env.sh](scripts/with-env.sh) to export the local assignments as process environment variables before executing the command. File assignments override matching terminal variables. Without a local file, the script uses the existing environment. Set `AI_AGENT_ENV_FILE` to select another trusted local environment file.

When running `Application` or a Java example directly in IntelliJ IDEA, set these variables in the run configuration's **Environment variables** field. Terminal changes do not update an already running IDE. CI and servers can inject variables directly without a local file.

Maven resource filtering is disabled, so credentials are injected at runtime rather than embedded in packaged resources. Do not commit real API keys, tokens, or passwords to GitHub.

### Build the Project

```bash
mvn clean install -DskipTests
```

### Start the Java Backend

Run the application entry point directly:

```text
ai-agent-scaffold-lite-app
└── cn.bugstack.ai.Application
```

After completing the build and install step above, you can also start the application module with Maven:

```bash
./scripts/with-env.sh mvn -pl ai-agent-scaffold-lite-app spring-boot:run
```

The backend listens on port `8091` by default. Open the following endpoint to check the Agent list:

```text
http://127.0.0.1:8091/api/v1/query_ai_agent_config_list
```

### Build and Run the Backend with Docker

Run this command from the **repository root**, which must be the build context:

```bash
docker build -f ai-agent-scaffold-lite-app/Dockerfile -t ai-agent-scaffold-lite:local .
```

The Dockerfile builds the required modules in a Maven + JDK 17 stage, unpacks the application, and copies its classes, resources, and dependencies into a JRE 17 runtime image. No host-side packaging is required. The Skills library requires a filesystem directory; unpacking the resources preserves support for existing `resource`-type skills. The image retains Spring Boot's native launcher and dependency order. BuildKit caches Maven dependencies between builds. The build skips tests and needs no real API keys. The root `.dockerignore` excludes `.env.local`, Git history, logs, and existing `target` directories.

Prepare `.env.local` as described above, then start the container:

```bash
./scripts/with-env.sh docker run -d \
  --name ai-agent-scaffold-lite \
  -p 8091:8091 \
  -e OPENAI_API_KEY \
  -e BAIDU_SEARCH_API_KEY \
  -e BAIDU_MAP_API_KEY \
  ai-agent-scaffold-lite:local
```

The wrapper loads the local environment file, and Docker's `-e VARIABLE_NAME` passes each variable into the container. Keys are injected at runtime. Recreate the container after changing a key; rebuilding the image is unnecessary. For optional Agents, add the corresponding `-e VARIABLE_NAME` arguments from the table above.

The container runs as a non-root user, and Java receives stop signals directly. Set JVM options through the standard `JAVA_TOOL_OPTIONS` variable, for example by adding `-e JAVA_TOOL_OPTIONS="-Xms256m -Xmx1024m"` before the image name. Set the application port with `-e SERVER_PORT=8091`. The default `dev` profile loads two Agents and requires access to their Baidu MCP services during startup.

The Map MCP initialization and request timeout defaults to 30000 milliseconds. If startup reports `Client failed to initialize by explicit API call`, inspect the deepest `Caused by` and the MCP name in the initialization log. For slower Baidu Map connections, set `BAIDU_MAP_MCP_TIMEOUT_MS=60000` in `.env.local` and add `-e BAIDU_MAP_MCP_TIMEOUT_MS` to the `docker run` command above. Recreate the container after changing this variable; changing the YAML default also requires rebuilding the image.

```bash
docker logs -f ai-agent-scaffold-lite
curl http://127.0.0.1:8091/api/v1/query_ai_agent_config_list
docker stop ai-agent-scaffold-lite
docker rm ai-agent-scaffold-lite
```

This image provides the Java backend. Start the frontend UI separately as described in the next section.

### Start the Frontend UI Locally

The frontend code is in [docs/dev-ops/nginx/html](docs/dev-ops/nginx/html). It uses plain HTML, CSS, and JavaScript, so no npm dependencies or frontend build step are required.

Start the Java backend first. Then open another terminal in the **project root** and run:

```bash
python3 -m http.server 8088 --bind 127.0.0.1 --directory docs/dev-ops/nginx/html
```

This command serves the static files using Python's standard-library `http.server`. Keep the terminal running and open:

[http://127.0.0.1:8088/login.html](http://127.0.0.1:8088/login.html)

Demo credentials:

```text
Username: admin
Password: admin
```

Click **一键填入** to fill the demo credentials and sign in. The cookie lasts seven days by default. Uncheck the box to use a browser session cookie. The Java backend does not use this cookie to authenticate requests.

After signing in, select an Agent and send a question. The page creates a session and displays the Agent's response incrementally over SSE. Click **停止生成** (stop generation) to cancel the current request. The conversation list is stored in page memory and is cleared when you refresh the page.

The frontend and backend use separate ports:

| Service | Default Address | Purpose |
|---|---|---|
| Frontend static server | `http://127.0.0.1:8088` | Serves the login page, chat page, and static assets |
| Java backend | `http://127.0.0.1:8091` | Provides Agent, session, and chat APIs |

Press `Ctrl+C` in the frontend server terminal to stop the static server. Stop the Java backend separately.

### Preview on a Phone

Connect both devices to the same trusted network. Java can stay on `127.0.0.1:8091`. On a Mac with Wi-Fi on `en0`, run the following command from the project root with Python 3.9 or later.

```bash
python3 docs/dev-ops/nginx/preview.py --bind "$(ipconfig getifaddr en0)"
```

Open the full link printed in the terminal on the phone. The preview serves the UI and proxies the three chat endpoints. It expires after two hours by default. Press `Ctrl+C` to stop it early. Keep the link private. It uses plain HTTP and anyone with the link and network access can invoke the model.

### Configure the Frontend's Backend Address

Edit [js/config.js](docs/dev-ops/nginx/html/js/config.js):

```javascript
window.APP_CONFIG = {
  API_BASE: ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) ? "http://127.0.0.1:8091" : ".",
  REQUEST_TIMEOUT_MS: 180000,
};
```

- `API_BASE` defaults to the Java root URL on loopback hosts. Other hosts use `.` for a proxy relative to the page directory. Omit `/api/v1` when setting a custom URL.
- `REQUEST_TIMEOUT_MS`: the timeout in milliseconds for session creation and streaming answers. Agent list requests use a separate 15-second timeout.
- If the backend runs on another machine, use a backend address **reachable from the browser**. `127.0.0.1` refers to the machine running the browser.
- Hard-refresh the page after changing the configuration or frontend files. Recompile and restart the backend after changing Java code.

### Serve the Frontend with Nginx (Optional)

With Docker and Docker Compose installed, run the existing Nginx configuration from the project root:

```bash
docker compose -f docs/dev-ops/docker-compose-app.yml up -d nginx
```

Then open [http://127.0.0.1/login.html](http://127.0.0.1/login.html). The container mounts `docs/dev-ops/nginx/html` as the website root and uses local port `80` by default. Start the Java backend separately.

### Frontend Troubleshooting

| Issue | What to Check |
|---|---|
| Cannot connect or load the Agent list | Confirm that the Java backend is running. Check `API_BASE`, the backend port, and connectivity from the browser to the backend. |
| No Agents are available | Check the enabled Agent YAML configurations and backend startup logs. |
| The server did not return a streaming response | Confirm that the backend has been updated, recompiled, and restarted, then hard-refresh the frontend page. |
| Port 8088 is already in use | Replace `8088` in the static server command with an available port and open the page on that port. |

For request formats, SSE events, proxy configuration, and regression check commands, see the [frontend API integration guide (Chinese)](docs/prompt/nginx-html-api-integration.md).

## Learning Goals

This project is intended to help you understand:

- The building blocks of an AI Agent
- The relationships between Agents, Models, Tools, Sessions, and Runners
- Google ADK usage
- Spring AI models and tool calling
- Multi-Agent workflows
- MCP clients and servers
- The differences between Local, SSE, and Stdio tools
- Skills
- Configuration-driven Agent assembly
- The chain of responsibility, factory, and strategy design patterns
- DDD layers and hexagonal architecture

## About This Project

This is a personal learning and experimentation project. It is not an official project and should not be used in production without validation.

The tutorials and core architectural ideas come from:

- [Xiao Fu Ge's bugstack.cn](https://bugstack.cn/)
- [Xiao Fu Ge on GitHub](https://github.com/fuzhengwei)

Building on those tutorials, this repository records personal learning, code exploration, troubleshooting, and feature extensions.

## Security

Before committing or publishing the repository, check for and remove sensitive information such as:

- OpenAI API keys
- Baidu MCP API keys
- Database credentials
- JWT secrets
- Local file paths
- MCP server credentials

If a secret has been committed to Git history, deleting it from the current files is not enough. Revoke it and generate a replacement through the provider immediately.

## License

This project is intended for personal learning and technical exchange.

Referenced source code, frameworks, and third-party dependencies remain subject to their respective open-source licenses. When using or distributing this project, retain the original author credits, tutorial attribution, and relevant license notices.
