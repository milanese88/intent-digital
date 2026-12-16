import React, { useState } from 'react';
import { usePortalTheme } from '../context/PortalThemeContext.jsx';
import { isCleanLook } from '../utils/themeFonts.js';

// Thin line icons for the Clean look sidebar
const ICONS = {
  overview: <path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z" />,
  'email-templates': <><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M4 7l8 6 8-6" /></>,
  blogs: <path d="M4 20l4-1 11-11-3-3L5 16z" />,
  investor: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
  designer: <><path d="M12 4a8 8 0 1 0 0 16c1.1 0 1.5-.8 1.2-1.6-.4-1 .3-2 1.4-2H17a3 3 0 0 0 3-3c0-5-3.6-9.4-8-9.4z" /><circle cx="8" cy="11" r="1" /><circle cx="12" cy="8" r="1" /><circle cx="16" cy="11" r="1" /></>,
  'learning-lab': <><path d="M5 5a2 2 0 0 1 2-2h12v16H7a2 2 0 0 0-2 2z" /><path d="M5 19V5" /></>,
  user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1.2-3.5 4-5 7-5s5.8 1.5 7 5" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>
};

function NavIcon({ id }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      {ICONS[id]}
    </svg>
  );
}

// Page-wide polish for the Clean look, scoped to the logged-in portal only.
// Headings set in the display font get the light weight; italic second lines become a quiet tone.
const CLEAN_CSS = `
#portal-root[data-look="clean"] {
  --font-mono: 'Geist Mono', ui-monospace, 'SF Mono', Menlo, monospace;
  --ink: #1B130D;
  --line: #E4DDD3;
  background-color: #F7F2EE;
  -webkit-font-smoothing: antialiased;
  font-variant-numeric: tabular-nums;
}
#portal-root[data-look="clean"] ::selection { background: #BDD3E2; color: #1B130D; }
#portal-root[data-look="clean"] :focus-visible { outline: 2px solid #3A1418; outline-offset: 2px; }
#portal-root[data-look="clean"] :is(h1, h2, h3)[style*="font-display"],
#portal-root[data-look="clean"] :is(h1, h2, h3)[style*="font-serif"],
#portal-root[data-look="clean"] :is(h1, h2, h3)[style*="font-heading"],
#portal-root[data-look="clean"] :is(h1, h2, h3)[style*="font-instrument"],
#portal-root[data-look="clean"] :is(h1, h2, h3)[style*="Instrument Serif"],
#portal-root[data-look="clean"] [style*="var(--font-instrument"] {
  font-weight: 300 !important;
  letter-spacing: -0.02em;
}
#portal-root[data-look="clean"] :is(h1, h2, h3) em {
  font-style: normal;
  color: var(--muted);
}
#portal-root[data-look="clean"] .portal-rail .portal-nav-item:hover {
  background: rgba(237, 228, 218, 0.07);
  color: #FFFFFF;
}
#portal-root[data-look="clean"] .portal-rail button { text-transform: none !important; letter-spacing: normal !important; }
#portal-root[data-look="clean"] .portal-rail .portal-nav-item:active { transform: translateY(1px); }
#portal-root[data-look="clean"] .portal-rail :focus-visible { outline-color: #BDD3E2; }
`;

function MonogramMark({ size = 34, light = true }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: `${size}px`, height: `${size}px`, flexShrink: 0,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        border: `1px solid ${light ? 'rgba(237, 228, 218, 0.55)' : 'rgba(27, 19, 13, 0.7)'}`,
        color: light ? '#FAF8F4' : '#1B130D',
        fontFamily: "'Inter Tight', sans-serif", fontWeight: 400,
        fontSize: `${Math.round(size * 0.4)}px`, letterSpacing: '0.02em'
      }}
    >FN</span>
  );
}

export default function DashboardLayout({ navigateTo, activeTab, setActiveTab, children }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { cssVariables, hasUnsavedChanges, workingTheme } = usePortalTheme();
  const clean = isCleanLook(workingTheme);

  const topTabs = [
    { id: 'overview', label: 'Dashboard' },
    { id: 'email-templates', label: 'Email templates' },
    { id: 'blogs', label: 'Blogs' },
    { id: 'investor', label: 'Investor Studio' },
    { id: 'designer', label: 'Designer Hub' },
    { id: 'learning-lab', label: 'Learning Lab' }
  ];

  const bottomTabs = [
    { id: 'user', label: 'User' },
    { id: 'settings', label: 'Settings' }
  ];

  const handleLogout = async () => {
    if (hasUnsavedChanges) {
      const confirmLeave = window.confirm('You have unsaved appearance changes. Discard and log out?');
      if (!confirmLeave) return;
    }
    await fetch('/api/logout', { method: 'POST' });
    if (navigateTo) {
      navigateTo('login');
    } else {
      window.location.href = '/login';
    }
  };

  const handleTabClick = (tabId) => {
    if (hasUnsavedChanges && activeTab === 'settings' && tabId !== 'settings') {
      const confirmLeave = window.confirm('You have unsaved appearance changes. Discard them and switch tabs?');
      if (!confirmLeave) return;
    }
    setActiveTab(tabId);
    setMobileMenuOpen(false);
  };

  const renderTab = (tab) => {
    const isSelected = activeTab === tab.id;
    if (clean) {
      return (
        <button
          key={tab.id}
          type="button"
          className="portal-nav-item"
          onClick={() => handleTabClick(tab.id)}
          aria-current={isSelected ? 'page' : undefined}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '11px',
            width: '100%',
            minHeight: '38px',
            padding: '0 11px',
            border: 'none',
            borderRadius: '4px',
            background: isSelected ? 'rgba(237, 228, 218, 0.1)' : 'transparent',
            color: isSelected ? '#FFFFFF' : 'rgba(237, 228, 218, 0.72)',
            fontFamily: "'Inter Tight', sans-serif",
            fontSize: '13.5px',
            fontWeight: isSelected ? 500 : 400,
            textAlign: 'left',
            textTransform: 'none',
            letterSpacing: 'normal',
            cursor: 'pointer',
            transition: 'background-color 0.15s ease, color 0.15s ease, transform 0.1s ease'
          }}
        >
          <NavIcon id={tab.id} />
          <span style={{ flex: 1 }}>{tab.label}</span>
          {isSelected && <span aria-hidden="true" style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#BDD3E2' }} />}
        </button>
      );
    }
    return (
      <button
        key={tab.id}
        onClick={() => handleTabClick(tab.id)}
        style={{
          background: isSelected ? 'var(--surface)' : 'transparent',
          border: 'none',
          borderLeft: isSelected ? '3px solid var(--accent)' : '3px solid transparent',
          borderRadius: '6px',
          padding: '12px 14px',
          textAlign: 'left',
          fontFamily: 'var(--font-label, var(--font-body))',
          fontSize: '12px',
          fontWeight: isSelected ? 700 : 500,
          color: 'var(--sidebar-text)',
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          width: '100%'
        }}
      >
        {tab.label}
      </button>
    );
  };

  const SidebarContent = () => (
    <div className={clean ? 'portal-rail' : undefined} style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: clean ? '#1B130D' : 'var(--sidebar-bg)' }}>
      {clean ? (
        <a
          href="#"
          onClick={(e) => { e.preventDefault(); if (navigateTo) navigateTo('home'); }}
          style={{ display: 'flex', alignItems: 'center', gap: '11px', padding: '24px 18px 22px', textDecoration: 'none', color: '#FAF8F4' }}
        >
          <MonogramMark size={34} light />
          <span>
            <span style={{ display: 'block', fontFamily: "'Inter Tight', sans-serif", fontWeight: 300, fontSize: '16px', letterSpacing: '-0.01em', lineHeight: 1.1 }}>Florencia Nuñez</span>
            <span style={{ display: 'block', marginTop: '4px', fontFamily: 'var(--font-mono)', fontSize: '10px', letterSpacing: '0.04em', color: 'rgba(237, 228, 218, 0.55)' }}>Owner portal</span>
          </span>
        </a>
      ) : (
        <div style={{ padding: '40px 24px', textAlign: 'center' }}>
          <a href="#" onClick={(e) => { e.preventDefault(); if (navigateTo) navigateTo('home'); }}>
            <img
              src="/intent-digital-logo-web.png"
              alt="Intent Digital Logo"
              style={{ width: '52px', height: '52px', marginBottom: '16px', objectFit: 'contain' }}
            />
          </a>
          <h2 style={{
            fontFamily: 'var(--font-display)',
            fontSize: '13px',
            fontWeight: 'normal',
            letterSpacing: '0.12em',
            margin: 0,
            color: 'var(--sidebar-text)',
            textTransform: 'uppercase'
          }}>
            Intent Digital
          </h2>
        </div>
      )}

      <nav style={{ padding: clean ? '0 12px' : '0 16px', display: 'flex', flexDirection: 'column', gap: clean ? '2px' : '8px' }}>
        {topTabs.map(renderTab)}
      </nav>

      <div style={{ marginTop: 'auto', padding: clean ? '0 12px' : '0 16px', display: 'flex', flexDirection: 'column', gap: clean ? '2px' : '8px' }}>
        <div style={{ height: '1px', backgroundColor: clean ? 'rgba(237, 228, 218, 0.14)' : 'var(--border)', margin: clean ? '12px 6px 10px' : '16px 8px 8px 8px' }} />
        {bottomTabs.map(renderTab)}
      </div>

      <div style={{ padding: clean ? '8px 12px 18px' : '24px 16px' }}>
        <button
          onClick={handleLogout}
          style={{
            background: 'none',
            border: 'none',
            fontFamily: 'var(--font-body)',
            fontSize: '12px',
            color: clean ? 'rgba(237, 228, 218, 0.55)' : 'var(--muted)',
            cursor: 'pointer',
            padding: '12px 14px',
            width: '100%',
            textAlign: 'left'
          }}
        >
          Log out &rarr;
        </button>
      </div>
    </div>
  );

  return (
    <div
      id="portal-root"
      data-look={clean ? 'clean' : 'classic'}
      style={{
        display: 'flex',
        minHeight: '100vh',
        backgroundColor: 'var(--cream)',
        color: 'var(--text-2)',
        fontFamily: 'var(--font-body)',
        fontSize: 'var(--text-body)',
        ...cssVariables
      }}
    >
      {clean && <style>{CLEAN_CSS}</style>}

      {/* DESKTOP SIDEBAR */}
      {clean ? (
        <aside className="dashboard-sidebar desktop-only" style={{
          width: '228px',
          flexShrink: 0,
          position: 'sticky',
          top: 0,
          height: '100vh',
          overflowY: 'auto',
          backgroundColor: '#1B130D'
        }}>
          <SidebarContent />
        </aside>
      ) : (
        <aside className="dashboard-sidebar desktop-only" style={{
          width: '280px',
          backgroundColor: 'var(--sidebar-bg)',
          borderRight: '1px solid var(--border)',
          position: 'sticky',
          top: 0,
          height: '100vh',
          overflowY: 'auto'
        }}>
          <SidebarContent />
        </aside>
      )}

      {/* MOBILE HEADER & DRAWER */}
      <div className="mobile-only" style={{ width: '100%' }}>
      </div>

      {/* MAIN CONTENT AREA */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, backgroundColor: clean ? 'transparent' : 'var(--cream)' }}>

        {/* MOBILE HEADER */}
        <header className="mobile-only" style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 24px',
          backgroundColor: clean ? 'rgba(247, 242, 238, 0.96)' : 'var(--sidebar-bg)',
          borderBottom: clean ? '1px solid #E4DDD3' : '1px solid var(--border)',
          position: 'sticky',
          top: 0,
          zIndex: 40
        }}>
          {clean ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', color: '#1B130D' }}>
              <MonogramMark size={30} light={false} />
              <span style={{ fontFamily: "'Inter Tight', sans-serif", fontWeight: 300, fontSize: '16px', letterSpacing: '-0.01em' }}>Florencia Nuñez</span>
            </span>
          ) : (
            <img src="/intent-digital-logo-web.png" alt="Intent Digital Logo" style={{ width: '36px', height: '36px', objectFit: 'contain' }} />
          )}
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            style={{ background: 'none', border: 'none', width: '44px', height: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: clean ? '#1B130D' : 'var(--sidebar-text)', cursor: 'pointer' }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
        </header>

        <div style={{ padding: (activeTab === 'investor' || activeTab === 'designer' || activeTab === 'learning-lab') ? 0 : '40px 5%' }}>
          {children}
        </div>
      </main>

      {/* MOBILE DRAWER OVERLAY */}
      {mobileMenuOpen && (
        <div className="mobile-only" style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(52, 41, 42, 0.5)',
          zIndex: 50
        }}>
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            bottom: 0,
            width: '280px',
            backgroundColor: clean ? '#1B130D' : 'var(--sidebar-bg)',
            boxShadow: '4px 0 24px rgba(0,0,0,0.1)',
            animation: 'slideInLeft 0.3s ease forwards'
          }}>
            <button
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close menu"
              style={{ position: 'absolute', top: '14px', right: '10px', width: '44px', height: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', color: clean ? '#EDE4DA' : 'var(--sidebar-text)', cursor: 'pointer', zIndex: 1 }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <SidebarContent />
          </div>
        </div>
      )}
    </div>
  );
}
