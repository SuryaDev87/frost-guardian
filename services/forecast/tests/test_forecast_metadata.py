import io
import json

from forecast import core


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


def _raw(temp: float) -> bytes:
    return json.dumps(
        {
            "hourly": {
                "time": ["2026-01-10T18:00", "2026-01-10T19:00"],
                "temperature_2m": [temp, temp - 1],
                "dew_point_2m": [1.0, 0.5],
                "wind_speed_10m": [3.0, 4.0],
                "cloud_cover": [5, 10],
                "relative_humidity_2m": [60, 62],
            }
        }
    ).encode()


def test_fetch_adds_timestamp_period_and_caches(monkeypatch):
    core._CACHE.clear()
    calls = []

    def fake_urlopen(url, timeout=10):
        calls.append(url)
        return FakeResponse(_raw(4.0))

    monkeypatch.setattr(core.urllib.request, "urlopen", fake_urlopen)
    first = core.fetch_forecast(26.2183, 78.1828, 2)
    second = core.fetch_forecast(26.2183, 78.1828, 2)
    assert len(calls) == 1  # second call came from the short cache
    assert first["fetched_at"]
    assert first["forecast_period"] == {
        "start": "2026-01-10T18:00",
        "end": "2026-01-10T19:00",
    }
    assert second["hours"][0]["temperature_c"] == 4.0
    core._CACHE.clear()


def test_cache_is_per_coordinate(monkeypatch):
    core._CACHE.clear()
    calls = []
    temps = iter([4.0, 12.0])

    def fake_urlopen(url, timeout=10):
        calls.append(url)
        return FakeResponse(_raw(next(temps)))

    monkeypatch.setattr(core.urllib.request, "urlopen", fake_urlopen)
    a = core.fetch_forecast(26.2, 78.1, 2)
    b = core.fetch_forecast(27.2, 78.1, 2)
    assert len(calls) == 2
    assert a["hours"][0]["temperature_c"] != b["hours"][0]["temperature_c"]
    core._CACHE.clear()


def test_demo_forecast_is_marked_simulated_with_timestamps():
    demo = core.demo_forecast("frost")
    assert demo["simulated"] is True
    assert demo["fetched_at"]
    assert demo["forecast_period"]["start"].startswith("2026-01-10T18:00")
