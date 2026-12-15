"""A deliberately bad AI service, for testing Obhoy's fallbacks.

    python slow_ai.py 8099 slow     answers every call after 5 seconds
    python slow_ai.py 8099 wrong    answers at once, with nonsense

Start the app with:  npm run offline -- --ai-url http://127.0.0.1:8099
The app must give up within 2 seconds (or reject the nonsense), use its own
estimates, and say so on screen. Then run the browser tests as usual."""

import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8099
MODE = sys.argv[2] if len(sys.argv) > 2 else "slow"


class Handler(BaseHTTPRequestHandler):
    def _answer(self, body: dict) -> None:
        if MODE == "slow":
            time.sleep(5)
        data = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):  # noqa: N802
        self._answer({"ok": True})

    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("content-length", 0))
        self.rfile.read(length)
        # Wrong on purpose: an unknown type, a confidence above 1, a wrong-length bed list.
        self._answer({"type": "flu", "urgency": "soon", "confidence": 7, "reasons": "x", "p_free": [2.5], "forecasts": [{"district": 1}]})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    print(f"bad AI ({MODE}) on http://127.0.0.1:{PORT}")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
