// Tiny CDP driver: real Chrome, headless, with the real GPU. No dependencies.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export async function launch({ width = 1280, height = 800, dpr = 1, mobile = false, flags = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cdp-'));
  const p = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio', '--autoplay-policy=no-user-gesture-required', `--window-size=${width},${height}`, ...flags, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  for (const sig of ['exit', 'SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { p.kill('SIGKILL'); if (sig !== 'exit') process.exit(1); }); // an interrupted script must not leave a browser running
  const ws = await new Promise((ok, no) => { let b = ''; p.stderr.on('data', d => { b += d; const m = b.match(/ws:\/\/[^\s]+/); if (m) ok(m[0]); }); setTimeout(() => no(new Error('no chrome ' + b)), 20000); });
  const port = new URL(ws).port;
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page');
  const s = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { s.onopen = r; });
  let id = 0; const wait = new Map(); const logs = [];
  s.onmessage = (e) => { const m = JSON.parse(e.data);
    if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w[1](new Error(JSON.stringify(m.error))) : w[0](m.result); }
    else if (m.method === 'Runtime.consoleAPICalled') logs.push(`[${m.params.type}] ` + m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 600));
    else if (m.method === 'Runtime.exceptionThrown') logs.push('[EXC] ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 600)); };
  const send = (method, params = {}) => new Promise((a, b) => { const i = ++id; wait.set(i, [a, b]); s.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });
  if (mobile) { await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' }); await send('Emulation.setTouchEmulationEnabled', { enabled: true }); }
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  return { send, logs, sleep,
    goto: async (url, ms = 1500) => { await send('Page.navigate', { url }); await sleep(ms); },
    eval: async (expression) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${expression}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
    shot: async (file, o = {}) => { const { data } = await send('Page.captureScreenshot', { format: file.endsWith('jpg') ? 'jpeg' : 'png', ...(file.endsWith('jpg') ? { quality: 88 } : {}), ...o }); writeFileSync(file, Buffer.from(data, 'base64')); },
    click: async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); },
    move: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }),
    key: async (key, code, ms = 60) => { const kc = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[key] ?? key.toUpperCase().charCodeAt(0); await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: kc }); await sleep(ms); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: kc }); },
    close: () => { s.close(); p.kill('SIGKILL'); } };
}
