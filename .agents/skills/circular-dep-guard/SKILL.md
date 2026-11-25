---
name: circular-dep-guard
description: Analyzes the TypeScript import tree in src/ to detect and eliminate circular dependencies before production bundling.
---

# Circular Dependency Guard (madge)

Use this skill when refactoring components or after adding modules in `src/` to ensure clean import direction.

## Execution Workflow
1. Run `madge` on TypeScript source paths:
   ```bash
   npx --yes madge --circular --extensions ts,tsx src/
   ```
2. If cycles are detected:
   - Extract shared contracts/types into `src/lib/schemas.ts` or constants into `src/config/`.
   - Keep unidirectional flow: `src/config/*` -> `src/lib/schemas.ts` -> `src/lib/*` -> `src/app/api/*` & `src/components/*`.
3. Assert: Zero circular dependencies found.

