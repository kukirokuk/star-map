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
| Animated central sun | Stylized procedural sun with shader-driven plasma and animated flares. | `src/BurningSun.jsx`, `src/App.jsx` |
| Bloom postprocessing | Lazy-loaded bloom pass for glow enhancement and scene depth perception. | `src/SceneBloom.jsx`, `src/App.jsx` |

## 2. Rendering quality and visual controls

| Feature | Description | Source |
| --- | --- | --- |
| Distance color mode | Distance-ranked color ramp from white/blue-ish near stars to warm/far red tones. | `src/starColor.js`, `src/ControlPanel.jsx`, `src/App.jsx` |
| Spectral color mode | B-V based spectral classes (O/B → M) mapped to physically inspired color bands. | `src/starColor.js`, `src/ControlPanel.jsx`, `src/App.jsx` |
| Star brightness control | Global star intensity slider affects fragment color output. | `src/StarField.jsx`, `src/ControlPanel.jsx` |
| Shimmer intensity control | Controls twinkle amount; left edge supports effectively static stars (no shimmer). | `src/StarField.jsx`, `src/ControlPanel.jsx` |
| Constellation opacity control | Changes visibility intensity of asterism line overlays. | `src/StarField.jsx`, `src/ControlPanel.jsx` |
| Sun size control | Scales center sun from compact to enlarged presentation. | `src/BurningSun.jsx`, `src/ControlPanel.jsx` |
| Sun glow control | Controls light/emissive intensity and flare opacity of the sun. | `src/BurningSun.jsx`, `src/ControlPanel.jsx` |
| Background color control | Live color picker for scene/background; applies to canvas and page root. | `src/ControlPanel.jsx`, `src/App.jsx` |
| Theme presets | Classic, Cinematic, and Deep presets for cohesive appearance sets. | `src/constants.js`, `src/ControlPanel.jsx`, `src/App.jsx` |

## 3. Camera and interaction model

| Feature | Description | Source |
| --- | --- | --- |
| Orbit controls | Mouse/touch orbit with damping, keyboard shortcuts, and constrained zoom range. | `src/CameraController.jsx` |
| Interaction-aware hover gating | Hover processing is disabled while camera is actively manipulated. | `src/App.jsx`, `src/StarField.jsx` |
| Click-after-drag suppression | Prevents accidental star selection immediately after drag end. | `src/App.jsx`, `src/StarField.jsx` |
| Pointer miss clear | Clicking empty space clears active star/constellation focus. | `src/App.jsx` |
| Camera pose capture | Continuously tracks camera position/target in a ref for sharing and restoration without re-rendering React state. | `src/CameraController.jsx`, `src/App.jsx` |
| Camera pose restore | Shared presets and off-screen constellation indicator can restore/slew camera position and target. | `src/App.jsx`, `src/CameraController.jsx` |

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
| Distance range filter | Logarithmic max-distance slider controls visible/interactable stars. | `src/ControlPanel.jsx`, `src/StarField.jsx`, `src/App.jsx` |
| Reversible distance slider | Direction toggle (Near→Far or Far→Near) for user preference. | `src/ControlPanel.jsx`, `src/App.jsx` |
| Milestone presets | One-click distance milestones (Alpha Centauri, Vega, Pleiades, etc.). | `src/constants.js`, `src/ControlPanel.jsx` |
| Visible-from-Earth filter | Restricts stars to approximately naked-eye range (`mag <= 6`). | `src/ControlPanel.jsx`, `src/StarField.jsx`, `src/App.jsx` |
| Observer sky filter | Shows stars above local horizon based on geolocation + Local Sidereal Time. | `src/utils.js`, `src/StarField.jsx`, `src/App.jsx` |
| Temperature filter (spectral mode) | Min/max Kelvin filtering from derived star temperature estimates. | `src/ControlPanel.jsx`, `src/StarField.jsx`, `src/useStarData.js` |
| Time offset filter | ±50,000-year slider updates star positions via proper motion. | `src/ControlPanel.jsx`, `src/StarField.jsx`, `src/App.jsx` |

## 6. Constellations and sky-structure features

| Feature | Description | Source |
| --- | --- | --- |
| Generated asterism model | Heuristic bright-star linkage builds constellation-like overlays from catalog geometry. | `src/constellations.js` |
| Asterism overlay toggle | User can show/hide generated connection lines. | `src/ControlPanel.jsx`, `src/StarField.jsx` |
| Click-select generated constellation | Clicking line segments selects grouped constellation entry. | `src/StarField.jsx`, `src/App.jsx` |
| Selected-constellation highlight | Active constellation lines are emphasized with dedicated material pass. | `src/StarField.jsx` |
| Selected-constellation labels | Highlight mode displays names for stars inside selected constellation. | `src/StarField.jsx` |
| IAU 88-constellation directory | Full official metadata list (name, abbr, hemisphere, family, zodiac, season) and 3D stick-figure geometry. | `src/iauConstellations.js`, `src/iauConstellationLines.js`, `src/ControlPanel.jsx` |
| IAU 3D lines & zodiac highlight | Dynamic 3D line segments snapped to catalog stars that morph with depth and proper motion, plus 13-zodiac highlight mode. | `src/iauConstellationLines.js`, `src/StarField.jsx`, `src/App.jsx` |
| IAU filter controls | Filter official list by hemisphere, family, and zodiac-only mode. | `src/ControlPanel.jsx`, `src/App.jsx` |
| IAU constellation tooltip & edge arrow | Dedicated overlay for official constellation facts (`IauConstellationTooltip`) and off-screen directional indicator (`ConstellationEdgeArrow`). | `src/Tooltips.jsx`, `src/App.jsx` |
| Asterism vs IAU clarification | UI copy explicitly states generated links are visual aids, not boundary definitions. | `src/ControlPanel.jsx` |

## 7. Search, discovery, and guidance

| Feature | Description | Source |
| --- | --- | --- |
| Global search box | Searches stars, generated constellations, and IAU constellations from one field. | `src/ControlPanel.jsx`, `src/App.jsx` |
| Search result typing | Distinguishes result types in UI (Star / Constellation / IAU constellation). | `src/ControlPanel.jsx`, `src/App.jsx` |
| Highlights in range | Curated notable stars list limited by current filters. | `src/ControlPanel.jsx`, `src/App.jsx` |
| Quick-start guidance copy | In-panel onboarding text explains first interactions and controls. | `src/ControlPanel.jsx` |
| Live status chips | Shows `% space`, current light-year range, and visible star count. | `src/ControlPanel.jsx` |

## 8. Tooltip and educational overlays

| Feature | Description | Source |
| --- | --- | --- |
| Star infographic tooltip | Multi-section card with key stats, meters, and contextual tags. | `src/StarTooltip.jsx` |
| Star physical estimates | Computes temperature, absolute magnitude, and rough radius-vs-sun estimate. | `src/StarTooltip.jsx` |
| Travel-time estimates | Displays light-speed and spacecraft-speed travel estimates to selected star. | `src/StarTooltip.jsx` |
| Size comparison visual | Sun-vs-selected-star comparative visual orb module. | `src/StarTooltip.jsx`, `src/index.css` |
| Constellation summary tooltip | Shows stars linked and distance span for selected generated constellation. | `src/Tooltips.jsx` |
| In-app wiki preview | Fetches Wikipedia summary API, validates domains, and shows text/image inside app panel. | `src/Tooltips.jsx`, `src/utils.js`, `src/App.jsx` |
| External article handoff | Wiki preview supports opening full article in new tab. | `src/Tooltips.jsx`, `src/App.jsx` |

## 9. Persistence, sharing, and session continuity

| Feature | Description | Source |
| --- | --- | --- |
| Appearance persistence | Stores sanitized visual settings in localStorage (`star-map-appearance-v1`). | `src/App.jsx`, `src/utils.js` |
| Favorites persistence | Stores saved stars/constellations in localStorage. | `src/App.jsx` |
| Observation log persistence | Stores recent activity log for streak/visit tracking. | `src/App.jsx` |
| Shareable preset URLs | Encodes target + filters + appearance + camera in URL-safe base64 payload. | `src/utils.js`, `src/App.jsx` |
| Shared preset import | Reads `?preset=` payload at load and restores included state and target selection. | `src/utils.js`, `src/App.jsx` |
| Clipboard/share fallback | Uses Web Share API when available, clipboard fallback otherwise. | `src/App.jsx` |

## 10. Collection, gamification, and engagement

| Feature | Description | Source |
| --- | --- | --- |
| Save/unsave stars | Tooltip action toggles star favorites. | `src/StarTooltip.jsx`, `src/App.jsx` |
| Save/unsave constellations | Tooltip action toggles constellation favorites. | `src/Tooltips.jsx`, `src/App.jsx` |
| Observation event log | Records viewed stars/constellations with dedupe window. | `src/App.jsx` |
| Day streak metric | Computes consecutive-day exploration streak from log entries. | `src/App.jsx`, `src/ControlPanel.jsx` |
| Favorites quick-access list | Saved items appear in panel and can be re-selected instantly. | `src/ControlPanel.jsx`, `src/App.jsx` |

## 11. Reliability and fallback behaviors

| Feature | Description | Source |
| --- | --- | --- |
| WebGL capability detection | Detects WebGL availability and provides reasoned fallback UI. | `src/utils.js`, `src/Tooltips.jsx`, `src/App.jsx` |
| Forced no-WebGL mode | Supports `?no-webgl` query flag for debugging fallback path. | `src/utils.js` |
| Runtime WebGL error handling | Captures window error/unhandled rejection events mentioning WebGL. | `src/App.jsx` |
| Geolocation fallback behavior | Falls back to equator observer when location fails/unavailable. | `src/App.jsx` |
| Lazy bloom loading | Postprocessing module loaded lazily to keep initial render path lighter. | `src/SceneBloom.jsx`, `src/App.jsx` |

## 12. Data and science pipeline features

| Feature | Description | Source |
| --- | --- | --- |
| Binary catalog parser | Parses `stars.bin` (44-byte stride) into typed arrays. | `src/useStarData.js` |
| Derived percentile ranks | Computes `distRanks` for stable distance color distribution. | `src/useStarData.js` |
| Derived temperature array | Precomputes `tempKs` from B-V values for filtering and display. | `src/useStarData.js` |
| Named star mapping | Merges HIP IDs with `stars-names.json` labels. | `src/useStarData.js` |
| Catalog metrics | Exposes max distance and distance percentiles for scaling logic. | `src/useStarData.js` |

## 13. Advanced Astrophysical & Interactive Features (`feat/review-and-new-features`)

| Feature | Description | Source |
| --- | --- | --- |
| Morph-Aware Ray-Cone Star Picker | Fast CPU ray-cone star picker in local group space using precomputed `spaceRadii` and `hrPositions` so hover/click works accurately across Sphere Mode, 3D Space Mode, H–R Diagram Mode, and ±50k yr Time Travel. | `src/StarField.jsx` |
| True 3D Fly-To / Star-Hopping Perspective | Warp the camera to orbit any star (`anchorStar`) in 3D space, view the sky from its perspective, render a beacon ring + star-to-star travel connector, and compute true 3D star-to-star distances (`computeStarPairDistancePc`). | `src/StarField.jsx`, `src/StarTooltip.jsx`, `src/utils.js`, `src/App.jsx` |
| Exoplanet Host Overlay & Habitable Zone Catalog | Cross-matches 19 confirmed exoplanet host systems by Hipparcos ID (`src/exoplanets.js`), rendering 3D orbital rings/labels (`#34d399` emerald for Habitable Zone hosts) and planet chips in `StarTooltip`. | `src/exoplanets.js`, `src/StarField.jsx`, `src/StarTooltip.jsx`, `src/ControlPanel.jsx` |
| Hertzsprung–Russell (H–R) Diagram Morph Mode | 3rd vertex-shader morph target (`aHrPos` / `uHrMorph`) smoothly animating all 83,479 stars into a 3D scatter plot of Color Index / Temperature vs. Absolute Magnitude / Luminosity with 3D astrophysical region labels (`Main Sequence`, `Supergiants`, `Red Giants`, `White Dwarfs`). | `src/utils.js`, `src/StarField.jsx`, `src/ControlPanel.jsx`, `src/App.jsx` |
| Night-Vision Theme & AR Gyro Compass Mode | Astronomy red-light theme preset (`nightvision`) preserving dark adaptation outdoors, plus `DeviceOrientationEvent` gyroscope compass steering the observer zenith in real time. | `src/constants.js`, `src/index.css`, `src/ControlPanel.jsx`, `src/App.jsx` |
| Cinematic Postcard PNG Snapshot Export | One-click `📸 Postcard` capture (`capturePostcardPng`) compositing the live WebGL canvas (`preserveDrawingBuffer: true`) with an astronomical metadata footer bar. | `src/utils.js`, `src/App.jsx`, `src/ControlPanel.jsx`, `src/StarTooltip.jsx`, `src/Tooltips.jsx` |
| Multi-Culture Sky Maps | Switch between IAU Western (88) and 6 historical traditions (Chinese 28 Mansions, Arabic Bedouin Sky, Norse Edda, Ancient Egyptian Dendera, Polynesian & Māori Wayfinding, Indian Vedic Nakshatras) mapped to verified Hipparcos IDs so every culture follows 3D Space, Time Travel, and H–R morphs. | `src/skyCultures.js`, `src/StarField.jsx`, `src/Tooltips.jsx`, `src/ControlPanel.jsx`, `src/App.jsx` |
| Procedural Milky Way & 3D Solar Plasma | J2000 equatorial-to-galactic 3D fBM sky dome with Great Rift dust lanes, Galactic Bulge, night-vision crimson conversion, and H–R fade-out, paired with seamless 3D object-space fBM solar granulation and physical limb darkening. | `src/MilkyWayBackdrop.jsx`, `src/BurningSun.jsx`, `src/constants.js`, `src/utils.js` |
| Filmic Color Grading & Tone Mapping | Per-theme `COLOR_GRADE_PROFILES` driving `Bloom`, `BrightnessContrast`, `HueSaturation`, `Vignette`, and selectable `ACES_FILMIC` / `AGX` / `REINHARD2` tone mapping (`multisampling={0}`). | `src/SceneBloom.jsx`, `src/constants.js`, `src/ControlPanel.jsx`, `src/App.jsx` |
| Volumetric Solar Corona & Deep-Sky Nebulae | Camera-facing volumetric radial solar corona shader + 160-particle solar wind ejecta, plus 8 procedural deep-sky nebulae & galaxies (M42, NGC 3372, M8, M16, M1, NGC 7293, M45, M31) searchable and jumpable in 2D/3D space. | `src/BurningSun.jsx`, `src/deepSkyCatalog.js`, `src/DeepSkyNebulae.jsx`, `src/ControlPanel.jsx`, `src/App.jsx` |
| Warp-Speed Streaks & Meteor Shower Radiants | Analytic radial warp-streak bursts during Fly-To / Return-to-Sun and fast Time Travel scrubbing, plus 6 major annual meteor shower radiants (Perseids, Geminids, Leonids, Orionids, Quadrantids, Eta Aquariids) with pulsing reticle labels. | `src/meteorCatalog.js`, `src/CelestialParticles.jsx`, `src/ControlPanel.jsx`, `src/App.jsx` |

---

## Intentionally Skipped Terrestrial PBR Effects

Because Stellar Atlas is an emissive deep-space scene (~99% empty depth buffer, additive points/lines), the following terrestrial PBR passes were intentionally excluded to avoid wasting GPU budget with minimal visual benefit:
- Ambient Occlusion (SSAO / N8AO)
- Soft Shadow Maps
- Planar Reflections
- PBR Surface Roughness
- Subsurface Scattering (SSS)

---

## Notes

1. The generated overlay (`buildConstellationModel`) is heuristic bright-star linkage, while `src/iauConstellationLines.js` provides 88 official IAU constellation stick-figure segments snapped to catalog stars.
2. Both generated asterisms and official IAU constellation lines dynamically follow star positions across 2D-to-3D depth morphing and proper-motion time travel.

