# Urban Air Quality Assistant — Prompt Wars Virtual · Challenge 6

All-India live air quality, personal exposure, and low-emission lifestyle dashboard built with Next.js 15, React 19, strict TypeScript, server-side SQLite telemetry caching, MapLibre GL JS (OpenFreeMap `Positron`), and grounded Google Gemini (`@google/genai`).

> **Zero login · Zero hardcoded AQI · Zero user PII · Live across all 6-digit Indian PIN codes.**

---

## Live Architecture & Data Lineage

| Layer | Live Source & Processing Contract | Key Output |
| :--- | :--- | :--- |
| **1. Pincode -> Geo** | `aniket-thapa.github.io/india-pincode-api` (centroid of non-null coords in India bounds) -> Open-Meteo Geocoding fallback (`district + state`) -> cached permanently in SQLite `pincodes` | Canonical lat/lon, district, state |
| **2. Live Telemetry ETL** | Always-on **Open-Meteo Air Quality & Weather** (`CO µg/m³ ÷ 1000 -> mg/m³`, `Asia/Kolkata` 24h curve) + optional **WAQI** nearest ground station (`<= 25 km`, `< 3h`, inverse US-EPA -> `µg/m³`) | 15-min TTL `air_quality_snapshots` |
| **3. Deterministic Math** | Server-side Indian **CPCB NAQI (0–500)** across all 6 pollutants, Berkeley Earth Cigarette Eq., rolling 2h Best Ventilation Window, Winter Inversion Risk, ARAI/IPCC CO₂ & PM2.5 simulator | Single Zod-verified `AirQualitySnapshot` |
| **4. Visual Map & Charts** | Dynamic `ssr: false` **MapLibre GL + OpenFreeMap `Positron`** (local worker `/maplibre-gl-worker.mjs`, `scrollZoom: false`) + **Recharts** 24h area curve with green safe band | Opaque `#F8FAFC`/`#FFFFFF` WCAG AA UI |
| **5. Grounded GenAI** | `@google/genai` (dynamic runtime model discovery via `ai.models.list()`, optional `GEMINI_MODEL`) with XML `<air_quality_snapshot>` / `<user_profile>` delimiters, strict JSON `responseSchema`, Zod re-validation & honest fallback | Daily Routine, Indoor Hacks & Hinglish Chat |

---

## 3-Click Judge Evaluation Guide

No sign-in or user API key entry is required. Telemetry renders immediately (`<500ms`) while Gemini streams action guidance progressively:

1. **Same-City Personalization (`110001` New Delhi):**
   - Load defaults to **Delhi Commuter (Asthma, No Purifier)** (`110001`). Open **Indoor Hacks** and confirm zero purifier/HEPA advice for a budget no-purifier household.
   - Click **Delhi Family (2 Kids & Senior, HEPA)** (`110001`). Same city and live snapshot, yet **Routine Planner** diverges (`school/kids + senior care`) and **Indoor Hacks** activates `"Uses Your HEPA"` guidance.
2. **All-India + Tier-3 Reach & Commute Impact:**
   - Click **Kolkata Runner (700001)**, or enter custom PIN **`400001`** (Mumbai) or **`415001`** (Satara, Maharashtra) — check live source provenance badge (`Open-Meteo / WAQI • km • HH:MM IST`).
   - Open **Swaps & Simulator** and toggle **Wear Fitted N95 Outdoors** / **Switch Commute to Metro/Bus** to inspect clearly labeled **Estimated** PM2.5 reduction % and avoided CO₂ kg/week.
3. **English & Hinglish Grounded Chat:**
   - Open **Grounded Chat** and try `"Aaj bahar walk kab karu aur khidki kab kholu?"` — answers strictly from the active snapshot and highlights the rolling 2-hour ventilation window.

---

## Setup & Environment Variables

1. Copy `.env.example` to `.env` (already ignored by Git; never commit secrets):
   - `GEMINI_API_KEY`: Server-only Google AI Studio API key (`eval:live` & live AI mode).
   - `GEMINI_MODEL`: Optional override — leave blank for automatic dynamic discovery via `ai.models.list()` (filtered for `generateContent`, ranked by version & latency tier, cached 6h, runtime-evicted on `404`/`429`).
   - `WAQI_API_TOKEN`: Optional free WAQI station token (`https://aqicn.org/data-platform/token/`).
   - `SQLITE_DB_PATH`: Optional SQLite DB path (defaults to `./data/airwatch.sqlite` in dev, `/tmp/airwatch.sqlite` in production).
2. Install dependencies & run locally:
   ```bash
   npm install
   npm run dev
   ```

---

## Build & 3-Tier Verification Commands

```bash
npm run typecheck    # Strict TypeScript check (0 errors, 0 `any`)
npm run lint         # ESLint across src/, tests/, evals/, e2e/
npm run build        # Next.js 15 Turbopack production build
npm run test         # Tier 1: Vitest unit, CPCB math, inverse EPA, ETL & fallback tests (22 tests)
npm run eval:live    # Tier 2: Unmocked live Gemini evals -> evals/loss_report.json
npm run test:e2e     # Tier 3: Playwright (1440x900 & 375x812) + @axe-core/playwright WCAG 2.1 AA
```

---

## Vercel Deployment (GitHub -> Vercel Hobby Free Tier)

Zero-Docker serverless deployment configured natively for Next.js 15 App Router, `serverExternalPackages: ["better-sqlite3"]`, ephemeral `/tmp/airwatch.sqlite` cold-start SQLite initialization, and `maxDuration = 60` on API routes:

1. **Import Repo on Vercel:** Connect `hitanshuac/urban-air-quality-assistant` (`main` branch) in Vercel (`Framework Preset: Next.js`, default `npm run build`).
2. **Configure Vercel Environment Variables:**
   - `GEMINI_API_KEY` *(required for live Gemini AI mode)*
   - `GEMINI_MODEL=` *(optional override — leave blank for automatic dynamic model discovery via `ai.models.list()`)*
   - `WAQI_API_TOKEN` *(optional free AQICN station upgrade)*
   - `SQLITE_DB_PATH=/tmp/airwatch.sqlite` *(optional — automatically defaults to `/tmp/airwatch.sqlite` when `VERCEL` or `NODE_ENV=production` is set)*
3. **Deploy:** Push to `main` (or click **Deploy**); `/api/air-quality` runs `force-dynamic` with live Open-Meteo/WAQI feeds.
