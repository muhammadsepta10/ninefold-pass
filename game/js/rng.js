// rng.js - Ninefold Pass randomness. Every roll in the rules comes from a seeded generator,
// so one seed always builds the same pass and the same keypresses always give the same run.
// No Math.random and no clocks anywhere in the game rules.
(function (NP) {
  'use strict';

  // FNV-1a over any mix of numbers and strings: the way a seed, a region and a visit become a stream.
  NP.hash = function (...parts) {
    let h = 2166136261 >>> 0;
    const s = parts.join('|');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  };

  // mulberry32: small, fast, and its whole state is one integer (so a run can be saved).
  NP.makeRng = function (seed) {
    let s = seed >>> 0;
    const r = {
      next() {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      },
      int(n) { return Math.floor(r.next() * n); },
      between(lo, hi) { return lo + r.int(hi - lo + 1); },
      chance(p) { return r.next() < p; },
      pick(a) { return a[r.int(a.length)]; },
      shuffle(a) {
        const b = a.slice();
        for (let i = b.length - 1; i > 0; i--) {
          const j = r.int(i + 1);
          const x = b[i]; b[i] = b[j]; b[j] = x;
        }
        return b;
      },
      get state() { return s; },
      set state(v) { s = v >>> 0; },
    };
    return r;
  };
})(window.NP = window.NP || {});
