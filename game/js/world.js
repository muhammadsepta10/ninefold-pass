// world.js - the seeded pass: nine regions on a branching graph with loops, gear placed so the
// quest is always reachable, rumors (exactly one true), arena generation and the changes the pass
// makes while you are gone. Same seed = same world. Rules for fighting live in combat.js and ai.js.
(function (NP) {
  'use strict';
  const W = NP.W, H = NP.H, TILES = NP.TILES;

  const BASE_EDGES = [[1, 2], [2, 3], [2, 4], [3, 5], [4, 6], [5, 7], [6, 7], [6, 8], [7, 9]];
  const OPT_EDGES = [[3, 4], [5, 6], [8, 9], [4, 5]];
  // Soft needs: you can walk in without it, but the region is built to punish you. The solver treats them as needs.
  const NODE_NEED = { 5: 'lantern', 6: 'crampons', 7: 'cloak', 9: 'cloak' };

  const idx = (x, y) => y * W + x;
  const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  NP.idx = idx;
  NP.inb = inb;
  NP.at = (R, x, y) => (inb(x, y) ? R.t[y * W + x] : '#');
  NP.tile = (R, x, y) => TILES[NP.at(R, x, y)] || TILES['#'];
  NP.setT = (R, x, y, c) => { if (inb(x, y)) R.t[y * W + x] = c; };
  NP.enemyAt = (R, x, y) => R.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y) || null;
  NP.cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  NP.sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
  NP.rname = (id) => NP.REGIONS[id].name;

  // Breadth-first distances over tiles that pass(x, y). -1 where unreachable.
  NP.bfs = function (sx, sy, pass, limit) {
    const d = new Int16Array(W * H).fill(-1);
    const q = [sx, sy];
    d[idx(sx, sy)] = 0;
    for (let h = 0; h < q.length; h += 2) {
      const x = q[h], y = q[h + 1], dd = d[idx(x, y)];
      if (limit && dd >= limit) continue;
      for (let k = 0; k < 4; k++) {
        const nx = x + NP.DIRS[k][0], ny = y + NP.DIRS[k][1];
        if (!inb(nx, ny) || d[idx(nx, ny)] >= 0 || !pass(nx, ny)) continue;
        d[idx(nx, ny)] = dd + 1;
        q.push(nx, ny);
      }
    }
    return d;
  };

  // ---------------------------------------------------------------- the pass as a graph
  function reachable(G, owned) {
    const seen = new Set([1]), q = [1];
    while (q.length) {
      const a = q.shift();
      for (const { to, key } of G.adj[a]) {
        const need = G.need[key];
        if (seen.has(to) || (need && !owned.has(need)) || (NODE_NEED[to] && !owned.has(NODE_NEED[to]))) continue;
        seen.add(to);
        q.push(to);
      }
    }
    return [...seen].sort((a, b) => a - b);
  }
  NP.reachable = reachable;

  function buildGraph(G, rng) {
    const edges = BASE_EDGES.slice();
    for (const e of OPT_EDGES) if (rng.chance(0.6)) edges.push(e);
    G.edges = edges;
    G.adj = {};
    for (let i = 1; i <= 9; i++) G.adj[i] = [];
    for (const [a, b] of edges) {
      G.adj[a].push({ to: b, key: a + '-' + b });
      G.adj[b].push({ to: a, key: a + '-' + b });
    }
    G.need = {};
    G.need[rng.pick(['4-6', '3-5'])] = 'rope';
    G.need[rng.pick(['5-7', '6-7'])] = 'axe';
    G.need[edges.some((e) => e[0] === 8 && e[1] === 9) && rng.chance(0.5) ? '8-9' : '7-9'] = 'axe';
  }

  // Place each gear item in a region that is reachable with the gear placed before it (a randomizer ordering).
  function placeGear(G, rng) {
    const owned = new Set();
    G.gearAt = {};
    const count = {};
    for (const g of rng.shuffle(NP.GEAR)) {
      const pool = reachable(G, owned).filter((r) => (count[r] || 0) < 2);
      const weighted = [];
      for (const r of pool) for (let k = 0; k < r; k++) weighted.push(r);
      const where = rng.pick(weighted);
      G.gearAt[g] = where;
      count[where] = (count[where] || 0) + 1;
      owned.add(g);
    }
  }

  // The quest, its true site and the five rumors about it (one true, four that fail a check).
  function makeQuest(G, rng) {
    const kind = rng.pick(['relic', 'curse', 'beast']);
    const site = rng.pick(NP.QUESTS[kind].sites);
    G.quest = { kind, site, bossDead: false, done: false, hasRelic: false, fled: false };
    G.landmark = [null].concat(rng.shuffle(NP.LANDMARKS));
    const srcs = [[1, 'cairn'], [2, 'traveler'], [3, 'traveler'], [4, 'cairn'], [6, 'cairn']];
    const trueIdx = rng.int(srcs.length);
    G.rumors = srcs.map(([at, how], i) => {
      let claim = site, lm = G.landmark[site];
      if (i !== trueIdx) {
        const others = [2, 3, 4, 5, 6, 7, 8, 9].filter((r) => r !== site);
        claim = rng.pick(others);
        lm = rng.pick(NP.LANDMARKS.filter((n) => n !== G.landmark[claim]));
        if (rng.chance(0.3)) { claim = site; lm = rng.pick(NP.LANDMARKS.filter((n) => n !== G.landmark[site])); }
      }
      const pool = how === 'cairn' ? NP.CAIRN_TEXT : NP.TRAVELER_TEXT;
      const text = rng.pick(pool).replace('{obj}', NP.QUESTS[kind].obj).replace('{region}', NP.rname(claim)).replace('{lm}', lm).replace('{who}', rng.pick(NP.WHO));
      return { at, how, claim, lm, text, read: false, status: 'unverified', truth: i === trueIdx };
    });
  }

  NP.newGame = function (seed) {
    const rng = NP.makeRng(NP.hash('pass', seed));
    const G = {
      seed, rng: NP.makeRng(NP.hash('play', seed)), turn: 0, cur: 1, R: [null], log: [], ev: [], banner: null, over: null,
      journal: [], changes: [], tracksSeen: {}, kills: 0, visited: {}, nextId: 1,
      p: { x: 1, y: 12, hp: 30, max: 30, gear: {}, tonic: 1, stone: 4, oil: 0, st: { slow: 0, grip: 0, brace: 0, cold: 0 }, decoy: null, hornUsed: false },
    };
    buildGraph(G, rng);
    placeGear(G, rng);
    makeQuest(G, rng);
    const regs = rng.shuffle([2, 3, 4, 5, 6, 7, 8, 9]);
    G.tonicAt = regs.slice(0, 5);
    G.oilAt = rng.shuffle([2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 3);
    G.stoneAt = [1, 2, 4, 6, 8];
    NP.enterRegion(G, 1, 0);
    return G;
  };

  // ---------------------------------------------------------------- arenas
  function stamp(R, kind, a, rng, extra) {
    const put = (x, y, c) => { if (x >= a.x && y >= a.y && x < a.x + a.w && y < a.y + a.h) R.t[idx(x, y)] = c; };
    const cy = a.y + (a.h >> 1), cx = a.x + (a.w >> 1);
    const rx = () => rng.between(a.x + 2, a.x + a.w - 3), ry = () => rng.between(a.y + 1, a.y + a.h - 2);
    const nearDoor = (x, y) => Math.abs(y - cy) <= 1 && (x <= a.x + 1 || x >= a.x + a.w - 2);
    const scatter = (c, n) => { for (let i = 0; i < n; i++) { const x = rx(), y = ry(); if (!nearDoor(x, y)) put(x, y, c); } };
    const blob = (c, n, bw, bh) => {
      for (let i = 0; i < n; i++) {
        const x = rx(), y = ry();
        for (let dx = 0; dx < bw; dx++) for (let dy = 0; dy < bh; dy++) if (!nearDoor(x + dx, y + dy) && rng.chance(0.8)) put(x + dx, y + dy, c);
      }
    };
    if (kind === 'snow') { blob(',', 7, 3, 2); scatter('O', 3); }
    else if (kind === 'brush') { blob('^', 9, 3, 2); scatter('O', 3); blob(',', 2, 3, 2); }
    else if (kind === 'ruins') {
      for (let x = a.x + 2; x < a.x + a.w - 2; x += 3) for (let y = a.y + 2; y < a.y + a.h - 2; y += 3) if (rng.chance(0.75) && !nearDoor(x, y)) put(x, y, 'O');
      blob(',', 2, 3, 2);
    } else if (kind === 'ledge') {
      const top = rng.chance(0.5);
      for (let x = a.x; x < a.x + a.w; x++) {
        const d = 1 + rng.int(3);
        for (let k = 0; k < d; k++) put(x, top ? a.y + k : a.y + a.h - 1 - k, ':');
      }
      blob('^', 3, 3, 2); scatter('O', 4); blob(',', 3, 3, 2);
    } else if (kind === 'bridge') {
      for (let y = a.y; y < a.y + a.h; y++) for (let x = cx - 1; x <= cx + 1; x++) put(x, y, y === cy ? '=' : ':');
      put(cx - 2, cy - 1, 'P'); put(cx + 2, cy + 1, 'P');
      put(cx - 3, cy + 2, 'O'); put(cx + 3, cy - 2, 'O'); put(cx - 4, cy - 3, 'O'); put(cx + 4, cy + 3, 'O');
      blob(',', 2, 3, 2); blob('^', 2, 2, 2);
    } else if (kind === 'ice') {
      for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) {
        const dx = (x - cx) / (a.w * 0.4), dy = (y - cy) / (a.h * 0.45);
        if (dx * dx + dy * dy < 1) put(x, y, '~');
      }
      const south = rng.chance(0.5);
      for (let x = cx - 4; x <= cx + 4; x++) for (let k = 0; k < 1 + rng.int(2); k++) put(x, south ? a.y + a.h - 1 - k : a.y + k, ':');
      scatter('O', 3); blob(',', 2, 2, 2);
    } else if (kind === 'hut') {
      const hx = a.x + 3 + rng.int(a.w - 9), hy = a.y + 2 + rng.int(Math.max(1, a.h - 7));
      for (let x = hx; x < hx + 5; x++) for (let y = hy; y < hy + 3; y++) put(x, y, '#');
      put(hx + 1, hy + 1, '.'); put(hx + 2, hy + 1, 'Y'); put(hx + 3, hy + 1, '.'); put(hx + 2, hy + 2, '.');
      R.hut = { x: hx + 2, y: hy + 2 };
      blob(',', 4, 3, 2); scatter('O', 2);
    } else if (kind === 'hall') {
      for (const [x, y] of [[a.x + 2, a.y + 2], [a.x + a.w - 3, a.y + 2], [a.x + 2, a.y + a.h - 3], [a.x + a.w - 3, a.y + a.h - 3]]) put(x, y, 'Y');
      scatter('O', 6);
    } else if (kind === 'sanctum') {
      stamp(R, 'ruins', a, rng);
      if (extra === 'curse') {
        for (let x = cx - 3; x <= cx + 3; x++) for (let y = cy - 2; y <= cy + 2; y++) put(x, y, '.');
        for (const [x, y] of [[cx - 3, cy - 2], [cx + 3, cy - 2], [cx - 3, cy + 2], [cx + 3, cy + 2]]) put(x, y, 'Y');
      } else {
        for (let x = a.x; x < a.x + a.w; x++) for (let k = 0; k < 1 + rng.int(2); k++) put(x, a.y + k, ':');
        for (let x = cx - 2; x <= cx + 2; x++) for (let y = cy - 2; y <= cy + 2; y++) put(x, y, '.');
        if (extra === 'relic') put(cx + 4, cy, '$');
        else blob('^', 5, 3, 2);
      }
    }
  }

  function carve(R, x0, y0, x1, y1) {
    const sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
    let x = x0, y = y0;
    const open = () => { if (inb(x, y) && R.t[idx(x, y)] === '#') R.t[idx(x, y)] = '.'; };
    open();
    while (x !== x1) { x += sx; open(); }
    while (y !== y1) { y += sy; open(); }
  }

  function floorSpots(R, a) {
    const out = [];
    for (let y = a.y + 1; y < a.y + a.h - 1; y++) for (let x = a.x + 2; x < a.x + a.w - 2; x++) {
      const c = R.t[idx(x, y)];
      if ((c === '.' || c === ',') && !NP.enemyAt(R, x, y) && !R.items.some((i) => i.x === x && i.y === y)) out.push({ x, y });
    }
    return out;
  }

  function spawn(G, R, type, x, y) {
    const e = { id: G.nextId++, type, x, y, hp: NP.ENEMY[type].hp, stun: 0, scared: 0, alert: 0, intent: null, face: { x: 1, y: 0 }, last: null, burn: 0, tick: 0, group: 0 };
    R.enemies.push(e);
    return e;
  }
  NP.spawn = spawn;

  function genRegion(G, id, salt) {
    const rng = NP.makeRng(NP.hash(G.seed, 'region', id, salt));
    const def = NP.REGIONS[id];
    const R = { id, name: def.name, t: new Array(W * H).fill('#'), seen: new Uint8Array(W * H), enemies: [], items: [], fire: {}, lit: {}, exits: {},
      visits: 0, dark: id === 5 || (G.quest.kind === 'curse' && id === G.quest.site), cold: id === 7 || id === 9, arenas: [], gate: [], tracks: [], npcs: [], cairns: {}, lm: null, hut: null };
    // arenas A, B, C left to right
    const rects = [[8, 9], [25, 27], [42, 43]].map(([lo, hi]) => {
      const w = rng.between(11, 12), h = rng.between(9, 13);
      return { x: rng.between(lo, hi), y: rng.between(2, 24 - h), w, h };
    });
    const site = G.quest.site === id;
    const stampKinds = rng.shuffle(def.stamps);
    rects.forEach((a, i) => {
      for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) R.t[idx(x, y)] = '.';
      const bossHere = site && i === 2;
      stamp(R, bossHere ? 'sanctum' : stampKinds[i % stampKinds.length], a, rng, bossHere ? G.quest.kind : null);
      a.cy = a.y + (a.h >> 1);
      for (const dx of [0, a.w - 1]) R.t[idx(a.x + dx, a.cy)] = '.';
      R.arenas.push(a);
    });
    const [A, B, C] = R.arenas;
    const link = (p, q) => {
      const xm = (p.x + p.w + q.x) >> 1;
      carve(R, p.x + p.w, p.cy, xm, p.cy); carve(R, xm, p.cy, xm, q.cy); carve(R, xm, q.cy, q.x - 1, q.cy);
    };
    link(A, B); link(B, C);
    // exits: lower neighbours on the left edge, higher on the right; two per side at rows 7 and 18
    const nb = G.adj[id].map((e) => e.to).sort((a, b) => a - b);
    const lows = nb.filter((n) => n < id), highs = nb.filter((n) => n > id);
    const rowOf = (list, i) => (list.length === 1 ? 12 : [7, 18][i]);
    const gateOf = (n) => (id < n ? G.need[id + '-' + n] : null);
    const mkExit = (to, left, y, need) => {
      const dir = left ? 1 : -1, bx = left ? 0 : W - 1;
      for (let k = 1; k <= 6; k++) R.t[idx(bx + dir * k, y)] = '.';
      R.t[idx(bx, y)] = to === 0 ? '>' : String(to);
      R.exits[to] = { x: bx, y, ax: bx + dir, ay: y };
      const inner = bx + dir * 6;
      if (left) { carve(R, inner, y, A.x - 1, y); carve(R, A.x - 1, y, A.x - 1, A.cy); } else { carve(R, inner, y, C.x + C.w, y); carve(R, C.x + C.w, y, C.x + C.w, C.cy); }
      if (need) {
        const gx = bx + dir * 3;
        for (let k = 0; k < 4; k++) for (let dy = -1; dy <= 1; dy++) R.t[idx(bx + dir * (2 + k), y + dy)] = '.';
        if (need === 'rope') {
          for (let dy = -1; dy <= 1; dy++) { R.t[idx(gx, y + dy)] = ':'; R.t[idx(gx + dir, y + dy)] = ':'; R.gate.push(idx(gx, y + dy), idx(gx + dir, y + dy)); }
          R.t[idx(gx - dir, y - 1)] = 'P'; R.t[idx(gx + 2 * dir, y + 1)] = 'P';
        } else { R.t[idx(gx, y)] = '%'; R.gate.push(idx(gx, y)); R.t[idx(gx, y - 1)] = '#'; R.t[idx(gx, y + 1)] = '#'; }
      }
    };
    if (id === 1) mkExit(0, true, 12, null);
    lows.forEach((n, i) => mkExit(n, true, rowOf(lows, i), null));
    highs.forEach((n, i) => mkExit(n, false, rowOf(highs, i), gateOf(n)));
    // landmark, rumor sources, tracks
    const lmSpot = rng.pick(floorSpots(R, rng.pick([A, B]), G));
    R.t[idx(lmSpot.x, lmSpot.y)] = 'L';
    R.lm = lmSpot;
    G.rumors.forEach((r, i) => {
      if (r.at !== id) return;
      const sp = rng.pick(floorSpots(R, id === 1 ? A : B, G));
      if (r.how === 'cairn') { R.t[idx(sp.x, sp.y)] = 'A'; R.cairns[idx(sp.x, sp.y)] = i; } else R.npcs.push({ x: sp.x, y: sp.y, rumor: i, name: 'Traveler' });
    });
    const toSite = G.adj[id].find((e) => e.to === G.quest.site);
    if (toSite && R.exits[toSite.to]) {
      const ex = R.exits[toSite.to], dir = ex.x === 0 ? 1 : -1;
      for (const k of [1, 6, 7]) {
        const x = ex.x + dir * k;
        if (R.t[idx(x, ex.y)] === '.') { R.t[idx(x, ex.y)] = "'"; R.tracks.push({ x, y: ex.y, to: toSite.to }); }
      }
    }
    if (site) { const s = rng.pick(floorSpots(R, B, G)); R.t[idx(s.x, s.y)] = "'"; R.tracks.push({ x: s.x, y: s.y, to: id }); }
    // items
    const item = (a, kind) => { const sp = rng.pick(floorSpots(R, a, G)); R.items.push({ x: sp.x, y: sp.y, kind }); };
    for (const g of NP.GEAR) if (G.gearAt[g] === id) item(rng.pick([A, B]), 'gear:' + g);
    if (G.tonicAt.includes(id)) item(rng.pick([A, B, C]), 'tonic');
    if (G.oilAt.includes(id)) item(rng.pick([B, C]), 'oil');
    if (G.stoneAt.includes(id)) item(A, 'stone');
    if (R.hut) R.items.push({ x: R.hut.x, y: R.hut.y, kind: 'tonic' });
    // foes
    def.enc.forEach((grp, i) => {
      const a = R.arenas[i];
      if (site && i === 2) return;
      const spots = rng.shuffle(floorSpots(R, a, G));
      let g = 0;
      for (const [type, n] of grp) for (let k = 0; k < n; k++) {
        const sp = spots.pop();
        if (sp) { const e = spawn(G, R, type, sp.x, sp.y); e.group = i + 1; if (type === 'wolfL') e.leader = true; }
        g++;
      }
    });
    if (site) {
      const q = G.quest, cx = C.x + (C.w >> 1), cy = C.cy;
      if (q.kind === 'curse') {
        const h = spawn(G, R, 'heart', cx, cy); h.boss = true; h.group = 3;
        let n = 0;
        for (let y = C.y; y < C.y + C.h; y++) for (let x = C.x; x < C.x + C.w; x++) if (R.t[idx(x, y)] === 'Y') { if (n++ < 2) R.lit[idx(x, y)] = 1; }
        for (const sp of rng.shuffle(floorSpots(R, C, G)).slice(0, 3)) spawn(G, R, 'gloom', sp.x, sp.y).group = 3;
      } else if (q.kind === 'relic') {
        spawn(G, R, 'warden', cx, cy).group = 3;
        R.items.push({ x: cx + 4, y: cy, kind: 'relic' });
      } else spawn(G, R, 'beast', cx, cy).group = 3;
      R.bossArena = 2;
    }
    // Braziers burn everywhere but the dark places (the mine, the Curse chamber), where you light them yourself.
    if (!R.dark) for (let i = 0; i < W * H; i++) if (R.t[i] === 'Y') R.lit[i] = 1;
    return R;
  }

  // Every exit and item can be reached from the arrival tiles (gates count as passable).
  function sound(R) {
    const gate = new Set(R.gate);
    const pass = (x, y) => TILES[R.t[idx(x, y)]].walk || gate.has(idx(x, y));
    const ex = Object.values(R.exits);
    const d = NP.bfs(ex[0].ax, ex[0].ay, pass);
    return ex.every((e) => d[idx(e.ax, e.ay)] >= 0) && R.items.every((i) => d[idx(i.x, i.y)] >= 0) && R.npcs.every((n) => d[idx(n.x, n.y)] >= 0) &&
      R.enemies.every((e) => d[idx(e.x, e.y)] >= 0) && R.tracks.every((t) => d[idx(t.x, t.y)] >= 0) &&
      Object.keys(R.cairns).every((k) => { const x = k % W, y = (k / W) | 0; return NP.DIRS.some(([dx, dy]) => d[idx(x + dx, y + dy)] >= 0); });
  }

  // ---------------------------------------------------------------- entering a region, and the changes
  NP.enterRegion = function (G, id, from) {
    let R = G.R[id];
    if (!R) {
      let salt = 0;
      do { R = genRegion(G, id, salt++); } while (!sound(R) && salt < 40);
      G.R[id] = R;
    }
    G.cur = id;
    R.visits++;
    G.visited[id] = true;
    const ex = R.exits[from] || R.exits[0];
    G.p.x = ex.ax; G.p.y = ex.ay;
    G.p.decoy = null;
    G.p.hornUsed = false;
    G.banner = null;
    if (R.visits > 1) NP.applyChange(G, R);
    for (const e of R.enemies) e.intent = null;
    NP.say(G, 'You enter ' + R.name + (R.visits > 1 ? ' again.' : '.'), 'info');
    if (R.dark) NP.say(G, 'It is dark here. Without a Lantern you see two tiles.', 'warn');
    if (R.cold) NP.say(G, 'A blizzard howls. Without a Fur Cloak the cold bites.', 'warn');
    NP.computeVis(G);
    NP.replan(G);
  };

  function connected(R) {
    const gate = new Set(R.gate);
    const pass = (x, y) => TILES[R.t[idx(x, y)]].walk || gate.has(idx(x, y));
    const ex = Object.values(R.exits);
    const d = NP.bfs(ex[0].ax, ex[0].ay, pass);
    return ex.every((e) => d[idx(e.ax, e.ay)] >= 0) && R.items.every((i) => d[idx(i.x, i.y)] >= 0);
  }

  NP.applyChange = function (G, R) {
    const rng = NP.makeRng(NP.hash(G.seed, 'change', R.id, R.visits));
    const cells = (ch) => { const o = []; for (let i = 0; i < W * H; i++) if (R.t[i] === ch) o.push(i); return o; };
    const opts = [];
    if (R.tracks.length) opts.push('snow');
    if (cells('O').length > 4) opts.push('slideOpen');
    opts.push('slideShut');
    if (cells('~').length > 8) opts.push('thaw'); else if (R.id >= 2) opts.push('freeze');
    if (cells('=').length && G.p.gear.rope) opts.push('bridge');
    if (R.id >= 3 && R.enemies.filter((e) => e.hp > 0).length < 9) opts.push('raiders', 'raiders');
    const q = G.quest;
    let kind;
    if (q.kind === 'beast' && !q.bossDead && !q.fled && q.site === R.id) kind = 'lair'; else kind = rng.pick(opts);
    let done = false;
    if (kind === 'snow') {
      for (const t of R.tracks) R.t[idx(t.x, t.y)] = '.';
      R.tracks = [];
      for (let k = 0; k < 30; k++) { const i = rng.int(W * H); if (R.t[i] === '.') R.t[i] = ','; }
      done = true;
    } else if (kind === 'slideOpen') {
      const os = rng.shuffle(cells('O')).slice(0, 4);
      os.forEach((i) => { R.t[i] = '.'; });
      done = true;
    } else if (kind === 'slideShut') {
      let placed = 0;
      for (let tries = 0; tries < 60 && placed < 3; tries++) {
        const i = rng.int(W * H), x = i % W, y = (i / W) | 0;
        if (R.t[i] !== '.' || NP.cheb({ x, y }, G.p) < 4 || NP.enemyAt(R, x, y)) continue;
        let walls = 0;
        for (const [dx, dy] of NP.DIRS.slice(0, 4)) if (!TILES[NP.at(R, x + dx, y + dy)].walk) walls++;
        if (walls < 2) continue;
        R.t[i] = 'O';
        if (connected(R) && !R.items.some((it) => it.x === x && it.y === y)) { placed++; } else R.t[i] = '.';
      }
      kind = placed ? 'slideShut' : 'snow';
      if (!placed) { for (let k = 0; k < 30; k++) { const i = rng.int(W * H); if (R.t[i] === '.') R.t[i] = ','; } }
      done = true;
    } else if (kind === 'thaw') {
      const ice = rng.shuffle(cells('~'));
      for (const i of ice.slice(0, Math.ceil(ice.length * 0.45))) {
        const x = i % W, y = (i / W) | 0;
        if (NP.enemyAt(R, x, y) || (x === G.p.x && y === G.p.y)) continue;
        R.t[i] = 'w';
        if (!connected(R)) R.t[i] = '~';
      }
      done = true;
    } else if (kind === 'freeze') {
      let n = 0;
      for (let k = 0; k < 400 && n < 40; k++) {
        const i = rng.int(W * H), x = i % W, y = (i / W) | 0;
        if ((R.t[i] === '.' || R.t[i] === ',') && NP.cheb({ x, y }, G.p) > 3 && !NP.enemyAt(R, x, y) && R.arenas.some((a) => x >= a.x && y >= a.y && x < a.x + a.w && y < a.y + a.h)) { R.t[i] = '~'; n++; }
      }
      done = true;
    } else if (kind === 'bridge') {
      for (const i of cells('=')) R.t[i] = ':';
      done = true;
    } else if (kind === 'raiders') {
      const a = R.arenas[1];
      const spots = rng.shuffle(floorSpots(R, a, G));
      for (const type of ['shield', 'raider', 'raider']) { const sp = spots.pop(); if (sp && NP.cheb(sp, G.p) > 6) spawn(G, R, type, sp.x, sp.y).group = 9; }
      done = true;
    } else if (kind === 'lair') {
      const beast = R.enemies.find((e) => e.type === 'beast' && e.hp > 0);
      if (beast) {
        const from = R.arenas.findIndex((a) => beast.x >= a.x && beast.x < a.x + a.w);
        const next = R.arenas[(from + 1 + rng.int(2)) % 3];
        const sp = rng.pick(floorSpots(R, next, G));
        beast.x = sp.x; beast.y = sp.y; beast.intent = null;
        for (const t of R.tracks) R.t[idx(t.x, t.y)] = '.';
        R.tracks = [];
        const s2 = rng.pick(floorSpots(R, next, G));
        R.t[idx(s2.x, s2.y)] = "'"; R.tracks.push({ x: s2.x, y: s2.y, to: R.id });
      }
      done = true;
    }
    if (done) {
      const text = NP.CHANGES[kind];
      G.banner = { text: R.name.toUpperCase() + ' - ' + text, ttl: 14 };
      G.changes.push({ turn: G.turn, region: R.id, kind, text: R.name + ': ' + text });
      NP.say(G, text, 'warn');
      G.ev.push('banner');
    }
  };

  // ---------------------------------------------------------------- sight, light and the journal
  const BLOCKS = {};
  for (const ch in TILES) if (TILES[ch].block) BLOCKS[ch] = true;

  function lineClear(R, x0, y0, x1, y1) {
    let x = x0, y = y0;
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    for (let guard = 0; guard < 200; guard++) {
      if (x === x1 && y === y1) return true;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
      if (x === x1 && y === y1) return true;
      if (BLOCKS[R.t[y * W + x]]) return false;
    }
    return false;
  }
  NP.los = (R, a, b) => lineClear(R, a.x, a.y, b.x, b.y);

  // Light sources of a region as [x, y, radius] triples: your Lantern, lit braziers, fire.
  function lightsOf(G, R) {
    const out = [];
    if (G.p.gear.lantern) out.push([G.p.x, G.p.y, 3]);
    for (const k in R.lit) out.push([k % W, (k / W) | 0, 4]);
    for (const k in R.fire) out.push([k % W, (k / W) | 0, 2]);
    return out;
  }
  const litBy = (lights, x, y) => { for (const l of lights) if (Math.max(Math.abs(x - l[0]), Math.abs(y - l[1])) <= l[2]) return true; return false; };

  NP.isLit = function (G, R, x, y) {
    return !R.dark || litBy(lightsOf(G, R), x, y);
  };

  NP.computeVis = function (G) {
    const R = G.R[G.cur], p = G.p;
    const vis = new Uint8Array(W * H);
    const dark = R.dark, radius = dark ? (p.gear.lantern ? 7 : 2) : 22;
    const lights = dark ? lightsOf(G, R) : null;
    for (let y = Math.max(0, p.y - 22); y < Math.min(H, p.y + 23); y++) for (let x = Math.max(0, p.x - 22); x < Math.min(W, p.x + 23); x++) {
      const d = Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
      if (dark && d > radius && !litBy(lights, x, y)) continue;
      if (d <= 1 || lineClear(R, p.x, p.y, x, y)) { vis[y * W + x] = 1; R.seen[y * W + x] = 1; }
    }
    G.vis = vis;
    NP.observe(G);
  };

  // Journal: landmarks and tracks you can check against what you were told.
  NP.observe = function (G) {
    const R = G.R[G.cur];
    if (R.lm && G.vis[idx(R.lm.x, R.lm.y)]) {
      for (const r of G.rumors) {
        if (!r.read || r.claim !== R.id || r.status === 'confirmed' || r.status === 'false') continue;
        r.status = r.lm === G.landmark[R.id] ? 'confirmed' : 'false';
        NP.say(G, r.status === 'confirmed' ? 'The ' + r.lm + ' is here, as the rumor said. CLUE CONFIRMED.' : 'No ' + r.lm + ' here - this is the ' + G.landmark[R.id] + '. That rumor is FALSE.', r.status === 'confirmed' ? 'good' : 'warn');
      }
    }
    for (const t of R.tracks) {
      if (!G.vis[idx(t.x, t.y)] || G.tracksSeen[R.id] === t.to) continue;
      G.tracksSeen[R.id] = t.to;
      NP.say(G, 'Tracks: ' + NP.QUESTS[G.quest.kind].trace + ' lead toward ' + NP.rname(t.to) + '.', 'good');
      for (const r of G.rumors) if (r.read && r.claim === t.to && r.status === 'unverified') r.status = 'tracks';
    }
  };

  NP.say = function (G, text, tone) {
    G.log.push({ text, tone: tone || 'info', turn: G.turn });
    if (G.log.length > 60) G.log.shift();
  };
})(window.NP = window.NP || {});
