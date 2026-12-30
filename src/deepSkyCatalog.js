// Curated catalog of 8 iconic deep-sky nebulae & galaxies with J2000 coordinates and distances.
// Pure JS module so both R3F components and Node unit tests can import it directly.

export const DEEP_SKY_NEBULAE = [
  {
    id: 'm42',
    catalogId: 'M42',
    name: 'Orion Nebula',
    kind: 'Emission Nebula',
    raDeg: 83.822,
    decDeg: -5.391,
    distPc: 412,
    size: 0.44,
    colorA: '#ff5d9e',
    colorB: '#5a8fff',
    description: 'Nearest massive star-forming nursery glowing brightly below Orion’s Belt.',
  },
  {
    id: 'ngc3372',
    catalogId: 'NGC 3372',
    name: 'Carina Nebula',
    kind: 'H II Region',
    raDeg: 161.265,
    decDeg: -59.867,
    distPc: 2600,
    size: 0.62,
    colorA: '#ff7b47',
    colorB: '#38bdf8',
    description: 'Vast southern star nursery housing the hypergiant Eta Carinae.',
  },
  {
    id: 'm8',
    catalogId: 'M8',
    name: 'Lagoon Nebula',
    kind: 'Emission Nebula',
    raDeg: 270.904,
    decDeg: -24.387,
    distPc: 1250,
    size: 0.40,
    colorA: '#fb7185',
    colorB: '#c084fc',
    description: 'Giant interstellar cloud divided by a dark dust lane near Sagittarius.',
  },
  {
    id: 'm16',
    catalogId: 'M16',
    name: 'Eagle Nebula',
    kind: 'Emission Nebula',
    raDeg: 274.700,
    decDeg: -13.783,
    distPc: 1740,
    size: 0.42,
    colorA: '#f59e0b',
    colorB: '#22d3ee',
    description: 'Active star cluster sculpted into the iconic Pillars of Creation.',
  },
  {
    id: 'm1',
    catalogId: 'M1',
    name: 'Crab Nebula',
    kind: 'Supernova Remnant',
    raDeg: 83.633,
    decDeg: 22.014,
    distPc: 2000,
    size: 0.30,
    colorA: '#38bdf8',
    colorB: '#f472b6',
    description: 'Expanding filamentary remnant of the bright supernova observed in AD 1054.',
  },
  {
    id: 'ngc7293',
    catalogId: 'NGC 7293',
    name: 'Helix Nebula',
    kind: 'Planetary Nebula',
    raDeg: 337.411,
    decDeg: -20.837,
    distPc: 200,
    size: 0.28,
    colorA: '#2dd4bf',
    colorB: '#fb7185',
    description: 'One of the closest bright planetary nebulae cast off by a dying Sun-like star.',
  },
  {
    id: 'm45',
    catalogId: 'M45',
    name: 'Pleiades Nebula',
    kind: 'Reflection Nebula',
    raDeg: 56.750,
    decDeg: 24.117,
    distPc: 136,
    size: 0.36,
    colorA: '#60a5fa',
    colorB: '#93c5fd',
    description: 'Delicate sapphire dust veils illuminated by the hot Seven Sisters cluster.',
  },
  {
    id: 'm31',
    catalogId: 'M31',
    name: 'Andromeda Galaxy',
    kind: 'Spiral Galaxy',
    raDeg: 10.685,
    decDeg: 41.269,
    distPc: 765000,
    size: 0.72,
    colorA: '#fde68a',
    colorB: '#818cf8',
    description: 'Nearest major spiral galaxy, ~2.5 million light-years away in Andromeda.',
  },
];

// Matches StarField.jsx's equatorial projection + logarithmic 3D Space radius morph.
export function computeNebulaLocalPosition(nebula, viewMorph = 0, hrMorph = 0, catalogMaxDistPc = 1e5) {
  if (!nebula) return [0, 0, 0];
  const ra = (nebula.raDeg * Math.PI) / 180;
  const dec = (nebula.decDeg * Math.PI) / 180;
  const nx = Math.cos(dec) * Math.cos(ra);
  const ny = Math.cos(dec) * Math.sin(ra);
  const nz = Math.sin(dec);

  const safeMax = Math.max(catalogMaxDistPc || 1e5, 1);
  const distNorm = Math.max(0, Math.min(1, Math.log2(nebula.distPc + 1) / Math.log2(safeMax + 1)));
  const spaceRadius = 1.0 + (15.0 - 1.0) * Math.pow(distNorm, 0.85);
  const radius = 1.0 + (spaceRadius - 1.0) * Math.max(0, Math.min(1, viewMorph));

  // Keep slight outward push on sphere so nebulae sit just behind stars without z-fighting
  const spherePush = viewMorph < 0.1 && hrMorph < 0.1 ? 0.992 : 1.0;
  return [nx * radius * spherePush, ny * radius * spherePush, nz * radius * spherePush];
}
