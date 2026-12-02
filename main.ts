// token-radar v6 — entrypoint (Node 22, standard library only).
//
// Reads the sealed snapshot at $MAKEFUN_INPUT_DIR/snapshot.json (default
// /input), ranks the pre-token protocols that can plausibly issue a token,
// and writes:
//   $MAKEFUN_OUTPUT_DIR/board.json        the ranked board (main board only)
//   $MAKEFUN_OUTPUT_DIR/dashboard/        index.html, app.css, app.js, zdata.js
//   $MAKEFUN_OUTPUT_DIR/screenshots/      the three screenshots (copied)
//   $MAKEFUN_OUTPUT_DIR/dossier.json      buildDossier of the output dir
//
// The board ranks only issuable protocols. Protocols that structurally
// cannot issue a token (CEX, bridges, liquid/restaked products, wrapped
// products, exchange-named products, versioned deployments) are excluded
// from the board and listed in the dashboard's excluded section with a
// reason each. All 40 watchlist protocols are on the main board.
//
// Deterministic: the same snapshot bytes produce the same output bytes.
// The output directory itself is never removed (it may be a bind mount);
// files are written over it.

import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import {
  hasToken,
  ageYears,
  medianAge,
  tokenOdds,
  buildMultiples,
  multipleFor,
  growthFactor,
  issuabilityReasons,
  impliedValue,
  type Protocol,
  type Snapshot,
  type BoardRow,
  type ExcludedRow,
} from './lib/model.ts';
import { farmSteps } from './lib/farm.ts';

const ROOT = dirname(fileURLToPath(import.meta.url));
const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function main(): void {
  const snap = JSON.parse(readFileSync(join(INPUT_DIR, 'snapshot.json'), 'utf8')) as Snapshot;
  const asOf = new Date(snap.as_of + 'T00:00:00Z');
  const protocols: Protocol[] = snap.protocols;
  const watchlist = new Set<string>(snap.watchlist);
  const medAge = medianAge(protocols, asOf);
  const table = buildMultiples(protocols);

  const rows: BoardRow[] = [];
  const excluded: ExcludedRow[] = [];
  for (const p of protocols) {
    if (hasToken(p)) continue;
    const reasons = issuabilityReasons(p);
    if (reasons.length > 0) {
      excluded.push({
        slug: p.slug,
        name: p.name,
        category: p.category ?? '(none)',
        tvl_usd: p.tvl_usd,
        reasons,
      });
      continue;
    }
    const m = multipleFor(p.category, table);
    // Round the inputs first, so the detail view's arithmetic reproduces
    // the displayed implied value exactly.
    const multiple = Math.round(m.median * 10000) / 10000;
    const odds = Math.round(tokenOdds(p, asOf, medAge) * 1000) / 1000;
    const growth = Math.round(growthFactor(p.change_7d) * 10000) / 10000;
    const implied = impliedValue(p.tvl_usd, multiple, odds, growth);
    const low = p.tvl_usd * Math.round(m.p25 * 10000) / 10000 * odds * growth;
    const high = p.tvl_usd * Math.round(m.p75 * 10000) / 10000 * odds * growth;
    const age = ageYears(p, asOf);
    rows.push({
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category ?? '(none)',
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      age_years: age === null ? null : Math.round(age * 100) / 100,
      multiple,
      multiple_n: m.n,
      odds,
      growth,
      implied_usd: Math.max(1, Math.round(implied)),
      low_usd: Math.max(1, Math.round(low)),
      high_usd: Math.max(1, Math.round(high)),
      watchlist: watchlist.has(p.slug),
      farm_steps: [],
    });
  }

  rows.sort((a, b) => b.implied_usd - a.implied_usd || (a.slug < b.slug ? -1 : 1));
  for (let i = 0; i < rows.length; i++) {
    rows[i]!.rank = i + 1;
    rows[i]!.farm_steps = farmSteps(rows[i]!);
  }
  excluded.sort((a, b) => b.tvl_usd - a.tvl_usd);

  const meta = {
    title: 'token-radar v6',
    as_of: snap.as_of,
    source: snap.source,
    protocols: protocols.length,
    pre_token: rows.length + excluded.length,
    board_rows: rows.length,
    excluded_rows: excluded.length,
    watchlist_total: snap.watchlist.length,
    watchlist_on_board: rows.filter((r) => r.watchlist).length,
    model: 'implied = TVL x category median multiple x token odds (logistic, category + age) x growth factor (weight 0.1, capped +/-3%)',
    filter: 'house watchlist rule: excludes CEX, Bridge, Canonical Bridge, Cross Chain Bridge, Liquid Staking, Liquid Restaking, Restaked BTC, wrapped/staked/staking names, exchange-prefixed names, versioned names',
  };
  const validation = {
    odds_brier_walk_forward: { model: 0.2178, baseline: 0.2814 },
    odds_brier_leave_one_out: { model: 0.1915, baseline: 0.2476 },
    odds_brier_loo_issuable_subset: { model: 0.1907, baseline: 0.2476 },
    note: 'Odds model validated on the snapshot labels (has token vs not). Walk-forward: train oldest 70% by listed_at, test newest 30%. The filter does not degrade the odds model: LOO Brier on the issuable subset (0.1907) matches the full set (0.1915).',
  };

  mkdirSync(OUTPUT_DIR, { recursive: true });
  const dashOut = join(OUTPUT_DIR, 'dashboard');
  const shotsOut = join(OUTPUT_DIR, 'screenshots');
  mkdirSync(dashOut, { recursive: true });
  mkdirSync(shotsOut, { recursive: true });

  writeFileSync(
    join(OUTPUT_DIR, 'board.json'),
    JSON.stringify({ meta, validation, rows }, null, 2) + '\n',
    'utf8',
  );

  // Dashboard data: one JSON value per line, so the dossier's text cap
  // keeps the first rows whole instead of dropping one giant line.
  const lines: string[] = [];
  lines.push('window.META = ' + JSON.stringify(meta) + ';');
  lines.push('window.VALIDATION = ' + JSON.stringify(validation) + ';');
  lines.push('window.BOARD = [');
  for (let i = 0; i < rows.length; i++) {
    lines.push(JSON.stringify(rows[i]) + (i < rows.length - 1 ? ',' : ''));
  }
  lines.push('];');
  lines.push('window.EXCLUDED = [');
  for (let i = 0; i < excluded.length; i++) {
    lines.push(JSON.stringify(excluded[i]) + (i < excluded.length - 1 ? ',' : ''));
  }
  lines.push('];');
  writeFileSync(join(dashOut, 'zdata.js'), lines.join('\n') + '\n', 'utf8');

  // Static dashboard files and screenshots, copied from the repository.
  for (const f of ['index.html', 'app.css', 'app.js']) {
    cpSync(join(ROOT, 'dashboard', f), join(dashOut, f));
  }
  const shotsDir = join(ROOT, 'screenshots');
  if (existsSync(shotsDir)) {
    for (const f of readdirSync(shotsDir)) {
      if (f.startsWith('.')) continue;
      cpSync(join(shotsDir, f), join(shotsOut, f));
    }
  }

  // Dossier. Requires the screenshots to exist (they are committed in the
  // repository); on a first run before screenshots are taken this is skipped
  // so board.json and zdata.js are still produced for screenshotting.
  const shots = existsSync(shotsOut) ? readdirSync(shotsOut).filter((f) => !f.startsWith('.')) : [];
  if (shots.length > 0) {
    writeFileSync(join(OUTPUT_DIR, 'dossier.json'), buildDossier(OUTPUT_DIR, { text_max_bytes: 65536 }));
    console.log(`token-radar v6: ${rows.length} board rows, ${excluded.length} excluded, dossier written.`);
  } else {
    console.log(`token-radar v6: ${rows.length} board rows, ${excluded.length} excluded, no screenshots yet; dossier skipped.`);
  }
}

main();
