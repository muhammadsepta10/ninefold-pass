// Ninefold Pass - entry program for make.fun's "When the Mountain Calls" bounty (Node 22, standard
// library only, no network). It hands the game in: copies game/ and screenshots/ next to this file to
// /output and writes /output/dossier.json with the vendored buildDossier, unchanged. It then runs the
// game's own rules headless (rule checks and a bounded bot playtest) and prints a summary on stdout.
// Everything is seeded and counted in actions, never in seconds, so two runs print the same bytes.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:  MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';
import { loadEngine } from './tools/engine.ts';
import { runRules } from './tools/rules.ts';
import { runPlaytest } from './tools/playtest.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (reference/gate.json). Only text_max_bytes shapes the bytes; the rest only refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}

// Headless proof that the game works: the same rule and ai files the browser loads, played by a bot.
const NP = loadEngine();
const rules = runRules(NP);
console.log(`rule checks: ${rules.filter((r) => r.ok).length}/${rules.length} pass`);
for (const r of rules.filter((x) => !x.ok)) console.log(`  FAIL ${r.name}: ${r.why}`);
const play = runPlaytest(NP, 60, { botSeeds: 2, botActions: 200 });
console.log(play.lines.join('\n'));
console.log(`generated ${play.generated}/60 seeds, ${play.crashes} crashes`);
