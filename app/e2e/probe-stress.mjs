/* 取证探针：极端内容 × 极端窗口 × 系统缩放（不参与门禁）
 * 1) 三档窗口（1100 / 1440 / 2560）下列宽分配、留白与被挤压的列；
 * 2) 系统缩放 125% / 150%（CDP deviceScaleFactor）下 1px 线、控件高度、半像素；
 * 3) 最长语种（es-ES / ja-JP / zh-TW）在窄窗下的截断与溢出；
 * 4) 超长文件名 / 超深路径 / 无空格长名（经 mock 后端真实进入列表）是否破版。
 * 用法：node e2e/probe-stress.mjs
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

const out = { scenes: {}, shots: [], overflows: [], notes: [] };

/* 在 mock 之后追加极端样本：真实走 scan_paths → React 渲染，不是 DOM 注入。
 * 三个样本分别压三种断行条件：中文+空格可断、无空格不可断、路径极深。 */
const STRESS_FIXTURE = `(() => {
  const st = window.__E2E__;
  if (!st) return;
  const longCn = '项目归档_' + '第二季度客户交付资料复核记录'.repeat(7) + '.jpg';
  const longAscii = 'A'.repeat(120) + '_' + 'b'.repeat(60) + '.txt';
  const deepDir = 'D:\\\\e2e\\\\' + Array.from({ length: 9 }, (_, i) => '第' + (i + 1) + '级目录名称').join('\\\\');
  st.files.unshift(
    { path: 'D:\\\\e2e\\\\旅行\\\\' + longCn, size: 3145728, modified: 1735689600000, readonly: false, hidden: false, creation: 1735603200000 },
    { path: 'D:\\\\e2e\\\\设计\\\\' + longAscii, size: 4096, modified: 1735776000000, readonly: false, hidden: false, creation: 1735603200000 },
    { path: deepDir + '\\\\' + '档案扫描件_2024_12_31_最终版_已签章.pdf', size: 8847360, modified: 1735862400000, readonly: false, hidden: false, creation: 1735603200000 },
  );
})();`;

const PROBE = `(() => {
  const r = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
  const cs = (el) => getComputedStyle(el);
  const over = (el) => {
    const px = (v) => parseFloat(v) || 0;
    return {
      sw: el.scrollWidth, cw: el.clientWidth,
      sh: el.scrollHeight, ch: el.clientHeight,
      dx: el.scrollWidth - el.clientWidth,
      dy: el.scrollHeight - el.clientHeight,
      overflowX: cs(el).overflowX, overflowY: cs(el).overflowY,
      // 1px 以下的有效线宽（缩放后 C/S 会把 1px 变成 0.8px 之类，视觉上消失）
      borderTop: px(cs(el).borderTopWidth), outline: cs(el).outlineStyle === 'none' ? 0 : px(cs(el).outlineWidth),
    };
  };
  const cells = (rowSel) => {
    const row = document.querySelector(rowSel);
    if (!row) return null;
    return [...row.children].map((c) => ({ cls: c.className, w: Math.round(c.getBoundingClientRect().width) }));
  };
  const clip = (el) => {
    if (!el) return null;
    const s = cs(el);
    const b = el.getBoundingClientRect();
    // 文本是否溢出容器（横向）：scrollWidth 超 clientWidth 且没有 ellipsis 就是硬切
    return {
      text: (el.textContent || '').slice(0, 40),
      len: (el.textContent || '').length,
      sw: el.scrollWidth, cw: el.clientWidth,
      clipped: el.scrollWidth > el.clientWidth + 1,
      ellipsis: s.textOverflow === 'ellipsis',
      title: el.getAttribute('title') || el.closest('[title]')?.getAttribute('title') ? 'has' : 'none',
      rect: [Math.round(b.width), Math.round(b.height)],
      lines: Math.round(b.height / (parseFloat(s.lineHeight) || 1)),
    };
  };
  const sel = {
    win: '.win', main: '.panes > .main', table: '.main .table', thead: '.thead', row: '.trow',
    toolbar: '.toolbar', actionbar: '.actionbar', rules: '.panes > .rules', next: '.next-step',
    search: '.search input', listStats: '.list-stats', filter: '.filter-trigger',
  };
  const boxes = {};
  for (const [k, s] of Object.entries(sel)) { const el = document.querySelector(s); if (el) boxes[k] = { rect: r(el), over: over(el) }; }
  const firstCells = cells('.trow');
  const headCells = cells('.thead');
  // 右边界对账：最后一个单元格是否越过行的内容框（padding-right 之内）
  const edge = (() => {
    const row = document.querySelector('.trow');
    const th = document.querySelector('.thead .th:last-child');
    const cell = document.querySelector('.trow > *:last-child');
    const table = document.querySelector('.main .table');
    if (!row || !cell) return null;
    const rb = row.getBoundingClientRect();
    const cb = cell.getBoundingClientRect();
    const cs = getComputedStyle(row);
    const padR = parseFloat(cs.paddingRight) || 0;
    return {
      rowRight: Math.round(rb.right),
      contentRight: Math.round(rb.right - padR),
      cellRight: Math.round(cb.right),
      overflowRight: Math.round(cb.right - (rb.right - padR)),
      thRight: th ? Math.round(th.getBoundingClientRect().right) : null,
      tableClientW: table ? table.clientWidth : null,
      tableScrollW: table ? table.scrollWidth : null,
    };
  })();
  return {
    lang: document.documentElement.lang,
    ui: document.documentElement.dataset.ui,
    dpr: window.devicePixelRatio,
    vw: innerWidth, vh: innerHeight,
    doc: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight },
    boxes,
    firstCells, headCells, edge,
    // 列宽与表头是否对得上（同序号比较）
    colMismatch: (firstCells && headCells && firstCells.length === headCells.length)
      ? firstCells.map((c, i) => c.w - headCells[i].w).filter((d) => Math.abs(d) > 1) : null,
    nameCell: clip(document.querySelector('.trow .name-cell .name, .trow .name-cell')),
    newCell: clip(document.querySelector('.trow .newname-cell, .trow .cell:nth-child(4)')),
    pathCell: clip(document.querySelector('.trow .path-cell, .trow [title]')),
    nextStep: clip(document.querySelector('.next-step')),
    stats: clip(document.querySelector('.list-stats')),
    rowTexts: [...document.querySelectorAll('.trow')].slice(0, 6).map((row) => {
      const nameEl = row.querySelector('.name-cell');
      return { name: (nameEl?.textContent || '').slice(0, 50), rowsH: Math.round(row.getBoundingClientRect().height) };
    }),
  };
})()`;

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('没有可用浏览器');
  const httpPort = await pickPort(4400);
  const cdpPort = await pickPort(9500);
  await serveDist(httpPort);
  const udd = path.join(os.tmpdir(), `renomio-stress-${process.pid}`);
  const log = fs.openSync(path.join(OUT, 'browser-stress.log'), 'w');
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
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STRESS_FIXTURE });

    const evaluate = async (expr) => {
      const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      return res.result?.value;
    };
    const waitFor = async (expr, label, t = 15000) => {
      const end = Date.now() + t;
      while (Date.now() < end) {
        try { if (await evaluate(`Boolean(${expr})`)) return; } catch { /* mid-nav */ }
        await sleep(100);
      }
      throw new Error(`等待超时：${label}`);
    };
    const shot = async (name) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(OUT, `stress-${name}.png`), Buffer.from(data, 'base64'));
      out.shots.push(`stress-${name}.png`);
    };
    const viewport = (w, h, s = 1) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: false });
    const media = (scheme = 'light') => send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: scheme }],
    });

    const scene = async (name, note = '') => {
      await sleep(420);
      const data = await evaluate(PROBE);
      out.scenes[name] = { ...data, note };
      const bad = Object.entries(data.boxes).filter(([, b]) => b.over.dx > 1 || b.over.dy > 1).map(([k, b]) => `${k}:+${b.over.dx}x${b.over.dy}`);
      if (bad.length) out.overflows.push({ scene: name, bad });
      await shot(name);
      return data;
    };
    const boot = async (lang, w, h, scale = 1) => {
      await viewport(w, h, scale);
      await media();
      await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?lang=${lang}` });
      await waitFor(`document.querySelector('.win')`, '首屏');
      await sleep(700);
      const hasRow = await evaluate(`Boolean(document.querySelector('.trow'))`);
      if (!hasRow) {
        await evaluate(`(() => { const b = document.querySelector('[data-testid="add-files"]'); b?.click(); return true; })()`);
        await waitFor(`document.querySelector('.trow')`, '文件行');
        await sleep(600);
      }
    };

    // 1) 三档窗口（zh-CN）
    for (const [w, h] of [[1100, 640], [1440, 900], [1920, 1080], [2560, 1440]]) {
      await boot('zh-CN', w, h);
      await scene(`01-main-${w}`);
    }
    // 2) 系统缩放（同一 1440 逻辑窗，125% / 150%）
    for (const s of [1.25, 1.5]) {
      await boot('zh-CN', 1440, 900, s);
      await scene(`02-scale-${String(s).replace('.', '_')}`);
    }
    // 3) 最长语种 × 窄窗
    for (const lang of ['es-ES', 'ja-JP', 'zh-TW']) {
      await boot(lang, 1100, 640);
      await scene(`03-${lang}-1100`);
    }
    // 4) 设置窗：最窄窗 + 最长语种
    await boot('es-ES', 1100, 640);
    await evaluate(`(() => { document.querySelector('[data-testid="titlebar-settings"]')?.click(); return true; })()`);
    await waitFor(`document.querySelector('.drawer.settings-dialog')`, '设置窗');
    await sleep(400);
    out.scenes['04-settings-es-1100'] = await evaluate(`(() => {
      const d = document.querySelector('.drawer.settings-dialog');
      const items = [...document.querySelectorAll('.settings-nav-item')].map((el) => {
        const b = el.getBoundingClientRect();
        return { text: el.textContent.trim().slice(0, 22), w: Math.round(b.width), sw: el.scrollWidth, cw: el.clientWidth };
      });
      const b = d.getBoundingClientRect();
      return { rect: [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)], vh: innerHeight,
        scroll: { sh: d.scrollHeight, ch: d.clientHeight }, navItems: items,
        navClipped: items.filter((i) => i.sw > i.cw + 1).map((i) => i.text) };
    })()`);
    await shot('04-settings-es-1100');

    // 5) 规则卡 + 长规则名（走真实添加规则）
    await boot('zh-CN', 1100, 640);
    await evaluate(`(() => { document.querySelector('[data-testid="pin-rules"]')?.click(); return true; })()`);
    await sleep(300);
    await evaluate(`(() => { document.querySelector('[data-testid="add-rule"]')?.click(); return true; })()`);
    await sleep(400);
    out.scenes['05-rules-1100'] = await evaluate(`(() => {
      const pane = document.querySelector('.panes > .rules');
      const cards = [...document.querySelectorAll('.rule-card, .rules .card')];
      return {
        paneW: pane ? Math.round(pane.getBoundingClientRect().width) : null,
        cards: cards.slice(0, 6).map((c) => {
          const b = c.getBoundingClientRect();
          return { h: Math.round(b.height), w: Math.round(b.width), sw: c.scrollWidth, cw: c.clientWidth, clipped: c.scrollWidth > c.clientWidth + 1 };
        }),
      };
    })()`);
    await shot('05-rules-1100');
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    fs.writeFileSync(path.join(OUT, 'probe-stress.json'), `${JSON.stringify(out, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify({ shots: out.shots.length, overflows: out.overflows, scenes: Object.keys(out.scenes) }, null, 2));
  }
}

main().catch((e) => {
  console.error('FAILED', e.message);
  process.exitCode = 1;
});
