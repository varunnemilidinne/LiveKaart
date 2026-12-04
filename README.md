# LiveKaart

> **What:** the smartest way to buy South Asian groceries: live store deals, best-price carts and an AI shopping assistant, on web, iOS and Android.
> **Why:** shoppers drive store to store to find who has an item and at what price, and an AI that guesses stock is worse than none.
> **Proof:** assistant latency 3.7 s → 1.5 s · repeats in 0.8 s at $0 · 60-query search gate per deploy · 99.91% uptime · Haversine, Levenshtein and Soundex in the cart comparison.
> **Design:** [Read the full system design](https://github.com/varunnemilidinne/varunnemilidinne/blob/main/docs/livekaart.md)

## Timeline

Built from **Jun 2026 to Nov 2026** in a private development repository: **330 commits**. This public repository is a cleaned copy of that code, with keys and personal data removed, so its own history starts in December 2026.

| Month | Commits | What shipped |
|---|---|---|
| Jun 2026 | `██████████` 157 | Web and mobile launch: stores, deals, cart, login, Android production build |
| Jul 2026 | `██████    ` 100 | v1.1.0: photo cropper, store onboarding, catalog import wizard, address autocomplete |
| Sep 2026 | `██        ` 29 | AI gateway with catalog-versioned cache, search command center, production health console |
| Oct 2026 | `██        ` 30 | AI recipe search, Siri 'Ask LiveKaart', Next.js 15 + React 19, security patches |
| Nov 2026 | `█         ` 14 | Website menu and header redesign, faster API (connection reuse, CDN-cached reads) |



LiveKaart is the smartest way to buy South Asian groceries: live deals from
local stores, best-price carts, and an AI shopping assistant with voice.

| Surface | Code | Runs on | Address |
|---|---|---|---|
| API | `backend/` (FastAPI + SQLModel), entry `api/index.py` | Vercel project `desi-deals-api` (Python) | https://api.livekaart.com |
| Website and admin | `website/` (Next.js 14) | Vercel project `livekaart.website` | https://livekaart.com |
| Mobile app | `mobile/` (Expo SDK 56, expo-router) | EAS Build / App Store / Google Play | `com.livekaart.app` |
| Database, auth, storage | `database/sql/` | Supabase project `kgyeftgpyjrlsgwndglt` | |
| Production health | `backend/ops/`, `website/app/admin/(protected)/ops/` | same as above | https://livekaart.com/admin/ops |

## Repository layout

```
api/            Vercel entry point for the FastAPI app
backend/        API: routers/, agents/, ops/ (monitoring), models, auth
website/        Next.js site, owner portal, admin portal, /api route handlers
mobile/         Expo app; modules/lk-native-crash is the native crash reporter
database/       sql/ (apply-once scripts, date-ordered) and scripts/
scripts/        seed and scrape tools; ops/ = production test suites; dev/ = manual checks
tests/          pytest: unit (test_backend.py) and e2e (Playwright) suites
docs/           RUNBOOK.md: deploy, release, cron, monitoring, incidents
.github/        test.yml (daily e2e) and ops-tests.yml (hourly and daily ops suites)
```

## Local development

```bash
# API
cp .env.example .env            # fill in values; never commit .env files
uv pip install -e ".[dev]"
uvicorn backend.main:app --reload

# Website
cd website && npm install && npm run dev

# Mobile
cd mobile && npm install && npx expo start
```

## Tests

```bash
pytest tests/test_backend.py                          # unit
BASE_URL=https://livekaart.com pytest tests/e2e/      # end to end against production
python scripts/ops/suites.py                          # ops suites (needs the env in docs/RUNBOOK.md)
```

## Deploying and releasing

See [docs/RUNBOOK.md](docs/RUNBOOK.md). In short: the API and the website deploy
with the Vercel CLI (the projects are not connected to GitHub), and the mobile
app is built and submitted with EAS.

## Branches

`main` is the default branch and matches production. Work on a feature branch
and open a pull request into `main`.
