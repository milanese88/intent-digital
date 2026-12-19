import React, { useLayoutEffect, useRef } from 'react';
import { PAGE_W, PAGE_H, PAGE_TYPES, sectionNumbers, sectionTitle, contentsFor, fillText, money, parseMoney, rowsTotal, approvalFigures } from './kitModel.js';

/*
 * One page of the "Quiet gallery" document kit, 720 x 405 px.
 * editable: text is typed straight on the page, photos open the picker.
 * Not editable: thumbnails and the printed PDF.
 */

const C = { paper: '#FAF8F4', ink: '#1B130D', mute: '#7A6A5C', acc: '#3A1418', rule: '#DCD3C7', body: '#4A3F37' };
const WORDMARK = '/images/brand/florencia-nunez-wordmark-espresso.webp';
const GRAIN = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .22 0 0 0 0 .16 0 0 0 0 .1 0 0 0 .11 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

export const KIT_CSS = `
.kp { width: ${PAGE_W}px; height: ${PAGE_H}px; position: relative; overflow: hidden; background: ${C.paper}; color: ${C.ink}; font-family: 'Inter Tight', 'Inter', sans-serif; -webkit-font-smoothing: antialiased; font-variant-numeric: tabular-nums; -webkit-print-color-adjust: exact; print-color-adjust: exact; text-align: left; }
.kp.kp-grain::before { content: ''; position: absolute; inset: 0; background-image: ${GRAIN}; mix-blend-mode: multiply; pointer-events: none; z-index: 0; }
.kp > * { z-index: 1; }
.kp .a { position: absolute; }
.kp .frame { position: absolute; inset: 14px; border: 1px solid ${C.rule}; pointer-events: none; }
.kp .cap { font: 300 9.5px 'Inter Tight', sans-serif; letter-spacing: .22em; text-transform: uppercase; color: ${C.mute}; }
.kp .ttl { font: 100 30px/1.06 'Inter Tight', sans-serif; text-transform: uppercase; color: ${C.ink}; letter-spacing: -.005em; }
.kp .lbl { font: 400 9.5px 'Inter Tight', sans-serif; letter-spacing: .2em; text-transform: uppercase; color: ${C.ink}; }
.kp .body { font: 300 11.5px/1.6 'Inter Tight', 'Inter', sans-serif; color: ${C.body}; white-space: pre-wrap; }
.kp .num { font: 100 22px/1 'Inter Tight', sans-serif; color: ${C.acc}; }
.kp .wm { display: block; height: auto; }
.kp .ph { position: absolute; overflow: hidden; background: #EDE6DC; }
.kp .ph img { width: 100%; height: 100%; object-fit: cover; display: block; }
.kp .ph.inset { box-sizing: content-box; border: 6px solid ${C.paper}; box-shadow: 0 10px 30px rgba(27,19,13,.16); }
.kp-edit .ph { cursor: pointer; }
.kp-edit .ph:hover { outline: 2px solid #BDD3E2; outline-offset: -2px; }
.kp-edit .ph-empty { display: flex; align-items: center; justify-content: center; font: 400 9px 'Inter Tight', sans-serif; letter-spacing: .18em; text-transform: uppercase; color: #9A8B7D; border: 1px dashed #CDBFAE; box-sizing: border-box; }
.kp-edit [contenteditable] { outline: none; cursor: text; border-radius: 1px; }
.kp-edit [contenteditable]:hover { box-shadow: 0 0 0 1px rgba(189,211,226,.9); }
.kp-edit [contenteditable]:focus { box-shadow: 0 0 0 1px #8FB3CB; background: rgba(238,244,248,.55); }
.kp .sw { width: 38px; height: 38px; border: 1px solid rgba(0,0,0,.06); }
`;

function E({ v, on, edit, className, style, multi = false, as: Tag = 'div' }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerText !== String(v ?? '')) el.innerText = String(v ?? '');
  }, [v]);
  if (!edit) return <Tag className={className} style={style}>{v}</Tag>;
  return (
    <Tag
      ref={ref}
      className={className}
      style={style}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      onBlur={(e) => { const t = e.currentTarget.innerText.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trimEnd(); if (t !== String(v ?? '')) on(multi ? t : t.replace(/\n/g, ' ')); }}
      onKeyDown={(e) => { if (!multi && e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } if (e.key === 'Escape') e.currentTarget.blur(); }}
      onPaste={(e) => { e.preventDefault(); const t = e.clipboardData.getData('text/plain'); document.execCommand('insertText', false, multi ? t : t.replace(/\s*\n\s*/g, ' ')); }}
    />
  );
}

function Ph({ url, slot, edit, onPhoto, style, inset = false, label = 'Add photo', fit = 'cover' }) {
  const cls = `ph${inset ? ' inset' : ''}${!url && edit ? ' ph-empty' : ''}`;
  const click = edit ? () => onPhoto(slot) : undefined;
  return (
    <div
      className={cls}
      style={style}
      onClick={click}
      role={edit ? 'button' : undefined}
      tabIndex={edit ? 0 : undefined}
      aria-label={edit ? `Change photo (${slot})` : undefined}
      onKeyDown={edit ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(); } } : undefined}
    >
      {url ? <img src={url} alt="" draggable={false} style={fit === 'cover' ? undefined : { objectFit: fit }} /> : edit ? `+ ${label}` : null}
    </div>
  );
}

const Wordmark = ({ w = 88 }) => <img className="wm" src={WORDMARK} alt="Florencia Nuñez" style={{ width: w }} />;

const box = (l, t, w, h) => ({ left: l, top: t, width: w, height: h });

export default function KitPage({ page, index, pages, fields, edit = false, onPage, onField, onPhoto }) {
  const nums = sectionNumbers(pages);
  const num = nums[index];
  const t = page.t || {};
  const ph = page.ph || {};
  const setT = (k) => (val) => onPage({ t: { ...t, [k]: val } });
  const P = (slot, style, opts = {}) => <Ph url={ph[slot]} slot={slot} edit={edit} onPhoto={onPhoto} style={style} {...opts} />;
  const head = (name) => (
    <div className="a" style={{ left: 44, top: 42, right: 44, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <span className="cap">{num} · {name}</span><Wordmark />
    </div>
  );
  const foot = (
    <div className="a" style={{ left: 44, right: 44, bottom: 28, display: 'flex', justifyContent: 'space-between' }}>
      <span className="cap" style={{ fontSize: 8 }}>{fields.projectName}</span>
      <span className="cap" style={{ fontSize: 8 }}>{String(index + 1).padStart(2, '0')}</span>
    </div>
  );
  const frame = <div className="frame" />;
  const cls = `kp kp-grain${edit ? ' kp-edit' : ''}`;
  const steps = page.steps || [];
  const setStep = (i, k) => (val) => onPage({ steps: steps.map((s, j) => (j === i ? { ...s, [k]: val } : s)) });

  switch (page.type) {
    case 'cover':
      return (
        <div className={cls}>
          {frame}
          {P('main', box(400, 0, 320, 405), { label: 'Cover photo' })}
          {P('inset', box(312, 232, 128, 128), { inset: true, label: 'Detail' })}
          <div className="a cap" style={{ left: 48, top: 46, display: 'flex', gap: 6 }}>
            <E v={fields.docLabel} on={(v) => onField('docLabel', v)} edit={edit} as="span" /> <span>· N°</span> <E v={fields.docNo} on={(v) => onField('docNo', v)} edit={edit} as="span" />
          </div>
          <E className="a" v={fields.projectName} on={(v) => onField('projectName', v)} edit={edit} multi
            style={{ left: 48, top: 112, width: 300, font: "100 48px/1 'Inter Tight', sans-serif", textTransform: 'uppercase', letterSpacing: '-.015em' }} />
          <div className="a" style={{ left: 50, top: 246, width: 250 }}>
            <E v={fields.location} on={(v) => onField('location', v)} edit={edit} style={{ font: "300 11.5px 'Inter Tight', sans-serif", color: C.mute, letterSpacing: '.03em' }} />
            <div style={{ width: 56, height: 1, background: C.acc, margin: '14px 0' }} />
            <E className="cap" v={fields.date} on={(v) => onField('date', v)} edit={edit} />
          </div>
          <div className="a" style={{ left: 48, bottom: 38 }}><Wordmark w={150} /></div>
        </div>
      );

    case 'letter':
      return (
        <div className={cls}>
          {frame}{head(PAGE_TYPES.letter.section)}
          <div className="a" style={{ left: 44, top: 96, width: 340 }}>
            <E className="ttl" v={edit ? t.greeting : fillText(t.greeting, fields)} on={setT('greeting')} edit={edit} />
            <E className="body" v={t.body} on={setT('body')} edit={edit} multi style={{ marginTop: 18 }} />
            <div style={{ marginTop: 18 }}><Wordmark w={140} /></div>
          </div>
          {P('main', box(452, 96, 224, 254))}
          {P('inset', box(418, 290, 86, 86), { inset: true, label: 'Detail' })}
          {foot}
        </div>
      );

    case 'contents': {
      const list = contentsFor(pages, index);
      return (
        <div className={cls}>
          {P('main', box(440, 0, 280, 405))}
          <div className="a cap" style={{ left: 44, top: 42 }}>Contents</div>
          <div className="a" style={{ left: 44, top: 82, width: 340 }}>
            {list.map((r) => (
              <div key={r.num} style={{ display: 'grid', gridTemplateColumns: '42px 1fr 30px', alignItems: 'baseline', borderTop: `1px solid ${C.rule}`, padding: '8px 0' }}>
                <span style={{ font: "100 17px 'Inter Tight', sans-serif", color: C.acc }}>{r.num}</span>
                <span className="lbl" style={{ fontWeight: 300, fontSize: 10 }}>{r.title}</span>
                <span className="cap" style={{ textAlign: 'right' }}>{r.page}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'divider': {
      const n = t.number || nums[index + 1] || num;
      return (
        <div className={cls}>
          {P('main', box(0, 0, 340, 405))}
          <div className="a" style={{ left: 380, top: 28, font: "100 190px/1 'Inter Tight', sans-serif", letterSpacing: '-.05em', color: C.acc }}>{n}</div>
          <div className="a" style={{ left: 388, top: 236, width: 60, height: 1, background: C.ink }} />
          <E className="a ttl" v={t.title} on={setT('title')} edit={edit} multi style={{ left: 388, top: 256, width: 290 }} />
          <E className="a body" v={t.body} on={setT('body')} edit={edit} multi style={{ left: 388, bottom: 40, width: 280 }} />
        </div>
      );
    }

    case 'process':
      return (
        <div className={cls}>
          {P('main', box(0, 0, 300, 405))}
          {P('inset', box(206, 46, 100, 124), { inset: true, label: 'Detail' })}
          <div className="a" style={{ left: 350, top: 44, right: 44 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span className="cap">{num} · {PAGE_TYPES.process.section}</span><Wordmark /></div>
            <E className="ttl" v={t.title} on={setT('title')} edit={edit} multi style={{ fontSize: 30, marginTop: 24 }} />
            <div style={{ marginTop: 16 }}>
              {steps.slice(0, 3).map((s, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '52px 1fr', borderTop: `1px solid ${C.rule}`, padding: '12px 0 10px' }}>
                  <div style={{ font: "100 28px/1 'Inter Tight', sans-serif", color: C.acc }}>{String(i + 1).padStart(2, '0')}</div>
                  <div><E className="lbl" v={s.title} on={setStep(i, 'title')} edit={edit} /><E className="body" v={s.body} on={setStep(i, 'body')} edit={edit} multi style={{ marginTop: 4 }} /></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );

    case 'mood':
      return (
        <div className={cls}>
          {frame}
          <div className="a cap" style={{ left: 44, top: 42 }}>{num} · {PAGE_TYPES.mood.section}</div>
          <E className="a ttl" v={t.title} on={setT('title')} edit={edit} style={{ left: 44, top: 70, width: 240 }} />
          <E className="a body" v={t.body} on={setT('body')} edit={edit} multi style={{ left: 44, top: 112, width: 210 }} />
          <Swatches page={page} edit={edit} onPage={onPage} style={{ left: 44, bottom: 42 }} n={4} />
          {P('a', box(300, 42, 170, 230))}
          {P('b', box(482, 42, 194, 128))}
          {P('c', box(482, 182, 194, 180))}
          {P('d', box(300, 284, 170, 78))}
        </div>
      );

    case 'plan': {
      const notes = page.notes || [];
      return (
        <div className={cls}>
          {frame}
          <div className="a cap" style={{ left: 44, top: 42 }}>{num} · {PAGE_TYPES.plan.section}</div>
          <E className="a ttl" v={t.title} on={setT('title')} edit={edit} style={{ left: 44, top: 70, width: 320 }} />
          {(ph.plan || edit) && P('plan', { ...box(44, 118, 322, 248), background: ph.plan ? '#fff' : undefined }, { label: 'Floor plan', fit: 'contain' })}
          <div className="a" style={{ left: 404, top: 44, width: 272, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '96px 1fr', gap: 14, alignItems: 'center', position: 'relative' }}>
                <div style={{ position: 'relative', width: 96, height: 90 }}><Ph url={ph[`n${i + 1}`]} slot={`n${i + 1}`} edit={edit} onPhoto={onPhoto} style={box(0, 0, 96, 90)} label="Photo" /></div>
                <div><div className="num">{String(i + 1).padStart(2, '0')}</div>
                  <E className="body" v={notes[i] || ''} on={(v) => onPage({ notes: [0, 1, 2].map((j) => (j === i ? v : notes[j] || '')) })} edit={edit} multi style={{ marginTop: 2 }} /></div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'room':
      return (
        <div className={cls} style={{ background: C.paper }}>
          {P('main', box(0, 0, 520, 405), { label: 'Room photo' })}
          <div className="a cap" style={{ left: 546, top: 42 }}>{num} · {PAGE_TYPES.room.section}</div>
          <E className="a ttl" v={t.title} on={setT('title')} edit={edit} multi style={{ left: 546, top: 72, width: 150, fontSize: 26 }} />
          <E className="a body" v={t.body} on={setT('body')} edit={edit} multi style={{ left: 546, top: 150, width: 142 }} />
          <Swatches page={page} edit={edit} onPage={onPage} style={{ left: 546, bottom: 40 }} n={3} labels={false} />
        </div>
      );

    case 'investment': {
      const rows = page.rows || [];
      const setRow = (i, k) => (val) => onPage({ rows: rows.map((r, j) => (j === i ? { ...r, [k]: k === 'amount' ? parseMoney(val) : val } : r)) });
      return (
        <div className={cls}>
          {P('main', box(0, 0, 250, 405))}
          <div className="a" style={{ left: 290, top: 42, right: 44 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span className="cap">{num} · {t.title || 'Investment'}</span><Wordmark /></div>
            <div style={{ marginTop: 16 }}>
              {rows.slice(0, 6).map((r, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 86px', borderTop: `1px solid ${C.rule}`, padding: rows.length > 4 ? '6px 0' : '9px 0' }}>
                  <div><E className="lbl" v={r.name} on={setRow(i, 'name')} edit={edit} /><E className="body" v={r.detail} on={setRow(i, 'detail')} edit={edit} style={{ fontSize: 10.5 }} /></div>
                  <E v={money(r.amount)} on={setRow(i, 'amount')} edit={edit} style={{ font: "200 15px 'Inter Tight', sans-serif", textAlign: 'right' }} />
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: `1px solid ${C.ink}`, paddingTop: 12 }}>
              <E className="cap" v={t.totalLabel || 'Total investment'} on={setT('totalLabel')} edit={edit} style={{ color: C.ink }} />
              <span style={{ font: "100 30px 'Inter Tight', sans-serif", color: C.acc }}>{money(rowsTotal(rows))}</span>
            </div>
          </div>
        </div>
      );
    }

    case 'timeline':
      return (
        <div className={cls}>
          {frame}{head(PAGE_TYPES.timeline.section)}
          <E className="a ttl" v={t.title} on={setT('title')} edit={edit} style={{ left: 44, top: 74, width: 400 }} />
          <div className="a" style={{ left: 44, right: 44, top: 162, height: 1, background: C.ink }} />
          {steps.slice(0, 5).map((s, i) => (
            <div key={i} className="a" style={{ left: 44 + i * 129, top: 156, width: 118 }}>
              <div style={{ width: 11, height: 11, borderRadius: '50%', boxSizing: 'border-box', background: i === 0 || i === steps.length - 1 ? C.acc : C.paper, border: `1px solid ${C.acc}` }} />
              <E v={s.when} on={setStep(i, 'when')} edit={edit} style={{ font: "100 22px 'Inter Tight', sans-serif", color: C.acc, marginTop: 12 }} />
              <E className="lbl" v={s.title} on={setStep(i, 'title')} edit={edit} style={{ marginTop: 6 }} />
              <E className="body" v={s.body} on={setStep(i, 'body')} edit={edit} multi style={{ fontSize: 10.5, marginTop: 3 }} />
            </div>
          ))}
          {['a', 'b', 'c', 'd'].map((s, i) => P(s, box(44 + i * 159, 305, 149, 70)))}
        </div>
      );

    case 'approval': {
      const f = approvalFigures(pages, page);
      const line = (who, mark) => (
        <div style={{ flex: 1 }}>
          <div style={{ height: 44, borderBottom: `1px solid ${C.ink}`, display: 'flex', alignItems: 'flex-end', paddingBottom: 4 }}>{mark ? <Wordmark w={128} /> : null}</div>
          <div className="cap" style={{ marginTop: 8 }}>{who} · Date</div>
        </div>
      );
      const figure = (label, value, key) => (
        <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1px solid ${C.rule}`, padding: '8px 0' }}>
          <span className="lbl" style={{ fontWeight: 300, fontSize: 10 }}>{label}</span>
          {key ? <E v={money(value)} on={(v) => onPage({ [key]: parseMoney(v) })} edit={edit} style={{ font: "200 14px 'Inter Tight', sans-serif" }} />
            : <span style={{ font: "200 14px 'Inter Tight', sans-serif" }}>{money(value)}</span>}
        </div>
      );
      return (
        <div className={cls}>
          {frame}{head(PAGE_TYPES.approval.section)}
          <E className="a ttl" v={t.title} on={setT('title')} edit={edit} multi style={{ left: 44, top: 74, width: 330 }} />
          <div className="a" style={{ left: 44, top: 156, width: 360 }}>
            {f.total > 0 && figure('Total investment', f.total)}
            {figure('Design fee', f.fee, 'fee')}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1px solid ${C.rule}`, padding: '8px 0' }}>
              <span className="lbl" style={{ fontWeight: 300, fontSize: 10, display: 'flex', gap: 4 }}>Deposit to begin ·
                <E v={`${f.pct}%`} on={(v) => onPage({ depositPct: Math.min(100, Math.max(0, parseMoney(v))) })} edit={edit} as="span" /></span>
              <span style={{ font: "200 14px 'Inter Tight', sans-serif" }}>{money(f.deposit)}</span>
            </div>
          </div>
          <div className="a" style={{ left: 44, right: 300, bottom: 44, display: 'flex', gap: 28 }}>{line('Client')}{line('Designer', true)}</div>
          {P('main', box(466, 74, 210, 240))}
        </div>
      );
    }

    case 'text':
    default: {
      const hasPhoto = Boolean(ph.main) || edit;
      return (
        <div className={cls}>
          {frame}
          <div className="a" style={{ left: 44, top: 42, right: hasPhoto ? 290 : 44, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="cap" style={{ display: 'flex', gap: 6 }}>{num} · <E v={t.section ?? ''} on={setT('section')} edit={edit} as="span" /></span>
            {!hasPhoto && <Wordmark />}
          </div>
          <E className="a ttl" v={t.title} on={setT('title')} edit={edit} multi style={{ left: 44, top: 74, width: hasPhoto ? 380 : 560 }} />
          <E className="a body" v={t.body} on={setT('body')} edit={edit} multi style={{ left: 44, top: 130, width: hasPhoto ? 380 : 620, columnCount: hasPhoto ? 1 : 2, columnGap: 32, maxHeight: 220, overflow: 'hidden' }} />
          {hasPhoto && P('main', box(466, 42, 210, 300), { label: 'Photo (optional)' })}
          {foot}
        </div>
      );
    }
  }
}

function Swatches({ page, edit, onPage, style, n = 4, labels = true }) {
  const list = (page.swatches || []).slice(0, n);
  const set = (i, k, val) => onPage({ swatches: (page.swatches || []).map((s, j) => (j === i ? { ...s, [k]: val } : s)) });
  return (
    <div className="a" style={{ ...style, display: 'flex', gap: 12 }}>
      {list.map((s, i) => (
        <div key={i} style={{ width: labels ? 52 : 38 }}>
          <label style={{ display: 'block', position: 'relative', cursor: edit ? 'pointer' : 'default' }}>
            <div className="sw" style={{ background: s.color }} />
            {edit && <input type="color" value={/^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#cccccc'} onChange={(e) => set(i, 'color', e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0, width: 38, height: 38, cursor: 'pointer' }} aria-label="Swatch color" />}
          </label>
          {labels && <E v={s.name} on={(v) => set(i, 'name', v)} edit={edit} style={{ font: "300 8px/1.35 'Inter Tight', sans-serif", letterSpacing: '.08em', textTransform: 'uppercase', color: C.mute, marginTop: 7 }} />}
        </div>
      ))}
    </div>
  );
}

export function sectionLabel(page) { return sectionTitle(page); }
