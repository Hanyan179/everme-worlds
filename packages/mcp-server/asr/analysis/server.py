"""Local socket only. No credentials, remote endpoints, files or task logging."""

import json
import os
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from socketserver import UnixStreamServer

from recognize import MAX_AUDIO

from .engine import Engine


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_POST(self):
        endpoint = self.path
        if endpoint not in ("/analyze", "/compare", "/enroll", "/text"):
            self.send_error(404)
            return
        try:
            self.connection.settimeout(90)
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= MAX_AUDIO:
                raise ValueError("limit")
            data = self.rfile.read(size)
            if len(data) != size:
                raise ValueError("short")
            if endpoint == "/enroll":
                response = engine.enroll(data)
            elif endpoint == "/text":
                scene, topics, _ = engine.classifier.classify(
                    [{"text": data.decode(), "speaker": 0, "overlap": False}]
                )
                response = {"scene": scene, "topics": topics}
            else:
                response = engine.analyze(data, endpoint == "/compare")
            body = json.dumps(
                response, ensure_ascii=False, allow_nan=False, separators=(",", ":")
            ).encode()
        except (ValueError, RuntimeError, OSError, ArithmeticError, UnicodeError):
            self.send_error(422)
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class Server(UnixStreamServer):
    def handle_error(self, *_):
        pass


if __name__ == "__main__":
    os.umask(0o077)
    path = Path("/run/everme-voice/engine.sock")
    path.unlink(missing_ok=True)
    engine = Engine(Path("/models"))
    with Server(str(path), Handler) as server:
        print("Local audio analysis ready", flush=True)
        server.serve_forever()
