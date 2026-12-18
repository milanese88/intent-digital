/**
 * Setback rules library
 * ---------------------
 * Our own table of residential dimensional requirements, city by city, typed in from
 * each city's code. Every entry carries the code section and the date it was checked,
 * so the Studio can show where each number comes from. Add cities over time.
 *
 * Units: feet, square feet, decimals for coverage / FAR.
 * Coverage and FAR depend on lot size: bands are [maxLotSqft, coverage, far].
 */

const FTL_SPECIAL_FRONT = [
  // Fort Lauderdale ULDR special minimum front yards (applies to RS-4.4, RS-8, RS-8A)
  { subdivision: 'CORAL ISLES', front: 15 },
  { subdivision: 'NURMI ISLES', front: 20 },
  { subdivision: 'PELICAN ISLE', front: 20 }
];

const FTL_CODE_URL = 'https://library.municode.com/fl/fort_lauderdale/codes/code_of_ordinances?nodeId=COOR_CH47UNDE_ARTIIZODI';
const CHECKED = '2026-12-17';

export const SETBACK_RULES = {
  'Fort Lauderdale': {
    codeName: 'Fort Lauderdale ULDR',
    codeUrl: FTL_CODE_URL,
    districts: {
      'RS-4.4': {
        name: 'Residential single family / low density',
        section: '§47-5.30',
        checked: CHECKED,
        minLotSqft: 10000,
        minLotWidth: 75,
        minLotWidthWaterway: 100,
        maxHeight: 35,
        front: 25,
        specialFront: FTL_SPECIAL_FRONT,
        cornerPctOfWidth: 0.25,
        cornerMax: 25,
        cornerWaterway: 25,
        side: 10,
        sideHeightThreshold: 22,
        sideExtraPerFootAbove: 1,
        sideWaterway: 25,
        rear: 15,
        rearWaterway: 25,
        bands: [[10000, 0.5, 0.75], [15000, 0.45, 0.75], [Infinity, 0.4, 0.6]]
      },
      'RS-8': {
        name: 'Residential single family / low medium density',
        section: '§47-5.31',
        checked: CHECKED,
        minLotSqft: 6000,
        minLotWidth: 50,
        minLotWidthWaterway: 75,
        maxHeight: 35,
        front: 25,
        specialFront: FTL_SPECIAL_FRONT,
        cornerPctOfWidth: 0.25,
        cornerMax: 25,
        cornerWaterway: 25,
        side: 5,
        sideHeightThreshold: 22,
        sideExtraPerFootAbove: 1,
        sideWaterway: 25,
        rear: 15,
        rearWaterway: 25,
        notes: ['Some subdivisions listed in the code use special side yards (7.5 ft) and a 15 ft waterway rear yard. Check the list for this plat.'],
        bands: [[7500, 0.5, 0.75], [12000, 0.45, 0.75], [Infinity, 0.4, 0.6]]
      },
      'RS-8A': {
        name: 'Residential single family / low medium density (A)',
        section: '§47-5.31',
        checked: CHECKED,
        minLotSqft: 6000,
        minLotWidth: 50,
        minLotWidthWaterway: 75,
        maxHeight: 28,
        front: 25,
        specialFront: FTL_SPECIAL_FRONT,
        cornerPctOfWidth: 0.25,
        cornerMax: 25,
        cornerWaterway: 25,
        side: 5,
        sideHeightThreshold: 22,
        sideExtraPerFootAbove: 1,
        sideWaterway: 25,
        rear: 15,
        rearWaterway: 25,
        notes: ['RS-8A limits bulk: lower height, coverage and floor area than RS-8.'],
        bands: [[7500, 0.4, 0.55], [12000, 0.35, 0.55], [Infinity, 0.3, 0.5]]
      }
    }
  }
};

export const SETBACK_CITIES = Object.keys(SETBACK_RULES);

export function normalizeZoningCode(code) {
  if (!code) return null;
  return String(code).toUpperCase().replace(/\s+/g, '').replace(/^([A-Z]+)(\d)/, '$1-$2');
}

function normalizeCity(municipality) {
  if (!municipality) return null;
  const m = String(municipality).toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  return SETBACK_CITIES.find((c) => c.toLowerCase() === m || m.includes(c.toLowerCase())) || null;
}

/** Exact plat match: "CORAL ISLES" matches "CORAL ISLES" or "CORAL ISLE", never "CORAL RIDGE ISLES". */
export function matchSpecialFront(specialFront = [], subdivision) {
  if (!subdivision) return null;
  const s = String(subdivision).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  return specialFront.find((sp) => {
    const stem = sp.subdivision.toUpperCase().replace(/S$/, '');
    return new RegExp(`(^| )${stem}S?( |$)`).test(s);
  }) || null;
}

/**
 * Rules for a city + zoning code, with the subdivision's special front yard applied.
 * Returns null when the library doesn't cover that combination yet.
 */
export function resolveRules({ municipality, zoningCode, subdivision } = {}) {
  const city = normalizeCity(municipality);
  const code = normalizeZoningCode(zoningCode);
  if (!city || !code) return null;
  const lib = SETBACK_RULES[city];
  const d = lib.districts[code];
  if (!d) return { city, code, covered: false, codeName: lib.codeName, codeUrl: lib.codeUrl };
  const special = matchSpecialFront(d.specialFront, subdivision);
  return {
    city,
    code,
    covered: true,
    codeName: lib.codeName,
    codeUrl: lib.codeUrl,
    ...d,
    front: special ? special.front : d.front,
    frontSource: special ? `special front yard for ${special.subdivision.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}` : null
  };
}

export function bandFor(rules, lotSqft) {
  if (!rules?.bands || !lotSqft) return null;
  const b = rules.bands.find(([max]) => lotSqft <= max) || rules.bands[rules.bands.length - 1];
  return { coverage: b[1], far: b[2], upTo: b[0] };
}
