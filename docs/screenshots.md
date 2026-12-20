# Frost Guardian Screenshots

The gallery highlights the main farmer workflow and the dashboard's supporting features.

## Main experience

### How it works

![Frost Guardian explains its four-step weather-to-family-alert workflow](screenshots/how-it-works.png)

### Dashboard overview

![Dashboard with current frost risk, forecast, reasons and recommended action](screenshots/overview.png)

## Fields and weather

### My fields

![Registered field card with crop, growth stage and family details](screenshots/my-fields.png)

### Add a field

![Field form with crop, growth stage, location and optional family contacts](screenshots/add-a-field.png)

### Weather and forecast

![Hourly weather forecast and crop harm threshold chart](screenshots/weather-and-forecast.png)

## Alerts and family follow-up

### Alerts

![Frost alert with delivery state, acknowledgement and escalation controls](screenshots/alerts.png)

### Notification history

![In-app notification history with acknowledgement controls](screenshots/notification-history.png)

### Family

![Family contact and acknowledgement status with escalation flow](screenshots/family.png)

## Explanation and preferences

### AI explanation

![AI explanation of a saved frost evaluation, with the deterministic risk boundary](screenshots/ai-explanation.png)

### Language switch

![Language selector showing available translated interface options](screenshots/language-switch.png)

### Dark theme

![Frost Guardian landing page in dark theme](screenshots/dark-theme.png)

### Mobile view

![Responsive dashboard displayed in a narrow mobile layout](screenshots/mobile-view.png)

## Account screens

### Sign up

![Account creation form](screenshots/sign-up.png)

### Log in

![Sign-in form](screenshots/log-in.png)

## About the sample data

These screenshots were taken on 20 December 2026 using a **test field** named `alice`, with
coordinates in **Iceland**. We chose Iceland deliberately: it was about 13°C in Gwalior that day,
and Iceland gave a **real, live frost forecast** from Open-Meteo (a low of -18.6°C), so the full
flow could be shown with real weather data instead of invented numbers.

- The crop (mustard, flowering) and its 0°C threshold are **provisional** placeholders. This field
  demonstrates the product logic and is not agronomic advice for Iceland.
- The alerts are **simulated**: they are queued in a local outbox and are not delivered to anyone.
  External messaging is disabled in this build.
- The names `alice`, `bob` and `charlie` are test data.
