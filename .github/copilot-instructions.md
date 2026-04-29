# Stellar Atlas — Copilot Instructions

## Commands

```bash
npm run dev       # Vite dev server with HMR → http://localhost:5173
npm run build     # Production build to dist/
npm run preview   # Serve the production build
npm run lint      # ESLint (JS/JSX only, no TypeScript)
```

There is no test suite.

## Architecture

The app is a React + Three.js 3D star-field viewer with ~83k stars from the HYG v3.8 catalog.

**Data pipeline:**
- `public/stars.bin` — binary catalog: `uint32LE` count at byte 0, then `count × 44` bytes (11 × `float32LE` per star: `nx, ny, nz, dist_pc, ci, mag, pmra_mas, pmdec_mas, ra_rad, dec_rad, hip_id`)
- `public/stars-names.json` — map of HIP ID → proper name (436 entries)
- `useStarData.js` — fetches and parses both files in a single `useEffect`; builds typed arrays (`Float32Array`) for every field plus computed `distRanks` (percentile rank [0,1]) and `tempKs`. Returns a plain object with all arrays.

**Rendering:**
- `StarField.jsx` — a single `THREE.Points` object driven by a custom `ShaderMaterial` with inline GLSL (tagged `/* glsl */`). Per-star color is computed CPU-side in `starColor.js` and uploaded as an `aColor` vertex attribute. Star positions, proper-motion, and sphere↔space morphing are all handled in the vertex shader.
- `SceneBloom.jsx` — `@react-three/postprocessing` Bloom effect; lazy-loaded to avoid blocking the initial render.
- `CameraController.jsx` — wraps `OrbitControls` from `@react-three/drei`; lerps the camera target back to origin every frame.

**State and UI:**
- `App.jsx` (~2400 lines) owns all application state, renders the `<Canvas>` (R3F) alongside all HTML UI panels. State is lifted to App; props flow down to `StarField` and `CameraController`.
- `constellations.js` / `iauConstellations.js` — build and provide constellation line models from the same star data.

## Key Conventions

**Typed arrays, no per-frame allocations.** All geometry is built once using `Float32Array` and `useMemo`. Never allocate inside `useFrame`.

**Shader uniforms vs. attributes:**
- Values that change per-frame (time, morph factor, max distance) → uniforms (`uTime`, `uMorph`, `uMaxDistPc`, etc.), updated via `useEffect` or `useFrame`.
- Values that differ per star but don't change continuously (color, size, per-star proper motion) → vertex attributes (`aColor`, `aSize`, `aPmRa`, etc.), set once on geometry creation.

**GLSL is inline in `StarField.jsx`** as tagged template literals (`/* glsl */`). Keep vertex and fragment shaders in that file.

**Dual motion computation.** Proper-motion-adjusted star positions are computed in two places:
1. **GPU** (vertex shader, `uTime` uniform) — drives the rendered positions for all 83k stars.
2. **CPU** (`computeStarPosition` in `StarField.jsx`, `isAboveObserverSky` in `App.jsx`) — used for raycasting, tooltip display, and observer-sky filtering. The same `MAS_TO_RAD = 4.84813681e-9` constant is used in both; keep them in sync.

**Color modes.** `starColor.js` exports `getDistanceColorRGB(rank)` (takes percentile rank [0,1]) and `getSpectralColorRGB(ci)` (takes B-V color index). When the color mode changes, App recomputes the `aColor` attribute for all stars and calls `needsUpdate = true` on the geometry attribute.

**Distance filter uses parsecs throughout.** Slider values and `maxDistPc` state are always in parsecs. Light-year conversions (`× 3.26156`) only happen in display strings.

**URL state sharing.** The current view preset is serialized to URL-safe base64 via `encodePresetPayload` / `decodePresetPayload` in `App.jsx`.

**Vite chunking.** `vite.config.js` splits Three.js + R3F + postprocessing into a `three-stack` chunk and React into `react-vendor` to keep the main bundle small.

**JavaScript, not TypeScript.** All source files use `.js` / `.jsx`. ESLint is configured with `eslint-plugin-react-hooks` and `eslint-plugin-react-refresh`.
