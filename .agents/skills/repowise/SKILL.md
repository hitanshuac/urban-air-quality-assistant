---
name: repowise
description: Analyzes repository architecture, generates an AST-based dependency graph, maps module coupling, and verifies the <250 line file size limit across Next.js 15 source files.
---

# Repowise — TypeScript Architecture & Dependency Mapper

Use this skill when mapping module coupling, checking fan-in risk, or auditing the `< 250 lines` per source file rule.

## Execution Workflow
1. **Dependency Analysis:**
   - Scan `src/config/`, `src/lib/`, `src/app/`, and `src/components/`.
   - Confirm clean layering:
     ```text
     src/config/{cpcb-breakpoints,personas}.ts
       └──► src/lib/schemas.ts
             ├──► src/lib/cpcb-math.ts
             ├──► src/lib/db.ts ──► pincode-resolver.ts ──► aqi-etl.ts
             └──► src/lib/{gemini-client,deterministic-advisory}.ts
                   └──► src/app/api/{air-quality,advisory,chat}/route.ts
                         └──► src/app/page.tsx ──► src/components/*
     ```
2. **Modularity & Line Budget Check:**
   - Measure line counts across all files in `src/` and flag any file approaching or exceeding `250 lines`.
3. **High-Fan-In Guard:**
   - Flag edits to `src/lib/schemas.ts` and `src/lib/cpcb-math.ts` (highest fan-in) so contract and unit tests run immediately after changes.

