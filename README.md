# Frost Guardian

> Your father farms mustard 600 km away. Tonight a frost could destroy months of his work.
> **Frost Guardian watches the sky for him**, warns him in Hindi, listens to his reply, and
> tells you if he doesn't answer.

Built for the **WeMakeDevs x AWS Winter Hackathon**. Open source, MIT licensed.

## What it does

1. A child registers a parent's field: crop, growth stage, location.
2. Every evening an agent checks the forecast and scores the frost risk (with a confidence level).
3. If the night is dangerous it sends the parent a **Hindi alert** with specific advice.
4. If the parent does not reply, it **escalates to the child**: "Papa hasn't replied, please call."
5. Borderline nights are **rechecked later** instead of waking anyone for a false alarm.

## Try it in 2 minutes (no AWS account, no AI model needed)

```bash
git clone https://github.com/SuryaDev87/frost-guardian.git
cd frost-guardian
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
python -m pytest                   # all tests should pass
python -m frost_agent.cli demo     # simulated frost night; messages land in .local/outbox/
```

More options (frontend, local HTTP API, LocalStack/SAM, real Telegram, local AI model): see
[docs/setup.md](docs/setup.md) and [infra/README.md](infra/README.md). The project is local-first:
no AWS account is required.

## How it is built

One folder per service under `services/`, each with its own README, logic, Lambda handler and
tests. Services only talk through the HTTP contracts in [contracts/openapi.yaml](contracts/openapi.yaml).

| Service | Job | Status |
|---|---|---|
| [`forecast`](services/forecast) | Hourly forecast from Open-Meteo | Working |
| [`risk_engine`](services/risk_engine) | Frost score, confidence, alert/recheck/ignore | Working (placeholder crop thresholds) |
| [`field_registry`](services/field_registry) | Fields, crops, contacts, updates | Working locally; DynamoDB adapter mock-tested |
| [`notifier`](services/notifier) | Hindi alert, delivery state, ack, escalation | Working locally with persisted state; outbox simulated; Telegram untested |
| [`frost_agent`](services/frost_agent) | The nightly loop, scheduler, scheduled handler, Strands agent | Working (agent needs a model) |
| [`voice_gateway`](services/voice_gateway) | Hindi text-to-speech and speech-to-text | Planned |
| [`frontend`](frontend) | The child's dashboard | Built; connected mode uses real backend APIs |

Architecture, data flow and design decisions: [docs/architecture.md](docs/architecture.md).

## Where AWS fits

| AWS/open-source tool | Role |
|---|---|
| **Strands Agents** (open source) | The agent that decides, calls tools and escalates |
| **AWS SAM CLI** (`infra/template.yaml`) | Local Lambda build/invocation; not run on this laptop yet |
| **Lambda + API Gateway** | The HTTP service handlers; also run locally through `scripts/local_api.py` |
| **DynamoDB** | Optional cloud-style storage; default is local JSON |
| **LocalStack** | Local DynamoDB emulation, configured but not run on this laptop yet |
| **EventBridge** | Scheduled frost check event in the template; handler tested locally |
| **Amplify** | Planned hosting for the dashboard; local Vite dev server works today |

## Roadmap

- [x] Risk engine with confidence and recheck policy
- [x] Forecast, field registry and notifier services
- [x] Agent loop with escalation (plain code + Strands)
- [x] Demo mode that simulates a frost night
- [ ] Verified crop thresholds from ICAR / state advisories
- [ ] Telegram bot: live send/receive testing
- [ ] Hindi voice notes (text-to-speech) and voice replies (speech-to-text)
- [x] Scheduler for the nightly run and late recheck, plus scheduled handler
- [x] Dashboard (React) and local connected-mode API
- [ ] Optional: deploy to AWS (not required for the local hackathon demo)

## Contributing

We welcome issues and pull requests. Start with [CONTRIBUTING.md](CONTRIBUTING.md). If you use an
AI coding assistant, point it at [AGENTS.md](AGENTS.md).

## Safety

Frost Guardian gives **advisory early warnings** based on public forecasts. It cannot guarantee
that a frost will or will not happen, and the farmer always decides. Crop thresholds are
placeholders until verified. See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
