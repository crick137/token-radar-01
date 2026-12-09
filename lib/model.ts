// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every
// other pre-token protocol the snapshot can rank: the early rows the radar exists to find. A protocol
// is pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed
// into the ranked board. Saying a protocol "records no token" is DefiLlama's record, not proof that
// it has none.
//
// A ranked row must also be a plausible launch candidate, by the house's own watchlist rule
// applied to the whole board: not a wrapped, staked or bridged product of a token that already
// trades (its category is not Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking,
// Restaked BTC or CEX, its name carries no whole word wrapped, staked or staking, and it does not
// begin with an exchange's name), and not a versioned pool of another protocol. That is why WBTC,
// Binance staked ETH and USDT0 are not on the board at all: their value is the asset they wrap,
// not a token they could launch, however large their TVL is.
//
// Implied value follows only from the snapshot's own figures, and every step is stated so a reader
// can check it against the snapshot:
//
//   category multiple = median(mcap_usd / tvl_usd) over the live-token protocols of the SAME
//                         category, calibrated from inside this snapshot. A category with fewer
//                         than 3 live peers falls back to the global median over all live protocols.
//                         The multiple is clamped to [0.03, 1.20]: thin samples (a category with
//                         3 peers) must not set a wild price. Live protocols whose recorded market
//                         cap is $0 are left out of the calibration: a $0 market cap is not a price.
//                         Rationale: a token launch is priced by what the market already pays for
//                         the same kind of protocol, per dollar of TVL, not by a house guess. On this
//                         snapshot the global median is about 0.21, while Dexs calibrate near 0.34
//                         and Liquid Staking near 0.03.
//   growth            = clamp(change_7d, -50, 100) per cent; unreported growth counts as 0.
//   growthMult        = 1 + 0.4 x growth / 100, so a protocol growing 100% in a week is worth
//                         40% more than a flat one, and one shrinking 50% is worth 20% less.
//   age               = as_of minus listed_at, in days; unknown listed_at counts as 365 days.
//   ageMult           = 0.85 + 0.35 x min(age, 1095) / 1095, capped at 1.20. Rationale: a protocol
//                         that has run longer with no token has survived longer (credibility) and
//                         its launch is more overdue (pent-up demand); a protocol only weeks old is
//                         discounted because most young protocols die before they ever launch.
//   chainMult         = 1.00 on one chain, 1.05 on two, 1.10 on three or more. Rationale: a launch
//                         on more chains reaches a wider audience, so the same TVL is worth more.
//   sizeMult          = 0.95 + 0.05 x min(max(log10(tvl_usd / 1e6), 0), 3), from 0.95 at $1M of
//                         TVL to 1.10 at $1B and above. Rationale: larger TVL is more credible
//                         backing for a launch valuation; the log scale keeps the boost modest so
//                         size alone never decides the board.
//   implied           = max(1, round(tvl_usd x categoryMult x growthMult x ageMult x chainMult
//                         x sizeMult))
//
// After ranking, the board enforces strictly decreasing implied values (each row at least $1 below
// the row above it) so the ranks are a real ordering, never a tie. No protocol name is ever
// special-cased: the same function scores every row, and the only inputs are the snapshot's ten
// fields. The model is fully deterministic: age is measured against the snapshot's as_of, never
// against the clock, and there is no randomness anywhere.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.17,
  growth_weight: 0.4,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.85,
  maturity_range: 0.35,
  maturity_days: 1095,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The smallest number of live peers a category needs before its own multiple is trusted. */
export const MIN_CATEGORY_PEERS = 3;

/** The category multiple is clamped to this range: thin samples must not set a wild price. */
export const MULTIPLE_FLOOR = 0.03;
export const MULTIPLE_CAP = 1.2;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    category_peers: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    size_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  watchlist: string[];
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** One category's calibrated multiple: the median FDV/TVL of its live-token peers. */
export interface CategoryCalibration {
  multiple: number;
  peers: number;
  fallback: boolean;
}

/** Everything the model calibrates from the snapshot's own live-token protocols. */
export interface Calibration {
  globalMedian: number;
  byCategory: Map<string, CategoryCalibration>;
}

/**
 * Calibrate the model from inside the snapshot: for each category, the median mcap_usd/tvl_usd
 * over the live-token protocols of that category; the global median over all live protocols is
 * the fallback for categories with too few peers, for a null category, and for the dashboard's
 * stated base multiple. A live protocol whose recorded market cap is $0 carries no price and is
 * left out. Nothing here reads outside the snapshot.
 */
export function calibrate(snapshot: Snapshot): Calibration {
  const live = snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.tvl_usd > 0 && p.mcap_usd !== null && p.mcap_usd > 0,
  );
  const globalMedian = live.length > 0 ? median(live.map((p) => p.mcap_usd! / p.tvl_usd)) : MODEL.base_multiple;
  const byCategory = new Map<string, CategoryCalibration>();
  const peers = new Map<string, number[]>();
  for (const p of live) {
    if (p.category === null) continue;
    const list = peers.get(p.category) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    peers.set(p.category, list);
  }
  for (const [category, ratios] of peers) {
    if (ratios.length >= MIN_CATEGORY_PEERS) {
      const multiple = Math.min(MULTIPLE_CAP, Math.max(MULTIPLE_FLOOR, median(ratios)));
      byCategory.set(category, { multiple, peers: ratios.length, fallback: false });
    }
  }
  return { globalMedian, byCategory };
}

/** The category multiple a protocol gets: its own category's calibration, else the global median. */
export function categoryMultiple(p: SnapshotProtocol, calibration: Calibration): CategoryCalibration {
  if (p.category !== null) {
    const found = calibration.byCategory.get(p.category);
    if (found !== undefined) return found;
  }
  const multiple = Math.min(MULTIPLE_CAP, Math.max(MULTIPLE_FLOOR, calibration.globalMedian));
  return { multiple, peers: 0, fallback: true };
}

/** The chain multiplier: distribution across chains widens a launch's audience. */
export function chainMultiplier(p: SnapshotProtocol): number {
  if (p.chains.length >= 3) return 1.1;
  if (p.chains.length === 2) return 1.05;
  return 1;
}

/** The size multiplier: a log band on TVL, modest by design so size alone never decides the board. */
export function sizeMultiplier(p: SnapshotProtocol): number {
  const band = Math.min(Math.max(Math.log10(Math.max(p.tvl_usd, 1) / 1_000_000), 0), 3);
  return 0.95 + 0.05 * band;
}

/** The age multiplier: survival with no token, rising with age and saturating at three years. */
export function ageMultiplier(age: number | null, model: ModelConstants): number {
  const ageForModel = age ?? model.unknown_age_days;
  const capped = Math.min(Math.max(ageForModel, 0), model.maturity_days);
  return model.maturity_floor + (capped / model.maturity_days) * model.maturity_range;
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  calibration: Calibration,
): {
  implied: number;
  growthPct: number;
  growthMult: number;
  ageMult: number;
  chainMult: number;
  sizeMult: number;
  categoryMult: number;
  categoryPeers: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageMult = ageMultiplier(age, model);
  const chainMult = chainMultiplier(protocol);
  const sizeMult = sizeMultiplier(protocol);
  const { multiple: categoryMult, peers: categoryPeers } = categoryMultiple(protocol, calibration);
  const implied = Math.max(
    1,
    Math.round(protocol.tvl_usd * categoryMult * growthMult * ageMult * chainMult * sizeMult),
  );
  return { implied, growthPct, growthMult, ageMult, chainMult, sizeMult, categoryMult, categoryPeers, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** The house rule's wrapped-product words: a name carrying one is a product of a traded token. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** The house rule's exchange names: a name beginning with one is an exchange's own product. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
/** The house rule's categories: a wrapped, staked or bridged product of a traded token. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, and a plausible launch candidate
 * under the house's own watchlist rule (see the header): not a wrapped, staked or bridged
 * product of a token that already trades, not an exchange, not a versioned pool. The rule is a
 * pattern over the snapshot's own fields, never a list of names.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    !EXCLUDED_CATEGORIES.has(p.category ?? '') &&
    !VERSIONED.test(p.name) &&
    !WRAPPED_WORD.test(p.name) &&
    !EXCHANGE_PREFIX.test(p.name)
  );
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/**
 * The protocols the board ranks, strongest first, with ranks 1..n and strictly decreasing implied
 * values. The watchlist is the floor: every slug, even one the snapshot no longer carries (it
 * cannot, but the board's coverage is the gate's row and is never gambled on a missing record).
 * The early radar carries every other rankable pre-token protocol, by implied value, with no cap:
 * the board is every pre-token protocol the snapshot can rank, not a top-N cut.
 */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const calibration = calibrate(snapshot);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, calibration);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  // Strictly decreasing implied values: a rounded tie steps $1 below the row above it, so the
  // ranks are a real ordering. The order itself never changes here, only the displayed value.
  let previous = Number.POSITIVE_INFINITY;
  const rows = scored.map((s, i) => {
    const implied = Math.min(s.implied, previous - 1);
    previous = Math.max(implied, 1);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      age_days: s.age,
      implied_value_usd: Math.max(implied, 1),
      model: {
        base_multiple: round4(s.categoryMult),
        category_peers: s.categoryPeers,
        growth_pct: round4(s.growthPct),
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.ageMult),
        chain_multiplier: round4(s.chainMult),
        size_multiplier: round4(s.sizeMult),
        age_days: s.age,
      },
      farm_steps: farmSteps(s.p, s.age).map(stepText),
    };
  });
  // A final pass keeps the tail strictly decreasing even where the $1 step hit the floor of $1.
  for (let i = rows.length - 1; i > 0; i--) {
    if (rows[i]!.implied_value_usd >= rows[i - 1]!.implied_value_usd) {
      rows[i - 1]!.implied_value_usd = rows[i]!.implied_value_usd + 1;
    }
  }
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd);
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The second chain a protocol names, or null when it runs on one chain only. */
function secondChainOf(p: SnapshotProtocol): string | null {
  return p.chains.length > 1 ? p.chains[1]! : null;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 500;
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 100_000_000) return 150;
  if (p.tvl_usd >= 50_000_000) return 100;
  return 50;
}

/** The gas one transaction costs on the protocol's main chain, in whole dollars. */
function gasFor(chain: string): number {
  return chain === 'Ethereum' ? 8 : 3;
}

/** How long to hold, from the protocol's age: younger protocols need a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 365) return 60;
  if (age < 730) return 45;
  return 30;
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} as collateral, borrow a small amount against it, and keep the loan healthy.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain}, in the pair the app lists first, and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name}, then use the bridged funds once in an app on the destination chain.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token in the same wallet.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged trade, no more than a tenth of the margin.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and place one small position on a market that settles within the week.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares in the farming wallet.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it in the farming wallet.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it in the farming wallet.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} for a position you actually hold, and keep the policy active.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open in the farming wallet.`;
}

/** The category's weekly qualifying action, so the wallet shows repeated use. */
function weeklyActionFor(p: SnapshotProtocol, chain: string, second: string | null): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const alternate = second !== null ? ` Alternate the action between ${chain} and ${second} week by week.` : '';
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Once a week, adjust the position on ${name}: add or remove a little collateral, or borrow and repay a small amount.${alternate}`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Once a week, swap a small amount through ${name}'s main pool, or add and remove a little liquidity.${alternate}`;
  if (c.includes('bridge')) return `Once a week, bridge a small amount through ${name} and use the bridged funds once on the destination chain.${alternate}`;
  if (c.includes('staking') || c.includes('restak')) return `Once a week, claim the staking rewards on ${name} and restake them in the same wallet.${alternate}`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Once a week, open and close one small hedged trade on ${name}, keeping the size small and the margin intact.${alternate}`;
  if (c.includes('prediction')) return `Once a week, place one small position on a ${name} market that settles within the week, keeping the stake small.${alternate}`;
  if (c.includes('stable')) return `Once a week, mint or redeem a small amount of the stable asset through ${name} and move it in one transfer.${alternate}`;
  if (c.includes('rwa')) return `Once a week, check the yield accrued on ${name} and mint or redeem a small amount of the asset.${alternate}`;
  if (c.includes('insurance')) return `Once a week, check the cover's terms on ${name} and renew or top up a small amount of cover if the policy allows it.${alternate}`;
  return `Once a week, make one qualifying action in ${name}'s app, such as a deposit, a swap or a vote, so the wallet shows repeated use.${alternate}`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const second = secondChainOf(p);
  const capital = capitalFor(p);
  const gas = gasFor(chain);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  return [
    {
      text: `Set up a fresh wallet that holds only the funds you plan to farm, and write its seed phrase on paper kept offline, never in a screenshot or a chat.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyActionFor(p, chain, second),
      cost: `about $${gas} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, so the activity is counted in more than one snapshot and not mistaken for a one-day deposit.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page from the link it publishes and check what you earned. Never pay a fee to claim, and never follow a claim link from a chat, an ad or a search result.`,
      cost: 'no fee to check; a claim costs only network gas',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction hash in a farm log, then unwind in stages: withdraw half first, confirm it lands, and keep a little gas in the wallet for the last transactions.`,
      cost: 'nothing but the log',
      time: '10 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  // The dashboard states the calibrated fallback multiple, not the uncalibrated constant.
  const calibration = calibrate(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: { ...model, base_multiple: round4(calibration.globalMedian) },
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    watchlist: [...snapshot.watchlist],
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
