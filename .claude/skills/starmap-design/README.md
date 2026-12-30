# Stellar Atlas Design Skill

This skill adapts the provided `zvonk-design` contract for the **Stellar Atlas**
app in this repository.

## Purpose

Use this skill to produce:

1. Production-ready UI/UX updates for Stellar Atlas.
2. Throwaway design artifacts (mockups, static prototypes, copy experiments).
3. Consistent reduction decisions guided by Maeda's SHE model.

## Canonical surfaces (Stellar Atlas)

1. **3D Star Canvas** — primary scene and interaction space (`src/StarField.jsx`, `src/BurningSun.jsx`, `src/App.jsx`).
2. **Control Panel** — left navigation, filters, toggles, and presets (`src/ControlPanel.jsx`, `src/index.css`).
3. **Information Overlays** — star/constellation tooltips, off-screen indicator, and wiki preview (`src/StarTooltip.jsx`, `src/Tooltips.jsx`, `src/index.css`).

Treat these as separate first-class surfaces. Avoid mixing interaction density
between them.

## Source of truth

- Behavior + orchestration: `src/App.jsx`
- Side panel UI + tabs: `src/ControlPanel.jsx`
- Tooltips + overlays: `src/StarTooltip.jsx`, `src/Tooltips.jsx`
- Rendering + picking: `src/StarField.jsx`, `src/BurningSun.jsx`
- Camera interaction: `src/CameraController.jsx`
- Data parsing + derived metrics: `src/useStarData.js`
- Color systems: `src/starColor.js`
- Official IAU metadata & 3D lines: `src/iauConstellations.js`, `src/iauConstellationLines.js`
- Shared constants & astronomy/URL utilities: `src/constants.js`, `src/utils.js`
- Styling tokens/patterns: `src/index.css`

If building production code, use existing values/components. Do not duplicate
color ramps, typography, or spacing primitives unless absolutely necessary.

## Working mode

- **Production task**: edit existing source files directly.
- **Prototype task**: create static HTML artifacts outside production paths (or
  under a clearly labeled prototype path).

## Maeda SHE model in Stellar Atlas

- **Shrink**: keep primary panel actions compact; avoid expanding visible
  controls when a toggle or collapsible section can serve.
- **Hide**: place tertiary controls in collapsed/secondary regions, not in
  always-on top-level rows.
- **Embody**: where chrome is reduced, increase clarity with better copy,
  stronger hierarchy, and meaningful motion/state feedback.
- **The One**: subtract obvious controls, add meaningful guidance.

## Pre-ship checklist

- Primary actions were reduced or justified when increased.
- Asterism-vs-IAU distinction remains explicit in copy.
- CTA copy is short, imperative, and user-focused.
- Scene remains legible at default star density and at near/far distance
  extremes.
- Tooltip and panel states do not conflict (single clear active focus).
- Keyboard/hover/click behavior avoids accidental selection.
- Shared preset payload still restores expected camera + filter state.

