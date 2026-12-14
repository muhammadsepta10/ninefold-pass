// main.js - boot: builds the UI and renderer, wires keyboard and mouse, fits the 1600x1000 canvas to
// the window, and stages the screenshot scenes (?shot=fight|map|win|death&seed=7). A staged scene is
// the real game: a seeded world, real rules, and real NP.act calls, set up so the frame shows the idea.
(function (NP) {
  'use strict';
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seedParam = parseInt(params.get('seed') || '', 10);
  const canvas = document.getElementById('screen');
  let dirty = true;

  const ui = NP.createUI({ seed: Number.isInteger(seedParam) ? seedParam : 7, onChange: () => { dirty = true; } });
  const renderer = NP.createRenderer(canvas);
  const S = ui.S;

  function frame() {
    if (dirty) { dirty = false; renderer.draw(S); }
    requestAnimationFrame(frame);
  }

  function fit() {
    const k = Math.min(window.innerWidth / 1600, window.innerHeight / 1000);
    canvas.style.width = Math.floor(1600 * k) + 'px';
    canvas.style.height = Math.floor(1000 * k) + 'px';
  }

  function pixel(ev) {
    const r = canvas.getBoundingClientRect();
    return [(ev.clientX - r.left) * 1600 / r.width, (ev.clientY - r.top) * 1000 / r.height];
  }

  // ---------------------------------------------------------------- staged scenes
  const visit = (G, id) => NP.enterRegion(G, id, G.adj[id][0].to);

  // A pass half-travelled: gear found, rumors read, regions seen, then back through the Gorge so it has changed.
  function stagePass(seed) {
    const G = NP.newGame(seed), p = G.p;
    for (const g of ['rope', 'crampons', 'lantern', 'horn', 'cloak']) p.gear[g] = 1;
    p.hp = 23; p.tonic = 1; p.stone = 3; p.oil = 1;
    for (const id of [2, 3, 5, 6, 4, 2, 4]) visit(G, id);
    G.turn = 412; G.kills = 9;
    G.rumors.forEach((r, i) => { r.read = true; r.status = r.truth ? 'confirmed' : i % 2 ? 'false' : 'unverified'; });
    for (const r of G.rumors) if (!r.truth && r.claim === G.quest.site) r.status = 'false';
    for (const R of G.R) if (R) R.seen.fill(1);
    G.log = G.log.slice(-4);
    return G;
  }

  // Find a lip of the chasm with a clear run behind it, and put the player there.
  function stageLedge(G, run) {
    const R = G.R[G.cur], free = (x, y) => '.,'.includes(NP.at(R, x, y)) && !NP.enemyAt(R, x, y);
    for (const a of [R.arenas[1], R.arenas[2], R.arenas[0]]) for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) {
      if (!free(x, y)) continue;
      for (const [cx, cy] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
        if (NP.at(R, x + cx, y + cy) !== ':') continue;
        let clear = true;
        for (let k = 1; k <= run; k++) if (!free(x - cx * k, y - cy * k)) clear = false;
        if (clear) return { x, y, cx, cy };
      }
    }
    return run > 3 ? stageLedge(G, run - 1) : null;
  }

  function place(G, type, x, y) {
    const e = NP.spawn(G, G.R[G.cur], type, x, y);
    e.alert = 8; e.last = { x: G.p.x, y: G.p.y };
    return e;
  }

  function stageFight(G, goatDist) {
    const R = G.R[G.cur], s = stageLedge(G, goatDist);
    R.enemies = [];
    G.p.x = s.x; G.p.y = s.y;
    place(G, 'goat', s.x - s.cx * goatDist, s.y - s.cy * goatDist);
    if (goatDist > 3) {
      const sx = -s.cy, sy = s.cx;
      let sl = null;
      for (let d = 6; d >= 3 && !sl; d--) for (const sg of [1, -1]) {
        const x = s.x - s.cx * 2 + sx * sg * d, y = s.y - s.cy * 2 + sy * sg * d;
        if ('.,'.includes(NP.at(R, x, y)) && !NP.enemyAt(R, x, y) && NP.los(R, { x, y }, G.p) && !sl) sl = { x, y };
      }
      if (sl) place(G, 'sling', sl.x, sl.y);
      const w = [[s.x - s.cx * 2 + (-s.cy) * 2, s.y - s.cy * 2 + s.cx * 2], [s.x - s.cx * 3 - (-s.cy) * 2, s.y - s.cy * 3 - s.cx * 2]];
      for (const [wx, wy] of w) if ('.,'.includes(NP.at(R, wx, wy)) && !NP.enemyAt(R, wx, wy) && NP.los(R, { x: wx, y: wy }, G.p)) place(G, 'wolf', wx, wy);
    }
    NP.computeVis(G);
    NP.replan(G);
    return s;
  }

  function runShot(name) {
    const seed = Number.isInteger(seedParam) ? seedParam : 7;
    const G = stagePass(seed);
    S.G = G;
    if (name === 'title') S.mode = 'title';
    else if (name === 'brief') { S.G = NP.newGame(seed); S.mode = 'briefing'; }
    else if (name === 'fight') {
      stageFight(G, 5);
      S.mode = 'play';
      S.caption = 'ORDINARY FIGHT, ON A LEDGE: every red mark lands next turn. Pick an answer.';
    } else if (name === 'map') {
      S.mode = 'map';
      S.caption = 'MAP + JOURNAL: gear gates, ONE true clue confirmed, the pass changed on return.';
    } else if (name === 'win') {
      for (let id = 1; id <= 9; id++) G.visited[id] = true;
      NP.enterRegion(G, 1, 2);
      G.turn = 877; G.kills = 17;
      G.quest.done = true; G.quest.bossDead = true; G.quest.hasRelic = G.quest.kind === 'relic'; G.quest.fled = G.quest.kind === 'beast';
      const how = { relic: 'You carried the Sun Relic down from the mountain.', curse: 'The Curse Heart shattered. The curse is broken.', beast: 'The Beast was driven out of the pass.' };
      G.over = { kind: 'win', how: how[G.quest.kind], turn: G.turn, region: 1 };
      S.mode = 'over';
      S.caption = 'WIN: quest done, true clue confirmed, turns and regions shown.';
    } else if (name === 'death') {
      const s = stageFight(G, 4);
      G.R[G.cur].enemies = G.R[G.cur].enemies.filter((e) => e.type === 'goat');
      NP.replan(G);
      NP.act(G, { k: 'move', dx: -s.cx, dy: -s.cy });
      S.mode = 'over';
      S.caption = 'DEATH: knocked off a ledge by a charge. Cause, turns, quest, seed.';
    }
    window.__shotReady = false;
    dirty = true;
    requestAnimationFrame(() => requestAnimationFrame(() => { window.__shotReady = true; }));
  }

  // ---------------------------------------------------------------- go
  window.addEventListener('resize', fit);
  window.addEventListener('keydown', (ev) => { if (ui.key(ev)) ev.preventDefault(); });
  canvas.addEventListener('mousemove', (ev) => { const [x, y] = pixel(ev); ui.mouse('move', x, y); });
  canvas.addEventListener('click', (ev) => { const [x, y] = pixel(ev); ui.mouse('click', x, y); });
  setInterval(() => { if (S.mode === 'title') { S.blink = !S.blink; dirty = true; } }, 500);
  fit();
  if (shot) runShot(shot);
  requestAnimationFrame(frame);
})(window.NP = window.NP || {});
