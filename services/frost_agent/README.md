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

On AWS this service is meant to run as a small always-on container (Lightsail or ECS Fargate).
