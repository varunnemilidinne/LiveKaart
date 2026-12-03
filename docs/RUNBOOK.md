# LiveKaart runbook

How to ship, schedule, monitor and recover LiveKaart. Secret values never go in
this repo; this file names variables only.

## 0. Working copy

Keep the checkout outside iCloud-synced folders (Desktop, Documents). On an
iCloud-synced folder every file read is slow, so git status, git pull, EAS
fingerprinting and Python imports can hang for minutes. The current working
copy is ~/code/Door-Stop (cloned 28 Sep 2026). A fresh clone has no .env or
.vercel links: run `vercel link` in the repo root (project desi-deals-api) and
in website/ (project livekaart.website), then `vercel env pull` if you need
local environment variables. Never commit .env files.

## 1. Deploy the API and the website

Both Vercel projects are deployed with the Vercel CLI. They are not connected to
GitHub, so pushing or merging does not deploy anything.

```bash
# API -> https://api.livekaart.com  (Vercel project desi-deals-api, linked in .vercel/)
vercel deploy --prod

# Website -> https://livekaart.com  (Vercel project livekaart.website, linked in website/.vercel/)
cd website && vercel deploy --prod
```

Checklist:
1. Merge to `main` first so production always matches `main`.
2. Deploy from a clean checkout of `main`. A dirty working tree ships whatever is on disk.
3. After deploying, check `https://api.livekaart.com/health`, `https://livekaart.com`
   and `https://livekaart.com/admin/ops`.
4. Roll back with `vercel rollback` in the same folder, or promote an older
   deployment in the Vercel dashboard.

### Search quality gate (every API deploy)

Before and after deploying the API, run the golden-query evaluation:

    CRON_SECRET=... python scripts/ops/search_quality.py --gate

It scores suggestions and the assistant on 60 golden queries (scripts/ops/golden_queries.json)
against the live catalog and exits 1 if hit rate@5, NDCG@10, zero-result rate, false
positives or assistant errors cross the floors in scripts/ops/search_gate.json. If it fails
after a deploy, roll back to the previous deployment. Raise the floors as search improves.
It also runs in the daily ops suite and shows on /admin/ops (Search quality tab).

## 2. Release the mobile app

App identity: bundle and package `com.livekaart.app`, EAS owner `desideals`,
App Store Connect app id `6781018583`.

Versioning rules:
- `version` in `mobile/app.json` is the store version. Once a version is approved
  on the App Store, that train is closed: bump the version (1.1.1 -> 1.1.2) before
  the next build, or App Store Connect rejects the upload.
- `ios.buildNumber` and `android.versionCode` are bumped automatically by EAS
  (`autoIncrement`, `appVersionSource: local`). Commit `app.json` after each build.
- OTA updates use `runtimeVersion.policy = appVersion`. An update only reaches
  installs with the same `version`. Native changes always need a new build.

Build and submit:

```bash
cd mobile
npx eas-cli build --platform all --profile production
npx eas-cli submit --platform ios --latest
npx eas-cli submit --platform android --latest   # needs the Play service account key (below)
```

Known workaround: the repo lives in an iCloud-synced Desktop folder, and EAS hangs
while fingerprinting `node_modules` there. Build from a copy on a local disk:

```bash
rsync -a --exclude node_modules --exclude ios --exclude android mobile/ ~/lk-build/
rsync -a mobile/modules/ ~/lk-build/modules/      # keep the native crash module's ios/ and android/
cd ~/lk-build && npm ci && EAS_NO_VCS=1 npx eas-cli build --platform all --profile production
# copy the bumped app.json back into mobile/ and commit it
```

Android submit: `eas.json` expects `mobile/google-play-key.json`, a Google Play
service account key. It is git-ignored and not stored on EAS yet. Until it is
added, upload the `.aab` by hand in Play Console under Production, then
Create new release.

## 3. Scheduled jobs

| Schedule (UTC) | Job | Runs from |
|---|---|---|
| 00:00 daily | `/agents/expire-deals` | Vercel cron, API project (`vercel.json`) |
| 08:00 Monday | `/agents/price-monitor` | Vercel cron, API project |
| 12:30 daily | `/ops/cron/daily`: snapshot and alert email | Vercel cron, API project |
| 09:00 daily | `/api/cron/smart-suggest` | Vercel cron, website project (`website/vercel.json`) |
| :05 hourly | `/ops/cron/hourly`: probes, AI spend, invented-price alerts | GitHub Actions `ops-tests.yml` |
| 11:00 daily | every ops test suite, posted to `/ops/tests` | GitHub Actions `ops-tests.yml` |
| 09:00 daily | e2e tests against livekaart.com | GitHub Actions `test.yml` |

Each job exists in exactly one place. Do not add the same path to both Vercel
projects. Cron routes require `Authorization: Bearer $CRON_SECRET`.

GitHub Actions only runs schedules from the default branch (`main`). `ops-tests.yml`
skips with a warning until the repository secrets exist:

```bash
gh secret set CRON_SECRET            # paste the value; same value as the API project's CRON_SECRET
gh secret set RESEND_API_KEY         # failure emails from test.yml
# optional, enables more daily suites:
gh secret set VERCEL_TOKEN; gh secret set VERCEL_TEAM_ID; gh secret set SUPABASE_ACCESS_TOKEN
gh secret set SUPABASE_URL; gh secret set SUPABASE_ANON_KEY; gh secret set EXPO_TOKEN
gh secret set OPS_TEST_OWNER_A; gh secret set OPS_TEST_OWNER_B
```

## 4. Monitoring

- Dashboard: https://livekaart.com/admin/ops. It requires a Supabase login with
  `users.role = 'admin'`, plus MFA when a factor is enrolled.
- Data: `backend/ops/` records every API request, AI call, voice call and search
  into `ops_events`. The web (`website/app/components/OpsBeacon.tsx`) and the app
  (`mobile/lib/ops.ts`) send client events to `/ops/beacon`. Native crashes come
  from `mobile/modules/lk-native-crash` (MetricKit on iOS, ApplicationExitInfo on
  Android).
- Alerts: email through Resend to `OPS_ALERT_EMAIL`, throttled via the `ops_kv` table.
- Store data on the dashboard needs `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_PRIVATE_KEY`
  and `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` on the API project.

## 5. Environment variables

Names only. Values live in Vercel (Production, marked Sensitive), in EAS secrets,
and in GitHub repository secrets. See `.env.example`.

| Where | Variables |
|---|---|
| API project | DATABASE_URL, DATABASE_POOL_URL, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JWT_SECRET, SUPABASE_SECRET_KEY, SUPABASE_SERVICE_KEY (legacy), STORAGE_BUCKET, ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_PLACES_API_KEY, RESEND_API_KEY, CRON_SECRET, ADMIN_EMAIL, ADMIN_NOTIFY_EMAIL, OPS_ALERT_EMAIL, OPS_SPEND_ALERT_USD, LOGO_DEV_TOKEN, ASC_APP_ID, PLAY_PACKAGE |
| Website project | SUPABASE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY (legacy), ADMIN_PASSWORD, BACKEND_URL, NEXT_PUBLIC_API_URL, NEXT_PUBLIC_SITE_URL, CRON_SECRET, ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_PLACES_API_KEY, RESEND_API_KEY |
| GitHub Actions | listed in section 3 |

Rules:
- Never commit a real `.env*` file. `.gitignore` blocks them; `.env.example` is the only one tracked.
- After any leak, rotate the key at its source first, then update Vercel, then redeploy.

### Key rotation (Supabase secret key)

- Server code reads `SUPABASE_SECRET_KEY` (an `sb_secret_` key from Supabase > Settings > API Keys) and falls back to the legacy `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SERVICE_KEY`.
- Rotate: create a new secret key in Supabase, set it in both Vercel projects (Production, Sensitive), redeploy both, check the admin pages, then delete the old secret key in Supabase.
- Undo: delete `SUPABASE_SECRET_KEY` from Vercel and redeploy; the legacy key takes over.
- Do NOT rotate the legacy JWT secret: it also invalidates the anon key built into shipped app versions.
- The legacy service-role key stays valid until legacy keys are disabled in Supabase, which first needs an app release that uses the publishable key.

## 6. Incidents

| Symptom | First checks |
|---|---|
| API 5xx | Dashboard API tab; `vercel logs api.livekaart.com`; Supabase status and pooler connections |
| AI answers wrong or slow | Dashboard AI tab: model errors, p95, spend, invented-price rate |
| Nearby stores empty (`/stores/nearby` 502) | Google Places key: API enabled and billing on in Google Cloud |
| App crash spike | Dashboard Mobile tab (JS and native crashes by version); roll back with an EAS update to the previous update group |
| Cron did not run | Vercel project, Cron Jobs tab; GitHub Actions run history |

Rollback: `vercel rollback` for the API and the website. For the app, republish the
previous update (`npx eas-cli update:republish`) or ship a new build.
