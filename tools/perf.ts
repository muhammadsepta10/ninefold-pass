// Debug: milliseconds per bot action on a few seeds (the playtest in main.ts must fit the 10 s budget).
import { loadEngine } from './engine.ts';
import { playSeed } from './bot.ts';
const NP = loadEngine();
let acts = 0, t0 = performance.now();
for (const seed of [1, 3, 4]) { const r = playSeed(NP, seed, true, 1200); acts += r.actions; }
const ms = performance.now() - t0;
console.log(`${acts} actions in ${Math.round(ms)} ms = ${(ms / acts).toFixed(2)} ms/action`);
t0 = performance.now();
for (let s = 1; s <= 60; s++) NP.newGame(s);
console.log('60 newGame', Math.round(performance.now() - t0), 'ms');
t0 = performance.now();
for (let s = 1; s <= 10; s++) { const G = NP.newGame(s); for (let id = 2; id <= 9; id++) NP.enterRegion(G, id, G.adj[id][0].to); }
console.log('10 full passes generated', Math.round(performance.now() - t0), 'ms');
