# OneMail

OneMail is a local-first mail hub built on top of a Vite React SPA plus a local Node/TypeScript API. It unifies multiple Gmail and Yahoo accounts into one inbox view, lets you open full conversations, reply from the real owning mailbox, compose from a selected account, and run mailbox actions against the real provider.

## MVP scope

- Unified inbox across all connected Gmail and Yahoo accounts
- Thread-oriented list with best-effort Yahoo conversation reconstruction
- Thread detail with attachment download
- Reply from the mailbox that owns the selected thread
- New compose with explicit sending account
- Remote `mark as read`, `archive`, and `delete`
- Local persistence for accounts, credentials, cache, and sync state
- Sync on app start plus manual refresh

## Stack

- Frontend: React 19, Vite, TypeScript
- Backend: Express, TypeScript
- Local storage: SQLite via `better-sqlite3`
- Gmail: Gmail API + Google OAuth
- Yahoo: IMAP + SMTP with Yahoo app password or Yahoo OAuth
- Tests: Vitest, React Testing Library, Supertest

## Local setup

### Prerequisites

- Node.js 20+
- npm
- A Google Cloud project with Gmail API enabled
- A Yahoo mailbox, either with an app password or with a Yahoo developer app approved for restricted mail scopes

### Install

```bash
npm install
cp .env.example .env
```

Fill in `.env` with your Google OAuth credentials before trying Gmail connect. For normal local use, you do not need to set port, origin, or Gmail redirect overrides.

### Run

```bash
npm run dev
```

Default local endpoints:

- Web app: `http://localhost:5173`
- API: `http://localhost:4310`

## Environment

Standard local setup usually needs only:

- `ONEMAIL_DB_PATH`: SQLite database path for local cache and credentials
- `GOOGLE_CLIENT_ID`: Google OAuth client id
- `GOOGLE_CLIENT_SECRET`: Google OAuth client secret

Optional overrides:

- `ONEMAIL_SERVER_PORT`: local API port, default `4310`
- `ONEMAIL_CLIENT_ORIGIN`: allowed frontend origin, default `http://localhost:5173`
- `GOOGLE_REDIRECT_URI`: Google OAuth redirect, default `http://localhost:4310/api/accounts/gmail/callback`
- `YAHOO_CLIENT_ID`: Yahoo OAuth client id for redirect-based Yahoo connect
- `YAHOO_CLIENT_SECRET`: Yahoo OAuth client secret for redirect-based Yahoo connect
- `YAHOO_REDIRECT_URI`: Yahoo OAuth redirect, default `http://localhost:4310/api/accounts/yahoo/callback`

## Gmail setup

1. Create OAuth credentials in Google Cloud as a `Web application` client.
2. Enable the Gmail API.
3. Add `http://localhost:4310/api/accounts/gmail/callback` as an authorized redirect URI for that same client.
4. If you override `GOOGLE_REDIRECT_URI`, make sure Google Cloud matches it exactly, including scheme, host, port, path, case, and trailing slash.
5. Copy the client id and secret into `.env`.
6. Restart the API after any `.env` change.
7. Start the app and use `Accounts -> Connect Gmail`.

## Yahoo setup

Preferred path: Yahoo OAuth

1. Create a Yahoo developer app and obtain `YAHOO_CLIENT_ID` and `YAHOO_CLIENT_SECRET`.
2. Add `http://localhost:4310/api/accounts/yahoo/callback` as an authorized redirect URI for that Yahoo app, or match your `YAHOO_REDIRECT_URI` override exactly.
3. Make sure Yahoo has approved your app for restricted mail scopes. Yahoo states these scopes are not self-serve and require Developer Access approval.
4. Add the Yahoo client id and secret to `.env`.
5. Restart the API.
6. Start the app and use `Accounts -> Connect Yahoo`.

Fallback path: Yahoo app password

1. Generate a Yahoo app password for the mailbox you want to connect.
2. Start the app.
3. Open `Accounts`.
4. Fill the manual Yahoo section.
5. Submit `Connect Yahoo with app password`.

Yahoo official note: mail access through OAuth is gated behind restricted scopes and developer approval, so the app-password path remains available as a fallback.

## Local data storage

By default OneMail stores its SQLite database at:

```text
./data/onemail.db
```

This local database contains:

- connected account records
- saved credentials/tokens
- synced threads and messages
- attachment metadata
- sync timestamps

In this MVP, secrets stay on the local machine and are not encrypted with an OS keychain yet.

## Useful commands

```bash
npm run dev
npm test
npm run build
npm run lint
```

## Current limitations

- Personal local tool only; there is no authentication or multi-user tenancy
- No background polling or push sync yet
- Yahoo threading is best-effort and based on message headers plus normalized subject
- Search is client-side inbox metadata search only; it does not search full remote mailbox bodies server-side yet
- Tests use mocked provider boundaries; live Gmail/Yahoo credentials are not exercised in CI-style verification

## Verification status

Latest local verification completed in this workspace:

- `npm test`
- `npm run build`
- `npm run lint`
