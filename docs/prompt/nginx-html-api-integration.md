# Nginx 静态页面（login/index）API 对接说明

本文说明 `docs/dev-ops/nginx/html` 目录下的静态页面如何与后端接口对接，包括接口列表、请求/响应结构、页面调用时序与常见故障处理。

## 目录结构

- 静态页面目录：`docs/dev-ops/nginx/html`
  - `login.html`：演示登录（默认 `admin/admin`），写入 cookie 后跳转 `index.html`
  - `index.html`：对话页面（未登录跳转 `login.html`）
  - `images/ai-hero.svg`、`mark.svg`、`icons.svg`：工作台插图、标志与图标
  - `js/config.js`：前端配置（服务端地址）
  - `css/studio.css`：Agent Studio 共享样式与响应式布局
  - `fonts/`：Inter Variable 拉丁字符子集及 SIL Open Font License，中文使用系统字体
  - `js/shared.js`：Cookie 登录态读写
  - `js/login.js`：演示账号校验与登录跳转
  - `js/chat.js`：接口请求、会话管理和消息展示
  - `js/starters.js`：按智能体 ID 匹配问题示例，其他智能体使用通用示例
  - `js/stream.js`：POST SSE 解析、UTF-8 分块解码与终止事件检查
- 手机预览脚本 [preview.py](../dev-ops/nginx/preview.py) 位于静态目录外，使用 Python 3.9+ 标准库。

## 本地预览与界面行为

在项目根目录执行 `python3 -m http.server 8088 --bind 127.0.0.1 --directory docs/dev-ops/nginx/html`，
浏览器访问 `http://127.0.0.1:8088/login.html`。请通过 HTTP 访问，以便浏览器正常保存 Cookie。

登录页在宽屏上左侧展示介绍与插图，右侧显示表单。工作台采用 SAP 风格的浅灰顶栏和白底标签导航，
用蓝色下划线标记当前位置。手机端按单列排列示例，标签可横向滚动。进入对话后输入框留在底部。

- 默认选中接口返回的第一个智能体。可在输入框下方切换，或进入“智能体目录”查看列表和刷新。
- 点击“快速开始”中的示例只填入草稿，确认发送后才请求模型。
- 输入法选词时按回车不会误发送；Enter 发送，Shift + Enter 换行。
- 对话等待期间禁止切换智能体、新建或重复发送，可以继续起草下一条消息。
- “历史对话”可按智能体、标题及消息正文搜索，点击恢复原智能体和会话。记录仅在当前页面内存中，刷新或退出后清空。
- 回答按纯文本保留换行，接口返回的 HTML 不会被执行。整条回答为单个代码块时，复制自动去掉代码围栏。浏览器不支持剪贴板时可用系统菜单复制。
- 回答逐段显示在同一个气泡中；支持停止生成，中断或失败时保留已收到的正文。
- 请求失败提供“重新发送”，将问题放回输入框，由用户确认发送。
- 列表请求超时为 15 秒；会话/对话超时由 `REQUEST_TIMEOUT_MS` 配置，默认 180 秒。

## 手机临时预览

手机和 Mac 连接同一个可信 Wi-Fi 或热点。先在 Mac 启动 Java 服务，建议用 JVM 参数 `-Dserver.address=127.0.0.1` 限定监听地址。确认 `http://127.0.0.1:8091/api/v1/query_ai_agent_config_list` 可用后，在项目根目录执行以下命令。示例假设 Wi-Fi 网卡为 `en0`。

```bash
python3 docs/dev-ops/nginx/preview.py --bind "$(ipconfig getifaddr en0)"
```

1. 脚本在指定的局域网地址和 8088 端口启动 `ThreadingHTTPServer`，每次用 `secrets.token_urlsafe(16)` 创建随机路径。手机访问终端打印的完整地址，形如 `http://<Mac-IP>:8088/<随机路径>/login.html`。
2. 页面资源、登录跳转和 API 使用相对路径。以 `chat_stream` 为例，手机请求 `/<随机路径>/api/v1/chat_stream`。脚本校验 Host 和路径前缀，失败返回 404。静态文件限定在 `html/` 内。
3. 脚本去掉前缀，只向本机 8091 转发查询智能体列表的 GET，以及创建会话和流式对话的 POST。SSE 使用 `read1` 分段读取，写回手机后立即 `flush`。普通 `python3 -m http.server` 只提供静态文件，不能代理这些 API。
4. `time.monotonic()` 计算剩余时间，默认运行 120 分钟。可用 `--minutes 30` 修改时长，用 `--port 8089` 切换端口。按 Ctrl+C 可提前关闭。重新启动会换链接。到期后即使浏览器仍保存登录 Cookie，也无法继续访问这个入口。

如果只在 Mac 上能打开，检查手机是否和 Mac 同网、局域网 IP 是否改变、防火墙是否允许 Python 接收入站连接，以及热点有无隔离设备。无需向局域网开放 Java 端口。

这是局域网 HTTP 临时预览。随机路径没有用户身份校验，持有链接且能连接该网络的人都可以调用模型，可能产生费用。请勿向外转发链接、在不可信网络使用或输入敏感信息。

## 前端配置（API_BASE）

前端通过 `js/config.js` 提供后端根地址：

- 文件：`docs/dev-ops/nginx/html/js/config.js`
- 配置项：`window.APP_CONFIG.API_BASE`
- 本机从 `127.0.0.1`、`localhost` 或 `[::1]` 打开时直连 `http://127.0.0.1:8091`。
- 其他地址默认使用 `.`，请求当前页面所在目录下的 `api/v1/`，需由手机预览脚本或反向代理转发。独立部署时也可指定浏览器可达的 Java 根地址。

`index.html` 会读取该配置，拼接为完整接口地址（例如：`${API_BASE}/api/v1/query_ai_agent_config_list`）。

## 登录态（cookie）

- cookie 名称：`ai_agent_login`
- cookie 内容（JSON 字符串）：`{"user":"admin","ts":<登录时间戳>}`
- `login.html`：
  - 登录成功写入 cookie，默认保留 7 天。取消勾选后使用浏览器会话 cookie。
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
- 切换智能体：会清空当前 `sessionId` 和消息显示，下一次发送创建新会话。可在“历史对话”返回之前的对话。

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

点击“停止生成”或关闭页面时，前端通过 AbortController 中止读取。服务端检测到断开后释放 SSE 订阅，检测时机依赖容器回调或下一次写入。心跳有助于缩短等待，客户端停止显示并不能保证上游模型立即停止生成。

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
- 页面会弹出“无法连接智能体服务”的遮罩弹窗
- 弹窗会提示检查 `docs/dev-ops/nginx/html/js/config.js` 的 `API_BASE` 是否被更换
- 点击弹窗中的“重新连接”可重新拉取智能体列表

## 常见问题排查

1. 页面提示“无法连接智能体服务”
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
