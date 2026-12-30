import { MAS_TO_RAD, THEME_PRESETS } from './constants.js';
import { IAU_LINES_BY_ID } from './iauConstellationLines.js';

// ─── Julian Date ────────────────────────────────────────────────────────────
export function getJulianDate(date) {
  return date.getTime() / 86400000 + 2440587.5;
}

// ─── Observer Direction ─────────────────────────────────────────────────────
export function getObserverDirection(latitudeDeg = 0, longitudeDeg = 0, date = new Date()) {
  const safeLat = Number.isFinite(latitudeDeg) ? latitudeDeg : 0;
  const safeLon = Number.isFinite(longitudeDeg) ? longitudeDeg : 0;
  const safeDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const latRad = (safeLat * Math.PI) / 180;
  const jd = getJulianDate(safeDate);
  const t = (jd - 2451545.0) / 36525.0;
  const gmstDeg = (
    280.46061837
    + 360.98564736629 * (jd - 2451545.0)
    + 0.000387933 * t * t
    - (t * t * t) / 38710000
  );
  const lstRad = (((gmstDeg + safeLon) % 360 + 360) % 360) * (Math.PI / 180);
  return [
    Math.cos(latRad) * Math.cos(lstRad),
    Math.cos(latRad) * Math.sin(lstRad),
    Math.sin(latRad),
  ];
}

// ─── Above Observer Sky ─────────────────────────────────────────────────────
export function isCoordinatesAboveObserverSky(raRad, decRad, pmRaMas, pmDecMas, timeOffset, observerDirection) {
  if (!Array.isArray(observerDirection) || observerDirection.length < 3) return true;
  const ra = raRad + pmRaMas * timeOffset * MAS_TO_RAD;
  const dec = Math.max(
    -Math.PI / 2,
    Math.min(Math.PI / 2, decRad + pmDecMas * timeOffset * MAS_TO_RAD)
  );
  const x = Math.cos(dec) * Math.cos(ra);
  const y = Math.cos(dec) * Math.sin(ra);
  const z = Math.sin(dec);
  return x * observerDirection[0] + y * observerDirection[1] + z * observerDirection[2] >= 0;
}

export function isAboveObserverSky(star, timeOffset, observerDirection) {
  if (!star) return false;
  return isCoordinatesAboveObserverSky(
    star.ra,
    star.dec,
    star.pmra,
    star.pmdec,
    timeOffset,
    observerDirection
  );
}

// ─── Wiki Target ────────────────────────────────────────────────────────────
export function toWikiTarget(label) {
  const normalized = String(label || '')
    .trim()
    .replace(/\s+\(IAU\)$/i, '')
    .replace(/\s+Group$/i, '')
    .replace(/\s+/g, '_');
  if (!normalized) return null;
  return encodeURIComponent(normalized);
}

// ─── Preset Payload Encoding & Sanitization ─────────────────────────────────
export function encodePresetPayload(preset) {
  try {
    const json = JSON.stringify(preset);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const b64 = btoa(binary);
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch {
    return '';
  }
}

export function decodePresetPayload(encoded) {
  try {
    const normalized = String(encoded || '')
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

function clampRange(val, min, max, fallback) {
  return Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : fallback;
}

export function sanitizeAppearance(raw, fallback = THEME_PRESETS.classic) {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const bg = typeof raw.backgroundColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.backgroundColor)
    ? raw.backgroundColor
    : fallback.backgroundColor;
  return {
    backgroundColor: bg,
    starIntensity: clampRange(Number(raw.starIntensity), 0.55, 1.8, fallback.starIntensity),
    shimmerIntensity: clampRange(Number(raw.shimmerIntensity), 0, 1.5, fallback.shimmerIntensity),
    constellationOpacity: clampRange(Number(raw.constellationOpacity), 0.6, 1.6, fallback.constellationOpacity),
    sunScale: clampRange(Number(raw.sunScale), 0.4, 1.2, fallback.sunScale),
    sunOpacity: clampRange(Number(raw.sunOpacity), 0, 1.6, fallback.sunOpacity),
    milkyWayOpacity: clampRange(Number(raw.milkyWayOpacity), 0, 1.5, fallback.milkyWayOpacity ?? 0.72),
  };
}

// ─── Constellation Index Mapping ────────────────────────────────────────────
export function buildIauStarIndexMap(data) {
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

// ─── Endpoint Indices ───────────────────────────────────────────────────────
export function buildEndpointIndices(segsFlat, iauStarIndexMap) {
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

// ─── H–R Diagram Coordinate Mapping ─────────────────────────────────────────
// Maps B–V color index (ci), apparent magnitude (mag), and distance (distPc)
// into local 3D H–R scatter plot coordinates in [-0.88, +0.88] range.
export function computeStarHrPosition(ci, mag, distPc) {
  const safeCi = Number.isFinite(ci) ? Math.max(-0.4, Math.min(2.0, ci)) : 0.65;
  const safeDist = Math.max(0.1, Number.isFinite(distPc) ? distPc : 10);
  const absMag = (Number.isFinite(mag) ? mag : 5) - 5 * (Math.log10(safeDist) - 1);
  const clampedAbsMag = Math.max(-9.5, Math.min(15.5, absMag));

  // X: hot blue O/B stars on left (-0.82), cool red M stars on right (+0.82)
  const hrX = ((safeCi + 0.4) / 2.4) * 1.64 - 0.82;
  // Y: bright supergiants at top (+0.76), dim dwarfs at bottom (-0.76)
  const hrY = ((3.0 - clampedAbsMag) / 12.5) * 0.76;
  // Z: subtle depth stratification by log distance so 3D rotation has parallax
  const hrZ = ((Math.log10(Math.max(1, safeDist)) / 5.0) - 0.45) * 0.22;
  return [hrX, hrY, hrZ];
}

// ─── Star-to-Star 3D Distance (Parsecs) ─────────────────────────────────────
export function computeStarPairDistancePc(starA, starB) {
  if (!starA || !starB) return null;
  const ax = starA.dist * Math.cos(starA.dec) * Math.cos(starA.ra);
  const ay = starA.dist * Math.cos(starA.dec) * Math.sin(starA.ra);
  const az = starA.dist * Math.sin(starA.dec);
  const bx = starB.dist * Math.cos(starB.dec) * Math.cos(starB.ra);
  const by = starB.dist * Math.cos(starB.dec) * Math.sin(starB.ra);
  const bz = starB.dist * Math.sin(starB.dec);
  return Math.hypot(ax - bx, ay - by, az - bz);
}

// ─── Stellar Physics Estimates (Single Source of Truth) ─────────────────────
const SPEED_OF_LIGHT_KM_S = 299792.458;

export function estimateTemperatureK(ci) {
  if (!Number.isFinite(ci)) return null;
  const t1 = 0.92 * ci + 1.7;
  const t2 = 0.92 * ci + 0.62;
  if (t1 <= 0 || t2 <= 0) return null;
  return 4600 * ((1 / t1) + (1 / t2));
}

export function travelYearsAtSpeed(distanceLy, speedKmS) {
  if (!Number.isFinite(distanceLy) || distanceLy < 0) return Infinity;
  if (!Number.isFinite(speedKmS) || speedKmS <= 0) return Infinity;
  return distanceLy * (SPEED_OF_LIGHT_KM_S / speedKmS);
}

export function formatTravelDuration(years) {
  if (!Number.isFinite(years) || years < 0) return '—';
  if (years < 1000) return `${Math.round(years)} yr`;
  if (years < 1e6) return `${(years / 1e3).toFixed(years < 1e4 ? 1 : 0)}k yr`;
  if (years < 1e9) return `${(years / 1e6).toFixed(years < 1e7 ? 2 : 1)}M yr`;
  return `${(years / 1e9).toFixed(2)}B yr`;
}

// Stefan-Boltzmann law: L / L_sun = (R / R_sun)^2 * (T / T_sun)^4
// => R / R_sun = sqrt(L / L_sun) / (T / T_sun)^2
export function estimateRadiusRelativeToSun(star) {
  if (!star) return null;
  const temp = estimateTemperatureK(star.ci);
  if (!temp || !Number.isFinite(temp)) return null;
  const absMag = star.mag - 5 * (Math.log10(Math.max(star.dist, 0.001)) - 1);
  const luminosity = Math.pow(10, (4.83 - absMag) / 2.5);
  if (!Number.isFinite(luminosity) || luminosity <= 0) return null;
  const tempRatio = temp / 5772;
  if (!Number.isFinite(tempRatio) || tempRatio <= 0) return null;
  const radiusSun = Math.sqrt(luminosity) / (tempRatio * tempRatio);
  return Number.isFinite(radiusSun) && radiusSun > 0 ? radiusSun : null;
}

export function computePostcardDimensions(srcW, srcH) {
  const safeW = Number.isFinite(srcW) && srcW > 0 ? srcW : 1600;
  const safeH = Number.isFinite(srcH) && srcH > 0 ? srcH : 1000;
  const minScale = Math.max(1, 1200 / Math.max(safeW, safeH));
  return {
    width: Math.round(safeW * minScale),
    height: Math.round(safeH * minScale),
  };
}

// ─── Cinematic Postcard Snapshot Export ─────────────────────────────────────
export function capturePostcardPng(arg1 = {}, arg2 = null) {
  const isLegacySignature = arg2 && typeof arg2 === 'object' && arg1 && typeof arg1 === 'object' && 'width' in arg1;
  const opts = isLegacySignature ? arg2 : (arg1 || {});
  const glCanvas = isLegacySignature
    ? arg1
    : (opts.canvas || document.querySelector('.app canvas'));
  if (!glCanvas) return false;

  const {
    title = 'Stellar Atlas',
    subtitle = 'HYG v3.8 (CC BY-SA)',
    metaLeft = '',
    metaRight = '',
    backgroundColor = '#000008',
    isNightVision = false,
  } = opts;

  const { width, height } = computePostcardDimensions(glCanvas.width, glCanvas.height);
  const footerHeight = Math.round(height * 0.11);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return false;

  ctx.fillStyle = backgroundColor || '#000008';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(glCanvas, 0, 0, width, height);

  // Subtle vignette + bottom footer bar
  const grad = ctx.createLinearGradient(0, height - footerHeight * 1.45, 0, height);
  grad.addColorStop(0, 'rgba(3, 6, 18, 0)');
  grad.addColorStop(0.35, isNightVision ? 'rgba(18, 0, 4, 0.86)' : 'rgba(5, 10, 26, 0.88)');
  grad.addColorStop(1, isNightVision ? 'rgba(12, 0, 2, 0.96)' : 'rgba(3, 6, 18, 0.96)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, height - footerHeight * 1.45, width, footerHeight * 1.45);

  // Top border line of footer
  ctx.strokeStyle = isNightVision ? 'rgba(255, 70, 70, 0.35)' : 'rgba(130, 185, 255, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(Math.round(width * 0.035), height - footerHeight);
  ctx.lineTo(Math.round(width * 0.965), height - footerHeight);
  ctx.stroke();

  const padX = Math.round(width * 0.035);
  const baseTop = height - Math.round(footerHeight * 0.62);
  const subTop = height - Math.round(footerHeight * 0.26);

  ctx.fillStyle = isNightVision ? '#ff6b6b' : '#f4f1ea';
  ctx.font = `600 ${Math.round(height * 0.028)}px "Cormorant Garamond", Georgia, serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText(`✦ ${title}`, padX, baseTop);

  ctx.fillStyle = isNightVision ? 'rgba(255, 130, 130, 0.8)' : 'rgba(226, 222, 210, 0.82)';
  ctx.font = `400 ${Math.round(height * 0.015)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(subtitle, padX, subTop);

  ctx.textAlign = 'right';
  if (metaLeft) {
    ctx.fillStyle = isNightVision ? '#ff8585' : '#e8c373';
    ctx.font = `500 ${Math.round(height * 0.0155)}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.fillText(metaLeft, width - padX, baseTop);
  }
  if (metaRight) {
    ctx.fillStyle = isNightVision ? 'rgba(255, 120, 120, 0.72)' : 'rgba(226, 222, 210, 0.72)';
    ctx.font = `400 ${Math.round(height * 0.0135)}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.fillText(metaRight, width - padX, subTop);
  }

  const dataUrl = outCanvas.toDataURL('image/png');
  const link = document.createElement('a');
  const slug = String(title || 'stellar-atlas')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  link.download = `${slug || 'stellar-atlas'}-postcard.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}

