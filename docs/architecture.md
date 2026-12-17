# Architecture

## The idea in one picture

```mermaid
flowchart LR
    subgraph Trigger
      S[Scheduler<br/>evening + late recheck<br/>EventBridge / local scheduled handler]
    end
    subgraph Agent["frost_agent (Strands Agents)"]
      A[Agent loop<br/>check - alert - wait - escalate]
    end
    subgraph Services["Service handlers (Lambda + API Gateway / local API)"]
      F[forecast]
      R[risk_engine]
      G[field_registry]
      N[notifier]
    end
    S --> A
    A -->|GET /forecast| F
    A -->|POST /risk/evaluate| R
    A -->|/fields| G
    A -->|POST /notify/*| N
    F --> OM[(Open-Meteo API)]
    G --> D[(Local JSON / DynamoDB via LocalStack)]
    N --> S2[(Workflow state: alerts, ack, escalation, risk evaluation)]
    N --> P([Parent: Hindi alert or simulated outbox])
    N --> C([Child: escalation])
    P -. voice reply .-> N
```

## Service boundaries

| Service | Owns | Does not know about |
|---|---|---|
| `forecast` | Fetching and normalising weather | crops, people, messages |
| `risk_engine` | Frost scoring and the alert policy | where the forecast came from, who gets told |
| `field_registry` | Fields and their owners | weather, risk |
| `notifier` | Message wording, delivery, alert/ack/escalation and risk-evaluation state | how risk is calculated |
| `frost_agent` | The sequence of steps and judgement | the internals of any other service |

Services communicate only through the contracts in `contracts/openapi.yaml`.
`frost_agent/clients.py` is the single place that calls other services.

## Two run modes, same code

| | Local mode (`FG_MODE=local`) | Cloud mode (`FG_MODE=cloud`) |
|---|---|---|
| How services are called | In-process Python calls | HTTP to API Gateway |
| Storage | Local JSON files in `.local/` | HTTP to the local API; DynamoDB if configured |
| Messages | `.local/outbox/` (simulated) or Telegram | Simulated outbox or Telegram |
| Needs an AWS account | No | No for local API/LocalStack; real cloud is not required |

## Nightly flow

1. Scheduler wakes the agent (5 PM) for every registered field.
2. Agent fetches the forecast and asks the risk engine for a score, confidence and decision.
3. `alert` -> notifier sends the Hindi alert to the parent. `recheck` -> run again at 10 PM.
   `ignore` -> do nothing.
4. Agent waits for a reply. No reply in time -> notifier tells the child to call.

## Design decisions

- **Telegram instead of phone calls.** Outbound calls and SMS in India involve telecom
  registration that can take days. Telegram voice notes give the same experience immediately.
- **Score + confidence, not yes/no.** A false alarm at 1 AM costs trust; a missed one costs a crop.
  Borderline nights are rechecked, and the final recheck errs toward warning.
- **Agent loop works without an AI model.** `pipeline.py` is plain code so the product is
  testable and demonstrable anywhere; the Strands agent adds judgement and conversation.
- **Scheduler and escalation timers.** Locally these are simple loops. On AWS the natural fit is
  EventBridge Scheduler and Step Functions; they are not in the first version to keep the
  scope small and the setup free.
- **Self-contained services.** Each service folder can be deployed on its own; small duplication
  (such as `local_dir()`) is accepted to avoid a shared library.

## Local-first implementation notes

- `scripts/local_api.py` runs the Lambda handlers as a local HTTP API with local JSON storage.
- `FG_DYNAMODB_ENDPOINT` points both DynamoDB adapters at LocalStack; the adapters are covered
  by mocked-table tests. LocalStack/SAM were not run on the development laptop.
- Alerts, delivery state, acknowledgements, escalations and risk evaluations are persisted in
  the notifier state store. Duplicate alert creation and escalation claims are safe against
  repeated execution.
- The Strands agent tools still use their legacy per-process wait timer and direct-send path;
  the scheduler/API workflow uses the persistent store.

## What is not built yet

Telegram receive/webhook, voice (TTS/STT), and live browser testing of connected mode. AWS
Secrets Manager wiring is documented for a real deployment only. See the roadmap in the README.
