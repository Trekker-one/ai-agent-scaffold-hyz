"use strict";

(() => {
  if (Studio.getLogin()) { location.replace("index.html"); return; }
  const username = document.getElementById("username");
  const password = document.getElementById("password");
  const message = document.getElementById("loginMessage");
  document.getElementById("fillDemo").addEventListener("click", () => {
    username.value = "admin";
    password.value = "admin";
    message.textContent = "已填入演示账号，点击进入工作空间即可。";
    message.classList.remove("error");
    document.getElementById("loginSubmit").focus();
  });
  document.getElementById("togglePassword").addEventListener("click", event => {
    const visible = password.type === "password";
    password.type = visible ? "text" : "password";
    event.currentTarget.textContent = visible ? "隐藏" : "显示";
    event.currentTarget.setAttribute("aria-label", visible ? "隐藏密码" : "显示密码");
    event.currentTarget.setAttribute("aria-pressed", String(visible));
  });
  document.getElementById("loginForm").addEventListener("submit", event => {
    event.preventDefault();
    if (username.value.trim() !== "admin" || password.value !== "admin") {
      message.textContent = "账号或密码不正确，请使用演示账号 admin / admin。";
      message.classList.add("error");
      password.focus();
      return;
    }
    Studio.setLogin(username.value.trim());
    if (!Studio.getLogin()) {
      message.textContent = "无法保存登录状态，请允许此站点使用 Cookie，并通过 HTTP 访问。";
      message.classList.add("error");
      return;
    }
    location.replace("index.html");
  });
})();
