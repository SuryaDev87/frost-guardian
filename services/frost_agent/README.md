# frost_agent service

**One job:** run the nightly loop - check risk, alert, wait, escalate.

| File | What it does |
|---|---|
| `pipeline.py` | The loop as plain code. Works with **no AI model**; used by the demo and the tests |
| `agent.py`, `tools.py`, `prompts.py` | The same steps as a [Strands Agents](https://strandsagents.com) agent with tools and judgement |
| `clients.py` | The *only* place that talks to other services (in-process locally, HTTP in the cloud) |
| `cli.py` | `demo`, `agent`, `reply` commands |

Run the demo (no AI model, no account): `python -m frost_agent.cli demo`

Run the AI agent: install Ollama, `ollama pull llama3.1`, then
`python -m frost_agent.cli agent <field_id> --scenario frost`.
Test the model's Hindi and tool-calling before trusting it.

On AWS this service is meant to run as a small always-on container (Lightsail or ECS Fargate).
