/* 取证探针：键盘换序族（不参与门禁）
 * 覆盖：① 规则卡 Alt+↑/↓ 换序后的顺序与焦点落点、位置语义（aria-posinset/setsize）、
 *       ② 换序有没有播报（aria-live 区域与文本）、
 *       ③ 边界（第一张 Alt+↑ / 最后一张 Alt+↓）有没有反馈（toast / 播报 / 属性变化）、
 *       ④ Alt+↑/↓ 在界面上可不可发现（卡片 title、键位窗条目），
 *       ⑤ 文件行（列表）有没有键盘换序入口。
 * 用法：node e2e/probe-key.mjs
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

/* 规则卡键盘换序：顺序、焦点、位置语义、播报、边界反馈、可发现性 */
const KEYORDER_AUDIT = `(() => {
  const cs = (el, p) => (el ? getComputedStyle(el).getPropertyValue(p).trim() : null);
  const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
  const ids = cards.map((c) => c.dataset.ruleId);
  const act = document.activeElement;
  const actCard = act && act.closest ? act.closest('[data-testid="rule-card"]') : null;
  const liveEls = [...document.querySelectorAll('[aria-live], [role="status"], [role="alert"]')];
  const toasts = [...document.querySelectorAll('.toast')].map((t) => t.textContent.trim()).filter(Boolean);
  return {
    n: cards.length,
    ids,
    // 焦点落在第几张卡上（-1 = 不在任何卡上）
    focusIdx: actCard ? ids.indexOf(actCard.dataset.ruleId) : -1,
    focusRuleId: actCard ? actCard.dataset.ruleId : null,
    focusTag: act ? (act.tagName + '.' + String(act.className || '').split(' ')[0]) : null,
    // 位置语义：读屏靠这两个属性知道「第几项 / 共几项」
    pos: cards.map((c, i) => ({
      i,
      posinset: c.getAttribute('aria-posinset'),
      setsize: c.getAttribute('aria-setsize'),
      pressed: c.getAttribute('aria-pressed'),
      expanded: c.getAttribute('aria-expanded'),
      label: c.getAttribute('aria-label'),
    })),
    // 播报区
    live: liveEls.map((el) => ({
      tag: el.tagName,
      role: el.getAttribute('role'),
      live: el.getAttribute('aria-live'),
      text: (el.textContent || '').trim().slice(0, 60),
      attrs: el.hasAttribute('aria-atomic') ? el.getAttribute('aria-atomic') : null,
    })),
    toasts,
    // 可发现性：卡片/手柄上有没有把 Alt+↑/↓ 说出来
    hints: cards.map((c, i) => ({
      i,
      title: c.getAttribute('title'),
      dragTitle: c.querySelector('.drag') ? c.querySelector('.drag').getAttribute('title') : null,
      text: (c.textContent || '').trim().slice(0, 40),
    })),
    bodyCursor: cs(document.body, 'cursor'),
  };
})()`;

/* 文件行键盘：有没有换序入口、焦点行、行上的语义与提示 */
const ROWKEY_AUDIT = `(() => {
  const rows = [...document.querySelectorAll('.tbody .trow')];
  const ids = rows.map((r) => r.dataset.id);
  const act = document.activeElement;
  const actRow = act && act.closest ? act.closest('.trow') : null;
  return {
    n: rows.length,
    ids,
    focusIdx: actRow ? ids.indexOf(actRow.dataset.id) : -1,
    focusTag: act ? act.tagName + '.' + String(act.className || '').split(' ')[0] : null,
    tabIndex: rows.map((r) => r.getAttribute('tabindex')),
    titles: rows.map((r) => r.getAttribute('title')),
    aria: rows.slice(0, 3).map((r) => ({
      posinset: r.getAttribute('aria-posinset'),
      setsize: r.getAttribute('aria-setsize'),
      selected: r.getAttribute('aria-selected'),
      role: r.getAttribute('role'),
    })),
    live: [...document.querySelectorAll('[aria-live], [role="status"]')].map((el) => (el.textContent || '').trim().slice(0, 60)),
    toasts: [...document.querySelectorAll('.toast')].map((t) => t.textContent.trim()).filter(Boolean),
  };
})()`;

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('没有可用浏览器');
  const httpPort = await pickPort(4790);
  const cdpPort = await pickPort(9890);
  await serveDist(httpPort);
  const udd = path.join(os.tmpdir(), `renomio-key-${process.pid}`);
  const log = fs.openSync(path.join(OUT, 'browser-key.log'), 'w');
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

    /* 真键盘事件走 CDP（合成 KeyboardEvent 不会经过浏览器默认行为，也会漏掉 e.keyCode 等分支） */
    const key = async (k, mods = 0) => {
      const base = { key: k, code: k === 'ArrowDown' ? 'ArrowDown' : k === 'ArrowUp' ? 'ArrowUp' : k, windowsVirtualKeyCode: k === 'ArrowDown' ? 40 : k === 'ArrowUp' ? 38 : null, nativeVirtualKeyCode: k === 'ArrowDown' ? 40 : k === 'ArrowUp' ? 38 : null, modifiers: mods };
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      await sleep(180);
    };
    const ALT = 1;

    /* ---------- S1 规则卡键盘换序 ---------- */
    await boot(1440, 900);
    // 规则链转常驻分栏（同 E2E pinRules 路径）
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

    // 给按钮各不相同的类型，便于看顺序
    await evaluate(`(() => { document.querySelectorAll('[data-testid="rule-card"]')[1]?.click(); return true; })()`);
    await sleep(350);
    record('kbd-idle', await evaluate(KEYORDER_AUDIT));

    // 焦点第 1 张 → Alt+↓
    await evaluate(`(() => { const c = document.querySelectorAll('[data-testid="rule-card"]')[0]; c.focus(); return document.activeElement === c; })()`);
    await sleep(120);
    await key('ArrowDown', ALT);
    record('kbd-alt-down', await evaluate(KEYORDER_AUDIT));
    await shot('kbd-alt-down');

    // 焦点回到第 1 张 → Alt+↑（边界：已经是第一张）
    await evaluate(`(() => { const c = document.querySelectorAll('[data-testid="rule-card"]')[0]; c.focus(); return true; })()`);
    await sleep(120);
    const beforeBoundFirst = await evaluate(KEYORDER_AUDIT);
    await key('ArrowUp', ALT);
    const afterBoundFirst = await evaluate(KEYORDER_AUDIT);
    record('kbd-bound-first', { before: { ids: beforeBoundFirst.ids, focusIdx: beforeBoundFirst.focusIdx }, after: { ids: afterBoundFirst.ids, focusIdx: afterBoundFirst.focusIdx, toasts: afterBoundFirst.toasts, live: afterBoundFirst.live } });
    await shot('kbd-bound-first');

    // 焦点到最后一张 → Alt+↓（边界：已是最后一张）
    await evaluate(`(() => { const cs = document.querySelectorAll('[data-testid="rule-card"]'); cs[cs.length - 1].focus(); return true; })()`);
    await sleep(120);
    const beforeBoundLast = await evaluate(KEYORDER_AUDIT);
    await key('ArrowDown', ALT);
    const afterBoundLast = await evaluate(KEYORDER_AUDIT);
    record('kbd-bound-last', { before: { ids: beforeBoundLast.ids, focusIdx: beforeBoundLast.focusIdx }, after: { ids: afterBoundLast.ids, focusIdx: afterBoundLast.focusIdx, toasts: afterBoundLast.toasts, live: afterBoundLast.live } });

    // 键盘换序后焦点是否跟着走（再 Alt+↓ 一次，看是否连续下移）
    await evaluate(`(() => { const cs = document.querySelectorAll('[data-testid="rule-card"]'); cs[0].focus(); return true; })()`);
    await sleep(120);
    await key('ArrowDown', ALT);
    const hop1 = await evaluate(KEYORDER_AUDIT);
    await key('ArrowDown', ALT);
    const hop2 = await evaluate(KEYORDER_AUDIT);
    record('kbd-hop-twice', { hop1: { ids: hop1.ids, focusIdx: hop1.focusIdx }, hop2: { ids: hop2.ids, focusIdx: hop2.focusIdx } });
    await shot('kbd-hop-twice');

    /* ---------- S2 文件行键盘 ---------- */
    await boot(1440, 900);
    const rowPt = await centerOf('.tbody .trow');
    if (rowPt) {
      await mouse('mousePressed', rowPt.x, rowPt.y, 'left', 1);
      await mouse('mouseReleased', rowPt.x, rowPt.y, 'left', 0);
      await sleep(260);
    }
    await evaluate(`(() => { const r = document.querySelector('.tbody .trow'); r?.focus(); return document.activeElement === r; })()`);
    await sleep(140);
    record('row-kbd-idle', await evaluate(ROWKEY_AUDIT));
    await key('ArrowDown', ALT);
    record('row-kbd-alt-down', await evaluate(ROWKEY_AUDIT));
    await shot('row-kbd-alt-down');

    /* ---------- S3 快捷键页签：有没有把列表内快捷键写出来 ---------- */
    // 1.7.2 修正：快捷键不是独立弹窗，是信息抽屉里的一个页签（1.4.8 起），
    // 旧选择器按「按钮文本含快捷键」找入口，命中的是别的位置，读数恒 null。
    await evaluate(`document.querySelector('[data-testid="toolbar-info"]')?.click()`);
    await waitFor(`document.querySelector('.drawer-info')`, '信息抽屉');
    await evaluate(`document.querySelector('[data-testid="info-tab-shortcuts"]')?.click()`);
    await waitFor(`document.querySelector('[data-testid="shortcuts-pane"]')`, '快捷键页签');
    await sleep(300);
    const shortcutText = await evaluate(`(() => {
      const p = document.querySelector('[data-testid="shortcuts-pane"]');
      const txt = (p.textContent || '').replace(/\\s+/g, ' ').trim();
      return {
        found: true,
        len: txt.length,
        text: txt.slice(0, 600),
        hasAltArrow: /Alt\\s*[+＋]\\s*(↑|↓|Up|Down)/i.test(txt),
        hasSpace: /Space|空格/i.test(txt),
        hasF2: /F2/i.test(txt),
        hasDelete: /Delete|删除/i.test(txt),
        rows: [...p.querySelectorAll('.shortcut-row')].map((r) => r.getAttribute('data-testid')),
        sections: [...p.querySelectorAll('[data-testid^="shortcut-section"]')].map((s) => s.getAttribute('data-testid')),
      };
    })()`);
    await shot('kbd-shortcuts-pane');
    record('shortcut-dialog', { opened: 'toolbar-info → info-tab-shortcuts', ...shortcutText });
    await evaluate(`document.querySelector('.drawer-mask')?.click()`);
    await sleep(300);

    /* ---------- S4 列表提示与表格位置语义 ---------- */
    const TABLE_AUDIT = `(() => {
      const table = document.querySelector('[role="table"]');
      const rows = [...document.querySelectorAll('.tbody .trow')];
      const handle = document.querySelector('.drag-handle');
      const ths = [...document.querySelectorAll('.thead .th')];
      const trow = document.querySelector('.tbody .trow');
      const cs = trow ? [...trow.querySelectorAll('.cell')] : [];
      const sorts = {};
      ths.forEach((th) => { const k = th.getAttribute('data-col'); if (k) sorts[k] = th.getAttribute('aria-sort'); });
      return {
        tableRole: table ? table.getAttribute('role') : null,
        rowcount: table ? table.getAttribute('aria-rowcount') : null,
        colcount: table ? table.getAttribute('aria-colcount') : null,
        rowIndexes: rows.map((r) => r.getAttribute('aria-rowindex')),
        posinset: rows.map((r) => r.getAttribute('aria-posinset')),
        setsize: rows.map((r) => r.getAttribute('aria-setsize')),
        thRoles: ths.map((e) => e.getAttribute('role')),
        thIdx: ths.map((e) => e.getAttribute('aria-colindex')),
        cellRoles: cs.map((e) => e.getAttribute('role')),
        cellIdx: cs.map((e) => e.getAttribute('aria-colindex')),
        sorts,
        handleTitle: handle ? handle.getAttribute('title') : null,
        cardLabels: [...document.querySelectorAll('[data-testid="rule-card"]')].map((c) => c.getAttribute('aria-label')),
      };
    })()`;
    record('table-audit', await evaluate(TABLE_AUDIT));

    record('key-hints', { note: '卡片 title / 手柄 title 是否提到 Alt+↑/↓', fromIdle: out.scenes['kbd-idle'] ? out.scenes['kbd-idle'].hints : null });
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    await sleep(300);
  }

  fs.writeFileSync(path.join(OUT, 'probe-key.json'), JSON.stringify(out, null, 2), 'utf8');
  console.log(`场景 ${Object.keys(out.scenes).length} 个，截图 ${out.shots.length} 张`);
  console.log(`→ ${path.join(OUT, 'probe-key.json')}`);
}

main().catch((e) => { console.error('FAIL', e); process.exitCode = 1; });
