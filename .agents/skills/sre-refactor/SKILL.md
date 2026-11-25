---
name: sre-refactor
description: 5-phase decomposition of large modules or components into focused Single Responsibility Principle (SRP) units (<250 lines/file) while preserving canonical Zod contracts and all 3 verification tiers.
---

# SRE-Compliant Refactor (Next.js / TypeScript)

Use this skill when modularizing any file approaching 250 lines or reducing complexity with zero behavioral regressions.

## 5-Phase Decomposition Protocol
1. **Contract Baseline:** Identify public props/exports (`src/lib/schemas.ts`) and verify `npx tsc --noEmit && npm test` pass before editing.
2. **Extraction Strategy:** Split distinct concerns cleanly (e.g., telemetry panel vs. 24h chart vs. MapLibre map vs. individual AI hub tabs), keeping each file `< 250 lines`.
3. **Surgical Modularization:** Extract cohesive helpers/components without duplicating logic or altering deterministic math (`src/lib/cpcb-math.ts`).
4. **Typecheck & Build Gate:** Run `npx tsc --noEmit && npm run lint && npm run build` (0 errors, no `any`).
5. **Regression Verification:** Re-run Vitest (`npm test`) and relevant E2E/eval checks.

