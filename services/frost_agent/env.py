"""Minimal `.env` loader using only the standard library.

The local API and CLI read backend settings from the process environment. If a `.env`
file exists in the repo root, this loader fills in variables that are not already set.
Existing environment variables always win, and values are never logged.
"""

from __future__ import annotations

import os
from pathlib import Path


def default_env_path() -> Path:
    return Path(__file__).resolve().parents[2] / ".env"


def load_env_file(path: str | Path | None = None) -> bool:
    """Load KEY=VALUE lines from a .env file without overwriting existing variables."""
    env_path = Path(path) if path is not None else default_env_path()
    if not env_path.is_file():
        return False
    try:
        lines = env_path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return False
    loaded = False
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        if key.startswith("export "):
            key = key[len("export ") :].strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        if not key or not all(part.isalnum() or part == "_" for part in key):
            continue
        if key in os.environ:
            continue
        os.environ[key] = value
        loaded = True
    return loaded
