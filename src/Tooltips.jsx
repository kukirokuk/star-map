export function ConstellationTooltip({
  constellation,
  starsInConstellation,
  mode = 'selected',
  onClearFocus,
  isFavorite,
  onToggleFavorite,
  onShareTarget,
  onOpenWiki,
  onCapturePostcard,
}) {
  if (!constellation) return null;
  const distancesLy = starsInConstellation.map((star) => star.dist * 3.26156);
  const minDistance = distancesLy.length ? Math.min(...distancesLy) : null;
  const maxDistance = distancesLy.length ? Math.max(...distancesLy) : null;

  return (
    <div className="star-tooltip" role="region" aria-label={`Constellation details for ${constellation.label}`}>
      <div className="tooltip-header">
        <div className="tooltip-name-row">
          <div className="tooltip-name" dir="auto">{constellation.label}</div>
          <div className="tooltip-header-actions">
            <div className="tooltip-id">{mode === 'hovered' ? 'Hovered asterism' : 'Selected constellation'}</div>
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
        {onCapturePostcard && (
          <button className="tooltip-action-btn" onClick={onCapturePostcard}>
            📸 Postcard
          </button>
        )}
      </div>
      <div className="tooltip-footnote">
        Click any highlighted star to inspect it individually.
      </div>
    </div>
  );
}

export function IauConstellationTooltip({ constellation, onOpenWiki, onClearFocus, onCapturePostcard }) {
  if (!constellation) return null;
  const isCultural = Boolean(constellation.cultureLabel || constellation.meaning);
  return (
    <div className="star-tooltip iau-tooltip" role="region" aria-label={`Sky pattern details for ${constellation.name}`}>
      <div className="tooltip-header">
        <div className="tooltip-name-row">
          <div className="tooltip-name" dir="auto">
            {constellation.name}
            {constellation.nativeName ? ` · ${constellation.nativeName}` : ''}
          </div>
          <div className="tooltip-header-actions">
            <div className="tooltip-id">{constellation.abbr}</div>
            <div className="tooltip-id">{isCultural ? constellation.cultureLabel : 'IAU official'}</div>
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
          <span>{isCultural ? 'Tradition' : 'Family'}</span>
          <strong>{constellation.family}</strong>
          <small>{isCultural ? (constellation.region || 'Cultural asterism') : 'Traditional grouping'}</small>
        </div>
      </div>
      {isCultural && constellation.meaning && (
        <div className="tooltip-row" style={{ alignItems: 'flex-start', gap: '10px' }}>
          <span>Lore</span>
          <span style={{ textAlign: 'right', maxWidth: '240px', lineHeight: 1.4 }}>
            {constellation.meaning}
          </span>
        </div>
      )}
      {!isCultural && (
        <div className="tooltip-row">
          <span>Zodiac</span>
          <span>{constellation.zodiac ? 'Yes' : 'No'}</span>
        </div>
      )}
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
        {onCapturePostcard && (
          <button className="tooltip-action-btn" onClick={onCapturePostcard}>
            📸 Postcard
          </button>
        )}
      </div>
      <div className="tooltip-footnote">
        {isCultural
          ? 'Cultural star pattern mapped directly onto Hipparcos stars—follows 3D Space, Time Travel, and H–R Diagram morphs.'
          : 'Official constellations are sky regions. Pattern lines in this map are simplified visual aids and can look different from reference charts.'}
      </div>
    </div>
  );
}

export function WikiPreview({ preview, onClose, onOpenExternal }) {
  if (!preview) return null;
  return (
    <aside className="wiki-preview" role="region" aria-label={`Wikipedia preview for ${preview.title || 'selected target'}`}>
      <div className="wiki-preview-header">
        <div>
          <strong>{preview.title || 'Wikipedia preview'}</strong>
          {preview.url && <div className="wiki-preview-url">{preview.url}</div>}
        </div>
        <button className="tooltip-action-btn" aria-label="Close Wikipedia preview" onClick={onClose}>Close</button>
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
