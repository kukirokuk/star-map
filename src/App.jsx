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
import { useStarData } from './useStarData';
import { StarField } from './StarField';
import { CameraController } from './CameraController';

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
      <div className="tooltip-row">
        <span>Distance</span>
        <span>
          {ly} ly ({star.dist.toFixed(1)} pc)
        </span>
      </div>
      <div className="tooltip-row">
        <span>Brightness</span>
        <span>m {star.mag.toFixed(2)} / M {absMag.toFixed(2)}</span>
      </div>
      <div className="tooltip-row">
        <span>Spectral</span>
        <span className={`spec-${spec}`}>
          {spec} (B-V {star.ci.toFixed(2)})
        </span>
      </div>
      {temp && (
        <div className="tooltip-row">
          <span>Estimated temp</span>
          <span>{Math.round(temp).toLocaleString()} K</span>
        </div>
      )}
      <div className="tooltip-row">
        <span>Sky position</span>
        <span>
          {formatRa(star.ra)} / {formatDec(star.dec)}
        </span>
      </div>
      <div className="tooltip-row">
        <span>Proper motion</span>
        <span>{pmTotal.toFixed(1)} mas/yr</span>
      </div>
      <div className="tooltip-row">
        <span>Visibility</span>
        <span>{visibilityHint(star.mag)}</span>
      </div>
      {star.hip > 0 && (
        <div className="tooltip-row">
          <span>HIP ID</span>
          <span>{star.hip}</span>
        </div>
      )}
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
  viewMode, setViewMode,
  visibleFromEarthOnly, setVisibleFromEarthOnly,
  timeOffset, setTimeOffset,
  maxDistPc, setMaxDistPc, dataMaxDistPc,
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

  return (
    <div className="control-panel">
      <div className="panel-title">
        🌌 Stellar Atlas
        <button
          className={`pause-btn ${paused ? 'paused' : ''}`}
          onClick={() => setPaused(p => !p)}
          title={paused ? 'Resume animation' : 'Pause animation'}
        >{paused ? '▶' : '⏸'}</button>
      </div>

      {/* Color mode */}
      <div className="control-group" title="Switch between distance colors and spectral colors.">
        <div className="control-label">Color Mode</div>
        <div className="toggle-row">
          <button
            className={`toggle-btn ${colorMode === 'distance' ? 'active' : ''}`}
            onClick={() => setColorMode('distance')}
            title="Color stars by distance bands."
          >📏 Distance</button>
          <button
            className={`toggle-btn ${colorMode === 'spectral' ? 'active' : ''}`}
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
        <div className="legend-hint">
          Colors map percentile rank — equal star counts per band
        </div>
      )}

      {/* View mode */}
      <div className="control-group" title="Sphere keeps the celestial sphere view. Space shows true 3D star distances.">
        <div className="control-label">View Mode</div>
        <div className="toggle-row">
          <button
            className={`toggle-btn ${viewMode === 'sphere' ? 'active' : ''}`}
            onClick={() => setViewMode('sphere')}
            title="Classic spherical sky map."
          >🟣 Sphere</button>
          <button
            className={`toggle-btn ${viewMode === 'space' ? 'active' : ''}`}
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
            className={`toggle-btn wide-toggle ${visibleFromEarthOnly ? 'active' : ''}`}
            onClick={() => setVisibleFromEarthOnly((prev) => !prev)}
            title="Toggle naked-eye stars only."
          >
            {visibleFromEarthOnly ? '👁 Visible from Earth only' : '🌠 Show all stars'}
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
        <div className="control-label">⭐ Highlights in range</div>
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
        <meshStandardMaterial
          color="#ffb347"
          emissive="#ff7a00"
          emissiveIntensity={1.5}
          roughness={0.32}
          metalness={0.05}
        />
      </mesh>
    </group>
  );
}

const StarScene = memo(function StarScene({
  viewMode,
  paused,
  handleCameraInteractionChange,
  data,
  colorMode,
  timeOffset,
  clampedMaxDistPc,
  visibleFromEarthOnly,
  selectedStarIndex,
  isCameraInteracting,
  handleHover,
}) {
  return (
    <Canvas
      camera={{ position: [0, 0, 600], fov: 60, near: 0.1, far: 40000 }}
      gl={{ antialias: false, alpha: false, powerPreference: 'default' }}
      raycaster={{ params: { Points: { threshold: 0.18 } } }}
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
          visibleFromEarthOnly={visibleFromEarthOnly}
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
  );
});

// ─── App ──────────────────────────────────────────────────────────────────────
export default function App() {
  const data = useStarData();

  const [colorMode, setColorMode] = useState('distance');
  const [viewMode, setViewMode] = useState('sphere');
  const [visibleFromEarthOnly, setVisibleFromEarthOnly] = useState(false);
  const [timeOffset, setTimeOffset] = useState(0);
  const [maxDistPc, setMaxDistPc] = useState(1e5);
  const [hoveredStar, setHoveredStar] = useState(null);
  const [selectedStarIndex, setSelectedStarIndex] = useState(null);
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
  }, [namedStars, clampedMaxDistPc, visibleFromEarthOnly]);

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
    setSelectedStarIndex(star.idx);
    setHoveredStar({
      idx: star.idx,
      name: star.name,
      dist: star.dist,
      mag: star.mag,
      ci: star.ci,
      hip: star.hip,
      pmra: star.pmra,
      pmdec: star.pmdec,
      ra: star.ra,
      dec: star.dec,
    });
  }, []);

  return (
    <div className="app">
      {!data && webglStatus.supported && <LoadingScreen />}

      {webglStatus.checked && !webglStatus.supported ? (
        <WebGLFallback reason={webglStatus.reason} />
      ) : (
        <StarScene
          viewMode={viewMode}
          paused={paused}
          handleCameraInteractionChange={handleCameraInteractionChange}
          data={data}
          colorMode={colorMode}
          timeOffset={timeOffset}
          clampedMaxDistPc={clampedMaxDistPc}
          visibleFromEarthOnly={visibleFromEarthOnly}
          selectedStarIndex={selectedStarIndex}
          isCameraInteracting={isCameraInteracting}
          handleHover={handleHover}
        />
      )}

      {data && webglStatus.supported && (
        <MemoControlPanel
          colorMode={colorMode} setColorMode={setColorMode}
          viewMode={viewMode} setViewMode={setViewMode}
          visibleFromEarthOnly={visibleFromEarthOnly}
          setVisibleFromEarthOnly={setVisibleFromEarthOnly}
          timeOffset={timeOffset} setTimeOffset={setTimeOffset}
          maxDistPc={clampedMaxDistPc} setMaxDistPc={setMaxDistPc}
          dataMaxDistPc={dataMaxDistPc}
          notableStars={notableStars}
          selectedStarIndex={selectedStarIndex}
          onSelectHighlightedStar={handleSelectHighlightedStar}
          paused={paused} setPaused={setPaused}
        />
      )}

      {webglStatus.supported && <StarTooltip star={hoveredStar} />}
    </div>
  );
}
