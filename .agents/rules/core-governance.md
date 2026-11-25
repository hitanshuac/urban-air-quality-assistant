---
trigger: always_on
description: Core agentic governance for Urban Air Quality Assistant (Prompt Wars Virtual Challenge 6)
---

# Core Agentic Governance (Urban Air Quality Assistant)

`HANDOVER.md` in the repository root is the **Single Source of Truth**. If any rule or skill conflicts with `HANDOVER.md`, `HANDOVER.md` ALWAYS wins.

## 1. 5-Tier Safety & Conflict Hierarchy
When instructions conflict, resolve strictly in this order:
- **Tier 0 (Deterministic Domain Math & Zero-PII):**
  - Gemini MUST NEVER compute or invent AQI, PM2.5, sub-index, ventilation window, cigarette equivalence, or emission numbers. All environmental math lives deterministically in `src/lib/cpcb-math.ts`.
  - Never persist user PII, cookies, or browser storage (`localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`).
  - Server-side SQLite (`better-sqlite3` via `src/lib/db.ts`) stores **strictly public environmental and pincode telemetry** (`pincodes`, `monitoring_stations`, `air_quality_snapshots`, `etl_run_logs`).
  - Never expose `GEMINI_API_KEY` or `WAQI_API_TOKEN` in client code or `NEXT_PUBLIC_*`.
  - Never use `dangerouslySetInnerHTML`, `eval()`, `new Function()`, or raw SQL string interpolation.
- **Tier 1 (Strict Modularity):** Every source file MUST remain focused and **< 250 lines**.
- **Tier 2 (Clean Data / UI Separation & Zero Dev Plumbing):**
  - Single canonical Zod-validated `AirQualitySnapshot` + `UserProfile` (`src/lib/schemas.ts`) drives every KPI, chart, map layer, and Gemini prompt.
  - API routes return pure structured JSON.
  - **Zero developer plumbing on the UI:** no cache-hit badges, quota/RPM counters, operating mode toggles, raw LaTeX/formulas, or manual Save buttons.
- **Tier 3 (Progressive Rendering & Honest Resilience):**
  - Telemetry, Map, 24h Curve, and Source + IST timestamp MUST render immediately (`<500ms`) without blocking on Gemini.
  - Fallback for missing/distant WAQI ground stations is **live Open-Meteo Air Quality & Weather** (NEVER hardcoded/static AQI seed data). `data.gov.in` is explicitly rejected as a live runtime dependency.
  - Gemini failures (429/timeout/missing key) fall back to persona-aware deterministic advisory tagged honestly as `meta: { mode: "deterministic_fallback", model, fallbackReason }`. Never log a fallback as `status: "OK"`.
- **Tier 4 (Clean Solid-Surface UI & WCAG 2.1 AA):**
  - Solid surfaces only (`#F8FAFC` canvas, `#FFFFFF` cards, `1px` `#E2E8F0` borders). Never use `backdrop-filter`, `blur()`, neon gradients, or `rgba()` washed panels.
  - Ensure `>=4.5:1` contrast on CPCB severity pills, `tabular-nums` on metrics, and `scrollZoom: false` on MapLibre.

## 2. Environment Lock
- **Stack:** Next.js 15 (App Router), React 19, strict TypeScript (`tsc --noEmit` = 0 errors, no `any`), Tailwind CSS, Recharts, MapLibre GL JS (OpenFreeMap `Positron`, dynamic `ssr: false`), SQLite (`better-sqlite3`), Zod, `@google/genai` (`gemini-2.5-flash`), Vitest, Playwright + `@axe-core/playwright`.
- **Outbound SSRF Allowlist:** `aniket-thapa.github.io`, `api.waqi.info`, `air-quality-api.open-meteo.com`, `api.open-meteo.com`, `geocoding-api.open-meteo.com`, `generativelanguage.googleapis.com`.
- **Browser CSP:** Must allow `https://tiles.openfreemap.org` (`connect-src`/`img-src`) and `blob:` (`worker-src`) for MapLibre GL JS.

## 3. Verification Gates
After every phase:
1. `npx tsc --noEmit` = 0 errors and `npm run lint` = 0 errors.
2. `npm run build` exits 0.
3. Run the relevant 3-tier verification: Tier 1 (`Vitest`), Tier 2 (`evals/run-evals.ts`), Tier 3 (`Playwright` + `@axe-core/playwright`).

