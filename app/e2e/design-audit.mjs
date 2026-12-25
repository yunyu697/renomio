/* 设计稿 ↔ 应用的渲染级核对：同一浏览器、同一视口，读取双方 DOM 的矩形与计算样式。
 * 不依赖手写尺寸，直接以设计稿实际渲染值为基准。用法：node e2e/design-audit.mjs */
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { withPseudoBox } from './lib/pseudo-box.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const DIST = path.join(APP_ROOT, 'dist');
const OUT = path.join(APP_ROOT, 'design', 'render-audit');
const BASELINE_PATH = path.join(APP_ROOT, 'design', 'design-baseline.json');
// 已批准偏离：设计稿侧的结构产品已经不做了（左栏、原来的 27/0/32 间隔），
// 量之前先按这份清单把设计页覆盖成现行版式；未列入清单的差值一律判红，
// expected 里的应用侧读数反过来核应用，谁漂都红。清单文件见 design/design-baseline.json。
const loadBaseline = () => {
  if (!fs.existsSync(BASELINE_PATH)) return { approved: [], expected: {} };
  return JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
};
const baselineFor = (baseline, skin) => (baseline.approved || []).filter((d) => (d.skins || []).includes(skin));

const DESIGN_DIR = process.env.RENOMIO_DESIGN_DIR || 'C:/Users/Tyler Zhang/Doubao/chats/2026-11-24/new-chat-10';
const DESIGNS = {
  hig: 'Renomio-重设计-Apple-HIG.html',
  fluent: 'Renomio-重设计-Fluent-2.html',
  material: 'Renomio-重设计-Material-3.html',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pickPort = async (start) => {
  for (let p = start; p < start + 80; p += 1) {
    const free = await new Promise((resolve) => {
      const s = net.createServer();
      s.once('error', () => resolve(false));
      s.once('listening', () => s.close(() => resolve(true)));
      s.listen(p, '127.0.0.1');
    });
    if (free) return p;
  }
  throw new Error('no free port');
};
const findBrowser = () => [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => fs.existsSync(p));

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject, timer } = this.pending.get(m.id);
        this.pending.delete(m.id);
        clearTimeout(timer);
        m.error ? reject(new Error(m.error.message)) : resolve(m.result);
      }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    return new CDP(ws);
  }
  send(method, params = {}, sessionId) {
    const id = (this.id += 1);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout ${method}`)), 30000);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
}
const waitJson = async (url) => {
  for (let i = 0; i < 100; i += 1) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {}
    await sleep(150);
  }
  throw new Error('browser not ready');
};

const RECT_JS = (selectors) => withPseudoBox(`
  const out = {};
  const win = document.querySelector(${JSON.stringify(selectors.win)});
  const w = win ? win.getBoundingClientRect() : { left: 0, top: 0 };
  for (const [name, sel] of Object.entries(${JSON.stringify(selectors)})) {
    if (name === 'win') continue;
    const el = document.querySelector(sel);
    if (!el) { out[name] = null; continue; }
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    let x = r.left - w.left, ww = r.width, bg = s.backgroundColor, radius = s.borderTopLeftRadius;
    // 行卡视觉层用 ::before 左右内缩绘制，量它才等于设计稿里的行卡；
    // 内缩是「伪元素真实框与宿主框的差」，必须走 pseudoBox 合成矩阵（DT-2119）
    if (name === 'row') {
      const pb = pseudoBox(el, 'before');
      if (pb) {
        const pcs = getComputedStyle(el, '::before');
        const insetL = pb.l - r.left;
        const insetR = (r.left + r.width) - pb.r;
        x += insetL; ww -= insetL + insetR;
        bg = pcs.backgroundColor || bg;
        radius = pcs.borderRadius || radius;
      }
    }
    out[name] = {
      x: +x.toFixed(1), y: +(r.top - w.top).toFixed(1),
      w: +ww.toFixed(1), h: +r.height.toFixed(1),
      bg, radius,
      pad: s.padding, margin: s.margin, border: s.borderTopWidth,
    };
  }
  return out;
`);

// 盒模型归因：同一个差值从哪来——主列吃掉的间隔、规则栏内缩、窗口描边，各自量出来。
// 只写「差 15px」的审计没法判断谁错，谁错要能指着 margin / padding / 网格列说话。
const BOX_JS = (selectors) => `(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return {
      x: +r.left.toFixed(1), w: +r.width.toFixed(1),
      ml: s.marginLeft, mr: s.marginRight, pl: s.paddingLeft, pr: s.paddingRight,
    };
  };
  const ws = document.querySelector('.workspace');
  const win = document.querySelector(${JSON.stringify(selectors.win)});
  const winRect = win ? win.getBoundingClientRect() : { width: 0 };
  const wcs = win ? getComputedStyle(win) : null;
  return {
    windowW: +winRect.width.toFixed(1),
    borderL: wcs ? wcs.borderLeftWidth : null,
    borderR: wcs ? wcs.borderRightWidth : null,
    workspace: pick('.workspace'),
    main: pick(${JSON.stringify(selectors.main)}),
    listPane: pick(${JSON.stringify(selectors.listHead)}),
    rules: pick(${JSON.stringify(selectors.rules)}),
    workspaceClass: ws ? ws.className : null,
  };
})()`;

const DESIGN_SEL = {
  win: '.app-window', title: '.titlebar', command: '.commandbar', scope: '.scopebar',
  main: '.main', listHead: '.list-head', table: '.table', thead: '.thead', row: '.trow',
  rules: '.rules', inspector: '.inspector', swatches: '.traffic', actionbar: '.actionbar',
  scopeInner: '.scopebar', listFilter: '.mini-pill',
};
const APP_SEL = {
  win: '.win', title: '.titlebar', command: '.toolbar', scope: '.pathbar',
  main: '.main', listHead: '.list-head', table: '.table', thead: '.thead', row: '.trow',
  rules: '.rules', inspector: '.inspector-drawer', swatches: '.win-controls',
  actionbar: '.actionbar', scopeInner: '.scope-main', listFilter: '.filter-trigger',
};

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const httpPort = await pickPort(4173);
  const cdpPort = await pickPort(9333);
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const file = path.join(DIST, rel);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('nf');
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(httpPort, '127.0.0.1', r));

  const browser = findBrowser();
  const userDir = path.join(os.tmpdir(), `renomio-audit-${Date.now()}`);
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--remote-allow-origins=*', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${userDir}`, '--window-size=1500,900', 'about:blank'], { stdio: 'ignore' });
  let cdp;
  try {
    const v = await waitJson(`http://127.0.0.1:${cdpPort}/json/version`);
    cdp = await CDP.connect(v.webSocketDebuggerUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (m, p = {}) => cdp.send(m, p, sessionId);
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result?.value;
    };
    const waitFor = async (expr, label, ms = 15000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        try { if (await ev(`Boolean(${expr})`)) return; } catch {}
        await sleep(100);
      }
      throw new Error(`wait ${label}`);
    };
    const viewport = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const shotClip = async (file, clip) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(HERE, 'mock-backend.js'), 'utf8') });
    await viewport(1500, 862);
    await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?lang=zh-CN` });
    await waitFor(`document.querySelector('.workspace')`, 'app boot');
    await sleep(500);
    // 4 个样例文件、第一个选中、检查器打开；再切到 graphite 中性配色
    await ev(`(() => { const E=window.__E2E__; E.emitDrag('drop', E.files.map(f=>f.path)); return true; })()`);
    await waitFor(`document.querySelectorAll('.trow').length >= 2`, 'rows');
    await sleep(300);
    await ev(`(() => { document.querySelector('.trow')?.click(); if (!document.querySelector('.inspector-drawer')) document.querySelector('[data-testid="inspector-toggle"]')?.click(); return true; })()`);
    await sleep(300);

    // 定稿 HTML 里规则栏是常驻分栏；应用默认是右缘浮层（规则链两态改造后）。
    // 测量前先把它固定成 docked，否则主区会撑满、`.rules` 取不到，90 组里 18 组假失败。
    if (!(await ev(`Boolean(document.querySelector('.panes > .rules'))`))) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1496, y: 420, button: 'none', buttons: 0 });
      await sleep(420);
      await ev(`(() => { document.querySelector('[data-testid="pin-rules"]')?.click(); return true; })()`);
      await sleep(450);
    }
    await waitFor(`document.querySelector('.panes > .rules')`, 'docked rules pane');

    const skinData = {};
    const paletteSet = async () => {
      // 配色入口在设置抽屉，先打开再点 graphite，再关抽屉
      if (!(await ev(`Boolean(document.querySelector('.drawer'))`))) {
        await ev(`(() => { document.querySelector('[data-testid="titlebar-settings"]')?.click(); return true; })()`);
        await waitFor(`document.querySelector('.drawer')`, 'settings');
      }
      await ev(`(() => { document.querySelector('[data-testid="palette-graphite"]')?.click(); return true; })()`);
      await sleep(150);
      await ev(`(() => { document.querySelector('.drawer-mask')?.click(); return true; })()`);
      await sleep(200);
    };
    const openSettings = async () => {
      if (await ev(`Boolean(document.querySelector('.drawer'))`)) return;
      await ev(`(() => { document.querySelector('[data-testid="titlebar-settings"]')?.click(); return true; })()`);
      await waitFor(`document.querySelector('.drawer')`, 'settings');
    };
    await openSettings();
    await paletteSet();

    const baseline = loadBaseline();
    for (const skin of ['hig', 'fluent', 'material']) {
      await openSettings();
      await ev(`(() => { document.querySelector('[data-testid="ui-${skin}"]')?.click(); return true; })()`);
      await sleep(200);
      await ev(`(() => { document.querySelector('.drawer-mask')?.click(); return true; })()`);
      await sleep(350);
      const app = await ev(RECT_JS(APP_SEL));
      const appBox = await ev(BOX_JS(APP_SEL));
      // 截图跳过：仅取渲染后的矩形与样式
      skinData[skin] = { app, appBox };
    }

    // 设计稿：同一浏览器加载 HTML，截取 .app-window 元素范围
    const designTarget = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const designSession = (await cdp.send('Target.attachToTarget', { targetId: designTarget.targetId, flatten: true })).sessionId;
    const dsend = (m, p = {}) => cdp.send(m, p, designSession);
    const dev = async (expression) => {
      const r = await dsend('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result?.value;
    };
    for (const skin of ['hig', 'fluent', 'material']) {
      const fileUrl = `file:///${encodeURI(path.join(DESIGN_DIR, DESIGNS[skin]).replace(/\\/g, '/').replace(/^\/+/, ''))}`;
      await dsend('Page.enable');
      await dsend('Page.navigate', { url: fileUrl });
      await sleep(1200);
      await dsend('Emulation.setDeviceMetricsOverride', { width: 1758, height: 966, deviceScaleFactor: 1, mobile: false });
      await sleep(600);
      const deviations = baselineFor(baseline, skin);
      if (deviations.length) {
        const css = deviations.map((d) => d.css).join('\n');
        await dev(`(() => {
          const s = document.createElement('style');
          s.id = 'audit-baseline';
          s.textContent = ${JSON.stringify(css)};
          document.head.appendChild(s);
          return true;
        })()`);
        await sleep(250);
      }
      const design = await dev(RECT_JS(DESIGN_SEL));
      const designBox = await dev(BOX_JS(DESIGN_SEL));
      const win = await dev(`(() => { const r=document.querySelector('.app-window').getBoundingClientRect(); return {x:r.left,y:r.top,w:r.width,h:r.height}; })()`);
      // 截图跳过：仅取渲染后的矩形与样式
      skinData[skin].design = design;
      skinData[skin].designBox = designBox;
      skinData[skin].appliedDeviations = deviations.map((d) => d.id);
      skinData[skin].designWindow = win;
      skinData[skin].designFile = path.join(DESIGN_DIR, DESIGNS[skin]);
      // 页面内切主题（每份稿默认就是一个主题，保留原状）
    }
    fs.writeFileSync(path.join(OUT, 'audit.json'), `${JSON.stringify(skinData, null, 2)}\n`, 'utf8');

    const rows = [];
    for (const skin of ['hig', 'fluent', 'material']) {
      for (const key of ['title', 'command', 'scope', 'main', 'listHead', 'table', 'thead', 'row', 'rules', 'inspector', 'actionbar']) {
        const a = skinData[skin].app[key];
        const d = skinData[skin].design[key];
        rows.push({ skin, key, app: a ? `${a.x},${a.y} ${a.w}x${a.h} ${a.bg} r=${a.radius}` : 'missing', design: d ? `${d.x},${d.y} ${d.w}x${d.h} ${d.bg} r=${d.radius}` : 'missing' });
      }
    }
    // rgba 按白底合成后比较，transparent 与 #fff 在设计稿里是同一视觉结果
    const rgb = (v) => {
      const m = String(v).match(/rgba?\(([^)]+)\)/);
      if (!m) return String(v);
      const p = m[1].split(',').map(Number);
      const a = p.length > 3 ? p[3] : 1;
      return p.slice(0, 3).map((n) => Math.round(n * a + 255 * (1 - a))).join(',');
    };
    const skip = new Set(['main']);
    const failures = [];
    const gutterOf = (box) => (box && box.rules && box.main ? +(box.rules.x - (box.main.x + box.main.w)).toFixed(1) : null);
    for (const skin of ['hig', 'fluent', 'material']) {
      // 已批准偏离里的间隔槽：应用侧必须等于批准值，别让「设计稿被覆盖」变成「应用随便改」
      const want = (baseline.expected || {})[skin] || {};
      const appGutter = gutterOf(skinData[skin].appBox);
      if (typeof want.gutter === 'number' && appGutter !== null && Math.abs(appGutter - want.gutter) > 0.5) {
        failures.push(`${skin}.gutter: 应用侧间隔 ${appGutter} ≠ 批准值 ${want.gutter}（design-baseline.json expected）`);
      }
    }
    for (const skin of ['hig', 'fluent', 'material']) {
      for (const key of ['title', 'command', 'scope', 'listHead', 'table', 'thead', 'row', 'rules', 'inspector', 'actionbar']) {
        const a = skinData[skin].app[key];
        const d = skinData[skin].design[key];
        if (!a || !d) { failures.push(`${skin}.${key}: 缺测量`); continue; }
        const tolW = key === 'row' ? 10 : 2; // 设计稿有滚动条，行卡右侧少 8px 可视区
        const checks = [['x', 2], ['y', 2], ['w', tolW], ['h', key === 'rules' ? 999 : 2]];
        for (const [k, tol] of checks) {
          if (Math.abs(a[k] - d[k]) > tol) failures.push(`${skin}.${key}.${k}: ${a[k]} vs ${d[k]} (>${tol})`);
        }
        if (key !== 'row' && rgb(a.bg) !== rgb(d.bg)) failures.push(`${skin}.${key}.bg: ${a.bg} vs ${d.bg}`);
        const ar = parseFloat(a.radius) || 0;
        const dr = parseFloat(d.radius) || 0;
        if (Math.abs(ar - dr) > 1) failures.push(`${skin}.${key}.radius: ${a.radius} vs ${d.radius}`);
      }
    }
    // 只有全部通过才把设计稿实测值回写进合同。
    // 失败时回写等于用「当前设计稿渲染值」洗掉偏差，这正是 §7.3 禁止的「改清单迁就盘上的文件」同款错误。
    const contractPath = path.resolve(APP_ROOT, 'design', 'design-contract.json');
    if (failures.length) {
      console.log(`合同未回写：本次 ${failures.length} 项未达标，合同保持原值（design-contract.json）`);
    } else if (fs.existsSync(contractPath)) {
      const before = fs.readFileSync(contractPath, 'utf8');
      const contract = JSON.parse(before);
      const map = {
        title: '--titlebar-h', command: '--command-h', scope: '--scope-h',
        listHead: '--list-head-h', thead: '--thead-h', row: '--row-h',
        rules: '--rules-w', inspector: '--inspector-h',
      };
      for (const skin of ['hig', 'fluent', 'material']) {
        const light = contract.themes?.[skin]?.light;
        const d = skinData[skin].design;
        if (!light || !d) continue;
        for (const [key, token] of Object.entries(map)) {
          const value = key === 'rules' ? d[key].w : d[key].h;
          light[token] = `${value}px`;
        }
        light['--row-r'] = d.row.radius;
        light['--inspector-r'] = d.inspector.radius;
        light['--card-r'] = d.listHead.radius;
        contract.render = contract.render || {};
        contract.render[skin] = d;
      }
      contract.renderSource = 'e2e/design-audit.mjs（设计 HTML 同视口渲染实测）';
      const serialized = `${JSON.stringify(contract, null, 2)}\n`;
      fs.writeFileSync(contractPath, serialized, 'utf8');
      console.log(serialized === before
        ? '合同已校验：实测值与 design-contract.json 一致，无需回写'
        : '合同已按设计稿实测值回写：design-contract.json（有变更）');
    }
    const verdict = failures.length ? `失败 ${failures.length} 项` : '通过（几何 ≤2px，行卡宽度按可视区，规则卡高度随规则数）';
    const stamp = () => {
      const d = new Date();
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    };
    const deviationRows = (baseline.approved || []).map((d) => `| ${(d.skins || []).join(' / ')} | ${d.id} | \`${d.css}\` | ${d.why}${d.ref ? `（依据：${d.ref}）` : ''} |`);
    const attrRows = ['hig', 'fluent', 'material'].map((skin) => {
      const a = skinData[skin].appBox || {};
      const d = skinData[skin].designBox || {};
      const fmt = (v) => (v === null || v === undefined ? '—' : String(v));
      return `| ${skin} | ${fmt(a.windowW)} / ${fmt(d.windowW)} | ${fmt(a.main && a.main.w)} / ${fmt(d.main && d.main.w)} | ${fmt(a.rules && a.rules.w)} / ${fmt(d.rules && d.rules.w)} | ${fmt(gutterOf(a))} / ${fmt(gutterOf(d))} | ${fmt(a.main && a.main.pl)} / ${fmt(d.main && d.main.pl)} | ${(skinData[skin].appliedDeviations || []).join('、') || '—'} |`;
    });
    const md = ['# Renomio 设计渲染核对', '', `- 结果：**${verdict}**`, `- 生成：\`npm run design:render\` · ${stamp()}（本地时间，脚本产物；未重跑即过期）`, '- 基准：设计 HTML 在同一浏览器、同一视口渲染后的实际矩形与底色（先应用 `design/design-baseline.json` 里的已批准偏离）', '', '| 皮肤 | 元素 | 应用（x,y w×h 底色 圆角） | 设计稿 |', '|---|---|---|---|', ...rows.map((r) => `| ${r.skin} | ${r.key} | ${r.app} | ${r.design} |`), '', '## 差值归因', '', '| 皮肤 | 窗口宽（应用/设计） | 主列宽 | 规则栏宽 | 间隔槽 | 主列左内距 | 已注入偏离 |', '|---|---|---|---|---|---|---|', ...attrRows, '', '## 已批准偏离（量设计稿前注入的覆盖）', '', '| 皮肤 | id | 覆盖 | 为什么 |', '|---|---|---|---|', ...(deviationRows.length ? deviationRows : ['| — | — | — | 无 |']), '', '## 未达标项', '', ...(failures.length ? failures.map((f) => `- ${f}`) : ['- 无'])].join('\n');

    fs.writeFileSync(path.join(OUT, 'audit.md'), md, 'utf8');
    console.log(`audit written: ${OUT} (${verdict})`);
    if (failures.length) console.log(failures.join('\n'));
    try { spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
    process.exit(failures.length ? 1 : 0);
  } finally {
    try { child.kill(); } catch {}
    try { spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
    server.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
