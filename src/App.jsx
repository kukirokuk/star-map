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
import { IAU_CONSTELLATIONS, IAU_FAMILIES, ZODIAC_CONSTELLATIONS } from './iauConstellations';
import { IAU_LINES_BY_ID } from './iauConstellationLines';

const SceneBloom = lazy(() => import('./SceneBloom'));

function ConstellationEdgeArrow({ ndcX, ndcY, label, onClick }) {
  // Clamp direction to screen edge rectangle, then position indicator there.
  // ndcX,ndcY: NDC direction toward off-screen constellation (+x right, +y up).
  const margin = 0.06;
  const limit = 1 - margin;
  const absX = Math.abs(ndcX);
  const absY = Math.abs(ndcY);
  const scale = limit / Math.max(absX, absY, 0.001);
  const ex = Math.max(-limit, Math.min(limit, ndcX * scale));
  const ey = Math.max(-limit, Math.min(limit, ndcY * scale));
  // NDC → CSS: +x = right, +y = UP but CSS top increases downward
  const cssLeft = `${((ex + 1) / 2) * 100}%`;
  const cssTop = `${((1 - ey) / 2) * 100}%`;
  // Rotate a triangle to point TOWARD the constellation (from screen center outward)
  // atan2(x, y) gives angle from "up" rotating clockwise, which maps to CSS rotate()
  const arrowDeg = Math.atan2(ndcX, ndcY) * (180 / Math.PI);
  return (
    <div
      className="constellation-edge-arrow"
      style={{ left: cssLeft, top: cssTop, cursor: onClick ? 'pointer' : 'default' }}
      onClick={onClick}
      title={onClick ? `Click to center ${label}` : undefined}
    >
      <div className="constellation-edge-arrow-chevron" style={{ transform: `rotate(${arrowDeg}deg)` }}>▲</div>
      <div className="constellation-edge-arrow-label">{label}</div>
    </div>
  );
}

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

const THEME_PRESETS = {
  classic: {
    id: 'classic',
    label: 'Classic night',
    backgroundColor: '#000008',
    shimmerIntensity: 1,
    starIntensity: 1,
    constellationOpacity: 1,
    sunScale: 1,
    sunOpacity: 1,
  },
  cinematic: {
    id: 'cinematic',
    label: 'Cinematic glow',
    backgroundColor: '#040614',
    shimmerIntensity: 0.9,
    starIntensity: 1.2,
    constellationOpacity: 1.25,
    sunScale: 1.08,
    sunOpacity: 1.05,
  },
  deep: {
    id: 'deep',
    label: 'Deep space',
    backgroundColor: '#01030b',
    shimmerIntensity: 1.1,
    starIntensity: 1.35,
    constellationOpacity: 0.9,
    sunScale: 0.95,
    sunOpacity: 0.92,
  },
};

function encodePresetPayload(payload) {
  try {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const b64 = btoa(binary);
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch {
    return '';
  }
}

function decodePresetPayload(value) {
  try {
    const normalized = String(value || '')
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const padded = normalized + '==='.slice((normalized.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function toWikiTarget(label) {
  const normalized = String(label || '')
    .trim()
    .replace(/\s+/g, '_');
  return encodeURIComponent(normalized);
}

// NOTE: keep identical to MAS_TO_RAD in StarField.jsx — both CPU raycasting and GPU vertex shader must agree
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

// Returns null for invalid CI — used in tooltip + estimateRadiusRelativeToSun.
// NOTE: a copy with a 5772 K fallback (instead of null) lives in useStarData.js for building tempKs[].
// Update both if the formula changes.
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

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

// ─── Tooltip ─────────────────────────────────────────────────────────────────
function StarTooltip({
  star,
  accentColor,
  constellation,
  onHighlightConstellation,
  onClearFocus,
  isFavorite,
  onToggleFavorite,
  onOpenWiki,
  onShareTarget,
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
  const scaleRatio = Math.max(0.24, Math.min(2.15, Math.pow(approxRadiusRsun ?? 1, 0.28)));
  const brightnessMeter = clamp01((8 - star.mag) / 10);
  const temperatureMeter = clamp01(((temp ?? 5500) - 2500) / 9500);
  const distanceMeter = clamp01(Math.log10(star.dist + 1) / 5);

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
            {onToggleFavorite && (
              <button className="tooltip-action-btn" onClick={() => onToggleFavorite(star)}>
                {isFavorite ? '★ Saved' : '☆ Save'}
              </button>
            )}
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
          <span className="tooltip-pill tooltip-pill-dist">{ly} ly</span>
        </div>
      </div>

      <div className="tooltip-meters">
        <div className="tooltip-meter">
          <span>Brightness</span>
          <div className="tooltip-meter-track">
            <div className="tooltip-meter-fill" style={{ width: `${brightnessMeter * 100}%` }} />
          </div>
        </div>
        <div className="tooltip-meter">
          <span>Temperature</span>
          <div className="tooltip-meter-track">
            <div className="tooltip-meter-fill" style={{ width: `${temperatureMeter * 100}%` }} />
          </div>
        </div>
        <div className="tooltip-meter">
          <span>Distance</span>
          <div className="tooltip-meter-track">
            <div className="tooltip-meter-fill" style={{ width: `${distanceMeter * 100}%` }} />
          </div>
        </div>
      </div>

      <div className="tooltip-section-title">Travel estimate</div>
      <div className="tooltip-row">
        <span>At light speed</span>
        <span>
          {lightSpeedYears.toFixed(1)} years
        </span>
      </div>

      {constellation && onHighlightConstellation && (
        <button
          className="tooltip-primary-btn"
          onClick={() => onHighlightConstellation(constellation.id)}
        >
          Highlight {constellation.label}
        </button>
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
          <span>Apparent mag</span>
          <span>m {star.mag.toFixed(2)}</span>
        </div>
        <div className="tooltip-row">
          <span>Absolute mag</span>
          <span>M {absMag.toFixed(2)}</span>
        </div>
        <div className="tooltip-row">
          <span>Proper motion</span>
          <span>{pmTotal.toFixed(1)} mas/yr</span>
        </div>
        <div className="tooltip-row">
          <span>Color index</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                display: 'inline-block',
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: `hsl(${Math.round(220 - star.ci * 60)},80%,75%)`,
                border: '1px solid rgba(255,255,255,0.18)',
              }}
            />
            B-V {star.ci.toFixed(2)}
          </span>
        </div>
        {constellation && (
          <div className="tooltip-row">
            <span>Constellation</span>
            <span>{constellation.label}</span>
          </div>
        )}
        {parkerYears && (
          <div className="tooltip-row">
            <span>At fastest probe</span>
            <span>{Math.round(parkerYears).toLocaleString()} years</span>
          </div>
        )}
        {earthTechYears && (
          <div className="tooltip-row">
            <span>At Earth craft speed</span>
            <span>{Math.round(earthTechYears).toLocaleString()} years</span>
          </div>
        )}
        {approxRadiusRsun && (
          <div className="size-compare">
            <div className="size-compare-label">
              Radius estimate vs Sun: {approxRadiusRsun.toFixed(2)}x
            </div>
            <div className="size-compare-orbs">
              <div className="size-compare-item">
                <div className="size-orb sun" />
                <small>Sun</small>
              </div>
              <div className="size-compare-item">
                <div
                  className="size-orb star"
                  style={{
                    transform: `scale(${scaleRatio})`,
                    background: accentColor || '#ffd27a',
                  }}
                />
                <small>This star</small>
              </div>
            </div>
          </div>
        )}
      </details>

      <div className="tooltip-actions-row">
        {onOpenWiki && (
          <button className="tooltip-action-btn" onClick={() => onOpenWiki(tooltipName)}>
            Wiki
          </button>
        )}
        {onShareTarget && (
          <button className="tooltip-action-btn" onClick={() => onShareTarget({
            kind: 'star',
            id: star.idx,
            label: tooltipName,
          })}
          >
            Share view
          </button>
        )}
      </div>
    </div>
  );
}

function ConstellationTooltip({
  constellation,
  starsInConstellation,
  onClearFocus,
  isFavorite,
  onToggleFavorite,
  onShareTarget,
  onOpenWiki,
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
            {onToggleFavorite && (
              <button className="tooltip-action-btn" onClick={() => onToggleFavorite(constellation)}>
                {isFavorite ? '★ Saved' : '☆ Save'}
              </button>
            )}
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
      <div className="tooltip-actions-row">
        {onOpenWiki && (
          <button className="tooltip-action-btn" onClick={() => onOpenWiki(constellation.label)}>
            Wiki
          </button>
        )}
        {onShareTarget && (
          <button className="tooltip-action-btn" onClick={() => onShareTarget({
            kind: 'constellation',
            id: constellation.id,
            label: constellation.label,
          })}
          >
            Share view
          </button>
        )}
      </div>
      <div className="tooltip-footnote">
        Click any highlighted star to inspect it individually.
      </div>
    </div>
  );
}

function IauConstellationTooltip({ constellation, onOpenWiki, onClearFocus }) {
  if (!constellation) return null;
  return (
    <div className="star-tooltip iau-tooltip">
      <div className="tooltip-header">
        <div className="tooltip-name-row">
          <div className="tooltip-name">{constellation.name}</div>
          <div className="tooltip-header-actions">
            <div className="tooltip-id">{constellation.abbr}</div>
            <div className="tooltip-id">IAU official</div>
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
          <span>Hemisphere</span>
          <strong>{constellation.hemisphere}</strong>
          <small>Best viewed from this sky region</small>
        </div>
        <div className="tooltip-stat-card">
          <span>Family</span>
          <strong>{constellation.family}</strong>
          <small>Traditional grouping</small>
        </div>
      </div>
      <div className="tooltip-row">
        <span>Zodiac</span>
        <span>{constellation.zodiac ? 'Yes' : 'No'}</span>
      </div>
      <div className="tooltip-row">
        <span>Best season</span>
        <span>{constellation.bestSeason}</span>
      </div>
      <div className="tooltip-actions-row">
        {onOpenWiki && (
          <button className="tooltip-action-btn" onClick={() => onOpenWiki(constellation.name)}>
            Wiki preview
          </button>
        )}
      </div>
      <div className="tooltip-footnote">
        Official constellations are sky regions. Pattern lines in this map are
        simplified visual aids and can look different from reference charts.
      </div>
    </div>
  );
}

function WikiPreview({ preview, onClose, onOpenExternal }) {
  if (!preview) return null;
  return (
    <aside className="wiki-preview">
      <div className="wiki-preview-header">
        <div>
          <strong>{preview.title || 'Wikipedia preview'}</strong>
          {preview.url && <div className="wiki-preview-url">{preview.url}</div>}
        </div>
        <button className="tooltip-action-btn" onClick={onClose}>Close</button>
      </div>
      <div className="wiki-preview-body">
        {preview.loading && <p>Loading preview…</p>}
        {!preview.loading && preview.error && <p>{preview.error}</p>}
        {!preview.loading && !preview.error && (
          <>
            {preview.thumbnail && (
              <img className="wiki-preview-image" src={preview.thumbnail} alt={preview.title} />
            )}
            <p>{preview.extract || 'No summary available for this page.'}</p>
          </>
        )}
      </div>
      {preview.url && (
        <button className="tooltip-primary-btn" onClick={() => onOpenExternal(preview.url)}>
          Open full article
        </button>
      )}
    </aside>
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
  distanceSliderReversed, setDistanceSliderReversed,
  visibleStarCount,
  notableStars,
  selectedStarIndex,
  onSelectHighlightedStar,
  paused, setPaused,
  searchQuery,
  setSearchQuery,
  searchResults,
  onSelectSearchResult,
  appearance,
  onSelectThemePreset,
  onSetAppearanceValue,
  favoriteItems,
  observationSummary,
  temperatureFilterEnabled,
  setTemperatureFilterEnabled,
  temperatureMinK,
  setTemperatureMinK,
  temperatureMaxK,
  setTemperatureMaxK,
  temperatureRange,
  iauQuery,
  setIauQuery,
  iauHemisphere,
  setIauHemisphere,
  iauFamily,
  setIauFamily,
  iauOnlyZodiac,
  setIauOnlyZodiac,
  iauResults,
  selectedIauConstellation,
  onSelectIauConstellation,
  highlightAllZodiac,
  setHighlightAllZodiac,
}) {
  const [activeTab, setActiveTab] = useState('explore');
  const timeYears = Math.round(timeOffset);
  const ly = (maxDistPc * 3.26156).toFixed(0);
  const logVal = Math.log10(maxDistPc);
  const logMin = Math.log10(1);
  const logMax = 5;
  const distanceSliderUiValue = distanceSliderReversed
    ? logMax - (logVal - logMin)
    : logVal;

  const tabs = [
    { id: 'explore', icon: '✦', label: 'Explore' },
    { id: 'filter',  icon: '⊕', label: 'Filter'  },
    { id: 'time',    icon: '◷', label: 'Time'    },
    { id: 'look',    icon: '✺', label: 'Look'    },
    { id: 'find',    icon: '☰', label: 'Find'    },
  ];

  return (
    <div className="control-panel">
      <div className="tab-bar">
        {tabs.map(tab => (
          <button
            key={tab.id}
            className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
            title={tab.label}
          >
            <span className="tab-icon">{tab.icon}</span>
            <span className="tab-label">{tab.label}</span>
          </button>
        ))}
      </div>

      <div className="tab-content">

        {/* ── Explore ───────────────────────────────────────────── */}
        {activeTab === 'explore' && (
          <>
            <div className="tab-panel-header">
              <span className="tab-panel-title">Stellar Atlas</span>
              <button
                className={`pause-btn ${paused ? 'paused' : ''}`}
                onClick={() => setPaused(p => !p)}
                title={paused ? 'Resume animation' : 'Pause animation'}
              >{paused ? '▶' : '⏸'}</button>
            </div>

            <div className="status-badge">
              <span className="status-chip">{visibleStarCount.toLocaleString()} stars</span>
              <span className="status-chip">{Number(ly).toLocaleString()} ly</span>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">Color Mode</div>
              <div className="color-mode-swatch-row">
                <button
                  className={`color-mode-swatch-btn ${colorMode === 'distance' ? 'active' : ''}`}
                  onClick={() => setColorMode('distance')}
                >
                  <div className="swatch-gradient swatch-distance" />
                  <span>Distance</span>
                </button>
                <button
                  className={`color-mode-swatch-btn ${colorMode === 'spectral' ? 'active' : ''}`}
                  onClick={() => setColorMode('spectral')}
                >
                  <div className="swatch-gradient swatch-spectral" />
                  <span>Spectral</span>
                </button>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">View Depth</div>
              <input
                type="range"
                className="slider"
                min={0} max={1} step={0.01}
                value={viewMorph}
                style={sliderStyle(viewMorph, 0, 1)}
                onChange={(e) => setViewMorph(Number(e.target.value))}
              />
              <div className="slider-labels view-mode-scale">
                <span>Sphere</span>
                <span>Space</span>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">Distance</div>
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

            <div className="tab-section">
              <div className="tab-section-title">Highlights in range</div>
              <ul className="notable-list">
                {notableStars.map((star) => (
                  <li key={`${star.hip}-${star.name}`}>
                    <button
                      className={`notable-btn ${selectedStarIndex === star.idx ? 'active' : ''}`}
                      onClick={() => onSelectHighlightedStar(star)}
                    >
                      <span>{star.name}</span>
                      <span>{(star.dist * 3.26156).toFixed(0)} ly</span>
                    </button>
                  </li>
                ))}
                {notableStars.length === 0 && (
                  <li className="notable-empty">Expand distance to discover famous stars.</li>
                )}
              </ul>
            </div>
          </>
        )}

        {/* ── Filter ────────────────────────────────────────────── */}
        {activeTab === 'filter' && (
          <>
            <div className="tab-section">
              <div className="tab-section-title">Stars shown</div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn ${visibleFromEarthOnly ? 'active' : ''}`}
                  onClick={() => setVisibleFromEarthOnly(true)}
                >Naked-eye</button>
                <button
                  className={`toggle-btn ${!visibleFromEarthOnly ? 'active' : ''}`}
                  onClick={() => setVisibleFromEarthOnly(false)}
                >All</button>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">Observer sky</div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn ${observerSkyOnly ? 'active' : ''}`}
                  onClick={() => setObserverSkyOnly(true)}
                >Above horizon</button>
                <button
                  className={`toggle-btn ${!observerSkyOnly ? 'active' : ''}`}
                  onClick={() => setObserverSkyOnly(false)}
                >Full sky</button>
              </div>
              <div className="control-help">{observerLocationLabel}</div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">
                Max distance · {Number(ly).toLocaleString()} ly
              </div>
              <input
                type="range"
                className="slider"
                min={logMin} max={logMax} step={0.01}
                value={distanceSliderUiValue}
                style={sliderStyle(distanceSliderUiValue, logMin, logMax)}
                onChange={(e) => {
                  const uiValue = Number(e.target.value);
                  const actual = distanceSliderReversed
                    ? logMax - (uiValue - logMin)
                    : uiValue;
                  setMaxDistPc(Math.pow(10, actual));
                }}
              />
              <div className="slider-labels">
                <span>{distanceSliderReversed ? '100k pc' : '3.3 ly'}</span>
                <button className="reset-btn" onClick={() => setMaxDistPc(dataMaxDistPc)}>All</button>
                <span>{distanceSliderReversed ? '3.3 ly' : '100k pc'}</span>
              </div>
              <div className="slider-labels">
                <button
                  className="reset-btn"
                  onClick={() => setDistanceSliderReversed((prev) => !prev)}
                  title="Reverse slider direction."
                >
                  {distanceSliderReversed ? 'Direction: Far → Near' : 'Direction: Near → Far'}
                </button>
              </div>
            </div>

            {colorMode === 'spectral' && (
              <div className="tab-section">
                <div className="tab-section-title">Temperature filter</div>
                <div className="toggle-row">
                  <button
                    className={`toggle-btn ${temperatureFilterEnabled ? 'active' : ''}`}
                    onClick={() => setTemperatureFilterEnabled(true)}
                  >On</button>
                  <button
                    className={`toggle-btn ${!temperatureFilterEnabled ? 'active' : ''}`}
                    onClick={() => setTemperatureFilterEnabled(false)}
                  >Off</button>
                </div>
                {temperatureFilterEnabled && (
                  <>
                    <label className="mini-control">
                      <span>Min</span>
                      <input
                        type="range"
                        min={temperatureRange.min} max={temperatureRange.max} step={100}
                        value={temperatureMinK}
                        onChange={(e) => setTemperatureMinK(
                          Math.max(temperatureRange.min, Math.min(Number(e.target.value), temperatureMaxK - 100))
                        )}
                      />
                    </label>
                    <label className="mini-control">
                      <span>Max</span>
                      <input
                        type="range"
                        min={temperatureRange.min} max={temperatureRange.max} step={100}
                        value={temperatureMaxK}
                        onChange={(e) => setTemperatureMaxK(
                          Math.min(temperatureRange.max, Math.max(Number(e.target.value), temperatureMinK + 100))
                        )}
                      />
                    </label>
                    <div className="control-help">
                      {Math.round(temperatureMinK).toLocaleString()} K – {Math.round(temperatureMaxK).toLocaleString()} K
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* ── Time ──────────────────────────────────────────────── */}
        {activeTab === 'time' && (
          <>
            <div className="tab-panel-header">
              <span className="tab-panel-title">Time travel</span>
            </div>
            <div className="tab-section">
              <div className="tab-section-title">
                {timeYears >= 0 ? '+' : ''}{timeYears.toLocaleString()} yr from J2000
              </div>
              <input
                type="range"
                className="slider"
                min={-50000} max={50000} step={100}
                value={timeOffset}
                style={sliderStyle(timeOffset, -50000, 50000)}
                onChange={e => setTimeOffset(Number(e.target.value))}
              />
              <div className="slider-labels">
                <span>−50k yr</span>
                <button className="reset-btn" onClick={() => setTimeOffset(0)}>J2000</button>
                <span>+50k yr</span>
              </div>
              <div className="control-help">
                Shifts star positions using measured proper motion data.
              </div>
            </div>
            <div className="tab-section">
              <div className="tab-section-title">Animation</div>
              <button
                className={`toggle-btn ${!paused ? 'active' : ''}`}
                style={{ width: '100%' }}
                onClick={() => setPaused(p => !p)}
              >
                {paused ? '▶  Resume shimmer' : '⏸  Pause shimmer'}
              </button>
            </div>
          </>
        )}

        {/* ── Look ──────────────────────────────────────────────── */}
        {activeTab === 'look' && (
          <>
            <div className="tab-section">
              <div className="tab-section-title">Asterism overlay</div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn ${showConstellations ? 'active' : ''}`}
                  onClick={() => setShowConstellations(true)}
                >Show</button>
                <button
                  className={`toggle-btn ${!showConstellations ? 'active' : ''}`}
                  onClick={() => setShowConstellations(false)}
                >Hide</button>
              </div>
              <div className="control-help">
                Generated visual guides — not official IAU boundaries.
              </div>
            </div>
            <div className="tab-section">
              <div className="tab-section-title">Theme</div>
              <div className="toggle-row">
                {Object.values(THEME_PRESETS).map((preset) => (
                  <button
                    key={preset.id}
                    className={`toggle-btn ${appearance.themePreset === preset.id ? 'active' : ''}`}
                    onClick={() => onSelectThemePreset(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="tab-section">
              <label className="mini-control">
                <span>Background</span>
                <input type="color" value={appearance.backgroundColor}
                  onChange={(e) => onSetAppearanceValue('backgroundColor', e.target.value)} />
              </label>
              <label className="mini-control">
                <span>Brightness</span>
                <input type="range" min={0.55} max={1.8} step={0.01}
                  value={appearance.starIntensity}
                  onChange={(e) => onSetAppearanceValue('starIntensity', Number(e.target.value))} />
              </label>
              <label className="mini-control">
                <span>Shimmer</span>
                <input type="range" min={0} max={1.5} step={0.01}
                  value={appearance.shimmerIntensity}
                  onChange={(e) => onSetAppearanceValue('shimmerIntensity', Number(e.target.value))} />
              </label>
              <label className="mini-control">
                <span>Lines</span>
                <input type="range" min={0.6} max={1.6} step={0.01}
                  value={appearance.constellationOpacity}
                  onChange={(e) => onSetAppearanceValue('constellationOpacity', Number(e.target.value))} />
              </label>
              <label className="mini-control">
                <span>Sun size</span>
                <input type="range" min={0.4} max={1.2} step={0.01}
                  value={appearance.sunScale}
                  onChange={(e) => onSetAppearanceValue('sunScale', Number(e.target.value))} />
              </label>
              <label className="mini-control">
                <span>Sun glow</span>
                <input type="range" min={0} max={1.6} step={0.01}
                  value={appearance.sunOpacity}
                  onChange={(e) => onSetAppearanceValue('sunOpacity', Number(e.target.value))} />
              </label>
            </div>
          </>
        )}

        {/* ── Find ──────────────────────────────────────────────── */}
        {activeTab === 'find' && (
          <>
            {/* ── Search ── */}
            <div className="find-section">
              <input
                className="search-input"
                type="text"
                value={searchQuery}
                placeholder="Search star or constellation…"
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchResults.length > 0 && (
                <ul className="search-results">
                  {searchResults.slice(0, 6).map((result) => (
                    <li key={`${result.type}-${result.id}`}>
                      <button
                        className="search-result-btn"
                        onClick={() => onSelectSearchResult(result)}
                      >
                        <span>{result.label}</span>
                        <small>
                          {result.type === 'star' ? '★ Star'
                            : result.type === 'iau-constellation' ? '⬡ IAU' : '◎ Group'}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                <div className="notable-empty">No match in catalog.</div>
              )}
            </div>

            {/* ── Zodiac ── */}
            <div className="find-section">
              <div className="find-section-header">
                <span className="find-section-title">♈ Zodiac Belt</span>
                <button
                  className={`highlight-all-btn${highlightAllZodiac ? ' active' : ''}`}
                  onClick={() => setHighlightAllZodiac(!highlightAllZodiac)}
                  title="Highlight all zodiac constellation lines + ecliptic ring"
                >
                  {highlightAllZodiac ? 'Ring on' : 'Show ring'}
                </button>
              </div>
              <div className="zodiac-grid">
                {ZODIAC_CONSTELLATIONS.map((c) => (
                  <button
                    key={c.id}
                    className={`zodiac-chip${selectedIauConstellation?.id === c.id ? ' active' : ''}`}
                    onClick={() => onSelectIauConstellation(c)}
                    title={c.name}
                  >
                    <span className="zodiac-symbol">{c.symbol}</span>
                    <span className="zodiac-abbr">{c.abbr}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* ── All Constellations ── */}
            <div className="find-section">
              <div className="find-section-header">
                <span className="find-section-title">⬡ Constellations</span>
                <span className="find-count">{iauResults.length}</span>
              </div>
              <div className="hem-chips">
                {[['all','All'],['north','N'],['south','S'],['equatorial','Eq']].map(([v,l]) => (
                  <button
                    key={v}
                    className={`hem-chip${iauHemisphere === v ? ' active' : ''}`}
                    onClick={() => setIauHemisphere(v)}
                  >{l}</button>
                ))}
                <button
                  className={`hem-chip zodiac-toggle${iauOnlyZodiac ? ' active' : ''}`}
                  onClick={() => setIauOnlyZodiac(!iauOnlyZodiac)}
                >♈</button>
              </div>
              <select
                className="search-input"
                value={iauFamily}
                onChange={(e) => setIauFamily(e.target.value)}
                style={{ marginTop: '4px' }}
              >
                <option value="all">All families</option>
                {IAU_FAMILIES.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
              <input
                className="search-input"
                type="text"
                value={iauQuery}
                placeholder="Filter by name…"
                onChange={(e) => setIauQuery(e.target.value)}
              />
              <ul className="search-results iau-result-list">
                {iauResults.map((entry) => (
                  <li key={entry.id}>
                    <button
                      className={`search-result-btn${selectedIauConstellation?.id === entry.id ? ' active' : ''}`}
                      onClick={() => onSelectIauConstellation(entry)}
                    >
                      <span>
                        {entry.zodiac && <span className="zodiac-dot" />}
                        {entry.name}
                      </span>
                      <small>{entry.abbr}</small>
                    </button>
                  </li>
                ))}
                {iauResults.length === 0 && (
                  <li className="notable-empty">No constellations match.</li>
                )}
              </ul>
            </div>

            {/* ── Saved ── */}
            <details className="control-group">
              <summary className="control-label">
                Saved · <small>{observationSummary.streakDays}d streak</small>
              </summary>
              <ul className="search-results">
                {favoriteItems.slice(0, 5).map((result) => (
                  <li key={`favorite-${result.type}-${result.id}`}>
                    <button
                      className="search-result-btn"
                      onClick={() => onSelectSearchResult(result)}
                    >
                      <span>{result.label}</span>
                      <small>★ saved</small>
                    </button>
                  </li>
                ))}
                {favoriteItems.length === 0 && (
                  <li className="notable-empty">No saved targets yet.</li>
                )}
              </ul>
            </details>
          </>
        )}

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

function BurningSun({ paused, sunScale = 1, sunOpacity = 1, starIntensity = 1 }) {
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
        const flameWave = 0.5 + 0.5 * Math.sin(t * 3.1 + seed.phase);
        flame.material.opacity =
          (0.04 + 0.74 * sunOpacity) * (0.45 + 0.55 * Math.min(1.8, Math.max(0.55, starIntensity)) / 1.8) * flameWave;
      }
    }
  });

  const starCoupling = 0.45 + 0.55 * Math.min(1.8, Math.max(0.55, starIntensity)) / 1.8;

  return (
    <group scale={sunScale}>
      <pointLight intensity={(0.35 + 2.15 * sunOpacity) * starCoupling} distance={3600} color="#ffbf4f" />
      <mesh ref={coreMeshRef}>
        <sphereGeometry args={[8.35, 56, 56]} />
        <shaderMaterial
          ref={coreMaterialRef}
          vertexShader={sunCoreVertexShader}
          fragmentShader={sunCoreFragmentShader}
          uniforms={{
            uTime: { value: 0 },
          }}
          transparent
          opacity={(0.25 + 0.75 * sunOpacity) * starCoupling}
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
            opacity={(0.06 + 0.66 * sunOpacity) * starCoupling}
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
  handleCameraPoseChange,
  requestedCameraPose,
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
  suppressClickUntil,
  handleHover,
  handleSelectStar,
  handleSelectConstellation,
  handleBackgroundPress,
  backgroundColor,
  shimmerIntensity,
  starIntensity,
  constellationOpacity,
  sunScale,
  sunOpacity,
  temperatureFilterEnabled,
  temperatureMinK,
  temperatureMaxK,
  iauAllLineBuffer,
  iauSelectedLineBuffer,
  iauZodiacLineBuffer,
  iauAllLineIndexPairs,
  iauSelectedLineIndexPairs,
  iauZodiacLineIndexPairs,
  selectedIauConstellationId,
  highlightAllZodiac,
  onRequestCameraPose,
  onConstellationOffscreen,
  constellationTargetRef,
}) {
  return (
    <Canvas
      camera={{ position: [0, 0, 760], fov: 58, near: 0.1, far: 40000 }}
      gl={{ antialias: false, alpha: false, powerPreference: 'default' }}
      raycaster={{ params: { Points: { threshold: 0.045 }, Line: { threshold: 0.022 } } }}
      style={{ background: backgroundColor }}
      onPointerMissed={handleBackgroundPress}
    >
      <CameraController
        paused={paused}
        onInteractionChange={handleCameraInteractionChange}
        onCameraPoseChange={handleCameraPoseChange}
        requestedPose={requestedCameraPose}
        constellationTargetRef={constellationTargetRef}
      />
      <BurningSun
        paused={paused}
        sunScale={sunScale}
        sunOpacity={sunOpacity}
        starIntensity={starIntensity}
      />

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
          suppressClickUntil={suppressClickUntil}
          onHoverStar={handleHover}
          onSelectStar={handleSelectStar}
          onSelectConstellation={handleSelectConstellation}
          paused={paused}
          shimmerIntensity={shimmerIntensity}
          starIntensity={starIntensity}
          constellationOpacity={constellationOpacity}
          temperatureFilterEnabled={temperatureFilterEnabled}
          temperatureMinK={temperatureMinK}
          temperatureMaxK={temperatureMaxK}
          iauAllLineBuffer={iauAllLineBuffer}
          iauSelectedLineBuffer={iauSelectedLineBuffer}
          iauZodiacLineBuffer={iauZodiacLineBuffer}
          iauAllLineIndexPairs={iauAllLineIndexPairs}
          iauSelectedLineIndexPairs={iauSelectedLineIndexPairs}
          iauZodiacLineIndexPairs={iauZodiacLineIndexPairs}
          selectedIauConstellationId={selectedIauConstellationId}
          highlightAllZodiac={highlightAllZodiac}
          onRequestCameraPose={onRequestCameraPose}
          onConstellationOffscreen={onConstellationOffscreen}
          constellationTargetRef={constellationTargetRef}
        />
      )}

      <Suspense fallback={null}>
        <SceneBloom />
      </Suspense>
    </Canvas>
  );
});

// Build endpoint-to-star-index lookup for dynamic IAU line morphing
function buildIauStarIndexMap(data) {
  if (!data?.count) return null;
  const n = data.count;
  const sortedByRa = new Int32Array(n);
  for (let i = 0; i < n; i++) sortedByRa[i] = i;
  sortedByRa.sort((a, b) => data.raRads[a] - data.raRads[b]);
  const sortedRaVals = new Float64Array(n);
  for (let i = 0; i < n; i++) sortedRaVals[i] = data.raRads[sortedByRa[i]];
  const starXYZ = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const ra = data.raRads[i], dec = data.decRads[i];
    starXYZ[i * 3]     = Math.cos(dec) * Math.cos(ra);
    starXYZ[i * 3 + 1] = Math.cos(dec) * Math.sin(ra);
    starXYZ[i * 3 + 2] = Math.sin(dec);
  }
  const map = new Map();
  const findStar = (x, y, z) => {
    const ra = Math.atan2(y, x);
    const raNorm = ra < 0 ? ra + 2 * Math.PI : ra;
    const raWindow = 0.15;
    let lo = 0, hi = n;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (sortedRaVals[mid] < raNorm - raWindow) lo = mid + 1; else hi = mid; }
    const start = lo;
    lo = 0; hi = n;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (sortedRaVals[mid] <= raNorm + raWindow) lo = mid + 1; else hi = mid; }
    const end = lo;
    let bestIdx = -1, bestDot = 0.9998;
    for (let si = start; si < end; si++) {
      const si2 = sortedByRa[si];
      const dot = x * starXYZ[si2 * 3] + y * starXYZ[si2 * 3 + 1] + z * starXYZ[si2 * 3 + 2];
      if (dot > bestDot) { bestDot = dot; bestIdx = si2; }
    }
    return bestIdx;
  };
  for (const segs of Object.values(IAU_LINES_BY_ID)) {
    for (let i = 0; i < segs.length; i += 3) {
      const x = segs[i], y = segs[i + 1], z = segs[i + 2];
      const key = `${Math.round(x * 10000)},${Math.round(y * 10000)},${Math.round(z * 10000)}`;
      if (!map.has(key)) map.set(key, findStar(x, y, z));
    }
  }
  return map;
}

function buildEndpointIndices(segsFlat, iauStarIndexMap) {
  if (!segsFlat?.length || !iauStarIndexMap) return null;
  const count = segsFlat.length / 3;
  const indices = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const x = segsFlat[i * 3], y = segsFlat[i * 3 + 1], z = segsFlat[i * 3 + 2];
    const key = `${Math.round(x * 10000)},${Math.round(y * 10000)},${Math.round(z * 10000)}`;
    indices[i] = iauStarIndexMap.get(key) ?? -1;
  }
  return indices;
}

// ─── App ──────────────────────────────────────────────────────────────────────
export default function App() {
  const data = useStarData();
  const presetPayloadFromUrl = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('preset');
    return raw ? decodePresetPayload(raw) : null;
  }, []);
  const presetSettings = presetPayloadFromUrl?.settings ?? {};

  const [colorMode, setColorMode] = useState(
    presetSettings.colorMode === 'spectral' ? 'spectral' : 'distance'
  );
  const [viewMorph, setViewMorph] = useState(
    Number.isFinite(presetSettings.viewMorph) ? clamp01(presetSettings.viewMorph) : 0
  );
  const [visibleFromEarthOnly, setVisibleFromEarthOnly] = useState(
    Boolean(presetSettings.visibleFromEarthOnly)
  );
  const [showConstellations, setShowConstellations] = useState(
    Boolean(presetSettings.showConstellations)
  );
  const [observerSkyOnly, setObserverSkyOnly] = useState(
    Boolean(presetSettings.observerSkyOnly)
  );
  const [timeOffset, setTimeOffset] = useState(
    Number.isFinite(presetSettings.timeOffset) ? presetSettings.timeOffset : 0
  );
  const [maxDistPc, setMaxDistPc] = useState(
    Number.isFinite(presetSettings.maxDistPc) ? Math.max(1, presetSettings.maxDistPc) : 1e5
  );
  const [hoveredStar, setHoveredStar] = useState(null);
  const [selectedStar, setSelectedStar] = useState(null);
  const [selectedConstellationId, setSelectedConstellationId] = useState(null);
  const [selectedIauConstellationId, setSelectedIauConstellationId] = useState(
    typeof presetSettings.selectedIauConstellationId === 'string'
      ? presetSettings.selectedIauConstellationId
      : null
  );
  const [constellationOffscreen, setConstellationOffscreen] = useState(null);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [iauQuery, setIauQuery] = useState('');
  const [iauHemisphere, setIauHemisphere] = useState('all');
  const [iauFamily, setIauFamily] = useState('all');
  const [iauOnlyZodiac, setIauOnlyZodiac] = useState(false);
  const [highlightAllZodiac, setHighlightAllZodiac] = useState(false);
  const [distanceSliderReversed, setDistanceSliderReversed] = useState(
    Boolean(presetSettings.distanceSliderReversed)
  );
  const [temperatureFilterEnabled, setTemperatureFilterEnabled] = useState(
    Boolean(presetSettings.temperatureFilterEnabled)
  );
  const [temperatureMinK, setTemperatureMinK] = useState(
    Number.isFinite(presetSettings.temperatureMinK) ? presetSettings.temperatureMinK : 2800
  );
  const [temperatureMaxK, setTemperatureMaxK] = useState(
    Number.isFinite(presetSettings.temperatureMaxK) ? presetSettings.temperatureMaxK : 12000
  );
  const [clickSuppressionUntil, setClickSuppressionUntil] = useState(0);
  const [wikiPreview, setWikiPreview] = useState(null);
  const [cameraPose, setCameraPose] = useState({
    position: Array.isArray(presetPayloadFromUrl?.camera?.position)
      ? [...presetPayloadFromUrl.camera.position]
      : [0, 0, 760],
    target: Array.isArray(presetPayloadFromUrl?.camera?.target)
      ? [...presetPayloadFromUrl.camera.target]
      : [0, 0, 0],
  });
  const [requestedCameraPose, setRequestedCameraPose] = useState(() => (
    presetPayloadFromUrl?.camera
      && Array.isArray(presetPayloadFromUrl.camera.position)
      && Array.isArray(presetPayloadFromUrl.camera.target)
      ? presetPayloadFromUrl.camera
      : null
  ));
  const [observerTimestamp, setObserverTimestamp] = useState(() => Date.now());
  const [observerLocation, setObserverLocation] = useState({
    lat: 0,
    lon: 0,
    source: 'fallback',
    label: 'Location unavailable, using equator fallback.',
  });
  const [paused, setPaused] = useState(false);
  const [isCameraInteracting, setIsCameraInteracting] = useState(false);
  const [appearance, setAppearance] = useState(() => {
    try {
      const saved = window.localStorage.getItem('star-map-appearance-v1');
      if (!saved) {
        return {
          ...THEME_PRESETS.classic,
          ...(presetSettings.appearance || {}),
          themePreset: presetSettings.appearance ? 'shared' : 'classic',
        };
      }
      const parsed = JSON.parse(saved);
      return {
        ...THEME_PRESETS.classic,
        ...parsed,
        ...(presetSettings.appearance || {}),
        themePreset: parsed.themePreset && THEME_PRESETS[parsed.themePreset]
          ? parsed.themePreset
          : (presetSettings.appearance ? 'shared' : 'classic'),
      };
    } catch {
      return {
        ...THEME_PRESETS.classic,
        ...(presetSettings.appearance || {}),
        themePreset: presetSettings.appearance ? 'shared' : 'classic',
      };
    }
  });
  const [favorites, setFavorites] = useState(() => {
    try {
      const saved = window.localStorage.getItem('star-map-favorites-v1');
      if (!saved) return { stars: [], constellations: [] };
      const parsed = JSON.parse(saved);
      return {
        stars: Array.isArray(parsed.stars) ? parsed.stars : [],
        constellations: Array.isArray(parsed.constellations) ? parsed.constellations : [],
      };
    } catch {
      return { stars: [], constellations: [] };
    }
  });
  const [observationLog, setObservationLog] = useState(() => {
    try {
      const saved = window.localStorage.getItem('star-map-observation-log-v1');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed.slice(0, 120) : [];
    } catch {
      return [];
    }
  });
  const [webglStatus, setWebglStatus] = useState(() => {
    const initial = getWebGLSupport();
    return { checked: true, ...initial };
  });
  const constellationTargetRef = useRef(null);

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

  useEffect(() => {
    window.localStorage.setItem('star-map-appearance-v1', JSON.stringify(appearance));
  }, [appearance]);

  useEffect(() => {
    window.localStorage.setItem('star-map-favorites-v1', JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    window.localStorage.setItem('star-map-observation-log-v1', JSON.stringify(observationLog));
  }, [observationLog]);

  useEffect(() => {
    document.documentElement.style.background = appearance.backgroundColor;
    document.body.style.background = appearance.backgroundColor;
    return () => {
      document.documentElement.style.background = '';
      document.body.style.background = '';
    };
  }, [appearance.backgroundColor]);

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
  const selectedIauConstellation = useMemo(
    () => (
      selectedIauConstellationId
        ? IAU_CONSTELLATIONS.find((entry) => entry.id === selectedIauConstellationId) ?? null
        : null
    ),
    [selectedIauConstellationId]
  );

  const temperatureRange = useMemo(() => {
    if (!data?.tempKs?.length) return { min: 2200, max: 18000 };
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < data.tempKs.length; i++) {
      const t = data.tempKs[i];
      if (!Number.isFinite(t)) continue;
      if (t < min) min = t;
      if (t > max) max = t;
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 2200, max: 18000 };
    return {
      min: Math.max(2000, Math.floor(min / 100) * 100),
      max: Math.min(20000, Math.ceil(max / 100) * 100),
    };
  }, [data]);
  const safeTemperatureMinK = Math.max(
    temperatureRange.min,
    Math.min(temperatureMinK, temperatureRange.max - 100)
  );
  const safeTemperatureMaxK = Math.max(
    safeTemperatureMinK + 100,
    Math.min(temperatureMaxK, temperatureRange.max)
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

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (query.length < 2) return [];
    const stars = namedStars
      .filter((star) => star.name.toLowerCase().includes(query))
      .slice(0, 4)
      .map((star) => ({
        type: 'star',
        id: String(star.idx),
        label: star.name,
        payload: star,
      }));
    const constellations = constellationModel.constellations
      .filter((entry) => entry.label.toLowerCase().includes(query))
      .slice(0, 4)
      .map((entry) => ({
        type: 'constellation',
        id: entry.id,
        label: entry.label,
        payload: entry,
      }));
    const iauConstellations = IAU_CONSTELLATIONS
      .filter((entry) => (
        entry.name.toLowerCase().includes(query)
        || entry.abbr.toLowerCase().includes(query)
      ))
      .slice(0, 4)
      .map((entry) => ({
        type: 'iau-constellation',
        id: entry.id,
        label: entry.name,
        payload: entry,
      }));
    return [...stars, ...constellations, ...iauConstellations].slice(0, 8);
  }, [constellationModel.constellations, namedStars, searchQuery]);

  const iauResults = useMemo(() => {
    const query = iauQuery.trim().toLowerCase();
    return IAU_CONSTELLATIONS.filter((entry) => {
      if (iauHemisphere !== 'all' && entry.hemisphere !== iauHemisphere) return false;
      if (iauFamily !== 'all' && entry.family !== iauFamily) return false;
      if (iauOnlyZodiac && !entry.zodiac) return false;
      if (!query) return true;
      return entry.name.toLowerCase().includes(query) || entry.abbr.toLowerCase().includes(query);
    });
  }, [iauFamily, iauHemisphere, iauOnlyZodiac, iauQuery]);

  // IAU constellation line buffers (static, computed once from module-level constant)
  const iauAllLineBuffer = useMemo(() => {
    let total = 0;
    for (const key of Object.keys(IAU_LINES_BY_ID)) total += IAU_LINES_BY_ID[key].length;
    const buf = new Float32Array(total);
    let ptr = 0;
    for (const key of Object.keys(IAU_LINES_BY_ID)) {
      const segs = IAU_LINES_BY_ID[key];
      for (let i = 0; i < segs.length; i++) buf[ptr++] = segs[i];
    }
    return buf;
  }, []);

  const iauSelectedLineBuffer = useMemo(() => {
    if (!selectedIauConstellationId) return null;
    const segs = IAU_LINES_BY_ID[selectedIauConstellationId];
    if (!segs?.length) return null;
    return new Float32Array(segs);
  }, [selectedIauConstellationId]);

  // Zodiac-only line buffer: all 13 zodiac constellation lines in one array
  const iauZodiacLineBuffer = useMemo(() => {
    const zodiacIds = ZODIAC_CONSTELLATIONS.map((c) => c.id);
    const chunks = [];
    for (const id of zodiacIds) {
      const segs = IAU_LINES_BY_ID[id];
      if (segs?.length) chunks.push(segs);
    }
    if (!chunks.length) return null;
    const total = chunks.reduce((acc, c) => acc + c.length, 0);
    const buf = new Float32Array(total);
    let off = 0;
    for (const c of chunks) { buf.set(c, off); off += c.length; }
    return buf;
  }, []);

  // Star index maps for dynamic IAU line morphing (positions follow stars at all depths)
  const iauStarIndexMap = useMemo(() => buildIauStarIndexMap(data), [data]);

  const iauAllLineIndexPairs = useMemo(() => {
    if (!iauStarIndexMap) return null;
    const all = [];
    for (const segs of Object.values(IAU_LINES_BY_ID)) {
      for (let i = 0; i < segs.length; i++) all.push(segs[i]);
    }
    return buildEndpointIndices(all, iauStarIndexMap);
  }, [iauStarIndexMap]);

  const iauSelectedLineIndexPairs = useMemo(() => {
    if (!iauStarIndexMap || !selectedIauConstellationId) return null;
    const segs = IAU_LINES_BY_ID[selectedIauConstellationId];
    return buildEndpointIndices(segs, iauStarIndexMap);
  }, [iauStarIndexMap, selectedIauConstellationId]);

  const iauZodiacLineIndexPairs = useMemo(() => {
    if (!iauStarIndexMap) return null;
    const all = [];
    for (const id of ZODIAC_CONSTELLATIONS.map((c) => c.id)) {
      const segs = IAU_LINES_BY_ID[id];
      if (segs?.length) for (let i = 0; i < segs.length; i++) all.push(segs[i]);
    }
    return all.length ? buildEndpointIndices(all, iauStarIndexMap) : null;
  }, [iauStarIndexMap]);

  const observationSummary = useMemo(() => {
    const entries = observationLog.length;
    if (entries === 0) return { entries: 0, streakDays: 0 };
    const dayMs = 24 * 60 * 60 * 1000;
    const uniqueDays = Array.from(
      new Set(observationLog.map((entry) => new Date(entry.timestamp).toDateString()))
    )
      .map((day) => new Date(day).getTime())
      .sort((a, b) => b - a);
    let streakDays = 1;
    for (let i = 1; i < uniqueDays.length; i++) {
      const prev = uniqueDays[i - 1];
      const next = uniqueDays[i];
      if (Math.round((prev - next) / dayMs) === 1) {
        streakDays += 1;
      } else {
        break;
      }
    }
    return { entries, streakDays };
  }, [observationLog]);

  const registerObservation = useCallback((entry) => {
    setObservationLog((prev) => {
      const timestamp = Date.now();
      const last = prev[0];
      if (last && last.kind === entry.kind && last.id === entry.id && timestamp - last.timestamp < 20_000) {
        return prev;
      }
      return [{ ...entry, timestamp }, ...prev].slice(0, 120);
    });
  }, []);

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
      return;
    }
    setClickSuppressionUntil(performance.now() + 240);
  }, []);

  const handleCameraPoseChange = useCallback((pose) => {
    if (!pose || !Array.isArray(pose.position) || !Array.isArray(pose.target)) return;
    setCameraPose({
      position: [...pose.position],
      target: [...pose.target],
    });
    if (requestedCameraPose) {
      setRequestedCameraPose(null);
    }
  }, [requestedCameraPose]);

  const handleSelectHighlightedStar = useCallback((star) => {
    setSelectedStar(star);
    setSelectedConstellationId(null);
    setSelectedIauConstellationId(null);
    setHoveredStar(star);
    registerObservation({
      kind: 'star',
      id: String(star.idx),
      label: star.name,
    });
  }, [registerObservation]);

  const handleSelectConstellationFromScene = useCallback((constellation) => {
    setSelectedConstellationId(constellation.id);
    setSelectedIauConstellationId(null);
    setSelectedStar(null);
    setHoveredStar(null);
    registerObservation({
      kind: 'constellation',
      id: constellation.id,
      label: constellation.label,
    });
  }, [registerObservation]);

  const handleHighlightConstellation = useCallback((constellationId) => {
    setSelectedConstellationId(constellationId);
    setSelectedIauConstellationId(null);
    setSelectedStar(null);
    setHoveredStar(null);
    const constellation = constellationById.get(constellationId);
    if (constellation) {
      registerObservation({
        kind: 'constellation',
        id: constellation.id,
        label: constellation.label,
      });
    }
  }, [constellationById, registerObservation]);

  const handleClearFocus = useCallback(() => {
    setSelectedStar(null);
    setSelectedConstellationId(null);
    setSelectedIauConstellationId(null);
  }, []);

  const handleSelectThemePreset = useCallback((presetId) => {
    const preset = THEME_PRESETS[presetId];
    if (!preset) return;
    setAppearance((prev) => ({
      ...prev,
      ...preset,
      themePreset: presetId,
    }));
  }, []);

  const handleSetAppearanceValue = useCallback((key, value) => {
    setAppearance((prev) => ({
      ...prev,
      [key]: value,
      themePreset: 'custom',
    }));
  }, []);

  const handleSelectIauConstellation = useCallback((constellation) => {
    if (!constellation) return;
    setSelectedIauConstellationId(constellation.id);
    setConstellationOffscreen(null);
    setSelectedStar(null);
    setSelectedConstellationId(null);
    registerObservation({
      kind: 'constellation',
      id: `iau-${constellation.id}`,
      label: `${constellation.name} (IAU)`,
    });
    // Camera pan is handled in StarField.jsx where rotRef (group Y rotation) is accessible
  }, [registerObservation]);

  const handleConstellationOffscreen = useCallback((info) => {
    setConstellationOffscreen(info);
  }, []);

  const handleSelectSearchResult = useCallback((result) => {
    if (result.type === 'star' && result.payload) {
      handleSelectHighlightedStar(result.payload);
    } else if (result.type === 'constellation' && result.payload) {
      handleSelectConstellationFromScene(result.payload);
    } else if (result.type === 'iau-constellation' && result.payload) {
      handleSelectIauConstellation(result.payload);
    }
    setSearchQuery('');
  }, [
    handleSelectConstellationFromScene,
    handleSelectHighlightedStar,
    handleSelectIauConstellation,
  ]);

  const handleToggleFavoriteStar = useCallback((star) => {
    if (!star) return;
    setFavorites((prev) => {
      const exists = prev.stars.some((entry) => entry.idx === star.idx);
      const stars = exists
        ? prev.stars.filter((entry) => entry.idx !== star.idx)
        : [...prev.stars, { idx: star.idx, name: star.name, hip: star.hip }];
      return { ...prev, stars };
    });
  }, []);

  const handleToggleFavoriteConstellation = useCallback((constellation) => {
    if (!constellation) return;
    setFavorites((prev) => {
      const exists = prev.constellations.some((entry) => entry.id === constellation.id);
      const constellations = exists
        ? prev.constellations.filter((entry) => entry.id !== constellation.id)
        : [...prev.constellations, { id: constellation.id, label: constellation.label }];
      return { ...prev, constellations };
    });
  }, []);

  const handleOpenWiki = useCallback(async (label) => {
    const target = toWikiTarget(label);
    if (!target) return;
    const fallbackUrl = `https://en.wikipedia.org/wiki/${target}`;
    setWikiPreview({
      title: String(label || '').trim() || 'Wikipedia',
      url: fallbackUrl,
      extract: '',
      thumbnail: null,
      loading: true,
      error: '',
    });
    try {
      const response = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${target}`);
      if (!response.ok) {
        throw new Error(`Wikipedia returned ${response.status}`);
      }
      const payload = await response.json();
      setWikiPreview({
        title: payload.title || String(label || '').trim() || 'Wikipedia',
        url: payload.content_urls?.desktop?.page || fallbackUrl,
        extract: payload.extract || '',
        thumbnail: payload.thumbnail?.source || null,
        loading: false,
        error: '',
      });
    } catch (error) {
      setWikiPreview({
        title: String(label || '').trim() || 'Wikipedia',
        url: fallbackUrl,
        extract: '',
        thumbnail: null,
        loading: false,
        error: error instanceof Error ? error.message : 'Could not load Wikipedia preview.',
      });
    }
  }, []);

  const handleShareTarget = useCallback((target) => {
    const payload = {
      target,
      camera: cameraPose,
      settings: {
        colorMode,
        viewMorph: Number(viewMorph.toFixed(2)),
        maxDistPc: Number(clampedMaxDistPc.toFixed(2)),
        timeOffset,
        visibleFromEarthOnly,
        observerSkyOnly,
        showConstellations,
        distanceSliderReversed,
        temperatureFilterEnabled,
        temperatureMinK: safeTemperatureMinK,
        temperatureMaxK: safeTemperatureMaxK,
        selectedIauConstellationId,
        appearance,
      },
    };
    const encoded = encodePresetPayload(payload);
    const shareUrl = encoded
      ? `${window.location.origin}${window.location.pathname}?preset=${encoded}`
      : window.location.href;
    const text = `Star Map preset: ${target?.label || 'Discovery'}\n${shareUrl}`;
    if (navigator.share) {
      navigator.share({
        title: `Star Map • ${target?.label || 'Discovery'}`,
        text,
        url: shareUrl,
      }).catch((error) => {
        console.warn('Share was cancelled or failed:', error);
      });
      return;
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch((error) => {
        console.warn('Copy failed:', error);
      });
    }
  }, [
    appearance,
    cameraPose,
    clampedMaxDistPc,
    colorMode,
    observerSkyOnly,
    selectedIauConstellationId,
    showConstellations,
    distanceSliderReversed,
    temperatureFilterEnabled,
    safeTemperatureMinK,
    safeTemperatureMaxK,
    timeOffset,
    viewMorph,
    visibleFromEarthOnly,
  ]);

  const activeStar = selectedConstellation || selectedIauConstellation
    ? null
    : (selectedStar ?? hoveredStar);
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
  const isActiveStarFavorite = useMemo(
    () => Boolean(activeStar && favorites.stars.some((entry) => entry.idx === activeStar.idx)),
    [activeStar, favorites.stars]
  );
  const isSelectedConstellationFavorite = useMemo(
    () => Boolean(
      selectedConstellation
      && favorites.constellations.some((entry) => entry.id === selectedConstellation.id)
    ),
    [favorites.constellations, selectedConstellation]
  );
  const favoritesCount = favorites.stars.length + favorites.constellations.length;
  const favoriteItems = useMemo(() => {
    const starItems = favorites.stars
      .map((entry) => {
        const star = namedStars.find((candidate) => candidate.idx === entry.idx);
        if (!star) return null;
        return {
          type: 'star',
          id: String(star.idx),
          label: star.name,
          payload: star,
        };
      })
      .filter(Boolean);
    const constellationItems = favorites.constellations
      .map((entry) => {
        const constellation = constellationById.get(entry.id);
        if (!constellation) return null;
        return {
          type: 'constellation',
          id: constellation.id,
          label: constellation.label,
          payload: constellation,
        };
      })
      .filter(Boolean);
    return [...starItems, ...constellationItems];
  }, [constellationById, favorites.constellations, favorites.stars, namedStars]);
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
          handleCameraPoseChange={handleCameraPoseChange}
          requestedCameraPose={requestedCameraPose}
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
          suppressClickUntil={clickSuppressionUntil}
          handleHover={handleHover}
          handleSelectStar={handleSelectHighlightedStar}
          handleSelectConstellation={handleSelectConstellationFromScene}
          handleBackgroundPress={handleClearFocus}
          backgroundColor={appearance.backgroundColor}
          shimmerIntensity={appearance.shimmerIntensity}
          starIntensity={appearance.starIntensity}
          constellationOpacity={appearance.constellationOpacity}
          sunScale={appearance.sunScale}
          sunOpacity={appearance.sunOpacity}
          temperatureFilterEnabled={temperatureFilterEnabled}
          temperatureMinK={temperatureMinK}
          temperatureMaxK={temperatureMaxK}
          iauAllLineBuffer={iauAllLineBuffer}
          iauSelectedLineBuffer={iauSelectedLineBuffer}
          iauZodiacLineBuffer={iauZodiacLineBuffer}
          iauAllLineIndexPairs={iauAllLineIndexPairs}
          iauSelectedLineIndexPairs={iauSelectedLineIndexPairs}
          iauZodiacLineIndexPairs={iauZodiacLineIndexPairs}
          selectedIauConstellationId={selectedIauConstellationId}
          highlightAllZodiac={highlightAllZodiac}
          onRequestCameraPose={setRequestedCameraPose}
          onConstellationOffscreen={handleConstellationOffscreen}
          constellationTargetRef={constellationTargetRef}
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
          distanceSliderReversed={distanceSliderReversed}
          setDistanceSliderReversed={setDistanceSliderReversed}
          visibleStarCount={visibleStarCount}
          notableStars={notableStars}
          selectedStarIndex={selectedStarIndex}
          onSelectHighlightedStar={handleSelectHighlightedStar}
          paused={paused} setPaused={setPaused}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          searchResults={searchResults}
          onSelectSearchResult={handleSelectSearchResult}
          appearance={appearance}
          onSelectThemePreset={handleSelectThemePreset}
          onSetAppearanceValue={handleSetAppearanceValue}
          favoritesCount={favoritesCount}
          favoriteItems={favoriteItems}
          observationSummary={observationSummary}
          temperatureFilterEnabled={temperatureFilterEnabled}
          setTemperatureFilterEnabled={setTemperatureFilterEnabled}
          temperatureMinK={safeTemperatureMinK}
          setTemperatureMinK={setTemperatureMinK}
          temperatureMaxK={safeTemperatureMaxK}
          setTemperatureMaxK={setTemperatureMaxK}
          temperatureRange={temperatureRange}
          iauQuery={iauQuery}
          setIauQuery={setIauQuery}
          iauHemisphere={iauHemisphere}
          setIauHemisphere={setIauHemisphere}
          iauFamily={iauFamily}
          setIauFamily={setIauFamily}
          iauOnlyZodiac={iauOnlyZodiac}
          setIauOnlyZodiac={setIauOnlyZodiac}
          iauResults={iauResults}
          selectedIauConstellation={selectedIauConstellation}
          onSelectIauConstellation={handleSelectIauConstellation}
          highlightAllZodiac={highlightAllZodiac}
          setHighlightAllZodiac={setHighlightAllZodiac}
        />
      )}

      {webglStatus.supported && selectedConstellation && (
        <ConstellationTooltip
          constellation={selectedConstellation}
          starsInConstellation={selectedConstellationStars}
          onClearFocus={handleClearFocus}
          isFavorite={isSelectedConstellationFavorite}
          onToggleFavorite={handleToggleFavoriteConstellation}
          onShareTarget={handleShareTarget}
          onOpenWiki={handleOpenWiki}
        />
      )}

      {webglStatus.supported && !selectedConstellation && (
        <StarTooltip
          star={activeStar}
          accentColor={activeTooltipAccent}
          constellation={activeStarConstellation}
          onHighlightConstellation={handleHighlightConstellation}
          onClearFocus={selectedStar ? handleClearFocus : null}
          isFavorite={isActiveStarFavorite}
          onToggleFavorite={handleToggleFavoriteStar}
          onOpenWiki={handleOpenWiki}
          onShareTarget={handleShareTarget}
        />
      )}

      {webglStatus.supported && !selectedConstellation && selectedIauConstellation && (
        <IauConstellationTooltip
          constellation={selectedIauConstellation}
          onOpenWiki={handleOpenWiki}
          onClearFocus={handleClearFocus}
        />
      )}

      {webglStatus.supported && selectedIauConstellation && constellationOffscreen && (
        <ConstellationEdgeArrow
          ndcX={constellationOffscreen.ndcX}
          ndcY={constellationOffscreen.ndcY}
          label={selectedIauConstellation.name}
          onClick={() => {
            const { worldX, worldY, worldZ } = constellationOffscreen;
            if (worldX == null) return;
            const len = Math.sqrt(worldX * worldX + worldY * worldY + worldZ * worldZ) || 1;
            const camDist = Math.sqrt(
              cameraPose.position[0] ** 2 +
              cameraPose.position[1] ** 2 +
              cameraPose.position[2] ** 2
            ) || 760;
            setRequestedCameraPose({
              position: [(worldX / len) * camDist, (worldY / len) * camDist, (worldZ / len) * camDist],
              target: [0, 0, 0],
            });
          }}
        />
      )}

      <WikiPreview
        preview={wikiPreview}
        onClose={() => setWikiPreview(null)}
        onOpenExternal={(url) => window.open(url, '_blank', 'noopener,noreferrer')}
      />
    </div>
  );
}
