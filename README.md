# AI Agent Scaffold Lite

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
└── ai-agent-scaffold-lite-types
    └── 公共常量、异常和响应码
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
```

## 快速开始

### 环境要求

- JDK 17 或更高版本
- Maven 3.8+
- IntelliJ IDEA
- 可用的大模型 API

### 配置 API Key

推荐通过环境变量配置：

```bash
export OPENAI_API_KEY="your-api-key"
```

配置文件中使用：

```yaml
api-key: ${OPENAI_API_KEY}
```

请勿把真实 API Key、Token 或密码直接提交到 GitHub。

### 构建项目

```bash
mvn clean install -DskipTests
```

### 启动项目

可以直接运行：

```text
ai-agent-scaffold-lite-app
└── cn.bugstack.ai.Application
```

也可以使用 Maven：

```bash
mvn -pl ai-agent-scaffold-lite-app -am spring-boot:run
```

服务启动后访问：

```text
http://localhost:8091
```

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