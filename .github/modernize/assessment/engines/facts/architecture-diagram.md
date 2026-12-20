# Architecture Diagram

These diagrams summarize Frost Guardian's local application architecture and the relationships
between its major components.

## Application Architecture

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph UserLayer["User experience"]
        Farmer["Farmer or family"]
        ReactUI["React dashboard"]
        LocaleSet["11 language dictionaries"]
    end
    subgraph AppLayer["Local application"]
        LocalAPI["Local HTTP API"]
        AuthHandler["Authentication handler"]
        FieldHandler["Field registry"]
        ForecastHandler["Forecast service"]
        RiskHandler["Deterministic risk engine"]
        NotifierHandler["Notifier and scheduler"]
        ExplainHandler["Explanation endpoint"]
        StrandsRuntime["Strands Agents"]
    end
    subgraph DataLayer["Local state"]
        JsonStore[("JSON storage")]
        LocalDb[("DynamoDB Local")]
        LocalOutbox["Simulated notification outbox"]
    end
    subgraph ExternalLayer["External APIs"]
        WeatherApi["Open-Meteo API"]
        GeminiApi["Gemini model API"]
        WhatsAppApi["Optional WhatsApp API"]
    end

    Farmer --> ReactUI
    LocaleSet -->|"localized interface"| ReactUI
    ReactUI -->|"local HTTP"| LocalAPI
    LocalAPI --> AuthHandler
    LocalAPI --> FieldHandler
    LocalAPI --> ForecastHandler
    LocalAPI --> RiskHandler
    LocalAPI --> NotifierHandler
    LocalAPI --> ExplainHandler
    ForecastHandler -->|"forecast request"| WeatherApi
    RiskHandler -->|"saved evaluation"| ExplainHandler
    ExplainHandler -->|"builds agent request"| StrandsRuntime
    StrandsRuntime -->|"model inference"| GeminiApi
    GeminiApi -->|"model response"| StrandsRuntime
    StrandsRuntime -->|"explanation text"| ReactUI
    AuthHandler -->|"default local store"| JsonStore
    FieldHandler -->|"default local store"| JsonStore
    NotifierHandler -->|"default local store"| JsonStore
    FieldHandler -.->|"local integration option"| LocalDb
    NotifierHandler -.->|"local integration option"| LocalDb
    NotifierHandler -->|"simulated delivery"| LocalOutbox
    NotifierHandler -.->|"optional configured channel"| WhatsAppApi
```

### Technology Stack Summary

| Layer | Technology | Version | Purpose |
|---|---|---|---|
| Presentation | React | 19.3.1 | Farmer and family dashboard |
| Presentation | TypeScript | 6.0.3 | Typed UI, state and API contracts |
| Localization | 11 translation dictionaries | Current source | English, Hindi and 9 regional languages |
| Local API | Python standard library | Python 3.12 | HTTP routing to service handlers |
| Service logic | Independent Python modules | Python 3.12 | Auth, field, forecast, risk and notification workflows |
| Agent | AWS Strands Agents | `>=1.0` optional extra | Explain saved deterministic evaluations |
| Persistence | JSON storage | Local | Default field, user and workflow state |
| Persistence | DynamoDB Local | 1.25.1 | Local persistence backend |
| Weather | Open-Meteo API | External API | Forecast and location data |
| Model provider | Gemini API | `gemini-3.5-flash-lite` tested | Language explanation through Strands |

### Data Storage & External Services

The local app uses JSON files by default and can use DynamoDB Local for local persistence.
Open-Meteo supplies forecast data, while the Strands explanation path uses the Gemini model
API when enabled. The local notification outbox simulates delivery; WhatsApp is an optional channel.

### Key Architectural Decisions

- The deterministic risk engine alone decides risk and whether to alert; Strands only explains a
  saved result.
- Service modules communicate through shared contracts and the Frost Agent client layer.
- Local JSON storage and DynamoDB Local keep the app testable on a developer machine.

## Component Relationships

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph PresentationLayer["Presentation"]
        cDashboard["React dashboard"]
        cLocales["11 locale dictionaries"]
    end
    subgraph RoutingLayer["Local HTTP routing"]
        cDispatcher["HTTP route dispatcher"]
        cAuthorizer["Bearer authorizer"]
    end
    subgraph ServiceLayer["Service handlers"]
        cAuth["Auth handler"]
        cFields["Field registry"]
        cForecast["Forecast handler"]
        cRisk["Risk engine"]
        cNotifier["Notifier"]
        cScheduler["Scheduler and pipeline"]
        cExplain["Explanation endpoint"]
        cClients["Frost Agent clients"]
        cAgent["Strands agent"]
    end
    subgraph PersistenceLayer["Local persistence"]
        cJson[("JSON storage")]
        cDynamo[("DynamoDB Local")]
        cOutbox["Simulated outbox"]
    end
    subgraph ProviderLayer["Providers"]
        cWeather["Open-Meteo API"]
        cGemini["Gemini model API"]
        cWhatsApp["Optional WhatsApp API"]
    end

    cLocales -->|"localizes labels"| cDashboard
    cDashboard -->|"HTTP requests"| cDispatcher
    cDispatcher -->|"routes"| cAuth
    cDispatcher -->|"routes"| cFields
    cDispatcher -->|"routes"| cForecast
    cDispatcher -->|"routes"| cRisk
    cDispatcher -->|"routes"| cNotifier
    cDispatcher -->|"routes"| cExplain
    cAuthorizer -.->|"guards protected routes"| cFields
    cAuthorizer -.->|"guards protected routes"| cNotifier
    cScheduler -->|"orchestrates local checks"| cClients
    cClients -->|"gets field and forecast"| cFields
    cClients -->|"gets weather"| cForecast
    cClients -->|"evaluates crop risk"| cRisk
    cClients -->|"records alert state"| cNotifier
    cForecast -->|"fetches forecast"| cWeather
    cExplain -->|"builds explanation"| cAgent
    cAgent -->|"requests model response"| cGemini
    cAuth -->|"stores users"| cJson
    cFields -->|"stores fields"| cJson
    cNotifier -->|"stores workflow state"| cJson
    cFields -.->|"optional local table"| cDynamo
    cNotifier -.->|"optional local table"| cDynamo
    cNotifier -->|"writes simulated delivery"| cOutbox
    cNotifier -.->|"optional configured channel"| cWhatsApp
```

### Component Inventory

| Component | Layer | Type | Responsibility |
|---|---|---|---|
| React dashboard | Presentation | React application | Field setup, forecast/risk display, alert and family workflows |
| Locale dictionaries | Presentation | i18n data | Provide the 11 supported interface languages |
| HTTP route dispatcher | API | Local Python HTTP server | Maps local HTTP requests to service handlers |
| Bearer authorizer | API security | Auth module | Verifies bearer tokens for protected routes |
| Field registry | Business logic | Service module | Validates and stores field and family details |
| Forecast service | Business logic | Service module | Fetches or supplies demo hourly forecasts |
| Risk engine | Business logic | Deterministic module | Computes risk, confidence, reasons and alert decision |
| Notifier | Business logic | Service module | Persists alerts, reminders, acknowledgements and escalation state |
| Scheduler and pipeline | Orchestration | Frost Agent modules | Runs checks and reminder workflows |
| Strands agent | AI explanation | AWS open-source SDK | Explains saved evaluations without changing risk decisions |
| Storage adapters | Persistence | JSON and DynamoDB Local | Store local users, fields and workflow state |
| Simulated outbox | Delivery | Local JSON output | Records notification payloads without sending messages |
| Open-Meteo API | External integration | Weather API | Provides forecast and location data |
| Gemini model API | External integration | Model API | Supplies language responses to the local Strands agent |
