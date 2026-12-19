import sys
import types

import pytest


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for name in (
        "FG_MODEL_PROVIDER",
        "FG_MODEL_ID",
        "GEMINI_API_KEY",
        "OLLAMA_HOST",
    ):
        monkeypatch.delenv(name, raising=False)


def fake_model(monkeypatch, provider: str, class_name: str):
    """Replace a Strands model class with a fake that records constructor kwargs."""
    calls = []
    module = types.ModuleType(f"strands.models.{provider}")

    class Model:
        def __init__(self, **kwargs):
            calls.append(kwargs)

    setattr(module, class_name, Model)
    monkeypatch.setitem(sys.modules, f"strands.models.{provider}", module)
    return calls


def test_gemini_provider_uses_default_model(monkeypatch):
    from frost_agent import agent

    calls = fake_model(monkeypatch, "gemini", "GeminiModel")
    monkeypatch.setenv("FG_MODEL_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "test-not-a-real-key")
    model = agent.build_model()
    assert model is not None
    assert calls == [
        {"client_args": {"api_key": "test-not-a-real-key"}, "model_id": "gemini-3.5-flash-lite"}
    ]


def test_gemini_provider_uses_configured_model_id(monkeypatch):
    from frost_agent import agent

    calls = fake_model(monkeypatch, "gemini", "GeminiModel")
    monkeypatch.setenv("FG_MODEL_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "test-not-a-real-key")
    monkeypatch.setenv("FG_MODEL_ID", "gemini-2.5-pro")
    agent.build_model()
    assert calls[0]["model_id"] == "gemini-2.5-pro"


def test_gemini_provider_treats_blank_model_id_as_default(monkeypatch):
    from frost_agent import agent

    calls = fake_model(monkeypatch, "gemini", "GeminiModel")
    monkeypatch.setenv("FG_MODEL_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "test-not-a-real-key")
    monkeypatch.setenv("FG_MODEL_ID", "   ")
    agent.build_model()
    assert calls[0]["model_id"] == agent.DEFAULT_GEMINI_MODEL_ID


def test_gemini_provider_requires_api_key(monkeypatch):
    from frost_agent import agent

    calls = fake_model(monkeypatch, "gemini", "GeminiModel")
    monkeypatch.setenv("FG_MODEL_PROVIDER", "gemini")
    with pytest.raises(ValueError, match="GEMINI_API_KEY"):
        agent.build_model()
    assert calls == []


def test_gemini_provider_requires_gemini_extra(monkeypatch):
    from frost_agent import agent

    monkeypatch.setenv("FG_MODEL_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "test-not-a-real-key")
    monkeypatch.setitem(sys.modules, "strands.models.gemini", None)
    with pytest.raises(RuntimeError, match=r"\.\[gemini\]"):
        agent.build_model()


def test_ollama_missing_extra_gives_clear_install_hint(monkeypatch):
    from frost_agent import agent

    monkeypatch.setenv("FG_MODEL_PROVIDER", "ollama")
    monkeypatch.setitem(sys.modules, "strands.models.ollama", None)
    with pytest.raises(RuntimeError, match=r"\.\[ollama\]"):
        agent.build_model()


def test_unsupported_provider_lists_supported_ones(monkeypatch):
    from frost_agent import agent

    monkeypatch.setenv("FG_MODEL_PROVIDER", "nope")
    monkeypatch.setenv("GEMINI_API_KEY", "test-not-a-real-key")
    with pytest.raises(ValueError) as exc_info:
        agent.build_model()
    message = str(exc_info.value)
    assert "ollama" in message and "bedrock" in message and "gemini" in message
    assert "test-not-a-real-key" not in message


def test_ollama_provider_still_works(monkeypatch):
    from frost_agent import agent

    calls = fake_model(monkeypatch, "ollama", "OllamaModel")
    monkeypatch.setenv("FG_MODEL_PROVIDER", "ollama")
    agent.build_model()
    assert calls == [
        {"host": "http://localhost:11434", "model_id": "llama3.1"},
    ]


def test_bedrock_provider_still_works(monkeypatch):
    from frost_agent import agent

    calls = fake_model(monkeypatch, "bedrock", "BedrockModel")
    monkeypatch.setenv("FG_MODEL_PROVIDER", "bedrock")
    monkeypatch.setenv("FG_MODEL_ID", "some-bedrock-model")
    agent.build_model()
    assert calls == [{"model_id": "some-bedrock-model"}]


def test_build_agent_keeps_default_when_no_callback_given(monkeypatch):
    from frost_agent import agent

    recorded = {}

    class FakeAgent:
        def __init__(self, **kwargs):
            recorded.update(kwargs)

    monkeypatch.setattr(agent, "build_model", lambda: "fake-model")
    monkeypatch.setattr(agent, "Agent", FakeAgent)
    agent.build_agent()
    assert "callback_handler" not in recorded
    agent.build_agent(callback_handler=None)
    assert recorded["callback_handler"] is None


def test_cli_agent_disables_stream_and_prints_result_once(monkeypatch, capsys):
    from frost_agent import agent, cli

    seen = {}

    def fake_build_agent(**kwargs):
        seen.update(kwargs)

        def run(prompt):
            return "FINAL ASSESSMENT"

        return run

    monkeypatch.setattr(agent, "build_agent", fake_build_agent)
    code = cli.main(["agent", "8ef1a744", "--scenario", "frost"])
    assert code == 0
    assert seen == {"callback_handler": None}
    assert capsys.readouterr().out.count("FINAL ASSESSMENT") == 1


def test_system_prompt_explains_escalation_wait_period():
    from frost_agent.prompts import SYSTEM_PROMPT

    prompt = SYSTEM_PROMPT
    assert "FG_REPLY_WAIT_SECONDS" in prompt
    assert "2700" in prompt and "45 minutes" in prompt
    assert "sent successfully" in prompt
    assert "not replied" in prompt
    assert "expected" in prompt and "not an error" in prompt
    assert "Do not retry early" in prompt
    assert "Never escalate before an alert has been sent" in prompt
