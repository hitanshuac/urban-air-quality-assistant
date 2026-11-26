# HANDOVER.md — Urban Air Quality Assistant (Prompt Wars Virtual · Challenge 6)

> **Target IDE / Agent:** Antigravity IDE  
> **Project Status:** Architecture, external data contracts (verified Nov 2026), ETL schema, KPIs, clean UI standards, and 3-tier verification plan are **LOCKED**. Execute strictly phase-by-phase from Phase 0.

---

## 1. Mission & Competition Evaluation Criteria

Build an **All-India Live Air Quality, Exposure & Personal Impact Assistant** that helps Indian families and communities navigate severe winter smog and urban air pollution by suggesting **low-emission daily routines**, **indoor air quality hacks**, and **sustainable alternatives** tailored to their **6-digit Indian PIN code** and **household lifestyle**, clearly explaining the **direct quantified impact** of every choice.

Graded on **TWO gates**:
1. **Automated Code Quality Rubric:** Code quality, security (OWASP / zero client secrets / zero XSS), efficiency, automated testing, WCAG 2.1 AA accessibility, and problem-statement alignment.
2. **Live SME / Prototype Evaluation (3-minute judge pass):**
   - Strictly **live real-time all-India data** (ZERO hardcoded/predefined AQI numbers).
   - Visible **data source provenance + station distance (km) + IST timestamp**.
   - **Zero LLM-hallucinated AQI numbers** (deterministic ETL computes all AQI/pollutant math; Gemini only interprets).
   - **Same-city personalization proof** (1-click personas in the exact same Indian PIN produce genuinely different routines and indoor hacks).
   - **Zero-friction access** (<=3 clicks, no login, no API key required from the user/judge, works across all Indian PIN codes).

---

## 2. Locked Tech Stack & Non-Negotiable Governance

### Stack
- **Framework:** Next.js 15 (App Router), React 19, **strict TypeScript** (`tsc --noEmit` = 0 errors, no `any`).
- **Styling:** Tailwind CSS (solid surfaces only — NO `backdrop-filter`, NO `blur()`, NO neon gradients, NO `rgba()` washed panels).
- **Charts & Map:** Recharts (24h Smog Area Chart) + **MapLibre GL JS** with **OpenFreeMap `Positron`** zero-key vector tiles (lazy-loaded via `next/dynamic({ ssr: false })`).
- **ETL Storage:** Server-side **SQLite (`better-sqlite3`)** strictly for **public environmental/pincode telemetry** (`./data/airwatch.sqlite` in dev, `/tmp/airwatch.sqlite` in serverless/prod via `SQLITE_DB_PATH`). **Zero user PII** in DB, zero `localStorage`, zero `sessionStorage`, zero cookies, zero auth.
- **Validation & GenAI:** Zod (single source of truth at every API/LLM boundary) + `@google/genai` (`gemini-3.5-flash-lite` default via `GEMINI_MODEL`, with live Flash cascade across `gemini-3.1-flash-lite` / `gemini-3.7-flash` / `gemini-3.8-flash`).
- **3-Tier Testing:** `Vitest` (unit/ETL) + Unmocked Live Agent Eval (`evals/run-evals.ts` -> `evals/loss_report.json`) + `Playwright` + `@axe-core/playwright` (1440px desktop & 375px mobile WCAG AA).

### 5-Tier Safety & Engineering Guardrails
1. **Tier 0 (Deterministic Domain Math & Zero-PII):**
   - Gemini MUST NEVER calculate or invent AQI/PM2.5/ventilation numbers.
   - Never persist user PII, cookies, or browser storage. Never leak `GEMINI_API_KEY` or `WAQI_API_TOKEN` to client code or `NEXT_PUBLIC_*`.
   - Never use `dangerouslySetInnerHTML`, `eval()`, or raw SQL string interpolation.
2. **Tier 1 (Strict Modularity):** Every source file must remain focused and **< 250 lines**. No monolithic components or HTML string concatenation.
3. **Tier 2 (Clean Data / UI Separation & Zero Dev Plumbing):**
   - Single canonical Zod-validated `AirQualitySnapshot` + `UserProfile` drives every KPI, chart, map layer, and Gemini prompt.
   - API routes return **pure structured JSON** (no Markdown/HTML/bracket prefixes).
   - **ZERO developer plumbing on the UI:** No "Quota Governors", "RPM Counters", "Cache Hit Badges", "Operating Mode Toggles", raw LaTeX/formulas, or manual "Save" buttons. Caching (15-min TTL), timeouts, retries, and ETL logs stay strictly server-side (`src/lib/db.ts`, `src/lib/logger.ts`).
4. **Tier 3 (Progressive Rendering & Honest Resilience):**
   - Deterministic telemetry (NAQI Hero, 6-Pollutant Bars, 24h Curve, Map, Source + IST timestamp) MUST render immediately (**<500ms**) without blocking on Gemini.
   - If Gemini rate-limits (429), times out, or key is absent, return a persona-aware deterministic fallback tagged honestly as `meta: { mode: "deterministic_fallback", model, fallbackReason }` and log the exact HTTP/error code server-side (never log a fallback as `status: "OK"`).
5. **Tier 4 (Clean Solid-Surface UI & WCAG AA):**
   - Honor `ux-reference-designer` (`UX-1..11`): solid `#F8FAFC` canvas, `#FFFFFF` cards, `1px` `#E2E8F0` borders, tabular numerals (`tabular-nums`), and high-contrast dark text (>=4.5:1) on soft tinted CPCB severity pills (never white text on yellow/lime/orange).

---

## 3. Verified Free External Data Contracts & Unit Traps (Nov 2026 Audit)

All external APIs are **100% free** (zero paid APIs, zero credit cards). **`data.gov.in` CPCB runtime API is EXPLICITLY REJECTED** (verified Nov 2026 403s/timeouts).

| Layer | Verified Endpoint | Auth | Verified Schema & Critical Quirks / Traps |
| :--- | :--- | :--- | :--- |
| **1. Pincode -> Geo** | `https://aniket-thapa.github.io/india-pincode-api/pincodes/{6-digit-pin}.json`<br>*(Fallback if all office coords are `null`: `https://geocoding-api.open-meteo.com/v1/search?name={district}&countryCode=IN` matching `admin1` ≈ `state`)* | **Zero key** | Returns `{ state, district, offices: [{ officeName, officeType, latitude, longitude }] }`.<br>**QUIRK:** Some India Post offices have `latitude: null` / `longitude: null`. ETL MUST filter non-null coords within India bounds (`lat ∈ [6, 38], lon ∈ [68, 98]`), compute centroid, fallback to Open-Meteo `district+state` if empty, and cache permanently in SQLite `pincodes`. |
| **2. Live Ground Stations (Optional Upgrade)** | `https://api.waqi.info/v2/map/bounds/?latlng={s},{w},{n},{e}&token=...`<br>`https://api.waqi.info/feed/@{uid}/?token=...` | Optional free `WAQI_API_TOKEN` | **TRAP #1:** `/v2/map/bounds/` returns ONLY `{ uid, lat, lon, aqi (string, can be "-"), station: { name, time } }`. Filter out `aqi === "-"` and readings >3h old.<br>**TRAP #2:** `/feed/` returns `iaqi.{pm25,pm10,no2,so2,o3,co}.v` as **US-EPA AQI sub-indices (0–500), NOT raw `µg/m³`!** MUST run exact unit-tested inverse US-EPA -> `µg/m³` conversion before CPCB NAQI or cigarette math. Only match ground station if Haversine distance <= 25 km. |
| **3. Live Raw Pollutants, 48h Forecast & Universal Rural Fallback** | `https://air-quality-api.open-meteo.com/v1/air-quality` (`current` + `hourly`: `pm2_5, pm10, nitrogen_dioxide, sulphur_dioxide, ozone, carbon_monoxide`, `timezone=Asia/Kolkata`)<br>`https://api.open-meteo.com/v1/forecast` (`current`: `temperature_2m, relative_humidity_2m, wind_speed_10m`) | **Zero key** (always-on) | **TRAP #3:** Open-Meteo returns `carbon_monoxide` in **`µg/m³`**, whereas official Indian CPCB NAQI CO breakpoints are in **`mg/m³`** (0–34). ETL MUST divide `carbon_monoxide / 1000` before computing the CPCB CO sub-index.<br>Always powers the 24h smog curve, ventilation window, and serves as the 100% live gridded fallback when `WAQI_API_TOKEN` is unset or nearest station >25 km away. |
| **4. Visual City Map** | **MapLibre GL JS** + `https://tiles.openfreemap.org/styles/positron` (Fallback mirror: LFMaps Positron) | **Zero key** | Zero watermarks (unlike keyless CARTO since Sept 2026). Must allow `https://tiles.openfreemap.org` in CSP `connect-src`/`img-src` and `worker-src 'self' blob:`. |
| **5. GenAI Engine** | `@google/genai` (`gemini-3.5-flash-lite` default via `GEMINI_MODEL` with Flash cascade) | `GEMINI_API_KEY` (server-only) | Use `systemInstruction` isolation + XML-delimited `<air_quality_snapshot>` & `<user_profile>` + strict `responseMimeType: "application/json"` + `responseSchema`, re-validated by Zod. |

---

## 4. SQLite ETL Database Schema (`src/lib/db.ts`)

Parameterized queries only. Public telemetry only (zero PII):
1. `pincodes`: `pincode PK`, `locality`, `district NULL`, `state`, `lat`, `lon`, `resolved_source`, `created_at`
2. `monitoring_stations`: `station_uid PK`, `station_name`, `lat`, `lon`, `last_seen_at`
3. `air_quality_snapshots`: `id PK`, `pincode FK`, `fetched_at_iso`, `primary_source`, `snapshot_json` (15-min TTL cache per PIN; retains prior rows for server-side audit)
4. `etl_run_logs`: `run_id PK`, `pincode`, `started_at`, `duration_ms`, `cache_hit`, `sources_called`, `fallback_triggered`, `status`, `error_detail` (server-side observability only — never rendered on user UI)

---

## 5. Deterministic KPIs & Clean UI Design Spec

### Measured / Deterministic KPIs (Strictly Computed in `src/lib/cpcb-math.ts`)
1. **Indian CPCB NAQI (0–500)** across all 6 pollutants (`PM2.5`, `PM10`, `NO2`, `SO2`, `O3`, `CO [mg/m³]`), exact CPCB category (*Good / Satisfactory / Moderate / Poor / Very Poor / Severe*), and **Dominant Pollutant**.
2. **6-Pollutant Horizontal Bullet Bars** (never pie/radar charts) with CPCB 24h safe-limit tick marks.
3. **Cigarette Equivalence Index:** `round(pm25_ugm3 / 22, 1)` cigarettes/day (Berkeley Earth).
4. **24-Hour Smog Area Chart + Best 2-Hour Ventilation Window:** Single-series Recharts AreaChart (`PM2.5 µg/m³`, optional `PM10` toggle), translucent green vertical band highlighting the lowest rolling 2-hour window + dashed horizontal CPCB safe line (`60 µg/m³`) + Morning (6–11), Afternoon (12–17), Evening (18–23) averages.
5. **Winter Inversion Risk:** `HIGH` if `windSpeedKmh < 6 && humidityPct > 70 && pm25Ugm3 > 90`; `MODERATE` if two conditions met; else `LOW`.

### Explicitly Labeled Estimated Impact KPIs (Interactive Choice Simulator)
- Never fabricate live indoor sensor readings. Label clearly: *"Estimated from live outdoor PM2.5 & your household setup."*
- Interactive toggles dynamically compute **Personal PM2.5 Exposure Reduction (%)** (N95/HEPA/time-shift factors) and **Avoided CO₂ (kg/week)** using documented ARAI/IPCC Indian transport factors (Solo Car `170g/km`, Two-Wheeler `45g/km`, Metro/Bus `30g/km`).

### Clean Visual Layout (`UX-1..11`)
- **Top Sticky Bar (nowrap):** Brand + 6-digit Indian PIN search (+ optional Work/School PIN commute compare toggle) + Live Provenance pill (`Source • Distance • HH:MM IST`).
- **1-Click Evaluator Persona Strip:**
  1. `Delhi Commuter (Asthma, No Purifier)` — **PIN `110001`**
  2. `Delhi Family (2 Kids & Senior, HEPA)` — **PIN `110001`** *(same-city personalization proof!)*
  3. `Kolkata Runner (Student, Two-Wheeler)` — **PIN `700001`** *(pan-India contrast!)*
- **Desktop (>=1024px) 12-Col Grid:**
  - **Left 5 cols:** Hero NAQI Card -> Interactive **MapLibre Positron Map** (PIN marker + 5 km ring + live city station circles with 2px white stroke + dashed Haversine connector line; `scrollZoom: false`) -> 24h Smog Area Chart -> 6-Pollutant Bullet Bars.
  - **Right 7 cols:** Active Profile Summary + Edit Drawer -> **4-Tab GenAI Action Hub**:
    1. **Routine Planner** (Morning / Afternoon / Evening structured cards: Header+Risk Pill -> <=25-word Action -> Direct Impact strip)
    2. **Indoor Hacks** (strictly respects `hasAirPurifier` & `budgetTier` — zero purifier-device instructions for no-purifier/budget profiles)
    3. **Sustainable Swaps & Impact Simulator** (interactive toggles + Gemini community ripple note)
    4. **Grounded Chat** (English + Hindi/Hinglish follow-ups strictly grounded in live `AirQualitySnapshot`)
- **Mobile (375px):** Single vertical stack, horizontally scrollable persona chips, fixed `260px` map height with explicit `+ / -` buttons, 0 horizontal overflow, 0 clipped tooltips.

---

## 6. Modular File Tree (All Files < 250 Lines)

```text
├── .env.example
├── package.json
├── next.config.ts                     # Security headers (CSP allowing OpenFreeMap + blob workers, nosniff, DENY)
├── docs/specs/
│   ├── PRODUCT_SPEC.md                # PM-n traceable requirements
│   ├── DESIGN_SPEC.md                 # UX-n tokens, contrast table, region map, 8 component states
│   ├── DECISIONS.md                   # ADRs (OpenFreeMap over keyless CARTO, Open-Meteo over data.gov.in)
│   └── QA_REPORT.md                   # Resilience matrix, build gate, conformance table, GO/NO-GO verdict
├── src/
│   ├── config/
│   │   ├── cpcb-breakpoints.ts        # Official CPCB NAQI + inverse US-EPA + ARAI emission constants
│   │   └── personas.ts                # 3 evaluator personas (incl. same-city 110001 pair)
│   ├── lib/
│   │   ├── schemas.ts                 # Canonical Zod contracts (Single Source of Truth)
│   │   ├── logger.ts                  # Structured server-side JSON logger (no secret/PII leakage)
│   │   ├── db.ts                      # SQLite ETL store (4 public telemetry tables, parameterized SQL)
│   │   ├── cpcb-math.ts               # Pure deterministic NAQI, inverse EPA, cigarettes, ventilation, CO2
│   │   ├── pincode-resolver.ts        # DB-first PIN -> centroid lat/lon (india-pincode-api + Open-Meteo fallback)
│   │   ├── aqi-etl.ts                 # Live parallel WAQI + Open-Meteo ETL -> normalized AirQualitySnapshot
│   │   ├── gemini-client.ts           # @google/genai structured JSON + XML-delimited grounding
│   │   └── deterministic-advisory.ts  # Persona-aware honest fallback when Gemini 429s/times out
│   ├── app/
│   │   ├── layout.tsx                 # Skip link, fonts, metadata
│   │   ├── page.tsx                   # Progressive-rendering dashboard shell
│   │   └── api/
│   │       ├── air-quality/route.ts   # GET ?pincode=110001 -> AirQualitySnapshot JSON
│   │       ├── advisory/route.ts      # POST { snapshot, profile } -> AdvisoryResponse JSON
│   │       └── chat/route.ts          # POST { snapshot, profile, history, message } -> ChatResponse JSON
│   └── components/
│       ├── TopSearchBar.tsx           # Sticky nowrap PIN search, persona strip, provenance badge
│       ├── TelemetryPanel.tsx         # Hero NAQI card, cigarette eq., 6-pollutant bullet bars
│       ├── SmogForecastChart.tsx      # Recharts 24h PM2.5 curve + highlighted safe ventilation band
│       ├── CityAqiMap.tsx             # Dynamic client-only MapLibre GL + OpenFreeMap Positron map
│       ├── ProfileDrawer.tsx          # Editable household/commute/purifier/budget profile
│       ├── RoutineTab.tsx             # Morning / Afternoon / Evening structured impact cards
│       ├── IndoorHacksTab.tsx         # Setup-aware indoor cards + honest estimated disclaimer
│       ├── ImpactSimulatorTab.tsx     # Interactive toggles -> live CO2 & PM2.5 exposure math
│       └── GroundedChatTab.tsx        # English + Hindi/Hinglish grounded Q&A
├── tests/                             # Tier 1: Vitest unit + ETL + schema tests
├── evals/                             # Tier 2: Unmocked live agent eval + loss_report.json
└── e2e/                               # Tier 3: Playwright + @axe-core/playwright desktop/mobile E2E
```

---

## 7. 3-Tier Testing & Google-Standard Agent Eval Flywheel

1. **Tier 1 (`npm run test` via Vitest):**
   - Official CPCB NAQI breakpoints across all 6 pollutants (`PM2.5`, `PM10`, `NO2`, `SO2`, `O3`, and Open-Meteo `CO µg/m³ ÷ 1000 -> mg/m³`).
   - Exact inverse US-EPA AQI -> `µg/m³` conversion for WAQI `iaqi.*.v` sub-indices.
   - Berkeley Earth cigarette equivalence (`round(pm25 / 22, 1)`), Best 2-Hr Ventilation Window rolling minimum, Winter Inversion Risk (`HIGH`/`MODERATE`/`LOW`), and ARAI/IPCC CO₂ & PM2.5 simulator math.
   - India Pincode `null`-coordinate filtering (`lat ∈ [6, 38], lon ∈ [68, 98]`) + Open-Meteo Geocoding fallback, plus Zod rejection of malformed/stale WAQI (`aqi: "-"`, `>=3h`) payloads.
2. **Tier 2 (`npm run eval:live` -> `evals/loss_report.json`):**
   - Unmocked live hits to `/api/advisory` & `/api/chat` (MUST FAIL LOUDLY if `meta.mode !== "live_gemini"` on normal live cases).
   - Same-city persona pair (`110001` asthma solo car commuter with no purifier vs. family with 2 kids & senior + HEPA), multi-turn Hinglish chat, and WAQI/Gemini fault-injection tests.
   - Programmatic zero-numeric-hallucination audit against `AirQualitySnapshot`, persona `must_have`/`must_not_have` checks (zero purifier device steps for no-purifier budget profiles), and P0–P4 failure clusters.
3. **Tier 3 (`npm run test:e2e` via Playwright + `@axe-core/playwright`):**
   - Desktop (`1440x900`) & mobile (`375x812`) real clicks across personas, custom PIN (`400001`), all 4 tabs, simulator toggles, profile drawer, and chat asserting 0 console errors, 0 horizontal overflow, 0 clipped tooltips/popovers, and 0 critical/serious WCAG 2.1 AA violations.

---

## 8. Phase-by-Phase Execution Gates

- **Phase 0:** Specs (`PRODUCT_SPEC.md`, `DESIGN_SPEC.md`, `DECISIONS.md`), `.env.example`, hardened `next.config.ts` (`serverExternalPackages` + CSP), `package.json` scripts, `vitest.config.ts`, `playwright.config.ts`.
- **Phase 1:** Canonical Zod schemas (`src/lib/schemas.ts`), `src/config/cpcb-breakpoints.ts`, `src/config/personas.ts`, `src/lib/cpcb-math.ts`, and Tier 1 Vitest unit tests (`tests/cpcb-math.test.ts`).
- **Phase 2:** `src/lib/logger.ts`, SQLite ETL DB (`src/lib/db.ts`), `src/lib/pincode-resolver.ts`, `src/lib/aqi-etl.ts`, `src/app/api/air-quality/route.ts`, and `tests/etl.test.ts` (+ live verification on PINs `110001`, `700001`, and a Tier-3 PIN).
- **Phase 3:** `src/lib/gemini-client.ts`, `src/lib/deterministic-advisory.ts`, `src/app/api/advisory/route.ts`, `src/app/api/chat/route.ts`.
- **Phase 4:** Clean progressive UI (`src/components/*`, `src/app/page.tsx`, `src/app/layout.tsx`) strictly honoring `UX-1..11` (solid surfaces, zero dev plumbing, lazy MapLibre Positron map, Recharts 24h curve).
- **Phase 5:** Tier 2 unmocked live eval harness (`evals/run-evals.ts` -> `evals/loss_report.json`) + Tier 3 Playwright/Axe E2E (`e2e/dashboard.spec.ts`), remediating any P0/P1 failures.
- **Phase 6:** Final QA Gate (`qa-production-guard`, `sast-compliance`, `zero-pii-leak-audit`, `circular-dep-guard`, `npm audit`, build gate -> `docs/specs/QA_REPORT.md` with binary GO/NO-GO verdict).


