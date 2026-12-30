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
import { Canvas } from '@react-three/fiber';
import { useStarData } from './useStarData';

import { StarField } from './StarField';
import { CameraController } from './CameraController';
import { StarTooltip } from './StarTooltip';
import ControlPanel from './ControlPanel';
import { BurningSun } from './BurningSun';
import { MilkyWayBackdrop } from './MilkyWayBackdrop';
import { DeepSkyNebulae } from './DeepSkyNebulae';
import { DEEP_SKY_NEBULAE, computeNebulaLocalPosition } from './deepSkyCatalog';
import { WarpStreaks, MeteorShowerLayer } from './CelestialParticles';
import { ConstellationTooltip, IauConstellationTooltip, WikiPreview } from './Tooltips';
import { getStarColorRGB, rgbToCss } from './starColor';
import { buildConstellationModel } from './constellations';
import { IAU_CONSTELLATIONS, ZODIAC_CONSTELLATIONS } from './iauConstellations';
import { IAU_LINES_BY_ID } from './iauConstellationLines';
import { PRIORITY_STAR_NAMES, THEME_PRESETS } from './constants';
import { EXOPLANET_HIP_SET, getExoplanetHostByHip } from './exoplanets';
import {
  SKY_CULTURES,
  getSkyCultureById,
  buildHipToIndexMap,
  buildCultureLines,
} from './skyCultures';
import {
  getObserverDirection,
  isAboveObserverSky,
  isCoordinatesAboveObserverSky,
  toWikiTarget,
  encodePresetPayload,
  decodePresetPayload,
  sanitizeAppearance,
  buildIauStarIndexMap,
  buildEndpointIndices,
  capturePostcardPng,
} from './utils';

const SceneBloom = lazy(() => import('./SceneBloom'));

function isSafeWikiUrl(url, allowWikimedia = false) {
  if (typeof url !== 'string' || !url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'wikipedia.org' || host.endsWith('.wikipedia.org')) return true;
    if (allowWikimedia && (host === 'wikimedia.org' || host.endsWith('.wikimedia.org'))) return true;
    return false;
  } catch {
    return false;
  }
}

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

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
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

const StarScene = memo(function StarScene({
  viewMorph,
  hrDiagramMode,
  showExoplanets,
  showNebulae,
  onSelectNebula,
  showMeteors,
  activeMeteorShowerId,
  warpTrigger,
  anchorStarIndex,
  paused,
  reducedMotion,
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
  hoveredConstellationId,
  hoveredStarIndex,
  isCameraInteracting,
  suppressClickUntil,
  handleHover,
  handleSelectStar,
  handleSelectConstellation,
  handleHoverConstellation,
  handleBackgroundPress,
  backgroundColor,
  shimmerIntensity,
  starIntensity,
  constellationOpacity,
  sunScale,
  sunOpacity,
  milkyWayOpacity,
  isNightVision,
  colorGradingEnabled,
  toneMappingMode,
  themePreset,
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
  skyCultureAccentColor,
  onConstellationOffscreen,
  constellationTargetRef,
}) {
  return (
    <Canvas
      camera={{ position: [0, 0, 760], fov: 58, near: 0.1, far: 40000 }}
      gl={{ antialias: false, alpha: false, powerPreference: 'default', preserveDrawingBuffer: true }}
      raycaster={{ params: { Points: { threshold: 0.045 }, Line: { threshold: 0.022 } } }}
      style={{ background: backgroundColor, touchAction: 'none' }}
      onPointerMissed={handleBackgroundPress}
    >
      <CameraController
        paused={paused}
        onInteractionChange={handleCameraInteractionChange}
        onCameraPoseChange={handleCameraPoseChange}
        requestedPose={requestedCameraPose}
        constellationTargetRef={constellationTargetRef}
      />
      <MilkyWayBackdrop
        opacity={milkyWayOpacity}
        viewMorph={viewMorph}
        hrDiagramMode={hrDiagramMode}
        isNightVision={isNightVision}
        paused={paused || reducedMotion}
      />
      <DeepSkyNebulae
        showNebulae={showNebulae}
        viewMorph={viewMorph}
        hrDiagramMode={hrDiagramMode}
        maxDistPc={clampedMaxDistPc}
        catalogMaxDistPc={data?.maxDistPc ?? 1e5}
        observerSkyOnly={observerSkyOnly}
        observerDirection={observerDirection}
        isNightVision={isNightVision}
        paused={paused || reducedMotion}
        onSelectNebula={onSelectNebula}
      />
      <BurningSun
        paused={paused || reducedMotion}
        sunScale={sunScale}
        sunOpacity={hrDiagramMode ? 0 : sunOpacity}
        starIntensity={starIntensity}
      />
      <MeteorShowerLayer
        showMeteors={showMeteors}
        activeShowerId={activeMeteorShowerId}
        viewMorph={viewMorph}
        hrDiagramMode={hrDiagramMode}
        isNightVision={isNightVision}
        paused={paused || reducedMotion}
      />
      <WarpStreaks
        warpTrigger={warpTrigger}
        timeOffset={timeOffset}
        isNightVision={isNightVision}
        reducedMotion={reducedMotion}
      />

      {data && (
        <StarField
          data={data}
          colorMode={colorMode}
          viewMorph={viewMorph}
          hrDiagramMode={hrDiagramMode}
          showExoplanets={showExoplanets}
          anchorStarIndex={anchorStarIndex}
          timeOffset={timeOffset}
          maxDistPc={clampedMaxDistPc}
          visibleFromEarthOnly={visibleFromEarthOnly}
          observerSkyOnly={observerSkyOnly}
          observerDirection={observerDirection}
          constellationModel={constellationModel}
          showConstellations={showConstellations}
          selectedStarIndex={selectedStarIndex}
          selectedConstellationId={selectedConstellationId}
          hoveredConstellationId={hoveredConstellationId}
          hoveredStarIndex={hoveredStarIndex}
          hoverEnabled={!isCameraInteracting}
          suppressClickUntil={suppressClickUntil}
          onHoverStar={handleHover}
          onSelectStar={handleSelectStar}
          onSelectConstellation={handleSelectConstellation}
          onHoverConstellation={handleHoverConstellation}
          paused={paused}
          shimmerIntensity={reducedMotion ? 0 : shimmerIntensity}
          starIntensity={starIntensity}
          constellationOpacity={constellationOpacity}
          temperatureFilterEnabled={colorMode === 'spectral' && temperatureFilterEnabled}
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
          skyCultureAccentColor={skyCultureAccentColor}
          onConstellationOffscreen={onConstellationOffscreen}
          constellationTargetRef={constellationTargetRef}
        />
      )}

      <Suspense fallback={null}>
        <SceneBloom
          themePreset={themePreset}
          colorGradingEnabled={colorGradingEnabled}
          toneMappingMode={toneMappingMode}
        />
      </Suspense>
    </Canvas>
  );
});

// ─── App ──────────────────────────────────────────────────────────────────────
export default function App() {
  const data = useStarData();
  const presetPayloadFromUrl = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('preset');
    return raw ? decodePresetPayload(raw) : null;
  }, []);
  const presetSettings = presetPayloadFromUrl?.settings ?? {};
  const presetTarget = presetPayloadFromUrl?.target ?? null;

  const [colorMode, setColorMode] = useState(
    presetSettings.colorMode === 'spectral' ? 'spectral' : 'distance'
  );
  const [viewMorph, setViewMorph] = useState(
    Number.isFinite(presetSettings.viewMorph) ? clamp01(presetSettings.viewMorph) : 0
  );
  const [hrDiagramMode, setHrDiagramMode] = useState(
    Boolean(presetSettings.hrDiagramMode)
  );
  const [showExoplanets, setShowExoplanets] = useState(
    Boolean(presetSettings.showExoplanets)
  );
  const [showNebulae, setShowNebulae] = useState(
    presetSettings.showNebulae !== false
  );
  const [showMeteors, setShowMeteors] = useState(
    Boolean(presetSettings.showMeteors)
  );
  const [activeMeteorShowerId, setActiveMeteorShowerId] = useState(
    typeof presetSettings.activeMeteorShowerId === 'string'
      ? presetSettings.activeMeteorShowerId
      : 'perseids'
  );
  const [warpTrigger, setWarpTrigger] = useState(0);
  const [colorGradingEnabled, setColorGradingEnabled] = useState(
    presetSettings.colorGradingEnabled !== false
  );
  const [toneMappingMode, setToneMappingMode] = useState(
    typeof presetSettings.toneMappingMode === 'string'
      ? presetSettings.toneMappingMode
      : 'auto'
  );
  const [anchorStar, setAnchorStar] = useState(null);
  const [gyroEnabled, setGyroEnabled] = useState(false);
  const [gyroDirection, setGyroDirection] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const toastTimerRef = useRef(null);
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
  const [selectedConstellationId, setSelectedConstellationId] = useState(
    presetTarget?.kind === 'constellation' && typeof presetTarget.id === 'string'
      ? presetTarget.id
      : null
  );
  const [hoveredConstellationId, setHoveredConstellationId] = useState(null);
  const [selectedIauConstellationId, setSelectedIauConstellationId] = useState(
    typeof presetSettings.selectedIauConstellationId === 'string'
      ? presetSettings.selectedIauConstellationId
      : null
  );
  const [constellationOffscreen, setConstellationOffscreen] = useState(null);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [panelLayout, setPanelLayout] = useState(() => {
    try {
      const saved = window.localStorage.getItem('star-map-layout-v1');
      return saved === 'dock' ? 'dock' : 'sidebar';
    } catch {
      return 'sidebar';
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [iauQuery, setIauQuery] = useState('');
  const [iauHemisphere, setIauHemisphere] = useState('all');
  const [iauFamily, setIauFamily] = useState('all');
  const [iauOnlyZodiac, setIauOnlyZodiac] = useState(false);
  const [highlightAllZodiac, setHighlightAllZodiac] = useState(false);
  const [skyCulture, setSkyCulture] = useState(
    typeof presetSettings.skyCulture === 'string' && SKY_CULTURES.some((c) => c.id === presetSettings.skyCulture)
      ? presetSettings.skyCulture
      : 'iau'
  );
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
  const cameraPoseRef = useRef({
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
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => (
    typeof window !== 'undefined'
    && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  ));
  const [paused, setPaused] = useState(() => (
    typeof window !== 'undefined'
    && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  ));
  const [isCameraInteracting, setIsCameraInteracting] = useState(false);
  const shouldPersistAppearanceRef = useRef(!presetSettings.appearance);
  const [appearance, setAppearance] = useState(() => {
    let base = { ...THEME_PRESETS.classic, themePreset: 'classic' };
    try {
      const saved = window.localStorage.getItem('star-map-appearance-v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        base = {
          ...THEME_PRESETS.classic,
          ...sanitizeAppearance(parsed, THEME_PRESETS.classic),
          themePreset: parsed?.themePreset && THEME_PRESETS[parsed.themePreset]
            ? parsed.themePreset
            : 'classic',
        };
      }
    } catch {
      // Ignore malformed localStorage
    }
    if (presetSettings.appearance && typeof presetSettings.appearance === 'object') {
      return {
        ...base,
        ...sanitizeAppearance(presetSettings.appearance, base),
        themePreset: 'shared',
      };
    }
    return base;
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
  const [presetStarDismissed, setPresetStarDismissed] = useState(false);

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
    if (!shouldPersistAppearanceRef.current) return;
    window.localStorage.setItem('star-map-appearance-v1', JSON.stringify(appearance));
  }, [appearance]);

  useEffect(() => {
    window.localStorage.setItem('star-map-favorites-v1', JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    try {
      window.localStorage.setItem('star-map-layout-v1', panelLayout);
    } catch {
      // Ignore storage errors
    }
  }, [panelLayout]);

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
  const constellationModel = useMemo(() => buildConstellationModel(data), [data]);
  const constellationById = useMemo(
    () => new Map(constellationModel.constellations.map((entry) => [entry.id, entry])),
    [constellationModel]
  );
  const selectedConstellation = useMemo(
    () => (selectedConstellationId ? constellationById.get(selectedConstellationId) ?? null : null),
    [constellationById, selectedConstellationId]
  );
  const hoveredConstellation = useMemo(
    () => (
      hoveredConstellationId
        ? constellationById.get(hoveredConstellationId) ?? null
        : null
    ),
    [constellationById, hoveredConstellationId]
  );
  const activeConstellationHover = showConstellations ? hoveredConstellation : null;
  const activeConstellationTooltip = selectedConstellation ?? activeConstellationHover;
  const computedObserverDirection = useMemo(
    () => getObserverDirection(observerLocation.lat, observerLocation.lon, new Date(observerTimestamp)),
    [observerLocation.lat, observerLocation.lon, observerTimestamp]
  );
  const observerDirection = gyroEnabled && gyroDirection ? gyroDirection : computedObserverDirection;

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  }, []);

  useEffect(() => {
    if (!gyroEnabled) return undefined;
    function handleOrientation(event) {
      const alpha = ((event.alpha ?? 0) * Math.PI) / 180;
      const beta = ((event.beta ?? 45) * Math.PI) / 180;
      const gamma = ((event.gamma ?? 0) * Math.PI) / 180;
      const vx = Math.cos(beta) * Math.cos(alpha) + Math.sin(gamma) * 0.25;
      const vy = Math.cos(beta) * Math.sin(alpha);
      const vz = Math.sin(beta);
      const len = Math.hypot(vx, vy, vz) || 1;
      setGyroDirection([vx / len, vy / len, vz / len]);
    }
    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [gyroEnabled]);

  const handleToggleGyro = useCallback(async () => {
    if (gyroEnabled) {
      setGyroEnabled(false);
      setGyroDirection(null);
      showToast('AR Gyro Compass disabled');
      return;
    }
    try {
      if (
        typeof window !== 'undefined'
        && typeof window.DeviceOrientationEvent !== 'undefined'
        && typeof window.DeviceOrientationEvent.requestPermission === 'function'
      ) {
        const perm = await window.DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') {
          showToast('Gyroscope permission was not granted');
          return;
        }
      }
      setGyroEnabled(true);
      setObserverSkyOnly(true);
      showToast('🧭 AR Gyro Compass active — tilt device to steer horizon');
    } catch {
      showToast('Gyroscope unavailable on this device');
    }
  }, [gyroEnabled, showToast]);

  const activeSkyCulture = useMemo(() => getSkyCultureById(skyCulture), [skyCulture]);
  const activeCultureConstellations = useMemo(() => {
    if (activeSkyCulture.id === 'iau') return IAU_CONSTELLATIONS;
    return activeSkyCulture.constellations.map((entry) => ({
      ...entry,
      cultureLabel: activeSkyCulture.shortLabel,
      region: activeSkyCulture.region,
    }));
  }, [activeSkyCulture]);
  const selectedIauConstellation = useMemo(
    () => (
      selectedIauConstellationId
        ? activeCultureConstellations.find((entry) => entry.id === selectedIauConstellationId) ?? null
        : null
    ),
    [activeCultureConstellations, selectedIauConstellationId]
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

  const exoplanetStars = useMemo(() => {
    if (!data) return [];
    const found = [];
    const seenHip = new Set();
    for (let i = 0; i < data.count; i++) {
      const hip = Math.round(data.hipIds[i]);
      if (hip <= 0 || seenHip.has(hip) || !EXOPLANET_HIP_SET.has(hip)) continue;
      const host = getExoplanetHostByHip(hip);
      if (!host) continue;
      seenHip.add(hip);
      found.push({
        idx: i,
        hip,
        name: data.namesMap[hip] || host.systemName,
        dist: data.distPcs[i],
        mag: data.mags[i],
        ci: data.cis[i],
        pmra: data.pmRas[i],
        pmdec: data.pmDecs[i],
        ra: data.raRads[i],
        dec: data.decRads[i],
        host,
      });
    }
    found.sort((a, b) => a.dist - b.dist);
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

  const priorityStars = useMemo(() => {
    if (!namedStars.length) return [];
    const selected = [];
    for (const star of namedStars) {
      const lower = star.name.toLowerCase();
      if (PRIORITY_STAR_NAMES.some((key) => lower.includes(key))) selected.push(star);
    }
    selected.sort((a, b) => a.dist - b.dist);
    return selected.slice(0, 24);
  }, [namedStars]);

  const visibleStarCount = useMemo(() => {
    if (!data) return 0;
    let total = 0;
    for (let i = 0; i < data.count; i++) {
      if (data.distPcs[i] > clampedMaxDistPc) continue;
      if (visibleFromEarthOnly && data.mags[i] > 6.0) continue;
      if (
        observerSkyOnly &&
        !isCoordinatesAboveObserverSky(
          data.raRads[i],
          data.decRads[i],
          data.pmRas[i],
          data.pmDecs[i],
          timeOffset,
          observerDirection
        )
      ) {
        continue;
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
    const exoMatches = exoplanetStars
      .filter((star) => (
        star.host.systemName.toLowerCase().includes(query)
        || star.host.planets.some((p) => p.name.toLowerCase().includes(query))
      ))
      .slice(0, 3)
      .map((star) => ({
        type: 'star',
        id: `exo-${star.idx}`,
        label: `🪐 ${star.host.systemName}`,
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
    const iauConstellations = activeCultureConstellations
      .filter((entry) => (
        entry.name.toLowerCase().includes(query)
        || entry.abbr.toLowerCase().includes(query)
        || (entry.nativeName && entry.nativeName.toLowerCase().includes(query))
      ))
      .slice(0, 4)
      .map((entry) => ({
        type: 'iau-constellation',
        id: entry.id,
        label: entry.name,
        payload: entry,
      }));
    const nebulaMatches = DEEP_SKY_NEBULAE
      .filter((n) => (
        n.name.toLowerCase().includes(query)
        || n.catalogId.toLowerCase().includes(query)
        || n.kind.toLowerCase().includes(query)
      ))
      .slice(0, 3)
      .map((n) => ({
        type: 'nebula',
        id: n.id,
        label: `☁ ${n.catalogId} · ${n.name}`,
        payload: n,
      }));
    return [...stars, ...exoMatches, ...nebulaMatches, ...constellations, ...iauConstellations].slice(0, 9);
  }, [activeCultureConstellations, constellationModel.constellations, exoplanetStars, namedStars, searchQuery]);

  const iauResults = useMemo(() => {
    const query = iauQuery.trim().toLowerCase();
    return activeCultureConstellations.filter((entry) => {
      if (iauHemisphere !== 'all' && entry.hemisphere !== iauHemisphere) return false;
      if (activeSkyCulture.id === 'iau' && iauFamily !== 'all' && entry.family !== iauFamily) return false;
      if (activeSkyCulture.id === 'iau' && iauOnlyZodiac && !entry.zodiac) return false;
      if (!query) return true;
      return (
        entry.name.toLowerCase().includes(query)
        || entry.abbr.toLowerCase().includes(query)
        || (entry.nativeName && entry.nativeName.toLowerCase().includes(query))
      );
    });
  }, [activeCultureConstellations, activeSkyCulture.id, iauFamily, iauHemisphere, iauOnlyZodiac, iauQuery]);

  const hipToIndexMap = useMemo(() => buildHipToIndexMap(data), [data]);
  const cultureLines = useMemo(
    () => (
      activeSkyCulture.id === 'iau'
        ? null
        : buildCultureLines(activeSkyCulture.id, hipToIndexMap, data, selectedIauConstellationId)
    ),
    [activeSkyCulture.id, data, hipToIndexMap, selectedIauConstellationId]
  );

  // IAU constellation line buffers (static, computed once from module-level constant)
  const iauAllLineBufferBase = useMemo(() => {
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

  const iauSelectedLineBufferBase = useMemo(() => {
    if (!selectedIauConstellationId || activeSkyCulture.id !== 'iau') return null;
    const segs = IAU_LINES_BY_ID[selectedIauConstellationId];
    if (!segs?.length) return null;
    return new Float32Array(segs);
  }, [activeSkyCulture.id, selectedIauConstellationId]);

  const iauAllLineBuffer = cultureLines?.allPositions ?? iauAllLineBufferBase;
  const iauSelectedLineBuffer = cultureLines ? cultureLines.selectedPositions : iauSelectedLineBufferBase;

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

  const iauAllLineIndexPairsBase = useMemo(() => {
    if (!iauStarIndexMap) return null;
    const all = [];
    for (const segs of Object.values(IAU_LINES_BY_ID)) {
      for (let i = 0; i < segs.length; i++) all.push(segs[i]);
    }
    return buildEndpointIndices(all, iauStarIndexMap);
  }, [iauStarIndexMap]);

  const iauSelectedLineIndexPairsBase = useMemo(() => {
    if (!iauStarIndexMap || !selectedIauConstellationId || activeSkyCulture.id !== 'iau') return null;
    const segs = IAU_LINES_BY_ID[selectedIauConstellationId];
    return buildEndpointIndices(segs, iauStarIndexMap);
  }, [activeSkyCulture.id, iauStarIndexMap, selectedIauConstellationId]);

  const iauAllLineIndexPairs = cultureLines?.allIndexPairs ?? iauAllLineIndexPairsBase;
  const iauSelectedLineIndexPairs = cultureLines ? cultureLines.selectedIndexPairs : iauSelectedLineIndexPairsBase;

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

  const presetSelectedStar = useMemo(() => {
    if (!data || presetStarDismissed || presetTarget?.kind !== 'star') return null;
    let targetIdx = -1;
    if (Number.isFinite(presetTarget.hip) && presetTarget.hip > 0) {
      const targetHip = Math.round(presetTarget.hip);
      for (let i = 0; i < data.count; i++) {
        if (Math.round(data.hipIds[i]) === targetHip) {
          targetIdx = i;
          break;
        }
      }
    } else if (Number.isInteger(presetTarget.idx) && presetTarget.idx >= 0 && presetTarget.idx < data.count) {
      targetIdx = presetTarget.idx;
    }
    return targetIdx >= 0 ? buildStarInfo(targetIdx) : null;
  }, [data, presetStarDismissed, presetTarget, buildStarInfo]);

  const effectiveSelectedStar = selectedStar ?? presetSelectedStar;
  const selectedStarIndex = effectiveSelectedStar?.idx ?? null;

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
      setHoveredConstellationId(null);
      return;
    }
    setClickSuppressionUntil(performance.now() + 240);
  }, []);

  const handleCameraPoseChange = useCallback((pose) => {
    if (!pose || !Array.isArray(pose.position) || !Array.isArray(pose.target)) return;
    cameraPoseRef.current = {
      position: [...pose.position],
      target: [...pose.target],
    };
    if (requestedCameraPose) {
      setRequestedCameraPose(null);
    }
  }, [requestedCameraPose]);

  const handleSelectHighlightedStar = useCallback((star) => {
    setPresetStarDismissed(true);
    setSelectedStar(star);
    setSelectedConstellationId(null);
    setHoveredConstellationId(null);
    setSelectedIauConstellationId(null);
    setHoveredStar(null);
    registerObservation({
      kind: 'star',
      id: String(star.idx),
      label: star.name,
    });
  }, [registerObservation]);

  const handleFlyToStar = useCallback((star) => {
    if (!star) return;
    setHrDiagramMode(false);
    if (viewMorph < 0.85) {
      setViewMorph(1);
    }
    setSelectedIauConstellationId(null);
    setAnchorStar(star);
    setWarpTrigger((prev) => prev + 1);
    showToast(`🚀 Warped to ${star.name} (${(star.dist * 3.26156).toFixed(1)} ly from Sun)`);
    registerObservation({
      kind: 'warp',
      id: String(star.idx),
      label: `Warp: ${star.name}`,
    });
  }, [registerObservation, showToast, viewMorph]);

  const handleReturnToSun = useCallback(() => {
    setAnchorStar(null);
    setWarpTrigger((prev) => prev + 1);
    setRequestedCameraPose({
      position: [0, 0, 760],
      target: [0, 0, 0],
    });
    showToast('☀ Returned to Solar System perspective');
  }, [showToast]);

  const handleSelectConstellationFromScene = useCallback((constellation) => {
    setPresetStarDismissed(true);
    setSelectedConstellationId(constellation.id);
    setHoveredConstellationId(null);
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
    setPresetStarDismissed(true);
    setSelectedConstellationId(constellationId);
    setHoveredConstellationId(null);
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
    setPresetStarDismissed(true);
    setSelectedStar(null);
    setHoveredStar(null);
    setSelectedConstellationId(null);
    setHoveredConstellationId(null);
    setSelectedIauConstellationId(null);
    setClickSuppressionUntil(performance.now() + 250);
  }, []);

  const handleHoverConstellationFromScene = useCallback((constellation) => {
    const nextId = constellation?.id ?? null;
    setHoveredConstellationId((prev) => (prev === nextId ? prev : nextId));
    if (nextId) {
      setHoveredStar(null);
    }
  }, []);

  const handleSelectThemePreset = useCallback((presetId) => {
    const preset = THEME_PRESETS[presetId];
    if (!preset) return;
    shouldPersistAppearanceRef.current = true;
    setAppearance((prev) => ({
      ...prev,
      ...preset,
      themePreset: presetId,
    }));
  }, []);

  const handleSetAppearanceValue = useCallback((key, value) => {
    shouldPersistAppearanceRef.current = true;
    setAppearance((prev) => ({
      ...prev,
      [key]: value,
      themePreset: 'custom',
    }));
  }, []);

  const handleSelectSkyCulture = useCallback((nextCultureId) => {
    if (!SKY_CULTURES.some((c) => c.id === nextCultureId)) return;
    setSkyCulture(nextCultureId);
    setSelectedIauConstellationId(null);
    setConstellationOffscreen(null);
    setIauFamily('all');
    setIauOnlyZodiac(false);
    const chosen = getSkyCultureById(nextCultureId);
    showToast(`🌍 Sky Culture: ${chosen.label}`);
  }, [showToast]);

  const handleSelectIauConstellation = useCallback((constellation) => {
    if (!constellation) return;
    setPresetStarDismissed(true);
    setSelectedIauConstellationId(constellation.id);
    setConstellationOffscreen(null);
    setSelectedStar(null);
    setSelectedConstellationId(null);
    setHoveredConstellationId(null);
    registerObservation({
      kind: 'constellation',
      id: `${activeSkyCulture.id}-${constellation.id}`,
      label: `${constellation.name} (${activeSkyCulture.shortLabel})`,
    });
    // Camera pan is handled in StarField.jsx where rotRef (group Y rotation) is accessible
  }, [activeSkyCulture.id, activeSkyCulture.shortLabel, registerObservation]);

  const handleConstellationOffscreen = useCallback((info) => {
    setConstellationOffscreen(info);
  }, []);

  const handleSelectNebula = useCallback((nebula) => {
    if (!nebula) return;
    setHrDiagramMode(false);
    setShowNebulae(true);
    const localPos = computeNebulaLocalPosition(nebula, viewMorph, 0, dataMaxDistPc);
    const len = Math.hypot(localPos[0], localPos[1], localPos[2]) || 1;
    const camDist = viewMorph >= 0.5 ? 1150 : 760;
    const nx = localPos[0] / len;
    const ny = localPos[1] / len;
    const nz = localPos[2] / len;
    setRequestedCameraPose({
      position: [nx * camDist, ny * camDist, nz * camDist],
      target: viewMorph >= 0.5
        ? [localPos[0] * 500 * 0.65, localPos[1] * 500 * 0.65, localPos[2] * 500 * 0.65]
        : [0, 0, 0],
    });
    showToast(`☁ ${nebula.catalogId} ${nebula.name} — ${nebula.kind} (${Math.round(nebula.distPc * 3.26156).toLocaleString()} ly)`);
  }, [dataMaxDistPc, showToast, viewMorph]);

  const handleSelectSearchResult = useCallback((result) => {
    if (result.type === 'star' && result.payload) {
      handleSelectHighlightedStar(result.payload);
    } else if (result.type === 'nebula' && result.payload) {
      handleSelectNebula(result.payload);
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
    handleSelectNebula,
  ]);

  const handleToggleFavoriteStar = useCallback((star) => {
    if (!star) return;
    setFavorites((prev) => {
      const exists = prev.stars.some((entry) => entry.hip === star.hip);
      const stars = exists
        ? prev.stars.filter((entry) => entry.hip !== star.hip)
        : [...prev.stars, { hip: star.hip, name: star.name }];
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
      const rawPageUrl = payload.content_urls?.desktop?.page;
      const safePageUrl = isSafeWikiUrl(rawPageUrl, false) ? rawPageUrl : fallbackUrl;
      const rawThumbUrl = payload.thumbnail?.source;
      const safeThumbUrl = isSafeWikiUrl(rawThumbUrl, true) ? rawThumbUrl : null;
      setWikiPreview({
        title: payload.title || String(label || '').trim() || 'Wikipedia',
        url: safePageUrl,
        extract: payload.extract || '',
        thumbnail: safeThumbUrl,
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
      camera: cameraPoseRef.current,
      settings: {
        colorMode,
        viewMorph: Number(viewMorph.toFixed(2)),
        hrDiagramMode,
        showExoplanets,
        showNebulae,
        showMeteors,
        activeMeteorShowerId,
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
        skyCulture,
        colorGradingEnabled,
        toneMappingMode,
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
      navigator.clipboard.writeText(text).then(() => {
        showToast('🔗 Share link copied to clipboard');
      }).catch((error) => {
        console.warn('Copy failed:', error);
      });
    }
  }, [
    appearance,
    clampedMaxDistPc,
    colorMode,
    hrDiagramMode,
    showExoplanets,
    showNebulae,
    showMeteors,
    activeMeteorShowerId,
    observerSkyOnly,
    selectedIauConstellationId,
    skyCulture,
    colorGradingEnabled,
    toneMappingMode,
    showConstellations,
    distanceSliderReversed,
    temperatureFilterEnabled,
    safeTemperatureMinK,
    safeTemperatureMaxK,
    showToast,
    timeOffset,
    viewMorph,
    visibleFromEarthOnly,
  ]);

  const activeStar = activeConstellationTooltip || selectedIauConstellation
    ? null
    : (effectiveSelectedStar ?? hoveredStar);
  const activeStarConstellation = useMemo(() => {
    if (!activeStar || activeStar.idx == null) return null;
    const constellationId = constellationModel.starToConstellation[activeStar.idx];
    if (!constellationId) return null;
    return constellationById.get(constellationId) ?? null;
  }, [activeStar, constellationById, constellationModel.starToConstellation]);

  const activeConstellationStars = useMemo(() => {
    if (!activeConstellationTooltip) return [];
    return activeConstellationTooltip.starIndexes
      .map((idx) => buildStarInfo(idx))
      .filter(Boolean);
  }, [activeConstellationTooltip, buildStarInfo]);

  const activeTooltipAccent = useMemo(() => {
    if (!data || !activeStar) return null;
    return rgbToCss(getStarColorRGB(colorMode, data, activeStar.idx));
  }, [colorMode, data, activeStar]);
  const isActiveStarFavorite = useMemo(
    () => Boolean(activeStar && favorites.stars.some((entry) => entry.hip === activeStar.hip)),
    [activeStar, favorites.stars]
  );
  const isSelectedConstellationFavorite = useMemo(
    () => Boolean(
      selectedConstellation
      && favorites.constellations.some((entry) => entry.id === selectedConstellation.id)
    ),
    [favorites.constellations, selectedConstellation]
  );
  const favoriteItems = useMemo(() => {
    const starItems = favorites.stars
      .map((entry) => {
        const star = namedStars.find((candidate) => candidate.hip === entry.hip);
        if (!star) return null;
        return {
          type: 'star',
          id: String(star.hip),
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
  const observerLocationLabel = gyroEnabled
    ? '🧭 AR Gyro Compass steering observer zenith in real time.'
    : observerLocation.source === 'geolocation'
      ? `Using ${observerLocation.label} for current visible sky.`
      : observerLocation.label;

  const isNightVision = appearance.themePreset === 'nightvision';

  const handleSetColorMode = useCallback((nextMode) => {
    setColorMode(nextMode);
    if (nextMode !== 'spectral' && temperatureFilterEnabled) {
      setTemperatureFilterEnabled(false);
      showToast('Temperature filter cleared in Distance mode');
    }
  }, [showToast, temperatureFilterEnabled]);

  const handleCapturePostcard = useCallback(async () => {
    const glCanvas = document.querySelector('.app canvas');
    if (!glCanvas) return;
    if (document.fonts?.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 400)),
      ]);
    }
    const focusName = activeStar?.name
      || selectedConstellation?.label
      || selectedIauConstellation?.name
      || (anchorStar ? `Perspective: ${anchorStar.name}` : 'All-Sky Stellar Atlas');
    const modeLabel = hrDiagramMode
      ? 'Hertzsprung–Russell Diagram'
      : viewMorph >= 0.75
        ? '3D Space Mode'
        : viewMorph <= 0.15
          ? 'Celestial Sphere'
          : `Hybrid Morph (${Math.round(viewMorph * 100)}%)`;
    const yr = Math.round(timeOffset);
    const epochLabel = yr === 0 ? 'J2000.0' : `J2000 ${yr > 0 ? '+' : ''}${yr.toLocaleString()} yr`;
    const ok = capturePostcardPng({
      canvas: glCanvas,
      title: focusName,
      subtitle: `${modeLabel} · ${colorMode === 'spectral' ? 'Spectral' : 'Distance'} · HYG v3.8 (CC BY-SA)`,
      metaLeft: `${visibleStarCount.toLocaleString()} stars · ${Math.round(clampedMaxDistPc * 3.26156).toLocaleString()} ly`,
      metaRight: epochLabel,
      backgroundColor: appearance.backgroundColor,
      isNightVision,
    });
    if (ok) {
      showToast('📸 Postcard PNG downloaded!');
    }
  }, [
    activeStar,
    anchorStar,
    appearance.backgroundColor,
    clampedMaxDistPc,
    colorMode,
    hrDiagramMode,
    isNightVision,
    selectedConstellation,
    selectedIauConstellation,
    showToast,
    timeOffset,
    viewMorph,
    visibleStarCount,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    function handleChange(event) {
      setPrefersReducedMotion(event.matches);
    }
    mq.addEventListener?.('change', handleChange);
    return () => {
      mq.removeEventListener?.('change', handleChange);
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key !== 'Escape') return;
      if (wikiPreview) {
        setWikiPreview(null);
      } else if (selectedStar || selectedConstellationId || selectedIauConstellationId || hoveredStar) {
        handleClearFocus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleClearFocus, hoveredStar, selectedConstellationId, selectedIauConstellationId, selectedStar, wikiPreview]);

  return (
    <div className={`app${isNightVision ? ' night-vision-mode' : ''}`} data-layout={panelLayout}>
      {!data && webglStatus.supported && <LoadingScreen />}

      <button
        className={`panel-toggle-btn ${panelCollapsed ? 'collapsed' : 'expanded'}`}
        aria-expanded={!panelCollapsed}
        aria-controls="stellar-control-panel"
        onClick={() => setPanelCollapsed((prev) => !prev)}
      >
        {panelCollapsed ? 'Show Panel' : 'Hide Panel'}
      </button>

      {anchorStar && (
        <div className="perspective-hud-banner">
          <span>
            🚀 Viewing from <strong>{anchorStar.name}</strong> ({(anchorStar.dist * 3.26156).toFixed(1)} ly from Sun)
          </span>
          <button className="perspective-return-btn" onClick={handleReturnToSun}>
            ☀ Return to Sun
          </button>
        </div>
      )}

      {!anchorStar && hrDiagramMode && (
        <div className="perspective-hud-banner hr-banner">
          <span>
            📊 <strong>Hertzsprung–Russell Diagram</strong> · Temperature (B−V) vs. Luminosity
          </span>
          <button className="perspective-return-btn" onClick={() => setHrDiagramMode(false)}>
            Return to Sky
          </button>
        </div>
      )}

      {toastMessage && (
        <div className="toast-pill" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}

      {webglStatus.checked && !webglStatus.supported ? (
        <WebGLFallback reason={webglStatus.reason} />
      ) : (
        <StarScene
          viewMorph={viewMorph}
          hrDiagramMode={hrDiagramMode}
          showExoplanets={showExoplanets}
          showNebulae={showNebulae}
          onSelectNebula={handleSelectNebula}
          showMeteors={showMeteors}
          activeMeteorShowerId={activeMeteorShowerId}
          warpTrigger={warpTrigger}
          anchorStarIndex={anchorStar?.idx ?? null}
          paused={paused}
          reducedMotion={prefersReducedMotion}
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
          hoveredConstellationId={hoveredConstellationId}
          hoveredStarIndex={hoveredStar?.idx ?? null}
          isCameraInteracting={isCameraInteracting}
          suppressClickUntil={clickSuppressionUntil}
          handleHover={handleHover}
          handleSelectStar={handleSelectHighlightedStar}
          handleSelectConstellation={handleSelectConstellationFromScene}
          handleHoverConstellation={handleHoverConstellationFromScene}
          handleBackgroundPress={handleClearFocus}
          backgroundColor={appearance.backgroundColor}
          shimmerIntensity={appearance.shimmerIntensity}
          starIntensity={appearance.starIntensity}
          constellationOpacity={appearance.constellationOpacity}
          sunScale={appearance.sunScale}
          sunOpacity={appearance.sunOpacity}
          milkyWayOpacity={appearance.milkyWayOpacity ?? 0.72}
          isNightVision={isNightVision}
          colorGradingEnabled={colorGradingEnabled}
          toneMappingMode={toneMappingMode}
          themePreset={appearance.themePreset}
          temperatureFilterEnabled={colorMode === 'spectral' && temperatureFilterEnabled}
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
          skyCultureAccentColor={activeSkyCulture.accentColor}
          onConstellationOffscreen={handleConstellationOffscreen}
          constellationTargetRef={constellationTargetRef}
        />
      )}

      {data && webglStatus.supported && !panelCollapsed && (
        <ControlPanel
          colorMode={colorMode} setColorMode={handleSetColorMode}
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
          priorityStars={priorityStars}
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
          skyCulture={skyCulture}
          onSelectSkyCulture={handleSelectSkyCulture}
          hrDiagramMode={hrDiagramMode}
          setHrDiagramMode={setHrDiagramMode}
          showExoplanets={showExoplanets}
          setShowExoplanets={setShowExoplanets}
          showNebulae={showNebulae}
          setShowNebulae={setShowNebulae}
          onSelectNebula={handleSelectNebula}
          showMeteors={showMeteors}
          setShowMeteors={setShowMeteors}
          activeMeteorShowerId={activeMeteorShowerId}
          setActiveMeteorShowerId={setActiveMeteorShowerId}
          exoplanetStars={exoplanetStars}
          gyroEnabled={gyroEnabled}
          onToggleGyro={handleToggleGyro}
          onCapturePostcard={handleCapturePostcard}
          colorGradingEnabled={colorGradingEnabled}
          setColorGradingEnabled={setColorGradingEnabled}
          toneMappingMode={toneMappingMode}
          setToneMappingMode={setToneMappingMode}
          panelLayout={panelLayout}
          setPanelLayout={setPanelLayout}
        />
      )}

      {webglStatus.supported && activeConstellationTooltip && (
        <ConstellationTooltip
          constellation={activeConstellationTooltip}
          starsInConstellation={activeConstellationStars}
          mode={selectedConstellation ? 'selected' : 'hovered'}
          onClearFocus={selectedConstellation ? handleClearFocus : null}
          isFavorite={selectedConstellation ? isSelectedConstellationFavorite : false}
          onToggleFavorite={selectedConstellation ? handleToggleFavoriteConstellation : null}
          onShareTarget={selectedConstellation ? handleShareTarget : null}
          onOpenWiki={handleOpenWiki}
          onCapturePostcard={handleCapturePostcard}
        />
      )}

      {webglStatus.supported && !activeConstellationTooltip && (
        <StarTooltip
          star={activeStar}
          accentColor={activeTooltipAccent}
          constellation={activeStarConstellation}
          onHighlightConstellation={handleHighlightConstellation}
          onClearFocus={effectiveSelectedStar ? handleClearFocus : null}
          isFavorite={isActiveStarFavorite}
          onToggleFavorite={handleToggleFavoriteStar}
          onOpenWiki={handleOpenWiki}
          onShareTarget={handleShareTarget}
          anchorStar={anchorStar}
          onFlyToStar={handleFlyToStar}
          onReturnToSun={handleReturnToSun}
          onCapturePostcard={handleCapturePostcard}
        />
      )}

      {webglStatus.supported && !selectedConstellation && selectedIauConstellation && (
        <IauConstellationTooltip
          constellation={selectedIauConstellation}
          onOpenWiki={handleOpenWiki}
          onClearFocus={handleClearFocus}
          onCapturePostcard={handleCapturePostcard}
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
            const pos = cameraPoseRef.current.position;
            const camDist = Math.sqrt(
              pos[0] ** 2 +
              pos[1] ** 2 +
              pos[2] ** 2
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
        onOpenExternal={(url) => {
          if (isSafeWikiUrl(url, false)) {
            window.open(url, '_blank', 'noopener,noreferrer');
          }
        }}
      />
    </div>
  );
}
