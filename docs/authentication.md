# Authentication and the default user

Dictate requires signing in. The MVP has no sign-up screen: a **seeder** creates a default local user so you can start right away.

## Default credentials

| Field | Value |
| --- | --- |
| Email | `demo@dictate.dev` |
| Password | `dictate-demo-2026` |

These are **local development credentials only**. They exist only in your local SQLite database and give access to nothing outside your machine. Change them for any shared environment (see below).

## Set up the database

The back-end uses **TypeORM** with **SQLite** (`back-end/data/dictate.sqlite`), so there is nothing to install or run besides Node.js.

```bash
pnpm db:setup   # runs pending migrations and seeds the default user
```

Other commands (run from `back-end/` with `pnpm <script>`):

| Command | What it does |
| --- | --- |
| `db:migrate` | Runs pending migrations. The API also runs them on startup. |
| `db:seed` | Creates the default user. Idempotent: running it again keeps a single user. |
| `db:revert` | Reverts the last migration. |
| `db:setup` | `db:migrate` + `db:seed`. |

To start from scratch, stop the API, delete `back-end/data/`, and run `pnpm db:setup` again.

## Changing the default user

Set these in `back-end/.env` **before** running the seeder:

```bash
SEED_USER_EMAIL=you@example.com
SEED_USER_PASSWORD=a-long-password
SEED_USER_NAME=Your Name
```

The seeder never overwrites an existing user. To change the password of the existing default user, delete `back-end/data/` and seed again.

## How it works

- `POST /api/auth/login` checks the email and password. Passwords are stored as salted **scrypt** hashes, never in plain text. The response is a signed **JWT** valid for 12 hours (`JWT_EXPIRES_IN_SECONDS`).
- The front-end keeps the token in `localStorage` and sends it as `Authorization: Bearer <token>`.
- A global guard protects every API route except `GET /api/health` and `POST /api/auth/login`. A missing or expired token returns `401`, and the front-end sends you back to the login page.
- Product connections, discovery runs and conversations are scoped to the signed-in user.
- Wrong email and wrong password return the same message, so the API does not reveal which accounts exist.

## Required settings

`back-end/.env` must define `JWT_SECRET` (at least 16 random characters). Generate one with:

```bash
openssl rand -hex 24
```

Sign-up, password reset and OAuth sign-in are future work (see the `priority: P2` issues).
