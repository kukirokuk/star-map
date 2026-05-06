import { MAS_TO_RAD } from './constants';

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
  } catch (e) {
    return null;
  }
}

// ─── Constellation Index Mapping ────────────────────────────────────────────
export function buildIauStarIndexMap(namedStars) {
  const map = {};
  for (const star of namedStars) {
    const lower = star.name.toLowerCase();
    if (!map[lower]) map[lower] = [];
    map[lower].push(star.idx);
  }
  return map;
}

// ─── Endpoint Indices ───────────────────────────────────────────────────────
export function buildEndpointIndices(namedStars) {
  const map = {};
  for (const star of namedStars) {
    const lower = star.name.toLowerCase();
    if (!map[lower]) {
      map[lower] = star.idx;
    }
  }
  return map;
}
