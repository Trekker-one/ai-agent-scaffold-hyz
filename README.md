# AI Agent Scaffold Lite

**简体中文** | [English](README_EN.md)

一个基于 Java 与 Spring Boot 搭建的轻量级 AI Agent 学习项目。

本项目主要用于学习和实践 AI Agent 脚手架的设计与实现，包括 Agent 配置化装配、多 Agent 工作流、MCP 工具接入、Skills 技能扩展、会话管理以及流式对话等内容。

> 本项目的教程与设计思路来源于 [小傅哥 bugstack 虫洞栈](https://bugstack.cn/)，在学习教程的基础上进行了个人实践、代码调试和功能扩展。感谢小傅哥提供的优质技术教程。

## 项目介绍

项目采用 Maven 多模块结构，并参考 DDD 分层和六边形架构思想组织代码。

Agent 的模型、提示词、工具和工作流可以通过 YAML 配置文件定义。应用启动后，会读取 Agent 配置，依次完成模型、工具、Agent、工作流和 Runner 的装配，并将最终生成的 Agent 注册到 Spring 容器中。

项目目前支持：

- 基于 Google ADK 创建和运行 Agent
- 接入 Spring AI 模型能力
- OpenAI 及 OpenAI 兼容接口
- YAML 配置化定义 Agent
- 单 Agent 与多 Agent 工作流
- Sequential 串行工作流
- Parallel 并行工作流
- Loop 循环工作流
- Local 本地工具
- SSE MCP 工具
- Stdio MCP 工具
- Skills 技能目录
- Session 会话管理
- 普通对话与流式对话
- 静态前台 UI、演示登录、智能体切换与停止生成
- MCP Tool 创建责任链

## 技术栈

| 技术 | 说明 |
|---|---|
| Java 17 | 项目开发语言 |
| Spring Boot 3.4.3 | 应用基础框架 |
| Spring AI | 大模型与工具调用 |
| Google ADK 0.5.0 | Agent 创建、工作流和运行时 |
| LangChain4j | Java 大模型应用开发组件 |
| MCP | 外部工具接入协议 |
| Spring AI Agent Utils | Skills 等 Agent 工具能力 |
| Maven | 多模块项目构建 |
| RxJava / Reactor | 异步及流式处理 |
| DDD | 项目模块和领域代码组织思想 |

## 项目结构

```text
ai-agent-scaffold-lite
├── ai-agent-scaffold-lite-api
│   └── 对外接口、请求 DTO 和响应 DTO
│
├── ai-agent-scaffold-lite-app
│   ├── Spring Boot 启动入口
│   ├── 应用配置
│   ├── Agent YAML 配置
│   └── 测试代码
│
├── ai-agent-scaffold-lite-domain
│   ├── Agent 领域模型
│   ├── Agent 装配服务
│   ├── Chat 对话服务
│   ├── Agent 工作流节点
│   ├── MCP 工具创建
│   └── Skills 工具创建
│
├── ai-agent-scaffold-lite-trigger
│   └── HTTP 接口与入站适配器
│
├── ai-agent-scaffold-lite-infrastructure
│   └── Repository、DAO、Gateway 等基础设施扩展
│
├── ai-agent-scaffold-lite-types
│   └── 公共常量、异常和响应码
│
└── docs
    ├── dev-ops/nginx/html
    │   └── 前台 UI（HTML / CSS / JavaScript）
    └── prompt
        └── 页面需求与 API 对接说明
```

## 核心流程

项目启动后，主要按照以下流程装配 Agent：

```text
Agent YAML 配置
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
注册到 Spring 容器
```

当用户发送消息时，系统根据 `agentId` 从 Spring 容器中获取对应的 Agent Runner，创建或查找 Session，然后执行 Agent 工作流。

## Agent 配置

Agent 配置位于：

```text
ai-agent-scaffold-lite-app/src/main/resources/agent
```

示例配置：

```yaml
ai:
  agent:
    config:
      tables:
        demoAgent:
          app-name: demoAgent
          agent:
            agent-id: 100001
            agent-name: 示例智能体
            agent-desc: 用于演示的 AI Agent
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
                description: 一个通用 AI 助手
                instruction: |
                  You are a helpful AI assistant.
                  Please answer the user's questions clearly and accurately.

            runner:
              agent-name: AssistantAgent
```

在 `application-dev.yml` 中导入需要启用的 Agent 配置：

```yaml
spring:
  config:
    import:
      - classpath:agent/only-one-agent.yml
```

## 多 Agent 工作流

项目支持三种预构建工作流。

### Sequential

子 Agent 按照配置顺序串行执行：

```text
Agent A → Agent B → Agent C
```

```yaml
agent-workflows:
  - type: sequential
    name: CodePipelineAgent
    description: 代码生成、审查和重构工作流
    sub-agents:
      - CodeWriterAgent
      - CodeReviewerAgent
      - CodeRefactorerAgent
```

### Parallel

多个子 Agent 并行执行：

```text
             ┌→ Agent A
Root Agent ──┼→ Agent B
             └→ Agent C
```

适合并行搜索、资料收集和多角度分析。

### Loop

按照最大循环次数重复执行子 Agent：

```text
Agent A → Agent B
   ↑         │
   └─────────┘
```

适合代码生成与审查、内容生成与校验等迭代场景。

## MCP 工具

项目支持三种工具接入方式。

### Local Tool

在当前 JVM 中直接调用带有 `@Tool` 注解的 Java 方法：

```yaml
tool-mcp-list:
  - local:
      name: myToolCallbackProvider
```

### SSE MCP

通过 HTTP 和 SSE 连接远程 MCP Server：

```yaml
tool-mcp-list:
  - sse:
      name: remote-search
      base-uri: https://example.com/mcp/
      sse-endpoint: sse
      request-timeout: 5000
```

适合搜索、地图和远程 SaaS 工具。

### Stdio MCP

启动本地 MCP 子进程，通过标准输入输出通信：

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

适合文件读取、命令执行、Git 和本地数据库等工具。

## Skills

Skills 配置用于为 Agent 提供可按需加载的技能说明和配套资源。

项目中的 Skills 目录：

```text
ai-agent-scaffold-lite-app/src/main/resources/agent/skills
```

配置示例：

```yaml
tool-skills-list:
  - type: resource
    path: agent/skills
```

每个 Skill 可以包含：

```text
skill-name
├── SKILL.md
├── reference.md
└── scripts
```

其中 `SKILL.md` 用于描述技能用途、使用方法和操作步骤，`scripts` 可以存放技能执行所需的脚本。

## 接口说明

默认服务端口：

```text
8091
```

### 查询 Agent 列表

```http
GET /api/v1/query_ai_agent_config_list
```

### 创建会话

```http
POST /api/v1/create_session
Content-Type: application/json
```

请求示例：

```json
{
  "agentId": "100003",
  "userId": "test-user"
}
```

### 普通对话

```http
POST /api/v1/chat
Content-Type: application/json
```

请求示例：

```json
{
  "agentId": "100003",
  "userId": "test-user",
  "sessionId": "your-session-id",
  "message": "你好，请介绍一下你自己"
}
```

### 流式对话

```http
POST /api/v1/chat_stream
Content-Type: application/json
Accept: text/event-stream
```

请求字段与普通对话相同。前台 UI 使用此接口逐段显示回答，支持停止生成，并在中断时保留已收到的正文。

## 快速开始

### 环境要求

- JDK 17 或更高版本
- Maven 3.8+
- IntelliJ IDEA
- 可用的大模型 API
- Python 3（使用本地静态服务器预览前台 UI 时需要）

### 配置 API Key

配置文件和 Java 示例均从环境变量读取 API Key。真实值只保存在本地的 `.env.local` 中，该文件已被 Git 忽略；可提交的模板是 [.env.example](.env.example)。首次克隆项目时，在项目根目录执行：

```bash
test -f .env.local || cp .env.example .env.local
chmod 600 .env.local
```

在 `.env.local` 中填写所需变量的值，不要把真实值填写到 `.env.example`：

| 使用位置 | 环境变量 |
|---|---|
| 默认启用的 `test-agent.yml`、`only-one-agent.yml` | `OPENAI_API_KEY`、`BAIDU_SEARCH_API_KEY`；`test-agent.yml` 还需要 `BAIDU_MAP_API_KEY` |
| 可选的 `demo.yml` | `DEMO_OPENAI_API_KEY`、`DEMO_BAIDU_SEARCH_API_KEY` |
| 可选的 `parallel_research_app.yml` | `RESEARCH_OPENAI_API_KEY`、`RESEARCH_BAIDU_SEARCH_API_KEY` |
| `ApiTest` | `ITEDUS_TEST_API_KEY` |
| LangChain4j 示例及 `docs/dev-ops/api/curl.sh` | `LANGCHAIN4J_API_KEY`；MCP 示例还需要 `LANGCHAIN4J_BAIDU_SEARCH_API_KEY` |

原示例使用了不同的 Key，因此分别保留变量；仅需配置实际运行的 Agent 或示例所需的变量。YAML 使用 `${OPENAI_API_KEY}` 等占位符，Java 示例使用 `System.getenv()` 读取变量，缺失时提示变量名。

**Spring Boot 不会自动加载 `.env.local`。** 使用 [scripts/with-env.sh](scripts/with-env.sh) 启动后端时，脚本会先将本地文件导出为进程环境变量，再执行命令。文件中的同名变量会覆盖当前终端变量；没有本地文件时直接使用已有环境变量。可通过 `AI_AGENT_ENV_FILE` 指定其他受信任的本地环境文件。

在 IntelliJ IDEA 中直接运行 `Application` 或 Java 示例时，需要在运行配置的 **Environment variables** 中设置相同变量；已有终端中的变量不会自动更新到已打开的 IDE。CI/服务器可以直接注入环境变量，无需提供本地文件。

资源文件在构建时不做 Maven 变量替换，API Key 仅在运行时注入，不写入打包资源。请勿把真实 API Key、Token 或密码提交到 GitHub。

### 构建项目

```bash
mvn clean install -DskipTests
```

### 启动 Java 后端

可以直接运行：

```text
ai-agent-scaffold-lite-app
└── cn.bugstack.ai.Application
```

完成上面的构建安装后，也可以使用 Maven 单独启动应用模块：

```bash
./scripts/with-env.sh mvn -pl ai-agent-scaffold-lite-app spring-boot:run
```

后端默认监听 `8091` 端口。可以访问下面的接口检查智能体列表：

```text
http://127.0.0.1:8091/api/v1/query_ai_agent_config_list
```

### 使用 Docker 构建和启动后端

在**项目根目录**执行（构建上下文必须是根目录）：

```bash
docker build -f ai-agent-scaffold-lite-app/Dockerfile -t ai-agent-scaffold-lite:local .
```

Dockerfile 会先在 Maven + JDK 17 阶段构建所需模块，将应用包展开后，把 classes、资源和依赖复制到 JRE 17 运行镜像中；无需提前在宿主机打包。Skills 库需要磁盘上的技能目录，展开资源后可继续使用现有的 `resource` 类型技能配置，并保留 Spring Boot 原生启动器的依赖加载顺序。构建使用 BuildKit 的 Maven 依赖缓存。构建默认跳过测试，不需要真实 API Key。根目录的 `.dockerignore` 排除了 `.env.local`、Git 历史、日志和已有的 `target` 目录。

按前面的说明准备好 `.env.local` 后，再启动容器：

```bash
./scripts/with-env.sh docker run -d \
  --name ai-agent-scaffold-lite \
  -p 8091:8091 \
  -e OPENAI_API_KEY \
  -e BAIDU_SEARCH_API_KEY \
  -e BAIDU_MAP_API_KEY \
  ai-agent-scaffold-lite:local
```

加载脚本先读取本地环境文件，Docker 的 `-e 变量名` 再把变量传入容器。Key 在容器运行时注入，修改 Key 后重新创建容器即可，不需要重建镜像。可选 Agent 使用其他变量时，按上面的变量表增加对应的 `-e 变量名`。

容器以非 root 用户启动，Java 进程直接接收停止信号。JVM 参数使用标准环境变量 `JAVA_TOOL_OPTIONS`，例如在镜像名之前增加 `-e JAVA_TOOL_OPTIONS="-Xms256m -Xmx1024m"`；应用端口可用 `-e SERVER_PORT=8091` 设置。默认加载 `dev` 配置中的两个 Agent，启动需要能够访问其百度 MCP 服务。

地图 MCP 的初始化和请求超时默认为 30000 毫秒。如果出现 `Client failed to initialize by explicit API call`，请继续查看日志最底层的 `Caused by`，并根据初始化日志里的 MCP 名称检查对应服务。若百度地图连接较慢，可在 `.env.local` 中设置 `BAIDU_MAP_MCP_TIMEOUT_MS=60000`，并在上面的 `docker run` 命令中增加 `-e BAIDU_MAP_MCP_TIMEOUT_MS`。调整该变量后需要重新创建容器；更改 YAML 中的默认值还需要重新构建镜像。

```bash
docker logs -f ai-agent-scaffold-lite
curl http://127.0.0.1:8091/api/v1/query_ai_agent_config_list
docker stop ai-agent-scaffold-lite
docker rm ai-agent-scaffold-lite
```

该镜像提供 Java 后端；前台 UI 可按下一节的说明单独启动。

### 启动前台 UI（本地预览）

前台代码位于 [docs/dev-ops/nginx/html](docs/dev-ops/nginx/html)，使用原生 HTML、CSS 和 JavaScript，无需安装 npm 依赖或执行前端构建。

先启动上面的 Java 后端，再在**项目根目录**打开另一个终端执行：

```bash
python3 -m http.server 8088 --bind 127.0.0.1 --directory docs/dev-ops/nginx/html
```

此命令使用 Python 标准库的 `http.server` 托管静态文件。保持该终端运行，在浏览器打开：

[http://127.0.0.1:8088/login.html](http://127.0.0.1:8088/login.html)

演示账号与密码：

```text
账号：admin
密码：admin
```

可以点击“一键填入”，再登录工作台。演示登录使用浏览器 Cookie，默认保留 7 天，取消勾选后仅在当前浏览器会话保留。后端没有通过此 Cookie 验证身份。

登录后选择智能体并发送问题。页面会创建会话，通过 SSE 逐段显示智能体回答；点击“停止生成”可以中止本次请求。会话列表保存在当前页面内存中，刷新页面后会清空。

前台和后端分别运行在两个端口：

| 服务 | 默认地址 | 用途 |
|---|---|---|
| 前台静态服务器 | `http://127.0.0.1:8088` | 提供登录页、对话页及静态资源 |
| Java 后端 | `http://127.0.0.1:8091` | 提供智能体列表、会话和对话 API |

在前台服务器终端按 `Ctrl+C` 可停止静态服务；Java 后端需要单独停止。

### 手机临时预览

让手机和 Mac 连接同一个可信局域网。Java 服务可只监听 `127.0.0.1:8091`。在项目根目录运行以下命令（Python 3.9+，假设 Wi-Fi 网卡为 `en0`）。

```bash
python3 docs/dev-ops/nginx/preview.py --bind "$(ipconfig getifaddr en0)"
```

手机打开终端打印的完整随机链接。脚本提供静态页面并转发三个聊天接口，默认两小时后失效，按 `Ctrl+C` 可提前关闭。链接使用 HTTP，持有链接且能访问该网络的人可以调用模型，请勿转发。详见[手机临时预览](docs/prompt/nginx-html-api-integration.md#手机临时预览)。

### 配置前台访问的后端地址

修改 [js/config.js](docs/dev-ops/nginx/html/js/config.js)：

```javascript
window.APP_CONFIG = {
  API_BASE: ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) ? "http://127.0.0.1:8091" : ".",
  REQUEST_TIMEOUT_MS: 180000,
};
```

- `API_BASE` 为后端根地址，无需附加 `/api/v1`。本机默认直连 Java，其他地址的 `.` 表示由页面所在目录代理 API。
- `REQUEST_TIMEOUT_MS`：创建会话和流式回答的请求超时，单位为毫秒；智能体列表查询独立使用 15 秒超时。
- 后端运行在其他机器时，填写**浏览器能够访问到的后端地址**；`127.0.0.1` 指浏览器所在的机器。
- 修改配置或更新前端代码后，强制刷新页面；修改 Java 代码后，重新编译并启动后端。

### 使用 Nginx 托管前台（可选）

已安装 Docker 和 Docker Compose 时，可以在项目根目录使用现有配置启动 Nginx：

```bash
docker compose -f docs/dev-ops/docker-compose-app.yml up -d nginx
```

然后访问 [http://127.0.0.1/login.html](http://127.0.0.1/login.html)。该容器将 `docs/dev-ops/nginx/html` 挂载为网站根目录，默认使用本机 `80` 端口；Java 后端仍需单独启动。

### 前台常见问题

| 问题 | 检查方式 |
|---|---|
| 无法连接服务或加载智能体列表 | 确认 Java 后端已启动，检查 `API_BASE`、后端端口及浏览器到后端的网络连接 |
| 提示没有可用智能体 | 检查后端启用的 Agent YAML 配置及启动日志 |
| 提示服务未返回流式响应 | 确认后端已更新并重新编译启动，然后强制刷新前台页面 |
| 8088 端口被占用 | 将静态服务命令中的 `8088` 改为其他空闲端口，并使用对应端口访问页面 |

更多请求格式、SSE 事件、代理配置和回归检查命令，见 [前台 API 对接说明](docs/prompt/nginx-html-api-integration.md)。

## 学习目标

通过本项目主要学习以下内容：

- AI Agent 的基本组成
- Agent、Model、Tool、Session 和 Runner 的关系
- Google ADK 的使用方式
- Spring AI 模型与工具调用
- 多 Agent 工作流设计
- MCP Client 与 MCP Server 的通信方式
- Local、SSE、Stdio 工具的区别
- Skills 技能系统
- 配置驱动的 Agent 装配
- 责任链、工厂和策略等设计模式
- DDD 分层与六边形架构思想

## 项目性质

本项目为个人学习和实践项目，不是官方项目，也不建议未经验证直接用于生产环境。

教程和主要设计思路来源于：

- [小傅哥 bugstack 虫洞栈](https://bugstack.cn/)
- [小傅哥的 GitHub](https://github.com/fuzhengwei)

在原教程的基础上，本项目用于记录自己的学习过程、代码理解、问题排查和功能扩展。

## 安全说明

在提交或公开仓库前，请检查并清理以下敏感信息：

- OpenAI API Key
- 百度 MCP API Key
- 数据库账号和密码
- JWT 密钥
- 本地文件路径
- MCP Server 认证信息

如果密钥曾经提交到 Git 历史中，仅删除当前文件中的密钥还不够，应立即在对应平台撤销并重新生成。

## License

本项目用于个人学习和技术交流。

项目中引用的原始代码、框架和第三方依赖，遵循其各自的开源许可证。使用或分发本项目时，请保留原作者、教程来源以及相关许可证声明。
