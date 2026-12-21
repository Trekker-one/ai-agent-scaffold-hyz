"use strict";

(() => {
  if (Studio.getLogin()) { location.replace("index.html"); return; }
  const $ = id => document.getElementById(id);
  const username = $("username");
  const password = $("password");
  const message = $("loginMessage");

  function resetError() {
    message.textContent = "";
    password.setAttribute("aria-invalid", "false");
  }
  username.addEventListener("input", resetError);
  password.addEventListener("input", resetError);
  $("fillDemo").addEventListener("click", () => {
    resetError();
    username.value = "admin";
    password.value = "admin";
    $("loginSubmit").focus();
  });
  $("togglePassword").addEventListener("click", event => {
    const visible = password.type === "password";
    password.type = visible ? "text" : "password";
    event.currentTarget.setAttribute("aria-label", visible ? "隐藏密码" : "显示密码");
    event.currentTarget.setAttribute("aria-pressed", String(visible));
  });
  $("loginForm").addEventListener("submit", event => {
    event.preventDefault();
    if (username.value.trim() !== "admin" || password.value !== "admin") {
      message.textContent = "账号或密码不正确，请使用下方的演示账号。";
      password.setAttribute("aria-invalid", "true");
      password.focus();
      return;
    }
    Studio.setLogin(username.value.trim(), $("remember").checked);
    if (!Studio.getLogin()) {
      message.textContent = "无法保存登录状态，请允许此站点使用 Cookie，并通过 HTTP 访问。";
      return;
    }
    location.replace("index.html");
  });
})();
