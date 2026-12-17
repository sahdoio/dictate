# Authentication and the default user

Dictate requires signing in. The MVP has no sign-up screen: a **seeder** creates a default local user so you can start right away.

## Default credentials

| Field | Value |
| --- | --- |
| Email | `demo@dictate.dev` |
| Password | `dictate-demo-2026` |

These are **local development credentials only**. They exist only in your local PostgreSQL container and give access to nothing outside your machine. Change them for any shared environment (see below).

## Set up the database

The back-end uses **TypeORM** with **PostgreSQL**, which runs in Docker. `make go` does everything; the individual steps are:

```bash
make up         # start PostgreSQL
make db-migrate # apply migrations (the API also runs pending ones on startup)
make db-seed    # create the default user (idempotent)
```

`make db-reset` drops every table, migrates and seeds again. `make go-hard` also wipes the Docker volume. See [SETUP.md](../SETUP.md) for every command.

## Changing the default user

Set these in the root `.env` **before** running the seeder:

```bash
SEED_USER_EMAIL=you@example.com
SEED_USER_PASSWORD=a-long-password
SEED_USER_NAME=Your Name
```

The seeder never overwrites an existing user. To apply new values to the default user, run `make db-reset`.

## How it works

- `POST /api/auth/login` checks the email and password. Passwords are stored as salted **scrypt** hashes, never in plain text. The response is a signed **JWT** valid for 12 hours (`JWT_EXPIRES_IN_SECONDS`).
- The front-end keeps the token in `localStorage` and sends it as `Authorization: Bearer <token>`.
- A global guard protects every API route except `GET /api/health` and `POST /api/auth/login`. A missing or expired token returns `401`, and the front-end sends you back to the login page.
- Product connections, discovery runs and conversations are scoped to the signed-in user.
- Wrong email and wrong password return the same message, so the API does not reveal which accounts exist.

## Required settings

The root `.env` must define `JWT_SECRET` (at least 16 random characters). `make env` (part of `make go`) generates it when empty; by hand: `openssl rand -hex 24`.

Sign-up, password reset and OAuth sign-in are future work (see the `priority: P2` issues).
