function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function getDistanceColorRGB(rank) {
  const t = clamp01(rank);
  let r;
  let g;
  let b;

  if (t < 0.16) {
    const s = t / 0.16;
    r = 1.0 - 0.08 * s;
    g = 1.0 - 0.03 * s;
    b = 1.0;
  } else if (t < 0.34) {
    const s = (t - 0.16) / 0.18;
    r = 0.92 - 0.42 * s;
    g = 0.97 - 0.22 * s;
    b = 1.0;
  } else if (t < 0.52) {
    const s = (t - 0.34) / 0.18;
    r = 0.50 + 0.35 * s;
    g = 0.75 + 0.20 * s;
    b = 1.0 - 0.45 * s;
  } else if (t < 0.68) {
    const s = (t - 0.52) / 0.16;
    r = 0.85 + 0.15 * s;
    g = 0.95 + 0.05 * s;
    b = 0.55 - 0.40 * s;
  } else if (t < 0.84) {
    const s = (t - 0.68) / 0.16;
    r = 1.0;
    g = 1.0 - 0.45 * s;
    b = 0.15 - 0.10 * s;
  } else if (t < 0.94) {
    const s = (t - 0.84) / 0.10;
    r = 1.0;
    g = 0.55 - 0.35 * s;
    b = 0.05;
  } else {
    const s = (t - 0.94) / 0.06;
    r = 1.0;
    g = 0.20 - 0.20 * s;
    b = 0.05 - 0.05 * s;
  }

  return [clamp01(r), clamp01(g), clamp01(b)];
}

export function getSpectralColorRGB(ci) {
  let r;
  let g;
  let b;

  if (ci < -0.15) {
    r = 0.45;
    g = 0.55;
    b = 1.0;
  } else if (ci < 0.0) {
    const s = (ci + 0.15) / 0.15;
    r = 0.10 + 0.35 * s;
    g = 0.35 + 0.20 * s;
    b = 1.0;
  } else if (ci < 0.30) {
    const s = ci / 0.30;
    r = 0.45 + 0.55 * s;
    g = 0.55 + 0.40 * s;
    b = 1.0 - 0.10 * s;
  } else if (ci < 0.58) {
    const s = (ci - 0.30) / 0.28;
    r = 1.0;
    g = 0.95 + 0.05 * s;
    b = 0.90 - 0.45 * s;
  } else if (ci < 0.82) {
    const s = (ci - 0.58) / 0.24;
    r = 1.0;
    g = 1.0 - 0.10 * s;
    b = 0.45 - 0.40 * s;
  } else if (ci < 1.40) {
    const s = (ci - 0.82) / 0.58;
    r = 1.0;
    g = 0.90 - 0.55 * s;
    b = 0.05;
  } else {
    const s = Math.min((ci - 1.40) / 0.60, 1.0);
    r = 1.0;
    g = 0.35 - 0.32 * s;
    b = 0.03;
  }

  return [clamp01(r), clamp01(g), clamp01(b)];
}

export function getStarColorRGB(colorMode, data, index) {
  if (!data || index == null || index < 0 || index >= data.count) {
    return [1.0, 0.86, 0.45];
  }

  if (colorMode === 'spectral') {
    return getSpectralColorRGB(data.cis[index]);
  }
  return getDistanceColorRGB(data.distRanks[index]);
}

export function rgbToCss([r, g, b]) {
  return `rgb(${Math.round(clamp01(r) * 255)}, ${Math.round(clamp01(g) * 255)}, ${Math.round(
    clamp01(b) * 255
  )})`;
}
