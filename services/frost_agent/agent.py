"""Builds the Strands agent (https://strandsagents.com, AWS open source).

The model is chosen with FG_MODEL_PROVIDER:
  ollama  (default) - a model running on your own machine, free, no account
  bedrock           - Amazon Bedrock, needs an AWS account with model access
  gemini            - Google Gemini cloud API, needs GEMINI_API_KEY (no local model)
"""

from __future__ import annotations

import os

from strands import Agent

from .prompts import SYSTEM_PROMPT
from .tools import ALL_TOOLS

SUPPORTED_PROVIDERS = ("ollama", "bedrock", "gemini")
DEFAULT_GEMINI_MODEL_ID = "gemini-2.5-flash"


def _build_gemini_model():
    """Build the Gemini model from GEMINI_API_KEY and FG_MODEL_ID. Never log the key."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise ValueError(
            "FG_MODEL_PROVIDER=gemini requires GEMINI_API_KEY. "
            "Set GEMINI_API_KEY in your environment (see .env.example)."
        )
    model_id = os.getenv("FG_MODEL_ID", "").strip() or DEFAULT_GEMINI_MODEL_ID
    try:
        from strands.models.gemini import GeminiModel
    except ImportError as exc:
        raise RuntimeError(
            "The Gemini provider needs the Gemini extra. "
            'Install it with: pip install -e ".[gemini]"'
        ) from exc
    return GeminiModel(client_args={"api_key": api_key}, model_id=model_id)


def build_model():
    provider = os.getenv("FG_MODEL_PROVIDER", "ollama").strip().lower()
    if provider == "gemini":
        return _build_gemini_model()
    if provider == "ollama":
        try:
            from strands.models.ollama import OllamaModel
        except ImportError as exc:
            raise RuntimeError(
                "The Ollama provider needs the Ollama extra. "
                'Install it with: pip install -e ".[ollama]" '
                "Or set FG_MODEL_PROVIDER=gemini and GEMINI_API_KEY."
            ) from exc
        model_id = os.getenv("FG_MODEL_ID", "llama3.1")
        return OllamaModel(
            host=os.getenv("OLLAMA_HOST", "http://localhost:11434"), model_id=model_id
        )
    if provider == "bedrock":
        try:
            from strands.models.bedrock import BedrockModel
        except ImportError as exc:
            raise RuntimeError(
                "The Bedrock provider needs the AWS extra. "
                'Install it with: pip install -e ".[agent,aws]"'
            ) from exc

        model_id = os.getenv("FG_MODEL_ID", "llama3.1")
        return BedrockModel(model_id=model_id)
    supported = ", ".join(SUPPORTED_PROVIDERS)
    raise ValueError(f"unknown FG_MODEL_PROVIDER '{provider}' (use one of: {supported})")


def build_agent(**kwargs) -> Agent:
    """Build the agent. Extra kwargs (for example callback_handler=None) go to Agent."""
    return Agent(model=build_model(), tools=ALL_TOOLS, system_prompt=SYSTEM_PROMPT, **kwargs)
