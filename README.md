# Frost Guardian

**Frost Guardian is a field-specific frost early-warning and family-escalation system for Indian farming families.**

> पाला आए उससे पहले, परिवार को खबर मिले।  
> Know the frost risk before it reaches the crop, and make sure the family knows it arrived.

Built for the **WeMakeDevs × AWS Winter Hacks** hackathon.

Created by **Surya Dev Tiwari** and **Ayushmani Singh Gour**.

[Architecture](docs/architecture.md) · [Local AWS tools](docs/aws-implementation.md) ·
[Impact](docs/impact.md) · [Technology](docs/technology-and-credits.md)

---

## Why this project

A cold night can damage a flowering or young crop in hours. A general weather application is
often not enough: it does not know the crop, its growth stage, the field location, or who should
be contacted when a farmer does not reply.

Frost Guardian starts with one field and one moment: **what is the risk tonight, what should the farmer
do, and did the warning reach the family?**

## Who it is for

- A farmer or field owner who needs a simple, understandable frost warning.
- A son or daughter living elsewhere who wants to confirm that the warning was received.
- Families who need both an alert and an acknowledgement trail, not just a temperature chart.

The interface supports 11 languages: English, Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali,
Marathi, Gujarati, Odia and Punjabi. Translation tests confirm matching keys across all 11 locales.

## What works today

1. **Create a field:** enter a name, crop, growth stage, coordinates or place, language and
   family contact details.
2. **Get an hourly forecast:** Open-Meteo supplies the forecast for the field coordinates.
   Demo mode provides clearly labelled sample weather.
3. **Evaluate frost risk locally:** the deterministic engine calculates a score, confidence,
   low/moderate/high/critical level, reasons and crop-specific guidance.
4. **Keep AI outside the decision:** a Strands agent explains the saved evaluation. It cannot
   change the risk level or create an alert.
5. **Create an owned, persistent alert:** repeated checks are deduplicated for six hours.
6. **Acknowledge or delete:** the web inbox shows alert and reminder history, unread state,
   acknowledgement and honest delivery state.
7. **Escalate if there is no reply:** after the configured wait period, a family escalation can
   be recorded once. WhatsApp is used only when configured, consented and properly credentialed.
8. **Schedule reminders:** a field can be checked every 1, 6, 12, 24, 48 or 168 hours.

## Why Frost Guardian is different

| Capability | Frost Guardian |
|---|---|
| Weather location | One forecast per registered field |
| Risk decision | Crop and growth-stage aware deterministic rules |
| AI role | Explains a completed evaluation only |
| Missing data | `unavailable` or HTTP 422, never false-safe |
| Alert history | Persistent alert, acknowledgement and escalation state |
| Family workflow | Alert, wait, escalation and acknowledgement |
| Languages | 11 interface locales |
| Local operation | Demo mode uses sample data; connected mode uses the local API |

## Product flow

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    Farmer["Farmer or family"] --> Dashboard["React dashboard"]
    Dashboard --> API["Local HTTP API"]
    API --> Fields["Field registry"]
    API --> Forecast["Forecast service"]
    Forecast --> Weather["Open-Meteo API"]
    API --> Risk["Deterministic risk engine"]
    Risk -->|"saved evaluation"| Explain["Strands explanation"]
    Explain -->|"model inference"| Gemini["Gemini model API"]
    Gemini -->|"explanation text"| Dashboard
    Risk -->|"alert decision"| Notifier["Notifier and scheduler"]
    Notifier --> Inbox["In app alerts"]
    Inbox -->|"acknowledgement"| Notifier
    Notifier -->|"if no acknowledgement"| Escalation["Family escalation"]
    Notifier --> Outbox["Simulated local outbox"]
```

The **risk engine decides**. The **Strands agent explains**. The **notifier records and delivers**.

## Screens

The frontend includes a landing page, overview, field list, field detail, weather view, alert
history, family contact page, authentication and settings.

<!-- Add judged screenshots only after recording the final UI. -->

- **Landing:** plain-language problem, current status and primary action.
- **Field detail:** weather, crop threshold, risk, reasons, recommendations and AI explanation.
- **Alerts:** in-app history, delivery state and acknowledgement.
- **Family:** parent, child and consent details for the registered field.

## Local AWS open-source implementation

| Tool | Local role |
|---|---|
| AWS Strands Agents | Open-source agent loop and model-provider integration |
| DynamoDB Local | Local persistence backend |
| Local HTTP API | Runs the Lambda-compatible handlers on the developer machine |
| JSON stores and simulated outbox | Local app data and notification flow |

Frost Guardian follows the event's local AWS open-source path. Its handlers run through
`scripts/local_api.py`, with Strands Agents for explanations and DynamoDB Local for local persistence.
See
[local AWS tool notes](docs/aws-implementation.md).
Its modular services and storage adapters also make migration to AWS cloud services straightforward.

## Technology

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, Vitest.
- **Backend:** Python 3.12, standard-library HTTP and JSON storage, Lambda-compatible handlers.
- **Weather:** Open-Meteo, with demo forecast scenarios.
- **AI:** AWS open-source Strands Agents with Gemini and Ollama model-provider adapters.
- **Messaging:** in-app inbox, official Meta WhatsApp Cloud API, local simulated outbox.
- **Local runtime:** Python HTTP API, JSON or DynamoDB Local persistence, simulated notification outbox.
- **Testing:** pytest, ruff, cfn-lint, Vitest, ESLint and TypeScript.

## Run the application

### Windows PowerShell

Backend:

```powershell
cd C:\Projects\frost-guardian
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
python scripts\local_api.py
```

Frontend in a second terminal:

```powershell
cd C:\Projects\frost-guardian\frontend
npm install
# Create frontend\.env:
# VITE_FG_DATA_MODE=api
# VITE_FG_API_BASE_URL=http://127.0.0.1:3000
npm run dev
```

To open the explicitly labelled demo with no backend:

```powershell
cd C:\Projects\frost-guardian\frontend
npm install
npm run dev
```

The default frontend demo uses labelled sample data and is useful for previewing the UI.

## Run tests

```powershell
python -m pytest
ruff check . && ruff format --check .
cfn-lint infra/template.yaml

cd frontend
npm run lint
npm run typecheck
npm test
npm run build
```

## Safety and limits

- Crop thresholds are **provisional** and are not expert-validated.
- Frost Guardian provides advisory warnings, not crop-loss predictions or guarantees.
- A missing forecast or evaluation is shown as unavailable, never safe.
- WhatsApp `sent` means provider acceptance; it does not prove physical delivery.
- The local demo uses deterministic weather scenarios and a simulated notification outbox.

See [crop rule sources](docs/crop-rules-sources.md).

## Repository structure

```text
services/          independent service modules and Lambda handlers
frontend/          React farmer and family dashboard
infra/             local DynamoDB setup and supporting infrastructure files
contracts/         OpenAPI HTTP contract
docs/              architecture, setup, impact, crop rules and local tooling
scripts/           local HTTP API and setup tools
events/            scheduled-event examples
```

## Development credits

The implementation uses AI-assisted development tools, including GitHub Copilot, ChatGPT, Claude,
Codebuff and Antigravity. These tools assisted development; Frost Guardian's product behavior is
implemented and reviewed in the repository. The runtime product separately uses Strands Agents
and a configured Ollama, Gemini or Bedrock model.

## License

MIT — see [LICENSE](LICENSE).
