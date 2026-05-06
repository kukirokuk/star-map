import { useState, memo } from 'react';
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
});
