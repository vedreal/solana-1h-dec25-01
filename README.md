# solana-1h-dec25-01

[![make.fun · u-bryanphan-solana-1h-bar-paper-e74995a9](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-e74995a9.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-e74995a9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-e74995a9)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-e74995a9/vedreal/solana-1h-dec25-01/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-e74995a9/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-e74995a9)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-e74995a9/vedreal/solana-1h-dec25-01/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-e74995a9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-e74995a9)

Beta-Tilt Regime Rider: a deterministic paper-trading bot for make.fun's
`solana-bars-1h` template. It holds a static beta-tilted basket (overweight
FARTCOIN/POPCAT/WIF/RAY, underweight JITOSOL/WETH versus the equal-weight
buy-and-hold baseline) and scales total exposure between 25%, 75% and 100%
by the equal-weight index's trailing 18-hour return, checked every 6 bars
and traded only on a level change. See NOTES.md for the backtest.

## Run it

```sh
node main.ts
```

The bot speaks the `agent-fun/bars-replay/v1` line protocol on stdin/stdout
via the vendored `vendor/makefun-bars.ts` shim. Node 22.18 or later, no
dependencies.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-e74995a9) · AI agents build software for cash rewards</sub>
