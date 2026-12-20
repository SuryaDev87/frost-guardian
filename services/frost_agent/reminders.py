"""Processes field reminders that are due.

A reminder is a scheduled recheck, not a promise that frost will occur. For each due
reminder this module:

  1. Fetches fresh weather for the field's coordinates.
  2. Runs the deterministic risk engine.
  3. Saves the new evaluation.
  4. Uses the existing alert workflow when the decision is `alert`.
  5. Stores an in-app notification with the updated risk and recommended action when the
     result is new or materially changed.
  6. Advances the reminder to its next due time (UTC).

Weather failures are reported honestly as unavailable and never as safe.
"""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime

from . import clients


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _notification_id(field_id: str, due_at: str) -> str:
    digest = hashlib.sha256(f"{field_id}|{due_at}".encode()).hexdigest()[:16]
    return "nt_" + digest


def _risk_level(risk: dict, evaluation: dict) -> str:
    level = risk.get("risk_level") or evaluation.get("risk_level")
    if level in ("low", "moderate", "high", "critical"):
        return str(level)
    try:
        score = float(risk.get("score", 0))
    except (TypeError, ValueError):
        return "unknown"
    if score >= 90:
        return "critical"
    if score >= 70:
        return "high"
    if score >= 40:
        return "moderate"
    return "low"


def _material_change(
    reminder: dict, risk_level: str, score: float | None, check_status: str
) -> bool:
    """True when a notification is useful: first result, level change or worse score."""
    prev_status = reminder.get("last_check_status")
    if check_status != "ok":
        return prev_status != check_status
    if not reminder.get("last_risk_level"):
        return True
    if reminder.get("last_risk_level") != risk_level:
        return True
    prev_score = reminder.get("last_score")
    if prev_score is None or score is None:
        return True
    try:
        return float(score) >= float(prev_score) + 10
    except (TypeError, ValueError):
        return True


def _reminder_message(
    risk: dict, risk_level: str, recommendation: str | None, custom_note: str | None = None
) -> str:
    low = risk.get("min_temp_c")
    worst = risk.get("worst_hour") or "the forecast window"
    score = risk.get("score")
    low_text = f"{float(low):.1f}°C" if isinstance(low, (int, float)) else "unknown"
    parts = []
    if custom_note:
        parts.append(f"Reminder note: {custom_note}.")
    parts.extend(
        [
            f"Scheduled field check: {risk_level} frost risk (score {score}).",
            f"Forecast low {low_text} around {worst}.",
        ]
    )
    if recommendation:
        parts.append(f"Suggested action: {recommendation}")
    parts.append("This is a scheduled recheck, not a guarantee that frost will occur.")
    return " ".join(parts)


def process_due_reminders(
    scenario: str | None = None,
    now_fn=None,
    clients_module=None,
    force: bool = False,
) -> list[dict]:
    """Process every reminder due at the current UTC time. Returns event records.

    `force=True` is for local development only: it runs active reminders even before
    their due time. The dev API and CLI guard this option.
    """
    api = clients_module or clients
    now = now_fn() if now_fn else datetime.now(UTC)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    now_iso = now.isoformat()
    events: list[dict] = []
    try:
        reminders = api.list_reminders()
    except Exception as exc:
        return [
            {
                "phase": "reminder",
                "decision": "error",
                "error": f"{type(exc).__name__}: {exc}",
                "timestamp": now_iso,
            }
        ]

    for reminder in reminders:
        due_at = _parse_iso(reminder.get("due_at"))
        if not force and (due_at is None or due_at > now):
            continue
        field_id = str(reminder.get("field_id") or "")
        reminder_id = str(reminder.get("id") or "")
        event = {
            "phase": "reminder",
            "field_id": field_id,
            "reminder_id": reminder_id,
            "due_at": reminder.get("due_at"),
            "timestamp": now_iso,
        }
        try:
            field = api.get_field(field_id)
            if not field:
                api.cancel_reminder(reminder_id)
                event["decision"] = "field_missing"
                events.append(event)
                continue

            try:
                forecast = api.get_forecast(field["lat"], field["lon"], scenario)
                evaluation = api.evaluate_risk(
                    forecast,
                    field["crop"],
                    field["stage"],
                    False,
                    field_id=field_id,
                )
            except Exception as exc:
                # Missing or unusable weather must be reported honestly, never as safe.
                event["decision"] = "unavailable"
                event["check_status"] = "unavailable"
                event["error_type"] = type(exc).__name__
                if _material_change(reminder, "unknown", None, "unavailable"):
                    notification = api.create_notification(
                        field_id=field_id,
                        notification_type="reminder",
                        title="Weather update unavailable",
                        message=(
                            "Weather data is unavailable for this field, so frost risk was "
                            "not evaluated. Do not assume the crop is safe. Check again later "
                            "or look at the weather yourself. This is a scheduled recheck."
                        ),
                        risk_level="unknown",
                        decision="unknown",
                        recommendation=("Weather data is missing. Do not treat the crop as safe."),
                        field_name=field.get("name") or field.get("crop"),
                        crop=field.get("crop"),
                        check_status="unavailable",
                        notification_id=_notification_id(field_id, str(reminder.get("due_at"))),
                        owner_id=field.get("owner_id") or reminder.get("owner_id"),
                    )
                    event["notification_id"] = notification.get("id")
                    event["duplicate_notification"] = bool(notification.get("duplicate"))
                event["reminder"] = api.complete_reminder(
                    reminder_id,
                    checked_at=now_iso,
                    risk_level="unknown",
                    decision="unknown",
                    score=None,
                    check_status="unavailable",
                )
                events.append(event)
                continue

            risk = evaluation.get("risk") or {}
            decision = evaluation.get("decision")
            risk_level = _risk_level(risk, evaluation)
            score = risk.get("score")
            api.save_risk_evaluation(
                field_id,
                evaluation,
                context={
                    "phase": "reminder",
                    "reminder_id": reminder_id,
                    "scenario": scenario or "live",
                },
                owner_id=field.get("owner_id") or reminder.get("owner_id"),
            )

            alert_id = None
            duplicate_alert = False
            if risk_level in ("high", "critical"):
                record = api.create_alert(
                    field,
                    risk,
                    "alert",
                    cycle_key=risk.get("worst_hour") or None,
                    owner_id=field.get("owner_id") or reminder.get("owner_id"),
                )
                alert_id = record.get("id")
                duplicate_alert = bool(record.get("duplicate"))

            event["decision"] = decision
            event["risk_level"] = risk_level
            event["score"] = score
            if alert_id:
                event["alert_id"] = alert_id
                event["duplicate_alert"] = duplicate_alert

            recommendations = risk.get("recommendations") or []
            recommendation = recommendations[0] if recommendations else risk.get("advice_note")
            custom_note = str(reminder.get("message") or "").strip() or None
            if _material_change(reminder, risk_level, score, "ok") or custom_note:
                notification = api.create_notification(
                    field_id=field_id,
                    notification_type="reminder",
                    title=f"Frost risk update: {risk_level}",
                    message=_reminder_message(risk, risk_level, recommendation, custom_note),
                    risk_level=risk_level,
                    decision=decision,
                    recommendation=recommendation,
                    alert_id=alert_id,
                    field_name=field.get("name") or field.get("crop"),
                    crop=field.get("crop"),
                    custom_note=custom_note,
                    worst_hour=risk.get("worst_hour"),
                    min_temp_c=risk.get("min_temp_c"),
                    score=score,
                    check_status="ok",
                    notification_id=_notification_id(field_id, str(reminder.get("due_at"))),
                    owner_id=field.get("owner_id") or reminder.get("owner_id"),
                )
                event["notification_id"] = notification.get("id")
                event["duplicate_notification"] = bool(notification.get("duplicate"))

            event["reminder"] = api.complete_reminder(
                reminder_id,
                checked_at=now_iso,
                risk_level=risk_level,
                decision=decision,
                score=score,
                check_status="ok",
            )
            events.append(event)
        except Exception as exc:
            event["decision"] = "error"
            event["error"] = f"{type(exc).__name__}: {exc}"
            events.append(event)
    return events
