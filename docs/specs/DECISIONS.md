# DECISIONS.md — Architectural Decisions & Engineering Requirements

Traceable engineering requirements (`ENG-n`) and Architecture Decision Records (`ADR-1`..`ADR-5`) for the Urban Air Quality Assistant.

---

## 1. Engineering Requirements (`ENG-n`)

- **ENG-1:** Every module in `src/` MUST remain focused and strictly `< 250 lines`, typed with strict TypeScript (`npx tsc --noEmit` = `0` errors, zero `any`).
- **ENG-2:** `src/lib/schemas.ts` (Zod) is the Single Source of Truth for `AirQualitySnapshot`, `UserProfile`, `AdvisoryResponse`, `ChatResponse`, and API error boundaries; invalid inputs MUST return structured HTTP `400` JSON.
- **ENG-3:** `src/lib/cpcb-math.ts` MUST compute Indian CPCB NAQI (`0–500`), inverse US-EPA AQI -> `µg/m³` (for WAQI `iaqi.*.v`), Open-Meteo `CO / 1000` (`µg/m³ -> mg/m³`), cigarette equivalence, rolling 2h best ventilation window, winter inversion risk, and ARAI/IPCC simulator metrics deterministically on the server/shared pure module.
- **ENG-4:** Outbound server HTTP calls MUST only target the allowlisted hosts (`aniket-thapa.github.io`, `api.waqi.info`, `air-quality-api.open-meteo.com`, `api.open-meteo.com`, `geocoding-api.open-meteo.com`, `generativelanguage.googleapis.com`) with strict timeouts; `data.gov.in` SHALL NOT be called at runtime.
- **ENG-5:** `next.config.ts` MUST externalize `better-sqlite3` (`serverExternalPackages`) and apply hardened headers (`Content-Security-Policy` allowing `https://tiles.openfreemap.org` + `blob:` workers, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`).
- **ENG-6:** Zero secrets (`GEMINI_API_KEY`, `WAQI_API_TOKEN`) in `NEXT_PUBLIC_*` or client code; zero `dangerouslySetInnerHTML`, `eval()`, `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, or raw SQL interpolation.
- **ENG-7:** `@google/genai` (dynamic model discovery via `ai.models.list()`, optional `GEMINI_MODEL` override, omitting deprecated `temperature`) MUST wrap `<air_quality_snapshot>` and `<user_profile>` in XML delimiters, isolate rules in `systemInstruction`, enforce `responseSchema` JSON, validate via Zod, and tag fallbacks honestly via `meta.mode = "deterministic_fallback"` without logging `status: "OK"`.

---

## 2. Architecture Decision Records (`ADR-1`..`ADR-5`)

### ADR-1: SQLite Public Environmental Telemetry Store + Zero User PII / Zero Browser Storage
- **Decision:** Use server-side `better-sqlite3` (`./data/airwatch.sqlite` locally, `/tmp/airwatch.sqlite` in serverless via `SQLITE_DB_PATH`) strictly for 4 public tables (`pincodes`, `monitoring_stations`, `air_quality_snapshots` with 15-min TTL, `etl_run_logs`) with parameterized queries, while keeping household profiles strictly in React memory.
- **Rationale:** Accelerates repeated Indian PIN lookups and logs ETL diagnostics server-side without storing any user PII, cookies, or `localStorage`.

### ADR-2: `india-pincode-api` + Open-Meteo District Geocoding Fallback
- **Decision:** Resolve 6-digit Indian PINs via `aniket-thapa.github.io/india-pincode-api/pincodes/{pin}.json`, filter non-null coordinates inside India (`lat ∈ [6, 38], lon ∈ [68, 98]`), compute centroid, and fall back to Open-Meteo Geocoding (`district + state`, `countryCode=IN`) when all office coords are `null`.
- **Rationale:** Zero-key, high India Post coverage, handles known null-coordinate rural/city post offices cleanly, and eliminates static CSV bundling or Zippopotam gaps.

### ADR-3: Always-On Open-Meteo + Optional WAQI Ground Upgrade Over `data.gov.in`
- **Decision:** Reject `data.gov.in` due to verified Nov 2026 403s/timeouts. Always fetch live Open-Meteo Air Quality (`CO / 1000`) & Weather; opportunistically upgrade current readings with WAQI (`/v2/map/bounds` + `/feed/@{uid}/`) ONLY when `WAQI_API_TOKEN` is set, station distance `<= 25 km`, `aqi !== "-"`, and timestamp `< 3h`, applying exact inverse US-EPA -> `µg/m³` conversion.
- **Rationale:** Guarantees 100% live all-India coverage (metro + rural Tier-3 PINs) with exact unit consistency and zero hardcoded AQI fallbacks.

### ADR-4: MapLibre GL JS + OpenFreeMap `Positron` Over Keyless CARTO
- **Decision:** Render the neighborhood AQI map via dynamic client-only (`ssr: false`) MapLibre GL JS with `https://tiles.openfreemap.org/styles/positron` (`scrollZoom: false` + explicit `+ / -` buttons).
- **Rationale:** Zero API keys, crisp vector labels, and zero Sept 2026 keyless CARTO watermarks.

### ADR-5: Deterministic CPCB NAQI + Grounded Gemini Structured JSON + Honest Fallback
- **Decision:** Separate deterministic CPCB math (`cpcb-math.ts`) from LLM narrative generation (`gemini-client.ts`). Enforce structured JSON + Zod validation and tag fallback outputs honestly (`meta.mode: "deterministic_fallback"`).
- **Rationale:** Eliminates LLM numeric hallucination while ensuring uninterrupted UX during Gemini 429/timeout/missing-key scenarios.

