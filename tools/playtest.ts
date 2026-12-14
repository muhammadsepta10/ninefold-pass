// Deterministic playtest: many seeds, same rules and ai files as the browser, a bot at the keys.
// Prints a summary (stdout only; nothing here depends on the clock or Math.random).
import type { Engine } from './engine.ts';
import { playSeed, type BotRun } from './bot.ts';

export interface PlaytestSummary {
  lines: string[];
  generated: number;
  crashes: number;
  stalls: number;
  wins: number;
  deaths: number;
}

// Static check: every seed can reach every region (and so the quest) once all six gear items are found.
function reachability(NP: Engine, seeds: number): { ok: number; bad: number[] } {
  let ok = 0;
  const bad: number[] = [];
  for (let seed = 1; seed <= seeds; seed++) {
    const G = NP.newGame(seed);
    const all = new Set<string>(NP.GEAR);
    const reach: number[] = NP.reachable(G, all);
    // gear order check: the gear can be collected in some order that unlocks the next
    const owned = new Set<string>();
    let progress = true;
    while (progress) {
      progress = false;
      const r: number[] = NP.reachable(G, owned);
      for (const g of NP.GEAR) if (!owned.has(g) && r.includes(G.gearAt[g])) { owned.add(g); progress = true; }
    }
    if (reach.length === 9 && owned.size === NP.GEAR.length && reach.includes(G.quest.site)) ok++; else bad.push(seed);
  }
  return { ok, bad };
}

export interface PlaytestOptions {
  botSeeds?: number; // how many seeds the bot plays (default: all of them)
  botActions?: number; // action cap per bot run, so the cost is counted in actions and never in seconds
}

export function runPlaytest(NP: Engine, seeds: number, opts: PlaytestOptions = {}): PlaytestSummary {
  const botSeeds = Math.min(seeds, opts.botSeeds ?? seeds), botActions = opts.botActions ?? 7000;
  const lines: string[] = [];
  let crashes = 0, generated = 0;
  const reach = reachability(NP, seeds);
  lines.push(`reachability: ${reach.ok}/${seeds} seeds can collect all gear and reach quest site${reach.bad.length ? ' (bad: ' + reach.bad.join(',') + ')' : ''}`);
  const kinds: Record<string, number> = {};
  const runs: { careful: BotRun[]; god: BotRun[] } = { careful: [], god: [] };
  for (let seed = 1; seed <= seeds; seed++) {
    try {
      const G = NP.newGame(seed);
      kinds[G.quest.kind] = (kinds[G.quest.kind] ?? 0) + 1;
      generated++;
      if (seed > botSeeds) continue;
      runs.god.push(playSeed(NP, seed, true, botActions));
      runs.careful.push(playSeed(NP, seed, false, botActions));
    } catch (err) {
      crashes++;
      lines.push(`seed ${seed} crashed: ${(err as Error).message}`);
    }
  }
  const tally = (rs: BotRun[]) => {
    const t = { win: 0, death: 0, stall: 0, capped: 0 };
    for (const r of rs) t[r.result]++;
    return t;
  };
  const g = tally(runs.god), c = tally(runs.careful);
  const avg = (rs: BotRun[], f: (r: BotRun) => number) => (rs.length ? Math.round(rs.reduce((s, r) => s + f(r), 0) / rs.length) : 0);
  lines.push(`quests: ${Object.entries(kinds).sort().map(([k, n]) => `${k} ${n}`).join(', ')}`);
  lines.push(`bot plays ${botSeeds} seeds, up to ${botActions} actions each`);
  lines.push(`bot with 999 HP (rules stress): win ${g.win}, death ${g.death}, capped ${g.capped}, stuck ${g.stall}; avg turns ${avg(runs.god, (r) => r.turns)}, avg regions ${avg(runs.god, (r) => r.regions)}`);
  lines.push(`bot with 30 HP (real run): win ${c.win}, death ${c.death}, capped ${c.capped}, stuck ${c.stall}; avg turns ${avg(runs.careful, (r) => r.turns)}, avg regions ${avg(runs.careful, (r) => r.regions)}`);
  const causes: Record<string, number> = {};
  for (const r of runs.careful) if (r.result === 'death') causes[r.cause] = (causes[r.cause] ?? 0) + 1;
  const top = Object.entries(causes).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 4);
  if (top.length) lines.push('top deaths: ' + top.map(([k, n]) => `${k} x${n}`).join('; '));
  for (const r of runs.god.filter((x) => x.result === 'stall').slice(0, 3)) lines.push(`stuck (${r.kind} at ${r.site}): ${r.cause}`);
  return { lines, generated, crashes, stalls: g.stall + c.stall, wins: g.win + c.win, deaths: g.death + c.death };
}
