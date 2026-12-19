# auth service

Simple user registration, sign-in, profile management, and account deletion backed by DynamoDB (`FG_USERS_TABLE`) or local JSON (`.local/users.json`).

## Endpoints (`contracts/openapi.yaml`)

- `POST /auth/signup` — Register with `name`, `email`, `mobile`, `password`, optional `preferred_language`, and optional base64 `avatar_url`.
- `POST /auth/login` — Sign in with `identifier` (`email`, `mobile`, or `name`) + `password`.
- `GET /auth/me` — Return the authenticated user's profile.
- `PATCH /auth/me` — Update `name`, `preferred_language`, or `avatar_url` (`null` clears the photo).
- `DELETE /auth/me` — Delete the authenticated user account (`local_api.py` cascades owned fields and notification/alert state).

## Auth & Isolation

- Passwords are hashed with PBKDF2-HMAC-SHA256 (`120,000` iterations) and random 16-byte salts.
- Sessions use HMAC-SHA256 signed `fg1.<payload>.<sig>` tokens verified by `authorizer.py` (`BearerAuthorizer` in `infra/template.yaml`).
- Every field, alert, reminder, and notification record is scoped to the signed-in user's `owner_id`.
