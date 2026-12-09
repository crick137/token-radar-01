// Local gate-shape check for the token radar. Not part of the entry: it only reads the
// output directory and the snapshot, and reports PASS/FAIL per check.
//
//   node scripts/verify.mjs [out-dir] [--snapshot ../snapshot.json]
//
// Checks: board rows >= 100, full watchlist coverage, ranks 1..N continuous, implied values
// strictly decreasing by rank, farm steps 3..12 of 20..600 characters each, dossier <= 1.5 MiB,
// dashboard source < 64 KiB, screenshots 3..4 within their caps, and data.js agreeing with
// board.json.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? process.env.MAKEFUN_OUTPUT_DIR ?? 'out';
const snapArg = process.argv.indexOf('--snapshot');
const snapshotPath = snapArg >= 0 ? process.argv[snapArg + 1] : '../snapshot.json';

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : ` — ${detail}`}`);
  if (!ok) failures++;
};

const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
const board = JSON.parse(readFileSync(join(outDir, 'board.json'), 'utf8'));
const rows = Array.isArray(board) ? board : board.rows;

check('board rows >= 100', rows.length >= 100, `${rows.length} rows`);

const slugs = new Set(rows.map((r) => r.slug));
check('board slugs unique', slugs.size === rows.length, `${slugs.size} unique of ${rows.length}`);
const known = new Set(snapshot.protocols.map((p) => p.slug));
check('board slugs all in snapshot', rows.every((r) => known.has(r.slug)));
const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
check('watchlist fully covered', missing.length === 0, `${snapshot.watchlist.length - missing.length}/${snapshot.watchlist.length} covered`);

const byRank = [...rows].sort((a, b) => a.rank - b.rank);
check(
  'ranks 1..N continuous',
  byRank.every((r, i) => r.rank === i + 1),
  `rank 1..${byRank.length}`,
);
let strictlyDecreasing = true;
for (let i = 1; i < byRank.length; i++) {
  if (!(byRank[i].implied_value_usd < byRank[i - 1].implied_value_usd)) {
    strictlyDecreasing = false;
    break;
  }
}
check(
  'implied value strictly decreasing by rank',
  strictlyDecreasing,
  `rank 1: $${byRank[0].implied_value_usd.toLocaleString('en-US')}, rank ${byRank.length}: $${byRank[byRank.length - 1].implied_value_usd.toLocaleString('en-US')}`,
);
check(
  'implied values all positive whole dollars',
  rows.every((r) => Number.isSafeInteger(r.implied_value_usd) && r.implied_value_usd > 0 && r.implied_value_usd <= 1e14),
);

let badSteps = 0;
let badStepLen = 0;
for (const r of rows) {
  if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) badSteps++;
  for (const s of r.farm_steps ?? []) {
    const len = s.trim().length;
    if (len < 20 || len > 600) badStepLen++;
  }
}
check('farm steps 3..12 per row', badSteps === 0, badSteps === 0 ? `${rows.length} rows x ${rows[0].farm_steps.length} steps` : `${badSteps} rows bad`);
check('farm steps 20..600 characters', badStepLen === 0, badStepLen === 0 ? 'all within range' : `${badStepLen} steps out of range`);

const dossierBytes = statSync(join(outDir, 'dossier.json')).size;
check('dossier <= 1.5 MiB', dossierBytes <= 1_572_864, `${dossierBytes} bytes`);
const boardBytes = statSync(join(outDir, 'board.json')).size;
check('board.json <= 8 MiB', boardBytes <= 8_388_608, `${boardBytes} bytes`);

let dashBytes = 0;
let dashFiles = 0;
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else {
      dashBytes += statSync(path).size;
      dashFiles++;
    }
  }
};
walk(join(outDir, 'dashboard'));
check('dashboard source < 64 KiB', dashBytes < 65_536, `${dashFiles} files, ${dashBytes} bytes`);

const shots = readdirSync(join(outDir, 'screenshots')).filter((n) => !n.startsWith('.'));
let shotsOk = shots.length >= 3 && shots.length <= 4;
let shotsDetail = `${shots.length} images`;
for (const name of shots) {
  const size = statSync(join(outDir, 'screenshots', name)).size;
  if (size > 524_288) {
    shotsOk = false;
    shotsDetail += `; ${name} ${size} bytes over cap`;
  }
}
check('screenshots 3..4, each <= 512 KiB', shotsOk, shotsDetail);

const dataText = readFileSync(join(outDir, 'data.js'), 'utf8');
const radar = JSON.parse(dataText.replace(/^window\.RADAR=/, '').replace(/;\s*$/, ''));
check(
  'data.js agrees with board.json',
  radar.rows.length === rows.length &&
    radar.rows.every((r, i) => r.slug === byRank[i].slug && r.implied_value_usd === byRank[i].implied_value_usd),
  `${radar.rows.length} rows, live ${radar.live.length}, model ${radar.model_version}`,
);

console.log(failures === 0 ? 'VERIFY: all checks passed' : `VERIFY: ${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
