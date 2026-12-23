/* 取证探针：拖放族（不参与门禁）
 * 覆盖：① 列头拖拽换序时「源列」有无进行态（1.6.9 只量了落点列）；
 * ② 行拖拽越界到规则栏时插入线是否还在、松手是否仍改顺序；
 * ③ 拖入文件遮罩 × 设置窗（层级、几何重叠、遮罩下按钮是否点得中）；
 * ④ 拖入文件遮罩 × 右键菜单 / 提示条（z 谱系）。
 * 用法：node e2e/probe-drop.mjs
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

/* 列头拖拽：源列与落点列的属性对照 */
const THSRC_AUDIT = `(() => {
  const cs = (el, p) => (el ? getComputedStyle(el).getPropertyValue(p) : null);
  const ths = [...document.querySelectorAll('.thead .th[data-col]')];
  return {
    bodyCursor: cs(document.body, 'cursor'),
    bodyUserSelect: cs(document.body, 'user-select'),
    selLen: String(window.getSelection() || '').length,
    libDraggingMarks: document.querySelectorAll('[data-dragging="true"]').length,
    ths: ths.map((th) => ({
      col: th.dataset.col,
      dragAttr: th.getAttribute('data-dragging'),
      opacity: cs(th, 'opacity'),
      bg: cs(th, 'background-color'),
      colDrop: th.classList.contains('col-drop'),
      cursor: cs(th, 'cursor'),
    })),
    minOpacity: Math.min(...ths.map((th) => Number(cs(th, 'opacity')))),
  };
})()`;

/* 行拖拽：插入线与 ghost 是否越界仍显示 */
const ROWDRAG_AUDIT = `(() => {
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const line = document.querySelector('[data-testid="drop-line"]');
  const ghost = document.querySelector('[data-testid="drag-ghost"]');
  const table = document.querySelector('[data-testid="file-table"]');
  const rules = document.querySelector('.rules');
  const order = [...document.querySelectorAll('.tbody .trow')].map((r) => r.dataset.id);
  return {
    line: R(line),
    lineVisible: !!line && getComputedStyle(line).visibility !== 'hidden' && getComputedStyle(line).display !== 'none',
    lineTop: line ? cs(line, '--drop-top') : null,
    ghost: R(ghost),
    ghostText: ghost ? ghost.textContent.trim().slice(0, 24) : null,
    tbody: R(table),
    rules: R(rules),
    order,
    draggingRows: document.querySelectorAll('.dragging-row').length,
    tableCls: table ? table.className : null,
  };
  function cs(el, p) { return el ? getComputedStyle(el).getPropertyValue(p).trim() : null; }
})()`;

/* 拖入遮罩 × 浮层：层级、几何、命中 */
const DROP_LAYER_AUDIT = `(() => {
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }; };
  const zOf = (el) => (el ? getComputedStyle(el).zIndex : null);
  const overlap = (a, b) => (!a || !b ? 0 : Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y)));
  const overlay = document.querySelector('[data-testid="drop-overlay"]');
  const card = document.querySelector('.drop-card');
  const modal = document.querySelector('[data-testid="settings-dialog"]');
  const mask = document.querySelector('.modal-mask');
  const toast = document.querySelector('.toast');
  const menu = document.querySelector('[data-testid="context-menu"]');
  const o = R(overlay); const c = R(card); const m = R(modal); const t = R(toast); const k = R(menu);
  const hit = (pt) => {
    if (!pt) return null;
    const el = document.elementFromPoint(pt.x + Math.round(pt.w / 2), pt.y + Math.round(pt.h / 2));
    if (!el) return null;
    return {
      cls: String(el.className || '').slice(0, 46),
      inOverlay: !!el.closest('[data-testid="drop-overlay"]'),
      inModal: !!el.closest('[data-testid="settings-dialog"]'),
      inToast: !!el.closest('.toast-host'),
    };
  };
  return {
    vw: innerWidth, vh: innerHeight,
    z: { overlay: zOf(overlay), mask: zOf(mask), modal: zOf(modal), toast: zOf(toast), menu: zOf(menu) },
    overlay: o, card: c, modal: m, toast: t, menu: k,
    overlayPE: overlay ? getComputedStyle(overlay).pointerEvents : null,
    cardBg: card ? getComputedStyle(card).backgroundColor : null,
    cardInViewport: c ? (c.x >= 0 && c.y >= 0 && c.r <= innerWidth && c.b <= innerHeight) : null,
    ovCard: overlap(c, m),
    ovToast: overlap(c, t),
    ovMenu: overlap(c, k),
    hitModal: hit(m),
    hitToast: hit(t),
    hitMenu: hit(k),
  };
})()`;

/* 规则卡拖拽：源卡进行态、越界是否残留落点、自身落点、卡间隙、子元素 dragleave */
const RULEDRAG_AUDIT = `(() => {
  const cs = (el, p) => (el ? getComputedStyle(el).getPropertyValue(p).trim() : null);
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), b: Math.round(b.bottom) }; };
  const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
  const list = document.querySelector('[data-testid="rule-list"]');
  const boxes = cards.map(R);
  return {
    n: cards.length,
    ids: cards.map((c) => c.dataset.ruleId),
    dragCount: cards.filter((c) => c.getAttribute('data-dragging') === 'true').length,
    overCount: cards.filter((c) => c.getAttribute('data-drag-over') === 'true').length,
    overIdx: cards.map((c, i) => (c.getAttribute('data-drag-over') === 'true' ? i : -1)).filter((i) => i >= 0),
    dragIdx: cards.map((c, i) => (c.getAttribute('data-dragging') === 'true' ? i : -1)).filter((i) => i >= 0),
    cards: cards.map((c, i) => ({
      i,
      ruleId: c.dataset.ruleId,
      type: c.dataset.ruleType,
      dragging: c.getAttribute('data-dragging'),
      dragOver: c.getAttribute('data-drag-over'),
      opacity: cs(c, 'opacity'),
      bg: cs(c, 'background-color'),
      border: cs(c, 'box-shadow'),
      box: boxes[i],
    })),
    listBox: R(list),
    // 相邻卡之间的垂直缝隙（正数=有 gap，负=重叠）
    gaps: boxes.slice(1).map((b, i) => (boxes[i] ? b.y - boxes[i].b : null)),
    bodyCursor: cs(document.body, 'cursor'),
    bodyUserSelect: cs(document.body, 'user-select'),
    selLen: String(window.getSelection() || '').length,
  };
})()`;

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('没有可用浏览器');
  const httpPort = await pickPort(4780);
  const cdpPort = await pickPort(9880);
  await serveDist(httpPort);
  const udd = path.join(os.tmpdir(), `renomio-drop-${process.pid}`);
  const log = fs.openSync(path.join(OUT, 'browser-drop.log'), 'w');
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
      fs.writeFileSync(path.join(OUT, `dd-${name}.png`), Buffer.from(data, 'base64'));
      out.shots.push(`dd-${name}.png`);
    };
    const viewport = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    const mouse = async (type, x, y, button = 'none', buttons = 0) => {
      await send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
    };
    const leftClick = async (x, y) => { await mouse('mousePressed', x, y, 'left', 1); await mouse('mouseReleased', x, y, 'left', 0); await sleep(220); };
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

    /* ---------- S1 列头拖拽：源列有无进行态 ---------- */
    await boot(1440, 900);
    record('thsrc-idle', await evaluate(THSRC_AUDIT));
    await evaluate(`(() => {
      const from = document.querySelector('.thead .th[data-col="size"]');
      const to = document.querySelector('.thead .th[data-col="status"]');
      if (!from || !to) return 'missing';
      const dt = new DataTransfer();
      from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      return 'ok';
    })()`);
    await sleep(300);
    record('thsrc-dragging', await evaluate(THSRC_AUDIT));
    await shot('thsrc-dragging');
    await evaluate(`(() => {
      const from = document.querySelector('.thead .th[data-col="size"]');
      from?.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }));
    })()`);
    await sleep(220);
    record('thsrc-after', await evaluate(THSRC_AUDIT));

    /* ---------- S2 行拖拽越界到规则栏 ---------- */
    record('rowdrag-idle', await evaluate(ROWDRAG_AUDIT));
    const firstRow = await centerOf('.tbody .trow');
    const rulesBox = await evaluate(`(() => { const r = document.querySelector('.rules')?.getBoundingClientRect(); return r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null; })()`);
    if (firstRow && rulesBox) {
      await mouse('mouseMoved', firstRow.x, firstRow.y);
      await mouse('mousePressed', firstRow.x, firstRow.y, 'left', 1);
      await sleep(100);
      // 先竖直移动过阈值（行间），再横移到规则栏里
      await mouse('mouseMoved', firstRow.x, firstRow.y + 40, 'left', 1);
      await sleep(140);
      record('rowdrag-in-table', await evaluate(ROWDRAG_AUDIT));
      const targetX = rulesBox.x + Math.round(rulesBox.w / 2);
      const targetY = rulesBox.y + Math.round(rulesBox.h / 2);
      await mouse('mouseMoved', firstRow.x + 120, firstRow.y + 60, 'left', 1);
      await sleep(120);
      await mouse('mouseMoved', targetX, targetY, 'left', 1);
      await sleep(220);
      record('rowdrag-over-rules', await evaluate(ROWDRAG_AUDIT));
      await shot('rowdrag-over-rules');
      await mouse('mouseReleased', targetX, targetY, 'left', 0);
      await sleep(400);
      record('rowdrag-after', await evaluate(ROWDRAG_AUDIT));
    }

    /* ---------- S3 拖入遮罩 × 设置窗 ---------- */
    const gear = await centerOf('[data-testid="titlebar-settings"]');
    if (gear) {
      await leftClick(gear.x, gear.y);
      await sleep(500);
    }
    record('drop-layer-modal-only', await evaluate(DROP_LAYER_AUDIT));
    const emitDrag = async (phase) => evaluate(`window.__E2E__.emitDrag(${JSON.stringify(phase)}, ['D:\\\\e2e\\\\拖入 A.txt'])`);
    await emitDrag('enter');
    await waitFor(`document.querySelector('[data-testid="drop-overlay"]')`, '拖入遮罩');
    await sleep(260);
    record('drop-layer-modal-overlay', await evaluate(DROP_LAYER_AUDIT));
    await shot('drop-layer-modal-overlay');
    await emitDrag('leave');
    await sleep(300);

    /* ---------- S4 遮罩 × 右键菜单 / 提示条 ---------- */
    const closeBtn = await centerOf('[data-testid="settings-close"]');
    if (closeBtn) { await leftClick(closeBtn.x, closeBtn.y); await sleep(400); }
    const addBtn = await centerOf('[data-testid="add-files"]');
    if (addBtn) await leftClick(addBtn.x, addBtn.y);
    await sleep(400);
    const blankPt = await evaluate(`(() => {
      const t = document.querySelector('[data-testid="file-table"]');
      if (!t) return null;
      const b = t.getBoundingClientRect();
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.bottom - 24) };
    })()`);
    if (blankPt) {
      await evaluate(`(() => {
        const t = document.querySelector('[data-testid="file-table"]');
        t?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${blankPt.x}, clientY: ${blankPt.y} }));
      })()`);
      await sleep(320);
      record('drop-layer-menu-toast', await evaluate(DROP_LAYER_AUDIT));
      await emitDrag('enter');
      await waitFor(`document.querySelector('[data-testid="drop-overlay"]')`, '拖入遮罩2');
      await sleep(260);
      record('drop-layer-menu-toast-overlay', await evaluate(DROP_LAYER_AUDIT));
      await shot('drop-layer-menu-toast-overlay');
      await emitDrag('leave');
      await sleep(200);
      await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await sleep(200);
    }

    /* ---------- S5 窄窗 1100 + 暗色：遮罩是否收在视口内 ---------- */
    await boot(1100, 640, 'dark');
    await emitDrag('enter');
    await waitFor(`document.querySelector('[data-testid="drop-overlay"]')`, '窄窗暗色遮罩');
    await sleep(260);
    record('drop-layer-narrow-dark', await evaluate(DROP_LAYER_AUDIT));
    await shot('drop-layer-narrow-dark');
    await emitDrag('leave');
    await sleep(200);

    /* ---------- S6 规则卡拖拽：源卡、越界、自身落点、卡间隙、子元素 dragleave ---------- */
    await boot(1440, 900);
    // 与 E2E 的 pinRules 同路径：先落一次普通坐标，再贴右缘触发浮层，点固定转常驻分栏
    if (!(await evaluate(`!!document.querySelector('.panes > .rules')`))) {
      const vw = await evaluate('innerWidth');
      await mouse('mouseMoved', 700, 400);
      await sleep(140);
      await mouse('mouseMoved', vw - 4, 320);
      await sleep(260);
      await mouse('mouseMoved', vw - 6, 322);
      await waitFor(`document.querySelector('[data-testid="rules-peek-panel"]')`, '右缘浮层展开', 6000);
      await evaluate(`document.querySelector('[data-testid="pin-rules"]')?.click()`);
      await waitFor(`document.querySelector('.panes > .rules')`, '规则链转常驻分栏', 6000);
      await evaluate(`window.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: 320, bubbles: true }))`);
      await sleep(200);
    }
    for (let i = 0; i < 3; i += 1) {
      await evaluate(`document.querySelector('[data-testid="add-rule"]')?.click()`);
      await waitFor(`document.querySelector('[data-testid="rule-type-replace"]')`, `规则菜单 ${i + 1}`);
      await evaluate(`document.querySelector('[data-testid="rule-type-replace"]')?.click()`);
      await sleep(240);
    }
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 3`, '三条规则卡');
    record('rule-drag-idle', await evaluate(RULEDRAG_AUDIT));

    // 起手：源卡进行态
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      window.__rdt = new DataTransfer();
      cards[0].querySelector('.drag')?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: window.__rdt }));
      return cards.length;
    })()`);
    await sleep(180);
    record('rule-drag-src', await evaluate(RULEDRAG_AUDIT));

    // 落点在第 2 张卡
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      cards[1]?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__rdt }));
    })()`);
    await sleep(180);
    record('rule-drag-over-2', await evaluate(RULEDRAG_AUDIT));
    await shot('rule-drag-over-2');

    // 指针进入落点卡内部子元素：真实浏览器会在卡上派发 dragleave（relatedTarget=子元素）
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      const inner = cards[1]?.querySelector('.rule-name');
      cards[1]?.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, relatedTarget: inner, dataTransfer: window.__rdt }));
    })()`);
    await sleep(180);
    record('rule-drag-leave-inner', await evaluate(RULEDRAG_AUDIT));

    // 拖到自己卡上
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      cards[0]?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__rdt }));
    })()`);
    await sleep(180);
    record('rule-drag-self', await evaluate(RULEDRAG_AUDIT));

    // 拖到两卡之间的缝隙（target 是 .rule-list，不是任何卡）
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      const a = cards[0]?.getBoundingClientRect();
      const b = cards[1]?.getBoundingClientRect();
      const gapY = a && b ? Math.round((a.bottom + b.top) / 2) : 0;
      const list = document.querySelector('[data-testid="rule-list"]');
      cards[0]?.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, dataTransfer: window.__rdt }));
      list?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientY: gapY, dataTransfer: window.__rdt }));
      window.__gapY = gapY;
    })()`);
    await sleep(180);
    const gapAudit = await evaluate(RULEDRAG_AUDIT);
    gapAudit.gapY = await evaluate('window.__gapY');
    record('rule-drag-gap', gapAudit);

    // 拖出面板：到表格中心，再在表格上松手（非合法 drop 目标 → 只发 dragend）
    const rowPt = await centerOf('.tbody .trow');
    if (rowPt) {
      await evaluate(`(() => {
        const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
        const list = document.querySelector('[data-testid="rule-list"]');
        const table = document.querySelector('[data-testid="file-table"]');
        // 真实序列：指针离开卡（dragleave，relatedTarget 在卡外）→ 离开列表（dragleave，relatedTarget 在列表外）
        cards.forEach((c) => c.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, relatedTarget: table, dataTransfer: window.__rdt })));
        list?.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, relatedTarget: table, dataTransfer: window.__rdt }));
        table?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: ${rowPt.x}, clientY: ${rowPt.y}, dataTransfer: window.__rdt }));
      })()`);
      await sleep(220);
      record('rule-drag-outside-table', await evaluate(RULEDRAG_AUDIT));
      await shot('rule-drag-outside-table');
      await evaluate(`(() => {
        const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
        cards[0]?.querySelector('.drag')?.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: window.__rdt }));
        delete window.__rdt;
        delete window.__gapY;
      })()`);
      await sleep(260);
      record('rule-drag-after', await evaluate(RULEDRAG_AUDIT));
    }
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    await sleep(300);
  }

  fs.writeFileSync(path.join(OUT, 'probe-drop.json'), JSON.stringify(out, null, 2), 'utf8');
  console.log(`场景 ${Object.keys(out.scenes).length} 个，截图 ${out.shots.length} 张`);
  console.log(`→ ${path.join(OUT, 'probe-drop.json')}`);
}

main().catch((e) => { console.error('FAIL', e); process.exitCode = 1; });
