/*
 * Report Designer — style settings for the Deal Report / PDF.
 *
 * A style is a flat object. Any key left null/undefined means "as designed"
 * (the report keeps its original look for that property), so the empty
 * object {} is the "Original" look.
 *
 * Pure module: used by the browser (CSS builder) and by the API (sanitizer).
 */

export const REPORT_STYLE_KEYS = {
  titleFont: 'font',
  titleWeight: 'weight',
  bodyFont: 'font',
  numberWeight: 'weight',
  pageTitleSize: 'size',
  sectionTitleSize: 'size',
  numberSize: 'size',
  bodySize: 'size',
  titleTracking: 'em',
  bodyTracking: 'em',
  lineHeight: 'ratio',
  margins: ['narrow', 'standard', 'wide'],
  capsLabels: 'bool',
  titleColor: 'color',
  accentColor: 'color',
  bannerColor: 'color',
  highlightColor: 'color',
  pageBg: 'color',
  cardFill: 'color',
  lines: ['none', 'thin', 'bold'],
  lineColor: 'color',
  corners: ['square', 'soft', 'round'],
  shadow: 'bool',
  dividers: 'bool'
};

const SIZE_LIMITS = {
  pageTitleSize: [20, 64],
  sectionTitleSize: [14, 44],
  numberSize: [12, 36],
  bodySize: [9, 18]
};

const EM_LIMITS = { titleTracking: [-0.06, 0.2], bodyTracking: [-0.03, 0.12] };

// Starting values shown in the panel when a control is still "as designed"
export const REPORT_STYLE_BASE = {
  titleFont: 'Instrument Serif',
  titleWeight: 400,
  bodyFont: 'Montserrat',
  numberWeight: 600,
  pageTitleSize: 40,
  sectionTitleSize: 26,
  numberSize: 18,
  bodySize: 13,
  titleTracking: 0,
  bodyTracking: 0,
  lineHeight: 1.5,
  margins: 'standard',
  capsLabels: true,
  titleColor: '#34292A',
  accentColor: '#41101B',
  bannerColor: '#3A1418',
  highlightColor: '#BDD3E2',
  pageBg: '#FAF8F5',
  cardFill: '#FFFFFF',
  lines: 'thin',
  lineColor: '#E4DDD3',
  corners: 'soft',
  shadow: false,
  dividers: true
};

// Ready-made looks to start from (saved as your own presets when you pick "Save as new")
// "Intent Modern": white pages, cream cards, espresso text, burgundy for decisions,
// baby blue for highlights. Used when the owner has not saved a default preset.
export const INTENT_MODERN_STYLE = {
  titleFont: 'Inter Tight', titleWeight: 300, titleTracking: -0.02, titleColor: '#1B130D',
  bodyFont: 'Inter', bodyTracking: 0, lineHeight: 1.5, numberWeight: 600,
  sectionTitleSize: 26, capsLabels: false,
  accentColor: '#3A1418', bannerColor: '#3A1418', highlightColor: '#BDD3E2',
  pageBg: '#FFFFFF', cardFill: '#FAF8F4',
  lines: 'none', lineColor: '#EFE9E1', corners: 'round', shadow: false, dividers: true
};

export const REPORT_STYLE_STARTERS = [
  { key: 'original', name: 'Original', settings: {} },
  { key: 'modern', name: 'Intent Modern', settings: INTENT_MODERN_STYLE },
  {
    key: 'clean',
    name: 'Partner · clean',
    settings: {
      titleFont: 'Inter Tight', titleWeight: 300, bodyFont: 'Inter', numberWeight: 600,
      sectionTitleSize: 24, capsLabels: false, titleColor: '#1B130D', accentColor: '#3A1418',
      bannerColor: '#3A1418', highlightColor: '#BDD3E2', pageBg: '#FFFFFF', cardFill: '#FFFFFF',
      lines: 'thin', lineColor: '#E4DDD3', corners: 'soft', shadow: false, dividers: true
    }
  },
  {
    key: 'formal',
    name: 'Lender · formal',
    settings: {
      titleFont: 'EB Garamond', titleWeight: 400, bodyFont: 'Lato', numberWeight: 700,
      capsLabels: true, titleColor: '#111111', accentColor: '#111111', bannerColor: '#1B130D',
      highlightColor: '#E8E3DA', pageBg: '#FFFFFF', cardFill: '#FFFFFF',
      lines: 'thin', lineColor: '#1B130D', corners: 'square', shadow: false, dividers: true
    }
  },
  {
    key: 'soft',
    name: 'Brand · soft',
    settings: {
      titleFont: 'Inter Tight', titleWeight: 300, bodyFont: 'Inter', numberWeight: 600,
      capsLabels: false, titleColor: '#3A1418', accentColor: '#3A1418', bannerColor: '#BDD3E2',
      highlightColor: '#BDD3E2', pageBg: '#F2EEE8', cardFill: '#FFFFFF',
      lines: 'none', corners: 'round', shadow: true, dividers: false
    }
  }
];

const HEX = /^#[0-9a-fA-F]{6}$/;
const FONT_NAME = /^[A-Za-z0-9][A-Za-z0-9 ]{0,59}$/;

export function sanitizeReportStyle(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const [key, kind] of Object.entries(REPORT_STYLE_KEYS)) {
    const v = src[key];
    if (v == null || v === '') continue;
    if (Array.isArray(kind)) {
      if (kind.includes(v)) out[key] = v;
    } else if (kind === 'font') {
      const s = String(v).trim();
      if (FONT_NAME.test(s)) out[key] = s;
    } else if (kind === 'weight') {
      const n = Number(v);
      if ([300, 400, 500, 600, 700].includes(n)) out[key] = n;
    } else if (kind === 'size') {
      const n = Number(v);
      const [lo, hi] = SIZE_LIMITS[key] || [8, 72];
      if (Number.isFinite(n)) out[key] = Math.min(hi, Math.max(lo, Math.round(n * 2) / 2));
    } else if (kind === 'em') {
      const n = Number(v);
      const [lo, hi] = EM_LIMITS[key];
      if (Number.isFinite(n)) out[key] = Math.min(hi, Math.max(lo, Math.round(n * 100) / 100));
    } else if (kind === 'ratio') {
      const n = Number(v);
      if (Number.isFinite(n)) out[key] = Math.min(2, Math.max(1.1, Math.round(n * 20) / 20));
    } else if (kind === 'bool') {
      out[key] = Boolean(v);
    } else if (kind === 'color') {
      const s = String(v).trim();
      if (HEX.test(s)) out[key] = s.toUpperCase();
    }
  }
  return out;
}

export function isOriginalStyle(style) {
  return Object.keys(sanitizeReportStyle(style)).length === 0;
}

function fontStack(name, fallback) {
  return `'${name}', ${fallback}`;
}

/*
 * Builds the CSS that restyles the report. Everything is scoped to
 * #deal-report-document.rd-root, so nothing else on the site changes.
 * Serif-styled text = titles; sans-styled text = body.
 */
export function buildReportStyleCss(raw) {
  const s = sanitizeReportStyle(raw);
  if (!Object.keys(s).length) return '';
  const R = '#deal-report-document.rd-root';
  const rules = [];
  const add = (sel, body) => rules.push(`${sel} { ${body} }`);
  const titleSel = [
    `${R} h1`, `${R} h2`, `${R} h3`, `${R} .rd-title`,
    `${R} [style*="serif"]:not([style*="sans-serif"])`
  ].join(', ');

  // Fonts
  if (s.bodyFont) {
    add(R, `font-family: ${fontStack(s.bodyFont, 'sans-serif')} !important;`);
    add(`${R} [style*="sans-serif"], ${R} button, ${R} td, ${R} th`, `font-family: ${fontStack(s.bodyFont, 'sans-serif')} !important;`);
  }
  if (s.titleFont) add(titleSel, `font-family: ${fontStack(s.titleFont, 'serif')} !important;`);
  if (s.titleWeight) add(titleSel, `font-weight: ${s.titleWeight} !important;`);
  if (s.titleColor) add(titleSel, `color: ${s.titleColor} !important;`);

  // Sizes
  if (s.pageTitleSize) add(`${R} h1`, `font-size: ${s.pageTitleSize}px !important; line-height: 1.08 !important;`);
  if (s.sectionTitleSize) add(`${R} section h2, ${R} .rd-title`, `font-size: ${s.sectionTitleSize}px !important; line-height: 1.15 !important;`);
  if (s.bodySize) add(`${R} p, ${R} li, ${R} td, ${R} .rd-body`, `font-size: ${s.bodySize}px !important;`);

  // Letter spacing, line spacing, margins
  if (s.titleTracking != null) add(titleSel, `letter-spacing: ${s.titleTracking}em !important;`);
  if (s.bodyTracking != null) add(`${R}, ${R} p, ${R} li, ${R} td, ${R} span:not([style*="text-transform: uppercase"]), ${R} div:not([style*="text-transform: uppercase"])`, `letter-spacing: ${s.bodyTracking}em;`);
  if (s.lineHeight != null) add(`${R} p, ${R} li, ${R} td, ${R} .rd-body`, `line-height: ${s.lineHeight} !important;`);
  if (s.margins) {
    const m = { narrow: '0.4in', standard: '0.6in', wide: '0.9in' }[s.margins];
    rules.push(`@page { margin: ${m}; }`);
    const pad = { narrow: '12px', standard: '24px', wide: '48px' }[s.margins];
    rules.push(`@media screen { ${R} { padding-left: ${pad} !important; padding-right: ${pad} !important; } }`);
  }

  // Numbers
  const numSel = `${R} .rd-num, ${R} [style*="font-size: 16px"][style*="font-weight: 600"]`;
  if (s.numberSize) add(numSel, `font-size: ${s.numberSize}px !important;`);
  if (s.numberWeight) add(numSel, `font-weight: ${s.numberWeight} !important;`);

  // Labels
  if (s.capsLabels === false) {
    add(`${R} [style*="text-transform: uppercase"]`, 'text-transform: none !important; letter-spacing: 0.01em !important;');
  }

  // Colors
  if (s.accentColor) add(R, `--secondary-color: ${s.accentColor}; --espresso: ${s.titleColor || '#34292A'};`);
  if (s.bannerColor) {
    const light = isLight(s.bannerColor);
    add(`${R} .rd-banner`, `background-color: ${s.bannerColor} !important; color: ${light ? '#1B130D' : '#FAF8F4'} !important;`);
  }
  if (s.highlightColor) {
    add(R, `--rd-highlight: ${s.highlightColor};`);
    add(`${R} mark, ${R} .rd-mark`, `background-color: ${s.highlightColor} !important; color: inherit;`);
  }
  if (s.pageBg) {
    add(`${R}, ${R} [style*="background-color: rgb(250, 248, 245)"]`, `background-color: ${s.pageBg} !important;`);
    rules.push(`@media print { html, body { background-color: ${s.pageBg} !important; } }`);
  }
  if (s.cardFill) add(`${R} .rd-card, ${R} [style*="background-color: rgb(255, 255, 255)"]`, `background-color: ${s.cardFill} !important;`);

  // Frames
  const cardSel = `${R} .rd-card, ${R} [style*="border: 1px solid"]`;
  if (s.lines === 'none') add(cardSel, 'border-color: transparent !important;');
  if (s.lines === 'bold') add(cardSel, 'border-width: 2px !important;');
  if (s.lineColor && s.lines !== 'none') add(cardSel, `border-color: ${s.lineColor} !important;`);
  if (s.corners) {
    const r = { square: 0, soft: 8, round: 14 }[s.corners];
    add(`${R} [style*="border-radius"]:not([style*="999px"]):not([style*="50%"])`, `border-radius: ${r}px !important;`);
  }
  if (s.shadow === true) add(`${R} .rd-card, ${R} [style*="border: 1px solid"][style*="background-color: rgb(255, 255, 255)"]`, 'box-shadow: 0 6px 18px rgba(27, 19, 13, 0.08) !important;');
  if (s.shadow === false) add(`${R} .rd-card`, 'box-shadow: none !important;');
  if (s.dividers === false) add(`${R} [style*="border-bottom: 1px solid"]`, 'border-bottom-color: transparent !important;');
  if (s.dividers === true && s.lineColor) add(`${R} [style*="border-bottom: 1px solid"]`, `border-bottom-color: ${s.lineColor} !important;`);

  return rules.join('\n');
}

function isLight(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 170;
}

// Fonts used by a style (so the page can load them)
export function fontsInStyle(raw) {
  const s = sanitizeReportStyle(raw);
  return [s.titleFont, s.bodyFont].filter(Boolean);
}


/*
 * Phone format: a narrow 5 x 9 in page, one column, bigger text,
 * tables turned into short lists. Used for the Phone PDF and for phones.
 */
export function buildPhoneFormatCss() {
  const R = '#deal-report-document.rd-phone';
  return `
@page { size: 5in 9in; margin: 0.32in; }
@media screen { ${R} { max-width: 480px !important; } }
${R} { font-size: 15px; }
${R} [style*="grid-template-columns"]:not([data-keep-grid]) { grid-template-columns: minmax(0, 1fr) !important; }
${R} [style*="display: flex"] { flex-wrap: wrap; }
${R} img { max-width: 100% !important; height: auto; }
${R} h1 { font-size: 30px !important; line-height: 1.1 !important; }
${R} section h2, ${R} .rd-title { font-size: 22px !important; line-height: 1.2 !important; }
${R} p, ${R} li { font-size: 14px !important; line-height: 1.55 !important; }
${R} [style*="font-size: 10"], ${R} [style*="font-size: 9"] { font-size: 11px !important; }
${R} [style*="font-size: 11px"], ${R} [style*="font-size: 11.5px"], ${R} [style*="font-size: 12px"] { font-size: 12.5px !important; }
${R} [style*="padding: 32px"], ${R} [style*="padding: 28px"], ${R} [style*="padding: 24px"] { padding: 14px !important; }
${R} [style*="min-width"] { min-width: 0 !important; }
${R} table, ${R} tbody, ${R} tr { display: block !important; width: 100% !important; }
${R} thead { display: none !important; }
${R} tr { padding: 10px 2px !important; border-bottom: 1px solid #EFE9E1 !important; background: transparent !important; }
${R} td { display: inline-block !important; padding: 2px 10px 2px 0 !important; border: none !important; text-align: left !important; width: auto !important; font-size: 13px !important; }
${R} td:first-child { display: block !important; font-size: 14.5px !important; font-weight: 600 !important; padding-bottom: 3px !important; }
${R} .avoid-break { break-inside: auto; }
`;
}
