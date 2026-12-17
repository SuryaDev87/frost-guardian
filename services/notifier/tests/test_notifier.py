import json

import pytest
from notifier import core

FIELD = {"field_id": "abc123", "child_name": "Aarav", "parent_name": "Papa", "crop": "mustard"}
RISK = {"worst_hour": "2026-01-11T04:00", "min_temp_c": -1.0}


@pytest.fixture(autouse=True)
def local_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_NOTIFY_CHANNEL", "outbox")
    return tmp_path


def test_alert_is_hindi_and_mentions_crop_and_time():
    text = core.render_alert(FIELD, RISK)
    assert "सरसों" in text and "04:00" in text and "-1°C" in text


def test_alert_written_to_outbox(local_dir):
    result = core.send_frost_alert(FIELD, RISK)
    saved = json.loads((local_dir / "outbox").glob("*-alert.json").__next__().read_text("utf-8"))
    assert saved["to"] == "Papa" and saved["kind"] == "alert"
    assert result["channel"] == "outbox"


def test_escalation_goes_to_child(local_dir):
    result = core.send_escalation(FIELD, RISK)
    assert result["to"] == "Aarav" and "Please call them" in result["text"]


def test_reply_tracking_roundtrip():
    assert not core.has_replied("abc123")
    core.record_reply("abc123", "ok, paani de diya")
    assert core.has_replied("abc123")
    core.clear_reply("abc123")
    assert not core.has_replied("abc123")


@pytest.mark.parametrize("bad_id", ["../etc/passwd", "a/b", "", "x" * 65])
def test_unsafe_field_ids_rejected(bad_id):
    with pytest.raises(core.NotifierError):
        core.has_replied(bad_id)


def test_telegram_requires_token(monkeypatch):
    monkeypatch.setenv("FG_NOTIFY_CHANNEL", "telegram")
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    with pytest.raises(core.NotifierError, match="TELEGRAM_BOT_TOKEN"):
        core.send_frost_alert(FIELD, RISK)
