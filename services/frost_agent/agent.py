"""Builds the Strands agent (https://strandsagents.com, AWS open source).

The model is chosen with FG_MODEL_PROVIDER:
  ollama  (default) - a model running on your own machine, free, no account
  bedrock           - Amazon Bedrock, needs an AWS account with model access
"""

from __future__ import annotations

import os

from strands import Agent

from .prompts import SYSTEM_PROMPT
from .tools import ALL_TOOLS


def build_model():
    provider = os.getenv("FG_MODEL_PROVIDER", "ollama")
    model_id = os.getenv("FG_MODEL_ID", "llama3.1")
    if provider == "ollama":
        from strands.models.ollama import OllamaModel

        return OllamaModel(
            host=os.getenv("OLLAMA_HOST", "http://localhost:11434"), model_id=model_id
        )
    if provider == "bedrock":
        from strands.models.bedrock import BedrockModel

        return BedrockModel(model_id=model_id)
    raise ValueError(f"unknown FG_MODEL_PROVIDER '{provider}' (use 'ollama' or 'bedrock')")


def build_agent() -> Agent:
    return Agent(model=build_model(), tools=ALL_TOOLS, system_prompt=SYSTEM_PROMPT)
