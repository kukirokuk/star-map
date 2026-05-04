const RAW_IAU_CONSTELLATIONS = `
Andromeda|And|north|Perseus|0|autumn
Antlia|Ant|south|Lacaille|0|spring
Apus|Aps|south|Bayer|0|winter
Aquarius|Aqr|equatorial|Zodiac|1|autumn
Aquila|Aql|equatorial|Hercules|0|summer
Ara|Ara|south|Hercules|0|winter
Aries|Ari|north|Zodiac|1|autumn
Auriga|Aur|north|Perseus|0|winter
Bootes|Boo|north|Ursa Major|0|spring
Caelum|Cae|south|Lacaille|0|winter
Camelopardalis|Cam|north|Ursa Major|0|winter
Cancer|Cnc|north|Zodiac|1|spring
Canes Venatici|CVn|north|Ursa Major|0|spring
Canis Major|CMa|equatorial|Orion|0|winter
Canis Minor|CMi|equatorial|Orion|0|winter
Capricornus|Cap|south|Zodiac|1|autumn
Carina|Car|south|Heavenly Waters|0|summer
Cassiopeia|Cas|north|Perseus|0|autumn
Centaurus|Cen|south|Hercules|0|spring
Cepheus|Cep|north|Perseus|0|autumn
Cetus|Cet|equatorial|Perseus|0|autumn
Chamaeleon|Cha|south|Bayer|0|winter
Circinus|Cir|south|Lacaille|0|summer
Columba|Col|south|Heavenly Waters|0|winter
Coma Berenices|Com|north|Ursa Major|0|spring
Corona Australis|CrA|south|Hercules|0|summer
Corona Borealis|CrB|north|Ursa Major|0|summer
Corvus|Crv|south|Hercules|0|spring
Crater|Crt|south|Hercules|0|spring
Crux|Cru|south|Hercules|0|spring
Cygnus|Cyg|north|Hercules|0|summer
Delphinus|Del|north|Heavenly Waters|0|summer
Dorado|Dor|south|Bayer|0|summer
Draco|Dra|north|Ursa Major|0|summer
Equuleus|Equ|north|Heavenly Waters|0|autumn
Eridanus|Eri|equatorial|Heavenly Waters|0|winter
Fornax|For|south|Lacaille|0|autumn
Gemini|Gem|north|Zodiac|1|winter
Grus|Gru|south|Bayer|0|autumn
Hercules|Her|north|Hercules|0|summer
Horologium|Hor|south|Lacaille|0|summer
Hydra|Hya|equatorial|Hercules|0|spring
Hydrus|Hyi|south|Bayer|0|autumn
Indus|Ind|south|Bayer|0|autumn
Lacerta|Lac|north|Perseus|0|autumn
Leo|Leo|north|Zodiac|1|spring
Leo Minor|LMi|north|Ursa Major|0|spring
Lepus|Lep|equatorial|Orion|0|winter
Libra|Lib|south|Zodiac|1|summer
Lupus|Lup|south|Hercules|0|summer
Lynx|Lyn|north|Ursa Major|0|winter
Lyra|Lyr|north|Hercules|0|summer
Mensa|Men|south|Lacaille|0|summer
Microscopium|Mic|south|Lacaille|0|autumn
Monoceros|Mon|equatorial|Orion|0|winter
Musca|Mus|south|Bayer|0|spring
Norma|Nor|south|Lacaille|0|summer
Octans|Oct|south|Bayer|0|all
Ophiuchus|Oph|equatorial|Zodiac|1|summer
Orion|Ori|equatorial|Orion|0|winter
Pavo|Pav|south|Bayer|0|autumn
Pegasus|Peg|north|Perseus|0|autumn
Perseus|Per|north|Perseus|0|autumn
Phoenix|Phe|south|Bayer|0|autumn
Pictor|Pic|south|Lacaille|0|summer
Pisces|Psc|equatorial|Zodiac|1|autumn
Piscis Austrinus|PsA|south|Heavenly Waters|0|autumn
Puppis|Pup|south|Heavenly Waters|0|winter
Pyxis|Pyx|south|Lacaille|0|spring
Reticulum|Ret|south|Lacaille|0|summer
Sagitta|Sge|north|Hercules|0|summer
Sagittarius|Sgr|south|Zodiac|1|summer
Scorpius|Sco|south|Zodiac|1|summer
Sculptor|Scl|south|Lacaille|0|autumn
Scutum|Sct|equatorial|Hercules|0|summer
Serpens|Ser|equatorial|Hercules|0|summer
Sextans|Sex|equatorial|Hercules|0|spring
Taurus|Tau|north|Zodiac|1|winter
Telescopium|Tel|south|Lacaille|0|summer
Triangulum|Tri|north|Perseus|0|autumn
Triangulum Australe|TrA|south|Bayer|0|summer
Tucana|Tuc|south|Bayer|0|autumn
Ursa Major|UMa|north|Ursa Major|0|spring
Ursa Minor|UMi|north|Ursa Major|0|summer
Vela|Vel|south|Heavenly Waters|0|winter
Virgo|Vir|south|Zodiac|1|spring
Volans|Vol|south|Bayer|0|summer
Vulpecula|Vul|north|Hercules|0|summer
`;

export const IAU_CONSTELLATIONS = RAW_IAU_CONSTELLATIONS.trim()
  .split('\n')
  .map((line) => {
    const [name, abbr, hemisphere, family, zodiac, bestSeason] = line.split('|');
    return {
      id: abbr.toLowerCase(),
      name,
      abbr,
      hemisphere,
      family,
      zodiac: zodiac === '1',
      bestSeason,
    };
  });

export const IAU_FAMILIES = Array.from(
  new Set(IAU_CONSTELLATIONS.map((entry) => entry.family))
).sort();

const ZODIAC_SYMBOL_MAP = {
  ari: '♈', tau: '♉', gem: '♊', cnc: '♋', leo: '♌', vir: '♍',
  lib: '♎', sco: '♏', oph: '⛎', sgr: '♐', cap: '♑', aqr: '♒', psc: '♓',
};

export const ZODIAC_CONSTELLATIONS = IAU_CONSTELLATIONS
  .filter((c) => c.zodiac)
  .map((c) => ({ ...c, symbol: ZODIAC_SYMBOL_MAP[c.id] ?? '✦' }));

export const IAU_CONSTELLATION_FACTS = {
  officialCount: 88,
  recognizedBy: 'International Astronomical Union (IAU)',
  recognizedYear: 1922,
  note:
    'Constellations are official sky regions. Displayed star-link overlays are visual aids and may differ from formal IAU boundaries.',
  asterismNote:
    'Asterisms are informal patterns (for example Big Dipper in Ursa Major), unlike official constellations.',
  zodiacNames: IAU_CONSTELLATIONS.filter((entry) => entry.zodiac).map((entry) => entry.name),
};
