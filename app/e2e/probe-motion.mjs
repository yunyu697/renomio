/* 动效探针：真渲染读「每一帧会不会动」，不靠肉眼、也不占前台。
 *
 * 判据（docs/PLAN-MOTION.md 门禁层二，M1 只开这一批）：
 *   ① 抽样不失真：正常档下必须有元素真的带着非零过渡/动画（否则「全 0」这条判据是空断言）；
 *   ② 不许有元素拿布局属性做过渡（width/height/left/right/top/bottom/flex-basis/inset…）；
 *   ③ 正常档里出现的每一段时长，都必须等于 design-system 的 motion 令牌值
 *      （0 / 80 / 120 / 160 / 200 / 260 / 320 ms），字面量 150ms、420ms 这类一律算红；
 *   ④ prefers-reduced-motion: reduce 档下，全文档所有元素的过渡与动画时长必须都是 0s
 *      （出场瞬时、不做退场动画的口径就落在这条上）；
 *   ⑤ forced-colors: active 档下，令牌时长必须与正常档一致（高对比度不许把动效偷掉或放大）。
 * 矩阵：三套皮肤 × 明暗两档 × 三档动效偏好 = 18 个现场，每个现场全量扫 document 元素。
 * 用法：node e2e/probe-motion.mjs         （先 npm run build）
 */
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { withPseudoBox } from './lib/pseudo-box.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const DIST = path.join(APP_ROOT, 'dist');
const OUT = path.join(HERE, 'probe-out');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SKINS = process.env.PROBE_SKINS
  ? process.env.PROBE_SKINS.split(',').map((s) => s.trim()).filter(Boolean)
  : ['hig', 'fluent', 'material'];
const MODES = [
  { key: 'normal', reduce: 'no-preference', forced: 'none' },
  { key: 'reduce', reduce: 'reduce', forced: 'none' },
  { key: 'forced', reduce: 'no-preference', forced: 'active' },
];

/** design-system 的 motion 令牌值（秒），与 src/styles/design-system-tokens.css 对齐 */
const TOKEN_SECONDS = new Set(['0s', '0.08s', '0.12s', '0.16s', '0.2s', '0.26s', '0.32s']);

/** 规则收起态浮层（rules-peek）自带两条已登记的组件令牌（--cue-fade-ms=150ms / --cue-fade-out-ms=120ms，
 *  值在 app/design/rules-peek.tokens.json、静态门禁 test:motion 的 PROJ_DUR_VAR 里也认）。
 *  这是用户已接受的单点例外：只有 peek 内部的元素按这套值放行，别处一律走 --ds-dur-N。 */
const PEEK_SECONDS = new Set(['0s', '0.12s', '0.15s', '0.2s', '0.26s']);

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

/** 全文档动效快照：逐个元素读 computed transition/animation，另带一层 ::after（开关滑块这类只在伪元素上动） */
const SNAPSHOT = `(() => {
  const dur = (cs) => String(cs.transitionDuration || '0s').split(',').map((s) => s.trim());
  const adur = (cs) => String(cs.animationDuration || '0s').split(',').map((s) => s.trim());
  const layout = /\\b(width|height|left|right|top|bottom|inset|flex-basis|grid-template-|margin|padding)\\b/;
  const rows = [];
  const els = document.querySelectorAll('body, body *');
  els.forEach((el) => {
    const cs = getComputedStyle(el);
    const tp = String(cs.transitionProperty || '');
    const nonZero = [...dur(cs), ...adur(cs)].filter((s) => s && s !== '0s');
    const cls = el.className && typeof el.className === 'string' ? el.className : '';
    if (nonZero.length || tp !== 'all' || adur(cs).some((s) => s !== '0s')) {
      rows.push({ tag: el.tagName.toLowerCase(), cls: cls.split(/\\s+/).filter(Boolean).slice(0, 2).join('.'),
        td: dur(cs), ad: adur(cs), tp, anim: String(cs.animationName || 'none'),
        peek: String(cs.getPropertyValue('--cue-fade-ms') || '').trim() !== '' || !!el.closest('.rules-peek'),
        layoutProp: layout.test(tp.replace(/transform|opacity|color|background|box-shadow|border-color|fill|stroke/g, '')) });
    }
    if (el.matches('.switch, [role="switch"]')) {
      const after = getComputedStyle(el, '::after');
      rows.push({ tag: el.tagName.toLowerCase() + '::after', cls: cls.split(/\\s+/)[0] + '.knob',
        td: dur(after), ad: adur(after), tp: String(after.transitionProperty || ''), anim: String(after.animationName || 'none'),
        layoutProp: /\\b(left|right|width|height)\\b/.test(String(after.transitionProperty || '')) });
    }
  });
  const bodyBg = getComputedStyle(document.body).backgroundColor;
  return {
    total: els.length,
    rows,
    bodyBg,
    reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
    forced: matchMedia('(forced-colors: active)').matches,
    dark: matchMedia('(prefers-color-scheme: dark)').matches,
  };
})()`;

/**
 * 族级取样：把八个族的代表元素临时挂到页面左上角（opacity .01、fixed、不参与布局），
 * 直接读 computed 的「属性 ↔ 时长 ↔ 曲线」配对，读完整组撤掉。
 * 为什么不用现成元素：页签/分段/菜单/Toast 在某个现场不一定挂着，用真实类名造一个同款元素，
 * 拿到的仍是这份样式表渲染后的计算值（不是读源码文本）。
 */
const FAMILY_PROBE = `(() => {
  const HOST = '__motion_probe__';
  document.getElementById(HOST)?.remove();
  const host = document.createElement('div');
  host.id = HOST;
  host.style.cssText = 'position:fixed;left:10px;top:10px;display:flex;gap:6px;opacity:.01;z-index:99999';
  host.innerHTML = [
    '<button class="btn" id="mp-btn" type="button">x</button>',
    '<span class="switch" id="mp-sw"></span>',
    '<span class="checkbox on" id="mp-cb"><svg viewBox="0 0 16 16" width="8" height="8"></svg></span>',
    '<button class="drawer-tab" id="mp-tab" type="button">x</button>',
    '<button class="dw-seg-item on" id="mp-seg" type="button">x</button>',
    '<div class="popover" id="mp-pop"></div>',
    '<div class="toast" id="mp-toast">x</div>',
  ].join('');
  document.body.appendChild(host);
  const pairs = (cs) => {
    const props = String(cs.transitionProperty || 'all').split(',').map((s) => s.trim());
    const durs = String(cs.transitionDuration || '0s').split(',').map((s) => s.trim());
    const eases = String(cs.transitionTimingFunction || 'ease').split(/,(?![^(]*\\))/).map((s) => s.trim());
    const n = Math.max(props.length, durs.length);
    const out = [];
    for (let i = 0; i < n; i += 1) out.push({ prop: props[i % props.length], dur: durs[i % durs.length], ease: eases[i % eases.length] });
    return out;
  };
  const read = (sel, pseudo) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el, pseudo || null);
    return {
      pairs: pairs(cs),
      anim: String(cs.animationName || 'none'),
      animDur: String(cs.animationDuration || '0s'),
      animEase: String(cs.animationTimingFunction || 'ease'),
    };
  };
  const rootCS = getComputedStyle(document.documentElement);
  const tok = (n) => (rootCS.getPropertyValue(n) || '').trim();
  const r = document.getElementById('mp-btn').getBoundingClientRect();
  return {
    btn: read('#mp-btn'),
    swKnob: read('#mp-sw', '::after'),
    cb: read('#mp-cb'),
    cbTick: read('#mp-cb svg'),
    tab: read('#mp-tab'),
    seg: read('#mp-seg'),
    pop: read('#mp-pop'),
    toast: read('#mp-toast'),
    tokens: {
      d1: tok('--ds-dur-1'), d2: tok('--ds-dur-2'), d3: tok('--ds-dur-3'), d4: tok('--ds-dur-4'),
      standard: tok('--ds-ease-standard'), enter: tok('--ds-ease-enter'),
    },
    btnCenter: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
  };
})()`;

const seconds = (v) => {
  const m = /([\d.]+)\s*(ms|s)\b/.exec(String(v || ''));
  if (!m) return null;
  return m[2] === 'ms' ? parseFloat(m[1]) / 1000 : parseFloat(m[1]);
};
/** 曲线比较只比数字序列：`cubic-bezier(.2,0,0,1)` 与 `cubic-bezier(0.2, 0, 0, 1)` 是同一个值 */
const curveNums = (v) => ((String(v || '').match(/-?\d*\.?\d+/g) || []).map(Number).join(','));

const out = { ranAt: new Date().toISOString(), cells: [], checks: [] };
const check = (name, ok, detail) => {
  out.checks.push({ layer: 'motion', name, ok: !!ok, detail });
  return !!ok;
};

async function run() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('找不到 Chromium 内核浏览器');
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('dist 不存在，先 npm run build');

  const httpPort = await pickPort(4730);
  const cdpPort = await pickPort(9860);
  const server = await serveDist(httpPort);
  const udd = path.join(os.tmpdir(), `renomio-motion-${process.pid}`);
  const log = fs.openSync(path.join(OUT, 'browser-motion.log'), 'w');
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
    const media = (mode, dark) => send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-reduced-motion', value: mode.reduce },
        { name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' },
        { name: 'forced-colors', value: mode.forced },
      ],
    });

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

    const boot = async (dark) => {
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await media(MODES[0], dark);
      await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?lang=zh-CN&theme=${dark ? 'dark' : 'light'}` });
      await waitFor(`document.querySelector('.win')`, '首屏');
      await sleep(700);
    };

    for (const skin of SKINS) {
      for (const dark of [false, true]) {
        await boot(dark);
        await setSkin(skin);
        // 造一点行数据，让表格行与状态区的过渡也进入分母
        await evaluate(`(() => {
          const files = window.__E2E__.files;
          const stamp = { size: 4096, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 };
          ['D:\\\\mo\\\\甲.jpg', 'D:\\\\mo\\\\乙.jpg', 'D:\\\\mo\\\\丙.jpg'].forEach((p) => files.push({ ...stamp, path: p }));
          return true;
        })()`);
        await evaluate(`window.__E2E__.emitDrag('drop', ['D:\\\\mo\\\\甲.jpg','D:\\\\mo\\\\乙.jpg','D:\\\\mo\\\\丙.jpg'])`);
        await waitFor(`document.querySelectorAll('.trow').length >= 3`, '三行数据');
        await sleep(400);
        // 开关是唯一在伪元素上动的控件，切进设置把它摆出来
        await evaluate(`document.querySelector('[data-testid="titlebar-settings"]')?.click()`);
        await waitFor(`document.querySelector('.drawer.settings-dialog')`, '设置抽屉（取样）');
        await sleep(500);

        for (const mode of MODES) {
          await media(mode, dark);
          await sleep(320);
          const snap = await evaluate(SNAPSHOT);
          out.cells.push({ skin, theme: dark ? 'dark' : 'light', mode: mode.key, total: snap.total, moving: snap.rows.length, bodyBg: snap.bodyBg, reduce: snap.reduce, forced: snap.forced });
          const tag = `${skin}/${dark ? 'dark' : 'light'}/${mode.key}`;

          // ① 抽样不失真（正常档必须真的有在动的东西）
          if (mode.key === 'normal') {
            check(`${tag} 抽样有动效对象`, snap.rows.length >= 5, `带过渡/动画的元素 ${snap.rows.length} / ${snap.total}`);
          }
          // ② 不许布局动画
          const layoutHits = snap.rows.filter((r) => r.layoutProp);
          check(`${tag} 无布局属性过渡`, layoutHits.length === 0,
            layoutHits.length ? layoutHits.slice(0, 6).map((r) => `${r.tag}.${r.cls}:${r.tp}`).join(' | ') : '0 处');
          // ③ 时长必须等于令牌值（正常档与 forced 档同一套）
          if (mode.key !== 'reduce') {
            const allowed = (r) => (r.peek ? PEEK_SECONDS : TOKEN_SECONDS);
            const bad = snap.rows.flatMap((r) => [...r.td, ...r.ad].filter((s) => s && s !== '0s' && !allowed(r).has(s))
              .map((s) => `${r.tag}.${r.cls}:${s}`));
            check(`${tag} 时长全为令牌值`, bad.length === 0, bad.length ? bad.slice(0, 6).join(' | ') : '0 处非令牌时长');
            check(`${tag} 动效偏好生效`, snap.reduce === false && snap.forced === (mode.key === 'forced'),
              `reduce=${snap.reduce} forced=${snap.forced}`);
          }
          // ④ reduce 档全归零
          if (mode.key === 'reduce') {
            const live = snap.rows.flatMap((r) => [...r.td, ...r.ad].filter((s) => s && s !== '0s')
              .map((s) => `${r.tag}.${r.cls}:${s}`));
            check(`${tag} reduce 档全归零`, live.length === 0 && snap.reduce === true,
              live.length ? live.slice(0, 8).join(' | ') : `0 处仍在动（reduce=${snap.reduce}）`);
          }
        }
        // ⑥ 族级判据（M2 八族）：悬停/聚焦、按下、开关、复选、页签、分段、菜单、Toast
        {
          await media(MODES[0], dark); // 族级读数必须在正常档（reduce 档全归零，读不出值）
          await sleep(220);
          const tag = `${skin}/${dark ? 'dark' : 'light'}/family`;
          const fam = await evaluate(FAMILY_PROBE);
          const tokSec = (k) => seconds(fam.tokens[k]);
          const pairOf = (node, prop) => (node && node.pairs.find((p) => p.prop === prop)) || null;
          const durOk = (node, prop, tokKey) => {
            const p = pairOf(node, prop);
            if (!p) return { ok: false, why: `无 ${prop} 过渡` };
            return { ok: seconds(p.dur) === tokSec(tokKey), why: `${prop}=${p.dur}（应 ${fam.tokens[tokKey]}）` };
          };

          const h1 = durOk(fam.btn, 'background-color', 'd2');
          const h2 = durOk(fam.btn, 'border-color', 'd2');
          check(`${tag} 悬停背景色过渡=dur-2`, h1.ok, h1.why);
          check(`${tag} 悬停描边过渡=dur-2`, h2.ok, h2.why);

          // 按下：真按下去读（左键按下 → 读 computed → 松开），不靠读源码文本
          await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: fam.btnCenter.x, y: fam.btnCenter.y, button: 'left', clickCount: 1 });
          await sleep(60);
          const pressed = await evaluate(`(() => { const el = document.getElementById('mp-btn'); if (!el) return null; const cs = getComputedStyle(el); return { active: el.matches(':active'), dur: String(cs.transitionDuration || '0s'), transform: String(cs.transform || 'none') }; })()`);
          await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: fam.btnCenter.x, y: fam.btnCenter.y, button: 'left', clickCount: 1 });
          const pressDurs = pressed ? pressed.dur.split(',').map((s) => seconds(s)).filter((n) => n !== null && n > 0) : [];
          check(`${tag} 按下过渡收窄=dur-1`,
            !!pressed && pressed.active === true && pressDurs.length > 0 && pressDurs.every((n) => n === tokSec('d1')),
            pressed ? `active=${pressed.active} 时长=${pressed.dur}（应 ${fam.tokens.d1}）` : '探针按钮不在场');

          const s1 = durOk(fam.swKnob, 'transform', 'd1');
          check(`${tag} 开关旋钮位移=dur-1`, s1.ok, s1.why);

          const c1 = durOk(fam.cb, 'background-color', 'd2');
          const tickOk = !!fam.cbTick && fam.cbTick.anim === 'check-in' && seconds(fam.cbTick.animDur) === tokSec('d2');
          check(`${tag} 复选底槽=dur-2`, c1.ok, c1.why);
          check(`${tag} 复选勾形进场 check-in=dur-2`, tickOk, fam.cbTick ? `anim=${fam.cbTick.anim} ${fam.cbTick.animDur}` : '勾形不在场');

          const t1 = durOk(fam.tab, 'color', 'd4');
          check(`${tag} 页签颜色过渡=dur-4`, t1.ok, t1.why);

          const g1 = durOk(fam.seg, 'background-color', 'd4');
          check(`${tag} 分段选中底槽=dur-4`, g1.ok, g1.why);

          const m1 = !!fam.pop && fam.pop.anim === 'menu-in' && seconds(fam.pop.animDur) === tokSec('d3')
            && curveNums(fam.pop.animEase) === curveNums(fam.tokens.enter);
          check(`${tag} 气泡菜单进场 menu-in=dur-3`, m1, fam.pop ? `anim=${fam.pop.anim} ${fam.pop.animDur} ${fam.pop.animEase}` : '气泡不在场');

          const k1 = !!fam.toast && fam.toast.anim === 'toast-in' && seconds(fam.toast.animDur) === tokSec('d3')
            && curveNums(fam.toast.animEase) === curveNums(fam.tokens.enter);
          check(`${tag} Toast 进场 toast-in=dur-3`, k1, fam.toast ? `anim=${fam.toast.anim} ${fam.toast.animDur} ${fam.toast.animEase}` : 'Toast 不在场');

          await evaluate(`document.getElementById('__motion_probe__')?.remove()`);
        }
        // ⑦ 容器族（M3）：抽屉、对话框+遮罩、检查器折叠、行出现、行状态。
        // 与族级不同，这里不造假元素：逐个真实打开 / 真实点击，读真容器的 computed。
        {
          await media(MODES[0], dark); // 容器读数同样必须在正常档
          await sleep(220);
          const tag = `${skin}/${dark ? 'dark' : 'light'}/container`;
          const tokNow = await evaluate(`(() => {
            const cs = getComputedStyle(document.documentElement);
            const g = (n) => (cs.getPropertyValue(n) || '').trim();
            return { d2: g('--ds-dur-2'), d3: g('--ds-dur-3'), d4: g('--ds-dur-4'), d5: g('--ds-dur-5'), enter: g('--ds-ease-enter') };
          })()`);
          const animOf = (sel) => evaluate(`(() => {
            const el = document.querySelector(${JSON.stringify(sel)});
            if (!el) return null;
            const cs = getComputedStyle(el);
            return {
              name: String(cs.animationName || 'none'),
              dur: String(cs.animationDuration || '0s'),
              ease: String(cs.animationTimingFunction || 'ease'),
            };
          })()`);
          const animOk = (node, wantName, tokKey, wantCurve) => {
            if (!node) return { ok: false, why: '容器不在场' };
            const durOk2 = seconds(node.dur) === seconds(tokNow[tokKey]);
            const curveOk = !wantCurve || curveNums(node.ease) === curveNums(tokNow[wantCurve]);
            return {
              ok: node.name === wantName && durOk2 && curveOk,
              why: `anim=${node.name} ${node.dur} ${node.ease}（应 ${wantName} ${tokNow[tokKey]}${wantCurve ? ` ${tokNow[wantCurve]}` : ''}）`,
            };
          };

          // ① 抽屉：设置窗此刻是真实打开着的
          const drawerNode = await animOf('.drawer.settings-dialog');
          const drawer = animOk(drawerNode, 'drawer-in', 'd4', 'enter');
          check(`${tag} 抽屉进场 drawer-in=dur-4`, drawer.ok, drawer.why);

          // ② 遮罩：同一个真实弹层的遮罩层
          const maskNode = await animOf('.modal-mask.settings-mask');
          const mask = animOk(maskNode, 'mask-in', 'd5');
          check(`${tag} 遮罩进场 mask-in=dur-5`, mask.ok, mask.why);

          // ③ 对话框：真开一次方案库（.dialog 容器），读它自己的入场
          await evaluate(`document.querySelector('[data-testid="settings-close"]')?.click()`);
          await waitFor(`!document.querySelector('.drawer.settings-dialog')`, '设置关闭（容器族）');
          await sleep(220);
          await evaluate(`document.querySelector('[data-testid="nav-plan"]')?.click()`);
          await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库对话框');
          await sleep(60);
          const dialogNode = await animOf('[data-testid="plans-dialog"]');
          const dialog = animOk(dialogNode, 'dialog-in', 'd5', 'enter');
          // 入场形态从 CSSOM 读（确定性）：对话框必须「从 98% 放大 + 淡入」，行出现只淡入不位移，
          // 检查器从下方 4px 抬起——按族核形态，不靠截图猜。
          const kf = await evaluate(`(() => {
            const find = (name) => {
              for (const sheet of document.styleSheets) {
                let rules;
                try { rules = sheet.cssRules; } catch { continue; }
                for (const r of rules) if (r.type === 7 && r.name === name) return [...r.cssRules].map((f) => ({ key: f.keyText, transform: f.style.transform || '', opacity: f.style.opacity || '' }));
              }
              return null;
            };
            return { dialog: find('dialog-in'), row: find('row-in'), panel: find('panel-in') };
          })()`);
          const firstFrame = (k) => (k && k.length ? k[0] : null);
          const dFirst = firstFrame(kf && kf.dialog);
          const dialogShape = !!dFirst && /scale\(\s*0?\.98\s*\)/.test(dFirst.transform) && dFirst.opacity === '0';
          check(`${tag} 对话框进场 dialog-in=dur-5 且从 98% 放大`, dialog.ok && dialogShape,
            `${dialog.why}；首帧=${dFirst ? `${dFirst.transform} / opacity ${dFirst.opacity}` : '无 @keyframes dialog-in'}`);
          await evaluate(`document.querySelector('[data-testid="plans-dialog"]')?.closest('.modal-mask')?.click()`);
          await waitFor(`!document.querySelector('[data-testid="plans-dialog"]')`, '方案库关闭（容器族）');
          await sleep(200);

          // ④ 检查器折叠/展开：真开一次、真点两下，两次读数必须同值（同一族不允许开一套收一套）
          // 检查器只在 inspector.open 时才渲染，先按真实入口把它打开
          if (!(await evaluate(`Boolean(document.querySelector('[data-testid="inspector"]'))`))) {
            await evaluate(`document.querySelector('[data-testid="inspector-toggle"]')?.click()`);
            await waitFor(`document.querySelector('[data-testid="inspector"]')`, '检查器打开（容器族）');
            await sleep(200);
          }
          const inspIdle = await animOf('.inspector-drawer');
          await evaluate(`document.querySelector('[data-testid="inspector-collapse"]')?.click()`);
          await sleep(180);
          const inspCollapsed = await animOf('.inspector-drawer');
          const bodyGone = await evaluate(`!document.querySelector('[data-testid="inspector-body"]')`);
          await evaluate(`document.querySelector('[data-testid="inspector-collapse"]')?.click()`);
          await sleep(180);
          const inspOpen = await animOf('.inspector-drawer');
          const insp = animOk(inspOpen, 'panel-in', 'd4', 'enter');
          const inspSame = !!inspIdle && !!inspCollapsed && inspIdle.name === inspCollapsed.name
            && seconds(inspIdle.dur) === seconds(inspCollapsed.dur);
          const pFirst = firstFrame(kf && kf.panel);
          const panelShape = !!pFirst && /translateY\(\s*4px\s*\)/.test(pFirst.transform) && pFirst.opacity === '0';
          check(`${tag} 检查器展开 panel-in=dur-4 且从下方 4px 抬起`, insp.ok && panelShape,
            `${insp.why}；首帧=${pFirst ? `${pFirst.transform} / opacity ${pFirst.opacity}` : '无 @keyframes panel-in'}`);
          check(`${tag} 检查器折叠不做高度动画且两态同值`, inspSame && bodyGone === true,
            `折叠前=${inspIdle?.name}/${inspIdle?.dur} 折叠后=${inspCollapsed?.name}/${inspCollapsed?.dur} 折叠时正文已卸载=${bodyGone}`);
          // ⑤ 行出现：真实的三行数据
          const rowNode = await animOf('.trow');
          const rowIn = animOk(rowNode, 'row-in', 'd3', 'enter');
          const rFirst = firstFrame(kf && kf.row);
          const rowShape = !!rFirst && rFirst.transform === '' && rFirst.opacity === '0';
          check(`${tag} 行出现 row-in=dur-3 且只淡入不位移`, rowIn.ok && rowShape,
            `${rowIn.why}；首帧=${rFirst ? `${rFirst.transform || '无位移'} / opacity ${rFirst.opacity}` : '无 @keyframes row-in'}`);

          // ⑥ 行状态：点选一行，读「真正画底色那一层」有没有 120ms 过渡（皮肤换的是层，不是判据）
          await evaluate(`document.querySelector('.trow')?.click()`);
          await sleep(160);
          const rowState = await evaluate(`(() => {
            const row = document.querySelector('.trow');
            if (!row) return null;
            const layer = (name, cs) => ({
              name,
              bg: String(cs.backgroundColor || ''),
              props: String(cs.transitionProperty || '').split(',').map((s) => s.trim()),
              durs: String(cs.transitionDuration || '0s').split(',').map((s) => s.trim()),
            });
            return { self: layer('self', getComputedStyle(row)), before: layer('before', getComputedStyle(row, '::before')) };
          })()`);
          const opaque = (c) => c && !/^(transparent|rgba?\(0, 0, 0, 0\))$/.test(c.bg.trim());
          const painted = rowState ? (opaque(rowState.self) ? rowState.self : (opaque(rowState.before) ? rowState.before : null)) : null;
          const paintedIdx = painted ? painted.props.indexOf('background-color') : -1;
          const paintedDur = paintedIdx >= 0 ? seconds(painted.durs[paintedIdx < painted.durs.length ? paintedIdx : 0]) : null;
          check(`${tag} 行状态底色过渡=dur-2`,
            !!painted && paintedIdx >= 0 && paintedDur === seconds(tokNow.d2),
            painted ? `底色层=${painted.name} bg=${painted.bg} 时长=${paintedIdx >= 0 ? painted.durs[paintedIdx] : '无 background-color'}` : '行底色层不全在场');
        }
        // ⑧ 过程族（M4）：拖放线索 + 空态切换。全部走真实入口、真实指针与真实拖拽事件，
        //    不造假元素；形态从 CSSOM 的 @keyframes 首帧读，时长/曲线读 computed。
        {
          await media(MODES[0], dark);
          await sleep(200);
          const tag = `${skin}/${dark ? 'dark' : 'light'}/process`;
          const tok = await evaluate(`(() => {
            const cs = getComputedStyle(document.documentElement);
            const g = (n) => (cs.getPropertyValue(n) || '').trim();
            return { d2: g('--ds-dur-2'), d3: g('--ds-dur-3'), d4: g('--ds-dur-4') };
          })()`);
          const nodeOf = (sel) => evaluate(`(() => {
            const el = document.querySelector(${JSON.stringify(sel)});
            if (!el) return null;
            const cs = getComputedStyle(el);
            return {
              props: String(cs.transitionProperty || 'none').split(',').map((s) => s.trim()),
              durs: String(cs.transitionDuration || '0s').split(',').map((s) => s.trim()),
              eases: String(cs.transitionTimingFunction || 'ease').split(/,(?![^()]*\\))/).map((s) => s.trim()),
              anim: String(cs.animationName || 'none'),
              adur: String(cs.animationDuration || '0s'),
              transform: String(cs.transform || 'none'),
            };
          })()`);
          const transAt = (node, prop) => {
            if (!node) return null;
            const i = node.props.indexOf(prop);
            if (i < 0) return null;
            return { dur: node.durs[Math.min(i, node.durs.length - 1)], ease: node.eases[Math.min(i, node.eases.length - 1)] };
          };
          const kfFirst = await evaluate(`(() => {
            const want = ['overlay-in', 'dropline-in', 'empty-in'];
            const out = {};
            for (const sheet of document.styleSheets) {
              let rules;
              try { rules = sheet.cssRules; } catch { continue; }
              for (const r of rules) {
                if (r.type !== 7 || !want.includes(r.name)) continue;
                const f = r.cssRules[0];
                out[r.name] = { transform: String(f.style.transform || ''), opacity: String(f.style.opacity || '') };
              }
            }
            return out;
          })()`);

          // ① 规则卡落点：真实 dragstart + dragover。浮层皮肤下规则面板默认收着，
          //    先按工具栏入口打开，再用真实菜单建两条规则——不造假节点。
          if (!(await evaluate(`Boolean(document.querySelector('[data-testid="add-rule"]'))`))) {
            await evaluate(`document.querySelector('[data-testid="open-rules"]')?.click()`);
            await waitFor(`document.querySelector('[data-testid="add-rule"]')`, '规则面板（过程族）');
            await sleep(280);
          }
          let cardCount = await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`);
          for (let guard = 0; cardCount < 2 && guard < 3; guard += 1) {
            await evaluate(`document.querySelector('[data-testid="add-rule"]')?.click()`);
            await waitFor(`document.querySelector('[data-testid="rule-type-replace"]')`, '规则类型菜单');
            await evaluate(`document.querySelector('[data-testid="rule-type-replace"]')?.click()`);
            await sleep(220);
            cardCount = await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`);
          }
          const dragCards = await evaluate(`(() => {
            const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
            if (cards.length < 2) return { ok: false, n: cards.length };
            cards[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true }));
            cards[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true }));
            return { ok: true, n: cards.length };
          })()`);
          await sleep(140);
          const dropped = await evaluate(`document.querySelector('[data-testid="rule-card"][data-drag-over="true"]') !== null`);
          dragCards.ok = dragCards.ok && dropped;
          const dropCard = await nodeOf('[data-testid="rule-card"][data-drag-over="true"]');
          const cardBg = transAt(dropCard, 'background-color');
          const cardBorder = transAt(dropCard, 'border-color');
          const cardHit = cardBg || cardBorder;
          check(`${tag} 规则卡落点底色过渡=dur-2`,
            dragCards.ok && !!cardHit && seconds(cardHit.dur) === seconds(tok.d2),
            `落点命中=${dragCards.ok}（卡数 ${dragCards.n}）底色=${cardBg ? cardBg.dur : '无 background-color 过渡'} 描边=${cardBorder ? cardBorder.dur : '无 border-color 过渡'}`);
          await evaluate(`(() => {
            const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
            cards[0]?.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
            return true;
          })()`);
          await sleep(120);

          // ② 越界遮罩：真实 tauri 拖入事件（mock 后端同一个通道）
          await evaluate(`window.__E2E__.emitDrag('enter', ['D:\\\\mo\\\\甲.jpg'])`);
          await sleep(150);
          const overlay = await nodeOf('.drop-overlay');
          const oFirst = kfFirst['overlay-in'];
          const overlayOk = !!overlay && overlay.anim === 'overlay-in'
            && seconds(overlay.adur) === seconds(tok.d3)
            && !!oFirst && oFirst.transform === '' && oFirst.opacity === '0';
          check(`${tag} 越界遮罩 overlay-in=dur-3 且只淡入`, overlayOk,
            `anim=${overlay ? `${overlay.anim} ${overlay.adur}` : '遮罩不在场'}；首帧=${oFirst ? `${oFirst.transform || '无位移'} / opacity ${oFirst.opacity}` : '无 @keyframes overlay-in'}`);
          await evaluate(`window.__E2E__.emitDrag('leave', [])`);
          await sleep(150);

          // ③ 落点线：真实按下行首 → 真实移动 → 读数 → 松开
          const lineReady = await evaluate(`(() => {
            const rows = [...document.querySelectorAll('.trow')];
            if (rows.length < 3) return null;
            const a = rows[0].getBoundingClientRect();
            const c = rows[2].getBoundingClientRect();
            return { ax: a.left + a.width / 2, ay: a.top + a.height / 2, cx: c.left + c.width / 2, cy: c.top + c.height / 2 };
          })()`);
          let lineNode = null;
          let dFirst = null;
          if (lineReady) {
            await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: lineReady.ax, y: lineReady.ay, button: 'left', buttons: 1, clickCount: 1 });
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: lineReady.ax, y: lineReady.ay + 10, button: 'left', buttons: 1 });
            await sleep(90);
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: lineReady.cx, y: lineReady.cy, button: 'left', buttons: 1 });
            await sleep(160);
            lineNode = await nodeOf('[data-testid="drop-line"]');
            dFirst = kfFirst['dropline-in'];
            await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: lineReady.cx, y: lineReady.cy, button: 'left', buttons: 0, clickCount: 1 });
            await sleep(160);
          }
          const lineOk = !!lineNode && lineNode.anim === 'dropline-in'
            && seconds(lineNode.adur) === seconds(tok.d2)
            && !!dFirst && dFirst.transform === '' && dFirst.opacity === '0';
          check(`${tag} 落点线 dropline-in=dur-2 且只淡入`, lineOk,
            lineNode ? `anim=${lineNode.anim} ${lineNode.adur}；首帧=${dFirst ? `${dFirst.transform || '无位移'} / opacity ${dFirst.opacity}` : '无 @keyframes dropline-in'}` : '落点线不在场（行数不足或拖拽未起）');

          // ④ 边缘提示：收起态提示线只在「面板没固定、浮层没展开」时可见，先按真实入口切到收起态；
          //    指针再用 CDP 真移到热区上，读它自己的位移过渡。
          //    注意 open 是 class（`rules-peek open`）不是 data 属性——1.9.8 之前这里读的是不存在的
          //    `data-open`，等于永远判「没展开」，上一段拖拽若把指针留在热区（进区 200ms 自动展开）
          //    就会读到展开态的 120ms 淡出时长，和 dur-4 对不上而假红。改为读 classList，并把指针
          //    先挪开等它真收起；进区后读数一律在 200ms 展开计时之内完成。
          const peekState = () => evaluate(`(() => {
            const peek = document.querySelector('[data-testid="rules-peek"]');
            return { cue: !!document.querySelector('[data-testid="rules-cue"]'), open: !!peek && peek.classList.contains('open') };
          })()`);
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 240, y: 300, buttons: 0 });
          for (let guard = 0; guard < 6; guard += 1) {
            const state = await peekState();
            if (state.cue && !state.open) break;
            if (!state.cue) {
              await evaluate(`document.querySelector('[data-testid="open-rules"]')?.click()`);
              await sleep(360);
              await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 240, y: 300, buttons: 0 });
            }
            await sleep(240);
          }
          const edge = await evaluate(`(() => {
            const el = document.querySelector('[data-testid="rules-edge"]');
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 200) };
          })()`);
          let cue = null;
          let cueEnd = 'none';
          let armed = false;
          let openAtRead = false;
          if (edge) {
            // 进区 200ms 后会自动展开（`rules-peek open`），展开态提示线走的是 120ms 淡出时长。
            // 读数必须在展开之前完成：先 70ms 取一次，若已展开说明上一拍指针仍停在热区，
            // 挪开等收起再重来一次（最多两次），两次都展开才判红——那是产品真的提前展开了。
            for (let attempt = 0; attempt < 2; attempt += 1) {
              await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: edge.x, y: edge.y, buttons: 0 });
              await sleep(attempt === 0 ? 70 : 55);
              armed = await evaluate(`document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-armed') === 'true'`);
              openAtRead = await evaluate(`document.querySelector('[data-testid="rules-peek"]')?.classList.contains('open') === true`);
              cue = await nodeOf('[data-testid="rules-cue"]');
              if (!openAtRead) break;
              await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 240, y: 300, buttons: 0 });
              await sleep(420);
            }
            // 位移是 dur-4（200ms），取完读数时还在路上——终值要等它走完再读，别拿中途矩阵当结果
            await sleep(320);
            cueEnd = await evaluate(`(() => {
              const el = document.querySelector('[data-testid="rules-cue"]');
              return el ? String(getComputedStyle(el).transform || 'none').trim() : '不在场';
            })()`);
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 240, y: 300, buttons: 0 });
            await sleep(320);
          }
          const cueMove = transAt(cue, 'transform');
          const cueOk = armed && !openAtRead && !!cueMove && seconds(cueMove.dur) === seconds(tok.d4)
            && /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/.test(cueEnd);
          check(`${tag} 边缘提示位移过渡=dur-4 且到位归零`, cueOk,
            `armed=${armed} 读数时已展开=${openAtRead} 位移过渡=${cueMove ? cueMove.dur : '无 transform 过渡'} 到位 transform=${cueEnd}`);

          // ⑤ 空态切换：真实「清空」入口 → 读空态进场 → 再回填
          await evaluate(`document.querySelector('[data-testid="clear-all"]')?.click()`);
          await waitFor(`document.querySelector('[data-testid="clear-ok"]')`, '清空确认');
          await evaluate(`document.querySelector('[data-testid="clear-ok"]')?.click()`);
          await waitFor(`document.querySelector('[data-testid="table-empty"]')`, '空态');
          await sleep(90);
          const empty = await nodeOf('[data-testid="table-empty"]');
          const eFirst = kfFirst['empty-in'];
          const emptyOk = !!empty && empty.anim === 'empty-in'
            && seconds(empty.adur) === seconds(tok.d3)
            && !!eFirst && eFirst.transform === '' && eFirst.opacity === '0';
          check(`${tag} 空态进场 empty-in=dur-3 且只淡入`, emptyOk,
            `anim=${empty ? `${empty.anim} ${empty.adur}` : '空态不在场'}；首帧=${eFirst ? `${eFirst.transform || '无位移'} / opacity ${eFirst.opacity}` : '无 @keyframes empty-in'}`);
          const exclusive = await evaluate(`(() => ({
            rows: document.querySelectorAll('.trow').length,
            empty: document.querySelectorAll('[data-testid="table-empty"]').length,
          }))()`);
          check(`${tag} 空态与表体互斥`, exclusive.rows === 0 && exclusive.empty === 1,
            `清空后 行=${exclusive.rows} 空态=${exclusive.empty}`);
          await evaluate(`(() => {
            const stamp = { size: 4096, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 };
            ['D:\\\\mo\\\\甲.jpg', 'D:\\\\mo\\\\乙.jpg', 'D:\\\\mo\\\\丙.jpg'].forEach((p) => {
              if (!window.__E2E__.files.some((f) => f.path === p)) window.__E2E__.files.push({ ...stamp, path: p });
            });
            return true;
          })()`);
          await evaluate(`window.__E2E__.emitDrag('drop', ['D:\\\\mo\\\\甲.jpg','D:\\\\mo\\\\乙.jpg','D:\\\\mo\\\\丙.jpg'])`);
          await sleep(320);
        }
        // ⑨ 开关旋钮几何（回归门禁）：族级只核对时长，几何坏掉照样绿——1.9.0 把旋钮位移
        //    从「过渡 left」改成「过渡 transform」时漏删 .on::after 的 left，两个位移叠加，
        //    旋钮被顶到凹槽外（1.9.0–1.9.3 全部带病，用户一眼看出来，门禁一条没红）。
        //    这一层读真开关的 track 矩形与 ::after 的 left/top/width/height + matrix，量三件事：
        //    整颗旋钮落在槽内、端点留白 = --sw-pad、上下留白 = --sw-pad。
        {
          const tag = `${skin}/${dark ? 'dark' : 'light'}/knob`;
          const knobs = await evaluate(withPseudoBox(`
            const px = (v) => parseFloat(v) || 0;
            const out = [];
            for (const el of document.querySelectorAll('.switch')) {
              const cs = getComputedStyle(el);
              // 旋钮真实框走 pseudoBox（宿主 + left/top + ::after 矩阵），不再在这里手拼一份
              const kb = pseudoBox(el, 'after');
              if (!kb) continue;
              const t = el.getBoundingClientRect();
              out.push({
                id: (el.getAttribute('data-testid') || el.className || 'switch').toString().slice(0, 40),
                on: el.classList.contains('on'),
                pad: px(cs.getPropertyValue('--sw-pad')),
                track: { l: t.left, t: t.top, r: t.right, b: t.bottom },
                knob: { l: kb.l, t: kb.t, w: kb.w, h: kb.h },
              });
            }
            return out;
          `));
          const TOL = 0.75; // 亚像素取整容差
          const leftGap = (k) => k.knob.l - k.track.l;
          const rightGap = (k) => k.track.r - (k.knob.l + k.knob.w);
          const fmt = (k) => `${k.id}:${k.on ? 'on' : 'off'} 旋钮 ${(k.knob.l - k.track.l).toFixed(2)}~${(k.track.r - k.knob.l - k.knob.w).toFixed(2)}（端点留白，左~右）`;
          const outside = (knobs || []).filter((k) => k.knob.l < k.track.l - TOL
            || k.knob.l + k.knob.w > k.track.r + TOL
            || k.knob.t < k.track.t - TOL
            || k.knob.t + k.knob.h > k.track.b + TOL);
          check(`${tag} 旋钮完整落在槽内`, !!knobs && knobs.length > 0 && outside.length === 0,
            !knobs || !knobs.length ? '页面上一个真开关都没有（选择器失效或界面没切对）'
              : outside.length ? outside.map((k) => `${k.id}:${k.on ? 'on' : 'off'} 左留白 ${leftGap(k).toFixed(2)} 右留白 ${rightGap(k).toFixed(2)}（槽宽 ${(k.track.r - k.track.l).toFixed(1)}，旋钮 ${k.knob.w.toFixed(1)}）`).join(' | ')
                : `${knobs.length} 个开关全部在槽内`);

          const padBad = (knobs || []).filter((k) => Math.abs((k.on ? rightGap(k) : leftGap(k)) - k.pad) > TOL);
          check(`${tag} 端点留白=--sw-pad`, !!knobs && knobs.length > 0 && padBad.length === 0,
            padBad.length ? padBad.map((k) => `${k.id}:${k.on ? 'on' : 'off'} 留白 ${(k.on ? rightGap(k) : leftGap(k)).toFixed(2)}（应 ${k.pad}）`).join(' | ')
              : `${knobs.length} 个开关端点留白一致（${knobs[0] ? knobs[0].pad : '?'}px）`);

          const vBad = (knobs || []).filter((k) => Math.abs((k.knob.t - k.track.t) - k.pad) > TOL
            || Math.abs((k.track.b - k.knob.t - k.knob.h) - k.pad) > TOL);
          check(`${tag} 旋钮垂直居中`, !!knobs && knobs.length > 0 && vBad.length === 0,
            vBad.length ? vBad.map((k) => `${k.id} 上留白 ${(k.knob.t - k.track.t).toFixed(2)} 下留白 ${(k.track.b - k.knob.t - k.knob.h).toFixed(2)}（应 ${k.pad}）`).join(' | ')
              : `${knobs.length} 个开关上下留白 = ${knobs[0] ? knobs[0].pad : '?'}px`);
          if (!knobs || !knobs.length) check(`${tag} 采样口在不在`, false, '没有一个 .switch 可采样，本层等于没跑');
        }
        // ⑩ 进行态族（1.9.8）：跑多目录的进度轨 + 当前目录行。
        //    1.9.7 只把这一族做进了 E2E（A-93～95），矩阵里一直没有它，于是
        //    「强制色档下只靠底色/渐变表达的进行态会不会整段自失明」这条没人问过。
        //    这里真开方案库、真选三个目录、真点执行，三个动效档各跑一遍真批量，
        //    逐帧读轨、填充、当前目录行的 computed（不造任何假元素）。
        {
          const tag = `${skin}/${dark ? 'dark' : 'light'}/running`;
          await evaluate(`document.querySelector('[data-testid="settings-close"]')?.click()`);
          await waitFor(`!document.querySelector('.drawer.settings-dialog')`, '设置关闭（进行态族）');
          await sleep(200);

          const planName = `MO-${skin}-${dark ? 'd' : 'l'}`;

          /* 这一族要的是「有可执行条目」的起点，而前面的族会在规则链里留下空查找规则
             （整链把每行都判成不可执行）。先把链真切空到 0 条，再真加一条替换规则并写成有效值。 */
          for (let i = 0; i < 6; i += 1) {
            if (await evaluate(`Boolean(document.querySelector('[data-testid="add-rule"]'))`)) break;
            await evaluate(`document.querySelector('[data-testid="open-rules"]')?.click()`);
            await sleep(380);
          }
          if (!(await evaluate(`Boolean(document.querySelector('[data-testid="add-rule"]'))`))) {
            throw new Error('规则面板没打开（进行态族）');
          }
          const chainN = () => evaluate(`Number((document.querySelector('.rules .panel-title .n')?.textContent || '0').trim()) || 0`);
          if ((await chainN()) > 0) {
            await evaluate(`document.querySelector('[data-testid="clear-rules"]')?.click()`);
            await waitFor(`document.querySelector('[data-testid="rules-clear-apply"]')`, '清空规则确认（进行态族）', 4000);
            await evaluate(`document.querySelector('[data-testid="rules-clear-apply"]')?.click()`);
            await waitFor(`Number((document.querySelector('.rules .panel-title .n')?.textContent || '0').trim()) === 0`, '规则链清空到 0 条', 5000);
          }
          const menuOpen = () => evaluate(`Boolean(document.querySelector('[data-testid="rule-type-replace"]'))`);
          if (!(await menuOpen())) {
            for (let i = 0; i < 3 && !(await menuOpen()); i += 1) {
              await evaluate(`document.querySelector('[data-testid="add-rule"]')?.click()`);
              await sleep(340);
            }
          }
          if (!(await menuOpen())) throw new Error('规则菜单打不开（进行态族）');
          await evaluate(`document.querySelector('[data-testid="rule-type-replace"]')?.click()`);
          await waitFor(`Number((document.querySelector('.rules .panel-title .n')?.textContent || '0').trim()) === 1`, '规则链里有 1 条替换规则', 5000);
          // 展开这张卡，把「查找 / 替换」写成有效值（原生 setter + input，别绕开受控输入）
          if (!(await evaluate(`Boolean(document.querySelector('[data-testid="replace-find"]'))`))) {
            await evaluate(`document.querySelector('[data-testid="rule-card"][data-rule-type="replace"]')?.click()`);
            await sleep(340);
          }
          const filled = await evaluate(`(() => {
            const set = (testid, value) => {
              const el = document.querySelector('[data-testid="' + testid + '"]');
              if (!el) return false;
              const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
              setter.call(el, value);
              el.dispatchEvent(new Event('input', { bubbles: true }));
              return true;
            };
            const a = set('replace-find', 'f');
            const b = set('replace-with', 'r');
            return { find: a, with: b, value: (document.querySelector('[data-testid="replace-find"]')?.value || '') };
          })()`);
          await sleep(260);
          if (!filled.find || filled.value !== 'f') throw new Error(`替换规则字段没填上：${JSON.stringify(filled)}`);

          /** 每个动效档跑之前把 mock 盘面铺回原名：执行会改名，第二遍就没东西可改了 */
          const seed = () => evaluate(`(() => {
            const B = String.fromCharCode(92);
            const st = window.__E2E__;
            const stamp = { size: 2048, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 };
            const dirs = [1, 2, 3].map((i) => 'D:' + B + 'mo' + B + 'pr' + i);
            const dirMap = {};
            for (const dir of dirs) {
              const kids = [];
              for (let k = 1; k <= 6; k += 1) {
                const p = dir + B + 'f' + k + '.jpg';
                kids.push(p);
                if (!st.files.some((f) => f.path === p)) st.files.push({ ...stamp, path: p });
              }
              dirMap[dir] = kids;
            }
            st.dirMap = dirMap;
            st.dirPicks = dirs.slice();
            return Object.keys(dirMap).length;
          })()`);

          const openRun = async () => {
            await evaluate(`document.querySelector('[data-testid="nav-plan"]')?.click()`);
            await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库（进行态族）');
            /* 同名旧方案可能是上一趟跑出来的（规则链不是现在这条），先真切掉再存一份新的：
               直接复用会让这一族拿着「查找内容为空」的旧规则链去跑，一条都改不动 */
            const has = await evaluate(`[...document.querySelectorAll('[data-testid="plans-item"] .plans-item-name')].some((n) => (n.textContent || '').trim() === ${JSON.stringify(planName)})`);
            if (has) {
              await evaluate(`(() => {
                const name = ${JSON.stringify(planName)};
                const item = [...document.querySelectorAll('[data-testid="plans-item"]')]
                  .find((n) => (n.querySelector('.plans-item-name')?.textContent || '').trim() === name);
                item?.querySelector('[data-testid="plans-delete"]')?.click();
                return true;
              })()`);
              await sleep(220);
              await evaluate(`document.querySelector('[data-testid="plans-delete-apply"]')?.click()`);
              await sleep(260);
            }
            await evaluate(`(() => {
              const input = document.querySelector('[data-testid="plans-name"]');
              const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
              setter.call(input, ${JSON.stringify(planName)});
              input.dispatchEvent(new Event('input', { bubbles: true }));
              return input.value;
            })()`);
            await evaluate(`document.querySelector('[data-testid="plans-save"]')?.click()`);
            await sleep(280);
            const opened = await evaluate(`(() => {
              const name = ${JSON.stringify(planName)};
              const item = [...document.querySelectorAll('[data-testid="plans-item"]')]
                .find((n) => (n.querySelector('.plans-item-name')?.textContent || '').trim() === name);
              const btn = item ? item.querySelector('[data-testid="plans-run-dirs"]') : null;
              if (!btn) return false;
              btn.click();
              return true;
            })()`);
            if (!opened) throw new Error(`方案卡上找不到「跑多目录」：${planName}`);
            await waitFor(`document.querySelector('[data-testid="plan-run-dialog"]')`, '跑多目录弹层（进行态族）');
            await evaluate(`document.querySelector('[data-testid="plan-run-pick"]')?.click()`);
            await waitFor(`document.querySelectorAll('.plan-run-dir').length >= 3`, '三条目录（进行态族）', 4000);
            await evaluate(`document.querySelector('[data-testid="plan-run-scan"]')?.click()`);
            try {
              await waitFor(`(() => { const b = document.querySelector('[data-testid="plan-run-apply"]'); return Boolean(b) && !b.disabled; })()`, '预演完成、执行可点', 15000);
            } catch (err) {
              const why = await evaluate(`(() => {
                const rows = [...document.querySelectorAll('[data-testid="plan-run-row"]')];
                return {
                  dirs: document.querySelectorAll('.plan-run-dir').length,
                  rows: rows.length,
                  selected: rows.map((r) => r.getAttribute('data-selected')),
                  ready: rows.map((r) => r.getAttribute('data-selected')),
                  sum: (document.querySelector('[data-testid="plan-run-sum"]')?.textContent || '').trim(),
                  note: rows.map((r) => (r.getAttribute('title') || '').slice(0, 40)),
                  cards: document.querySelectorAll('[data-testid="rule-card"]').length,
                  applyDisabled: document.querySelector('[data-testid="plan-run-apply"]')?.disabled,
                };
              })()`);
              throw new Error(`预演没产出可执行条目：${JSON.stringify(why)}`);
            }
          };

          const armSampler = () => evaluate(`(() => {
            const box = { frames: [], n: 0, stop: false };
            window.__MO_RUN__ = box;
            const grab = () => {
              const d = document.querySelector('[data-testid="plan-run-dialog"]');
              const bar = d ? d.querySelector('[data-testid="plan-run-bar"]') : null;
              const fill = bar ? bar.firstElementChild : null;
              const rows = d ? [...d.querySelectorAll('.plan-run-dir')] : [];
              const act = rows.find((r) => r.getAttribute('data-active') === '1') || null;
              const fs = fill ? getComputedStyle(fill) : null;
              const bs = bar ? getComputedStyle(bar) : null;
              const as = act ? getComputedStyle(act) : null;
              const br = bar ? bar.getBoundingClientRect() : null;
              return {
                busy: Boolean(bar),
                bar: bar ? {
                  done: bar.getAttribute('data-done'),
                  total: bar.getAttribute('data-total'),
                  value: (fs.getPropertyValue('--bar') || '').trim(),
                  prop: String(fs.transitionProperty || ''),
                  dur: String(fs.transitionDuration || ''),
                  ease: String(fs.transitionTimingFunction || ''),
                  anims: fill.getAnimations ? fill.getAnimations().filter((a) => a.constructor.name === 'CSSAnimation').map((a) => a.animationName || 'keyframes') : [],
                  fillW: fill.getBoundingClientRect().width,
                  track: {
                    w: br.width,
                    bg: String(bs.backgroundColor || ''),
                    bgi: String(bs.backgroundImage || ''),
                    bw: parseFloat(bs.borderTopWidth) || 0,
                    ow: parseFloat(bs.outlineWidth) || 0,
                    ost: String(bs.outlineStyle || 'none'),
                  },
                  fill: {
                    bg: String(fs.backgroundColor || ''),
                    bgi: String(fs.backgroundImage || ''),
                    ow: parseFloat(fs.outlineWidth) || 0,
                    ost: String(fs.outlineStyle || 'none'),
                  },
                } : null,
                active: act ? {
                  current: act.getAttribute('aria-current'),
                  bg: String(as.backgroundColor || ''),
                  ow: parseFloat(as.outlineWidth) || 0,
                  ost: String(as.outlineStyle || 'none'),
                  shadow: String(as.boxShadow || 'none'),
                } : null,
              };
            };
            const tick = () => {
              const s = grab();
              if (s.busy) {
                box.n += 1;
                if (box.n <= 600) box.frames.push(s);
              }
              if (!box.stop) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
            return true;
          })()`);

          const closeRun = async () => {
            await evaluate(`document.querySelector('[data-testid="plan-run-dialog"]')?.closest('.modal-mask')?.click()`);
            await sleep(260);
            const gone = await evaluate(`!document.querySelector('[data-testid="plan-run-dialog"]')`);
            if (!gone) {
              await evaluate(`document.querySelector('[data-testid="plan-run-close"]')?.click()`);
              await sleep(200);
            }
          };

          const runOnce = async (mode) => {
            await seed();
            if (!(await evaluate(`Boolean(document.querySelector('[data-testid="plan-run-dialog"]'))`))) await openRun();
            await media(mode, dark);
            await sleep(200);
            await armSampler();
            await evaluate(`document.querySelector('[data-testid="plan-run-apply"]')?.click()`);
            await waitFor(`Boolean(window.__MO_RUN__ && window.__MO_RUN__.frames.length > 0)`, '采到进行态帧', 10000);
            await waitFor(
              `(() => { const rows = [...document.querySelectorAll('[data-testid="plan-run-row"]')]; return rows.length >= 3 && rows.every((r) => r.dataset.error !== '1'); })()`,
              '批量执行写完盘（进行态族）',
              25000,
            );
            await sleep(120);
            const frames = await evaluate(`(() => { const b = window.__MO_RUN__ || { frames: [] }; b.stop = true; return b.frames.slice(0, 600); })()`);
            await closeRun();
            return frames || [];
          };

          // ① 正常档：读数契约（transform + dur-2 + linear、无关键帧、比例与 data-done/total 同源）
          const fNormal = await runOnce(MODES[0]);
          const nBar = fNormal.filter((f) => f.bar);
          const tokNow2 = await evaluate(`(() => { const cs = getComputedStyle(document.documentElement); return String(cs.getPropertyValue('--ds-dur-2') || '').trim(); })()`);
          const nProp = nBar.length > 0 && nBar.every((f) => f.bar.prop.split(',').map((s) => s.trim()).includes('transform'));
          const nDur = nBar.length > 0 && nBar.every((f) => seconds(f.bar.dur) === seconds(tokNow2));
          const nEase = nBar.length > 0 && nBar.every((f) => /linear/.test(f.bar.ease));
          const nNoKf = nBar.length > 0 && nBar.every((f) => f.bar.anims.length === 0);
          const combos = [...new Set(nBar.map((f) => `${f.bar.prop}|${f.bar.dur}|${f.bar.ease}|${f.bar.anims.length ? f.bar.anims.join('+') : '无关键帧'}`))];
          check(
            `${tag} 进行态轨=transform dur-2 linear 且无关键帧`,
            nProp && nDur && nEase && nNoKf,
            nBar.length
              ? `样本 ${nBar.length}（应 ${tokNow2}）；读数组合 ${combos.slice(0, 4).join(' ／ ')}`
              : '一帧进行态都没采到（这一族等于没跑）',
          );
          const nRatioBad = nBar.filter((f) => {
            const d = Number(f.bar.done);
            const t = Number(f.bar.total);
            return !(t > 0) || !Number.isFinite(Number(f.bar.value)) || Math.abs(Number(f.bar.value) - d / t) > 0.02;
          });
          check(
            `${tag} 进行态轨读数与 data-done/total 同源`,
            nBar.length > 0 && nRatioBad.length === 0,
            nRatioBad.length
              ? nRatioBad.slice(0, 3).map((f) => `${f.bar.value} ≠ ${f.bar.done}/${f.bar.total}`).join(' | ')
              : `${nBar.length} 帧比例全部相等`,
          );
          const widths = nBar.map((f) => f.bar.fillW);
          const mono = widths.length >= 2 && widths.every((w, i) => i === 0 || w >= widths[i - 1] - 0.5);
          check(
            `${tag} 进行态填充宽度单调不减（真在推进）`,
            mono && widths[widths.length - 1] > widths[0],
            widths.length ? `宽度 ${widths[0].toFixed(1)}→${widths[widths.length - 1].toFixed(1)}（${widths.length} 帧）` : '无帧',
          );
          const nActive = nBar.filter((f) => f.active);
          check(
            `${tag} 当前目录行带 aria-current=step 且唯一`,
            nActive.length > 0 && nActive.every((f) => f.active.current === 'step'),
            nActive.length ? `样本 ${nActive.length}，aria-current=${nActive[0].active.current}` : '没有一行带 data-active（行态没点亮）',
          );

          // ② reduce 档：过渡归零，但读数不许跟着消失（降低动效 ≠ 抹掉状态）
          const fReduce = await runOnce(MODES[1]);
          const rBar = fReduce.filter((f) => f.bar);
          check(
            `${tag} reduce 档 轨仍在场且过渡归零`,
            rBar.length > 0 && rBar.every((f) => seconds(f.bar.dur) === 0),
            rBar.length ? `样本 ${rBar.length}；dur=${rBar[0].bar.dur}` : 'reduce 档下轨整个不见了（状态被抹掉）',
          );

          // ③ forced 档：底色与渐变在这一档一定被 UA 抹平，状态必须另留一条非底色通道
          const fForced = await runOnce(MODES[2]);
          const cBar = fForced.filter((f) => f.bar);
          const trackBad = cBar.filter((f) => !((f.bar.track.ow >= 1 && f.bar.track.ost !== 'none') || f.bar.track.bw >= 1));
          check(
            `${tag} forced 档 轨有描边通道（不靠底色）`,
            cBar.length > 0 && trackBad.length === 0,
            cBar.length
              ? (trackBad.length
                ? trackBad.slice(0, 3).map((f) => `轨道 outline=${f.bar.track.ow}/${f.bar.track.ost} border=${f.bar.track.bw} 底色=${f.bar.track.bg} 渐变=${f.bar.track.bgi}`).join(' | ')
                : `${cBar.length} 帧轨道描边 ${cBar[0].bar.track.ow}px`)
              : 'forced 档一帧进行态都没采到',
          );
          /* 强制色档里 UA 会把非 url 的 background-image（也就是整条渐变）抹成 none、
             底色换成系统色，所以「靠渐变亮起来」的填充到这一档等于没有。判据只认能活下来的通道：
             实心底色（alpha=1 且不再依赖渐变）或独立描边。 */
          const alphaOf = (c) => {
            const m = /rgba?\(([^)]+)\)/.exec(String(c || ''));
            if (!m) return 0;
            const parts = m[1].split(',').map((s) => s.trim());
            return parts.length >= 4 ? Number(parts[3]) : 1;
          };
          const fillSolid = (f) => (alphaOf(f.bar.fill.bg) >= 0.99 && f.bar.fill.bgi === 'none') || (f.bar.fill.ow >= 1 && f.bar.fill.ost !== 'none');
          const fillBad = cBar.filter((f) => !fillSolid(f));
          check(
            `${tag} forced 档 填充有实心或描边通道（渐变不算）`,
            cBar.length > 0 && fillBad.length === 0,
            cBar.length
              ? (fillBad.length
                ? fillBad.slice(0, 3).map((f) => `填充 outline=${f.bar.fill.ow}/${f.bar.fill.ost} 底色=${f.bar.fill.bg} 渐变=${f.bar.fill.bgi}`).join(' | ')
                : `${cBar.length} 帧填充实心/描边可辨（底色 ${cBar[0].bar.fill.bg}，渐变 ${cBar[0].bar.fill.bgi}）`)
              : 'forced 档一帧进行态都没采到',
          );
          const actBad = cBar.filter((f) => !f.active || !(f.active.ow >= 2) || f.active.ost === 'none' || f.active.ost === '');
          check(
            `${tag} forced 档 当前目录行有内描边（行态不自失明）`,
            cBar.length > 0 && actBad.length === 0,
            cBar.length
              ? (actBad.length
                ? actBad.slice(0, 3).map((f) => (f.active ? `行 outline=${f.active.ow}/${f.active.ost} 底色=${f.active.bg} 阴影=${f.active.shadow}` : '没有行态')).join(' | ')
                : `${cBar.length} 帧行态描边 ${cBar[0].active.ow}px`)
              : 'forced 档一帧进行态都没采到',
          );
        }
        // ⑪ 状态通道族（1.9.9）：只靠一层作者颜色表达「当前这一条 / 开着」的面，
        //    在强制色档必须另有一条不靠颜色的通道（描边、实底、形状、下划线）。
        //    1.6.6 起的高对比度专项是按元素逐个补的，1.9.7 新元素就漏了（1.9.8 补）；
        //    选中/开启这一大片状态面同样没有逐面问过。这里每一面都从真实入口点出来再读 computed：
        //    读不到元素算「没验」（红），不造假元素、不读源码。
        {
          const tag = `${skin}/${dark ? 'dark' : 'light'}/state`;
          await media(MODES[2], dark);
          await sleep(200);
          const esc = async () => {
            await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
            await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
            await sleep(140);
          };
          // 先把上一层族留下的弹层收干净，再回到主界面（状态面只在主界面上长得出来）
          await esc();
          await evaluate(`(() => {
            document.querySelector('[data-testid="settings-close"]')?.click();
            document.querySelectorAll('.modal-mask').forEach((m) => m.click());
            return true;
          })()`);
          await sleep(300);
          // 三行数据是所有状态面的夹具；⑩ 跑完可能已经改过名，这里只补「没有行」的情况
          if ((await evaluate(`document.querySelectorAll('.trow').length`)) < 1) {
            await evaluate(`(() => {
              const B = String.fromCharCode(92);
              const st = window.__E2E__;
              const stamp = { size: 2048, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 };
              ['甲.jpg', '乙.jpg', '丙.jpg'].forEach((n) => { const p = 'D:' + B + 'st' + B + n; if (!st.files.some((f) => f.path === p)) st.files.push({ ...stamp, path: p }); });
              window.__E2E__.emitDrag('drop', ['D:' + B + 'st' + B + '甲.jpg', 'D:' + B + 'st' + B + '乙.jpg', 'D:' + B + 'st' + B + '丙.jpg']);
              return true;
            })()`);
            await waitFor(`document.querySelectorAll('.trow').length >= 1`, '状态族夹具行', 8000);
            await sleep(260);
          }

          const readState = (sel) => evaluate(`(() => {
            const el = document.querySelector(${JSON.stringify(sel)});
            if (!el) return null;
            const cs = getComputedStyle(el);
            const alpha = (c) => {
              const m = /rgba?\\(([^)]+)\\)/.exec(String(c || ''));
              if (!m) return 0;
              const p = m[1].split(',').map((s) => s.trim());
              return p.length >= 4 ? Number(p[3]) : 1;
            };
            return {
              ow: parseFloat(cs.outlineWidth) || 0,
              ost: String(cs.outlineStyle || 'none'),
              bw: parseFloat(cs.borderTopWidth) || 0,
              bst: String(cs.borderTopStyle || 'none'),
              bg: String(cs.backgroundColor || ''),
              bgi: String(cs.backgroundImage || ''),
              a: alpha(cs.backgroundColor),
              td: String(cs.textDecorationLine || 'none'),
              shadow: String(cs.boxShadow || 'none'),
              forced: matchMedia('(forced-colors: active)').matches,
            };
          })()`);
          /* 判据只认「强制色档里还能分出来的东西」：
             · line —— 状态元素自己多出一条 ≥2px 的实描边（UA 不会替作者画描边，有就是作者给的）；
             · underline —— 多出下划线（同上）；
             · fill —— 底色与「同族的非状态元素」不同，且不再依赖渐变。
             为什么不能只看「有没有实心底色」：高对比度会把作者写的底色一律换成系统色（不透明），
             于是「on 与 off 同样是不透明的 Canvas」也能骗过只查 alpha 的写法——这正是本判据要拦的假绿。 */
          const why = (r) => (r ? `outline=${r.ow}/${r.ost} 底色=${r.bg}(a=${r.a}) 渐变=${r.bgi} 下划线=${r.td} 阴影=${r.shadow}`
            : '元素不在场：现场没开出来，这一面等于没验');
          const bgOf = (r) => (r ? r.bg : '');
          /* 系统色标定：forced 档里「作者写的底色」会被 UA 一律压成不透明 Canvas，
             所以「底色和对照不同」本身不足以证明有通道——两边都可能只是被压平的 Canvas。
             这里现场量一次 Highlight / CanvasText 的实际取值，fill 判据要求状态底色**就是**
             系统 Highlight（而不是「和谁不一样」），alpha 差异也不再算通道。 */
          const sysProbe = await evaluate(`(() => {
            const d = document.createElement('div');
            d.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;background-color:Highlight;color:HighlightText;border-top:2px solid CanvasText';
            document.body.appendChild(d);
            const cs = getComputedStyle(d);
            // 实心形状（规则启用点、单选点）用的是 CanvasText 底色，这里一并把它的真实取值标定出来
            const s = document.createElement('div');
            s.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;background-color:CanvasText';
            document.body.appendChild(s);
            const scs = getComputedStyle(s);
            const out = { highlight: String(cs.backgroundColor), text: String(cs.color), canvasText: String(cs.borderTopColor), textBg: String(scs.backgroundColor) };
            d.remove();
            s.remove();
            return out;
          })()`);
          const norm = (c) => String(c || '').replace(/\\s+/g, '');
          const hl = norm(sysProbe.highlight);
          const surface = async (label, open, sel, refSel, close) => {
            try {
              await open();
              await sleep(200);
            } catch (e) {
              check(`${tag} ${label} 能与非状态元素区分`, false, `入口打不开：${e.message}`);
              return null;
            }
            const r = await readState(sel);
            const ref = refSel ? await readState(refSel) : null;
            const refHasLine = !!ref && ref.ow >= 2 && ref.ost !== 'none';
            const lineOk = !!r && r.ow >= 2 && r.ost !== 'none' && !refHasLine;
            const underlineOk = !!r && /\bunderline\b/.test(r.td) && !(ref && /\bunderline\b/.test(ref.td));
            // fill 只有两种认法：① 底色就是系统 Highlight（自证，不需要对照）；
            // ② 与对照底色不同，且两边都真的不透明——透明度差异不算颜色通道，否则「都被压成 Canvas」会被判成绿
            const fillSysOk = !!r && r.bgi === 'none' && r.a === 1 && norm(r.bg) === hl;
            // 实心形状（点）用 CanvasText 也认：Canvas 才是 UA 把作者色压平后的结果，CanvasText 是作者显式挑的系统色
            const shapeSysOk = !!r && r.bgi === 'none' && r.a === 1 && norm(r.bg) === norm(sysProbe.textBg);
            const fillRefOk = !!r && !!ref && r.bgi === 'none' && r.a === 1 && ref.a === 1 && norm(bgOf(r)) !== norm(bgOf(ref));
            const fillOk = fillSysOk || shapeSysOk || fillRefOk;
            const ok = !!r && r.forced === true && (lineOk || underlineOk || fillOk);
            check(`${tag} ${label} 能与非状态元素区分`, ok,
              `${why(r)}${refSel ? ` ｜ 对照 ${refSel}：${why(ref)}` : ''}${r && !r.forced ? '；forced 档没生效' : ''}；系统 Highlight=${sysProbe.highlight}${fillSysOk ? '｜底色即 Highlight' : ''}`);
            if (close) { try { await close(); } catch { /* 关不掉有兜底清理 */ } }
            return r;
          };

          // ① 表头全选复选框（自绘复选：底槽 + 勾形）。选中/取消是同一个入口，
          //    上一族可能已经把行选上或改过名，这里按结果重试，不假设起点是「全不选」
          await surface(
            '全选复选框',
            async () => {
              for (let i = 0; i < 3; i += 1) {
                await evaluate(`document.querySelector('.thead .checkbox')?.click()`);
                await sleep(200);
                if (await evaluate(`Boolean(document.querySelector('.thead .checkbox.on'))`)) return;
              }
            },
            '.thead .checkbox.on',
            '.thead',
            async () => { await evaluate(`document.querySelector('.thead .checkbox')?.click()`); await sleep(160); },
          );

          // ② 表格右键菜单的当前项（键盘方向键真的把 on 摆出来）
          await surface(
            '上下文菜单当前项',
            async () => {
              const opened = await evaluate(`(() => {
                const row = document.querySelector('.trow');
                if (!row) return false;
                const b = row.getBoundingClientRect();
                row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 60, clientY: b.top + 12, button: 2 }));
                return true;
              })()`);
              if (!opened) throw new Error('没有可右键的行');
              await sleep(220);
              await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
              await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
            },
            '.ctx-item.on',
            '.ctx-menu',
            esc,
          );

          // ③ 规则卡三种语义：启用徽标（实底）、当前卡（内描边）、说明开关开态（下划线）
          const ensureRule = async () => {
            for (let i = 0; i < 6; i += 1) {
              if (await evaluate(`Boolean(document.querySelector('[data-testid="add-rule"]'))`)) break;
              await evaluate(`document.querySelector('[data-testid="open-rules"]')?.click()`);
              await sleep(360);
            }
            if (!(await evaluate(`Boolean(document.querySelector('[data-testid="add-rule"]'))`))) throw new Error('规则面板没打开');
            if ((await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`)) === 0) {
              await evaluate(`document.querySelector('[data-testid="add-rule"]')?.click()`);
              await sleep(300);
              if (!(await evaluate(`Boolean(document.querySelector('[data-testid="rule-type-replace"]'))`))) {
                await evaluate(`document.querySelector('[data-testid="add-rule"]')?.click()`);
                await sleep(300);
              }
              await evaluate(`document.querySelector('[data-testid="rule-type-replace"]')?.click()`);
              await sleep(320);
            }
            await waitFor(`document.querySelector('[data-testid="rule-card"]')`, '规则卡（状态族）', 6000);
          };

          await surface('规则启用徽标', ensureRule, '.rule-card.on .rule-num', '.rule-card');
          await surface(
            '规则卡当前/展开',
            async () => {
              // 只点第一张卡的头：卡片既要变 active 也要真的展开，下面那面才有开关可点
              for (let i = 0; i < 2; i += 1) {
                await evaluate(`document.querySelector('[data-testid="rule-card"]')?.click()`);
                await sleep(240);
                if (await evaluate(`Boolean(document.querySelector('.rule-card.open.active'))`)) return;
              }
            },
            '.rule-card.open.active',
            // 这一面走描边通道，通道本身就自证；对照留给「同族还有别的卡」的现场，
            // 只有一张卡时对照必然落空，那不是判据该红的地方
            null,
          );
          await surface(
            '规则说明开关开态',
            async () => {
              await evaluate(`document.querySelector('.rule-card.open [data-testid="rule-hints-toggle"]')?.click()`);
            },
            '.rule-card.open .rule-hint-toggle.on',
          );

          // ④ 列表筛选：菜单当前项 + 触发按钮的「已筛」开态（.mini / .filter-trigger 同一枚元素）
          await surface(
            '筛选菜单当前项',
            async () => { await evaluate(`document.querySelector('[data-testid="status-filter"]')?.click()`); },
            '.filter-item.on',
            '.filter-menu',
            async () => { await evaluate(`document.querySelector('[data-testid="status-filter-changed"]')?.click()`); await sleep(240); },
          );
          await surface(
            '筛选触发按钮（.mini / .filter-trigger）',
            async () => { /* 上一步已经把筛选切到「已改」 */ },
            '.mini.filter-trigger.on',
            // 对照取同一排里另一枚普通 .mini 按钮：同是按钮角色，高对比度下 UA 会把两边都压成
            // 同一个系统按钮色，不加通道就分不出来（拿容器当对照会被「按钮 vs 背景」的天然差异骗过）
            '[data-testid="edit-meta"]',
            async () => {
              // 复位到「全部」，别把筛选状态留给下一站
              await evaluate(`document.querySelector('[data-testid="status-filter"]')?.click()`);
              await sleep(200);
              await evaluate(`document.querySelector('[data-testid="status-filter-all"]')?.click()`);
              await sleep(200);
            },
          );

          // ⑫ 状态面全覆盖（1.9.10）：⑪ 只验了 11 面，另外 16 面当时在清点表里写着
          //    staticOnly「M8 补」——等于「登记了但没人验」。这一批把这 16 面全部接到真实入口：
          //    每一面都从界面上点出来再读 computed，读不到就是红，清点表里不再留「下批再补」。
          //    判据沿用 ⑪，另加两条「只看得到形状」的通道：伪元素实心点、实心系统色点；
          //    仍然不许拿「被 UA 压平的 Canvas」冒充通道（CanvasText 是作者挑的系统色，不是压平结果）。
          const tag2 = `${skin}/${dark ? 'dark' : 'light'}/state2`;
          const closeAll = async () => {
            await esc();
            await evaluate(`(() => {
              document.querySelector('[data-testid="settings-close"]')?.click();
              document.querySelector('[data-testid="inspector-close"]')?.click();
              document.querySelector('[data-testid="history-close"]')?.click();
              document.querySelectorAll('.modal-mask').forEach((m) => m.click());
              return true;
            })()`);
            await sleep(260);
          };
          const openRules = async () => {
            for (let i = 0; i < 6; i += 1) {
              if (await evaluate(`Boolean(document.querySelector('[data-testid="add-rule"]'))`)) return;
              await evaluate(`document.querySelector('[data-testid="open-rules"]')?.click()`);
              await sleep(380);
            }
            throw new Error('规则面板没打开（状态面全覆盖）');
          };
          const chainN = () => evaluate(`Number((document.querySelector('.rules .panel-title .n')?.textContent || '0').trim()) || 0`);
          const addType = async (type) => {
            if (!(await evaluate(`Boolean(document.querySelector('[data-testid="rule-type-${type}"]'))`))) {
              await evaluate(`document.querySelector('[data-testid="add-rule"]')?.click()`);
              await sleep(340);
            }
            await evaluate(`document.querySelector('[data-testid="rule-type-${type}"]')?.click()`);
            await sleep(340);
          };
          const setField = (id, value) => evaluate(`(() => {
            const el = document.querySelector('[data-testid="' + ${JSON.stringify(id)} + '"]');
            if (!el) return false;
            const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
            el.dispatchEvent(new Event('input', { bubbles: true }));
            return true;
          })()`);
          const pointerTo = async (sel) => {
            const box = await evaluate(`(() => {
              const el = document.querySelector(${JSON.stringify(sel)});
              if (!el) return null;
              const b = el.getBoundingClientRect();
              return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
            })()`);
            if (!box) throw new Error(`找不到可指向的元素：${sel}`);
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(box.x), y: Math.round(box.y), button: 'none', clickCount: 0 });
            await sleep(200);
          };
          const readPseudo = (sel, pseudo) => evaluate(`(() => {
            const el = document.querySelector(${JSON.stringify(sel)});
            if (!el) return null;
            const cs = getComputedStyle(el, ${JSON.stringify(pseudo)});
            const m = /rgba?\\(([^)]+)\\)/.exec(String(cs.backgroundColor || ''));
            const parts = m ? m[1].split(',').map((s) => s.trim()) : [];
            return {
              content: String(cs.content || 'none'),
              bg: String(cs.backgroundColor || ''),
              a: parts.length >= 4 ? Number(parts[3]) : (m ? 1 : 0),
            };
          })()`);

          // ⓪ 起点：规则链重置成「甲 → A」，三行夹具铺回原名（⑩ 跑完盘面已经变成 r，没候选就没二次确认态）
          try {
            await closeAll();
            await openRules();
            if ((await chainN()) > 0) {
              await evaluate(`document.querySelector('[data-testid="clear-rules"]')?.click()`);
              await waitFor(`document.querySelector('[data-testid="rules-clear-apply"]')`, '清空规则确认（状态面全覆盖）', 4000);
              await evaluate(`document.querySelector('[data-testid="rules-clear-apply"]')?.click()`);
              await waitFor(`Number((document.querySelector('.rules .panel-title .n')?.textContent || '0').trim()) === 0`, '规则链清空（状态面全覆盖）', 5000);
            }
            await addType('replace');
            await waitFor(`Number((document.querySelector('.rules .panel-title .n')?.textContent || '0').trim()) === 1`, '一条替换规则（状态面全覆盖）', 5000);
            if (!(await evaluate(`Boolean(document.querySelector('[data-testid="replace-find"]'))`))) {
              await evaluate(`document.querySelector('[data-testid="rule-card"][data-rule-type="replace"]')?.click()`);
              await sleep(320);
            }
            await setField('replace-find', '甲');
            await setField('replace-with', 'A');
            await sleep(200);
            await evaluate(`(() => {
              const B = String.fromCharCode(92);
              const st = window.__E2E__;
              const stamp = { size: 2048, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 };
              ['甲.jpg', '乙.jpg', '丙.jpg'].forEach((n) => { const p = 'D:' + B + 'st' + B + n; if (!st.files.some((f) => f.path === p)) st.files.push({ ...stamp, path: p }); });
              st.emitDrag('drop', ['D:' + B + 'st' + B + '甲.jpg', 'D:' + B + 'st' + B + '乙.jpg', 'D:' + B + 'st' + B + '丙.jpg']);
              return true;
            })()`);
            await waitFor(`document.querySelectorAll('.trow').length >= 3`, '状态面夹具三行（状态面全覆盖）', 8000);
            await sleep(280);
          } catch (e) {
            check(`${tag2} 起点（规则链 + 三行夹具）`, false, e.message);
          }

          // ① 设置导航当前项
          await surface('设置导航当前项',
            async () => {
              await evaluate(`document.querySelector('[data-testid="titlebar-settings"]')?.click()`);
              await waitFor(`document.querySelector('.drawer.settings-dialog .settings-nav-item.on')`, '设置导航（状态面全覆盖）', 6000);
            },
            '.settings-nav-item.on', '.settings-nav-list',
            async () => { await evaluate(`document.querySelector('[data-testid="settings-close"]')?.click()`); await sleep(240); });

          // ② 配色卡当前项（设置默认就开在外观页）
          await surface('配色卡当前项',
            async () => {
              if (!(await evaluate(`Boolean(document.querySelector('.drawer.settings-dialog'))`))) {
                await evaluate(`document.querySelector('[data-testid="titlebar-settings"]')?.click()`);
                await waitFor(`document.querySelector('.drawer.settings-dialog')`, '设置抽屉（配色卡）', 6000);
              }
              await evaluate(`document.querySelector('[data-testid="settings-nav-appearance"]')?.click()`);
              await waitFor(`document.querySelector('.palette-card.on')`, '配色卡当前项（状态面全覆盖）', 6000);
            },
            '.palette-card.on', '.palette-card:not(.on)',
            async () => { await evaluate(`document.querySelector('[data-testid="settings-close"]')?.click()`); await sleep(240); });

          // ③ 信息抽屉页签当前项
          await surface('信息抽屉页签当前项',
            async () => {
              await evaluate(`document.querySelector('[data-testid="toolbar-info"]')?.click()`);
              await waitFor(`document.querySelector('.drawer-tab.on')`, '信息抽屉页签（状态面全覆盖）', 6000);
            },
            '.drawer-tab.on');

          // ④ 快捷键预设当前项（默认空绑定对应「无」，那一档就是 on）
          await surface('快捷键预设当前项',
            async () => {
              if (!(await evaluate(`Boolean(document.querySelector('[data-testid="info-tab-shortcuts"]'))`))) {
                await evaluate(`document.querySelector('[data-testid="toolbar-info"]')?.click()`);
                await waitFor(`document.querySelector('[data-testid="info-tab-shortcuts"]')`, '信息抽屉（快捷键页）', 6000);
              }
              await evaluate(`document.querySelector('[data-testid="info-tab-shortcuts"]')?.click()`);
              await waitFor(`document.querySelector('.preset-chip.on')`, '快捷键预设当前项（状态面全覆盖）', 6000);
            },
            '.preset-chip.on', '.preset-chip:not(.on)',
            async () => { await closeAll(); });

          // ⑤ 预览对话框当前行
          await surface('预览当前行',
            async () => {
              await closeAll();
              await evaluate(`document.querySelector('[data-testid="action-preview"]')?.click()`);
              await waitFor(`document.querySelector('[data-testid="preview-dialog"] .mini-row.current')`, '预览当前行（状态面全覆盖）', 8000);
            },
            '.mini-row.current', '[data-testid="preview-dialog"] .mini-row.head',
            async () => { await closeAll(); });

          // ⑥ 执行二次确认按钮（armed）
          await surface('执行二次确认（armed）',
            async () => {
              await closeAll();
              await waitFor(`(() => { const b = document.querySelector('[data-testid="action-apply"]'); return Boolean(b) && !b.disabled; })()`, '执行按钮可点（状态面全覆盖）', 8000);
              await evaluate(`document.querySelector('[data-testid="action-apply"]')?.click()`);
              await waitFor(`document.querySelector('[data-testid="action-apply-confirm"]')`, 'armed 确认按钮（状态面全覆盖）', 6000);
            },
            '.btn-primary.armed', '[data-testid="action-apply-cancel"]',
            async () => { await evaluate(`document.querySelector('[data-testid="action-apply-cancel"]')?.click()`); await sleep(200); });

          // ⑦ 撤回条目当前（⑩ 已经真跑过三轮批量，历史里有可撤回批次）
          await surface('撤回条目当前',
            async () => {
              await closeAll();
              await evaluate(`document.querySelector('[data-testid="nav-history"]')?.click()`);
              await waitFor(`document.querySelector('.undo-item.current')`, '撤回条目当前（状态面全覆盖）', 6000);
            },
            '.undo-item.current',
            async () => {
              await evaluate(`document.querySelector('[data-testid="history-close"]')?.click()`);
              await sleep(220);
            });

          // ⑧ 钉住状态的图标按钮（规则面板浮起后才有 .btn-icon.active）
          await surface('图标按钮钉住态',
            async () => {
              await closeAll();
              await openRules();
              await evaluate(`document.querySelector('[data-testid="pin-rules"]')?.click()`);
              await sleep(260);
              if (!(await evaluate(`Boolean(document.querySelector('.btn-icon.active'))`))) {
                await evaluate(`document.querySelector('[data-testid="pin-rules"]')?.click()`);
                await sleep(240);
              }
              if (!(await evaluate(`Boolean(document.querySelector('.btn-icon.active'))`))) throw new Error('钉住按钮没进 active（面板可能不允许并排固定）');
            },
            '.btn-icon.active', '[data-testid="clear-rules"]');

          // ⑨ 规则菜单当前项：真指针移到菜单项上（onMouseEnter 才给 active）
          await surface('规则菜单当前项',
            async () => {
              await openRules();
              if (!(await evaluate(`Boolean(document.querySelector('.rule-menu-pop'))`))) {
                await evaluate(`document.querySelector('[data-testid="add-rule"]')?.click()`);
                await sleep(320);
              }
              await waitFor(`document.querySelector('.rule-menu-pop .rule-menu-item')`, '规则菜单（状态面全覆盖）', 5000);
              await pointerTo('.rule-menu-pop .rule-menu-item');
            },
            '.rule-menu-item.active', '.rule-menu-pop',
            async () => {
              await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
              await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
              await sleep(200);
            });

          // ⑩ 规则卡拖放落点（两张卡才拖得动：自己拖到自己会被判成「无落点」）
          await surface('规则卡拖放落点',
            async () => {
              await openRules();
              if ((await chainN()) < 2) {
                await addType('delete');
                await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length >= 2`, '两张规则卡（状态面全覆盖）', 5000);
              }
              const dragged = await evaluate(`(() => {
                const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
                if (cards.length < 2) return false;
                const dt = new DataTransfer();
                cards[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
                cards[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
                return true;
              })()`);
              if (!dragged) throw new Error('规则卡不足两张');
              await sleep(220);
              await waitFor(`document.querySelector('.rule-card.on[data-drag-over="true"]')`, '规则卡落点（状态面全覆盖）', 5000);
            },
            '.rule-card.on[data-drag-over="true"]', '.rule-card.on:not([data-drag-over])',
            async () => {
              await evaluate(`[...document.querySelectorAll('[data-testid="rule-card"]')].forEach((c) => c.dispatchEvent(new DragEvent('dragend', { bubbles: true })))`);
              await sleep(180);
            });

          // ⑪ 方案启用点（导出确认窗里才有 .plan-preview 的实心/空心点）
          await surface('方案规则启用点',
            async () => {
              await closeAll();
              await evaluate(`document.querySelector('[data-testid="nav-plan"]')?.click()`);
              await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库（状态面全覆盖）', 6000);
              await waitFor(`document.querySelector('[data-testid="plan-export"]')`, '方案库导出入口（状态面全覆盖）', 5000);
              await evaluate(`document.querySelector('[data-testid="plan-export"]')?.click()`);
              try {
                await waitFor(`document.querySelector('[data-testid="plan-preview-export"] .rule-dot')`, '方案导出确认窗（状态面全覆盖）', 6000);
              } catch (err) {
                const diag = await evaluate(`(() => ({
                  planDialog: Boolean(document.querySelector('[data-testid="plan-dialog"]')),
                  plansDialog: Boolean(document.querySelector('[data-testid="plans-dialog"]')),
                  preview: Boolean(document.querySelector('.plan-preview')),
                  dots: document.querySelectorAll('.plan-preview .rule-dot').length,
                  errText: (document.querySelector('[data-testid="plan-error"]')?.textContent || '').trim().slice(0, 60),
                  rules: document.querySelectorAll('[data-testid="rule-card"]').length,
                  body: document.body.innerText.slice(0, 80).replace(/\\s+/g, ' '),
                }))()`);
                throw new Error(`${err.message}｜${JSON.stringify(diag)}`);
              }
            },
            '.plan-preview .rule-dot.on', '.plan-preview .rule-dot:not(.on)',
            async () => { await closeAll(); });

          // ⑫ 检查器页签段控当前项
          await surface('检查器页签当前项',
            async () => {
              await closeAll();
              // 行选中走的是指针按下（onPointerDown），.trow 上直接 click 不会勾选；用行复选框这个真实入口
              const picked = await evaluate(`(() => {
                if (document.querySelectorAll('.trow .checkbox.on').length > 0) return true;
                const box = document.querySelector('.trow .checkbox');
                if (!box) return false;
                box.click();
                return true;
              })()`);
              if (!picked) throw new Error('列表里没有可勾选的行');
              await sleep(200);
              if (!(await evaluate(`Boolean(document.querySelector('[data-testid="inspector"]'))`))) {
                await evaluate(`document.querySelector('[data-testid="inspector-toggle"]')?.click()`);
                await waitFor(`document.querySelector('[data-testid="inspector"]')`, '检查器打开（状态面全覆盖）', 6000);
              }
              await waitFor(`document.querySelector('[data-testid="inspector-tab-attrs"]')`, '检查器页签（状态面全覆盖）', 5000);
            },
            '.dw-seg-item.on', '.dw-seg');

          // ⑬ 文本编码目标当前项（检查器 · 文本编码页，目标只认文本类文件——.jpg 不进这一页）
          await surface('文本编码目标当前项',
            async () => {
              await evaluate(`(() => {
                const B = String.fromCharCode(92);
                const st = window.__E2E__;
                const stamp = { size: 512, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 };
                ['一.txt', '二.md'].forEach((n) => { const p = 'D:' + B + 'tx' + B + n; if (!st.files.some((f) => f.path === p)) st.files.push({ ...stamp, path: p }); });
                st.emitDrag('drop', ['D:' + B + 'tx' + B + '一.txt', 'D:' + B + 'tx' + B + '二.md']);
                return true;
              })()`);
              await waitFor(`document.querySelectorAll('.trow').length >= 2`, '文本夹具两行（状态面全覆盖）', 8000);
              await sleep(240);
              await evaluate(`(() => {
                if (document.querySelectorAll('.trow .checkbox.on').length > 0) return true;
                document.querySelector('.trow .checkbox')?.click();
                return true;
              })()`);
              await sleep(220);
              await evaluate(`document.querySelector('[data-testid="inspector-tab-encoding"]')?.click()`);
              try {
                await waitFor(`document.querySelector('.text-target.on')`, '文本编码目标当前项（状态面全覆盖）', 6000);
              } catch (err) {
                const diag = await evaluate(`(() => ({
                  rows: document.querySelectorAll('.trow').length,
                  picked: document.querySelectorAll('.trow .checkbox.on').length,
                  insp: Boolean(document.querySelector('[data-testid="inspector"]')),
                  encTab: Boolean(document.querySelector('[data-testid="inspector-tab-encoding"]')),
                  editor: Boolean(document.querySelector('[data-testid="text-editor"]')),
                  scope: document.querySelector('[data-testid="inspector-scope"]')?.getAttribute('data-count') || '',
                  segOn: (document.querySelector('.dw-seg-item.on')?.textContent || '').trim(),
                }))()`);
                throw new Error(`${err.message}｜${JSON.stringify(diag)}`);
              }
            },
            '.text-target.on', '.text-targets');

          // ⑭ 移动口径的单选点（检查器 · 整理页，类型切到「日期」才有分档单选）
          try {
            await evaluate(`document.querySelector('[data-testid="inspector-tab-organize"]')?.click()`);
            // 检查器里的移动是紧凑形态，先按「更多方式」把类型选择摆出来，再切到「日期」
            await evaluate(`document.querySelector('[data-testid="ops-move-advanced"]')?.click()`);
            await sleep(220);
            try {
              await waitFor(`document.querySelector('[data-testid="ops-move-kind-date"]')`, '整理页（状态面全覆盖）', 6000);
            } catch (err) {
              const diag = await evaluate(`(() => ({
                segOn: (document.querySelector('.dw-seg-item.on')?.textContent || '').trim(),
                organizeTab: Boolean(document.querySelector('[data-testid="inspector-tab-organize"]')),
                bodyText: (document.querySelector('[data-testid="inspector-body"]')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 90),
              }))()`);
              throw new Error(`${err.message}｜${JSON.stringify(diag)}`);
            }
            await evaluate(`document.querySelector('[data-testid="ops-move-kind-date"]')?.click()`);
            await waitFor(`document.querySelector('.mini-radio span.on i')`, '移动日期分档（状态面全覆盖）', 5000);
            const dot = await readPseudo('.mini-radio span.on i', '::after');
            const offDot = await readPseudo('.mini-radio span:not(.on) i', '::after');
            // 伪元素存在（content 不是 none，哪怕内容是空串）且底色是系统 CanvasText/Highlight，才算实心形状通道
            const solid = !!dot && dot.content !== 'none' && dot.a === 1
              && (norm(dot.bg) === norm(sysProbe.canvasText) || norm(dot.bg) === hl);
            const hollow = !offDot || offDot.content === 'none' || offDot.a === 0;
            check(`${tag2} 移动日期分档单选点 能与非状态元素区分`, solid && hollow,
              `选中点 ::after=${dot ? `${dot.content}/${dot.bg}(a=${dot.a})` : '不在场'} ｜ 未选点 ::after=${offDot ? `${offDot.content}/${offDot.bg}(a=${offDot.a})` : '不在场'}；系统 CanvasText=${sysProbe.canvasText}`);
          } catch (e) {
            check(`${tag2} 移动日期分档单选点 能与非状态元素区分`, false, `入口打不开：${e.message}`);
          }

          // ⑮ 检查器写回开关开态
          await surface('检查器写回开关开态',
            async () => {
              await evaluate(`document.querySelector('[data-testid="inspector-tab-attrs"]')?.click()`);
              await waitFor(`document.querySelector('[data-testid="hig-attr-toggle"]')`, '检查器属性页（状态面全覆盖）', 6000);
              await evaluate(`document.querySelector('[data-testid="hig-attr-toggle"]')?.click()`);
              await waitFor(`document.querySelector('.hig-insp-writeback.on')`, '写回开关开态（状态面全覆盖）', 5000);
            },
            '.hig-insp-writeback.on', '.hig-insp-action:not(.hig-insp-writeback)',
            async () => {
              await evaluate(`document.querySelector('[data-testid="hig-attr-toggle"]')?.click()`);
              await evaluate(`document.querySelector('[data-testid="inspector-close"]')?.click()`);
              await sleep(220);
            });

          // ⑯ 输入框历史下拉当前项（真键盘/指针：先填一次让它入历史，再把指针移到第一条）
          try {
            await closeAll();
            await openRules();
            if (!(await evaluate(`Boolean(document.querySelector('[data-testid="replace-find"]'))`))) {
              await evaluate(`document.querySelector('[data-testid="rule-card"][data-rule-type="replace"]')?.click()`);
              await sleep(320);
            }
            await evaluate(`(() => { const el = document.querySelector('[data-testid="replace-find"]'); el?.focus(); })()`);
            // 先写一个和现值不同的内容，失焦才会真的入历史；读完再把值还原成「甲」
            await setField('replace-find', '甲x');
            await sleep(160);
            await evaluate(`document.querySelector('[data-testid="replace-find"]')?.blur()`);
            await sleep(360);
            if (!(await evaluate(`Boolean(document.querySelector('[data-testid="hist-toggle"]'))`))) throw new Error('历史入口没出现（这一格没有历史）');
            await evaluate(`document.querySelector('[data-testid="hist-toggle"]')?.click()`);
            await waitFor(`document.querySelector('[data-testid="hist-panel"] .hist-item')`, '历史下拉（状态面全覆盖）', 5000);
            await pointerTo('[data-testid="hist-panel"] .hist-item');
            await waitFor(`document.querySelector('.hist-item.active')`, '历史下拉当前项（状态面全覆盖）', 4000);
            const r = await readState('.hist-item.active');
            const ok = !!r && r.forced === true && ((r.a === 1 && norm(r.bg) === hl) || (r.ow >= 2 && r.ost !== 'none'));
            check(`${tag2} 历史下拉当前项 能与非状态元素区分`, ok, why(r));
            await esc();
            await setField('replace-find', '甲');
            await sleep(160);
          } catch (e) {
            check(`${tag2} 历史下拉当前项 能与非状态元素区分`, false, `入口打不开：${e.message}`);
            await esc();
          }
          await closeAll();
        }

        // ⑤ 明暗两档确实不同（防「暗档没切过去，两份读数一模一样」）
        if (!dark) {
          await evaluate(`document.querySelector('[data-testid="settings-close"]')?.click()`);
          await sleep(200);
        }
        out.cells.push({ skin, theme: dark ? 'dark' : 'light', closeSettings: true });
      }
    }
    const lightBg = out.cells.find((c) => c.mode === 'normal' && c.theme === 'light')?.bodyBg;
    const darkBg = out.cells.find((c) => c.mode === 'normal' && c.theme === 'dark')?.bodyBg;
    check('明暗两档确为两套配色', !!lightBg && !!darkBg && lightBg !== darkBg, `light=${lightBg} dark=${darkBg}`);
  } finally {
    try { if (cdp) await cdp.send('Browser.close'); } catch { /* ignore */ }
    child.kill();
    server.close();
    fs.closeSync(log);
  }

  const passed = out.checks.filter((c) => c.ok).length;
  const failed = out.checks.length - passed;
  out.passed = passed;
  out.failed = failed;
  fs.writeFileSync(path.join(OUT, 'motion.json'), JSON.stringify(out, null, 2));
  const md = ['# 动效探针读数', '', `- 现场：${out.cells.filter((c) => c.mode).length} 个（3 皮肤 × 2 明暗 × 3 档）`, `- 判据：${passed}/${out.checks.length} 通过`, ''];
  for (const c of out.checks) md.push(`- ${c.ok ? '✓' : '✗'} ${c.name} — ${c.detail}`);
  fs.writeFileSync(path.join(OUT, 'motion.md'), `${md.join('\n')}\n`);
  for (const c of out.checks) if (!c.ok) console.log(`  ✗ ${c.name} — ${c.detail}`);
  console.log(`动效探针：${out.checks.length} 条判据，通过 ${passed}，失败 ${failed}（读数见 e2e/probe-out/motion.{json,md}）`);
  console.log(failed ? 'RESULT motion-probe 有判据未过' : 'RESULT motion-probe 全过');
  process.exit(failed ? 1 : 0);
}

run().catch((e) => {
  console.error(`探针异常：${e.message}`);
  process.exit(2);
});
