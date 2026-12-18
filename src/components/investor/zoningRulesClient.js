import { useEffect, useMemo, useState } from 'react';
import { resolveRules, normalizeZoningCode } from './setbackRules.js';

/**
 * Setback rules for any property:
 *  1. our typed-in library (checked by hand, city by city);
 *  2. otherwise the rules Claude read from that city's code, saved once per city + district;
 *  3. otherwise, the first time a district comes up, read it now (about a minute).
 */

const API = '/api/investor/zoning-rules';
const memo = new Map();

function revive(rules) {
  if (!rules || !Array.isArray(rules.bands)) return rules;
  return { ...rules, bands: rules.bands.map(([max, c, f]) => [max == null ? Infinity : max, c, f ?? null]) };
}

/** Turn a saved AI answer into the same object resolveRules returns. */
export function rulesFromSaved(saved, { municipality, zoningCode }) {
  if (!saved || saved.status !== 'ok' || !saved.rules) return null;
  return { city: municipality, code: normalizeZoningCode(zoningCode), covered: true, source: 'ai', readAt: saved.updatedAt || null, ...revive(saved.rules) };
}

export async function fetchSavedRules({ municipality, zoningCode }) {
  const key = `${municipality}|${normalizeZoningCode(zoningCode)}`;
  if (memo.has(key)) return memo.get(key);
  const qs = new URLSearchParams({ municipality, code: zoningCode });
  const res = await fetch(`${API}?${qs}`, { credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Couldn\u2019t load the zoning rules.');
  if (data.status && data.status !== 'none') memo.set(key, data);
  return data;
}

export async function readRulesFromCode({ municipality, zoningCode, county, refresh = false }) {
  const res = await fetch(API, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ municipality, code: zoningCode, county, refresh })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Couldn\u2019t read the city code.');
  memo.set(`${municipality}|${normalizeZoningCode(zoningCode)}`, data);
  return data;
}

/** Library first, then saved AI rules (never starts a new read). For the assistant. */
export async function loadRulesQuiet({ municipality, zoningCode, subdivision }) {
  const lib = resolveRules({ municipality, zoningCode, subdivision });
  if (lib?.covered || !municipality || !zoningCode) return lib;
  try {
    return rulesFromSaved(await fetchSavedRules({ municipality, zoningCode }), { municipality, zoningCode }) || lib;
  } catch (e) { return lib; }
}

/**
 * Hook for the Site & zoning tab.
 * status: 'library' | 'saved' | 'checking' | 'reading' | 'not_found' | 'error' | 'missing'
 */
export function useZoningRules({ municipality, zoningCode, subdivision, county, canRead = true }) {
  const lib = useMemo(() => resolveRules({ municipality, zoningCode, subdivision }), [municipality, zoningCode, subdivision]);
  const [st, setSt] = useState({ status: 'missing', rules: null, message: null });
  const [nonce, setNonce] = useState(0);
  const [refresh, setRefresh] = useState(false);

  useEffect(() => {
    if (lib?.covered) { setSt({ status: 'library', rules: lib, message: null }); return undefined; }
    if (!municipality || !zoningCode) { setSt({ status: 'missing', rules: null, message: null }); return undefined; }
    let alive = true;
    (async () => {
      try {
        let saved = null;
        if (!refresh) {
          setSt({ status: 'checking', rules: null, message: null });
          saved = await fetchSavedRules({ municipality, zoningCode });
        }
        if (!alive) return;
        if (!saved || saved.status === 'none') {
          if (!canRead) { setSt({ status: 'missing', rules: null, message: null }); return; }
          setSt({ status: 'reading', rules: null, message: null });
          saved = await readRulesFromCode({ municipality, zoningCode, county, refresh });
          if (!alive) return;
        }
        const rules = rulesFromSaved(saved, { municipality, zoningCode });
        if (rules) setSt({ status: 'saved', rules, message: null });
        else setSt({ status: 'not_found', rules: null, message: saved?.reason || null });
      } catch (e) {
        if (alive) setSt({ status: 'error', rules: null, message: e.message });
      } finally {
        if (alive) setRefresh(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, municipality, zoningCode, county, canRead, nonce]);

  const reread = () => { setRefresh(true); setNonce((n) => n + 1); };
  const rules = st.rules || lib;
  return { rules, status: st.status, message: st.message, reread };
}
