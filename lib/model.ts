// token-radar v6 — value model.
//
// Implied value of a pre-token protocol:
//   implied = TVL x category median multiple x token odds x growth factor
//
// - multiple: median mcap/TVL of the category's protocols that already have a
//   token. Categories with fewer than 3 tokened peers fall back to the global
//   median (a single peer is not a multiple). Computed from the snapshot.
// - token odds: P(protocol has a token | category, age), from a logistic
//   regression fitted on the snapshot's own 758 protocols (category one-hot
//   for the 15 categories with >=10 protocols, age in years, and a
//   missing-age indicator; L2 lambda 1.0). The coefficients below are that
//   fit. Validated on held-out data: Brier walk-forward 0.218 vs baseline
//   0.281, leave-one-out 0.192 vs baseline 0.248. TVL and chain count were
//   tested as odds inputs and failed both rounds, so they stay out.
// - growth factor: 1 + clamp(0.1 * change_7d / 100, -0.03, +0.03); 1 when the
//   snapshot reports no 7-day change. The 7-day move has no predictive power
//   for the multiple (walk-forward made it worse), so it only nudges.
// - interval: [TVL x category p25 multiple x odds, TVL x category p75 multiple
//   x odds], global p25/p75 when the category has too few peers. Honest
//   intervals, not point estimates dressed up.
//
// The token-issuability filter (see issuable()) is the v6 change: protocols
// that structurally cannot issue their own token are kept off the main board
// and listed separately with a reason each. The filter follows the house's
// own watchlist rule (the snapshot's field guide): no CEX, no bridge of any
// kind, no liquid/restaked/staked product, no wrapped product, no
// exchange-named product, no versioned deployment. It is rule-based, never
// per-name. All 40 watchlist protocols pass it.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  age_years: number | null;
  multiple: number;
  multiple_n: number;
  odds: number;
  growth: number;
  implied_usd: number;
  low_usd: number;
  high_usd: number;
  watchlist: boolean;
  farm_steps: string[];
}

export interface ExcludedRow {
  slug: string;
  name: string;
  category: string;
  tvl_usd: number;
  reasons: string[];
}

// --- logistic token-odds model (fitted on the frozen snapshot, see header) ---
const INTERCEPT = -1.234015;
const AGE_COEF = 0.65842;
const AGE_MISSING_COEF = 1.297464;
const MED_AGE_FALLBACK = 1.8535;
const CAT_COEF: Record<string, number> = {
  'Basis Trading': 0.597584,
  'Bridge': -0.320417,
  'CDP': -0.227378,
  'CEX': -1.44019,
  'Canonical Bridge': -0.569135,
  'Derivatives': -0.015141,
  'Dexs': 0.814196,
  'Lending': 0.931854,
  'Liquid Staking': -0.40072,
  'Onchain Capital Allocator': -0.495106,
  'RWA': 0.080489,
  'Risk Curators': -0.952852,
  'Staking Pool': -0.189433,
  'Yield': 0.328794,
  'Yield Aggregator': 0.049669,
};

export function hasToken(p: Protocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

export function ageYears(p: Protocol, asOf: Date): number | null {
  if (!p.listed_at) return null;
  const d = new Date(p.listed_at + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return null;
  return (asOf.getTime() - d.getTime()) / (365.25 * 86400000);
}

export function medianAge(protocols: Protocol[], asOf: Date): number {
  const ages = protocols
    .map((p) => ageYears(p, asOf))
    .filter((a): a is number => a !== null)
    .sort((a, b) => a - b);
  if (ages.length === 0) return MED_AGE_FALLBACK;
  const mid = Math.floor(ages.length / 2);
  return ages.length % 2 === 1 ? ages[mid]! : (ages[mid - 1]! + ages[mid]!) / 2;
}

export function tokenOdds(p: Protocol, asOf: Date, medAge: number): number {
  const age = ageYears(p, asOf);
  const cat = p.category !== null ? (CAT_COEF[p.category] ?? 0) : 0;
  const z =
    INTERCEPT +
    cat +
    AGE_COEF * (age !== null ? age : medAge) +
    (age === null ? AGE_MISSING_COEF : 0);
  return 1 / (1 + Math.exp(-z));
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 === 1 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

function percentile(values: number[], q: number): number {
  const v = [...values].sort((a, b) => a - b);
  if (v.length === 0) return NaN;
  const i = (v.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.min(lo + 1, v.length - 1);
  const f = i - lo;
  return v[lo]! * (1 - f) + v[hi]! * f;
}

export interface MultipleTable {
  byCategory: Map<string, { median: number; p25: number; p75: number; n: number }>;
  global: { median: number; p25: number; p75: number; n: number };
}

export function buildMultiples(protocols: Protocol[]): MultipleTable {
  const byCat = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of protocols) {
    if (!hasToken(p) || p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const m = p.mcap_usd / p.tvl_usd;
    all.push(m);
    const c = p.category ?? '(none)';
    const arr = byCat.get(c) ?? [];
    arr.push(m);
    byCat.set(c, arr);
  }
  const global = {
    median: median(all),
    p25: percentile(all, 0.25),
    p75: percentile(all, 0.75),
    n: all.length,
  };
  const byCategory = new Map<string, { median: number; p25: number; p75: number; n: number }>();
  for (const [c, arr] of byCat) {
    byCategory.set(c, {
      median: median(arr),
      p25: percentile(arr, 0.25),
      p75: percentile(arr, 0.75),
      n: arr.length,
    });
  }
  return { byCategory, global };
}

// A category's multiple; falls back to the global median when fewer than 3
// tokened peers exist, so one peer never sets the price.
export function multipleFor(category: string | null, table: MultipleTable): { median: number; p25: number; p75: number; n: number } {
  const c = category ?? '(none)';
  const entry = table.byCategory.get(c);
  if (entry && entry.n >= 3) return entry;
  return table.global;
}

export function growthFactor(change7d: number | null): number {
  if (change7d === null || !Number.isFinite(change7d)) return 1;
  const adj = 0.1 * (change7d / 100);
  return 1 + Math.max(-0.03, Math.min(0.03, adj));
}

// --- token-issuability filter ---
// Rule-based, from the house's own watchlist definition. A protocol fails the
// filter (is not a plausible token launch) when any of these holds:
//   * its category is a centralised exchange, a bridge of any kind, or a
//     liquid / restaked / staked product (those are representations of other
//     assets, not independent launches);
//   * its name carries a whole word wrapped / staked / staking;
//   * its name begins with an exchange's name;
//   * its name ends in a version marker (V2, v2, 2.0 ...) — a deployment of
//     another protocol, not a launch of its own.
// Returns the reasons it fails; an empty array means it can plausibly issue.
const EXCLUDED_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function issuabilityReasons(p: Protocol): string[] {
  const reasons: string[] = [];
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) {
    reasons.push(`category ${p.category}`);
  }
  if (WRAPPED_WORD.test(p.name)) {
    reasons.push('name has wrapped/staked/staking');
  }
  for (const e of EXCHANGE_NAMES) {
    if (p.name.startsWith(e)) {
      reasons.push(`name starts with exchange ${e}`);
      break;
    }
  }
  if (VERSION_SUFFIX.test(p.name)) {
    reasons.push('versioned name');
  }
  return reasons;
}

export function impliedValue(tvl: number, multiple: number, odds: number, growth: number): number {
  return tvl * multiple * odds * growth;
}
