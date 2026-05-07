import { useCallback, useMemo, useRef, useState, memo } from 'react';
import { DISTANCE_MILESTONES } from './constants';
import { IAU_FAMILIES, ZODIAC_CONSTELLATIONS } from './iauConstellations';

const THEME_PRESETS = {
  default: {
    id: 'default',
    label: 'Default',
    backgroundColor: '#000509',
    starIntensity: 1.0,
    shimmerIntensity: 0.4,
    constellationOpacity: 0.9,
    sunScale: 0.95,
    sunOpacity: 0.92,
  },
};

function sliderStyle(val, min, max) {
  const pct = ((val - min) / (max - min)) * 100;
  return {
    background: `linear-gradient(to right, #4488ff ${pct}%, #1a2040 ${pct}%)`,
  };
}

const LOG_MIN = Math.log10(1);
const LOG_MAX = 5;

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
            className={`universal-star-dot${star.inRange ? ' in-range' : ''}${selectedStarIndex === star.idx ? ' selected' : ''}`}
            style={{ left: `${star.xPercent}%`, top: `${star.yPercent}%` }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onSelectHighlightedStar(star);
            }}
            title={star.name}
          >
            <span className="universal-star-name">{star.name}</span>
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

function TabPrimer({ icon, title, subtitle }) {
  return (
    <div className="tab-primer" role="note">
      <div className="tab-primer-icon" aria-hidden>{icon}</div>
      <div className="tab-primer-body">
        <strong>{title}</strong>
        <span>{subtitle}</span>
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
}) {
  const [activeTab, setActiveTab] = useState(() => (
    typeof window !== 'undefined' && window.innerWidth <= 640 ? 'universal' : 'explore'
  ));
  const timeYears = Math.round(timeOffset);
  const ly = (maxDistPc * 3.26156).toFixed(0);
  const logVal = Math.log10(maxDistPc);
  const distanceSliderUiValue = distanceSliderReversed
    ? LOG_MAX - (logVal - LOG_MIN)
    : logVal;

  const tabs = [
    { id: 'universal', icon: '◎', label: 'Quick' },
    { id: 'explore', icon: '✦', label: 'Explore' },
    { id: 'filter',  icon: '⊕', label: 'Filter'  },
    { id: 'time',    icon: '◷', label: 'Time'    },
    { id: 'look',    icon: '✺', label: 'Look'    },
    { id: 'find',    icon: '☰', label: 'Find'    },
  ];
  const tabHints = {
    universal: 'All-in-one navigation with touchpad + quick toggles.',
    explore: 'Primary scene controls for color, depth, and highlighted stars.',
    filter: 'Visibility filters for range, horizon, and temperature.',
    time: 'Travel across epochs and preview proper-motion changes.',
    look: 'Tune scene aesthetics and asterism visibility.',
    find: 'Search stars and explore official IAU constellations.',
  };

  return (
    <div className="control-panel">
      <div className="tab-bar">
        {tabs.map(tab => (
          <button
            key={tab.id}
            className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
            title={tabHints[tab.id]}
          >
            <span className="tab-icon">{tab.icon}</span>
            <span className="tab-label">{tab.label}</span>
          </button>
        ))}
      </div>

      <div className="tab-content">

        {/* ── Universal ─────────────────────────────────────────── */}
        {activeTab === 'universal' && (
          <>
            <div className="tab-panel-header">
              <span className="tab-panel-title">Universal navigator</span>
              <button
                className={`pause-btn ${paused ? 'paused' : ''}`}
                onClick={() => setPaused((p) => !p)}
                title={paused ? 'Resume animation' : 'Pause animation'}
              >{paused ? '▶' : '⏸'}</button>
            </div>
            <TabPrimer
              icon="🧭"
              title="Move the universe in one gesture"
              subtitle="Drag to set depth and distance, then tap a star dot to jump focus."
            />

            <UniversalTouchpad
              maxDistPc={maxDistPc}
              setMaxDistPc={setMaxDistPc}
              dataMaxDistPc={dataMaxDistPc}
              viewMorph={viewMorph}
              setViewMorph={setViewMorph}
              priorityStars={priorityStars}
              selectedStarIndex={selectedStarIndex}
              onSelectHighlightedStar={onSelectHighlightedStar}
            />

            <div className="tab-section">
              <div className="tab-section-title">⚡ Quick actions</div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn ${colorMode === 'distance' ? 'active' : ''}`}
                  onClick={() => setColorMode('distance')}
                  title="Color stars by distance bands."
                >Distance</button>
                <button
                  className={`toggle-btn ${colorMode === 'spectral' ? 'active' : ''}`}
                  onClick={() => setColorMode('spectral')}
                  title="Color stars by stellar temperature class."
                >Spectral</button>
              </div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn ${visibleFromEarthOnly ? 'active' : ''}`}
                  onClick={() => setVisibleFromEarthOnly(true)}
                  title="Show only naked-eye stars (magnitude 6 and brighter)."
                >Naked-eye</button>
                <button
                  className={`toggle-btn ${!visibleFromEarthOnly ? 'active' : ''}`}
                  onClick={() => setVisibleFromEarthOnly(false)}
                  title="Show all catalog stars in range."
                >All stars</button>
              </div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn ${observerSkyOnly ? 'active' : ''}`}
                  onClick={() => setObserverSkyOnly(true)}
                  title="Limit stars to those above your local horizon."
                >Above horizon</button>
                <button
                  className={`toggle-btn ${!observerSkyOnly ? 'active' : ''}`}
                  onClick={() => setObserverSkyOnly(false)}
                  title="Show the full celestial sphere."
                >Full sky</button>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">🌐 View depth</div>
              <div className="toggle-row">
                <button className="toggle-btn" onClick={() => setViewMorph(0)} title="Use the celestial sphere projection.">Sphere</button>
                <button className="toggle-btn" onClick={() => setViewMorph(0.5)} title="Blend sphere and real 3D distance.">Blend</button>
                <button className="toggle-btn" onClick={() => setViewMorph(1)} title="Use full 3D distance layout.">Space</button>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">
                ⏱ {timeYears >= 0 ? '+' : ''}{timeYears.toLocaleString()} yr from J2000
              </div>
              <input
                type="range"
                className="slider"
                min={-50000}
                max={50000}
                step={100}
                value={timeOffset}
                style={sliderStyle(timeOffset, -50000, 50000)}
                title="Shift star positions using measured proper motion."
                onChange={(e) => setTimeOffset(Number(e.target.value))}
              />
              <div className="slider-labels">
                <span>−50k yr</span>
                <button className="reset-btn" onClick={() => setTimeOffset(0)} title="Reset to present-day reference epoch.">J2000</button>
                <span>+50k yr</span>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">⭐ Highlights in range</div>
              <ul className="notable-list">
                {notableStars.map((star) => (
                  <li key={`${star.hip}-${star.name}`}>
                    <button
                      className={`notable-btn ${selectedStarIndex === star.idx ? 'active' : ''}`}
                      onClick={() => onSelectHighlightedStar(star)}
                      title={`Center and inspect ${star.name}.`}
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
            <TabPrimer
              icon="✨"
              title="Start here"
              subtitle="Pick color, depth, and a distance milestone to reveal iconic stars fast."
            />

            <div className="status-badge">
              <span className="status-chip">{visibleStarCount.toLocaleString()} stars</span>
              <span className="status-chip">{Number(ly).toLocaleString()} ly</span>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">🎨 Color mode</div>
              <div className="color-mode-swatch-row">
                <button
                  className={`color-mode-swatch-btn ${colorMode === 'distance' ? 'active' : ''}`}
                  onClick={() => setColorMode('distance')}
                  title="Color stars by relative distance."
                >
                  <div className="swatch-gradient swatch-distance" />
                  <span>Distance</span>
                </button>
                <button
                  className={`color-mode-swatch-btn ${colorMode === 'spectral' ? 'active' : ''}`}
                  onClick={() => setColorMode('spectral')}
                  title="Color stars by spectral class (temperature)."
                >
                  <div className="swatch-gradient swatch-spectral" />
                  <span>Spectral</span>
                </button>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">🌐 View depth</div>
              <input
                type="range"
                className="slider"
                min={0} max={1} step={0.01}
                value={viewMorph}
                style={sliderStyle(viewMorph, 0, 1)}
                title="Blend from sphere map to true 3D space."
                onChange={(e) => setViewMorph(Number(e.target.value))}
              />
              <div className="slider-labels view-mode-scale">
                <span>Sphere</span>
                <span>Space</span>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">📡 Distance</div>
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
              <div className="tab-section-title">⭐ Highlights in range</div>
              <ul className="notable-list">
                {notableStars.map((star) => (
                  <li key={`${star.hip}-${star.name}`}>
                    <button
                      className={`notable-btn ${selectedStarIndex === star.idx ? 'active' : ''}`}
                      onClick={() => onSelectHighlightedStar(star)}
                      title={`Center and inspect ${star.name}.`}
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
            <TabPrimer
              icon="🧪"
              title="Filter the sky"
              subtitle="Trim the scene by visibility, horizon, and stellar temperature."
            />
            <div className="tab-section">
              <div className="tab-section-title">👁 Stars shown</div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn ${visibleFromEarthOnly ? 'active' : ''}`}
                  onClick={() => setVisibleFromEarthOnly(true)}
                  title="Show stars generally visible to the naked eye."
                >Naked-eye</button>
                <button
                  className={`toggle-btn ${!visibleFromEarthOnly ? 'active' : ''}`}
                  onClick={() => setVisibleFromEarthOnly(false)}
                  title="Show all catalog stars within range."
                >All</button>
              </div>
            </div>

            <div className="tab-section">
              <div className="tab-section-title">🗺 Observer sky</div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn ${observerSkyOnly ? 'active' : ''}`}
                  onClick={() => setObserverSkyOnly(true)}
                  title="Show only stars above your horizon."
                >Above horizon</button>
                <button
                  className={`toggle-btn ${!observerSkyOnly ? 'active' : ''}`}
                  onClick={() => setObserverSkyOnly(false)}
                  title="Show the full celestial sphere."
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
                min={LOG_MIN} max={LOG_MAX} step={0.01}
                value={distanceSliderUiValue}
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
                <button className="reset-btn" onClick={() => setMaxDistPc(dataMaxDistPc)} title="Show full catalog distance range.">All</button>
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
                <div className="tab-section-title">🌡 Temperature filter</div>
                <div className="toggle-row">
                  <button
                    className={`toggle-btn ${temperatureFilterEnabled ? 'active' : ''}`}
                    onClick={() => setTemperatureFilterEnabled(true)}
                    title="Enable temperature-based star filtering."
                  >On</button>
                  <button
                    className={`toggle-btn ${!temperatureFilterEnabled ? 'active' : ''}`}
                    onClick={() => setTemperatureFilterEnabled(false)}
                    title="Disable temperature filtering."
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
                        title="Set minimum stellar temperature."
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
                        title="Set maximum stellar temperature."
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
            <TabPrimer
              icon="⏳"
              title="Watch constellations drift"
              subtitle="Use epoch presets or scrub the timeline to see proper-motion changes."
            />
            <div className="toggle-row">
              <button className="toggle-btn" onClick={() => setTimeOffset(-10000)} title="Jump 10,000 years into the past.">−10k</button>
              <button className="toggle-btn" onClick={() => setTimeOffset(0)} title="Return to present-day reference.">Now</button>
              <button className="toggle-btn" onClick={() => setTimeOffset(10000)} title="Jump 10,000 years into the future.">+10k</button>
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
                title="Slide through time to apply proper motion."
                onChange={e => setTimeOffset(Number(e.target.value))}
              />
              <div className="slider-labels">
                <span>−50k yr</span>
                <button className="reset-btn" onClick={() => setTimeOffset(0)} title="Reset to J2000 epoch.">J2000</button>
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
                title={paused ? 'Resume subtle star shimmer animation.' : 'Pause star shimmer animation.'}
              >
                {paused ? '▶  Resume shimmer' : '⏸  Pause shimmer'}
              </button>
            </div>
          </>
        )}

        {/* ── Look ──────────────────────────────────────────────── */}
        {activeTab === 'look' && (
          <>
            <TabPrimer
              icon="🪄"
              title="Style the sky quickly"
              subtitle="Toggle asterism guides and adjust glow/contrast for your preferred mood."
            />
            <div className="tab-section">
              <div className="tab-section-title">🔭 Asterism overlay</div>
              <div className="toggle-row">
                <button
                  className={`toggle-btn ${showConstellations ? 'active' : ''}`}
                  onClick={() => setShowConstellations(true)}
                  title="Show generated asterism guide lines."
                >Show</button>
                <button
                  className={`toggle-btn ${!showConstellations ? 'active' : ''}`}
                  onClick={() => setShowConstellations(false)}
                  title="Hide asterism guide lines."
                >Hide</button>
              </div>
              <div className="control-help">
                Generated visual guides — not official IAU boundaries.
              </div>
            </div>
            <div className="tab-section">
              <div className="tab-section-title">🎛 Theme</div>
              <div className="toggle-row">
                {Object.values(THEME_PRESETS).map((preset) => (
                  <button
                    key={preset.id}
                    className={`toggle-btn ${appearance.themePreset === preset.id ? 'active' : ''}`}
                    onClick={() => onSelectThemePreset(preset.id)}
                    title={`Apply ${preset.label} visual preset.`}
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
                  title="Choose scene background color."
                  onChange={(e) => onSetAppearanceValue('backgroundColor', e.target.value)} />
              </label>
              <label className="mini-control">
                <span>Brightness</span>
                <input type="range" min={0.55} max={1.8} step={0.01}
                  value={appearance.starIntensity}
                  title="Adjust star brightness intensity."
                  onChange={(e) => onSetAppearanceValue('starIntensity', Number(e.target.value))} />
              </label>
              <label className="mini-control">
                <span>Shimmer</span>
                <input type="range" min={0} max={1.5} step={0.01}
                  value={appearance.shimmerIntensity}
                  title="Adjust star shimmer amount."
                  onChange={(e) => onSetAppearanceValue('shimmerIntensity', Number(e.target.value))} />
              </label>
              <label className="mini-control">
                <span>Lines</span>
                <input type="range" min={0.6} max={1.6} step={0.01}
                  value={appearance.constellationOpacity}
                  title="Adjust constellation line strength."
                  onChange={(e) => onSetAppearanceValue('constellationOpacity', Number(e.target.value))} />
              </label>
              <label className="mini-control">
                <span>Sun size</span>
                <input type="range" min={0.4} max={1.2} step={0.01}
                  value={appearance.sunScale}
                  title="Adjust rendered sun size."
                  onChange={(e) => onSetAppearanceValue('sunScale', Number(e.target.value))} />
              </label>
              <label className="mini-control">
                <span>Sun glow</span>
                <input type="range" min={0} max={1.6} step={0.01}
                  value={appearance.sunOpacity}
                  title="Adjust rendered sun glow strength."
                  onChange={(e) => onSetAppearanceValue('sunOpacity', Number(e.target.value))} />
              </label>
            </div>
          </>
        )}

        {/* ── Find ──────────────────────────────────────────────── */}
        {activeTab === 'find' && (
          <>
            <TabPrimer
              icon="🧩"
              title="Find targets in seconds"
              subtitle="Search stars, browse zodiac constellations, and pin official IAU patterns."
            />
            {/* ── Search ── */}
            <div className="find-section">
              <input
                className="search-input"
                type="text"
                value={searchQuery}
                placeholder="Search star or constellation…"
                title="Search named stars, custom groups, and IAU constellations."
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchResults.length > 0 && (
                <ul className="search-results">
                  {searchResults.slice(0, 6).map((result) => (
                    <li key={`${result.type}-${result.id}`}>
                        <button
                          className="search-result-btn"
                          onClick={() => onSelectSearchResult(result)}
                          title={`Select ${result.label}.`}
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
                    title={`Filter to ${l === 'Eq' ? 'equatorial' : l === 'All' ? 'all hemispheres' : `${l === 'N' ? 'northern' : 'southern'} hemisphere`}.`}
                  >{l}</button>
                ))}
                <button
                  className={`hem-chip zodiac-toggle${iauOnlyZodiac ? ' active' : ''}`}
                  onClick={() => setIauOnlyZodiac(!iauOnlyZodiac)}
                  title="Show only zodiac constellations."
                >♈</button>
              </div>
              <select
                className="search-input"
                value={iauFamily}
                onChange={(e) => setIauFamily(e.target.value)}
                style={{ marginTop: '4px' }}
                title="Filter official constellations by IAU family."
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
                title="Filter official constellations by name or abbreviation."
                onChange={(e) => setIauQuery(e.target.value)}
              />
              <ul className="search-results iau-result-list">
                {iauResults.map((entry) => (
                  <li key={entry.id}>
                    <button
                      className={`search-result-btn${selectedIauConstellation?.id === entry.id ? ' active' : ''}`}
                      onClick={() => onSelectIauConstellation(entry)}
                      title={`Highlight ${entry.name}.`}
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
                      title={`Jump to saved target ${result.label}.`}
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
});
