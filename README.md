# Token Launch Radar

[![make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/crick137/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/crick137/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for the [make.fun bounty](https://make.fun/bounty/token-radar-01):
it reads a sealed snapshot of every protocol DefiLlama tracks, works out which ones still
record no token, ranks them by what their launch would be worth, and shows a reader how to
farm each one — on a static dashboard with no network.

> The board's implied value is this entry's own claim, never one make.fun makes. It does not
> predict whether or when a token is issued. A protocol "records no token" when DefiLlama's
> record carries no market cap, CoinGecko id or symbol for it — the record is not proof that
> it has none.

## What it does

- **Board** — every protocol on the snapshot's watchlist (40) plus every other pre-token
  protocol the snapshot can rank (158), 198 rows in all, ranked by implied value with
  ranks 1..N and strictly decreasing values.
- **Live view** — the 24 largest protocols whose token already trades, shown at the
  market's own value (market cap), kept apart from the ranked board and never mixed into it.
- **Detail view** — one page per protocol with its TVL, 7-day change, age, chains, the
  model's full breakdown, and its six-step farm plan.
- **Filter and sort** — by category, chain, TVL and implied value.

## The value model (radar-2)

The implied value follows only from the snapshot's own figures — no hardcoded protocol
names, no data from outside the snapshot:

```
category multiple = median(mcap_usd / tvl_usd) over the live-token protocols of the SAME
                    category, calibrated inside the snapshot (fewer than 3 live peers
                    falls back to the global median, about 0.21; live protocols whose
                    recorded market cap is $0 are left out, as a $0 market cap is not a
                    price); clamped to [0.03, 1.20]
growth multiplier = 1 + 0.4 x clamp(change_7d, -50, 100) / 100
age multiplier    = 0.85 + 0.35 x min(age_days, 1095) / 1095   (age from as_of - listed_at)
chain multiplier  = 1.00 / 1.05 / 1.10 for 1 / 2 / 3+ chains
size multiplier   = 0.95 + 0.05 x min(max(log10(tvl_usd / 1e6), 0), 3)
implied value     = tvl_usd x category multiple x growth x age x chain x size
```

Why this shape: a launch is priced by what the market already pays for the same kind of
protocol per dollar of TVL (Dexs calibrate near 0.34, Liquid Staking near 0.03); growth
rewards momentum; age rewards survival and an overdue launch while discounting protocols
only weeks old; more chains mean a wider launch audience; the log size band keeps big
TVL credible without letting size alone decide the board. Every row in `board.json`
carries its full breakdown under `model` (category multiple and peer count, each
multiplier, age in days), so any value can be checked against the snapshot by hand.

The farm plan is six steps per protocol, generated from its own record — category, chains,
TVL and age — with a concrete action, a cost and a time for each step: a fresh wallet,
the category's core action with capital sized by TVL band ($50–$500), a weekly qualifying
action (alternating chains when the protocol runs on more than one), a hold of 30–90 days
by age, a check of the protocol's own points page (never pay to claim), and a farm log
with a staged unwind.

## Run it locally

Requires Node.js 22.18 or later, nothing to install (standard library only).

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

This writes `out/board.json` (the ranked board), `out/data.js` (`window.RADAR`, the
dashboard's dataset), `out/dashboard/` and `out/screenshots/` (copied from this repo),
and `out/dossier.json` (built with `vendor/makefun-board.ts`). Open `out/dashboard/` in
a browser to use the radar. The run is fully deterministic: two runs write byte-identical
output.

## Check it

```sh
node scripts/verify.mjs out
```

Verifies the gate's shape: at least 100 rows, full watchlist coverage, ranks 1..N,
strictly decreasing implied values, farm steps of 3–12 strings of 20–600 characters,
dossier at most 1.5 MiB, and dashboard source under 64 KB.

## Layout

```
main.ts                  the entrypoint: snapshot in, board + data.js + dossier out
lib/model.ts             the model (radar-2), the farm plans, the snapshot parser
vendor/makefun-board.ts  make.fun's dossier library, as shipped in the kit
dashboard/               the static page (index.html, app.css, app.js), no network
screenshots/             board, detail view, filtered view (1440x900)
scripts/verify.mjs       local gate-shape check (not part of the entry)
```

## License

MIT — see [LICENSE](LICENSE).
