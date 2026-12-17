# Contributing

Thank you for helping! This project is built in the open for the WeMakeDevs x AWS Winter
Hackathon, and it is meant to be easy to join.

## Quick start

1. Fork and clone the repository.
2. Follow [docs/setup.md](docs/setup.md) (about 10 minutes).
3. Run `python -m pytest` - everything should pass before you change anything.
4. Pick an issue (or a roadmap item in the README) and say you are working on it.

## Workflow

1. Create a branch from `main`: `feat/telegram-sender`, `fix/escalation-timeout`, `docs/setup`.
2. Make small, focused changes with tests.
3. Run `python -m pytest` and `ruff check . && ruff format .`.
4. Open a pull request using the template. One reviewer approval, then merge.

## Naming conventions

| Thing | Style | Example |
|---|---|---|
| Repository, AWS resources | `kebab-case` | `frost-guardian`, `frost-guardian-notifier-dev` |
| Service folders, Python modules | `snake_case` | `risk_engine`, `field_registry` |
| Python classes / functions | `PascalCase` / `snake_case` | `JsonFileStore`, `evaluate_frost_risk` |
| API paths | lowercase, plural nouns | `/fields`, `/risk/evaluate` |
| Environment variables | `FG_` prefix, `UPPER_SNAKE` | `FG_NOTIFY_CHANNEL` |
| Branches | `type/short-description` | `feat/voice-gateway` |
| Commits | `type(scope): summary` | `fix(risk_engine): handle missing wind data` |
| Test files | `test_<service>.py` (unique per service) | `test_notifier.py` |

Commit types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`.

## Adding a new service

1. Copy a small service folder (e.g. `services/forecast`) and rename it.
2. Keep the shape: `core.py` (logic), `handler.py` (Lambda), `tests/`, `README.md`, `__init__.py`.
3. Add its routes to `contracts/openapi.yaml` and a function to `infra/template.yaml`.
4. If the agent needs it, add one function to `frost_agent/clients.py`.

## Rules of the road

- Be kind and constructive in issues and reviews.
- Never commit secrets.
- Mark untested things as untested.
- Crop thresholds need a cited source (see `docs/crop-rules-sources.md`).
