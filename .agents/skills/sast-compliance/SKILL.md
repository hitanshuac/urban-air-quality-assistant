---
name: sast-compliance
description: Strict engineering rules, Semgrep/OWASP Top 10 standards, dependency vulnerability audit, zero-PII guarantees, CSP/SSRF allowlists, and secret hygiene for Static Application Security Testing (SAST).
---

# SAST Compliance & Application Security Skill

Use this skill when auditing or hardening the Next.js 15 application against OWASP Top 10 guidelines, SSRF/CSP boundaries, zero-PII mandates, and secret hygiene.

## 1. Scope & Standards
1. **A01 Broken Access Control & Zero Auth:** Public zero-auth environmental assistant; never trust client-computed AQI values (`src/lib/cpcb-math.ts` runs deterministically server-side).
2. **A02 Secret Hygiene:** Never expose `GEMINI_API_KEY` or `WAQI_API_TOKEN` in `src/components/`, client code, logs, or `NEXT_PUBLIC_*` env vars.
3. **A03 Injection, XSS & SQLi:**
   - Forbids `dangerouslySetInnerHTML`, `eval()`, and `new Function()`.
   - Parameterized SQLite queries only (`better-sqlite3` prepared statements); zero raw SQL string interpolation.
   - Prompt injection defense: enclose untrusted/dynamic payloads in `<air_quality_snapshot>...</air_quality_snapshot>` and `<user_profile>...</user_profile>` XML delimiters and isolate rules in `systemInstruction`.
4. **A05 Security Headers (`next.config.ts`):**
   - `Content-Security-Policy`: allows `'self'`, `https://tiles.openfreemap.org` (`connect-src` and `img-src`), `worker-src 'self' blob:` (for MapLibre GL JS workers), and `'unsafe-inline'` only where strictly required for Next.js/Tailwind style hydration if needed (never `unsafe-eval`).
   - `X-Content-Type-Options: nosniff`
   - `X-Frame-Options: DENY`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy: geolocation=(), microphone=(), camera=()`
5. **A06 Vulnerable Dependencies:** Run `npm audit` and verify clean production dependencies.
6. **A08 Integrity & Validation:** Enforce Zod schemas (`src/lib/schemas.ts`) on every API route request/response and Gemini JSON output.
7. **A09 Logging Hygiene:** `src/lib/logger.ts` emits structured server JSON logs with zero PII and zero secret tokens; never log fallback responses as `status: "OK"`.
8. **A10 Outbound SSRF Allowlist:** Server-side `fetch` calls are strictly restricted to:
   - `aniket-thapa.github.io`
   - `api.waqi.info`
   - `air-quality-api.open-meteo.com`
   - `api.open-meteo.com`
   - `geocoding-api.open-meteo.com`
   - `generativelanguage.googleapis.com`
   (`data.gov.in` is explicitly rejected.)

## 2. Core Prohibitions
- Zero `dangerouslySetInnerHTML`, `eval(`, `new Function(`.
- Zero `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie` in `src/`.
- Zero `NEXT_PUBLIC_` secret prefixes or hardcoded API keys (`AIza...`).
- Zero user PII columns in SQLite (`pincodes`, `monitoring_stations`, `air_quality_snapshots`, `etl_run_logs` only).

## 3. Verification Commands
```bash
npm audit --omit=dev
npx tsc --noEmit
npm run lint
```

