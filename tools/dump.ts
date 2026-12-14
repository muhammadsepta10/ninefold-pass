// Prints one region of one seed as text, enemies and items drawn on top (a debugging aid).
import { loadEngine } from './engine.ts';
const NP = loadEngine();
const [seed, id] = [Number(process.argv[2] ?? 7), Number(process.argv[3] ?? 4)];
const G = NP.newGame(seed);
for (let r = 2; r <= 9; r++) NP.enterRegion(G, r, G.adj[r][0].to);
const R = G.R[id];
const rows: string[] = [];
for (let y = 0; y < NP.H; y++) {
  let s = '';
  for (let x = 0; x < NP.W; x++) {
    const e = NP.enemyAt(R, x, y);
    const it = R.items.find((i: any) => i.x === x && i.y === y);
    s += e ? NP.ENEMY[e.type].ch : it ? '*' : R.npcs.some((n: any) => n.x === x && n.y === y) ? 'T' : R.t[y * NP.W + x];
  }
  rows.push(s);
}
console.log(`seed ${seed} region ${id} ${R.name}; quest ${G.quest.kind} at ${G.quest.site}; gear ${JSON.stringify(G.gearAt)}; need ${JSON.stringify(G.need)}`);
console.log(rows.join('\n'));
