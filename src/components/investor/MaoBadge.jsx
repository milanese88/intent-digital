import React from 'react';
import { formatMaoBadgeSummary } from './maoEngine.js';

/**
 * Compact MAO badge displayed on saved property cards:
 *   "MAO $XXX,XXX | $40K over ask" (red when ask > MAO, green when ask <= MAO)
 * Also surfaces a warning when ARV rests on thin (<3) or stale (>6 mo) comps.
 */
export default function MaoBadge({ property, profile = null, compact = false }) {
  if (!property) return null;

  const summary = formatMaoBadgeSummary({ property, profile });

  let style = {
    background: '#F6F3F0',
    color: '#7A6E65',
    border: '1px solid #E4DDD3'
  };

  if (summary.tone === 'over_ask') {
    style = {
      background: '#F7ECEE',
      color: '#8A2B2B',
      border: '1px solid rgba(138, 43, 43, 0.30)'
    };
  } else if (summary.tone === 'under_ask') {
    style = {
      background: '#EEF4F0',
      color: '#26593B',
      border: '1px solid rgba(38, 89, 59, 0.28)'
    };
  } else if (summary.tone === 'neutral') {
    style = {
      background: 'rgba(58, 20, 24, 0.06)',
      color: '#3A1418',
      border: '1px solid rgba(58, 20, 24, 0.20)'
    };
  }

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '6px',
        fontFamily: 'var(--font-sans, "Montserrat", sans-serif)'
      }}
      title={
        summary.confidenceWarning
          ? `${summary.label}\n⚠ ${summary.confidenceWarning}`
          : summary.label
      }
    >
      <span
        style={{
          ...style,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          padding: compact ? '2px 8px' : '3px 9px',
          borderRadius: '999px',
          fontSize: compact ? '9.5px' : '10px',
          fontWeight: 600,
          letterSpacing: '0.04em',
          lineHeight: 1.35,
          whiteSpace: 'nowrap'
        }}
      >
        {summary.label}
      </span>

      {summary.isLowConfidence && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            padding: compact ? '2px 7px' : '2px 8px',
            borderRadius: '999px',
            backgroundColor: '#F4EEEA',
            border: '1px solid #DDD1C7',
            color: '#4A3728',
            fontSize: '9px',
            fontWeight: 600,
            letterSpacing: '0.04em',
            whiteSpace: 'nowrap'
          }}
        >
          ⚠ Weak ARV comps
        </span>
      )}
    </div>
  );
}
