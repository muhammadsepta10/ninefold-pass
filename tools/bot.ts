// A playtest bot. It knows the seed's secrets (where gear and the quest are) so a run can be judged on
// the rules alone: can the quest be finished, can a careless run die, does anything stall or crash.
// It plays only through NP.act, the same entry the keyboard uses, so it exercises the real rules.
import type { Engine } from './engine.ts';

type Act = { k: string; [key: string]: any };
const DIRS8: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];

export interface BotRun {
  result: 'win' | 'death' | 'stall' | 'capped'; // capped = still playing when the action budget ran out; stall = stuck
  turns: number;
  regions: number;
  cause: string;
  kind: string;
  site: number;
  actions: number;
}

export function playSeed(NP: Engine, seed: number, god: boolean, maxActions = 7000, warp = false): BotRun {
  const G = NP.newGame(seed);
  if (warp) {
    // boss rehearsal: all gear, straight to the quest site
    for (const g of NP.GEAR) G.p.gear[g] = 1;
    G.p.oil = 2; G.p.tonic = 3; G.p.stone = 6;
    NP.enterRegion(G, G.quest.site, G.adj[G.quest.site][0].to);
  }
  const W = NP.W, idx = NP.idx;
  const badCells = new Set<string>();
  let actions = 0, lastSig = '', same = 0, dodges = 0, lastKills = 0;

  const dangerSet = (R: any): Set<number> => {
    const s = new Set<number>();
    for (const e of R.enemies) {
      if (e.hp <= 0 || !e.intent) continue;
      const k = e.intent.k;
      if (!['charge', 'butt', 'bite', 'thrust', 'chill', 'bash', 'aim', 'slam', 'pulse', 'pounce'].includes(k)) continue;
      for (const t of e.intent.tiles ?? []) s.add(idx(t.x, t.y));
      for (const t of e.intent.over ?? []) s.add(idx(t.x, t.y));
    }
    return s;
  };

  const safeTile = (R: any, x: number, y: number, danger: Set<number>, allowDanger = false): boolean => {
    const c = NP.at(R, x, y), t = NP.TILES[c];
    if (!t.walk || t.exit || c === '>') return false;
    if (NP.enemyAt(R, x, y) || R.fire[idx(x, y)] || R.npcs.some((n: any) => n.x === x && n.y === y)) return false;
    if (t.ice && !G.p.gear.crampons) return false;
    if (!allowDanger && danger.has(idx(x, y))) return false;
    return true;
  };

  // first step of a shortest path to any goal cell; gate cells count as passable (the bot opens them)
  const stepToward = (R: any, goals: (x: number, y: number) => boolean, danger: Set<number>): Act | null =>
    pathStep(R, goals, danger, false) ?? pathStep(R, goals, new Set(), true);

  const pathStep = (R: any, goals: (x: number, y: number) => boolean, danger: Set<number>, fighting: boolean): Act | null => {
    const gate = new Set<number>(R.gate);
    const p = G.p;
    const prev = new Map<number, number>();
    const q: number[] = [idx(p.x, p.y)];
    prev.set(q[0], -1);
    for (let h = 0; h < q.length; h++) {
      const cur = q[h], x = cur % W, y = (cur / W) | 0;
      if ((x !== p.x || y !== p.y) && goals(x, y)) {
        let c = cur;
        while (prev.get(c) !== idx(p.x, p.y)) c = prev.get(c)!;
        const nx = c % W, ny = (c / W) | 0;
        return { k: 'move', dx: nx - p.x, dy: ny - p.y, _cell: c };
      }
      for (const [dx, dy] of DIRS8) {
        const nx = x + dx, ny = y + dy, ni = idx(nx, ny);
        if (!NP.inb(nx, ny) || prev.has(ni) || badCells.has(R.id + ':' + ni)) continue;
        const isGoal = goals(nx, ny);
        const ch = NP.at(R, nx, ny);
        const passable = isGoal || safeTile(R, nx, ny, danger) || (fighting && !!NP.enemyAt(R, nx, ny)) || (gate.has(ni) && !NP.enemyAt(R, nx, ny)) || (ch === ':' && G.p.gear.rope && dx * dy === 0) || (ch === '%' && G.p.gear.axe);
        if (!passable) continue;
        if (dx && dy && (!NP.tile(R, x + dx, y).walk && !NP.tile(R, x, y + dy).walk)) continue;
        prev.set(ni, cur);
        q.push(ni);
      }
    }
    return null;
  };

  const goalRegion = (): number => {
    const owned = new Set<string>(Object.keys(G.p.gear));
    const reach: number[] = NP.reachable(G, owned);
    for (const g of NP.GEAR) if (!owned.has(g) && reach.includes(G.gearAt[g])) return G.gearAt[g];
    if (G.quest.kind === 'relic' && G.quest.hasRelic) return 1;
    return G.quest.site;
  };

  const nextHop = (from: number, to: number): number => {
    const owned = new Set<string>(Object.keys(G.p.gear));
    const prev = new Map<number, number>([[from, 0]]);
    const q = [from];
    while (q.length) {
      const a = q.shift()!;
      if (a === to) break;
      for (const { to: b, key } of G.adj[a]) {
        const need = G.need[key];
        if (prev.has(b) || (need && !owned.has(need))) continue;
        prev.set(b, a);
        q.push(b);
      }
    }
    if (!prev.has(to)) return G.adj[from][0].to;
    let c = to;
    while (prev.get(c) !== from) c = prev.get(c)!;
    return c;
  };

  // a step into a gap or an ice wall becomes the gear use that opens it
  const opened = (st: Act): Act => {
    const R = G.R[G.cur], p = G.p;
    const nx = p.x + st.dx, ny = p.y + st.dy, c = NP.at(R, nx, ny);
    if (c === ':' && p.gear.rope) return { k: 'gear', id: 'rope', dx: st.dx, dy: st.dy, _bad: R.id + ':' + idx(nx, ny) };
    if (c === '%' && p.gear.axe) return { k: 'gear', id: 'axe', dx: st.dx, dy: st.dy };
    return st;
  };

  const decide = (): Act => {
    const R = G.R[G.cur], p = G.p;
    if (god) p.hp = 999;
    const danger = dangerSet(R);
    const near = R.enemies.filter((e: any) => e.hp > 0 && G.vis[idx(e.x, e.y)]);
    const adj = near.filter((e: any) => NP.cheb(e, p) === 1 && !(e.type === 'heart' && !NP.exposed(R)));
    if (p.hp <= 11 && p.tonic > 0 && !god) return { k: 'quick' };
    // dodge what is marked on my tile
    const shooters = near.filter((e: any) => e.type === 'sling');
    if (danger.has(idx(p.x, p.y)) && dodges < 14) {
      dodges++;
      let best: Act | null = null, bs = -999;
      for (const [dx, dy] of DIRS8) {
        const x = p.x + dx, y = p.y + dy;
        if (!safeTile(R, x, y, danger) || NP.enemyAt(R, x, y)) continue;
        const sc = shooters.length ? -Math.min(...shooters.map((e: any) => NP.cheb(e, { x, y }))) : Math.min(99, ...near.map((e: any) => NP.cheb(e, { x, y }))) + (adj.length ? 0 : 1);
        if (sc > bs) { bs = sc; best = { k: 'move', dx, dy }; }
      }
      if (best) return best;
      if (!adj.length) return { k: 'wait' };
    }
    // adjacent foes: shove into a pit, break a shield, pierce armor, or strike
    for (const e of adj) {
      const [dx, dy] = [e.x - p.x, e.y - p.y];
      const beyond = NP.tile(R, e.x + dx, e.y + dy);
      const def = NP.ENEMY[e.type];
      const heavyLocked = def.heavy && e.stun <= 0;
      if ((beyond.pit || beyond.water) && !heavyLocked && !def.still) return { k: 'shove', dx, dy };
    }
    if (adj.length) {
      const pri = adj.slice().sort((a: any, b: any) => (b.stun > 0 ? 1 : 0) - (a.stun > 0 ? 1 : 0) || (b.leader ? 1 : 0) - (a.leader ? 1 : 0) || a.hp - b.hp);
      for (const e of pri) {
        const [dx, dy] = [e.x - p.x, e.y - p.y];
        const def = NP.ENEMY[e.type];
        if (def.shield && dx * e.face.x + dy * e.face.y < 0 + 0 && NP.sign(p.x - e.x) * e.face.x + NP.sign(p.y - e.y) * e.face.y > 0) {
          // flank: step to a free tile beside it
          for (const [sx, sy] of DIRS8) {
            const x = e.x + sx, y = e.y + sy;
            if (sx * e.face.x + sy * e.face.y <= 0 && safeTile(R, x, y, danger, true) && NP.cheb({ x, y }, p) === 1) return { k: 'move', dx: x - p.x, dy: y - p.y };
          }
          if (p.gear.axe) return { k: 'gear', id: 'axe', dx, dy };
          if (p.gear.lantern) return { k: 'gear', id: 'lantern', dx, dy };
          if (p.stone > 0) return { k: 'throw', what: 'stone', x: e.x, y: e.y };
          return { k: 'shove', dx, dy };
        }
        if (def.armor && e.stun <= 0 && p.gear.axe) return { k: 'gear', id: 'axe', dx, dy };
        if (e.type === 'wight' && p.gear.lantern) return { k: 'gear', id: 'lantern', dx, dy };
        if (def.armor && e.stun <= 0) { const away = DIRS8.find(([ax, ay]) => safeTile(R, p.x + ax, p.y + ay, danger) && NP.cheb({ x: p.x + ax, y: p.y + ay }, e) === 2); if (away) return { k: 'move', dx: away[0], dy: away[1] }; }
        if (def.armor && e.stun <= 0) return { k: 'wait' };
        return { k: 'move', dx, dy };
      }
    }
    // stones arc over shields: soften a Shield Bearer from range
    const guard = near.find((e: any) => e.type === 'shield' && NP.cheb(e, p) <= 6 && NP.cheb(e, p) >= 2 && NP.los(R, p, e));
    if (guard && p.stone > 0) return { k: 'throw', what: 'stone', x: guard.x, y: guard.y };
    // the Curse Heart: light the braziers so it can be hurt
    const heart = R.enemies.find((e: any) => e.type === 'heart' && e.hp > 0);
    if (heart && G.cur === G.quest.site) {
      if (!NP.exposed(R) && p.gear.lantern) {
        const ca = R.arenas[R.bossArena];
        const un = (x: number, y: number) => NP.at(R, x, y) === 'Y' && !R.lit[idx(x, y)] && x >= ca.x && x < ca.x + ca.w && y >= ca.y && y < ca.y + ca.h;
        for (let y = 0; y < NP.H; y++) for (let x = 0; x < W; x++) if (un(x, y) && NP.cheb({ x, y }, p) === 1) return { k: 'gear', id: 'lantern', dx: x - p.x, dy: y - p.y };
        const st = stepToward(R, (x, y) => NP.DIRS.some(([dx, dy]) => un(x + dx, y + dy)) && safeTile(R, x, y, danger), danger);
        if (st) return opened(st);
      }
      if (NP.exposed(R)) { const st = stepToward(R, (x, y) => NP.cheb({ x, y }, heart) === 1, danger); if (st) return opened(st); }
    }
    // go where the plan says
    const goal = goalRegion();
    let st: Act | null = null;
    if (goal === G.cur) {
      const tonic = R.items.find((i: any) => i.kind.startsWith('gear:'));
      const boss = R.enemies.find((e: any) => NP.ENEMY[e.type].boss && e.hp > 0);
      if (G.quest.site === G.cur && boss) {
        st = stepToward(R, (x, y) => NP.cheb({ x, y }, boss) === 1 && safeTile(R, x, y, danger), danger);
      } else if (tonic && G.gearAt[tonic.kind.slice(5)] === G.cur) st = stepToward(R, (x, y) => x === tonic.x && y === tonic.y, danger);
      else if (G.quest.kind === 'relic' && G.quest.bossDead && !G.quest.hasRelic) { const rl = R.items.find((i: any) => i.kind === 'relic'); if (rl) st = stepToward(R, (x, y) => x === rl.x && y === rl.y, danger); }
      else if (G.cur === 1 && G.quest.hasRelic) { const ex = R.exits[0]; st = stepToward(R, (x, y) => x === ex.x && y === ex.y, danger); }
    } else {
      const hop = nextHop(G.cur, goal), ex = R.exits[hop];
      const tonicNear = R.items.find((i: any) => (i.kind === 'tonic' || i.kind === 'stone' || i.kind.startsWith('gear:')) && NP.cheb(i, p) <= 14);
      if (tonicNear) st = stepToward(R, (x, y) => x === tonicNear.x && y === tonicNear.y, danger);
      if (!st) st = stepToward(R, (x, y) => x === ex.x && y === ex.y, danger);
    }
    return st ? opened(st) : { k: 'wait' };
  };

  while (!G.over && actions < maxActions) {
    const a = decide();
    const before = G.turn + ':' + G.p.x + ':' + G.p.y + ':' + G.cur;
    const sig = G.cur + ':' + G.p.x + ':' + G.p.y + ':' + G.p.hp + ':' + G.kills + ':' + G.p.tonic;
    const bad = a._bad;
    delete a._bad; delete a._cell;
    NP.act(G, a);
    if (bad && a.k === 'gear' && G.turn + ':' + G.p.x + ':' + G.p.y + ':' + G.cur === before) badCells.add(bad);
    actions++;
    if (G.kills !== lastKills) { lastKills = G.kills; dodges = 0; }
    if (actions % 40 === 0) dodges = 0;
    G.ev.length = 0;
    same = sig === lastSig ? same + 1 : 0;
    lastSig = sig;
    if (same > 60) break;
  }
  const visited = Object.keys(G.visited).length;
  if (!G.over) return { result: actions >= maxActions ? 'capped' : 'stall', turns: G.turn, regions: visited, cause: (actions >= maxActions ? 'still playing after ' : 'stuck after ') + actions + ' actions', kind: G.quest.kind, site: G.quest.site, actions };
  return { result: G.over.kind, turns: G.turn, regions: visited, cause: G.over.cause || G.over.how, kind: G.quest.kind, site: G.quest.site, actions };
}
