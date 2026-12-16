import React, { useCallback, useEffect, useState } from 'react';

// "Share" panel for a saved property: creates a private phone link (/p/<token>),
// lists earlier links with views, and lets you turn a link off.

const C = { espresso: '#1B130D', burgundy: '#3A1418', line: '#F1EAE5', field: '#FBF8F6', border: '#EFE6E1', muted: '#8C7F76', red: '#8A2B2B' };
const SANS = "var(--font-body, 'Inter', sans-serif)";
const DISPLAY = "var(--font-display, 'Inter Tight', sans-serif)";
const LABEL = { fontFamily: SANS, fontSize: '10px', fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: C.muted };
const SENDER_KEY = 'intent_share_sender';

const SECTION_OPTIONS = [
  { key: 'photos', label: 'Photos' },
  { key: 'numbers', label: 'Price, value and key numbers' },
  { key: 'deal', label: 'Deal result, cash needed and monthly payment' },
  { key: 'report', label: 'Full deal report (scroll down on the phone)' },
  { key: 'tools', label: 'Open the tools: Value & comps, Appraisal, Site & zoning, Due diligence, Max offer, Deal, Deal breakdown' },
  { key: 'financing', label: 'My financing and cash on hand' }
];
const COMING_SOON = [];

function Toggle({ on, onChange, disabled = false, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      style={{ width: '36px', height: '21px', borderRadius: '999px', border: 'none', position: 'relative', flexShrink: 0, cursor: disabled ? 'default' : 'pointer', backgroundColor: on ? C.espresso : '#E4DDD3', opacity: disabled ? 0.5 : 1, transition: 'background-color 0.15s ease' }}
    >
      <span style={{ position: 'absolute', top: '2px', left: on ? '17px' : '2px', width: '17px', height: '17px', borderRadius: '50%', backgroundColor: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,0.2)', transition: 'left 0.15s ease' }} />
    </button>
  );
}

function Field({ label, children }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '9px 12px', borderRadius: '12px', backgroundColor: C.field, border: `1px solid ${C.border}`, flex: 1, minWidth: 0 }}>
      <span style={{ fontFamily: SANS, fontSize: '10.5px', color: C.muted }}>{label}</span>
      {children}
    </label>
  );
}

const inputStyle = { border: 'none', background: 'transparent', padding: 0, fontFamily: SANS, fontSize: '13.5px', color: C.espresso, outline: 'none', width: '100%' };

function timeAgo(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function ShareSheet({ property, headline, onClose, showToast }) {
  const savedSender = (() => {
    try { return JSON.parse(localStorage.getItem(SENDER_KEY) || '{}'); } catch (_) { return {}; }
  })();
  const [recipient, setRecipient] = useState('');
  const [fromName, setFromName] = useState(savedSender.from_name || '');
  const [fromPhone, setFromPhone] = useState(savedSender.from_phone || '');
  const [fromEmail, setFromEmail] = useState(savedSender.from_email || '');
  const [note, setNote] = useState('');
  const [expires, setExpires] = useState('14');
  const [sections, setSections] = useState({ photos: true, numbers: true, deal: true, report: true, tools: true, financing: false });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  const [created, setCreated] = useState(null);
  const [links, setLinks] = useState([]);
  const [schemaNeedsUpdate, setSchemaNeedsUpdate] = useState(false);

  const loadLinks = useCallback(async () => {
    try {
      const res = await fetch(`/api/investor/shares?property_id=${encodeURIComponent(property.id)}`);
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setLinks(json.items || []);
        setSchemaNeedsUpdate(Boolean(json.schemaNeedsUpdate));
      }
    } catch (_) {
      // non-fatal
    }
  }, [property.id]);

  useEffect(() => { loadLinks(); }, [loadLinks]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const create = async () => {
    setCreating(true);
    setError(null);
    try {
      try { localStorage.setItem(SENDER_KEY, JSON.stringify({ from_name: fromName, from_phone: fromPhone, from_email: fromEmail })); } catch (_) { /* ignore */ }
      const res = await fetch('/api/investor/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          property_id: property.id,
          recipient_name: recipient,
          from_name: fromName,
          from_phone: fromPhone,
          from_email: fromEmail,
          note,
          expires_days: expires === 'never' ? null : Number(expires),
          sections: { ...sections, underwrite: sections.tools, editable: sections.tools, comps: sections.tools || sections.report, due_diligence: sections.tools || sections.report },
          headline
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not create the link.');
      setCreated(json.share);
      setLinks((list) => [json.share, ...list]);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      if (showToast) showToast('Link copied');
    } catch (_) {
      setError('Copy did not work here. Select the link and copy it by hand.');
    }
  };

  const turnOff = async (link) => {
    try {
      const res = await fetch('/api/investor/shares', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: link.id, revoke: true })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not turn the link off.');
      setLinks((list) => list.map((l) => (l.id === link.id ? json.share : l)));
      if (created?.id === link.id) setCreated(json.share);
    } catch (err) {
      setError(err.message);
    }
  };

  const smsHref = (url) => `sms:?&body=${encodeURIComponent(`${property.address || 'A property'}: ${url}`)}`;
  const isLive = (l) => !l.revoked_at && (!l.expires_at || new Date(l.expires_at).getTime() > Date.now());

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share property"
      onClick={onClose}
      className="motion-backdrop"
      style={{ position: 'fixed', inset: 0, zIndex: 200, backgroundColor: 'rgba(27, 19, 13, 0.35)', display: 'flex', justifyContent: 'flex-end' }}
    >
      <div
        className="motion-panel-right"
        onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(440px, 100vw)', height: '100%', overflowY: 'auto', backgroundColor: '#FFFFFF', boxShadow: '-12px 0 40px rgba(27,19,13,0.12)', padding: '26px 24px 32px', boxSizing: 'border-box', fontFamily: SANS, color: C.espresso, display: 'flex', flexDirection: 'column', gap: '18px' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
          <div>
            <div style={LABEL}>Share property</div>
            <div style={{ fontFamily: DISPLAY, fontWeight: 300, fontSize: '26px', lineHeight: 1.15, marginTop: '6px', letterSpacing: '-0.02em' }}>{property.address}</div>
            <div style={{ fontSize: '12px', color: '#7A6E64', marginTop: '4px' }}>A private link that opens on any phone. No login needed.</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ border: 'none', background: 'transparent', fontSize: '18px', color: C.muted, cursor: 'pointer' }}>×</button>
        </div>

        {schemaNeedsUpdate && (
          <div style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: '#F7E3E1', color: C.red, fontSize: '12.5px' }}>
            The share-links table isn't set up yet. Run <code>migrations/add_property_shares.sql</code> in Supabase.
          </div>
        )}

        {created ? (
          <div style={{ padding: '16px', borderRadius: '16px', backgroundColor: '#F4EEEA', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={LABEL}>Your link is ready</div>
            <input readOnly value={created.url} onFocus={(e) => e.target.select()} style={{ ...inputStyle, padding: '10px 12px', borderRadius: '10px', backgroundColor: '#fff', border: `1px solid ${C.border}`, boxSizing: 'border-box' }} />
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => copy(created.url)} style={{ padding: '9px 16px', borderRadius: '999px', border: 'none', backgroundColor: C.espresso, color: '#FAF8F4', fontFamily: SANS, fontSize: '12.5px', cursor: 'pointer' }}>Copy link</button>
              <a href={smsHref(created.url)} style={{ padding: '9px 16px', borderRadius: '999px', border: `1px solid #E4DDD3`, backgroundColor: '#fff', color: C.espresso, fontFamily: SANS, fontSize: '12.5px', textDecoration: 'none' }}>Text it</a>
              <a href={created.url} target="_blank" rel="noreferrer" style={{ padding: '9px 16px', borderRadius: '999px', border: `1px solid #E4DDD3`, backgroundColor: '#fff', color: C.espresso, fontFamily: SANS, fontSize: '12.5px', textDecoration: 'none' }}>Preview ↗</a>
            </div>
            <button type="button" onClick={() => { setCreated(null); setRecipient(''); setNote(''); }} style={{ alignSelf: 'flex-start', border: 'none', background: 'transparent', padding: 0, color: C.burgundy, fontFamily: SANS, fontSize: '12px', cursor: 'pointer' }}>Make another link →</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <Field label="For (only you see this)"><input value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Jonathan R. · investor" style={inputStyle} /></Field>
              <div style={{ display: 'flex', gap: '8px' }}>
                <Field label="Link expires">
                  <select value={expires} onChange={(e) => setExpires(e.target.value)} style={inputStyle}>
                    <option value="7">In 7 days</option>
                    <option value="14">In 14 days</option>
                    <option value="30">In 30 days</option>
                    <option value="never">Never</option>
                  </select>
                </Field>
                <Field label="From (your name)"><input value={fromName} onChange={(e) => setFromName(e.target.value)} placeholder="Your name" style={inputStyle} /></Field>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <Field label="Phone for Text / Call"><input value={fromPhone} onChange={(e) => setFromPhone(e.target.value)} placeholder="(954) 555-0100" inputMode="tel" style={inputStyle} /></Field>
                <Field label="Email (optional)"><input value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} placeholder="you@email.com" inputMode="email" style={inputStyle} /></Field>
              </div>
              <Field label="Note they'll see (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Priced under value. Take a look at the numbers." style={{ ...inputStyle, resize: 'vertical' }} /></Field>
            </div>

            <div>
              <div style={LABEL}>What they can see</div>
              <div style={{ marginTop: '4px' }}>
                {SECTION_OPTIONS.map((o) => (
                  <div key={o.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '11px 0', borderTop: `1px solid ${C.line}`, fontSize: '13px' }}>
                    {o.label}
                    <Toggle label={o.label} on={Boolean(sections[o.key])} onChange={(v) => setSections((s) => ({ ...s, [o.key]: v }))} />
                  </div>
                ))}
                {COMING_SOON.map((o) => (
                  <div key={o.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '11px 0', borderTop: `1px solid ${C.line}`, fontSize: '13px', color: C.muted }}>
                    <span>{o.label} <span style={{ fontSize: '10.5px', padding: '2px 7px', borderRadius: '999px', backgroundColor: '#F4EEEA', marginLeft: '4px' }}>next step</span></span>
                    <Toggle label={o.label} on={false} onChange={() => {}} disabled />
                  </div>
                ))}
                <div style={{ fontSize: '11.5px', color: C.muted, padding: '10px 0 0', borderTop: `1px solid ${C.line}`, lineHeight: 1.5 }}>
                  They can change numbers in the tools to try scenarios, but nothing they change is saved to your account. Never shared: private notes, listing link, and your cash and buying profile (unless you turn it on). The photos and top numbers are frozen as of today; the report and tools always show your latest saved work.
                </div>
              </div>
            </div>

            {error && <div style={{ fontSize: '12.5px', color: C.red }}>{error}</div>}

            <button type="button" onClick={create} disabled={creating} style={{ padding: '13px 18px', borderRadius: '999px', border: 'none', backgroundColor: C.burgundy, color: '#FAF8F4', fontFamily: SANS, fontSize: '12px', fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', cursor: creating ? 'default' : 'pointer', opacity: creating ? 0.7 : 1 }}>
              {creating ? 'Creating…' : 'Create link →'}
            </button>
          </>
        )}

        {links.length > 0 && (
          <div>
            <div style={LABEL}>Links for this property</div>
            {links.map((l) => (
              <div key={l.id} style={{ padding: '12px 0', borderTop: `1px solid ${C.line}`, display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 500 }}>{l.recipient_name || 'Unnamed link'}</div>
                  <div style={{ fontSize: '11.5px', color: C.muted, marginTop: '2px' }}>
                    {l.view_count ? `Opened ${l.view_count} ${l.view_count === 1 ? 'time' : 'times'} · last ${timeAgo(l.last_viewed_at)}` : 'Not opened yet'}
                  </div>
                  <div style={{ fontSize: '11px', color: isLive(l) ? '#3F6B4E' : C.red, marginTop: '2px' }}>
                    {l.revoked_at ? 'Turned off' : (l.expires_at && new Date(l.expires_at).getTime() <= Date.now()) ? 'Expired' : l.expires_at ? `Live until ${new Date(l.expires_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : 'Live · no expiry'}
                  </div>
                </div>
                {isLive(l) && (
                  <div style={{ display: 'flex', gap: '10px', flexShrink: 0 }}>
                    <button type="button" onClick={() => copy(l.url)} style={{ border: 'none', background: 'transparent', padding: 0, color: C.espresso, fontFamily: SANS, fontSize: '12px', cursor: 'pointer' }}>Copy</button>
                    <button type="button" onClick={() => turnOff(l)} style={{ border: 'none', background: 'transparent', padding: 0, color: C.red, fontFamily: SANS, fontSize: '12px', cursor: 'pointer' }}>Turn off</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
