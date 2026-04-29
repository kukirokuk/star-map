---
name: starmap-design
description: Use this skill to design and implement polished, branded UI/UX for Stellar Atlas. Covers scene UI hierarchy, control panel ergonomics, tooltip clarity, and educational overlays while enforcing Maeda-style reduction.
user-invocable: true
---

# Stellar Atlas Design — usage contract

Read `README.md` in this skill folder before producing any visual artifact.
Then inspect canonical source files in `src/`.

If creating throwaway visual artifacts (mockups/prototypes), build static HTML
files and clearly label them as non-production.

If working on production code, edit existing files directly and reuse current
styles/tokens. Do not redeclare color ramps or component primitives when
equivalents already exist.

If invoked without guidance, ask what to build, then act as an expert designer
and output production code or prototype artifacts as requested.

## Three canonical surfaces

1. **3D Star Canvas** (`src/StarField.jsx`, `src/App.jsx`)
2. **Control Panel** (`src/App.jsx`, `src/index.css`)
3. **Info Overlays** (`StarTooltip`, `ConstellationTooltip`, `IauConstellationTooltip`, `WikiPreview` in `src/App.jsx`)

Treat them as distinct first-class surfaces.

## Maeda — Laws of Simplicity (always apply)

### Shrink

Make interface tasks feel lighter than their complexity:

- cap first-level controls per group,
- favor toggles over nested subpanels,
- keep labels concise and action-led.

### Hide

Move tertiary complexity into secondary states:

- collapsed panel sections,
- optional details/advanced settings,
- context-triggered overlays.

### Embody

When reducing chrome, improve perceived quality through:

- clear hierarchy/contrast,
- meaningful motion tied to state,
- high-signal copy and infographics.

### The One

Simplicity is subtracting the obvious and adding the meaningful.

## Pre-ship checklist

- [ ] Primary action count did not grow without explicit need.
- [ ] No decorative filler without informational value.
- [ ] Asterism overlay language remains explicit (not mislabeled as official).
- [ ] CTA labels are imperative and user-oriented.
- [ ] Tooltip content stays readable and scannable under dense data.
- [ ] Interaction guards prevent accidental click-after-drag selections.
- [ ] Share preset behavior remains deterministic for view + filters.
- [ ] Color semantics remain consistent (distance vs spectral vs CTA emphasis).
