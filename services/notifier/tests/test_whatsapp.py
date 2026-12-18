import io
import json
import urllib.error
from datetime import UTC, datetime

import pytest
from notifier import core
from notifier.store import LocalStateStore

FIELD = {
    "field_id": "abc12345",
    "name": "Papa's tomato field",
    "child_name": "Aarav",
    "parent_name": "Papa",
    "crop": "tomato",
    "stage": "fruiting",
    "contact_phone": "+91 90000 00000",
    "child_phone": "+91 90000 00001",
    "whatsapp_consent": True,
}
RISK = {
    "score": 100,
    "confidence": "high",
    "worst_hour": "2026-01-11T04:00",
    "min_temp_c": 1.0,
}


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


@pytest.fixture(autouse=True)
def whatsapp_env(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_NOTIFY_CHANNEL", "whatsapp")
    monkeypatch.setenv("WHATSAPP_TOKEN", "test-token-not-real")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "1234567890")
    monkeypatch.delenv("WHATSAPP_TEMPLATE_NAME", raising=False)
    monkeypatch.delenv("FG_STATE_TABLE", raising=False)
    return tmp_path


def test_whatsapp_success_records_sent_and_message_id(monkeypatch):
    sent_requests = []

    def fake_urlopen(request, timeout=10):
        sent_requests.append(request)
        return FakeResponse(json.dumps({"messages": [{"id": "wamid.TEST"}]}).encode())

    monkeypatch.setattr(core.urllib.request, "urlopen", fake_urlopen)
    state = LocalStateStore()
    record = core.create_alert(
        FIELD, RISK, "alert", store=state, now_fn=lambda: datetime(2026, 12, 17, 12, tzinfo=UTC)
    )
    assert record["delivery_status"] == "sent"
    assert record["channel"] == "whatsapp"
    assert record["simulated"] is False
    assert record["provider_message_id"] == "wamid.TEST"
    body = json.loads(sent_requests[0].data)
    assert body["to"] == "919000000000"
    assert body["messaging_product"] == "whatsapp"
    assert sent_requests[0].full_url.endswith("/1234567890/messages")
    assert "Bearer test-token-not-real" in sent_requests[0].headers["Authorization"]
    assert "test-token-not-real" not in json.dumps(record)


def test_whatsapp_requires_consent():
    field = {**FIELD, "whatsapp_consent": False}
    with pytest.raises(core.NotifierError, match="consent"):
        core.send_frost_alert(field, RISK)


def test_whatsapp_requires_credentials(monkeypatch):
    monkeypatch.delenv("WHATSAPP_TOKEN", raising=False)
    monkeypatch.delenv("WHATSAPP_ACCESS_TOKEN", raising=False)
    with pytest.raises(core.NotifierError, match="WHATSAPP_TOKEN"):
        core.send_frost_alert(FIELD, RISK)


def test_whatsapp_rate_limit_error_is_safe(monkeypatch):
    def fail(request, timeout=10):
        raise urllib.error.HTTPError(request.full_url, 429, "Too Many", {}, None)

    monkeypatch.setattr(core.urllib.request, "urlopen", fail)
    state = LocalStateStore()
    record = core.create_alert(FIELD, RISK, "alert", store=state)
    assert record["delivery_status"] == "failed"
    # Raw provider text is hidden on the alert record; the type is enough for safe display.
    assert record["delivery_error"] == "delivery failed (NotifierError)"
    assert "test-token-not-real" not in json.dumps(record)


def test_whatsapp_recipient_needs_country_code():
    with pytest.raises(core.NotifierError, match="country code"):
        core.send_frost_alert({**FIELD, "contact_phone": "9000000000"}, RISK)


def test_whatsapp_template_message_when_configured(monkeypatch):
    monkeypatch.setenv("WHATSAPP_TEMPLATE_NAME", "frost_alert")
    monkeypatch.setenv("WHATSAPP_TEMPLATE_LANG", "hi")
    captured = []

    def fake_urlopen(request, timeout=10):
        captured.append(json.loads(request.data))
        return FakeResponse(json.dumps({"messages": [{"id": "wamid.T2"}]}).encode())

    monkeypatch.setattr(core.urllib.request, "urlopen", fake_urlopen)
    result = core.send_frost_alert(FIELD, RISK)
    assert result["message_id"] == "wamid.T2"
    payload = captured[0]
    assert payload["type"] == "template"
    assert payload["template"]["name"] == "frost_alert"
    assert payload["template"]["language"]["code"] == "hi"
    assert payload["template"]["components"][0]["parameters"][0]["type"] == "text"


def test_whatsapp_escalation_goes_to_child_phone(monkeypatch):
    t0 = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
    captured = []

    def fake_urlopen(request, timeout=10):
        captured.append(json.loads(request.data))
        return FakeResponse(json.dumps({"messages": [{"id": "wamid.E1"}]}).encode())

    monkeypatch.setattr(core.urllib.request, "urlopen", fake_urlopen)
    state = LocalStateStore()
    record = core.create_alert(FIELD, RISK, "alert", wait_seconds=0, store=state, now_fn=lambda: t0)
    result = core.escalate_alert(record["id"], store=state, now_fn=lambda: t0.replace(minute=1))
    assert result["escalation_status"] == "sent"
    assert result["escalation"]["message_id"] == "wamid.E1"
    assert captured[-1]["to"] == "919000000001"
