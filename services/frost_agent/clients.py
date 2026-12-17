"""How the agent talks to the other services.

The agent never imports another service's internals directly. It goes through this one file,
which has two modes (set FG_MODE):

  local  - call the other services' code in-process. No servers, no AWS account.
  cloud  - call the deployed HTTP API at FG_API_BASE_URL (API Gateway + Lambda).

Swapping modes changes nothing else in the agent.
"""

from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request


def mode() -> str:
    return os.getenv("FG_MODE", "local")


# ---------- cloud mode plumbing ----------


def _http(method: str, path: str, params: dict | None = None, body: dict | None = None) -> dict:
    base = os.environ["FG_API_BASE_URL"].rstrip("/")
    url = f"{base}{path}" + (f"?{urllib.parse.urlencode(params)}" if params else "")
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(
        url, data=data, method=method, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.loads(response.read())


# ---------- the operations the agent needs ----------


def create_field(data: dict) -> dict:
    if mode() == "cloud":
        return _http("POST", "/fields", body=data)
    from field_registry import core

    return core.get_store().create(data)


def list_fields() -> list[dict]:
    if mode() == "cloud":
        return _http("GET", "/fields")
    from field_registry import core

    return core.get_store().list()


def get_field(field_id: str) -> dict | None:
    if mode() == "cloud":
        return _http("GET", f"/fields/{field_id}")
    from field_registry import core

    return core.get_store().get(field_id)


def get_forecast(lat: float, lon: float, scenario: str | None = None) -> dict:
    if mode() == "cloud":
        params = {"scenario": scenario} if scenario else {"lat": lat, "lon": lon}
        return _http("GET", "/forecast", params=params)
    from forecast import core

    return core.demo_forecast(scenario, lat, lon) if scenario else core.fetch_forecast(lat, lon)


def evaluate_risk(forecast: dict, crop: str, stage: str, is_recheck: bool = False) -> dict:
    """Returns {"risk": {...}, "decision": "alert" | "recheck" | "ignore"}."""
    if mode() == "cloud":
        body = {"forecast": forecast, "crop": crop, "stage": stage, "is_recheck": is_recheck}
        return _http("POST", "/risk/evaluate", body=body)
    from risk_engine import core

    risk = core.evaluate_frost_risk(forecast, crop, stage)
    return {"risk": risk, "decision": core.decide(risk, is_recheck)}


def send_alert(field: dict, risk: dict, note: str = "") -> dict:
    if mode() == "cloud":
        return _http("POST", "/notify/alert", body={"field": field, "risk": risk, "note": note})
    from notifier import core

    return core.send_frost_alert(field, risk, note)


def send_escalation(field: dict, risk: dict) -> dict:
    if mode() == "cloud":
        return _http("POST", "/notify/escalation", body={"field": field, "risk": risk})
    from notifier import core

    return core.send_escalation(field, risk)


def has_replied(field_id: str) -> bool:
    if mode() == "cloud":
        raise NotImplementedError("reply tracking in cloud mode is on the roadmap")
    from notifier import core

    return core.has_replied(field_id)


def record_reply(field_id: str, text: str) -> None:
    if mode() == "cloud":
        raise NotImplementedError("reply tracking in cloud mode is on the roadmap")
    from notifier import core

    core.record_reply(field_id, text)


def clear_reply(field_id: str) -> None:
    if mode() == "local":
        from notifier import core

        core.clear_reply(field_id)
