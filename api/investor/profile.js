import { getUserFromSession } from '../_lib/session.js';
import { getDb, parseJsonbObject, sendSafeApiError } from '../_lib/db.js';
import {
  DEFAULT_COMP_FILTERS,
  sanitizeProfileCompFilters
} from '../../src/components/investor/compSearchLogic.js';
import { sanitizeFinancingOverrides } from '../../src/config/financing.js';
import { DEFAULT_MAO_GLOBAL_DEFAULTS, sanitizeMaoDefaults } from '../../src/components/investor/maoEngine.js';

export const ALLOWED_CREDIT_TIERS = [
  '760+',
  '740-759',
  '720-739',
  '700-719',
  '680-699',
  '660-679',
  '640-659',
  'below 640'
];

export const DEFAULT_RATE_SHEET = {
  conventional_investment: {
    base_rate: 7.0,
    adjustments: {
      '760+': 0,
      '740-759': 0,
      '720-739': 0,
      '700-719': 0,
      '680-699': 0,
      '660-679': 0,
      '640-659': 0,
      'below 640': 0
    },
    note: "Enter your lender's quotes"
  },
  conventional_primary: {
    base_rate: 6.5,
    adjustments: {
      '760+': 0,
      '740-759': 0,
      '720-739': 0,
      '700-719': 0,
      '680-699': 0,
      '660-679': 0,
      '640-659': 0,
      'below 640': 0
    },
    note: "Enter your lender's quotes"
  },
  fha: {
    base_rate: 6.25,
    adjustments: {
      '760+': 0,
      '740-759': 0,
      '720-739': 0,
      '700-719': 0,
      '680-699': 0,
      '660-679': 0,
      '640-659': 0,
      'below 640': 0
    },
    note: "Enter your lender's quotes"
  },
  dscr: {
    base_rate: 7.75,
    adjustments: {
      '760+': 0,
      '740-759': 0,
      '720-739': 0,
      '700-719': 0,
      '680-699': 0,
      '660-679': 0,
      '640-659': 0,
      'below 640': 0
    },
    note: "Enter your lender's quotes"
  },
  hard_money: {
    base_rate: 10.5,
    adjustments: {
      '760+': 0,
      '740-759': 0,
      '720-739': 0,
      '700-719': 0,
      '680-699': 0,
      '660-679': 0,
      '640-659': 0,
      'below 640': 0
    },
    note: "Enter your lender's quotes"
  }
};

export const DEFAULT_VALUATION_DEFAULTS = {
  sizeFactor: 0.5,
  bedAdjustment: 10000,
  bathAdjustment: 7500,
  poolAdjustment: 25000,
  garageAdjustment: 10000,
  waterfrontAdjustment: 50000,
  lotSqftAdjustment: 5,
  ageAdjustmentPerYear: 1000,
  timeTrendMonthlyPct: 0.003,
  comp_search_filters: { ...DEFAULT_COMP_FILTERS }
};

export function getDefaultProfile(email = '') {
  return {
    owner_email: email,
    credit_tier: '740-759',
    liquid_cash: 100000,
    reserve_months: 6,
    rate_sheet: DEFAULT_RATE_SHEET,
    valuation_defaults: DEFAULT_VALUATION_DEFAULTS,
    financing_overrides: {},
    mao_defaults: DEFAULT_MAO_GLOBAL_DEFAULTS,
    is_default: true
  };
}

export default async function handler(req, res) {
  try {
    const user = await getUserFromSession(req);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const sql = getDb();
    const cleanEmail = (user.email || '').trim().toLowerCase();

    // GET: Retrieve buying profile
    if (req.method === 'GET' && user.guest && !user.share_financing) {
      return res.status(200).json(getDefaultProfile(cleanEmail));
    }
    if (req.method === 'GET') {
      try {
        let profile;
        try {
          const rows = await sql`
            SELECT
              owner_email,
              credit_tier,
              liquid_cash,
              reserve_months,
              rate_sheet,
              valuation_defaults,
              financing_overrides,
              mao_defaults,
              updated_at
            FROM investor_profile
            WHERE lower(owner_email) = ${cleanEmail}
            LIMIT 1
          `;
          if (rows.length > 0) profile = rows[0];
        } catch (colErr) {
          if (colErr.code === '42703') {
            try {
              const rows = await sql`
                SELECT
                  owner_email,
                  credit_tier,
                  liquid_cash,
                  reserve_months,
                  rate_sheet,
                  valuation_defaults,
                  financing_overrides,
                  updated_at
                FROM investor_profile
                WHERE lower(owner_email) = ${cleanEmail}
                LIMIT 1
              `;
              if (rows.length > 0) profile = rows[0];
            } catch (colErr1b) {
              if (colErr1b.code === '42703') {
                const rows = await sql`
                  SELECT
                    owner_email,
                    credit_tier,
                    liquid_cash,
                    reserve_months,
                    rate_sheet,
                    valuation_defaults,
                    updated_at
                  FROM investor_profile
                  WHERE lower(owner_email) = ${cleanEmail}
                  LIMIT 1
                `;
                if (rows.length > 0) profile = rows[0];
              } else {
                throw colErr1b;
              }
            }
          } else {
            throw colErr;
          }
        }

        if (!profile) {
          return res.status(200).json(getDefaultProfile(cleanEmail));
        }

        // Ensure rate_sheet, valuation_defaults, and financing_overrides are clean objects
        const rawRateSheet = parseJsonbObject(profile.rate_sheet, { stripNumericKeys: true });
        const rawValDefaults = parseJsonbObject(profile.valuation_defaults, { stripNumericKeys: true });
        const rawFinOverrides = parseJsonbObject(profile.financing_overrides, { stripNumericKeys: true });
        const rawMaoDefaults = parseJsonbObject(profile.mao_defaults, { stripNumericKeys: true });

        const mergedRateSheet = {
          ...DEFAULT_RATE_SHEET,
          ...rawRateSheet
        };
        const cleanFinancingOverrides = sanitizeFinancingOverrides(
          Object.keys(rawFinOverrides).length > 0 ? rawFinOverrides : (rawValDefaults.financing_overrides || {})
        );
        const cleanMaoDefaults = sanitizeMaoDefaults(
          Object.keys(rawMaoDefaults).length > 0 ? rawMaoDefaults : (rawValDefaults.mao_defaults || {})
        );
        const mergedValuationDefaults = {
          ...DEFAULT_VALUATION_DEFAULTS,
          ...rawValDefaults,
          comp_search_filters: sanitizeProfileCompFilters(
            rawValDefaults.comp_search_filters
          ),
          financing_overrides: cleanFinancingOverrides,
          mao_defaults: cleanMaoDefaults
        };

        return res.status(200).json({
          owner_email: profile.owner_email,
          credit_tier: profile.credit_tier,
          liquid_cash: Number(profile.liquid_cash) || 0,
          reserve_months: Number(profile.reserve_months) || 6,
          rate_sheet: mergedRateSheet,
          valuation_defaults: mergedValuationDefaults,
          financing_overrides: cleanFinancingOverrides,
          mao_defaults: cleanMaoDefaults,
          updated_at: profile.updated_at
        });
      } catch (dbErr) {
        console.warn('investor_profile query failed, returning default profile:', dbErr.message);
        return res.status(200).json(getDefaultProfile(cleanEmail));
      }
    }

    // PUT: Update buying profile (supports full or partial updates)
    if (req.method === 'PUT') {
      const body = req.body || {};

      let existingRow = null;
      try {
        const existingRows = await sql`
          SELECT credit_tier, liquid_cash, reserve_months, rate_sheet, valuation_defaults, financing_overrides, mao_defaults
          FROM investor_profile
          WHERE lower(owner_email) = ${cleanEmail}
          LIMIT 1
        `;
        if (existingRows.length > 0) existingRow = existingRows[0];
      } catch {
        try {
          const existingRows = await sql`
            SELECT credit_tier, liquid_cash, reserve_months, rate_sheet, valuation_defaults, financing_overrides
            FROM investor_profile
            WHERE lower(owner_email) = ${cleanEmail}
            LIMIT 1
          `;
          if (existingRows.length > 0) existingRow = existingRows[0];
        } catch {
          try {
            const existingRows = await sql`
              SELECT credit_tier, liquid_cash, reserve_months, rate_sheet, valuation_defaults
              FROM investor_profile
              WHERE lower(owner_email) = ${cleanEmail}
              LIMIT 1
            `;
            if (existingRows.length > 0) existingRow = existingRows[0];
          } catch {
            // column or table may not exist yet; handled below
          }
        }
      }

      const creditTier = body.credit_tier && ALLOWED_CREDIT_TIERS.includes(body.credit_tier)
        ? body.credit_tier
        : (existingRow?.credit_tier && ALLOWED_CREDIT_TIERS.includes(existingRow.credit_tier)
            ? existingRow.credit_tier
            : '740-759');

      const liquidCash = body.liquid_cash != null && !isNaN(Number(body.liquid_cash))
        ? Math.max(0, Number(body.liquid_cash))
        : (existingRow?.liquid_cash != null && !isNaN(Number(existingRow.liquid_cash))
            ? Math.max(0, Number(existingRow.liquid_cash))
            : 100000);

      const reserveMonths = body.reserve_months != null && !isNaN(Number(body.reserve_months))
        ? Math.max(0, Math.round(Number(body.reserve_months)))
        : (existingRow?.reserve_months != null && !isNaN(Number(existingRow.reserve_months))
            ? Math.max(0, Math.round(Number(existingRow.reserve_months)))
            : 6);

      const existingRateSheet = parseJsonbObject(existingRow?.rate_sheet, { stripNumericKeys: true });
      const existingValDefaults = parseJsonbObject(existingRow?.valuation_defaults, { stripNumericKeys: true });
      const existingFinRaw = parseJsonbObject(existingRow?.financing_overrides, { stripNumericKeys: true });
      const existingMaoRaw = parseJsonbObject(existingRow?.mao_defaults, { stripNumericKeys: true });

      const rateSheet = typeof body.rate_sheet === 'object' && body.rate_sheet !== null
        ? { ...DEFAULT_RATE_SHEET, ...existingRateSheet, ...body.rate_sheet }
        : { ...DEFAULT_RATE_SHEET, ...existingRateSheet };

      const existingFinOverrides = sanitizeFinancingOverrides(
        Object.keys(existingFinRaw).length > 0 ? existingFinRaw : (existingValDefaults.financing_overrides || {})
      );
      const financingOverrides =
        body.financing_overrides !== undefined
          ? sanitizeFinancingOverrides(body.financing_overrides)
          : existingFinOverrides;

      const existingMaoDefaults = sanitizeMaoDefaults(
        Object.keys(existingMaoRaw).length > 0 ? existingMaoRaw : (existingValDefaults.mao_defaults || {})
      );
      const maoDefaults =
        body.mao_defaults !== undefined
          ? sanitizeMaoDefaults(body.mao_defaults)
          : existingMaoDefaults;

      const mergedRawValDefaults = typeof body.valuation_defaults === 'object' && body.valuation_defaults !== null
        ? {
            ...DEFAULT_VALUATION_DEFAULTS,
            ...existingValDefaults,
            ...parseJsonbObject(body.valuation_defaults, { stripNumericKeys: true })
          }
        : {
            ...DEFAULT_VALUATION_DEFAULTS,
            ...existingValDefaults
          };

      const valuationDefaults = {
        ...mergedRawValDefaults,
        comp_search_filters: sanitizeProfileCompFilters(mergedRawValDefaults.comp_search_filters),
        financing_overrides: financingOverrides,
        mao_defaults: maoDefaults
      };

      try {
        let rows;
        try {
          rows = await sql`
            INSERT INTO investor_profile (
              owner_email,
              credit_tier,
              liquid_cash,
              reserve_months,
              rate_sheet,
              valuation_defaults,
              financing_overrides,
              mao_defaults,
              updated_at
            ) VALUES (
              ${cleanEmail},
              ${creditTier},
              ${liquidCash},
              ${reserveMonths},
              ${sql.json(rateSheet)},
              ${sql.json(valuationDefaults)},
              ${sql.json(financingOverrides)},
              ${sql.json(maoDefaults)},
              CURRENT_TIMESTAMP
            )
            ON CONFLICT (owner_email) DO UPDATE SET
              credit_tier = EXCLUDED.credit_tier,
              liquid_cash = EXCLUDED.liquid_cash,
              reserve_months = EXCLUDED.reserve_months,
              rate_sheet = EXCLUDED.rate_sheet,
              valuation_defaults = EXCLUDED.valuation_defaults,
              financing_overrides = EXCLUDED.financing_overrides,
              mao_defaults = EXCLUDED.mao_defaults,
              updated_at = CURRENT_TIMESTAMP
            RETURNING
              owner_email,
              credit_tier,
              liquid_cash,
              reserve_months,
              rate_sheet,
              valuation_defaults,
              financing_overrides,
              mao_defaults,
              updated_at
          `;
        } catch (colErr) {
          if (colErr.code === '42703') {
            try {
              rows = await sql`
                INSERT INTO investor_profile (
                  owner_email,
                  credit_tier,
                  liquid_cash,
                  reserve_months,
                  rate_sheet,
                  valuation_defaults,
                  financing_overrides,
                  updated_at
                ) VALUES (
                  ${cleanEmail},
                  ${creditTier},
                  ${liquidCash},
                  ${reserveMonths},
                  ${sql.json(rateSheet)},
                  ${sql.json(valuationDefaults)},
                  ${sql.json(financingOverrides)},
                  CURRENT_TIMESTAMP
                )
                ON CONFLICT (owner_email) DO UPDATE SET
                  credit_tier = EXCLUDED.credit_tier,
                  liquid_cash = EXCLUDED.liquid_cash,
                  reserve_months = EXCLUDED.reserve_months,
                  rate_sheet = EXCLUDED.rate_sheet,
                  valuation_defaults = EXCLUDED.valuation_defaults,
                  financing_overrides = EXCLUDED.financing_overrides,
                  updated_at = CURRENT_TIMESTAMP
                RETURNING
                  owner_email,
                  credit_tier,
                  liquid_cash,
                  reserve_months,
                  rate_sheet,
                  valuation_defaults,
                  financing_overrides,
                  updated_at
              `;
              if (rows[0]) rows[0].mao_defaults = maoDefaults;
            } catch (colErr1b) {
              if (colErr1b.code === '42703') {
                rows = await sql`
                  INSERT INTO investor_profile (
                    owner_email,
                    credit_tier,
                    liquid_cash,
                    reserve_months,
                    rate_sheet,
                    valuation_defaults,
                    updated_at
                  ) VALUES (
                    ${cleanEmail},
                    ${creditTier},
                    ${liquidCash},
                    ${reserveMonths},
                    ${sql.json(rateSheet)},
                    ${sql.json(valuationDefaults)},
                    CURRENT_TIMESTAMP
                  )
                  ON CONFLICT (owner_email) DO UPDATE SET
                    credit_tier = EXCLUDED.credit_tier,
                    liquid_cash = EXCLUDED.liquid_cash,
                    reserve_months = EXCLUDED.reserve_months,
                    rate_sheet = EXCLUDED.rate_sheet,
                    valuation_defaults = EXCLUDED.valuation_defaults,
                    updated_at = CURRENT_TIMESTAMP
                  RETURNING
                    owner_email,
                    credit_tier,
                    liquid_cash,
                    reserve_months,
                    rate_sheet,
                    valuation_defaults,
                    updated_at
                `;
                if (rows[0]) {
                  rows[0].financing_overrides = financingOverrides;
                  rows[0].mao_defaults = maoDefaults;
                }
              } else {
                throw colErr1b;
              }
            }
          } else {
            throw colErr;
          }
        }

        return res.status(200).json({
          owner_email: rows[0].owner_email,
          credit_tier: rows[0].credit_tier,
          liquid_cash: Number(rows[0].liquid_cash) || 0,
          reserve_months: Number(rows[0].reserve_months) || 6,
          rate_sheet: parseJsonbObject(rows[0].rate_sheet, { stripNumericKeys: true }),
          valuation_defaults: parseJsonbObject(rows[0].valuation_defaults, { stripNumericKeys: true }) || valuationDefaults,
          financing_overrides: parseJsonbObject(rows[0].financing_overrides, { stripNumericKeys: true }) || financingOverrides,
          mao_defaults: parseJsonbObject(rows[0].mao_defaults, { stripNumericKeys: true }) || maoDefaults,
          updated_at: rows[0].updated_at
        });
      } catch (dbErr) {
        console.warn('investor_profile update failed (table may not exist yet):', dbErr.message);
        // Fall back to returning the formatted profile so UI continues functioning
        return res.status(200).json({
          owner_email: cleanEmail,
          credit_tier: creditTier,
          liquid_cash: liquidCash,
          reserve_months: reserveMonths,
          rate_sheet: rateSheet,
          valuation_defaults: valuationDefaults,
          financing_overrides: financingOverrides,
          mao_defaults: maoDefaults,
          updated_at: new Date().toISOString(),
          table_pending: true
        });
      }
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (error) {
    return sendSafeApiError(res, error, 'Investor Profile API Error', 'Unable to update buying profile right now. Please try again.');
  }
}
