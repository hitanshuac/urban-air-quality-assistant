---
name: zero-pii-leak-audit
description: Scans TypeScript/React code and SQLite schema to verify zero client storage (localStorage, sessionStorage, IndexedDB, cookies), zero user PII in SQLite/logs, and zero client-side API secrets.
---

# Zero-PII & Secret Leak Audit Skill

Use this skill when auditing privacy guarantees and storage boundaries in `HANDOVER.md`.

## Mandated Rules
1. **Zero Client Persistent Storage in `src/`:** Never use `localStorage`, `sessionStorage`, `indexedDB`, or `document.cookie`. Household/persona profile state lives purely in React state (URL/request scoped).
2. **Zero User PII in SQLite (`src/lib/db.ts`):** Database tables store **strictly public environmental and operational telemetry** (`pincodes`, `monitoring_stations`, `air_quality_snapshots`, `etl_run_logs`, `api_event_logs`). Never store names, emails, phones, raw IP addresses, user profiles, raw chat text, or API secrets/tokens in SQLite (`api_event_logs` allows strictly operational fields: timestamp, route, HTTP status, duration, PIN, AI mode, model, redacted fallback reason, error code).
3. **Zero Client Secrets:** Never expose `GEMINI_API_KEY`, `WAQI_API_TOKEN`, or any `NEXT_PUBLIC_*` secret in client bundles.
4. **Zero Raw PII/Secret Logging:** `src/lib/logger.ts` logs structured operational telemetry only.

## Verification Check
```bash
rg -n "(localStorage|sessionStorage|indexedDB|document\.cookie|NEXT_PUBLIC_.*(KEY|TOKEN|SECRET))" src/
```
Must return 0 matches.

