"use strict";

// POST SSE：按行解析协议，网络分块与事件边界互相独立。
window.StudioStream = {
  async read(url, body, { signal, onEvent }) {
    const response = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(body), signal,
    });
    if (!response.ok) {
      let info;
      try { info = await response.json(); } catch { /* 非 JSON 错误页 */ }
      throw new Error(info?.info || `请求失败（HTTP ${response.status}）`);
    }
    if (!response.headers.get("content-type")?.includes("text/event-stream") || !response.body) {
      throw new Error("服务未返回流式响应，请更新并重启 Java 后端。");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "", event = "message", data = [], done = false;
    function line(value) {
      if (!value) {
        if (data.length) {
          let payload;
          try { payload = JSON.parse(data.join("\n")); }
          catch { throw new Error("流式消息格式不正确，请重新发送。"); }
          if (event === "error") throw new Error(payload.message || "生成回答失败，请稍后重试。");
          if (event === "done") {
            if (typeof payload.content !== "string" || !payload.content.trim()) throw new Error("智能体没有返回回答，请重新发送。");
            done = true;
          }
          onEvent(event, payload);
        }
        event = "message"; data = [];
        return;
      }
      if (value.startsWith(":")) return;
      const colon = value.indexOf(":");
      const field = colon < 0 ? value : value.slice(0, colon);
      let content = colon < 0 ? "" : value.slice(colon + 1);
      if (content.startsWith(" ")) content = content.slice(1);
      if (field === "event") event = content;
      if (field === "data") data.push(content);
    }
    function consume(final = false) {
      while (!done) {
        const index = buffer.search(/[\r\n]/);
        if (index < 0 || (!final && buffer[index] === "\r" && index === buffer.length - 1)) break;
        const width = buffer[index] === "\r" && buffer[index + 1] === "\n" ? 2 : 1;
        const value = buffer.slice(0, index);
        buffer = buffer.slice(index + width);
        line(value);
      }
    }
    try {
      while (!done) {
        const chunk = await reader.read();
        buffer += chunk.done ? decoder.decode() : decoder.decode(chunk.value, { stream: true });
        consume(chunk.done);
        if (chunk.done) break;
      }
      // 未收到协议终止事件时，不能将 EOF 当成正常完成。
      if (!done) throw new Error("回答连接已中断，已保留收到的内容。请重新发送。");
    } finally {
      try { await reader.cancel(); } catch { /* 已断开或用户取消 */ }
      reader.releaseLock();
    }
  },
};
