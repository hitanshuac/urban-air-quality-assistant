---
name: test-automation
description: Implements and runs the 3-tier verification suite (Tier 1 Vitest unit/ETL, Tier 2 unmocked live Gemini evals + fault injection, Tier 3 Playwright + @axe-core/playwright desktop/mobile E2E) per HANDOVER.md.
---

# Test Automation Skill (3-Tier Verification)

Use this skill when building or executing tests across all 3 tiers defined in `HANDOVER.md`.

## 3-Tier Test Pyramid
1. **Tier 1 (`Vitest` in `tests/`):**
   - CPCB NAQI sub-index math & overall AQI across all 6 pollutants (`PM2.5`, `PM10`, `NO2`, `SO2`, `O3`, `CO [mg/m³]`).
   - Exact inverse US-EPA AQI -> `µg/m³` conversion for WAQI `iaqi.*.v`.
   - Open-Meteo `carbon_monoxide / 1000` (`µg/m³` -> `mg/m³`) conversion.
   - Cigarette equivalence (`pm25 / 22`), best 2-hour rolling ventilation window, winter inversion risk (`HIGH`/`MODERATE`/`LOW`), ARAI/IPCC CO2 & PM2.5 exposure simulator math.
   - Pincode resolver null-coord filtering (`lat ∈ [6,38], lon ∈ [68,98]`) + Open-Meteo geocoding fallback.
   - Zod schema validation and API 400 boundary errors.
2. **Tier 2 (`evals/run-evals.ts` -> `evals/loss_report.json`):**
   - Unmocked live requests to `/api/advisory` and `/api/chat`.
   - **Must fail loudly** if `meta.mode !== "live_gemini"`.
   - Programmatic zero-numeric-hallucination audit against ground-truth `AirQualitySnapshot`.
   - Same-city `110001` persona differentiation (`must_have` / `must_not_have` — e.g., zero air-purifier purchase/usage steps for no-purifier budget commuter).
   - English + Hindi/Hinglish chat grounding check and WAQI/Gemini fault injection verification.
3. **Tier 3 (`Playwright` + `@axe-core/playwright` in `e2e/`):**
   - Real user interactions across 1-click personas, custom 6-digit Indian PINs, all 4 tabs, simulator toggles, and chat at both `1440px` and `375px`.
   - Assert 0 console errors, 0 horizontal overflow, 0 clipped popovers, and 0 critical/serious WCAG 2.1 AA violations.

## Verification Commands
```bash
npx tsc --noEmit
npm test
npx tsx evals/run-evals.ts
npx playwright test
```

