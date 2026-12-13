// RIPTIDE — a six hour paper sprint bot for the pump.fun bonding-curve replay.
//
// The shape of this market, measured on the house dev window: 1,222 coins, 35 of them complete the
// curve, and the median coin's peak is only ~1.24x its create price. Fees are 1.25% a side plus
// 210,000 lamports of transaction cost per order, so a round trip needs ~4% of movement to break
// even and the median coin never gets there. What pays is the thin tail: the 8.7% of coins whose
// real reserve climbs past 30 SOL. The bot therefore waits for evidence that a coin is being
// accumulated — several distinct wallets pushing SOL in, the newer half of the tape carrying more
// inflow than the older half, price holding near its recent high — and sizes in as the tail
// declares itself rather than spreading itself across the median.
//
// Three mechanisms keep it alive:
//   entry    a tape read per coin: net inflow, distinct buyers, buyer concentration, price against
//            the window high, acceleration between the two halves of the tape, and curve age
//   exit     a hard stop against cost, a trailing stop once a position has paid for the trip, a
//            flow-reversal cut and a time limit; a completed curve is closed by the replay itself
//   pacing   the competition asks for a round trip on 20 coins, so the bot round trips one small
//            ticket on a deep curve it has not tried yet, and stops once the target is covered
//
// Two rules of bookkeeping matter more than they look. Every order the shim reports is released
// from the in-flight sets — filled, rejected or failed — because a rejected or failed order that
// lingers there would block its coin for the rest of the run. And a coin is never bought twice on
// one batch, so its size cap is never met by two of our own orders at once.
//
// Deterministic throughout: no clock, no randomness, and nothing iterated but the insertion-ordered
// maps the shim fills from the batch stream.

import type { Batch, Bot, BotState, Curve, OrderInput, Pubkey } from './vendor/makefun-bot.ts';
import { TUNE } from './tuning.ts';

interface Trade {
  slot: number;
  sol: number;
  buy: boolean;
  user: string;
  price: number;
}

/** What the tape says about one coin when a batch closes. */
interface Read {
  net: number;
  buys: number;
  buyers: number;
  topShare: number;
  priceStart: number;
  priceNow: number;
  priceHigh: number;
  olderNet: number;
  newerNet: number;
  span: number;
}

interface Book {
  trades: Trade[];
  createdSlot: number;
}

interface Opened {
  price: number;
  slot: number;
}

const LAMPORTS = 1e9;

export function createStrategy(): Bot {
  const books = new Map<Pubkey, Book>();
  const peakRatio = new Map<Pubkey, number>();
  const opened = new Map<Pubkey, Opened>();
  /** A coin that was traded and closed is left alone for a while: re-entering a fading curve is churn. */
  const cooldown = new Map<Pubkey, number>();
  const entries = new Map<Pubkey, number>();
  const roundTripped = new Set<Pubkey>();
  const probeTried = new Set<Pubkey>();
  const probing = new Set<Pubkey>();
  const buysInFlight = new Set<Pubkey>();
  const sellsInFlight = new Set<Pubkey>();
  let lastProbeSlot = -1_000_000;

  /** SOL per token as a float: only ratios of this are ever used. */
  const priceOf = (curve: Curve): number => {
    const tokens = curve.virtual_token_reserves;
    if (tokens === 0n) return 0;
    return Number(curve.virtual_quote_reserves) / Number(tokens);
  };

  /** Read the last TUNE.windowTrades trades of one coin, or null when the tape is too short. */
  const readTape = (book: Book): Read | null => {
    const tape = book.trades;
    if (tape.length < TUNE.minTrades) return null;
    const win = tape.slice(tape.length - TUNE.windowTrades);
    const half = Math.floor(win.length / 2);
    let net = 0;
    let buys = 0;
    let olderNet = 0;
    let newerNet = 0;
    let priceHigh = 0;
    let buySol = 0;
    const perUser = new Map<string, number>();
    for (let i = 0; i < win.length; i += 1) {
      const t = win[i] as Trade;
      const signed = t.buy ? t.sol : -t.sol;
      net += signed;
      if (i < half) olderNet += signed;
      else newerNet += signed;
      if (t.buy) {
        buys += 1;
        buySol += t.sol;
        perUser.set(t.user, (perUser.get(t.user) ?? 0) + t.sol);
      }
      if (t.price > priceHigh) priceHigh = t.price;
    }
    let top = 0;
    for (const v of perUser.values()) if (v > top) top = v;
    const first = win[0] as Trade;
    const last = win[win.length - 1] as Trade;
    return {
      net,
      buys,
      buyers: perUser.size,
      topShare: buySol > 0 ? top / buySol : 1,
      priceStart: first.price,
      priceNow: last.price,
      priceHigh,
      olderNet,
      newerNet,
      span: last.slot - first.slot,
    };
  };

  const sol = (v: number): bigint => BigInt(Math.floor(v * LAMPORTS));

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const orders: OrderInput[] = [];
      const tx = state.txFeeLamports();

      // ------------------------------------------------ what came back: release every order, whatever it did
      for (const f of batch.fills) {
        buysInFlight.delete(f.mint);
        sellsInFlight.delete(f.mint);
        if (f.status === 'filled' && f.side === 'sell' && Number(f.quote_lamports) / LAMPORTS >= TUNE.roundTripSol) {
          roundTripped.add(f.mint);
        }
        if (f.side === 'sell' && probing.has(f.mint)) probing.delete(f.mint);
      }

      // ------------------------------------------------ tape
      for (const e of batch.events) {
        if (e.event === 'CreateEvent') {
          if (!books.has(e.mint)) books.set(e.mint, { trades: [], createdSlot: e.slot });
          continue;
        }
        if (e.event !== 'TradeEvent') continue;
        let book = books.get(e.mint);
        if (book === undefined) {
          book = { trades: [], createdSlot: e.slot };
          books.set(e.mint, book);
        }
        const vt = Number(e.virtual_token_reserves);
        const vq = Number(e.virtual_quote_reserves);
        book.trades.push({
          slot: e.slot,
          sol: Number(e.sol_amount) / LAMPORTS,
          buy: e.is_buy === true,
          user: e.user,
          price: vt > 0 ? vq / vt : 0,
        });
        if (book.trades.length > TUNE.tapeCap) book.trades.splice(0, book.trades.length - TUNE.tapeCap);
      }

      // ------------------------------------------------ exits
      for (const [mint, holding] of state.positions) {
        if (sellsInFlight.has(mint) || orders.length >= TUNE.maxOrders) continue;
        const curve = state.curves.get(mint);
        if (curve === undefined) continue;
        const held = Number(holding.token_amount);
        const vt = Number(curve.virtual_token_reserves);
        const vq = Number(curve.virtual_quote_reserves);
        if (held <= 0 || vt <= 0) continue;
        const value = (held * vq) / (vt + held);
        const ratio = value / Number(holding.cost_lamports);
        const peak = Math.max(peakRatio.get(mint) ?? 0, ratio);
        peakRatio.set(mint, peak);
        const at = opened.get(mint);
        const age = at === undefined ? 0 : state.slot - at.slot;
        const book = books.get(mint);
        const read = book === undefined ? null : readTape(book);
        let why: string | null = null;
        if (ratio <= TUNE.stopLoss) why = 'stop';
        else if (peak >= TUNE.trailArm && ratio <= peak * (1 - TUNE.trail)) why = 'trail';
        else if (age >= TUNE.maxHoldSlots) why = 'age';
        else if (read !== null && read.net <= -TUNE.flipNetSol && ratio >= TUNE.flipMinGain) why = 'flip';
        if (why === null) continue;
        sellsInFlight.add(mint);
        cooldown.set(mint, state.slot + TUNE.cooldownSlots);
        orders.push({ side: 'sell', mint, token_amount: holding.token_amount, max_slippage_bps: 10_000 });
      }

      // ------------------------------------------------ entries, strongest inflow first
      let free = state.freeCashLamports();
      let slots = state.hello.caps.max_open_positions - state.committedPositionCount();
      const picks: { mint: Pubkey; read: Read; score: number }[] = [];
      for (const [mint, book] of books) {
        if (state.positions.has(mint) || buysInFlight.has(mint) || sellsInFlight.has(mint)) continue;
        if ((entries.get(mint) ?? 0) >= TUNE.maxEntriesPerMint) continue;
        if ((cooldown.get(mint) ?? -1) > state.slot) continue;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (state.slot - book.createdSlot < TUNE.minAgeSlots) continue;
        const read = readTape(book);
        if (read === null) continue;
        if (read.span < TUNE.minSpanSlots) continue;
        if (read.net < TUNE.minNetSol) continue;
        if (read.buyers < TUNE.minBuyers) continue;
        if (read.buys < TUNE.minBuys) continue;
        if (read.topShare > TUNE.maxTopShare) continue;
        if (read.priceHigh <= 0 || read.priceStart <= 0) continue;
        // A pullback inside an up-move: off the window high, but the tape still buying.
        const position = read.priceNow / read.priceHigh;
        if (position < TUNE.dipLow || position > TUNE.dipHigh) continue;
        const move = read.priceNow / read.priceStart - 1;
        if (move < TUNE.minMove || move > TUNE.maxMove) continue;
        if (read.newerNet <= 0) continue;
        const floor = Math.max(read.olderNet, TUNE.accelFloorSol);
        if (read.newerNet < floor * TUNE.accel) continue;
        const realSol = Number(curve.real_quote_reserves) / LAMPORTS;
        if (realSol < TUNE.minRealSol || realSol > TUNE.maxRealSol) continue;
        if (state.maxBuyLamports(mint) < sol(TUNE.minTicket)) continue;
        picks.push({ mint, read, score: read.net * (read.newerNet / floor) });
      }
      picks.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : 1));

      for (const pick of picks) {
        if (slots <= 0 || orders.length >= TUNE.maxOrders) break;
        const cap = state.maxBuyLamports(pick.mint);
        const want = sol(TUNE.ticket);
        const amount = cap < want ? cap : want;
        if (amount < sol(TUNE.minTicket) || free < amount + tx) continue;
        buysInFlight.add(pick.mint);
        entries.set(pick.mint, (entries.get(pick.mint) ?? 0) + 1);
        opened.set(pick.mint, { price: pick.read.priceNow, slot: state.slot });
        peakRatio.set(pick.mint, 1);
        orders.push({ side: 'buy', mint: pick.mint, quote_lamports: amount, max_slippage_bps: 10_000 });
        free -= amount + tx;
        slots -= 1;
      }

      // ------------------------------------------------ pyramid into a curve that keeps paying
      for (const [mint, holding] of state.positions) {
        if (orders.length >= TUNE.maxOrders || buysInFlight.has(mint) || sellsInFlight.has(mint)) continue;
        const at = opened.get(mint);
        const curve = state.curves.get(mint);
        const book = books.get(mint);
        if (at === undefined || curve === undefined || book === undefined || curve.complete) continue;
        const read = readTape(book);
        if (read === null) continue;
        const price = priceOf(curve);
        if (price <= 0) continue;
        const staked = Number(holding.cost_lamports) / LAMPORTS;
        if (staked >= TUNE.maxStake) continue;
        if (price < at.price * (1 + TUNE.addStep)) continue;
        if (read.net < TUNE.minNetSol * 0.5) continue;
        if (read.newerNet <= 0) continue;
        const cap = state.maxBuyLamports(mint);
        const want = sol(Math.min(TUNE.ticket, TUNE.maxStake - staked));
        const amount = cap < want ? cap : want;
        if (amount < sol(TUNE.minTicket) || free < amount + tx) continue;
        at.price = price;
        buysInFlight.add(mint);
        orders.push({ side: 'buy', mint, quote_lamports: amount, max_slippage_bps: 10_000 });
        free -= amount + tx;
      }

      // ------------------------------------------------ guardrail pacing, one ticket per fresh coin
      if (
        roundTripped.size < TUNE.probeTarget &&
        state.slot - lastProbeSlot >= TUNE.probeGapSlots &&
        orders.length < TUNE.maxOrders &&
        state.committedPositionCount() < state.hello.caps.max_open_positions
      ) {
        let best: { mint: Pubkey; real: number } | null = null;
        for (const [mint, book] of books) {
          if (state.positions.has(mint) || buysInFlight.has(mint) || probeTried.has(mint) || roundTripped.has(mint)) continue;
          const curve = state.curves.get(mint);
          if (curve === undefined || curve.complete) continue;
          if (book.trades.length < 4) continue;
          const real = Number(curve.real_quote_reserves) / LAMPORTS;
          if (real < TUNE.probeMinRealSol) continue;
          if (state.maxBuyLamports(mint) < sol(TUNE.probeTicket)) continue;
          if (best === null || real > best.real) best = { mint, real };
        }
        const ticket = sol(TUNE.probeTicket);
        if (best !== null && free >= ticket + tx) {
          probing.add(best.mint);
          probeTried.add(best.mint);
          buysInFlight.add(best.mint);
          lastProbeSlot = state.slot;
          orders.push({ side: 'buy', mint: best.mint, quote_lamports: ticket, max_slippage_bps: 10_000 });
          free -= ticket + tx;
        }
      }

      // ------------------------------------------------ a probe ticket goes back out as it lands
      for (const mint of probing) {
        if (orders.length >= TUNE.maxOrders) break;
        if (sellsInFlight.has(mint)) continue;
        const holding = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (holding === undefined || curve === undefined || curve.complete) continue;
        sellsInFlight.add(mint);
        orders.push({ side: 'sell', mint, token_amount: holding.token_amount, max_slippage_bps: 10_000 });
      }

      return orders;
    },
  };
}
