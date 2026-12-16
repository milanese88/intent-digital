import React from 'react';

/*
 * Title block: the signature of the Drawing sheet look.
 * One double-ruled block names the property like a sheet in a drawing set:
 * folio, subdivision, strategy, analyst, date, the sheet you're on, and a
 * burgundy verdict stamp. Used in the property header, the share link and PDFs.
 */

export const SHEET_CODES = {
  overview: 'A-1',
  comps: 'A-2',
  appraisal: 'A-3',
  site: 'S-1',
  due_diligence: 'S-2',
  max_offer: 'D-1',
  deal: 'D-2',
  breakdown: 'D-3',
  photos: 'P-1'
};

export const SHEET_LABELS = {
  overview: 'Overview',
  comps: 'Value & comps',
  appraisal: 'Appraisal',
  site: 'Site & zoning',
  due_diligence: 'Due diligence',
  max_offer: 'Max offer',
  deal: 'Deal',
  breakdown: 'Deal breakdown',
  photos: 'Photos & notes'
};

const STRATEGY_LABELS = { flip: 'Flip', rental: 'Rental', brrrr: 'BRRRR', live_in: 'Live-in (FHA)', new_build: 'New build' };

const MONO = "var(--font-mono, 'Geist Mono', ui-monospace, monospace)";
const INK = '#1B130D';

function Cell({ label, children, stamp = false, last = false, endCol = false, span = 1, title }) {
  return (
    <div
      title={title}
      style={{
        gridColumn: span > 1 ? `span ${span}` : undefined,
        padding: '7px 10px 8px',
        minWidth: 0,
        borderRight: endCol ? 'none' : '1px solid rgba(27, 19, 13, 0.32)',
        borderBottom: last ? 'none' : '1px solid rgba(27, 19, 13, 0.32)',
        backgroundColor: stamp ? '#3A1418' : 'transparent',
        color: stamp ? '#FAF8F4' : INK
      }}
    >
      <div style={{ fontFamily: MONO, fontSize: '9px', fontWeight: 500, letterSpacing: '0.08em', textTransform: 'uppercase', color: stamp ? 'rgba(250, 248, 244, 0.72)' : '#6B5443' }}>
        {label}
      </div>
      <div
        style={{
          marginTop: '2px',
          fontSize: '12.5px',
          lineHeight: 1.3,
          fontWeight: stamp ? 500 : 400,
          ...(stamp
            ? { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }
            : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' })
        }}
      >
        {children}
      </div>
    </div>
  );
}

export default function TitleBlock({
  folio,
  subdivision,
  neighborhood,
  strategy,
  analyst = 'Florencia Nuñez',
  analystLabel = 'Analyst',
  date,
  sheetId,
  progressText,
  verdict,
  compact = false,
  style
}) {
  const dateText = date || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const stratText = STRATEGY_LABELS[String(strategy || '').toLowerCase()] || (strategy ? String(strategy) : '—');
  const sheetText = sheetId ? `${SHEET_CODES[sheetId] || ''} · ${SHEET_LABELS[sheetId] || ''}` : '—';
  const mono = (v) => <span style={{ fontFamily: MONO, fontSize: '12px' }}>{v || '—'}</span>;

  if (compact) {
    return (
      <div className="title-block" style={{ border: `1.5px solid ${INK}`, padding: '3px', backgroundColor: '#FFFFFF', ...style }}>
        <div style={{ border: `1px solid ${INK}`, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <Cell label="Folio">{mono(folio)}</Cell>
          <Cell label="Strategy">{stratText}</Cell>
          <Cell label="Analyst" endCol>{analyst}</Cell>
          <Cell label="Verdict" stamp last endCol span={3}>{verdict || 'Add the deal numbers to get a verdict'}</Cell>
        </div>
      </div>
    );
  }

  return (
    <div className="title-block" style={{ border: `1.5px solid ${INK}`, padding: '3px', backgroundColor: '#FFFFFF', ...style }}>
      <div style={{ border: `1px solid ${INK}`, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <Cell label="Folio">{mono(folio)}</Cell>
        <Cell label="Subdivision" title={subdivision || undefined}>{subdivision || '—'}</Cell>
        <Cell label="Neighborhood" endCol>{mono(neighborhood)}</Cell>
        <Cell label="Strategy">{stratText}</Cell>
        <Cell label={analystLabel}>{analyst}</Cell>
        <Cell label="Date" endCol>{dateText}</Cell>
        <Cell label="Sheet" last>{sheetText}</Cell>
        <Cell label="Analysis" last>{progressText || '—'}</Cell>
        <Cell label="Verdict" stamp last endCol title={verdict || undefined}>{verdict || 'Add the deal numbers'}</Cell>
      </div>
    </div>
  );
}
