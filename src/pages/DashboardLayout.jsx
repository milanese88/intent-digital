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
  background-color: #F7F2EE;
  background-image:
    radial-gradient(900px 600px at 90% -10%, rgba(241, 225, 227, 0.9) 0%, rgba(241, 225, 227, 0) 70%),
    radial-gradient(700px 520px at -10% 105%, rgba(243, 233, 225, 0.9) 0%, rgba(243, 233, 225, 0) 70%);
  background-attachment: fixed;
  -webkit-font-smoothing: antialiased;
}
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
#portal-root[data-look="clean"] .portal-nav-item:hover {
  background: rgba(255, 255, 255, 0.6);
}
`;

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
          className={isSelected ? '' : 'portal-nav-item'}
          onClick={() => handleTabClick(tab.id)}
          aria-current={isSelected ? 'page' : undefined}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            width: '100%',
            padding: '10px 12px',
            border: 'none',
            borderRadius: '12px',
            background: isSelected ? '#FFFFFF' : 'transparent',
            boxShadow: isSelected ? '0 1px 2px rgba(27, 19, 13, 0.06), 0 4px 12px rgba(27, 19, 13, 0.04)' : 'none',
            color: isSelected ? '#1B130D' : '#5E544C',
            fontFamily: 'var(--font-body)',
            fontSize: '13.5px',
            fontWeight: isSelected ? 500 : 400,
            textAlign: 'left',
            cursor: 'pointer',
            transition: 'background-color 0.15s ease'
          }}
        >
          <NavIcon id={tab.id} />
          {tab.label}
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
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: clean ? 'transparent' : 'var(--sidebar-bg)' }}>
      {clean ? (
        <a
          href="#"
          onClick={(e) => { e.preventDefault(); if (navigateTo) navigateTo('home'); }}
          style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '26px 22px 22px', textDecoration: 'none', color: '#1B130D' }}
        >
          <img src="/intent-digital-logo-web.png" alt="Intent Digital Logo" style={{ width: '34px', height: '34px', objectFit: 'contain' }} />
          <span>
            <span style={{ display: 'block', fontFamily: "'Instrument Serif', Georgia, serif", fontSize: '21px', lineHeight: 1 }}>Intent Digital</span>
            <span style={{ display: 'block', marginTop: '5px', fontFamily: 'var(--font-body)', fontSize: '9.5px', fontWeight: 500, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#8C7F76' }}>Owner portal</span>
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
        <div style={{ height: '1px', backgroundColor: clean ? '#EFE6E1' : 'var(--border)', margin: clean ? '12px 10px 10px' : '16px 8px 8px 8px' }} />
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
            color: 'var(--muted)',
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
        <div className="dashboard-sidebar desktop-only" style={{ width: '264px', flexShrink: 0, padding: '20px 0 20px 20px', boxSizing: 'border-box', position: 'sticky', top: 0, height: '100vh' }}>
          <aside style={{
            height: '100%',
            overflowY: 'auto',
            borderRadius: '22px',
            backgroundColor: 'rgba(255, 255, 255, 0.72)',
            border: '1px solid rgba(255, 255, 255, 0.9)',
            boxShadow: '0 1px 2px rgba(27, 19, 13, 0.04), 0 12px 32px rgba(58, 20, 24, 0.06)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)'
          }}>
            <SidebarContent />
          </aside>
        </div>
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
          backgroundColor: clean ? 'rgba(247, 242, 238, 0.92)' : 'var(--sidebar-bg)',
          borderBottom: '1px solid var(--border)',
          position: 'sticky',
          top: 0,
          zIndex: 40
        }}>
          <img src="/intent-digital-logo-web.png" alt="Intent Digital Logo" style={{ width: '36px', height: '36px', objectFit: 'contain' }} />
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            style={{ background: 'none', border: 'none', fontSize: '24px', color: 'var(--sidebar-text)', cursor: 'pointer' }}
          >
            ☰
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
            backgroundColor: clean ? '#F7F2EE' : 'var(--sidebar-bg)',
            boxShadow: '4px 0 24px rgba(0,0,0,0.1)',
            animation: 'slideInLeft 0.3s ease forwards'
          }}>
            <button
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close menu"
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'none', border: 'none', fontSize: '20px', color: 'var(--sidebar-text)', cursor: 'pointer' }}
            >
              ✕
            </button>
            <SidebarContent />
          </div>
        </div>
      )}
    </div>
  );
}
