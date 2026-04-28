import {
  useState,
  useCallback,
  useMemo,
  useRef,
  useEffect,
  memo,
  lazy,
  Suspense,
} from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useStarData } from './useStarData';
import { StarField } from './StarField';
import { CameraController } from './CameraController';
import { getStarColorRGB, rgbToCss } from './starColor';
import { buildConstellationModel } from './constellations';

const SceneBloom = lazy(() => import('./SceneBloom'));

function getWebGLSupport() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { supported: true, reason: '' };
  }

  const params = new URLSearchParams(window.location.search);
  if (params.has('no-webgl')) {
    return {
      supported: false,
      reason: 'Disabled via ?no-webgl query parameter.',
    };
  }

  try {
    const canvas = document.createElement('canvas');
    const contextAttrs = {
      antialias: false,
      alpha: false,
      powerPreference: 'default',
      failIfMajorPerformanceCaveat: false,
    };
    const gl2 = canvas.getContext('webgl2', contextAttrs);
    const gl = gl2 || canvas.getContext('webgl', contextAttrs);
    if (!gl) {
      return {
        supported: false,
        reason: 'WebGL context creation failed in this browser environment.',
      };
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, reason: '' };
  } catch (error) {
    return {
      supported: false,
      reason: error instanceof Error ? error.message : 'Unknown WebGL error.',
    };
  }
}

const DISTANCE_MILESTONES = [
  {
    id: 'alpha-centauri',
    label: 'Alpha Centauri',
    subtitle: '4.4 ly',
    pc: 1.35,
    hint: 'Closest famous multi-star system',
  },
  {
    id: 'vega',
    label: 'Vega (Contact)',
    subtitle: '25 ly',
    pc: 7.68,
    hint: 'Popular in science fiction',
  },
  {
    id: 'naked-eye',
    label: 'Naked-eye stars',
    subtitle: '82 ly',
    pc: 25,
    hint: 'Most bright constellation stars',
  },
  {
    id: 'pleiades',
    label: 'Pleiades',
    subtitle: '444 ly',
    pc: 136.2,
    hint: 'Seven Sisters open cluster',
  },
  {
    id: 'orion-nebula',
    label: 'Orion Nebula',
    subtitle: '1,267 ly',
    pc: 389,
    hint: 'Nearest massive star nursery',
  },
  {
    id: 'galactic-center',
    label: 'Galactic Center',
    subtitle: '26,000 ly',
    pc: 8000,
    hint: 'Sagittarius A* region',
  },
];

const PRIORITY_STAR_NAMES = [
  'sirius',
  'vega',
  'betelgeuse',
  'rigel',
  'polaris',
  'aldebaran',
  'antares',
  'procyon',
  'altair',
  'deneb',
  'capella',
  'arcturus',
  'spica',
  'fomalhaut',
  'canopus',
  'alpha centauri',
  'proxima',
];

const MAS_TO_RAD = 4.84813681e-9;

function getJulianDate(date) {
  return date.getTime() / 86400000 + 2440587.5;
}

function getObserverDirection(latitudeDeg, longitudeDeg, date) {
  const latRad = (latitudeDeg * Math.PI) / 180;
  const jd = getJulianDate(date);
  const t = (jd - 2451545.0) / 36525.0;
  const gmstDeg = (
    280.46061837
    + 360.98564736629 * (jd - 2451545.0)
    + 0.000387933 * t * t
    - (t * t * t) / 38710000
  );
  const lstRad = (((gmstDeg + longitudeDeg) % 360 + 360) % 360) * (Math.PI / 180);
  return [
    Math.cos(latRad) * Math.cos(lstRad),
    Math.cos(latRad) * Math.sin(lstRad),
    Math.sin(latRad),
  ];
}

function isAboveObserverSky(star, timeOffset, observerDirection) {
  const ra = star.ra + star.pmra * timeOffset * MAS_TO_RAD;
  const dec = Math.max(
    -Math.PI / 2,
    Math.min(Math.PI / 2, star.dec + star.pmdec * timeOffset * MAS_TO_RAD)
  );
  const x = Math.cos(dec) * Math.cos(ra);
  const y = Math.cos(dec) * Math.sin(ra);
  const z = Math.sin(dec);
  return x * observerDirection[0] + y * observerDirection[1] + z * observerDirection[2] >= 0;
}

// ─── Spectral class from B-V ─────────────────────────────────────────────────
function spectralClass(ci) {
  if (ci < -0.1) return 'O/B';
  if (ci < 0.2)  return 'A';
  if (ci < 0.5)  return 'F';
  if (ci < 0.8)  return 'G';
  if (ci < 1.2)  return 'K';
  return 'M';
}

function estimateTemperatureK(ci) {
  if (!Number.isFinite(ci)) return null;
  const t1 = 0.92 * ci + 1.7;
  const t2 = 0.92 * ci + 0.62;
  if (t1 <= 0 || t2 <= 0) return null;
  return 4600 * ((1 / t1) + (1 / t2));
}

function estimateRadiusRelativeToSun(star) {
  const temp = estimateTemperatureK(star.ci);
  if (!temp || !Number.isFinite(temp)) return null;
  const absMag = star.mag - 5 * (Math.log10(Math.max(star.dist, 0.001)) - 1);
  const luminosity = Math.pow(10, (4.83 - absMag) / 2.5);
  if (!Number.isFinite(luminosity) || luminosity <= 0) return null;
  const tempRatio = temp / 5772;
  if (!Number.isFinite(tempRatio) || tempRatio <= 0) return null;
  const radius = Math.sqrt(luminosity) / (tempRatio * tempRatio);
  return Number.isFinite(radius) && radius > 0 ? radius : null;
}

function travelYearsAtSpeed(distanceLy, kmPerSec) {
  const speedOfLightKmSec = 299792.458;
  if (!Number.isFinite(distanceLy) || distanceLy <= 0) return null;
  if (!Number.isFinite(kmPerSec) || kmPerSec <= 0) return null;
  return distanceLy * (speedOfLightKmSec / kmPerSec);
}

function formatRa(raRad) {
  const hours = (((raRad * 12) / Math.PI) % 24 + 24) % 24;
  const h = Math.floor(hours);
  const mFloat = (hours - h) * 60;
  const m = Math.floor(mFloat);
  const s = Math.floor((mFloat - m) * 60);
  return `${h.toString().padStart(2, '0')}h ${m
    .toString()
    .padStart(2, '0')}m ${s.toString().padStart(2, '0')}s`;
}

function formatDec(decRad) {
  const deg = (decRad * 180) / Math.PI;
  const sign = deg < 0 ? '-' : '+';
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = Math.floor((mFloat - m) * 60);
  return `${sign}${d.toString().padStart(2, '0')}° ${m
    .toString()
    .padStart(2, '0')}′ ${s.toString().padStart(2, '0')}″`;
}

function visibilityHint(mag) {
  if (mag <= 1.5) return 'Very bright to naked eye';
  if (mag <= 3.0) return 'Bright naked-eye star';
  if (mag <= 6.0) return 'Naked-eye in dark sky';
  return 'Binocular/telescope target';
}

// ─── Tooltip ─────────────────────────────────────────────────────────────────
function StarTooltip({
  star,
  accentColor,
  constellation,
  onHighlightConstellation,
  onClearFocus,
}) {
  if (!star) return null;
  const tooltipName = star.name?.trim() || 'Unnamed star';
  const distanceLy = star.dist * 3.26156;
  const ly = distanceLy.toFixed(1);
  const spec = spectralClass(star.ci);
  const temp = estimateTemperatureK(star.ci);
  const absMag = star.mag - 5 * (Math.log10(Math.max(star.dist, 0.001)) - 1);
  const pmTotal = Math.hypot(star.pmra, star.pmdec);
  const approxRadiusRsun = estimateRadiusRelativeToSun(star);
  const earthTechYears = travelYearsAtSpeed(distanceLy, 17);
  const parkerYears = travelYearsAtSpeed(distanceLy, 176);
  const lightSpeedYears = distanceLy;
  const scaleRatio = Math.max(0.2, Math.min(3.6, Math.pow(approxRadiusRsun ?? 1, 0.35)));

  return (
    <div
      className="star-tooltip"
      style={accentColor ? { '--tooltip-accent': accentColor } : undefined}
    >
      <div className="tooltip-header">
        <div className="tooltip-name-row">
          <div className="tooltip-name">{tooltipName}</div>
          <div className="tooltip-header-actions">
            {star.hip > 0 && <div className="tooltip-id">HIP {star.hip}</div>}
            {onClearFocus && (
              <button className="tooltip-action-btn" onClick={onClearFocus}>
                Clear
              </button>
            )}
          </div>
        </div>
        <div className="tooltip-pill-row">
          <span className={`tooltip-pill tooltip-pill-spectral spec-${spec}`}>
            {spec} class
          </span>
          <span className="tooltip-pill">{visibilityHint(star.mag)}</span>
        </div>
      </div>

      <div className="tooltip-stats-grid">
        <div className="tooltip-stat-card">
          <span>Distance</span>
          <strong>{ly} ly</strong>
          <small>{star.dist.toFixed(1)} pc</small>
        </div>
        <div className="tooltip-stat-card">
          <span>Brightness</span>
          <strong>m {star.mag.toFixed(2)}</strong>
          <small>M {absMag.toFixed(2)}</small>
        </div>
        {temp && (
          <div className="tooltip-stat-card">
            <span>Estimated temp</span>
            <strong>{Math.round(temp).toLocaleString()} K</strong>
            <small>Surface estimate</small>
          </div>
        )}
        <div className="tooltip-stat-card">
          <span>Proper motion</span>
          <strong>{pmTotal.toFixed(1)} mas/yr</strong>
          <small>Across the sky</small>
        </div>
      </div>

      <div className="tooltip-section-title">Travel estimate</div>
      <div className="tooltip-row">
        <span>At light speed</span>
        <span>
          {lightSpeedYears.toFixed(1)} years
        </span>
      </div>
      {parkerYears && (
        <div className="tooltip-row">
          <span>At fastest probe speed</span>
          <span>{Math.round(parkerYears).toLocaleString()} years</span>
        </div>
      )}
      {earthTechYears && (
        <div className="tooltip-row">
          <span>At typical Earth craft speed</span>
          <span>{Math.round(earthTechYears).toLocaleString()} years</span>
        </div>
      )}

      <details className="tooltip-details">
        <summary>More details</summary>
        <div className="tooltip-row">
          <span>RA / Dec</span>
          <span>
            {formatRa(star.ra)} / {formatDec(star.dec)}
          </span>
        </div>
        <div className="tooltip-row">
          <span>Color index</span>
          <span>B-V {star.ci.toFixed(2)}</span>
        </div>
        {constellation && (
          <div className="tooltip-row">
            <span>Constellation</span>
            <span>{constellation.label}</span>
          </div>
        )}
      </details>

      {constellation && onHighlightConstellation && (
        <button
          className="tooltip-primary-btn"
          onClick={() => onHighlightConstellation(constellation.id)}
        >
          Highlight all stars in {constellation.label}
        </button>
      )}

      {approxRadiusRsun && (
        <div className="size-compare">
          <div className="size-compare-label">
            Radius estimate vs Sun: {approxRadiusRsun.toFixed(2)}x
          </div>
          <div className="size-compare-orbs">
            <div className="size-orb sun">Sun</div>
            <div
              className="size-orb star"
              style={{
                transform: `scale(${scaleRatio})`,
                background: accentColor || '#ffd27a',
              }}
            >
              Star
            </div>
          </div>
        </div>
      )}
      <div className="tooltip-footnote">
        Tip: click this star to lock the Sun connector while you explore.
      </div>
    </div>
  );
}

function ConstellationTooltip({
  constellation,
  starsInConstellation,
  onClearFocus,
}) {
  if (!constellation) return null;
  const distancesLy = starsInConstellation.map((star) => star.dist * 3.26156);
  const minDistance = distancesLy.length ? Math.min(...distancesLy) : null;
  const maxDistance = distancesLy.length ? Math.max(...distancesLy) : null;

  return (
    <div className="star-tooltip">
      <div className="tooltip-header">
        <div className="tooltip-name-row">
          <div className="tooltip-name">{constellation.label}</div>
          <div className="tooltip-header-actions">
            <div className="tooltip-id">Selected constellation</div>
            {onClearFocus && (
              <button className="tooltip-action-btn" onClick={onClearFocus}>
                Clear
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="tooltip-stats-grid">
        <div className="tooltip-stat-card">
          <span>Stars linked</span>
          <strong>{starsInConstellation.length}</strong>
          <small>In current catalog</small>
        </div>
        <div className="tooltip-stat-card">
          <span>Distance span</span>
          <strong>
            {minDistance != null ? `${Math.round(minDistance)}–${Math.round(maxDistance)} ly` : '—'}
          </strong>
          <small>Nearest to farthest</small>
        </div>
      </div>
      <div className="tooltip-row">
        <span>Tip</span>
        <span>Click any highlighted star to inspect it individually.</span>
      </div>
    </div>
  );
}

// ─── Slider fill helper ───────────────────────────────────────────────────────
function sliderStyle(val, min, max) {
  const pct = ((val - min) / (max - min)) * 100;
  return {
    background: `linear-gradient(to right, #4488ff ${pct}%, #1a2040 ${pct}%)`,
  };
}

// ─── Control Panel ────────────────────────────────────────────────────────────
function ControlPanel({
  colorMode, setColorMode,
  viewMorph, setViewMorph,
  visibleFromEarthOnly, setVisibleFromEarthOnly,
  showConstellations, setShowConstellations,
  observerSkyOnly, setObserverSkyOnly,
  observerLocationLabel,
  timeOffset, setTimeOffset,
  maxDistPc, setMaxDistPc, dataMaxDistPc,
  visibleStarCount,
  notableStars,
  selectedStarIndex,
  onSelectHighlightedStar,
  paused, setPaused,
}) {
  const timeYears = Math.round(timeOffset);
  const ly = (maxDistPc * 3.26156).toFixed(0);
  const logVal = Math.log10(maxDistPc);
  const logMin = Math.log10(1);
  const logMax = 5;
  const viewModePct = Math.round(viewMorph * 100);

  return (
    <div className="control-panel">
      <div className="panel-title">
        Stellar Atlas
        <button
          className={`pause-btn ${paused ? 'paused' : ''}`}
          onClick={() => setPaused(p => !p)}
          title={paused ? 'Resume animation' : 'Pause animation'}
        >{paused ? '▶' : '⏸'}</button>
      </div>
      <div className="panel-intro">
        Quick start: move <strong>View Mode</strong>, then click any star in the
        scene or from <strong>Highlights</strong> to focus it.
      </div>
      <div className="panel-status-row">
        <span>{viewModePct}% Space</span>
        <span>{Number(ly).toLocaleString()} ly range</span>
        <span>{visibleStarCount.toLocaleString()} stars visible</span>
      </div>

      {/* Color mode */}
      <div className="control-group" title="Switch between distance colors and spectral colors.">
        <div className="control-label">Color Mode</div>
        <div className="toggle-row">
          <button
            className={`toggle-btn ${colorMode === 'distance' ? 'active' : ''}`}
            onClick={() => setColorMode('distance')}
            title="Color stars by distance bands."
          >Distance</button>
          <button
            className={`toggle-btn ${colorMode === 'spectral' ? 'active' : ''}`}
            onClick={() => setColorMode('spectral')}
            title="Color stars by stellar class (B-V index)."
          >Spectral</button>
        </div>
      </div>

      {/* Color legend */}
      <div className="legend">
        {colorMode === 'distance' ? (
          <>
            <span style={{color:'#00EEFF'}}>■ Near</span>
            <span style={{color:'#4466FF'}}>■ Close</span>
            <span style={{color:'#FFFFFF'}}>■ Mid</span>
            <span style={{color:'#FFD400'}}>■ Far</span>
            <span style={{color:'#FF4400'}}>■ Distant</span>
            <span style={{color:'#CC0000'}}>■ Remote</span>
          </>
        ) : (
          <>
            <span style={{color:'#7388FF'}}>■ O/B</span>
            <span style={{color:'#AACCFF'}}>■ A</span>
            <span style={{color:'#FFF5CC'}}>■ F/G</span>
            <span style={{color:'#FFD400'}}>■ G</span>
            <span style={{color:'#FF7700'}}>■ K</span>
            <span style={{color:'#FF2200'}}>■ M</span>
          </>
        )}
      </div>

      {colorMode === 'distance' && (
        <div className="legend-hint">
          Colors map percentile rank — equal star counts per band
        </div>
      )}

      {/* View mode */}
      <div className="control-group" title="Sphere keeps the celestial sphere view. Space shows true 3D star distances.">
        <div className="control-label">View Mode: {viewModePct}% Space</div>
        <input
          type="range"
          className="slider"
          min={0}
          max={1}
          step={0.01}
          value={viewMorph}
          style={sliderStyle(viewMorph, 0, 1)}
          title="Morph continuously from celestial sphere to true 3D space."
          onChange={(e) => setViewMorph(Number(e.target.value))}
        />
        <div className="slider-labels view-mode-scale">
          <span>Sphere</span>
          <span>Space</span>
        </div>
        <div className="control-help">
          Slide right to reveal true star depth and stronger distance contrast.
        </div>
      </div>

      {/* Earth visibility toggle */}
      <div className="control-group" title="Show only stars typically visible to the naked eye from Earth (mag ≤ 6).">
        <div className="control-label">Visibility Filter</div>
        <div className="toggle-row">
          <button
            className={`toggle-btn ${visibleFromEarthOnly ? 'active' : ''}`}
            onClick={() => setVisibleFromEarthOnly(true)}
            title="Show stars visible to the naked eye."
          >
            Visible only
          </button>
          <button
            className={`toggle-btn ${!visibleFromEarthOnly ? 'active' : ''}`}
            onClick={() => setVisibleFromEarthOnly(false)}
            title="Show all stars in range."
          >
            All stars
          </button>
        </div>
      </div>

      <div className="control-group" title="Show subtle constellation-like links between bright stars.">
        <div className="control-label">Constellation Overlay</div>
        <div className="toggle-row">
          <button
            className={`toggle-btn ${showConstellations ? 'active' : ''}`}
            onClick={() => setShowConstellations(true)}
            title="Show subtle constellation connection lines."
          >
            Show
          </button>
          <button
            className={`toggle-btn ${!showConstellations ? 'active' : ''}`}
            onClick={() => setShowConstellations(false)}
            title="Hide constellation connection lines."
          >
            Hide
          </button>
        </div>
      </div>

      <div className="control-group" title="Show only the sky currently above the horizon for your location.">
        <div className="control-label">Observer Sky</div>
        <div className="toggle-row">
          <button
            className={`toggle-btn ${observerSkyOnly ? 'active' : ''}`}
            onClick={() => setObserverSkyOnly(true)}
            title="Use your location and current time to filter visible stars."
          >
            Enabled
          </button>
          <button
            className={`toggle-btn ${!observerSkyOnly ? 'active' : ''}`}
            onClick={() => setObserverSkyOnly(false)}
            title="Disable observer-based filtering."
          >
            Disabled
          </button>
        </div>
        <div className="control-help">{observerLocationLabel}</div>
      </div>

      {/* Time slider */}
      <div className="control-group" title="Apply proper motion forward/backward in time (J2000 reference).">
        <div className="control-label">
          Time: {timeYears >= 0 ? '+' : ''}{timeYears.toLocaleString()} yr
        </div>
        <input
          type="range"
          className="slider"
          min={-50000}
          max={50000}
          step={100}
          value={timeOffset}
          style={sliderStyle(timeOffset, -50000, 50000)}
          title="Slide to shift star positions using measured proper motion."
          onChange={e => setTimeOffset(Number(e.target.value))}
        />
        <div className="slider-labels">
          <span>−50k yr</span>
          <button className="reset-btn" title="Reset timeline to present reference." onClick={() => setTimeOffset(0)}>J2000</button>
          <span>+50k yr</span>
        </div>
      </div>

      {/* Distance filter slider */}
      <div className="control-group" title="Only stars within this radius are interactive and visible.">
        <div className="control-label">
          Max Distance: {Number(ly).toLocaleString()} ly
        </div>
        <input
          type="range"
          className="slider"
          min={logMin}
          max={logMax}
          step={0.01}
          value={logVal}
          style={sliderStyle(logVal, logMin, logMax)}
          title="Logarithmic distance filter from 1 pc to 100,000 pc."
          onChange={e => setMaxDistPc(Math.pow(10, Number(e.target.value)))}
        />
        <div className="slider-labels">
          <span>3.3 ly (1 pc)</span>
          <button className="reset-btn" title="Show the full catalog range." onClick={() => setMaxDistPc(dataMaxDistPc)}>All</button>
          <span>100k pc</span>
        </div>

        <div className="milestone-grid">
          {DISTANCE_MILESTONES.map((milestone) => {
            const selected =
              Math.abs(Math.log10(maxDistPc) - Math.log10(milestone.pc)) < 0.04;
            return (
              <button
                key={milestone.id}
                className={`milestone-btn ${selected ? 'active' : ''}`}
                onClick={() => setMaxDistPc(Math.min(milestone.pc, dataMaxDistPc))}
                title={milestone.hint}
              >
                <span>{milestone.label}</span>
                <small>{milestone.subtitle}</small>
              </button>
            );
          })}
        </div>
      </div>

      <div className="control-group" title="Popular stars currently inside the selected distance radius.">
        <div className="control-label">Highlights in range</div>
        <div className="control-help">
          Pick any star name to focus it and show the Sun connector.
        </div>
        <ul className="notable-list">
          {notableStars.map((star) => (
            <li key={`${star.hip}-${star.name}`}>
              <button
                className={`notable-btn ${selectedStarIndex === star.idx ? 'active' : ''}`}
                onClick={() => onSelectHighlightedStar(star)}
                title={`Highlight ${star.name} and draw a connector from the Sun.`}
              >
                <span>{star.name}</span>
                <span>{(star.dist * 3.26156).toFixed(0)} ly</span>
              </button>
            </li>
          ))}
          {notableStars.length === 0 && (
            <li className="notable-empty">Move distance slider higher to discover famous stars.</li>
          )}
        </ul>
      </div>
    </div>
  );
}

const MemoControlPanel = memo(ControlPanel);

// ─── Loading Screen ───────────────────────────────────────────────────────────
function LoadingScreen() {
  return (
    <div className="loading">
      <div className="loading-inner">
        <div className="loading-ring" />
        <div className="loading-text">Mapping the cosmos…</div>
      </div>
    </div>
  );
}

function WebGLFallback({ reason }) {
  return (
    <div className="webgl-fallback">
      <div className="webgl-fallback-card">
        <h2>WebGL is unavailable</h2>
        <p>
          This environment cannot create a WebGL renderer, so the 3D star map
          cannot start.
        </p>
        {reason && <p className="webgl-fallback-reason">Reason: {reason}</p>}
        <p>
          Try running outside the current sandbox or enable GPU/WebGL support
          in your browser/desktop runtime.
        </p>
      </div>
    </div>
  );
}

const sunCoreVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;

  void main() {
    vUv = uv;
    vNormalW = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const sunCoreFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalW;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.0 + vec2(19.3, 7.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv * 2.0 - 1.0;
    float radial = length(uv);
    vec2 flowUv = uv * 3.8;
    float flow = fbm(flowUv + vec2(uTime * 0.08, -uTime * 0.05));
    float cells = fbm(flowUv * 2.4 + flow * 2.2 - vec2(uTime * 0.22, uTime * 0.15));
    float plasma = clamp(0.25 + flow * 0.62 + cells * 0.48 - radial * 0.15, 0.0, 1.0);

    vec3 deep = vec3(0.90, 0.13, 0.02);
    vec3 mid = vec3(1.0, 0.42, 0.03);
    vec3 hot = vec3(1.0, 0.88, 0.38);
    vec3 color = mix(deep, mid, plasma);
    color = mix(color, hot, pow(plasma, 2.0));

    float fresnel = pow(1.0 - max(dot(normalize(vNormalW), vec3(0.0, 0.0, 1.0)), 0.0), 2.4);
    color += hot * fresnel * 0.28;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const SUN_UP = new THREE.Vector3(0, 1, 0);

function BurningSun({ paused }) {
  const coreMeshRef = useRef();
  const coreMaterialRef = useRef();
  const flameRefs = useRef([]);
  const tempDirectionRef = useRef(new THREE.Vector3());
  const tempQuaternionRef = useRef(new THREE.Quaternion());
  const flameSeeds = useMemo(() => {
    const count = 34;
    return Array.from({ length: count }, (_, i) => {
      const ratio = (i + 0.5) / count;
      const theta = i * 2.3999632297;
      const y = 1 - 2 * ratio;
      const radius = Math.sqrt(Math.max(0, 1 - y * y));
      return {
        baseX: Math.cos(theta) * radius,
        baseY: y,
        baseZ: Math.sin(theta) * radius,
        phase: i * 0.87,
        speed: 0.75 + (i % 7) * 0.07,
        length: 2.1 + (i % 5) * 0.28,
        width: 0.36 + (i % 4) * 0.05,
      };
    });
  }, []);

  useFrame((state, delta) => {
    if (!coreMeshRef.current || !coreMaterialRef.current) {
      return;
    }
    const t = state.clock.elapsedTime;
    coreMaterialRef.current.uniforms.uTime.value = t;
    if (!paused) {
      coreMeshRef.current.rotation.y += delta * 0.19;
      coreMeshRef.current.rotation.x += delta * 0.06;
      for (let i = 0; i < flameSeeds.length; i++) {
        const flame = flameRefs.current[i];
        if (!flame) continue;
        const seed = flameSeeds[i];
        const tempDirection = tempDirectionRef.current;
        tempDirection.set(
          seed.baseX + 0.22 * Math.sin(t * seed.speed + seed.phase),
          seed.baseY + 0.18 * Math.sin(t * (seed.speed * 0.9) + seed.phase * 1.3),
          seed.baseZ + 0.22 * Math.sin(t * (seed.speed * 1.1) + seed.phase * 0.7)
        ).normalize();
        const radialOffset = 9.6 + Math.sin(t * (1.4 + seed.speed * 0.2) + seed.phase) * 0.55;
        flame.position.copy(tempDirection).multiplyScalar(radialOffset);
        const tempQuaternion = tempQuaternionRef.current;
        tempQuaternion.setFromUnitVectors(SUN_UP, tempDirection);
        flame.quaternion.copy(tempQuaternion);
        const stretch = 1.0 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.6 + seed.phase));
        flame.scale.set(seed.width, seed.length * stretch, seed.width);
        flame.material.opacity = 0.28 + 0.42 * (0.5 + 0.5 * Math.sin(t * 3.1 + seed.phase));
      }
    }
  });

  return (
    <group>
      <pointLight intensity={1.65} distance={3600} color="#ffbf4f" />
      <mesh ref={coreMeshRef}>
        <sphereGeometry args={[8.35, 56, 56]} />
        <shaderMaterial
          ref={coreMaterialRef}
          vertexShader={sunCoreVertexShader}
          fragmentShader={sunCoreFragmentShader}
          uniforms={{
            uTime: { value: 0 },
          }}
          toneMapped={false}
        />
      </mesh>
      {flameSeeds.map((_, flameIndex) => (
        <mesh
          key={`sun-flame-${flameIndex}`}
          ref={(el) => {
            flameRefs.current[flameIndex] = el;
          }}
        >
          <coneGeometry args={[0.56, 2.8, 8, 1, true]} />
          <meshBasicMaterial
            color="#ffbe61"
            transparent
            opacity={0.38}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

const StarScene = memo(function StarScene({
  viewMorph,
  paused,
  handleCameraInteractionChange,
  data,
  colorMode,
  timeOffset,
  clampedMaxDistPc,
  visibleFromEarthOnly,
  observerSkyOnly,
  observerDirection,
  constellationModel,
  showConstellations,
  selectedStarIndex,
  selectedConstellationId,
  hoveredStarIndex,
  isCameraInteracting,
  handleHover,
  handleSelectStar,
  handleSelectConstellation,
  handleBackgroundPress,
}) {
  return (
    <Canvas
      camera={{ position: [0, 0, 760], fov: 58, near: 0.1, far: 40000 }}
      gl={{ antialias: false, alpha: false, powerPreference: 'default' }}
      raycaster={{ params: { Points: { threshold: 0.08 }, Line: { threshold: 0.03 } } }}
      style={{ background: '#000008' }}
      onPointerMissed={handleBackgroundPress}
    >
      <CameraController
        viewMorph={viewMorph}
        paused={paused}
        onInteractionChange={handleCameraInteractionChange}
      />
      <BurningSun paused={paused} />

      {data && (
        <StarField
          data={data}
          colorMode={colorMode}
          viewMorph={viewMorph}
          timeOffset={timeOffset}
          maxDistPc={clampedMaxDistPc}
          visibleFromEarthOnly={visibleFromEarthOnly}
          observerSkyOnly={observerSkyOnly}
          observerDirection={observerDirection}
          constellationModel={constellationModel}
          showConstellations={showConstellations}
          selectedStarIndex={selectedStarIndex}
          selectedConstellationId={selectedConstellationId}
          hoveredStarIndex={hoveredStarIndex}
          hoverEnabled={!isCameraInteracting}
          onHoverStar={handleHover}
          onSelectStar={handleSelectStar}
          onSelectConstellation={handleSelectConstellation}
          paused={paused}
        />
      )}

      <Suspense fallback={null}>
        <SceneBloom />
      </Suspense>
    </Canvas>
  );
});

// ─── App ──────────────────────────────────────────────────────────────────────
export default function App() {
  const data = useStarData();

  const [colorMode, setColorMode] = useState('distance');
  const [viewMorph, setViewMorph] = useState(0);
  const [visibleFromEarthOnly, setVisibleFromEarthOnly] = useState(false);
  const [showConstellations, setShowConstellations] = useState(false);
  const [observerSkyOnly, setObserverSkyOnly] = useState(false);
  const [timeOffset, setTimeOffset] = useState(0);
  const [maxDistPc, setMaxDistPc] = useState(1e5);
  const [hoveredStar, setHoveredStar] = useState(null);
  const [selectedStar, setSelectedStar] = useState(null);
  const [selectedConstellationId, setSelectedConstellationId] = useState(null);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [observerTimestamp, setObserverTimestamp] = useState(() => Date.now());
  const [observerLocation, setObserverLocation] = useState({
    lat: 0,
    lon: 0,
    source: 'fallback',
    label: 'Location unavailable, using equator fallback.',
  });
  const [paused, setPaused] = useState(false);
  const [isCameraInteracting, setIsCameraInteracting] = useState(false);
  const [webglStatus, setWebglStatus] = useState(() => {
    const initial = getWebGLSupport();
    return { checked: true, ...initial };
  });

  useEffect(() => {
    function handleError(event) {
      const message = String(event?.message || '');
      if (!message.includes('WebGL')) return;
      setWebglStatus({
        checked: true,
        supported: false,
        reason: message,
      });
    }

    function handleRejection(event) {
      const reasonText = String(event?.reason?.message || event?.reason || '');
      if (!reasonText.includes('WebGL')) return;
      setWebglStatus({
        checked: true,
        supported: false,
        reason: reasonText,
      });
    }

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);
    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, []);

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        setObserverLocation({
          lat,
          lon,
          source: 'geolocation',
          label: `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`,
        });
      },
      () => {
        setObserverLocation({
          lat: 0,
          lon: 0,
          source: 'fallback',
          label: 'Location unavailable, using equator fallback.',
        });
      },
      { maximumAge: 5 * 60 * 1000, timeout: 6000 }
    );
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setObserverTimestamp(Date.now());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const dataMaxDistPc = data?.maxDistPc ?? 1e5;
  const clampedMaxDistPc = Math.max(1, Math.min(maxDistPc, dataMaxDistPc));
  const selectedStarIndex = selectedStar?.idx ?? null;
  const constellationModel = useMemo(() => buildConstellationModel(data), [data]);
  const constellationById = useMemo(
    () => new Map(constellationModel.constellations.map((entry) => [entry.id, entry])),
    [constellationModel]
  );
  const selectedConstellation = useMemo(
    () => (selectedConstellationId ? constellationById.get(selectedConstellationId) ?? null : null),
    [constellationById, selectedConstellationId]
  );
  const observerDirection = useMemo(
    () => getObserverDirection(observerLocation.lat, observerLocation.lon, new Date(observerTimestamp)),
    [observerLocation.lat, observerLocation.lon, observerTimestamp]
  );

  const namedStars = useMemo(() => {
    if (!data) return [];
    const found = [];
    const seenHip = new Set();
    for (let i = 0; i < data.count; i++) {
      const hip = Math.round(data.hipIds[i]);
      if (hip <= 0 || seenHip.has(hip)) continue;
      const name = data.namesMap[hip];
      if (!name) continue;
      seenHip.add(hip);
      found.push({
        idx: i,
        hip,
        name,
        dist: data.distPcs[i],
        mag: data.mags[i],
        ci: data.cis[i],
        pmra: data.pmRas[i],
        pmdec: data.pmDecs[i],
        ra: data.raRads[i],
        dec: data.decRads[i],
      });
    }
    found.sort((a, b) => a.mag - b.mag);
    return found;
  }, [data]);

  const notableStars = useMemo(() => {
    if (!namedStars.length) return [];

    const scored = [];
    for (const star of namedStars) {
      if (star.dist > clampedMaxDistPc) continue;
      const lower = star.name.toLowerCase();
      const priority = PRIORITY_STAR_NAMES.some((key) => lower.includes(key));
      const visible = star.mag <= 6.0;
      if (visibleFromEarthOnly && !visible) continue;
      if (observerSkyOnly && !isAboveObserverSky(star, timeOffset, observerDirection)) continue;
      if (priority || visible) {
        scored.push({ ...star, priority });
      }
    }
    scored.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority ? -1 : 1;
      if (a.mag !== b.mag) return a.mag - b.mag;
      return a.dist - b.dist;
    });
    return scored.slice(0, 6);
  }, [namedStars, clampedMaxDistPc, visibleFromEarthOnly, observerSkyOnly, timeOffset, observerDirection]);

  const visibleStarCount = useMemo(() => {
    if (!data) return 0;
    let total = 0;
    for (let i = 0; i < data.count; i++) {
      if (data.distPcs[i] > clampedMaxDistPc) continue;
      if (visibleFromEarthOnly && data.mags[i] > 6.0) continue;
      if (observerSkyOnly) {
        const star = {
          ra: data.raRads[i],
          dec: data.decRads[i],
          pmra: data.pmRas[i],
          pmdec: data.pmDecs[i],
        };
        if (!isAboveObserverSky(star, timeOffset, observerDirection)) continue;
      }
      total += 1;
    }
    return total;
  }, [data, clampedMaxDistPc, visibleFromEarthOnly, observerSkyOnly, timeOffset, observerDirection]);

  const buildStarInfo = useCallback((idx) => {
    if (!data || idx == null || idx < 0 || idx >= data.count) return null;
    const hip = Math.round(data.hipIds[idx]);
    return {
      idx,
      name: data.namesMap[hip] || (hip > 0 ? `HIP ${hip}` : `Star #${idx + 1}`),
      dist: data.distPcs[idx],
      mag: data.mags[idx],
      ci: data.cis[idx],
      hip,
      pmra: data.pmRas[idx],
      pmdec: data.pmDecs[idx],
      ra: data.raRads[idx],
      dec: data.decRads[idx],
    };
  }, [data]);

  const handleHover = useCallback((info) => {
    setHoveredStar((prev) => {
      if (!prev && !info) return prev;
      if (prev && info && prev.idx === info.idx) return prev;
      return info;
    });
  }, []);

  const handleCameraInteractionChange = useCallback((active) => {
    setIsCameraInteracting(active);
    if (active) {
      setHoveredStar(null);
    }
  }, []);

  const handleSelectHighlightedStar = useCallback((star) => {
    setSelectedStar(star);
    setSelectedConstellationId(null);
    setHoveredStar(star);
  }, []);

  const handleSelectStarFromScene = useCallback((star) => {
    setSelectedStar(star);
    setSelectedConstellationId(null);
    setHoveredStar(star);
  }, []);

  const handleSelectConstellationFromScene = useCallback((constellation) => {
    setSelectedConstellationId(constellation.id);
    setSelectedStar(null);
  }, []);

  const handleHighlightConstellation = useCallback((constellationId) => {
    setSelectedConstellationId(constellationId);
    setSelectedStar(null);
  }, []);

  const handleClearFocus = useCallback(() => {
    setSelectedStar(null);
    setSelectedConstellationId(null);
  }, []);

  const activeStar = selectedConstellation ? null : (selectedStar ?? hoveredStar);
  const activeStarConstellation = useMemo(() => {
    if (!activeStar || activeStar.idx == null) return null;
    const constellationId = constellationModel.starToConstellation[activeStar.idx];
    if (!constellationId) return null;
    return constellationById.get(constellationId) ?? null;
  }, [activeStar, constellationById, constellationModel.starToConstellation]);

  const selectedConstellationStars = useMemo(() => {
    if (!selectedConstellation) return [];
    return selectedConstellation.starIndexes
      .map((idx) => buildStarInfo(idx))
      .filter(Boolean);
  }, [selectedConstellation, buildStarInfo]);

  const activeTooltipAccent = useMemo(() => {
    if (!data || !activeStar) return null;
    return rgbToCss(getStarColorRGB(colorMode, data, activeStar.idx));
  }, [colorMode, data, activeStar]);
  const observerLocationLabel = observerLocation.source === 'geolocation'
    ? `Using ${observerLocation.label} for current visible sky.`
    : observerLocation.label;

  return (
    <div className="app">
      {!data && webglStatus.supported && <LoadingScreen />}

      <button
        className={`panel-toggle-btn ${panelCollapsed ? 'collapsed' : 'expanded'}`}
        onClick={() => setPanelCollapsed((prev) => !prev)}
      >
        {panelCollapsed ? 'Show Panel' : 'Hide Panel'}
      </button>

      {webglStatus.checked && !webglStatus.supported ? (
        <WebGLFallback reason={webglStatus.reason} />
      ) : (
        <StarScene
          viewMorph={viewMorph}
          paused={paused}
          handleCameraInteractionChange={handleCameraInteractionChange}
          data={data}
          colorMode={colorMode}
          timeOffset={timeOffset}
          clampedMaxDistPc={clampedMaxDistPc}
          visibleFromEarthOnly={visibleFromEarthOnly}
          observerSkyOnly={observerSkyOnly}
          observerDirection={observerDirection}
          constellationModel={constellationModel}
          showConstellations={showConstellations}
          selectedStarIndex={selectedStarIndex}
          selectedConstellationId={selectedConstellationId}
          hoveredStarIndex={hoveredStar?.idx ?? null}
          isCameraInteracting={isCameraInteracting}
          handleHover={handleHover}
          handleSelectStar={handleSelectStarFromScene}
          handleSelectConstellation={handleSelectConstellationFromScene}
          handleBackgroundPress={handleClearFocus}
        />
      )}

      {data && webglStatus.supported && !panelCollapsed && (
        <MemoControlPanel
          colorMode={colorMode} setColorMode={setColorMode}
          viewMorph={viewMorph} setViewMorph={setViewMorph}
          visibleFromEarthOnly={visibleFromEarthOnly}
          setVisibleFromEarthOnly={setVisibleFromEarthOnly}
          showConstellations={showConstellations}
          setShowConstellations={setShowConstellations}
          observerSkyOnly={observerSkyOnly}
          setObserverSkyOnly={setObserverSkyOnly}
          observerLocationLabel={observerLocationLabel}
          timeOffset={timeOffset} setTimeOffset={setTimeOffset}
          maxDistPc={clampedMaxDistPc} setMaxDistPc={setMaxDistPc}
          dataMaxDistPc={dataMaxDistPc}
          visibleStarCount={visibleStarCount}
          notableStars={notableStars}
          selectedStarIndex={selectedStarIndex}
          onSelectHighlightedStar={handleSelectHighlightedStar}
          paused={paused} setPaused={setPaused}
        />
      )}

      {webglStatus.supported && selectedConstellation && (
        <ConstellationTooltip
          constellation={selectedConstellation}
          starsInConstellation={selectedConstellationStars}
          onClearFocus={handleClearFocus}
        />
      )}

      {webglStatus.supported && !selectedConstellation && (
        <StarTooltip
          star={activeStar}
          accentColor={activeTooltipAccent}
          constellation={activeStarConstellation}
          onHighlightConstellation={handleHighlightConstellation}
          onClearFocus={selectedStar ? handleClearFocus : null}
        />
      )}
    </div>
  );
}
