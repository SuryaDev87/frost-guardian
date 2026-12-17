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


def test_tools_run_the_same_flow(field, tmp_path, tools):
    risk = json.loads(tools.get_frost_risk(field["field_id"], scenario="frost"))
    assert risk["decision"] == "alert"
    tools.send_alert_to_parent(field["field_id"])
    assert json.loads(tools.check_parent_reply(field["field_id"])) == {"replied": False}
    tools.escalate_to_child(field["field_id"])
    assert kinds(tmp_path) == ["alert.json", "escalation.json"]


def test_tools_refuse_to_alert_before_checking_risk(field, tools):
    tools._last_risk.clear()
    assert "error" in json.loads(tools.send_alert_to_parent(field["field_id"]))


def test_unknown_field(field, tools):
    assert "error" in json.loads(tools.get_frost_risk("doesnotexist"))
