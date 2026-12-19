import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { upload } from '@vercel/blob/client';
import KitPage, { KIT_CSS } from './KitPage.jsx';
import { PAGE_W, PAGE_H, PAGE_TYPES, ADDABLE_TYPES, makePage, fillFromProject, sectionTitle, newId, newBody } from './kitModel.js';

/*
 * Designer Hub document editor ("Quiet gallery" kit).
 * Type on the page, click a photo to change it, fill from a project,
 * download as PDF (the browser's print dialog, "Save as PDF").
 */

const CSS = `
.kd-root { position: fixed; inset: 0; z-index: 1200; background: #EFEAE3; display: grid; grid-template-rows: auto 1fr; font-family: 'Inter Tight', sans-serif; color: #1B130D; }
.kd-top { display: flex; align-items: center; gap: 16px; padding: 12px 22px; background: #1B130D; color: #FAF8F4; flex-wrap: wrap; }
.kd-title { flex: 1; min-width: 200px; background: transparent; border: none; border-bottom: 1px solid transparent; color: #FAF8F4; font: 300 18px 'Inter Tight', sans-serif; padding: 4px 0; outline: none; }
.kd-title:focus, .kd-title:hover { border-bottom-color: rgba(250,248,244,.4); }
.kd-status { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: rgba(250,248,244,.6); white-space: nowrap; }
.kd-main { display: grid; grid-template-columns: 212px 1fr; min-height: 0; }
.kd-rail { overflow-y: auto; padding: 18px 14px 40px; border-right: 1px solid #DCD3C7; background: #F4EFE8; }
.kd-thumb { position: relative; display: block; width: 100%; margin-bottom: 14px; }
.kd-thumb .kd-mini { width: 180px; height: ${Math.round(PAGE_H * 0.25)}px; overflow: hidden; position: relative; box-shadow: 0 4px 12px rgba(27,19,13,.12); outline: 2px solid transparent; outline-offset: 2px; }
.kd-thumb.on .kd-mini { outline-color: #1B130D; }
.kd-thumb .kd-mini > div { transform: scale(.25); transform-origin: 0 0; pointer-events: none; }
.kd-thumb .kd-cap { font-size: 10px; letter-spacing: .14em; text-transform: uppercase; color: #6B5443; margin-top: 7px; display: flex; gap: 8px; }
.kd-stage { overflow: auto; padding: 28px 32px 60px; display: flex; flex-direction: column; align-items: center; gap: 16px; }
.kd-canvas { box-shadow: 0 22px 50px rgba(27,19,13,.16); position: relative; }
.kd-tools { display: flex; gap: 18px; flex-wrap: wrap; align-items: center; justify-content: center; }
.kd-tip { font-size: 12px; font-weight: 300; color: #6B5443; }
:is(#portal-root, .dd-root, .kd-host) .kd-root .kd-b.kd-b { all: unset; box-sizing: border-box; cursor: pointer; font-family: 'Inter Tight', sans-serif; font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: #1B130D; border-bottom: 1px solid currentColor; padding-bottom: 2px; }
:is(#portal-root, .dd-root, .kd-host) .kd-root .kd-b.kd-b[disabled] { opacity: .35; cursor: default; }
:is(#portal-root, .dd-root, .kd-host) .kd-root .kd-top .kd-b.kd-b { color: #FAF8F4; }
:is(#portal-root, .dd-root, .kd-host) .kd-root .kd-solid.kd-solid { all: unset; box-sizing: border-box; cursor: pointer; font-family: 'Inter Tight', sans-serif; font-size: 10.5px; letter-spacing: .18em; text-transform: uppercase; padding: 10px 16px; background: #FAF8F4; color: #1B130D; }
:is(#portal-root, .dd-root, .kd-host) .kd-root .kd-solid.kd-solid[disabled] { opacity: .5; cursor: default; }
.kd-select { font: 400 11px 'Inter Tight', sans-serif; letter-spacing: .08em; padding: 8px 10px; border: 1px solid rgba(250,248,244,.35); background: transparent; color: #FAF8F4; max-width: 230px; }
.kd-select option { color: #1B130D; }
.kd-add { width: 180px; font: 400 11px 'Inter Tight', sans-serif; padding: 8px; border: 1px dashed #B9A794; background: transparent; color: #1B130D; }
.kd-banner { width: min(100%, 1080px); background: #EEF4F8; border: 1px solid #BDD3E2; padding: 12px 16px; font-size: 13px; font-weight: 300; color: #2D3E4A; box-sizing: border-box; }
.kd-err { width: min(100%, 1080px); background: #F6ECEA; border: 1px solid #D9B9B4; color: #3A1418; padding: 10px 14px; font-size: 13px; box-sizing: border-box; }
.kd-modal { position: fixed; inset: 0; z-index: 1300; background: rgba(27,19,13,.55); display: flex; align-items: center; justify-content: center; padding: 24px; }
.kd-sheet { background: #FAF8F4; width: min(880px, 100%); max-height: 86vh; overflow: auto; padding: 24px 26px; box-sizing: border-box; }
.kd-photos { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; margin-top: 16px; }
.kd-photo { all: unset; cursor: pointer; display: block; aspect-ratio: 4/3; background: #EDE6DC center/cover no-repeat; outline: 2px solid transparent; outline-offset: 2px; }
.kd-photo:hover, .kd-photo:focus-visible { outline-color: #1B130D; }
@media screen { .kit-print-root { display: none; } }
@media print {
  @page { size: ${PAGE_W}px ${PAGE_H}px; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  body > *:not(.kit-print-root) { display: none !important; }
  .kit-print-root { display: block !important; }
  .kit-print-root .kp { break-after: page; page-break-after: always; }
  .kit-print-root .kp:last-child { break-after: auto; page-break-after: auto; }
}
`;

const api = async (url, opts) => {
  const res = await fetch(url, { credentials: 'same-origin', ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
};
// A body that arrives as text, or without pages, is read again or started fresh.
function readBody(raw, kindId) {
  let b = raw;
  for (let i = 0; i < 3 && typeof b === 'string'; i++) { try { b = JSON.parse(b); } catch { b = null; } }
  if (b && typeof b === 'object' && Array.isArray(b.pages) && b.pages.length) return { body: b, repaired: b !== raw };
  return { body: newBody(kindId), repaired: true };
}
const safeName = (n) => String(n || 'photo').normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').slice(-80);

function useFitScale(ref, max = 1.5) {
  const [s, setS] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => setS(Math.max(0.4, Math.min(max, (el.clientWidth - 64) / PAGE_W, (el.clientHeight - 150) / PAGE_H)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, max]);
  return s;
}

export default function DocEditor({ doc, kind, onClose, onSaved, initialSel = 0 }) {
  const [start] = useState(() => readBody(doc.body, kind.id));
  const [body, setBody] = useState(start.body);
  const [title, setTitle] = useState(doc.title);
  const [sel, setSel] = useState(initialSel);
  const [status, setStatus] = useState('Saved');
  const [error, setError] = useState('');
  const [projects, setProjects] = useState(null);
  const [filling, setFilling] = useState(false);
  const [pool, setPool] = useState([]);
  const [picker, setPicker] = useState(null); // slot name
  const [uploading, setUploading] = useState(false);
  const stageRef = useRef(null);
  const fileRef = useRef(null);
  const scale = useFitScale(stageRef);
  const firstRender = useRef(!start.repaired);
  const pages = body.pages || [];
  const page = pages[Math.min(sel, pages.length - 1)];

  // Autosave
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return undefined; }
    setStatus('Saving\u2026');
    const t = setTimeout(async () => {
      try {
        const data = await api('/api/designer/documents', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: doc.id, title, body }) });
        setStatus('Saved');
        onSaved?.(data.document);
      } catch (e) { setStatus('Not saved'); setError(e.message); }
    }, 900);
    return () => clearTimeout(t);
  }, [body, title]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    api('/api/designer/projects').then((d) => setProjects(d.projects || [])).catch(() => setProjects([]));
  }, []);

  // Photos already in the document are always offered in the picker.
  const docPhotos = useMemo(() => [...new Set(pages.flatMap((p) => Object.values(p.ph || {})).filter(Boolean))], [pages]);
  const photoChoices = useMemo(() => [...new Set([...pool, ...docPhotos])], [pool, docPhotos]);

  const loadProject = useCallback(async (projectId) => {
    const pd = await api(`/api/designer/projects?id=${encodeURIComponent(projectId)}`);
    const rooms = pd.rooms || [];
    const [itemsRes, ...imgRes] = await Promise.all([
      api(`/api/designer/items?project_id=${encodeURIComponent(projectId)}`).catch(() => ({ items: [] })),
      ...rooms.map((r) => api(`/api/designer/room-images?room_id=${encodeURIComponent(r.id)}`).catch(() => ({ images: [] }))),
    ]);
    const imagesByRoom = Object.fromEntries(rooms.map((r, i) => [r.id, imgRes[i].images || []]));
    const urls = [pd.project?.cover_url, ...rooms.flatMap((r) => (imagesByRoom[r.id] || []).map((im) => im.blob_url))].filter(Boolean);
    setPool([...new Set(urls)]);
    return { project: pd.project, rooms, items: itemsRes.items || [], imagesByRoom };
  }, []);

  useEffect(() => { if (body.projectId) loadProject(body.projectId).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fill = async (projectId) => {
    if (!projectId) return;
    const name = projects?.find((p) => p.id === projectId)?.name || 'this project';
    if (body.projectId && !window.confirm(`Fill from \u201c${name}\u201d? Room pages, prices and empty photo spots will come from this project. Your text stays.`)) return;
    setFilling(true); setError('');
    try {
      const data = await loadProject(projectId);
      setBody((b) => fillFromProject(b, data));
      if (/^Untitled|^New /i.test(title)) setTitle(`${body.fields?.docLabel || kind.label} \u2014 ${data.project?.name || ''}`.trim());
    } catch (e) { setError(e.message); }
    setFilling(false);
  };

  const updatePage = (i, patch) => setBody((b) => ({ ...b, pages: b.pages.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));
  const setField = (k, v) => setBody((b) => ({ ...b, fields: { ...b.fields, [k]: v } }));
  const move = (d) => setBody((b) => {
    const ps = [...b.pages]; const j = sel + d;
    if (j < 0 || j >= ps.length) return b;
    [ps[sel], ps[j]] = [ps[j], ps[sel]]; setSel(j);
    return { ...b, pages: ps };
  });
  const duplicate = () => setBody((b) => {
    const ps = [...b.pages]; ps.splice(sel + 1, 0, { ...JSON.parse(JSON.stringify(ps[sel])), id: newId() }); setSel(sel + 1);
    return { ...b, pages: ps };
  });
  const remove = () => {
    if (pages.length <= 1) return;
    if (!window.confirm(`Delete the ${PAGE_TYPES[page.type]?.label.toLowerCase() || 'page'}?`)) return;
    setBody((b) => ({ ...b, pages: b.pages.filter((_, j) => j !== sel) }));
    setSel((s) => Math.max(0, s - 1));
  };
  const addPage = (type) => {
    if (!type) return;
    const at = Math.min(sel + 1, pages.length);
    setBody((b) => { const ps = [...b.pages]; ps.splice(at, 0, makePage(type)); return { ...b, pages: ps }; });
    setSel(at);
  };

  const choosePhoto = (url) => { updatePage(sel, { ph: { ...(page.ph || {}), [picker]: url } }); setPicker(null); };
  const uploadPhoto = async (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setError('Upload a JPG, PNG or WebP photo.'); return; }
    setUploading(true); setError('');
    try {
      const blob = await upload(`designer-docs/${kind.id}/photo-${safeName(file.name)}`, file, { access: 'public', handleUploadUrl: '/api/designer/document-upload', contentType: file.type });
      setPool((p) => [blob.url, ...p]);
      choosePhoto(blob.url);
    } catch (e) { setError(e.message || 'Upload failed.'); }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const [printing, setPrinting] = useState(false);
  const downloadPdf = async () => {
    setPrinting(true);
    await new Promise((r) => setTimeout(r, 60));
    const imgs = [...document.querySelectorAll('.kit-print-root img')];
    await Promise.all(imgs.map((im) => (im.complete ? null : im.decode().catch(() => null))));
    if (document.fonts?.ready) await document.fonts.ready.catch(() => null);
    const before = document.title;
    document.title = title || 'Document';
    window.print();
    document.title = before;
    setPrinting(false);
  };

  const rows = page?.rows || [];
  const sw = page?.swatches || [];
  const pageProps = (p, i) => ({ page: p, index: i, pages, fields: body.fields || {}, onPage: (patch) => updatePage(i, patch), onField: setField, onPhoto: setPicker });

  return (
    <div className="kd-root" role="dialog" aria-label={`Edit ${title}`}>
      <style>{KIT_CSS}{CSS}</style>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }} onChange={(e) => uploadPhoto(e.target.files?.[0])} />

      <div className="kd-top">
        <button type="button" className="kd-b" onClick={onClose}>{'\u2190'} {kind.label}</button>
        <input className="kd-title" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Document name" />
        <span className="kd-status" aria-live="polite">{status}</span>
        <select className="kd-select" value="" onChange={(e) => fill(e.target.value)} disabled={filling || !projects} aria-label="Fill from a project">
          <option value="">{filling ? 'Filling\u2026' : body.projectId ? 'Refill from a project' : 'Fill from a project'}</option>
          {(projects || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button type="button" className="kd-solid" onClick={downloadPdf} disabled={printing}>Download PDF</button>
      </div>

      <div className="kd-main">
        <nav className="kd-rail" aria-label="Pages">
          {pages.map((p, i) => (
            <button type="button" key={p.id} onClick={() => setSel(i)} style={{ all: 'unset', display: 'block', cursor: 'pointer', marginBottom: 14 }} aria-current={i === sel ? 'page' : undefined}>
              <div className={`kd-thumb${i === sel ? ' on' : ''}`} style={{ margin: 0 }}>
                <div className="kd-mini"><div><KitPage {...pageProps(p, i)} /></div></div>
                <div className="kd-cap"><span>{String(i + 1).padStart(2, '0')}</span><span>{p.type === 'room' || p.type === 'text' ? sectionTitle(p) : PAGE_TYPES[p.type]?.label}</span></div>
              </div>
            </button>
          ))}
          <select className="kd-add" value="" onChange={(e) => addPage(e.target.value)} aria-label="Add a page">
            <option value="">+ Add a page</option>
            {ADDABLE_TYPES.map((t) => <option key={t} value={t}>{PAGE_TYPES[t].label}</option>)}
          </select>
        </nav>

        <div className="kd-stage" ref={stageRef}>
          {error && <div className="kd-err">{error}</div>}
          {!body.projectId && (
            <div className="kd-banner">Pick a project in <b>Fill from a project</b> (top right) to bring in its name, rooms, prices and photos. Or type straight on the page.</div>
          )}
          {page && (
            <>
              <div className="kd-canvas" style={{ width: PAGE_W * scale, height: PAGE_H * scale }}>
                <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0', width: PAGE_W, height: PAGE_H }}>
                  <KitPage key={page.id} {...pageProps(page, sel)} edit />
                </div>
              </div>
              <div className="kd-tip">Click any text to change it. Click a photo to swap it.</div>
              <div className="kd-tools">
                <button type="button" className="kd-b" onClick={() => move(-1)} disabled={sel === 0}>Move up</button>
                <button type="button" className="kd-b" onClick={() => move(1)} disabled={sel >= pages.length - 1}>Move down</button>
                <button type="button" className="kd-b" onClick={duplicate}>Duplicate</button>
                {page.type === 'investment' && <>
                  <button type="button" className="kd-b" onClick={() => updatePage(sel, { rows: [...rows, { name: 'Room', detail: 'What\u2019s included', amount: 0 }] })} disabled={rows.length >= 6}>+ Row</button>
                  <button type="button" className="kd-b" onClick={() => updatePage(sel, { rows: rows.slice(0, -1) })} disabled={rows.length <= 1}>Remove last row</button>
                </>}
                {(page.type === 'mood' || page.type === 'room') && <>
                  <button type="button" className="kd-b" onClick={() => updatePage(sel, { swatches: [...sw, { color: '#D8CFC2', name: 'Material' }] })} disabled={sw.length >= (page.type === 'mood' ? 4 : 3)}>+ Swatch</button>
                  <button type="button" className="kd-b" onClick={() => updatePage(sel, { swatches: sw.slice(0, -1) })} disabled={!sw.length}>Remove swatch</button>
                </>}
                <button type="button" className="kd-b" onClick={remove} disabled={pages.length <= 1} style={{ color: '#7A6A5C' }}>Delete page</button>
              </div>
            </>
          )}
        </div>
      </div>

      {picker && (
        <div className="kd-modal" onClick={(e) => { if (e.target === e.currentTarget) setPicker(null); }}>
          <div className="kd-sheet" role="dialog" aria-label="Choose a photo">
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
              <div style={{ font: "100 26px 'Inter Tight', sans-serif", textTransform: 'uppercase', flex: 1 }}>Choose a photo</div>
              <button type="button" className="kd-b" onClick={() => fileRef.current?.click()} disabled={uploading}>{uploading ? 'Uploading\u2026' : 'Upload a photo'}</button>
              {page?.ph?.[picker] && <button type="button" className="kd-b" onClick={() => choosePhoto('')}>Remove photo</button>}
              <button type="button" className="kd-b" onClick={() => setPicker(null)}>Close</button>
            </div>
            {photoChoices.length ? (
              <div className="kd-photos">
                {photoChoices.map((u) => <button type="button" key={u} className="kd-photo" style={{ backgroundImage: `url("${u}")` }} onClick={() => choosePhoto(u)} aria-label="Use this photo" />)}
              </div>
            ) : (
              <p className="kd-tip" style={{ marginTop: 16 }}>No photos yet. Upload one, or fill from a project to use its room photos.</p>
            )}
          </div>
        </div>
      )}

      {printing && createPortal(
        <div className="kit-print-root"><style>{KIT_CSS}{CSS}</style>{pages.map((p, i) => <KitPage key={p.id} {...pageProps(p, i)} />)}</div>,
        document.body,
      )}
    </div>
  );
}
