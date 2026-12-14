// ui.js - the keyboard and mouse: which screen you are on (title, briefing, play, look, throw, gear,
// journal/map, help, end) and how a keypress becomes one NP.act call. Plus the WebAudio blips and mute.
// Movement: arrows, W A D, X (south), H K, Y U B N diagonals, numpad. In a direction prompt J, L and S also work.
(function (NP) {
  'use strict';
  const MOVE = {
    ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], a: [-1, 0], d: [1, 0], x: [0, 1], h: [-1, 0], k: [0, -1],
    y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1], 8: [0, -1], 2: [0, 1], 4: [-1, 0], 6: [1, 0], 7: [-1, -1], 9: [1, -1], 1: [-1, 1], 3: [1, 1],
  };
  const DIR = Object.assign({ s: [0, 1], j: [0, 1], l: [1, 0] }, MOVE);
  const GEARKEY = { r: 'rope', c: 'crampons', l: 'lantern', a: 'axe', h: 'horn', f: 'cloak' };
  const NEEDS_DIR = { rope: 1, axe: 1, lantern: 1, cloak: 1 };

  // ---------------------------------------------------------------- sound: tiny synthesized blips
  const audio = { ctx: null, muted: false };
  function blip(freq, dur, type, vol, slide) {
    if (audio.muted) return;
    try {
      if (!audio.ctx) audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const a = audio.ctx, o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t + dur);
      g.gain.setValueAtTime(vol || 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(a.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch (e) { /* no audio available: play on silently */ }
  }
  const SOUND = {
    step: () => blip(190, 0.04, 'triangle', 0.035), hit: () => blip(150, 0.09, 'sawtooth', 0.06, 70), hurt: () => blip(110, 0.18, 'sawtooth', 0.08, 50),
    kill: () => blip(300, 0.16, 'square', 0.06, 80), shove: () => blip(240, 0.08, 'square', 0.05, 120), fall: () => blip(500, 0.5, 'sine', 0.07, 60),
    pickup: () => { blip(660, 0.08, 'square', 0.05); setTimeout(() => blip(990, 0.1, 'square', 0.05), 70); }, gear: () => blip(420, 0.12, 'triangle', 0.06, 640),
    crash: () => blip(90, 0.2, 'sawtooth', 0.09, 40), charge: () => blip(130, 0.2, 'sawtooth', 0.04, 260), banner: () => blip(330, 0.3, 'sine', 0.06, 220),
    heal: () => blip(520, 0.2, 'sine', 0.06, 780), throw: () => blip(380, 0.07, 'triangle', 0.04, 200), fire: () => blip(200, 0.25, 'sawtooth', 0.04, 90),
    block: () => blip(800, 0.05, 'square', 0.04), bridge: () => blip(300, 0.2, 'triangle', 0.05, 450), read: () => blip(560, 0.1, 'sine', 0.05),
    win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.25, 'triangle', 0.07), i * 140)),
    death: () => [330, 262, 196, 130].forEach((f, i) => setTimeout(() => blip(f, 0.3, 'sawtooth', 0.07), i * 170)),
  };

  // ---------------------------------------------------------------- the state the renderer draws
  NP.createUI = function (opts) {
    const S = { mode: 'title', G: null, seedText: String(opts.seed || 7), cursor: { x: 0, y: 0 }, hover: null, caption: '', prompt: '', pending: null, throwWhat: null, blink: true };
    const redraw = () => opts.onChange && opts.onChange();

    function start(seed) {
      S.G = NP.newGame(seed);
      S.seedText = String(seed);
      S.mode = 'briefing';
      S.prompt = '';
      redraw();
    }

    function sounds() {
      const G = S.G;
      for (const ev of G.ev) if (SOUND[ev]) SOUND[ev]();
      G.ev.length = 0;
      if (G.over) { S.mode = 'over'; S.prompt = ''; }
    }

    function act(a) {
      const ok = NP.act(S.G, a);
      if (!ok && a.k === 'move') blip(90, 0.05, 'square', 0.03);
      sounds();
      redraw();
      return ok;
    }

    function nearestEnemy() {
      const G = S.G, R = G.R[G.cur];
      let best = null;
      for (const e of R.enemies) if (e.hp > 0 && G.vis[NP.idx(e.x, e.y)] && (!best || NP.cheb(e, G.p) < NP.cheb(best, G.p))) best = e;
      return best ? { x: best.x, y: best.y } : { x: G.p.x, y: G.p.y };
    }

    function startThrow(what) {
      S.throwWhat = what;
      S.cursor = nearestEnemy();
      S.mode = 'throw';
      S.prompt = 'THROW ' + what.toUpperCase() + ': move the cursor (arrows or mouse), Enter or click to throw, Esc to cancel.';
    }

    function playKey(k, ev) {
      const G = S.G, p = G.p;
      if (S.pending) {
        const d = DIR[k];
        const pend = S.pending;
        if (k === 'Escape') { S.pending = null; S.prompt = ''; return redraw(); }
        if (!d) return;
        S.pending = null; S.prompt = '';
        if (pend.k === 'shove') act({ k: 'shove', dx: d[0], dy: d[1] });
        else act({ k: 'gear', id: pend.id, dx: d[0], dy: d[1] });
        return;
      }
      if (MOVE[k]) { act({ k: 'move', dx: MOVE[k][0], dy: MOVE[k][1] }); return; }
      switch (k) {
        case '.': case '5': case ' ': act({ k: 'wait' }); break;
        case 's': S.pending = { k: 'shove' }; S.prompt = 'SHOVE which way? (arrow keys, Esc cancels). A foe pushed into a chasm dies.'; redraw(); break;
        case 'q': act({ k: 'quick' }); break;
        case 't':
          if (p.stone > 0 && p.oil > 0) { S.mode = 'throwpick'; S.prompt = 'Throw what?  1 = stone (' + p.stone + ')   2 = oil flask (' + p.oil + ')'; redraw(); } else if (p.stone > 0) startThrow('stone');
          else if (p.oil > 0) startThrow('oil');
          else { NP.say(G, 'You have nothing to throw.', 'warn'); redraw(); }
          redraw();
          break;
        case 'g': S.mode = 'gear'; S.prompt = 'Use which gear?  r Rope  c Crampons  l Lantern  a Ice Axe  h Horn  f Fur Cloak  (Esc closes)'; redraw(); break;
        case 'i': S.mode = 'inv'; S.prompt = ''; redraw(); break;
        case 'j': case 'm': S.mode = 'map'; S.prompt = ''; redraw(); break;
        case 'l': S.mode = 'look'; S.cursor = nearestEnemy(); S.prompt = 'LOOK: arrows or mouse move the cursor, Esc leaves. Enemy stats, intent and answers show at right.'; redraw(); break;
        case '?': S.mode = 'help'; redraw(); break;
        case 'o': audio.muted = !audio.muted; NP.say(G, audio.muted ? 'Sound off.' : 'Sound on.', 'info'); blip(440, 0.1); redraw(); break;
        default: break;
      }
    }

    function key(ev) {
      const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return false;
      if (k === 'Tab') return false;
      switch (S.mode) {
        case 'title':
          if (/^[0-9]$/.test(k) && S.seedText.length < 6) S.seedText += k;
          else if (k === 'Backspace') S.seedText = S.seedText.slice(0, -1);
          else if (k === 'Enter') start(parseInt(S.seedText, 10) || 7);
          else if (k === 'r') start(1 + Math.floor(Math.random() * 99999));
          redraw();
          break;
        case 'briefing': if (k === 'Enter' || k === ' ') { S.mode = 'play'; redraw(); } break;
        case 'play': playKey(k, ev); break;
        case 'throwpick':
          if (k === '1') startThrow('stone'); else if (k === '2') startThrow('oil'); else if (k === 'Escape') { S.mode = 'play'; S.prompt = ''; }
          redraw();
          break;
        case 'throw':
          if (k === 'Escape') { S.mode = 'play'; S.prompt = ''; redraw(); } else if (MOVE[k]) { S.cursor = { x: S.cursor.x + MOVE[k][0], y: S.cursor.y + MOVE[k][1] }; redraw(); } else if (k === 'Enter' || k === 't') confirmThrow();
          break;
        case 'look':
          if (k === 'Escape' || k === 'l') { S.mode = 'play'; S.prompt = ''; } else if (MOVE[k]) S.cursor = { x: Math.max(0, Math.min(NP.W - 1, S.cursor.x + MOVE[k][0])), y: Math.max(0, Math.min(NP.H - 1, S.cursor.y + MOVE[k][1])) };
          redraw();
          break;
        case 'gear': {
          if (k === 'Escape' || k === 'g') { S.mode = 'play'; S.prompt = ''; redraw(); break; }
          const id = GEARKEY[k];
          if (!id) break;
          if (!S.G.p.gear[id]) { NP.say(S.G, 'You have not found the ' + NP.GEARDEF[id].n + ' yet.', 'warn'); S.mode = 'play'; S.prompt = ''; redraw(); break; }
          S.mode = 'play';
          if (NEEDS_DIR[id]) { S.pending = { k: 'gear', id }; S.prompt = NP.GEARDEF[id].n.toUpperCase() + ': which way? (arrow keys, Esc cancels)'; redraw(); } else { S.prompt = ''; act({ k: 'gear', id }); }
          break;
        }
        case 'inv': case 'map': case 'help':
          if (k === 'Escape' || k === 'i' || k === 'j' || k === 'm' || k === '?' || k === 'Enter') { S.mode = 'play'; S.prompt = ''; redraw(); } else if (S.mode === 'inv' && GEARKEY[k]) { S.mode = 'gear'; key(ev); }
          break;
        case 'over':
          if (k === 'Enter') start(1 + ((S.G.seed * 7 + 3) % 99999));
          else if (k === 'r') start(S.G.seed);
          break;
        default: break;
      }
      return true;
    }

    function confirmThrow() {
      S.mode = 'play'; S.prompt = '';
      act({ k: 'throw', what: S.throwWhat, x: S.cursor.x, y: S.cursor.y });
    }

    // canvas pixel (already scaled to 1600x1000 space) to a map tile
    function tileAt(px, py) {
      const v = NP.view;
      if (!v) return null;
      const x = Math.floor((px - v.x0) / v.mw) + v.ox, y = Math.floor((py - v.y0) / v.mh) + v.oy;
      const inside = px >= v.x0 && py >= v.y0 && px < v.x0 + v.cols * v.mw && py < v.y0 + v.rows * v.mh;
      return inside && x >= 0 && y >= 0 && x < NP.W && y < NP.H ? { x, y } : null;
    }
    function mouse(kind, px, py) {
      const t = tileAt(px, py);
      S.hover = t;
      if (S.G && t && (S.mode === 'look' || S.mode === 'throw')) {
        S.cursor = t;
        if (kind === 'click' && S.mode === 'throw') { confirmThrow(); return; }
      }
      redraw();
    }

    return { S, key, mouse, start, redraw, audio };
  };
})(window.NP = window.NP || {});
