import { useCallback, useMemo, useRef, useState, memo } from 'react';
import { DISTANCE_MILESTONES, THEME_PRESETS } from './constants';
import { IAU_FAMILIES, ZODIAC_CONSTELLATIONS } from './iauConstellations';
import { SKY_CULTURES, getSkyCultureById } from './skyCultures';
import { DEEP_SKY_NEBULAE } from './deepSkyCatalog';
import { METEOR_SHOWERS } from './meteorCatalog';

function sliderStyle(val, min, max) {
  const pct = ((val - min) / (max - min)) * 100;
  return {
    background: `linear-gradient(to right, var(--accent) ${pct}%, rgba(25, 39, 79, 0.9) ${pct}%)`,
  };
}

const LOG_MIN = Math.log10(1);
const LOG_MAX = 5;

const TABS = [
  { id: 'explore', label: 'Explore', hint: 'View mode, color palette, distance touchpad, and filters.' },
  { id: 'timesky', label: 'Time & Sky', hint: 'Epoch scrubber, observer horizon, AR gyro, and animation.' },
  { id: 'overlays', label: 'Overlays', hint: 'Themes, sky cultures, constellations, nebulae, exoplanets, and postcard export.' },
];

const plural = (count, singular, pluralForm = `${singular}s`) => (
  `${count.toLocaleString()} ${count === 1 ? singular : pluralForm}`
);

function UniversalTouchpad({
  maxDistPc,
  setMaxDistPc,
  dataMaxDistPc,
  viewMorph,
  setViewMorph,
  priorityStars,
  selectedStarIndex,
  onSelectHighlightedStar,
}) {
  const padRef = useRef(null);
  const draggingRef = useRef(false);

  const applyPointer = useCallback((event) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xFrac = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const yFrac = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    setMaxDistPc(Math.min(Math.pow(10, LOG_MIN + xFrac * (LOG_MAX - LOG_MIN)), dataMaxDistPc));
    setViewMorph(Math.max(0, Math.min(1, 1 - yFrac)));
  }, [dataMaxDistPc, setMaxDistPc, setViewMorph]);

  const handlePointerDown = useCallback((event) => {
    draggingRef.current = true;
    padRef.current?.setPointerCapture(event.pointerId);
    applyPointer(event);
  }, [applyPointer]);

  const handlePointerMove = useCallback((event) => {
    if (!draggingRef.current) return;
    applyPointer(event);
  }, [applyPointer]);

  const handlePointerUp = useCallback((event) => {
    draggingRef.current = false;
    if (padRef.current?.hasPointerCapture(event.pointerId)) {
      padRef.current.releasePointerCapture(event.pointerId);
    }
  }, []);

  const milestoneLines = useMemo(() => (
    DISTANCE_MILESTONES.map((milestone) => ({
      ...milestone,
      xPercent: Math.max(0, Math.min(100, (
        (Math.log10(milestone.pc) - LOG_MIN) / (LOG_MAX - LOG_MIN)
      ) * 100)),
    }))
  ), []);

  const activeMilestoneId = useMemo(() => (
    DISTANCE_MILESTONES.find(
      (milestone) => Math.abs(Math.log10(maxDistPc) - Math.log10(milestone.pc)) < 0.08
    )?.id ?? null
  ), [maxDistPc]);

  const minMag = useMemo(() => (
    priorityStars.length ? Math.min(...priorityStars.map((star) => star.mag)) : -1.5
  ), [priorityStars]);

  const maxMag = useMemo(() => (
    priorityStars.length ? Math.max(...priorityStars.map((star) => star.mag)) : 6.5
  ), [priorityStars]);

  const starDots = useMemo(() => (
    priorityStars.map((star) => {
      const normalizedDist = (Math.log10(Math.max(star.dist, 0.1)) - LOG_MIN) / (LOG_MAX - LOG_MIN);
      const normalizedMag = (star.mag - minMag) / Math.max(0.001, maxMag - minMag);
      return {
        ...star,
        xPercent: Math.max(2, Math.min(98, normalizedDist * 100)),
        yPercent: Math.max(6, Math.min(94, normalizedMag * 100)),
        inRange: star.dist <= maxDistPc,
      };
    })
  ), [maxDistPc, maxMag, minMag, priorityStars]);

  const cursorX = ((Math.log10(Math.max(maxDistPc, 1)) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 100;
  const cursorY = (1 - viewMorph) * 100;
  const ly = (maxDistPc * 3.26156).toFixed(0);

  return (
    <div className="universal-touchpad-shell">
      <div
        ref={padRef}
        className="universal-touchpad"
        role="region"
        aria-label="2D distance and view depth touchpad"
        title="Drag inside this map to control distance (left↔right) and view depth (up↕down)."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {milestoneLines.map((milestone) => (
          <div
            key={milestone.id}
            className={`universal-line${activeMilestoneId === milestone.id ? ' active' : ''}`}
            style={{ left: `${milestone.xPercent}%` }}
          >
            <span className="universal-line-label">{milestone.subtitle}</span>
          </div>
        ))}

        {starDots.map((star) => (
          <button
            key={`${star.hip}-${star.name}`}
            type="button"
            className={`universal-star-dot${star.inRange ? ' in-range' : ''}${selectedStarIndex === star.idx ? ' selected' : ''}`}
            style={{ left: `${star.xPercent}%`, top: `${star.yPercent}%` }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onSelectHighlightedStar(star);
            }}
            title={star.name}
          >
            <span className="universal-star-name" dir="auto">{star.name}</span>
          </button>
        ))}

        <div
          className="universal-cursor"
          style={{
            left: `${Math.max(1, Math.min(99, cursorX))}%`,
            top: `${Math.max(1, Math.min(99, cursorY))}%`,
          }}
        />
      </div>

      <div className="universal-readout">
        <span>{Number(ly).toLocaleString()} ly</span>
        <span>{viewMorph >= 0.5 ? 'Space-bias' : 'Sphere-bias'}</span>
      </div>
      <div className="universal-axis">
        <span>Sphere ↓ · Space ↑</span>
        <span>Near ← · Far →</span>
      </div>
    </div>
  );
}

export default memo(function ControlPanel({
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
  priorityStars,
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
  skyCulture = 'iau',
  onSelectSkyCulture,
  hrDiagramMode = false,
  setHrDiagramMode,
  showExoplanets = false,
  setShowExoplanets,
  showNebulae = true,
  setShowNebulae,
  onSelectNebula,
  showMeteors = false,
  setShowMeteors,
  activeMeteorShowerId = 'perseids',
  setActiveMeteorShowerId,
  exoplanetStars = [],
  gyroEnabled = false,
  onToggleGyro,
  onCapturePostcard,
  colorGradingEnabled = true,
  setColorGradingEnabled,
  toneMappingMode = 'auto',
  setToneMappingMode,
  panelLayout = 'sidebar',
  setPanelLayout,
}) {
  const [activeTab, setActiveTab] = useState('explore');
  const [savedOpen, setSavedOpen] = useState(false);
  const tabButtonRefs = useRef({});
  const activeCulture = getSkyCultureById(skyCulture);

  const timeYears = Math.round(timeOffset);
  const ly = Math.round(maxDistPc * 3.26156);
  const logVal = Math.log10(Math.max(1, maxDistPc));
  const distanceSliderUiValue = distanceSliderReversed
    ? LOG_MAX - (logVal - LOG_MIN)
    : logVal;

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (visibleFromEarthOnly) {
      chips.push({
        id: 'naked-eye',
        label: '👁 Naked-eye',
        reset: () => setVisibleFromEarthOnly(false),
      });
    }
    if (observerSkyOnly) {
      chips.push({
        id: 'horizon',
        label: gyroEnabled ? '🧭 Gyro horizon' : '🧭 Above horizon',
        reset: () => {
          setObserverSkyOnly(false);
          if (gyroEnabled) onToggleGyro?.();
        },
      });
    }
    if (colorMode === 'spectral' && temperatureFilterEnabled) {
      chips.push({
        id: 'temp',
        label: `🌡 ${Math.round(temperatureMinK).toLocaleString()}–${Math.round(temperatureMaxK).toLocaleString()} K`,
        reset: () => setTemperatureFilterEnabled(false),
      });
    }
    if (timeYears !== 0) {
      chips.push({
        id: 'epoch',
        label: `⏱ ${timeYears > 0 ? '+' : ''}${timeYears.toLocaleString()} yr`,
        reset: () => setTimeOffset(0),
      });
    }
    if (maxDistPc < dataMaxDistPc * 0.99) {
      chips.push({
        id: 'dist',
        label: `📡 ≤ ${ly.toLocaleString()} ly`,
        reset: () => setMaxDistPc(dataMaxDistPc),
      });
    }
    return chips;
  }, [
    colorMode,
    dataMaxDistPc,
    gyroEnabled,
    ly,
    maxDistPc,
    observerSkyOnly,
    onToggleGyro,
    setMaxDistPc,
    setObserverSkyOnly,
    setTemperatureFilterEnabled,
    setTimeOffset,
    setVisibleFromEarthOnly,
    temperatureFilterEnabled,
    temperatureMaxK,
    temperatureMinK,
    timeYears,
    visibleFromEarthOnly,
  ]);

  const handleTabKeyDown = useCallback((event, index) => {
    let nextIndex = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % TABS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + TABS.length) % TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = TABS.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = TABS[nextIndex];
    setActiveTab(nextTab.id);
    tabButtonRefs.current[nextTab.id]?.focus();
  }, []);

  return (
    <aside
      id="stellar-control-panel"
      className="control-panel panel-v2"
      aria-label="Stellar Atlas controls"
    >
      {/* ── Always-Visible Header: Brand + Global Search + Active Filter Chips ── */}
      <div className="panel-header-v2">
        <div className="brand-row">
          <div className="brand-title-wrap">
            <h1 className="brand-title">Stellar Atlas</h1>
            <span className="metrics-inline">
              {plural(visibleStarCount, 'star')} · {ly.toLocaleString()} ly
            </span>
          </div>
          <div className="brand-actions">
            {setPanelLayout && (
              <button
                type="button"
                className="layout-toggle-btn"
                aria-pressed={panelLayout === 'dock'}
                aria-label={panelLayout === 'dock' ? 'Switch to sidebar layout' : 'Switch to bottom dock layout'}
                onClick={() => setPanelLayout((prev) => (prev === 'dock' ? 'sidebar' : 'dock'))}
                title="Switch between left sidebar and bottom dock layout."
              >
                {panelLayout === 'dock' ? 'Sidebar' : 'Dock'}
              </button>
            )}
            <button
              type="button"
              className={`pause-btn ${paused ? 'paused' : ''}`}
              aria-label={paused ? 'Resume animation' : 'Pause animation'}
              aria-pressed={paused}
              onClick={() => setPaused((p) => !p)}
              title={paused ? 'Resume animation' : 'Pause animation'}
            >
              {paused ? '▶' : '⏸'}
            </button>
          </div>
        </div>

        <div className="search-row-v2">
          <input
            className="search-input"
            type="text"
            aria-label="Search stars, nebulae, exoplanets, or constellations"
            value={searchQuery}
            placeholder="Search star, planet, nebula…"
            title="Search named stars, exoplanets, nebulae, custom groups, and sky patterns."
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <button
            type="button"
            className="saved-trigger"
            aria-pressed={savedOpen}
            aria-label={`Saved targets (${favoriteItems.length})`}
            onClick={() => setSavedOpen((prev) => !prev)}
            title={`${plural(favoriteItems.length, 'saved target')} · ${plural(observationSummary.streakDays, 'day')} streak`}
          >
            ★ {favoriteItems.length}
          </button>
        </div>

        {searchResults.length > 0 && (
          <ul className="search-results" aria-label="Search results">
            {searchResults.slice(0, 6).map((result) => (
              <li key={`${result.type}-${result.id}`}>
                <button
                  type="button"
                  className="search-result-btn"
                  onClick={() => onSelectSearchResult(result)}
                  title={`Select ${result.label}.`}
                >
                  <span dir="auto">{result.label}</span>
                  <small>
                    {result.type === 'star' ? '★ Star'
                      : result.type === 'nebula' ? '☁ DSO'
                      : result.type === 'iau-constellation' ? '⬡ Sky' : '◎ Group'}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {searchQuery.trim().length >= 2 && searchResults.length === 0 && (
          <div className="notable-empty">No match in catalog.</div>
        )}

        {savedOpen && (
          <div className="saved-popover" role="region" aria-label="Saved targets">
            <div className="tab-section-title" style={{ marginBottom: 0 }}>
              Saved targets · {observationSummary.streakDays}d streak
            </div>
            <ul className="search-results">
              {favoriteItems.slice(0, 6).map((result) => (
                <li key={`favorite-${result.type}-${result.id}`}>
                  <button
                    type="button"
                    className="search-result-btn"
                    onClick={() => {
                      onSelectSearchResult(result);
                      setSavedOpen(false);
                    }}
                    title={`Jump to saved target ${result.label}.`}
                  >
                    <span dir="auto">{result.label}</span>
                    <small>★ saved</small>
                  </button>
                </li>
              ))}
              {favoriteItems.length === 0 && (
                <li className="notable-empty">No saved targets yet.</li>
              )}
            </ul>
          </div>
        )}

        {activeFilterChips.length > 0 && (
          <div className="active-filter-chips" aria-label="Active filters">
            {activeFilterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="active-filter-chip"
                onClick={chip.reset}
                aria-label={`Reset filter ${chip.label}`}
                title="Click to reset this active filter."
              >
                <span>{chip.label}</span>
                <span className="chip-x" aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── 3-Tab WAI-ARIA Tablist ─────────────────────────────────────────────── */}
      <div className="tab-bar tab-bar-v2" role="tablist" aria-label="Control panel sections">
        {TABS.map((tab, idx) => (
          <button
            key={tab.id}
            id={`tab-${tab.id}`}
            ref={(el) => { tabButtonRefs.current[tab.id] = el; }}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`tabpanel-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
            title={tab.hint}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Active Tab Panel ───────────────────────────────────────────────────── */}
      <div
        className="tab-content"
        role="tabpanel"
        id={`tabpanel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
      >
        {/* ── Tab 1: Explore ───────────────────────────────────────────────────── */}
        {activeTab === 'explore' && (
          <>
            <div className="tab-section">
              <div className="tab-section-title">View mode</div>
              <div className="toggle-row" style={{ marginBottom: '6px' }}>
                <button
                  type="button"
                  className={`toggle-btn ${!hrDiagramMode && viewMorph < 0.15 ? 'active' : ''}`}
                  aria-pressed={!hrDiagramMode && viewMorph < 0.15}
                  onClick={() => { setHrDiagramMode?.(false); setViewMorph(0); }}
                  title="Celestial sphere view from Earth."
                >Sphere</button>
                <button
                  type="button"
                  className={`toggle-btn ${!hrDiagramMode && viewMorph >= 0.85 ? 'active' : ''}`}
                  aria-pressed={!hrDiagramMode && viewMorph >= 0.85}
                  onClick={() => { setHrDiagramMode?.(false); setViewMorph(1); }}
                  title="True 3D logarithmic distance space."
                >3D Space</button>
                <button
                  type="button"
                  className={`toggle-btn ${hrDiagramMode ? 'active' : ''}`}
                  aria-pressed={hrDiagramMode}
                  onClick={() => setHrDiagramMode?.((prev) => !prev)}
                  title="Morph all 83,479 stars into the Hertzsprung–Russell diagram (Temperature vs. Luminosity)."
                >📊 H–R</button>
              </div>
              <input
                type="range"
                className="slider"
                min={0} max={1} step={0.01}
                value={viewMorph}
                aria-label="View depth blend from sphere to 3D space"
                aria-valuetext={`${Math.round(viewMorph * 100)}% 3D space`}
                style={sliderStyle(viewMorph, 0, 1)}
                title="Blend from sphere map to true 3D space."
                onChange={(e) => {
                  setHrDiagramMode?.(false);
                  setViewMorph(Number(e.target.value));
                }}
              />
              <div className="slider-labels view-mode-scale">
                <span>Sphere</span>
                <span>{Math.round(viewMorph * 100)}% Space</span>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">Color palette</div>
              <div className="color-mode-swatch-row">
                <button
                  type="button"
                  className={`color-mode-swatch-btn ${colorMode === 'distance' ? 'active' : ''}`}
                  aria-pressed={colorMode === 'distance'}
                  onClick={() => setColorMode('distance')}
                  title="Color stars by relative distance."
                >
                  <div className="swatch-gradient swatch-distance" />
                  <span>Distance</span>
                </button>
                <button
                  type="button"
                  className={`color-mode-swatch-btn ${colorMode === 'spectral' ? 'active' : ''}`}
                  aria-pressed={colorMode === 'spectral'}
                  onClick={() => setColorMode('spectral')}
                  title="Color stars by spectral class (temperature)."
                >
                  <div className="swatch-gradient swatch-spectral" />
                  <span>Spectral</span>
                </button>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">Distance × Depth pad</div>
              <UniversalTouchpad
                maxDistPc={maxDistPc}
                setMaxDistPc={setMaxDistPc}
                dataMaxDistPc={dataMaxDistPc}
                viewMorph={viewMorph}
                setViewMorph={(val) => {
                  setHrDiagramMode?.(false);
                  setViewMorph(val);
                }}
                priorityStars={priorityStars}
                selectedStarIndex={selectedStarIndex}
                onSelectHighlightedStar={onSelectHighlightedStar}
              />
            </div>

            <div className="tab-section">
              <div className="tab-section-title">Distance milestones</div>
              <div className="milestone-grid">
                {DISTANCE_MILESTONES.map((milestone) => {
                  const selected =
                    Math.abs(Math.log10(maxDistPc) - Math.log10(milestone.pc)) < 0.04;
                  return (
                    <button
                      key={milestone.id}
                      type="button"
                      className={`milestone-btn ${selected ? 'active' : ''}`}
                      aria-pressed={selected}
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
              <div className="tab-section-title">
                Highlights in range · {plural(notableStars.length, 'star')}
              </div>
              <ul className="notable-list">
                {notableStars.map((star) => (
                  <li key={`${star.hip}-${star.name}`}>
                    <button
                      type="button"
                      className={`notable-btn ${selectedStarIndex === star.idx ? 'active' : ''}`}
                      aria-pressed={selectedStarIndex === star.idx}
                      onClick={() => onSelectHighlightedStar(star)}
                      title={`Center and inspect ${star.name}.`}
                    >
                      <span dir="auto">{star.name}</span>
                      <span>{(star.dist * 3.26156).toFixed(0)} ly</span>
                    </button>
                  </li>
                ))}
                {notableStars.length === 0 && (
                  <li className="notable-empty">Expand distance or reset an active chip above.</li>
                )}
              </ul>
            </div>

            <details className="advanced-box">
              <summary>Fine distance, visibility &amp; temperature</summary>
              <div className="advanced-body">
                <div className="toggle-row">
                  <button
                    type="button"
                    className={`toggle-btn ${visibleFromEarthOnly ? 'active' : ''}`}
                    aria-pressed={visibleFromEarthOnly}
                    onClick={() => setVisibleFromEarthOnly(true)}
                    title="Show stars generally visible to the naked eye (mag ≤ 6)."
                  >Naked-eye</button>
                  <button
                    type="button"
                    className={`toggle-btn ${!visibleFromEarthOnly ? 'active' : ''}`}
                    aria-pressed={!visibleFromEarthOnly}
                    onClick={() => setVisibleFromEarthOnly(false)}
                    title="Show all catalog stars within range."
                  >All stars</button>
                </div>

                <input
                  type="range"
                  className="slider"
                  min={LOG_MIN} max={LOG_MAX} step={0.01}
                  value={distanceSliderUiValue}
                  aria-label="Maximum star distance"
                  aria-valuetext={`${ly.toLocaleString()} light-years (${maxDistPc.toFixed(1)} parsecs)`}
                  style={sliderStyle(distanceSliderUiValue, LOG_MIN, LOG_MAX)}
                  title="Limit how far into space stars remain visible and selectable."
                  onChange={(e) => {
                    const uiValue = Number(e.target.value);
                    const actual = distanceSliderReversed
                      ? LOG_MAX - (uiValue - LOG_MIN)
                      : uiValue;
                    setMaxDistPc(Math.pow(10, actual));
                  }}
                />
                <div className="slider-labels">
                  <span>{distanceSliderReversed ? '100k pc' : '3.3 ly'}</span>
                  <button type="button" className="reset-btn" onClick={() => setMaxDistPc(dataMaxDistPc)}>All</button>
                  <button
                    type="button"
                    className="reset-btn"
                    onClick={() => setDistanceSliderReversed((prev) => !prev)}
                    title="Reverse slider direction."
                  >
                    {distanceSliderReversed ? 'Far → Near' : 'Near → Far'}
                  </button>
                </div>

                {colorMode === 'spectral' ? (
                  <>
                    <div className="toggle-row" style={{ marginTop: '4px' }}>
                      <button
                        type="button"
                        className={`toggle-btn ${temperatureFilterEnabled ? 'active' : ''}`}
                        aria-pressed={temperatureFilterEnabled}
                        onClick={() => setTemperatureFilterEnabled(true)}
                      >Temp Filter On</button>
                      <button
                        type="button"
                        className={`toggle-btn ${!temperatureFilterEnabled ? 'active' : ''}`}
                        aria-pressed={!temperatureFilterEnabled}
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
                            aria-label="Minimum stellar temperature"
                            aria-valuetext={`${Math.round(temperatureMinK).toLocaleString()} Kelvin`}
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
                            aria-label="Maximum stellar temperature"
                            aria-valuetext={`${Math.round(temperatureMaxK).toLocaleString()} Kelvin`}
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
                  </>
                ) : (
                  <div className="control-help">Switch to Spectral palette to filter by Kelvin temperature.</div>
                )}
              </div>
            </details>
          </>
        )}

        {/* ── Tab 2: Time & Sky ────────────────────────────────────────────────── */}
        {activeTab === 'timesky' && (
          <>
            <div className="tab-section">
              <div className="tab-section-title">
                Epoch · {timeYears >= 0 ? '+' : ''}{timeYears.toLocaleString()} yr from J2000
              </div>
              <div className="toggle-row" style={{ marginBottom: '6px' }}>
                <button type="button" className="toggle-btn" onClick={() => setTimeOffset(-10000)}>−10k</button>
                <button type="button" className="toggle-btn" aria-pressed={timeYears === 0} onClick={() => setTimeOffset(0)}>Now</button>
                <button type="button" className="toggle-btn" onClick={() => setTimeOffset(10000)}>+10k</button>
              </div>
              <input
                type="range"
                className="slider"
                min={-50000} max={50000} step={100}
                value={timeOffset}
                aria-label="Time offset in years from J2000"
                aria-valuetext={`${timeYears >= 0 ? '+' : ''}${timeYears.toLocaleString()} years from J2000`}
                style={sliderStyle(timeOffset, -50000, 50000)}
                title="Slide through time to apply real proper-motion data."
                onChange={(e) => setTimeOffset(Number(e.target.value))}
              />
              <div className="slider-labels">
                <span>−50k yr</span>
                <button type="button" className="reset-btn" onClick={() => setTimeOffset(0)}>J2000</button>
                <span>+50k yr</span>
              </div>
              <div className="control-help">
                Shifts stars using measured Hipparcos proper motion (µα, µδ).
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">Observer sky &amp; AR compass</div>
              <div className="toggle-row">
                <button
                  type="button"
                  className={`toggle-btn ${!observerSkyOnly ? 'active' : ''}`}
                  aria-pressed={!observerSkyOnly}
                  onClick={() => setObserverSkyOnly(false)}
                >Full sky</button>
                <button
                  type="button"
                  className={`toggle-btn ${observerSkyOnly ? 'active' : ''}`}
                  aria-pressed={observerSkyOnly}
                  onClick={() => setObserverSkyOnly(true)}
                >Above horizon</button>
              </div>
              {onToggleGyro && (
                <button
                  type="button"
                  className={`toggle-btn ${gyroEnabled ? 'active' : ''}`}
                  aria-pressed={gyroEnabled}
                  style={{ width: '100%', marginTop: '6px' }}
                  onClick={onToggleGyro}
                  title="Steer the observer zenith using your mobile/tablet gyroscope sensor."
                >
                  {gyroEnabled ? '🧭 AR Gyro Compass: Active' : '🧭 Enable AR Gyro Compass'}
                </button>
              )}
              <div className="control-help">{observerLocationLabel}</div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">Animation</div>
              <button
                type="button"
                className={`toggle-btn ${!paused ? 'active' : ''}`}
                aria-pressed={!paused}
                style={{ width: '100%' }}
                onClick={() => setPaused((p) => !p)}
              >
                {paused ? '▶ Resume sky animation' : '⏸ Pause sky animation'}
              </button>
            </div>
          </>
        )}

        {/* ── Tab 3: Overlays ──────────────────────────────────────────────────── */}
        {activeTab === 'overlays' && (
          <>
            <div className="tab-section">
              <div className="tab-section-title">Theme</div>
              <div className="theme-preset-grid">
                {Object.values(THEME_PRESETS).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`toggle-btn ${appearance.themePreset === preset.id ? 'active' : ''}`}
                    aria-pressed={appearance.themePreset === preset.id}
                    onClick={() => onSelectThemePreset(preset.id)}
                    title={`Apply ${preset.label} visual preset.`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">Sky layers</div>
              <div className="toggle-row">
                <button
                  type="button"
                  className={`toggle-btn ${showConstellations ? 'active' : ''}`}
                  aria-pressed={showConstellations}
                  onClick={() => setShowConstellations((prev) => !prev)}
                  title="Toggle generated bright-star asterism guides (not official IAU boundaries)."
                >Asterisms</button>
                <button
                  type="button"
                  className={`toggle-btn ${showExoplanets ? 'active' : ''}`}
                  aria-pressed={showExoplanets}
                  onClick={() => setShowExoplanets?.((prev) => !prev)}
                  title="Toggle 3D orbital rings on confirmed exoplanet host stars."
                >🪐 Planets</button>
              </div>
              <div className="toggle-row" style={{ marginTop: '4px' }}>
                <button
                  type="button"
                  className={`toggle-btn ${showNebulae ? 'active' : ''}`}
                  aria-pressed={showNebulae}
                  onClick={() => setShowNebulae?.((prev) => !prev)}
                  title="Toggle volumetric procedural nebulae and galaxies."
                >☁ Nebulae</button>
                <button
                  type="button"
                  className={`toggle-btn ${showMeteors ? 'active' : ''}`}
                  aria-pressed={showMeteors}
                  onClick={() => setShowMeteors?.((prev) => !prev)}
                  title="Toggle live meteor shower radiant streaks."
                >☄ Meteors</button>
              </div>
              {showMeteors && (
                <div className="hem-chips" style={{ flexWrap: 'wrap', marginTop: '6px' }}>
                  {METEOR_SHOWERS.map((shower) => (
                    <button
                      key={shower.id}
                      type="button"
                      className={`hem-chip${activeMeteorShowerId === shower.id ? ' active' : ''}`}
                      aria-pressed={activeMeteorShowerId === shower.id}
                      onClick={() => setActiveMeteorShowerId?.(shower.id)}
                      title={`${shower.name} · Peak ${shower.peak} · ZHR ${shower.zhr}`}
                    >
                      {shower.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="tab-section">
              <div className="find-section-header" style={{ marginBottom: '4px' }}>
                <span className="tab-section-title" style={{ marginBottom: 0 }}>Sky culture</span>
                <span className="find-count">{activeCulture.shortLabel}</span>
              </div>
              <div className="hem-chips" style={{ flexWrap: 'wrap' }}>
                {SKY_CULTURES.map((culture) => (
                  <button
                    key={culture.id}
                    type="button"
                    className={`hem-chip${skyCulture === culture.id ? ' active' : ''}`}
                    aria-pressed={skyCulture === culture.id}
                    onClick={() => onSelectSkyCulture?.(culture.id)}
                    title={culture.description}
                  >
                    {culture.shortLabel}
                  </button>
                ))}
              </div>
              <div className="control-help">{activeCulture.description}</div>
            </div>

            {skyCulture === 'iau' && (
              <div className="find-section">
                <div className="find-section-header">
                  <span className="find-section-title">♈ Zodiac Belt</span>
                  <button
                    type="button"
                    className={`highlight-all-btn${highlightAllZodiac ? ' active' : ''}`}
                    aria-pressed={highlightAllZodiac}
                    onClick={() => setHighlightAllZodiac(!highlightAllZodiac)}
                  >
                    {highlightAllZodiac ? 'Ring on' : 'Show ring'}
                  </button>
                </div>
                <div className="zodiac-grid">
                  {ZODIAC_CONSTELLATIONS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`zodiac-chip${selectedIauConstellation?.id === c.id ? ' active' : ''}`}
                      aria-pressed={selectedIauConstellation?.id === c.id}
                      onClick={() => onSelectIauConstellation(c)}
                      title={c.name}
                    >
                      <span className="zodiac-symbol">{c.symbol}</span>
                      <span className="zodiac-abbr">{c.abbr}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="find-section">
              <div className="find-section-header">
                <span className="find-section-title">
                  {skyCulture === 'iau' ? 'Constellations' : `${activeCulture.shortLabel} Asterisms`}
                </span>
                <span className="find-count">{plural(iauResults.length, 'pattern')}</span>
              </div>
              <div className="hem-chips">
                {[['all', 'All'], ['north', 'N'], ['south', 'S'], ['equatorial', 'Eq']].map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    className={`hem-chip${iauHemisphere === v ? ' active' : ''}`}
                    aria-pressed={iauHemisphere === v}
                    onClick={() => setIauHemisphere(v)}
                  >{l}</button>
                ))}
                {skyCulture === 'iau' && (
                  <button
                    type="button"
                    className={`hem-chip zodiac-toggle${iauOnlyZodiac ? ' active' : ''}`}
                    aria-pressed={iauOnlyZodiac}
                    onClick={() => setIauOnlyZodiac(!iauOnlyZodiac)}
                    title="Show only zodiac constellations."
                  >♈</button>
                )}
              </div>
              {skyCulture === 'iau' && (
                <select
                  className="search-input"
                  aria-label="Filter constellations by IAU family"
                  value={iauFamily}
                  onChange={(e) => setIauFamily(e.target.value)}
                  style={{ marginTop: '4px' }}
                >
                  <option value="all">All families</option>
                  {IAU_FAMILIES.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              )}
              <input
                className="search-input"
                type="text"
                aria-label="Filter constellations by name"
                value={iauQuery}
                placeholder="Filter by name…"
                onChange={(e) => setIauQuery(e.target.value)}
              />
              <ul className="search-results iau-result-list">
                {iauResults.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      className={`search-result-btn${selectedIauConstellation?.id === entry.id ? ' active' : ''}`}
                      onClick={() => onSelectIauConstellation(entry)}
                    >
                      <span dir="auto">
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

            {(exoplanetStars.length > 0 || DEEP_SKY_NEBULAE.length > 0) && (
              <details className="advanced-box">
                <summary>Exoplanet hosts &amp; deep-sky quick jumps</summary>
                <div className="advanced-body">
                  {exoplanetStars.length > 0 && (
                    <ul className="notable-list">
                      {exoplanetStars.slice(0, 5).map((star) => (
                        <li key={`exo-${star.hip}`}>
                          <button
                            type="button"
                            className={`notable-btn ${selectedStarIndex === star.idx ? 'active' : ''}`}
                            onClick={() => {
                              setShowExoplanets?.(true);
                              onSelectHighlightedStar(star);
                            }}
                          >
                            <span dir="auto">
                              🪐 {star.host.systemName}
                              {star.host.planets.some((p) => p.hz) ? ' · HZ' : ''}
                            </span>
                            <span>{star.host.planetCount}p · {(star.dist * 3.26156).toFixed(0)} ly</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <ul className="notable-list">
                    {DEEP_SKY_NEBULAE.slice(0, 5).map((nebula) => (
                      <li key={nebula.id}>
                        <button
                          type="button"
                          className="notable-btn"
                          onClick={() => onSelectNebula?.(nebula)}
                        >
                          <span dir="auto">☁ {nebula.catalogId} · {nebula.name}</span>
                          <span>
                            {nebula.distPc >= 10000
                              ? `${(nebula.distPc * 3.26156 / 1e6).toFixed(1)}M ly`
                              : `${Math.round(nebula.distPc * 3.26156).toLocaleString()} ly`}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            )}

            {onCapturePostcard && (
              <button
                type="button"
                className="toggle-btn active"
                style={{ width: '100%' }}
                onClick={onCapturePostcard}
                title="Capture and download a PNG postcard with sky metadata."
              >
                📸 Capture Postcard PNG
              </button>
            )}

            <details className="advanced-box">
              <summary>Visual tuning &amp; filmic color grade</summary>
              <div className="advanced-body">
                <label className="mini-control">
                  <span>Background</span>
                  <input
                    type="color"
                    aria-label="Scene background color"
                    value={appearance.backgroundColor}
                    onChange={(e) => onSetAppearanceValue('backgroundColor', e.target.value)}
                  />
                </label>
                <label className="mini-control">
                  <span>Brightness</span>
                  <input
                    type="range"
                    aria-label="Star brightness"
                    min={0.55} max={1.8} step={0.01}
                    value={appearance.starIntensity}
                    onChange={(e) => onSetAppearanceValue('starIntensity', Number(e.target.value))}
                  />
                </label>
                <label className="mini-control">
                  <span>Shimmer</span>
                  <input
                    type="range"
                    aria-label="Star shimmer"
                    min={0} max={1.5} step={0.01}
                    value={appearance.shimmerIntensity}
                    onChange={(e) => onSetAppearanceValue('shimmerIntensity', Number(e.target.value))}
                  />
                </label>
                <label className="mini-control">
                  <span>Lines</span>
                  <input
                    type="range"
                    aria-label="Constellation line opacity"
                    min={0.6} max={1.6} step={0.01}
                    value={appearance.constellationOpacity}
                    onChange={(e) => onSetAppearanceValue('constellationOpacity', Number(e.target.value))}
                  />
                </label>
                <label className="mini-control">
                  <span>Sun size</span>
                  <input
                    type="range"
                    aria-label="Sun scale"
                    min={0.4} max={1.2} step={0.01}
                    value={appearance.sunScale}
                    onChange={(e) => onSetAppearanceValue('sunScale', Number(e.target.value))}
                  />
                </label>
                <label className="mini-control">
                  <span>Sun glow</span>
                  <input
                    type="range"
                    aria-label="Sun glow opacity"
                    min={0} max={1.6} step={0.01}
                    value={appearance.sunOpacity}
                    onChange={(e) => onSetAppearanceValue('sunOpacity', Number(e.target.value))}
                  />
                </label>
                <label className="mini-control">
                  <span>Milky Way</span>
                  <input
                    type="range"
                    aria-label="Milky Way opacity"
                    min={0} max={1.5} step={0.01}
                    value={appearance.milkyWayOpacity ?? 0.72}
                    onChange={(e) => onSetAppearanceValue('milkyWayOpacity', Number(e.target.value))}
                  />
                </label>
                <div className="toggle-row" style={{ marginTop: '4px' }}>
                  <button
                    type="button"
                    className={`toggle-btn ${colorGradingEnabled ? 'active' : ''}`}
                    aria-pressed={colorGradingEnabled}
                    onClick={() => setColorGradingEnabled?.(true)}
                  >Grade On</button>
                  <button
                    type="button"
                    className={`toggle-btn ${!colorGradingEnabled ? 'active' : ''}`}
                    aria-pressed={!colorGradingEnabled}
                    onClick={() => setColorGradingEnabled?.(false)}
                  >Raw Bloom</button>
                </div>
                {colorGradingEnabled && (
                  <select
                    className="search-input"
                    aria-label="Filmic tone-mapping curve"
                    value={toneMappingMode}
                    onChange={(e) => setToneMappingMode?.(e.target.value)}
                  >
                    <option value="auto">Tone map: Auto (by theme)</option>
                    <option value="ACES_FILMIC">Tone map: ACES Filmic</option>
                    <option value="AGX">Tone map: AgX</option>
                    <option value="REINHARD2">Tone map: Reinhard 2</option>
                  </select>
                )}
              </div>
            </details>
          </>
        )}
      </div>

      <div className="panel-attribution">
        Data: HYG v3.8 (CC BY-SA) · IAU lines: d3-celestial (MIT)
      </div>
    </aside>
  );
});
