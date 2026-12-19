import React, { useEffect, useRef, useState } from 'react';
import { upload } from '@vercel/blob/client';
import { DarkBand, Eyebrow, SectionHeading, Button, Tabs } from '../ui';
import { docKind, fileKindLabel, UPLOAD_ACCEPT, UPLOAD_TYPES, MAX_UPLOAD_BYTES } from './documentKinds.js';
import DocEditor from './kit/DocEditor.jsx';
import KitPage, { KIT_CSS } from './kit/KitPage.jsx';
import { newBody } from './kit/kitModel.js';

/*
 * Designer Hub > Proposals, Contracts, Investment guide, Welcome guide,
 * Client questionnaire, Mood board templates, Portfolio.
 * Your templates: uploaded files (PDF, Word, PowerPoint, images) and documents
 * built from the "Quiet gallery" kit, filled from a project, saved as PDF.
 * Next steps add sending to clients, and signing.
 */

const CSS = `
.dd-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 18px; }
.dd-card { background: #fff; border: 1px solid #E4DDD3; display: flex; flex-direction: column; min-width: 0; }
.dd-thumb { text-decoration: none !important; height: 170px; background: #F2EEE8; position: relative; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.dd-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.dd-sheet { text-decoration: none; width: 98px; height: 128px; background: #fff; box-shadow: 0 6px 16px rgba(27,19,13,.12); display: flex; align-items: center; justify-content: center; font-family: 'Inter Tight', sans-serif; font-size: 10px; letter-spacing: .16em; text-transform: uppercase; color: #6B5443; }
.dd-tag { position: absolute; left: 10px; top: 10px; font-family: 'Inter Tight', sans-serif; font-size: 9px; letter-spacing: .16em; text-transform: uppercase; padding: 4px 7px; background: #fff; border: 1px solid #DCD3C7; color: #6B5443; }
.dd-meta { padding: 14px 14px 12px; flex: 1; display: flex; flex-direction: column; gap: 4px; }
.dd-name { font-family: 'Inter Tight', sans-serif; font-size: 15px; font-weight: 400; color: #1B130D; overflow-wrap: anywhere; }
.dd-sub { font-family: 'Inter Tight', sans-serif; font-size: 12px; font-weight: 300; color: #7A6A5C; }
.dd-actions { display: flex; gap: 16px; padding: 10px 14px 14px; border-top: 1px solid #EFE9E1; }
:is(#portal-root, .dd-root) .dd-actions .dd-act.dd-act { all: unset; cursor: pointer; font-family: 'Inter Tight', sans-serif; font-size: 10.5px; letter-spacing: .14em; text-transform: uppercase; color: #1B130D; border-bottom: 1px solid currentColor; padding-bottom: 2px; }
:is(#portal-root, .dd-root) .dd-actions .dd-act.dd-act.dd-del { color: #7A6A5C; margin-left: auto; }
.dd-new { border: 1px dashed #CDBFAE; background: transparent; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 260px; color: #6B5443; font-family: 'Inter Tight', sans-serif; font-size: 11px; letter-spacing: .16em; text-transform: uppercase; cursor: pointer; text-align: center; padding: 20px; }
.dd-new:hover, .dd-new.dd-drag { border-color: #1B130D; color: #1B130D; background: #FAF8F4; }
.dd-new small { text-transform: none; letter-spacing: 0; font-size: 12px; font-weight: 300; color: #7A6A5C; }
.dd-rename { width: 100%; font-family: 'Inter Tight', sans-serif; font-size: 15px; border: none; border-bottom: 1px solid #1B130D; padding: 2px 0; background: transparent; outline: none; }
.dd-msg { font-family: 'Inter Tight', sans-serif; font-size: 13px; padding: 12px 14px; margin-bottom: 18px; }
.dd-cover { width: 720px; height: 405px; transform: scale(.36); transform-origin: 50% 50%; position: absolute; left: 50%; top: 50%; margin: -202.5px 0 0 -360px; pointer-events: none; box-shadow: 0 18px 40px rgba(27,19,13,.25); }
.dd-new.dd-kit { border-style: solid; border-color: #1B130D; background: #1B130D; color: #FAF8F4; }
.dd-new.dd-kit:hover { background: #3A2A1E; color: #FAF8F4; }
.dd-new.dd-kit small { color: rgba(250,248,244,.7); }
.dd-soon { font-family: 'Inter Tight', sans-serif; font-size: 13px; font-weight: 300; color: #5E544C; line-height: 1.6; background: #fff; border: 1px solid #E4DDD3; padding: 22px 24px; max-width: 70ch; }
`;

const fmtSize = (b) => (!b ? '' : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const safeName = (n) => String(n || 'file').normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').slice(-80);

export default function DesignerDocs({ kind: kindId, setActiveDashboardTab }) {
  const kind = docKind(kindId);
  const [docs, setDocs] = useState([]);
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // { name, pct }
  const [renaming, setRenaming] = useState(null);
  const [drag, setDrag] = useState(false);
  const [tab, setTab] = useState('templates');
  const fileRef = useRef(null);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setState('loading');
    try {
      const res = await fetch(`/api/designer/documents?kind=${encodeURIComponent(kindId)}`, { credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Couldn\u2019t load your documents.');
      setDocs(data.documents || []);
      setState('ready');
    } catch (e) {
      setError(e.message);
      setState('error');
    }
  };
  useEffect(() => { setTab('templates'); setError(''); load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [kindId]);

  const uploadFiles = async (files) => {
    setError('');
    for (const file of Array.from(files || [])) {
      const okType = UPLOAD_TYPES[file.type] || /\.(pdf|docx?|pptx|jpe?g|png|webp)$/i.test(file.name);
      if (!okType) { setError(`${file.name}: upload a PDF, Word, PowerPoint or image file.`); continue; }
      if (file.size > MAX_UPLOAD_BYTES) { setError(`${file.name} is larger than 40 MB.`); continue; }
      try {
        setBusy({ name: file.name, pct: 0 });
        const blob = await upload(`designer-docs/${kindId}/${safeName(file.name)}`, file, {
          access: 'public',
          handleUploadUrl: '/api/designer/document-upload',
          contentType: file.type || undefined,
          multipart: file.size > 8 * 1024 * 1024,
          onUploadProgress: (p) => setBusy({ name: file.name, pct: Math.round(p.percentage || 0) })
        });
        const res = await fetch('/api/designer/documents', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: kindId, title: file.name.replace(/\.[a-z0-9]+$/i, ''), file_url: blob.url, file_name: file.name, content_type: file.type, file_size: file.size })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Couldn\u2019t save the file.');
        setDocs((d) => [data.document, ...d]);
      } catch (e) {
        setError(`${file.name}: ${e.message || 'upload failed'}`);
      }
    }
    setBusy(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const rename = async (doc, title) => {
    setRenaming(null);
    if (!title.trim() || title.trim() === doc.title) return;
    const res = await fetch('/api/designer/documents', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: doc.id, title }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setDocs((d) => d.map((x) => (x.id === doc.id ? data.document : x)));
    else setError(data.error || 'Couldn\u2019t rename it.');
  };

  const remove = async (doc) => {
    if (typeof window !== 'undefined' && !window.confirm(`Delete \u201c${doc.title}\u201d? ${doc.source === 'built' ? 'It' : 'The file'} is removed for good.`)) return;
    const res = await fetch(`/api/designer/documents?id=${encodeURIComponent(doc.id)}`, { method: 'DELETE', credentials: 'same-origin' });
    if (res.ok) setDocs((d) => d.filter((x) => x.id !== doc.id));
    else setError((await res.json().catch(() => ({}))).error || 'Couldn\u2019t delete it.');
  };

  const createBuilt = async () => {
    setError(''); setCreating(true);
    try {
      const body = newBody(kindId);
      const res = await fetch('/api/designer/documents', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: kindId, source: 'built', title: `New ${body.fields.docLabel.toLowerCase()}`, body })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Couldn\u2019t start a new document.');
      setDocs((d) => [data.document, ...d]);
      setEditing(data.document);
    } catch (e) { setError(e.message); }
    setCreating(false);
  };
  const duplicateBuilt = async (doc) => {
    const res = await fetch('/api/designer/documents', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: kindId, source: 'built', title: `${doc.title} (copy)`, body: doc.body })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setDocs((d) => [data.document, ...d]);
    else setError(data.error || 'Couldn\u2019t copy it.');
  };
  const onSaved = (saved) => { if (saved) setDocs((d) => d.map((x) => (x.id === saved.id ? saved : x))); };

  if (!kind) return null;
  const pick = () => fileRef.current?.click();
  if (editing) {
    return (
      <div className="dd-root">
        <DocEditor doc={editing} kind={kind} onSaved={onSaved} onClose={() => { setEditing(null); load(); }} />
      </div>
    );
  }

  return (
    <div className="dd-root">
      <style>{KIT_CSS}{CSS}</style>
      <input ref={fileRef} type="file" accept={UPLOAD_ACCEPT} multiple style={{ display: 'none' }} onChange={(e) => uploadFiles(e.target.files)} />

      <DarkBand maxWidth="1200px" paddingTop="64px" paddingBottom="0px" style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
        <Eyebrow onDark>DESIGNER HUB · {kind.label.toUpperCase()}</Eyebrow>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '24px', marginBottom: '32px' }}>
          <SectionHeading level="h1" onDark>
            {kind.title}{' '}
            <em style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic', fontWeight: 400, color: 'var(--on-dark)' }}>{kind.accent}</em>
          </SectionHeading>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <Button variant="cream-on-dark" onClick={createBuilt} disabled={creating}>{creating ? 'Starting\u2026' : '+ Build from the kit'}</Button>
            <Button variant="outline-on-dark" onClick={pick} disabled={Boolean(busy)}>{busy ? `Uploading ${busy.pct}%` : '+ Upload a file'}</Button>
          </div>
        </div>
        <Tabs
          tabs={[{ id: 'templates', label: `Your templates${docs.length ? ` · ${docs.length}` : ''}` }, { id: 'sent', label: 'Sent to clients' }]}
          activeTab={tab}
          onChange={setTab}
          variant="on-dark"
        />
      </DarkBand>

      <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '36px 32px 80px' }}>
        {error && <div className="dd-msg" style={{ background: '#F6ECEA', border: '1px solid #D9B9B4', color: '#3A1418' }}>{error}</div>}

        {tab === 'templates' && (
          <>
            <p className="dd-sub" style={{ fontSize: '13px', margin: '0 0 20px', maxWidth: '70ch' }}>
              {kind.blurb} Build one from your document kit and fill it from a project, or upload what you already have (PDF, Word, PowerPoint or images, up to 40 MB).
            </p>
            {state === 'loading' && <p className="dd-sub">Loading&hellip;</p>}
            {state !== 'loading' && (
              <div className="dd-grid">
                <div
                  role="button"
                  tabIndex={0}
                  className="dd-new dd-kit"
                  onClick={createBuilt}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); createBuilt(); } }}
                >
                  {creating ? 'Starting\u2026' : <>+ Build from the kit<small>Your layout, filled from a project</small></>}
                </div>
                <div
                  role="button"
                  tabIndex={0}
                  className={`dd-new${drag ? ' dd-drag' : ''}`}
                  onClick={pick}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}
                  onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => { e.preventDefault(); setDrag(false); uploadFiles(e.dataTransfer.files); }}
                >
                  {busy ? <>Uploading {busy.pct}%<small>{busy.name}</small></> : <>+ Upload a file<small>or drop it here</small></>}
                </div>
                {docs.map((doc) => {
                  if (doc.source === 'built' && doc.body?.pages?.length) {
                    const cover = doc.body.pages[0];
                    return (
                      <div className="dd-card" key={doc.id}>
                        <button type="button" className="dd-thumb" onClick={() => setEditing(doc)} aria-label={`Edit ${doc.title}`} style={{ all: 'unset', cursor: 'pointer', display: 'block', height: '170px', background: '#E9E2D8', position: 'relative', overflow: 'hidden' }}>
                          <div className="dd-cover"><KitPage page={cover} index={0} pages={doc.body.pages} fields={doc.body.fields || {}} /></div>
                          <span className="dd-tag">Built · {doc.body.pages.length} pages</span>
                        </button>
                        <div className="dd-meta">
                          {renaming === doc.id ? (
                            <input className="dd-rename" defaultValue={doc.title} autoFocus onBlur={(e) => rename(doc, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null); }} />
                          ) : <div className="dd-name">{doc.title}</div>}
                          <div className="dd-sub">{['Edited', fmtDate(doc.updated_at)].join(' ')}</div>
                        </div>
                        <div className="dd-actions">
                          <button type="button" className="dd-act" onClick={() => setEditing(doc)}>Edit</button>
                          <button type="button" className="dd-act" onClick={() => duplicateBuilt(doc)}>Copy</button>
                          <button type="button" className="dd-act" onClick={() => setRenaming(doc.id)}>Rename</button>
                          <button type="button" className="dd-act dd-del" onClick={() => remove(doc)}>Delete</button>
                        </div>
                      </div>
                    );
                  }
                  const label = fileKindLabel(doc.content_type, doc.file_name);
                  const isImg = label === 'Image';
                  return (
                    <div className="dd-card" key={doc.id}>
                      <a className="dd-thumb" href={doc.file_url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${doc.title}`}>
                        {isImg ? <img src={doc.file_url} alt="" loading="lazy" /> : <div className="dd-sheet">{label}</div>}
                        <span className="dd-tag">Uploaded</span>
                      </a>
                      <div className="dd-meta">
                        {renaming === doc.id ? (
                          <input
                            className="dd-rename"
                            defaultValue={doc.title}
                            autoFocus
                            onBlur={(e) => rename(doc, e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null); }}
                          />
                        ) : <div className="dd-name">{doc.title}</div>}
                        <div className="dd-sub">{[label, fmtSize(doc.file_size), fmtDate(doc.created_at)].filter(Boolean).join(' \u00b7 ')}</div>
                      </div>
                      <div className="dd-actions">
                        <a className="dd-act" href={doc.file_url} target="_blank" rel="noopener noreferrer">Open</a>
                        <button type="button" className="dd-act" onClick={() => setRenaming(doc.id)}>Rename</button>
                        <button type="button" className="dd-act dd-del" onClick={() => remove(doc)}>Delete</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'sent' && (
          <div className="dd-soon">
            Nothing sent yet. Once sending is on, every {kind.label.toLowerCase()} you send to a client shows here with its status: Sent, Viewed, Accepted or Signed.
            {setActiveDashboardTab && (
              <div style={{ marginTop: '14px' }}>
                <button type="button" onClick={() => setActiveDashboardTab('designer')} style={{ all: 'unset', cursor: 'pointer', fontSize: '10.5px', letterSpacing: '.16em', textTransform: 'uppercase', borderBottom: '1px solid #1B130D', paddingBottom: '2px', color: '#1B130D' }}>Back to projects</button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
