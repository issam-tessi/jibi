# My GTA

Personal finance tracker. One TypeScript codebase for **web, iOS and Android**.

| Layer | Choice |
| --- | --- |
| App | [Expo](https://expo.dev) (React Native + Expo Router), TypeScript |
| Data | On-device SQLite ([expo-sqlite](https://docs.expo.dev/versions/latest/sdk/sqlite/)); OPFS in the browser |
| Web hosting | [Render](https://render.com) static site (`render.yaml`) |
| Mobile builds | EAS Build / Submit (`eas.json`) |

All data lives in a SQLite database on the device (or in the browser's storage on web). Nothing is sent to a server,
and nothing syncs between devices: each phone or browser has its own data. Profiles ("Who's using jibi?") keep each
person's data apart on a shared device; passwords are hashed and stored locally.

## Setup

1. `npm install`, then:
   - `npm run web`: browser
   - `npm start`: scan the QR code with Expo Go (iOS/Android)

Before you commit, run `npm run typecheck` and `npm run lint`.

## Project layout

```
src/app/                 routes (Expo Router)
  _layout.tsx            auth gate: (app) when signed in, sign-in otherwise
  sign-in.tsx            profile picker + local password
src/lib/db/schema.ts     SQLite schema; add a new entry to MIGRATIONS to change it (never edit old ones)
src/lib/db/client.ts     connection, migrations, queued write transactions
src/lib/db/tracked.ts    undo/redo history for transactions and categories
src/lib/database.types.ts row types
src/lib/money.ts         amounts are integer minor units everywhere
```

## Deploy web to Render

Push to GitHub. In Render: **New > Blueprint**, then pick the repo. No environment variables are needed.

SQLite on web needs `SharedArrayBuffer`, so `render.yaml` (and `metro.config.js` for local dev) send the
`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` headers.

## Mobile release (later)

```
npx eas-cli@latest login
npx eas-cli@latest build --platform all --profile production
npx eas-cli@latest submit --platform ios
```
Before the first store build, set `ios.bundleIdentifier` and `android.package` in `app.json`.
