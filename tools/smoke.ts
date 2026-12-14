// Quick check while building: does every seed generate all nine regions, and is each exit reachable?
import { loadEngine } from './engine.ts';

const NP = loadEngine();
const seeds = Number(process.argv[2] ?? 30);
let bad = 0;
for (let seed = 1; seed <= seeds; seed++) {
  try {
    const G = NP.newGame(seed);
    for (let id = 2; id <= 9; id++) NP.enterRegion(G, id, G.adj[id][0].to);
    const stuck: number[] = [];
    for (let id = 1; id <= 9; id++) {
      const R = G.R[id];
      const gate = new Set(R.gate);
      const ex: any[] = Object.values(R.exits);
      const d = NP.bfs(ex[0].ax, ex[0].ay, (x: number, y: number) => NP.TILES[R.t[NP.idx(x, y)]].walk || gate.has(NP.idx(x, y)));
      if (!ex.every((e) => d[NP.idx(e.ax, e.ay)] >= 0)) stuck.push(id);
    }
    if (stuck.length) { bad++; console.log('seed', seed, 'unsound regions', stuck.join(',')); }
  } catch (err) {
    bad++;
    console.log('seed', seed, 'crash', (err as Error).stack?.split('\n').slice(0, 4).join(' | '));
  }
}
console.log(`smoke: ${seeds - bad}/${seeds} seeds ok`);
