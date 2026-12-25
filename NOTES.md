# NOTES — solana-1h-dec25-01

Entry title: **Beta-Tilt Regime Rider**

## Kit rules extracted (u-bryanphan-solana-1h-bar-paper-e74995a9)

- Free entry (requirements.json `entry_fee: null`), $2.01, top 10 paid.
- Final window: 3 whole UTC days (72 hourly bars) after the deadline,
  recorded after entries close; dev window in kit = 136 bars x 7 symbols
  (FARTCOIN, JITOSOL, POPCAT, RAY, SOL, WETH, WIF), all down over dev.
- Capital $10,000 USDC paper; long only, no shorts/leverage;
  max weight 25%/symbol, max 10 positions, 16 orders/bar.
- Costs: fee 10 bps, slippage 5 bps, plus constant-product pool impact
  `1 + a/D1 (+ a/D2)` against bar depth (depths ~$1.6M-$9.6M/hop, so a
  $1,800 memecoin trade pays ~11 bps impact). Round trip ~35 bps (SOL) to
  ~70 bps (memecoins at full size). Orders decided on bar k fill at bar
  k+1 open; sell proceeds cannot fund same-reply buys; positions flatten
  at the end. Entry runs twice, action logs must match byte for byte.
- Guardrails: >= 8 trades, max drawdown <= 25%. Prize only if net PnL
  beats the equal-weight buy-and-hold house baseline. Rank = net PnL.

## Backtest method

Faithful simulator (next-open fills, fee/slippage/impact, flatten,
sell-then-buy delay) over: (1) all 65 rolling 72h windows of the dev data
(walk-forward style, overlapping), (2) sign-flipped mirror windows
(synthetic rally regime, since dev is one long downtrend), (3) 120 joint
6h-block bootstrap windows with random sign. Families tested: buy-and-hold,
cash, cross-sectional momentum rotation (L 4-24, R 3-12, K 2-4),
per-asset trend, dip mean-reversion, regime-scaled exposure, drawdown
stops, static beta/majors baskets, hybrids. Key findings:

- Frequent resizing/rotation is a cost sink: momentum rotation and smooth
  exposure hybrids (80-110 trades/72h) lost to buy-and-hold in most
  regimes despite good signals. Trade rarely, only on level changes.
- Dip-buying looked best on dev only because it mostly sat in cash
  (median 2-14 trades, fails the 8-trade guardrail, misses rallies).
- Static beta tilt (FART/POP/WIF 18%, RAY 16%, SOL 14%, WETH/JITOSOL 8%)
  beat buy-and-hold ~46-54% of windows in every regime at zero extra
  turnover, with the fattest upside tail (bootstrap p90 +$1,003 vs +$926).
- Regime exposure on the 18h index return (levels 25/75/100%, checked
  every 6 bars) was the most robust overlay; shorter lookbacks whipsawed.

## Chosen strategy

Beta-tilt basket, start 75% invested; every 6 scored bars (first check
once 18 closes exist, warm-up included) set exposure by trailing 18h
equal-weight index return: > +0.5% -> 100%, < -0.5% -> 25%, else 75%.
Trade only on level change, skip deltas < $30, slippage cap 500 bps.
Guardrail trim at bar 60 if own fills < 10. Parameters are round/prior
based, chosen for cross-regime robustness, not dev-window optimum
(init 50% scored slightly better on dev, worse in rallies; rejected).

## Results (72h windows, $10k capital, net PnL)

| strategy | dev med | dev beat BH | mirror med | mirror beat | boot mean | boot beat | boot p90 |
|---|---|---|---|---|---|---|---|
| Buy-and-hold | -361 | - | +308 | - | -49 | - | +926 |
| Momentum rot L18/R12/K3 | -152 | 65% | +11 | 22% | -80 | 47% | +313 |
| Regime 18/6 equal-wt | -77 | 69% | +111 | 28% | -51 | 46% | +535 |
| Static beta tilt | -345 | 46% | +314 | 54% | -47 | 47% | +1,003 |
| **Chosen (beta+regime)** | **-193** | **75%** | **+218** | **45%** | **-47** | **47%** | **+675** |

Median trades 42/72h (incl. flatten), max drawdown well under 25% in all
dev windows. Self-test driving the real `main.ts` over the protocol on
dev data: bars 0-72 PnL -$164 vs buy-and-hold -$686; bars 64-136 -$243
vs -$312; full 136 bars -$288 vs -$869; two runs byte-identical replies.

Honest odds: in a strong 72h rally this still likely trails buy-and-hold
(it starts 75% invested and needs 18h to confirm); it wins by losing far
less in down/choppy windows while keeping most of the upside tail. That
profile maximises the chance of beating the baseline gate with a top-10
net PnL, which is the actual prize condition.

Local build only: no push/bundle/submit done by builder.
