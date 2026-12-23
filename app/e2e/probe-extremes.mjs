/* 一次性取证探针（不参与门禁）：
 * 1) Windows 高对比度（forced-colors）下界面还剩下什么可辨；
 * 2) 1100×640 最小窗下每个弹层是否超出视口、内部可滚、关闭按钮可达；
 * 3) 2560×1440 超宽屏下主区是否被拉散。
 * 用法：node e2e/probe-extremes.mjs [--forced]
 */
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const DIST = path.join(APP_ROOT, 'dist');
const OUT = path.join(HERE, 'probe-out');
const FORCED = process.argv.includes('--forced');
const TAG = `${FORCED ? 'forced' : 'normal'}${process.env.PROBE_SCHEME === 'dark' ? '-dark' : ''}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pickPort(start) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(start, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
    srv.on('error', () => resolve(pickPort(start + 7)));
  });
}

function findBrowser() {
  for (const c of [
    process.env.E2E_BROWSER,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean)) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function serveDist(port) {
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
  const s = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const f = path.join(DIST, rel);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('nf');
    res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(port, '127.0.0.1', () => r(s)));
}

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.p = new Map();
    ws.addEventListener('message', (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.id && this.p.has(m.id)) { const { res, rej } = this.p.get(m.id); this.p.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
    return new CDP(ws);
  }
  send(method, params = {}, sessionId) {
    const id = (this.id += 1);
    return new Promise((res, rej) => {
      const t = setTimeout(() => { this.p.delete(id); rej(new Error(`timeout ${method}`)); }, 15000);
      this.p.set(id, { res: (v) => { clearTimeout(t); res(v); }, rej: (e) => { clearTimeout(t); rej(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
}

const out = { tag: TAG, forced: FORCED, scenes: {}, shots: [] };

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('no browser');
  const httpPort = await pickPort(4300);
  const cdpPort = await pickPort(9400);
  await serveDist(httpPort);
  const CASES_NOTE = 0;
  const udd = path.join(os.tmpdir(), `renomio-probe-${process.pid}-${TAG}`);
  const log = fs.openSync(path.join(OUT, `browser-${TAG}.log`), 'w');
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--remote-allow-origins=*', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${udd}`, '--window-size=1440,900'];
  args.push('about:blank');
  const child = spawn(browser, args, { stdio: ['ignore', log, log] });

  let cdp;
  try {
    let ver;
    for (let i = 0; i < 100; i += 1) { try { ver = await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json(); break; } catch { await sleep(200); } }
    cdp = await CDP.connect(ver.webSocketDebuggerUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (m, p = {}) => cdp.send(m, p, sessionId);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(HERE, 'mock-backend.js'), 'utf8') });

    const evaluate = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result?.value;
    };
    const waitFor = async (expr, label, t = 12000) => {
      const end = Date.now() + t;
      while (Date.now() < end) { try { if (await evaluate(`Boolean(${expr})`)) return; } catch { /* reload */ } await sleep(100); }
      throw new Error(`wait timeout: ${label}`);
    };
    const click = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ${sel}'); el.click(); return true; })()`);
    const shot = async (name) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(OUT, `${TAG}-${name}.png`), Buffer.from(data, 'base64'));
      out.shots.push(`${TAG}-${name}.png`);
    };
    const viewport = (w, h, s = 1) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: false });

    const PROBE = `(() => {
      const pick = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return {
          bg: cs.backgroundColor, fg: cs.color,
          border: cs.borderTopStyle === 'none' ? 'none' : cs.borderTopWidth + ' ' + cs.borderTopColor,
          outline: cs.outlineStyle === 'none' ? 'none' : cs.outlineWidth + ' ' + cs.outlineStyle + ' ' + cs.outlineColor,
          shadow: cs.boxShadow === 'none' ? 'none' : 'has',
          radius: cs.borderRadius,
          rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        };
      };
      const scrollable = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { oy: cs.overflowY, sh: el.scrollHeight, ch: el.clientHeight, canScroll: el.scrollHeight > el.clientHeight + 1 && cs.overflowY !== 'visible' };
      };
      return {
        forced: matchMedia('(forced-colors: active)').matches,
        contrastMore: matchMedia('(prefers-contrast: more)').matches,
        vw: innerWidth, vh: innerHeight,
        docScrollW: document.documentElement.scrollWidth,
        docScrollH: document.documentElement.scrollHeight,
        el: {
          win: pick('.win'), titlebar: pick('.titlebar'), toolbar: pick('.toolbar'),
          main: pick('.main'), thead: pick('.thead'), row: pick('.trow'),
          rowSelected: pick('.trow.selected'), check: pick('.trow input[type=checkbox]'),
          actionbar: pick('.actionbar'), rules: pick('.panes > .rules'), ruleCard: pick('.rule-card, .rules .card'),
          switchOn: pick('.switch.on'), switchOff: pick('.switch:not(.on)'),
          chip: pick('.chip'), chipWarn: pick('.chip-warn, .chip-accent'),
          modal: pick('.modal, [role=dialog]'), mask: pick('.modal-mask, .drawer-mask'),
          drawer: pick('.drawer'), settingsNav: pick('.settings-nav-item'),
          settingsNavOn: pick('.settings-nav-item.on'), segOn: pick('.seg-ctrl span.on'),
          paletteOn: pick('.palette-card.on'), paletteOff: pick('.palette-card:not(.on)'),
        },
        scroll: { modal: scrollable('.modal, [role=dialog]'), body: scrollable('.modal-body, [role=dialog] .body') },
      };
    })()`;

    const scene = async (name, extra = {}) => {
      await sleep(350);
      const data = await evaluate(PROBE);
      out.scenes[name] = { ...data, ...extra };
      await shot(name);
    };

    // 强制色只能靠 CDP 的 emulatedMedia 触发；`--blink-settings=forcedColors` 在 Edge 上实测无效。
    // features 是整体替换，所以 reduced-motion 必须每次一起带上。
    const media = () => send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-reduced-motion', value: 'no-preference' },
        { name: 'prefers-color-scheme', value: process.env.PROBE_SCHEME === 'dark' ? 'dark' : 'light' },
        ...(FORCED ? [{ name: 'forced-colors', value: 'active' }] : []),
      ],
    });

    await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?lang=zh-CN` });
    await media();
    await waitFor(`document.querySelector('.win')`, '首屏');
    await sleep(800);
    await click('[data-testid="add-files"]');
    await sleep(1200);
    await scene('01-main-1440');

    // 弹层：设置（信息量大、分左右栏）
    await click('[data-testid="titlebar-settings"]');
    await waitFor(`document.querySelector('.drawer.settings-dialog')`, '设置');
    await scene('02-settings-1440');
    await click('[data-testid="settings-close"]');
    await waitFor(`!document.querySelector('.drawer.settings-dialog')`, '设置关');

    // 弹层：信息抽屉
    await click('[data-testid="toolbar-info"]');
    await waitFor(`document.querySelector('.drawer-info')`, '信息抽屉');
    await scene('03-info-1440');
    await evaluate(`document.querySelector('.drawer-mask')?.click()`);
    await waitFor(`!document.querySelector('.drawer-info')`, '信息关');

    // 窄窗最小尺寸下逐个弹层
    await viewport(1100, 640, 1);
    await sleep(500);
    await scene('04-main-1100x640');
    await click('[data-testid="titlebar-settings"]');
    await waitFor(`document.querySelector('.drawer.settings-dialog')`, '设置窄窗');
    await scene('05-settings-1100x640');
    await click('[data-testid="settings-close"]');
    await waitFor(`!document.querySelector('.drawer.settings-dialog')`, '设置窄窗关');
    await click('[data-testid="toolbar-info"]');
    await waitFor(`document.querySelector('.drawer-info')`, '信息窄窗');
    await scene('06-info-1100x640');
    await evaluate(`document.querySelector('.drawer-mask')?.click()`);
    await waitFor(`!document.querySelector('.drawer-info')`, '信息窄窗关');

    // 超宽屏
    await viewport(2560, 1440, 1);
    await sleep(600);
    await scene('07-main-2560');

    // 连续提示条
    await viewport(1440, 900, 1);
    await sleep(300);
    for (let i = 0; i < 3; i += 1) { await click('[data-testid="add-files"]'); await sleep(300); }
    await sleep(500);
    out.toasts = await evaluate(`(() => {
      const host = document.querySelector('.toast-host');
      if (!host) return null;
      const items = [...host.children].map((el) => { const r = el.getBoundingClientRect(); return { cls: el.className, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] }; });
      return { count: items.length, items };
    })()`);
    await shot('08-toasts');
  } finally {
    try { await cdp?.send('Browser.close'); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
  }

  fs.writeFileSync(path.join(OUT, `probe-${TAG}.json`), JSON.stringify(out, null, 2), 'utf8');
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => { console.error('PROBE FAILED:', e.message); process.exit(1); });
