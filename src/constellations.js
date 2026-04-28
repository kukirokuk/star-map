function buildConstellationPairs(data) {
  if (!data || data.count <= 0) return [];
  const candidates = [];
  for (let i = 0; i < data.count; i++) {
    if (!Number.isFinite(data.mags[i]) || data.mags[i] > 4.8) continue;
    candidates.push(i);
  }
  candidates.sort((a, b) => data.mags[a] - data.mags[b]);
  const nodes = candidates.slice(0, 140);
  const pairs = [];
  const dedupe = new Set();
  const maxAngle = 0.34;

  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    const ax = data.positions[a * 3];
    const ay = data.positions[a * 3 + 1];
    const az = data.positions[a * 3 + 2];
    const nearest = [];
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j];
      const bx = data.positions[b * 3];
      const by = data.positions[b * 3 + 1];
      const bz = data.positions[b * 3 + 2];
      const dot = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz));
      const angle = Math.acos(dot);
      if (angle > maxAngle) continue;
      nearest.push({ b, score: angle + Math.max(0, data.mags[b] - data.mags[a]) * 0.014 });
    }
    nearest.sort((x, y) => x.score - y.score);
    for (let k = 0; k < Math.min(2, nearest.length); k++) {
      const b = nearest[k].b;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (dedupe.has(key)) continue;
      dedupe.add(key);
      pairs.push([a, b]);
      if (pairs.length >= 180) return pairs;
    }
  }
  return pairs;
}

function findRoot(parents, node) {
  let current = node;
  while (parents[current] !== current) {
    parents[current] = parents[parents[current]];
    current = parents[current];
  }
  return current;
}

function union(parents, a, b) {
  const ra = findRoot(parents, a);
  const rb = findRoot(parents, b);
  if (ra !== rb) {
    parents[rb] = ra;
  }
}

function getConstellationLabel(data, starIndexes, ordinal) {
  const named = [...starIndexes]
    .map((idx) => {
      const hip = Math.round(data.hipIds[idx]);
      return {
        idx,
        name: data.namesMap[hip],
        mag: data.mags[idx],
      };
    })
    .filter((entry) => Boolean(entry.name))
    .sort((a, b) => a.mag - b.mag);
  if (named.length > 0) {
    return `${named[0].name} Group`;
  }
  return `Constellation ${ordinal}`;
}

export function buildConstellationModel(data) {
  if (!data) {
    return {
      pairs: [],
      constellations: [],
      pairToConstellation: [],
      starToConstellation: [],
    };
  }

  const pairs = buildConstellationPairs(data);
  if (pairs.length === 0) {
    return {
      pairs,
      constellations: [],
      pairToConstellation: [],
      starToConstellation: new Array(data.count).fill(null),
    };
  }

  const parents = {};
  for (const [a, b] of pairs) {
    if (parents[a] == null) parents[a] = a;
    if (parents[b] == null) parents[b] = b;
    union(parents, a, b);
  }

  const groupsByRoot = new Map();
  for (const key of Object.keys(parents)) {
    const idx = Number(key);
    const root = findRoot(parents, idx);
    if (!groupsByRoot.has(root)) groupsByRoot.set(root, []);
    groupsByRoot.get(root).push(idx);
  }

  const constellations = [];
  const rootToId = new Map();
  let ordinal = 1;
  for (const [root, starIndexes] of groupsByRoot.entries()) {
    if (starIndexes.length < 2) continue;
    starIndexes.sort((a, b) => data.mags[a] - data.mags[b]);
    const id = `constellation-${ordinal}`;
    const label = getConstellationLabel(data, starIndexes, ordinal);
    constellations.push({
      id,
      label,
      root,
      starIndexes,
      pairIndexes: [],
    });
    rootToId.set(root, id);
    ordinal += 1;
  }

  const constellationById = new Map(
    constellations.map((constellation) => [constellation.id, constellation])
  );
  const pairToConstellation = new Array(pairs.length).fill(null);
  for (let i = 0; i < pairs.length; i++) {
    const [a] = pairs[i];
    const root = findRoot(parents, a);
    const id = rootToId.get(root) ?? null;
    pairToConstellation[i] = id;
    if (id) {
      constellationById.get(id)?.pairIndexes.push(i);
    }
  }

  const starToConstellation = new Array(data.count).fill(null);
  for (const constellation of constellations) {
    for (const idx of constellation.starIndexes) {
      if (starToConstellation[idx] == null) {
        starToConstellation[idx] = constellation.id;
      }
    }
  }

  return {
    pairs,
    constellations,
    pairToConstellation,
    starToConstellation,
  };
}
