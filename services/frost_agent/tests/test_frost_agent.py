import json

import pytest
from frost_agent import clients, pipeline


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_MODE", "local")
    monkeypatch.setenv("FG_NOTIFY_CHANNEL", "outbox")
    monkeypatch.delenv("FG_FIELDS_TABLE", raising=False)
    return tmp_path


@pytest.fixture
def tools():
    """Agent tools need the optional Strands package; skip these tests without it."""
    return pytest.importorskip("frost_agent.tools")


@pytest.fixture
def field():
    return clients.create_field(
        {
            "child_name": "Aarav",
            "parent_name": "Papa",
            "crop": "mustard",
            "stage": "flowering",
            "lat": 26.2,
            "lon": 78.1,
        }
    )


def kinds(tmp_path):
    return sorted(p.name.split("-")[-1] for p in (tmp_path / "outbox").glob("*.json"))


def test_frost_night_without_reply_escalates(field, tmp_path):
    summary = pipeline.run_check(field, scenario="frost")
    assert summary["decision"] == "alert"
    assert [list(e)[0] for e in summary["events"]] == ["alert_sent", "escalated_to_child"]
    assert kinds(tmp_path) == ["alert.json", "escalation.json"]


def test_frost_night_with_reply_does_not_escalate(field, tmp_path):
    summary = pipeline.run_check(field, scenario="frost", simulate_reply="paani de diya")
    assert summary["events"][-1] == {"acknowledged": True}
    assert kinds(tmp_path) == ["alert.json"]


def test_mild_night_sends_nothing(field, tmp_path):
    summary = pipeline.run_check(field, scenario="mild")
    assert summary["decision"] == "ignore" and summary["events"] == []
    assert not (tmp_path / "outbox").exists()


def test_tools_run_the_same_flow(field, tmp_path, monkeypatch, tools):
    monkeypatch.setenv("FG_REPLY_WAIT_SECONDS", "0")
    risk = json.loads(tools.get_frost_risk(field["field_id"], scenario="frost"))
    assert risk["decision"] == "alert"
    tools.send_alert_to_parent(field["field_id"])
    assert json.loads(tools.check_parent_reply(field["field_id"])) == {"replied": False}
    tools.escalate_to_child(field["field_id"])
    assert kinds(tmp_path) == ["alert.json", "escalation.json"]


def test_tools_refuse_to_alert_before_checking_risk(field, tmp_path, tools):
    tools._last_risk.clear()
    result = json.loads(tools.send_alert_to_parent(field["field_id"]))
    assert result["allowed"] is False
    assert "no risk evaluation" in result["error"]
    assert not (tmp_path / "outbox").exists()


def test_tools_alert_when_decision_is_alert(field, tmp_path, tools):
    risk = json.loads(tools.get_frost_risk(field["field_id"], scenario="frost"))
    assert risk["decision"] == "alert"
    result = json.loads(tools.send_alert_to_parent(field["field_id"]))
    assert "error" not in result
    assert kinds(tmp_path) == ["alert.json"]


def test_tools_refuse_alert_when_notifier_reports_failure(field, tmp_path, monkeypatch, tools):
    monkeypatch.setenv("FG_REPLY_WAIT_SECONDS", "0")
    tools.get_frost_risk(field["field_id"], scenario="frost")
    monkeypatch.setattr(
        tools.clients,
        "create_alert",
        lambda *args, **kwargs: {
            "channel": "telegram",
            "kind": "alert",
            "to": "123",
            "ok": False,
            "delivery_status": "failed",
        },
    )
    result = json.loads(tools.send_alert_to_parent(field["field_id"]))
    assert result["allowed"] is False
    assert result["delivered"] is False
    assert "delivery was not confirmed" in result["error"]
    assert not (tmp_path / "outbox").exists()
    escalated = json.loads(tools.escalate_to_child(field["field_id"]))
    assert escalated["allowed"] is False
    assert "no alert has been sent" in escalated["error"]


def test_tools_refuse_alert_when_notifier_raises(field, tmp_path, monkeypatch, tools):
    tools.get_frost_risk(field["field_id"], scenario="frost")

    def fail(*args, **kwargs):
        raise RuntimeError("network down")

    monkeypatch.setattr(tools.clients, "create_alert", fail)
    result = json.loads(tools.send_alert_to_parent(field["field_id"]))
    assert result["allowed"] is False
    assert result["delivered"] is False
    assert "network down" in result["error"]
    assert not (tmp_path / "outbox").exists()
    escalated = json.loads(tools.escalate_to_child(field["field_id"]))
    assert escalated["allowed"] is False
    assert "no alert has been sent" in escalated["error"]


def test_tools_refuse_alert_when_outbox_result_has_no_file(field, tmp_path, monkeypatch, tools):
    tools.get_frost_risk(field["field_id"], scenario="frost")
    monkeypatch.setattr(
        tools.clients,
        "create_alert",
        lambda *args, **kwargs: {"channel": "outbox", "kind": "alert", "to": "Papa"},
    )
    result = json.loads(tools.send_alert_to_parent(field["field_id"]))
    assert result["allowed"] is False
    assert result["delivered"] is False
    assert not (tmp_path / "outbox").exists()


def test_tools_refuse_alert_when_decision_is_recheck(field, tmp_path, monkeypatch, tools):
    monkeypatch.setattr(
        tools.clients,
        "evaluate_risk",
        lambda *args, **kwargs: {
            "risk": {"score": 45, "confidence": "low", "min_temp_c": 1.0, "worst_hour": ""},
            "decision": "recheck",
        },
    )
    result = json.loads(tools.get_frost_risk(field["field_id"], scenario="frost"))
    assert result["decision"] == "recheck"
    refused = json.loads(tools.send_alert_to_parent(field["field_id"]))
    assert refused["allowed"] is False
    assert refused["decision"] == "recheck"
    assert "recheck" in refused["error"]
    assert not (tmp_path / "outbox").exists()


def test_tools_refuse_alert_when_decision_is_ignore(field, tmp_path, tools):
    risk = json.loads(tools.get_frost_risk(field["field_id"], scenario="mild"))
    assert risk["decision"] == "ignore"
    refused = json.loads(tools.send_alert_to_parent(field["field_id"]))
    assert refused["allowed"] is False
    assert refused["decision"] == "ignore"
    assert "ignore" in refused["error"]
    assert not (tmp_path / "outbox").exists()


def test_risk_state_is_scoped_to_one_field(field, tmp_path, tools):
    other = clients.create_field(
        {
            "child_name": "Meera",
            "parent_name": "Maa",
            "crop": "wheat",
            "stage": "tillering",
            "lat": 26.3,
            "lon": 78.2,
        }
    )
    alert_risk = json.loads(tools.get_frost_risk(field["field_id"], scenario="frost"))
    assert alert_risk["decision"] == "alert"
    refused = json.loads(tools.send_alert_to_parent(other["field_id"]))
    assert refused["allowed"] is False
    assert "no risk evaluation" in refused["error"]
    assert not (tmp_path / "outbox").exists()


def test_unknown_field(field, tools):
    assert "error" in json.loads(tools.get_frost_risk("doesnotexist"))


def test_escalate_refused_without_risk_evaluation(field, tmp_path, tools):
    result = json.loads(tools.escalate_to_child(field["field_id"]))
    assert result["allowed"] is False
    assert "no risk evaluation" in result["error"]
    assert not (tmp_path / "outbox").exists()


def test_escalate_refused_when_decision_is_ignore(field, tmp_path, tools):
    tools.get_frost_risk(field["field_id"], scenario="mild")
    result = json.loads(tools.escalate_to_child(field["field_id"]))
    assert result["allowed"] is False
    assert result["decision"] == "ignore"
    assert not (tmp_path / "outbox").exists()


def test_escalate_refused_when_decision_is_recheck(field, tmp_path, monkeypatch, tools):
    monkeypatch.setattr(
        tools.clients,
        "evaluate_risk",
        lambda *args, **kwargs: {
            "risk": {"score": 45, "confidence": "low", "min_temp_c": 1.0, "worst_hour": ""},
            "decision": "recheck",
        },
    )
    tools.get_frost_risk(field["field_id"], scenario="frost")
    result = json.loads(tools.escalate_to_child(field["field_id"]))
    assert result["allowed"] is False
    assert result["decision"] == "recheck"
    assert not (tmp_path / "outbox").exists()


def test_escalate_refused_when_no_alert_was_sent(field, tmp_path, tools):
    risk = json.loads(tools.get_frost_risk(field["field_id"], scenario="frost"))
    assert risk["decision"] == "alert"
    result = json.loads(tools.escalate_to_child(field["field_id"]))
    assert result["allowed"] is False
    assert "no alert has been sent" in result["error"]
    assert not (tmp_path / "outbox").exists()


def test_escalate_refused_when_parent_already_replied(field, tmp_path, monkeypatch, tools):
    monkeypatch.setenv("FG_REPLY_WAIT_SECONDS", "0")
    tools.get_frost_risk(field["field_id"], scenario="frost")
    tools.send_alert_to_parent(field["field_id"])
    clients.record_reply(field["field_id"], "paani de diya")
    result = json.loads(tools.escalate_to_child(field["field_id"]))
    assert result["allowed"] is False
    assert result["replied"] is True
    assert kinds(tmp_path) == ["alert.json"]


def test_escalate_refused_before_wait_period_expires(field, tmp_path, monkeypatch, tools):
    clock = [1000.0]
    monkeypatch.setattr(tools.time, "monotonic", lambda: clock[0])
    monkeypatch.setenv("FG_REPLY_WAIT_SECONDS", "900")
    tools.get_frost_risk(field["field_id"], scenario="frost")
    tools.send_alert_to_parent(field["field_id"])
    clock[0] += 899.0
    result = json.loads(tools.escalate_to_child(field["field_id"]))
    assert result["allowed"] is False
    assert "waiting period" in result["error"]
    assert result["remaining_seconds"] == 1.0
    assert kinds(tmp_path) == ["alert.json"]


def test_escalate_allowed_after_wait_period_without_reply(field, tmp_path, monkeypatch, tools):
    from datetime import UTC, datetime, timedelta

    from notifier import core as notifier_core

    base_utc = datetime(2026, 12, 18, 18, 0, tzinfo=UTC)
    clock = [1000.0]
    monkeypatch.setattr(tools.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(
        notifier_core,
        "_now",
        lambda now_fn=None: now_fn() if now_fn else base_utc + timedelta(seconds=clock[0] - 1000.0),
    )
    monkeypatch.setenv("FG_REPLY_WAIT_SECONDS", "900")
    tools.get_frost_risk(field["field_id"], scenario="frost")
    tools.send_alert_to_parent(field["field_id"])
    clock[0] += 900.0
    result = json.loads(tools.escalate_to_child(field["field_id"]))
    assert result["allowed"] is True
    assert result["escalated"] is True
    assert result["escalation_status"] == "sent"
    assert kinds(tmp_path) == ["alert.json", "escalation.json"]


def test_escalation_state_is_scoped_to_one_field(field, tmp_path, monkeypatch, tools):
    clock = [1000.0]
    monkeypatch.setattr(tools.time, "monotonic", lambda: clock[0])
    monkeypatch.setenv("FG_REPLY_WAIT_SECONDS", "900")
    other = clients.create_field(
        {
            "child_name": "Meera",
            "parent_name": "Maa",
            "crop": "mustard",
            "stage": "flowering",
            "lat": 26.2,
            "lon": 78.1,
        }
    )
    tools.get_frost_risk(field["field_id"], scenario="frost")
    tools.send_alert_to_parent(field["field_id"])
    clock[0] += 900.0

    result = json.loads(tools.escalate_to_child(other["field_id"]))
    assert result["allowed"] is False
    assert "no risk evaluation" in result["error"]

    tools.get_frost_risk(other["field_id"], scenario="frost")
    result = json.loads(tools.escalate_to_child(other["field_id"]))
    assert result["allowed"] is False
    assert "no alert has been sent" in result["error"]
    assert kinds(tmp_path) == ["alert.json"]
