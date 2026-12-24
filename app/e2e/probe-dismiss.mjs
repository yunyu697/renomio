/* 取证探针：浮层的「点外面就收」与告示条与容器的间距（不参与门禁）
 * 判据：
 *   ① 列表头四个浮层（筛选 / 列 / 更多 / 清空确认）打开后，在浮层外点一次鼠标必须收起；
 *   ② 「疑似重复」告示条与主容器的左右内缩必须与同一行的列表头一致（±1px），
 *      与列表头的下间距、与表格的上间距必须同为一档，不允许贴边或贴脸；
 *   ③ 同一读数在三套皮肤 × 宽/窄两档窗口下各取一遍。
 * 全部走 headless Chromium + CDP，**不启动真实窗口、不抢前台**。
 * 用法：node e2e/probe-dismiss.mjs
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
    srv.on('error', () => resolve(pickPort(start + 11)));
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

const METRICS = `(() => {
  const R = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height),
             l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom) };
  };
  const pad = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { pl: parseFloat(cs.paddingLeft), pr: parseFloat(cs.paddingRight), pt: parseFloat(cs.paddingTop), pb: parseFloat(cs.paddingBottom),
             ml: parseFloat(cs.marginLeft), mr: parseFloat(cs.marginRight), mt: parseFloat(cs.marginTop), mb: parseFloat(cs.marginBottom) };
  };
  return { main: R('.main'), head: R('.list-head'), dup: R('[data-testid="dup-panel"]'), table: R('.table'),
           title: R('.list-head h1'), thFirst: R('.thead .th'), cellFirst: R('.trow .th'),
           panes: R('.panes'), dupPad: pad('[data-testid="dup-panel"]'), headPad: pad('.list-head'), mainPad: pad('.main'), tablePad: pad('.table') };
})()`;

const out = { ranAt: new Date().toISOString(), scenes: {}, findings: [], shots: [] };

async function run() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('找不到 Chromium 内核浏览器');
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('dist 不存在，先 npm run build');

  const httpPort = await pickPort(4720);
  const cdpPort = await pickPort(9840);
  const server = await serveDist(httpPort);
  const udd = path.join(os.tmpdir(), `renomio-dis-${process.pid}`);
  const log = fs.openSync(path.join(OUT, 'browser-dismiss.log'), 'w');
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--remote-allow-origins=*', `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${udd}`, '--window-size=1440,900', 'about:blank'], { stdio: ['ignore', log, log] });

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
    const shot = async (name) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(OUT, `dsm-${name}.png`), Buffer.from(data, 'base64'));
      out.shots.push(`dsm-${name}.png`);
    };
    const viewport = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    const clickAt = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(260);
    };
    const centerOf = async (sel) => evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };
    })()`);
    const count = (sel) => evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).length`);

    /** 种子：三张普通文件 + 一对内容相同的文件，供告示条出现 */
    const seed = async () => {
      await evaluate(`(() => {
        const files = window.__E2E__.files;
        const stamp = { size: 4096, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000, content: 'same-content' };
        const a = 'D:\\\\dsm\\\\a\\\\dupA.jpg', b = 'D:\\\\dsm\\\\b\\\\dupB.jpg';
        const plain = ['D:\\\\dsm\\\\普通_001.jpg', 'D:\\\\dsm\\\\普通_002.jpg', 'D:\\\\dsm\\\\普通_003.jpg'];
        files.push({ ...stamp, path: a }, { ...stamp, path: b });
        plain.forEach((p, i) => files.push({ path: p, size: 1024 + i, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 }));
        return true;
      })()`);
      await evaluate(`window.__E2E__.emitDrag('drop', ['D:\\\\dsm\\\\a\\\\dupA.jpg','D:\\\\dsm\\\\b\\\\dupB.jpg','D:\\\\dsm\\\\普通_001.jpg','D:\\\\dsm\\\\普通_002.jpg','D:\\\\dsm\\\\普通_003.jpg'])`);
      await waitFor(`document.querySelectorAll('.trow').length >= 5`, '五行');
      await waitFor(`document.querySelector('[data-testid="dup-panel"]')`, '疑似重复告示条');
      await sleep(400);
    };

    /** 皮肤切换走真实入口（设置 → 界面外观 → 分段单选），不写 localStorage：应用启动即以默认值覆盖存档 */
    const setSkin = async (skin) => {
      const cur = await evaluate(`document.documentElement.getAttribute('data-ui')`);
      if (cur === skin) return;
      await evaluate(`document.querySelector('[data-testid="titlebar-settings"]')?.click()`);
      await waitFor(`document.querySelector('.drawer.settings-dialog')`, '设置抽屉');
      await evaluate(`document.querySelector('[data-testid="settings-nav-appearance"]')?.click()`);
      await sleep(280);
      const clicked = await evaluate(`(() => {
        const el = document.querySelector('[data-testid="settings-main"] [data-radio-key="${skin}"]');
        if (!el) return false;
        el.click();
        return true;
      })()`);
      if (!clicked) throw new Error(`设置里找不到皮肤单选：${skin}`);
      await sleep(420);
      await evaluate(`document.querySelector('[data-testid="settings-close"]')?.click()`);
      await waitFor(`!document.querySelector('.drawer.settings-dialog')`, '设置关闭');
      await sleep(320);
    };

    const boot = async (skin, w, h) => {
      await viewport(w, h);
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: 'light' }] });
      await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?lang=zh-CN&theme=light` });
      await waitFor(`document.querySelector('.win')`, `${skin} 首屏`);
      await sleep(600);
      await setSkin(skin);
      const applied = await evaluate(`document.documentElement.getAttribute('data-ui')`);
      if (applied !== skin) throw new Error(`皮肤未生效：期望 ${skin}，实际 ${applied}`);
      if (!(await count('.trow'))) {
        await evaluate(`document.querySelector('[data-testid="add-files"]')?.click()`);
        await waitFor(`document.querySelector('.trow')`, '文件行');
      }
      await sleep(300);
    };

    const SCENES = [
      { skin: 'hig', w: 1440, h: 900 },
      { skin: 'hig', w: 1100, h: 640 },
      { skin: 'fluent', w: 1440, h: 900 },
      { skin: 'fluent', w: 1100, h: 640 },
      { skin: 'material', w: 1440, h: 900 },
      { skin: 'material', w: 1100, h: 640 },
    ];

    const POPOVERS = [
      { id: 'status-filter', trigger: '[data-testid="status-filter"]', panel: '[data-testid="status-filter-menu"]' },
      { id: 'col-settings', trigger: '[data-testid="col-settings"]', panel: '[data-testid="col-menu"]' },
      { id: 'more-actions', trigger: '[data-testid="more-actions"]', panel: '[data-testid="more-menu"]' },
      { id: 'clear-all', trigger: '[data-testid="clear-all"]', panel: '[data-testid="clear-confirm"]' },
    ];

    for (const scene of SCENES) {
      const key = `${scene.skin}-${scene.w}x${scene.h}`;
      const rec = { skin: scene.skin, w: scene.w, h: scene.h, dismiss: [], metrics: null };
      await boot(scene.skin, scene.w, scene.h);
      await seed();
      rec.metrics = await evaluate(METRICS);

      for (const p of POPOVERS) {
        // ① 外部点击：浮层应自动收起
        await evaluate(`document.querySelector(${JSON.stringify(p.trigger)})?.click()`);
        await sleep(220);
        const opened = await count(p.panel);
        // 在浮层外、且落在表格内的位置点一次（真实鼠标事件，走 pointerdown 链路）
        const target = (await centerOf('.table')) ?? { x: Math.round(scene.w / 2), y: Math.round(scene.h / 2) };
        await clickAt(target.x, target.y);
        const stillOpen = await count(p.panel);
        // 无论是否收起，先把残留的浮层复位，避免污染下一步
        if (stillOpen) {
          await evaluate(`document.querySelector(${JSON.stringify(p.trigger)})?.click()`);
          await sleep(160);
        }
        // ② Esc：收起并把焦点还给触发器（键盘用户不能掉回文档开头）
        await evaluate(`document.querySelector(${JSON.stringify(p.trigger)})?.click()`);
        await sleep(200);
        const reopened = await count(p.panel);
        await evaluate(`document.querySelector(${JSON.stringify(p.trigger)})?.focus()`);
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
        await sleep(200);
        const afterEsc = await count(p.panel);
        const focusBack = await evaluate(`document.activeElement === document.querySelector(${JSON.stringify(p.trigger)})`);
        if (afterEsc) {
          await evaluate(`document.querySelector(${JSON.stringify(p.trigger)})?.click()`);
          await sleep(160);
        }
        rec.dismiss.push({
          id: p.id, opened, stillOpen, dismissed: opened === 1 && stillOpen === 0, clickAt: target,
          reopened, afterEsc, escDismissed: reopened === 1 && afterEsc === 0, focusBack,
        });
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
        await sleep(120);
      }

      await shot(`spacing-${key}`);
      out.scenes[key] = rec;

      const bad = rec.dismiss.filter((d) => !d.dismissed);
      if (bad.length) out.findings.push({ kind: 'dismiss', scene: key, detail: bad.map((b) => `${b.id}: opened=${b.opened} stillOpen=${b.stillOpen}`).join(' / ') });
      const badEsc = rec.dismiss.filter((d) => !d.escDismissed || !d.focusBack);
      if (badEsc.length) out.findings.push({ kind: 'esc', scene: key, detail: badEsc.map((b) => `${b.id}: opened=${b.reopened} afterEsc=${b.afterEsc} focusBack=${b.focusBack}`).join(' / ') });

      const m = rec.metrics;
      if (m && m.dup && m.main && m.head && m.table) {
        const leftInset = m.dup.l - m.main.l;
        const rightInset = m.main.r - m.dup.r;
        const headLeft = m.head.l - m.main.l;
        const gapHead = m.dup.t - m.head.b;
        const gapTable = m.table.t - m.dup.b;
        // 对齐锚点：列表卡内缘（.list-head 左右缘）与标题左缘，告示条盒应落在同一条竖线上
        const padLeft = m.dup.l - m.head.l;
        const padRight = m.head.r - m.dup.r;
        const titleLeft = m.title ? m.title.l : null;
        const refLeft = titleLeft;
        const alignGap = refLeft === null ? null : Math.abs(m.dup.l - refLeft);
        rec.spacing = { leftInset, rightInset, headLeft, gapHead, gapTable, padLeft, padRight, titleLeft, refLeft, alignGap,
                        dupH: m.dup.h, dupPad: m.dupPad, headPad: m.headPad, mainPad: m.mainPad };
        if (alignGap === null || alignGap > 2) {
          out.findings.push({ kind: 'inset', scene: key, detail: `告示条左缘 ${m.dup.l} 与标题左缘 ${refLeft} 错位 ${alignGap}` });
        }
        if (Math.abs(padLeft - padRight) > 1) {
          out.findings.push({ kind: 'inset', scene: key, detail: `告示条在卡片内左右不对称：左 ${padLeft} / 右 ${padRight}` });
        }
        if (gapHead < 8 || gapTable < 8 || Math.abs(gapHead - gapTable) > 4) {
          out.findings.push({ kind: 'rhythm', scene: key, detail: `告示条上下节奏不齐：与列表头 ${gapHead}、与表格 ${gapTable}` });
        }
      }
    }
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    try { cdp?.ws.close(); } catch { /* ignore */ }
    try { fs.closeSync(log); } catch { /* ignore */ }
    await sleep(200);
    try { fs.rmSync(udd, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  fs.writeFileSync(path.join(OUT, 'probe-dismiss.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify({ scenes: Object.keys(out.scenes).length, findings: out.findings.length, shots: out.shots.length }, null, 2));
  for (const f of out.findings) console.log(`- [${f.kind}] ${f.scene}: ${f.detail}`);
  try { server.close(); } catch { /* ignore */ }
  process.exit(0);
}

run().catch((e) => {
  console.error(e?.stack || String(e));
  process.exit(1);
});
