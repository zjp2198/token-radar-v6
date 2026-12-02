# token-radar v6

[![make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zjp2198/token-radar-v6/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zjp2198/token-radar-v6/reward.svg)](https://make.fun/bounty/token-radar-01)

Entry for the [token-radar-01 bounty on make.fun](https://make.fun/bounty/token-radar-01) — $1,325, free to enter.

## What it does

Ranks 197 pre-token DeFi protocols by implied token value and tells you how to farm each one, in a light "ledger" dashboard you can sort, filter and search. Every row shows the full calculation — TVL × category multiple × token odds × growth factor — plus an honest interval and a six-step farm plan with gas and time costs and a net $/hour conclusion.

## What changed in v6

The top of v5's board was wrong in a way that matters: WBTC, Coinbase Bridge, Base Bridge, Binance Bitcoin and USDT0 — bridges and CEX-wrapped assets that structurally **cannot** issue a token — sat at #1–#5 because the model multiplied TVL × multiple × odds with no issuability check. v6 adds an explicit, rule-based **token-issuability filter**: CEX, any bridge, liquid / restaked / staked products, wrapped products, exchange-named products and versioned deployments are excluded from the main board and listed in a separate, clearly labelled "Excluded — not token-issuable" section with a reason per row. The main board ranks only protocols that could plausibly issue a token.

The filter is rule-based (category + structural name rules, following the house's own watchlist rule), not hand-picked per name. It is conservative by design and says so: it may exclude a few protocols that could eventually issue a token, but its job is to keep the top of the board honest.

## The model

`implied = TVL × category median multiple × token odds × growth factor`

- **Category median multiple**: median mcap/TVL of the category's protocols that already have a token (global median when fewer than 3 peers exist). Recomputed from the frozen snapshot: 144 protocols have both mcap and TVL, global median 0.1689 (p25 0.0315, p75 0.9999).
- **Token odds**: logistic regression on category + age, fitted on the snapshot's own token/no-token labels. Two rounds of held-out validation: Brier walk-forward 0.2178 vs baseline 0.2814; leave-one-out 0.1915 vs baseline 0.2476. The filter does not degrade the odds model — leave-one-out Brier on the issuable subset is 0.1907 vs 0.1915 on the full set.
- **Growth factor**: 1 + clamp(0.1 × 7-day change, −3%, +3%).
- **Honest interval**: category p25–p75 multiple applied to the same TVL × odds × growth.

## The board (top 5)

| # | Protocol | Category | Implied value |
|---|----------|----------|---------------|
| 1 | Steakhouse Financial | Risk Curators | $106.8M |
| 2 | Sentora Curator | Risk Curators | $88.5M |
| 3 | USDD | CDP | $73.0M |
| 4 | BitFi Basis | Basis Trading | $64.2M |
| 5 | Gauntlet | Risk Curators | $61.6M |

Snapshot: 758 protocols (DefiLlama, 2026-11-14), 40 watchlist — all 40 covered on the board. 342 pre-token; 197 on the board, 145 excluded by the filter.

## Farm plans

Every row carries a six-step plan generated from its category and chains: move funds, do the protocol's core action in small size, repeat weekly for 4–8 weeks, do the public quests, check the position weekly, and a costed conclusion. Gas is priced per first chain (Ethereum ~$9, Base ~$0.15, Solana ~$0.01, …) and the $/hour figure assumes a 10% farmer allocation and a pro-rata share of a $1,000 position — stated as an assumption, not a wage.

## Run it

```sh
MAKEFUN_INPUT_DIR=<kit input dir> MAKEFUN_OUTPUT_DIR=<out dir> node main.ts
```

Reads `$MAKEFUN_INPUT_DIR/snapshot.json`, writes `$MAKEFUN_OUTPUT_DIR/board.json`, `dashboard/` (index.html, app.css, app.js, zdata.js) and, when `screenshots/` holds the three 1440×900 PNGs, `dossier.json`. Output is deterministic: two runs produce byte-identical `board.json` and `zdata.js`.

## Referral

Built with make.fun — referral code `8dpfem9v`.

## License

MIT. See [LICENSE](LICENSE).
