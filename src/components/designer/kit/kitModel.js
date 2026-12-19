/*
 * Document kit ("Quiet gallery"): page types, starting page sets per document
 * kind, and filling a document from a Designer Hub project.
 * Pure functions only, so they can be tested without a browser.
 *
 * A built document's body:
 * {
 *   v: 1,
 *   projectId: uuid | null,
 *   fields: { docLabel, projectName, clientNames, location, date, docNo },
 *   pages: [{ id, type, t: { key: text }, ph: { slot: url }, rows?, steps?, swatches?, notes? }]
 * }
 */

export const KIT_VERSION = 1;
export const PAGE_W = 720;
export const PAGE_H = 405;

export const PAGE_TYPES = {
  cover: { label: 'Cover', slots: ['main', 'inset'] },
  letter: { label: 'Welcome letter', section: 'Welcome', slots: ['main', 'inset'] },
  contents: { label: 'Contents', slots: ['main'] },
  divider: { label: 'Section divider', slots: ['main'] },
  process: { label: 'Process', section: 'The process', slots: ['main', 'inset'] },
  mood: { label: 'Mood & materials', section: 'Mood & materials', slots: ['a', 'b', 'c', 'd'] },
  plan: { label: 'Floor plan with notes', section: 'Floor plan', slots: ['plan', 'n1', 'n2', 'n3'] },
  room: { label: 'Room page', section: 'The rooms', slots: ['main'] },
  investment: { label: 'Investment', section: 'Investment', slots: ['main'] },
  timeline: { label: 'Timeline', section: 'Timeline', slots: ['a', 'b', 'c', 'd'] },
  approval: { label: 'Approval & signature', section: 'Approval', slots: ['main'] },
  text: { label: 'Text page', section: '', slots: ['main'] },
};
export const ADDABLE_TYPES = ['letter', 'contents', 'divider', 'process', 'mood', 'plan', 'room', 'investment', 'timeline', 'approval', 'text'];

const DOC_LABEL = {
  proposals: 'Design proposal',
  contracts: 'Design services agreement',
  'investment-guide': 'Investment guide',
  'welcome-guide': 'Welcome guide',
  questionnaire: 'Client questionnaire',
  moodboards: 'Mood board',
  portfolio: 'Portfolio',
};

const PROCESS_STEPS = [
  { title: 'Concept', body: 'We listen, measure and set the direction with a mood board you approve.' },
  { title: 'Design', body: 'Plans, finishes and every piece, priced room by room against your budget.' },
  { title: 'Installation', body: 'We order, track and install, then style the home to the last detail.' },
];
const TIMELINE_STEPS = [
  { when: 'Wk 1', title: 'Kick-off', body: 'Measure, brief, mood board' },
  { when: 'Wk 3', title: 'Design', body: 'Plans and finishes approved' },
  { when: 'Wk 5', title: 'Ordering', body: 'Furniture and lighting placed' },
  { when: 'Wk 10', title: 'Install', body: 'Delivery and installation' },
  { when: 'Wk 12', title: 'Reveal', body: 'Styling and walk-through' },
];
const DEFAULT_SWATCHES = [
  { color: '#E9E0D2', name: 'Travertine' },
  { color: '#5C4130', name: 'Smoked walnut' },
  { color: '#5A1A22', name: 'Oxblood' },
  { color: '#D8CFC2', name: 'Natural linen' },
  { color: '#BDD3E2', name: 'Mist linen' },
];

let seq = 0;
export const newId = () => `p${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function makePage(type, extra = {}) {
  const page = { id: newId(), type, t: {}, ph: {} };
  if (type === 'letter') page.t = {
    greeting: 'Dear {client},',
    body: 'Thank you for opening your home to us. This proposal gathers everything we talked about: the feeling you want when you walk in, the way you live day to day, and the budget we agreed on.\n\nTake your time with it. Every page can change until it feels right.',
  };
  if (type === 'divider') page.t = { number: '', title: 'Mood & materials', body: 'The palette, finishes and textures that set the feeling of every room.' };
  if (type === 'process') { page.t = { title: 'How we work together' }; page.steps = PROCESS_STEPS.map((s) => ({ ...s })); }
  if (type === 'mood') { page.t = { title: 'Warm minimal', body: 'Lime plaster walls, travertine and smoked walnut. One deep oxblood note in every room, softened with mist-blue linen.' }; page.swatches = DEFAULT_SWATCHES.slice(0, 4).map((s) => ({ ...s })); }
  if (type === 'plan') { page.t = { title: 'Main level' }; page.notes = ['Lighting over the dining table', 'Bedding, nightstands and throw', 'Kitchen finishes and styling']; }
  if (type === 'room') { page.t = { title: 'Room name', body: 'A few lines about the feeling of this room, the main pieces and the finishes.' }; page.swatches = DEFAULT_SWATCHES.slice(0, 3).map((s) => ({ ...s })); }
  if (type === 'investment') { page.t = { title: 'Investment' }; page.rows = [{ name: 'Living room', detail: 'Sofa, lounge chair, table', amount: 0 }]; }
  if (type === 'timeline') { page.t = { title: 'Twelve weeks' }; page.steps = TIMELINE_STEPS.map((s) => ({ ...s })); }
  if (type === 'approval') { page.t = { title: 'Ready when you are' }; page.fee = 0; page.depositPct = 50; }
  if (type === 'text') page.t = { title: 'Title', body: 'Write here.' };
  return { ...page, ...extra, t: { ...page.t, ...(extra.t || {}) }, ph: { ...page.ph, ...(extra.ph || {}) } };
}

const textPage = (section, title, body) => makePage('text', { t: { section, title, body } });

export function startingPages(kind) {
  switch (kind) {
    case 'proposals':
      return ['cover', 'letter', 'contents', 'process', 'mood', 'plan', 'room', 'investment', 'timeline', 'approval'].map((t) => makePage(t));
    case 'contracts':
      return [
        makePage('cover'),
        textPage('Agreement', 'Scope of work', 'Describe the rooms and services included: design concept, floor plans, finish selections, purchasing and installation.'),
        textPage('Agreement', 'Fees & payment', 'Design fee, deposit to begin, and when the balance is due. Purchases are billed as they are ordered.'),
        textPage('Agreement', 'Terms', 'Changes, cancellations, lead times, returns and care. Have your attorney review this page before you send it.'),
        makePage('approval', { t: { title: 'Agreed and accepted' } }),
      ];
    case 'investment-guide':
      return [
        makePage('cover'),
        textPage('Investment', 'How we price a project', 'Every home is different. This guide shows where most projects land, so you can plan with confidence.'),
        makePage('investment', { rows: [
          { name: 'Single room', detail: 'Concept, plan, furniture and styling', amount: 15000 },
          { name: 'Main living spaces', detail: 'Living, dining and kitchen', amount: 45000 },
          { name: 'Full home', detail: 'Every room, start to finish', amount: 120000 },
        ], t: { title: 'Where projects land', totalLabel: 'Starting from' } }),
        makePage('process'),
        makePage('approval', { t: { title: 'Let\u2019s begin' } }),
      ];
    case 'welcome-guide':
      return [
        makePage('cover'),
        makePage('letter', { t: { body: 'Welcome. We\u2019re so glad to be working on your home.\n\nThis guide explains what happens next, what we need from you, and how we keep you in the loop at every step.' } }),
        makePage('process'),
        makePage('timeline'),
        textPage('Good to know', 'What we need from you', 'Access to the home, a few decisions at each stage, and honest feedback. We handle the rest.'),
      ];
    case 'questionnaire':
      return [
        makePage('cover'),
        textPage('Questionnaire', 'About your home', 'Who lives here? How do you use each room on a normal day? What do you love, and what would you change?'),
        textPage('Questionnaire', 'Style & budget', 'Three words for the feeling you want. Pieces you\u2019re keeping. The budget you\u2019re comfortable with.'),
      ];
    case 'moodboards':
      return [makePage('cover'), makePage('mood'), makePage('room')];
    case 'portfolio':
      return [makePage('cover'), makePage('divider', { t: { title: 'Selected work', body: 'Homes designed with calm, warmth and a sense of place.' } }), makePage('room'), makePage('room')];
    default:
      return [makePage('cover'), makePage('text')];
  }
}

export function monthYear(d = new Date()) {
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function newBody(kind, now = new Date()) {
  return {
    v: KIT_VERSION,
    projectId: null,
    fields: {
      docLabel: DOC_LABEL[kind] || 'Document',
      projectName: 'The Client Residence',
      clientNames: 'Client name',
      location: 'Fort Lauderdale',
      date: monthYear(now),
      docNo: '001',
    },
    pages: startingPages(kind),
  };
}

/* ---------------- numbering ---------------- */

// Section number for every page (cover gets none): "01", "02", ...
export function sectionNumbers(pages) {
  let n = 0;
  return pages.map((p) => (p.type === 'cover' ? '' : String(++n).padStart(2, '0')));
}

export function sectionTitle(page) {
  if (page.type === 'text') return page.t?.title || 'Notes';
  if (page.type === 'room') return page.t?.title || 'The rooms';
  if (page.type === 'divider') return page.t?.title || 'Section';
  return PAGE_TYPES[page.type]?.section || PAGE_TYPES[page.type]?.label || '';
}

export function contentsFor(pages, fromIndex) {
  const nums = sectionNumbers(pages);
  return pages
    .map((p, i) => ({ i, p, num: nums[i], page: String(i + 1).padStart(2, '0') }))
    .filter(({ i, p }) => i > fromIndex && p.type !== 'cover' && p.type !== 'contents')
    .slice(0, 9)
    .map(({ p, num, page }) => ({ num, title: sectionTitle(p), page }));
}

export const fillText = (s, fields) => String(s ?? '').replace(/\{client\}/g, fields?.clientNames || 'there');

/* ---------------- money ---------------- */

export const money = (n) => {
  const v = Math.round(Number(n) || 0);
  return `$${v.toLocaleString('en-US')}`;
};
export const parseMoney = (s) => {
  const v = Number(String(s ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(v) ? Math.round(v) : 0;
};
export const rowsTotal = (rows) => (rows || []).reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

export function docTotal(pages) {
  const inv = (pages || []).find((p) => p.type === 'investment');
  return inv ? rowsTotal(inv.rows) : 0;
}

/* ---------------- fill from a project ---------------- */

function swatchesFrom(palette) {
  const list = Array.isArray(palette) ? palette : [];
  return list
    .map((c, i) => {
      if (typeof c === 'string') return /^#?[0-9a-f]{3,8}$/i.test(c.trim()) ? { color: c.startsWith('#') ? c : `#${c}`, name: '' } : null;
      if (c && typeof c === 'object') {
        const color = c.hex || c.color || c.value;
        if (!color) return null;
        return { color: String(color).startsWith('#') ? color : `#${color}`, name: c.name || c.label || '' };
      }
      return null;
    })
    .filter(Boolean)
    .slice(0, 5);
}

const ROOM_ORDER = { after: 0, render: 1, mood: 2, before: 4 };

/**
 * data = { project, rooms, items, imagesByRoom: { [roomId]: [{ blob_url, kind }] } }
 * Returns a new body: project details, room pages, investment rows, fees and photos.
 * Text you already wrote on letter, process, text and timeline pages is kept.
 */
export function fillFromProject(body, data, now = new Date()) {
  const { project = {}, rooms = [], items = [], imagesByRoom = {} } = data || {};
  const next = JSON.parse(JSON.stringify(body || {}));
  next.projectId = project.id || null;
  const location = project.location
    || [project.investor_property_address, project.investor_property_city].filter(Boolean).join(' \u00b7 ')
    || next.fields?.location || '';
  next.fields = {
    ...(next.fields || {}),
    projectName: project.name || next.fields?.projectName || '',
    location,
    date: monthYear(now),
  };

  // Photos: project cover first, then each room's best images. Plans kept apart.
  const roomPhotos = {};
  const plans = [];
  const pool = [];
  if (project.cover_url) pool.push(project.cover_url);
  for (const r of rooms) {
    const imgs = [...(imagesByRoom[r.id] || [])].filter((im) => im && im.blob_url);
    imgs.sort((a, b) => (ROOM_ORDER[a.kind] ?? 3) - (ROOM_ORDER[b.kind] ?? 3));
    roomPhotos[r.id] = imgs.filter((im) => im.kind !== 'plan' && im.kind !== 'before').map((im) => im.blob_url);
    for (const im of imgs) {
      if (im.kind === 'plan') plans.push(im.blob_url);
      else if (im.kind !== 'before' && !pool.includes(im.blob_url)) pool.push(im.blob_url);
    }
  }
  let cursor = 0;
  const nextPhoto = () => (pool.length ? pool[cursor++ % pool.length] : '');

  // Money: items grouped by room; design fee items go to the approval page.
  const byRoom = new Map();
  let fee = 0;
  for (const it of items) {
    const total = Number(it.total) || (Number(it.qty) || 1) * (Number(it.unit_cost) || 0);
    if (it.category === 'design_fee') { fee += total; continue; }
    const key = it.room_id || '_other';
    if (!byRoom.has(key)) byRoom.set(key, { amount: 0, names: [] });
    const g = byRoom.get(key);
    g.amount += total;
    if (it.name && g.names.length < 3) g.names.push(it.name);
  }
  const rows = rooms
    .filter((r) => byRoom.has(r.id))
    .map((r) => ({ name: r.name, detail: byRoom.get(r.id).names.join(', '), amount: Math.round(byRoom.get(r.id).amount) }));
  if (byRoom.has('_other')) rows.push({ name: 'Whole home', detail: byRoom.get('_other').names.join(', '), amount: Math.round(byRoom.get('_other').amount) });

  // Room pages: rebuild from the project's rooms, where the first room page was.
  const pages = next.pages || [];
  const firstRoom = pages.findIndex((p) => p.type === 'room');
  if (firstRoom !== -1 && rooms.length) {
    const roomPages = rooms.slice(0, 8).map((r) => {
      const sw = swatchesFrom(r.palette);
      return makePage('room', {
        roomId: r.id,
        t: { title: r.name, body: r.brief || [r.style, 'Pieces, finishes and lighting for this room.'].filter(Boolean).join('. ') },
        ph: { main: roomPhotos[r.id]?.[0] || nextPhoto() },
        swatches: sw.length ? sw.slice(0, 3) : DEFAULT_SWATCHES.slice(0, 3).map((s) => ({ ...s })),
      });
    });
    const kept = pages.filter((p) => p.type !== 'room');
    kept.splice(Math.min(firstRoom, kept.length), 0, ...roomPages);
    next.pages = kept;
  }

  const allSwatches = rooms.flatMap((r) => swatchesFrom(r.palette));
  for (const p of next.pages || []) {
    const slots = PAGE_TYPES[p.type]?.slots || [];
    p.ph = p.ph || {};
    if (p.type === 'plan' && plans[0]) p.ph.plan = plans[0];
    for (const s of slots) {
      if (p.type === 'plan' && s === 'plan') continue;
      if (!p.ph[s]) p.ph[s] = nextPhoto();
    }
    if (p.type === 'investment' && rows.length) p.rows = rows;
    if (p.type === 'approval' && fee) p.fee = Math.round(fee);
    if (p.type === 'mood' && allSwatches.length) p.swatches = allSwatches.slice(0, 4);
  }
  return next;
}

export function approvalFigures(pages, page) {
  const total = docTotal(pages);
  const fee = Number(page?.fee) || 0;
  const pct = Math.min(100, Math.max(0, Number(page?.depositPct ?? 50)));
  return { total, fee, pct, deposit: Math.round(((total + fee) * pct) / 100) };
}
