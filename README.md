# Urban Air Quality Assistant — AirWatch India

All-India live air quality, personal exposure, and low-emission lifestyle assistant built with Next.js 15, React 19, strict TypeScript, server-side SQLite telemetry caching, MapLibre GL JS (OpenFreeMap `Positron`), and grounded Google Gemini (`@google/genai`).

> **Zero login · Zero hardcoded AQI · Zero user PII · Live across all 6-digit Indian PIN codes.**

---

## Chosen Vertical

**Prompt Wars Virtual — Challenge 6: Urban Air Quality Assistant** *(All-India Live Environmental Telemetry, Personal Exposure & Low-Emission Lifestyle Assistant)*.

---

## Approach and Logic

AirWatch India uses a **strictly separated hybrid architecture** so LLM reasoning never fabricates environmental metrics:

1. **Deterministic Server-Side Math (`src/lib/cpcb-math.ts`, `src/lib/exposure-math.ts`):**
   - Computes official **Indian CPCB NAQI (0–500)** across all 6 criteria pollutants (`PM2.5`, `PM10`, `NO2`, `SO2`, `O3`, `CO [mg/m³]`), exact CPCB severity band, and dominant pollutant.
   - Normalizes upstream unit traps deterministically: Open-Meteo `CO (µg/m³ ÷ 1000 → mg/m³)` and WAQI `iaqi.*.v` US-EPA sub-indices (`inverseUsEpaToUgm3`).
   - Computes Berkeley Earth cigarette equivalence (`round(PM2.5 / 22, 1)`), lowest rolling 2-hour ventilation window, winter inversion risk (`LOW`/`MODERATE`/`HIGH`), and ARAI/IPCC weekly avoided CO₂ (`kg/wk`) + tailpipe PM2.5 (`g/wk`).
2. **Schema-Enforced Grounded GenAI (`@google/genai`):**
   - Runtime model discovery via `ai.models.list()` (zero hardcoded model IDs, 6h TTL cache, 404/429 eviction, optional `GEMINI_MODEL` override).
   - XML-delimited `<air_quality_snapshot>`, `<user_profile>`, and `<deterministic_choice_baseline>` grounding with strict `responseSchema` + Zod re-validation, output hygiene scrubbing, and honest `deterministic_fallback` tagging on upstream faults.

---

## How the Solution Works

1. **6-Digit Indian PIN → Centroid Geo Resolution:** `resolveIndianPincode` checks SQLite `pincodes`, queries `india-pincode-api`, filters non-null India-bounded coordinates (`lat ∈ [6, 38], lon ∈ [68, 98]`) into a centroid, and falls back to Open-Meteo Geocoding (`district + state`) if office coordinates are missing.
2. **Parallel Live Telemetry ETL & 15-Min Cache:** `getAirQualitySnapshot` fetches live **Open-Meteo Air Quality (ECMWF CAMS)** + **Open-Meteo Weather** in parallel with optional **WAQI** nearby ground stations (`<= 25 km`, `< 3h` old), storing normalized snapshots in SQLite (`air_quality_snapshots`) for 15 minutes.
3. **Deterministic KPI & 24h Window Engine:** Computes CPCB NAQI, 6-pollutant safe-limit ratios, Morning/Afternoon/Evening PM2.5 averages, and the cleanest 2-hour ventilation band.
4. **Progressive Solid-Surface UI & MapLibre Map:** Telemetry cards, 6-pollutant bars, Recharts 24h curve, and dynamic `ssr: false` MapLibre `Positron` map render immediately (`<500 ms`) while Gemini streams personalized advice asynchronously.
5. **XML-Grounded Advisory, Simulator & Bilingual Chat:** Produces tailored **Routine Planner** cards, purifier/budget-aware **Indoor Hacks**, interactive **Swaps & Simulator** toggles, and **English/Hinglish/Hindi Chat**.

---

## Project Architecture & Module Tree

```text
├── src/
│   ├── config/
│   │   ├── cpcb-breakpoints.ts      # CPCB NAQI tables, category styles, ARAI emission factors
│   │   ├── us-epa-breakpoints.ts    # Inverse US-EPA AQI -> ug/m3 conversion tables
│   │   └── personas.ts              # 3 1-click evaluator personas (same-city 110001 + 700001)
│   ├── lib/
│   │   ├── schemas.ts               # Core Zod telemetry & UserProfile contracts
│   │   ├── advisory-schemas.ts      # Simulator, Advisory, and Chat Zod schemas
│   │   ├── cpcb-math.ts             # CPCB NAQI, inverse US-EPA, CO normalization, cigarettes, Haversine
│   │   ├── exposure-math.ts         # Rolling 2h ventilation window, inversion risk & ARAI simulator math
│   │   ├── map-layers.ts            # GeoJSON 5 km ring, station link & WebGL detection helpers
│   │   ├── db-schema.ts & db.ts     # Parameterized SQLite public telemetry store (zero user PII)
│   │   ├── pincode-resolver.ts      # India Post centroid + Open-Meteo Geocoding resolver
│   │   ├── etl-clients.ts & waqi-client.ts & etl-merge.ts & aqi-etl.ts
│   │   ├── gemini-model-ranking.ts & gemini-model-discovery.ts & gemini-cascade.ts
│   │   ├── gemini-prompts.ts & gemini-client.ts & deterministic-advisory.ts
│   │   ├── output-hygiene.ts & rate-limit.ts & event-log.ts & logger.ts
│   ├── app/
│   │   ├── layout.tsx, page.tsx, loading.tsx, error.tsx
│   │   └── api/{air-quality,advisory,chat}/route.ts
│   └── components/                  # TopSearchBar, TelemetryPanel, PollutantBreakdownCard, CityAqiMap,
│                                    # SmogForecastChart, ProfileDrawer, ProfileFormGrid, ActionHubTabs,
│                                    # RoutineTab, IndoorHacksTab, ImpactSimulatorTab, GroundedChatTab
├── tests/                           # Tier 1: Vitest unit, ETL, hardening & map-layer suites
├── evals/                           # Tier 2: Unmocked live Gemini evals + evals/loss_report.json
└── e2e/                             # Tier 3: Playwright + @axe-core/playwright desktop/mobile E2E
```

---

## Assumptions Made

- **Ground Station Representativeness:** WAQI ground readings are used only when a valid station (`aqi !== "-"`, `< 3h` old) lies within `<= 25 km` of the PIN centroid; otherwise the system cleanly serves live Open-Meteo ECMWF CAMS gridded telemetry (`data.gov.in` is excluded due to runtime instability).
- **Unit & Equivalence Standards:** Open-Meteo `carbon_monoxide` (`µg/m³`) is divided by `1000` to `mg/m³` for CPCB CO breakpoints; WAQI `iaqi` sub-indices assume US-EPA 25°C/1 atm conversion; cigarette equivalence uses Berkeley Earth (`PM2.5 ÷ 22`).
- **Measured vs. Estimated Impact Separation:** Outdoor NAQI and pollutant readings reflect live upstream telemetry; indoor mitigation impact and commute CO₂ savings use ARAI/IPCC Indian commuter factors (`170 / 45 / 30 g CO₂/km`) and are explicitly labeled **Estimated**.
- **Zero-PII & Ephemeral Serverless Storage:** No user profiles, cookies, or browser storage are persisted; SQLite caches strictly public environmental data (`./data/airwatch.sqlite` in dev, ephemeral `/tmp/airwatch.sqlite` on serverless cold starts).

---

## 3-Click Judge Evaluation Guide

No sign-in or user API key entry is required:

1. **Same-City Personalization (`110001` New Delhi):** Default **Delhi Commuter (Asthma, No Purifier)** shows zero purifier/HEPA hacks; switching to **Delhi Family (2 Kids & Senior, HEPA)** diverges routines and unlocks `"Uses Your HEPA"` guidance on the identical live snapshot.
2. **All-India + Tier-3 Reach & Simulator:** Click **Kolkata Runner (700001)** or enter **`400001`** / **`415001`** to verify live provenance (`Source • km • HH:MM IST`), then toggle **Swaps & Simulator** switches for live **Estimated** PM2.5 and CO₂ calculations.
3. **English & Hinglish Chat:** In **Grounded Chat**, ask `"Aaj bahar walk kab karu aur khidki kab kholu?"` to verify snapshot-grounded timings.

---

## Setup & Environment Variables

1. Copy `.env.example` to `.env` (never commit secrets):
   - `GEMINI_API_KEY`: Server-only Google AI Studio API key (`eval:live` & live AI mode).
   - `GEMINI_MODEL`: Optional override — leave blank for dynamic discovery via `ai.models.list()`.
   - `WAQI_API_TOKEN`: Optional free WAQI station token (`https://aqicn.org/data-platform/token/`).
   - `SQLITE_DB_PATH`: Optional SQLite path (defaults to `./data/airwatch.sqlite` in dev, `/tmp/airwatch.sqlite` in prod).
2. Install dependencies & run locally:
   ```bash
   npm install
   npm run dev
   ```

---

## Build & 3-Tier Verification Commands

```bash
npm run typecheck      # Strict TypeScript check (0 errors, 0 `any`)
npm run lint           # ESLint across src/, tests/, evals/, e2e/
npm run build          # Next.js 15 Turbopack production build
npm run test           # Tier 1: Vitest unit, CPCB math, inverse EPA, ETL & map-layer tests
npm run test:coverage  # Tier 1 with V8 coverage report
npm run eval:live      # Tier 2: Unmocked live Gemini evals -> evals/loss_report.json
npm run test:e2e       # Tier 3: Playwright (1440x900 & 375x812) + @axe-core/playwright WCAG 2.1 AA
```

---

## Vercel Deployment (GitHub → Vercel Hobby Free Tier)

Configured natively for Next.js 15 App Router with `serverExternalPackages: ["better-sqlite3"]`, `/tmp/airwatch.sqlite` cold-start initialization, and `maxDuration = 60`:

1. Import `hitanshuac/urban-air-quality-assistant` (`main` branch, `Framework Preset: Next.js`).
2. Set `GEMINI_API_KEY` (and optional `WAQI_API_TOKEN`, `GEMINI_MODEL=`, `SQLITE_DB_PATH=/tmp/airwatch.sqlite`).
3. Deploy from `main`; `/api/air-quality` runs `force-dynamic` against live Open-Meteo and WAQI feeds.
