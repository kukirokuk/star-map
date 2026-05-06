import {
  useState,
  useCallback,
  useMemo,
  useRef,
  lazy,
  Suspense,
} from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useStarData } from './useStarData';
import { StarField } from './StarField';
import { CameraController } from './CameraController';

const SceneBloom = lazy(() => import('./SceneBloom'));

const MAG_MIN = 2.0;
const MAG_MAX = 8.5;
const LOG_MIN = 0;   // log10(1 pc)
const LOG_MAX = 5;   // log10(100k pc)

const DISTANCE_MILESTONES = [
  { id: 'alpha-centauri', label: 'Alpha Centauri', subtitle: '4.4 ly',    pc: 1.35,  hint: 'Closest famous multi-star system' },
  { id: 'vega',           label: 'Vega (Contact)', subtitle: '25 ly',     pc: 7.68,  hint: 'Popular in science fiction' },
  { id: 'naked-eye',      label: 'Naked-eye stars',subtitle: '82 ly',     pc: 25,    hint: 'Most bright constellation stars' },
  { id: 'pleiades',       label: 'Pleiades',       subtitle: '444 ly',    pc: 136.2, hint: 'Seven Sisters open cluster' },
  { id: 'orion-nebula',   label: 'Orion Nebula',   subtitle: '1,267 ly',  pc: 389,   hint: 'Nearest massive star nursery' },
  { id: 'galactic-center',label: 'Galactic Center',subtitle: '26,000 ly', pc: 8000,  hint: 'Sagittarius A* region' },
];

const PRIORITY_STAR_NAMES = [
  'sirius', 'vega', 'betelgeuse', 'rigel', 'polaris', 'aldebaran', 'antares',
  'procyon', 'altair', 'deneb', 'capella', 'arcturus', 'spica', 'fomalhaut',
  'canopus', 'alpha centauri', 'proxima',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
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

function formatRa(raRad) {
  const hours = (((raRad * 12) / Math.PI) % 24 + 24) % 24;
  const h = Math.floor(hours);
  const mFloat = (hours - h) * 60;
  const m = Math.floor(mFloat);
  const s = Math.floor((mFloat - m) * 60);
  return `${h.toString().padStart(2, '0')}h ${m.toString().padStart(2, '0')}m ${s.toString().padStart(2, '0')}s`;
}

function formatDec(decRad) {
  const deg = (decRad * 180) / Math.PI;
  const sign = deg < 0 ? '-' : '+';
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = Math.floor((mFloat - m) * 60);
  return `${sign}${d.toString().padStart(2, '0')}° ${m.toString().padStart(2, '0')}′ ${s.toString().padStart(2, '0')}″`;
}

function visibilityHint(mag) {
  if (mag <= 1.5) return 'Very bright to naked eye';
  if (mag <= 3.0) return 'Bright naked-eye star';
  if (mag <= 6.0) return 'Naked-eye in dark sky';
  return 'Binocular/telescope target';
}

// ─── Tooltip ─────────────────────────────────────────────────────────────────
function StarTooltip({ star }) {
  if (!star) return null;
  const ly = (star.dist * 3.26156).toFixed(1);
  const spec = spectralClass(star.ci);
  const temp = estimateTemperatureK(star.ci);
  const absMag = star.mag - 5 * (Math.log10(Math.max(star.dist, 0.001)) - 1);
  const pmTotal = Math.hypot(star.pmra, star.pmdec);

  return (
    <div className="star-tooltip">
      <div className="tooltip-name">{star.name}</div>
      <div className="tooltip-row"><span>Distance</span><span>{ly} ly ({star.dist.toFixed(1)} pc)</span></div>
      <div className="tooltip-row"><span>Brightness</span><span>m {star.mag.toFixed(2)} / M {absMag.toFixed(2)}</span></div>
      <div className="tooltip-row">
        <span>Spectral</span>
        <span className={`spec-${spec}`}>{spec} (B-V {star.ci.toFixed(2)})</span>
      </div>
      {temp && <div className="tooltip-row"><span>Estimated temp</span><span>{Math.round(temp).toLocaleString()} K</span></div>}
      <div className="tooltip-row"><span>Sky position</span><span>{formatRa(star.ra)} / {formatDec(star.dec)}</span></div>
      <div className="tooltip-row"><span>Proper motion</span><span>{pmTotal.toFixed(1)} mas/yr</span></div>
      <div className="tooltip-row"><span>Visibility</span><span>{visibilityHint(star.mag)}</span></div>
      {star.hip > 0 && <div className="tooltip-row"><span>HIP ID</span><span>{star.hip}</span></div>}
    </div>
  );
}

// ─── Slider fill helper ───────────────────────────────────────────────────────
function sliderStyle(val, min, max) {
  const pct = ((val - min) / (max - min)) * 100;
  return { background: `linear-gradient(to right, #4488ff ${pct}%, #1a2040 ${pct}%)` };
}

// ─── Virtual Touchpad ────────────────────────────────────────────────────────
function VirtualTouchpad({
  maxDistPc, setMaxDistPc,
  maxMag, setMaxMag,
  dataMaxDistPc,
  allNotableStars, notableStars,
  selectedStarIndex,
  onSelectStar,
}) {
  const padRef = useRef();
  const dragging = useRef(false);

  const xFrac = (Math.log10(Math.max(maxDistPc, 1)) - LOG_MIN) / (LOG_MAX - LOG_MIN);
  const yFrac = 1 - (maxMag - MAG_MIN) / (MAG_MAX - MAG_MIN);
  const nakedEyeY = (1 - (6.0 - MAG_MIN) / (MAG_MAX - MAG_MIN)) * 100;

  const applyPointer = useCallback((e) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xf = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const yf = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setMaxDistPc(Math.min(Math.pow(10, LOG_MIN + xf * (LOG_MAX - LOG_MIN)), dataMaxDistPc));
    setMaxMag(MAG_MAX - yf * (MAG_MAX - MAG_MIN));
  }, [dataMaxDistPc, setMaxDistPc, setMaxMag]);

  const onDown = useCallback((e) => {
    dragging.current = true;
    padRef.current?.setPointerCapture(e.pointerId);
    applyPointer(e);
  }, [applyPointer]);

  const onMove = useCallback((e) => {
    if (!dragging.current) return;
    applyPointer(e);
  }, [applyPointer]);

  const onUp = useCallback((e) => {
    dragging.current = false;
    padRef.current?.releasePointerCapture(e.pointerId);
  }, []);

  const milestoneLines = useMemo(() =>
    DISTANCE_MILESTONES.map(m => ({
      ...m,
      xp: Math.max(0, Math.min(100, (Math.log10(m.pc) - LOG_MIN) / (LOG_MAX - LOG_MIN) * 100)),
    })),
  []);

  const activeMilestoneId = useMemo(() =>
    DISTANCE_MILESTONES.find(m =>
      Math.abs(Math.log10(maxDistPc) - Math.log10(m.pc)) < 0.08
    )?.id ?? null,
  [maxDistPc]);

  const starDots = useMemo(() => {
    const notableIdxSet = new Set(notableStars.map(s => s.idx));
    return allNotableStars.map(star => ({
      ...star,
      xp: Math.max(2, Math.min(98, (Math.log10(Math.max(star.dist, 0.1)) - LOG_MIN) / (LOG_MAX - LOG_MIN) * 100)),
      yp: Math.max(2, Math.min(98, (1 - (Math.max(MAG_MIN, Math.min(MAG_MAX, star.mag)) - MAG_MIN) / (MAG_MAX - MAG_MIN)) * 100)),
      inRange: star.dist <= maxDistPc && star.mag <= maxMag,
      isNotable: notableIdxSet.has(star.idx),
    }));
  }, [allNotableStars, notableStars, maxDistPc, maxMag]);

  const ly = (maxDistPc * 3.26156).toFixed(0);

  return (
    <div className="touchpad-wrapper">
      <div
        ref={padRef}
        className="virtual-touchpad"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {/* Naked-eye threshold — horizontal reference line at mag 6 */}
        <div className="pad-naked-eye-line" style={{ top: `${nakedEyeY}%` }} />

        {milestoneLines.map(m => (
          <div
            key={m.id}
            className={`pad-milestone-line${activeMilestoneId === m.id ? ' active' : ''}`}
            style={{ left: `${m.xp}%` }}
            title={`${m.label} — ${m.subtitle}`}
          >
            <span className="pad-milestone-label">{m.subtitle}</span>
          </div>
        ))}

        {starDots.map(star => (
          <button
            key={`${star.hip}-${star.name}`}
            className={`pad-star${star.inRange ? ' visible' : ''}${star.isNotable ? ' notable' : ''}${selectedStarIndex === star.idx ? ' selected' : ''}`}
            style={{ left: `${star.xp}%`, top: `${star.yp}%` }}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); onSelectStar(star); }}
          >
            <span className="pad-star-name">{star.name}</span>
          </button>
        ))}

        <div
          className="pad-cursor"
          style={{
            left: `${Math.max(1, Math.min(99, xFrac * 100))}%`,
            top:  `${Math.max(1, Math.min(99, yFrac * 100))}%`,
          }}
        />
      </div>

      <div className="pad-readout">
        <span>{Number(ly).toLocaleString()} ly</span>
        <span>mag ≤ {maxMag.toFixed(1)}</span>
      </div>

      <div className="pad-axis-labels">
        <span>bright ↓ · faint ↑</span>
        <span>near ← · far →</span>
      </div>
    </div>
  );
}

// ─── Highlights list (shared between tabs) ───────────────────────────────────
function HighlightsList({ notableStars, selectedStarIndex, onSelectHighlightedStar, emptyHint }) {
  return (
    <div className="control-group">
      <div className="control-label">⭐ Highlights in range</div>
      <ul className="notable-list">
        {notableStars.map(star => (
          <li key={`${star.hip}-${star.name}`}>
            <button
              className={`notable-btn${selectedStarIndex === star.idx ? ' active' : ''}`}
              onClick={() => onSelectHighlightedStar(star)}
              title={`Highlight ${star.name}`}
            >
              <span>{star.name}</span>
              <span>{(star.dist * 3.26156).toFixed(0)} ly</span>
            </button>
          </li>
        ))}
        {notableStars.length === 0 && (
          <li className="notable-empty">{emptyHint}</li>
        )}
      </ul>
    </div>
  );
}

// ─── Control Panel ────────────────────────────────────────────────────────────
function ControlPanel({
  colorMode, setColorMode,
  viewMode, setViewMode,
  maxMag, setMaxMag,
  timeOffset, setTimeOffset,
  maxDistPc, setMaxDistPc, dataMaxDistPc,
  allNotableStars, notableStars,
  selectedStarIndex,
  onSelectHighlightedStar,
  paused, setPaused,
  activeTab, setActiveTab,
}) {
  const timeYears = Math.round(timeOffset);
  const ly        = (maxDistPc * 3.26156).toFixed(0);
  const logVal    = Math.log10(maxDistPc);
  const logMin    = Math.log10(1);
  const logMax    = 5;
  const earthOnly = maxMag <= 6.1;

  return (
    <div className="control-panel">
      <div className="panel-header">
        <span className="panel-title">🌌 Stellar Atlas</span>
        <button
          className={`pause-btn${paused ? ' paused' : ''}`}
          onClick={() => setPaused(p => !p)}
          title={paused ? 'Resume animation' : 'Pause animation'}
        >{paused ? '▶' : '⏸'}</button>
      </div>

      <div className="panel-tabs">
        <button
          className={`tab-btn${activeTab === 'controls' ? ' active' : ''}`}
          onClick={() => setActiveTab('controls')}
        >Controls</button>
        <button
          className={`tab-btn${activeTab === 'universal' ? ' active' : ''}`}
          onClick={() => setActiveTab('universal')}
        >Universal</button>
      </div>

      {/* ── Controls tab: original layout preserved ── */}
      {activeTab === 'controls' && (
        <div className="tab-content">
          {/* Color mode */}
          <div className="control-group" title="Switch between distance colors and spectral colors.">
            <div className="control-label">Color Mode</div>
            <div className="toggle-row">
              <button
                className={`toggle-btn${colorMode === 'distance' ? ' active' : ''}`}
                onClick={() => setColorMode('distance')}
                title="Color stars by distance bands."
              >📏 Distance</button>
              <button
                className={`toggle-btn${colorMode === 'spectral' ? ' active' : ''}`}
                onClick={() => setColorMode('spectral')}
                title="Color stars by stellar class (B-V index)."
              >🌈 Spectral</button>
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
            <div className="legend-hint">Colors map percentile rank — equal star counts per band</div>
          )}

          {/* View mode */}
          <div className="control-group" title="Sphere keeps the celestial sphere view. Space shows true 3D star distances.">
            <div className="control-label">View Mode</div>
            <div className="toggle-row">
              <button
                className={`toggle-btn${viewMode === 'sphere' ? ' active' : ''}`}
                onClick={() => setViewMode('sphere')}
                title="Classic spherical sky map."
              >🟣 Sphere</button>
              <button
                className={`toggle-btn${viewMode === 'space' ? ' active' : ''}`}
                onClick={() => setViewMode('space')}
                title="3D star positions by distance, with smooth morph."
              >✨ Space</button>
            </div>
          </div>

          {/* Earth visibility toggle */}
          <div className="control-group" title="Show only stars typically visible to the naked eye from Earth (mag ≤ 6).">
            <div className="control-label">Visibility Filter</div>
            <div className="toggle-row">
              <button
                className={`toggle-btn wide-toggle${earthOnly ? ' active' : ''}`}
                onClick={() => setMaxMag(earthOnly ? MAG_MAX : 6.0)}
                title="Toggle naked-eye stars only."
              >
                {earthOnly ? '👁 Visible from Earth only' : '🌠 Show all stars'}
              </button>
            </div>
          </div>

          {/* Time slider */}
          <div className="control-group" title="Apply proper motion forward/backward in time (J2000 reference).">
            <div className="control-label">
              ⏱ Time: {timeYears >= 0 ? '+' : ''}{timeYears.toLocaleString()} yr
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
              📡 Max Distance: {Number(ly).toLocaleString()} ly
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
              {DISTANCE_MILESTONES.map(milestone => {
                const selected = Math.abs(Math.log10(maxDistPc) - Math.log10(milestone.pc)) < 0.04;
                return (
                  <button
                    key={milestone.id}
                    className={`milestone-btn${selected ? ' active' : ''}`}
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

          <HighlightsList
            notableStars={notableStars}
            selectedStarIndex={selectedStarIndex}
            onSelectHighlightedStar={onSelectHighlightedStar}
            emptyHint="Move distance slider higher to discover famous stars."
          />
        </div>
      )}

      {/* ── Universal tab: virtual touchpad ── */}
      {activeTab === 'universal' && (
        <div className="tab-content">
          <VirtualTouchpad
            maxDistPc={maxDistPc} setMaxDistPc={setMaxDistPc}
            maxMag={maxMag} setMaxMag={setMaxMag}
            dataMaxDistPc={dataMaxDistPc}
            allNotableStars={allNotableStars}
            notableStars={notableStars}
            selectedStarIndex={selectedStarIndex}
            onSelectStar={onSelectHighlightedStar}
          />

          <div className="control-row-pair">
            <div className="control-group control-group--half">
              <div className="control-label">View</div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn${viewMode === 'sphere' ? ' active' : ''}`}
                  onClick={() => setViewMode('sphere')}
                >🟣 Sphere</button>
                <button
                  className={`toggle-btn${viewMode === 'space' ? ' active' : ''}`}
                  onClick={() => setViewMode('space')}
                >✨ Space</button>
              </div>
            </div>

            <div className="control-group control-group--half">
              <div className="control-label">Color</div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn${colorMode === 'distance' ? ' active' : ''}`}
                  onClick={() => setColorMode('distance')}
                >📏</button>
                <button
                  className={`toggle-btn${colorMode === 'spectral' ? ' active' : ''}`}
                  onClick={() => setColorMode('spectral')}
                >🌈</button>
              </div>
            </div>
          </div>

          <div className="control-group" title="Apply proper motion forward/backward in time.">
            <div className="control-label">
              ⏱ Time: {timeYears >= 0 ? '+' : ''}{timeYears.toLocaleString()} yr
            </div>
            <input
              type="range"
              className="slider"
              min={-50000}
              max={50000}
              step={100}
              value={timeOffset}
              style={sliderStyle(timeOffset, -50000, 50000)}
              onChange={e => setTimeOffset(Number(e.target.value))}
            />
            <div className="slider-labels">
              <span>−50k yr</span>
              <button className="reset-btn" onClick={() => setTimeOffset(0)}>J2000</button>
              <span>+50k yr</span>
            </div>
          </div>

          <HighlightsList
            notableStars={notableStars}
            selectedStarIndex={selectedStarIndex}
            onSelectHighlightedStar={onSelectHighlightedStar}
            emptyHint="Drag the touchpad right to discover stars."
          />
        </div>
      )}
    </div>
  );
}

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

function BurningSun({ paused }) {
  const coreRef = useRef();
  const glowRef = useRef();

  useFrame((state, delta) => {
    if (!coreRef.current || !glowRef.current) return;
    const t = state.clock.elapsedTime;
    const pulse = 1 + Math.sin(t * 2.2) * 0.08;
    const flicker = 1 + Math.sin(t * 7.7) * 0.05;
    if (!paused) {
      coreRef.current.rotation.y += delta * 0.35;
      coreRef.current.rotation.x += delta * 0.12;
      glowRef.current.scale.setScalar(1.35 * pulse);
      coreRef.current.scale.setScalar(pulse);
    }
    coreRef.current.material.emissiveIntensity = 1.5 * flicker;
  });

  return (
    <group>
      <pointLight intensity={1.4} distance={3500} color="#ffbf4f" />
      <mesh ref={glowRef}>
        <sphereGeometry args={[13, 28, 28]} />
        <meshBasicMaterial color="#ff9d2f" transparent opacity={0.22} />
      </mesh>
      <mesh ref={coreRef}>
        <icosahedronGeometry args={[8, 4]} />
        <meshStandardMaterial color="#ffb347" emissive="#ff7a00" emissiveIntensity={1.5} roughness={0.32} metalness={0.05} />
      </mesh>
    </group>
  );
}

// ─── App ──────────────────────────────────────────────────────────────────────
export default function App() {
  const data = useStarData();

  const [colorMode, setColorMode] = useState('distance');
  const [viewMode, setViewMode] = useState('sphere');
  const [maxMag, setMaxMag] = useState(MAG_MAX);
  const [timeOffset, setTimeOffset] = useState(0);
  const [maxDistPc, setMaxDistPc] = useState(1e5);
  const [hoveredStar, setHoveredStar] = useState(null);
  const [selectedStarIndex, setSelectedStarIndex] = useState(null);
  const [paused, setPaused] = useState(false);
  const [isCameraInteracting, setIsCameraInteracting] = useState(false);
  const [activeTab, setActiveTab] = useState('controls');

  const dataMaxDistPc = data?.maxDistPc ?? 1e5;
  const clampedMaxDistPc = Math.max(1, Math.min(maxDistPc, dataMaxDistPc));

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
        idx: i, hip, name,
        dist: data.distPcs[i],
        mag:  data.mags[i],
        ci:   data.cis[i],
        pmra: data.pmRas[i],
        pmdec: data.pmDecs[i],
        ra:   data.raRads[i],
        dec:  data.decRads[i],
      });
    }
    found.sort((a, b) => a.mag - b.mag);
    return found;
  }, [data]);

  // All priority stars regardless of current filter — for touchpad dots
  const allNotableStars = useMemo(() => {
    if (!namedStars.length) return [];
    return namedStars.filter(star => {
      const lower = star.name.toLowerCase();
      return PRIORITY_STAR_NAMES.some(key => lower.includes(key));
    });
  }, [namedStars]);

  // Stars currently inside both distance and mag filters
  const notableStars = useMemo(() => {
    if (!namedStars.length) return [];
    const scored = [];
    for (const star of namedStars) {
      if (star.dist > clampedMaxDistPc) continue;
      if (star.mag > maxMag) continue;
      const lower = star.name.toLowerCase();
      const priority = PRIORITY_STAR_NAMES.some(key => lower.includes(key));
      const visible = star.mag <= 6.0;
      if (priority || visible) scored.push({ ...star, priority });
    }
    scored.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority ? -1 : 1;
      if (a.mag !== b.mag) return a.mag - b.mag;
      return a.dist - b.dist;
    });
    return scored.slice(0, 6);
  }, [namedStars, clampedMaxDistPc, maxMag]);

  const handleHover = useCallback((info) => setHoveredStar(info), []);
  const handleCameraInteractionChange = useCallback((active) => {
    setIsCameraInteracting(active);
    if (active) setHoveredStar(null);
  }, []);

  const handleSelectHighlightedStar = useCallback((star) => {
    setSelectedStarIndex(star.idx);
    setHoveredStar({
      idx: star.idx, name: star.name, dist: star.dist, mag: star.mag,
      ci: star.ci, hip: star.hip, pmra: star.pmra, pmdec: star.pmdec,
      ra: star.ra, dec: star.dec,
    });
  }, []);

  return (
    <div className="app">
      {!data && <LoadingScreen />}

      <Canvas
        camera={{ position: [0, 0, 600], fov: 60, near: 0.1, far: 40000 }}
        gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
        style={{ background: '#000008' }}
      >
        <CameraController
          mode={viewMode}
          paused={paused}
          onInteractionChange={handleCameraInteractionChange}
        />
        <BurningSun paused={paused} />

        {data && (
          <StarField
            data={data}
            colorMode={colorMode}
            viewMode={viewMode}
            timeOffset={timeOffset}
            maxDistPc={clampedMaxDistPc}
            maxMag={maxMag}
            selectedStarIndex={selectedStarIndex}
            hoverEnabled={!isCameraInteracting}
            onHoverStar={handleHover}
            paused={paused}
          />
        )}

        <Suspense fallback={null}>
          <SceneBloom />
        </Suspense>
      </Canvas>

      {data && (
        <ControlPanel
          colorMode={colorMode} setColorMode={setColorMode}
          viewMode={viewMode} setViewMode={setViewMode}
          maxMag={maxMag} setMaxMag={setMaxMag}
          timeOffset={timeOffset} setTimeOffset={setTimeOffset}
          maxDistPc={clampedMaxDistPc} setMaxDistPc={setMaxDistPc}
          dataMaxDistPc={dataMaxDistPc}
          allNotableStars={allNotableStars}
          notableStars={notableStars}
          selectedStarIndex={selectedStarIndex}
          onSelectHighlightedStar={handleSelectHighlightedStar}
          paused={paused} setPaused={setPaused}
          activeTab={activeTab} setActiveTab={setActiveTab}
        />
      )}

      <StarTooltip star={hoveredStar} />
    </div>
  );
}
