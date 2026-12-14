// ai.js - how every enemy thinks. THE RULE: an enemy plans its next action at the end of each turn and
// shows it on the map (charge line, aim line, bite tile, slam square). Next turn it does exactly that,
// to the marked tiles, whatever you did. So every blow can be dodged, blocked, baited or turned around.
//   Ram Goat / Warden  charge along a line; if you step aside they overrun and crash into rock: STUNNED.
//   Wolves             take opposite sides of you; the pack flees when the leader (W) falls. Brush hides you.
//   Slinger            keeps range, needs line of sight, its stone lands on the tile it marked.
//   Ice Wight          chills (slow), burns 3x in fire.   Gloomling  will not step into light.
//   Rockback           armored; telegraphs a 3x3 slam, then is winded for 3 turns.
//   Raider             spears over its Shield Bearer; the shield only guards its front.
//   Curse Heart        pulses darkness every 6 turns and snuffs a brazier.   Beast  pounces to a marked tile.
(function (NP) {
  'use strict';
  const TILES = NP.TILES, ENEMY = NP.ENEMY, idx = NP.idx;
  const dn = (dx, dy) => NP.DIRNAME[dx + ',' + dy];
  const nm = (e) => ENEMY[e.type].n;

  function canStand(G, R, x, y) {
    const c = NP.at(R, x, y), t = TILES[c];
    if (!t.walk || t.exit || c === '>' || R.fire[idx(x, y)] || R.npcs.some((n) => n.x === x && n.y === y)) return false;
    return !NP.enemyAt(R, x, y) && !(G.p.x === x && G.p.y === y) && !(G.p.decoy && G.p.decoy.x === x && G.p.decoy.y === y);
  }

  function sense(G, R, e) {
    const p = G.p, d = NP.cheb(e, p);
    let sees = d <= 11 && NP.los(R, e, p);
    if (sees && NP.tile(R, p.x, p.y).hide && d > 2) sees = false;
    if (sees && R.dark && !NP.isLit(G, R, p.x, p.y) && d > 3) sees = false;
    if (sees) {
      if (e.alert <= 0) NP.say(G, 'The ' + nm(e) + ' notices you!', 'warn');
      e.alert = 8;
      e.last = { x: p.x, y: p.y };
    } else if (e.alert > 0) e.alert--;
    return sees;
  }

  function target(G, R, e, sees) {
    const p = G.p;
    if (p.decoy && NP.cheb(e, p.decoy) <= 9 && NP.los(R, e, p.decoy)) return { x: p.decoy.x, y: p.decoy.y, decoy: true };
    if (sees || !e.last) return { x: p.x, y: p.y };
    return e.last;
  }

  // Up to n steps along the shortest path to (tx, ty); avoid(x, y) can forbid tiles.
  function pathSteps(G, R, e, tx, ty, n, avoid) {
    const dm = NP.bfs(tx, ty, (x, y) => { const t = NP.tile(R, x, y); return t.walk && !t.exit; }, 40);
    const out = [];
    let cx = e.x, cy = e.y;
    for (let s = 0; s < n; s++) {
      let best = null, bd = dm[idx(cx, cy)] < 0 ? 999 : dm[idx(cx, cy)];
      for (const [dx, dy] of NP.DIRS) {
        const nx = cx + dx, ny = cy + dy, d = dm[idx(nx, ny)];
        if (d < 0 || !canStand(G, R, nx, ny) || out.some((o) => o.x === nx && o.y === ny) || (avoid && avoid(nx, ny))) continue;
        if (d < bd || (best && d === bd && NP.cheb({ x: nx, y: ny }, { x: tx, y: ty }) < NP.cheb(best, { x: tx, y: ty }) && d <= bd)) { best = { x: nx, y: ny }; bd = d; }
      }
      if (!best) break;
      out.push(best); cx = best.x; cy = best.y;
    }
    return out;
  }

  function awayStep(G, R, e, from, n) {
    const out = [];
    let cx = e.x, cy = e.y;
    for (let s = 0; s < n; s++) {
      let best = null, bd = NP.cheb({ x: cx, y: cy }, from);
      for (const [dx, dy] of NP.DIRS) {
        const nx = cx + dx, ny = cy + dy, d = NP.cheb({ x: nx, y: ny }, from);
        if (canStand(G, R, nx, ny) && d > bd) { best = { x: nx, y: ny }; bd = d; }
      }
      if (!best) break;
      out.push(best); cx = best.x; cy = best.y;
    }
    return out;
  }

  // Simulate a charge from e along (dx, dy). ignore: charge through the target tile (the dodged case).
  function simCharge(G, R, e, dx, dy, range, ignore) {
    const cells = [];
    let x = e.x, y = e.y;
    for (let k = 1; k <= range; k++) {
      x += dx; y += dy;
      const c = NP.at(R, x, y), t = TILES[c];
      if (!ignore && G.p.x === x && G.p.y === y) return { cells, hit: 'player', at: { x, y } };
      if (!ignore && G.p.decoy && G.p.decoy.x === x && G.p.decoy.y === y) return { cells, hit: 'decoy', at: { x, y } };
      if (t.pit || t.water) return { cells, end: 'balk' };
      if (!t.walk || t.exit || NP.enemyAt(R, x, y)) return { cells, end: 'crash', at: { x, y } };
      cells.push({ x, y });
    }
    return { cells, end: 'tired' };
  }

  function planRam(G, R, e, t) {
    const def = ENEMY[e.type], range = e.type === 'warden' ? 9 : 8;
    let best = null;
    for (const [dx, dy] of NP.DIRS) {
      const s = simCharge(G, R, e, dx, dy, range, false);
      if (!s.hit || s.at.x !== t.x || s.at.y !== t.y) continue;
      if (!best || s.cells.length < best.s.cells.length) best = { s, dx, dy };
    }
    if (best) {
      const over = simCharge(G, R, e, best.dx, best.dy, range, true);
      const crash = over.end === 'crash';
      e.intent = { k: 'charge', dx: best.dx, dy: best.dy, range, tiles: best.s.cells.concat([best.s.at]), over: over.cells.slice(best.s.cells.length + 1), crash,
        txt: 'CHARGE ' + dn(best.dx, best.dy) + ': ' + def.dmg + ' dmg + knockback' + (crash ? ' (sidestep: it crashes)' : '') };
      return;
    }
    if (NP.cheb(e, t) <= 1) {
      e.intent = { k: 'butt', tx: t.x, ty: t.y, tiles: [{ x: t.x, y: t.y }], dmg: e.type === 'warden' ? 4 : 3, txt: (e.type === 'warden' ? 'SWEEP' : 'HEADBUTT') + ' ' + (e.type === 'warden' ? 4 : 3) + ' dmg + shove' };
      return;
    }
    // line up: step to a tile from which a charge would land, else just approach
    let pick = null;
    for (const [sx, sy] of NP.DIRS) {
      const nx = e.x + sx, ny = e.y + sy;
      if (!canStand(G, R, nx, ny) || NP.cheb({ x: nx, y: ny }, t) < 2) continue;
      const probe = { x: nx, y: ny };
      for (const [dx, dy] of NP.DIRS) { const s = simCharge(G, R, probe, dx, dy, range, false); if (s.hit && s.at.x === t.x && s.at.y === t.y) pick = pick || probe; }
    }
    const steps = pick ? [pick] : pathSteps(G, R, e, t.x, t.y, 1);
    e.intent = { k: 'move', steps, tiles: steps, txt: pick ? 'LINING UP a charge' : 'advancing' };
  }

  function planWolf(G, R, e, t, claimed) {
    if (NP.cheb(e, t) <= 1) { e.intent = { k: 'bite', tx: t.x, ty: t.y, tiles: [{ x: t.x, y: t.y }], txt: 'BITE ' + (ENEMY[e.type].dmg) + ' dmg (+1 per wolf beside you)' }; return; }
    let best = null, bs = 999;
    for (const [dx, dy] of NP.DIRS) {
      const nx = t.x + dx, ny = t.y + dy;
      if (!canStand(G, R, nx, ny) || claimed.some((c) => c.x === nx && c.y === ny)) continue;
      const far = claimed.length ? Math.min(...claimed.map((c) => NP.cheb(c, { x: nx, y: ny }))) : 0;
      const sc = NP.cheb(e, { x: nx, y: ny }) * 2 - far * 1.5;
      if (sc < bs) { bs = sc; best = { x: nx, y: ny }; }
    }
    if (!best) best = t;
    claimed.push(best);
    const steps = pathSteps(G, R, e, best.x, best.y, 2);
    e.intent = { k: 'move', steps, tiles: steps.concat([{ x: best.x, y: best.y, mark: true }]), txt: 'FLANKING to the ' + (best.x < t.x ? 'west' : best.x > t.x ? 'east' : best.y < t.y ? 'north' : 'south') + ' side' };
  }

  function planSling(G, R, e, t, sees) {
    const d = NP.cheb(e, t), clear = NP.los(R, e, t);
    if (clear && d <= 2) { const steps = awayStep(G, R, e, t, 2); e.intent = { k: 'move', steps, tiles: steps, txt: 'BACKING OFF to keep range' }; return; }
    if (clear && d <= 8 && sees) {
      e.intent = { k: 'aim', tx: t.x, ty: t.y, tiles: NP.lineCells(R, e, t, 10).concat([{ x: t.x, y: t.y, mark: true }]), txt: 'AIMING 3 dmg at the marked tile (step off it, or break sight)' };
      return;
    }
    const steps = pathSteps(G, R, e, t.x, t.y, 1);
    e.intent = { k: 'move', steps, tiles: steps, txt: 'hunting for a clear shot' };
  }

  function planWight(G, R, e, t) {
    if (NP.cheb(e, t) <= 1) { e.intent = { k: 'chill', tx: t.x, ty: t.y, tiles: [{ x: t.x, y: t.y }], txt: 'CHILL 2 dmg + slows you (fire x3)' }; return; }
    const avoid = (x, y) => NP.DIRS.some(([dx, dy]) => R.lit[idx(x + dx, y + dy)] && NP.at(R, x + dx, y + dy) === 'Y') || R.fire[idx(x, y)];
    const steps = pathSteps(G, R, e, t.x, t.y, 1, avoid);
    e.intent = { k: 'move', steps, tiles: steps, txt: steps.length ? 'drifting closer' : 'held back by fire/light' };
  }

  function planGloom(G, R, e, t) {
    const lit = (x, y) => NP.isLit(G, R, x, y);
    if (lit(e.x, e.y)) { const steps = awayStep(G, R, e, G.p, 1); e.intent = { k: 'move', steps, tiles: steps, txt: 'SHRINKING from the light' }; return; }
    if (NP.cheb(e, t) <= 1 && !lit(e.x, e.y)) { e.intent = { k: 'bite', tx: t.x, ty: t.y, tiles: [{ x: t.x, y: t.y }], txt: 'BITE 1 dmg from the dark' }; return; }
    const steps = pathSteps(G, R, e, t.x, t.y, 1, lit);
    e.intent = { k: 'move', steps, tiles: steps, txt: steps.length ? 'swarming through the dark' : 'LURKING at the edge of the light' };
  }

  function planRock(G, R, e, t) {
    if (NP.cheb(e, t) <= 1) {
      const tiles = [];
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) tiles.push({ x: e.x + dx, y: e.y + dy });
      e.intent = { k: 'slam', tiles, txt: 'SLAM 5 dmg on all 8 tiles around it, then winded 3 turns' };
      return;
    }
    if (e.tick % 2 === 1) { e.intent = { k: 'wait', tiles: [], txt: 'lumbering (moves every other turn)' }; return; }
    const steps = pathSteps(G, R, e, t.x, t.y, 1);
    e.intent = { k: 'move', steps, tiles: steps, txt: 'lumbering closer' };
  }

  function planShield(G, R, e, t) {
    e.face = { x: NP.sign(t.x - e.x), y: NP.sign(t.y - e.y) };
    if (NP.cheb(e, t) <= 1) { e.intent = { k: 'bash', tx: t.x, ty: t.y, tiles: [{ x: t.x, y: t.y }], txt: 'BASH 2 dmg + shove (shield faces ' + dn(e.face.x, e.face.y) + ')' }; return; }
    const steps = pathSteps(G, R, e, t.x, t.y, 1);
    e.intent = { k: 'move', steps, tiles: steps, txt: 'advancing, shield facing ' + dn(e.face.x, e.face.y) };
  }

  function planRaider(G, R, e, t) {
    const d = NP.cheb(e, t), dx = t.x - e.x, dy = t.y - e.y;
    const inLine = d <= 2 && (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy));
    if (inLine) {
      const mid = { x: e.x + NP.sign(dx), y: e.y + NP.sign(dy) };
      e.intent = { k: 'thrust', tx: t.x, ty: t.y, tiles: d === 2 ? [mid, { x: t.x, y: t.y }] : [{ x: t.x, y: t.y }], txt: 'SPEAR THRUST 3 dmg (reaches 2 tiles, over a shield)' };
      return;
    }
    const sh = R.enemies.filter((o) => o.hp > 0 && o.type === 'shield').sort((a, b) => NP.cheb(a, e) - NP.cheb(b, e))[0];
    let goal = t;
    if (sh) goal = { x: sh.x - NP.sign(t.x - sh.x), y: sh.y - NP.sign(t.y - sh.y) };
    const steps = pathSteps(G, R, e, goal.x, goal.y, 1);
    e.intent = { k: 'move', steps, tiles: steps, txt: sh ? 'tucking in behind its Shield Bearer' : 'advancing' };
  }

  function planHeart(G, R, e) {
    if (e.tick % 6 === 5) {
      const tiles = [];
      for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) if (Math.abs(dx) + Math.abs(dy) <= 5 && NP.tile(R, e.x + dx, e.y + dy).walk) tiles.push({ x: e.x + dx, y: e.y + dy });
      e.intent = { k: 'pulse', tiles, txt: 'DARK PULSE 3 dmg unless by a lit brazier; snuffs one; calls Gloomlings' };
    } else e.intent = { k: 'wait', tiles: [], txt: 'brooding (pulse in ' + (5 - (e.tick % 6)) + ')' };
  }

  function planBeast(G, R, e, t, sees) {
    const d = NP.cheb(e, t);
    if (d <= 1) { e.intent = { k: 'bite', tx: t.x, ty: t.y, tiles: [{ x: t.x, y: t.y }], txt: 'CLAWS 5 dmg' }; return; }
    if (d <= 5 && sees && NP.los(R, e, t)) {
      e.intent = { k: 'pounce', tx: t.x, ty: t.y, tiles: NP.lineCells(R, e, t, 8).concat([{ x: t.x, y: t.y, mark: true }]), txt: 'POUNCE 6 dmg to the marked tile; winded if it misses' };
      return;
    }
    const steps = pathSteps(G, R, e, t.x, t.y, 2, (x, y) => R.fire[idx(x, y)]);
    e.intent = { k: 'move', steps, tiles: steps, txt: 'stalking (2 tiles a turn)' };
  }

  // ---------------------------------------------------------------- planning
  NP.replan = function (G) {
    const R = G.R[G.cur];
    const claimed = [];
    for (const e of R.enemies) {
      if (e.hp <= 0) continue;
      const def = ENEMY[e.type];
      e.intent = null;
      if (e.stun > 0) { e.intent = { k: 'stun', tiles: [], txt: 'STUNNED (' + e.stun + ')' }; continue; }
      const sees = sense(G, R, e);
      if (e.scared > 0) { e.scared--; e.intent = { k: 'flee', tiles: [], txt: 'FLEEING' }; continue; }
      if (e.alert <= 0 && !def.boss) { e.intent = { k: 'idle', tiles: [], txt: 'unaware (an ambush hit does double)' }; continue; }
      if (e.alert <= 0 && def.boss && e.type !== 'heart') { e.intent = { k: 'idle', tiles: [], txt: 'watching' }; continue; }
      const t = target(G, R, e, sees);
      switch (e.type) {
        case 'goat': case 'warden': planRam(G, R, e, t); break;
        case 'wolf': case 'wolfL': planWolf(G, R, e, t, claimed); break;
        case 'sling': planSling(G, R, e, t, sees); break;
        case 'wight': planWight(G, R, e, t); break;
        case 'gloom': planGloom(G, R, e, t); break;
        case 'rock': planRock(G, R, e, t); break;
        case 'shield': planShield(G, R, e, t); break;
        case 'raider': planRaider(G, R, e, t); break;
        case 'heart': planHeart(G, R, e); break;
        case 'beast': planBeast(G, R, e, t, sees); break;
        default: e.intent = { k: 'idle', tiles: [], txt: '' };
      }
    }
  };

  // ---------------------------------------------------------------- doing what was shown
  function walk(G, R, e, steps) {
    for (const s of steps || []) { if (canStand(G, R, s.x, s.y)) { e.x = s.x; e.y = s.y; } else break; }
  }

  function doCharge(G, R, e) {
    const it = e.intent, def = ENEMY[e.type];
    const s = simCharge(G, R, e, it.dx, it.dy, it.range, false);
    const last = s.cells[s.cells.length - 1];
    if (last) { e.x = last.x; e.y = last.y; }
    G.ev.push('charge');
    if (s.hit) {
      NP.say(G, 'The ' + def.n + ' charges ' + dn(it.dx, it.dy) + '!', 'warn');
      const what = NP.strike(G, e, s.at.x, s.at.y, def.dmg);
      if (what === 'player' && !G.over) {
        if (G.p.st.brace) NP.say(G, 'You are braced: no knockback.', 'good');
        else NP.push(G, G.p, true, it.dx, it.dy, 2, 'charge');
      }
    } else if (s.end === 'crash') {
      NP.say(G, 'The ' + def.n + ' overruns and CRASHES into rock!', 'good');
      G.ev.push('crash');
      NP.damageEnemy(G, e, 3, { pierce: true, how: 'is knocked senseless' });
      if (e.hp > 0) { e.stun = e.type === 'warden' ? 4 : 2; NP.say(G, 'The ' + def.n + ' is STUNNED: armor gone, double damage.', 'good'); }
    } else NP.say(G, 'The ' + def.n + ' skids to a halt.', 'info');
  }

  function doBlow(G, R, e, dmg) {
    const what = NP.strike(G, e, e.intent.tx, e.intent.ty, dmg);
    if (!what) NP.say(G, 'The ' + nm(e) + ' strikes empty air where you were.', 'good');
    return what;
  }

  function execute(G, R, e) {
    if (e.stun > 0) { e.stun--; e.intent = null; return; }
    const it = e.intent;
    if (!it) return;
    e.tick++;
    switch (it.k) {
      case 'move': walk(G, R, e, it.steps); break;
      case 'flee': { const st = awayStep(G, R, e, G.p, 2); walk(G, R, e, st); break; }
      case 'charge': doCharge(G, R, e); break;
      case 'butt': {
        const what = doBlow(G, R, e, e.type === 'warden' ? 4 : 3);
        if (what === 'player' && !G.over && !G.p.st.brace) NP.push(G, G.p, true, NP.sign(it.tx - e.x), NP.sign(it.ty - e.y), 1, 'butt');
        break;
      }
      case 'bite': {
        let dmg = ENEMY[e.type].dmg;
        if (e.type === 'wolf' || e.type === 'wolfL') dmg += R.enemies.filter((o) => o !== e && o.hp > 0 && (o.type === 'wolf' || o.type === 'wolfL') && NP.cheb(o, { x: it.tx, y: it.ty }) <= 1).length;
        doBlow(G, R, e, dmg);
        break;
      }
      case 'thrust': doBlow(G, R, e, 3); break;
      case 'chill': { const w = doBlow(G, R, e, 2); if (w === 'player') { G.p.st.slow = 3; NP.say(G, 'Chilled: your moves cost an extra turn for 3 turns.', 'bad'); } break; }
      case 'bash': {
        const w = doBlow(G, R, e, 2);
        if (w === 'player' && !G.over && !G.p.st.brace) NP.push(G, G.p, true, NP.sign(it.tx - e.x), NP.sign(it.ty - e.y), 1, 'bash');
        break;
      }
      case 'aim': {
        if (NP.los(R, e, { x: it.tx, y: it.ty })) {
          const what = NP.strike(G, e, it.tx, it.ty, 3);
          if (!what) NP.say(G, "The Slinger's stone cracks into the snow where you stood.", 'good');
        } else NP.say(G, "The Slinger's stone hits the rock: it had no line.", 'good');
        break;
      }
      case 'slam': {
        NP.say(G, 'The Rockback SLAMS the ground!', 'warn');
        G.ev.push('crash');
        for (const tl of it.tiles) NP.strike(G, e, tl.x, tl.y, 5);
        e.stun = 3;
        if (!G.over) NP.say(G, 'The Rockback is WINDED for 3 turns: armor gone, double damage.', 'good');
        break;
      }
      case 'pulse': {
        NP.say(G, 'The Curse Heart PULSES darkness!', 'warn');
        G.ev.push('crash');
        const lit = (x, y) => { for (const k in R.lit) { if (R.t[k] === 'Y' && NP.cheb({ x, y }, { x: k % NP.W, y: (k / NP.W) | 0 }) <= 3) return true; } return false; };
        if (!lit(G.p.x, G.p.y) && it.tiles.some((t) => t.x === G.p.x && t.y === G.p.y)) { NP.damagePlayer(G, 3, 'were consumed by the Curse'); NP.say(G, 'The dark pulse hurts: stand by a lit brazier!', 'bad'); }
        const ks = Object.keys(R.lit).filter((k) => R.t[k] === 'Y' && NP.inChamber(R, k));
        if (ks.length > 2) { const k = ks[G.rng.int(ks.length)]; delete R.lit[k]; NP.say(G, 'A brazier gutters out.', 'warn'); }
        for (let n = 0; n < 2 && R.enemies.filter((o) => o.hp > 0 && o.type === 'gloom').length < 7; n++) {
          const sp = it.tiles.filter((t) => canStand(G, R, t.x, t.y) && NP.cheb(t, e) >= 3);
          if (sp.length) { const s = sp[G.rng.int(sp.length)]; NP.spawn(G, R, 'gloom', s.x, s.y).alert = 8; }
        }
        break;
      }
      case 'pounce': {
        G.ev.push('charge');
        const px = G.p.x === it.tx && G.p.y === it.ty;
        const cells = NP.lineCells(R, e, { x: it.tx, y: it.ty }, 8);
        let last = null;
        for (const c of cells) { if (canStand(G, R, c.x, c.y)) last = c; else if (!(c.x === it.tx && c.y === it.ty)) break; }
        if (last) { e.x = last.x; e.y = last.y; }
        if (px) {
          NP.strike(G, e, it.tx, it.ty, 6);
          if (!G.over && !G.p.st.brace) NP.push(G, G.p, true, NP.sign(it.tx - e.x), NP.sign(it.ty - e.y), 1, 'pounce');
        } else { NP.say(G, 'The Beast leaps and misses: it is WINDED!', 'good'); e.stun = 2; }
        break;
      }
      default: break;
    }
    e.intent = null;
  }

  NP.enemyPhase = function (G) {
    const R = G.R[G.cur];
    for (const e of R.enemies.slice()) {
      if (e.hp <= 0 || G.over) continue;
      execute(G, R, e);
      if (e.burn > 0) e.burn--;
    }
    R.enemies = R.enemies.filter((e) => e.hp > 0);
  };
})(window.NP = window.NP || {});
