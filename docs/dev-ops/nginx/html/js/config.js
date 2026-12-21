window.APP_CONFIG = {
  // 本机兼容独立静态服务器。手机预览和反向代理相对当前页面请求同源 API。
  API_BASE: ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) ? "http://127.0.0.1:8091" : ".",
  REQUEST_TIMEOUT_MS: 180000,
};
