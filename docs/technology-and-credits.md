# Frost Guardian Technology and Credits

## Product technology

### Frontend

- React
- TypeScript
- Vite
- React Router
- Tailwind CSS
- Recharts
- Vitest and Testing Library
- Browser speech playback for AI explanation text

### Backend

- Python 3.12
- Standard library HTTP server and JSON storage
- Lambda-compatible handlers
- pytest and ruff

### Weather and safety

- Open-Meteo forecast API
- Crop/stage rules in `services/risk_engine/data/crop_rules.json`
- Explicit demo weather scenarios

### AI

- AWS open-source Strands Agents
- Ollama, Google Gemini or Amazon Bedrock model adapters
- Deterministic risk engine remains separate from the model

### Messaging and storage

- In-app notification inbox
- Meta WhatsApp Business Cloud API
- Local JSON or Amazon DynamoDB

### Infrastructure

- AWS SAM
- Amazon API Gateway HTTP API
- AWS Lambda
- Amazon DynamoDB
- Amazon EventBridge
- LocalStack-compatible DynamoDB endpoint

## Development acknowledgements

Frost Guardian received AI-assisted development support from GitHub Copilot, ChatGPT, Claude,
Codebuff and Antigravity. Those tools helped generate, inspect and revise code and documentation;
the project team remains responsible for the implementation and verification claims.

The product runtime is separate: the runtime AI layer uses Strands Agents and a configured model
provider. No development AI tool is presented as an independent project owner or runtime service.

## Sources

- Open-Meteo weather and geocoding APIs.
- AWS Strands Agents open-source framework.
- AWS SAM and Lambda documentation.
- Meta WhatsApp Cloud API documentation.
- Existing project source and test evidence.

Agricultural thresholds require expert and official source review before being presented as
verified. The current source inventory is in
[crop-rules-sources.md](crop-rules-sources.md).
