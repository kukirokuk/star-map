import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  getJulianDate,
  getObserverDirection,
  isAboveObserverSky,
  toWikiTarget,
  encodePresetPayload,
  decodePresetPayload,
  sanitizeAppearance,
  buildIauStarIndexMap,
  buildEndpointIndices,
  computeStarHrPosition,
  computeStarPairDistancePc,
  estimateTemperatureK,
  estimateRadiusRelativeToSun,
  travelYearsAtSpeed,
  formatTravelDuration,
  computePostcardDimensions,
  capturePostcardPng,
} from '../src/utils.js';
import {
  EXOPLANET_HOSTS_BY_HIP,
  EXOPLANET_HIP_SET,
  getExoplanetHostByHip,
} from '../src/exoplanets.js';
import {
  SKY_CULTURES,
  getSkyCultureById,
  buildHipToIndexMap,
  buildCultureLines,
} from '../src/skyCultures.js';
import {
  DEEP_SKY_NEBULAE,
  computeNebulaLocalPosition,
} from '../src/deepSkyCatalog.js';
import {
  METEOR_SHOWERS,
  raDecDegToUnitVec,
} from '../src/meteorCatalog.js';
import { THEME_PRESETS, COLOR_GRADE_PROFILES } from '../src/constants.js';

test('Julian Date and Observer Zenith Direction', () => {
  const j2000 = new Date('2000-01-01T12:00:00Z');
  assert.equal(getJulianDate(j2000), 2451545.0);

  const dir = getObserverDirection(45, -75, j2000);
  assert.equal(dir.length, 3);
  const norm = Math.hypot(dir[0], dir[1], dir[2]);
  assert.ok(Math.abs(norm - 1.0) < 1e-9, 'Observer zenith vector must be normalized');

  const northPoleDir = getObserverDirection(90, 0, j2000);
  assert.ok(northPoleDir[2] > 0.999, 'North pole zenith points along +Z');

  const polarisLike = { ra: 0.6, dec: 1.55, pmra: 0, pmdec: 0 };
  const southStar = { ra: 0.6, dec: -1.2, pmra: 0, pmdec: 0 };
  assert.equal(isAboveObserverSky(polarisLike, 0, northPoleDir), true);
  assert.equal(isAboveObserverSky(southStar, 0, northPoleDir), false);
});

test('Hertzsprung-Russell (H-R) Diagram 3D Coordinate Mapping', () => {
  const [sunX, sunY, sunZ] = computeStarHrPosition(0.65, 4.83, 10);
  const [rigelX, rigelY] = computeStarHrPosition(-0.03, 0.18, 264);
  const [redDwarfX, redDwarfY] = computeStarHrPosition(1.8, 11.0, 3.5);

  assert.ok(rigelX < sunX && sunX < redDwarfX, 'Hot blue stars map left (-X) of cool red stars (+X)');
  assert.ok(rigelY > sunY && sunY > redDwarfY, 'Luminous supergiants map above (+Y) main sequence and red dwarfs (-Y)');
  assert.ok(Math.abs(sunZ) < 0.3, 'Depth stratification stays bounded');
});

test('True 3D Euclidean Star-to-Star Distance (Fly-To / Star-Hopping)', () => {
  const starA = { ra: 0, dec: 0, dist: 10 };
  const starB = { ra: Math.PI / 2, dec: 0, dist: 10 };
  const distPc = computeStarPairDistancePc(starA, starB);
  assert.ok(Math.abs(distPc - Math.sqrt(200)) < 1e-9);
  assert.equal(computeStarPairDistancePc(starA, starA), 0);
  assert.equal(computeStarPairDistancePc(null, starB), null);
});

test('Exoplanet Host Catalog Integrity and Lookups', () => {
  const hosts = Object.values(EXOPLANET_HOSTS_BY_HIP);
  assert.ok(hosts.length >= 19, 'Catalog contains at least 19 confirmed exoplanet systems');

  for (const host of hosts) {
    assert.equal(EXOPLANET_HIP_SET.has(host.hip), true);
    assert.equal(getExoplanetHostByHip(host.hip)?.systemName, host.systemName);
    assert.ok(Array.isArray(host.planets) && host.planets.length > 0);
  }
  assert.equal(getExoplanetHostByHip(999999999), null);
});

test('Preset Payload UTF-8 Round-Trip and Appearance Sanitization', () => {
  const payload = {
    m: 'hr',
    th: 'nightvision',
    ex: 1,
    an: 8102,
    t: 15000,
    label: 'Tau Ceti · α Cen ★',
  };
  const encoded = encodePresetPayload(payload);
  assert.ok(encoded.length > 0 && !encoded.includes('+'));
  const decoded = decodePresetPayload(encoded);
  assert.deepEqual(decoded, payload);
  assert.equal(decodePresetPayload('%%%invalid-base64%%%'), null);

  assert.ok(THEME_PRESETS.nightvision, 'Night-vision theme preset exists');
  const sanitized = sanitizeAppearance({
    backgroundColor: 'javascript:alert(1)',
    starIntensity: 999,
    shimmerIntensity: -5,
    constellationOpacity: 1.2,
    sunScale: 0.05,
    sunOpacity: 2.5,
    milkyWayOpacity: 9.0,
  });
  assert.equal(sanitized.backgroundColor, THEME_PRESETS.classic.backgroundColor);
  assert.equal(sanitized.starIntensity, 1.8);
  assert.equal(sanitized.shimmerIntensity, 0);
  assert.equal(sanitized.constellationOpacity, 1.2);
  assert.equal(sanitized.sunScale, 0.4);
  assert.equal(sanitized.sunOpacity, 1.6);
  assert.equal(sanitized.milkyWayOpacity, 1.5);
});

test('Wikipedia Target Normalization and Constellation Index Map', () => {
  assert.equal(toWikiTarget('Ursa Major (IAU)'), 'Ursa_Major');
  assert.equal(toWikiTarget('Hyades Group'), 'Hyades');
  assert.equal(toWikiTarget('   '), null);

  const mockData = {
    count: 2,
    raRads: new Float32Array([0, Math.PI / 2]),
    decRads: new Float32Array([0, 0]),
  };
  const map = new Map([
    ['10000,0,0', 0],
    ['0,10000,0', 1],
  ]);
  const segs = new Float32Array([1, 0, 0, 0, 1, 0]);
  const indices = buildEndpointIndices(segs, map);
  assert.deepEqual(Array.from(indices), [0, 1]);
  assert.ok(buildIauStarIndexMap(mockData) instanceof Map);
});

test('Cultural Sky Maps HIP IDs exist in public/stars.bin and build valid lines', () => {
  const buf = fs.readFileSync(new URL('../public/stars.bin', import.meta.url));
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const count = view.getUint32(0, true);
  const hipIds = new Float32Array(count);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const o = 4 + i * 44;
    positions[i * 3] = view.getFloat32(o, true);
    positions[i * 3 + 1] = view.getFloat32(o + 4, true);
    positions[i * 3 + 2] = view.getFloat32(o + 8, true);
    hipIds[i] = view.getFloat32(o + 40, true);
  }
  const catalog = { count, hipIds, positions };
  const hipMap = buildHipToIndexMap(catalog);
  assert.ok(hipMap.size > 80000);

  assert.equal(getSkyCultureById('nonexistent').id, 'iau');
  assert.ok(SKY_CULTURES.length >= 7);

  for (const culture of SKY_CULTURES) {
    if (culture.id === 'iau') continue;
    assert.ok(culture.constellations.length > 0, `${culture.id} must define constellations`);
    for (const entry of culture.constellations) {
      for (const [hipA, hipB] of entry.pairs) {
        assert.ok(hipMap.has(hipA), `Missing HIP ${hipA} in ${culture.id}/${entry.id}`);
        assert.ok(hipMap.has(hipB), `Missing HIP ${hipB} in ${culture.id}/${entry.id}`);
      }
    }
    const targetId = culture.constellations[0].id;
    const built = buildCultureLines(culture.id, hipMap, catalog, targetId);
    assert.ok(built.allIndexPairs.length > 0);
    assert.equal(built.allPositions.length, built.allIndexPairs.length * 3);
    assert.ok(built.selectedIndexPairs && built.selectedIndexPairs.length > 0);
    for (const idx of built.allIndexPairs) {
      assert.ok(idx >= 0 && idx < count);
    }
    for (const v of built.allPositions) {
      assert.ok(Number.isFinite(v));
    }
  }
});

test('Deep-Sky Nebulae, Meteor Showers, and Color Grade Profiles', () => {
  assert.equal(DEEP_SKY_NEBULAE.length, 8);
  for (const neb of DEEP_SKY_NEBULAE) {
    const spherePos = computeNebulaLocalPosition(neb, 0, 0, 1e5);
    const spacePos = computeNebulaLocalPosition(neb, 1, 0, 1e5);
    assert.ok(spherePos.every(Number.isFinite) && spacePos.every(Number.isFinite));
    assert.ok(Math.hypot(...spacePos) >= Math.hypot(...spherePos));
  }

  assert.equal(METEOR_SHOWERS.length, 6);
  for (const shower of METEOR_SHOWERS) {
    const vec = raDecDegToUnitVec(shower.raDeg, shower.decDeg);
    assert.ok(Math.abs(Math.hypot(...vec) - 1.0) < 1e-9);
  }

  for (const themeKey of Object.keys(THEME_PRESETS)) {
    const profile = COLOR_GRADE_PROFILES[themeKey];
    assert.ok(profile, `Missing COLOR_GRADE_PROFILES entry for ${themeKey}`);
    assert.ok(Number.isFinite(profile.bloomIntensity));
    assert.ok(Number.isFinite(profile.vignetteDarkness));
  }
});

test('Astrophysics travel times, Stefan-Boltzmann radius, and duration formatting', () => {
  const proximaVoyager = travelYearsAtSpeed(4.24, 17);
  const proximaParker = travelYearsAtSpeed(4.24, 176);
  const siriusVoyager = travelYearsAtSpeed(8.6, 17);

  assert.ok(proximaVoyager > 74000 && proximaVoyager < 75500, `Expected ~74,772 yr, got ${proximaVoyager}`);
  assert.ok(proximaParker > 7100 && proximaParker < 7350, `Expected ~7,222 yr, got ${proximaParker}`);
  assert.ok(siriusVoyager > 151000 && siriusVoyager < 152500, `Expected ~151,660 yr, got ${siriusVoyager}`);
  assert.equal(travelYearsAtSpeed(10, 0), Infinity);

  assert.equal(formatTravelDuration(420.3), '420 yr');
  assert.equal(formatTravelDuration(7222), '7.2k yr');
  assert.equal(formatTravelDuration(74772), '75k yr');
  assert.equal(formatTravelDuration(9660000), '9.66M yr');
  assert.equal(formatTravelDuration(1234000000), '1.23B yr');

  assert.ok(Math.abs(estimateTemperatureK(0.65) - 5770) < 120);
  const rSun = estimateRadiusRelativeToSun({ ci: 0.65, mag: 4.83, dist: 10 });
  const rSirius = estimateRadiusRelativeToSun({ ci: 0.0, mag: -1.46, dist: 2.64 });
  const rBetelgeuse = estimateRadiusRelativeToSun({ ci: 1.5, mag: 0.45, dist: 152.7 });
  assert.ok(rSun > 0.9 && rSun < 1.1, `Sun radius expected ~1.0, got ${rSun}`);
  assert.ok(rSirius > 1.3 && rSirius < 1.85, `Sirius radius expected ~1.55, got ${rSirius}`);
  assert.ok(rBetelgeuse > 200, `Betelgeuse radius expected >200, got ${rBetelgeuse}`);
});

test('Postcard aspect-ratio scaling and dynamic metadata rendering', () => {
  const cases = [
    [780, 1688],
    [1920, 1080],
    [640, 400],
  ];
  for (const [w, h] of cases) {
    const out = computePostcardDimensions(w, h);
    const inRatio = w / h;
    const outRatio = out.width / out.height;
    assert.ok(Math.abs(outRatio / inRatio - 1) < 0.01, `Aspect ratio distorted for ${w}x${h}`);
    assert.ok(Math.max(out.width, out.height) >= 1200);
  }

  const drawnTexts = [];
  const prevDocument = globalThis.document;
  globalThis.document = {
    querySelector: () => null,
    createElement: (tag) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            font: '',
            textBaseline: '',
            textAlign: '',
            fillRect: () => {},
            drawImage: () => {},
            createLinearGradient: () => ({ addColorStop: () => {} }),
            beginPath: () => {},
            moveTo: () => {},
            lineTo: () => {},
            stroke: () => {},
            fillText: (text) => drawnTexts.push(text),
          }),
          toDataURL: () => 'data:image/png;base64,stub',
        };
      }
      return { download: '', href: '', click: () => {} };
    },
    body: {
      appendChild: () => {},
      removeChild: () => {},
    },
  };

  try {
    const ok = capturePostcardPng({
      canvas: { width: 1280, height: 800 },
      title: 'Sirius',
      subtitle: '3D Space Mode · Spectral · HYG v3.8 (CC BY-SA)',
      metaLeft: '83,479 stars · 326,156 ly',
      metaRight: 'J2000.0',
      backgroundColor: '#000008',
      isNightVision: false,
    });
    assert.equal(ok, true);
    assert.ok(drawnTexts.some((t) => t.includes('Sirius')));
    assert.ok(drawnTexts.some((t) => t.includes('3D Space Mode')));
    assert.ok(drawnTexts.some((t) => t.includes('83,479 stars')));
    assert.ok(drawnTexts.some((t) => t.includes('J2000.0')));
  } finally {
    globalThis.document = prevDocument;
  }
});

test('Phase 2 accessibility and reduced-motion contracts', () => {
  const cp = fs.readFileSync(new URL('../src/ControlPanel.jsx', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

  assert.ok(cp.includes('role="tablist"'));
  assert.ok(cp.includes('role="tab"'));
  assert.ok(cp.includes('role="tabpanel"'));
  assert.ok(cp.includes('aria-selected={activeTab === tab.id}'));
  assert.ok(cp.includes('aria-pressed='));
  assert.ok(cp.includes('aria-valuetext='));

  assert.ok(css.includes('.slider:focus-visible'));
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));

  assert.ok(app.includes('aria-expanded={!panelCollapsed}'));
  assert.ok(app.includes("event.key !== 'Escape'"));
  assert.ok(app.includes('prefers-reduced-motion: reduce'));
});

test('Phase 4 Maeda SHE 3-tab panel, skin tokens, and CSS transition cleanup', () => {
  const cp = fs.readFileSync(new URL('../src/ControlPanel.jsx', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

  assert.equal((css.match(/transition:\s*all\b/g) || []).length, 0, 'No transition: all declarations should remain');
  assert.ok(css.includes('--panel-bg:') && css.includes('[data-layout="dock"]'));
  assert.ok(cp.includes("id: 'explore'") && cp.includes("id: 'timesky'") && cp.includes("id: 'overlays'"));
  assert.ok(!cp.includes("id: 'universal'") && !cp.includes("id: 'filter'"));
  assert.ok(cp.includes('active-filter-chip'));
  assert.ok(cp.includes('details className="advanced-box"'));
  assert.ok(html.includes('Cormorant+Garamond') && html.includes('Plus+Jakarta+Sans') && html.includes('JetBrains+Mono'));
});
