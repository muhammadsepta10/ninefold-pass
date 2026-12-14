// Loads the game's own rule files (rng, data, world, ai, combat) into a Node vm context, the way the
// browser loads them as plain scripts sharing one global namespace. No DOM files are loaded.
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

export type Engine = any;

const RULE_FILES = ['rng', 'data', 'world', 'ai', 'combat'];

export function loadEngine(): Engine {
  const ctx = createContext({});
  runInContext('var window = globalThis;', ctx);
  for (const name of RULE_FILES) {
    const url = new URL(`../game/js/${name}.js`, import.meta.url);
    runInContext(readFileSync(url, 'utf8'), ctx, { filename: `${name}.js` });
  }
  return (ctx as any).NP;
}
