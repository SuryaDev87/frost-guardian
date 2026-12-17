import io
import json
import urllib.error

import pytest
from forecast import core, handler


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


def test_network_failure_raises_unavailable(monkeypatch):
    def fail(*args, **kwargs):
        raise urllib.error.URLError("provider down")

    monkeypatch.setattr(core.urllib.request, "urlopen", fail)
    with pytest.raises(core.ForecastUnavailable):
        core.fetch_forecast(26.2, 78.1)


def test_invalid_json_raises_unavailable(monkeypatch):
    monkeypatch.setattr(core.urllib.request, "urlopen", lambda *a, **k: FakeResponse(b"not-json"))
    with pytest.raises(core.ForecastUnavailable):
        core.fetch_forecast(26.2, 78.1)


def test_missing_hourly_data_raises_unavailable(monkeypatch):
    raw = json.dumps({"hourly": {}}).encode()
    monkeypatch.setattr(core.urllib.request, "urlopen", lambda *a, **k: FakeResponse(raw))
    with pytest.raises(core.ForecastUnavailable):
        core.fetch_forecast(26.2, 78.1)


def test_handler_returns_502_when_provider_unavailable(monkeypatch):
    def fail(*args, **kwargs):
        raise TimeoutError("timed out")

    monkeypatch.setattr(core.urllib.request, "urlopen", fail)
    out = handler.lambda_handler({"queryStringParameters": {"lat": "26.2", "lon": "78.1"}})
    assert out["statusCode"] == 502


def test_handler_rejects_invalid_hours():
    out = handler.lambda_handler(
        {"queryStringParameters": {"lat": "26.2", "lon": "78.1", "hours": "100"}}
    )
    assert out["statusCode"] == 400


def test_connected_mode_never_substitutes_demo_data(monkeypatch):
    def fail(*args, **kwargs):
        raise urllib.error.URLError("down")

    monkeypatch.setattr(core.urllib.request, "urlopen", fail)
    out = handler.lambda_handler({"queryStringParameters": {"lat": "26.2", "lon": "78.1"}})
    assert out["statusCode"] == 502
    assert "demo" not in out["body"].lower()
