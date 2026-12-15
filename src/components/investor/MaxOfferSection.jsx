import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ALLOWED_MAO_STRATEGIES,
  DEFAULT_MAO_GLOBAL_DEFAULTS,
  MAO_DISCLAIMER,
  MAO_LOAN_TYPE_OPTIONS,
  MAO_SOURCE_LABELS,
  MAO_STRATEGY_META,
  buildInitialMaoInputs,
  buildMaoSensitivityMatrix,
  calculateMao,
  fmtMaoMoney,
  fmtMaoShortDelta,
  getLoanPresetForType,
  getMergedMaoDefaults,
  normalizeStrategyKey,
  sanitizeMaoDefaults
} from './maoEngine.js';

const TOKENS = {
  cream: 'var(--cream, #FAF8F4)',
  beige: 'var(--beige, #F2EEE8)',
  white: 'var(--card-bg, #FFFFFF)',
  espresso: 'var(--espresso, #1B130D)',
  burgundy: 'var(--burgundy, #3A1418)',
  burgundyDark: 'var(--secondary-color, #41101B)',
  border: 'var(--border, #E4DDD3)',
  muted: 'var(--muted, #7A6E65)',
  redBg: '#F7ECEE',
  redBorder: 'rgba(138, 43, 43, 0.30)',
  redFg: '#8A2B2B',
  greenBg: '#EEF4F0',
  greenBorder: 'rgba(38, 89, 59, 0.28)',
  greenFg: '#26593B',
  watchBg: '#F4EEEA',
  watchBorder: '#DDD1C7',
  watchFg: '#4A3728'
};

const SERIF = "var(--font-instrument, var(--font-display, 'Cormorant Garamond', Georgia, serif))";
const SANS = "var(--font-sans, 'Montserrat', sans-serif)";

const SOURCE_BADGE_STYLES = {
  property: { bg: '#EEF4F0', fg: '#26593B', border: '#CBE0D2' },
  defaults: { bg: '#F2EEE8', fg: '#5E544C', border: '#E4DDD3' },
  edited: { bg: '#F5EFF0', fg: '#6E2231', border: '#DDBAC0' },
  calculated: { bg: '#F6F3F0', fg: '#7A6E65', border: '#E6DFD9' }
};

function SourceTag({ source }) {
  const key = MAO_SOURCE_LABELS[source] ? source : 'defaults';
  const s = SOURCE_BADGE_STYLES[key] || SOURCE_BADGE_STYLES.defaults;
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '1px 7px',
        borderRadius: '999px',
        backgroundColor: s.bg,
        border: `1px solid ${s.border}`,
        color: s.fg,
        fontFamily: SANS,
        fontSize: '9px',
        fontWeight: 600,
        letterSpacing: '0.04em',
        textTransform: 'lowercase',
        whiteSpace: 'nowrap'
      }}
    >
      {MAO_SOURCE_LABELS[key]}
    </span>
  );
}

function SectionLabel({ children, style = {} }) {
  return (
    <div
      style={{
        fontFamily: SANS,
        fontSize: '10px',
        fontWeight: 700,
        letterSpacing: '0.14em',
        textTransform: 'uppercase',
        color: TOKENS.muted,
        ...style
      }}
    >
      {children}
    </div>
  );
}

function InputField({
  label,
  value,
  onChange,
  source,
  error,
  suffix = '',
  prefix = '',
  step = 'any',
  hint = null,
  disabled = false
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '6px'
        }}
      >
        <label
          style={{
            fontFamily: SANS,
            fontSize: '10.5px',
            fontWeight: 600,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            color: TOKENS.espresso
          }}
        >
          {label}
        </label>
        {source && <SourceTag source={source} />}
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          borderRadius: '10px',
          border: `1px solid ${error ? TOKENS.redFg : TOKENS.border}`,
          backgroundColor: disabled ? TOKENS.beige : '#FFFFFF',
          padding: '0 10px',
          height: '38px'
        }}
      >
        {prefix && (
          <span
            style={{
              fontFamily: SANS,
              fontSize: '12.5px',
              color: TOKENS.muted,
              marginRight: '4px'
            }}
          >
            {prefix}
          </span>
        )}
        <input
          type="number"
          step={step}
          disabled={disabled}
          value={value === null || value === undefined ? '' : value}
          onChange={(e) => {
            const raw = e.target.value;
            onChange(raw === '' ? null : Number(raw));
          }}
          style={{
            width: '100%',
            border: 'none',
            outline: 'none',
            background: 'transparent',
            fontFamily: SANS,
            fontSize: '13px',
            fontWeight: 500,
            color: TOKENS.espresso
          }}
        />
        {suffix && (
          <span
            style={{
              fontFamily: SANS,
              fontSize: '11.5px',
              color: TOKENS.muted,
              marginLeft: '4px',
              whiteSpace: 'nowrap'
            }}
          >
            {suffix}
          </span>
        )}
      </div>
      {error && (
        <span style={{ fontFamily: SANS, fontSize: '11px', color: TOKENS.redFg }}>{error}</span>
      )}
      {!error && hint && (
        <span style={{ fontFamily: SANS, fontSize: '10.5px', color: TOKENS.muted }}>{hint}</span>
      )}
    </div>
  );
}

function fmtSavedDate(iso) {
  if (!iso) return '';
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

export default function MaxOfferSection({
  property = null,
  siteData = null,
  comps = [],
  appraisalArvGrid = null,
  appraisalAsIsGrid = null,
  rawCompValue = null,
  underwriteSummary = null,
  profile = null,
  isActive = true,
  onPropertyUpdate = null,
  onUpdateProfile = null,
  showToast = null
}) {
  const propertyId = property?.id || null;
  const savedAssumptions =
    property?.mao_assumptions && typeof property.mao_assumptions === 'object' && Object.keys(property.mao_assumptions).length > 0
      ? property.mao_assumptions
      : null;

  const [locationData, setLocationData] = useState(null);
  const [strategy, setStrategy] = useState(() =>
    normalizeStrategyKey(savedAssumptions?.strategy || property?.strategy)
  );
  const [inputs, setInputs] = useState(null);
  const [fieldSources, setFieldSources] = useState({});
  const [arvConfidence, setArvConfidence] = useState(null);
  const [fhaLimitInfo, setFhaLimitInfo] = useState(null);
  const [mathOpen, setMathOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [loadedPropertyKey, setLoadedPropertyKey] = useState(null);

  // Pull location snapshot silently if needed for Census median rent fallback
  useEffect(() => {
    if (!propertyId || !isActive) return;
    if (property?.monthly_rent || underwriteSummary?.inputs?.monthlyRent) return;
    let cancelled = false;
    fetch(`/api/investor/location?property_id=${encodeURIComponent(propertyId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json) setLocationData(json);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [propertyId, isActive, property?.monthly_rent, underwriteSummary?.inputs?.monthlyRent]);

  // Fetch saved MAO snapshots history for projected-vs-actual tracking
  const loadHistory = useCallback(async () => {
    if (!propertyId) return;
    try {
      const res = await fetch(`/api/investor/mao?property_id=${encodeURIComponent(propertyId)}`);
      if (!res.ok) return;
      const json = await res.json().catch(() => ({}));
      if (Array.isArray(json.history)) setHistory(json.history);
    } catch {
      // Ignore pre-migration 42P01/network errors cleanly
    }
  }, [propertyId]);

  useEffect(() => {
    if (!propertyId || !isActive) return;
    loadHistory();
  }, [propertyId, isActive, loadHistory]);

  // Initialize inputs when property or key context changes
  const initContextKey = `${propertyId || 'none'}::${property?.updated_at || ''}`;
  useEffect(() => {
    if (!property) return;
    if (loadedPropertyKey === initContextKey && inputs) return;
    const built = buildInitialMaoInputs({
      property,
      siteData,
      comps,
      appraisalArvGrid,
      appraisalAsIsGrid,
      rawCompValue,
      locationData,
      underwriteSummary,
      profile,
      savedAssumptions,
      strategyOverride: savedAssumptions?.strategy || property?.strategy
    });
    setStrategy(built.inputs.strategy);
    setInputs(built.inputs);
    setFieldSources(built.fieldSources);
    setArvConfidence(built.arvConfidence);
    setFhaLimitInfo(built.fhaLimitInfo);
    setLoadedPropertyKey(initContextKey);
  }, [
    property,
    initContextKey,
    loadedPropertyKey,
    inputs,
    siteData,
    comps,
    appraisalArvGrid,
    appraisalAsIsGrid,
    rawCompValue,
    locationData,
    underwriteSummary,
    profile,
    savedAssumptions
  ]);

  // Backfill ARV / rent / flood if async fetches complete before user edits those fields
  useEffect(() => {
    if (!inputs) return;
    setInputs((prev) => {
      if (!prev) return prev;
      let changed = false;
      const next = { ...prev };
      const nextSources = { ...fieldSources };

      const liveArv =
        appraisalArvGrid?.reconciledValue ||
        rawCompValue ||
        appraisalAsIsGrid?.reconciledValue ||
        null;
      if (next.arv == null && liveArv > 0 && nextSources.arv !== 'edited') {
        next.arv = liveArv;
        nextSources.arv = 'property';
        changed = true;
      }

      const fallbackRent =
        locationData?.people_housing?.tract?.median_rent ||
        locationData?.people_housing?.county?.median_rent ||
        null;
      if (next.monthlyRent == null && fallbackRent > 0 && nextSources.monthlyRent !== 'edited') {
        next.monthlyRent = fallbackRent;
        next.rentFallbackLabel = locationData?.people_housing?.tract?.median_rent
          ? 'Census tract median rent estimate'
          : 'County median rent estimate';
        nextSources.monthlyRent = 'property';
        changed = true;
      }

      if (changed) {
        setFieldSources(nextSources);
        return next;
      }
      return prev;
    });
  }, [appraisalArvGrid, rawCompValue, appraisalAsIsGrid, locationData, fieldSources, inputs]);

  // Always refresh ARV confidence summary when comps change
  const liveArvConfidence = useMemo(() => {
    if (arvConfidence && comps.length === 0) return arvConfidence;
    return buildInitialMaoInputs({
      property: property || {},
      siteData,
      comps,
      appraisalArvGrid,
      appraisalAsIsGrid,
      rawCompValue,
      locationData,
      underwriteSummary,
      profile
    }).arvConfidence;
  }, [
    arvConfidence,
    property,
    siteData,
    comps,
    appraisalArvGrid,
    appraisalAsIsGrid,
    rawCompValue,
    locationData,
    underwriteSummary,
    profile
  ]);

  const updateField = (key, value) => {
    setInputs((prev) => ({ ...(prev || {}), [key]: value }));
    setFieldSources((prev) => ({ ...prev, [key]: 'edited' }));
  };

  const handleStrategySwitch = (nextStrat) => {
    const clean = normalizeStrategyKey(nextStrat);
    setStrategy(clean);
    const preset = getMergedMaoDefaults(profile).financingByStrategy?.[clean] || {};
    setInputs((prev) => {
      if (!prev) return prev;
      // Preserve financing if user explicitly edited loan terms, else apply strategy preset
      const applyPreset = fieldSources.loanType !== 'edited';
      return {
        ...prev,
        strategy: clean,
        ...(applyPreset
          ? {
              loanType: preset.loanType,
              ltvPct: preset.ltvPct,
              downPaymentPct: preset.downPaymentPct ?? (100 - (preset.ltvPct || 0)),
              ratePct: preset.ratePct,
              pointsPct: preset.pointsPct,
              termYears: preset.termYears,
              interestOnly: Boolean(preset.interestOnly),
              rehabFinancedPct: preset.rehabFinancedPct || 0
            }
          : {})
      };
    });
  };

  const handleLoanTypeChange = (nextType) => {
    const preset = getLoanPresetForType(nextType, strategy, profile);
    setInputs((prev) => ({
      ...(prev || {}),
      ...preset
    }));
    setFieldSources((prev) => ({
      ...prev,
      loanType: 'edited',
      ltvPct: 'edited',
      downPaymentPct: 'edited',
      ratePct: 'edited',
      pointsPct: 'edited',
      termYears: 'edited'
    }));
  };

  const handleResetToDefaults = () => {
    const rebuilt = buildInitialMaoInputs({
      property: property || {},
      siteData,
      comps,
      appraisalArvGrid,
      appraisalAsIsGrid,
      rawCompValue,
      locationData,
      underwriteSummary,
      profile,
      savedAssumptions: null,
      strategyOverride: strategy
    });
    setInputs(rebuilt.inputs);
    setFieldSources(rebuilt.fieldSources);
    setFhaLimitInfo(rebuilt.fhaLimitInfo);
    if (showToast) showToast('MAO assumptions reset to property + your defaults.');
  };

  const result = useMemo(() => {
    if (!inputs) return null;
    return calculateMao({ strategy, inputs, fieldSources, profile });
  }, [strategy, inputs, fieldSources, profile]);

  const sensitivity = useMemo(() => {
    if (!inputs) return null;
    return buildMaoSensitivityMatrix({ strategy, inputs, fieldSources, profile });
  }, [strategy, inputs, fieldSources, profile]);

  const handleSaveMao = async () => {
    if (!propertyId || !inputs || !result) return;
    setSaving(true);
    try {
      const assumptionsPayload = {
        ...inputs,
        strategy,
        fieldSources
      };
      const resultPayload = {
        ...result,
        arvConfidence: liveArvConfidence,
        saved_at: new Date().toISOString()
      };

      const res = await fetch('/api/investor/mao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          property_id: propertyId,
          strategy,
          arv: inputs.arv,
          asking_price: inputs.askingPrice,
          comps_used: liveArvConfidence?.compsUsed || [],
          assumptions: assumptionsPayload,
          result: resultPayload
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Save failed (HTTP ${res.status})`);
      }

      if (typeof onPropertyUpdate === 'function') {
        onPropertyUpdate({
          ...property,
          mao_assumptions: json.mao_assumptions || assumptionsPayload,
          mao_result: json.mao_result || resultPayload,
          mao_updated_at: json.mao_updated_at || new Date().toISOString()
        });
      }
      await loadHistory();
      if (showToast) showToast('Max Allowable Offer saved with property.');
    } catch (err) {
      if (showToast) showToast(err.message || 'Unable to save MAO right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAsGlobalDefaults = async () => {
    if (!inputs) return;
    setSavingDefaults(true);
    try {
      const currentDefs = getMergedMaoDefaults(profile);
      const nextDefaults = sanitizeMaoDefaults({
        ...currentDefs,
        rehabMode: inputs.rehabMode,
        rehabPerSqft: inputs.rehabPerSqft,
        rehabLumpSum: inputs.rehabLumpSum,
        contingencyPct: inputs.contingencyPct,
        buyClosingPct: inputs.buyClosingPct,
        sellClosingPct: inputs.sellClosingPct,
        monthsHeld: inputs.monthsHeld,
        monthlyInsurance: inputs.monthlyInsurance,
        monthlyFloodInsurance: inputs.monthlyFloodInsurance,
        monthlyUtilities: inputs.monthlyUtilities,
        vacancyPct: inputs.vacancyPct,
        maintenancePct: inputs.maintenancePct,
        capexPct: inputs.capexPct,
        managementPct: inputs.managementPct,
        flipProfitMode: inputs.flipProfitMode,
        flipTargetProfitPct: inputs.flipTargetProfitPct,
        flipMinProfitFloor: inputs.flipMinProfitFloor,
        flipTargetProfitDollar: inputs.flipTargetProfitDollar,
        rentalTargetCocPct: inputs.rentalTargetCocPct,
        rentalMinDscr: inputs.rentalMinDscr,
        brrrrTargetCashLeft: inputs.brrrrTargetCashLeft,
        liveInMaxMonthlyPayment: inputs.liveInMaxMonthlyPayment,
        fha203kRehabThreshold: inputs.fha203kRehabThreshold,
        financingByStrategy: {
          ...currentDefs.financingByStrategy,
          [strategy]: {
            ...(currentDefs.financingByStrategy?.[strategy] || {}),
            loanType: inputs.loanType,
            ltvPct: inputs.ltvPct,
            downPaymentPct: inputs.downPaymentPct,
            ratePct: inputs.ratePct,
            pointsPct: inputs.pointsPct,
            termYears: inputs.termYears,
            interestOnly: inputs.interestOnly,
            rehabFinancedPct: inputs.rehabFinancedPct,
            refiLtvPct: inputs.refiLtvPct,
            refiClosingPct: inputs.refiClosingPct,
            refiRatePct: inputs.refiRatePct,
            refiTermYears: inputs.refiTermYears
          }
        }
      });

      const res = await fetch('/api/investor/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mao_defaults: nextDefaults })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Unable to update profile (HTTP ${res.status})`);
      }
      if (typeof onUpdateProfile === 'function') {
        onUpdateProfile(json);
      }
      if (showToast) showToast('Saved current assumptions as your global MAO defaults.');
    } catch (err) {
      if (showToast) showToast(err.message || 'Unable to save global defaults.');
    } finally {
      setSavingDefaults(false);
    }
  };

  if (!inputs || !result) return null;

  const cardStyle = {
    backgroundColor: TOKENS.white,
    border: `1px solid ${TOKENS.border}`,
    borderRadius: '18px',
    padding: '24px 26px',
    boxShadow: '0 4px 16px rgba(27, 19, 13, 0.03)'
  };

  const activeLoanIsCash = inputs.loanType === 'cash';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
      {/* ================================================================= */}
      {/* 1. HEADER + STRATEGY SWITCHER + PROPERTY CONTEXT                  */}
      {/* ================================================================= */}
      <div style={cardStyle}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '16px',
            marginBottom: '18px'
          }}
        >
          <div>
            <SectionLabel style={{ marginBottom: '6px' }}>
              Max Allowable Offer (MAO)
            </SectionLabel>
            <h2
              style={{
                fontFamily: SERIF,
                fontSize: '28px',
                fontWeight: 400,
                letterSpacing: '-0.015em',
                color: TOKENS.espresso,
                margin: 0
              }}
            >
              Highest offer price to hit your target return
            </h2>
            <p
              style={{
                fontFamily: SANS,
                fontSize: '12.5px',
                color: TOKENS.muted,
                margin: '4px 0 0 0'
              }}
            >
              {[
                property?.address,
                inputs.beds ? `${inputs.beds} bd` : null,
                inputs.baths ? `${inputs.baths} ba` : null,
                inputs.sqft ? `${Number(inputs.sqft).toLocaleString()} sf` : null,
                inputs.yearBuilt ? `Built ${inputs.yearBuilt}` : null,
                inputs.zoningCode ? `Zoning ${inputs.zoningCode}` : null,
                inputs.floodZone ? `Flood ${inputs.floodZone}` : null,
                fhaLimitInfo?.limit ? `FHA cap ${fmtMaoMoney(fhaLimitInfo.limit)}` : null
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>

          {/* Strategy Selector Pills */}
          <div
            style={{
              display: 'inline-flex',
              flexWrap: 'wrap',
              gap: '4px',
              padding: '4px',
              borderRadius: '999px',
              backgroundColor: TOKENS.beige,
              border: `1px solid ${TOKENS.border}`
            }}
          >
            {ALLOWED_MAO_STRATEGIES.map((id) => {
              const selected = strategy === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleStrategySwitch(id)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '999px',
                    border: 'none',
                    backgroundColor: selected ? TOKENS.burgundy : 'transparent',
                    color: selected ? '#FFFFFF' : TOKENS.espresso,
                    fontFamily: SANS,
                    fontSize: '11px',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {MAO_STRATEGY_META[id].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Low-Confidence Comps Warning Banner (ARV-driven strategies) */}
        {(strategy === 'flip' || strategy === 'brrrr') && liveArvConfidence?.isLowConfidence && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              backgroundColor: TOKENS.watchBg,
              border: `1px solid ${TOKENS.watchBorder}`,
              color: TOKENS.watchFg,
              fontFamily: SANS,
              fontSize: '12.5px',
              lineHeight: 1.5,
              marginBottom: '16px'
            }}
          >
            <strong style={{ color: TOKENS.espresso }}>Low-confidence ARV warning:</strong>{' '}
            {liveArvConfidence.reasons.join(' ')} Verify comps in Value &amp; Comps before relying on a precise MAO.
          </div>
        )}

        {/* Strategy / Flood / FHA Flags */}
        {result.flags && result.flags.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '18px' }}>
            {result.flags.map((flag, i) => {
              const isRed = flag.severity === 'red_flag';
              return (
                <div
                  key={i}
                  style={{
                    padding: '10px 14px',
                    borderRadius: '10px',
                    backgroundColor: isRed ? TOKENS.redBg : TOKENS.watchBg,
                    border: `1px solid ${isRed ? TOKENS.redBorder : TOKENS.watchBorder}`,
                    color: isRed ? TOKENS.redFg : TOKENS.watchFg,
                    fontFamily: SANS,
                    fontSize: '12px',
                    fontWeight: 500,
                    lineHeight: 1.45
                  }}
                >
                  {flag.text}
                </div>
              );
            })}
          </div>
        )}

        {/* Missing Required Inputs Prompt (never NaN) */}
        {!result.ready && result.missingInputs && result.missingInputs.length > 0 && (
          <div
            style={{
              padding: '18px 20px',
              borderRadius: '14px',
              backgroundColor: TOKENS.cream,
              border: `1px dashed ${TOKENS.burgundy}`,
              marginBottom: '12px'
            }}
          >
            <div
              style={{
                fontFamily: SERIF,
                fontSize: '20px',
                color: TOKENS.espresso,
                marginBottom: '6px'
              }}
            >
              More data needed to compute {MAO_STRATEGY_META[strategy].label} MAO
            </div>
            <ul
              style={{
                margin: 0,
                paddingLeft: '18px',
                fontFamily: SANS,
                fontSize: '12.5px',
                color: TOKENS.espresso,
                lineHeight: 1.6
              }}
            >
              {result.missingInputs.map((m) => (
                <li key={m.key}>{m.message}</li>
              ))}
            </ul>
          </div>
        )}

        {/* RESULTS SUMMARY STRIP */}
        {result.ready && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: '12px'
            }}
          >
            {/* Primary MAO Box */}
            <div
              style={{
                padding: '16px 18px',
                borderRadius: '14px',
                backgroundColor: TOKENS.burgundy,
                color: '#FFFFFF'
              }}
            >
              <div
                style={{
                  fontFamily: SANS,
                  fontSize: '9.5px',
                  fontWeight: 700,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  opacity: 0.78
                }}
              >
                Max Allowable Offer
              </div>
              <div
                style={{
                  fontFamily: SERIF,
                  fontSize: '32px',
                  fontWeight: 400,
                  marginTop: '6px',
                  lineHeight: 1.1
                }}
              >
                {fmtMaoMoney(result.mao)}
              </div>
              <div
                style={{
                  fontFamily: SANS,
                  fontSize: '11px',
                  opacity: 0.84,
                  marginTop: '4px'
                }}
              >
                {MAO_STRATEGY_META[strategy].label} strategy
              </div>
            </div>

            {/* Asking Price & Gap */}
            <div
              style={{
                padding: '16px 18px',
                borderRadius: '14px',
                backgroundColor:
                  result.gap == null
                    ? TOKENS.cream
                    : result.askExceedsMao
                      ? TOKENS.redBg
                      : TOKENS.greenBg,
                border: `1px solid ${
                  result.gap == null
                    ? TOKENS.border
                    : result.askExceedsMao
                      ? TOKENS.redBorder
                      : TOKENS.greenBorder
                }`
              }}
            >
              <SectionLabel>Asking Price &amp; Gap</SectionLabel>
              <div
                style={{
                  fontFamily: SERIF,
                  fontSize: '26px',
                  color: TOKENS.espresso,
                  marginTop: '6px',
                  lineHeight: 1.15
                }}
              >
                {result.askingPrice ? fmtMaoMoney(result.askingPrice) : 'Not entered'}
              </div>
              <div
                style={{
                  fontFamily: SANS,
                  fontSize: '11.5px',
                  fontWeight: 600,
                  color:
                    result.gap == null
                      ? TOKENS.muted
                      : result.askExceedsMao
                        ? TOKENS.redFg
                        : TOKENS.greenFg,
                  marginTop: '4px'
                }}
              >
                {result.gap == null
                  ? 'Add asking price to see gap'
                  : result.gap < 0
                    ? `${fmtMaoShortDelta(result.gap)} over MAO (${Math.abs(result.gapPct)}%)`
                    : result.gap > 0
                      ? `${fmtMaoShortDelta(result.gap)} below MAO (+${result.gapPct}%)`
                      : 'Asking matches MAO'}
              </div>
            </div>

            {/* Strategy Return Summary */}
            <div
              style={{
                padding: '16px 18px',
                borderRadius: '14px',
                backgroundColor: TOKENS.cream,
                border: `1px solid ${TOKENS.border}`
              }}
            >
              <SectionLabel>{result.summaryMetrics?.primaryReturnLabel || 'Projected Return'}</SectionLabel>
              <div
                style={{
                  fontFamily: SERIF,
                  fontSize: '23px',
                  color: TOKENS.espresso,
                  marginTop: '6px',
                  lineHeight: 1.2
                }}
              >
                {result.summaryMetrics?.primaryReturnValue || '—'}
              </div>
              <div
                style={{
                  fontFamily: SANS,
                  fontSize: '11px',
                  color: TOKENS.muted,
                  marginTop: '4px'
                }}
              >
                Rehab: {fmtMaoMoney(result.rehab?.totalRehab)} (incl. {result.rehab?.contingencyPct}% cont.)
              </div>
            </div>

            {/* 70% Rule Quick-Check */}
            <div
              style={{
                padding: '16px 18px',
                borderRadius: '14px',
                backgroundColor: TOKENS.cream,
                border: `1px solid ${TOKENS.border}`
              }}
            >
              <SectionLabel>70% Rule Quick-Check</SectionLabel>
              <div
                style={{
                  fontFamily: SERIF,
                  fontSize: '26px',
                  color: TOKENS.espresso,
                  marginTop: '6px',
                  lineHeight: 1.15
                }}
              >
                {result.seventyPercentRule != null ? fmtMaoMoney(result.seventyPercentRule) : '—'}
              </div>
              <div
                style={{
                  fontFamily: SANS,
                  fontSize: '11px',
                  color: TOKENS.muted,
                  marginTop: '4px'
                }}
              >
                {result.seventyPercentRule != null
                  ? `70% × ARV − Rehab (${result.mao >= result.seventyPercentRule ? 'above' : 'below'} 70% rule by ${fmtMaoShortDelta(result.mao - result.seventyPercentRule)})`
                  : 'Enter ARV to compare 70% rule'}
              </div>
            </div>
          </div>
        )}

        {/* ACTION BAR */}
        <div
          style={{
            marginTop: '18px',
            paddingTop: '16px',
            borderTop: `1px solid ${TOKENS.border}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setMathOpen((o) => !o)}
              style={{
                padding: '8px 14px',
                borderRadius: '999px',
                border: `1px solid ${TOKENS.border}`,
                backgroundColor: mathOpen ? TOKENS.beige : '#FFFFFF',
                color: TOKENS.espresso,
                fontFamily: SANS,
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              {mathOpen ? 'Hide calculation math ▲' : 'How this was calculated ▼'}
            </button>

            <button
              type="button"
              onClick={handleResetToDefaults}
              style={{
                padding: '8px 14px',
                borderRadius: '999px',
                border: `1px solid ${TOKENS.border}`,
                backgroundColor: '#FFFFFF',
                color: TOKENS.muted,
                fontFamily: SANS,
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Reset to defaults
            </button>

            <button
              type="button"
              onClick={handleSaveAsGlobalDefaults}
              disabled={savingDefaults}
              style={{
                padding: '8px 14px',
                borderRadius: '999px',
                border: `1px solid ${TOKENS.border}`,
                backgroundColor: '#FFFFFF',
                color: TOKENS.espresso,
                fontFamily: SANS,
                fontSize: '11px',
                fontWeight: 600,
                cursor: savingDefaults ? 'wait' : 'pointer'
              }}
            >
              {savingDefaults ? 'Saving defaults…' : 'Save as my global defaults'}
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {property?.mao_updated_at && (
              <span style={{ fontFamily: SANS, fontSize: '11px', color: TOKENS.muted }}>
                Last saved {fmtSavedDate(property.mao_updated_at)}
              </span>
            )}
            <button
              type="button"
              onClick={handleSaveMao}
              disabled={saving || !result.ready || !propertyId}
              style={{
                padding: '9px 18px',
                borderRadius: '999px',
                border: `1px solid ${TOKENS.burgundy}`,
                backgroundColor: saving || !result.ready ? TOKENS.beige : TOKENS.burgundy,
                color: saving || !result.ready ? TOKENS.muted : '#FFFFFF',
                fontFamily: SANS,
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                cursor: saving || !result.ready ? 'not-allowed' : 'pointer'
              }}
            >
              {saving ? 'Saving…' : 'Save MAO to Property'}
            </button>
          </div>
        </div>

        {/* EXPANDABLE "HOW THIS WAS CALCULATED" PANEL */}
        {mathOpen && result.ready && (
          <div
            style={{
              marginTop: '16px',
              padding: '16px 18px',
              borderRadius: '14px',
              backgroundColor: TOKENS.cream,
              border: `1px solid ${TOKENS.border}`
            }}
          >
            <SectionLabel style={{ marginBottom: '10px' }}>
              How this was calculated — Step-by-step algebra &amp; input sources
            </SectionLabel>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {result.steps.map((step, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                    padding: step.isResult ? '10px 12px' : '6px 0',
                    borderRadius: step.isResult ? '10px' : '0',
                    backgroundColor: step.isResult ? '#FFFFFF' : 'transparent',
                    borderTop: step.isResult ? `1.5px solid ${TOKENS.burgundy}` : 'none',
                    borderBottom:
                      !step.isResult && idx < result.steps.length - 1
                        ? `1px solid ${TOKENS.border}`
                        : 'none'
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontFamily: SANS,
                          fontSize: '12.5px',
                          fontWeight: step.isResult ? 700 : 600,
                          color: TOKENS.espresso
                        }}
                      >
                        {step.label}
                      </span>
                      <SourceTag source={step.source} />
                    </div>
                    <span style={{ fontFamily: SANS, fontSize: '11px', color: TOKENS.muted }}>
                      {step.formula}
                    </span>
                  </div>
                  <div
                    style={{
                      fontFamily: SANS,
                      fontSize: step.isResult ? '15px' : '13px',
                      fontWeight: 700,
                      color: step.isResult
                        ? TOKENS.burgundy
                        : step.value < 0
                          ? TOKENS.redFg
                          : TOKENS.espresso
                    }}
                  >
                    {step.value != null ? fmtMaoMoney(step.value) : '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* 2. EDITABLE ASSUMPTIONS FORM (LIVE RECALCULATION)                 */}
      {/* ================================================================= */}
      <div style={cardStyle}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            flexWrap: 'wrap',
            gap: '8px',
            marginBottom: '18px'
          }}
        >
          <h3 style={{ fontFamily: SERIF, fontSize: '23px', margin: 0, color: TOKENS.espresso }}>
            Assumptions &amp; Targets
          </h3>
          <span style={{ fontFamily: SANS, fontSize: '11.5px', color: TOKENS.muted }}>
            Live recalculation · Every field shows whether it came from property, your defaults, or your edit
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
          {/* Group A: Property & Valuation + Strategy Target */}
          <div>
            <SectionLabel style={{ marginBottom: '10px' }}>
              Valuation, Asking &amp; {MAO_STRATEGY_META[strategy].label} Target
            </SectionLabel>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
                gap: '14px'
              }}
            >
              <InputField
                label="Asking price"
                prefix="$"
                value={inputs.askingPrice}
                onChange={(v) => updateField('askingPrice', v)}
                source={fieldSources.askingPrice}
                error={result.validationErrors?.askingPrice}
              />
              <InputField
                label="ARV / Est. value"
                prefix="$"
                value={inputs.arv}
                onChange={(v) => updateField('arv', v)}
                source={fieldSources.arv}
                error={result.validationErrors?.arv}
                hint={liveArvConfidence?.compCount > 0 ? `${liveArvConfidence.compCount} comps (${liveArvConfidence.level} confidence)` : null}
              />

              {strategy === 'flip' && (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ fontFamily: SANS, fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', color: TOKENS.espresso }}>
                        Target profit mode
                      </label>
                    </div>
                    <div
                      style={{
                        display: 'inline-flex',
                        padding: '3px',
                        borderRadius: '10px',
                        backgroundColor: TOKENS.beige,
                        border: `1px solid ${TOKENS.border}`,
                        height: '38px',
                        boxSizing: 'border-box'
                      }}
                    >
                      {[
                        { id: 'pct', label: '% of ARV' },
                        { id: 'dollar', label: 'Fixed $' }
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateField('flipProfitMode', opt.id)}
                          style={{
                            flex: 1,
                            border: 'none',
                            borderRadius: '7px',
                            backgroundColor: inputs.flipProfitMode === opt.id ? TOKENS.burgundy : 'transparent',
                            color: inputs.flipProfitMode === opt.id ? '#FFFFFF' : TOKENS.espresso,
                            fontFamily: SANS,
                            fontSize: '11px',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {inputs.flipProfitMode === 'dollar' ? (
                    <InputField
                      label="Target profit ($)"
                      prefix="$"
                      value={inputs.flipTargetProfitDollar}
                      onChange={(v) => updateField('flipTargetProfitDollar', v)}
                      source={fieldSources.flipTargetProfitDollar}
                      error={result.validationErrors?.flipTargetProfitDollar}
                    />
                  ) : (
                    <>
                      <InputField
                        label="Target profit (%)"
                        suffix="% ARV"
                        value={inputs.flipTargetProfitPct}
                        onChange={(v) => updateField('flipTargetProfitPct', v)}
                        source={fieldSources.flipTargetProfitPct}
                        error={result.validationErrors?.flipTargetProfitPct}
                      />
                      <InputField
                        label="Min profit floor ($)"
                        prefix="$"
                        value={inputs.flipMinProfitFloor}
                        onChange={(v) => updateField('flipMinProfitFloor', v)}
                        source={fieldSources.flipMinProfitFloor}
                        error={result.validationErrors?.flipMinProfitFloor}
                      />
                    </>
                  )}
                </>
              )}

              {strategy === 'rental' && (
                <>
                  <InputField
                    label="Target Cash-on-Cash"
                    suffix="%"
                    value={inputs.rentalTargetCocPct}
                    onChange={(v) => updateField('rentalTargetCocPct', v)}
                    source={fieldSources.rentalTargetCocPct}
                    error={result.validationErrors?.rentalTargetCocPct}
                  />
                  <InputField
                    label="Min DSCR"
                    suffix="x"
                    step="0.05"
                    value={inputs.rentalMinDscr}
                    onChange={(v) => updateField('rentalMinDscr', v)}
                    source={fieldSources.rentalMinDscr}
                    error={result.validationErrors?.rentalMinDscr}
                  />
                </>
              )}

              {strategy === 'brrrr' && (
                <InputField
                  label="Target cash left in deal"
                  prefix="$"
                  value={inputs.brrrrTargetCashLeft}
                  onChange={(v) => updateField('brrrrTargetCashLeft', v)}
                  source={fieldSources.brrrrTargetCashLeft}
                  error={result.validationErrors?.brrrrTargetCashLeft}
                />
              )}

              {strategy === 'live_in' && (
                <>
                  <InputField
                    label="Max monthly payment"
                    prefix="$"
                    suffix="/mo"
                    value={inputs.liveInMaxMonthlyPayment}
                    onChange={(v) => updateField('liveInMaxMonthlyPayment', v)}
                    source={fieldSources.liveInMaxMonthlyPayment}
                    error={result.validationErrors?.liveInMaxMonthlyPayment}
                  />
                  <InputField
                    label="203(k) rehab threshold"
                    prefix="$"
                    value={inputs.fha203kRehabThreshold}
                    onChange={(v) => updateField('fha203kRehabThreshold', v)}
                    source={fieldSources.fha203kRehabThreshold}
                    error={result.validationErrors?.fha203kRehabThreshold}
                    hint={`Limited 203(k) default: ${fmtMaoMoney(DEFAULT_MAO_GLOBAL_DEFAULTS.fha203kRehabThreshold)}`}
                  />
                </>
              )}
            </div>
          </div>

          {/* Group B: Rehab & Closing Costs */}
          <div>
            <SectionLabel style={{ marginBottom: '10px' }}>Rehab &amp; Closing Costs</SectionLabel>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                gap: '14px'
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <label style={{ fontFamily: SANS, fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', color: TOKENS.espresso }}>
                  Rehab entry mode
                </label>
                <div
                  style={{
                    display: 'inline-flex',
                    padding: '3px',
                    borderRadius: '10px',
                    backgroundColor: TOKENS.beige,
                    border: `1px solid ${TOKENS.border}`,
                    height: '38px',
                    boxSizing: 'border-box'
                  }}
                >
                  {[
                    { id: 'per_sqft', label: '$/sqft' },
                    { id: 'lump_sum', label: 'Lump sum' }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateField('rehabMode', opt.id)}
                      style={{
                        flex: 1,
                        border: 'none',
                        borderRadius: '7px',
                        backgroundColor: inputs.rehabMode === opt.id ? TOKENS.burgundy : 'transparent',
                        color: inputs.rehabMode === opt.id ? '#FFFFFF' : TOKENS.espresso,
                        fontFamily: SANS,
                        fontSize: '11px',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {inputs.rehabMode === 'per_sqft' ? (
                <>
                  <InputField
                    label="Living sqft"
                    suffix="sf"
                    value={inputs.sqft}
                    onChange={(v) => updateField('sqft', v)}
                    source={fieldSources.sqft}
                    error={result.validationErrors?.sqft}
                  />
                  <InputField
                    label="Rehab $/sqft"
                    prefix="$"
                    suffix="/sf"
                    value={inputs.rehabPerSqft}
                    onChange={(v) => updateField('rehabPerSqft', v)}
                    source={fieldSources.rehabPerSqft}
                    error={result.validationErrors?.rehabPerSqft}
                  />
                </>
              ) : (
                <InputField
                  label="Rehab lump sum"
                  prefix="$"
                  value={inputs.rehabLumpSum}
                  onChange={(v) => updateField('rehabLumpSum', v)}
                  source={fieldSources.rehabLumpSum}
                  error={result.validationErrors?.rehabLumpSum}
                />
              )}

              <InputField
                label="Contingency"
                suffix="%"
                value={inputs.contingencyPct}
                onChange={(v) => updateField('contingencyPct', v)}
                source={fieldSources.contingencyPct}
                error={result.validationErrors?.contingencyPct}
              />
              <InputField
                label="Buy closing"
                suffix="%"
                value={inputs.buyClosingPct}
                onChange={(v) => updateField('buyClosingPct', v)}
                source={fieldSources.buyClosingPct}
                error={result.validationErrors?.buyClosingPct}
              />
              {strategy === 'flip' && (
                <InputField
                  label="Sell closing (incl. agent)"
                  suffix="%"
                  value={inputs.sellClosingPct}
                  onChange={(v) => updateField('sellClosingPct', v)}
                  source={fieldSources.sellClosingPct}
                  error={result.validationErrors?.sellClosingPct}
                />
              )}
            </div>
          </div>

          {/* Group C: Holding & Flood */}
          <div>
            <SectionLabel style={{ marginBottom: '10px' }}>
              Holding, Property Taxes, Insurance{inputs.isHighRiskFlood ? ' & Flood (AE/VE)' : ''} &amp; HOA
            </SectionLabel>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                gap: '14px'
              }}
            >
              {(strategy === 'flip' || strategy === 'brrrr') && (
                <InputField
                  label="Months held"
                  suffix="mo"
                  value={inputs.monthsHeld}
                  onChange={(v) => updateField('monthsHeld', v)}
                  source={fieldSources.monthsHeld}
                  error={result.validationErrors?.monthsHeld}
                />
              )}
              <InputField
                label="Monthly taxes"
                prefix="$"
                suffix="/mo"
                value={inputs.monthlyTaxes}
                onChange={(v) => updateField('monthlyTaxes', v)}
                source={fieldSources.monthlyTaxes}
                error={result.validationErrors?.monthlyTaxes}
              />
              <InputField
                label="Monthly insurance"
                prefix="$"
                suffix="/mo"
                value={inputs.monthlyInsurance}
                onChange={(v) => updateField('monthlyInsurance', v)}
                source={fieldSources.monthlyInsurance}
                error={result.validationErrors?.monthlyInsurance}
              />
              {inputs.isHighRiskFlood && (
                <InputField
                  label={`Flood ins. (${inputs.floodZone || 'SFHA'})`}
                  prefix="$"
                  suffix="/mo"
                  value={inputs.monthlyFloodInsurance}
                  onChange={(v) => updateField('monthlyFloodInsurance', v)}
                  source={fieldSources.monthlyFloodInsurance}
                  error={result.validationErrors?.monthlyFloodInsurance}
                />
              )}
              {(strategy === 'flip' || strategy === 'brrrr') && (
                <InputField
                  label="Monthly utilities"
                  prefix="$"
                  suffix="/mo"
                  value={inputs.monthlyUtilities}
                  onChange={(v) => updateField('monthlyUtilities', v)}
                  source={fieldSources.monthlyUtilities}
                  error={result.validationErrors?.monthlyUtilities}
                />
              )}
              <InputField
                label="Monthly HOA"
                prefix="$"
                suffix="/mo"
                value={inputs.monthlyHoa}
                onChange={(v) => updateField('monthlyHoa', v)}
                source={fieldSources.monthlyHoa}
                error={result.validationErrors?.monthlyHoa}
              />
            </div>
          </div>

          {/* Group D: Financing */}
          <div>
            <SectionLabel style={{ marginBottom: '10px' }}>Financing Terms</SectionLabel>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                gap: '14px'
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ fontFamily: SANS, fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', color: TOKENS.espresso }}>
                    Loan type
                  </label>
                  <SourceTag source={fieldSources.loanType || 'defaults'} />
                </div>
                <select
                  value={strategy === 'live_in' ? 'fha' : inputs.loanType}
                  disabled={strategy === 'live_in'}
                  onChange={(e) => handleLoanTypeChange(e.target.value)}
                  style={{
                    height: '38px',
                    borderRadius: '10px',
                    border: `1px solid ${TOKENS.border}`,
                    backgroundColor: strategy === 'live_in' ? TOKENS.beige : '#FFFFFF',
                    padding: '0 10px',
                    fontFamily: SANS,
                    fontSize: '12.5px',
                    fontWeight: 500,
                    color: TOKENS.espresso
                  }}
                >
                  {MAO_LOAN_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {strategy === 'live_in' ? (
                <InputField
                  label="Down payment (FHA)"
                  suffix="%"
                  value={inputs.downPaymentPct}
                  onChange={(v) => updateField('downPaymentPct', v)}
                  source={fieldSources.downPaymentPct}
                  error={result.validationErrors?.downPaymentPct}
                />
              ) : (
                <InputField
                  label="LTV"
                  suffix="%"
                  value={activeLoanIsCash ? 0 : inputs.ltvPct}
                  disabled={activeLoanIsCash}
                  onChange={(v) => updateField('ltvPct', v)}
                  source={fieldSources.ltvPct}
                  error={result.validationErrors?.ltvPct}
                />
              )}

              <InputField
                label="Interest rate"
                suffix="%"
                value={activeLoanIsCash ? 0 : inputs.ratePct}
                disabled={activeLoanIsCash}
                onChange={(v) => updateField('ratePct', v)}
                source={fieldSources.ratePct}
                error={result.validationErrors?.ratePct}
              />
              <InputField
                label="Loan points"
                suffix="%"
                value={activeLoanIsCash ? 0 : inputs.pointsPct}
                disabled={activeLoanIsCash}
                onChange={(v) => updateField('pointsPct', v)}
                source={fieldSources.pointsPct}
                error={result.validationErrors?.pointsPct}
              />
              <InputField
                label="Term (years)"
                suffix="yr"
                value={activeLoanIsCash ? 0 : inputs.termYears}
                disabled={activeLoanIsCash}
                onChange={(v) => updateField('termYears', v)}
                source={fieldSources.termYears}
                error={result.validationErrors?.termYears}
              />

              {strategy === 'brrrr' && (
                <>
                  <InputField
                    label="Refi LTV"
                    suffix="%"
                    value={inputs.refiLtvPct}
                    onChange={(v) => updateField('refiLtvPct', v)}
                    source={fieldSources.refiLtvPct}
                    error={result.validationErrors?.refiLtvPct}
                  />
                  <InputField
                    label="Refi closing"
                    suffix="%"
                    value={inputs.refiClosingPct}
                    onChange={(v) => updateField('refiClosingPct', v)}
                    source={fieldSources.refiClosingPct}
                    error={result.validationErrors?.refiClosingPct}
                  />
                </>
              )}
            </div>
          </div>

          {/* Group E: Rental Income & Operating Expenses */}
          {(strategy === 'rental' || strategy === 'brrrr') && (
            <div>
              <SectionLabel style={{ marginBottom: '10px' }}>
                Rental Income &amp; Operating Expenses
              </SectionLabel>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                  gap: '14px'
                }}
              >
                <InputField
                  label="Monthly rent"
                  prefix="$"
                  suffix="/mo"
                  value={inputs.monthlyRent}
                  onChange={(v) => {
                    setInputs((prev) => ({ ...(prev || {}), monthlyRent: v, rentFallbackLabel: null }));
                    setFieldSources((prev) => ({ ...prev, monthlyRent: 'edited' }));
                  }}
                  source={fieldSources.monthlyRent}
                  error={result.validationErrors?.monthlyRent}
                  hint={inputs.rentFallbackLabel}
                />
                <InputField
                  label="Vacancy"
                  suffix="%"
                  value={inputs.vacancyPct}
                  onChange={(v) => updateField('vacancyPct', v)}
                  source={fieldSources.vacancyPct}
                  error={result.validationErrors?.vacancyPct}
                />
                <InputField
                  label="Maintenance"
                  suffix="%"
                  value={inputs.maintenancePct}
                  onChange={(v) => updateField('maintenancePct', v)}
                  source={fieldSources.maintenancePct}
                  error={result.validationErrors?.maintenancePct}
                />
                <InputField
                  label="CapEx"
                  suffix="%"
                  value={inputs.capexPct}
                  onChange={(v) => updateField('capexPct', v)}
                  source={fieldSources.capexPct}
                  error={result.validationErrors?.capexPct}
                />
                <InputField
                  label="Management"
                  suffix="%"
                  value={inputs.managementPct}
                  onChange={(v) => updateField('managementPct', v)}
                  source={fieldSources.managementPct}
                  error={result.validationErrors?.managementPct}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 3. SENSITIVITY TABLE (ARV -10%..+10% x REHAB base..+30%)          */}
      {/* ================================================================= */}
      {sensitivity && sensitivity.hasArv && (
        <div style={cardStyle}>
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
            <div>
              <h3 style={{ fontFamily: SERIF, fontSize: '23px', margin: 0, color: TOKENS.espresso }}>
                MAO Sensitivity Matrix (ARV vs. Rehab)
              </h3>
              <p style={{ fontFamily: SANS, fontSize: '12px', color: TOKENS.muted, margin: '4px 0 0 0' }}>
                Cells shaded red where asking price ({sensitivity.askingPrice ? fmtMaoMoney(sensitivity.askingPrice) : '—'}) exceeds MAO; green where asking price fits under MAO.
              </p>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'separate',
                borderSpacing: '6px',
                fontFamily: SANS,
                fontSize: '12px'
              }}
            >
              <thead>
                <tr>
                  <th
                    style={{
                      textAlign: 'left',
                      padding: '8px 10px',
                      fontSize: '10px',
                      letterSpacing: '0.1em',
                      textTransform: 'uppercase',
                      color: TOKENS.muted
                    }}
                  >
                    ARV ↓ / Rehab →
                  </th>
                  {sensitivity.rehabCols.map((col) => (
                    <th
                      key={col.offsetPct}
                      style={{
                        textAlign: 'center',
                        padding: '8px 10px',
                        fontSize: '10.5px',
                        fontWeight: 700,
                        color: TOKENS.espresso,
                        backgroundColor: TOKENS.beige,
                        borderRadius: '8px'
                      }}
                    >
                      <div>{col.label}</div>
                      <div style={{ fontSize: '10px', fontWeight: 500, color: TOKENS.muted }}>
                        {fmtMaoMoney(col.scenarioRehabTotal)}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sensitivity.rows.map((row) => (
                  <tr key={row.offsetPct}>
                    <td
                      style={{
                        padding: '10px 12px',
                        fontWeight: row.isBaseRow ? 700 : 600,
                        color: TOKENS.espresso,
                        backgroundColor: row.isBaseRow ? TOKENS.beige : TOKENS.cream,
                        borderRadius: '8px',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <div>{row.label}</div>
                      <div style={{ fontSize: '10px', fontWeight: 500, color: TOKENS.muted }}>
                        {fmtMaoMoney(row.scenarioArv)}
                      </div>
                    </td>
                    {row.cells.map((cell, ci) => {
                      const hasAsk = sensitivity.askingPrice > 0 && cell.mao != null;
                      const over = cell.askExceedsMao;
                      const cellBg = !hasAsk
                        ? TOKENS.cream
                        : over
                          ? TOKENS.redBg
                          : TOKENS.greenBg;
                      const cellFg = !hasAsk
                        ? TOKENS.espresso
                        : over
                          ? TOKENS.redFg
                          : TOKENS.greenFg;
                      const cellBorder = cell.isBaseCell
                        ? `2px solid ${TOKENS.burgundy}`
                        : `1px solid ${!hasAsk ? TOKENS.border : over ? TOKENS.redBorder : TOKENS.greenBorder}`;

                      return (
                        <td
                          key={ci}
                          style={{
                            textAlign: 'center',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            backgroundColor: cellBg,
                            color: cellFg,
                            border: cellBorder,
                            fontWeight: cell.isBaseCell ? 700 : 600,
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {cell.mao != null ? fmtMaoMoney(cell.mao) : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 4. SAVED MAO SNAPSHOTS & DISCLAIMER                               */}
      {/* ================================================================= */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '4px 4px 8px 4px'
        }}
      >
        <div style={{ fontFamily: SANS, fontSize: '11.5px', color: TOKENS.muted }}>
          {MAO_DISCLAIMER}
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={() => setHistoryOpen((o) => !o)}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              fontFamily: SANS,
              fontSize: '11.5px',
              fontWeight: 600,
              color: TOKENS.burgundy,
              cursor: 'pointer',
              textDecoration: 'underline'
            }}
          >
            {historyOpen ? 'Hide saved MAO history' : `View ${history.length} saved MAO snapshot${history.length === 1 ? '' : 's'}`}
          </button>
        )}
      </div>

      {historyOpen && history.length > 0 && (
        <div style={cardStyle}>
          <SectionLabel style={{ marginBottom: '10px' }}>
            Timestamped MAO Snapshots (Compare projections vs. actual outcomes)
          </SectionLabel>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {history.map((snap) => (
              <div
                key={snap.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  backgroundColor: TOKENS.cream,
                  border: `1px solid ${TOKENS.border}`,
                  fontFamily: SANS,
                  fontSize: '12px'
                }}
              >
                <div>
                  <strong style={{ color: TOKENS.espresso }}>
                    {MAO_STRATEGY_META[snap.strategy]?.label || snap.strategy} · MAO {fmtMaoMoney(snap.result?.mao)}
                  </strong>
                  <span style={{ color: TOKENS.muted, marginLeft: '10px' }}>
                    ARV {fmtMaoMoney(snap.arv)} · Ask {fmtMaoMoney(snap.asking_price)} · {Array.isArray(snap.comps_used) ? snap.comps_used.length : 0} comps
                  </span>
                </div>
                <span style={{ color: TOKENS.muted, fontSize: '11px' }}>
                  {fmtSavedDate(snap.created_at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
