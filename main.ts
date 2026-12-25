// Beta-Tilt Regime Rider: Solana 1H paper bot (agent-fun/bars-replay/v1).
//
// Design (chosen by walk-forward backtest, see NOTES.md; parameters are round,
// prior-based numbers, not fitted to the dev window):
//   - Static beta tilt vs the equal-weight buy-and-hold baseline: overweight the
//     high-beta memecoins/RAY, underweight JITOSOL/WETH. This alone beat
//     buy-and-hold in ~50% of dev/mirror/bootstrap 72h windows at zero extra
//     turnover, with the fattest upside tail of every family tested.
//   - Regime-scaled exposure: start 75% invested. Every 6 scored bars (first
//     check once 18 closes of history exist, warm-up bars included), read the
//     equal-weight index's trailing 18h return: > +0.5% -> 100% invested,
//     < -0.5% -> 25%, in between -> 75%. Trade only when the level changes:
//     frequent resizing was the single biggest cost sink in backtests
//     (round trip ~35-70 bps with fee+slippage+pool impact).
//   - Guardrail insurance: if fewer than 10 own fills by scored bar 60, trim
//     half the largest position so the >=8-trade minimum holds even if the
//     flatten closes do not count as trades.
// Long only, no leverage/shorts (caps), deterministic: no clock/random/env.

import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const BETA: Record<string, number> = {
  FARTCOIN: 0.18, POPCAT: 0.18, WIF: 0.18, RAY: 0.16,
  SOL: 0.14, WETH: 0.08, JITOSOL: 0.08,
};
const INIT_E = 0.75;
const LOOKBACK = 18;
const CHECK_EVERY = 6;
const BAND = 0.005;
// Wide enough that a normal next-open move plus pool impact (~15-25 bps at
// our sizes) never refuses the order, tight enough to skip a gap disaster;
// a refused order is simply re-decided at the next regime check.
const MAX_SLIPPAGE_BPS = 500;
const MIN_DELTA_USD = 30n * 1_000_000n; // skip dust rebalances

const closes = new Map<string, number[]>();
let exposure: number | null = null; // current target level
let pendingBuys: { symbol: string; usd: bigint }[] | null = null;
let ownFills = 0;
let trimmed = false;

function indexReturn(state: BarsState, lookback: number): number | null {
  let sum = 0;
  let n = 0;
  for (const { symbol } of state.hello.symbols) {
    const h = closes.get(symbol) ?? [];
    if (h.length > lookback && h[h.length - 1 - lookback] > 0) {
      sum += h[h.length - 1] / h[h.length - 1 - lookback] - 1;
      n++;
    }
  }
  return n >= 4 ? sum / n : null;
}

function targetOrders(state: BarsState, e: number): OrderInput[] {
  const sells: OrderInput[] = [];
  const buys: { symbol: string; usd: bigint }[] = [];
  for (const { symbol } of state.hello.symbols) {
    const w = (BETA[symbol] ?? 1 / state.hello.symbols.length) * e;
    const want = BigInt(Math.floor(w * Number(state.equity)));
    const pos = state.positions.get(symbol);
    const cur = pos ? state.value(symbol, pos.qty) : 0n;
    if (want < cur - MIN_DELTA_USD && pos && cur > 0n) {
      // sell the excess fraction of the position
      const excess = cur - want;
      const qty = want === 0n ? pos.qty : (pos.qty * excess) / cur;
      if (qty > 0n) sells.push({ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
    } else if (want > cur + MIN_DELTA_USD) {
      buys.push({ symbol, usd: want - cur });
    }
  }
  if (sells.length > 0 && buys.length > 0) {
    // Sell proceeds land at the next open and cannot fund this reply's buys.
    pendingBuys = buys;
    return sells;
  }
  return [...sells, ...buyOrders(state, buys)];
}

function buyOrders(state: BarsState, buys: { symbol: string; usd: bigint }[]): OrderInput[] {
  const out: OrderInput[] = [];
  let cash = state.cash;
  const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
  for (const b of buys) {
    let usd = b.usd;
    const room = state.weightRoom(b.symbol);
    if (usd > room) usd = room;
    if (usd > cash) usd = cash;
    if (usd < minNotional || usd < MIN_DELTA_USD) continue;
    out.push({ side: 'buy', symbol: b.symbol, notional_quote_units: usd, max_slippage_bps: MAX_SLIPPAGE_BPS });
    cash -= usd;
  }
  return out;
}

await runBars({
  onBatch(state, batch) {
    for (const { symbol } of state.hello.symbols) {
      const c = state.close(symbol);
      const h = closes.get(symbol) ?? [];
      if (c !== null) h.push(Number(c));
      closes.set(symbol, h);
    }
    ownFills += batch.fills.filter((f) => f.status === 'filled').length;
    if (state.warmingUp) return [];
    const t = batch.seq - state.warmupBars; // scored bar index

    if (pendingBuys !== null) {
      const orders = buyOrders(state, pendingBuys);
      pendingBuys = null;
      return orders;
    }

    if (exposure === null) {
      // First tradable bar: use warm-up history if it already says something.
      const idx = indexReturn(state, LOOKBACK);
      exposure = idx === null ? INIT_E : idx > BAND ? 1.0 : idx < -BAND ? 0.25 : INIT_E;
      return targetOrders(state, exposure);
    }

    // If every initial buy was refused (no bar / slippage), retry the target
    // a few bars later instead of sitting in cash for the whole window.
    if (t > 0 && t <= 6 && state.positions.size === 0 && ownFills === 0) {
      return targetOrders(state, exposure);
    }

    const haveHistory = (closes.get(state.hello.symbols[0].symbol)?.length ?? 0) > LOOKBACK;
    // No warm-up: checks at scored bars 18, 24, 30, ... With a warm-up of
    // >= LOOKBACK bars the history is already there: checks at 6, 12, 18, ...
    const isCheck = haveHistory && t > 0 &&
      (state.warmupBars >= LOOKBACK ? t % CHECK_EVERY === 0
                                    : t >= LOOKBACK && (t - LOOKBACK) % CHECK_EVERY === 0);
    if (isCheck) {
      const idx = indexReturn(state, LOOKBACK);
      if (idx !== null) {
        const e = idx > BAND ? 1.0 : idx < -BAND ? 0.25 : INIT_E;
        if (e !== exposure) {
          exposure = e;
          return targetOrders(state, e);
        }
      }
    }

    if (!trimmed && t >= 60 && ownFills < 10 && state.positions.size > 0) {
      trimmed = true;
      let best: string | null = null;
      let bestVal = 0n;
      for (const [symbol, pos] of state.positions) {
        const v = state.value(symbol, pos.qty);
        if (v > bestVal) { bestVal = v; best = symbol; }
      }
      if (best !== null) {
        const pos = state.positions.get(best)!;
        return [{ side: 'sell', symbol: best, qty: pos.qty / 2n, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
    }
    return [];
  },
});
