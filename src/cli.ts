#!/usr/bin/env node
import { hostMain } from '@tapisvert/tapis';
import { DEFAULTS, holdem } from './game.ts';

const number = (v: unknown, name: string, min: number): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) throw new Error(`--${name} needs a whole number from ${min} up`);
  return n;
};

await hostMain(
  (v) =>
    holdem({
      stack: number(v.stack, 'stack', 100),
      turnMs: number(v['turn-seconds'], 'turn-seconds', 5) * 1000,
      handsPerLevel: number(v['hands-per-level'], 'hands-per-level', 1),
    }),
  {
    id: 'holdem',
    web: { title: "Texas hold'em", module: new URL(import.meta.url.endsWith('.ts') ? './web.ts' : './web.js', import.meta.url) },
    extra: {
      stack: { type: 'string', default: String(DEFAULTS.stack) },
      'turn-seconds': { type: 'string', default: String(DEFAULTS.turnMs / 1000) },
      'hands-per-level': { type: 'string', default: String(DEFAULTS.handsPerLevel) },
    },
    extraHelp: `  --stack N            chips each player starts with, default ${DEFAULTS.stack}
  --turn-seconds N     time to act, default ${DEFAULTS.turnMs / 1000}
  --hands-per-level N  hands before the blinds go up, default ${DEFAULTS.handsPerLevel}`,
  },
);
