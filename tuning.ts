// The knobs. Every number here was set against the house dev window with grade-local: the window is
// short (six hours of chain data), so tape windows are counted in trades rather than seconds and
// sizes are kept small enough that the 1%-of-real-reserve cap, not our cash, is what limits a
// position early on. Fees are 1.25% a side, so every unnecessary round trip is a real loss: the
// defaults favour a few large convictions over many small ones.

export const TUNE = {
  /** Trades kept per coin, and the window the tape is read over. */
  tapeCap: 220,
  windowTrades: 24,
  minTrades: 24,
  /** Slots the window has to span, so a burst inside one slot cannot pass for a trend. */
  minSpanSlots: 6,
  /** Curve age before it may be bought: fresh launches are mostly bundled and dumped. */
  minAgeSlots: 40,
  /** After a position closes, that coin is left alone for this many slots. */
  cooldownSlots: 300,
  maxEntriesPerMint: 2,

  /** Entry gates: a pullback inside an accumulation, not a breakout. */
  minNetSol: 8,
  minBuyers: 12,
  minBuys: 15,
  maxTopShare: 1,
  dipLow: 0.6,
  dipHigh: 0.85,
  minMove: 0.1,
  maxMove: 3,
  accel: 0,
  accelFloorSol: 0.2,
  /** Real SOL reserve bounds at entry: below it the order cap is too small, above it the curve is late. */
  minRealSol: 6,
  maxRealSol: 60,

  /** Sizes in SOL. */
  ticket: 1.5,
  minTicket: 0.02,
  maxStake: 1.5,
  addStep: 0.08,

  /** Exits. */
  stopLoss: 0.88,
  trailArm: 1.2,
  trail: 0.28,
  flipNetSol: 6,
  flipMinGain: 1.02,
  maxHoldSlots: 2_500,

  /** Guardrail pacing: the round trips the competition asks for, and the probe that buys them. */
  roundTripSol: 0.01,
  probeTarget: 24,
  probeGapSlots: 24,
  probeTicket: 0.03,
  probeMinRealSol: 20,

  maxOrders: 16,
};
