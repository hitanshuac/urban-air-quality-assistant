---
name: master-sync
description: Master 8-Phase Orchestration Skill for Urban Air Quality Assistant that validates AST integrity, enforces Zod/JSON Schema contracts, executes SAST/Zero-PII audits, runs 3-tier verification, checks build & <250 line budgets, and syncs docs/specs/.
---

# Master Sync Skill (8-Phase Orchestration Protocol)

This skill orchestrates final synchronization, validation, and hardening for the **Urban Air Quality Assistant (Challenge 6)**, strictly governed by `HANDOVER.md`.

Execute all 8 phases sequentially before issuing a final GO verdict:

1. **Phase 1 — Pre-Flight & Modularity:** Scan for orphan files, confirm zero circular imports (`madge --circular src/`), and verify every file in `src/` is `< 250 lines`.
2. **Phase 2 — Contract & Schema Integrity:** Confirm `src/lib/schemas.ts`, `docs/specs/contract.schema.json`, `docs/specs/response.schema.json`, and Gemini `responseSchema` stay 1:1 synchronized; verify `/api/*` returns HTTP 400 JSON on invalid input.
3. **Phase 3 — SAST, Zero-PII & Secret Audit:** Run `npm audit --omit=dev`, verify zero `dangerouslySetInnerHTML`/`eval`/`localStorage`/`sessionStorage`/`cookies`/`NEXT_PUBLIC_` secrets, verify parameterized SQLite queries (`pincodes`, `monitoring_stations`, `air_quality_snapshots`, `etl_run_logs` only), verify `next.config.ts` CSP (`tiles.openfreemap.org` + `blob:` workers) and SSRF allowlist.
4. **Phase 4 — Tier 1 Unit & ETL Verification:** Run `npx vitest run` (100% pass on CPCB NAQI, inverse WAQI EPA->`µg/m³`, Open-Meteo `CO / 1000`, cigarettes, ventilation window, inversion risk, CO2 simulator, pincode null-coord fallback).
5. **Phase 5 — Tier 2 Unmocked Live Agent Eval:** Run `npx tsx evals/run-evals.ts` -> `evals/loss_report.json` (fails loudly if `meta.mode !== "live_gemini"`; validates zero numeric hallucinations, same-city `110001` personalization, Hinglish chat, and fault injection).
6. **Phase 6 — Build Gate & Dynamic Map Split:** Run `npx tsc --noEmit`, `npm run lint`, and `npm run build` (0 errors; confirm `CityAqiMap` is dynamically imported with `ssr: false`).
7. **Phase 7 — Tier 3 Playwright + Axe WCAG AA:** Run `npx playwright test` across `1440px` and `375px` (0 console errors, 0 horizontal overflow, 0 clipped popovers, 0 critical/serious WCAG AA violations).
8. **Phase 8 — Spec Sync & Clean Git Checkpoint:** Confirm `docs/specs/{PRODUCT_SPEC,DESIGN_SPEC,DECISIONS,QA_REPORT}.md`, `README.md`, and `.env.example` are current and zero secrets/DB artifacts are staged.

