// The knobs. Every number here was set against the house dev window with grade-local: the window
// is short (six hours of chain data) so the tape windows are counted in trades rather than seconds,
// and the sizes are kept small enough that the 1%-of-real-reserve cap, not our cash, is what limits
// a position early on.

export const TUNE = {
  /** Trades kept per coin, and the window the tape is read over. */
  tapeCap: 220,
  windowTrades: 24,
  minTrades: 24,
  /** Slots the window has to span, so a burst inside one slot cannot pass for a trend. */
  minSpanSlots: 6,
  /** Curve age before it may be bought: fresh launches are mostly bundled and dumped. */
  minAgeSlots: 40,

  /** Entry gates. */
  minNetSol: 4.5,
  minBuyers: 12,
  minBuys: 14,
  maxTopShare: 0.45,
  nearHigh: 0.9,
  minMove: 0.02,
  maxMove: 1.6,
  accel: 1.25,
  accelFloorSol: 0.2,
  /** Real SOL reserve bounds at entry: below it the order cap is too small, above it the curve is late. */
  minRealSol: 6,
  maxRealSol: 60,

  /** Sizes in SOL. */
  ticket: 0.35,
  minTicket: 0.02,
  maxStake: 1.5,
  addStep: 0.04,

  /** Exits. */
  stopLoss: 0.8,
  trailArm: 1.12,
  trail: 0.16,
  flipNetSol: 3,
  flipMinGain: 1.01,
  maxHoldSlots: 1_400,

  /** Guardrail pacing: the round trips the competition asks for, and the probe that buys them. */
  roundTripSol: 0.01,
  probeTarget: 30,
  probeGapSlots: 24,
  probeTicket: 0.03,
  probeMinRealSol: 20,

  maxOrders: 16,
};
