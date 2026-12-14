// Debug: rehearse each seed's boss fight alone (all gear, straight to the quest site).
import { loadEngine } from './engine.ts';
import { playSeed } from './bot.ts';
const NP = loadEngine();
const from = Number(process.argv[2] ?? 1), to = Number(process.argv[3] ?? 20);
const god = process.argv[4] !== 'real';
const tally: Record<string, number> = {};
for (let s = from; s <= to; s++) {
  const r = playSeed(NP, s, god, 1500, true);
  tally[r.kind + ':' + r.result] = (tally[r.kind + ':' + r.result] ?? 0) + 1;
  if (r.result !== 'win') console.log(s, r.kind, r.site, r.result, r.turns, r.cause);
}
console.log(JSON.stringify(tally));
