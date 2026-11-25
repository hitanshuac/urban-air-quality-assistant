---
name: dead-code-cleanup
description: Identifies and safely removes unused files, dead exports, unreachable code branches, and unused types using TypeScript AST verification with zero false positives.
---

# Dead-Code Cleanup (TypeScript / Next.js Edition)

Use this skill when cleaning up unused imports, dead helpers, or orphaned files before release.

## Safety Principles
- **Tier 0 Rule:** NEVER delete deterministic CPCB domain rules in `src/lib/cpcb-math.ts`, canonical schemas in `src/lib/schemas.ts`, or Vitest/Eval/Playwright assertions.
- **Zero-False-Positive Guarantee:** Always verify pruning against `npx tsc --noEmit`, `npm run lint`, and `npm test`.

## Execution Workflow
1. **Scan Unused Exports & Locals:**
   - Run `npx tsc --noEmit` and `npm run lint`.
   - Inspect `src/` for unused components, orphan styles, dead helper functions, or unused `lucide-react` icon imports.
2. **Surgical Removal:**
   - Remove unused imports, dead branches, and verified orphan files.
   - Keep every source file focused and `< 250 lines`.
3. **Verification Gate:**
   - `npx tsc --noEmit` exits `0`.
   - `npm run build` exits `0`.
   - `npm test` passes `100%`.

