# Nginx 静态页面（login/index）API 对接说明

本文说明 `docs/dev-ops/nginx/html` 目录下的静态页面如何与后端接口对接，包括接口列表、请求/响应结构、页面调用时序与常见故障处理。

## 目录结构

- 静态页面目录：`docs/dev-ops/nginx/html`
  - `login.html`：演示登录（默认 `admin/admin`），写入 cookie 后跳转 `index.html`
  - `index.html`：对话页面（未登录跳转 `login.html`）
  - `images/ai-hero.svg`：页面效果图
  - `js/config.js`：前端配置（服务端地址）
  - `css/studio.css`：原野工作室的共享样式与响应式布局
  - `js/shared.js`：Cookie 登录态读写
  - `js/login.js`：演示账号校验与登录跳转
  - `js/chat.js`：接口请求、会话管理和消息展示
  - `js/stream.js`：POST SSE 解析、UTF-8 分块解码与终止事件检查

## 本地预览与界面行为

在项目根目录执行 `python3 -m http.server 8088 --directory docs/dev-ops/nginx/html`，
浏览器访问 `http://127.0.0.1:8088/login.html`。请通过 HTTP 访问，以便浏览器正常保存 Cookie。

新 UI 采用米白纸感、深绿导航和陶土橙点缀；登录页保留左侧介绍与插画、右侧登录表单。
手机端导航收起为抽屉，输入框始终位于工作区底部。

- 默认自动选中接口返回的第一个智能体，展示其名称与描述。
- 输入法选词时按回车不会误发送；Enter 发送，Shift + Enter 换行。
- 对话等待期间禁止切换智能体、新建或重复发送，可以继续起草下一条消息。
- 侧栏记录仅保存在当前页面内存中，刷新或退出后清空；可切换回原会话继续提问。
- 回答按纯文本保留换行，接口返回的 HTML 不会被执行；支持复制回答。
- 回答逐段显示在同一个气泡中；支持停止生成，中断或失败时保留已收到的正文。
- 请求失败提供“重新发送”，将问题放回输入框，由用户确认发送。
- 列表请求超时为 15 秒；会话/对话超时由 `REQUEST_TIMEOUT_MS` 配置，默认 180 秒。

## 前端配置（API_BASE）

前端通过 `js/config.js` 提供后端根地址：

- 文件：`docs/dev-ops/nginx/html/js/config.js`
- 配置项：`window.APP_CONFIG.API_BASE`
- 默认值：`http://127.0.0.1:8091`

`index.html` 会读取该配置，拼接为完整接口地址（例如：`${API_BASE}/api/v1/query_ai_agent_config_list`）。

## 登录态（cookie）

- cookie 名称：`ai_agent_login`
- cookie 内容（JSON 字符串）：`{"user":"admin","ts":<登录时间戳>}`
- `login.html`：
  - 登录成功写入 cookie
  - 已存在 cookie 时直接跳转 `index.html`
- `index.html`：
  - 读取 cookie 获取 `userId`（即 `payload.user`）
  - 未获取到 `userId` 则跳转 `login.html`

说明：该登录逻辑用于静态页面演示；真实系统可替换为后端鉴权接口并按需设置 cookie 策略。

## 接口与后端位置

后端控制器：
- [AgentServiceController.java](../../ai-agent-scaffold-lite-trigger/src/main/java/cn/bugstack/ai/trigger/http/AgentServiceController.java)

接口基础前缀：
- `/api/v1/`

统一响应结构（泛型包装）：
- [Response.java](../../ai-agent-scaffold-lite-api/src/main/java/cn/bugstack/ai/api/response/Response.java)
- 成功码：`code = "0000"`（见 [ResponseCode.java](../../ai-agent-scaffold-lite-types/src/main/java/cn/bugstack/ai/types/enums/ResponseCode.java)）

### 1）查询智能体列表

- 方法：`GET`
- 路径：`/api/v1/query_ai_agent_config_list`
- 用途：渲染下拉框智能体列表（展示 `agentName`，value 为 `agentId`）
- 前端调用：`index.html` 启动时加载

响应示例（简化）：

```json
{
  "code": "0000",
  "info": "成功",
  "data": [
    {
      "agentId": "xxx",
      "agentName": "智能体名称",
      "agentDesc": "描述"
    }
  ]
}
```

### 2）创建会话

推荐方式（浏览器更友好）：
- 方法：`POST`
- 路径：`/api/v1/create_session`
- Content-Type：`application/json`
- 请求体：

```json
{
  "agentId": "xxx",
  "userId": "admin"
}
```

响应体（简化）：

```json
{
  "code": "0000",
  "info": "成功",
  "data": { "sessionId": "S-2026..." }
}
```

兼容方式（可用于手工验证）：
- 方法：`GET`
- 路径：`/api/v1/create_session?agentId=xxx&userId=admin`

前端调用策略（index.html）：
- 点击【新建】：立即创建新的 `sessionId` 并作为“当前会话”
- 首次【发送】但尚未创建会话：自动创建一次会话
- 后续发送：复用当前 `sessionId`
- 切换智能体：会清空当前 `sessionId` 和消息显示，下一次发送创建新会话；侧栏仍可返回之前的对话

### 3）普通对话（保留兼容，UI 当前使用下方流式接口）

- 方法：`POST`
- 路径：`/api/v1/chat`
- Content-Type：`application/json`
- 请求体字段：
  - `agentId`：下拉框选择的智能体
  - `userId`：从 cookie 读取的登录用户
  - `sessionId`：当前会话 ID（由 create_session 返回）
  - `message`：用户输入

请求体示例：

```json
{
  "agentId": "xxx",
  "userId": "admin",
  "sessionId": "S-2026...",
  "message": "你好，介绍一下你能做什么？"
}
```

响应体示例（简化）：

```json
{
  "code": "0000",
  "info": "成功",
  "data": { "content": "智能体回复内容..." }
}
```

页面渲染：
- 用户消息：左侧气泡（user）
- 智能体回复：右侧气泡（agent）

### 4）流式对话（当前 UI 使用）

- 方法：`POST /api/v1/chat_stream`
- 请求头：`Content-Type: application/json`、`Accept: text/event-stream`
- 请求字段与普通对话相同：`agentId`、`userId`、`sessionId`、`message`。
- 响应类型：`text/event-stream`，每条事件以空行结束，`data` 为 JSON。

| 事件 | data | 前端行为 |
|---|---|---|
| `status` | `{"message":"智能体正在处理…"}` | 更新状态提示 |
| `delta` | `{"text":"新增正文"}` | 追加到当前回答 |
| `snapshot` | `{"content":"当前完整正文"}` | 覆盖正文，避免完整结果被重复追加 |
| `done` | `{"content":"最终完整正文"}` | 校准最终正文并恢复操作 |
| `error` | `{"message":"失败原因"}` | 保留部分正文并显示错误 |

每 10 秒发送一条 SSE 注释心跳。只有收到 `done` 才判定成功，普通断流不作为正常完成；前端不会自动重试 POST，以免重复执行工具。

后端使用 ADK `RunConfig.StreamingMode.SSE`。模型每个文本片段标记为 `partial=true`；完成时通过 Spring AI `MessageAggregator` 产生一个完整结果，供会话记忆、工作流 `output-key` 和工具调用使用。工具调用仅在参数完整后交给 ADK 执行。

单智能体默认输出自身；串行工作流默认输出最后一个具体子节点，其他步骤继续执行但不将正文发送给页面。也可在对应 Agent YAML 的 `module.runner` 中指定：

```yaml
runner:
  agent-name: CodePipelineAgent
  output-agent-name: CodeRefactorerAgent
```

并行工作流必须显式指定输出节点。循环中的节点会重复产生回答；如果需要只流式显示最终结果，应在循环结束后增加独立的最终回答节点。

点击“停止生成”、页面关闭或连接断开时取消订阅，取消信号通过 Reactive Streams 传回模型请求。服务端对远端断开的检测依赖容器错误回调或下一次写入，心跳用于缩短无正文时的检测等待。

当前页面直接请求 `API_BASE`。若后续由 Nginx 代理 `/api/`，需对代理路径配置 `proxy_buffering off; proxy_cache off;`、合适的 `proxy_read_timeout`，并允许透传 SSE。接口也返回 `X-Accel-Buffering: no` 与 `Cache-Control: no-cache, no-transform`。

## 页面时序（从登录到对话）

1. 访问 `login.html`
2. 输入 `admin/admin`（演示）
3. 写入 cookie `ai_agent_login`，跳转到 `index.html`
4. `index.html` 校验 cookie，读取 `userId`
5. 加载 `js/config.js` 获取 `API_BASE`
6. 调用 `GET /api/v1/query_ai_agent_config_list` 获取智能体列表
7. 选择智能体
8. 点击【新建】创建会话（或首次发送时自动创建）
9. 每次发送调用 `POST /api/v1/chat_stream`，逐段读取 SSE 并更新同一个回答气泡

## 服务端不可用时的提示策略

当浏览器出现以下常见问题时（服务端没启动、端口不通、跨域失败导致 `fetch` 抛错）：
- 页面会弹出“服务端接口不可用”的遮罩弹窗
- 弹窗会提示检查 `docs/dev-ops/nginx/html/js/config.js` 的 `API_BASE` 是否被更换
- 弹窗提供“我已启动，重试”：重新拉取智能体列表

## 常见问题排查

1. 页面提示“服务端接口不可用”
   - 检查后端服务是否启动、端口是否为 8091
   - 检查 `docs/dev-ops/nginx/html/js/config.js` 的 `API_BASE` 是否正确
2. 浏览器控制台出现 CORS 错误
   - 确认后端允许跨域（控制器已使用 `@CrossOrigin(origins = "*")`）
3. create_session 无法调用
   - 浏览器不支持 GET 携带 body，建议使用 POST JSON（页面已按 POST 调用）
4. 切换智能体后出现 `Session not found`
   - 会话属于对应智能体 Runner 的内存存储，不能把一个智能体的会话 ID 传给另一个智能体。
   - 后端 `ChatService.createSession` 每次都应在当前智能体中创建独立会话，不能只按 `userId` 缓存并复用 ID。
   - 修复后需重启 Java 后端并刷新页面。当前使用内存会话，后端重启后旧会话不会保留。

## 前端回归检查

无需安装 npm 依赖。在项目根目录使用 Node.js 18 或更新版本执行：

```bash
node --input-type=module -e "import('./docs/dev-ops/nginx/tests/ui-contract.mjs').then(m => m.runChecks()).then(console.log)"
node --input-type=module -e "import('./docs/dev-ops/nginx/tests/stream-protocol.mjs').then(m => m.runChecks()).then(console.log)"
```

检查覆盖未登录拦截、请求字段和方法、会话复用与隔离、输入法保护、空列表、网络故障、业务错误重试和纯文本安全展示。
该检查通过隔离的 DOM 与接口替身验证交互逻辑；实际布局和真实智能体回答仍需通过浏览器联调验证。


## 后端流式回归检查

使用 JDK 21（本项目已有依赖适配的本地验证环境），在项目根目录执行：

```bash
mvn test -DskipTests=false -pl ai-agent-scaffold-lite-app -am -Dtest=ChatSessionIsolationTest,ChatStreamingTest -Dsurefire.failIfNoSpecifiedTests=false -DfailIfNoTests=false
```

覆盖真实 ADK 串行节点筛选、模型分块与最终聚合、完整工具调用、上下文保存、SSE 提前发送、连接取消、空回答和异常事件；不需要调用外部模型。应用默认仍跳过测试，显式传 `-DskipTests=false` 才运行。
