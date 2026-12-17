import React, { useState, useEffect } from 'react';
import { Button, Card, DarkBand, ScriptAccent } from '../components/ui/index.js';
import { BRAND_NAME } from '../config/legal.js';
import {
  HOME_CONTENT,
  splitJournalTitle,
  resolveJournalCategory
} from '../content/home.js';
import { newsArticles } from '../data/newsData.js';
import '../styles/florencia-home.css';
import '../styles/florencia-quiet.css';

function upsertMetaTag(attrName, attrValue, content) {
  if (typeof document === 'undefined' || !content) return;
  let tag = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function formatJournalDate(rawDate) {
  if (!rawDate) return '';
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return String(rawDate).toUpperCase();
  return parsed
    .toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    .toUpperCase();
}

export default function Home({ navigateTo }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [portraitMissing, setPortraitMissing] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // Journal posts state (fetched from published blog_posts via /api/news)
  const [journalPosts, setJournalPosts] = useState([]);
  const [totalPublishedCount, setTotalPublishedCount] = useState(0);
  const [journalLoading, setJournalLoading] = useState(true);

  // Newsletter state
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [newsletterError, setNewsletterError] = useState('');
  const [newsletterSaved, setNewsletterSaved] = useState(false);

  const {
    seo,
    marquee,
    header,
    hero,
    readTwice,
    system,
    currently,
    series,
    specSheet,
    journal,
    newsletter,
    workWithMe,
    footer
  } = HOME_CONTENT;

  // SEO & Open Graph tags
  useEffect(() => {
    document.title = seo.title;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const ogImgUrl = seo.ogImage?.startsWith('http') ? seo.ogImage : `${origin}${seo.ogImage}`;

    upsertMetaTag('name', 'description', seo.description);
    upsertMetaTag('property', 'og:title', seo.ogTitle || seo.title);
    upsertMetaTag('property', 'og:description', seo.ogDescription || seo.description);
    upsertMetaTag('property', 'og:type', seo.ogType || 'website');
    upsertMetaTag('property', 'og:image', ogImgUrl);
    if (origin) {
      upsertMetaTag('property', 'og:url', `${origin}/`);
    }
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', seo.ogTitle || seo.title);
    upsertMetaTag('name', 'twitter:description', seo.ogDescription || seo.description);
  }, [seo]);

  // Check active Owner Portal session so header displays "STUDIO →" when logged in
  useEffect(() => {
    let active = true;
    fetch('/api/verify', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active) {
          setIsAuthenticated(Boolean(data?.loggedIn));
        }
      })
      .catch(() => {
        if (active) setIsAuthenticated(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Close mobile menu on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  // Fetch 3 latest published blog posts from /api/news
  useEffect(() => {
    let active = true;
    const loadPosts = async () => {
      setJournalLoading(true);
      try {
        const res = await fetch('/api/news');
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = await res.json();
          if (active && Array.isArray(data)) {
            setTotalPublishedCount(data.length);
            setJournalPosts(data.slice(0, 3));
            setJournalLoading(false);
            return;
          }
        }
        // Local plain-vite fallback when serverless /api/news is not mounted
        if (active && !contentType.includes('application/json')) {
          const fallback = newsArticles.map((item) => ({
            id: item.id,
            slug: item.id,
            title: item.title,
            category: item.category,
            published_at: item.date
          }));
          setTotalPublishedCount(fallback.length);
          setJournalPosts(fallback.slice(0, 3));
        }
      } catch {
        if (active) {
          setJournalPosts([]);
          setTotalPublishedCount(0);
        }
      } finally {
        if (active) setJournalLoading(false);
      }
    };

    loadPosts();
    return () => {
      active = false;
    };
  }, []);

  const scrollToSection = (targetId) => {
    const el = document.getElementById(targetId);
    if (!el) return;
    const navOffset = 82;
    const top = el.getBoundingClientRect().top + window.scrollY - navOffset;
    window.scrollTo({ top, behavior: 'smooth' });
  };

  const handleAction = (e, item) => {
    if (!item) return;
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
    if (e) e.preventDefault();
    setMobileMenuOpen(false);

    if (item.route && navigateTo) {
      navigateTo(item.route, item.targetId || null);
      return;
    }
    if (item.targetId) {
      scrollToSection(item.targetId);
    }
  };

  const handleJournalPostClick = (e, slug) => {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
    e.preventDefault();
    if (navigateTo && slug) {
      navigateTo('news', null, slug);
    }
  };

  const handleNewsletterSubmit = async (e) => {
    e.preventDefault();
    setNewsletterError('');

    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      setNewsletterError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmed,
          consent_text: newsletter.consentText,
          company_website: honeypot
        })
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : {};

      if (!res.ok) {
        setNewsletterError(
          data?.error || 'Unable to save your subscription right now. Please try again.'
        );
        return;
      }

      setNewsletterSaved(true);
      setEmail('');
    } catch {
      setNewsletterError('Network error — please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Calm reveals: sections fade up once as they enter the screen (skipped for reduced motion)
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return undefined;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const root = document.querySelector('.florencia-home.fq');
    if (!root) return undefined;
    const targets = root.querySelectorAll('.fq-band-inner, .fq-offer-inner, .fq-work-inner, .fq-how-inner, .fq-about-inner, .fq-journal-inner, .fq-close-inner');
    targets.forEach((el) => el.classList.add('fq-reveal'));
    root.classList.add('fq-motion');
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('fq-in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // Repeat marquee sequence 4x per track for seamless wide-screen loop
  const marqueeLoop = [0, 1, 2, 3];
  const currentYear = new Date().getFullYear();
  const headerAuthCta = isAuthenticated && header.studio ? header.studio : header.login;

  return (
    <div className="florencia-home fq">
      {/* Thin note (replaces the moving marquee) */}
      <div className="fq-note">{HOME_CONTENT.quiet.note}</div>

      {/* Stage: full-bleed photograph with the header on top */}
      <div className="fq-stage">
        <img
          className="fq-stage-photo"
          src={HOME_CONTENT.quiet.heroImage.src}
          alt=""
          fetchPriority="high"
          decoding="async"
        />

      {/* 2. HEADER */}
      <header className="fl-header fq-header">
        <div className="fl-container fl-header-inner">
          <a
            href="/"
            className="fq-wordmark"
            aria-label="Florencia Nuñez, home"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey) return;
              e.preventDefault();
              setMobileMenuOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <img className="fq-wordmark-img" src="/images/brand/florencia-nunez-wordmark-white.webp" alt={HOME_CONTENT.quiet.wordmarkName} width="1600" height="226" decoding="async" />
            <span className="fq-wordmark-sub">{HOME_CONTENT.quiet.wordmarkSub}</span>
          </a>

          <nav className="fl-nav" aria-label="Primary">
            {header.nav.map((item) => (
              <a
                key={item.label}
                href={item.href}
                className="fl-nav-link"
                onClick={(e) => handleAction(e, item)}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="fl-header-right">
            <a
              href={headerAuthCta.href}
              className={`fl-login-link ${isAuthenticated ? 'fl-login-link--studio' : ''}`}
              onClick={(e) => handleAction(e, headerAuthCta)}
            >
              {headerAuthCta.label}
            </a>

            <button
              type="button"
              className="fl-menu-btn"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="fl-mobile-menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                  <line x1="6" y1="6" x2="18" y2="18" />
                  <line x1="18" y1="6" x2="6" y2="18" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                  <line x1="4" y1="7" x2="20" y2="7" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="17" x2="20" y2="17" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav id="fl-mobile-menu" className="fl-mobile-drawer" aria-label="Mobile navigation">
            {header.nav.map((item) => (
              <a
                key={item.label}
                href={item.href}
                className="fl-mobile-link"
                onClick={(e) => handleAction(e, item)}
              >
                <span>{item.label}</span>
                <span aria-hidden="true">&rarr;</span>
              </a>
            ))}
            <a
              href={headerAuthCta.href}
              className="fl-mobile-link"
              onClick={(e) => handleAction(e, headerAuthCta)}
            >
              <span>{headerAuthCta.label}</span>
              <span aria-hidden="true">&rarr;</span>
            </a>
          </nav>
        )}
      </header>

        <section className="fq-hero" aria-labelledby="fq-hero-title">
          <h1 id="fq-hero-title" className="fq-hero-title">{HOME_CONTENT.quiet.heroTitle}</h1>
          <p className="fq-hero-line">{HOME_CONTENT.quiet.heroFact}</p>
          <div className="fq-hero-actions">
            <a
              href={HOME_CONTENT.quiet.heroCta.href}
              className="fq-btn"
              onClick={(e) => handleAction(e, HOME_CONTENT.quiet.heroCta)}
            >
              {HOME_CONTENT.quiet.heroCta.label}
            </a>
            <a
              href={HOME_CONTENT.quiet.heroLink.href}
              className="fq-link fq-link--light"
              onClick={(e) => handleAction(e, HOME_CONTENT.quiet.heroLink)}
            >
              {HOME_CONTENT.quiet.heroLink.label}
            </a>
          </div>
        </section>
      </div>

      <main>
        {/* Intro band: warm brown, hairline name */}
        <section className="fq-band" aria-labelledby="fq-title">
          <div className="fq-band-inner">
            <h2 id="fq-title" className="fq-band-title"><img className="fq-band-wordmark" src="/images/brand/florencia-nunez-wordmark-white.webp" alt={HOME_CONTENT.quiet.band.title} width="1600" height="226" loading="lazy" decoding="async" /></h2>
            <p className="fq-band-sub">{HOME_CONTENT.quiet.band.subtitle}</p>
            <p className="fq-band-intro">{HOME_CONTENT.quiet.band.intro}</p>
            <a
              href={HOME_CONTENT.quiet.band.cta.href}
              className="fq-link"
              onClick={(e) => handleAction(e, HOME_CONTENT.quiet.band.cta)}
            >
              {HOME_CONTENT.quiet.band.cta.label}
            </a>
          </div>
        </section>

        {/* What I offer: two ways to work together */}
        <section id="offer" className="fq-offer" aria-labelledby="fq-offer-title">
          <div className="fq-offer-inner">
            <h2 id="fq-offer-title" className="fq-offer-title">{HOME_CONTENT.quiet.offer.heading}</h2>
            <p className="fq-offer-intro">{HOME_CONTENT.quiet.offer.intro}</p>
            <div className="fq-offer-grid">
              {HOME_CONTENT.quiet.offer.items.map((item) => (
                <article key={item.title} className="fq-offer-item">
                  <div className="fq-offer-photo motion-zoom">
                    <img src={item.image.src} alt={item.image.alt} loading="lazy" decoding="async" />
                  </div>
                  <p className="fq-offer-audience">{item.audience}</p>
                  <h3 className="fq-offer-name">{item.title}</h3>
                  <p className="fq-offer-text">{item.text}</p>
                  <a href={item.cta.href} className="fq-link" onClick={(e) => handleAction(e, item.cta)}>{item.cta.label}</a>
                </article>
              ))}
            </div>
            <p className="fq-offer-note">{HOME_CONTENT.quiet.offer.note}</p>
          </div>
        </section>

        {/* The work: the signature study, numbers over the photograph */}
        <section id="work" className="fq-work" aria-labelledby="fq-work-title">
          <img className="fq-work-photo" src={HOME_CONTENT.quiet.work.image.src} alt={HOME_CONTENT.quiet.work.image.alt} loading="lazy" decoding="async" />
          <div className="fq-work-inner">
            <p className="fq-cap fq-cap--light">{HOME_CONTENT.quiet.work.label}</p>
            <h2 id="fq-work-title" className="fq-work-title">{HOME_CONTENT.quiet.work.title}</h2>
            <p className="fq-work-intro">{series.intro}</p>
            <div className="fq-work-figures">
              {series.metrics.map((m) => (
                <div key={m.label}>
                  <p className="fq-cap fq-cap--light">{m.label}</p>
                  <p className="fq-work-num">{m.value}</p>
                  <p className="fq-work-detail">{m.detail}</p>
                </div>
              ))}
            </div>
            <div className="fq-work-foot">
              <a href={HOME_CONTENT.quiet.work.cta.href} className="fq-link fq-link--light" onClick={(e) => handleAction(e, HOME_CONTENT.quiet.work.cta)}>{HOME_CONTENT.quiet.work.cta.label}</a>
              <span className="fq-work-note">{series.note}</span>
            </div>
          </div>
        </section>

        {/* How I work */}
        <section id="design" className="fq-how" aria-labelledby="fq-how-title">
          <div className="fq-how-inner">
            <h2 id="fq-how-title" className="fq-section-title">{HOME_CONTENT.quiet.howIWork.title}</h2>
            <p className="fq-section-intro">{HOME_CONTENT.quiet.howIWork.intro}</p>
            <ol className="fq-how-steps">
              {system.steps.map((step, idx) => (
                <li key={step.title} className="fq-how-step">
                  <h3 className="fq-how-name">{step.title}</h3>
                  <p className="fq-how-text">{step.description}</p>
                  {HOME_CONTENT.quiet.howIWork.tags[idx] && <p className="fq-cap">{HOME_CONTENT.quiet.howIWork.tags[idx]}</p>}
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* About */}
        <section id="about" className="fq-about" aria-labelledby="fq-about-title">
          <div className="fq-about-inner">
            <div className="fq-about-photo">
              {!portraitMissing && (
                <img src={hero.portrait.src} alt={hero.portrait.alt} loading="lazy" decoding="async" onError={() => setPortraitMissing(true)} />
              )}
            </div>
            <div>
              <h2 id="fq-about-title" className="fq-section-title fq-section-title--left">{HOME_CONTENT.quiet.about.title}</h2>
              <p className="fq-about-text">{HOME_CONTENT.quiet.about.intro}</p>
              <dl className="fq-about-list">
                {HOME_CONTENT.quiet.about.items.map((item) => (
                  <div key={item.label} className="fq-about-row">
                    <dt className="fq-cap">{item.label}</dt>
                    <dd>{item.value}</dd>
                  </div>
                ))}
              </dl>
              <a href={HOME_CONTENT.quiet.about.cta.href} className="fq-link" onClick={(e) => handleAction(e, HOME_CONTENT.quiet.about.cta)}>{HOME_CONTENT.quiet.about.cta.label}</a>
            </div>
          </div>
        </section>

        {/* Journal: design and real estate only */}
        <section id="journal" className="fq-journal" aria-labelledby="fq-journal-title">
          <div className="fq-journal-inner">
            <div className="fq-journal-head">
              <h2 id="fq-journal-title" className="fq-section-title fq-section-title--left">{HOME_CONTENT.quiet.journal.title}</h2>
              <a
                href="/news"
                className="fq-link"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey) return;
                  e.preventDefault();
                  if (navigateTo) navigateTo(journal.viewAllRoute);
                }}
              >
                {HOME_CONTENT.quiet.journal.allLabel}
              </a>
            </div>
            {(() => {
              const onTopic = journalPosts.filter((post) => HOME_CONTENT.quiet.journal.categories.includes(resolveJournalCategory(post, '')));
              if (journalLoading) return <p className="fq-section-intro fq-section-intro--left">Loading the latest notes…</p>;
              if (onTopic.length === 0) return <p className="fq-section-intro fq-section-intro--left">{HOME_CONTENT.quiet.journal.empty}</p>;
              return (
                <div className="fq-journal-grid">
                  {onTopic.slice(0, 3).map((post, idx) => {
                    const cover = post.cover_image_url || post.image || post.cover || null;
                    return (
                      <a
                        key={post.id || post.slug || idx}
                        href={`/news/${post.slug}`}
                        className="fq-journal-card"
                        onClick={(e) => handleJournalPostClick(e, post.slug)}
                      >
                        <div className="fq-journal-photo motion-zoom">
                          {cover && <img src={cover} alt="" loading="lazy" decoding="async" />}
                        </div>
                        <p className="fq-cap">{resolveJournalCategory(post, '')}</p>
                        <h3 className="fq-journal-name">{post.title}</h3>
                      </a>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </section>

        {/* Closing: one clear invitation, then the letter */}
        <section id="work-with-me" className="fq-close" aria-labelledby="fq-close-title">
          <div className="fq-close-inner">
            <h2 id="fq-close-title" className="fq-section-title">{HOME_CONTENT.quiet.closing.title}</h2>
            <p className="fq-section-intro">{HOME_CONTENT.quiet.closing.text}</p>
            <a href={HOME_CONTENT.quiet.closing.cta.href} className="fq-btn fq-btn--dark" onClick={(e) => handleAction(e, HOME_CONTENT.quiet.closing.cta)}>{HOME_CONTENT.quiet.closing.cta.label}</a>

            <div className="fq-letter">
              <h3 className="fq-letter-title">{HOME_CONTENT.quiet.closing.letterTitle}</h3>
              <p className="fq-letter-text">{HOME_CONTENT.quiet.closing.letterText}</p>
              {newsletterSaved ? (
                <div className="fq-letter-done" role="status" aria-live="polite">
                  <p>{newsletter.successTitle}</p>
                  <p>{newsletter.successMessage}</p>
                </div>
              ) : (
                <form className="fq-letter-form" onSubmit={handleNewsletterSubmit} noValidate>
                  <div className="fl-hp-wrap" aria-hidden="true">
                    <label htmlFor="fl-company-website">Website</label>
                    <input id="fl-company-website" name="company_website" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
                  </div>
                  <label htmlFor="fl-newsletter-email" className="fl-sr-only">{newsletter.inputLabel}</label>
                  <div className="fq-letter-row">
                    <input
                      id="fl-newsletter-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="Your email"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); if (newsletterError) setNewsletterError(''); }}
                      disabled={submitting}
                    />
                    <button type="submit" disabled={submitting}>{submitting ? 'Saving…' : 'Subscribe'}</button>
                  </div>
                  {newsletterError && <p className="fq-letter-error" role="alert">{newsletterError}</p>}
                  <p className="fq-letter-consent">{newsletter.consentText}</p>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="fq-footer">
        <div className="fq-footer-inner">
          <div>
            <p className="fq-footer-name"><img className="fq-footer-wordmark" src="/images/brand/florencia-nunez-wordmark-white.webp" alt={HOME_CONTENT.quiet.wordmarkName} width="1600" height="226" loading="lazy" decoding="async" /></p>
            <p className="fq-footer-tag">{HOME_CONTENT.quiet.footer.tagline}</p>
          </div>
          <nav className="fq-footer-cols" aria-label="Footer">
            <div>
              <p className="fq-cap">Explore</p>
              {header.nav.slice(0, 4).map((item) => (
                <a key={item.label} href={item.href} onClick={(e) => handleAction(e, item)}>{item.label}</a>
              ))}
            </div>
            <div>
              <p className="fq-cap">Studio</p>
              <a href={workWithMe.href} onClick={(e) => handleAction(e, workWithMe)}>Brand &amp; web</a>
              <a href="/?route=contact" onClick={(e) => handleAction(e, { route: 'contact' })}>Contact</a>
              <a href={headerAuthCta.href} onClick={(e) => handleAction(e, headerAuthCta)}>{isAuthenticated ? 'Studio' : 'Log in'}</a>
            </div>
          </nav>
        </div>
        <div className="fq-footer-base">
          <span>&copy; {currentYear} {footer.personName} · {BRAND_NAME}</span>
          <span>
            {HOME_CONTENT.quiet.footer.credits}
            {footer.links.map((lnk) => (
              <React.Fragment key={lnk.label}>
                {' · '}
                <a href={lnk.href} onClick={(e) => handleAction(e, lnk)}>{lnk.label}</a>
              </React.Fragment>
            ))}
          </span>
        </div>
      </footer>
    </div>
  );
}
