import { MAS_TO_RAD } from './constants';
import { IAU_LINES_BY_ID } from './iauConstellationLines';

// ─── Julian Date ────────────────────────────────────────────────────────────
export function getJulianDate(date) {
  const time = date.getTime();
  return time / 86400000 + 2440587.5;
}

// ─── Observer Direction ─────────────────────────────────────────────────────
export function getObserverDirection() {
  const lonRad = 0;
  const latRad = 0;
  return {
    x: Math.cos(lonRad) * Math.cos(latRad),
    y: Math.sin(latRad),
    z: Math.sin(lonRad) * Math.cos(latRad),
  };
}

// ─── Above Observer Sky ─────────────────────────────────────────────────────
export function isAboveObserverSky(star, timeOffset, observerDirection) {
  const pmRaRad = star.pmra * MAS_TO_RAD;
  const pmDecRad = star.pmdec * MAS_TO_RAD;
  const x = Math.cos(star.dec) * Math.cos(star.ra + pmRaRad * timeOffset);
  const y = Math.sin(star.dec + pmDecRad * timeOffset);
  const z = Math.cos(star.dec) * Math.sin(star.ra + pmRaRad * timeOffset);
  const dot = x * observerDirection.x + y * observerDirection.y + z * observerDirection.z;
  return dot > 0;
}

// ─── Wiki Target ────────────────────────────────────────────────────────────
export function toWikiTarget(starName) {
  if (!starName) return null;
  const parts = starName.split(' ');
  if (parts.length === 0) return null;
  const alpha = parts[0];
  const constName = parts.slice(1).join('_');
  const constUrl = constName.replace(/ /g, '_');
  return `https://en.wikipedia.org/wiki/${alpha}_${constUrl}`;
}

// ─── Preset Payload Encoding ────────────────────────────────────────────────
export function encodePresetPayload(preset) {
  const json = JSON.stringify(preset);
  return btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

export function decodePresetPayload(encoded) {
  try {
    let padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    padded += '='.repeat((4 - (padded.length % 4)) % 4);
    const json = atob(padded);
    return JSON.parse(json);
  } catch {
    return null;
  }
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
