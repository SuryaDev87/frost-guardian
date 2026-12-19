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
import urllib.error
import urllib.parse
import urllib.request


class ClientError(RuntimeError):
    """Raised when a service call fails in cloud mode."""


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
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as exc:
        try:
            detail = json.loads(exc.read()).get("error", str(exc))
        except Exception:
            detail = str(exc)
        raise ClientError(detail) from exc
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        raise ClientError(f"service request failed: {type(exc).__name__}") from exc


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


def evaluate_risk(
    forecast: dict, crop: str, stage: str, is_recheck: bool = False, field_id: str | None = None
) -> dict:
    """Returns {"risk": {...}, "decision": "alert" | "recheck" | "ignore"}."""
    if mode() == "cloud":
        body = {
            "forecast": forecast,
            "crop": crop,
            "stage": stage,
            "is_recheck": is_recheck,
        }
        if field_id:
            body["field_id"] = field_id
        return _http("POST", "/risk/evaluate", body=body)
    from risk_engine import core

    risk = core.evaluate_frost_risk(forecast, crop, stage, field_id=field_id)
    decision = core.decide(risk, is_recheck)
    return {
        "risk": risk,
        "decision": decision,
        "risk_level": "warning"
        if risk["score"] >= 70
        else "watch"
        if risk["score"] >= 40
        else "safe",
    }


def create_alert(
    field: dict,
    risk: dict,
    decision: str,
    note: str = "",
    cycle_key: str | None = None,
    wait_seconds: float | None = None,
    owner_id: str | None = None,
    now_fn=None,
) -> dict:
    if mode() == "cloud":
        body = {"field": field, "risk": risk, "decision": decision, "note": note}
        if cycle_key:
            body["cycle_key"] = cycle_key
        return _http("POST", "/alerts", body=body)
    from notifier import core

    return core.create_alert(
        field,
        risk,
        decision,
        note,
        cycle_key=cycle_key,
        wait_seconds=wait_seconds,
        owner_id=owner_id or field.get("owner_id"),
        now_fn=now_fn,
    )


def list_alerts(field_id: str | None = None) -> list[dict]:
    if mode() == "cloud":
        params = {"field_id": field_id} if field_id else None
        return _http("GET", "/alerts", params=params).get("alerts", [])
    from notifier import core

    return [core.public_alert(r) for r in core.list_alert_records(field_id)]


def acknowledge_alert(alert_id: str, text: str = "", source: str = "api") -> dict:
    if mode() == "cloud":
        result = _http(
            "POST",
            f"/alerts/{alert_id}/ack",
            body={"text": text, "source": source},
        )
        return result
    from notifier import core

    return core.public_alert(core.record_acknowledgement(alert_id, text=text, source=source))


def escalate_alert(alert_id: str) -> dict:
    if mode() == "cloud":
        result = _http("POST", f"/alerts/{alert_id}/escalate", body={})
        if not result.get("escalated"):
            raise ClientError("escalation was not sent")
        return result
    from notifier import core

    record = core.escalate_alert(alert_id)
    if not record.get("escalated"):
        raise ClientError("escalation was not sent")
    return core.public_alert(record)


def save_risk_evaluation(
    field_id: str,
    evaluation: dict,
    context: dict | None = None,
    owner_id: str | None = None,
) -> dict:
    if mode() == "cloud":
        return _http(
            "POST",
            "/risk-evaluations",
            body={"field_id": field_id, "evaluation": evaluation, "context": context or {}},
        )
    from notifier import core

    return core.save_risk_evaluation(field_id, evaluation, context, owner_id=owner_id)


def get_risk_evaluation(field_id: str) -> dict | None:
    if mode() == "cloud":
        try:
            return _http("GET", f"/risk-evaluations/{field_id}")
        except ClientError as exc:
            if "not found" in str(exc).lower():
                return None
            raise
    from notifier import core

    return core.get_risk_evaluation(field_id)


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
        alerts = list_alerts(field_id)
        latest = alerts[0] if alerts else None
        return bool(latest and latest.get("acknowledgement_status") == "acknowledged")
    from notifier import core

    return core.has_replied(field_id)


def record_reply(field_id: str, text: str) -> None:
    if mode() == "cloud":
        alerts = list_alerts(field_id)
        if not alerts:
            raise ClientError("no alert exists for this field")
        acknowledge_alert(alerts[0]["id"], text=text, source="reply")
        return
    from notifier import core

    core.record_reply(field_id, text)


def clear_reply(field_id: str) -> None:
    if mode() == "local":
        from notifier import core

        core.clear_reply(field_id)
    # Cloud mode keeps acknowledgement history on alert records; a new cycle has a new alert.


def create_reminder(field_id: str, interval_hours: int, message: str = "") -> dict:
    if mode() == "cloud":
        body: dict[str, object] = {"field_id": field_id, "interval_hours": interval_hours}
        if message:
            body["message"] = message
        return _http("POST", "/reminders", body=body)
    from notifier import core

    return core.create_reminder(field_id, interval_hours, message=message)


def list_reminders(field_id: str | None = None) -> list[dict]:
    if mode() == "cloud":
        params = {"field_id": field_id} if field_id else None
        return _http("GET", "/reminders", params=params).get("reminders", [])
    from notifier import core

    return core.list_reminders(field_id)


def cancel_reminder(reminder_id: str) -> dict:
    if mode() == "cloud":
        return _http("DELETE", f"/reminders/{reminder_id}")
    from notifier import core

    core.cancel_reminder(reminder_id)
    return {"cancelled": True, "reminder_id": reminder_id}


def complete_reminder(
    reminder_id: str,
    checked_at: str,
    risk_level: str | None,
    decision: str | None,
    score: float | None,
    check_status: str = "ok",
) -> dict:
    body = {
        "checked_at": checked_at,
        "risk_level": risk_level,
        "decision": decision,
        "score": score,
        "check_status": check_status,
    }
    if mode() == "cloud":
        return _http("POST", f"/reminders/{reminder_id}/complete", body=body)
    from notifier import core

    return core.complete_reminder(
        reminder_id,
        checked_at=checked_at,
        risk_level=risk_level,
        decision=decision,
        score=score,
        check_status=check_status,
    )


def create_notification(
    field_id: str | None = None,
    notification_type: str = "reminder",
    title: str = "",
    message: str = "",
    risk_level: str | None = None,
    decision: str | None = None,
    recommendation: str | None = None,
    alert_id: str | None = None,
    field_name: str | None = None,
    crop: str | None = None,
    custom_note: str | None = None,
    parent_name: str | None = None,
    child_name: str | None = None,
    worst_hour: str | None = None,
    min_temp_c: float | None = None,
    score: float | None = None,
    check_status: str | None = None,
    notification_id: str | None = None,
    owner_id: str | None = None,
) -> dict:
    body = {
        "field_id": field_id,
        "type": notification_type,
        "title": title,
        "message": message,
        "risk_level": risk_level,
        "decision": decision,
        "recommendation": recommendation,
        "alert_id": alert_id,
        "field_name": field_name,
        "crop": crop,
        "custom_note": custom_note,
        "parent_name": parent_name,
        "child_name": child_name,
        "worst_hour": worst_hour,
        "min_temp_c": min_temp_c,
        "score": score,
        "check_status": check_status,
        "notification_id": notification_id,
    }
    if mode() == "cloud":
        return _http("POST", "/notifications", body=body)
    from notifier import core

    return core.create_notification(
        field_id=field_id,
        notification_type=notification_type,
        title=title,
        message=message,
        risk_level=risk_level,
        decision=decision,
        recommendation=recommendation,
        alert_id=alert_id,
        field_name=field_name,
        crop=crop,
        custom_note=custom_note,
        parent_name=parent_name,
        child_name=child_name,
        worst_hour=worst_hour,
        min_temp_c=min_temp_c,
        score=score,
        check_status=check_status,
        notification_id=notification_id,
        owner_id=owner_id,
    )


def list_notifications(field_id: str | None = None) -> dict:
    if mode() == "cloud":
        params = {"field_id": field_id} if field_id else None
        return _http("GET", "/notifications", params=params)
    from notifier import core

    return core.list_notification_feed(field_id)


def create_test_notification(
    field_id: str | None = None, field_name: str | None = None, message: str = ""
) -> dict:
    if mode() == "cloud":
        body = {"field_id": field_id, "field_name": field_name, "message": message}
        return _http("POST", "/notifications/test", body=body)
    from notifier import core

    return core.create_notification(
        field_id=field_id,
        notification_type="test",
        title="Test notification",
        message=message
        or (
            "This is a test in-app notification from Frost Guardian. "
            "It was stored in the app inbox; no external message was sent."
        ),
        field_name=field_name,
    )


def acknowledge_notification(notification_id: str, text: str = "", source: str = "api") -> dict:
    if mode() == "cloud":
        return _http(
            "POST",
            f"/notifications/{notification_id}/ack",
            body={"text": text, "source": source},
        )
    from notifier import core

    return core.acknowledge_feed_item(notification_id, text=text, source=source)
