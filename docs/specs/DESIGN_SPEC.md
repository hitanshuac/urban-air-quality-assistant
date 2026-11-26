# DESIGN_SPEC.md — Urban Air Quality Assistant

Visual & interaction specification aligned with `HANDOVER.md` Section 5 and `.agents/skills/ux-reference-designer/SKILL.md`. Baseline tokens reference `references/tokens.css` adapted to Tailwind slate/blue solid surfaces.

---

## 1. Solid-Surface Tokens & CPCB Pill Contrast Table (WCAG 2.1 AA >= 4.5:1)

All surfaces are strictly opaque solids (`#F8FAFC` canvas, `#FFFFFF` cards, `1px #E2E8F0` hairlines). `backdrop-filter`, `blur()`, `rgba()`, and neon gradients are prohibited.

| Token / CPCB Band | Text Hex | Surface Hex | Border Hex | Measured Contrast |
| :--- | :--- | :--- | :--- | :--- |
| Canvas / Primary Text | `#0F172A` | `#F8FAFC` | `#E2E8F0` | `17.06:1` |
| Card / Primary Text | `#0F172A` | `#FFFFFF` | `#E2E8F0` | `17.85:1` |
| Card / Muted Text | `#475569` | `#FFFFFF` | `#E2E8F0` | `7.58:1` |
| Primary CTA Button | `#FFFFFF` | `#1D4ED8` | `#1D4ED8` | `6.70:1` |
| Live Provenance Pill | `#065F46` | `#ECFDF5` | `#A7F3D0` | `7.29:1` |
| CPCB Good (`0–50`) | `#14532D` | `#DCFCE7` | `#86EFAC` | `8.30:1` |
| CPCB Satisfactory (`51–100`) | `#365314` | `#ECFCCB` | `#BEF264` | `8.05:1` |
| CPCB Moderate (`101–200`) | `#713F12` | `#FEF9C3` | `#FDE047` | `8.07:1` |
| CPCB Poor (`201–300`) | `#7C2D12` | `#FFEDD5` | `#FDBA74` | `8.18:1` |
| CPCB Very Poor (`301–400`) | `#7F1D1D` | `#FEE2E2` | `#FCA5A5` | `8.20:1` |
| CPCB Severe (`401–500`) | `#450A0A` | `#FECACA` | `#F87171` | `11.16:1` |

*(Never place white text on yellow, lime, or orange CPCB backgrounds.)*

---

## 2. Responsive Layout Architecture (`1440px` Desktop & `375px` Mobile)

```text
[R1 Sticky Top Bar — nowrap] Brand | 6-Digit PIN Search + Work PIN Toggle | Provenance Pill (Source • km • IST)
[R2 Persona Strip] [Delhi Commuter 110001] [Delhi Family 110001] [Kolkata Runner 700001] (scroll-x on 375px)
[R3 12-Col Grid (lg >= 1024px: 5 / 7 split; < 1024px: single stack)]
  ├── Left 5 Cols (Telemetry & Geo):
  │    1. Hero NAQI Card (NAQI value tabular-nums, Category Pill, Dominant Pollutant, Cigarette Eq., Inversion Risk)
  │    2. CityAqiMap (MapLibre Positron, ssr:false, scrollZoom:false, explicit + / - buttons, 260px height on mobile)
  │    3. SmogForecastChart (Recharts AreaChart 24h PM2.5 + PM10 toggle, green 2h window band, 60 µg/m³ dashed line)
  │    4. 6-Pollutant Horizontal Bullet Bars (PM2.5, PM10, NO2, SO2, O3, CO mg/m³ vs CPCB safe ticks)
  └── Right 7 Cols (Profile & 4-Tab GenAI Action Hub):
       1. ProfileDrawer (compact active household summary + expandable in-memory editor)
       2. Tabs: [Routine Planner] [Indoor Hacks] [Swaps & Simulator] [Grounded Chat]
```

---

## 3. Component Matrix & Required 8 States

| Component | Key Interactive & Data States (`default`, `hover`, `focus-visible`, `active`, `disabled`, `loading`, `empty`, `error`) |
| :--- | :--- |
| `TopSearchBar` | PIN validation inline error, busy spinner on lookup, persona `aria-pressed`, provenance live pill |
| `TelemetryPanel` | Immediate skeleton -> numeric `tabular-nums` render, horizontal bullet bars, error banner with retry |
| `CityAqiMap` | Client-only dynamic mount skeleton, `+ / -` zoom controls, `scrollZoom: false`, station popup without clipping |
| `SmogForecastChart` | `PM2.5` / `PM10` active toggle, responsive container, empty/unavailable hour guard, tooltip |
| `ProfileDrawer` | Collapsed summary vs expanded form, live updates on change (zero manual Save button) |
| `RoutineTab` & `IndoorHacksTab` | Matching card skeletons while Gemini loads asynchronously, `<=25`-word action + impact strip, fallback notice |
| `ImpactSimulatorTab` | Interactive switch controls (`role="switch"`, `aria-checked`), live CO₂/PM2.5 recompute, **Estimated** disclaimer |
| `GroundedChatTab` | Suggestion chips (EN + Hinglish), disabled submit when empty/busy, streaming/loading bubble, error retry |

---

## 4. Traceable UX Rules (`UX-1`..`UX-11`)

- **UX-1:** Solid surfaces only (`#F8FAFC` canvas, `#FFFFFF` cards); zero `backdrop-filter`, `blur()`, `rgba()`, or neon gradients.
- **UX-2:** All cards use `#FFFFFF` surface, `1px solid #E2E8F0` border, and consistent `16px` (`rounded-2xl`) radius.
- **UX-3:** Sticky header row never wraps at desktop (`white-space: nowrap`, `flex-shrink: 0` on brand/provenance, `min-width: 0` on PIN search).
- **UX-4:** Action tabs live exclusively inside the 4-Tab Action Hub (`Routine Planner`, `Indoor Hacks`, `Swaps & Simulator`, `Grounded Chat`).
- **UX-5:** Zero duplicate persona/filter bars and **zero developer plumbing** (no cache badges, quota/RPM counters, mode toggles, raw LaTeX, or manual Save buttons).
- **UX-6:** Active Action Hub tab displays high-contrast `#1D4ED8` text and a crisp `3px` bottom bar (`aria-selected="true"`).
- **UX-7:** Desktop (`>=1024px`) uses `12`-col grid with `5/7` telemetry/action split (`minmax(0, 1fr)`); `<1024px` collapses cleanly to 1 column with `0px` horizontal overflow.
- **UX-8:** All numeric readouts use `font-variant-numeric: tabular-nums` and spacing adheres to the `4px` scale.
- **UX-9:** Every icon-only button has `aria-label`, `focus-visible:ring-2` (`#1D4ED8`), and `>= 4.5:1` contrast across all CPCB severity pills.
- **UX-10:** Provenance badge (`Source • Distance • HH:MM IST`) reflects actual API origin; **Estimated** simulator readouts explicitly state estimation from outdoor PM2.5 + profile.
- **UX-11:** Animations and transitions honor `@media (prefers-reduced-motion: reduce)` (`0ms`), and `CityAqiMap` sets `scrollZoom: false`.

