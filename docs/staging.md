# docs/staging.md — the staging environment

Written 2026-12-17, before B0. **Why:** the beta changes the schema (B1 adds owners to every table)
and production holds Sahil's real vault. Every beta slice is deployed and checked on staging first;
only then is it merged to `main`, which deploys production.

**Shape:** one Railway project, two environments. `production` is what exists today. `staging` is a
copy with its **own empty Postgres**, its own token and smaller spend caps. Staging deploys from the
`staging` branch; production still deploys from `main`.

```
feature branch ──merge──▶ staging ──(checked on the staging URL)──▶ main
                           │                                         │
                  Railway "staging" env                     Railway "production" env
                  own Postgres, APP_ENV=staging              Sahil's vault, unchanged
```

What code does about it (read at build time; Railway rebuilds when a variable changes): with `APP_ENV=staging` every screen shows an orange **STAGING** bar and the
installed app is called "Mynd staging", so the two are never confused on the phone. `npm run
db:migrate` and `db:seed` print the target host before they touch anything. `/api/health` is unchanged
and still returns only `{"ok":true}`.

---

## The human's part, in Railway's dashboard

1. **Create the branch** `staging` from `main` on GitHub (or ask Claude to push it).
2. In the Mynd project, open the environment switcher (top left) → **New Environment** → name it
   `staging` → **Duplicate** `production`. This copies the services and their variables. The
   Postgres service in staging is a **new, empty** database, not a copy of the vault.
3. Still in `staging`, on the **app service**:
   - Settings → Source → branch **`staging`**.
   - Variables — change these, keep the rest as duplicated:

     | Variable | Staging value |
     |---|---|
     | `APP_ENV` | `staging` |
     | `DATABASE_URL` | the **staging** Postgres internal URL. Use the reference `${{Postgres.DATABASE_URL}}` so it resolves inside this environment. Check it does not say production's host. |
     | `SECRET_TOKEN` | a new one (command below). Never the production token. |
     | `DAILY_CALL_CAP` | `100` |
     | `MAX_CALLS_PER_RUN` | `20` |

   - Settings → Networking → **Generate Domain**. That is the staging URL.
4. On the **cron service** in `staging`: branch `staging`, Settings → Config-as-code path
   **`/railway.cron.json`** (it runs `npm run organize:cron`, hourly, with no web server, healthcheck
   or migration; without it the service would pick up `railway.json` and start the web app), and the
   same variables as the staging app (the `DATABASE_URL` reference above, `APP_ENV`, model settings,
   caps and key). An hourly run with an empty inbox costs nothing; hourly instead of production's
   twice a day so things shared or captured on staging are filed while you're testing.
5. In the Anthropic console, the provider-side monthly cap covers both environments (same key). Lower
   it if needed; the code caps above apply per environment because each has its own `model_calls`.

New token (PowerShell):

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Set up the staging database (once, from the laptop, PowerShell)

Take the staging Postgres **public** URL from Railway (Postgres service → Connect). Setting it for one
PowerShell session overrides `.env` (which keeps pointing at production) without editing the file:

```powershell
$env:DATABASE_URL = "<staging public Postgres URL>"
```

```powershell
$env:SEED_FOLDERS_FILE = "testers/example.json"
```

```powershell
npm run db:migrate
```

```powershell
npm run db:seed
```

Both print `Target database: <host>/<name>` first; it must be the staging host. Close that PowerShell
window afterwards so the next command goes back to production's `.env`.

## Verify (done when all pass)

1. `https://<staging domain>/api/health` returns exactly `{"ok":true}`.
2. The staging URL shows the orange STAGING bar; the production URL does not.
3. The staging token unlocks staging; the production token does **not** unlock staging, and the
   staging token does not unlock production.
4. Dictate a thought on staging. It appears in staging's Captures and **not** in production's.
5. Push a trivial commit to `staging`: staging redeploys, production does not.
6. Run one Ask on staging. It answers or says "not in your notes" — this is also B0's first live-model
   check, done where a failure costs nothing.

## Rules from now on

- Migrations run against staging first, then production, each by hand (E3 still holds).
- A slice merges to `main` only after its "done when" passes on the staging URL.
- Nothing real goes into staging. It may be wiped at any time.

## B1 additions

- Staging migrates itself on every start (`npm run migrate:on-start` before `npm start`, only when
  `APP_ENV=staging`). A failed migration stops the new deploy; the previous one keeps serving.
- Google sign-in needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the staging app service, and the
  OAuth client must list `https://mynd-staging.up.railway.app/api/auth/google/callback` as a redirect URI.
- `POST /api/dev/test-user` (staging only, original token only) makes a throwaway account for checks.
