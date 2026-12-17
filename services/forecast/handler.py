"""AWS Lambda entry point for the forecast service.

GET /forecast?lat=26.2&lon=78.1[&hours=18][&scenario=frost]
"""

import json

try:  # inside Lambda the service folder is the package root
    import core
except ImportError:  # locally it is imported as part of the `forecast` package
    from . import core


def _response(status: int, body: dict) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body),
    }


def lambda_handler(event, context=None):
    params = event.get("queryStringParameters") or {}
    try:
        scenario = params.get("scenario")
        if scenario:
            return _response(200, core.demo_forecast(scenario))
        if "lat" not in params or "lon" not in params:
            return _response(400, {"error": "lat and lon are required"})
        hours = int(params.get("hours", 18))
        return _response(200, core.fetch_forecast(params["lat"], params["lon"], hours))
    except core.ForecastUnavailable as exc:
        return _response(502, {"error": str(exc)})
    except (core.ForecastError, ValueError) as exc:
        return _response(400, {"error": str(exc)})
