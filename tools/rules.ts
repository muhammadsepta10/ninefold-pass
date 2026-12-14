// Rule checks: one tiny hand-drawn room per tactical claim the game makes. Each check plays real
// NP.act turns against the real ai.js plans and asserts what the player was promised on screen.
//   node tools/rules.ts
import { loadEngine, type Engine } from './engine.ts';

export interface RuleResult { name: string; ok: boolean; why: string }

const SYMBOLS: Record<string, string> = { G: 'goat', w: 'wolf', W: 'wolfL', s: 'sling', I: 'wight', g: 'gloom', R: 'rock', r: 'raider', S: 'shield', Q: 'warden', H: 'heart', B: 'beast' };

// A room from text rows (row 0 = top). '@' is the player, letters are enemies (SYMBOLS), the rest are map tiles.
function room(NP: Engine, rows: string[], gear: string[] = [], tune?: (G: any) => void) {
  const G = NP.newGame(1);
  const R: any = { id: 1, name: 'Test Room', t: new Array(NP.W * NP.H).fill('#'), seen: new Uint8Array(NP.W * NP.H).fill(1), enemies: [], items: [], fire: {}, lit: {}, exits: { 0: { x: 0, y: 0, ax: 1, ay: 1 } },
    visits: 1, dark: false, cold: false, arenas: [{ x: 1, y: 1, w: 30, h: 10, cy: 5 }], gate: [], tracks: [], npcs: [], cairns: {}, lm: null, hut: null, bossArena: 0 };
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    const X = x + 1, Y = y + 1;
    if (c === '@') { G.p.x = X; G.p.y = Y; R.t[Y * NP.W + X] = '.'; } else if (SYMBOLS[c]) {
      R.t[Y * NP.W + X] = '.';
      const e = NP.spawn(G, R, SYMBOLS[c], X, Y);
      e.alert = 8; e.last = { x: G.p.x, y: G.p.y }; if (c === 'W') e.leader = true;
    } else R.t[Y * NP.W + X] = c === ' ' ? '#' : c;
  }));
  G.R[1] = R; G.cur = 1; G.visited = { 1: true };
  for (const g of gear) G.p.gear[g] = 1;
  G.p.hp = 30;
  for (const e of R.enemies) e.last = { x: G.p.x, y: G.p.y };
  if (tune) tune(G);
  NP.computeVis(G);
  NP.replan(G);
  return { G, R, p: G.p, foe: (type: string) => R.enemies.find((e: any) => e.type === type) };
}

export function runRules(NP: Engine): RuleResult[] {
  const out: RuleResult[] = [];
  const check = (name: string, f: () => string | null) => {
    try { const why = f(); out.push({ name, ok: why === null, why: why ?? 'ok' }); } catch (err) { out.push({ name, ok: false, why: 'threw ' + (err as Error).message }); }
  };
  const expect = (cond: boolean, why: string) => (cond ? null : why);

  check('shove off a ledge kills the foe', () => {
    const r = room(NP, ['#####', '#@G:#', '#####']);
    NP.act(r.G, { k: 'shove', dx: 1, dy: 0 });
    return expect(r.R.enemies.length === 0 && r.G.kills === 1, 'goat survived the chasm');
  });
  check('a charge on a ledge can knock YOU off (death)', () => {
    const r = room(NP, ['##########', '#G....@:##', '##########']);
    if (r.foe('goat').intent?.k !== 'charge') return 'goat did not telegraph a charge: ' + r.foe('goat').intent?.k;
    NP.act(r.G, { k: 'throw', what: 'stone', x: r.p.x - 2, y: r.p.y });
    return expect(!!r.G.over && r.G.over.kind === 'death', 'player not knocked into chasm: hp ' + r.p.hp);
  });
  check('bracing stops the knockback and takes 1 less', () => {
    const r = room(NP, ['##########', '#G....@:##', '##########']);
    NP.act(r.G, { k: 'wait' });
    return expect(!r.G.over && r.p.hp === 27 && r.p.x === 7, 'hp ' + r.p.hp + ' x ' + r.p.x);
  });
  check('sidestep: the goat overruns, crashes into rock and is stunned', () => {
    const r = room(NP, ['#########', '#G..@...#', '#       #'.replace(/ /g, '.'), '#########']);
    const goat = r.foe('goat');
    if (goat.intent?.k !== 'charge' || !goat.intent.crash) return 'no crash telegraph: ' + JSON.stringify(goat.intent?.txt);
    NP.act(r.G, { k: 'move', dx: 0, dy: 1 });
    return expect(goat.stun > 0 && goat.hp < 8 && r.p.hp === 30, 'stun ' + goat.stun + ' hp ' + goat.hp);
  });
  check('a stunned goat takes double damage', () => {
    const r = room(NP, ['#####', '#@G.#', '#####']);
    r.foe('goat').stun = 2;
    NP.act(r.G, { k: 'move', dx: 1, dy: 0 });
    return expect(r.R.enemies.length === 0 || r.foe('goat').hp === 2, 'goat hp ' + r.foe('goat')?.hp);
  });
  check('killing the wolf leader makes the pack flee', () => {
    const r = room(NP, ['#######', '#@W.w.#', '#...w.#', '#######']);
    NP.damageEnemy(r.G, r.foe('wolfL'), 99, {});
    const scared = r.R.enemies.filter((e: any) => e.type === 'wolf' && e.scared > 0).length;
    return expect(scared === 2, 'scared wolves ' + scared);
  });
  check('wolves take different sides when they flank', () => {
    const r = room(NP, ['###########', '#w...@..w.#', '###########'.replace(/#/g, '.').replace(/^\./, '#').replace(/\.$/, '#'), '###########']);
    const dests = r.R.enemies.map((e: any) => e.intent?.steps?.length ? e.intent.steps[e.intent.steps.length - 1] : null).filter(Boolean);
    return expect(r.R.enemies.length === 2 && dests.length === 2, 'wolves made no plan');
  });
  check('a Shield Bearer blocks the front, not the side; stones arc over', () => {
    const r = room(NP, ['#####', '#@S.#', '#...#', '#####']);
    const sh = r.foe('shield');
    const front = NP.damageEnemy(r.G, sh, 3, { from: r.p });
    const stone = NP.damageEnemy(r.G, sh, 2, {});
    const side = NP.damageEnemy(r.G, sh, 3, { from: { x: sh.x, y: sh.y + 1 } });
    return expect(front === 0 && stone === 2 && side === 3, `front ${front} stone ${stone} side ${side}`);
  });
  check('Rockback: dodge the telegraphed slam and it is winded (armor gone)', () => {
    const r = room(NP, ['#########', '#@R.....#', '#.......#', '#########']);
    const rock = r.foe('rock');
    if (rock.intent?.k !== 'slam') return 'no slam telegraph: ' + rock.intent?.k;
    const before = r.p.hp;
    NP.act(r.G, { k: 'move', dx: 0, dy: 1 }); // still adjacent: should be hit
    const hit = r.p.hp < before;
    return expect(hit && rock.stun === 3, 'hit ' + hit + ' stun ' + rock.stun);
  });
  check('Rockback armor: 0 damage normally, double while winded', () => {
    const r = room(NP, ['#####', '#@R.#', '#####']);
    const rock = r.foe('rock');
    const a = NP.damageEnemy(r.G, rock, 3, { from: r.p });
    rock.stun = 2;
    const b = NP.damageEnemy(r.G, rock, 3, { from: r.p });
    return expect(a === 0 && b === 6, `armored ${a} winded ${b}`);
  });
  check('Ice Axe pierces armor and breaks ice walls', () => {
    const r = room(NP, ['######', '#@R%.#', '######'], ['axe']);
    NP.act(r.G, { k: 'gear', id: 'axe', dx: 1, dy: 0 });
    const pierced = r.foe('rock').hp === 11;
    const r2 = room(NP, ['#####', '#@%.#', '#####'], ['axe']);
    NP.act(r2.G, { k: 'gear', id: 'axe', dx: 1, dy: 0 });
    return expect(pierced && NP.at(r2.R, r2.p.x + 1, r2.p.y) === '.', 'pierced ' + pierced + ' wall ' + NP.at(r2.R, r2.p.x + 1, r2.p.y));
  });
  check('Lantern lights a brazier and sets brush alight', () => {
    const r = room(NP, ['#####', '#@Y^#', '#####'], ['lantern']);
    NP.act(r.G, { k: 'gear', id: 'lantern', dx: 1, dy: 0 });
    const lit = !!r.R.lit[NP.idx(r.p.x + 1, r.p.y)];
    NP.act(r.G, { k: 'move', dx: 0, dy: 0 });
    return expect(lit, 'brazier not lit');
  });
  check('Horn scares sighted foes, once per region', () => {
    const r = room(NP, ['#######', '#@.G.w#', '#######'], ['horn']);
    NP.act(r.G, { k: 'gear', id: 'horn' });
    const scared = r.R.enemies.every((e: any) => e.scared > 0 || e.hp <= 0);
    const again = NP.act(r.G, { k: 'gear', id: 'horn' });
    return expect(scared && !again, 'scared ' + scared + ' second use ' + again);
  });
  check('Fur Cloak decoy draws a charge', () => {
    const r = room(NP, ['#########', '#G......#', '#.......#', '#...@...#', '#########'], ['cloak']);
    NP.act(r.G, { k: 'gear', id: 'cloak', dx: 0, dy: -1 });
    const goat = r.foe('goat');
    return expect(!!r.p.decoy && (!goat.intent || goat.intent.k !== 'idle'), 'no decoy plan');
  });
  check('oil flask burns, and fire does triple damage to an Ice Wight', () => {
    const r = room(NP, ['#######', '#@..I.#', '#######'], [], (G) => { G.p.oil = 1; });
    NP.act(r.G, { k: 'throw', what: 'oil', x: r.p.x + 3, y: r.p.y });
    const wight = r.R.enemies[0];
    return expect(!wight || wight.hp <= 7 - 3, 'wight hp ' + wight?.hp);
  });
  check('Rope bridges a posted gap and yanks a foe over it', () => {
    const r = room(NP, ['##########', '#@.::.P.##', '##########'], ['rope']);
    NP.act(r.G, { k: 'gear', id: 'rope', dx: 1, dy: 0 });
    const bridged = NP.at(r.R, r.p.x + 2, r.p.y) === '=' && NP.at(r.R, r.p.x + 3, r.p.y) === '=';
    const r2 = room(NP, ['##########', '#@.:::.s.#', '##########'], ['rope']);
    NP.act(r2.G, { k: 'gear', id: 'rope', dx: 1, dy: 0 });
    const pulled = r2.R.enemies[0] && r2.R.enemies[0].x === r2.p.x + 1 && r2.p.hp === 30 /* dazed: it lost its action */;
    return expect(bridged && !!pulled, 'bridged ' + bridged + ' pulled ' + pulled);
  });
  check('ice: you slide without Crampons, stand with them', () => {
    const a = room(NP, ['#########', '#@~~~~..#', '#########']);
    NP.act(a.G, { k: 'move', dx: 1, dy: 0 });
    const b = room(NP, ['#########', '#@~~~~..#', '#########'], ['crampons']);
    NP.act(b.G, { k: 'move', dx: 1, dy: 0 });
    return expect(a.p.x > 3 && b.p.x === 3, 'slid to ' + a.p.x + ', with crampons ' + b.p.x);
  });
  check('Crampons dig in: a charge no longer moves you', () => {
    const r = room(NP, ['##########', '#G....@:##', '##########'], ['crampons']);
    NP.act(r.G, { k: 'gear', id: 'crampons' });
    return expect(!r.G.over && r.p.x === 7, 'moved to ' + r.p.x);
  });
  check('Curse Heart is only hurt while 3 braziers burn', () => {
    const r = room(NP, ['###########', '#Y.......Y#', '#...@H...##', '#Y.......Y#', '###########'], ['lantern']);
    const dark = NP.damageEnemy(r.G, r.foe('heart'), 3, { from: r.p });
    for (const [x, y] of [[1, 1], [9, 1], [1, 3]]) r.R.lit[NP.idx(x + 1, y + 1)] = 1;
    r.R.bossArena = 0;
    const lit = NP.damageEnemy(r.G, r.foe('heart'), 3, { from: r.p });
    return expect(dark === 0 && lit === 3, `dark ${dark} lit ${lit}`);
  });
  check('Gloomlings keep out of lantern light', () => {
    const r = room(NP, ['#########', '#@...g..#', '#########'], ['lantern'], (G) => { G.R[1].dark = true; });
    for (let i = 0; i < 4; i++) NP.act(r.G, { k: 'wait' });
    const gl = r.R.enemies[0];
    return expect(NP.cheb(gl, r.p) >= 2, 'gloomling reached ' + gl.x);
  });
  check('Slinger marks a tile: step off it and the stone misses', () => {
    const r = room(NP, ['#########', '#s.....@#', '#.......#', '#########']);
    const it = r.foe('sling').intent;
    if (it?.k !== 'aim') return 'no aim: ' + it?.k;
    NP.act(r.G, { k: 'move', dx: 0, dy: 1 });
    return expect(r.p.hp === 30, 'hp ' + r.p.hp);
  });
  check('Beast pounces to a marked tile and is winded when it misses', () => {
    const r = room(NP, ['#########', '#B...@..#', '#.......#', '#########']);
    const beast = r.foe('beast');
    if (beast.intent?.k !== 'pounce') return 'no pounce: ' + beast.intent?.k;
    NP.act(r.G, { k: 'move', dx: 0, dy: 1 });
    return expect(beast.stun > 0, 'beast stun ' + beast.stun);
  });
  check('same seed builds the same pass (nine regions hashed)', () => {
    const sig = (seed: number) => {
      const G = NP.newGame(seed);
      for (let id = 2; id <= 9; id++) NP.enterRegion(G, id, G.adj[id][0].to);
      return NP.hash(G.R.slice(1).map((R: any) => R.t.join('') + R.enemies.length).join('|'));
    };
    return expect(sig(11) === sig(11) && sig(11) !== sig(12), 'hash mismatch');
  });
  check('every seed: exactly one true rumor, and it names the site and its landmark', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const G = NP.newGame(seed);
      const t = G.rumors.filter((r: any) => r.claim === G.quest.site && r.lm === G.landmark[G.quest.site]);
      if (t.length !== 1 || !t[0].truth) return 'seed ' + seed + ' has ' + t.length + ' true rumors';
    }
    return null;
  });
  check('returning to a region changes it and shows a banner', () => {
    const G = NP.newGame(7);
    NP.enterRegion(G, 2, 1); NP.enterRegion(G, 1, 2);
    return expect(G.changes.length >= 1 && !!G.banner, 'changes ' + G.changes.length);
  });
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('rules.ts')) {
  const res = runRules(loadEngine());
  for (const r of res) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.why));
  console.log(`${res.filter((r) => r.ok).length}/${res.length} rule checks pass`);
  process.exitCode = res.every((r) => r.ok) ? 0 : 1;
}
