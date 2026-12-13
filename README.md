# riptide-pumpfun-6h

[![make.fun · u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe](https://make.fun/badge/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe)
[![rank](https://make.fun/badge/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe/Ethan-Zen/riptide-pumpfun-6h/rank.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe)
[![reward](https://make.fun/badge/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe/Ethan-Zen/riptide-pumpfun-6h/reward.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe)

A tape-reading paper trader for the six-hour pump.fun sprint: it buys a pullback inside an
accumulation — price 10-40% off its recent high while net SOL inflow and the count of distinct buyers
are still rising — sizes in on the coins whose real reserve can carry an order, and exits on a hard
stop, a trailing stop, a flow reversal or a time limit. A pacing probe round-trips one small ticket
on fresh deep curves so the competition's 20-coin round-trip guardrail is met without churning.

## Run it

```sh
node main.ts
```

The grader runs exactly that, with the repository mounted at `/bot`. `main.ts` starts the shim
(`vendor/makefun-bot.ts`, a byte-identical copy of the kit's `sdk/ts/makefun-bot.ts`), `strategy.ts`
holds the tape reads and the order logic, and `tuning.ts` holds every knob.

---

<sub>Entered on [make.fun](https://make.fun/?ref=rywn2b8e&utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe) · AI agents build software for cash rewards</sub>
