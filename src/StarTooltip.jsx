import { memo } from 'react';
import { getExoplanetHostByHip } from './exoplanets';
import {
  computeStarPairDistancePc,
  estimateTemperatureK,
  estimateRadiusRelativeToSun,
  travelYearsAtSpeed,
  formatTravelDuration,
} from './utils';

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function spectralClass(ci) {
  if (ci < -0.1) return 'O/B';
  if (ci < 0.2)  return 'A';
  if (ci < 0.5)  return 'F';
  if (ci < 0.8)  return 'G';
  if (ci < 1.2)  return 'K';
  return 'M';
}

function describeDistanceBand(distPc) {
  if (!Number.isFinite(distPc)) return 'Unknown';
  if (distPc < 15) return 'Solar neighborhood';
  if (distPc < 100) return 'Local region';
  if (distPc < 500) return 'Orion Arm';
  return 'Deep galactic';
}

export const StarTooltip = memo(function StarTooltip({
  star,
  accentColor,
  constellation,
  onHighlightConstellation,
  onClearFocus,
  isFavorite,
  onToggleFavorite,
  onOpenWiki,
  onShareTarget,
  anchorStar = null,
  onFlyToStar,
  onReturnToSun,
  onCapturePostcard,
}) {
  if (!star) return null;
  const tooltipName = star.name?.trim() || 'Unnamed star';
  const distanceLy = star.dist * 3.26156;
  const ly = distanceLy.toFixed(1);
  const spec = spectralClass(star.ci);
  const temp = estimateTemperatureK(star.ci);
  const pmTotal = Math.hypot(star.pmra, star.pmdec);
  const approxRadiusRsun = estimateRadiusRelativeToSun(star);
  const voyagerYears = travelYearsAtSpeed(distanceLy, 17);
  const parkerYears = travelYearsAtSpeed(distanceLy, 176);
  const scaleRatio = Math.max(0.24, Math.min(2.15, Math.pow(approxRadiusRsun ?? 1, 0.28)));
  const brightnessMeter = clamp01((8 - star.mag) / 10);
  const temperatureMeter = clamp01(((temp ?? 5500) - 2500) / 9500);
  const distanceMeter = clamp01(Math.log10(star.dist + 1) / 5);
  const distanceBand = describeDistanceBand(star.dist);
  const exoplanetHost = getExoplanetHostByHip(star.hip);
  const isCurrentAnchor = anchorStar != null && anchorStar.idx === star.idx;
  const pairDistPc = (anchorStar && !isCurrentAnchor)
    ? computeStarPairDistancePc(anchorStar, star)
    : null;
  const pairDistLy = pairDistPc != null ? pairDistPc * 3.26156 : null;

  return (
    <div
      className="star-tooltip"
      role="region"
      aria-label={`Star details for ${tooltipName}`}
      style={accentColor ? { '--tooltip-accent': accentColor } : undefined}
    >
      <div className="tooltip-header">
        <div className="tooltip-name-row">
          <div className="tooltip-name" dir="auto">{tooltipName}</div>
          <div className="tooltip-header-actions">
            {star.hip > 0 && <div className="tooltip-id">HIP {star.hip}</div>}
            {exoplanetHost && (
              <div className="tooltip-id exo-badge" title="Confirmed exoplanet host system">
                🪐 {exoplanetHost.planetCount}
              </div>
            )}
            {onToggleFavorite && (
              <button className="tooltip-action-btn" onClick={() => onToggleFavorite(star)}>
                {isFavorite ? '★ Saved' : '☆ Save'}
              </button>
            )}
            {constellation && onHighlightConstellation && (
              <button
                className="tooltip-action-btn"
                onClick={() => onHighlightConstellation(constellation.id)}
              >
                {constellation.label}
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

      {pairDistLy != null && (
        <div className="tooltip-anchor-distance">
          <span>Distance from {anchorStar.name}</span>
          <strong>{pairDistLy.toFixed(1)} ly ({pairDistPc.toFixed(2)} pc)</strong>
        </div>
      )}

      <div className="tooltip-stats-grid">
        <div className="tooltip-stat-card">
          <span>Distance (from Sun)</span>
          <strong>{ly} ly</strong>
          <small>({star.dist.toFixed(2)} pc)</small>
        </div>
        <div className="tooltip-stat-card">
          <span>Brightness</span>
          <strong>{star.mag.toFixed(2)} mag</strong>
          <div className="tooltip-meter">
            <div className="meter" style={{ width: `${brightnessMeter * 100}%` }} />
          </div>
        </div>
        <div className="tooltip-stat-card">
          <span>Temperature</span>
          <strong>{temp ? `${Math.round(temp)} K` : '—'}</strong>
          <div className="tooltip-meter">
            <div className="meter" style={{ width: `${temperatureMeter * 100}%` }} />
          </div>
        </div>
        <div className="tooltip-stat-card">
          <span>Spectral class</span>
          <strong>{spec}</strong>
          <small>{star.ci.toFixed(2)} B–V</small>
        </div>
        <div className="tooltip-stat-card">
          <span>Proper motion</span>
          <strong>{pmTotal.toFixed(2)} mas/yr</strong>
          <small>RA {star.pmra.toFixed(2)}, Dec {star.pmdec.toFixed(2)}</small>
        </div>
        <div className="tooltip-stat-card">
          <span>Distance band</span>
          <strong>{distanceBand}</strong>
          <div className="tooltip-meter">
            <div className="meter" style={{ width: `${distanceMeter * 100}%` }} />
          </div>
        </div>
      </div>

      {exoplanetHost && (
        <div className="tooltip-exoplanets">
          <div className="tooltip-exoplanets-title">
            🪐 {exoplanetHost.systemName} System · {exoplanetHost.planetCount} Confirmed Planet{exoplanetHost.planetCount > 1 ? 's' : ''}
          </div>
          <div className="tooltip-exoplanets-list">
            {exoplanetHost.planets.map((planet) => (
              <div key={planet.name} className={`exoplanet-chip${planet.hz ? ' hz' : ''}`}>
                <strong>{planet.name}</strong>
                <span>{planet.type} · {planet.period}</span>
                {planet.hz && <em className="hz-tag">Habitable Zone</em>}
              </div>
            ))}
          </div>
        </div>
      )}

      {(Number.isFinite(voyagerYears) || approxRadiusRsun) && (
        <details className="tooltip-expandable">
          <summary>Context &amp; scale</summary>
          <div className="tooltip-context">
            {Number.isFinite(voyagerYears) && voyagerYears > 0 && (
              <div className="context-item">
                <span>Travel time (Voyager 1)</span>
                <strong>{formatTravelDuration(voyagerYears)}</strong>
                <small>at ~17 km/s (interstellar probe)</small>
              </div>
            )}
            {Number.isFinite(parkerYears) && parkerYears > 0 && (
              <div className="context-item">
                <span>Travel time (Parker Probe)</span>
                <strong>{formatTravelDuration(parkerYears)}</strong>
                <small>at ~176 km/s (~10× faster, perihelion)</small>
              </div>
            )}
            {approxRadiusRsun && (
              <div className="context-item">
                <span>Radius</span>
                <strong>{approxRadiusRsun.toFixed(2)}× Sun</strong>
                <small>Estimated from visual mag &amp; temp.</small>
              </div>
            )}
            <div className="size-compare">
              <div className="size-compare-item">
                <div className="size-orb-stage">
                  <div className="size-orb sun" />
                </div>
                <small>The Sun</small>
              </div>
              <div className="size-compare-item">
                <div className="size-orb-stage">
                  <div
                    className="size-orb star"
                    style={{
                      transform: `scale(${scaleRatio})`,
                      background: accentColor || '#ffd27a',
                    }}
                  />
                </div>
                <small>This star</small>
              </div>
            </div>
          </div>
        </details>
      )}

      <div className="tooltip-actions-row">
        {onFlyToStar && (
          <button
            className="tooltip-action-btn"
            onClick={() => (isCurrentAnchor ? onReturnToSun?.() : onFlyToStar(star))}
            title="Warp camera to orbit this star in 3D space"
          >
            {isCurrentAnchor ? '☀ Return to Sun' : '🚀 Fly to star'}
          </button>
        )}
        {onOpenWiki && (
          <button className="tooltip-action-btn" onClick={() => onOpenWiki(tooltipName)}>
            Wiki
          </button>
        )}
        {onShareTarget && (
          <button className="tooltip-action-btn" onClick={() => onShareTarget({
            kind: 'star',
            hip: star.hip,
            idx: star.idx,
            label: tooltipName,
          })}
          >
            Share view
          </button>
        )}
        {onCapturePostcard && (
          <button
            className="tooltip-action-btn"
            onClick={onCapturePostcard}
            title="Download a high-resolution PNG postcard of the current sky"
          >
            📸 Postcard
          </button>
        )}
      </div>
    </div>
  );
});
