import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { installPartnerFetch } from '../utils/partnerFetch.js';
import '../styles/portal-quiet.css';
import { PortalThemeProvider, usePortalTheme } from '../context/PortalThemeContext.jsx';

const DealReportPage = lazy(() => import('./investor/DealReportPage.jsx'));
const InvestorStudio = lazy(() => import('../components/investor/InvestorStudio.jsx'));

const TOOLS = [
  { tab: 'comps', title: 'Value & comps', sub: 'Sold homes nearby and the value range' },
  { tab: 'appraisal', title: 'Appraisal', sub: 'Adjust comps line by line' },
  { tab: 'site', title: 'Site & zoning', sub: 'Zoning, flood, lot and location' },
  { tab: 'due_diligence', title: 'Due diligence', sub: 'Risk score and red flags' },
  { tab: 'max_offer', title: 'Max offer', sub: 'The most to pay and still hit the target' },
  { tab: 'deal', title: 'Deal', sub: 'Rental · Flip · BRRRR · Live-in: try your own numbers' },
  { tab: 'breakdown', title: 'Deal breakdown', sub: 'Every cost, financing and timeline' }
];

function readToolFromUrl() {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('tool') ? (params.get('investor_tab') || 'deal') : null;
}

function ThemedArea({ children }) {
  const { cssVariables } = usePortalTheme();
  return (
    <div id="portal-root" data-look="clean" style={{ ...cssVariables, backgroundColor: 'var(--cream)', color: 'var(--text-2)', fontFamily: 'var(--font-body)', minHeight: '100vh' }}>
      {children}
    </div>
  );
}

function Loading({ label }) {
  return <div style={{ padding: '40px 16px', textAlign: 'center', fontFamily: "'Inter', sans-serif", fontSize: '13px', color: '#8C7F76' }}>{label}</div>;
}

// Public, mobile-first page for a shared property: /p/<token>. No login.
// Shows only what the owner switched on for this link.

const C = {
  espresso: '#1B130D',
  burgundy: '#3A1418',
  cream: '#F7F2EE',
  line: '#EFE6E1',
  muted: '#8C7F76',
  text2: '#4A413A',
  green: '#3F6B4E',
  red: '#8A2B2B'
};
const SERIF = "'Instrument Serif', Georgia, serif";
const DISPLAY = "'Inter Tight', system-ui, sans-serif";
const SANS = "'Inter', system-ui, -apple-system, sans-serif";
const LABEL = { fontFamily: SANS, fontSize: '9.5px', fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: C.muted };
const CARD = {
  backgroundColor: 'rgba(255,255,255,0.85)',
  border: '1px solid rgba(255,255,255,0.95)',
  borderRadius: '18px',
  boxShadow: '0 1px 2px rgba(27,19,13,0.04), 0 10px 26px rgba(58,20,24,0.06)'
};

function useBrandFonts() {
  useEffect(() => {
    const id = 'shared-property-fonts';
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@300;400;500&family=Inter:wght@400;500;600&family=Instrument+Serif&display=swap';
    document.head.appendChild(link);
  }, []);
}

function money(v, { short = false } = {}) {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  if (short) {
    const a = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
    if (a >= 1e3) return `${sign}$${Math.round(a / 1e3)}K`;
  }
  return `${n < 0 ? '-' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
}

function factsLine(p) {
  const bits = [];
  if (p.city) bits.push(`${p.city}${p.state ? `, ${p.state}` : ''}`);
  if (p.beds != null) bits.push(`${Number(p.beds)} bd`);
  if (p.baths != null) bits.push(`${Number(p.baths)} ba`);
  if (p.sqft) bits.push(`${Number(p.sqft).toLocaleString('en-US')} sf`);
  if (p.year_built) bits.push(`built ${p.year_built}`);
  return bits.join(' · ');
}

function chips(p) {
  const out = [];
  if (p.lot_sqft) out.push(`${Number(p.lot_sqft).toLocaleString('en-US')} sf lot`);
  if (p.pool) out.push('Pool');
  if (p.boat_dock) out.push(p.boat_dock_sqft ? `Boat dock (${p.boat_dock_sqft} sf)` : 'Boat dock');
  if (p.waterfront) out.push('Waterfront');
  if (p.garage) out.push('Garage');
  if (p.construction_type) out.push(String(p.construction_type));
  if (p.has_hoa) out.push(p.hoa_name ? `HOA: ${p.hoa_name}` : 'HOA');
  if (p.county) out.push(`${p.county} County`);
  return out;
}

function Message({ title, body }) {
  return (
    <div style={{ minHeight: '100vh', backgroundColor: C.cream, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px', boxSizing: 'border-box', fontFamily: SANS, color: C.espresso }}>
      <div style={{ ...CARD, padding: '28px 26px', maxWidth: '380px', textAlign: 'center' }}>
        <div style={{ fontFamily: SERIF, fontSize: '22px' }}>Intent Digital</div>
        <h1 style={{ fontFamily: DISPLAY, fontWeight: 300, fontSize: '26px', margin: '16px 0 8px', letterSpacing: '-0.02em' }}>{title}</h1>
        <p style={{ margin: 0, fontSize: '14px', color: C.text2, lineHeight: 1.55 }}>{body}</p>
      </div>
    </div>
  );
}

export default function SharedPropertyPage({ token }) {
  useBrandFonts();
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const [photoIndex, setPhotoIndex] = useState(0);
  const [tool, setTool] = useState(readToolFromUrl);

  useEffect(() => {
    const onPop = () => setTool(readToolFromUrl());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openTool = (tab) => {
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('tool', '1');
    url.searchParams.set('investor_tab', tab);
    window.history.pushState({}, '', url.toString());
    setTool(tab);
    window.scrollTo({ top: 0 });
  };
  const backToReport = () => {
    const url = new URL(window.location.href);
    url.search = '';
    window.history.pushState({}, '', url.toString());
    setTool(null);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/share?token=${encodeURIComponent(token || '')}`);
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setState({ loading: false, error: { status: res.status, message: json.error }, data: null });
          return;
        }
        if (json.property_id) installPartnerFetch(token);
        setState({ loading: false, error: null, data: json });
      } catch (_) {
        if (!cancelled) setState({ loading: false, error: { status: 0, message: 'Check your connection and try again.' }, data: null });
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    const prev = document.title;
    const addr = state.data?.property?.address;
    document.title = addr ? `${addr} · shared property` : 'Shared property';
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.appendChild(robots);
    }
    robots.content = 'noindex, nofollow';
    return () => { document.title = prev; };
  }, [state.data]);

  const d = state.data;
  const p = d?.property || {};
  const h = d?.headline || {};
  const s = d?.sections || {};
  const photos = d?.photos || [];
  const firstName = (d?.from_name || '').split(' ')[0] || 'Someone';

  const kpis = useMemo(() => {
    if (!d) return [];
    const list = [];
    if (s.numbers) {
      if (h.refPrice != null) list.push({ label: h.refLabel || 'List price', value: money(h.refPrice, { short: true }) });
      if (h.estValue != null) {
        list.push({
          label: 'Est. value',
          value: money(h.estValue, { short: true }),
          sub: h.estVsRefPct != null ? `${h.estVsRefPct >= 0 ? '+' : ''}${h.estVsRefPct}% vs ${String(h.refLabel || 'ask').toLowerCase().replace('list price', 'ask')}` : (h.estRangeText || null),
          subColor: h.estVsRefPct != null ? (h.estVsRefPct >= 0 ? C.green : C.red) : C.muted
        });
      }
    }
    if (s.deal) {
      if (h.cashNeeded != null) list.push({ label: 'Cash needed', value: money(h.cashNeeded, { short: true }) });
      if (h.monthlyPayment != null) list.push({ label: 'Monthly payment', value: `${money(h.monthlyPayment)}/mo`, sub: 'Full PITI + HOA' });
    }
    return list;
  }, [d, s, h]);

  if (state.loading) return <Message title="Opening…" body="Loading the property." />;
  if (state.error) {
    return (
      <Message
        title={state.error.status === 410 ? 'This link is closed' : 'Link not found'}
        body={state.error.message || 'Ask the person who shared it for a new link.'}
      />
    );
  }

  const canUseTools = Boolean(d.property_id && s.tools !== false);
  const showReport = Boolean(d.property_id && s.report !== false);

  if (tool && canUseTools) {
    return (
      <PortalThemeProvider>
        <ThemedArea>
          <div style={{ position: 'sticky', top: 0, zIndex: 60, display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', backgroundColor: 'rgba(247,242,238,0.94)', borderBottom: '1px solid #EFE6E1', fontFamily: SANS }}>
            <button type="button" onClick={backToReport} style={{ border: 'none', background: 'transparent', padding: 0, fontSize: '13px', color: C.burgundy, cursor: 'pointer', fontFamily: SANS, textTransform: 'none', letterSpacing: 'normal' }}>← Report</button>
            <span style={{ fontSize: '13px', fontWeight: 500, color: C.espresso, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.address}</span>
          </div>
          <Suspense fallback={<Loading label="Opening the tools…" />}>
            <InvestorStudio
              partner={{ propertyId: d.property_id, financing: Boolean(s.financing), onBack: backToReport }}
              setActiveDashboardTab={() => {}}
              navigateTo={() => {}}
            />
          </Suspense>
        </ThemedArea>
      </PortalThemeProvider>
    );
  }

  const cover = photos[photoIndex]?.url;
  const phoneDigits = (d.from_phone || '').replace(/[^\d+]/g, '');
  const smsBody = encodeURIComponent(`Hi${d.from_name ? ` ${firstName}` : ''}, about ${p.address || 'the property'}: `);

  return (
    <div style={{ minHeight: '100vh', backgroundColor: C.cream, backgroundImage: 'radial-gradient(600px 420px at 100% 0%, rgba(241,225,227,0.9) 0%, rgba(241,225,227,0) 70%)', fontFamily: SANS, color: C.espresso, WebkitFontSmoothing: 'antialiased' }}>
      <div style={{ maxWidth: '560px', margin: '0 auto', paddingBottom: phoneDigits || d.from_email ? '150px' : '40px' }}>

        {/* HERO */}
        <div style={{ position: 'relative', height: 'min(62vh, 460px)', minHeight: '320px', backgroundColor: '#2A1E18', backgroundImage: cover ? `url("${cover}")` : 'radial-gradient(420px 300px at 35% 35%, #5B4636, #2A1E18 75%)', backgroundSize: 'cover', backgroundPosition: 'center', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(27,19,13,0.35) 0%, rgba(27,19,13,0) 30%, rgba(27,19,13,0) 50%, rgba(27,19,13,0.75) 100%)' }} />
          <div style={{ position: 'absolute', top: 'max(16px, env(safe-area-inset-top))', left: '18px', right: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#F2EEE8' }}>
            <span style={{ fontFamily: SERIF, fontSize: '19px' }}>Intent Digital</span>
            {photos.length > 1 && (
              <span style={{ padding: '4px 10px', borderRadius: '999px', backgroundColor: 'rgba(255,255,255,0.18)', fontSize: '11px' }}>{photoIndex + 1} / {photos.length} photos</span>
            )}
          </div>
          {photos.length > 1 && (
            <>
              <button type="button" aria-label="Previous photo" onClick={() => setPhotoIndex((i) => (i - 1 + photos.length) % photos.length)} style={{ position: 'absolute', left: 0, top: '20%', bottom: '30%', width: '35%', border: 'none', background: 'transparent', cursor: 'pointer' }} />
              <button type="button" aria-label="Next photo" onClick={() => setPhotoIndex((i) => (i + 1) % photos.length)} style={{ position: 'absolute', right: 0, top: '20%', bottom: '30%', width: '35%', border: 'none', background: 'transparent', cursor: 'pointer' }} />
            </>
          )}
          <div style={{ position: 'absolute', left: '14px', right: '14px', bottom: '14px', padding: '12px 16px 14px', borderRadius: '18px', backgroundColor: 'rgba(189, 211, 226, 0.94)', color: '#3A2A1E', boxShadow: '0 4px 16px rgba(27, 19, 13, 0.18)' }}>
            <div style={{ ...LABEL, color: '#5A4535' }}>{d.from_name ? `${firstName} shared a property with you` : 'A property shared with you'}</div>
            <h1 style={{ fontFamily: DISPLAY, fontWeight: 400, fontSize: 'clamp(19px, 5.4vw, 24px)', lineHeight: 1.15, margin: '5px 0 0', letterSpacing: '-0.02em', color: '#3A2A1E' }}>{p.address || 'Shared property'}</h1>
          </div>
        </div>

        <div style={{ padding: '18px 16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ fontSize: '13px', color: '#7A6E64' }}>{factsLine(p)}</div>

          {chips(p).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {chips(p).map((t) => (
                <span key={t} style={{ padding: '5px 10px', borderRadius: '999px', backgroundColor: 'rgba(255,255,255,0.85)', border: `1px solid ${C.line}`, fontSize: '11.5px', color: '#3A2E26' }}>{t}</span>
              ))}
            </div>
          )}

          {kpis.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              {kpis.map((k) => (
                <div key={k.label} style={{ ...CARD, padding: '14px' }}>
                  <div style={LABEL}>{k.label}</div>
                  <div style={{ fontFamily: DISPLAY, fontWeight: 300, fontSize: 'clamp(19px, 5.6vw, 24px)', marginTop: '6px', letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{k.value}</div>
                  {k.sub && <div style={{ fontSize: '11px', color: k.subColor || C.muted, marginTop: '2px' }}>{k.sub}</div>}
                </div>
              ))}
            </div>
          )}

          {s.deal && h.resultValue && h.resultValue !== '—' && (
            <div style={{ borderRadius: '18px', padding: '18px', backgroundColor: C.espresso, color: '#FAF8F4' }}>
              <div style={{ ...LABEL, color: '#B9AEA2' }}>{h.resultLabel || 'Result'}</div>
              <div style={{ fontFamily: DISPLAY, fontWeight: 300, fontSize: '34px', marginTop: '4px', letterSpacing: '-0.02em' }}>{h.resultValue}</div>
              {h.resultSub && <div style={{ fontSize: '12px', color: '#D9CFC6', marginTop: '2px' }}>{h.resultSub}</div>}
              {h.verdict && <p style={{ margin: '12px 0 0', fontSize: '13px', lineHeight: 1.55, color: '#E9E1D9' }}>{h.verdict}</p>}
            </div>
          )}

          {d.note && (
            <div style={{ ...CARD, padding: '16px' }}>
              <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.6, color: C.text2 }}>“{d.note}”</p>
              {d.from_name && <div style={{ fontSize: '12px', color: C.muted, marginTop: '8px' }}>— {d.from_name}</div>}
            </div>
          )}

          {photos.length > 1 && (
            <div>
              <div style={{ ...LABEL, margin: '6px 0 8px' }}>Photos</div>
              <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px', scrollSnapType: 'x mandatory' }}>
                {photos.map((ph, i) => (
                  <button
                    key={ph.url}
                    type="button"
                    onClick={() => { setPhotoIndex(i); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    aria-label={ph.caption || `Photo ${i + 1}`}
                    style={{ flex: '0 0 auto', width: '132px', height: '96px', borderRadius: '12px', border: i === photoIndex ? `2px solid ${C.burgundy}` : '2px solid transparent', padding: 0, backgroundImage: `url("${ph.url}")`, backgroundSize: 'cover', backgroundPosition: 'center', cursor: 'pointer', scrollSnapAlign: 'start' }}
                  />
                ))}
              </div>
            </div>
          )}

          {canUseTools && (
            <div style={{ marginTop: '6px' }}>
              <div style={{ ...LABEL, margin: '6px 0 8px' }}>Use the tools</div>
              <div style={{ fontSize: '12.5px', color: C.text2, margin: '0 2px 10px', lineHeight: 1.5 }}>Open any tool and move the numbers to try your own scenario. Nothing you change is saved.</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                {TOOLS.map((t) => (
                  <button
                    key={t.tab}
                    type="button"
                    onClick={() => openTool(t.tab)}
                    style={{ ...CARD, textAlign: 'left', padding: '14px', cursor: 'pointer', fontFamily: SANS, color: C.espresso, gridColumn: t.tab === 'deal' ? '1 / -1' : 'auto', backgroundColor: t.tab === 'deal' ? C.espresso : CARD.backgroundColor }}
                  >
                    <div style={{ fontSize: '14px', fontWeight: 500, color: t.tab === 'deal' ? '#FAF8F4' : C.espresso }}>{t.title} →</div>
                    <div style={{ fontSize: '11.5px', color: t.tab === 'deal' ? '#D9CFC6' : C.muted, marginTop: '4px', lineHeight: 1.4 }}>{t.sub}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <p style={{ margin: '8px 2px 0', fontSize: '11px', color: C.muted, lineHeight: 1.55 }}>
            Estimates for discussion, not an appraisal or an offer. Numbers as of {d.shared_at ? new Date(d.shared_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'the share date'}.
            {d.expires_at ? ` This link works until ${new Date(d.expires_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.` : ''}
          </p>
        </div>

        {showReport && (
          <div style={{ marginTop: '10px' }}>
            <div style={{ padding: '0 16px' }}>
              <div style={{ ...LABEL, margin: '10px 0 0' }}>The full deal report</div>
            </div>
            <PortalThemeProvider>
              <Suspense fallback={<Loading label="Loading the full report…" />}>
                <DealReportPage propertyId={d.property_id} partner={{ financing: Boolean(s.financing) }} navigateTo={() => {}} />
              </Suspense>
            </PortalThemeProvider>
          </div>
        )}
      </div>

      {/* CONTACT BAR */}
      {(phoneDigits || d.from_email) && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, padding: '10px 12px calc(12px + env(safe-area-inset-bottom))', background: 'linear-gradient(180deg, rgba(247,242,238,0) 0%, rgba(247,242,238,0.95) 30%)' }}>
          <div style={{ ...CARD, maxWidth: '536px', margin: '0 auto', padding: '12px', borderRadius: '20px', backgroundColor: '#FFFFFF' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ width: '34px', height: '34px', borderRadius: '50%', backgroundColor: '#F1E1E3', color: C.burgundy, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: SERIF, fontSize: '16px', flexShrink: 0 }}>{(d.from_name || 'I').charAt(0)}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 500 }}>Interested?</div>
                <div style={{ fontSize: '11.5px', color: C.muted }}>{d.from_name || 'Get in touch'}</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '6px', marginTop: '10px' }}>
              {phoneDigits && <a href={`sms:${phoneDigits}?&body=${smsBody}`} style={{ flex: 1, textAlign: 'center', padding: '11px 0', borderRadius: '999px', backgroundColor: C.espresso, color: '#FAF8F4', fontSize: '13px', textDecoration: 'none' }}>Text</a>}
              {phoneDigits && <a href={`tel:${phoneDigits}`} style={{ flex: 1, textAlign: 'center', padding: '11px 0', borderRadius: '999px', backgroundColor: '#F4EEEA', color: C.espresso, fontSize: '13px', textDecoration: 'none' }}>Call</a>}
              {d.from_email && <a href={`mailto:${d.from_email}?subject=${encodeURIComponent(p.address || 'Shared property')}`} style={{ flex: 1, textAlign: 'center', padding: '11px 0', borderRadius: '999px', backgroundColor: '#F4EEEA', color: C.espresso, fontSize: '13px', textDecoration: 'none' }}>Email</a>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
