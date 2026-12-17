# Security Policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Use GitHub's private reporting:
the **Security** tab of this repository -> **Report a vulnerability**. We will acknowledge
within a few days and keep you updated.

## Scope

In scope: code in this repository, the SAM template, and anything that could expose a user's
location, phone/chat identifiers or messages, or let someone send alerts on another person's behalf.

## Secrets

- Never commit tokens, keys or `.env` files. `.gitignore` excludes them; `.env.example` lists
  the variables without values.
- If a secret is ever pushed, **revoke it immediately** (for Telegram: @BotFather -> revoke token)
  and then remove it from the repository. Deleting the commit is not enough - assume it is public.
- In AWS, keep secrets in Secrets Manager or SSM Parameter Store, not in plain Lambda
  environment variables, before any real deployment.

## Data we handle

Field location (latitude/longitude), crop type, names, and chat identifiers. Keep only what the
product needs. Do not log message contents or coordinates in production. Voice recordings,
when added, must be stored privately and deleted after processing.

## Safety notice

Frost Guardian provides advisory warnings from public forecast data. It is not a guarantee.
Crop damage thresholds in this repository are placeholders until verified against agricultural
advisories. Do not rely on it for decisions without independent verification.

## Hardening checklist before a real deployment

- [ ] API authentication (Cognito or API keys) and rate limiting
- [ ] Telegram token moved to Secrets Manager
- [ ] Least-privilege IAM per function (SAM policies are already scoped to the table)
- [ ] Dependency updates enabled (Dependabot)
- [ ] CORS restricted to the dashboard's origin
