// Major annual meteor shower radiant catalog (J2000 equatorial coordinates).
// Pure JS module so both R3F components and Node unit tests can import it directly.

export const METEOR_SHOWERS = [
  {
    id: 'perseids',
    name: 'Perseids',
    peak: 'Aug 12–13',
    zhr: 100,
    raDeg: 48,
    decDeg: 58,
    color: '#93c5fd',
  },
  {
    id: 'geminids',
    name: 'Geminids',
    peak: 'Dec 13–14',
    zhr: 120,
    raDeg: 112,
    decDeg: 33,
    color: '#fde68a',
  },
  {
    id: 'leonids',
    name: 'Leonids',
    peak: 'Nov 17–18',
    zhr: 15,
    raDeg: 152,
    decDeg: 22,
    color: '#67e8f9',
  },
  {
    id: 'orionids',
    name: 'Orionids',
    peak: 'Oct 21–22',
    zhr: 20,
    raDeg: 95,
    decDeg: 16,
    color: '#c4b5fd',
  },
  {
    id: 'quadrantids',
    name: 'Quadrantids',
    peak: 'Jan 3–4',
    zhr: 110,
    raDeg: 230,
    decDeg: 49,
    color: '#7dd3fc',
  },
  {
    id: 'eta-aquariids',
    name: 'Eta Aquariids',
    peak: 'May 5–6',
    zhr: 50,
    raDeg: 338,
    decDeg: -1,
    color: '#5eead4',
  },
];

export function raDecDegToUnitVec(raDeg, decDeg) {
  const ra = ((Number.isFinite(raDeg) ? raDeg : 0) * Math.PI) / 180;
  const dec = ((Number.isFinite(decDeg) ? decDeg : 0) * Math.PI) / 180;
  const cosDec = Math.cos(dec);
  return [cosDec * Math.cos(ra), cosDec * Math.sin(ra), Math.sin(dec)];
}
