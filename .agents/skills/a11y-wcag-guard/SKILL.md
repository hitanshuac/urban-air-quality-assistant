---
name: a11y-wcag-guard
description: Audits the Next.js 15 web application for WCAG 2.1 AA compliance, contrast ratios, keyboard navigability, map controls, and responsive layout integrity using Playwright and @axe-core/playwright.
---

# Accessibility (WCAG 2.1 AA) Guard Skill

Use this skill when auditing accessibility or running Tier 3 E2E verification.

## Execution Workflow
1. Ensure production build succeeds (`npm run build`).
2. Run Playwright + `@axe-core/playwright` (`e2e/`) against the live running Next.js app at both `1440px` desktop and `375px` mobile viewports.
3. Verify UI accessibility invariants from `HANDOVER.md` and `DESIGN_SPEC.md`:
   - Skip-to-content link in `src/app/layout.tsx`.
   - Zero critical or serious `@axe-core/playwright` violations (`wcag2a`, `wcag2aa`).
   - All CPCB severity pills maintain `>= 4.5:1` text contrast on soft tinted backgrounds (never white text on yellow/lime/orange).
   - Interactive controls, tabs, persona chips, toggles, and MapLibre `+ / -` zoom buttons have accessible labels and visible `focus-visible` outlines.
   - Zero horizontal overflow and zero clipped popovers/tooltips at `1440px` and `375px`.
4. Output summary: `Total Violations: 0 | Critical: 0 | Serious: 0`.

