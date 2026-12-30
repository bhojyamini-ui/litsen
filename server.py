"""Litsen local prototype. Run: python server.py"""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse
import json
import secrets
import threading
import time
import os

ROOT = Path(__file__).resolve().parent
lock = threading.RLock()
users = {}
posts = []
requests = {}
messages = {}
signals = {}
topics = {"Loneliness", "Stress", "Relationships", "Anxiety", "Other"}
ice_servers = json.loads(os.environ.get("LITSEN_ICE_SERVERS", '[{"urls":"stun:stun.l.google.com:19302"}]'))


class Handler(BaseHTTPRequestHandler):
    def reply(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        static = {"/litsen-mint-192.png": ("icon-192.png", "image/png"),
                  "/litsen-mint-512.png": ("icon-512.png", "image/png"),
                  "/litsen-mint-touch.png": ("apple-touch-icon.png", "image/png"),
                  "/litsen-mint-maskable.png": ("litsen-mint-maskable.png", "image/png"),"/litsen-hands-192.png": ("icon-192.png", "image/png"),
                  "/litsen-hands-512.png": ("icon-512.png", "image/png"),
                  "/litsen-hands-touch.png": ("apple-touch-icon.png", "image/png"),
                  "/litsen-hands-maskable.png": ("litsen-hands-maskable.png", "image/png"),
                  "/background.jpg": ("background.jpg", "image/jpeg"),
                  "/sun.jpg": ("sun.jpg", "image/jpeg"),
                  "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
                  "/sw.js": ("sw.js", "text/javascript; charset=utf-8"),
                  "/icon-192.png": ("icon-192.png", "image/png"),
                  "/icon-512.png": ("icon-512.png", "image/png"),
                  "/apple-touch-icon.png": ("apple-touch-icon.png", "image/png")}
        if urlparse(self.path).path in static:
            filename, content_type = static[urlparse(self.path).path]
            body = (ROOT / filename).read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.end_headers()
            self.wfile.write(body)
            return
        if urlparse(self.path).path == "/app.js":
            body = (ROOT / "app.js").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript; charset=utf-8")
            self.end_headers()
            self.wfile.write(body)
            return
        if urlparse(self.path).path not in ("/", "/Litsen.html", "/install"):
            self.send_error(404)
            return
        body = (ROOT / "Litsen.html").read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size > 20000:
                return self.reply({"error": "Request too large"}, 413)
            data = json.loads(self.rfile.read(size))
            with lock:
                result = self.dispatch(urlparse(self.path).path, data)
            self.reply(result)
        except (ValueError, KeyError, TypeError) as exc:
            self.reply({"error": str(exc)}, 400)

    def dispatch(self, path, data):
        if path == "/api/join":
            name = str(data.get("name", "")).strip()
            if not 3 <= len(name) <= 24:
                raise ValueError("Choose a name of 3–24 characters.")
            if any(u["name"].lower() == name.lower() for u in users.values()):
                raise ValueError("That name is already in use.")
            token = secrets.token_urlsafe(24)
            users[token] = {"name": name, "id": secrets.token_hex(12)}
            signals[token] = []
            return {"token": token, "name": name}
        token = data.get("token")
        if token not in users:
            raise ValueError("Please join the community again.")
        name = users[token]["name"]
        if path == "/api/state":
            incoming = signals[token][:]
            signals[token].clear()
            own = [r for r in requests.values() if token in (r["from"], r["to"])]
            peers = {users[r[k]]["id"]: users[r[k]]["name"] for r in own for k in ("from", "to") if r[k] != token}
            visible = [{"id": r["id"], "from": r["from"] == token,
                        "peer": users[r["to"] if r["from"] == token else r["from"]]["id"],
                        "status": r["status"]} for r in own]
            public_messages = {}
            for key, value in messages.items():
                pair = key.split("|")
                if token in pair:
                    public_key = "|".join(sorted(users[t]["id"] for t in pair))
                    public_messages[public_key] = value
            return {"posts": [{k: v for k, v in p.items() if k != "owner"} for p in posts],
                    "requests": visible, "peers": peers,
                    "messages": public_messages, "signals": incoming,
                    "self": users[token]["id"], "iceServers": ice_servers}
        if path == "/api/post":
            title = str(data.get("title", "")).strip()[:80]
            body = str(data.get("body", "")).strip()[:800]
            topic = data.get("topic")
            if not title or not body or topic not in topics:
                raise ValueError("Please complete the post.")
            posts.insert(0, {"id": secrets.token_hex(8), "owner": token, "name": name,
                              "title": title, "body": body, "topic": topic, "time": "Recently"})
        elif path == "/api/request":
            post = next((p for p in posts if p["id"] == data["post"]), None)
            if not post or post["owner"] == token:
                raise ValueError("This buddy is unavailable.")
            peer = post["owner"]
            if not any({r["from"], r["to"]} == {token, peer} and r["status"] != "declined"
                       for r in requests.values()):
                rid = secrets.token_hex(8)
                requests[rid] = {"id": rid, "from": token, "to": peer, "status": "pending"}
        elif path == "/api/respond":
            r = requests[data["id"]]
            if r["to"] != token or r["status"] != "pending":
                raise ValueError("Request unavailable.")
            r["status"] = "accepted" if data["accept"] else "declined"
        elif path in ("/api/message", "/api/signal"):
            peer = next((t for t, u in users.items() if u["id"] == data["peer"]), None)
            if not peer:
                raise ValueError("Buddy unavailable.")
            if not any({r["from"], r["to"]} == {token, peer} and r["status"] == "accepted"
                       for r in requests.values()):
                raise ValueError("An accepted buddy request is required.")
            if path == "/api/message":
                body = str(data.get("body", "")).strip()[:1000]
                if body:
                    key = "|".join(sorted((token, peer)))
                    messages.setdefault(key, []).append({"name": name, "body": body})
            else:
                signals[peer].append({"peer": users[token]["id"], "name": name, "signal": data["signal"]})
        else:
            raise ValueError("Unknown action.")
        return {"ok": True}


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    print(f"Litsen prototype: http://localhost:{port}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
