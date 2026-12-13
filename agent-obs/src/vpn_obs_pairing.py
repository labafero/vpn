"""One-time local callback used to finish the VPN account pairing flow."""

from __future__ import annotations

import json
import queue
import secrets
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from vpn_obs_state import PAIRING_FIELDS


MONITOR_URL = "https://vpn-monitor.labafero.com"


class PairingServer:
    def __init__(self):
        self.state = secrets.token_urlsafe(32)
        self.result = queue.Queue(maxsize=1)
        expected_origin = MONITOR_URL
        result_queue = self.result
        pairing_state = self.state

        class Handler(BaseHTTPRequestHandler):
            def _cors(self):
                self.send_header("Access-Control-Allow-Origin", expected_origin)
                self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type")
                self.send_header("Vary", "Origin")

            def do_OPTIONS(self):
                if self.headers.get("Origin") != expected_origin:
                    self.send_error(403)
                    return
                self.send_response(204)
                self._cors()
                self.end_headers()

            def do_POST(self):
                if self.path != "/pair" or self.headers.get("Origin") != expected_origin:
                    self.send_error(403)
                    return
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                    if not 1 <= length <= 12000:
                        raise ValueError("invalid body length")
                    body = json.loads(self.rfile.read(length))
                    required = PAIRING_FIELDS | {"state"}
                    if set(body) != required or body["state"] != pairing_state:
                        raise ValueError("invalid pairing state")
                    if not all(isinstance(body[key], str) and body[key] for key in required - {"state"}):
                        raise ValueError("invalid pairing fields")
                    result_queue.put_nowait(body)
                except (ValueError, json.JSONDecodeError, queue.Full):
                    self.send_error(400)
                    return
                self.send_response(200)
                self._cors()
                self.send_header("Content-Length", "0")
                self.end_headers()

            def log_message(self, _format, *_args):
                return

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    @property
    def port(self):
        return self.server.server_address[1]

    def start(self):
        self.thread.start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()
