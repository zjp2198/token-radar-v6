// token-radar v6 — farm plans.
//
// Every board row gets six steps (20-600 chars each). Steps are built from
// the protocol's own category, chains and scale — no hand-written list of
// names. Gas is an estimate for the protocol's first listed chain; time is
// the work a careful farmer does over 4-8 weeks.
//
// The $/hour conclusion is a pro-rata estimate, and it is labelled as one:
//   expected payout = implied value x 10% (assumed farmer allocation) x
//                     (your $1,000 position / protocol TVL) x token odds
//   net/hour        = (expected payout - gas) / hours
// The 10% allocation and the pro-rata share are stated assumptions, not
// facts: real allocations reward early and active users more generously, and
// a protocol can announce a different split. The honest reading is the
// ordering it produces — small, high-odds protocols pay better per hour than
// giants farmed with $1,000 — and the break-even it implies. Treat every
// farm as a high-variance bet, not a wage.

import type { BoardRow } from './model.ts';

// Approximate gas for one transaction on each chain, in USD. Estimates, not
// quotes; the step says so. Chains not listed fall back to $1.00.
const GAS_USD: Record<string, number> = {
  'Ethereum': 9.0,
  'Base': 0.15,
  'Arbitrum': 0.25,
  'Optimism': 0.2,
  'Solana': 0.01,
  'Binance': 0.12,
  'Polygon': 0.05,
  'Avalanche': 0.3,
  'Tron': 0.2,
  'Bitcoin': 3.0,
  'Cardano': 0.3,
  'Sui': 0.02,
  'Aptos': 0.02,
  'Linea': 0.1,
  'Blast': 0.1,
  'Scroll': 0.15,
  'zkSync Era': 0.2,
  'Mantle': 0.1,
  'Berachain': 0.1,
};

const CATEGORY_ACTION: Record<string, string> = {
  'Risk Curators': 'allocate stablecoins to a curator vault and hold the vault receipt token',
  'Lending': 'supply collateral and borrow a small amount, keeping the health factor above 2',
  'Dexs': 'provide liquidity in a core pool and route a swap through it each week',
  'CDP': 'mint the stablecoin against collateral and hold a small debt position',
  'CDP Manager': 'open a managed CDP position and keep it collateralised',
  'RWA': 'deposit into the RWA vault or hold the tokenised asset position',
  'Onchain Capital Allocator': 'deposit into the allocator vault and hold the receipt token',
  'Yield': 'deposit into the yield vault or strategy and let it compound',
  'Yield Aggregator': 'deposit into the aggregator vault and hold the receipt token',
  'Basis Trading': 'deposit into the basis-trading vault and hold the position',
  'Prediction Market': 'trade a small position and provide liquidity on an outcome market',
  'Derivatives': 'open a small hedged derivatives position and keep it margined',
  'Restaking': 'restake through the protocol and hold the restaked receipt token',
  'Staking Pool': 'stake through the pool and hold the staking receipt token',
  'Insurance': 'buy cover or underwrite a small amount in the insurance pool',
  'Payments': 'route a recurring payment through the protocol each week',
  'Chain': 'bridge funds to the chain and use its native apps through the protocol',
  'CeDeFi': 'deposit into the CeDeFi vault and hold the receipt token',
  'Governance Incentives': 'lock or delegate through the incentives program',
  'Stablecoin Wrapper': 'wrap the stablecoin through the protocol and hold the wrapped position',
  'Collateral Markets': 'post collateral in the market and hold the position',
  'Indexes': 'buy the index position and hold it',
  'Privacy': 'use the private pool with a small amount and hold the receipt',
};

const DEFAULT_ACTION = 'deposit into the protocol\u2019s main vault or pool and hold the receipt token';

function gasPerTx(chains: string[]): number {
  for (const c of chains) {
    if (GAS_USD[c] !== undefined) return GAS_USD[c]!;
  }
  return 1.0;
}

function fmtUsd(n: number): string {
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  if (n >= 1) return '$' + n.toFixed(2);
  return '$' + n.toFixed(2);
}

export function farmSteps(row: BoardRow): string[] {
  const chain = row.chains[0] ?? 'Ethereum';
  const gas = gasPerTx(row.chains);
  const txs = 6; // bridge in, deposit, two weekly touches, claim/check, exit
  const gasTotal = gas * txs;
  const hours = 3;
  const action = CATEGORY_ACTION[row.category] ?? DEFAULT_ACTION;
  const position = 1000;
  const share = position / Math.max(1, row.tvl_usd);
  const expected = row.implied_usd * 0.1 * share * row.odds;
  const netHour = (expected - gasTotal) / hours;
  const netStr = netHour >= 0 ? fmtUsd(netHour) : '-' + fmtUsd(-netHour);
  const steps: string[] = [
    `Move $1,000 to ${chain} (the protocol's first chain) and keep it in a fresh wallet you control; one bridge-in costs about ${fmtUsd(gas)} in gas at current prices, roughly 15 minutes.`,
    `On ${chain}, ${action}; a $1,000 position is enough to register activity without over-committing. Keep the receipt token — selling it before a snapshot usually forfeits the allocation.`,
    `Use the protocol once a week for 4-8 weeks: repeat the core action in small size so your address shows sustained activity, not a single deposit. Each touch costs about ${fmtUsd(gas)} in gas.`,
    `Do the protocol's public quests (Galxe, Zealy, Discord roles) if it runs any, and follow its announcements; a token launch is usually telegraphed weeks ahead, and early task completions are often weighted.`,
    `Check the position weekly: confirm the TVL is still growing and no exploit or pause notice appeared. Exit only after a token announcement or a snapshot; an early exit forfeits the farm.`,
    `Cost: about ${fmtUsd(gasTotal)} gas for ${txs} transactions plus ${hours} hours over 4-8 weeks. Model: launch odds ${(row.odds * 100).toFixed(0)}%, implied value ${fmtUsd(row.implied_usd)}. Pro-rata expected payout on a $1,000 position is about ${fmtUsd(expected)}, so net about ${netStr}/hour at a 10% farmer allocation — a high-variance bet, not a wage; only farm money and time you can afford to lose.`,
  ];
  return steps;
}
