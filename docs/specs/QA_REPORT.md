# QA_REPORT.md — Production Readiness & Compliance Audit

**Project:** Urban Air Quality Assistant (`AirWatch India`) — Prompt Wars Virtual · Challenge 6  
**Audit Date:** 2026-11-26  
**Target Stack:** Next.js `15.5.29` (App Router · Turbopack), React `19.1.0`, strict TypeScript, `better-sqlite3`, MapLibre GL + OpenFreeMap `Positron`, Recharts, Zod v4, `@google/genai`

---

## 1. Resilience Scenario Matrix (`#matrix`)

| Scenario | Expected Behavior | Observed Behavior | Severity | Status |
| :--- | :--- | :--- | :--- | :--- |
| Invalid 6-digit PIN (`011001`) | Reject via Zod `IndianPincodeSchema`; return structured HTTP `400` JSON (`{ error, details }`) | `hardening.test.ts` & `route.ts` verified HTTP `400` `{ error, details }` + `api_event_logs` `INVALID_PINCODE` | P0 | **PASS** |
| All-null/out-of-bounds India Post coords (`415001`) | Filter to India bounds (`lat ∈ [6,38], lon ∈ [68,98]`), fall back to Open-Meteo Geocoding (`district+state`) | `etl.test.ts` verified `open_meteo_geocoding`; live Vercel `415001` returned `OPEN_METEO_CAMS` (`17.68819, 74.00713`) | P0 | **PASS** |
| Total upstream outage (WAQI + Open-Meteo `503`) | Return HTTP `502`/`503` structured JSON, zero fake AQI, log `ERROR` in `etl_run_logs` & `api_event_logs`; UI shows Retry | `hardening.test.ts` verified `502` (`UPSTREAM_UNAVAILABLE`, `ERROR`); Playwright `resilience.spec.ts` confirmed `503` card, `0` fake AQI, Retry recovery (`2/2`) | P0 | **PASS** |
| Partial WAQI `iaqi` + live `110001` upgrade | Inverse US-EPA -> `µg/m³`, Open-Meteo backfill, 15m SQLite cache (`<=25 km`) | `etl.test.ts` & `eval:live` (`waqiLiveCheck.passed: true`, `WAQI_STATION`, `1.8 km`, `26 Nov, 15:00 IST`, `5` converted) | P0 | **PASS** |
| GenAI burst rate limit (`>30 req / 60s`) | Sliding-window `sha256(ip+salt)` limiter returns HTTP `429` + `Retry-After`; zero raw IPs persisted | `hardening.test.ts` verified `30` allowed -> 31st `429` + `Retry-After`, `RATE_LIMITED` in `api_event_logs`, `0` raw IPs | P0 | **PASS** |
| Missing `GEMINI_API_KEY`, `400`/`429`/`503`, or malformed JSON | Honest `deterministic_fallback` (`meta.fallbackReason`), never logged as `"OK"` | `advisory.test.ts`, `hardening.test.ts`, & `eval:live` (`235ms` fault test) confirmed honest fallback & `WARN`/`FALLBACK` logs | P0 | **PASS** |
| Cold Gemini discovery (`ai.models.list()`) & latency | Rank GA fast tiers ahead of `-preview`, hedged cold racing, demote transient failures (`<10s` cold) | `eval:live` cold advisory `2,739 ms` (`gemini-3.1-flash-lite`, down from `22.8s` baseline); `gemini-discovery.test.ts` (`5/5`) | P0 | **PASS** |
| Adversarial prompt injection & XSS / schema key hygiene | Strip `<script>`/HTML tags, rewrite `reductionVsPeakPct`/`exposureReductionPct`, block purifier & NAQI-10 overrides | `hardening.test.ts` & live `eval:live` adversarial case (`7,995 ms`, `0` hallucinations, `0` `<script`, `0` purifier leak, `0` schema leaks) | P0 | **PASS** |
| WebGL disabled + Desktop `1440x900` & Mobile `375x812` UI | Graceful `CityAqiMap` coordinate fallback card, `0` console/page/CSP errors, `0px` overflow, `0` severe Axe issues | Playwright `dashboard.spec.ts` (`2/2`) & `resilience.spec.ts` WebGL-disabled test (`2/2`) passed with `0` errors/violations | P0 | **PASS** |
| Zero PII / Secret logging (`api_event_logs`, `etl_run_logs`, `src/`) | Redact tokens/emails/phones/Aadhaar/IPs; never store chat text, profiles, cookies, or `localStorage` | `hardening.test.ts` verified zero leaks in SQLite rows across `200`/`400`/`429`/`502`; `SAST_MATCHES=0` | P0 | **PASS** |

---

## 2. 3-Tier Build & Verification Gate (`#build`)

| Gate | Command | Observed Result | Scope & Artifact |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npm run typecheck` (`tsc --noEmit`) | Exit `0` · `0` errors · `0` `any` | Full workspace (`src/`, `tests/`, `evals/`, `e2e/`) |
| ESLint | `npm run lint` (`eslint`) | Exit `0` · `0` errors · `0` warnings | `eslint.config.mjs` |
| Production Build | `npm run build` (`next build --turbopack`) | Exit `0` · `8/8` routes compiled | `/` = `236 kB` (`350 kB` First Load JS); shared chunks = `131 kB` |
| **Tier 1:** Unit, ETL & Hardening | `npm run test` (`vitest run`) | Exit `0` · `5` files · **`31/31` passed** (`2.08s`) | `cpcb-math`, `etl`, `advisory`, `gemini-discovery`, `hardening` |
| **Tier 2:** Unmocked Live Agent Eval | `npm run eval:live` (`tsx evals/run-evals.ts`) | Exit `0` · **`7/7` passed** · `taskCompletionRate: 1`, `liveGeminiRate: 1`, `numericHallucinations: 0`, `sameCitySimilarity: 0.228`, `failureClusters: []` | [loss_report.json](../../evals/loss_report.json) (cold advisory `2,739ms`; family `2,748ms`; runner `2,788ms`; rural `2,259ms`; Hinglish `2,933ms`; adversarial `7,995ms`; WAQI `1.8 km`) |
| **Tier 3:** E2E, Outage, WebGL & WCAG AA | `npm run test:e2e` (`playwright test`) | Exit `0` · **`6/6` passed** (`42.2s`) · `0` severe Axe violations | [dashboard.spec.ts](../../e2e/dashboard.spec.ts) & [resilience.spec.ts](../../e2e/resilience.spec.ts) (`desktop-chromium` + `mobile-chromium`) |

---

## 3. Security, Dependency & Modularity Gate (`#security`)

- **Dependency Vulnerability Audit (`npm audit --omit=dev` & `npm audit`):** Exit `0` — **`0 vulnerabilities`** in both production and full dependency trees (`postcss` override `^8.5.33`).
- **Circular Dependency Audit (`npx --yes madge --circular --extensions ts,tsx src/`):** Exit `0` — processed **33 files** with **`0` circular dependencies** (`db-schema.ts`, `db.ts`, `event-log.ts`, `rate-limit.ts`, `output-hygiene.ts`, `gemini-cascade.ts`, etc.).
- **SAST & Zero-PII Static Scan across `src/`:** **`0` matches** (`SAST_MATCHES=0`) for `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, `dangerouslySetInnerHTML`, `eval(`, `new Function`, `NEXT_PUBLIC_`, `backdrop-filter`, `backdrop-blur`, or `rgba(`.
- **File Size & Strict Type Hygiene:** `ALL_FILES_UNDER_250=true` across `src/`, `tests/`, `evals/`, and `e2e/` (max `244` lines in [CityAqiMap.tsx](../../src/components/CityAqiMap.tsx), `241` in [hardening.test.ts](../../tests/hardening.test.ts), `233` in [run-evals.ts](../../evals/run-evals.ts)).

---

## 4. Vercel Serverless Deployment Readiness (`#deploy`)

- **Live Pre-Hardening Audit Baseline (`https://urban-air-quality-assistant-murex.vercel.app`):** Confirmed `better-sqlite3` native addon boot (`110001` cold `3,573ms`, warm `277ms`, `WAQI_STATION` `1.83 km`), `415001` `OPEN_METEO_CAMS` (`548ms`), `011001` `400` (`270ms`), `live_gemini` advisory (`22,842ms` with raw `reductionVsPeakPct`/`exposureReductionPct` leaks — now remediated), and `live_gemini` Hinglish chat (`1,346ms`).
- **Serverless Configuration:** `serverExternalPackages: ["better-sqlite3"]` in [next.config.ts](../../next.config.ts); `maxDuration = 60` on all API routes; `SQLITE_DB_PATH` defaults to `/tmp/airwatch.sqlite` on Vercel/prod (`api_event_logs` and in-memory `rate-limit.ts` are per-instance on Vercel Hobby).

---

## 5. Complete Requirement Conformance Matrix (`#gaps`)

| ID | Requirement Summary | Status | Observed Evidence |
| :--- | :--- | :--- | :--- |
| `PM-1..4` | PIN/Work PIN resolution, live WAQI (`<=25 km`) + Open-Meteo (`CO/1000`), provenance + IST, 15m SQLite cache | **met** | `pincode-resolver.ts`, `aqi-etl.ts`, `tests/etl.test.ts`, `eval:live` (`waqiLiveCheck.passed: true`) |
| `PM-5..7` | Deterministic CPCB NAQI `0–500`, cigarettes, 2h ventilation window, inversion risk, 6-pollutant bullet bars | **met** | `cpcb-math.ts`, `TelemetryPanel.tsx`, `tests/cpcb-math.test.ts` (`11/11`) |
| `PM-8..11` | 3 personas, verified `110001` divergence & no-purifier guard, Zero-PII profile state, ARAI simulator | **met** | `personas.ts`, `ProfileDrawer.tsx`, `ImpactSimulatorTab.tsx`, `loss_report.json` (`sameCitySimilarity: 0.228`) |
| `PM-12..16` | XML-grounded Gemini, output hygiene, honest fallback, 4-tab progressive UI, `<=3`-click walkthrough | **met** | `gemini-client.ts`, `gemini-cascade.ts`, `output-hygiene.ts`, `dashboard.spec.ts` |
| `UX-1..11` | Solid surfaces, nowrap header, 4-tab hub, `12`-col responsive `0px` overflow, WCAG 2.1 AA, `scrollZoom: false` | **met** | `page.tsx`, `CityAqiMap.tsx`, `dashboard.spec.ts` & `resilience.spec.ts` (`0` severe Axe issues) |
| `ENG-1..7` | `<250` lines/file, Zod `400 { error, details }`, SSRF allowlist, CSP, SAST=0, Zero-PII `api_event_logs`, `429` rate limit | **met** | `OVER_250=0`, `SAST_MATCHES=0`, `madge` (`0` cycles), `hardening.test.ts` (`4/4`) |

---

## 6. Binary Deployment Verdict (`#verdict`)

**VERDICT: `GO`**

- **Justification:** Every gate (`typecheck`, `lint`, `build`, `npm audit`, `madge`, SAST/Zero-PII, `<250`-line budget) passed with `0` errors/vulnerabilities/cycles; all 3 test tiers passed `100%` (`31/31` Vitest, `7/7` unmocked live `eval:live` with `0` hallucinations and `0` schema-key leaks, `6/6` Playwright + Axe desktop/mobile & outage/WebGL resilience tests).
