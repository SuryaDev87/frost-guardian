# AGENTS.md

Instructions for AI coding agents (and humans in a hurry) working on this repository.

## What this project is

Frost Guardian is a microservice-style Python project. An agent warns a farmer of frost in Hindi
and escalates to their child if there is no reply. Goal for the hackathon: **one flow that works
end to end**, clearly built on AWS tools (Strands Agents, SAM, Lambda, DynamoDB).

## Commands

```bash
pip install -e ".[dev]"                 # install (use a virtualenv)
python -m pytest                        # all tests - must pass before every commit
python -m pytest services/risk_engine   # one service
ruff check . && ruff format --check .   # lint and formatting
python -m frost_agent.cli demo          # full demo, no AI model needed
cfn-lint infra/template.yaml            # validate the SAM template
```

## Layout

```
services/<name>/   one microservice: core.py (logic), handler.py (Lambda), tests/, README.md
  forecast  risk_engine  field_registry  notifier  frost_agent  voice_gateway(planned)
contracts/         openapi.yaml - the HTTP contracts between services
infra/             template.yaml - AWS SAM
docs/              architecture, setup, crop rule sources
frontend/          planned React dashboard
```

## Rules

1. **Keep services independent.** A service may not import another service's code. Only
   `frost_agent/clients.py` talks to other services. Change a contract -> update
   `contracts/openapi.yaml` and the affected tests in the same change.
2. **Logic goes in `core.py`, never in `handler.py`.** Handlers only parse the event and format the
   response. This keeps logic testable without AWS.
3. **Standard library first.** Do not add a dependency without a good reason; services run in
   small Lambdas. Optional dependencies go in `pyproject.toml` extras.
4. **Every change has tests.** New behaviour needs a test; a bug fix needs a test that failed before.
5. **Never commit secrets.** No tokens, keys or `.env`. Use environment variables; `.env.example`
   documents them.
6. **Crop thresholds are safety-relevant.** Do not change `risk_engine/data/crop_rules.json`
   without citing the source in `docs/crop-rules-sources.md`. Never present a threshold as
   verified unless it is.
7. **Be honest in docs.** Mark anything untested as untested. Do not claim a feature works if it
   has not been run.
8. **Validate all external input** (event bodies, query strings, ids that become file names).

## Conventions

- Python 3.12, type hints, `ruff` formatting, 100-character lines.
- Folders and Python modules: `snake_case`. Repo/AWS resource names: `kebab-case`
  (`frost-guardian-<service>-<stage>`). Environment variables: `FG_` prefix.
- Commits: `type(scope): summary`, e.g. `feat(notifier): add telegram sender`.
- Errors: each service has its own exception class; handlers turn them into 4xx responses.

## Definition of done

Tests pass, ruff is clean, the service README and `contracts/openapi.yaml` match the code,
and no secret is in the diff.

## Good first tasks

See the roadmap in `README.md`. Easy entry points: verified crop rules, a Telegram bot,
the `voice_gateway` service, Hindi wording review in `notifier/core.py`.
