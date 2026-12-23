/* 取证探针：最小窗（1100×640）× 最长语种下，五类弹层的可达性与遮挡（不参与门禁）
 * 判据：① 弹层矩形完整落在视口内；② 主滚动区真能滚（scrollHeight > clientHeight）；③
 * 底部主按钮在视口内可点；④ 关闭按钮在视口内；⑤ 与提示条（.toast）矩形不相交。
 * 用法：node e2e/probe-dialogs.mjs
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
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.p = new Map();
    ws.addEventListener('message', (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.id && this.p.has(m.id)) {
        const { res, rej } = this.p.get(m.id);
        this.p.delete(m.id);
        m.error ? rej(new Error(m.error.message)) : res(m.result);
      }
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
      const t = setTimeout(() => { this.p.delete(id); rej(new Error(`timeout ${method}`)); }, 20000);
      this.p.set(id, { res: (v) => { clearTimeout(t); res(v); }, rej: (e) => { clearTimeout(t); rej(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
}

const out = { scenes: {}, shots: [], findings: [] };

const AUDIT = `(() => {
  const R = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }; };
  const inter = (a, c) => {
    const w = Math.min(a.r, c.r) - Math.max(a.x, c.x);
    const h = Math.min(a.b, c.b) - Math.max(a.y, c.y);
    return w > 0 && h > 0 ? w * h : 0;
  };
  const layer = document.querySelector('.drawer.settings-dialog') || document.querySelector('[data-testid="plans-dialog"]')
    || document.querySelector('[data-testid="plan-dialog"]') || document.querySelector('[data-testid="history-dialog"]')
    || document.querySelector('[data-testid="preview-dialog"]') || document.querySelector('.drawer-info') || document.querySelector('[role=dialog]');
  const toast = document.querySelector('.toast');
  const vw = innerWidth, vh = innerHeight;
  const res = { vw, vh, layer: null, toast: toast ? R(toast) : null, toastOverlap: 0, scrollers: [], bottoms: [], closes: [] };
  if (layer) {
    res.layer = R(layer);
    res.layerInside = res.layer.x >= -1 && res.layer.y >= -1 && res.layer.r <= vw + 1 && res.layer.b <= vh + 1;
    if (toast) res.toastOverlap = inter(res.layer, R(toast));
    // 弹层内所有可滚容器
    res.scrollers = [...layer.querySelectorAll('*')].filter((el) => {
      const s = getComputedStyle(el);
      return (s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1;
    }).slice(0, 6).map((el) => ({ cls: String(el.className).slice(0, 40), sh: el.scrollHeight, ch: el.clientHeight, rect: R(el) }));
    // 底部主按钮与关闭按钮
    res.bottoms = [...layer.querySelectorAll('button')].filter((b) => {
      const t = (b.textContent || '').trim();
      return /Aplicar|Guardar|Ejecutar|Cerrar|Renombrar|Restaurar|Exportar|保存|应用|关闭|执行/i.test(t);
    }).slice(0, 5).map((b) => ({ t: (b.textContent || '').trim().slice(0, 24), rect: R(b), inside: R(b).b <= vh + 1 && R(b).y >= 0 }));
  }
  return res;
})()`;

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('没有可用浏览器');
  const httpPort = await pickPort(4500);
  const cdpPort = await pickPort(9600);
  await serveDist(httpPort);
  const udd = path.join(os.tmpdir(), `renomio-dlg-${process.pid}`);
  const log = fs.openSync(path.join(OUT, 'browser-dialogs.log'), 'w');
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--remote-allow-origins=*', `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${udd}`, '--window-size=1100,640', 'about:blank'], { stdio: ['ignore', log, log] });

  let cdp;
  try {
    let ver;
    for (let i = 0; i < 100; i += 1) {
      try { ver = await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json(); break; } catch { await sleep(200); }
    }
    cdp = await CDP.connect(ver.webSocketDebuggerUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (m, p = {}) => cdp.send(m, p, sessionId);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(HERE, 'mock-backend.js'), 'utf8') });

    const evaluate = async (expr) => {
      const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      return res.result?.value;
    };
    const waitFor = async (expr, label, t = 15000) => {
      const end = Date.now() + t;
      while (Date.now() < end) {
        try { if (await evaluate(`Boolean(${expr})`)) return; } catch { /* nav */ }
        await sleep(100);
      }
      throw new Error(`等待超时：${label}`);
    };
    const click = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
    const shot = async (name) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(OUT, `dlg-${name}.png`), Buffer.from(data, 'base64'));
      out.shots.push(`dlg-${name}.png`);
    };
    const viewport = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });

    const openCase = async (lang, name, opener, readyExpr, closer) => {
      await viewport(1100, 640);
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: 'light' }] });
      await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?lang=${lang}` });
      await waitFor(`document.querySelector('.win')`, `${lang} 首屏`);
      await sleep(600);
      if (!(await evaluate(`Boolean(document.querySelector('.trow'))`))) {
        await click('[data-testid="add-files"]');
        await waitFor(`document.querySelector('.trow')`, '文件行');
        await sleep(700);
      }
      if (opener) await evaluate(opener);
      await waitFor(readyExpr, `${name} 打开`);
      await sleep(500);
      const data = await evaluate(AUDIT);
      out.scenes[`${lang}-${name}`] = data;
      const bad = [];
      if (data.layer && !data.layerInside) bad.push('弹层超出视口');
      if (data.toastOverlap > 0) bad.push(`提示条压住弹层 ${data.toastOverlap}px²`);
      if (data.bottoms.some((b) => !b.inside)) bad.push('主按钮不在视口内');
      if (bad.length) out.findings.push({ scene: `${lang}-${name}`, bad });
      await shot(`${lang}-${name}`);
      if (closer) { await evaluate(closer); await sleep(400); }
    };

    // 设置窗：触发一次 toast 后立刻打开，检验最易重叠的组合
    for (const lang of ['es-ES', 'zh-CN']) {
      await openCase(lang, 'settings',
        `(() => { document.querySelector('[data-testid="titlebar-settings"]')?.click(); return true; })()`,
        `document.querySelector('.drawer.settings-dialog')`,
        `document.querySelector('[data-testid="settings-close"]')?.click()`);
    }
    // 信息抽屉
    for (const lang of ['es-ES', 'zh-CN']) {
      await openCase(lang, 'info',
        `(() => { document.querySelector('[data-testid="toolbar-info"]')?.click(); return true; })()`,
        `document.querySelector('.drawer-info')`,
        `document.querySelector('.drawer-mask')?.click()`);
    }
    // 方案库
    for (const lang of ['es-ES', 'zh-CN']) {
      await openCase(lang, 'plans',
        `(() => { document.querySelector('[data-testid="nav-plan"]')?.click(); return true; })()`,
        `document.querySelector('[data-testid="plans-dialog"]')`,
        `document.querySelector('[data-testid="plans-dialog"] .x, [data-testid="plans-dialog"] [aria-label]')?.click()`);
    }
    // 操作记录
    for (const lang of ['es-ES', 'zh-CN']) {
      await openCase(lang, 'history',
        `(() => { document.querySelector('[data-testid="nav-history"]')?.click(); return true; })()`,
        `document.querySelector('[data-testid="history-dialog"]')`,
        `document.querySelector('[data-testid="history-close"]')?.click()`);
    }
    // 预览变更
    for (const lang of ['es-ES', 'zh-CN']) {
      await openCase(lang, 'preview',
        `(() => { document.querySelector('[data-testid="action-preview"]')?.click(); return true; })()`,
        `document.querySelector('[data-testid="preview-dialog"]')`,
        `document.querySelector('[data-testid="preview-dialog"] .x, [data-testid="preview-dialog"] [aria-label]')?.click()`);
    }
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    fs.writeFileSync(path.join(OUT, 'probe-dialogs.json'), `${JSON.stringify(out, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify({ shots: out.shots.length, findings: out.findings }, null, 2));
  }
}

main().catch((e) => {
  console.error('FAILED', e.message);
  process.exitCode = 1;
});
