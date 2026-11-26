# PRODUCT_SPEC.md — Urban Air Quality Assistant (Prompt Wars Virtual · Challenge 6)

Canonical product requirements derived from `HANDOVER.md`. Every requirement (`PM-n`) is testable and maps to deterministic domain logic, live ETL pipelines, or UI workflows.

---

## 1. Live All-India Curation & Pincode Policy (`#curation`)

- **PM-1:** The system SHALL accept any valid 6-digit Indian PIN code (`^[1-9][0-9]{5}$`) plus an optional Work/School comparison PIN and resolve it via `aniket-thapa.github.io/india-pincode-api`, filtering non-null office coordinates inside India bounds (`lat ∈ [6, 38], lon ∈ [68, 98]`) to compute a centroid; if all offices have null/out-of-bounds coordinates, it SHALL fall back to Open-Meteo Geocoding (`district + state`, `countryCode=IN`) and cache the location permanently in SQLite `pincodes`.
- **PM-2:** The system SHALL NEVER return hardcoded, static, or synthetic AQI numbers. When `WAQI_API_TOKEN` is configured, it SHALL upgrade to the nearest WAQI ground station only when Haversine distance is `<= 25 km`, `aqi !== "-"`, and the observation timestamp is `< 3 hours` old (applying inverse US-EPA -> `µg/m³` conversion before CPCB math).
- **PM-3:** Live Open-Meteo Air Quality (`pm2_5`, `pm10`, `nitrogen_dioxide`, `sulphur_dioxide`, `ozone`, `carbon_monoxide` in `µg/m³`, `timezone=Asia/Kolkata`) and Weather (`temperature_2m`, `relative_humidity_2m`, `wind_speed_10m`) SHALL always execute to supply the 24h curve, ventilation window, and universal live fallback when WAQI is unset or `> 25 km` away. `data.gov.in` is explicitly rejected.
- **PM-4:** Every `AirQualitySnapshot` SHALL expose visible provenance (`primarySource`, `stationName`, `stationDistanceKm`, and `fetchedAtIst` in `Asia/Kolkata` `HH:MM IST`) and server-side 15-minute TTL caching without rendering developer cache/quota plumbing on the UI.

## 2. Deterministic CPCB Taxonomy & KPIs (`#taxonomy`)

- **PM-5:** `src/lib/cpcb-math.ts` SHALL deterministically compute Indian CPCB NAQI (`0–500`) across all 6 pollutants (`PM2.5`, `PM10`, `NO2`, `SO2`, `O3`, and `CO [mg/m³]` obtained via `carbon_monoxide / 1000`), identifying the Dominant Pollutant and exact CPCB band: Good (`0–50`), Satisfactory (`51–100`), Moderate (`101–200`), Poor (`201–300`), Very Poor (`301–400`), and Severe (`401–500`).
- **PM-6:** `src/lib/cpcb-math.ts` SHALL deterministically compute Berkeley Earth Cigarette Equivalence (`round(pm25_ugm3 / 22, 1)` cigarettes/day), rolling 2-hour minimum Best Ventilation Window across the next 24 hours (with Morning `06–11`, Afternoon `12–17`, Evening `18–23` averages and `60 µg/m³` CPCB PM2.5 safe reference), and Winter Inversion Risk (`HIGH` if `wind < 6 km/h && humidity > 70% && pm25 > 90`, `MODERATE` if exactly 2 conditions hold, else `LOW`).
- **PM-7:** Pollutant breakdowns SHALL compare all 6 pollutants horizontally against CPCB 24h/8h safe-limit ticks; pie or radar charts are prohibited.

## 3. Household Personalization & Estimated Simulator (`#roles`)

- **PM-8:** The app SHALL provide 3 one-click evaluator personas without login or manual setup:
  1. **Delhi Commuter (Asthma, No Purifier)** — PIN `110001` (`solo_car`, `hasAirPurifier: false`, `budgetTier: "low"`, respiratory sensitivity: asthma).
  2. **Delhi Family (2 Kids & Senior, HEPA)** — PIN `110001` (`metro_bus`, `hasAirPurifier: true`, `budgetTier: "standard"`, 2 children + 1 senior).
  3. **Kolkata Runner (Student, Two-Wheeler)** — PIN `700001` (`two_wheeler`, `hasAirPurifier: false`, `budgetTier: "low"`, outdoor morning runner).
- **PM-9:** Personas on the exact same PIN (`110001`) SHALL produce verifiably distinct morning/afternoon/evening routines and indoor hacks (e.g., zero purifier purchase/filter steps for `hasAirPurifier: false` + `"low"` budget profiles).
- **PM-10:** Users SHALL be able to edit their household profile in-memory (PIN, Work/School PIN, commute mode, children/seniors/respiratory flags, air purifier ownership, budget tier) with zero `localStorage`, `sessionStorage`, `cookies`, or DB PII storage.
- **PM-11:** Interactive Choice Simulator outputs (**Estimated** PM2.5 exposure reduction % and **Estimated** avoided CO₂ kg/week using ARAI/IPCC factors: Solo Car `170 g/km`, Two-Wheeler `45 g/km`, Metro/Bus `30 g/km`) SHALL carry explicit *"Estimated from live outdoor PM2.5 & your household setup"* labeling and NEVER fabricate live indoor sensor readings.

## 4. Grounded GenAI & Workspace Tabs (`#advisory`)

- **PM-12:** Gemini (`@google/genai` resolved dynamically via `ai.models.list()`, optional `GEMINI_MODEL` override) SHALL receive XML-delimited `<air_quality_snapshot>` and `<user_profile>` blocks with `systemInstruction` isolation and Zod-verified `responseSchema` JSON output; Gemini MUST NEVER invent or recalculate AQI/PM2.5/time numbers.
- **PM-13:** On Gemini 429, timeout, or missing `GEMINI_API_KEY`, `/api/advisory` and `/api/chat` SHALL return a persona-aware deterministic fallback tagged honestly as `meta: { mode: "deterministic_fallback", model, fallbackReason }`, never logged server-side as `status: "OK"`.
- **PM-14:** The Action Hub SHALL organize guidance into 4 tabs: (1) Routine Planner (Morning/Afternoon/Evening cards with `<=25`-word action + impact strip), (2) Indoor Hacks, (3) Sustainable Swaps & Impact Simulator, and (4) Grounded Chat supporting English and Hindi/Hinglish queries.

## 5. Zero-Friction Judge Journey (`#journey`)

- **PM-15:** First load renders live PIN `110001` telemetry, map, 24h curve, and pollutant bars within `< 500ms` of API response without waiting for Gemini (`progressive rendering` into matching skeletons).
- **PM-16:** An SME judge can verify live India-wide data, provenance + IST timestamp, same-city `110001` personalization, custom PIN entry (`400001`), simulator impact, and Hinglish chat in `<= 3` clicks with zero login or API key entry.

