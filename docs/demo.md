# Frost Guardian Demo Guide

The demonstration should be completed in three minutes and make it clear what is live, simulated
and not yet deployed.

## 0:00-0:25 — The problem

Start with one field and one cold night:

> A flowering crop can face meaningful frost damage overnight. A generic temperature forecast
> does not know the crop, the field or who should respond if the farmer does not acknowledge.

Show that Frost Guardian treats weather, crop stage and family follow-up as one workflow.

## 0:25-0:55 — Register the field

Open **Fields** and add:

- Papa's mustard field
- Crop: mustard
- Stage: flowering
- Location: Gwalior or another visible location
- Family contact and preferred language

Explain that the field, not the whole city, is the unit of the check.

## 0:55-1:25 — Forecast and risk

Open field detail and show:

- Expected low and forecast period.
- Crop threshold.
- Confidence and risk level.
- Reason for the result.
- `unavailable` behavior if data is missing.
- Provisional threshold warning.

Say that the risk decision comes from deterministic rules. The AI is not allowed to decide risk.

## 1:25-1:50 — AI explanation

Press **Explain with AI**.

- In demo mode, say the explanation is simulated.
- In connected mode with a provider, show the labelled AI explanation.
- Explain that the app retains the deterministic result if AI fails.

## 1:50-2:20 — Alert and acknowledgement

Trigger a frost alert using demo weather or the local API.

Show:

- Persistent alert.
- In-app inbox unread state.
- `local outbox` or WhatsApp channel.
- Acknowledge action.
- The fact that acknowledgement prevents family escalation.

Use honest wording: a local outbox record is simulated. WhatsApp `sent` only means provider
acceptance.

## 2:20-2:45 — Family escalation

For an unacknowledged alert, show the wait state and family escalation state.

If the wait period is not practical during the video, use the local development endpoint or
demo state and label it as an accelerated demonstration.

## 2:45-3:00 — AWS and verification

Show the architecture diagram and end with:

> Frost Guardian has working Lambda-compatible handlers, local persistence, a SAM design, Open-Meteo
> integration and a Strands agent. AWS resources are not represented as deployed, and live
> WhatsApp/AI credentials were not confirmed unless the team demonstrates them on screen.

## Demo backup

If the network or model is unavailable:

1. Open frontend demo mode.
2. Use a frost scenario.
3. Show the same screen and label it simulated.
4. Demonstrate the backend local API and test suite in a terminal.

Do not hide a provider failure or substitute demo weather in connected mode.
