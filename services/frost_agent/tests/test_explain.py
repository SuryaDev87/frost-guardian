import json
import os

import pytest
from frost_agent import explain

FIELD = {
    "field_id": "abc12345",
    "name": "Papa's wheat field",
    "crop": "wheat",
    "stage": "flowering",
}

SAVED_EVALUATION = {
    "evaluation": {
        "decision": "alert",
        "risk": {
            "risk_level": "high",
            "score": 85,
            "min_temp_c": -0.5,
            "critical_c": 0.0,
            "recommendations": ["Light watering"],
        },
    }
}


class FakeClients:
    def __init__(self, saved=None):
        self.saved = saved

    def get_field(self, field_id):
        return FIELD if field_id == "abc12345" else None

    def get_risk_evaluation(self, field_id):
        return self.saved


def test_explain_uses_saved_evaluation_and_marks_ai_generated():
    saved = {
        "evaluation": {
            "decision": "alert",
            "risk": {
                "risk_level": "critical",
                "score": 100,
                "min_temp_c": -1.0,
                "critical_c": -1.0,
                "reasons": ["Forecast low -1.0°C"],
                "recommendations": ["Light watering"],
            },
        }
    }
    seen = {}

    def fake_build_agent(**kwargs):
        seen.update(kwargs)

        def run(prompt):
            seen["prompt"] = prompt
            return "Simple Hindi explanation"

        return run

    result = explain.explain_field(
        "abc12345",
        language="hi",
        question="Kya karun?",
        clients=FakeClients(saved),
        build_agent=fake_build_agent,
    )
    assert result["ai_generated"] is True
    assert result["explanation"] == "Simple Hindi explanation"
    assert seen["callback_handler"] is None
    assert "abc12345" in json.dumps(result) or result["field_id"] == "abc12345"
    assert "Hindi" in seen["prompt"]
    assert "-1.0" in seen["prompt"]


def test_explain_returns_clear_error_when_model_unavailable():
    def fail_agent(**kwargs):
        raise RuntimeError("quota exhausted")

    try:
        explain.explain_field(
            "abc12345", clients=FakeClients(SAVED_EVALUATION), build_agent=fail_agent
        )
        raise AssertionError("expected ExplainError")
    except explain.ExplainError as exc:
        assert "unavailable" in str(exc).lower()
        assert "deterministic" in str(exc).lower()


def test_explain_handler_validates_and_handles_missing_field():
    missing = explain.lambda_handler(
        {"body": json.dumps({"field_id": "nope"})}, clients=FakeClients()
    )
    assert missing["statusCode"] == 404
    bad = explain.lambda_handler({"body": json.dumps({"field_id": "../x"})}, clients=FakeClients())
    assert bad["statusCode"] == 400
    unavailable = explain.lambda_handler(
        {"body": json.dumps({"field_id": "abc12345"})},
        clients=FakeClients(SAVED_EVALUATION),
        build_agent=lambda **kwargs: (_ for _ in ()).throw(RuntimeError("no key")),
    )
    assert unavailable["statusCode"] == 503
    body = json.loads(unavailable["body"])
    assert "deterministic" in body["error"].lower()


def test_explain_refuses_to_call_ai_without_a_saved_evaluation():
    called = False

    def build_agent(**kwargs):
        nonlocal called
        called = True
        return lambda prompt: "invented explanation"

    with pytest.raises(explain.ExplainError, match="No saved frost evaluation"):
        explain.explain_field("abc12345", clients=FakeClients(), build_agent=build_agent)
    assert called is False


def test_explain_surfaces_missing_key_as_clear_error(caplog):
    def fail_agent(**kwargs):
        raise ValueError(
            "FG_MODEL_PROVIDER=gemini requires GEMINI_API_KEY. "
            "Set GEMINI_API_KEY in your environment (see .env.example)."
        )

    with caplog.at_level("ERROR", logger="frost_agent.explain"):
        with pytest.raises(explain.ExplainError) as exc_info:
            explain.explain_field(
                "abc12345", clients=FakeClients(SAVED_EVALUATION), build_agent=fail_agent
            )
    message = str(exc_info.value)
    assert "GEMINI_API_KEY" in message
    assert "unavailable" in message.lower()
    assert "deterministic" in message.lower()
    # Full backend traceback is logged server-side.
    assert any(record.exc_info for record in caplog.records)


def test_explain_handles_missing_package_with_install_hint():
    def fail_agent(**kwargs):
        raise ModuleNotFoundError("No module named 'ollama'", name="ollama")

    with pytest.raises(explain.ExplainError) as exc_info:
        explain.explain_field(
            "abc12345", clients=FakeClients(SAVED_EVALUATION), build_agent=fail_agent
        )
    message = str(exc_info.value)
    assert "ollama" in message
    assert "pip install" in message
    assert "deterministic" in message.lower()


def test_explain_reports_quota_without_raw_provider_text():
    def fail_agent(**kwargs):
        raise RuntimeError("429 RESOURCE_EXHAUSTED for key=SECRET-VALUE")

    with pytest.raises(explain.ExplainError) as exc_info:
        explain.explain_field(
            "abc12345", clients=FakeClients(SAVED_EVALUATION), build_agent=fail_agent
        )
    message = str(exc_info.value)
    assert "quota" in message.lower() or "rate limit" in message.lower()
    assert "SECRET-VALUE" not in message


def test_explain_reports_deprecated_or_missing_model_clearly():
    def fail_agent(**kwargs):
        raise RuntimeError("404 NOT_FOUND: models/gemini-2.5-flash is no longer available")

    with pytest.raises(explain.ExplainError) as exc_info:
        explain.explain_field(
            "abc12345", clients=FakeClients(SAVED_EVALUATION), build_agent=fail_agent
        )
    message = str(exc_info.value)
    assert "FG_MODEL_ID" in message
    assert "gemini-3.5-flash-lite" in message


def test_explain_supports_regional_languages_and_rejects_unknown():
    seen = {}

    def fake_build_agent(**kwargs):
        def run(prompt):
            seen["prompt"] = prompt
            return "Telugu explanation"

        return run

    result = explain.explain_field(
        "abc12345",
        language="te",
        clients=FakeClients(SAVED_EVALUATION),
        build_agent=fake_build_agent,
    )
    assert result["language"] == "te"
    assert "Reply language: Telugu." in seen["prompt"]

    bad = explain.lambda_handler({"body": json.dumps({"field_id": "abc12345", "language": "fr"})})
    assert bad["statusCode"] == 400


def test_explain_computes_live_evaluation_when_none_saved_and_disables_tools():
    seen = {}

    class LiveFallbackClients:
        def __init__(self):
            self.saved = None

        def get_field(self, field_id):
            return {**FIELD, "lat": 26.2, "lon": 78.1}

        def get_risk_evaluation(self, field_id):
            return self.saved

        def get_forecast(self, lat, lon):
            return {"hours": [{"time": "2026-12-19T04:00", "temperature_c": 1.0}], "source": "live"}

        def evaluate_risk(self, forecast, crop, stage, is_recheck=False, field_id=None):
            return {
                "decision": "ignore",
                "risk": {
                    "risk_level": "low",
                    "score": 15,
                    "min_temp_c": 1.0,
                    "critical_c": 0.0,
                    "reasons": ["Forecast low 1.0°C at 2026-12-19T04:00"],
                    "recommendations": ["Watch tomorrow"],
                },
            }

        def save_risk_evaluation(self, field_id, evaluation, context=None, owner_id=None):
            self.saved = {"evaluation": evaluation}
            return self.saved

    def fake_build_agent(**kwargs):
        seen.update(kwargs)

        def run(prompt):
            seen["prompt"] = prompt
            return "Clear risk explanation"

        return run

    clients = LiveFallbackClients()
    result = explain.explain_field("abc12345", clients=clients, build_agent=fake_build_agent)
    assert result["explanation"] == "Clear risk explanation"
    assert seen["tools"] == []
    assert clients.saved is not None
    assert "Forecast low 1.0°C" in seen["prompt"]


@pytest.mark.skipif(not os.getenv("GEMINI_API_KEY"), reason="GEMINI_API_KEY is not set")
def test_real_gemini_explanation_when_credentials_are_available(monkeypatch):
    pytest.importorskip("strands")
    monkeypatch.setenv("FG_MODEL_PROVIDER", "gemini")
    saved = {
        "evaluation": {
            "decision": "alert",
            "risk": {
                "risk_level": "high",
                "score": 85,
                "min_temp_c": -0.5,
                "critical_c": 0.0,
                "recommendations": ["Light watering"],
            },
        }
    }
    result = explain.explain_field("abc12345", language="en", clients=FakeClients(saved))
    assert result["ai_generated"] is True
    assert result["model_provider"] == "gemini"
    assert result["explanation"].strip()
    assert "deterministic" in result["source"].lower()
