/* 取证探针：浮层与菜单的边界（不参与门禁）
 * 判据：① 右键菜单/子菜单矩形完整落在视口内；② 贴边时真翻转而不是被裁；
 * ③ 检查器抽屉展开后列表仍留出至少两行可视高、抽屉不与底栏相交；
 * ④ 窄窗规则链浮层在视口内、内部可滚；⑤ 暗色主题取实拍图供目视。
 * 用法：node e2e/probe-overlay.mjs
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

/* 菜单采样：主菜单 + 子菜单的矩形、越界、翻转、文本裁切 */
const MENU_AUDIT = `(() => {
  const R = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }; };
  const vw = innerWidth, vh = innerHeight;
  const inside = (q) => q.x >= -1 && q.y >= -1 && q.r <= vw + 1 && q.b <= vh + 1;
  const menu = document.querySelector('[data-testid="context-menu"]');
  if (!menu) return { vw, vh, menu: null };
  const sub = menu.querySelector('.ctx-sub');
  const labels = [...menu.querySelectorAll('.ctx-item .ctx-label')].map((el) => ({
    t: el.textContent.slice(0, 22),
    clipped: el.scrollWidth > el.clientWidth + 1,
  }));
  const res = {
    vw, vh,
    menu: R(menu),
    menuInside: inside(R(menu)),
    flipSub: menu.classList.contains('flip-sub'),
    sub: sub ? R(sub) : null,
    subInside: sub ? inside(R(sub)) : null,
    subOverlapMenu: sub ? (() => {
      const a = R(menu), c = R(sub);
      const w = Math.min(a.r, c.r) - Math.max(a.x, c.x);
      const h = Math.min(a.b, c.b) - Math.max(a.y, c.y);
      return w > 0 && h > 0 ? w * h : 0;
    })() : null,
    subOverlapW: sub ? Math.max(0, Math.min(R(menu).r, R(sub).r) - Math.max(R(menu).x, R(sub).x)) : null,
    subOverlapH: sub ? Math.max(0, Math.min(R(menu).b, R(sub).b) - Math.max(R(menu).y, R(sub).y)) : null,
    items: menu.querySelectorAll('.ctx-item').length,
    clippedLabels: labels.filter((l) => l.clipped).map((l) => l.t),
    // 子菜单第一项中心真正命中谁：验证提示条有没有盖在菜单上
    subItemHit: sub ? (() => {
      const first = sub.querySelector('.ctx-item');
      if (!first) return null;
      const c = first.getBoundingClientRect();
      const el = document.elementFromPoint(Math.round(c.x + c.width / 2), Math.round(c.y + c.height / 2));
      return el ? { cls: String(el.className).slice(0, 48), inMenu: !!el.closest('.ctx-menu'), inToast: !!el.closest('.toast-host') } : null;
    })() : null,
    toast: document.querySelector('.toast') ? R(document.querySelector('.toast')) : null,
  };
  return res;
})()`;

/* 抽屉/列表采样：可见行数、抽屉与底栏、与表格的上下关系 */
const DRAWER_AUDIT = `(() => {
  const R = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }; };
  const vw = innerWidth, vh = innerHeight;
  const table = document.querySelector('[data-testid="file-table"]');
  const scroll = table;
  const thead = document.querySelector('.thead');
  const drawer = document.querySelector('.inspector-drawer');
  const bar = document.querySelector('.actionbar');
  const row = document.querySelector('.trow');
  const rowH = row ? Math.round(row.getBoundingClientRect().height) : 0;
  const tableR = table ? R(table) : null;
  const drawerR = drawer ? R(drawer) : null;
  const viewH = scroll ? Math.round(scroll.getBoundingClientRect().height - (thead ? thead.getBoundingClientRect().height : 0)) : null;
  return {
    vw, vh, rowH, viewH, tableR, drawerR,
    drawerH: drawerR ? drawerR.h : 0,
    barR: bar ? R(bar) : null,
    visibleRows: rowH && viewH ? Math.round(viewH / rowH * 10) / 10 : 0,
    // 抽屉顶与表格底：抽屉是 flex 兄弟，正常应表底 == 抽屉顶
    gapTableDrawer: tableR && drawerR ? drawerR.y - tableR.b : null,
    // 抽屉底与底栏顶：不得相交
    gapDrawerBar: drawerR && bar ? bar.y - drawerR.b : null,
    rowsInDom: document.querySelectorAll('.trow').length,
    tableScrollable: scroll ? { sh: scroll.scrollHeight, ch: scroll.clientHeight } : null,
  };
})()`;

/* 规则链浮层采样 */
const PEEK_AUDIT = `(() => {
  const R = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }; };
  const vw = innerWidth, vh = innerHeight;
  const wrap = document.querySelector('[data-testid="rules-peek"]');
  const panel = document.querySelector('[data-testid="rules-peek-panel"]');
  const body = panel ? panel.querySelector('.rules-body') : null;
  const bar = document.querySelector('.actionbar');
  const R2 = (q) => q.x >= -1 && q.y >= -1 && q.r <= vw + 1 && q.b <= vh + 1;
  const pr = panel ? R(panel) : null;
  const br = bar ? R(bar) : null;
  const inter = pr && br ? Math.max(0, Math.min(pr.r, br.r) - Math.max(pr.x, br.x)) * Math.max(0, Math.min(pr.b, br.b) - Math.max(pr.y, br.y)) : 0;
  return {
    vw, vh,
    open: wrap ? wrap.dataset.open : 'missing',
    suppressed: wrap ? wrap.dataset.suppressed : 'missing',
    panel: pr, panelInside: pr ? R2(pr) : null,
    barOverlap: inter,
    body: body ? { sh: body.scrollHeight, ch: body.clientHeight, scrollable: body.scrollHeight > body.clientHeight + 1 } : null,
    rulesInPanel: panel ? panel.querySelectorAll('.rule-row').length : 0,
    rulesStandalone: !!document.querySelector('.panes > .rules'),
  };
})()`;

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('没有可用浏览器');
  const httpPort = await pickPort(4700);
  const cdpPort = await pickPort(9800);
  await serveDist(httpPort);
  const udd = path.join(os.tmpdir(), `renomio-ov-${process.pid}`);
  const log = fs.openSync(path.join(OUT, 'browser-overlay.log'), 'w');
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
    const shot = async (name) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(OUT, `ov-${name}.png`), Buffer.from(data, 'base64'));
      out.shots.push(`ov-${name}.png`);
    };
    const viewport = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    const rightClick = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'right', buttons: 2, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'right', buttons: 0, clickCount: 1 });
      await sleep(240);
    };
    const leftClick = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(200);
    };
    const moveTo = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
      await sleep(120);
    };
    const centerOf = async (sel) => evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
    })()`);
    const closeMenu = async () => {
      await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
      await sleep(200);
    };

    const boot = async (w, h, lang, theme = 'light') => {
      await viewport(w, h);
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: theme }] });
      await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?lang=${lang}&theme=${theme}` });
      await waitFor(`document.querySelector('.win')`, `${lang} 首屏`);
      await sleep(500);
      if (!(await evaluate(`Boolean(document.querySelector('.trow'))`))) {
        await evaluate(`document.querySelector('[data-testid="add-files"]')?.click()`);
        await waitFor(`document.querySelector('.trow')`, '文件行');
      }
      await sleep(500);
    };

    const record = (key, data) => { out.scenes[key] = data; };

    for (const [w, h] of [[1100, 640], [1440, 900]]) {
      const tag = `${w}x${h}`;
      await boot(w, h, 'zh-CN');

      // S1 空白右键 → 排序子菜单
      const blank = await evaluate(`(() => {
        const t = document.querySelector('[data-testid="file-table"]');
        if (!t) return null;
        const b = t.getBoundingClientRect();
        return { x: Math.round(b.x + b.width / 2), y: Math.round(b.bottom - 24) };
      })()`);
      if (blank) {
        await rightClick(blank.x, blank.y);
        await waitFor(`document.querySelector('[data-testid="context-menu"]')`, '空白右键菜单');
        const before = await evaluate(MENU_AUDIT);
        await shot(`menu-blank-${tag}`);
        const sortPos = await centerOf('[data-menu-id="sort"]');
        if (sortPos) {
          await leftClick(sortPos.x, sortPos.y);
          await sleep(260);
          const after = await evaluate(MENU_AUDIT);
          record(`menu-sub-${tag}`, { before, after });
          await shot(`menu-sub-${tag}`);
          if (after.sub && !after.subInside) {
            out.findings.push({ scene: `menu-sub-${tag}`, bad: [`子菜单越界 ${JSON.stringify(after.sub)}`] });
          }
          if (after.sub && after.subOverlapW > 2) {
            out.findings.push({ scene: `menu-sub-${tag}`, bad: [`子菜单压住主菜单 ${after.subOverlapMenu}px²（${after.subOverlapW}×${after.subOverlapH}）`] });
          }
          if (after.clippedLabels.length) {
            out.findings.push({ scene: `menu-sub-${tag}`, bad: [`菜单项文字被裁 ${after.clippedLabels.join('|')}`] });
          }
        }
        await closeMenu();
      }

      // S2 贴边右键：水平翻转（靠窗口右缘）与垂直翻转（靠表格底部）
      // S2 贴边：用 contextmenu 事件精确指定要测的落点（真实指针会被提示条/滚动条吃掉）
      const ctxAt = async (x, y) => {
        await evaluate(`(() => {
          const el = document.querySelector('[data-testid="file-table"]') || document.body;
          el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${x}, clientY: ${y} }));
          return true;
        })()`);
        await sleep(260);
        return evaluate(`Boolean(document.querySelector('[data-testid="context-menu"]'))`);
      };
      const edgeX = { x: w - 30, y: 300 };
      if (edgeX) {
        const got = await ctxAt(edgeX.x, edgeX.y);
        if (got) {
          const cornerX = await evaluate(MENU_AUDIT);
          record(`menu-edgex-${tag}`, cornerX);
          await shot(`menu-edgex-${tag}`);
          if (!cornerX.menuInside) out.findings.push({ scene: `menu-edgex-${tag}`, bad: [`主菜单越界 ${JSON.stringify(cornerX.menu)}`] });
          // 贴右缘时子菜单向左翻：量翻转后的几何与箭头方向
          const sortPos = await centerOf('[data-menu-id="sort"]');
          if (sortPos) {
            await leftClick(sortPos.x, sortPos.y);
            await sleep(260);
            const flipped = await evaluate(`(() => {
              const base = ${MENU_AUDIT};
              const item = document.querySelector('[data-menu-id="sort"]');
              const arrow = item ? item.querySelector('.ctx-arrow') : null;
              const sub = document.querySelector('.ctx-sub');
              const R2 = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
              return {
                ...base,
                trigger: item ? { ...R2(item), topDelta: Math.round(R2(item).y - R2(document.querySelector('[data-testid="context-menu"]')).y) } : null,
                arrow: arrow ? { text: arrow.textContent, left: Math.round(arrow.getBoundingClientRect().x), subOnLeft: sub ? R2(sub).r <= R2(document.querySelector('[data-testid="context-menu"]')).x + 2 : null } : null,
              };
            })()`);
            record(`menu-edgex-sub-${tag}`, flipped);
            await shot(`menu-edgex-sub-${tag}`);
            if (flipped.sub && !flipped.subInside) out.findings.push({ scene: `menu-edgex-sub-${tag}`, bad: [`翻转后子菜单越界 ${JSON.stringify(flipped.sub)}`] });
          }
        } else {
          record(`menu-edgex-${tag}`, { missing: true, at: edgeX });
        }
        await closeMenu();
      }

      const edgeY = { x: 260, y: h - 70 };
      if (edgeY) {
        const got = await ctxAt(edgeY.x, edgeY.y);
        if (got) {
          const cornerY = await evaluate(MENU_AUDIT);
          record(`menu-edgey-${tag}`, cornerY);
          await shot(`menu-edgey-${tag}`);
          if (!cornerY.menuInside) out.findings.push({ scene: `menu-edgey-${tag}`, bad: [`主菜单越界 ${JSON.stringify(cornerY.menu)}`] });
        } else {
          record(`menu-edgey-${tag}`, { missing: true, at: edgeY });
        }
        await closeMenu();
      }

      // S3 最后一行右键
      const lastRow = await evaluate(`(() => {
        const rows = [...document.querySelectorAll('.trow')];
        if (!rows.length) return null;
        const b = rows[rows.length - 1].getBoundingClientRect();
        return { x: Math.round(b.x + Math.min(220, b.width * 0.35)), y: Math.round(b.y + b.height / 2) };
      })()`);
      if (lastRow) {
        await rightClick(lastRow.x, lastRow.y);
        await waitFor(`document.querySelector('[data-testid="context-menu"]')`, '行右键菜单');
        const rowMenu = await evaluate(MENU_AUDIT);
        record(`menu-row-${tag}`, rowMenu);
        await shot(`menu-row-${tag}`);
        if (!rowMenu.menuInside) out.findings.push({ scene: `menu-row-${tag}`, bad: [`主菜单越界 ${JSON.stringify(rowMenu.menu)}`] });
        await closeMenu();
      }

      // S4 检查器展开：列表可用高、抽屉与底栏
      await evaluate(`document.querySelector('.trow')?.click()`);
      await sleep(200);
      await evaluate(`(() => {
        const b = document.querySelector('[data-testid="inspector-toggle"]');
        if (!document.querySelector('[data-testid="inspector"]')) b?.click();
        return true;
      })()`);
      await waitFor(`document.querySelector('.inspector-drawer')`, '检查器抽屉');
      await sleep(500);
      const drawer = await evaluate(DRAWER_AUDIT);
      record(`drawer-${tag}`, drawer);
      await shot(`drawer-${tag}`);
      if (drawer.gapTableDrawer !== null && drawer.gapTableDrawer < -1) {
        out.findings.push({ scene: `drawer-${tag}`, bad: [`抽屉压住表格 ${-drawer.gapTableDrawer}px`] });
      }
      if (drawer.gapDrawerBar !== null && drawer.gapDrawerBar < -1) {
        out.findings.push({ scene: `drawer-${tag}`, bad: [`抽屉压住底栏 ${-drawer.gapDrawerBar}px`] });
      }
      if (drawer.visibleRows < 2) {
        out.findings.push({ scene: `drawer-${tag}`, bad: [`列表可视不足两行 ${drawer.visibleRows} 行（视高 ${drawer.viewH} / 行高 ${drawer.rowH}）`] });
      }

      // S5 规则链：窄窗浮层 / 宽窗常驻
      const edge = await centerOf('[data-testid="rules-edge"]');
      if (edge) {
        await moveTo(edge.x, edge.y);
        await sleep(600);
        const peek = await evaluate(PEEK_AUDIT);
        record(`peek-${tag}`, peek);
        await shot(`peek-${tag}`);
        if (peek.panel && !peek.panelInside) out.findings.push({ scene: `peek-${tag}`, bad: [`规则浮层越界 ${JSON.stringify(peek.panel)}`] });
        if (peek.barOverlap > 0) out.findings.push({ scene: `peek-${tag}`, bad: [`规则浮层压住底栏 ${peek.barOverlap}px²`] });
      } else {
        record(`peek-${tag}`, await evaluate(PEEK_AUDIT));
      }

      // S5b 规则类型菜单：矮窗/宽窗各一次，量它有没有被裁到视口外、末项能不能点到
      const addBtn = await evaluate(`(() => {
        const el = document.querySelector('[data-testid="add-rule"]');
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
      })()`);
      if (addBtn) {
        await leftClick(addBtn.x, addBtn.y);
        await sleep(400);
        const ruleMenu = await evaluate(`(() => {
          const el = document.querySelector('.rule-menu-pop');
          if (!el) return { missing: true };
          const b = el.getBoundingClientRect();
          const last = [...el.querySelectorAll('.rule-menu-item')].pop();
          return {
            vw: innerWidth, vh: innerHeight,
            rect: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) },
            inside: b.top >= -1 && b.bottom <= innerHeight + 1 && b.left >= -1 && b.right <= innerWidth + 1,
            scroll: { sh: el.scrollHeight, ch: el.clientHeight },
            items: el.querySelectorAll('.rule-menu-item').length,
            lastItem: last ? { t: (last.textContent || '').slice(0, 16), b: Math.round(last.getBoundingClientRect().bottom), visible: last.getBoundingClientRect().bottom <= innerHeight + 1 } : null,
          };
        })()`);
        record(`rulemenu-${tag}`, ruleMenu);
        await shot(`rulemenu-${tag}`);
        if (ruleMenu.rect && !ruleMenu.inside) {
          out.findings.push({ scene: `rulemenu-${tag}`, bad: [`规则菜单越界 ${JSON.stringify(ruleMenu.rect)}（视口 ${ruleMenu.vw}×${ruleMenu.vh}）`] });
        }
        // 关菜单与浮层，回到干净态进下一档
        for (let i = 0; i < 2; i += 1) {
          await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
          await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
          await sleep(260);
        }
      }
    }

    // S6 暗色：三皮肤主窗（切皮肤必须走设置入口，直接点 ui-* 在设置关闭时不存在）
    for (const ui of ['hig', 'fluent', 'material']) {
      await boot(1440, 900, 'zh-CN', 'dark');
      if ((await evaluate(`document.documentElement.dataset.ui`)) !== ui) {
        await evaluate(`document.querySelector('[data-testid="titlebar-settings"]')?.click()`);
        await waitFor(`document.querySelector('.drawer.settings-dialog')`, '设置窗');
        await sleep(400);
        await evaluate(`document.querySelector('[data-testid="ui-${ui}"]')?.click()`);
        await sleep(300);
        await evaluate(`document.querySelector('[data-testid="settings-close"]')?.click()`);
        await sleep(300);
        await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?lang=zh-CN&theme=dark` });
        await waitFor(`document.querySelector('.win')`, '切肤后首屏');
        await sleep(700);
        if (!(await evaluate(`Boolean(document.querySelector('.trow'))`))) {
          await evaluate(`document.querySelector('[data-testid="add-files"]')?.click()`);
          await waitFor(`document.querySelector('.trow')`, '切肤后文件行');
        }
        await sleep(400);
      }
      await evaluate(`document.querySelector('.trow')?.click()`);
      await sleep(300);
      record(`dark-${ui}`, await evaluate(`({
        ui: document.documentElement.dataset.ui,
        theme: document.documentElement.dataset.theme,
        rows: document.querySelectorAll('.trow').length,
      })`));
      await shot(`dark-${ui}`);
    }
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    fs.writeFileSync(path.join(OUT, 'probe-overlay.json'), `${JSON.stringify(out, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify({ shots: out.shots.length, findings: out.findings }, null, 2));
  }
}

main().catch((e) => {
  console.error('FAILED', e.message);
  process.exitCode = 1;
});
