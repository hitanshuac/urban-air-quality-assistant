---
name: bundle-budget-scan
description: Inspects the Next.js 15 production build output, verifies dynamic client-only MapLibre GL JS splitting, and flags oversized client chunks.
---

# Bundle Performance Budget Skill

Use this skill before release to verify lightweight delivery and fast initial telemetry rendering (`<500ms`).

## Checks
1. Run `npm run build` and inspect Next.js App Router route bundle output in `.next/`.
2. Verify `CityAqiMap` (MapLibre GL JS) is loaded lazily via `next/dynamic(..., { ssr: false })` so vector-tile map code does not block initial route hydration or SSR.
3. Verify zero accidental heavy library imports (e.g., whole `lodash`) and zero server-only modules (`better-sqlite3`, `@google/genai`) bundled into client chunks.
4. Record observed route/chunk sizes in `docs/specs/QA_REPORT.md` under `#build`.

