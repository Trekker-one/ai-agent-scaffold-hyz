"use strict";

(() => {
  const login = Studio.getLogin();
  if (!login) { location.replace("login.html"); return; }
  const $ = id => document.getElementById(id);
  const base = String(window.APP_CONFIG?.API_BASE ?? "http://127.0.0.1:8091").replace(/\/+$/, "");
  const timeout = Number(window.APP_CONFIG?.REQUEST_TIMEOUT_MS) || 180000;
  const state = { agents: [], conversations: [], current: null, busy: false, loading: false, online: false, streamController: null, stopping: false };
  const messageViews = new WeakMap();
  const mobile = window.matchMedia("(max-width: 800px)");
  $("userName").textContent = login.user;
  $("userAvatar").textContent = login.user.slice(0, 1).toUpperCase();
  $("apiAddress").textContent = `${base}/api/v1/`;

  function status(text = "", error = false) {
    $("status").textContent = text;
    $("status").classList.toggle("error", error);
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
    $("send").firstElementChild.textContent = state.busy ? "处理中" : "发送";
    $("newChat").disabled = state.busy || state.loading || !state.online || !$("agentSelect").value;
    $("agentSelect").disabled = state.busy || state.loading || !state.agents.length;
    $("connection").disabled = state.busy || state.loading;
    $("retryConnection").disabled = state.loading;
    $("history").querySelectorAll("button").forEach(button => { button.disabled = state.busy || state.loading; });
    document.querySelectorAll("[data-prompt]").forEach(button => { button.disabled = state.busy; });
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
  function updateAgent() {
    const agent = currentAgent();
    $("agentDescription").textContent = agent?.agentDesc || "找到合适的搭档，让灵感开始生长。";
    $("composerAgent").textContent = agent?.agentName || "选择智能体后开始";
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
  function sidebar(open) {
    open = open && mobile.matches;
    $("sidebar").classList.toggle("open", open);
    $("sidebar").inert = mobile.matches && !open;
    document.querySelector(".workbench").inert = open;
    $("sidebarScrim").hidden = !open;
    $("menuToggle").setAttribute("aria-expanded", String(open));
    $("menuToggle").setAttribute("aria-label", open ? "收起导航" : "展开导航");
    if (open) $("sidebar").querySelector("a").focus();
  }
  function scrollBottom() { $("conversationScroll").scrollTop = $("conversationScroll").scrollHeight; }
  function renderHistory() {
    $("history").replaceChildren();
    $("historyCount").textContent = String(state.conversations.length);
    if (!state.conversations.length) {
      const empty = document.createElement("p");
      empty.className = "history-empty";
      empty.textContent = "从一个问题开始，让好想法留下痕迹。";
      $("history").append(empty);
    }
    [...state.conversations].reverse().forEach(conversation => {
      const button = document.createElement("button");
      button.type = "button";
      button.classList.toggle("active", conversation === state.current);
      if (conversation === state.current) button.setAttribute("aria-current", "true");
      const title = document.createElement("span");
      title.textContent = conversation.title;
      button.title = conversation.title;
      button.append(title);
      button.disabled = state.busy || state.loading;
      button.addEventListener("click", () => {
        if (state.busy || state.loading) return;
        if (!state.agents.some(agent => agent.agentId === conversation.agentId)) { status("该对话的智能体已不可用，请重新选择。", true); return; }
        state.current = conversation;
        $("agentSelect").value = conversation.agentId;
        $("message").value = "";
        status(); updateAgent(); renderConversation(); renderHistory(); sidebar(false);
      });
      $("history").append(button);
    });
  }
  function addMessage(message, conversation) {
    const row = document.createElement("article");
    row.className = `message-row ${message.role}${message.error ? " failed" : ""}${message.pending ? " pending" : ""}`;
    const meta = document.createElement("div");
    meta.className = "message-meta";
    const mark = document.createElement("span");
    mark.className = "message-mark";
    mark.textContent = message.role === "user" ? login.user.slice(0, 1).toUpperCase() : "✳";
    const author = document.createElement("span");
    author.textContent = message.role === "user" ? "你" : conversation.agentName;
    const time = document.createElement("time");
    time.dateTime = new Date(message.time).toISOString();
    time.textContent = new Date(message.time).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    meta.append(mark, author, time);
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    const content = document.createElement("p");
    content.className = "message-content";
    content.textContent = message.content || (message.pending ? "正在思考，让好想法慢慢成形…" : "");
    bubble.append(content);
    if (message.role === "agent" && !message.pending) {
      const actions = document.createElement("div");
      actions.className = "message-actions";
      const action = document.createElement("button");
      action.type = "button";
      action.textContent = message.error ? "重新发送" : "复制回答";
      action.addEventListener("click", async () => {
        if (message.error) {
          if (state.busy || state.loading) return;
          $("message").value = message.question;
          updateControls(); $("message").focus();
          status("问题已放回输入框，确认后发送。");
        } else {
          try { await navigator.clipboard.writeText(message.content); action.textContent = "已复制"; }
          catch { status("浏览器未允许复制，请选中回答文字复制。", true); }
        }
      });
      actions.append(action); bubble.append(actions);
    }
    row.append(meta, bubble);
    $("messages").append(row);
    messageViews.set(message, { row, content });
  }
  function renderConversation() {
    const conversation = state.current;
    const messages = conversation?.messages || [];
    $("welcome").hidden = messages.length > 0;
    $("messages").hidden = !messages.length;
    $("messages").replaceChildren();
    messages.forEach(message => addMessage(message, conversation));
    scrollBottom();
  }
  async function createConversation(agent) {
    const data = await request("create_session", { agentId: agent.agentId, userId: login.user });
    if (!data?.sessionId || typeof data.sessionId !== "string") throw new Error("创建对话失败：服务未返回会话编号");
    const conversation = { sessionId: data.sessionId, agentId: agent.agentId, agentName: agent.agentName, title: "新的灵感", messages: [] };
    state.conversations.push(conversation);
    state.current = conversation;
    renderHistory();
    return conversation;
  }
  $("newChat").addEventListener("click", async () => {
    const agent = currentAgent();
    if (!agent || state.busy || state.loading) return;
    setBusy(true); status("正在准备新的对话…");
    try {
      await createConversation(agent);
      $("message").value = "";
      renderConversation(); sidebar(false); status("新的对话已准备好，写下你的第一个问题吧。");
    } catch (error) { status(error.message, true); }
    finally { setBusy(false); $("message").focus(); }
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
      if (!conversation.messages.length) conversation.title = question.slice(0, 28);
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
    } finally { renderConversation(); setBusy(false); $("message").focus(); }
  });
  $("message").addEventListener("input", updateControls);
  $("message").addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); $("composer").requestSubmit(); }
  });
  $("agentSelect").addEventListener("change", () => {
    state.current = null;
    $("message").value = "";
    status(); updateAgent(); renderConversation(); renderHistory();
  });
  document.querySelectorAll("[data-prompt]").forEach(button => button.addEventListener("click", () => {
    $("message").value = button.dataset.prompt;
    updateControls(); $("message").focus();
  }));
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
  $("menuToggle").addEventListener("click", () => sidebar(!$("sidebar").classList.contains("open")));
  $("sidebarScrim").addEventListener("click", () => { sidebar(false); $("menuToggle").focus(); });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && $("sidebar").classList.contains("open")) { sidebar(false); $("menuToggle").focus(); }
  });
  mobile.addEventListener("change", () => sidebar(false));
  sidebar(false);
  loadAgents();
})();
