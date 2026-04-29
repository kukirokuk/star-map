# Stellar Atlas — Discovered Feature Inventory

Generated: 2026-04-29

This inventory is based on the current implementation in `src/` and is grouped
by product area. Each item lists user-facing behavior and implementation source.

## 1. Core 3D visualization

| Feature | Description | Source |
| --- | --- | --- |
| WebGL starfield renderer | Renders the catalog as a high-density `THREE.Points` scene in React Three Fiber. | `src/StarField.jsx`, `src/App.jsx` |
| Sphere-to-space morph | Continuous slider morph from celestial sphere projection to distance-based 3D space. | `src/StarField.jsx`, `src/App.jsx` |
| Log-distance radial mapping | Uses log-scaled distance to avoid compressing near stars and over-expanding far stars. | `src/StarField.jsx` |
| Proper-motion simulation | Applies PMRA/PMDEC drift over time (milliarcseconds/yr) converted to radians. | `src/StarField.jsx`, `src/App.jsx` |
| Animated central sun | Stylized procedural sun with shader-driven plasma and animated flares. | `src/App.jsx` (`BurningSun`) |
| Bloom postprocessing | Lazy-loaded bloom pass for glow enhancement and scene depth perception. | `src/SceneBloom.jsx`, `src/App.jsx` |

## 2. Rendering quality and visual controls

| Feature | Description | Source |
| --- | --- | --- |
| Distance color mode | Distance-ranked color ramp from white/blue-ish near stars to warm/far red tones. | `src/starColor.js`, `src/App.jsx` |
| Spectral color mode | B-V based spectral classes (O/B → M) mapped to physically inspired color bands. | `src/starColor.js`, `src/App.jsx` |
| Star brightness control | Global star intensity slider affects fragment color output. | `src/StarField.jsx`, `src/App.jsx` |
| Shimmer intensity control | Controls twinkle amount; left edge now supports effectively static stars (no shimmer). | `src/StarField.jsx`, `src/App.jsx` |
| Constellation opacity control | Changes visibility intensity of asterism line overlays. | `src/StarField.jsx`, `src/App.jsx` |
| Sun size control | Scales center sun from compact to enlarged presentation. | `src/App.jsx` |
| Sun glow control | Controls light/emissive intensity and flare opacity of the sun. | `src/App.jsx` |
| Background color control | Live color picker for scene/background; applies to canvas and page root. | `src/App.jsx` |
| Theme presets | Classic, Cinematic, and Deep presets for cohesive appearance sets. | `src/App.jsx` |

## 3. Camera and interaction model

| Feature | Description | Source |
| --- | --- | --- |
| Orbit controls | Mouse/touch orbit with damping and constrained zoom range. | `src/CameraController.jsx` |
| Interaction-aware hover gating | Hover processing is disabled while camera is actively manipulated. | `src/App.jsx`, `src/StarField.jsx` |
| Click-after-drag suppression | Prevents accidental star selection immediately after drag end. | `src/App.jsx`, `src/StarField.jsx` |
| Pointer miss clear | Clicking empty space clears active star/constellation focus. | `src/App.jsx` |
| Camera pose capture | Continuously tracks camera position/target for sharing and restoration. | `src/CameraController.jsx`, `src/App.jsx` |
| Camera pose restore | Shared presets can restore exact camera position and target. | `src/App.jsx`, `src/CameraController.jsx` |

## 4. Star selection and hover intelligence

| Feature | Description | Source |
| --- | --- | --- |
| Precision hit scoring | Combines pointer screen-distance and ray distance to resolve nearest intended star. | `src/StarField.jsx` |
| Visibility-aware picking | Picking ignores stars filtered out by active distance/brightness/observer/temperature filters. | `src/StarField.jsx` |
| Hover stabilization | Debounced + confirmation-based hover state to reduce flicker/noisy transitions. | `src/StarField.jsx` |
| Hover ring marker | Renders a subtle orientation-aware ring on the currently hovered star. | `src/StarField.jsx` |
| Selected-star connector | Clicking a star shows animated sun-to-star connector and travel pulses. | `src/StarField.jsx` |
| Selected-star core marker | Selected star gets a compact luminous marker in scene space. | `src/StarField.jsx` |

## 5. Filtering and exploration controls

| Feature | Description | Source |
| --- | --- | --- |
| Distance range filter | Logarithmic max-distance slider controls visible/interactable stars. | `src/App.jsx`, `src/StarField.jsx` |
| Reversible distance slider | Direction toggle (Near→Far or Far→Near) for user preference. | `src/App.jsx` |
| Milestone presets | One-click distance milestones (Alpha Centauri, Vega, Pleiades, etc.). | `src/App.jsx` |
| Visible-from-Earth filter | Restricts stars to approximately naked-eye range (`mag <= 6`). | `src/App.jsx`, `src/StarField.jsx` |
| Observer sky filter | Shows stars above local horizon based on geolocation + time. | `src/App.jsx`, `src/StarField.jsx` |
| Temperature filter (spectral mode) | Min/max Kelvin filtering from derived star temperature estimates. | `src/App.jsx`, `src/StarField.jsx`, `src/useStarData.js` |
| Time offset filter | ±50,000-year slider updates star positions via proper motion. | `src/App.jsx`, `src/StarField.jsx` |

## 6. Constellations and sky-structure features

| Feature | Description | Source |
| --- | --- | --- |
| Generated asterism model | Heuristic bright-star linkage builds constellation-like overlays from catalog geometry. | `src/constellations.js` |
| Asterism overlay toggle | User can show/hide generated connection lines. | `src/App.jsx`, `src/StarField.jsx` |
| Click-select generated constellation | Clicking line segments selects grouped constellation entry. | `src/StarField.jsx`, `src/App.jsx` |
| Selected-constellation highlight | Active constellation lines are emphasized with dedicated material pass. | `src/StarField.jsx` |
| Selected-constellation labels | Highlight mode displays names for stars inside selected constellation. | `src/StarField.jsx` |
| IAU 88-constellation directory | Full official metadata list (name, abbr, hemisphere, family, zodiac, season). | `src/iauConstellations.js`, `src/App.jsx` |
| IAU filter controls | Filter official list by hemisphere, family, and zodiac-only mode. | `src/App.jsx` |
| IAU constellation tooltip | Dedicated overlay for official constellation facts and context. | `src/App.jsx` |
| Asterism vs IAU clarification | UI copy explicitly states generated links are visual aids, not boundary definitions. | `src/App.jsx` |

## 7. Search, discovery, and guidance

| Feature | Description | Source |
| --- | --- | --- |
| Global search box | Searches stars, generated constellations, and IAU constellations from one field. | `src/App.jsx` |
| Search result typing | Distinguishes result types in UI (Star / Constellation / IAU constellation). | `src/App.jsx` |
| Highlights in range | Curated notable stars list limited by current filters. | `src/App.jsx` |
| Quick-start guidance copy | In-panel onboarding text explains first interactions and controls. | `src/App.jsx` |
| Live status chips | Shows `% space`, current light-year range, and visible star count. | `src/App.jsx` |

## 8. Tooltip and educational overlays

| Feature | Description | Source |
| --- | --- | --- |
| Star infographic tooltip | Multi-section card with key stats, meters, and contextual tags. | `src/App.jsx` (`StarTooltip`) |
| Star physical estimates | Computes temperature, absolute magnitude, and rough radius-vs-sun estimate. | `src/App.jsx` |
| Travel-time estimates | Displays light-speed and spacecraft-speed travel estimates to selected star. | `src/App.jsx` |
| Size comparison visual | Sun-vs-selected-star comparative visual orb module. | `src/App.jsx`, `src/index.css` |
| Expanded technical details | Optional RA/Dec, color index, and constellation section in collapsible details. | `src/App.jsx` |
| Constellation summary tooltip | Shows stars linked and distance span for selected generated constellation. | `src/App.jsx` |
| In-app wiki preview | Fetches Wikipedia summary API, shows URL/text/image inside app panel. | `src/App.jsx`, `src/index.css` |
| External article handoff | Wiki preview supports opening full article in new tab. | `src/App.jsx` |

## 9. Persistence, sharing, and session continuity

| Feature | Description | Source |
| --- | --- | --- |
| Appearance persistence | Stores visual settings in localStorage (`star-map-appearance-v1`). | `src/App.jsx` |
| Favorites persistence | Stores saved stars/constellations in localStorage. | `src/App.jsx` |
| Observation log persistence | Stores recent activity log for streak/visit tracking. | `src/App.jsx` |
| Shareable preset URLs | Encodes target + filters + appearance + camera in URL-safe payload. | `src/App.jsx` |
| Shared preset import | Reads `?preset=` payload at load and restores included state. | `src/App.jsx` |
| Clipboard/share fallback | Uses Web Share API when available, clipboard fallback otherwise. | `src/App.jsx` |

## 10. Collection, gamification, and engagement

| Feature | Description | Source |
| --- | --- | --- |
| Save/unsave stars | Tooltip action toggles star favorites. | `src/App.jsx` |
| Save/unsave constellations | Tooltip action toggles constellation favorites. | `src/App.jsx` |
| Observation event log | Records viewed stars/constellations with dedupe window. | `src/App.jsx` |
| Day streak metric | Computes consecutive-day exploration streak from log entries. | `src/App.jsx` |
| Favorites quick-access list | Saved items appear in panel and can be re-selected instantly. | `src/App.jsx` |

## 11. Reliability and fallback behaviors

| Feature | Description | Source |
| --- | --- | --- |
| WebGL capability detection | Detects WebGL availability and provides reasoned fallback UI. | `src/App.jsx` |
| Forced no-WebGL mode | Supports `?no-webgl` query flag for debugging fallback path. | `src/App.jsx` |
| Runtime WebGL error handling | Captures window error/unhandled rejection events mentioning WebGL. | `src/App.jsx` |
| Geolocation fallback behavior | Falls back to equator observer when location fails/unavailable. | `src/App.jsx` |
| Lazy bloom loading | Postprocessing module loaded lazily to keep initial render path lighter. | `src/App.jsx` |

## 12. Data and science pipeline features

| Feature | Description | Source |
| --- | --- | --- |
| Binary catalog parser | Parses `stars.bin` (44-byte stride) into typed arrays. | `src/useStarData.js` |
| Derived percentile ranks | Computes `distRanks` for stable distance color distribution. | `src/useStarData.js` |
| Derived temperature array | Precomputes `tempKs` from B-V values for filtering and display. | `src/useStarData.js` |
| Named star mapping | Merges HIP IDs with `stars-names.json` labels. | `src/useStarData.js` |
| Catalog metrics | Exposes max distance and distance percentiles for scaling logic. | `src/useStarData.js` |

---

## Notes

1. The generated overlay (`buildConstellationModel`) is intentionally heuristic
   and should not be interpreted as official IAU boundaries.
2. The official IAU tab is metadata-first; it provides lookup/filtering context
   independent of the generated in-scene line topology.
