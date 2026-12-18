# frost_agent service

**One job:** run the nightly loop - check risk, alert, wait, escalate.

| File | What it does |
|---|---|
| `pipeline.py` | The loop as plain code. Uses the persistent alert workflow; no AI model needed |
| `agent.py`, `tools.py`, `prompts.py` | The same steps as a Strands Agents agent with tools and judgement |
| `clients.py` | The only place that talks to other services (in-process locally, HTTP via `FG_MODE=cloud`) |
| `scheduler.py` | Local nightly loop: evening check, then recheck of `recheck` fields |
| `reminders.py` | Processes due field reminders: fresh forecast, deterministic risk, alerts, in-app notification, next due time |
| `scheduled_handler.py` | Lambda handler for EventBridge/local SAM scheduled checks, escalation processing and due reminders |
| `explain.py` | `POST /explain` AI explanation endpoint backed by the Strands agent |
| `env.py` | Minimal `.env` loader for the local API and CLI |
| `cli.py` | `demo`, `agent`, `reply`, `schedule`, `reminders` commands |

Run the demo (no AI model, no account): `python -m frost_agent.cli demo`

Run the local scheduler:
`python -m frost_agent.cli schedule [--evening 17:00] [--recheck 22:00] [--scenario frost|mild|borderline] [--wait-minutes 45] [--once]`

Process field reminders due now:
`python -m frost_agent.cli reminders [--scenario frost|mild|borderline]`
For local testing without waiting for the interval, add `--force` to run all active reminders
immediately. This is a development option; the normal scheduler only runs reminders whose UTC
`due_at` is at or before now.

Reminder behaviour: reminders are field-specific and persistent. When due, the scheduler fetches
a fresh forecast, runs the deterministic risk engine, saves the evaluation, uses the existing
alert workflow for `alert` decisions, stores an in-app notification when the result is new or
materially worse, and advances `due_at` by the chosen interval. Missing weather is reported as
unavailable (never safe). Duplicate scheduler runs do not create duplicate notifications.

Run one scheduled monitoring pass locally with SAM:
`sam local invoke ScheduledCheckFunction -t infra/template.yaml --env-vars infra/env.local.json --event infra/events/evening.json`
(see `infra/README.md`; SAM was not installed on the development laptop, so this is untested there).

## Persistent workflow

`pipeline.py` and `scheduled_handler.py` create alerts and escalations through the notifier state
store (local JSON, or DynamoDB via `FG_STATE_TABLE`). Risk evaluations are saved too. Duplicate
cycle runs do not send duplicate alerts or escalations. `scheduled_handler.py` handles each field
in its own try block, so one bad field does not stop the rest.

The Strands agent tools (`tools.py`) still use their legacy direct-send path with a per-process
wait timer for the waiting-period checks. The main scheduler/API workflow is persistent; moving
the agent tools onto the same store is a remaining improvement. See `PROGRESS.md`.

## Agent model setup

Ollama: install Ollama, `ollama pull llama3.1`, then
`python -m frost_agent.cli agent <field_id> --scenario frost`. Test the model's Hindi and
tool-calling before trusting it.

Google Gemini (cloud API, no Ollama or local model):

```powershell
pip install -e ".[gemini]"
$env:GEMINI_API_KEY = "<your key>"
$env:FG_MODEL_PROVIDER = "gemini"
$env:FG_MODEL_ID = "gemini-2.5-flash"   # optional; this is the default
python -m frost_agent.cli agent <field_id> --scenario frost
```

Tested: a manual integration test succeeded on 2026-12-17 with `FG_MODEL_PROVIDER=gemini`,
`FG_MODEL_ID=gemini-3.5-flash-lite`, field `8ef1a744`, and `--scenario frost`. Automated tests
use a mocked Gemini model and make no real API calls. Usage is subject to Google's free-tier
limits and billing policies.

Provider selection uses `FG_MODEL_PROVIDER` (`ollama`, `bedrock` or `gemini`) and `FG_MODEL_ID`.
If `FG_MODEL_PROVIDER=gemini` and `GEMINI_API_KEY` is missing, the agent stops with a clear error
and does not fall back to another provider.

Root cause of the earlier `ModuleNotFoundError`: the default `FG_MODEL_PROVIDER` is `ollama`,
and `strands.models.ollama` imports the optional `ollama` package, which was not installed in the
venv (`pip list` had `strands-agents` and `google-genai` only). Also, the repo-root `.env` was
not loaded by `scripts/local_api.py` or the CLI. The local API and CLI now load `.env`, provider
import errors explain the missing extra, and `POST /explain` returns a readable, secret-safe
message while logging the full traceback. Missing Gemini credentials return HTTP 503 with a
clear `GEMINI_API_KEY` message; deterministic risk stays available.
