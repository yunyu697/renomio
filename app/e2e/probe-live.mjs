/* 取证探针：进行态 × 多层叠加（不参与门禁）
 * 覆盖：① 列宽拖动进行态（光标、文本是否被选中、是否横溢）；② 列头拖拽换序落点反馈；
 * ③ 规则卡拖拽换序落点反馈；④ 多层叠加（抽屉+设置窗、窄窗规则浮层+设置窗、提示条+菜单+抽屉）。
 * 用法：node e2e/probe-live.mjs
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

const out = { scenes: {}, shots: [] };

/* 列宽拖动进行态 */
const RESIZE_AUDIT = `(() => {
  const cs = (el, p) => el ? getComputedStyle(el).getPropertyValue(p) : null;
  const table = document.querySelector('[data-testid="file-table"]');
  const grip = document.querySelector('[data-testid="col-grip-newName"]');
  const th = document.querySelector('.thead .th[data-col="newName"]');
  const cols = document.querySelector('.table') ? getComputedStyle(document.querySelector('.table')).getPropertyValue('--cols').trim() : null;
  return {
    colsVar: cols,
    thW: th ? Math.round(th.getBoundingClientRect().width) : null,
    gripCursor: cs(grip, 'cursor'),
    bodyCursor: document.body.style.cursor || cs(document.body, 'cursor'),
    bodyUserSelect: cs(document.body, 'user-select'),
    selection: String(window.getSelection() || '').slice(0, 60),
    selLen: String(window.getSelection() || '').length,
    gripBg: cs(grip, 'background-color'),
    tableScroll: table ? { sw: table.scrollWidth, cw: table.clientWidth } : null,
    activeCls: document.querySelectorAll('.resizing, .col-resizing, .dragging-rows').length,
    ths: [...document.querySelectorAll('.thead .th[data-col]')].map((el) => {
      const b = el.getBoundingClientRect();
      return {
        col: el.dataset.col,
        cls: el.className.trim(),
        x: Math.round(b.x), w: Math.round(b.width),
        bg: cs(el, 'background-color'),
        color: cs(el, 'color'),
        scrollW: el.scrollWidth,
      };
    }),
  };
})()`;

/* 列头拖拽换序：落点是否有可见反馈 */
const THDROP_AUDIT = `(() => {
  const bg = (el) => el ? getComputedStyle(el).backgroundColor : null;
  const ths = [...document.querySelectorAll('.thead .th[data-col]')];
  return {
    ths: ths.map((th) => ({
      col: th.dataset.col,
      cls: th.className,
      bg: bg(th),
      draggable: th.getAttribute('draggable'),
    })),
    dropMarked: ths.filter((th) => th.classList.contains('col-drop')).map((th) => th.dataset.col),
  };
})()`;

/* 规则卡拖拽换序：落点是否有可见反馈（标记挂在 .rule-card 上，底色也在卡上） */
const RULEDROP_AUDIT = `(() => {
  const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
  const bg = (el) => el ? getComputedStyle(el).backgroundColor : null;
  return {
    rows: cards.map((c, i) => ({
      i,
      dragOver: c.getAttribute('data-drag-over'),
      dragging: c.getAttribute('data-dragging'),
      opacity: getComputedStyle(c).opacity,
      bg: bg(c),
      border: getComputedStyle(c).borderTopColor,
    })),
    marked: cards.filter((c) => c.getAttribute('data-drag-over') === 'true').length,
  };
})()`;

/* 多层叠加：谁在最上、谁能被点到 */
const LAYER_AUDIT = `(() => {
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }; };
  const zOf = (el) => el ? getComputedStyle(el).zIndex : null;
  const hitAt = (q) => {
    if (!q) return null;
    const el = document.elementFromPoint(Math.round(q.x + q.w / 2), Math.round(q.y + q.h / 2));
    if (!el) return null;
    return {
      cls: String(el.className || '').slice(0, 46),
      inModal: !!el.closest('.settings-mask, [data-testid="settings-dialog"]'),
      inDrawer: !!el.closest('.inspector-drawer'),
      inToast: !!el.closest('.toast-host'),
      inPeek: !!el.closest('[data-testid="rules-peek-panel"]'),
      inInert: !!el.closest('[inert]'),
    };
  };
  const drawer = document.querySelector('.inspector-drawer');
  const modal = document.querySelector('[data-testid="settings-dialog"]');
  const peek = document.querySelector('[data-testid="rules-peek-panel"]');
  const toast = document.querySelector('.toast');
  const menu = document.querySelector('[data-testid="context-menu"]');
  const inertRoots = [...document.querySelectorAll('.win > *')].filter((el) => el.inert).map((el) => el.className || el.tagName);
  return {
    vw: innerWidth, vh: innerHeight,
    drawer: R(drawer), modal: R(modal), peek: R(peek), toast: R(toast), menu: R(menu),
    z: { drawer: zOf(drawer), modal: zOf(modal), peek: zOf(peek), toast: zOf(toast), menu: zOf(menu) },
    hitDrawer: hitAt(R(drawer)),
    hitModal: hitAt(R(modal)),
    hitPeek: hitAt(R(peek)),
    hitMenu: hitAt(R(menu)),
    inertRoots,
    inertCount: document.querySelectorAll('[inert]').length,
  };
})()`;

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('没有可用浏览器');
  const httpPort = await pickPort(4760);
  const cdpPort = await pickPort(9860);
  await serveDist(httpPort);
  const udd = path.join(os.tmpdir(), `renomio-live-${process.pid}`);
  const log = fs.openSync(path.join(OUT, 'browser-live.log'), 'w');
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
      fs.writeFileSync(path.join(OUT, `lv-${name}.png`), Buffer.from(data, 'base64'));
      out.shots.push(`lv-${name}.png`);
    };
    const viewport = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    const mouse = async (type, x, y, button = 'none', buttons = 0) => {
      await send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
    };
    const leftClick = async (x, y) => { await mouse('mousePressed', x, y, 'left', 1); await mouse('mouseReleased', x, y, 'left', 0); await sleep(220); };
    const rightClick = async (x, y) => { await mouse('mousePressed', x, y, 'right', 2); await mouse('mouseReleased', x, y, 'right', 0); await sleep(240); };
    const centerOf = async (sel) => evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
    })()`);

    const boot = async (w, h, theme = 'light') => {
      await viewport(w, h);
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: theme }] });
      await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?lang=zh-CN&theme=${theme}` });
      await waitFor(`document.querySelector('.win')`, '首屏');
      await sleep(500);
      if (!(await evaluate(`Boolean(document.querySelector('.trow'))`))) {
        await evaluate(`document.querySelector('[data-testid="add-files"]')?.click()`);
        await waitFor(`document.querySelector('.trow')`, '文件行');
      }
      await sleep(400);
    };
    const record = (k, v) => { out.scenes[k] = v; };

    /* ---------- S1 列宽拖动进行态 ---------- */
    await boot(1440, 900);
    const grip = await centerOf('[data-testid="col-grip-newName"]');
    record('resize-before', await evaluate(RESIZE_AUDIT));
    if (grip) {
      await mouse('mouseMoved', grip.x, grip.y);
      await sleep(120);
      await mouse('mousePressed', grip.x, grip.y, 'left', 1);
      await sleep(120);
      // 向右拖 150px，中途跨过表格文字区域
      for (const dx of [30, 80, 150]) {
        await mouse('mouseMoved', grip.x + dx, grip.y + 10, 'left', 1);
        await sleep(120);
      }
      const mid = await evaluate(RESIZE_AUDIT);
      record('resize-during', mid);
      // 拖进表格正文上方，检查是否出现文本选中
      await mouse('mouseMoved', grip.x + 60, grip.y + 140, 'left', 1);
      await sleep(200);
      record('resize-over-text', await evaluate(RESIZE_AUDIT));
      await shot('resize-during');
      await mouse('mouseReleased', grip.x + 60, grip.y + 140, 'left', 0);
      await sleep(300);
      record('resize-after', await evaluate(RESIZE_AUDIT));
    }

    /* ---------- S2 列头拖拽换序落点 ---------- */
    record('thdrop-idle', await evaluate(THDROP_AUDIT));
    await evaluate(`(() => {
      const from = document.querySelector('.thead .th[data-col="size"]');
      const to = document.querySelector('.thead .th[data-col="status"]');
      if (!from || !to) return 'missing';
      const dt = new DataTransfer();
      from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      return 'ok';
    })()`);
    await sleep(260);
    record('thdrop-over', await evaluate(THDROP_AUDIT));
    await shot('thdrop-over');
    await evaluate(`(() => {
      const from = document.querySelector('.thead .th[data-col="size"]');
      if (from) from.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }));
    })()`);
    await sleep(200);

    /* ---------- S3 规则卡拖拽换序落点 ---------- */
    await evaluate(`document.querySelector('[data-testid="add-rule"]')?.click()`);
    await waitFor(`document.querySelector('.rule-menu-pop')`, '规则类型菜单');
    await evaluate(`(() => {
      const items = [...document.querySelectorAll('.rule-menu-pop .rule-menu-item, .rule-menu-pop [role="menuitem"], .rule-menu-pop button')];
      items[0]?.click();
    })()`);
    await sleep(400);
    // 再加两条，凑三行才看得出落点
    for (let n = 0; n < 2; n += 1) {
      await evaluate(`document.querySelector('[data-testid="add-rule"]')?.click()`);
      await waitFor(`document.querySelector('.rule-menu-pop')`, '规则类型菜单2');
      await evaluate(`(() => {
        const items = [...document.querySelectorAll('.rule-menu-pop .rule-menu-item, .rule-menu-pop [role="menuitem"], .rule-menu-pop button')];
        items[1]?.click();
      })()`);
      await sleep(320);
    }
    const ruleRows = await evaluate(`document.querySelectorAll('.rule-row').length`);
    record('ruledrag-rows', ruleRows);
    record('ruledrag-idle', await evaluate(RULEDROP_AUDIT));
    if (ruleRows >= 2) {
      await evaluate(`(() => {
        const rows = [...document.querySelectorAll('.rule-row')];
        const handle = rows[0].querySelector('.drag');
        const dt = new DataTransfer();
        handle.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
        rows[2] ? rows[2].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
               : rows[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
        return 'ok';
      })()`);
      await sleep(300);
      record('ruledrag-over', await evaluate(RULEDROP_AUDIT));
      await shot('ruledrag-over');
      await evaluate(`(() => {
        const rows = [...document.querySelectorAll('.rule-row')];
        const handle = rows[0]?.querySelector('.drag');
        handle?.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }));
      })()`);
      await sleep(200);
    }

    /* ---------- S4 抽屉 + 设置窗 ---------- */
    const row1 = await centerOf('.trow');
    if (row1) { await leftClick(row1.x, row1.y); await sleep(300); }
    // 检查器抽屉由 inspector-toggle 打开
    if (!(await evaluate(`Boolean(document.querySelector('[data-testid="inspector"]'))`))) {
      const insp = await centerOf('[data-testid="inspector-toggle"]');
      if (insp) await leftClick(insp.x, insp.y);
      await sleep(500);
    }
    record('layer-drawer-only', await evaluate(LAYER_AUDIT));
    await shot('layer-drawer-only');
    const gear = await centerOf('[data-testid="titlebar-settings"]');
    if (gear) {
      await leftClick(gear.x, gear.y);
      await sleep(500);
      record('layer-drawer-settings', await evaluate(LAYER_AUDIT));
      await shot('layer-drawer-settings');
      // 关设置
      const close = await evaluate(`(() => { const b = document.querySelector('[data-testid="settings-close"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
      if (close) await leftClick(close.x, close.y);
      await sleep(400);
    }

    /* ---------- S5 提示条 + 右键菜单 + 抽屉 ---------- */
    const addBtn = await centerOf('[data-testid="add-files"]');
    if (addBtn) await leftClick(addBtn.x, addBtn.y);
    await sleep(400);
    const blank = await evaluate(`(() => {
      const t = document.querySelector('[data-testid="file-table"]');
      if (!t) return null;
      const b = t.getBoundingClientRect();
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.bottom - 24) };
    })()`);
    if (blank) {
      await evaluate(`(() => {
        const t = document.querySelector('[data-testid="file-table"]');
        t?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${blank.x}, clientY: ${blank.y} }));
      })()`);
      await sleep(320);
      record('layer-toast-menu-drawer', await evaluate(LAYER_AUDIT));
      await shot('layer-toast-menu-drawer');
      await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await sleep(200);
    }

    /* ---------- S6 窄窗：规则浮层 + 设置窗 ---------- */
    await boot(1100, 640);
    const peekHot = await centerOf('[data-testid="rules-edge"]');
    if (peekHot) {
      await mouse('mouseMoved', peekHot.x, peekHot.y);
      await sleep(700);
      record('layer-peek-open', await evaluate(LAYER_AUDIT));
      const g2 = await centerOf('[data-testid="titlebar-settings"]');
      if (g2) {
        await leftClick(g2.x, g2.y);
        await sleep(500);
        record('layer-peek-settings', await evaluate(LAYER_AUDIT));
        await shot('layer-peek-settings');
      }
    }

    /* ---------- S7 暗色：规则卡拖拽落点 ---------- */
    await boot(1440, 900, 'dark');
    record('dark-resize-idle', await evaluate(RESIZE_AUDIT));
    await shot('dark-main');
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    await sleep(300);
  }

  fs.writeFileSync(path.join(OUT, 'probe-live.json'), JSON.stringify(out, null, 2), 'utf8');
  console.log(`场景 ${Object.keys(out.scenes).length} 个，截图 ${out.shots.length} 张`);
  console.log(`→ ${path.join(OUT, 'probe-live.json')}`);
}

main().catch((e) => { console.error('FAIL', e); process.exitCode = 1; });
