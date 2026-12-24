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
            const bad = snap.rows.flatMap((r) => [...r.td, ...r.ad].filter((s) => s && s !== '0s' && !TOKEN_SECONDS.has(s))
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
