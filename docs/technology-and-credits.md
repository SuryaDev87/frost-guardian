# Frost Guardian Technology and Credits

## Project creators

Created by **Surya Dev Tiwari** and **Ayushmani Singh Gour**.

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
- Google Gemini model adapter for Strands explanations
- Ollama adapter for local inference
- Deterministic risk engine remains separate from the model

### Interface languages

English, Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Odia and Punjabi
(11 locales).

### Messaging and local storage

- In-app notification inbox
- Meta WhatsApp Business Cloud API
- Local JSON or DynamoDB Local

### Local tooling

- AWS open-source Strands Agents
- DynamoDB Local for local persistence
- Local HTTP API for Lambda-compatible handlers
- Simulated notification outbox

The modular services and storage adapters make migration to AWS cloud services straightforward.

## Sources

- Open-Meteo weather and geocoding APIs.
- AWS Strands Agents open-source framework.
- AWS SAM and Lambda documentation.
- Meta WhatsApp Cloud API documentation.
- Project source and documentation.

Agricultural thresholds require expert and official source review before being presented as
verified. The current source inventory is in
[crop-rules-sources.md](crop-rules-sources.md).
