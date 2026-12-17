"""Nightly scheduler: check every registered field in the evening, then recheck.

Standard library only. The clock and sleep function are injectable so tests never wait.
"""

from __future__ import annotations

import json
import time
from collections.abc import Callable
from datetime import datetime, timedelta
from datetime import time as dt_time

from . import clients, pipeline


def _parse_clock(value: str) -> dt_time:
    try:
        return datetime.strptime(value, "%H:%M").time()
    except ValueError as exc:
        raise ValueError(f"invalid time '{value}', use HH:MM (24-hour)") from exc


def _emit(field_id: str, phase: str, decision: str, timestamp: str, **extra) -> dict:
    event = {"field_id": field_id, "phase": phase, "decision": decision, "timestamp": timestamp}
    event.update(extra)
    print(json.dumps(event, ensure_ascii=False))
    return event


def _wait_until(
    target: dt_time,
    now_fn: Callable[[], datetime],
    sleep_fn: Callable[[float], None],
) -> None:
    now = now_fn()
    target_dt = datetime.combine(now.date(), target)
    if target_dt < now:
        target_dt += timedelta(days=1)
    while True:
        remaining = (target_dt - now_fn()).total_seconds()
        if remaining <= 0:
            return
        sleep_fn(remaining)


def _run_phase(
    fields: list[dict],
    scenario: str | None,
    is_recheck: bool,
    phase: str,
    wait_seconds: int,
    now_fn: Callable[[], datetime],
) -> tuple[list[dict], list[dict]]:
    events: list[dict] = []
    recheck_fields: list[dict] = []
    for field in fields:
        field_id = field.get("field_id", "unknown")
        try:
            summary = pipeline.run_check(
                field,
                scenario=scenario,
                is_recheck=is_recheck,
                wait_seconds=wait_seconds,
            )
        except Exception as exc:  # one bad field must not stop the others
            timestamp = now_fn().isoformat(timespec="seconds")
            events.append(_emit(field_id, phase, "error", timestamp, error=str(exc)))
            continue
        decision = summary["decision"]
        timestamp = now_fn().isoformat(timespec="seconds")
        events.append(_emit(field_id, phase, decision, timestamp))
        if not is_recheck and decision == "recheck":
            recheck_fields.append(field)
    return events, recheck_fields


def run_nightly(
    evening: str = "17:00",
    recheck: str = "22:00",
    scenario: str | None = None,
    wait_seconds: int = 2700,
    once: bool = False,
    now_fn: Callable[[], datetime] | None = None,
    sleep_fn: Callable[[float], None] | None = None,
) -> list[dict]:
    """Check all fields at the evening time, then recheck only the 'recheck' fields.

    With once=True, skip both the wait between phases and the reply wait inside
    pipeline.run_check. Both are skipped so demos and tests never wait.
    """
    now_fn = now_fn or datetime.now
    sleep_fn = sleep_fn or time.sleep
    evening_time = _parse_clock(evening)
    recheck_time = _parse_clock(recheck)
    reply_wait = 0 if once else wait_seconds

    if not once:
        _wait_until(evening_time, now_fn, sleep_fn)
    events, to_recheck = _run_phase(
        clients.list_fields(), scenario, False, "evening", reply_wait, now_fn
    )
    if not to_recheck:
        return events
    if not once:
        _wait_until(recheck_time, now_fn, sleep_fn)
    recheck_events, _ = _run_phase(to_recheck, scenario, True, "recheck", reply_wait, now_fn)
    return events + recheck_events
