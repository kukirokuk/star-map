# Stellar Atlas — Copilot Instructions

## Commands

```bash
npm run dev       # Vite dev server with HMR → http://localhost:5173
npm run build     # Production build to dist/
npm run preview   # Serve the production build
npm run lint      # ESLint (JS/JSX only, no TypeScript)
npm test          # Zero-dep Node unit tests (tests/star-map.test.js)
```

## Architecture

The app is a React + Three.js 3D star-field viewer with ~83k stars from the HYG v3.8 catalog.

**Data pipeline:**
- `public/stars.bin` — binary catalog: `uint32LE` count at byte 0, then `count × 44` bytes (11 × `float32LE` per star: `nx, ny, nz, dist_pc, ci, mag, pmra_mas, pmdec_mas, ra_rad, dec_rad, hip_id`)
- `public/stars-names.json` — map of HIP ID → proper name (436 entries)
- `useStarData.js` — fetches and parses both files in a single `useEffect`; builds typed arrays (`Float32Array`) for every field plus computed `distRanks` (percentile rank [0,1]) and `tempKs`. Returns a plain object with all arrays.

**Rendering:**
- `StarField.jsx` — a single `THREE.Points` object driven by a custom `ShaderMaterial` with inline GLSL (tagged `/* glsl */`), plus dynamic constellation line overlays and billboard labels. Per-star color is computed CPU-side in `starColor.js` and uploaded as an `aColor` vertex attribute. Star positions, proper-motion, and sphere↔space morphing are all handled in the vertex shader.
- `BurningSun.jsx` — procedural animated central sun with seamless 3D object-space fBM plasma core, limb darkening, volumetric radial corona billboard, flares, and 160-particle solar wind ejecta.
- `MilkyWayBackdrop.jsx` — enclosing J2000 equatorial-to-galactic 3D fBM Milky Way sky dome with Great Rift dust lanes, Galactic Bulge, night-vision crimson conversion, and H–R fade-out.
- `DeepSkyNebulae.jsx` & `deepSkyCatalog.js` — 8 volumetric procedural deep-sky nebulae/galaxies (M42, NGC 3372, M8, M16, M1, NGC 7293, M45, M31) following Sphere↔Space morph.
- `CelestialParticles.jsx` & `meteorCatalog.js` — analytic radial warp streaks triggered by Fly-To / rapid Time Travel plus 6 annual meteor shower radiants with great-circle streaks.
- `SceneBloom.jsx` — `@react-three/postprocessing` Bloom + per-theme filmic color grading (`BrightnessContrast`, `HueSaturation`, `Vignette`, `ToneMapping` with ACES Filmic / AgX / Reinhard 2, `multisampling={0}`); lazy-loaded to avoid blocking the initial render.
- `CameraController.jsx` — wraps `OrbitControls` from `@react-three/drei`; handles keyboard shortcuts, smooth slews, and lerps the camera target back to origin.

**State and UI:**
- `App.jsx` (~1,330 lines) owns application state, renders the `<Canvas>` (`StarScene`) alongside HTML UI overlays (`ControlPanel`, `StarTooltip`, `Tooltips`). State is lifted to `App`; props flow down to `StarField`, `CameraController`, and UI panels.
- `ControlPanel.jsx` — 5-tab side panel (`Explore`, `Time`, `Style`, `Saved`, `IAU 88`) with search, filters, presets, and favorites.
- `StarTooltip.jsx` & `Tooltips.jsx` — floating HUD cards (`StarTooltip`, `ConstellationTooltip`, `IauConstellationTooltip`, `ConstellationEdgeArrow`, `WikiPreview`, `LoadingScreen`, `WebGLFallback`).
- `constellations.js` / `iauConstellations.js` / `iauConstellationLines.js` / `skyCultures.js` — heuristic asterism builder, official 88 IAU constellations, and 6 historical Sky Cultures (Chinese, Arabic, Norse, Egyptian, Polynesian/Māori, Vedic) snapped to Hipparcos catalog stars.
- `exoplanets.js` — curated catalog of confirmed exoplanet host systems indexed by HIP ID.
- `utils.js` & `constants.js` — shared constants (`MAS_TO_RAD`, `THEME_PRESETS`, `DISTANCE_PRESETS`, etc.), observer-sky astronomy math (`getObserverDirection`, `isAboveObserverSky`), URL preset encoding/decoding, and Wikipedia URL formatting.

## Key Conventions

**Typed arrays, no per-frame allocations.** All geometry is built once using `Float32Array` and `useMemo`. Never allocate inside `useFrame`, and dirty-check dynamic line `BufferAttribute` updates so they only run when morph/time/filter inputs change.

**Shader uniforms vs. attributes:**
- Values that change per-frame (time, morph factor, max distance) → memoized `shaderUniforms` (`uTime`, `uMorph`, `uMaxDistPc`, etc.), updated inside `useFrame`.
- Values that differ per star but don't change continuously (color, size, per-star proper motion) → vertex attributes (`aColor`, `aSize`, `aPmRa`, etc.), set once on geometry creation.

**GLSL is inline in `StarField.jsx` and `BurningSun.jsx`** as tagged template literals (`/* glsl */`).

**Dual motion computation.** Proper-motion-adjusted star positions are computed in two places:
1. **GPU** (vertex shader, `uTime` uniform) — drives the rendered positions for all 83k stars.
2. **CPU** (`computeStarPosition` in `StarField.jsx`, `isAboveObserverSky` / `isCoordinatesAboveObserverSky` in `utils.js`) — used for raycasting, tooltip display, and observer-sky filtering. The same `MAS_TO_RAD = 4.84813681e-9` constant is used in both; keep them in sync.

**Color modes.** `starColor.js` exports `getDistanceColorRGB(rank)` (takes percentile rank [0,1]) and `getSpectralColorRGB(ci)` (takes B-V color index). When the color mode changes, `StarField` recomputes the `aColor` attribute for all stars and calls `needsUpdate = true` on the geometry attribute.

**Distance filter uses parsecs throughout.** Slider values and `maxDistPc` state are always in parsecs. Light-year conversions (`× 3.26156`) only happen in display strings.

**URL state sharing.** The current view preset is serialized to URL-safe base64 via `encodePresetPayload` / `decodePresetPayload` in `utils.js`.

**Vite chunking.** `vite.config.js` splits Three.js + R3F + postprocessing into a `three-stack` chunk and React into `react-vendor` to keep the main bundle small.

**JavaScript, not TypeScript.** All source files use `.js` / `.jsx`. ESLint is configured with `eslint-plugin-react-hooks` and `eslint-plugin-react-refresh`.
