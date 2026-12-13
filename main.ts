// RIPTIDE entry point. The grader runs `node /bot/main.ts` with this directory mounted at /bot; the
// SDK shim is vendored beside it byte for byte from the kit (vendor/makefun-bot.ts), and the strategy
// and its knobs live next to this file.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy } from './strategy.ts';

await runBot(createStrategy());
