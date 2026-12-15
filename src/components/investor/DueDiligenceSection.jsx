import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { loadThemeFont } from '../../utils/themeFonts.js';

// Clean Look palette (burgundy #3A1418 / espresso #1B130D / warm white cards)
const PALETTE = {
  espresso: '#1B130D',
  burgundy: '#3A1418',
  burgundySoft: '#6E2231',
  card: '#FFFFFF',
  surface: '#F7F2EE',
  surfaceAlt: '#F4EEEA',
  border: '#EFE6E1',
  borderStrong: '#E4DDD3',
  body: '#4A413A',
  muted: '#8C7F76'
};

const HEADING_FONT = "'Inter Tight', var(--font-display, system-ui, -apple-system, sans-serif)";
const BODY_FONT = "'Inter', var(--font-body, system-ui, -apple-system, sans-serif)";

const CHECK_WEIGHTS = {
  flood: 30,
  taxes: 15,
  code_violations: 20,
  liens: 15,
  permits: 15,
  zoning: 5
};

// Never map 'not_available' to Clear
const STATUS_STYLES = {
  clear: {
    label: 'Clear',
    bg: '#EEF4F0',
    border: '#CBE0D2',
    fg: '#26593B',
    dot: '#2E6B48'
  },
  watch: {
    label: 'Watch',
    bg: '#F4EEEA',
    border: '#DDD1C7',
    fg: '#4A3728',
    dot: '#7A5C49'
  },
  red_flag: {
    label: 'Red flag',
    bg: '#F7ECEE',
    border: '#DDBAC0',
    fg: '#6E2231',
    dot: '#3A1418'
  },
  not_available: {
    label: 'Not available',
    bg: '#F6F3F0',
    border: '#E6DFD9',
    fg: '#7A6E65',
    dot: '#A69B92'
  }
};

const LEVEL_STYLES = {
  Low: { bg: '#EEF4F0', border: '#CBE0D2', fg: '#26593B' },
  Moderate: { bg: '#F4EEEA', border: '#DDD1C7', fg: '#4A3728' },
  High: { bg: '#F7ECEE', border: '#DDBAC0', fg: '#6E2231' },
  Severe: { bg: '#3A1418', border: '#3A1418', fg: '#FFFFFF' },
  'Not available': { bg: '#F6F3F0', border: '#E6DFD9', fg: '#7A6E65' }
};

function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function StatusPill({ status }) {
  const safeStatus = Object.prototype.hasOwnProperty.call(STATUS_STYLES, status)
    ? status
    : 'not_available';
  const s = STATUS_STYLES[safeStatus];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '4px 10px',
        borderRadius: '999px',
        backgroundColor: s.bg,
        border: `1px solid ${s.border}`,
        color: s.fg,
        fontFamily: BODY_FONT,
        fontSize: '11.5px',
        fontWeight: 500,
        lineHeight: 1.2,
        whiteSpace: 'nowrap'
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          backgroundColor: s.dot,
          flexShrink: 0
        }}
      />
      {s.label}
    </span>
  );
}

function RiskRing({ score, level, availableCount, totalCount }) {
  const size = 156;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const hasScore = score != null && Number.isFinite(Number(score));
  const clamped = hasScore ? Math.max(0, Math.min(100, Math.round(Number(score)))) : 0;
  const dashOffset = circumference - (clamped / 100) * circumference;
  const lvlStyle = LEVEL_STYLES[level] || LEVEL_STYLES['Not available'];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        flexShrink: 0
      }}
    >
      <div style={{ position: 'relative', width: `${size}px`, height: `${size}px` }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`Risk score ${hasScore ? clamped : 'not available'} out of 100`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={PALETTE.border}
            strokeWidth={strokeWidth}
          />
          {hasScore && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={PALETTE.burgundy}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              style={{ transition: 'stroke-dashoffset 0.45s ease' }}
            />
          )}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: '12px'
          }}
        >
          <div
            style={{
              fontFamily: HEADING_FONT,
              fontSize: '40px',
              fontWeight: 300,
              letterSpacing: '-0.03em',
              lineHeight: 1,
              color: PALETTE.espresso
            }}
          >
            {hasScore ? clamped : '—'}
          </div>
          <div
            style={{
              fontFamily: BODY_FONT,
              fontSize: '11px',
              color: PALETTE.muted,
              marginTop: '4px'
            }}
          >
            / 100 risk
          </div>
          <span
            style={{
              marginTop: '7px',
              padding: '2px 9px',
              borderRadius: '999px',
              backgroundColor: lvlStyle.bg,
              border: `1px solid ${lvlStyle.border}`,
              color: lvlStyle.fg,
              fontFamily: BODY_FONT,
              fontSize: '10.5px',
              fontWeight: 600,
              letterSpacing: '0.02em'
            }}
          >
            {level || 'Not available'}
          </span>
        </div>
      </div>

      <div
        style={{
          marginTop: '10px',
          fontFamily: BODY_FONT,
          fontSize: '12px',
          fontWeight: 500,
          color: PALETTE.body,
          textAlign: 'center'
        }}
      >
        Based on {availableCount} of {totalCount} checks
      </div>
    </div>
  );
}

export default function DueDiligenceSection({ property, isActive = true, showToast = null }) {
  const propertyId = property?.id || null;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [loadedForId, setLoadedForId] = useState(null);

  useEffect(() => {
    loadThemeFont('Inter Tight');
    loadThemeFont('Inter');
  }, []);

  const fetchDueDiligence = useCallback(
    async ({ force = false } = {}) => {
      if (!propertyId) return;
      if (force) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const qs = new URLSearchParams({ property_id: propertyId });
        if (force) qs.set('refresh', '1');
        const res = await fetch(`/api/investor/due-diligence?${qs.toString()}`, {
          method: force ? 'POST' : 'GET',
          headers: { Accept: 'application/json' }
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || `Unable to load due diligence checks (HTTP ${res.status}).`);
        }
        setData(json);
        setLoadedForId(propertyId);
        if (force && typeof showToast === 'function') {
          showToast('Due diligence checks refreshed.');
        }
      } catch (err) {
        setError(err?.message || 'Unable to run due diligence checks right now.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [propertyId, showToast]
  );

  // Reset cached state when switching to a different saved property
  useEffect(() => {
    if (propertyId !== loadedForId) {
      setData(null);
      setError(null);
    }
  }, [propertyId, loadedForId]);

  useEffect(() => {
    if (!propertyId || !isActive) return;
    if (loadedForId === propertyId && data) return;
    fetchDueDiligence({ force: false });
  }, [propertyId, isActive, loadedForId, data, fetchDueDiligence]);

  const checks = useMemo(() => (Array.isArray(data?.checks) ? data.checks : []), [data]);
  const alerts = useMemo(() => (Array.isArray(data?.alerts) ? data.alerts : []), [data]);

  const stats = useMemo(() => {
    const total = checks.length || 6;
    const available = checks.filter((c) => c.status !== 'not_available' && c.risk != null).length;
    const clear = checks.filter((c) => c.status === 'clear').length;
    const watch = checks.filter((c) => c.status === 'watch').length;
    const redFlag = checks.filter((c) => c.status === 'red_flag').length;
    const notAvailable = checks.filter((c) => c.status === 'not_available').length;
    const activeWeightTotal = checks.reduce(
      (sum, c) =>
        c.status !== 'not_available' && c.risk != null
          ? sum + (CHECK_WEIGHTS[c.key] || 0)
          : sum,
      0
    );
    return { total, available, clear, watch, redFlag, notAvailable, activeWeightTotal };
  }, [checks]);

  const permitsCheck = useMemo(
    () => checks.find((c) => c.key === 'permits') || null,
    [checks]
  );

  const cardBase = {
    backgroundColor: PALETTE.card,
    border: `1px solid ${PALETTE.border}`,
    borderRadius: '20px',
    padding: '26px 28px',
    boxShadow: '0 1px 2px rgba(27, 19, 13, 0.04), 0 8px 24px rgba(27, 19, 13, 0.03)'
  };

  if (!propertyId) {
    return (
      <div style={cardBase}>
        <div
          style={{
            fontFamily: BODY_FONT,
            fontSize: '10.5px',
            fontWeight: 600,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: PALETTE.muted,
            marginBottom: '8px'
          }}
        >
          Due diligence &amp; risk
        </div>
        <h3
          style={{
            fontFamily: HEADING_FONT,
            fontSize: '24px',
            fontWeight: 300,
            letterSpacing: '-0.02em',
            color: PALETTE.espresso,
            margin: '0 0 8px 0'
          }}
        >
          Save this property to run public-record checks
        </h3>
        <p
          style={{
            fontFamily: BODY_FONT,
            fontSize: '14px',
            color: PALETTE.body,
            margin: 0,
            lineHeight: 1.6
          }}
        >
          Due diligence runs are owner-checked and cached per saved property. Save the property first, then open this tab to query FEMA flood zones and county tax records.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
      {/* ================================================================= */}
      {/* 1. HERO SUMMARY CARD + RISK RING                                  */}
      {/* ================================================================= */}
      <div style={cardBase}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '16px',
            marginBottom: '22px'
          }}
        >
          <div>
            <div
              style={{
                fontFamily: BODY_FONT,
                fontSize: '10.5px',
                fontWeight: 600,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: PALETTE.muted,
                marginBottom: '6px'
              }}
            >
              Due diligence &amp; risk
            </div>
            <h2
              style={{
                fontFamily: HEADING_FONT,
                fontSize: '28px',
                fontWeight: 300,
                letterSpacing: '-0.02em',
                color: PALETTE.espresso,
                margin: 0,
                lineHeight: 1.2
              }}
            >
              Public-record risk screening
            </h2>
            <div
              style={{
                fontFamily: BODY_FONT,
                fontSize: '13px',
                color: PALETTE.muted,
                marginTop: '4px'
              }}
            >
              {[property?.address, property?.city, property?.zip].filter(Boolean).join(', ')}
              {data?.ran_at ? ` · Last checked ${fmtDateTime(data.ran_at)}` : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={() => fetchDueDiligence({ force: true })}
            disabled={loading || refreshing}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 18px',
              borderRadius: '999px',
              border: `1px solid ${PALETTE.burgundy}`,
              backgroundColor: loading || refreshing ? PALETTE.surfaceAlt : PALETTE.burgundy,
              color: loading || refreshing ? PALETTE.muted : '#FFFFFF',
              fontFamily: BODY_FONT,
              fontSize: '12.5px',
              fontWeight: 500,
              cursor: loading || refreshing ? 'not-allowed' : 'pointer',
              transition: 'opacity 0.15s ease'
            }}
          >
            {refreshing ? 'Running checks…' : loading ? 'Loading…' : 'Run again'}
          </button>
        </div>

        {error && (
          <div
            style={{
              padding: '14px 16px',
              borderRadius: '14px',
              backgroundColor: '#F7ECEE',
              border: '1px solid #DDBAC0',
              color: '#6E2231',
              fontFamily: BODY_FONT,
              fontSize: '13.5px',
              marginBottom: '18px'
            }}
          >
            {error}
          </div>
        )}

        {loading && !data ? (
          <div
            style={{
              padding: '32px 16px',
              textAlign: 'center',
              fontFamily: BODY_FONT,
              fontSize: '13.5px',
              color: PALETTE.muted
            }}
          >
            Querying FEMA National Flood Hazard Layer and county parcel records…
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '32px',
              flexWrap: 'wrap'
            }}
          >
            <RiskRing
              score={data?.score ?? null}
              level={data?.level || 'Not available'}
              availableCount={stats.available}
              totalCount={stats.total}
            />

            <div style={{ flex: '1 1 320px', minWidth: '260px' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                  gap: '10px',
                  marginBottom: '16px'
                }}
              >
                {[
                  { label: 'Red flags', count: stats.redFlag, tone: STATUS_STYLES.red_flag },
                  { label: 'Watch', count: stats.watch, tone: STATUS_STYLES.watch },
                  { label: 'Clear', count: stats.clear, tone: STATUS_STYLES.clear },
                  { label: 'Not available', count: stats.notAvailable, tone: STATUS_STYLES.not_available }
                ].map((item) => (
                  <div
                    key={item.label}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '14px',
                      backgroundColor: PALETTE.surface,
                      border: `1px solid ${PALETTE.border}`
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontFamily: BODY_FONT,
                        fontSize: '11.5px',
                        color: PALETTE.muted
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          backgroundColor: item.tone.dot
                        }}
                      />
                      {item.label}
                    </div>
                    <div
                      style={{
                        fontFamily: HEADING_FONT,
                        fontSize: '24px',
                        fontWeight: 300,
                        color: PALETTE.espresso,
                        marginTop: '4px'
                      }}
                    >
                      {item.count}
                    </div>
                  </div>
                ))}
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  backgroundColor: PALETTE.surface,
                  border: `1px solid ${PALETTE.border}`,
                  fontFamily: BODY_FONT,
                  fontSize: '12px',
                  color: PALETTE.body,
                  lineHeight: 1.55
                }}
              >
                <strong style={{ fontWeight: 600, color: PALETTE.espresso }}>
                  How the score is weighted:
                </strong>{' '}
                Weighted average of connected checks only (Flood 30 · Property taxes 15 · Code violations 20 · Liens 15 · Building permits 15 · Zoning variances 5, re-normalized across available checks). Scale: 0–24 Low · 25–49 Moderate · 50–74 High · 75–100 Severe. Unconnected checks are never counted as Clear.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* 2. RED-FLAG & WATCH ALERTS                                        */}
      {/* ================================================================= */}
      {data && (
        <div style={cardBase}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              flexWrap: 'wrap',
              gap: '8px',
              marginBottom: '14px'
            }}
          >
            <h3
              style={{
                fontFamily: HEADING_FONT,
                fontSize: '21px',
                fontWeight: 300,
                letterSpacing: '-0.02em',
                color: PALETTE.espresso,
                margin: 0
              }}
            >
              Red-flag &amp; watch alerts
            </h3>
            <span
              style={{
                fontFamily: BODY_FONT,
                fontSize: '12px',
                color: PALETTE.muted
              }}
            >
              {alerts.length === 0
                ? '0 active alerts'
                : `${alerts.length} ${alerts.length === 1 ? 'finding' : 'findings'} requiring review`}
            </span>
          </div>

          {alerts.length === 0 ? (
            <div
              style={{
                padding: '14px 16px',
                borderRadius: '14px',
                backgroundColor: PALETTE.surface,
                border: `1px solid ${PALETTE.border}`,
                fontFamily: BODY_FONT,
                fontSize: '13px',
                color: PALETTE.body,
                lineHeight: 1.55
              }}
            >
              No red flags or watch items were triggered in the {stats.available} connected{' '}
              {stats.available === 1 ? 'check' : 'checks'}.{' '}
              {stats.notAvailable > 0
                ? `${stats.notAvailable} municipal/clerk checks are marked Not available until connected for this city.`
                : ''}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {alerts.map((alert, idx) => {
                const isRedFlag = alert.severity === 'red_flag';
                const tone = isRedFlag ? STATUS_STYLES.red_flag : STATUS_STYLES.watch;
                return (
                  <div
                    key={`${alert.key || 'alert'}-${idx}`}
                    style={{
                      padding: '15px 18px',
                      borderRadius: '14px',
                      backgroundColor: tone.bg,
                      border: `1px solid ${tone.border}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                        flexWrap: 'wrap'
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          fontFamily: BODY_FONT,
                          fontSize: '14px',
                          fontWeight: 600,
                          color: PALETTE.espresso
                        }}
                      >
                        <StatusPill status={isRedFlag ? 'red_flag' : 'watch'} />
                        <span>{alert.title}</span>
                      </div>

                      {alert.record_url && (
                        <a
                          href={alert.record_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            fontFamily: BODY_FONT,
                            fontSize: '12px',
                            fontWeight: 500,
                            color: PALETTE.burgundy,
                            textDecoration: 'none'
                          }}
                        >
                          Official record ↗
                        </a>
                      )}
                    </div>

                    {alert.detail && (
                      <div
                        style={{
                          fontFamily: BODY_FONT,
                          fontSize: '13px',
                          color: PALETTE.body,
                          lineHeight: 1.55
                        }}
                      >
                        {alert.detail}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* 3. SIX CHECK CARDS                                                */}
      {/* ================================================================= */}
      {checks.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
            gap: '18px'
          }}
        >
          {checks.map((check) => {
            const baseWeight = CHECK_WEIGHTS[check.key] || 0;
            const isAvailable = check.status !== 'not_available' && check.risk != null;
            const effectiveShare =
              isAvailable && stats.activeWeightTotal > 0
                ? Math.round((baseWeight / stats.activeWeightTotal) * 100)
                : null;
            const facts = Array.isArray(check.facts) ? check.facts : [];

            return (
              <div
                key={check.key}
                style={{
                  ...cardBase,
                  padding: '22px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '14px'
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '12px',
                      marginBottom: '6px'
                    }}
                  >
                    <h3
                      style={{
                        fontFamily: HEADING_FONT,
                        fontSize: '20px',
                        fontWeight: 300,
                        letterSpacing: '-0.015em',
                        color: PALETTE.espresso,
                        margin: 0
                      }}
                    >
                      {check.title}
                    </h3>
                    <StatusPill status={check.status} />
                  </div>

                  <div
                    style={{
                      fontFamily: BODY_FONT,
                      fontSize: '11.5px',
                      color: PALETTE.muted,
                      marginBottom: '14px'
                    }}
                  >
                    {isAvailable
                      ? `Risk ${check.risk}/100 · Weight ${baseWeight}% (${effectiveShare}% of active score)`
                      : `Weight ${baseWeight}% · Excluded from score`}
                  </div>

                  {facts.length > 0 ? (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        borderTop: `1px solid ${PALETTE.border}`
                      }}
                    >
                      {facts.map((fact, idx) => (
                        <div
                          key={`${check.key}-fact-${idx}`}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'baseline',
                            gap: '14px',
                            padding: '8.5px 0',
                            borderBottom:
                              idx < facts.length - 1 ? `1px solid ${PALETTE.border}` : 'none',
                            fontFamily: BODY_FONT,
                            fontSize: '12.5px'
                          }}
                        >
                          <span style={{ color: PALETTE.muted }}>{fact.label}</span>
                          <span
                            style={{
                              color:
                                fact.value === 'Not available'
                                  ? PALETTE.muted
                                  : PALETTE.espresso,
                              fontWeight: fact.value === 'Not available' ? 400 : 500,
                              textAlign: 'right'
                            }}
                          >
                            {fact.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '13px 14px',
                        borderRadius: '12px',
                        backgroundColor: PALETTE.surface,
                        border: `1px solid ${PALETTE.border}`,
                        fontFamily: BODY_FONT,
                        fontSize: '12.5px',
                        color: PALETTE.muted,
                        lineHeight: 1.5
                      }}
                    >
                      {check.note || 'Not connected for this city yet'}
                    </div>
                  )}

                  {facts.length > 0 && check.note && (
                    <div
                      style={{
                        marginTop: '10px',
                        fontFamily: BODY_FONT,
                        fontSize: '11.5px',
                        color: PALETTE.muted,
                        lineHeight: 1.45
                      }}
                    >
                      {check.note}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    paddingTop: '10px',
                    borderTop: `1px solid ${PALETTE.border}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    flexWrap: 'wrap',
                    fontFamily: BODY_FONT,
                    fontSize: '11px',
                    color: PALETTE.muted
                  }}
                >
                  <span>{check.source}</span>
                  {check.record_url && (
                    <a
                      href={check.record_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        color: PALETTE.burgundy,
                        fontWeight: 500,
                        textDecoration: 'none',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      Official record ↗
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* 4. PERMIT TIMELINE                                                */}
      {/* ================================================================= */}
      {data && (
        <div style={cardBase}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
              marginBottom: '12px'
            }}
          >
            <div>
              <h3
                style={{
                  fontFamily: HEADING_FONT,
                  fontSize: '21px',
                  fontWeight: 300,
                  letterSpacing: '-0.02em',
                  color: PALETTE.espresso,
                  margin: 0
                }}
              >
                Permit timeline
              </h3>
              <div
                style={{
                  fontFamily: BODY_FONT,
                  fontSize: '12.5px',
                  color: PALETTE.muted,
                  marginTop: '3px'
                }}
              >
                Municipal building department permit history (open, expired, and finaled permits)
              </div>
            </div>
            <StatusPill status={permitsCheck?.status || 'not_available'} />
          </div>

          <div
            style={{
              padding: '16px 18px',
              borderRadius: '14px',
              backgroundColor: PALETTE.surface,
              border: `1px solid ${PALETTE.border}`,
              fontFamily: BODY_FONT,
              fontSize: '13px',
              color: PALETTE.muted,
              lineHeight: 1.55
            }}
          >
            {permitsCheck?.note || 'Not connected for this city yet'} — automated municipal permit records are not connected for this jurisdiction yet, so no permit history is shown.
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 5. "WHERE EACH CHECK COMES FROM" TABLE                            */}
      {/* ================================================================= */}
      {checks.length > 0 && (
        <div style={cardBase}>
          <h3
            style={{
              fontFamily: HEADING_FONT,
              fontSize: '21px',
              fontWeight: 300,
              letterSpacing: '-0.02em',
              color: PALETTE.espresso,
              margin: '0 0 6px 0'
            }}
          >
            Where each check comes from
          </h3>
          <p
            style={{
              fontFamily: BODY_FONT,
              fontSize: '12.5px',
              color: PALETTE.muted,
              margin: '0 0 16px 0'
            }}
          >
            Every check reports only live public-service responses or records stored in our database — never estimated placeholders.
          </p>

          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontFamily: BODY_FONT,
                fontSize: '12.5px'
              }}
            >
              <thead>
                <tr
                  style={{
                    borderBottom: `1px solid ${PALETTE.borderStrong}`,
                    textAlign: 'left',
                    color: PALETTE.muted,
                    fontSize: '11px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em'
                  }}
                >
                  <th style={{ padding: '10px 12px 10px 0', fontWeight: 600 }}>Check</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Source</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Weight</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 0 10px 12px', fontWeight: 600, textAlign: 'right' }}>
                    Checked
                  </th>
                </tr>
              </thead>
              <tbody>
                {checks.map((check, idx) => {
                  const baseWeight = CHECK_WEIGHTS[check.key] || 0;
                  const isAvailable = check.status !== 'not_available' && check.risk != null;
                  return (
                    <tr
                      key={`prov-${check.key}`}
                      style={{
                        borderBottom:
                          idx < checks.length - 1 ? `1px solid ${PALETTE.border}` : 'none'
                      }}
                    >
                      <td
                        style={{
                          padding: '12px 12px 12px 0',
                          fontWeight: 500,
                          color: PALETTE.espresso,
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {check.title}
                      </td>
                      <td style={{ padding: '12px', color: PALETTE.body }}>
                        <div>{check.source}</div>
                        {check.record_url && (
                          <a
                            href={check.record_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-block',
                              marginTop: '2px',
                              fontSize: '11.5px',
                              color: PALETTE.burgundy,
                              textDecoration: 'none',
                              fontWeight: 500
                            }}
                          >
                            Open source map ↗
                          </a>
                        )}
                      </td>
                      <td
                        style={{
                          padding: '12px',
                          color: isAvailable ? PALETTE.espresso : PALETTE.muted,
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {baseWeight}% {isAvailable ? '(active)' : '(excluded)'}
                      </td>
                      <td style={{ padding: '12px', whiteSpace: 'nowrap' }}>
                        <StatusPill status={check.status} />
                      </td>
                      <td
                        style={{
                          padding: '12px 0 12px 12px',
                          color: PALETTE.muted,
                          textAlign: 'right',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {check.status === 'not_available' && !check.facts?.length
                          ? 'Not connected'
                          : fmtDateTime(check.checked_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
