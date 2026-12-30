# 🌌 Stellar Atlas

An interactive 3D star sphere rendered in the browser — scientifically grounded, perceptually corrected, and cinematically tuned. Based on the HYG v3.8 catalog (~83 k stars), with real RA/Dec/distance coordinates and proper-motion data.

![Star Map](star-map-current.png)

---

## Quick Start

```bash
npm install
npm run dev
```

Then open **http://localhost:5173** in your browser.

To expose on the network (e.g. for testing on another device):

```bash
npm run dev -- --host 0.0.0.0
```

---

## Features

### 🎨 Two Color Modes
| Mode | Description |
|------|-------------|
| **📏 Distance** | Near → cyan/blue → white/yellow → deep red (far). Uses percentile rank so each color band contains an equal number of stars. |
| **🌈 Spectral** | Stars colored by B-V index: O/B (blue) → A (white) → F/G (yellow-white) → K (orange) → M (red). |

### 🧭 Two View Modes
| Mode | Description |
|------|-------------|
| **🟣 Sphere** | Classic celestial-sphere view with smooth auto-rotation and orbital camera controls. |
| **✨ Space** | True 3D star positions by distance (log-scaled radius), with animated morph transitions from Sphere mode. |

### 🎛️ Control Panel
- **Color Mode toggle** — Distance ↔ Spectral, with live color legend
- **View Mode toggle** — Sphere ↔ Space
- **⏸ / ▶ Pause button** — freezes animation (rotation + sun pulse); sliders still scrub
- **⏱ Time Slider** — ±50 000 years from J2000. Shifts star positions using real proper-motion data (µ_α, µ_δ). Barnard's Star moves ~14° over the full range.
- **📡 Distance Filter** — logarithmic slider (1 pc → 100 000 pc). Trims the star field to the selected radius. "All" resets to full catalog distance.
- **👁 Visible from Earth** — one-button filter for naked-eye stars only (visual magnitude ≤ 6.0).
- **📍 Distance Milestones** — one-click presets for Alpha Centauri, Vega, naked-eye stars, Pleiades, Orion Nebula, and Galactic Center.
- **⭐ Highlights in range** — clickable list of notable stars; selecting one highlights it and draws a Sun-to-star connector.

### 🔍 Hover Tooltips
Hover over any star to see:
- Proper name (from a 436-entry catalog of named stars) or "HIP XXXXXX"
- Distance in light-years and parsecs
- Visual and absolute magnitude
- Spectral class (derived from B-V color index)
- Estimated surface temperature (from B-V index)
- Sky position (RA/Dec) and proper motion
- Hipparcos catalog ID

### ✨ Cinematic Rendering
- Custom GLSL `ShaderMaterial` with per-star radial glow: `intensity = (1 − r)³`
- Size attenuation by camera distance
- `AdditiveBlending` — stars add light, not occlude
- Bloom postprocessing (`@react-three/postprocessing`) for glow bleed
- Symbolic animated Sun at the center as the visual orbit anchor

---

## Project Structure

```
star-map/
├── public/
│   ├── stars.bin                  # HYG v3.8 binary — 83 479 stars, 44 bytes each
│   └── stars-names.json           # 436 named stars (HIP ID → proper name)
└── src/
    ├── main.jsx                   # React entry point
    ├── App.jsx                    # Root: state orchestration, Canvas composition, HUD routing
    ├── StarField.jsx              # THREE.Points geometry, GLSL shaders, raycasting, 3D line overlays
    ├── BurningSun.jsx             # Procedural central sun: 3D fBM plasma, volumetric corona & solar wind
    ├── MilkyWayBackdrop.jsx       # J2000 galactic-aligned 3D fBM Milky Way & Great Rift dust lanes
    ├── DeepSkyNebulae.jsx         # Volumetric procedural nebulae & galaxies (M42, Carina, M31, ...)
    ├── deepSkyCatalog.js          # Pure JS J2000 deep-sky catalog & morph projection helper
    ├── CelestialParticles.jsx     # Fly-to warp streaks & live meteor shower radiant particles
    ├── meteorCatalog.js           # Pure JS annual meteor shower radiants catalog
    ├── skyCultures.js             # Cultural sky maps (IAU, Chinese, Arabic, Norse, Egyptian, Polynesian, Vedic)
    ├── exoplanets.js              # Curated confirmed exoplanet host catalog (HIP IDs)
    ├── CameraController.jsx       # OrbitControls, keyboard shortcuts, smooth camera slews
    ├── SceneBloom.jsx             # Lazy-loaded Bloom + filmic color grading & tone mapping (ACES/AgX)
    ├── ControlPanel.jsx           # 5-tab side panel (Explore, Time, Style, Saved, IAU 88)
    ├── StarTooltip.jsx            # Selected/hovered star HUD card & scale comparisons
    ├── Tooltips.jsx               # Constellation/IAU tooltips, off-screen arrow, Wiki preview, fallbacks
    ├── useStarData.js             # Binary parser, percentile ranks, proper-motion & temperature arrays
    ├── starColor.js               # Distance-rank & B–V spectral RGB color ramps
    ├── constellations.js          # Heuristic bright-star asterism builder
    ├── iauConstellations.js       # Official 88 IAU constellation metadata & zodiac list
    ├── iauConstellationLines.js   # 88 IAU constellation 3D line segments & star index snapping
    ├── constants.js               # Shared presets, milestones, and astronomical constants
    ├── utils.js                   # Sidereal horizon math, URL preset encoding, and helpers
    └── index.css                  # Application styles & glassmorphic UI theme
```

---

## Data Format (`stars.bin`)

Binary file: `uint32LE` star count at byte 0, then `count × 44` bytes.
Each star is **11 × float32LE**:

| Index | Field | Unit |
|-------|-------|------|
| 0–2 | `nx, ny, nz` | Normalised Cartesian (unit sphere) |
| 3 | `dist_pc` | Parsecs |
| 4 | `ci` | B-V color index |
| 5 | `mag` | Visual magnitude |
| 6 | `pmra_mas` | Proper motion RA (mas/yr) |
| 7 | `pmdec_mas` | Proper motion Dec (mas/yr) |
| 8 | `ra_rad` | Right Ascension (radians) |
| 9 | `dec_rad` | Declination (radians) |
| 10 | `hip_id` | Hipparcos ID (0 if absent) |

---

## Tech Stack

| Library | Version | Role |
|---------|---------|------|
| React | 19 | UI & state |
| `@react-three/fiber` | 9 | React renderer for Three.js |
| `@react-three/drei` | 10 | OrbitControls & 3D Text |
| `@react-three/postprocessing` | 3 | Bloom |
| Three.js | 0.184 | 3D engine |
| Vite | 8 | Dev server & bundler |

---

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite dev server with HMR |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Run ESLint |

---

## Performance Notes

- All geometry is built once with `Float32Array` + `useMemo` — no per-frame allocations
- Shader uniforms (`uTime`, `uMorph`, `uMaxDistPc`, etc.) are memoized and updated in `useFrame` without recreating uniform objects on React renders
- Dynamic constellation and IAU line buffers use dirty-check keys so `BufferAttribute` uploads only occur when morph, time offset, or filter inputs change
- Target: **~83 k stars at 60 fps** on a mid-range GPU

---

## Data Attribution & Licenses

- **HYG v3.8 Star Catalog** (`public/stars.bin`, `public/stars-names.json`) — Created by David Nash ([Astronexus](https://www.astronexus.com/hyg)), licensed under [Creative Commons Attribution-ShareAlike (CC BY-SA)](https://creativecommons.org/licenses/by-sa/4.0/).
- **IAU Constellation Lines** (`src/iauConstellationLines.js`) — Derived from [d3-celestial](https://github.com/ofrohn/d3-celestial) (MIT License).
- **Exoplanet Host Data** (`src/exoplanets.js`) — Curated from NASA Exoplanet Archive public records.
