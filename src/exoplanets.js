// Curated catalog of notable confirmed exoplanet host stars cross-matched by Hipparcos (HIP) ID.
// Sources: NASA Exoplanet Archive / Habitable Exoplanets Catalog.

export const EXOPLANET_HOSTS_BY_HIP = {
  70890: {
    hip: 70890,
    systemName: 'Proxima Centauri',
    planetCount: 2,
    hasHabitableZone: true,
    summary: 'Closest known exoplanet system to the Solar System (4.24 ly).',
    planets: [
      { name: 'Proxima Centauri b', type: '1.07 M⊕ Terrestrial', period: '11.2 d', hz: true },
      { name: 'Proxima Centauri d', type: '0.26 M⊕ Sub-Earth', period: '5.1 d', hz: false },
    ],
  },
  8102: {
    hip: 8102,
    systemName: 'Tau Ceti',
    planetCount: 4,
    hasHabitableZone: true,
    summary: 'Nearby Sun-like G8V star with four confirmed super-Earths and a debris disk.',
    planets: [
      { name: 'Tau Ceti g', type: '1.75 M⊕ Super-Earth', period: '20.0 d', hz: false },
      { name: 'Tau Ceti h', type: '1.83 M⊕ Super-Earth', period: '49.4 d', hz: false },
      { name: 'Tau Ceti e', type: '3.93 M⊕ Super-Earth', period: '162.9 d', hz: true },
      { name: 'Tau Ceti f', type: '3.93 M⊕ Super-Earth', period: '636.1 d', hz: true },
    ],
  },
  16537: {
    hip: 16537,
    systemName: 'Epsilon Eridani (Ran)',
    planetCount: 1,
    hasHabitableZone: false,
    summary: 'Young K2V star at 10.5 ly with a Jupiter-mass planet and twin debris belts.',
    planets: [
      { name: 'Epsilon Eridani b (Ægir)', type: '0.66 M♃ Gas Giant', period: '7.37 yr', hz: false },
    ],
  },
  113357: {
    hip: 113357,
    systemName: '51 Pegasi (Helvetios)',
    planetCount: 1,
    hasHabitableZone: false,
    summary: 'First Sun-like star discovered to host an exoplanet (1995 Nobel Prize discovery).',
    planets: [
      { name: '51 Pegasi b (Dimidium)', type: '0.46 M♃ Hot Jupiter', period: '4.23 d', hz: false },
    ],
  },
  43587: {
    hip: 43587,
    systemName: '55 Cancri (Copernicus)',
    planetCount: 5,
    hasHabitableZone: true,
    summary: 'Compact five-planet system including lava-world 55 Cancri e and habitable-zone giant 55 Cnc f.',
    planets: [
      { name: '55 Cancri e (Janssen)', type: '8.0 M⊕ Ultra-Hot Super-Earth', period: '0.74 d', hz: false },
      { name: '55 Cancri b (Galileo)', type: '0.83 M♃ Warm Jupiter', period: '14.65 d', hz: false },
      { name: '55 Cancri c (Brahe)', type: '0.17 M♃ Saturn-mass', period: '44.4 d', hz: false },
      { name: '55 Cancri f (Harriot)', type: '0.14 M♃ Habitable-Zone Giant', period: '262 d', hz: true },
      { name: '55 Cancri d (Lipperhey)', type: '3.88 M♃ Cold Gas Giant', period: '14.0 yr', hz: false },
    ],
  },
  113368: {
    hip: 113368,
    systemName: 'Fomalhaut',
    planetCount: 1,
    hasHabitableZone: false,
    summary: 'Bright A3V star surrounded by an iconic dusty debris ring imaged by Hubble and JWST.',
    planets: [
      { name: 'Fomalhaut b (Dagon)', type: 'Dust Cloud / Protoplanetary Candidate', period: '~1700 yr', hz: false },
    ],
  },
  27321: {
    hip: 27321,
    systemName: 'Beta Pictoris',
    planetCount: 2,
    hasHabitableZone: false,
    summary: 'Young A6V star with a warped edge-on protoplanetary disk and two directly imaged gas giants.',
    planets: [
      { name: 'Beta Pictoris c', type: '8.2 M♃ Gas Giant', period: '3.3 yr', hz: false },
      { name: 'Beta Pictoris b', type: '11.9 M♃ Super-Jupiter', period: '23.6 yr', hz: false },
    ],
  },
  37826: {
    hip: 37826,
    systemName: 'Pollux (Beta Geminorum)',
    planetCount: 1,
    hasHabitableZone: false,
    summary: 'Closest evolved orange giant star (33.8 ly), hosting a confirmed gas giant.',
    planets: [
      { name: 'Pollux b (Thestias)', type: '2.3 M♃ Gas Giant', period: '589.6 d', hz: false },
    ],
  },
  21421: {
    hip: 21421,
    systemName: 'Aldebaran (Alpha Tauri)',
    planetCount: 1,
    hasHabitableZone: false,
    summary: 'Red giant eye of Taurus hosting a massive planetary companion.',
    planets: [
      { name: 'Aldebaran b', type: '6.47 M♃ Super-Jupiter', period: '628.9 d', hz: false },
    ],
  },
  113020: {
    hip: 113020,
    systemName: 'Gliese 876',
    planetCount: 4,
    hasHabitableZone: true,
    summary: 'Red dwarf at 15.2 ly with four planets locked in a 1:2:4 Laplace orbital resonance.',
    planets: [
      { name: 'Gliese 876 d', type: '6.8 M⊕ Super-Earth', period: '1.94 d', hz: false },
      { name: 'Gliese 876 c', type: '0.71 M♃ Gas Giant', period: '30.1 d', hz: true },
      { name: 'Gliese 876 b', type: '2.28 M♃ Gas Giant', period: '61.1 d', hz: true },
      { name: 'Gliese 876 e', type: '14.6 M⊕ Neptune-like', period: '124.3 d', hz: false },
    ],
  },
  74995: {
    hip: 74995,
    systemName: 'Gliese 581',
    planetCount: 3,
    hasHabitableZone: false,
    summary: 'Compact M3V red dwarf system at 20.5 ly with three close-in super-Earths/Neptunes.',
    planets: [
      { name: 'Gliese 581 e', type: '1.7 M⊕ Terrestrial', period: '3.15 d', hz: false },
      { name: 'Gliese 581 b', type: '15.8 M⊕ Warm Neptune', period: '5.37 d', hz: false },
      { name: 'Gliese 581 c', type: '5.5 M⊕ Super-Earth', period: '12.9 d', hz: false },
    ],
  },
  84709: {
    hip: 84709,
    systemName: 'Gliese 667 C',
    planetCount: 2,
    hasHabitableZone: true,
    summary: 'M-dwarf member of a triple-star system at 23.6 ly with a habitable-zone super-Earth.',
    planets: [
      { name: 'Gliese 667 C b', type: '5.6 M⊕ Super-Earth', period: '7.2 d', hz: false },
      { name: 'Gliese 667 C c', type: '3.8 M⊕ Super-Earth', period: '28.1 d', hz: true },
    ],
  },
  24186: {
    hip: 24186,
    systemName: "Kapteyn's Star",
    planetCount: 2,
    hasHabitableZone: true,
    summary: 'Ancient galactic halo subdwarf at 12.8 ly.',
    planets: [
      { name: 'Kapteyn b', type: '4.8 M⊕ Super-Earth Candidate', period: '48.6 d', hz: true },
      { name: 'Kapteyn c', type: '7.0 M⊕ Super-Earth', period: '121.5 d', hz: false },
    ],
  },
  54035: {
    hip: 54035,
    systemName: 'Lalande 21185',
    planetCount: 2,
    hasHabitableZone: false,
    summary: 'Brightest red dwarf in the northern hemisphere (8.31 ly) with two planetary companions.',
    planets: [
      { name: 'Lalande 21185 b', type: '2.69 M⊕ Super-Earth', period: '12.94 d', hz: false },
      { name: 'Lalande 21185 c', type: '13.6 M⊕ Cold Neptune', period: '2946 d', hz: false },
    ],
  },
  36208: {
    hip: 36208,
    systemName: "Luyten's Star",
    planetCount: 2,
    hasHabitableZone: true,
    summary: 'Nearby M3.5V red dwarf (12.36 ly) in Canis Minor with a temperate super-Earth.',
    planets: [
      { name: 'GJ 273 c', type: '1.18 M⊕ Terrestrial', period: '4.72 d', hz: false },
      { name: 'GJ 273 b', type: '2.89 M⊕ Super-Earth', period: '18.65 d', hz: true },
    ],
  },
  108870: {
    hip: 108870,
    systemName: 'Epsilon Indi',
    planetCount: 1,
    hasHabitableZone: false,
    summary: 'K5V star at 11.9 ly hosting a cold super-Jupiter directly imaged by JWST.',
    planets: [
      { name: 'Epsilon Indi Ab', type: '6.3 M♃ Cold Super-Jupiter', period: '~45 yr', hz: false },
    ],
  },
  53721: {
    hip: 53721,
    systemName: '47 Ursae Majoris (Chalawan)',
    planetCount: 3,
    hasHabitableZone: false,
    summary: 'Solar analog G1V star hosting three outer gas giants similar to Jupiter and Saturn.',
    planets: [
      { name: '47 UMa b (Taphao Thong)', type: '2.53 M♃ Gas Giant', period: '1078 d', hz: false },
      { name: '47 UMa c (Taphao Kaew)', type: '0.54 M♃ Gas Giant', period: '2391 d', hz: false },
      { name: '47 UMa d', type: '1.64 M♃ Gas Giant', period: '14002 d', hz: false },
    ],
  },
  116727: {
    hip: 116727,
    systemName: 'Gamma Cephei (Errai)',
    planetCount: 1,
    hasHabitableZone: false,
    summary: 'Future northern pole star (ca. 4000 CE) in a binary system with the first radial-velocity planet candidate.',
    planets: [
      { name: 'Gamma Cephei Ab (Tadmor)', type: '1.85 M♃ Gas Giant', period: '903 d', hz: false },
    ],
  },
  7513: {
    hip: 7513,
    systemName: 'Upsilon Andromedae (Titawin)',
    planetCount: 3,
    hasHabitableZone: true,
    summary: 'First multi-planet system discovered around a main-sequence star (F8V, 44 ly).',
    planets: [
      { name: 'Upsilon Andromedae b (Saffar)', type: '0.68 M♃ Hot Jupiter', period: '4.62 d', hz: false },
      { name: 'Upsilon Andromedae c (Samh)', type: '1.98 M♃ Gas Giant', period: '241.3 d', hz: false },
      { name: 'Upsilon Andromedae d (Majriti)', type: '4.13 M♃ Habitable-Zone Giant', period: '1276 d', hz: true },
    ],
  },
  86796: {
    hip: 86796,
    systemName: 'Mu Arae (Cervantes)',
    planetCount: 4,
    hasHabitableZone: true,
    summary: 'Sun-like G3IV–V star at 50.6 ly hosting four planets.',
    planets: [
      { name: 'Mu Arae c (Dulcinea)', type: '10.5 M⊕ Hot Neptune', period: '9.64 d', hz: false },
      { name: 'Mu Arae d (Rocinante)', type: '0.52 M♃ Gas Giant', period: '310.6 d', hz: false },
      { name: 'Mu Arae b (Quijote)', type: '1.68 M♃ Habitable-Zone Giant', period: '643.3 d', hz: true },
      { name: 'Mu Arae e (Sancho)', type: '1.81 M♃ Cold Gas Giant', period: '4206 d', hz: false },
    ],
  },
};

export const EXOPLANET_HIP_SET = new Set(
  Object.keys(EXOPLANET_HOSTS_BY_HIP).map((k) => Number(k))
);

export function getExoplanetHostByHip(hip) {
  if (!hip) return null;
  return EXOPLANET_HOSTS_BY_HIP[Math.round(hip)] ?? null;
}
