"use strict";

(() => {
  const login = Studio.getLogin();
  if (!login) { location.replace("login.html"); return; }
  const $ = id => document.getElementById(id);
  const base = String(window.APP_CONFIG?.API_BASE ?? "http://127.0.0.1:8091").replace(/\/+$/, "");
  const timeout = Number(window.APP_CONFIG?.REQUEST_TIMEOUT_MS) || 180000;
  const state = {
    agents: [], agentId: "", conversations: [], current: null,
    busy: false, loading: false, online: false, streamController: null, stopping: false,
  };
  const messageViews = new WeakMap();
  const touch = window.matchMedia("(pointer: coarse)");
  let promptOffset = 0;
  $("greetingName").textContent = login.user;
  $("userName").textContent = login.user;
  $("userAvatar").textContent = login.user.slice(0, 1).toUpperCase();
  $("apiAddress").textContent = new URL(`${base}/api/v1/`, location.href).href;

  function status(text = "", error = false) {
    $("status").textContent = text;
    $("status").classList.toggle("error", error);
  }
  function focusComposer() {
    // 浏览历史、接收回答时不主动弹出手机键盘。
    if (!touch.matches) $("message").focus();
  }
  function connection(online, text) {
    state.online = online;
    $("connection").className = `connection ${online ? "online" : "offline"}`;
    $("connectionText").textContent = text;
  }
  function updateControls() {
    $("send").disabled = state.busy || state.loading || !state.online || !$("agentSelect").value || !$("message").value.trim();
    $("stop").hidden = !state.busy;
    $("stop").disabled = !state.streamController || state.stopping;
    $("send").hidden = state.busy;
    $("newChat").disabled = state.busy || state.loading || !state.online || !$("agentSelect").value;
    $("agentSelect").disabled = state.busy || state.loading || !state.agents.length;
    $("connection").disabled = state.busy || state.loading;
    $("retryConnection").disabled = state.loading;
    $("refreshAgents").disabled = state.busy || state.loading;
    $("shuffle").disabled = state.busy || state.loading || !state.agents.length;
    $("agentsTab").disabled = $("historyTab").disabled = state.busy;
    $("agents").querySelectorAll("button").forEach(button => { button.disabled = state.busy || state.loading; });
    $("history").querySelectorAll("button").forEach(button => { button.disabled = state.busy || state.loading; });
    $("suggestions").querySelectorAll("button").forEach(button => { button.disabled = state.busy || state.loading; });
  }
  function setBusy(busy) {
    state.busy = busy;
    $("messages").setAttribute("aria-busy", String(busy));
    updateControls();
  }
  function unavailable(error) {
    connection(false, "连接中断");
    $("backendReason").textContent = `请确认后端服务已启动，然后重试连接。${error.message ? `（${error.message}）` : ""}`;
    if (!$("backendDialog").open) $("backendDialog").showModal();
  }
  async function request(path, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), path.includes("query_") ? 15000 : timeout);
    try {
      let response;
      try {
        response = await fetch(`${base}/api/v1/${path}`, {
          method: body ? "POST" : "GET",
          headers: body ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
          ...(body ? { body: JSON.stringify(body) } : {}), signal: controller.signal,
        });
      } catch (cause) {
        const error = new Error(cause.name === "AbortError" ? "请求超时，请稍后重试" : "无法访问服务，请检查网络和服务地址");
        unavailable(error);
        throw error;
      }
      let result;
      try { result = await response.json(); } catch {
        throw new Error(`服务返回了无法识别的响应（HTTP ${response.status}）`);
      }
      if (!response.ok) throw new Error(result.info || `请求失败（HTTP ${response.status}）`);
      if (result?.code !== "0000") throw new Error(result?.info || "服务未能完成请求，请稍后重试");
      return result.data;
    } finally { clearTimeout(timer); }
  }
  function currentAgent() { return state.agents.find(agent => agent.agentId === $("agentSelect").value); }
  function element(tag, className, text) {
    const item = document.createElement(tag);
    item.className = className;
    if (text !== undefined) item.textContent = text;
    return item;
  }
  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(ns, "use");
    use.setAttribute("href", "images/icons.svg#" + name);
    svg.append(use);
    return svg;
  }
  function showPage(page) {
    if (state.busy && page !== "chat") return;
    for (const key of ["chat", "agents", "history"]) {
      $(key + "Panel").hidden = key !== page;
      $(key + "Tab").setAttribute("aria-current", key === page ? "page" : "false");
    }
    if (page === "history") renderHistory();
  }
  function selectAgent(id) {
    if (state.busy || state.loading) return;
    if (state.agentId !== id) {
      state.current = null;
      $("message").value = "";
      status();
    }
    $("agentSelect").value = id;
    showPage("chat");
    updateAgent();
    renderConversation();
    renderHistory();
    focusComposer();
  }
  function renderSuggestions() {
    $("suggestions").replaceChildren();
    const id = currentAgent()?.agentId;
    const items = Object.hasOwn(StudioStarters, id) ? StudioStarters[id] : StudioStarters.default;
    for (const [symbol, title, description, question] of items.slice(promptOffset, promptOffset + 3)) {
      const button = element("button", "suggestion");
      button.type = "button";
      button.append(icon(symbol), element("strong", "", title), element("span", "", description));
      button.addEventListener("click", () => {
        $("message").value = question;
        updateControls();
        $("message").focus();
      });
      $("suggestions").append(button);
    }
  }
  function renderAgents() {
    $("agents").replaceChildren();
    if (!state.agents.length) $("agents").append(element("p", "empty", "暂无可用智能体，请刷新列表。"));
    for (const agent of state.agents) {
      const selected = agent === currentAgent();
      const row = element("div", "list-row");
      const summary = element("div", "list-summary");
      summary.append(element("strong", "", agent.agentName));
      if (agent.agentDesc && agent.agentDesc !== agent.agentName) summary.append(element("span", "", agent.agentDesc));
      const action = element("button", selected ? "text-action" : "outline", selected ? "返回对话" : "选择智能体");
      action.type = "button";
      action.setAttribute("aria-label", action.textContent + " · " + agent.agentName);
      action.addEventListener("click", () => selectAgent(agent.agentId));
      row.append(icon("agent"), summary, element("span", "agent-id", "ID " + agent.agentId), action);
      $("agents").append(row);
    }
  }
  function updateAgent() {
    const agent = currentAgent();
    state.agentId = agent?.agentId || "";
    $("agentDescription").textContent = agent && agent.agentDesc !== agent.agentName ? agent.agentDesc : "";
    $("agentDescription").title = $("agentDescription").textContent;
    $("agentSelect").title = agent?.agentName || "切换智能体";
    promptOffset = 0;
    renderSuggestions();
    renderAgents();
    updateControls();
  }
  async function loadAgents() {
    if (state.loading || state.busy) return;
    state.loading = true;
    $("connectionText").textContent = "正在连接";
    updateControls();
    try {
      const data = await request("query_ai_agent_config_list");
      if (!Array.isArray(data)) throw new Error("智能体列表格式不正确");
      const previous = $("agentSelect").value;
      state.agents = data.filter(agent => agent && agent.agentId != null).map(agent => ({ agentId: String(agent.agentId), agentName: String(agent.agentName || agent.agentId), agentDesc: String(agent.agentDesc || "") }));
      $("agentSelect").replaceChildren();
      state.agents.forEach(agent => $("agentSelect").add(new Option(agent.agentName, agent.agentId)));
      if (!state.agents.length) $("agentSelect").add(new Option("暂无可用智能体", ""));
      if (state.agents.some(agent => agent.agentId === previous)) $("agentSelect").value = previous;
      if (state.current && state.current.agentId !== $("agentSelect").value) { state.current = null; renderConversation(); }
      connection(true, "服务已连接");
      status(state.agents.length ? "" : "当前没有可用智能体，请添加后重新连接。");
      if ($("backendDialog").open) $("backendDialog").close();
    } catch (error) {
      status(error.message, true);
      unavailable(error);
    } finally {
      state.loading = false;
      updateAgent();
      renderHistory();
    }
  }
  function scrollBottom() { $("conversationScroll").scrollTop = $("conversationScroll").scrollHeight; }
  function renderHistory() {
    $("history").replaceChildren();
    $("historyCount").textContent = String(state.conversations.length);
    $("historyCount").hidden = !state.conversations.length;
    const query = $("historySearch").value.trim().toLowerCase();
    const matches = state.conversations.filter(item =>
      item.agentName.toLowerCase().includes(query) ||
      item.title.toLowerCase().includes(query) ||
      item.messages.some(message => message.content.toLowerCase().includes(query))
    );
    if (!matches.length) {
      const empty = element("div", "empty");
      empty.append(icon("chat"), element("h2", "", query ? "未找到匹配的对话" : "暂无历史对话"),
        element("p", "", query ? "请换个关键词再试。" : "发送第一条消息后，你可以在这里继续对话。"));
      $("history").append(empty);
    }
    matches.reverse().forEach(conversation => {
      const button = element("button", "list-row");
      button.type = "button";
      if (conversation === state.current) button.setAttribute("aria-current", "true");
      const summary = element("span", "list-summary");
      summary.append(element("strong", "", conversation.title), element("span", "", conversation.agentName));
      button.title = conversation.title;
      button.append(icon("chat"), summary, element("span", "turn-count", conversation.messages.length / 2 + " 轮对话"), icon("right"));
      button.disabled = state.busy || state.loading;
      button.addEventListener("click", () => {
        if (state.busy || state.loading) return;
        if (!state.agents.some(agent => agent.agentId === conversation.agentId)) {
          showPage("chat");
          status("该对话的智能体已不可用，请重新选择。", true);
          return;
        }
        state.current = conversation;
        $("agentSelect").value = conversation.agentId;
        $("message").value = "";
        status(); showPage("chat"); updateAgent(); renderConversation(); renderHistory(); focusComposer();
      });
      $("history").append(button);
    });
  }
  // 只有整条回答是单个代码块才去掉围栏。所有正文仍通过 textContent 写入。
  function answerCode(message) {
    if (message.role !== "agent" || message.pending) return null;
    const fenced = /^```([\w+#.-]*)[ \t]*\r?\n([\s\S]*?)\r?\n```$/.exec(message.content.trim());
    if (!fenced || fenced[2].includes("```")) return null;
    return { language: fenced[1] || "代码", text: fenced[2] };
  }
  function addMessage(message, conversation) {
    const row = document.createElement("article");
    row.className = `message-row ${message.role}${message.error ? " failed" : ""}${message.pending ? " pending" : ""}`;
    const meta = document.createElement("div");
    meta.className = "message-meta";
    const mark = document.createElement("span");
    mark.className = "message-mark";
    mark.append(icon(message.role === "user" ? "user" : "agent"));
    const author = document.createElement("span");
    author.textContent = message.role === "user" ? "你" : conversation.agentName;
    const time = document.createElement("time");
    time.dateTime = new Date(message.time).toISOString();
    time.textContent = new Date(message.time).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    meta.append(mark, author, time);
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    const code = answerCode(message);
    const content = document.createElement(code ? "pre" : "p");
    content.className = "message-content";
    if (code) {
      bubble.append(element("span", "code-language", code.language));
    }
    content.textContent = code ? code.text : message.content || (message.pending ? "正在准备回答…" : "");
    bubble.append(content);
    if (message.role === "agent" && !message.pending) {
      const actions = document.createElement("div");
      actions.className = "message-actions";
      const action = document.createElement("button");
      action.type = "button";
      action.textContent = message.error ? "重新发送" : code ? "复制代码" : "复制回答";
      action.addEventListener("click", async () => {
        if (message.error) {
          if (state.busy || state.loading) return;
          $("message").value = message.question;
          updateControls(); $("message").focus();
          status("问题已放回输入框，确认后发送。");
        } else {
          try { await navigator.clipboard.writeText(content.textContent); action.textContent = "已复制"; }
          catch {
            // 局域网 HTTP 在部分手机浏览器中没有 Clipboard API，选中正文供系统菜单复制。
            const selection = window.getSelection();
            selection?.selectAllChildren(content);
            status(selection?.toString() ? "已选中回答，请使用系统菜单复制。" : "请长按回答文字进行复制。");
          }
        }
      });
      actions.append(action); bubble.append(actions);
    }
    row.append(meta, bubble);
    $("messages").append(row);
    messageViews.set(message, { row, content });
  }
  function renderConversation(preserveScroll = false) {
    const scroll = $("conversationScroll");
    const previous = scroll.scrollTop;
    const follow = !preserveScroll || scroll.scrollHeight - previous - scroll.clientHeight < 100;
    const conversation = state.current;
    const messages = conversation?.messages || [];
    const inProgress = messages.length > 0;
    $("welcome").hidden = $("starter").hidden = inProgress;
    $("chatPanel").classList.toggle("with-messages", inProgress);
    $("message").placeholder = inProgress ? "继续提问…" : "输入你的问题，或从下方选择一个示例…";
    $("messages").hidden = !messages.length;
    $("messages").replaceChildren();
    messages.forEach(message => addMessage(message, conversation));
    if (follow) scrollBottom();
    else scroll.scrollTop = previous;
  }
  async function createConversation(agent) {
    const data = await request("create_session", { agentId: agent.agentId, userId: login.user });
    if (!data?.sessionId || typeof data.sessionId !== "string") throw new Error("创建对话失败：服务未返回会话编号");
    const conversation = { sessionId: data.sessionId, agentId: agent.agentId, agentName: agent.agentName, title: "新对话", messages: [] };
    state.conversations.push(conversation);
    state.current = conversation;
    renderHistory();
    return conversation;
  }
  $("newChat").addEventListener("click", async () => {
    const agent = currentAgent();
    if (!agent || state.busy || state.loading) return;
    showPage("chat"); setBusy(true); status("正在准备新的对话…");
    try {
      await createConversation(agent);
      $("message").value = "";
      renderConversation(); status("新对话已创建。");
    } catch (error) { status(error.message, true); }
    finally { setBusy(false); focusComposer(); }
  });
  $("composer").addEventListener("submit", async event => {
    event.preventDefault();
    const question = $("message").value.trim();
    const agent = currentAgent();
    if (!question || !agent || !state.online || state.busy || state.loading) return;
    setBusy(true); status("正在准备对话…");
    let answer;
    try {
      const conversation = state.current || await createConversation(agent);
      if (!conversation.messages.length) conversation.title = question;
      conversation.messages.push({ role: "user", content: question, time: Date.now() });
      answer = { role: "agent", content: "", pending: true, time: Date.now() };
      conversation.messages.push(answer);
      $("message").value = "";
      renderHistory(); renderConversation();
      status("智能体正在回复，你可以继续起草下一个问题。");
      const controller = new AbortController();
      state.streamController = controller;
      state.stopping = false;
      updateControls();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeout);
      try {
        await StudioStream.read(`${base}/api/v1/chat_stream`, {
          agentId: conversation.agentId, userId: login.user,
          sessionId: conversation.sessionId, message: question,
        }, {
          signal: controller.signal,
          onEvent(type, data) {
            if (type === "status") { status(data.message || "智能体正在处理…"); return; }
            if (type === "delta" && typeof data.text === "string") answer.content += data.text;
            if (type === "snapshot" && typeof data.content === "string") answer.content = data.content;
            if (type === "done") { answer.content = data.content; answer.pending = false; }
            const view = messageViews.get(answer);
            const scroll = $("conversationScroll");
            const follow = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 100;
            if (view) view.content.textContent = answer.content || "智能体正在处理…";
            if (type === "delta") status("正在生成回答…");
            if (follow) scrollBottom();
          },
        });
      } catch (error) {
        if (state.stopping) {
          answer.content ||= "已停止生成。";
          answer.pending = false;
          status("已停止生成，收到的内容已保留。");
          return;
        }
        if (timedOut) throw new Error("回答超时，已保留收到的内容。请重新发送。");
        throw error;
      } finally {
        clearTimeout(timer);
        state.streamController = null;
      }
      connection(true, "服务已连接");
      status();
    } catch (error) {
      if (answer) { answer.content ||= `这次没有收到回答。${error.message}`; answer.error = true; answer.question = question; answer.pending = false; }
      status(error.message, true);
    } finally { renderConversation(true); setBusy(false); focusComposer(); }
  });
  $("message").addEventListener("input", updateControls);
  $("message").addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); $("composer").requestSubmit(); }
  });
  $("agentSelect").addEventListener("change", () => selectAgent($("agentSelect").value));
  for (const key of ["chat", "agents", "history"]) {
    $(key + "Tab").addEventListener("click", () => showPage(key));
  }
  $("historySearch").addEventListener("input", renderHistory);
  $("refreshAgents").addEventListener("click", loadAgents);
  $("shuffle").addEventListener("click", () => {
    promptOffset = promptOffset ? 0 : 3;
    renderSuggestions();
  });
  $("stop").addEventListener("click", () => {
    if (state.streamController) {
      state.stopping = true;
      state.streamController.abort();
      updateControls();
    }
  });
  $("logout").addEventListener("click", () => { state.streamController?.abort(); Studio.logout(); });
  window.addEventListener("beforeunload", () => state.streamController?.abort());
  $("connection").addEventListener("click", loadAgents);
  $("retryConnection").addEventListener("click", loadAgents);
  loadAgents();
})();
