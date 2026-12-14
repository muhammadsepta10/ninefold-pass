// combat.js - what the player can do in one turn and what each blow, shove and fall does.
// One keypress = one turn: move/attack, shove (s), wait/brace (.), throw (t), use gear (g), quick tonic (q).
// Terrain decides fights: a shove off a ledge is an instant kill both ways, ice carries you on,
// rock stuns what hits it, brush hides you, braziers burn. Every enemy blow lands on a marked tile (ai.js).
(function (NP) {
  'use strict';
  const W = NP.W, TILES = NP.TILES, idx = NP.idx, ENEMY = NP.ENEMY;
  const dn = (dx, dy) => NP.DIRNAME[dx + ',' + dy];
  const name = (e) => ENEMY[e.type].n;

  NP.killPlayer = function (G, cause) {
    if (G.over) return;
    G.p.hp = 0;
    G.over = { kind: 'death', cause, turn: G.turn, region: G.cur };
    G.ev.push('death');
    NP.say(G, 'You ' + cause + '.', 'bad');
  };

  NP.damagePlayer = function (G, amt, cause) {
    const p = G.p;
    if (G.over) return;
    if (p.st.brace) amt = Math.max(1, amt - 1);
    p.hp -= amt;
    G.ev.push('hurt');
    if (p.hp <= 0) NP.killPlayer(G, cause || 'were slain');
  };

  // The Heart can be hurt while 3 of the 4 braziers in its own chamber (the boss arena) burn.
  NP.inChamber = function (R, k) {
    const a = R.arenas[R.bossArena === undefined ? 2 : R.bossArena], x = k % W, y = (k / W) | 0;
    return x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;
  };
  function exposed(R) {
    let n = 0;
    for (const k in R.lit) if (R.t[k] === 'Y' && NP.inChamber(R, k)) n++;
    return n >= 3;
  }
  NP.exposed = exposed;

  // opts: from {x,y} of the blow, fire, pierce
  NP.damageEnemy = function (G, e, amt, opts) {
    const R = G.R[G.cur], def = ENEMY[e.type], o = opts || {};
    let d = amt;
    if (def.shield && !o.pierce && !o.fire && o.from) {
      const dx = NP.sign(o.from.x - e.x), dy = NP.sign(o.from.y - e.y);
      if (dx * e.face.x + dy * e.face.y > 0) { NP.say(G, 'The Shield Bearer blocks the blow. Hit it from the side.', 'warn'); G.ev.push('block'); return 0; }
    }
    if (e.type === 'heart' && !exposed(R)) { NP.say(G, 'The Curse Heart shrugs it off. Light 3 of 4 braziers first.', 'warn'); return 0; }
    if (o.fire && e.type === 'wight') d *= 3;
    if (!o.pierce && !o.fire && e.stun <= 0) d = Math.max(0, d - def.armor);
    if (e.stun > 0 && !o.fire) d *= 2;
    if (o.pierce && def.armor && e.stun <= 0) d = Math.max(d, amt);
    if (d <= 0) { NP.say(G, 'Your blow glances off the ' + name(e) + "'s armor.", 'warn'); return 0; }
    e.hp -= d;
    G.ev.push('hit');
    if (e.hp <= 0) { killEnemy(G, R, e, o.how || 'slain'); return d; }
    if (e.type === 'beast' && e.hp <= 10) { driveOut(G, R, e); return d; }
    e.alert = 8;
    NP.say(G, name(e) + ' takes ' + d + (e.stun > 0 ? ' (stunned: double)' : '') + '.', 'good');
    return d;
  };

  function driveOut(G, R, e) {
    e.hp = 0;
    G.quest.fled = true;
    NP.say(G, 'The Beast, wounded, flees the pass for good!', 'good');
    win(G, 'The Beast was driven out of the pass.');
  }

  function killEnemy(G, R, e, how) {
    e.hp = 0;
    G.kills++;
    G.ev.push('kill');
    NP.say(G, name(e) + ' ' + how + '.', 'good');
    if (e.leader) {
      for (const w of R.enemies) if (w.hp > 0 && (w.type === 'wolf' || w.type === 'wolfL')) w.scared = 14;
      NP.say(G, 'The pack loses its leader and flees!', 'good');
    }
    if (e.type === 'warden') { G.quest.bossDead = true; NP.say(G, 'The Warden falls. The Relic lies unguarded on the altar.', 'good'); }
    if (e.type === 'heart') { G.quest.bossDead = true; win(G, 'The Curse Heart shattered. The curse is broken.'); }
    if (e.type === 'beast') { G.quest.bossDead = true; win(G, 'The Beast is dead. The pass is quiet.'); }
  }

  function win(G, how) {
    if (G.over) return;
    G.quest.done = true;
    G.over = { kind: 'win', how, turn: G.turn, region: G.cur };
    G.ev.push('win');
  }

  // Hit whatever stands on a tile: the player, the cloak decoy, or (friendly fire) another enemy.
  NP.strike = function (G, src, x, y, dmg, opts) {
    const R = G.R[G.cur], p = G.p;
    if (p.x === x && p.y === y) { NP.damagePlayer(G, dmg, (opts && opts.cause) || 'were slain by a ' + name(src)); if (!G.over) NP.say(G, name(src) + ' hits you for ' + dmg + '.', 'bad'); return 'player'; }
    if (p.decoy && p.decoy.x === x && p.decoy.y === y) { p.decoy = null; NP.say(G, 'The cloak decoy is shredded.', 'info'); return 'decoy'; }
    const e = NP.enemyAt(R, x, y);
    if (e && e !== src) { NP.damageEnemy(G, e, dmg, { from: src, how: 'is hit by its own side' }); return 'enemy'; }
    return null;
  };

  // Push something one step at a time. Returns true if it moved at all. Ice carries it on; a pit or water kills it.
  NP.push = function (G, ent, isP, dx, dy, dist, why) {
    const R = G.R[G.cur], p = G.p;
    let left = dist, moved = false;
    if (isP && p.st.grip > 0) { NP.say(G, 'Your crampons hold. You are not moved.', 'good'); return false; }
    while (left > 0) {
      left--;
      const nx = ent.x + dx, ny = ent.y + dy, c = NP.at(R, nx, ny), t = TILES[c];
      const other = isP ? NP.enemyAt(R, nx, ny) : (p.x === nx && p.y === ny ? p : NP.enemyAt(R, nx, ny));
      if (t.pit || t.water) {
        ent.x = nx; ent.y = ny;
        G.ev.push('fall');
        if (isP) NP.killPlayer(G, t.pit ? 'were knocked into the chasm' : 'were thrown into the freezing water');
        else if (t.water && ent.type === 'wight') { ent.x -= dx; ent.y -= dy; }
        else killEnemy(G, R, ent, t.pit ? 'plunges into the chasm' : 'drowns in the freezing lake');
        return true;
      }
      if (!t.walk || other || t.exit) {
        // collision: rock stuns, a brazier burns
        G.ev.push('crash');
        if (isP) { NP.damagePlayer(G, 2, 'were crushed against the rock'); NP.say(G, 'You slam into ' + (other ? 'a foe' : 'rock') + '.', 'bad'); }
        else {
          if (c === 'Y' && R.lit[idx(nx, ny)]) { NP.damageEnemy(G, ent, 4, { fire: true, how: 'burns in the brazier' }); }
          NP.damageEnemy(G, ent, 2, { pierce: true, how: 'is crushed' });
          if (ent.hp > 0) { ent.stun = Math.max(ent.stun, 2); NP.say(G, name(ent) + ' crashes into ' + (other ? 'a foe' : 'rock') + ' and is STUNNED.', 'good'); }
        }
        if (other && other !== p) NP.damageEnemy(G, other, 2, { pierce: true, how: 'is crushed' });
        return moved;
      }
      ent.x = nx; ent.y = ny; moved = true;
      if (R.fire[idx(nx, ny)] && !isP) NP.damageEnemy(G, ent, 3, { fire: true, how: 'burns' });
      if (t.ice && !(isP && p.gear.crampons)) left = Math.max(left, 1);
    }
    return moved;
  };

  // ---------------------------------------------------------------- the player's verbs
  function readRumor(G, i) {
    const r = G.rumors[i];
    if (!r.read) { r.read = true; NP.say(G, r.text, 'info'); G.ev.push('read'); NP.observe(G); }
    else NP.say(G, 'Already noted: ' + r.text, 'info');
  }

  function pickup(G, R) {
    const p = G.p;
    for (const it of R.items.slice()) {
      if (it.x !== p.x || it.y !== p.y) continue;
      if (it.kind === 'relic' && !G.quest.bossDead) { NP.say(G, 'The Warden still guards the Relic.', 'warn'); continue; }
      R.items.splice(R.items.indexOf(it), 1);
      G.ev.push('pickup');
      if (it.kind.startsWith('gear:')) { const g = it.kind.slice(5); p.gear[g] = 1; NP.say(G, 'FOUND ' + NP.GEARDEF[g].n.toUpperCase() + '. ' + NP.GEARDEF[g].use, 'good'); }
      else if (it.kind === 'tonic') { p.tonic++; NP.say(G, 'You pick up a tonic (q to drink).', 'good'); }
      else if (it.kind === 'stone') { p.stone += 3; NP.say(G, 'Three throwing stones.', 'good'); }
      else if (it.kind === 'oil') { p.oil++; NP.say(G, 'An oil flask: throw it to burn.', 'good'); }
      else if (it.kind === 'relic') { G.quest.hasRelic = true; NP.say(G, 'THE SUN RELIC is yours. Carry it down to the Trailhead (>).', 'good'); }
    }
  }

  function slide(G, R, dx, dy) {
    const p = G.p;
    for (let guard = 0; guard < 30 && TILES[NP.at(R, p.x, p.y)].ice; guard++) {
      const nx = p.x + dx, ny = p.y + dy, t = TILES[NP.at(R, nx, ny)];
      if (t.pit || t.water) { p.x = nx; p.y = ny; G.ev.push('fall'); NP.killPlayer(G, t.pit ? 'slid off the ice into the chasm' : 'slid into the freezing lake'); return; }
      const e = NP.enemyAt(R, nx, ny);
      if (e) { NP.say(G, 'You slide into the ' + name(e) + '!', 'warn'); NP.damageEnemy(G, e, 2, { pierce: true, from: p }); NP.damagePlayer(G, 1, 'were hurt sliding'); return; }
      if (!t.walk || t.exit) { NP.say(G, 'You skid to a stop against the rock.', 'info'); return; }
      p.x = nx; p.y = ny;
    }
  }

  function doMove(G, R, dx, dy) {
    const p = G.p, nx = p.x + dx, ny = p.y + dy, c = NP.at(R, nx, ny), t = TILES[c];
    const e = NP.enemyAt(R, nx, ny);
    if (e) {
      const unaware = e.alert <= 0 && !ENEMY[e.type].boss;
      const dmg = (3 + (p.st.grip > 0 ? 1 : 0)) * (unaware ? 2 : 1);
      NP.say(G, 'You strike the ' + name(e) + (unaware ? ' (ambush, double)' : '') + '.', 'info');
      NP.damageEnemy(G, e, dmg, { from: p, how: 'is slain' });
      return { used: true };
    }
    const npc = R.npcs.find((n) => n.x === nx && n.y === ny);
    if (npc) { readRumor(G, npc.rumor); return { used: false }; }
    if (c === 'A') { readRumor(G, R.cairns[idx(nx, ny)]); return { used: false }; }
    if (c === 'L') { NP.say(G, 'Landmark: the ' + G.landmark[R.id] + '.', 'info'); return { used: false }; }
    if (t.exit) { NP.say(G, 'You take the path to ' + NP.rname(t.exit) + '.', 'info'); NP.enterRegion(G, t.exit, R.id); return { used: false, entered: true }; }
    if (c === '>') {
      if (G.quest.hasRelic) { win(G, 'You carried the Sun Relic down from the mountain.'); return { used: false }; }
      NP.say(G, 'The way down. You cannot leave the mountain until the quest is done.', 'warn');
      return { used: false };
    }
    if (!t.walk) {
      NP.say(G, c === ':' ? 'You will not walk into the chasm.' : c === 'w' ? 'Freezing water. No.' : c === '%' ? 'An ice wall. An Ice Axe would break it.' : 'Blocked by ' + t.n + '.', 'info');
      return { used: false };
    }
    p.x = nx; p.y = ny;
    G.ev.push('step');
    let extra = 0;
    if (t.slow) { extra++; NP.say(G, 'Deep snow: two turns to wade through.', 'info'); }
    if (p.st.slow > 0) extra++;
    if (R.fire[idx(nx, ny)]) { NP.damagePlayer(G, 3, 'burned to death'); NP.say(G, 'You walk through fire!', 'bad'); }
    if (t.ice && !p.gear.crampons) { NP.say(G, 'You slip on the ice and slide!', 'warn'); slide(G, R, dx, dy); }
    if (!G.over) pickup(G, R);
    return { used: true, extra };
  }

  function doShove(G, R, dx, dy) {
    const p = G.p, e = NP.enemyAt(R, p.x + dx, p.y + dy);
    if (!e) { NP.say(G, 'Nothing to shove there.', 'info'); return { used: false }; }
    const def = ENEMY[e.type];
    if (def.still || (def.heavy && e.stun <= 0 && !TILES[NP.at(R, e.x, e.y)].ice)) {
      NP.say(G, 'The ' + def.n + ' is too heavy to shove. Stun it first (or catch it on ice).', 'warn');
      return { used: true };
    }
    NP.say(G, 'You shove the ' + def.n + ' ' + dn(dx, dy) + '.', 'info');
    G.ev.push('shove');
    NP.push(G, e, false, dx, dy, 1, 'shove');
    if (e.hp > 0) { e.stun = Math.max(e.stun, 1); e.intent = null; }
    return { used: true };
  }

  function lineCells(R, a, b, max) {
    const cells = [];
    let x = a.x, y = a.y;
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), sx = a.x < b.x ? 1 : -1, sy = a.y < b.y ? 1 : -1;
    let err = dx - dy;
    for (let g = 0; g < max; g++) {
      if (x === b.x && y === b.y) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
      cells.push({ x, y });
    }
    return cells;
  }
  NP.lineCells = lineCells;

  function ignite(G, R, x, y, turns) {
    const k = idx(x, y), c = NP.at(R, x, y);
    if (!NP.inb(x, y) || TILES[c].block || c === ':' || c === 'w' || c === '#') return;
    R.fire[k] = Math.max(R.fire[k] || 0, turns);
    G.ev.push('fire');
  }

  function doThrow(G, R, what, tx, ty) {
    const p = G.p, to = { x: tx, y: ty };
    if (p[what] <= 0) { NP.say(G, 'You have no ' + what + '.', 'warn'); return { used: false }; }
    if (NP.cheb(p, to) > 8 || NP.cheb(p, to) < 1) { NP.say(G, 'Out of range (8 tiles).', 'warn'); return { used: false }; }
    p[what]--;
    let land = to, hit = null;
    for (const c of lineCells(R, p, to, 9)) {
      if (TILES[NP.at(R, c.x, c.y)].block) break;
      land = c;
      const e = NP.enemyAt(R, c.x, c.y);
      if (e) { hit = e; break; }
    }
    G.ev.push('throw');
    if (what === 'stone') {
      if (hit) {
        NP.say(G, 'Your stone hits the ' + name(hit) + '.', 'info');
        NP.damageEnemy(G, hit, 2, { how: 'is struck down' }); // thrown stones arc over shields
        if (hit.hp > 0 && !ENEMY[hit.type].heavy) { hit.stun = Math.max(hit.stun, 1); hit.intent = null; NP.say(G, 'It flinches: its next action is lost.', 'good'); }
      } else NP.say(G, 'The stone clatters away.', 'info');
    } else {
      NP.say(G, 'The oil flask bursts into flame!', 'warn');
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) ignite(G, R, land.x + dx, land.y + dy, 4);
    }
    return { used: true };
  }

  function doGear(G, R, g, dx, dy) {
    const p = G.p;
    if (!p.gear[g]) { NP.say(G, 'You do not have that yet.', 'warn'); return { used: false }; }
    G.ev.push('gear');
    if (g === 'crampons') { p.st.grip = 4; NP.say(G, 'You dig in: no knockback for 4 turns, +1 damage.', 'good'); return { used: true }; }
    if (g === 'horn') {
      if (p.hornUsed) { NP.say(G, 'The Horn has no breath left until the next region.', 'warn'); return { used: false }; }
      p.hornUsed = true;
      NP.say(G, 'You sound the Horn!', 'good');
      for (const e of R.enemies) {
        if (e.hp <= 0 || !G.vis[idx(e.x, e.y)]) continue;
        const def = ENEMY[e.type];
        if (e.type === 'beast' && e.hp <= 15) { driveOut(G, R, e); continue; }
        if (def.boss) { NP.say(G, 'The ' + def.n + ' is unmoved.', 'warn'); continue; }
        e.scared = 6; e.intent = null;
      }
      return { used: true };
    }
    if (g === 'cloak') {
      const x = p.x + dx, y = p.y + dy;
      if (!TILES[NP.at(R, x, y)].walk || NP.enemyAt(R, x, y)) { NP.say(G, 'No room to drop the cloak there.', 'warn'); return { used: false }; }
      p.decoy = { x, y, ttl: 4 };
      NP.say(G, 'You drop your Fur Cloak as a decoy. Foes will go for it. (4 turns)', 'good');
      return { used: true };
    }
    const x = p.x + dx, y = p.y + dy, c = NP.at(R, x, y), e = NP.enemyAt(R, x, y);
    if (g === 'lantern') {
      if (c === 'Y' && !R.lit[idx(x, y)]) { R.lit[idx(x, y)] = 1; NP.say(G, 'You light the brazier.', 'good'); return { used: true }; }
      if (c === '^') { ignite(G, R, x, y, 3); NP.say(G, 'The brush catches fire!', 'warn'); return { used: true }; }
      if (e) { NP.say(G, 'You thrust the flame at the ' + name(e) + '.', 'info'); NP.damageEnemy(G, e, 2, { fire: true, from: p, how: 'burns' }); return { used: true }; }
      NP.say(G, 'Nothing there to light.', 'info');
      return { used: false };
    }
    if (g === 'axe') {
      if (c === '%') { NP.setT(R, x, y, '.'); NP.say(G, 'You hack through the ice wall.', 'good'); return { used: true }; }
      if (e && c === '~' && e.type !== 'wight') { NP.setT(R, x, y, 'w'); NP.say(G, 'The ice cracks under the ' + name(e) + '!', 'good'); G.ev.push('fall'); killEnemy(G, R, e, 'falls through the ice'); return { used: true }; }
      if (e) { NP.say(G, 'You drive the axe through its guard.', 'info'); NP.damageEnemy(G, e, 3, { pierce: true, from: p, how: 'is cleaved' }); return { used: true }; }
      if (c === '~') { NP.setT(R, x, y, 'w'); NP.say(G, 'You crack the ice into black water.', 'info'); return { used: true }; }
      NP.say(G, 'Nothing to strike.', 'info');
      return { used: false };
    }
    if (g === 'rope') return doRope(G, R, dx, dy);
    return { used: false };
  }

  // A gap can be bridged only where a post stands beside either end of it.
  function postNear(R, x, y) {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (NP.at(R, x + dx, y + dy) === 'P') return true;
    return false;
  }

  function doRope(G, R, dx, dy) {
    const p = G.p;
    let x = p.x, y = p.y, gap = [], last = { x, y };
    for (let k = 1; k <= 9; k++) {
      x += dx; y += dy;
      const c = NP.at(R, x, y), e = NP.enemyAt(R, x, y);
      if (c === ':' || (c === 'w' && gap.length)) { gap.push({ x, y }); continue; }
      if (gap.length && TILES[c].walk && gap.length <= 4 && (postNear(R, last.x, last.y) || postNear(R, x, y))) {
        for (const g of gap) NP.setT(R, g.x, g.y, '=');
        NP.say(G, 'You tie off the Rope: a narrow rope bridge now spans the gap.', 'good');
        G.ev.push('bridge');
        return { used: true };
      }
      if (e) return ropePull(G, R, e, dx, dy);
      if (!TILES[c].walk) break;
      gap = [];
      last = { x, y };
    }
    NP.say(G, 'Your rope finds nothing to tie to or yank. (Gaps need a post beside them.)', 'info');
    return { used: false };
  }

  function ropePull(G, R, e, dx, dy) {
    const def = ENEMY[e.type];
    if (def.still || (def.heavy && e.stun <= 0)) { NP.say(G, 'The ' + def.n + ' is too heavy to yank. Stun it first.', 'warn'); return { used: true }; }
    const p = G.p, lx = p.x + dx, ly = p.y + dy, t = TILES[NP.at(R, lx, ly)];
    G.ev.push('shove');
    if (NP.enemyAt(R, lx, ly) || !(t.walk || t.pit || t.water)) { NP.say(G, 'The yank is blocked: there is no room at your feet.', 'warn'); return { used: true }; }
    e.x = lx; e.y = ly;
    if (t.pit || t.water) { killEnemy(G, R, e, 'is yanked off its feet and plunges into the chasm'); return { used: true }; }
    e.stun = Math.max(e.stun, 1); e.intent = null; e.alert = 8;
    NP.say(G, 'You yank the ' + def.n + ' across to your feet. It is dazed.', 'good');
    return { used: true };
  }

  function doQuick(G) {
    const p = G.p;
    if (p.tonic <= 0) { NP.say(G, 'No tonics left.', 'warn'); return { used: false }; }
    p.tonic--;
    p.hp = Math.min(p.max, p.hp + 12);
    G.ev.push('heal');
    NP.say(G, 'You drink a tonic: +12 HP.', 'good');
    return { used: true };
  }

  // ---------------------------------------------------------------- the turn
  NP.act = function (G, a) {
    if (G.over) return false;
    const R = G.R[G.cur], p = G.p;
    let res;
    p.st.brace = 0;
    switch (a.k) {
      case 'move': res = doMove(G, R, a.dx, a.dy); break;
      case 'shove': res = doShove(G, R, a.dx, a.dy); break;
      case 'wait': p.st.brace = 1; NP.say(G, 'You brace. (-1 damage, cannot be shoved)', 'info'); res = { used: true }; break;
      case 'throw': res = doThrow(G, R, a.what, a.x, a.y); break;
      case 'gear': res = doGear(G, R, a.id, a.dx || 0, a.dy || 0); break;
      case 'quick': res = doQuick(G); break;
      default: res = { used: false };
    }
    if (res.entered) { NP.computeVis(G); return true; }
    if (res.used && !G.over) endTurn(G, res.extra || 0);
    else NP.computeVis(G);
    return !!res.used;
  };

  function endTurn(G, extra) {
    const p = G.p;
    for (let i = 0; i <= extra && !G.over; i++) {
      G.turn++;
      NP.enemyPhase(G);
      if (!G.over) environment(G);
      if (!G.over) NP.replan(G);
    }
    if (p.st.grip > 0) p.st.grip--;
    if (p.st.slow > 0) p.st.slow--;
    if (p.decoy && --p.decoy.ttl <= 0) { p.decoy = null; NP.say(G, 'You recover your cloak.', 'info'); }
    if (G.banner && --G.banner.ttl <= 0) G.banner = null;
    NP.computeVis(G);
  }

  function environment(G) {
    const R = G.R[G.cur], p = G.p;
    for (const k of Object.keys(R.fire)) {
      const i = +k, x = i % W, y = (i / W) | 0;
      if (--R.fire[k] <= 0) { delete R.fire[k]; if (R.t[i] === '^') R.t[i] = '.'; continue; }
      if (p.x === x && p.y === y) { NP.damagePlayer(G, 3, 'burned to death'); NP.say(G, 'The fire burns you!', 'bad'); }
      const e = NP.enemyAt(R, x, y);
      if (e) NP.damageEnemy(G, e, 3, { fire: true, how: 'burns to death' });
      for (const [dx, dy] of NP.DIRS.slice(0, 4)) if (NP.at(R, x + dx, y + dy) === '^' && !R.fire[idx(x + dx, y + dy)]) R.fire[idx(x + dx, y + dy)] = 3;
    }
    if (R.cold && !p.gear.cloak && !p.decoy) {
      p.st.cold++;
      if (p.st.cold % 4 === 0) { NP.damagePlayer(G, 1, NP.CAUSE.cold); NP.say(G, 'The blizzard bites: -1 HP. A Fur Cloak would stop it.', 'warn'); }
    }
  }
})(window.NP = window.NP || {});
