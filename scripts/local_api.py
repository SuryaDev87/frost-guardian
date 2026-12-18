"""Run the Frost Guardian Lambda handlers as a local HTTP API (standard library only).

Use this for local development without Docker, SAM, LocalStack, or AWS credentials:
    .venv\\Scripts\\python.exe scripts/local_api.py
Then set VITE_FG_API_BASE_URL=http://127.0.0.1:3000 for the frontend.

Data defaults to local JSON files in .local/ (fields.json and workflow.json).
Set FG_FIELDS_TABLE / FG_STATE_TABLE with a LocalStack endpoint to use DynamoDB instead.
"""

from __future__ import annotations

import json
import logging
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services"))

from frost_agent.env import load_env_file  # noqa: E402

load_env_file(ROOT / ".env")

from field_registry import handler as fields_handler  # noqa: E402
from forecast import handler as forecast_handler  # noqa: E402
from frost_agent import explain as explain_handler  # noqa: E402
from frost_agent import scheduled_handler  # noqa: E402
from notifier import handler as notifier_handler  # noqa: E402
from risk_engine import handler as risk_handler  # noqa: E402

HOST = "127.0.0.1"
PORT = int(os.getenv("FG_LOCAL_API_PORT", "3000"))


def dispatch(method: str, path: str, query: dict, body: bytes) -> tuple[int, object]:
    """Route an HTTP request to the same Lambda handlers SAM would call."""
    text_body = body.decode("utf-8") if body else ""
    route_key = ""
    path_params: dict[str, str] = {}
    target = None

    if path == "/fields":
        route_key = f"{method} /fields"
        target = fields_handler
    elif re.fullmatch(r"/fields/[A-Za-z0-9_-]+", path):
        field_id = path.rsplit("/", 1)[-1]
        path_params = {"field_id": field_id}
        route_key = f"{method} /fields/{{field_id}}"
        target = fields_handler
    elif path == "/forecast":
        route_key = f"{method} /forecast"
        target = forecast_handler
    elif path == "/risk/evaluate":
        route_key = f"{method} /risk/evaluate"
        target = risk_handler
    elif path == "/alerts":
        route_key = f"{method} /alerts"
        target = notifier_handler
    elif re.fullmatch(r"/alerts/[A-Za-z0-9_-]+", path):
        path_params = {"alert_id": path.rsplit("/", 1)[-1]}
        route_key = f"{method} /alerts/{{alert_id}}"
        target = notifier_handler
    elif re.fullmatch(r"/alerts/[A-Za-z0-9_-]+/ack", path):
        path_params = {"alert_id": path.split("/")[2]}
        route_key = f"{method} /alerts/{{alert_id}}/ack"
        target = notifier_handler
    elif re.fullmatch(r"/alerts/[A-Za-z0-9_-]+/escalate", path):
        path_params = {"alert_id": path.split("/")[2]}
        route_key = f"{method} /alerts/{{alert_id}}/escalate"
        target = notifier_handler
    elif path == "/risk-evaluations":
        route_key = f"{method} /risk-evaluations"
        target = notifier_handler
    elif re.fullmatch(r"/risk-evaluations/[A-Za-z0-9_-]+", path):
        path_params = {"field_id": path.rsplit("/", 1)[-1]}
        route_key = f"{method} /risk-evaluations/{{field_id}}"
        target = notifier_handler
    elif path in ("/notify/alert", "/notify/escalation"):
        route_key = f"{method} {path}"
        target = notifier_handler
    elif path == "/reminders":
        route_key = f"{method} /reminders"
        target = notifier_handler
    elif re.fullmatch(r"/reminders/[A-Za-z0-9_-]+", path):
        path_params = {"reminder_id": path.rsplit("/", 1)[-1]}
        route_key = f"{method} /reminders/{{reminder_id}}"
        target = notifier_handler
    elif re.fullmatch(r"/reminders/[A-Za-z0-9_-]+/complete", path):
        path_params = {"reminder_id": path.split("/")[2]}
        route_key = f"{method} /reminders/{{reminder_id}}/complete"
        target = notifier_handler
    elif path == "/notifications":
        route_key = f"{method} /notifications"
        target = notifier_handler
    elif path == "/notifications/test":
        route_key = f"{method} /notifications/test"
        target = notifier_handler
    elif re.fullmatch(r"/notifications/[A-Za-z0-9_-]+/ack", path):
        path_params = {"notification_id": path.split("/")[2]}
        route_key = f"{method} /notifications/{{notification_id}}/ack"
        target = notifier_handler
    elif path == "/scheduled/run":
        route_key = f"{method} /scheduled/run"
        target = scheduled_handler
    elif path == "/scheduled/reminders":
        route_key = f"{method} /scheduled/reminders"
        target = scheduled_handler
    elif path == "/explain":
        route_key = f"{method} /explain"
        target = explain_handler
    else:
        return 404, {"error": "not found"}

    if target is fields_handler and method not in ("GET", "POST", "PATCH", "DELETE"):
        return 405, {"error": "method not allowed"}
    if target is forecast_handler and method != "GET":
        return 405, {"error": "method not allowed"}
    if target is risk_handler and method != "POST":
        return 405, {"error": "method not allowed"}
    if target is notifier_handler:
        allowed = {
            "GET /alerts",
            "POST /alerts",
            "GET /alerts/{alert_id}",
            "POST /alerts/{alert_id}/ack",
            "POST /alerts/{alert_id}/escalate",
            "POST /risk-evaluations",
            "GET /risk-evaluations/{field_id}",
            "POST /notify/alert",
            "POST /notify/escalation",
            "GET /reminders",
            "POST /reminders",
            "DELETE /reminders/{reminder_id}",
            "POST /reminders/{reminder_id}/complete",
            "GET /notifications",
            "POST /notifications",
            "POST /notifications/test",
            "POST /notifications/{notification_id}/ack",
        }
        if route_key not in allowed:
            return 405, {"error": "method not allowed"}
    if target is explain_handler:
        if method != "POST":
            return 405, {"error": "method not allowed"}
        response = explain_handler.lambda_handler({"body": text_body or "{}"})
    elif target is scheduled_handler:
        if method != "POST":
            return 405, {"error": "method not allowed"}
        scheduled_event = json.loads(text_body) if text_body else {}
        if path == "/scheduled/reminders":
            scheduled_event = {**scheduled_event, "reminders_only": True}
        response = scheduled_handler.lambda_handler(scheduled_event)
    else:
        event = {
            "routeKey": route_key,
            "path": path,
            "httpMethod": method,
            "pathParameters": path_params or None,
            "queryStringParameters": query or None,
            "body": text_body or None,
            "headers": {},
        }
        response = target.lambda_handler(event)
    body_out = response.get("body", "")
    try:
        parsed = json.loads(body_out) if isinstance(body_out, str) else body_out
    except json.JSONDecodeError:
        parsed = body_out
    return int(response.get("statusCode", 500)), parsed


class Handler(BaseHTTPRequestHandler):
    def _handle(self, method: str) -> None:
        parsed = urlparse(self.path)
        query = {k: v[-1] for k, v in parse_qs(parsed.query).items()}
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else b""
        if method == "OPTIONS":
            self.send_response(204)
            self._cors()
            self.end_headers()
            return
        try:
            status, payload = dispatch(method, parsed.path, query, body)
        except Exception:
            logging.getLogger(__name__).exception("Unhandled local API error")
            status, payload = 500, {"error": "internal server error"}
        encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self._cors()
        self.end_headers()
        self.wfile.write(encoded)

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")

    def do_PATCH(self):
        self._handle("PATCH")

    def do_DELETE(self):
        self._handle("DELETE")

    def do_OPTIONS(self):
        self._handle("OPTIONS")

    def log_message(self, format, *args):
        # Do not log request paths or bodies: they can contain field ids and contact data.
        return


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Frost Guardian local API listening on http://{HOST}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Stopping local API")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
