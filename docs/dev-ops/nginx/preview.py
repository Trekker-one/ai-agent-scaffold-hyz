"""临时手机预览。仅向持有随机链接的设备提供静态 UI 及三个固定的对话接口。"""

import argparse
import http.client
import ipaddress
import json
import mimetypes
import secrets
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent / "html"
API = {
    "/api/v1/query_ai_agent_config_list": "GET",
    "/api/v1/create_session": "POST",
    "/api/v1/chat_stream": "POST",
}


class Preview(BaseHTTPRequestHandler):
    timeout = 20

    def log_message(self, *_):
        # 避免将预览链接和问题写进日志。
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def respond(self, code, body, mime):
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if self.headers.get("Host") != self.server.host or not path.startswith(self.server.prefix):
            return self.send_error(404)
        path = path[len(self.server.prefix) - 1:]
        if API.get(path) == self.command:
            return self.proxy(path)
        if self.command != "GET":
            return self.send_error(405)
        asset = (ROOT / (path[1:] or "login.html")).resolve()
        if not asset.is_relative_to(ROOT) or not asset.is_file() or asset.suffix not in {".html", ".css", ".js", ".svg", ".woff2", ".txt"}:
            return self.send_error(404)
        self.respond(200, asset.read_bytes(), mimetypes.guess_type(str(asset))[0])

    do_POST = do_GET

    def proxy(self, path):
        body = None
        if self.command == "POST":
            if self.headers.get("Origin", self.server.origin) != self.server.origin:
                return self.send_error(403)
            if self.headers.get_content_type() != "application/json":
                return self.send_error(415)
            size = self.headers.get("Content-Length", "")
            if not size.isdecimal() or len(size) > 6 or not 0 < int(size) <= 262144:
                return self.send_error(413)
            body = self.rfile.read(int(size))
        upstream = http.client.HTTPConnection("127.0.0.1", 8091, timeout=190)
        started = False
        try:
            accept = "text/event-stream" if path.endswith("chat_stream") else "application/json"
            upstream.request(self.command, path, body, {"Content-Type": "application/json", "Accept": accept})
            response = upstream.getresponse()
            self.send_response(response.status)
            self.send_header("Content-Type", response.getheader("Content-Type", accept))
            self.end_headers()
            started = True
            # read1 返回当前已就绪的字节，避免积攒多个 SSE 事件再一次性发给手机。
            while chunk := response.read1(16384):
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        except (OSError, http.client.HTTPException):
            if not started:
                error = {"info": "未能连接 Mac 上的 8091 服务，请检查后端。"}
                self.respond(502, json.dumps(error).encode(), "application/json")
        finally:
            upstream.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bind", required=True, help="本机局域网 IPv4 地址")
    parser.add_argument("--port", default=8088, type=int)
    parser.add_argument("--minutes", default=120, type=int, help="预览有效期（分钟），默认 120")
    args = parser.parse_args()
    ip = ipaddress.IPv4Address(args.bind)
    if not any(ip in ipaddress.ip_network(net) for net in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")):
        parser.error("请指定局域网地址，如 192.168.1.5。")
    if args.minutes < 1:
        parser.error("预览有效期必须大于 0。")
    with ThreadingHTTPServer((str(ip), args.port), Preview) as server:
        server.host = f"{ip}:{server.server_port}"
        server.origin = f"http://{server.host}"
        server.prefix = f"/{secrets.token_urlsafe(16)}/"
        server.timeout = 1
        stop_at = time.monotonic() + 60 * args.minutes
        print(f"手机访问 {server.origin}{server.prefix}login.html", flush=True)
        print(f"链接在 {args.minutes} 分钟后失效。仅用于可信网络，按 Ctrl+C 提前结束。", flush=True)
        try:
            while time.monotonic() < stop_at:
                server.handle_request()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
