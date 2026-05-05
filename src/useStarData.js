import { useState, useEffect } from 'react';

// 11 floats x 4 bytes = 44 bytes per star
// [nx, ny, nz, dist_pc, ci, mag, pmra_mas, pmdec_mas, ra_rad, dec_rad, hip_id]
const STRIDE = 44;

// Returns 5772 K (solar) as fallback for invalid CI — used for the tempKs typed array.
// NOTE: App.jsx has a copy that returns null instead; update both if the formula changes.
function estimateTemperatureK(ci) {
  if (!Number.isFinite(ci)) return 5772;
  const t1 = 0.92 * ci + 1.7;
  const t2 = 0.92 * ci + 0.62;
  if (t1 <= 0 || t2 <= 0) return 5772;
  return 4600 * ((1 / t1) + (1 / t2));
}

export function useStarData() {
  const [data, setData] = useState(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      fetch('/stars.bin').then(r => r.arrayBuffer()),
      fetch('/stars-names.json').then(r => r.json()),
    ]).then(([buf, namesMap]) => {
      if (cancelled) return;
      const view = new DataView(buf);
      const count = view.getUint32(0, true);

      const positions  = new Float32Array(count * 3);
      const sizes      = new Float32Array(count);
      const distPcs    = new Float32Array(count);
      const distRanks  = new Float32Array(count);  // percentile rank [0,1]
      const cis        = new Float32Array(count);
      const mags       = new Float32Array(count);
      const pmRas      = new Float32Array(count);
      const pmDecs     = new Float32Array(count);
      const raRads     = new Float32Array(count);
      const decRads    = new Float32Array(count);
      const hipIds     = new Float32Array(count);
      const tempKs     = new Float32Array(count);

      // Single parse pass: read all fields, collect distances.
      let maxDistPc = 0;
      const rawDists = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const o = 4 + i * STRIDE;
        const nx     = view.getFloat32(o +  0, true);
        const ny     = view.getFloat32(o +  4, true);
        const nz     = view.getFloat32(o +  8, true);
        const dist   = view.getFloat32(o + 12, true);
        const ci     = view.getFloat32(o + 16, true);
        const mag    = view.getFloat32(o + 20, true);
        const pmra   = view.getFloat32(o + 24, true);
        const pmdec  = view.getFloat32(o + 28, true);
        const rarad  = view.getFloat32(o + 32, true);
        const decrad = view.getFloat32(o + 36, true);
        const hip    = view.getFloat32(o + 40, true);

        positions[i * 3    ] = nx;
        positions[i * 3 + 1] = ny;
        positions[i * 3 + 2] = nz;
        distPcs[i]   = dist;
        rawDists[i] = dist;
        cis[i]       = isFinite(ci)    ? ci    : 0.65;
        tempKs[i]    = estimateTemperatureK(cis[i]);
        mags[i]      = mag;
        pmRas[i]     = isFinite(pmra)  ? pmra  : 0;
        pmDecs[i]    = isFinite(pmdec) ? pmdec : 0;
        raRads[i]    = isFinite(rarad) ? rarad : 0;
        decRads[i]   = isFinite(decrad)? decrad: 0;
        hipIds[i]    = hip;

        const brightness = Math.pow(1 / (dist + 1), 0.38);
        sizes[i] = Math.max(0.4, Math.min(5.0, brightness * 30));

        if (dist > maxDistPc) maxDistPc = dist;
      }

      // Distance percentile ranks without per-star binary searches.
      const order = Array.from({ length: count }, (_, idx) => idx);
      order.sort((a, b) => rawDists[a] - rawDists[b]);
      const invCountM1 = count > 1 ? 1 / (count - 1) : 0;
      for (let rank = 0; rank < count; rank++) {
        distRanks[order[rank]] = rank * invCountM1;
      }

      const distP90 = rawDists[order[Math.floor(count * 0.90)]] ?? 0;
      const distP50 = rawDists[order[Math.floor(count * 0.50)]] ?? 0;

      if (cancelled) return;
      setData({
        count, positions, sizes,
        distPcs, distRanks, cis, mags,
        pmRas, pmDecs, raRads, decRads, hipIds, tempKs,
        maxDistPc, distP90, distP50, namesMap,
      });
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return data;
}
