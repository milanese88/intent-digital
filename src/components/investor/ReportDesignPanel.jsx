import React, { useMemo, useState } from 'react';
import { ALLOWED_HEADING_FONTS, ALLOWED_BODY_FONTS } from '../../config/fonts.js';
import {
  REPORT_STYLE_BASE,
  REPORT_STYLE_STARTERS,
  sanitizeReportStyle
} from './reportStyle.js';

/*
 * Report Designer panel (screen only, never printed).
 * Edits a style object; the report restyles live. Presets are saved per owner.
 */

const C = {
  espresso: '#1B130D', burgundy: '#3A1418', cream: '#FAF8F4', beige: '#F2EEE8',
  border: '#E4DDD3', muted: '#8C7F76', text: '#5E544C', blue: '#BDD3E2'
};
const SANS = 'Inter, "Montserrat", sans-serif';

const SWATCHES = {
  titleColor: ['#1B130D', '#3A1418', '#6B5443', '#34292A', '#111111'],
  accentColor: ['#3A1418', '#41101B', '#6B5443', '#859DCE', '#1B130D'],
  bannerColor: ['#3A1418', '#1B130D', '#BDD3E2', '#F2EEE8', '#6B5443'],
  highlightColor: ['#BDD3E2', '#F1E1E3', '#EFE3C8', '#D3E2EC', '#E4DDD3'],
  pageBg: ['#FAF8F5', '#FFFFFF', '#F7F2EE', '#F2EEE8'],
  cardFill: ['#FFFFFF', '#FAF8F4', '#D3E2EC', '#F2EEE8'],
  lineColor: ['#E4DDD3', '#3A1418', '#BDD3E2', '#1B130D']
};

function Section({ title, children }) {
  return (
    <div style={{ backgroundColor: '#FFFFFF', borderRadius: '14px', border: `1px solid ${C.border}`, padding: '14px' }}>
      <div style={{ fontSize: '10px', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: C.muted, marginBottom: '6px' }}>{title}</div>
      {children}
    </div>
  );
}

function Row({ label, children, onReset, changed }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '6px 0', minHeight: '32px' }}>
      <span style={{ fontSize: '12px', color: C.text, display: 'flex', alignItems: 'center', gap: '5px' }}>
        {label}
        {changed && onReset && (
          <button type="button" onClick={onReset} title="Back to the original" style={{ border: 'none', background: 'none', color: C.muted, cursor: 'pointer', fontSize: '11px', padding: 0 }}>↺</button>
        )}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>{children}</div>
    </div>
  );
}

function Seg({ options, value, onChange }) {
  return (
    <div style={{ display: 'flex', backgroundColor: C.beige, borderRadius: '999px', padding: '3px', gap: '2px' }}>
      {options.map(([v, label]) => (
        <button
          key={String(v)}
          type="button"
          onClick={() => onChange(v)}
          style={{
            border: 'none', cursor: 'pointer', fontSize: '11px', padding: '5px 9px', borderRadius: '999px',
            backgroundColor: value === v ? '#FFFFFF' : 'transparent', color: value === v ? C.espresso : C.text,
            boxShadow: value === v ? '0 1px 3px rgba(27,19,13,.1)' : 'none', fontFamily: SANS
          }}
        >{label}</button>
      ))}
    </div>
  );
}

function Swatches({ colors, value, onChange }) {
  return (
    <>
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          title={c}
          onClick={() => onChange(c)}
          style={{
            width: '20px', height: '20px', borderRadius: '50%', backgroundColor: c, cursor: 'pointer', padding: 0,
            border: '2px solid #FFFFFF', boxShadow: value && value.toUpperCase() === c.toUpperCase() ? `0 0 0 2px ${C.burgundy}` : `0 0 0 1px ${C.border}`
          }}
        />
      ))}
      <label title="Custom color" style={{ position: 'relative', width: '20px', height: '20px', borderRadius: '50%', overflow: 'hidden', cursor: 'pointer', background: 'conic-gradient(#E9C7C7,#BDD3E2,#D9CDBB,#E9C7C7)', boxShadow: `0 0 0 1px ${C.border}` }}>
        <input type="color" value={value || '#000000'} onChange={(e) => onChange(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' }} />
      </label>
    </>
  );
}

function Slider({ value, min, max, step = 1, onChange }) {
  return (
    <>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ width: '110px', accentColor: C.burgundy }} />
      <span style={{ fontSize: '11.5px', width: '30px', textAlign: 'right', color: C.espresso }}>{value}</span>
    </>
  );
}

function Toggle({ on, onChange }) {
  return (
    <button type="button" onClick={() => onChange(!on)} aria-pressed={on} style={{ width: '34px', height: '19px', borderRadius: '999px', border: 'none', padding: 0, position: 'relative', cursor: 'pointer', backgroundColor: on ? C.burgundy : C.border }}>
      <span style={{ position: 'absolute', top: '2px', left: on ? '17px' : '2px', width: '15px', height: '15px', borderRadius: '50%', backgroundColor: '#FFFFFF', transition: 'left .15s' }} />
    </button>
  );
}

const btn = (dark) => ({
  height: '30px', padding: '0 12px', borderRadius: '999px', fontSize: '11.5px', cursor: 'pointer', fontFamily: SANS,
  border: `1px solid ${dark ? C.burgundy : C.border}`, backgroundColor: dark ? C.burgundy : '#FFFFFF', color: dark ? C.cream : C.espresso,
  whiteSpace: 'nowrap'
});

export default function ReportDesignPanel({
  style,
  onStyleChange,
  presets,
  selectedPresetId,
  onSelectPreset,
  dirty,
  busy,
  message,
  onSave,
  onSaveAsNew,
  onSetDefault,
  onDelete,
  onClose,
  schemaNeedsUpdate
}) {
  const [newName, setNewName] = useState('');
  const [naming, setNaming] = useState(false);
  const s = sanitizeReportStyle(style);
  const v = (k) => (s[k] !== undefined ? s[k] : REPORT_STYLE_BASE[k]);
  const set = (k, val) => onStyleChange({ ...s, [k]: val });
  const reset = (k) => { const next = { ...s }; delete next[k]; onStyleChange(next); };
  const changed = (k) => s[k] !== undefined;

  const headingFonts = useMemo(() => [...new Set(ALLOWED_HEADING_FONTS.map((f) => f.family))], []);
  const bodyFonts = useMemo(() => [...new Set(ALLOWED_BODY_FONTS.map((f) => f.family))], []);
  const selected = presets.find((p) => p.id === selectedPresetId) || null;

  const selectStyle = { height: '32px', borderRadius: '9px', border: `1px solid ${C.border}`, padding: '0 8px', fontSize: '12px', backgroundColor: '#FFFFFF', color: C.espresso, maxWidth: '170px', fontFamily: SANS };

  return (
    <aside
      className="no-print"
      style={{
        position: 'fixed', top: 0, left: 0, bottom: 0, width: '360px', zIndex: 300, overflowY: 'auto',
        backgroundColor: '#F7F2EE', borderRight: `1px solid ${C.border}`, boxShadow: '8px 0 30px rgba(27,19,13,0.08)',
        padding: '18px 16px 40px', boxSizing: 'border-box', fontFamily: SANS, color: C.espresso,
        display: 'flex', flexDirection: 'column', gap: '12px'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: '10px', letterSpacing: '0.14em', textTransform: 'uppercase', color: C.muted }}>Deal report</div>
          <div style={{ fontFamily: "'Inter Tight', sans-serif", fontWeight: 300, fontSize: '26px', letterSpacing: '-0.02em' }}>Report Designer</div>
        </div>
        <button type="button" onClick={onClose} style={btn(false)}>Done</button>
      </div>

      {schemaNeedsUpdate && (
        <div style={{ fontSize: '11.5px', color: '#8A5A1F', backgroundColor: 'rgba(196,150,70,0.14)', borderRadius: '10px', padding: '8px 10px', lineHeight: 1.45 }}>
          Run <b>migrations/add_report_presets.sql</b> in Supabase to save presets. You can still try styles now.
        </div>
      )}

      {/* Presets */}
      <Section title="Preset">
        <select
          value={selectedPresetId || ''}
          onChange={(e) => onSelectPreset(e.target.value)}
          style={{ ...selectStyle, width: '100%', maxWidth: 'none', height: '38px', fontSize: '13px' }}
        >
          <option value="">Original (as designed)</option>
          {presets.length > 0 && (
            <optgroup label="My presets">
              {presets.map((p) => <option key={p.id} value={p.id}>{p.is_default ? '★ ' : ''}{p.name}{p.is_default ? ' · default' : ''}</option>)}
            </optgroup>
          )}
          <optgroup label="Starters">
            {REPORT_STYLE_STARTERS.filter((x) => x.key !== 'original').map((x) => <option key={x.key} value={`starter:${x.key}`}>{x.name} (starter)</option>)}
          </optgroup>
        </select>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px' }}>
          {selected && <button type="button" disabled={busy || !dirty} onClick={onSave} style={{ ...btn(true), opacity: busy || !dirty ? 0.5 : 1 }}>Save</button>}
          <button type="button" disabled={busy} onClick={() => setNaming(true)} style={btn(!selected)}>Save as new…</button>
          {selected && !selected.is_default && <button type="button" disabled={busy} onClick={onSetDefault} style={btn(false)}>Set as default</button>}
          {selected && <button type="button" disabled={busy} onClick={onDelete} style={{ ...btn(false), color: '#8B1E2D' }}>Delete</button>}
        </div>
        {naming && (
          <form
            onSubmit={(e) => { e.preventDefault(); if (newName.trim()) { onSaveAsNew(newName.trim()); setNewName(''); setNaming(false); } }}
            style={{ display: 'flex', gap: '6px', marginTop: '8px' }}
          >
            <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Preset name, e.g. Lender" maxLength={60} style={{ flex: 1, height: '32px', borderRadius: '9px', border: `1px solid ${C.border}`, padding: '0 10px', fontSize: '12.5px', fontFamily: SANS }} />
            <button type="submit" style={btn(true)}>Save</button>
            <button type="button" onClick={() => setNaming(false)} style={btn(false)}>×</button>
          </form>
        )}
        {dirty && <div style={{ fontSize: '11px', color: '#8B1E2D', marginTop: '8px' }}>● Unsaved changes</div>}
        {message && <div style={{ fontSize: '11px', color: C.text, marginTop: '6px' }}>{message}</div>}
      </Section>

      {/* Typography */}
      <Section title="Typography">
        <Row label="Title font" changed={changed('titleFont')} onReset={() => reset('titleFont')}>
          <select value={v('titleFont')} onChange={(e) => set('titleFont', e.target.value)} style={selectStyle}>
            {headingFonts.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </Row>
        <Row label="Title weight" changed={changed('titleWeight')} onReset={() => reset('titleWeight')}>
          <Seg options={[[300, 'Light'], [400, 'Regular'], [600, 'Bold']]} value={v('titleWeight')} onChange={(x) => set('titleWeight', x)} />
        </Row>
        <Row label="Body font" changed={changed('bodyFont')} onReset={() => reset('bodyFont')}>
          <select value={v('bodyFont')} onChange={(e) => set('bodyFont', e.target.value)} style={selectStyle}>
            {bodyFonts.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </Row>
        <Row label="Numbers" changed={changed('numberWeight')} onReset={() => reset('numberWeight')}>
          <Seg options={[[400, 'Regular'], [600, 'Semi'], [700, 'Bold']]} value={v('numberWeight')} onChange={(x) => set('numberWeight', x)} />
        </Row>
        <div style={{ borderTop: `1px solid #F0EBE4`, margin: '6px 0 2px' }} />
        <Row label="Cover title" changed={changed('pageTitleSize')} onReset={() => reset('pageTitleSize')}>
          <Slider value={v('pageTitleSize')} min={20} max={64} onChange={(x) => set('pageTitleSize', x)} />
        </Row>
        <Row label="Section titles" changed={changed('sectionTitleSize')} onReset={() => reset('sectionTitleSize')}>
          <Slider value={v('sectionTitleSize')} min={14} max={44} onChange={(x) => set('sectionTitleSize', x)} />
        </Row>
        <Row label="Key numbers" changed={changed('numberSize')} onReset={() => reset('numberSize')}>
          <Slider value={v('numberSize')} min={12} max={36} onChange={(x) => set('numberSize', x)} />
        </Row>
        <Row label="Body text" changed={changed('bodySize')} onReset={() => reset('bodySize')}>
          <Slider value={v('bodySize')} min={9} max={18} step={0.5} onChange={(x) => set('bodySize', x)} />
        </Row>
        <div style={{ borderTop: `1px solid #F0EBE4`, margin: '6px 0 2px' }} />
        <Row label="Title letter spacing" changed={changed('titleTracking')} onReset={() => reset('titleTracking')}>
          <Slider value={v('titleTracking')} min={-0.06} max={0.2} step={0.01} onChange={(x) => set('titleTracking', x)} />
        </Row>
        <Row label="Text letter spacing" changed={changed('bodyTracking')} onReset={() => reset('bodyTracking')}>
          <Slider value={v('bodyTracking')} min={-0.03} max={0.12} step={0.01} onChange={(x) => set('bodyTracking', x)} />
        </Row>
        <Row label="Line spacing" changed={changed('lineHeight')} onReset={() => reset('lineHeight')}>
          <Slider value={v('lineHeight')} min={1.1} max={2} step={0.05} onChange={(x) => set('lineHeight', x)} />
        </Row>
        <Row label="Page margins" changed={changed('margins')} onReset={() => reset('margins')}>
          <Seg options={[['narrow', 'Narrow'], ['standard', 'Standard'], ['wide', 'Wide']]} value={v('margins')} onChange={(x) => set('margins', x)} />
        </Row>
        <Row label="Labels in CAPS" changed={changed('capsLabels')} onReset={() => reset('capsLabels')}>
          <Toggle on={v('capsLabels')} onChange={(x) => set('capsLabels', x)} />
        </Row>
      </Section>

      {/* Color */}
      <Section title="Color">
        {[
          ['titleColor', 'Titles'],
          ['accentColor', 'Accent (labels, key figures)'],
          ['bannerColor', 'Verdict banner'],
          ['highlightColor', 'Highlight'],
          ['pageBg', 'Page background'],
          ['cardFill', 'Card fill']
        ].map(([k, label]) => (
          <Row key={k} label={label} changed={changed(k)} onReset={() => reset(k)}>
            <Swatches colors={SWATCHES[k]} value={v(k)} onChange={(x) => set(k, x)} />
          </Row>
        ))}
      </Section>

      {/* Frames */}
      <Section title="Frames & lines">
        <Row label="Card lines" changed={changed('lines')} onReset={() => reset('lines')}>
          <Seg options={[['none', 'None'], ['thin', 'Thin'], ['bold', 'Bold']]} value={v('lines')} onChange={(x) => set('lines', x)} />
        </Row>
        <Row label="Line color" changed={changed('lineColor')} onReset={() => reset('lineColor')}>
          <Swatches colors={SWATCHES.lineColor} value={v('lineColor')} onChange={(x) => set('lineColor', x)} />
        </Row>
        <Row label="Corners" changed={changed('corners')} onReset={() => reset('corners')}>
          <Seg options={[['square', 'Square'], ['soft', 'Soft'], ['round', 'Round']]} value={v('corners')} onChange={(x) => set('corners', x)} />
        </Row>
        <Row label="Section divider lines" changed={changed('dividers')} onReset={() => reset('dividers')}>
          <Toggle on={v('dividers')} onChange={(x) => set('dividers', x)} />
        </Row>
        <Row label="Soft shadow on cards" changed={changed('shadow')} onReset={() => reset('shadow')}>
          <Toggle on={v('shadow')} onChange={(x) => set('shadow', x)} />
        </Row>
      </Section>

      <button type="button" onClick={() => onStyleChange({})} style={{ ...btn(false), alignSelf: 'flex-start', color: C.muted }}>Reset everything to original</button>
      <div style={{ fontSize: '11px', color: C.muted, lineHeight: 1.5 }}>
        The numbers stay live: only the look changes. Your default preset is used for Export PDF and for share links.
      </div>
    </aside>
  );
}
