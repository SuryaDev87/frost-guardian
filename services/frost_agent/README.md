# frost_agent service

**One job:** run the nightly loop - check risk, alert, wait, escalate.

| File | What it does |
|---|---|
| `pipeline.py` | The loop as plain code. Works with **no AI model**; used by the demo and the tests |
| `agent.py`, `tools.py`, `prompts.py` | The same steps as a [Strands Agents](https://strandsagents.com) agent with tools and judgement |
| `clients.py` | The *only* place that talks to other services (in-process locally, HTTP in the cloud) |
| `scheduler.py` | The nightly loop for all fields: evening check, then recheck the `recheck` fields |
| `cli.py` | `demo`, `agent`, `reply`, `schedule` commands |

Run the demo (no AI model, no account): `python -m frost_agent.cli demo`

Run the nightly scheduler for all registered fields:
`python -m frost_agent.cli schedule [--evening 17:00] [--recheck 22:00] [--scenario frost|mild|borderline] [--wait-minutes 45] [--once]`

Fields are processed **one after another** (one at a time), so a slow or failing field delays
the rest of the run. This is a known limitation; a background worker per field is not built yet.

- `run_nightly` handles one night and then returns, so something outside must start it each
  evening (Task Scheduler, cron, EventBridge, or a container loop).
- If it is started after the evening time, it waits until the next day's evening time.

Run the AI agent: install Ollama, `ollama pull llama3.1`, then
`python -m frost_agent.cli agent <field_id> --scenario frost`.
Test the model's Hindi and tool-calling before trusting it.

Run the AI agent with Google Gemini (cloud API, no Ollama or local model):

```powershell
pip install -e ".[gemini]"
$env:GEMINI_API_KEY = "<your key>"
$env:FG_MODEL_PROVIDER = "gemini"
$env:FG_MODEL_ID = "gemini-2.5-flash"   # optional; this is the default
python -m frost_agent.cli agent <field_id> --scenario frost
```

`GEMINI_API_KEY` comes from Google AI Studio. Never commit the key. Gemini is a cloud API:
usage and free-tier quotas are controlled by Google's free-tier limits and billing policies.
API usage is not guaranteed to be free.

Tested: a manual integration test succeeded on 2026-12-17 with `FG_MODEL_PROVIDER=gemini`,
`FG_MODEL_ID=gemini-3.5-flash-lite`, field `8ef1a744`, and `--scenario frost`. All four tools
were invoked. The automated tests use a mocked Gemini model and make no real API calls.

Provider selection uses `FG_MODEL_PROVIDER` (`ollama`, `bedrock` or `gemini`) and `FG_MODEL_ID`.
If `FG_MODEL_PROVIDER=gemini` and `GEMINI_API_KEY` is missing, the agent stops with a clear error
and does not fall back to another provider.

On AWS this service is meant to run as a small always-on container (Lightsail or ECS Fargate).
