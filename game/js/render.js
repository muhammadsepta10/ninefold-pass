// render.js - everything drawn on the 1600x1000 canvas: a 100x34 grid of 16x28 cells in a system
// monospace, a 48 px band under it. The map shows every enemy's marked next move (red = where a blow
// lands, amber = where a dodged charge ends, blue = where it walks). The side panel names the threat,
// what it will do, and the answers your gear and the terrain give you. Reads state, never changes it.
(function (NP) {
  'use strict';
  const CW = 16, CH = 28, COLS = 100, ROWS = 34, BAND = 48, MX = 0, MY = 1, PX = 65;
  const FAMILY = 'ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';
  const C = { bg: '#090d15', panel: '#0e1420', line: '#2b3d5c', text: '#dce7f7', dim: '#6f819e', gold: '#ffd447', good: '#7ee787', bad: '#ff6b6b', warn: '#ffb454', info: '#9fb4d3', cyan: '#63e0ff', pink: '#ff7bd5' };
  const ATTACK = ['charge', 'butt', 'bite', 'thrust', 'chill', 'bash', 'aim', 'slam', 'pulse', 'pounce'];
  const ARROW = { '1,0': '>', '-1,0': '<', '0,-1': '^', '0,1': 'v', '1,1': '\\', '-1,-1': '\\', '1,-1': '/', '-1,1': '/' };
  const SHORT = ['', 'Trailhead', 'Switchbk', 'Hut', 'Gorge', 'Old Mine', 'Lake', 'Chute', 'Cairn', 'Summit'];
  const GEARLABEL = { rope: 'Rope', crampons: 'Crampon', lantern: 'Lantern', axe: 'IceAxe', horn: 'Horn', cloak: 'Cloak' };
  NP.GRID = { CW, CH, COLS, ROWS, BAND, MX, MY };

  const shadeCache = {};
  function shade(hex, f) {
    const k = hex + f;
    if (shadeCache[k]) return shadeCache[k];
    const n = parseInt(hex.slice(1), 16);
    const r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
    return (shadeCache[k] = 'rgb(' + r + ',' + g + ',' + b + ')');
  }
  const toneColor = { info: C.info, good: C.good, bad: C.bad, warn: C.warn };

  function wrap(s, w) {
    const out = [];
    let line = '';
    for (const word of String(s).split(' ')) {
      if ((line + ' ' + word).trim().length > w) { out.push(line); line = word; } else line = (line + ' ' + word).trim();
    }
    if (line) out.push(line);
    return out;
  }
  NP.wrap = wrap;

  // ---------------------------------------------------------------- facts shown in the panel
  NP.threats = function (G) {
    const R = G.R[G.cur], p = G.p;
    const list = R.enemies.filter((e) => e.hp > 0 && G.vis && G.vis[NP.idx(e.x, e.y)] && e.intent);
    const rank = (e) => (ATTACK.indexOf(e.intent.k) >= 0 ? 0 : 1) * 100 + NP.cheb(e, p);
    return list.sort((a, b) => rank(a) - rank(b));
  };

  function near(R, x, y, r, test) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (test(NP.at(R, x + dx, y + dy), x + dx, y + dy)) return true;
    return false;
  }

  // The answers the game offers against one enemy, each flagged usable with your gear and this terrain.
  NP.answers = function (G, e) {
    const R = G.R[G.cur], p = G.p, out = [];
    for (const a of NP.ENEMY[e.type].ans) {
      if (a.if === 'pit' && !near(R, e.x, e.y, 3, (c) => c === ':') && !near(R, p.x, p.y, 2, (c) => c === ':')) continue;
      if (a.if === 'hide' && !near(R, p.x, p.y, 4, (c) => c === '^')) continue;
      if (a.if === 'block' && !near(R, e.x, e.y, 4, (c) => c === 'O')) continue;
      if (a.if === 'Y' && !near(R, e.x, e.y, 4, (c) => c === 'Y')) continue;
      if (a.if === 'ice' && !near(R, e.x, e.y, 2, (c) => c === '~')) continue;
      const ok = !a.need || (a.need === 'stone' ? p.stone > 0 : a.need === 'oil' ? p.oil > 0 : !!p.gear[a.need]);
      out.push({ t: a.t, ok });
    }
    return out;
  };

  NP.progress = function (G) {
    const q = G.quest, k = q.kind;
    if (q.done) return k === 'relic' ? 'Relic delivered. Quest complete.' : k === 'curse' ? 'Curse broken. Quest complete.' : 'Beast driven out. Quest complete.';
    if (k === 'relic') return q.hasRelic ? 'Relic in hand: carry it down (>)' : q.bossDead ? 'Warden down: take the Relic' : 'Find the Warden, take the Relic';
    if (k === 'curse') return q.bossDead ? 'Curse Heart destroyed' : 'Light braziers, destroy the Heart';
    return q.fled || q.bossDead ? 'The Beast is gone' : 'Wound or horn the Beast, or shove it';
  };

  NP.clueLine = function (G) {
    const t = G.rumors.find((r) => r.truth && (r.status === 'confirmed' || r.status === 'tracks'));
    if (t) return { ok: true, text: NP.rname(t.claim) + ', ' + t.lm + (t.status === 'confirmed' ? ' (seen)' : ' (tracks)') };
    const read = G.rumors.filter((r) => r.read).length;
    return { ok: false, text: read + ' of 5 rumors read; none confirmed yet' };
  };

  // ---------------------------------------------------------------- the renderer
  NP.createRenderer = function (canvas) {
    const ctx = canvas.getContext('2d');
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = COLS * CW * dpr;
    canvas.height = (ROWS * CH + BAND) * dpr;
    ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const font = (px, bold) => { ctx.font = (bold === false ? '' : 'bold ') + px + 'px ' + FAMILY; };
    const rect = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
    const cell = (x, y, ch, fg, bg) => {
      if (bg) rect(x * CW, y * CH, CW, CH, bg);
      if (ch && ch !== ' ') { ctx.fillStyle = fg; ctx.fillText(ch, x * CW + CW / 2, y * CH + CH / 2 + 1); }
    };
    const text = (x, y, s, fg, bg) => { for (let i = 0; i < s.length; i++) cell(x + i, y, s[i], fg, bg); };
    const wash = (x, y, col) => rect(x * CW, y * CH, CW, CH, col);
    const frame = (x, y, w, h, col, th) => { ctx.strokeStyle = col; ctx.lineWidth = th || 2; ctx.strokeRect(x * CW + 1, y * CH + 1, w * CW - 2, h * CH - 2); };
    const panelBox = (x, y, w, h, title) => {
      rect(x * CW, y * CH, w * CW, h * CH, C.panel);
      frame(x, y, w, h, C.line, 2);
      if (title) text(x + 1, y, ' ' + title + ' ', C.gold, C.panel);
    };

    // ------------------------------------------------------------ the map (a zoomed 40x17 window on the region)
    const MW = 26, MH = 42, VC = 40, VR = 17, MY0 = 28;
    let vx = 0, vy = 0;
    const inView = (x, y) => x >= vx && y >= vy && x < vx + VC && y < vy + VR;
    const mcell = (x, y, ch, fg, bg) => {
      if (!inView(x, y)) return;
      const px = (x - vx) * MW, py = MY0 + (y - vy) * MH;
      if (bg) rect(px, py, MW, MH, bg);
      if (ch && ch !== ' ') { ctx.fillStyle = fg; ctx.fillText(ch, px + MW / 2, py + MH / 2 + 2); }
    };
    const mwash = (x, y, col) => { if (inView(x, y)) rect((x - vx) * MW, MY0 + (y - vy) * MH, MW, MH, col); };
    const mframe = (x, y, col, th) => { if (!inView(x, y)) return; ctx.strokeStyle = col; ctx.lineWidth = th; ctx.strokeRect((x - vx) * MW + th / 2, MY0 + (y - vy) * MH + th / 2, MW - th, MH - th); };

    function drawMap(S) {
      const G = S.G, R = G.R[G.cur], p = G.p, vis = G.vis;
      vx = Math.max(0, Math.min(NP.W - VC, p.x - (VC >> 1)));
      vy = Math.max(0, Math.min(NP.H - VR, p.y - (VR >> 1)));
      NP.view = { ox: vx, oy: vy, mw: MW, mh: MH, x0: 0, y0: MY0, cols: VC, rows: VR };
      rect(0, MY0, VC * MW, VR * MH, '#05070c');
      font(36);
      for (let y = vy; y < vy + VR; y++) for (let x = vx; x < vx + VC; x++) {
        const i = y * NP.W + x;
        if (!R.seen[i]) continue;
        const ch = R.t[i], t = NP.TILES[ch], v = vis[i] ? 1 : 0.42;
        let fg = t.fg, bg = t.bg;
        if (ch === 'Y') fg = R.lit[i] ? '#ffb347' : '#7a6a55';
        if (R.dark && v === 1 && !NP.isLit(G, R, x, y)) fg = shade(fg, 0.55);
        let glyph = ch;
        if (ch === '#' && !NP.DIRS.some(([dx, dy]) => NP.at(R, x + dx, y + dy) !== '#')) { glyph = ' '; bg = '#0a0e17'; } // deep rock: plain fill
        mcell(x, y, glyph, v === 1 ? fg : shade(fg, 0.42), v === 1 ? bg : shade(bg, 0.5));
        if (ch === 'Y' && R.lit[i] && v === 1) mwash(x, y, 'rgba(255,150,40,0.16)');
        if (R.fire[i]) { mwash(x, y, 'rgba(255,110,20,0.55)'); mcell(x, y, '*', '#fff2a8'); }
      }
      if (R.dark && p.gear.lantern) for (let y = p.y - 3; y <= p.y + 3; y++) for (let x = p.x - 3; x <= p.x + 3; x++) if (NP.inb(x, y) && vis[NP.idx(x, y)]) mwash(x, y, 'rgba(255,200,90,0.07)');
      // marked next moves: red = a blow lands here, amber = a dodged charge ends here, blue = it walks here
      for (const e of R.enemies) {
        if (e.hp <= 0 || !vis[NP.idx(e.x, e.y)] || !e.intent) continue;
        const it = e.intent;
        if (ATTACK.indexOf(it.k) >= 0) {
          for (const t of it.tiles || []) {
            if (!NP.inb(t.x, t.y)) continue;
            mwash(t.x, t.y, t.mark || ['bite', 'butt', 'chill', 'bash', 'thrust'].indexOf(it.k) >= 0 ? 'rgba(255,70,70,0.46)' : 'rgba(255,70,70,0.30)');
            if (it.k === 'charge' && !(t.x === p.x && t.y === p.y)) mcell(t.x, t.y, ARROW[it.dx + ',' + it.dy] || '>', '#ff9a9a');
            else if (it.k === 'aim' && !t.mark) mcell(t.x, t.y, '+', '#ffd9a0');
            else if (t.mark || (it.k !== 'slam' && it.k !== 'pulse')) mcell(t.x, t.y, 'X', '#ff9a9a');
          }
          for (const t of it.over || []) { mwash(t.x, t.y, 'rgba(255,190,60,0.24)'); mcell(t.x, t.y, ARROW[it.dx + ',' + it.dy], '#ffd37a'); }
        } else if (it.k === 'move') {
          for (const t of it.tiles || []) { mwash(t.x, t.y, 'rgba(90,160,255,0.28)'); if (t.mark) mcell(t.x, t.y, 'x', '#a9d0ff'); }
        }
      }
      for (const it of R.items) if (vis[NP.idx(it.x, it.y)]) {
        const g = it.kind.startsWith('gear:');
        mcell(it.x, it.y, g ? '*' : it.kind === 'tonic' ? '!' : it.kind === 'relic' ? '$' : it.kind === 'oil' ? 'u' : 'o', g ? C.gold : it.kind === 'tonic' ? '#ff7fa6' : '#9fe0ff', '#1a2233');
      }
      for (const n of R.npcs) if (vis[NP.idx(n.x, n.y)]) mcell(n.x, n.y, 'T', C.cyan, '#0f2a33');
      if (p.decoy) mcell(p.decoy.x, p.decoy.y, 'F', '#d9b38c', '#3a2c1c');
      for (const e of R.enemies) {
        if (e.hp <= 0 || !vis[NP.idx(e.x, e.y)]) continue;
        const def = NP.ENEMY[e.type], it = e.intent;
        mcell(e.x, e.y, def.ch, def.col, '#1c0f14');
        if (it && ATTACK.indexOf(it.k) >= 0) mframe(e.x, e.y, '#ff4d4d', 3);
        else if (e.stun > 0) mframe(e.x, e.y, '#ffe066', 3);
        else if (e.scared > 0) mframe(e.x, e.y, '#bd93f9', 3);
      }
      mcell(p.x, p.y, '@', '#ffffff', '#1d4d86');
      if (p.st.grip > 0) mframe(p.x, p.y, '#9fd4ff', 3);
      if (p.st.brace) mframe(p.x, p.y, '#7ee787', 3);
      if (S.mode === 'look' || S.mode === 'throw') {
        const c = S.cursor;
        mframe(c.x, c.y, '#ffffff', 4);
        if (S.mode === 'throw') for (const t of NP.lineCells(R, p, c, 10)) mwash(t.x, t.y, 'rgba(255,255,255,0.14)');
      }
      font(25);
      ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.strokeRect(1, MY0 - 1, VC * MW - 2, VR * MH + 2);
      // where this window sits in the whole region
      const mx = VC * MW - 112, my = MY0 + 6;
      rect(mx, my, 104, 24, 'rgba(5,7,12,0.8)');
      ctx.strokeStyle = C.dim; ctx.lineWidth = 1; ctx.strokeRect(mx + 0.5, my + 0.5, 103, 23);
      ctx.strokeStyle = C.gold; ctx.strokeRect(mx + 1 + vx * 102 / NP.W, my + 1 + vy * 22 / NP.H, VC * 102 / NP.W, VR * 22 / NP.H);
      ctx.fillStyle = '#fff'; ctx.fillRect(mx + 1 + p.x * 102 / NP.W - 1, my + 1 + p.y * 22 / NP.H - 1, 3, 3);
    }

    // ------------------------------------------------------------ the pass graph (side panel and map screen)
    const LAYER = { 1: 0, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4, 9: 5 };
    const ROWU = { 1: 1, 2: 1, 3: 0, 4: 2, 5: 0, 6: 2, 7: 0, 8: 2, 9: 1 };
    function drawGraph(G, ox, oy, sx, sy, large) {
      const pos = (n) => ({ x: ox + LAYER[n] * sx, y: oy + ROWU[n] * sy });
      const seenN = (n) => !!G.visited[n];
      const siteKnown = G.rumors.some((r) => r.truth && (r.status === 'confirmed' || r.status === 'tracks'));
      for (const [a, b] of G.edges) {
        const pa = pos(a), pb = pos(b), key = a + '-' + b, need = G.need[key];
        const known = seenN(a) || seenN(b);
        const col = need && G.visited[a] ? C.warn : known ? '#4f8fc0' : '#2a3750';
        const w = large ? 3 : 2;
        const ax = pa.x + w + 1, bx = pb.x - 1;
        if (LAYER[a] === LAYER[b]) { for (let y = Math.min(pa.y, pb.y) + 1; y < Math.max(pa.y, pb.y); y++) cell(pa.x + 1, y, '|', col); if (need && G.visited[a]) cell(pa.x + 1, (pa.y + pb.y) >> 1, NP.GEARDEF[need].k.toUpperCase(), C.warn, C.panel); continue; }
        const mid = (ax + bx) >> 1;
        for (let x = ax; x <= mid; x++) cell(x, pa.y, '-', col);
        for (let y = Math.min(pa.y, pb.y); y <= Math.max(pa.y, pb.y); y++) cell(mid, y, y === pa.y || y === pb.y ? '+' : '|', col);
        for (let x = mid; x <= bx; x++) cell(x, pb.y, '-', col);
        if (need && G.visited[a]) cell(Math.max(ax, bx - 1), pb.y, NP.GEARDEF[need].k.toUpperCase(), C.warn, C.panel);
      }
      for (let n = 1; n <= 9; n++) {
        const q = pos(n), cur = G.cur === n, vis = seenN(n), site = siteKnown && G.quest.site === n;
        const col = cur ? '#ffffff' : site ? C.pink : vis ? C.cyan : '#53627d';
        const label = '[' + n + ']';
        text(q.x, q.y, label, col, cur ? '#1d4d86' : site ? '#3a1230' : null);
        if (large) { const nm = SHORT[n]; text(q.x - 1, q.y + 1, nm, vis ? C.text : C.dim); if (site) text(q.x - 1, q.y - 1, 'QUEST', C.pink); }
        else if (site) cell(q.x + 1, q.y - 1, '*', C.pink);
      }
    }

    // ------------------------------------------------------------ the side panel
    function drawHud(S) {
      const G = S.G, p = G.p, R = G.R[G.cur];
      rect(PX * CW - 8, CH, (COLS - PX) * CW + 8, (ROWS - 1) * CH, C.bg);
      let y = 1;
      const x0 = PX;
      const hpCol = p.hp > p.max * 0.5 ? C.good : p.hp > p.max * 0.25 ? C.warn : C.bad;
      text(x0, y, 'HP ' + String(Math.max(0, p.hp)).padStart(2) + '/' + p.max, hpCol);
      const filled = Math.round(18 * Math.max(0, p.hp) / p.max);
      for (let i = 0; i < 18; i++) cell(x0 + 12 + i, y, i < filled ? '#' : '-', i < filled ? hpCol : '#34425c');
      y++;
      const st = [];
      if (p.st.slow > 0) st.push('CHILLED ' + p.st.slow);
      if (p.st.grip > 0) st.push('DUG IN ' + p.st.grip);
      if (p.st.brace) st.push('BRACED');
      if (R.cold && !p.gear.cloak) st.push('COLD');
      text(x0, y++, st.length ? st.join('  ') : 'no status effects', st.length ? C.warn : C.dim);
      text(x0, y++, 'REGION ' + G.cur + '/9 ' + R.name, C.gold);
      text(x0, y++, 'SEED ' + G.seed + '  turn ' + G.turn + '  kills ' + G.kills, C.info);
      text(x0, y++, 'QUEST ' + NP.QUESTS[G.quest.kind].name, C.gold);
      text(x0, y++, NP.progress(G), C.text);
      const cl = NP.clueLine(G);
      text(x0, y, cl.ok ? 'TRUE CLUE ' : 'CLUE ', cl.ok ? C.good : C.dim);
      y++;
      for (const l of wrap(cl.text, 35).slice(0, 1)) text(x0, y++, l, cl.ok ? C.good : C.dim);
      let gx = 0;
      NP.GEAR.forEach((g, i) => {
        const own = !!p.gear[g], col = own ? NP.GEARDEF[g].col : '#3b475e';
        const label = '[' + NP.GEARDEF[g].k + ']' + GEARLABEL[g] + (g === 'horn' && own && p.hornUsed ? '-' : '');
        text(x0 + (i % 3) * 12, y + (i / 3 | 0), label, col);
        gx++;
      });
      y += 2;
      text(x0, y++, 'Tonic ' + p.tonic + '  Stone ' + p.stone + '  Oil ' + p.oil, C.info);
      text(x0, y++, 'PASS MAP  (letter = gear gate)', C.gold);
      drawGraph(G, x0 + 1, y, 6, 2, false);
      y += 7;
      // threats
      text(x0, y++, 'THREATS (marked on the map)', C.gold);
      const th = NP.threats(G);
      let rows = 0;
      for (const e of th) {
        if (rows >= 5) break;
        const def = NP.ENEMY[e.type];
        const attack = ATTACK.indexOf(e.intent.k) >= 0;
        text(x0, y, def.ch, def.col);
        text(x0 + 2, y++, def.n + ' ' + e.hp + 'hp ' + NP.DIRNAME[NP.sign(e.x - p.x) + ',' + NP.sign(e.y - p.y)], attack ? C.bad : C.text);
        const full = e.intent.txt, cut = full.indexOf('(');
        const main = cut > 0 ? full.slice(0, cut).trim() : full;
        const adv = cut > 0 ? full.slice(cut) : '';
        text(x0 + 2, y++, main.slice(0, 33), attack ? '#ff9a9a' : C.dim);
        rows += 2;
        if (adv && rows < 5) { text(x0 + 2, y++, adv.slice(0, 33), C.good); rows++; }
      }
      if (!th.length) text(x0, y++, 'nothing in sight', C.dim);
      // answers vs the top threat
      const top = th.find((e) => ATTACK.indexOf(e.intent.k) >= 0) || th[0];
      y = 26;
      if (top) {
        text(x0, y++, 'ANSWERS vs ' + NP.ENEMY[top.type].n, C.gold);
        for (const a of NP.answers(G, top).slice(0, 6)) {
          if (y > 32) break;
          text(x0, y, a.ok ? '+' : '-', a.ok ? C.good : '#55637c');
          text(x0 + 2, y++, a.t.slice(0, 33), a.ok ? C.text : '#55637c');
        }
      } else { text(x0, y++, 'ANSWERS', C.gold); text(x0, y++, 'Each foe offers several. Look (l)', C.dim); text(x0, y++, 'shows its stats and its answers.', C.dim); }
    }

    function drawLog(S) {
      const G = S.G;
      rect(0, 27 * CH, PX * CW - 8, 7 * CH, C.bg);
      frame(0, 27, 64, 6, C.line, 1);
      const lines = [];
      for (const m of G.log.slice(-12)) for (const l of wrap(m.text, 62)) lines.push({ t: l, tone: m.tone });
      const shown = lines.slice(-6);
      shown.forEach((l, i) => text(1, 27 + i, l.t, toneColor[l.tone] || C.info));
      const h = S.hover ? hoverText(S) : '';
      text(0, 33, h.slice(0, 64), C.dim);
    }

    function hoverText(S) {
      const G = S.G, R = G.R[G.cur], h = S.hover;
      if (!h || !NP.inb(h.x, h.y) || !R.seen[NP.idx(h.x, h.y)]) return '';
      const e = G.vis[NP.idx(h.x, h.y)] && NP.enemyAt(R, h.x, h.y);
      if (e) return NP.ENEMY[e.type].n + ' ' + e.hp + '/' + NP.ENEMY[e.type].hp + ': ' + NP.ENEMY[e.type].tip;
      const c = NP.at(R, h.x, h.y);
      if (c === 'L') return 'Landmark: the ' + G.landmark[R.id];
      return NP.TILES[c].n;
    }

    function drawHeader(S) {
      const G = S.G;
      rect(0, 0, COLS * CW, CH, '#0b1220');
      text(1, 0, 'NINEFOLD PASS', C.gold);
      text(15, 0, 'seed ' + G.seed + '   R' + G.cur + '/9 ' + G.R[G.cur].name, C.info);
      const credit = 'Art: original ASCII, no external assets. MIT.';
      text(COLS - credit.length - 1, 0, credit, C.dim);
    }

    function drawBanner(S) {
      const b = S.G.banner;
      if (!b) return;
      font(32);
      const lines = wrap(b.text, 40);
      const w = Math.min(1000, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 36), h = lines.length * 40 + 16;
      const top = MY0 + VR * MH - h - 12;
      rect(22, top, w, h, 'rgba(255,176,46,0.97)');
      ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 3; ctx.strokeRect(23.5, top + 1.5, w - 3, h - 3);
      ctx.textAlign = 'left'; ctx.fillStyle = '#231200';
      lines.forEach((l, i) => ctx.fillText(l, 40, top + 28 + i * 40));
      ctx.textAlign = 'center'; font(25);
    }

    function drawBand(S) {
      const y = ROWS * CH;
      rect(0, y, COLS * CW, BAND, '#101a2e');
      rect(0, y, COLS * CW, 2, C.line);
      ctx.textAlign = 'left';
      if (S.caption) {
        font(32);
        ctx.fillStyle = '#ffe9a8';
        ctx.fillText(S.caption, 24, y + BAND / 2 + 1);
      } else {
        font(19, false);
        ctx.fillStyle = '#b6c6df';
        ctx.fillText('arrows/WASD move  . brace  s shove  t throw  g gear  q tonic  l look  i gear  j journal  m map  ? help  o sound', 24, y + 17);
        ctx.fillStyle = '#7f93b3';
        ctx.fillText(S.prompt || 'Marked tiles show where every foe will strike next turn. Bump cairns (A) and travelers (T) to read rumors.', 24, y + 37);
      }
      ctx.textAlign = 'center';
    }

    // ------------------------------------------------------------ full-screen cards
    function scrim() { rect(0, 0, COLS * CW, ROWS * CH + BAND, 'rgba(5,8,14,0.82)'); }

    function drawTitle(S) {
      rect(0, 0, COLS * CW, ROWS * CH + BAND, C.bg);
      font(84); ctx.fillStyle = C.gold; ctx.fillText('NINEFOLD PASS', 800, 150);
      font(26, false); ctx.fillStyle = C.info; ctx.fillText('an ASCII roguelike of nine regions, one @, and a pass that changes behind you', 800, 215);
      font(25);
      const lines = [
        ['Every enemy marks its next move on the map. Dodge it, block it, bait it, turn it around.', C.text],
        ['Rope, Crampons, Lantern, Ice Axe, Horn and Fur Cloak open the way AND win fights.', C.text],
        ['Each seed has one quest, five rumors and exactly one true clue you can check.', C.text],
        ['Go back through a region and the pass has changed. Death is final.', C.text],
      ];
      lines.forEach((l, i) => text(14, 8 + i, l[0], l[1]));
      panelBox(30, 14, 40, 5, 'SEED');
      text(33, 16, 'Seed: ' + S.seedText + (S.blink ? '_' : ' '), C.gold);
      text(33, 17, 'type digits   Enter = begin   R = random', C.dim);
      text(14, 21, 'Move: arrows / WASD+X / HK / YUBN    . brace    s shove    t throw    g gear', C.info);
      text(14, 22, 'q tonic   l look   i gear   j journal   m map   ? help   o sound on/off', C.info);
      text(14, 27, 'Credits: all art is original ASCII drawn by code; sound is synthesized with WebAudio.', C.dim);
      text(14, 28, 'No external art packs, fonts or libraries. Source: MIT licence.', C.dim);
    }

    function drawBriefing(S) {
      const G = S.G, q = NP.QUESTS[G.quest.kind];
      rect(0, 0, COLS * CW, ROWS * CH + BAND, C.bg);
      panelBox(8, 3, 84, 28, 'QUEST BRIEFING  seed ' + G.seed);
      text(12, 6, q.name.toUpperCase(), C.gold);
      wrap(q.goal, 76).forEach((l, i) => text(12, 8 + i, l, C.text));
      text(12, 11, 'The pass has nine regions, joined by paths, some of them gated:', C.info);
      text(12, 12, 'a gap needs the Rope, an ice wall the Ice Axe, the mine a Lantern,', C.info);
      text(12, 13, 'the lake Crampons, the blizzard a Fur Cloak. The Horn helps anywhere.', C.info);
      text(12, 15, 'Five cairns and travelers will tell you where ' + q.obj + ' lies.', C.text);
      text(12, 16, 'Only one is true. Check it: the landmark must match, and the tracks', C.text);
      text(12, 17, 'of ' + q.trace + ' lead the same way.', C.text);
      text(12, 19, 'When you walk back into a region the pass will have changed.', C.warn);
      text(12, 21, 'In a fight, read the red marks. Everything lands on a tile you can see.', C.good);
      text(12, 22, 'Shove (s) a foe off a ledge and it dies. Stand on a ledge and so do you.', C.good);
      drawGraph(G, 14, 23, 14, 2, true);
      text(12, 30, 'Press Enter to start   (key help: ?)', C.gold);
    }

    function drawMapScreen(S) {
      const G = S.G;
      scrim();
      panelBox(1, 1, 62, 31, 'REGION MAP');
      drawGraph(G, 3, 11, 10, 7, true);
      text(3, 3, 'Seed ' + G.seed + '   quest: ' + NP.QUESTS[G.quest.kind].name, C.gold);
      text(3, 4, 'You are in region ' + G.cur + ': ' + G.R[G.cur].name, C.text);
      text(3, 5, 'Cyan = visited. Pink = quest site once the clue holds.', C.dim);
      text(3, 6, 'Gold letter = gear the gate needs (R rope gap, A ice axe).', C.dim);
      text(3, 28, 'Gear found: ' + (NP.GEAR.filter((g) => G.p.gear[g]).map((g) => GEARLABEL[g]).join(', ') || 'none'), C.info);
      text(3, 29, 'Soft gates: Mine=Lantern  Lake=Crampons  Chute+Summit=Cloak', C.dim);
      drawJournalBox(G, 64, 1, 35, 31);
    }

    function drawJournalBox(G, x, y, w, h) {
      panelBox(x, y, w, h, 'JOURNAL');
      let r = y + 2;
      const cl = NP.clueLine(G);
      text(x + 2, r++, cl.ok ? 'TRUE CLUE CONFIRMED' : 'TRUE CLUE: not yet confirmed', cl.ok ? C.good : C.warn);
      for (const l of wrap(cl.text, w - 4)) text(x + 2, r++, l, cl.ok ? C.good : C.dim);
      r++;
      text(x + 2, r++, 'RUMORS', C.gold);
      G.rumors.forEach((rm, i) => {
        if (r > y + h - 9) return;
        const tag = !rm.read ? 'unread' : rm.status === 'confirmed' ? 'TRUE (landmark seen)' : rm.status === 'tracks' ? 'TRUE? tracks agree' : rm.status === 'false' ? 'FALSE (landmark differs)' : 'unchecked';
        const col = !rm.read ? C.dim : rm.status === 'confirmed' || rm.status === 'tracks' ? C.good : rm.status === 'false' ? C.bad : C.warn;
        text(x + 2, r++, (i + 1) + '. ' + (rm.read ? NP.rname(rm.claim) + ' / ' + rm.lm : '? (' + (rm.how === 'cairn' ? 'cairn' : 'traveler') + ' in R' + rm.at + ')'), col);
        text(x + 5, r++, tag, col);
      });
      r++;
      text(x + 2, r++, 'THE PASS CHANGED', C.gold);
      const ch = G.changes.slice(-3);
      if (!ch.length) text(x + 2, r++, 'nothing yet: go back through a region', C.dim);
      for (const c of ch) for (const l of wrap(c.text, w - 4).slice(0, 2)) { if (r < y + h - 1) text(x + 2, r++, l, C.warn); }
    }

    function drawGearScreen(S) {
      const G = S.G, p = G.p;
      scrim();
      panelBox(10, 4, 80, 26, 'GEAR AND PACK  (g = use, then the letter)');
      let r = 7;
      for (const g of NP.GEAR) {
        const d = NP.GEARDEF[g], own = !!p.gear[g];
        text(12, r, '[' + d.k + '] ' + d.n, own ? d.col : '#3b475e');
        wrap(own ? d.use : 'not found yet', 62).forEach((l, i) => text(26, r + i, l, own ? C.text : '#3b475e'));
        r += 3;
      }
      text(12, 26, 'Tonic ' + p.tonic + ' (q drinks, +12)   Stones ' + p.stone + ' (t)   Oil flasks ' + p.oil + ' (t)', C.info);
      text(12, 28, S.prompt || 'Press a gear letter to use it, Esc to close.', C.gold);
    }

    function drawHelp() {
      scrim();
      panelBox(8, 3, 84, 29, 'HOW TO PLAY');
      const L = [
        'One keypress = one turn. Everything an enemy will do next is marked on the map:',
        '  red tiles: where a blow lands   amber: where a dodged charge ends   blue: where it walks',
        'Move/attack: arrows, W A D (X = south), H K, Y U B N diagonals, numpad.',
        '.  wait and brace (-1 damage, cannot be shoved)         s + dir  shove a foe 1 tile',
        't  throw a stone or oil flask (arc over shields)       g  use gear   q  drink a tonic',
        'l  look: move the cursor, read stats and answers       i  gear   j  journal   m  map',
        'o  sound on/off     Esc  close     mouse: hover any tile for its name',
        '',
        'TERRAIN   : chasm  =  bridge  ~ ice (slides)  , deep snow (2 turns)  O boulder  ^ brush',
        '            Y brazier (burns)  P post (Rope ties here)  % ice wall  w water  digits = exits',
        'A shove off a ledge kills, and a charge can knock YOU off one. Stand with rock behind you',
        'only if you mean to be crushed; sidestep a goat and it crashes into the rock instead.',
        'Stones and the Horn are limited. Tonics are rare: retreating is a tactic.',
        'Go back through a region and the pass changes (snow, rockslide, thaw, cut bridge, raiders).',
      ];
      L.forEach((l, i) => text(10, 6 + i, l, i === 8 || i === 9 ? C.info : C.text));
    }

    function drawEnd(S) {
      const G = S.G, o = G.over, win = o.kind === 'win';
      scrim();
      panelBox(18, 5, 64, 26, win ? 'THE PASS IS YOURS' : 'YOU DIED ON THE MOUNTAIN');
      font(46); ctx.fillStyle = win ? C.good : C.bad;
      ctx.fillText(win ? 'QUEST COMPLETE' : 'DEAD', 800, 8 * CH + 10);
      font(25);
      let r = 11;
      const line = (a, b, col) => {
        text(21, r, a, C.dim);
        for (const l of wrap(b, 44)) text(34, r++, l, col || C.text);
      };
      line('Outcome', win ? o.how : 'You ' + o.cause + '.', win ? C.good : C.bad);
      if (!win) line('Where', 'Region ' + o.region + ': ' + NP.rname(o.region));
      line('Quest', NP.QUESTS[G.quest.kind].name + ' (site: ' + NP.rname(G.quest.site) + ')');
      line('Progress', NP.progress(G));
      line('Turns', String(G.turn));
      line('Regions seen', Object.keys(G.visited).length + ' of 9');
      line('Foes beaten', String(G.kills));
      line('Pass changes', String(G.changes.length) + ' seen on the way back');
      line('True clue', NP.clueLine(G).ok ? 'confirmed: ' + NP.clueLine(G).text : 'never confirmed');
      line('Seed', String(G.seed) + ' (same seed = same pass)');
      text(21, 27, 'Enter: new seed     R: retry seed ' + G.seed, C.gold);
    }

    function drawLookPanel(S) {
      const G = S.G, R = G.R[G.cur], c = S.cursor;
      panelBox(PX, 20, 35, 13, 'LOOK (Esc to leave)');
      const e = G.vis[NP.idx(c.x, c.y)] && NP.enemyAt(R, c.x, c.y);
      let r = 21;
      if (e) {
        const d = NP.ENEMY[e.type];
        text(PX + 1, r++, d.n + '  HP ' + e.hp + '/' + d.hp + '  dmg ' + d.dmg + '  armor ' + d.armor, d.col);
        for (const l of wrap(d.tip, 33)) text(PX + 1, r++, l, C.text);
        for (const l of wrap('Next: ' + (e.intent ? e.intent.txt : 'unknown'), 33).slice(0, 3)) text(PX + 1, r++, l, C.bad);
        for (const a of NP.answers(G, e).slice(0, 4)) if (r < 32) text(PX + 1, r++, (a.ok ? '+ ' : '- ') + a.t.slice(0, 31), a.ok ? C.good : '#55637c');
      } else {
        const ch = NP.at(R, c.x, c.y);
        text(PX + 1, r++, NP.TILES[ch].n.slice(0, 33), C.text);
        if (ch === 'L') text(PX + 1, r++, 'the ' + G.landmark[R.id], C.pink);
        const trk = R.tracks.find((t) => t.x === c.x && t.y === c.y);
        if (trk) for (const l of wrap(NP.QUESTS[G.quest.kind].trace + ' lead toward ' + NP.rname(trk.to), 33)) text(PX + 1, r++, l, C.good);
      }
    }

    function draw(S) {
      ctx.save();
      rect(0, 0, COLS * CW, ROWS * CH + BAND, C.bg);
      font(25);
      if (S.mode === 'title') { drawTitle(S); ctx.restore(); return; }
      if (S.mode === 'briefing') { drawBriefing(S); ctx.restore(); return; }
      drawHeader(S);
      drawMap(S);
      drawHud(S);
      drawLog(S);
      if (S.mode === 'look' || S.mode === 'throw') drawLookPanel(S);
      drawBanner(S);
      drawBand(S);
      font(25);
      if (S.mode === 'map' || S.mode === 'journal') { drawMapScreen(S); }
      else if (S.mode === 'gear' || S.mode === 'inv') drawGearScreen(S);
      else if (S.mode === 'help') drawHelp();
      else if (S.mode === 'over') drawEnd(S);
      ctx.restore();
    }
    return { draw, canvas };
  };
})(window.NP = window.NP || {});
