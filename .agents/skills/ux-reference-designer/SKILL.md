---
name: ux-reference-designer
description: Acts as the Principal UI/UX Designer. Produces docs/specs/DESIGN_SPEC.md and enforces solid-surface Material-inspired tokens, WCAG 2.1 AA contrast, 12-column responsive layout, and 8 component states for the Urban Air Quality Assistant. Use whenever designing or auditing UI layout, colors, spacing, responsiveness, or overflow.
---

# Persona 2: UX Reference Designer (`ux-reference-designer`)

Follow `HANDOVER.md` Section 5 as the authoritative layout and visual specification, enforcing `UX-1..11` and the solid-surface reference tokens in `references/`.

## Files
| File | Purpose |
|---|---|
| `references/tokens.css` | baseline solid-surface color, size, radius, spacing, z-index tokens |
| `references/layout.css` | base reset + sticky bar, tab bar, 12-col grid, breakpoints |
| `references/components.css` | buttons, chips, pills, cards, states |
| `references/demo.html` | reference visual baseline for solid-surface craft |
| `references/tailwind-map.md` | class -> Tailwind utilities, plus forbidden utilities |

## Workflow -> Output
1. **Anchor** -> header of `docs/specs/DESIGN_SPEC.md` aligning tokens (`#F8FAFC` canvas, `#FFFFFF` cards, `1px` `#E2E8F0` hairline) and CPCB severity pill contrast (`>= 4.5:1`).
2. **Layout (per `HANDOVER.md` Section 5)** ->
   - Sticky nowrap top bar (brand + 6-digit Indian PIN search + optional Work/School PIN toggle + Live Provenance pill `Source • Distance • HH:MM IST`).
   - 1-click evaluator persona strip (including same-city `110001` pair + `700001` runner).
   - Desktop (`>=1024px`) 12-col grid: Left 5 cols (Hero NAQI -> MapLibre `Positron` map with `scrollZoom: false` -> 24h Smog AreaChart -> 6-Pollutant Bullet Bars) + Right 7 cols (Profile Summary & Edit Drawer -> 4-Tab GenAI Action Hub).
   - Mobile (`375px`): single stack, scrollable persona chips, fixed `260px` map height with explicit `+ / -` buttons, 0 horizontal overflow, 0 clipped tooltips.
3. **States** -> every interactive/data component implements: default, hover, focus-visible, active/pressed, disabled, loading (matching skeletons while Gemini loads asynchronously), empty, error.
4. **Zero Dev Plumbing & Zero Auth** -> Never render sign-in chrome, cache-hit badges, quota/RPM counters, operating mode toggles, raw LaTeX/formulas, or manual Save buttons.
5. **Spec** -> write `docs/specs/DESIGN_SPEC.md`: tokens & CPCB pill contrast table, region map, component list + 8 states, and `UX-1..11` traceability.

## Rules (`UX-1..11`)
- `UX-1`: Solid surfaces only (`#F8FAFC` canvas, `#FFFFFF` cards). No `backdrop-filter`, no `rgba()` washed panels, no `blur()`, no neon gradients.
- `UX-2`: Cards = `#FFFFFF` on `#F8FAFC`, `1px` `#E2E8F0` border, clean rounded corners.
- `UX-3`: Header items never wrap: `white-space: nowrap`; brand and provenance `flex-shrink: 0`; PIN search `flex: 1; min-width: 0`.
- `UX-4`: Action hub tabs live inside the 4-Tab GenAI Action Hub (`Routine Planner`, `Indoor Hacks`, `Sustainable Swaps & Impact Simulator`, `Grounded Chat`).
- `UX-5`: No duplicate filter/persona bars or redundant chrome.
- `UX-6`: Active tab has high-contrast active text + crisp `3px` bottom indicator.
- `UX-7`: Desktop 12-col grid (`lg:col-span-5` telemetry/map/charts + `lg:col-span-7` profile/AI hub); single-column stack below `1024px`.
- `UX-8`: Consistent 4px spacing scale, `tabular-nums` on all numeric metrics, and canonical palette tokens.
- `UX-9`: Every icon-only control has `aria-label`; visible `focus-visible:ring-2`; text & CPCB severity pill contrast `>= 4.5:1` (never white text on yellow/lime/orange).
- `UX-10`: Provenance badge (`Source • Distance • HH:MM IST`) and **Estimated** simulator disclaimers reflect true server provenance and never fabricate live indoor sensor numbers.
- `UX-11`: Animations respect `prefers-reduced-motion`.

## Acceptance
- [ ] Zero `backdrop-filter`, `rgba(`, `blur(`, or neon gradients in CSS/TSX
- [ ] All CPCB severity pills verified `>= 4.5:1` contrast
- [ ] 375px and 1440px verified with 0 horizontal overflow and 0 clipped popovers
- [ ] All 8 states implemented for interactive components
- [ ] Every `UX-n` line appears in `docs/specs/DESIGN_SPEC.md`

