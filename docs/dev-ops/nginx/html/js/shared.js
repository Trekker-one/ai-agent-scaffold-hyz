"use strict";

window.Studio = (() => {
  const cookieName = "ai_agent_login";
  function getLogin() {
    try {
      const entry = document.cookie.split(";").map(item => item.trim()).find(item => item.startsWith(`${cookieName}=`));
      const value = entry && JSON.parse(decodeURIComponent(entry.slice(cookieName.length + 1)));
      return value && typeof value.user === "string" && value.user.trim() ? value : null;
    } catch { return null; }
  }
  function setLogin(user, remember = true) {
    const expiry = remember ? "; Max-Age=604800" : "";
    document.cookie = `${cookieName}=${encodeURIComponent(JSON.stringify({ user, ts: Date.now() }))}${expiry}; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  }
  function logout() {
    document.cookie = `${cookieName}=; Max-Age=0; Path=/; SameSite=Lax`;
    location.replace("login.html");
  }
  document.getElementById("help").addEventListener("click", () => document.getElementById("helpDialog").showModal());
  return { getLogin, setLogin, logout };
})();
