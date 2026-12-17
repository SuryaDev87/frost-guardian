# Frost Guardian frontend

The farmer and family interface for Frost Guardian. It shows a plain-language frost status, the
reason for the result, a suggested action, the hourly forecast, alert history and family
escalation in English and Hindi.

Status: **built**. Demo mode works with no backend. Connected mode uses the HTTP API endpoints in
`contracts/openapi.yaml`; it does not fall back to demo data when the backend fails.

## Stack

- React 19 + TypeScript + Vite
- Tailwind CSS 4 with design tokens in `src/index.css`
- React Router for routes
- Lucide icons
- Recharts for the forecast chart
- GSAP for the landing hero and status change motion (respects reduced motion)
- Vitest + Testing Library for tests

## Install and run

```bash
cd frontend
npm install
npm run dev       # local dev server (Vite prints the URL)
npm run build     # type-check and production build to frontend/dist
npm run preview   # serve the production build
```

Checks:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Environment variables

Copy `.env.example` to `.env`. Never put secrets in frontend files or `VITE_*` variables.

| Variable | Default | Meaning |
|---|---|---|
| `VITE_FG_DATA_MODE` | `demo` | `demo` uses labelled simulated data; `api` calls the backend |
| `VITE_FG_API_BASE_URL` | empty | Base URL of the local API (`http://127.0.0.1:3000`) or API Gateway (only for `api` mode) |
| `VITE_FG_DEMO_SCENARIO` | `frost` | Initial demo night: `frost`, `mild` or `borderline` |

If `VITE_FG_DATA_MODE` is not set and `VITE_FG_API_BASE_URL` is set, the app uses `api` mode.

## Screens and routes

| Route | Screen |
|---|---|
| `/` | Landing page: value, benefits, how warnings work, disclaimer |
| `/dashboard` | Farmer overview: status, temperatures, reason, action, chart, alerts, family status |
| `/fields` | Field list, risk status per field, add field form |
| `/fields/:fieldId` | Field details, family setup, chart and action |
| `/forecast` | Hourly temperature chart, crop threshold, risk window, forecast source |
| `/alerts` | Alert history with delivery, acknowledgement and escalation status |
| `/family` | Primary contacts, acknowledgement status, escalation steps, local preferences |
| `/settings` | English/Hindi, profile, preferences, demo controls, privacy, help |

## Demo mode

Demo mode is the default. It is clearly marked with a banner on every screen and a "Demo data"
badge. It reuses the backend demo field `8ef1a744` (mustard, flowering) and the same demo
scenarios, thresholds and decision policy as `services/forecast/core.py` and
`services/risk_engine/core.py`. The Demo night selector in the banner switches between
`frost`, `mild` and `borderline`.

- Demo alerts are marked simulated. Delivery is shown as "saved to demo outbox (simulated)".
- Demo acknowledgement shows "awaiting reply (simulated)". No real message is sent.
- Added fields and local settings persist in browser `localStorage` on this device only.
- Reset demo fields from Settings.

## Connected mode and current limits

Connected mode calls: `GET/POST /fields`, `GET/PATCH /fields/{id}`, `GET /forecast`,
`POST /risk/evaluate`, `GET /alerts`, and `POST /alerts/{id}/ack`. It does not call any AI model.
The browser never holds Gemini, AWS or Telegram secrets. For local setup, run
`scripts/local_api.py` and set `VITE_FG_API_BASE_URL=http://127.0.0.1:3000`; see
`docs/setup.md`.

- **Alerts**: the Alerts screen shows real backend alert history, delivery state,
  acknowledgement and escalation. In connected mode an awaiting alert has a "Mark as
  acknowledged" button. Alerts are created by the scheduler/alert API, not by viewing a
  forecast in the browser.
- **Outbox**: local outbox delivery is labelled simulated/queued, never real delivery.
- **Family contacts**: phone number is saved with the field through `PATCH /fields/{id}`.
  Notification preferences and profile settings stay in browser storage only.
- **Current temperature**: the app shows the first forecast hour, labelled as forecast, not a
  measured field reading.
- **Last monitored time**: not available in connected mode.

Remaining limits: no inbound Telegram reply webhook yet; no SMS/voice sending; crop thresholds
are placeholders until verified; real browser visual review of connected mode is still
recommended after UI changes.

## Project structure

```
src/
  main.tsx, App.tsx        entry and routes
  index.css                design tokens, base styles, components
  components/              AppShell, StatusBanner, ForecastChart, ui primitives
  pages/                   one file per route
  services/                types.ts, demo.ts, http.ts, adapter.ts (all data access)
  state/AppDataContext.tsx fields, forecast, risk and alert state
  i18n/                    en.ts, hi.ts, provider and hook
  lib/                     formatting, risk helpers, labels, storage, preferences
  test/                    Vitest setup and tests
```

## Accessibility and design notes

- Semantic landmarks, skip link, labels on every input, error text linked with `aria-describedby`.
- Status is shown with icon, heading and text, not colour alone.
- Large touch targets (most controls are at least 40px high), mobile bottom navigation.
- Reduced motion is respected in CSS and in GSAP animations.
- The palette uses deep forest green, warm off-white, charcoal, amber and red.
- Real browser visual review on phone and desktop screens is still recommended after future UI
  changes; the automated tests cover rendered text and data behaviour only.
