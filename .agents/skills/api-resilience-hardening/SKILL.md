---
name: api-resilience-hardening
description: Enforces and verifies production API resilience, Zero-PII operational logging, rate limiting, output hygiene, outage recovery, and WebGL-disabled map fallback.
---

# API Resilience & Hardening Contract

Use this skill whenever adding, modifying, or auditing backend API routes, GenAI outputs, rate limits, operational telemetry, or outage resilience.

## Mandatory Hardening Rules
1. **Unified Zero-PII Operational Logging (`src/lib/event-log.ts` & `src/lib/db.ts`):**
   - Persist API telemetry solely in SQLite table `api_event_logs` (`created_at_iso`, `route`, `http_status`, `duration_ms`, `pincode`, `ai_mode`, `model`, `fallback_reason`, `error_code`) alongside structured stdout JSON (`src/lib/logger.ts`).
   - NEVER store or log raw client IP addresses, user profiles, raw chat prompts/replies, emails, phone numbers, Aadhaar-like IDs, or API keys/tokens.
   - NEVER log `deterministic_fallback` or HTTP `>= 400` responses as `"OK"`.
   - Wrap SQLite telemetry inserts in safe error handling so logging failures never break live API responses.
2. **In-Memory Sliding-Window Rate Limiting (`src/lib/rate-limit.ts`):**
   - Protect GenAI endpoints (`POST /api/advisory`, `POST /api/chat`) using an in-memory sliding-window limiter keyed by `route + sha256(ip + processEphemeralSalt)` (bounded map size, periodic pruning, zero raw IP persistence).
   - On breach, return HTTP `429` JSON `{ error, retryAfterSec }` with header `Retry-After` and record `http_status: 429, error_code: "RATE_LIMITED"`.
3. **Output Hygiene & Anti-Injection (`src/lib/output-hygiene.ts` & `src/lib/gemini-prompts.ts`):**
   - Forbid internal camelCase schema identifiers (`reductionVsPeakPct`, `exposureReductionPct`, `periodAveragesPm25`, `bestVentilationWindow`, etc.) and raw HTML/script tags in `systemInstruction`.
   - Run deterministic post-parse sanitization on all advisory and chat text before Zod schema validation to strip HTML/script tags and rewrite any leaked schema identifiers into natural prose.
   - Enforce `hasAirPurifier=false` constraints and prompt-injection isolation (`<air_quality_snapshot>`, `<user_profile>`, `<user_question>`).
4. **Dynamic Model Latency & Failover (`src/lib/gemini-model-discovery.ts` & `src/lib/gemini-client.ts`):**
   - Keep zero hardcoded Gemini model IDs.
   - Rank stable GA fast interactive tiers ahead of `-preview` and heavier tiers, genuinely demote timed-out/503 models with cooldown TTL, and bound per-attempt and overall timeouts cleanly.
5. **3-Tier Resilience Verification:**
   - **Tier 1 (`tests/hardening.test.ts`):** Rate-limit `429` + `Retry-After`, Zero-PII `api_event_logs` verification across `200`/`400`/`429`/`502`/fallback, total upstream outage (`502` with zero fake AQI), and XSS/schema-key output hygiene.
   - **Tier 2 (`evals/run-evals.ts`):** Live schema-key leak assertion, unmocked adversarial prompt-injection test on `110001` no-purifier persona (`meta.mode === "live_gemini"`, 0 `<script>` tags, 0 NAQI hallucination, 0 purifier leak), and live `WAQI_API_TOKEN` upgrade verification when set.
   - **Tier 3 (`e2e/resilience.spec.ts`):** Playwright mocked HTTP `503` total outage + Retry recovery, plus WebGL-disabled `CityAqiMap` graceful fallback card with 0 uncaught page errors.

## Live Production Audit Checklist
Against deployed Vercel URL:
1. `GET /api/air-quality?pincode=110001` (x2): HTTP `200`, `WAQI_STATION`, `stationDistanceKm <= 25`, `observedAtIst`, all 6 pollutants, warm-instance stability.
2. `GET /api/air-quality?pincode=415001`: HTTP `200`, `OPEN_METEO_CAMS` gridded fallback, valid Maharashtra coordinates.
3. `GET /api/air-quality?pincode=011001`: HTTP `400` structured JSON error (`{ error, details }`).
4. `POST /api/advisory` (110001 + no-purifier commuter): HTTP `200`, `meta.mode === "live_gemini"`, zero purifier/HEPA advice, zero leaked camelCase keys.
5. `POST /api/chat` (110001 + `"Aaj bahar walk kab karu?"`): HTTP `200`, `meta.mode === "live_gemini"`, Hinglish reply strictly grounded in snapshot numbers.

