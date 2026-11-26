# QA_REPORT.md — Production Readiness & Compliance Audit

**Project:** Urban Air Quality Assistant (`AirWatch India`) — Prompt Wars Virtual · Challenge 6  
**Audit Date:** 2026-11-26  
**Target Stack:** Next.js `15.5.29` (App Router · Turbopack), React `19.1.0`, strict TypeScript, `better-sqlite3`, MapLibre GL + OpenFreeMap `Positron`, Recharts, Zod v4, `@google/genai`

---

## 1. Resilience Scenario Matrix (`#matrix`)

| Scenario | Expected Behavior | Observed Behavior | Severity | Status |
| :--- | :--- | :--- | :--- | :--- |
| Invalid 6-digit PIN (`011001`, `11001`, `abc123`) | Reject via Zod `IndianPincodeSchema`; return HTTP `400` JSON on `/api/air-quality` & inline client hint | Vitest `tests/cpcb-math.test.ts` confirmed `safeParse` rejects invalid PINs; `src/app/api/air-quality/route.ts` returns HTTP `400` | P0 | **PASS** |
| All-null/out-of-bounds India Post office coords (`415001` Satara) | Filter coords to India bounds (`lat ∈ [6,38], lon ∈ [68,98]`) and fall back to Open-Meteo Geocoding (`district + state`) | Vitest `tests/etl.test.ts` passed (`open_meteo_geocoding`); live Tier-2 eval on `415001` resolved & passed | P0 | **PASS** |
| WAQI missing token, HTTP `401`, `aqi: "-"`, stale `>=3h`, or `>25 km` station | Never use stale/`"-"`/`>25 km` stations or mock AQI; fall back to live Open-Meteo gridded CAMS (`CO µg/m³ ÷ 1000`) & log `PARTIAL` | Vitest `tests/etl.test.ts` verified `401`, `aqi: "-"`, `>=3h`, and `>25 km` fallback to `OPEN_METEO_CAMS`, `fallback_triggered=1`, `status="PARTIAL"` | P0 | **PASS** |
| Partial WAQI `iaqi` payload (`pm25` only) | Run exact inverse US-EPA -> `µg/m³` conversion & backfill remaining 5 pollutants from Open-Meteo; serve 15-min SQLite cache | Vitest `tests/etl.test.ts` verified `EPA 150 -> 55.4 µg/m³`, CO backfill `2 mg/m³`, and 2nd request zero upstream fetch (`cache_hit=1`) | P0 | **PASS** |
| Missing `GEMINI_API_KEY`, invalid key (`400`), `429`, or malformed JSON | Fall back honestly to `deterministic_fallback` (`meta.fallbackReason` populated), preserve persona constraints, never crash UI | Vitest `tests/advisory.test.ts` + live `eval:live` fault injection (`153ms` on invalid key) returned valid schema & `meta.mode="deterministic_fallback"` | P0 | **PASS** |
| Dynamic discovery (`models.list()`) & runtime eviction (`404`/`503`/`429`) | Discover `generateContent` Gemini models dynamically, rank by version/latency tier, evict stale/exhausted models, preserve grounding | Live `eval:live` & Vitest confirmed zero hardcoded IDs, automatic eviction of unusable endpoints, `taskCompletionRate: 1`, `numericHallucinations: 0` | P0 | **PASS** |
| MapLibre WebGL worker, CSP (`script-src`, `worker-src`), Desktop `1440x900` & Mobile `375x812` UI | Local worker loads with 0 `404`s; 0 CSP `eval` alerts; 0 console/page errors; 0px overflow; 0 critical/serious Axe violations | Playwright + `@axe-core/playwright` passed `2/2` (`desktop-chromium` `24.1s`, `mobile-chromium` `21.0s`) after PostCSS remediation (`0` violations) | P0 | **PASS** |
| Zero user PII & secret redaction | Scrub emails/phones before LLM prompt; redact `token`/`key` URL params in `logger.ts`; zero `localStorage`/cookies/PII DB columns | Vitest `tests/etl.test.ts` & `tests/advisory.test.ts` verified URL & prompt redaction; SAST scan found `0` violations across `src/` | P0 | **PASS** |

---

## 2. 3-Tier Build & Verification Gate (`#build`)

| Gate | Command | Observed Result | Scope & Artifact |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npm run typecheck` (`tsc --noEmit`) | Exit `0` · `0` errors · `0` `any` | Full workspace (`src/`, `tests/`, `evals/`, `e2e/`) |
| ESLint | `npm run lint` (`eslint`) | Exit `0` · `0` errors · `0` warnings | `eslint.config.mjs` (worker bundle cleanly excluded) |
| Production Build | `npm run build` (`next build --turbopack`) | Exit `0` · `8/8` routes compiled | `/` = `236 kB` (`350 kB` First Load JS); shared chunks = `131 kB` |
| **Tier 1:** Unit, Math, ETL & Fallback | `npm run test` (`vitest run`) | Exit `0` · `3` files · **`22/22` tests passed** | [cpcb-math.test.ts](../../tests/cpcb-math.test.ts), [etl.test.ts](../../tests/etl.test.ts), [advisory.test.ts](../../tests/advisory.test.ts) |
| **Tier 2:** Unmocked Live Agent Evals | `npm run eval:live` (`tsx evals/run-evals.ts`) | Exit `0` · **`6/6` passed** · `taskCompletionRate: 1`, `liveGeminiRate: 1`, `numericHallucinations: 0`, `sameCitySimilarity: 0.25`, `failureClusters: []` | [loss_report.json](../../evals/loss_report.json) (evaluated `110001` pair, `700001`, `415001`, multi-turn Hinglish, fault injection) |
| **Tier 3:** E2E & WCAG 2.1 AA | `npm run test:e2e` (`playwright test`) | Exit `0` · **`2/2` passed** (`24.1s` desktop `1440x900`, `21.0s` mobile `375x812`) · `0` severe Axe violations | [dashboard.spec.ts](../../e2e/dashboard.spec.ts) (`0` console, page, CSP, or overflow errors) |

---

## 3. Security, Dependency & Modularity Gate (`#security`)

- **Dependency Vulnerability Audit (`npm audit --omit=dev` & `npm audit`):** Initially flagged 2 transitive advisories via `next@15.5.29 -> postcss@8.4.31` (1 high, 1 moderate). Remediated via `"overrides": { "postcss": "^8.5.33" }` in [package.json](../../package.json); re-verified **`0 vulnerabilities`** across both `npm audit --omit=dev` (Exit `0`) and full `npm audit` (Exit `0`).
- **Circular Dependency Audit (`npx madge --circular --extensions ts,tsx src/`):** Exit `0` — processed 27 TypeScript/TSX modules with **`0` circular dependencies**.
- **SAST & Zero-PII Static Scan across `src/`:** **`0` matches** for `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, `dangerouslySetInnerHTML`, `eval(`, `new Function`, `AIza...`, `NEXT_PUBLIC_`, `backdrop-filter`, `backdrop-blur`, or `rgba(`.
- **File Size & Strict Type Hygiene:** Every source file in `src/`, `tests/`, `evals/`, and `e2e/` (plus [README.md](../../README.md)) is strictly `< 250` lines (`OVER_250=0`, max `244` lines in [CityAqiMap.tsx](../../src/components/CityAqiMap.tsx)) with `ANY_HITS=0`.

---

## 4. Vercel Serverless Deployment Readiness (`#deploy`)

- **Platform:** **Vercel Hobby / Production** (GitHub -> Vercel git integration, zero Docker).
- **Native Addon & Function Limits:** `serverExternalPackages: ["better-sqlite3"]` in [next.config.ts](../../next.config.ts); `maxDuration = 60` across `/api/air-quality`, `/api/advisory`, and `/api/chat`; `dynamic = "force-dynamic"` on `/api/air-quality`.
- **Cold-Start Ephemeral SQLite:** [db.ts](../../src/lib/db.ts) resolves `SQLITE_DB_PATH` -> `/tmp/airwatch.sqlite` whenever `process.env.VERCEL` or `NODE_ENV === "production"` is set and runs `CREATE TABLE IF NOT EXISTS` safely on cold starts.
- **Vercel Environment Variables:**
  - `GEMINI_API_KEY` *(required for live Gemini advisory/chat; graceful deterministic fallback if unset)*
  - `GEMINI_MODEL=` *(optional override — leave blank for automatic dynamic discovery via `ai.models.list()`)*
  - `WAQI_API_TOKEN` *(optional free station upgrade; Open-Meteo CAMS covers all India if unset)*
  - `SQLITE_DB_PATH=/tmp/airwatch.sqlite` *(optional; defaults to `/tmp/airwatch.sqlite` on Vercel/production)*

---

## 5. Complete Requirement Conformance Matrix (`#gaps`)

| ID | Requirement Summary | Status | Observed Evidence | Fix / Note |
| :--- | :--- | :--- | :--- | :--- |
| `PM-1` | Valid 6-digit Indian PIN + Work PIN + India Post centroid + Open-Meteo geo fallback + SQLite cache | **met** | [pincode-resolver.ts](../../src/lib/pincode-resolver.ts), [ProfileDrawer.tsx](../../src/components/ProfileDrawer.tsx), `tests/etl.test.ts` | None |
| `PM-2` | Zero static AQI; WAQI station upgrade only `<=25 km`, `aqi!=="-"`, `<3h`, inverse US-EPA -> `µg/m³` | **met** | [aqi-etl.ts](../../src/lib/aqi-etl.ts), [cpcb-math.ts](../../src/lib/cpcb-math.ts), `tests/etl.test.ts` | None |
| `PM-3` | Always-on Open-Meteo AQ (`CO/1000`) & Weather (`Asia/Kolkata`) + fallback; no `data.gov.in` | **met** | [etl-clients.ts](../../src/lib/etl-clients.ts), [aqi-etl.ts](../../src/lib/aqi-etl.ts) | None |
| `PM-4` | Provenance badge (source, km, `IST`), 15m TTL cache, zero dev plumbing on UI | **met** | [TopSearchBar.tsx](../../src/components/TopSearchBar.tsx), [TelemetryPanel.tsx](../../src/components/TelemetryPanel.tsx), [db.ts](../../src/lib/db.ts) | None |
| `PM-5` | Deterministic CPCB NAQI `0–500` across 6 pollutants + category & dominant pollutant | **met** | [cpcb-breakpoints.ts](../../src/config/cpcb-breakpoints.ts), [cpcb-math.ts](../../src/lib/cpcb-math.ts), `tests/cpcb-math.test.ts` | None |
| `PM-6` | Cigarette equiv (`pm25/22`), 2h Best Ventilation Window, M/A/E avgs, Winter Inversion Risk | **met** | [cpcb-math.ts](../../src/lib/cpcb-math.ts), `tests/cpcb-math.test.ts` | None |
| `PM-7` | Horizontal 6-pollutant bullet bars vs CPCB safe limits; no pie/radar charts | **met** | [TelemetryPanel.tsx](../../src/components/TelemetryPanel.tsx), `dashboard.spec.ts` | None |
| `PM-8` | 3 one-click personas (`110001` commuter no-purifier, `110001` family HEPA, `700001` runner) | **met** | [personas.ts](../../src/config/personas.ts), [TopSearchBar.tsx](../../src/components/TopSearchBar.tsx) | Schema names budget tier `"budget"` (equiv to low-cost) |
| `PM-9` | Verifiable same-city (`110001`) routine & indoor hack divergence + no HEPA leak | **met** | [loss_report.json](../../evals/loss_report.json) (`sameCitySimilarity: 0.25`), `tests/advisory.test.ts`, `dashboard.spec.ts` | None |
| `PM-10` | In-memory household profile editing with zero client storage or PII DB persistence | **met** | [ProfileDrawer.tsx](../../src/components/ProfileDrawer.tsx), `SAST_HITS=0` | None |
| `PM-11` | Choice Simulator ARAI CO₂ & Estimated PM2.5 drop with explicit estimation disclosure | **met** | [ImpactSimulatorTab.tsx](../../src/components/ImpactSimulatorTab.tsx), [IndoorHacksTab.tsx](../../src/components/IndoorHacksTab.tsx) | None |
| `PM-12` | Grounded Gemini XML prompts + strict JSON schema + Zod verification + 0 numeric hallucinations | **met** | [gemini-prompts.ts](../../src/lib/gemini-prompts.ts), [gemini-client.ts](../../src/lib/gemini-client.ts), [loss_report.json](../../evals/loss_report.json) | None |
| `PM-13` | Honest `deterministic_fallback` on missing key / 429 / 503 / timeout; never logged `OK` | **met** | [deterministic-advisory.ts](../../src/lib/deterministic-advisory.ts), [gemini-client.ts](../../src/lib/gemini-client.ts) | None |
| `PM-14` | 4-Tab Action Hub (`Routine`, `Indoor Hacks`, `Swaps & Simulator`, `Grounded Chat` EN/Hinglish) | **met** | [page.tsx](../../src/app/page.tsx), [RoutineTab.tsx](../../src/components/RoutineTab.tsx), [GroundedChatTab.tsx](../../src/components/GroundedChatTab.tsx) | Prompt sets `<=28` words for Morning/Afternoon/Evening action |
| `PM-15` | Progressive rendering: telemetry renders immediately without blocking on Gemini | **met** | [page.tsx](../../src/app/page.tsx), `AbortController` race safety | None |
| `PM-16` | Zero-friction `<=3`-click SME walkthrough across live PINs, personas, simulator, chat | **met** | [dashboard.spec.ts](../../e2e/dashboard.spec.ts), [README.md](../../README.md) | None |
| `UX-1` | Solid surfaces only (`#F8FAFC`/`#FFFFFF`), 0 blur/backdrop-filter/`rgba()`/neon | **met** | `SAST_HITS=0`, [DESIGN_SPEC.md](./DESIGN_SPEC.md) | None |
| `UX-2` | Consistent `#FFFFFF` cards, `1px #E2E8F0` borders, `rounded-2xl` radius | **met** | `src/components/*.tsx`, [page.tsx](../../src/app/page.tsx) | None |
| `UX-3` | Sticky desktop header never wraps (`md:flex-nowrap`, `whitespace-nowrap`, `min-w-0`) | **met** | [TopSearchBar.tsx](../../src/components/TopSearchBar.tsx) | None |
| `UX-4` | Action tools scoped strictly inside the 4-Tab Action Hub | **met** | [page.tsx](../../src/app/page.tsx) | None |
| `UX-5` | Zero duplicate filter bars and zero developer cache/quota/Save plumbing | **met** | [page.tsx](../../src/app/page.tsx), [ProfileDrawer.tsx](../../src/components/ProfileDrawer.tsx) | None |
| `UX-6` | Active tab uses `#1D4ED8` text + `3px` bottom bar (`aria-selected="true"`) | **met** | [page.tsx](../../src/app/page.tsx) | None |
| `UX-7` | `12`-col grid (`5/7` desktop split) collapsing cleanly to 1 col on `375px` (`0px` overflow) | **met** | [page.tsx](../../src/app/page.tsx), [dashboard.spec.ts](../../e2e/dashboard.spec.ts) | None |
| `UX-8` | `tabular-nums` on numbers/metrics + 4px spacing scale | **met** | [globals.css](../../src/app/globals.css), `src/components/*.tsx` | None |
| `UX-9` | `aria-label` on icon buttons, `focus-visible:ring-2`, `>=4.5:1` CPCB pills + WCAG 2.1 AA | **met** | [dashboard.spec.ts](../../e2e/dashboard.spec.ts) (`0` severe Axe violations), [GroundedChatTab.tsx](../../src/components/GroundedChatTab.tsx) | None |
| `UX-10` | Provenance badge + explicit `Estimated` disclaimer on indoor & simulator impact | **met** | [TopSearchBar.tsx](../../src/components/TopSearchBar.tsx), [ImpactSimulatorTab.tsx](../../src/components/ImpactSimulatorTab.tsx), [IndoorHacksTab.tsx](../../src/components/IndoorHacksTab.tsx) | None |
| `UX-11` | `prefers-reduced-motion: reduce` + MapLibre `scrollZoom: false` | **met** | [globals.css](../../src/app/globals.css), [CityAqiMap.tsx](../../src/components/CityAqiMap.tsx) | None |
| `ENG-1` | All modules `< 250 lines`, `tsc --noEmit` = 0 errors, zero `any` | **met** | `OVER_250=0`, `ANY_HITS=0`, `typecheck` exit `0` | None |
| `ENG-2` | Canonical Zod contracts in `schemas.ts` returning structured HTTP `400` on invalid input | **met** | [schemas.ts](../../src/lib/schemas.ts), `tests/advisory.test.ts`, `src/app/api/*/route.ts` | None |
| `ENG-3` | Deterministic CPCB NAQI, inverse US-EPA, `CO/1000`, cigarettes, 2h window, ARAI CO₂ math | **met** | [cpcb-math.ts](../../src/lib/cpcb-math.ts), `tests/cpcb-math.test.ts` | None |
| `ENG-4` | Allowlisted external APIs with timeouts; zero `data.gov.in` calls | **met** | [pincode-resolver.ts](../../src/lib/pincode-resolver.ts), [etl-clients.ts](../../src/lib/etl-clients.ts) | None |
| `ENG-5` | `better-sqlite3` externalized; CSP + security headers in `next.config.ts` | **met** | [next.config.ts](../../next.config.ts), Playwright `0` CSP errors | None |
| `ENG-6` | Zero client secrets/`NEXT_PUBLIC_*`/storage/`dangerouslySetInnerHTML`/`eval`/SQLi | **met** | `SAST_HITS=0`, parameterized `better-sqlite3` statements in [db.ts](../../src/lib/db.ts) | None |
| `ENG-7` | `@google/genai` XML grounding + JSON schema + Zod re-validation + honest fallback logs | **met** | [gemini-client.ts](../../src/lib/gemini-client.ts), [loss_report.json](../../evals/loss_report.json) | None |

---

## 6. Binary Deployment Verdict (`#verdict`)

**VERDICT: `GO`**

- **Justification:** All 34 conformance requirements (`PM-1..16`, `UX-1..11`, `ENG-1..7`) are `met` with `0` `partial`/`missing` blockers; all 3 verification tiers passed (`22/22` Vitest, `6/6` unmocked live `eval:live` with `0` numeric hallucinations, `2/2` Playwright + `@axe-core/playwright` across `1440x900` & `375x812`); `npm audit --omit=dev` and `npm audit` report `0` vulnerabilities; `madge` reports `0` circular dependencies; and SAST/Zero-PII static checks return `0` violations.
