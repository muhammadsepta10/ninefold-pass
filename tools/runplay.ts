import { loadEngine } from './engine.ts';
import { runPlaytest } from './playtest.ts';
const n = Number(process.argv[2] ?? 10);
const t0 = Date.now();
const s = runPlaytest(loadEngine(), n);
console.log(s.lines.join('\n'));
console.error('ms', Date.now() - t0);
