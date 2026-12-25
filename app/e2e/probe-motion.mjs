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

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const DIST = path.join(APP_ROOT, 'dist');
const OUT = path.join(HERE, 'probe-out');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SKINS = ['hig', 'fluent', 'material'];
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
          if ((await evaluate(`document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') === 'true'`))
            || !(await evaluate(`Boolean(document.querySelector('[data-testid="rules-cue"]'))`))) {
            for (let guard = 0; guard < 3; guard += 1) {
              const state = await evaluate(`(() => {
                const peek = document.querySelector('[data-testid="rules-peek"]');
                return { cue: !!document.querySelector('[data-testid="rules-cue"]'), open: peek?.getAttribute('data-open') === 'true' };
              })()`);
              if (state.cue && !state.open) break;
              await evaluate(`document.querySelector('[data-testid="open-rules"]')?.click()`);
              await sleep(360);
            }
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
          if (edge) {
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: edge.x, y: edge.y, buttons: 0 });
            await sleep(110);
            armed = await evaluate(`document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-armed') === 'true'`);
            cue = await nodeOf('[data-testid="rules-cue"]');
            // 位移是 dur-4（200ms），110ms 时还在路上——终值要等它走完再读，别拿中途矩阵当结果
            await sleep(320);
            cueEnd = await evaluate(`(() => {
              const el = document.querySelector('[data-testid="rules-cue"]');
              return el ? String(getComputedStyle(el).transform || 'none').trim() : '不在场';
            })()`);
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 240, y: 300, buttons: 0 });
            await sleep(320);
          }
          const cueMove = transAt(cue, 'transform');
          const cueOk = armed && !!cueMove && seconds(cueMove.dur) === seconds(tok.d4)
            && /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/.test(cueEnd);
          check(`${tag} 边缘提示位移过渡=dur-4 且到位归零`, cueOk,
            `armed=${armed} 位移过渡=${cueMove ? cueMove.dur : '无 transform 过渡'} 到位 transform=${cueEnd}`);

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
          const knobs = await evaluate(`(() => {
            const px = (v) => parseFloat(v) || 0;
            const out = [];
            for (const el of document.querySelectorAll('.switch')) {
              const cs = getComputedStyle(el);
              const ps = getComputedStyle(el, '::after');
              if (ps.display === 'none' || ps.content === 'none') continue;
              const t = el.getBoundingClientRect();
              const m = /matrix\\(([^)]+)\\)/.exec(String(ps.transform || 'none'));
              const n = m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0];
              const w = px(ps.width);
              const h = px(ps.height);
              out.push({
                id: (el.getAttribute('data-testid') || el.className || 'switch').toString().slice(0, 40),
                on: el.classList.contains('on'),
                pad: px(cs.getPropertyValue('--sw-pad')),
                track: { l: t.left, t: t.top, r: t.right, b: t.bottom },
                knob: { l: t.left + px(ps.left) + n[4], t: t.top + px(ps.top) + n[5], w, h },
              });
            }
            return out;
          })()`);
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
