# Hackathon demo guide and verification table

## Honest feature verification table

| Feature | Implemented | Verified how | Honest status |
|---|---|---|---|
| Register multiple fields with crop, stage, coordinates, place name, contacts | Yes | pytest (field_registry), Vitest (demo/http), local API smoke | Works locally |
| Field edit and delete with confirmation | Yes | Frontend types/lint/build; delete covered by tests; edit UI not browser-tested | Edit UI not visually verified |
| Field isolation (no stale data on switch) | Yes | State cleared in `AppDataContext` and `FieldDetailPage`; frontend tests pass | Logic tested, no browser check |
| Real weather for each field's coordinates | Yes | Open-Meteo fetch + cache unit tests; live network not re-tested here | Live fetch unverified in this session |
| Provider failure never shows safe | Yes | forecast 502 tests; UI unknown-state logic | Tested with mocks |
| 9 crop configurations with stages and guidance | Yes | risk_engine and field_registry tests | Thresholds provisional, not expert-verified |
| Deterministic risk engine + 4-level risk | Yes | pytest boundary, missing-data (422), handler tests | Tested |
| Crop-specific recommendations (EN/HI) | Yes | pytest rules test; UI shows provisional label | General guidance only |
| Missing weather = insufficient data, never safe | Yes | pytest `InsufficientData` + HTTP 422 | Tested |
| In-app alerts, history, unread badge, ack | Yes | pytest alert workflow, Vitest, local API smoke | Works locally |
| Demo acknowledgement and escalation | Yes | Vitest demo persistence test | Simulated and labelled |
| Alert deduplication and idempotent escalation | Yes | pytest workflow + scheduled handler repeat tests | Tested |
| WhatsApp provider abstraction (Meta Cloud API) | Yes | Mocked HTTP tests: success, consent, missing config, rate limit, template, escalation | Live delivery NOT verified |
| WhatsApp consent enforcement | Yes | pytest consent test + field validation tests | Tested |
| Telegram kept as legacy adapter | Yes | Existing test; docs relabelled | Not production channel |
| Family escalation after wait period | Yes | pytest alert workflow + scheduled handler | Tested locally |
| Persistent storage across restarts | Yes | pytest local store + mocked DynamoDB tests | Local verified; DynamoDB mock only |
| Strands agent + Gemini provider | Yes | Mocked pytest; earlier manual Gemini run recorded in PROGRESS.md | Live Gemini not re-tested here |
| AI explanation endpoint `/explain` | Yes | Mocked pytest + Vitest; local API route; live local smoke with missing key returned readable 503 and logged full traceback | Local API only, not in SAM template; live Gemini still needs a key |
| AI failure root cause fixed | Yes | Root cause: default `ollama` provider imported missing `ollama` package, and `.env` was not loaded. Added `.env` loading, clear missing-extra errors, safe endpoint messages | Verified with live local `/explain` returning clear `GEMINI_API_KEY` error; real Gemini call skipped without key |
| AI unavailable keeps deterministic app working | Yes | pytest 503 path + UI error notice | Tested with mocks and live local missing-key smoke |
| Field reminders with 6 intervals | Yes | pytest (1/6/12/24/48/168h, UTC due times, independent fields, persistence, cancel/reschedule) | Works locally; EventBridge automatic cloud trigger not deployed |
| Due reminder processing | Yes | pytest: fresh forecast, deterministic risk, saved evaluation, alert workflow, in-app notification, missing-weather honesty, dedupe, material worsening, escalation; local API smoke with dev trigger | Works locally via CLI/API; live weather depends on Open-Meteo network |
| Notification testing and history | Yes | pytest + Vitest: test notification, history, ack, unread count, delivery states, dev guard; local API smoke; persistence after API restart | Works locally; test endpoint guarded in production-like settings |
| Demo vs connected separation | Yes | Adapter tests; connected errors never fall back to demo | Tested with mocks |
| Route refresh on static hosting | Yes | `public/_redirects` (Netlify) and `vercel.json` rewrites; Vite dev fallback | Not deployed |
| Hindi + English + 9 regional languages | Yes | i18n key parity test, Devanagari test | Newest keys use English fallback outside EN/HI |
| Mobile layout | Existing responsive classes | Earlier headless Chrome checks recorded | New changes not visually rechecked |
| SAM template, API Gateway routes, DynamoDB tables, EventBridge schedule | Yes | `cfn-lint infra/template.yaml` | Not built, deployed or run on AWS |
| Lambda handlers | Yes | Run locally via `scripts/local_api.py` | Not deployed |
| LocalStack DynamoDB | Configured | Not run (Docker/LocalStack not installed) | Unverified |

## Start the app

Windows PowerShell:

```powershell
# Terminal 1: backend (local API, JSON storage in .local/)
cd C:\Projects\frost-guardian
.\.venv\Scripts\python.exe scripts\local_api.py

# Terminal 2: frontend connected mode
cd C:\Projects\frost-guardian\frontend
# Create .env with:
# VITE_FG_DATA_MODE=api
# VITE_FG_API_BASE_URL=http://127.0.0.1:3000
npm run dev
```

Without the frontend `.env` file, the app opens in clearly labelled demo mode. The local API
and CLI also load the repo-root `.env` automatically for backend settings.

## Step-by-step farmer workflow demo

1. Open the frontend. Register three fields with different crops and places, for example:
   - "Papa's mustard field" — mustard, flowering, Gwalior (26.2183, 78.1828)
   - "Tomato plot" — tomato, fruiting, Jaipur (26.9124, 75.7873), tick WhatsApp consent
   - "Wheat block" — wheat, flowering, Ludhiana (30.9010, 75.8573)
2. Open each field. Confirm the weather and risk change per field and per crop.
3. Press **Explain with AI** on a field. With Gemini configured, the Strands agent explains the
   saved evaluation and is labelled "AI-generated explanation". Without a model, a clear error
   appears and the deterministic result stays visible.
4. Trigger the evening check locally with demo weather:

   ```bash
   python -m frost_agent.cli schedule --scenario frost --once
   ```

   Or use real weather by calling the local API:
   `POST http://127.0.0.1:3000/scheduled/run` with `{}`.
5. Open **Alerts**. A real alert appears for fields whose decision is `alert`. Outbox delivery
   is shown as simulated/queued. If WhatsApp is configured with consent, the channel and
   `sent` status appear honestly (no real send was verified without credentials).
6. Click **Mark as acknowledged** on one alert. Its escalation becomes "No escalation needed".
7. On another unacknowledged alert, click **Send family escalation now** (or wait for the
   scheduler). In outbox mode it is simulated. In WhatsApp mode it needs child phone and consent.
8. Restart the backend and reload. Fields, alerts, acknowledgement and escalation persist.
9. Reminder workflow: open a field and press **Remind me**, choose 1 hour, 6 hours, 12 hours,
   24 hours, 48 hours or 1 week. The field page shows the next scheduled check in local time.
   To trigger it immediately without waiting, use **Settings -> Notification testing -> Run due
   reminders now (dev)**, or run:

   ```powershell
   .\.venv\Scripts\python.exe -m frost_agent.cli reminders --force --scenario frost
   ```

   Refresh the field or Settings page. The in-app notification history shows the reminder
   result, risk level, recommended action and delivery state. Press **Acknowledge** to mark it
   read. The backend stored UTC timestamps; the UI shows them in local time.
10. Notification testing: in **Settings -> Notification testing**, send a test in-app
    notification, create a reminder for a field, view unread count and history, and acknowledge
    items. Test endpoints return 403 when dev endpoints are disabled or a DynamoDB state table is
    configured.
11. Restart the local API and reload again. Reminders and notification history persist.
12. Switch to demo mode (remove frontend `.env` or set `VITE_FG_DATA_MODE=demo`) to show the
   labelled sample workflow with simulated acknowledgement and escalation. Demo state has a
   reset button in Settings.

## Three-minute hackathon video sequence

1. **0:00–0:25 — Problem.** One cold night can destroy a flowering mustard crop. Generic
   weather warnings do not know the crop, stage or field. Children far away do not know if
   their parents acted.
2. **0:25–0:50 — Register a real field.** Add a field with a real place and crop. Show the
   field list and switch between fields: data changes per field.
3. **0:50–1:20 — Real forecast and deterministic risk.** Show the field detail: source,
   fetch time, expected low, threshold, confidence, reasons and crop-specific provisional
   guidance. Explain missing data shows "unavailable", never safe.
4. **1:20–1:50 — Strands agent explains.** Press Explain with AI. Show the labelled
   AI explanation. State clearly that the risk engine decides risk and AI only explains.
5. **1:50–2:20 — Notification and acknowledgement.** Trigger the scheduled check. Show the
   in-app alert, honest delivery status (simulated outbox or WhatsApp accepted), then
   acknowledge it.
6. **2:20–2:45 — Family escalation.** Trigger escalation for an unacknowledged alert after
   the wait period. Show the escalation status and persistent history after restart.
7. **2:45–3:00 — AWS and honesty.** Show the architecture: Strands Agents, SAM template,
   Lambda handlers, API Gateway routes, DynamoDB tables, EventBridge schedule. Say what was
   run locally and what still needs AWS credentials and official WhatsApp credentials.
