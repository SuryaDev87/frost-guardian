"""AI explanation endpoint backed by the Strands agent.

POST /explain  body: {"field_id": "...", "language": "en" | "hi", "question": "..." (optional)}

The deterministic risk engine stays the authority for risk and alerts. This handler only asks
the Strands agent (Gemini/Ollama/Bedrock) to explain the saved evaluation in simple words.
If the model is unavailable, it returns a clear 503 error; the deterministic app keeps working.
The route is exposed by scripts/local_api.py. It is not in infra/template.yaml because the
Strands package is not bundled in the Lambda template yet.
"""

from __future__ import annotations

import json
import logging
import re

_SAFE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")
logger = logging.getLogger(__name__)


class ExplainError(Exception):
    """Raised when the AI explanation cannot be produced."""


def build_prompt(field: dict, saved_evaluation: dict | None, language: str, question: str) -> str:
    if saved_evaluation and saved_evaluation.get("evaluation"):
        evaluation = saved_evaluation["evaluation"]
        risk = evaluation.get("risk") or {}
        decision = evaluation.get("decision")
        summary = {
            "field_name": field.get("name") or field.get("crop"),
            "crop": field.get("crop"),
            "stage": field.get("stage"),
            "decision": decision,
            "risk_level": risk.get("risk_level"),
            "score": risk.get("score"),
            "confidence": risk.get("confidence"),
            "min_temp_c": risk.get("min_temp_c"),
            "critical_c": risk.get("critical_c"),
            "worst_hour": risk.get("worst_hour"),
            "reasons": risk.get("reasons"),
            "recommendations": risk.get("recommendations"),
            "recommendations_hi": risk.get("recommendations_hi"),
            "forecast_source": risk.get("forecast_source"),
            "provisional_threshold": risk.get("provisional_threshold"),
        }
    else:
        summary = {"crop": field.get("crop"), "stage": field.get("stage"), "evaluation": None}
    language_name = "Hindi" if language == "hi" else "English"
    question_line = question.strip()[:300] if question else "Explain the frost risk simply."
    return (
        "Explain this Frost Guardian evaluation for a farmer. Use ONLY the data below. "
        "Do not invent temperatures, scores or field details. The deterministic risk engine "
        "decides the risk level; you only explain it. Say clearly that thresholds are "
        "provisional and guidance is not a guarantee. Keep it short and practical.\n"
        f"Reply language: {language_name}.\n"
        f"Farmer question: {question_line}\n"
        f"Evaluation JSON: {json.dumps(summary, ensure_ascii=False)}"
    )


def explain_field(
    field_id: str,
    language: str = "en",
    question: str = "",
    clients=None,
    build_agent=None,
) -> dict:
    if not _SAFE_ID.fullmatch(field_id or ""):
        raise ExplainError("invalid field_id")
    if language not in ("en", "hi"):
        raise ExplainError("language must be 'en' or 'hi'")
    if not isinstance(question, str) or len(question) > 500:
        raise ExplainError("question must be at most 500 characters")
    if clients is None:
        from . import clients as clients_module

        clients = clients_module
    if build_agent is None:
        from .agent import build_agent as agent_builder

        build_agent = agent_builder
    field = clients.get_field(field_id)
    if not field:
        raise LookupError("field not found")
    try:
        saved = clients.get_risk_evaluation(field_id)
    except Exception:
        saved = None
    prompt = build_prompt(field, saved, language, question)
    try:
        agent = build_agent(callback_handler=None)
        result = agent(prompt)
        text = str(result).strip()
    except Exception as exc:
        # Log the full backend traceback; the API response stays short and secret-safe.
        logger.exception("AI explanation failed (%s)", type(exc).__name__)
        raise ExplainError(
            f"AI explanation is unavailable: {_friendly_reason(exc)} "
            "Deterministic risk results are still available."
        ) from exc
    if not text:
        raise ExplainError("AI explanation returned an empty response")
    return {
        "field_id": field_id,
        "language": language,
        "ai_generated": True,
        "model_provider": _provider(),
        "explanation": text,
        "source": (
            "Strands agent explanation. Risk level and alerts come from "
            "the deterministic risk engine."
        ),
    }


def _friendly_reason(exc: Exception) -> str:
    """Turn a model or configuration failure into a short, safe, useful message."""
    if isinstance(exc, ModuleNotFoundError):
        package = exc.name or "unknown"
        return (
            f"missing Python package '{package}'. Install the agent dependencies with "
            'pip install -e ".[agent,gemini]" or ".[ollama]".'
        )
    message = str(exc)
    safe_markers = ("GEMINI_API_KEY", "pip install", "FG_MODEL_PROVIDER", "not configured")
    if isinstance(exc, (ValueError, RuntimeError)) and any(m in message for m in safe_markers):
        return message.splitlines()[0][:300] or "the model configuration is incomplete."
    lower = message.lower()
    if any(
        token in lower
        for token in ("429", "quota", "resource_exhausted", "rate limit", "too many requests")
    ):
        return "the AI provider quota or rate limit is reached. Try again later."
    if any(token in lower for token in ("api key", "unauthenticated", "permission denied", "401")):
        return "the AI provider rejected the credentials. Check GEMINI_API_KEY."
    return f"the model call failed ({type(exc).__name__})."


def _provider() -> str:
    import os

    return os.getenv("FG_MODEL_PROVIDER", "ollama").strip().lower() or "ollama"


def lambda_handler(event, context=None, clients=None, build_agent=None):
    try:
        payload = json.loads(event.get("body") or "{}")
        if not isinstance(payload, dict):
            raise ValueError("body must be a JSON object")
        field_id = str(payload.get("field_id") or "")
        language = str(payload.get("language") or "en").lower()
        question = payload.get("question") or ""
        result = explain_field(
            field_id, language=language, question=question, clients=clients, build_agent=build_agent
        )
        return {
            "statusCode": 200,
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps(result, ensure_ascii=False),
        }
    except LookupError as exc:
        return {
            "statusCode": 404,
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps({"error": str(exc)}, ensure_ascii=False),
        }
    except ExplainError as exc:
        status = 400 if ("invalid" in str(exc) or "must be" in str(exc)) else 503
        return {
            "statusCode": status,
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps({"error": str(exc)}, ensure_ascii=False),
        }
    except (ValueError, json.JSONDecodeError, TypeError):
        return {
            "statusCode": 400,
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps({"error": "body must be JSON with field_id"}, ensure_ascii=False),
        }
