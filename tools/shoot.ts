// Takes the entry's screenshots with desktop Chrome, headless, over the DevTools protocol (Node 22+, no
// packages). A page is 1600x1000 CSS px; the capture is scaled by deviceScaleFactor so the browser itself
// renders the JPEG at 1280x800. Nothing is edited afterwards. Console errors are printed.
//   node tools/shoot.ts            -> screenshots/*.jpg from shots.json
//   node tools/shoot.ts "?shot=fight&seed=7" out/x.jpg
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333;

async function sleep(ms: number) { await new Promise((r) => setTimeout(r, ms)); }

async function main() {
  const jobs: { query: string; out: string }[] = process.argv[2]
    ? [{ query: process.argv[2], out: process.argv[3] ?? 'out/shot.jpg' }]
    : (JSON.parse(readFileSync(root + 'shots.json', 'utf8')) as { name: string; query: string }[]).map((s) => ({ query: s.query, out: 'screenshots/' + s.name }));
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, '--user-data-dir=' + root + 'out/chrome-profile', '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
  try {
    let version: any = null;
    for (let i = 0; i < 50 && !version; i++) { try { version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { await sleep(200); } }
    if (!version) throw new Error('Chrome did not start');
    for (const job of jobs) {
      const target: any = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
      const ws = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((r, j) => { ws.onopen = () => r(null); ws.onerror = j; });
      let id = 0;
      const pending = new Map<number, (v: any) => void>();
      ws.onmessage = (m) => {
        const d = JSON.parse(String(m.data));
        if (d.id && pending.has(d.id)) pending.get(d.id)!(d.result ?? d.error);
        else if (d.method === 'Runtime.exceptionThrown') console.log('PAGE ERROR:', d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
        else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) console.log('console.' + d.params.type + ':', d.params.args.map((a: any) => a.value ?? a.description).join(' '));
      };
      const send = (method: string, params: object = {}) => new Promise<any>((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
      await send('Runtime.enable');
      await send('Page.enable');
      await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 0.8, mobile: false });
      await send('Page.navigate', { url: 'file://' + root + 'game/index.html' + job.query });
      let ready = !job.query.includes('shot=');
      for (let i = 0; i < 60 && !ready; i++) {
        await sleep(100);
        const r = await send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true });
        ready = r?.result?.value === true;
      }
      if (!ready) console.log('warning: page never reported __shotReady:', job.query);
      await sleep(150);
      // KEYS="Enter,Enter,ArrowRight,g,r" presses these keys in the real page before the capture
      for (const key of (process.env.KEYS ?? '').split(',').filter(Boolean)) {
        const k = key === 'Comma' ? ',' : key;
        const vk = ({ Enter: 13, Escape: 27, Backspace: 8, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, '.': 190, '?': 191 } as Record<string, number>)[k] ?? k.toUpperCase().charCodeAt(0);
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text: k.length === 1 ? k : k === 'Enter' ? '\r' : undefined, code: k, windowsVirtualKeyCode: vk });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: vk });
        await sleep(60);
      }
      await sleep(150);
      const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: Number(process.env.JPEG_Q ?? 80), captureBeyondViewport: false });
      mkdirSync(dirname(root + job.out), { recursive: true });
      writeFileSync(root + job.out, Buffer.from(shot.data, 'base64'));
      console.log('wrote', job.out, Buffer.from(shot.data, 'base64').length, 'bytes');
      ws.close();
    }
  } finally {
    proc.kill();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
