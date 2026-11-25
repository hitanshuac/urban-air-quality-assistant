---
name: contract-drift-guard
description: Compares Zod canonical schemas in src/lib/schemas.ts against JSON Schema contracts, Gemini responseSchema definitions, and API routes to prevent silent drift.
---

# Contract Drift Guard Skill

Use this skill whenever modifying `src/lib/schemas.ts`, API routes (`/api/air-quality`, `/api/advisory`, `/api/chat`), or Gemini structured output schemas.

## Execution Workflow
1. Inspect `src/lib/schemas.ts` as the Single Source of Truth.
2. Verify `docs/specs/contract.schema.json` and `docs/specs/response.schema.json` match `AirQualitySnapshot`, `UserProfile`, `AdvisoryResponse`, and `ChatResponse` 1:1.
3. Verify Gemini `responseSchema` in `src/lib/gemini-client.ts` matches `AdvisoryResponse` and `ChatResponse` Zod validators with matching required fields, enums, and bounds.
4. Fail with an explicit diff if any field, enum, or unit diverges.

