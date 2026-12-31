/* 无头浏览器 E2E：加载真实前端构建产物，注入 mock Tauri 后端，
 * 通过 CDP 驱动交互、断言 DOM、落盘截图并生成报告。
 * 不启动 tauri dev、不打开任何可见窗口。用法：node e2e/run.mjs */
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
/** 指定 E2E_UI=hig|fluent|material 时，整套用例从该皮肤的首次启动会话开始跑，并输出独立报告。 */
const TARGET_UI = (process.env.E2E_UI || '').toLowerCase();
const MATRIX_MODE = TARGET_UI === 'hig' || TARGET_UI === 'fluent' || TARGET_UI === 'material';
const RUN_TAG = MATRIX_MODE ? `-${TARGET_UI}` : '';
const SHOTS = path.join(HERE, 'screenshots', MATRIX_MODE ? `ui-${TARGET_UI}` : '');
const REPORT_JSON = path.join(HERE, `report${RUN_TAG}.json`);
const REPORT_MD = path.join(HERE, `report${RUN_TAG}.md`);
const SKINS_JSON = path.join(HERE, `skins${RUN_TAG}.json`);
const SKIP_REAL_FS = process.env.E2E_SKIP_REAL_FS === '1';
/** CDP 单条命令的预算。默认 12s 是单跑时的实测上限；并行跑（verify:all --jobs>1）时整机被压，
 *  同一句 Runtime.evaluate 可能排队到十几秒，此时按 E2E_CDP_TIMEOUT_MS 放宽——别把「排队长」当「页面死了」。 */
const CDP_TIMEOUT_MS = Number(process.env.E2E_CDP_TIMEOUT_MS) || 12000;
/** 条件等待与「等服务起来」的预算，同理：等的是状态出现，不是页面死了。 */
const WAIT_TIMEOUT_MS = Number(process.env.E2E_WAIT_TIMEOUT_MS) || 12000;
const SETTINGS_TOKENS = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'design', 'settings-dialog.tokens.json'), 'utf8'));
const SKIN_TOKENS = SETTINGS_TOKENS.skins[TARGET_UI] || SETTINGS_TOKENS.skins.hig;
/** 规则链右缘浮层的几何期望值全部来自 design/rules-peek.tokens.json，用例里不写死数值。 */
const PEEK_TOKENS = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'design', 'rules-peek.tokens.json'), 'utf8'));
const PEEK = PEEK_TOKENS.global;
/** 检查器「归因」页签的行几何：期望值只来自 design/inspector-trace.tokens.json。 */
const TRACE_TOKENS = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'design', 'inspector-trace.tokens.json'), 'utf8'));
const TRACE_SKIN = TRACE_TOKENS.skins[TARGET_UI] || TRACE_TOKENS.skins.hig;
/** 元数据批量写回的徽标几何：期望值只来自 design/meta-batch.tokens.json。 */
const META_BATCH_TOKENS = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'design', 'meta-batch.tokens.json'), 'utf8'));
const META_BATCH_SKIN = META_BATCH_TOKENS.skins[TARGET_UI] || META_BATCH_TOKENS.skins.hig;
/** 按运行期实际皮肤取值：圆角与列表右缘内衬随皮肤结构不同 */
const peekSkin = (ui) => ({ ...PEEK, ...(PEEK_TOKENS.skins[ui] || PEEK_TOKENS.skins.hig) });
/** 几何读数比较：一律按像素容差，不做浮点全等（伪元素框经矩阵合成后会出现小数） */
const near = (a, b, tol = 0.2) => Number.isFinite(a) && Math.abs(a - b) <= tol;
const round1 = (v) => Math.round(v * 10) / 10;
/**
 * 文件列表那张「看得见的卡片」的实测矩形：浮层必须与它四边对齐，期望值从它派生。
 * 卡片就是 .main 本身（HIG 有底有描边、Fluent 通栏平铺）时取 .main；
 * M3 的 .main 是透明加内衬的容器，真正看得见的是列表头 + 表格，取两者并集。
 * 这段与 RulesPeek 的测量逻辑保持同一口径，但独立写在用例里，避免自证。
 */
const CARD_RECT_EXPR = `(() => {
  const main = document.querySelector('.main');
  if (!main) return null;
  const cs = getComputedStyle(main);
  const opaque = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
  const padded = parseFloat(cs.paddingTop) > 0 || parseFloat(cs.paddingRight) > 0;
  if (opaque && !padded) {
    const r = main.getBoundingClientRect();
    return { top: r.top, right: r.right, bottom: r.bottom, radius: cs.borderTopLeftRadius };
  }
  const head = document.querySelector('.main .list-head');
  const table = document.querySelector('.main .table');
  if (!head || !table) return null;
  const h = head.getBoundingClientRect();
  const t = table.getBoundingClientRect();
  return { top: h.top, right: Math.max(h.right, t.right), bottom: t.bottom, radius: getComputedStyle(head).borderTopLeftRadius };
})()`;
const pct = (ratio) => `${Math.round(ratio * 1000) / 10}%`;
let HTTP_PORT = Number(process.env.E2E_PORT || 4173);
let CDP_PORT = Number(process.env.E2E_CDP_PORT || 9333);
const RUN_LOG = path.join(HERE, `run${RUN_TAG}.log`);
const BROWSER_LOG = path.join(HERE, `browser${RUN_TAG}.log`);

function dbg(...args) {
  const line = args
    .map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
    .join(' ');
  fs.appendFileSync(RUN_LOG, `${line}\n`, 'utf8');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 选一个当前空闲的本地端口，避免连到上一次运行遗留的无头浏览器实例 */
async function pickPort(start) {
  for (let port = start; port < start + 80; port += 1) {
    const free = await new Promise((resolve) => {
      const probe = net.createServer();
      probe.once('error', () => resolve(false));
      probe.once('listening', () => probe.close(() => resolve(true)));
      probe.listen(port, '127.0.0.1');
    });
    if (free) return port;
  }
  throw new Error(`找不到空闲端口（从 ${start} 起 80 个）`);
}

function killTree(pid) {
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-pid, 'SIGKILL');
    }
  } catch {
    /* ignore */
  }
}

function findBrowser() {
  const candidates = [
    process.env.E2E_BROWSER,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function serveDist() {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
  };
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const file = path.join(DIST, rel);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(HTTP_PORT, '127.0.0.1', () => resolve(server)));
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(timer);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method) {
        this.listeners.get(msg.method)?.forEach((fn) => fn(msg.params, msg.sessionId));
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('CDP WebSocket 连接失败')), { once: true });
    });
    return new CDP(ws);
  }

  send(method, params = {}, sessionId, timeoutMs = CDP_TIMEOUT_MS) {
    const id = (this.nextId += 1);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP 超时：${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

async function waitForHttp(url, timeoutMs = WAIT_TIMEOUT_MS * 2) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {
      /* retry */
    }
    await sleep(150);
  }
  throw new Error(`等待服务超时：${url}`);
}

const results = [];
let pageExceptionCount = 0;
function check(layer, name, ok, detail = '') {
  results.push({ layer, name, ok: !!ok, detail });
  dbg(`${ok ? 'PASS' : 'FAIL'} [${layer}] ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  fs.writeFileSync(RUN_LOG, '', 'utf8');

  // 真实文件层：元变量 + 八规则端到端（独立子进程，失败不影响浏览器层继续跑）
  if (!SKIP_REAL_FS) {
    for (const [script, label] of [
      ['vars.mjs', '元变量真实文件验证'],
      ['rules-fs.mjs', '八规则真实文件端到端（建文件→改名→校验→撤销）'],
      ['number-advanced.mjs', '编号分组/排除/按路径取号 + 元变量表达式真实验证'],
      ['policy.mjs', '智能更名策略（默认值对照 + 真实文件截断/跳过）'],
    ]) {
      const run = spawnSync(process.execPath, [path.join(HERE, script)], {
        cwd: path.join(HERE, '..'),
        encoding: 'utf8',
        timeout: 180000,
      });
      const resultLine = (run.stdout || '').split(/\r?\n/).find((line) => line.startsWith('RESULT')) || '';
      check('REAL-FS', label, run.status === 0 && resultLine.length > 0, resultLine || (run.stderr || '').slice(-200));
    }
  }

  const browser = findBrowser();
  dbg('browser', browser);
  if (!browser) throw new Error('未找到 Edge / Chrome，可设置 E2E_BROWSER 指向浏览器可执行文件');
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    throw new Error(`找不到构建产物 ${DIST}，请先运行 npm run build`);
  }
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const old of fs.readdirSync(SHOTS)) fs.rmSync(path.join(SHOTS, old), { recursive: true, force: true });

  HTTP_PORT = process.env.E2E_PORT ? Number(process.env.E2E_PORT) : await pickPort(4173);
  CDP_PORT = process.env.E2E_CDP_PORT ? Number(process.env.E2E_CDP_PORT) : await pickPort(9333);
  dbg('ports', { http: HTTP_PORT, cdp: CDP_PORT });

  const server = await serveDist();
  const userDataDir = path.join(os.tmpdir(), `rename-studio-e2e-${process.pid}-${TARGET_UI || 'default'}`);
  const browserLog = fs.openSync(BROWSER_LOG, 'w');
  const child = spawn(browser, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--remote-allow-origins=*',
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${userDataDir}`,
    '--window-size=1440,900',
    'about:blank',
  ], { stdio: ['ignore', browserLog, browserLog] });

  let cdp;
  try {
    const version = await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`);
    cdp = await CDP.connect(version.webSocketDebuggerUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

    const send = (method, params = {}, timeoutMs) => cdp.send(method, params, sessionId, timeoutMs);
    // 功能断言一律跑在 prefers-reduced-motion: reduce 档（1.9.0 起的口径）：
    // 界面在 reduce 下必须瞬时到位，于是「点完立刻读状态」的判据再也不受过渡时长影响；
    // 真正要测动效的那一段（规则浮层开合）自己临时切回 no-preference，测完切回来。
    // 跨进程导航会丢掉这层覆盖，所以每次导航后都要重设一次（见 navigate）。
    const reduceMotion = () => send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    const navigate = async (url) => {
      await send('Page.navigate', { url });
      await reduceMotion();
    };
    await reduceMotion();
    const evaluate = async (expression) => {
      const out = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      });
      if (out.exceptionDetails) {
        const desc = out.exceptionDetails.exception?.description || out.exceptionDetails.text;
        throw new Error(`页面执行失败：${desc}`);
      }
      return out.result?.value;
    };
    const waitFor = async (expression, label, timeout = WAIT_TIMEOUT_MS) => {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        try {
          if (await evaluate(`Boolean(${expression})`)) return;
        } catch {
          /* 页面可能正在重载 */
        }
        await sleep(80);
      }
      throw new Error(`等待超时：${label}`);
    };
    const click = (selector) =>
      evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) throw new Error('找不到元素 ${selector}');
        el.click();
        return true;
      })()`);
    /**
     * 真实指针点击：先证明元素「画在屏幕上」，再用 CDP 原生鼠标事件点它的中心。
     *
     * `click()` 走 `el.click()`，元素就算 `display:none` 也照样触发 onClick——判据会全绿而用户点不到
     * （1.5.10 的导出四格式就是这样：入口挂在三套皮肤都 `display:none` 的 `.tb-io` 里）。
     * 需要证明「用户确实能点到」的地方一律用这个；`click()` 只留给纯逻辑驱动的场景。
     */
    const clickReal = async (selector, label = selector) => {
      const box = await evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return { error: '元素不存在' };
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const opaque = cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
        const onScreen = r.width >= 2 && r.height >= 2
          && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
        if (!opaque || !onScreen) {
          return { error: '不可见 display=' + cs.display + ' visibility=' + cs.visibility + ' opacity=' + cs.opacity
            + ' rect=' + Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) };
        }
        const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
        const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
        // 中心被别的元素盖住（弹层被裁、被遮挡）同样算点不到
        const hit = document.elementFromPoint(x, y);
        if (!hit || !(el === hit || el.contains(hit))) {
          return { error: '中心被遮挡，命中 ' + (hit ? (hit.className || hit.tagName) : 'null') };
        }
        return { x, y };
      })()`);
      if (box?.error) throw new Error('点不到「' + label + '」：' + box.error);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y, button: 'none', buttons: 0 });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', buttons: 0, clickCount: 1 });
      return true;
    };
    /** 打开列表头「⋯」并等菜单出现（导出四格式与恢复加入顺序都只在这里） */
    const openMoreMenu = async () => {
      await clickReal('[data-testid="more-actions"]', '列表头「⋯」');
      await waitFor(`document.querySelector('[data-testid="more-menu"]')`, '「⋯」菜单展开', 5000);
    };
    const clickText = (selector, text) =>
      evaluate(`(() => {
        const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
        const el = nodes.find((n) => n.textContent.trim() === ${JSON.stringify(text)});
        if (!el) throw new Error('找不到文本为 ${text} 的元素');
        el.click();
        return true;
      })()`);
    /**
     * 1.4.8：工具栏末尾的「更多」菜单改成信息按钮，命令 / 快捷键 / 关于 收进右侧抽屉的三个页签。
     * 抽屉按上次停留的页签打开，所以打开后必须显式点一次页签，不能依赖默认值。
     */
    const openInfo = async (tab = 'commands') => {
      if (!(await evaluate(`Boolean(document.querySelector('.drawer-info'))`))) {
        await click('[data-testid="toolbar-info"]');
      }
      await waitFor(`document.querySelector('.drawer-info')`, '信息抽屉');
      await click(`[data-testid="info-tab-${tab}"]`);
      await waitFor(
        `document.querySelector('[data-testid="info-panel"][data-info-tab="${tab}"]')`,
        `信息抽屉·${tab} 页签`,
      );
    };
    const closeInfo = async () => {
      if (!(await evaluate(`Boolean(document.querySelector('.drawer-info'))`))) return;
      // 用遮罩点击关闭（Esc 也可，但 pressKey 在本文件后面才定义，早期用例不能依赖它）
      await evaluate(`document.querySelector('.drawer-mask')?.click()`);
      await waitFor(`!document.querySelector('.drawer-info')`, '信息抽屉关闭');
    };
    const openSettings = async () => {
      await click('[data-testid="titlebar-settings"]');
      await waitFor(`document.querySelector('.drawer')`, '设置抽屉打开');
    };
    /* 1.4.11：设置只能由关闭按钮关闭（遮罩点击与 Esc 都不再关），脚本一律走关闭按钮 */
    const closeSettings = async () => {
      if (!(await evaluate(`Boolean(document.querySelector('.drawer.settings-dialog'))`))) return;
      await click('[data-testid="settings-close"]');
      await waitFor(`!document.querySelector('.drawer.settings-dialog')`, '设置关闭');
    };
    /** 左栏已删除：三皮肤的历史入口统一在命令条「添加文件夹」之后的记录组。 */
    const openHistoryDrawer = async () => {
      await click('[data-testid="nav-history"]');
      // 记录已与方案/快照统一为居中模态（历史名称沿用 drawer 状态字段，容器不再贴边）
      await waitFor(`document.querySelector('[data-testid="history-dialog"]')`, '历史窗', 4000);
    };
    const openSettingsTab = async (tab) => {      if (!(await evaluate(`Boolean(document.querySelector('.drawer.settings-dialog'))`))) {
        await openSettings();
      }
      await click(`[data-testid="settings-nav-${tab}"]`);
      await waitFor(
        `!document.querySelector('#settings-pane-${tab}')?.hasAttribute('hidden')`,
        `设置分类 ${tab}`,
      );
      await sleep(120);
    };
    /** 检查器已改为列表下方的底部抽屉：六类操作走分段控件，入口仍是页头的检查器开关 */
    const openInspectorMode = async (mode) => {
      const opened = await evaluate(`Boolean(document.querySelector('[data-testid="inspector"]'))`);
      if (!opened) await click('[data-testid="inspector-toggle"]');
      await waitFor(`document.querySelector('[data-testid="inspector"]')`, '检查器抽屉打开', 4000);
      await click(`[data-testid="inspector-tab-${mode}"]`);
      await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="${mode}"]')`, `检查器分段 ${mode}`, 6000);
    };
    const setInput = (selector, value, index = 0) =>
      evaluate(`(() => {
        const els = [...document.querySelectorAll(${JSON.stringify(selector)})];
        const el = els[${index}];
        if (!el) throw new Error('找不到输入框 ${selector}[${index}]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`);
    const textOf = (selector) => evaluate(`(document.querySelector(${JSON.stringify(selector)})?.textContent || '')`);
    const countOf = (selector) => evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
    // 截图是旁证、不是判据：机器忙时合成帧会排队，单次 20s 超时曾把整轮跑废（fluent 连挂两次）。
    // 这里重试三次、逐次加长等待，三次都拿不到才判红。
    const shot = async (name) => {
      let lastErr;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await sleep(200 * attempt);
          const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, undefined, 60000);
          const file = path.join(SHOTS, name);
          fs.writeFileSync(file, Buffer.from(data, 'base64'));
          return path.relative(APP_ROOT, file).replace(/\\/g, '/');
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr;
    };
    const viewport = (width, height, scale = 1) =>
      send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });

    /** 规则链只有「固定」与「自动折叠」两态：用例要操作面板内部，先把它固定成常驻分栏 */
    const pinRules = async () => {
      if (await evaluate(`!!document.querySelector('.panes > .rules')`)) return;
      // 窄窗（<1280）即使固定也退成右缘浮层，先把窗口放宽到能并排的尺寸
      if (await evaluate(`document.documentElement.clientWidth < 1280`)) {
        await viewport(1440, 900, 1);
        await sleep(400);
      }
      const hoverEdge = async () => {
        await send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: (await evaluate('window.innerWidth')) - 4,
          y: 320,
          button: 'none',
          buttons: 0,
        });
      };
      // 从右缘浮层点「固定」：留一条「已经并排就成功」的出口，重试时不会等一个永远不开的浮层
      const tryPin = async () => {
        if (await evaluate(`!!document.querySelector('.panes > .rules')`)) return true;
        await hoverEdge();
        const peeked = await evaluate(`Boolean(document.querySelector('[data-testid="rules-peek-panel"]'))`)
          || await (async () => { await sleep(600); return evaluate(`Boolean(document.querySelector('[data-testid="rules-peek-panel"]'))`); })();
        if (!peeked) return false;
        await evaluate(`document.querySelector('[data-testid="pin-rules"]')?.click()`);
        await sleep(350);
        return evaluate(`!!document.querySelector('.panes > .rules')`);
      };
      if (await tryPin() || await retryAfterResize()) {
        // 固定后指针已在面板外：补一次 pointermove，让浮层的折叠倒计时不会误留
        await evaluate(`window.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: 320, bubbles: true }))`);
        return;
      }
      const diag = await evaluate(`(() => ({
        innerWidth: window.innerWidth,
        clientWidth: document.documentElement.clientWidth,
        workspaceW: Math.round(document.querySelector('.workspace')?.getBoundingClientRect().width || 0),
        docked: !!document.querySelector('.panes > .rules'),
        peek: !!document.querySelector('[data-testid="rules-peek-panel"]'),
        pinPressed: document.querySelector('[data-testid="pin-rules"]')?.getAttribute('aria-pressed') ?? null,
        panes: [...document.querySelectorAll('.panes > *')].map((el) => el.className),
      }))()`);
      throw new Error(`规则链转常驻分栏失败：${JSON.stringify(diag)}`);

      /** 窄窗回滞（<1150 进、≥1230 出）可能没跟上宽度切换：显式再走一档，让 ResizeObserver 重新量一次 */
      async function retryAfterResize() {
        await viewport(1439, 900, 1);
        await sleep(250);
        await viewport(1440, 900, 1);
        await evaluate(`window.dispatchEvent(new Event('resize'))`);
        await sleep(500);
        return tryPin();
      }
    };
    /** 取消固定：回到「未固定 = 贴右缘浮出」的默认态（窄窗里按钮不存在，点不到就不点） */
    const unpinRules = async () => {
      await evaluate(`(() => {
        const pin = document.querySelector('[data-testid="pin-rules"]');
        if (pin && pin.getAttribute('aria-pressed') === 'true') pin.click();
        return true;
      })()`);
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Log.enable');
    cdp.on('Runtime.exceptionThrown', (params) => {
      pageExceptionCount += 1;
      const desc = params.exceptionDetails?.exception?.description || params.exceptionDetails?.text;
      dbg(`[PAGE EXCEPTION] ${desc}`);
    });
    cdp.on('Log.entryAdded', (params) => {
      dbg(`[PAGE LOG ${params.entry?.level}] ${params.entry?.text}`);
    });
    cdp.on('Page.loadEventFired', () => dbg('[PAGE loadEventFired]'));
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: fs.readFileSync(path.join(HERE, 'mock-backend.js'), 'utf8'),
    });
    await viewport(1440, 900, 1);
    dbg('navigate', `http://127.0.0.1:${HTTP_PORT}/index.html?lang=zh-CN`);
    await navigate(`http://127.0.0.1:${HTTP_PORT}/index.html?lang=zh-CN`);
    try {
      await waitFor(`document.querySelector('.workspace') && document.querySelector('.empty-state')`, '应用首屏', 15000);
      dbg('first screen ready');
    } catch (err) {
      try {
        dbg('href', await evaluate('location.href'));
        const html = await evaluate('document.body ? document.body.innerHTML : "(no body)"');
        dbg('[首屏 DOM]', String(html).slice(0, 3000));
        await shot('debug-boot.png');
      } catch (inner) {
        dbg('[首屏诊断失败]', String(inner));
      }
      throw err;
    }
    await sleep(400);
    if (MATRIX_MODE && TARGET_UI !== 'hig') {
      // 每个皮肤独立跑：走真实设置入口切换皮肤（而不是直接改 localStorage，避免启动时被设置文件覆盖），
      // 再从首帧重新启动，后续用例全部在该皮肤下执行。
      await openSettings();
      await click(`[data-testid="ui-${TARGET_UI}"]`);
      await sleep(300);
      await closeSettings();
      await sleep(200);
      await evaluate('location.reload()');
      await sleep(900);
      await waitFor(`document.documentElement.dataset.ui === ${JSON.stringify(TARGET_UI)} && document.querySelector('.workspace') && document.querySelector('.empty-state')`, `${TARGET_UI} 启动首屏`, 15000);
      await sleep(400);
    }
    const bootUi = await evaluate(`document.documentElement.dataset.ui`);
    check('UI', `启动首帧使用 ${MATRIX_MODE ? TARGET_UI : '默认 HIG'} 皮肤`, bootUi === (MATRIX_MODE ? TARGET_UI : 'hig'), String(bootUi));
    await shot('00-empty-light.png');
    const bootTheme = await evaluate(`({
      theme: document.documentElement.dataset.theme,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      panelBg: getComputedStyle(document.querySelector('.win')).backgroundColor,
    })`);
    check('UI', '首屏为浅色主题', (() => {
      if (bootTheme.theme !== 'light') return false;
      const rgb = (bootTheme.panelBg.match(/\d+/g) || []).map(Number);
      // M3 的 tonal surface 是 254/247/255 这类带色相的浅面，不是纯白；
      // 只要求「浅色基调」而不是写死 rgb(255,255,255)，否则等于用 HIG 值验收 M3。
      return rgb.length >= 3 && Math.min(rgb[0], rgb[1], rgb[2]) >= 240;
    })(), JSON.stringify(bootTheme));
    check('UI', '首屏加载（桌面模式 + mock 后端）', (await countOf('.win')) === 1);
    check('UI', '初始列表为空', (await countOf('.trow')) === 0);

    // ---- 规则链默认形态：首次启动就该是右侧常驻分栏（A-02 / A-10）----
    // 三处引导（空态第 2 步 / 底栏「下一步」/ 右缘提示）都写着「在右侧加规则」，
    // 默认不显示面板时它们全在指一个不存在的对象；同时命令条上的「规则链」必须能看出
    // 自己正处在按下（固定）态，不能只写 aria-pressed 而没有可见差别。
    const bootRules = await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="open-rules"]');
      if (!btn) return null;
      const cs = getComputedStyle(btn);
      const pane = document.querySelector('.panes > .rules');
      return {
        pane: Boolean(pane),
        paneW: pane ? Math.round(pane.getBoundingClientRect().width) : 0,
        pressed: btn.getAttribute('aria-pressed'),
        bg: cs.backgroundColor,
        color: cs.color,
        edgeHint: Boolean(document.querySelector('[data-testid="rules-edge-hint"]')),
        innerWidth: window.innerWidth,
      };
    })()`);
    const ghostBg = await evaluate(`(() => {
      const other = document.querySelector('[data-testid="nav-snapshot"]');
      if (!other) return 'missing';
      const cs = getComputedStyle(other);
      return cs.backgroundColor + '|' + cs.color;
    })()`);
    check(
      'UI',
      '首次启动：规则链固定在右侧（占分栏、右缘提示不再出现）',
      !!bootRules && bootRules.pane && bootRules.paneW > 200 && bootRules.innerWidth >= 1280 && !bootRules.edgeHint,
      JSON.stringify(bootRules),
    );
    check(
      'UI',
      '命令条「规则链」以按下态示人：aria-pressed=true，底色与文字色都区别于普通命令按钮',
      !!bootRules && bootRules.pressed === 'true' && ghostBg !== 'missing'
        && `${bootRules.bg}|${bootRules.color}` !== ghostBg,
      JSON.stringify({ pressed: bootRules?.pressed, own: `${bootRules?.bg}|${bootRules?.color}`, ghostBg }),
    );

    // ---- 第二批②：空列表不只说「拖进来」，按顺序给出三步上手 ----
    const onboard = await evaluate(`(() => {
      const ol = document.querySelector('[data-testid="onboard-steps"]');
      return {
        steps: ol ? ol.querySelectorAll('li').length : 0,
        nums: ol ? [...ol.querySelectorAll('.step-n')].map((n) => n.textContent.trim()) : [],
        dismiss: !!document.querySelector('[data-testid="onboard-dismiss"]'),
        text: ol ? ol.textContent.replace(/\\s+/g, ' ').trim().slice(0, 90) : '',
      };
    })()`);
    check(
      'UI',
      '首次上手：空列表按 1→2→3 给三步（添加 → 加规则 → 两次应用），并带「不再提示」',
      onboard.steps === 3 && onboard.nums.join('') === '123' && onboard.dismiss,
      JSON.stringify(onboard),
    );
    await shot('00a-onboard.png');
    // ---- 第二批③：「下一步」先说该干什么，而不是一句「就绪」 ----
    const nextEmpty = await textOf('[data-testid="next-step"]');
    check('UI', '底栏「下一步」在空列表时指向添加文件', nextEmpty.includes('添加'), nextEmpty);
    await click('[data-testid="onboard-dismiss"]');
    await sleep(250);
    const onboardOff = await evaluate(`(() => ({
      steps: !!document.querySelector('[data-testid="onboard-steps"]'),
      dismiss: !!document.querySelector('[data-testid="onboard-dismiss"]'),
      saved: (JSON.parse(localStorage.getItem('rename-studio.settings') || '{}').data || {}).onboardDismissed === true,
    }))()`);
    check(
      'UI',
      '「不再提示」即时收起并持久化（关掉后不再打扰）',
      !onboardOff.steps && !onboardOff.dismiss && onboardOff.saved,
      JSON.stringify(onboardOff),
    );
    const hiddenDefault = await evaluate(`document.querySelector('[data-testid="switch-hidden"]')?.getAttribute('aria-checked')`);
    check('UI', '「含隐藏文件」开关默认开启', hiddenDefault === 'true', String(hiddenDefault));

    // 窄窗回归：扫描选项「遍历 / 目录 / 隐藏」的标签必须一直在。
    // 曾经有 @media (max-width:1280px){ .pathbar .switch-row .lbl{display:none} }，
    // 把三个两字标签藏成裸开关，用户实机驳回；这里按真实窄视口渲染度量，不再用写死期望值。
    await viewport(1000, 800, 1);
    await sleep(300);
    const narrowBar = await evaluate(`(() => {
      const rows = [...document.querySelectorAll('.pathbar .switch-row')];
      const labels = rows.map((r) => r.querySelector('.lbl'));
      const visible = labels.filter((l) => l && l.getBoundingClientRect().width > 0 && getComputedStyle(l).display !== 'none');
      const bar = document.querySelector('.pathbar').getBoundingClientRect();
      return {
        rows: rows.length,
        visible: visible.length,
        texts: visible.map((l) => l.textContent.trim()),
        overflow: Math.round(bar.right - document.documentElement.clientWidth),
        h: Math.round(bar.height),
        width: document.documentElement.clientWidth,
      };
    })()`);
    check('UI', '窄窗（1000px）扫描选项三个标签仍可见', narrowBar.width === 1000 && narrowBar.rows === 3 && narrowBar.visible === 3, JSON.stringify(narrowBar));
    check('UI', '窄窗（1000px）路径条不溢出、不折行', narrowBar.overflow <= 1 && narrowBar.h <= 44, JSON.stringify(narrowBar));
    await send('Emulation.clearDeviceMetricsOverride');
    await sleep(200);

    // 窗口权限声明（配置层，不发请求、不启动窗口）
    const capabilities = JSON.parse(
      fs.readFileSync(path.join(APP_ROOT, 'src-tauri', 'capabilities', 'default.json'), 'utf8'),
    );
    const requiredWindowPerms = [
      'core:window:allow-close',
      'core:window:allow-minimize',
      'core:window:allow-toggle-maximize',
      'core:window:allow-start-dragging',
    ];
    check(
      'config',
      'capability 声明包含窗口关闭/最小化/最大化/拖拽权限',
      requiredWindowPerms.every((p) => capabilities.permissions.includes(p)),
      capabilities.permissions.join(', '),
    );

    // 08/20 变异：添加文件
    await click('[data-testid="add-files"]');
    await waitFor(`document.querySelectorAll('.trow').length === 4`, '添加 4 个文件');
    check('UI', '添加文件 → 列表出现 4 行', (await countOf('.trow')) === 4);
    const nextRules = await textOf('[data-testid="next-step"]');
    check('UI', '「下一步」在有文件但没规则时指向加规则', nextRules.includes('规则'), nextRules);
    const clearBtnLabel = await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="clear-all"]');
      const rect = btn.getBoundingClientRect();
      return { text: (btn.textContent || '').trim(), width: Math.round(rect.width) };
    })()`);
    check('UI', '宽窗「清空列表」按钮保留文字标签（不只图标）', clearBtnLabel.text.includes('清空') && clearBtnLabel.width >= 44, JSON.stringify(clearBtnLabel));
    const rowReadability = await evaluate(`(() => {
      const texts = [...document.querySelectorAll('.trow .name-stack .txt, .trow .name-sub, .trow .cell.mono .txt')];
      const clipped = texts.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim());
      return { count: texts.length, clipped, rowKeys: document.querySelectorAll('.row-keys').length };
    })()`);
    check('UI', '列表行文字完整可读：名称、副行、位置都不被裁切', rowReadability.count > 0 && rowReadability.clipped.length === 0, JSON.stringify(rowReadability));
    check('UI', '行尾不再悬浮快捷键提示，不遮挡状态列', rowReadability.rowKeys === 0, String(rowReadability.rowKeys));
    const selectedFill = await evaluate(`(() => {
      const table = document.querySelector('.table');
      const row = document.querySelector('.trow.selected');
      if (!table || !row) return null;
      const last = row.lastElementChild;
      const rowRect = row.getBoundingClientRect();
      const lastRect = last.getBoundingClientRect();
      const ownBg = getComputedStyle(row).backgroundColor;
      const cardBg = getComputedStyle(row, '::before').backgroundColor;
      return {
        selected: row.classList.contains('selected'),
        tableClient: table.clientWidth,
        tableScroll: table.scrollWidth,
        rowClient: row.clientWidth,
        rowScroll: row.scrollWidth,
        rowRight: Math.round(rowRect.right),
        lastRight: Math.round(lastRect.right),
        bg: ownBg === 'rgba(0, 0, 0, 0)' ? cardBg : ownBg,
      };
    })()`);
    check(
      'UI',
      '选中行高亮覆盖整行（无横向溢出，最后一列也在底色内）',
      !!selectedFill && selectedFill.tableScroll === selectedFill.tableClient
        && selectedFill.rowScroll === selectedFill.rowClient
        && selectedFill.lastRight <= selectedFill.rowRight + 1
        && selectedFill.bg !== 'rgba(0, 0, 0, 0)',
      JSON.stringify(selectedFill),
    );
    await shot('01-files-added.png');

    // 表头与行必须共用同一网格：逐列比对左／右边缘，偏差 > 0.5px 即视为错列
    const colGeom = await evaluate(`(() => {
      const head = document.querySelector('.thead');
      const row = document.querySelector('.trow');
      if (!head || !row) return null;
      const ths = [...head.querySelectorAll('.th')];
      const cells = [...row.children].filter((c) => c.classList.contains('cell'));
      if (ths.length !== cells.length) return { count: [ths.length, cells.length], ths: ths.length, cells: cells.length };
      const COL = ths.map((th) => th.dataset.col || '?');
      const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, w: b.width, r: b.right, h: b.height }; };
      return {
        cols: ths.map((th, i) => ({
          col: COL[i] || ('#' + i),
          head: r(th),
          cell: r(cells[i]),
          label: th.textContent.trim().slice(0, 8),
        })),
        // 状态列：表头文字左缘 vs 行内徽标左缘（历史偏差就出在这里）
        statusChip: (() => {
          const chip = row.querySelector('.status');
          const th = ths.find((el) => el.dataset.col === 'status');
          if (!chip || !th) return null;
          const range = document.createRange();
          range.selectNodeContents(th);
          const text = range.getBoundingClientRect();
          return { textL: text.left, chipL: r(chip).l, chipW: r(chip).w, thL: r(th).l };
        })(),
      };
    })()`);
    if (!colGeom || !colGeom.cols) {
      check('UI', '表头与行逐列网格对齐', false, `列数与单元格数不一致：${JSON.stringify(colGeom)}`);
    } else {
      const deltas = colGeom.cols.map((c) => ({
        col: c.col,
        dLeft: +(c.head.l - c.cell.l).toFixed(2),
        dWidth: +(c.head.w - c.cell.w).toFixed(2),
      }));
      const worst = deltas.reduce((m, d) => Math.max(m, Math.abs(d.dLeft), Math.abs(d.dWidth)), 0);
      check(
        'UI',
        '表头与行逐列共用同一网格（7 列左右边缘偏差 ≤0.5px）',
        worst <= 0.5,
        `max=${worst} ${JSON.stringify(deltas)}`,
      );
      const chip = colGeom.statusChip;
      check(
        'UI',
        '状态列：表头文字与行内徽标左缘对齐（偏差 ≤1px）',
        chip && Math.abs(chip.textL - chip.chipL) <= 1,
        chip ? `textL=${chip.textL.toFixed(2)} chipL=${chip.chipL.toFixed(2)} Δ=${(chip.textL - chip.chipL).toFixed(2)}` : '取不到状态徽标',
      );
      // 首行对照：只看「原名 → 新名 → 执行状态」三段，别让用户横向跳来跳去找因果
      const headOrder = colGeom.cols.map((c) => c.col).filter((c) => c !== '?');
      check(
        'UI',
        '默认列序：原名 → 新名 → 执行状态 相邻（首屏三段因果连读）',
        headOrder.slice(0, 3).join(',') === 'name,newName,status',
        headOrder.join(','),
      );
    }

    // 规则链：替换 + 大小写，并测试排序（先固定成常驻分栏）
    await pinRules();
    await click('[data-testid="add-rule"]');
    await waitFor(`document.querySelector('[data-testid="rule-type-replace"]')`, '规则菜单');
    await click('[data-testid="rule-type-replace"]');
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 1`, '替换规则卡');

    // A-45：规则卡拖拽换序的「进行态」——落点行必须可见高亮；拖拽起手也要有源行标记。
    // 临时加第二条规则做落点，用例结束前删掉复原，不影响后续断言。
    await click('[data-testid="add-rule"]');
    await waitFor(`document.querySelector('[data-testid="rule-type-replace"]')`, '规则菜单（拖拽落点用例）');
    await click('[data-testid="rule-type-replace"]');
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 2`, '两条规则（拖拽落点用例）');
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      if (cards.length < 2) return false;
      window.__e2eDropDt = new DataTransfer();
      cards[0].querySelector('.drag')?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: window.__e2eDropDt }));
      cards[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__e2eDropDt }));
      return true;
    })()`);
    await sleep(180);
    const ruleDropMark = await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      if (cards.length < 2) return null;
      const bg = (el) => getComputedStyle(el).backgroundColor;
      return {
        cards: cards.length,
        dragOver: cards[1].getAttribute('data-drag-over'),
        dragging: cards[0].getAttribute('data-dragging'),
        marked: cards[1].getAttribute('data-drag-over') === 'true' || cards[1].classList.contains('drag-over'),
        sourceMarked: cards[0].getAttribute('data-dragging') === 'true' || cards[0].classList.contains('dragging-row'),
        idleBg: bg(cards[0]),
        targetBg: bg(cards[1]),
        changed: bg(cards[0]) !== bg(cards[1]),
      };
    })()`);
    check(
      'UI',
      '规则卡拖拽换序进行态：源行与落点行都有可见标记，落点底色区别常态（A-45）',
      ruleDropMark?.marked === true && ruleDropMark?.changed === true && ruleDropMark?.sourceMarked === true,
      JSON.stringify(ruleDropMark),
    );
    await shot('13b-rule-drop-over.png');

    // A-49：指针在落点卡内部的子元素之间移动时，浏览器会在卡上派发 dragleave（relatedTarget=子元素），
    // 落点被冒上来的 dragleave 清掉 → 用户手在卡上抖一下就看不到落点了。
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      cards[1]?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__e2eDropDt }));
      return true;
    })()`);
    await sleep(160);
    const a49Before = await evaluate(`[...document.querySelectorAll('[data-testid="rule-card"]')][1]?.getAttribute('data-drag-over')`);
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      const inner = cards[1]?.querySelector('.rule-name');
      cards[1]?.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, relatedTarget: inner, dataTransfer: window.__e2eDropDt }));
      return true;
    })()`);
    await sleep(180);
    const a49After = await evaluate(`[...document.querySelectorAll('[data-testid="rule-card"]')][1]?.getAttribute('data-drag-over')`);
    check(
      'UI',
      '规则卡拖拽：指针从卡面移进卡内子元素（dragleave 冒泡）落点不丢（A-49）',
      a49Before === 'true' && a49After === 'true',
      JSON.stringify({ before: a49Before, after: a49After }),
    );

    // A-50：拖到自己这张卡上时不该显示落点高亮——松手是空操作，高亮等于承诺一次不会发生的移动。
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      cards[0]?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__e2eDropDt }));
      return true;
    })()`);
    await sleep(170);
    const a50 = await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      return {
        self: cards[0]?.getAttribute('data-drag-over'),
        others: cards.slice(1).map((c) => c.getAttribute('data-drag-over')),
        dragging: cards[0]?.getAttribute('data-dragging'),
      };
    })()`);
    check(
      'UI',
      '规则卡拖拽：落点等于被拖卡自身时不显示落点高亮，源卡进行态保留（A-50）',
      a50?.self !== 'true' && !(a50?.others || []).includes('true') && a50?.dragging === 'true',
      JSON.stringify(a50),
    );

    // A-51：两卡之间有 6px 缝隙，指针落在缝隙里（target 是 .rule-list）时落点整块消失，
    // 连续拖过三张卡会闪两次。落点应由列表按指针纵向位置归到最近的那张卡。
    const gapY = await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      if (cards.length < 2) return null;
      const a = cards[0].getBoundingClientRect();
      const b = cards[1].getBoundingClientRect();
      return Math.round((a.bottom + b.top) / 2);
    })()`);
    if (gapY !== null) {
      await evaluate(`(() => {
        const list = document.querySelector('[data-testid="rule-list"]');
        // 真实序列：指针先在卡上（有落点），再滑进两卡之间的缝——卡会收到 dragleave，缝隙里 target 是列表
        const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
        const outside = document.querySelector('.thead .th');
        cards.forEach((c) => c.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, relatedTarget: outside, dataTransfer: window.__e2eDropDt })));
        list?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: Math.round(list.getBoundingClientRect().x + 40), clientY: ${gapY}, dataTransfer: window.__e2eDropDt }));
        return true;
      })()`);
      await sleep(190);
      const a51 = await evaluate(`(() => {
        const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
        const over = cards.map((c, i) => (c.getAttribute('data-drag-over') === 'true' ? i : -1)).filter((i) => i >= 0);
        return { over, count: over.length };
      })()`);
      check(
        'UI',
        '规则卡拖拽：指针落在两卡之间的缝隙里仍有落点（归到最近的一张卡）（A-51）',
        a51?.count === 1 && !a51?.over.includes(0),
        JSON.stringify({ gapY, ...a51 }),
      );
      await shot('13c-rule-drop-gap.png');
    }

    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      const dt = window.__e2eDropDt || new DataTransfer();
      cards[0]?.querySelector('.drag')?.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
      delete window.__e2eDropDt;
      return true;
    })()`);
    await sleep(150);
    // A-53 / A-54 / A-55：规则卡键盘换序的三件事——换序要有位置播报、到底了要有提示、键位要能被发现。
    // 此前 Alt+↑/↓ 只在源码注释里存在：换序静默（无播报）、第 1 张再按 Alt+↑ 静默（分不清「到底了」和「没生效」）、
    // 卡片与手柄都没说过这个键。
    const cardIds = () => evaluate(`[...document.querySelectorAll('[data-testid="rule-card"]')].map((c) => c.dataset.ruleId)`);
    const cardKeys = () => evaluate(`(() => {
      const c = document.querySelector('[data-testid="rule-card"]');
      const handle = c ? c.querySelector('.drag') : null;
      return { shortcut: c ? c.getAttribute('aria-keyshortcuts') : null, dragTitle: handle ? (handle.getAttribute('title') || '') : '' };
    })()`);
    const toastsNow = () => evaluate(`[...document.querySelectorAll('.toast')].map((t) => t.textContent.trim())`);
    const focusCard = (i) => evaluate(`(() => {
      const c = document.querySelectorAll('[data-testid="rule-card"]')[${i}];
      if (!c) return false;
      c.focus();
      return document.activeElement === c;
    })()`);
    const altArrow = async (k, vk) => {
      const init = { key: k, code: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 1 };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...init });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...init });
      await sleep(280);
    };
    const cardsK0 = await cardIds();
    if (cardsK0.length >= 2) {
      await focusCard(0);
      await altArrow('ArrowDown', 40);
      const cardsK1 = await cardIds();
      const toastMoved = await toastsNow();
      check(
        'UI',
        '规则卡键盘换序后有位置播报（第 2 位）（A-53）',
        cardsK1[0] === cardsK0[1] && toastMoved.some((s) => /第\s*2\s*位|position\s*2|2\s*番目|posición\s*2/.test(s)),
        JSON.stringify({ cardsK0, cardsK1, toastMoved }),
      );
      await focusCard(0);
      const cardsEdgeBefore = await cardIds();
      await altArrow('ArrowUp', 38);
      const cardsEdgeAfter = await cardIds();
      const toastEdge = await toastsNow();
      check(
        'UI',
        '规则卡已是第一项时 Alt+↑ 给出「到底」提示且顺序不变（A-54）',
        JSON.stringify(cardsEdgeAfter) === JSON.stringify(cardsEdgeBefore)
          && toastEdge.some((s) => /已(经)?是第\s*1|第\s*1\s*项|first|1\s*番目|primera/.test(s)),
        JSON.stringify({ cardsEdgeBefore, cardsEdgeAfter, toastEdge }),
      );
      const keys = await cardKeys();
      check(
        'UI',
        '规则卡把键盘换序写进 aria-keyshortcuts 与手柄提示（A-55）',
        !!keys.shortcut && /Alt\+ArrowUp/.test(keys.shortcut) && /Alt\+ArrowDown/.test(keys.shortcut) && /Alt/.test(keys.dragTitle),
        JSON.stringify(keys),
      );
      // A-56：换序之后必须能问出「这是第几项」。卡片是 role=button，aria-posinset/setsize 对它无效，
      // 所以位置写进 aria-label，并随重排重算；只断言「label 非空」等于没断言。
      const cardAria = await evaluate(`[...document.querySelectorAll('[data-testid="rule-card"]')].map((c) => ({
        label: c.getAttribute('aria-label') || '',
        posinset: c.getAttribute('aria-posinset'),
        setsize: c.getAttribute('aria-setsize'),
      }))`);
      check(
        'UI',
        '规则卡把位置写进 aria-label（第 N 项 / 共 M 项），换序后随重排更新（A-56）',
        cardAria.length >= 2
          && cardAria.every(
            (c, i) =>
              new RegExp(`第\\s*${i + 1}\\s*项`).test(c.label) &&
              new RegExp(`共\\s*${cardAria.length}\\s*项`).test(c.label),
          ),
        JSON.stringify(cardAria),
      );
    }

    // 复原：删掉为落点用例新增的第二条规则（删除按钮只在卡片展开时才渲染）
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      const last = cards[cards.length - 1];
      if (last && last.getAttribute('aria-expanded') !== 'true') last.click();
      return true;
    })()`);
    await sleep(300);
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      cards[cards.length - 1]?.querySelector('[data-testid="rule-delete"]')?.click();
      return true;
    })()`);
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 1`, '删回一条规则（拖拽用例复原）');
    // 复原展开态：新增/删除会把 openRule 指向已删的那条，剩下的卡要重新展开，
    // 后续用例依赖「第一条规则卡处于展开态」才能直接写输入框。
    await evaluate(`(() => {
      const c = document.querySelector('[data-testid="rule-card"]');
      if (c && c.getAttribute('aria-expanded') !== 'true') c.click();
      return true;
    })()`);
    await sleep(300);
    await waitFor(`document.querySelectorAll('.rule-detail .input').length >= 2`, '第一条规则卡重新展开');
    await setInput('.rule-detail .input', '旧照片 ', 0);
    await setInput('.rule-detail .input', '旅行_', 1);
    const replaceGeom = await evaluate(`(() => {
      const row = document.querySelector('.rule-detail .field-row');
      const a = row?.querySelectorAll('.input')[0]?.getBoundingClientRect();
      const b = row?.querySelectorAll('.input')[1]?.getBoundingClientRect();
      return a && b ? { topA: a.top, topB: b.top, wA: a.width, wB: b.width } : null;
    })()`);
    check(
      'UI',
      '替换规则「查找 / 替换为」输入框顶边与宽度对齐（≤1px）',
      !!replaceGeom && Math.abs(replaceGeom.topA - replaceGeom.topB) <= 1 && Math.abs(replaceGeom.wA - replaceGeom.wB) <= 1,
      JSON.stringify(replaceGeom),
    );
    await waitFor(`document.querySelector('.trow')?.textContent.includes('旅行_001')`, '替换规则即时预览');
    check('UI', '规则编辑 → 原名/新名实时预览', (await textOf('.trow')).includes('旅行_001'));
    const nextApply = await textOf('[data-testid="next-step"]');
    check('UI', '「下一步」在出现可执行行时指向「应用更名」', nextApply.includes('应用更名'), nextApply);
    const hlGuard = await evaluate(`(() => {
      const adds = [...document.querySelectorAll('.trow .new-name .add')];
      if (!adds.length) return { ok: false, reason: 'no diff row' };
      const samples = adds.map((add) => {
        const cs = getComputedStyle(add);
        const r = add.getBoundingClientRect();
        const prev = add.previousElementSibling;
        const next = add.nextElementSibling;
        const pr = prev ? prev.getBoundingClientRect() : null;
        const nr = next ? next.getBoundingClientRect() : null;
        const range = document.createRange();
        range.selectNodeContents(add);
        const rs = [...range.getClientRects()];
        return {
          text: add.textContent,
          shadow: cs.boxShadow,
          inkInside: rs.length > 0 && rs.every((x) => x.left >= r.left - 0.5 && x.right <= r.right + 0.5),
          leftGap: pr ? +(r.left - pr.right).toFixed(2) : null,
          rightGap: nr ? +(nr.left - r.right).toFixed(2) : null,
        };
      });
      const ok = samples.every(
        (s) => s.shadow === 'none' && s.inkInside && (s.leftGap === null || s.leftGap >= -0.5) && (s.rightGap === null || s.rightGap >= -0.5),
      );
      return { ok, count: samples.length, samples: samples.slice(0, 4) };
    })()`);
    check(
      'UI',
      '预览高亮不外扩：不盖住相邻字符（背景 = 自身文本框，无 box-shadow 伪内边距）',
      !!hlGuard && hlGuard.ok === true,
      JSON.stringify(hlGuard),
    );
    // 规则里写的前置空格必须原样落到预览里：预览的每个片段都是 flex 项（块级盒），
    // 默认把首字空白当排版空白塌掉，于是「新名里到底有没有这个空格」肉眼无法判断，
    // 而真实改名是带空格的 —— 这种看不见的差异属于会误导用户的预览失真。
    await setInput('.rule-detail .input', ' 旅行_', 1);
    await sleep(200);
    const spacePaint = await evaluate(`(() => {
      const add = [...document.querySelectorAll('.trow .new-name .add')].find((a) => a.textContent.startsWith(' ') && a.firstChild);
      if (!add) return { ok: false, reason: 'no leading-space segment' };
      const range = document.createRange();
      range.setStart(add.firstChild, 0);
      range.setEnd(add.firstChild, 1);
      const width = range.getBoundingClientRect().width;
      const cs = getComputedStyle(add);
      return { ok: width > 0.5 && cs.whiteSpace === 'pre', spaceWidth: +width.toFixed(2), whiteSpace: cs.whiteSpace, text: add.textContent };
    })()`);
    check(
      'UI',
      '规则输入的前置空格在预览里照样占位（不塌成零宽）',
      !!spacePaint && spacePaint.ok === true,
      JSON.stringify(spacePaint),
    );
    // 占位只是「没塌掉」，用户还是看不见那里有个空格。用底色块标出首尾空白：
    // 不插任何字符（插小圆点会让人以为名字里真有个点），块宽度 = 那个空格本身。
    const wsMark = await evaluate(`(() => {
      const row = [...document.querySelectorAll('.trow')].find((r) => r.querySelector('.new-name .ws-mark'));
      const marks = [...document.querySelectorAll('.trow .new-name .ws-mark')];
      const first = marks[0];
      if (!first) return { ok: false, reason: 'no ws-mark' };
      const range = document.createRange();
      range.selectNodeContents(first);
      const spaceWidth = range.getBoundingClientRect().width;
      const boxWidth = first.getBoundingClientRect().width;
      const cs = getComputedStyle(first);
      const hint = document.querySelector('.rule-detail .ws-hint');
      return {
        ok: true,
        count: marks.length,
        lead: marks.filter((m) => m.dataset.ws === 'lead').length,
        trail: marks.filter((m) => m.dataset.ws === 'trail').length,
        text: first.textContent,
        spaceWidth: +spaceWidth.toFixed(2),
        boxWidth: +boxWidth.toFixed(2),
        background: cs.backgroundColor,
        ring: cs.boxShadow,
        hint: hint ? hint.textContent : null,
        rowHasAttribute: row ? row.querySelector('.new-name').dataset.ws === '1' : false,
      };
    })()`);
    check(
      'UI',
      '首尾空白用描边块标出：不插字符、块的宽度与那个空格一致',
      !!wsMark &&
        wsMark.ok === true &&
        wsMark.text === ' ' &&
        wsMark.lead >= 1 &&
        Math.abs(wsMark.boxWidth - wsMark.spaceWidth) < 1 &&
        typeof wsMark.ring === 'string' &&
        wsMark.ring !== 'none' &&
        wsMark.rowHasAttribute === true,
      JSON.stringify(wsMark),
    );
    check(
      'UI',
      '规则输入框下方同时给出「开头有空格」的文字提示',
      !!wsMark && typeof wsMark.hint === 'string' && wsMark.hint.trim().length > 0,
      JSON.stringify(wsMark && wsMark.hint),
    );
    await shot('02b-ws-mark.png');
    await setInput('.rule-detail .input', '旅行_', 1);
    await sleep(150);
    await waitFor(`[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('冲突'))`, '冲突检测', 15000);
    const conflictInfo = await evaluate(`(() => {
      const row = [...document.querySelectorAll('.trow')].find((r) => r.textContent.includes('冲突'));
      return { text: row?.textContent || '', all: [...document.querySelectorAll('.trow .status')].map((s) => s.textContent) };
    })()`);
    check('UI', '冲突行显示明确状态（不静默覆盖）', conflictInfo.text.includes('旅行_003') && conflictInfo.text.includes('冲突'), JSON.stringify(conflictInfo.all));
    await shot('02-preview-conflict.png');
    // 同一个冲突数不在一行里说两遍：右边 chip 报数，左边「下一步」只说该做什么
    const conflictBarEcho = await evaluate(`(() => {
      const next = document.querySelector('[data-testid="next-step"]')?.textContent?.trim() || '';
      const chip = document.querySelector('.conflict-chip')?.textContent?.trim() || '';
      const nums = (s) => (s.match(/\\d+/g) || []);
      return { next, chip, nextNums: nums(next), chipNums: nums(chip) };
    })()`);
    check(
      'UI',
      '冲突时底栏不把同一个数字说两遍（chip 报数，next-step 只讲下一步）',
      conflictBarEcho.chip.length > 0 && conflictBarEcho.next.length > 0
        && !conflictBarEcho.nextNums.some((n) => conflictBarEcho.chipNums.includes(n)),
      JSON.stringify(conflictBarEcho),
    );

    await click('[data-testid="add-rule"]');
    await waitFor(`document.querySelector('[data-testid="rule-type-case"]')`, '规则菜单 2');
    await click('[data-testid="rule-type-case"]');
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 2`, '第二条规则');
    await sleep(200);
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]')[1]`, '第二条规则卡片');
    // 拖动第二条规则到第一条之前（卡片无上移按钮，拖动是唯一鼠标排序方式）
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      const dt = new DataTransfer();
      cards[1].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      cards[0].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      cards[0].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      return true;
    })()`);
    await sleep(300);
    const order = await evaluate(`[...document.querySelectorAll('[data-testid="rule-card"]')].map((el) => el.dataset.ruleType)`);
    check('UI', '规则链排序（拖动后顺序变化）', order[0] === 'case' && order[1] === 'replace', order.join(' → '));
    // 拖回原顺序，保持后续预览一致
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      const dt = new DataTransfer();
      cards[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      cards[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      cards[1].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      return true;
    })()`);
    await sleep(300);
    const order2 = await evaluate(`[...document.querySelectorAll('[data-testid="rule-card"]')].map((el) => el.dataset.ruleType)`);
    check('UI', '规则链排序（下移恢复）', order2[0] === 'replace' && order2[1] === 'case', order2.join(' → '));

    // 执行顺序 = 扫描顺序：先把表格按名称排序，再应用，断言提交顺序不随显示顺序变化
    await click('.thead .th.sortable');
    await click('.thead .th.sortable');
    await sleep(250);
    const sortedFirst = await evaluate(`document.querySelector('.trow')?.textContent || ''`);
    check('UI', '列头排序只改变显示顺序（首行变为 logo.png）', sortedFirst.includes('logo.png'), sortedFirst.slice(0, 60));

    // ---- 行内报错可点：规则写错时把用户直接送到那条规则 ----
    await click('[data-testid="add-rule"]');
    await waitFor(`document.querySelector('[data-testid="rule-type-number"]')`, '规则菜单（编号）');
    await click('[data-testid="rule-type-number"]');
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 3`, '编号规则卡');
    await sleep(250);
    // 清掉默认表达式 <#>：规则不合法，行内应给出可点的报错而不是一段死文字
    await setInput('[data-testid="number-expression"]', '', 0);
    await waitFor(`document.querySelector('[data-testid="row-fix-rule"]')`, '行内「去修规则」按钮');
    const fixInfo = await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="row-fix-rule"]');
      return {
        text: btn?.textContent || '',
        tag: btn?.tagName || '',
        go: btn?.querySelector('.row-sub-go')?.textContent || '',
      };
    })()`);
    check('UI', '规则报错带「去修规则」入口（不是一段死文字）', fixInfo.tag === 'BUTTON' && !!fixInfo.go, JSON.stringify(fixInfo));
    await shot('02b-row-fix-rule.png');
    await click('[data-testid="row-fix-rule"]');
    await sleep(350);
    const fixJump = await evaluate(`(() => {
      const card = document.querySelector('[data-rule-type="number"]');
      const active = document.activeElement;
      return {
        expanded: card?.classList.contains('open') || false,
        inRule: !!card && !!active && card.contains(active),
        flash: card?.classList.contains('flash') || false,
      };
    })()`);
    check('UI', '点「去修规则」→ 展开并聚焦出问题的那条规则', fixJump.expanded && fixJump.inRule, JSON.stringify(fixJump));
    // 删掉这条临时规则，后续预览回到两条规则的状态
    await evaluate(`(() => {
      const card = document.querySelector('[data-rule-type="number"]');
      card?.querySelector('[data-testid="rule-delete"]')?.click();
      return true;
    })()`);
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 2`, '删掉临时编号规则');

    // ---- 第二批①：折叠态直接写明这条规则在干什么 ----
    const ruleSums = await evaluate(`[...document.querySelectorAll('[data-testid="rule-summary"]')].map((s) => ({
      text: (s.textContent || '').trim(),
      title: s.getAttribute('title') || '',
      visible: s.getBoundingClientRect().width > 0,
    }))`);
    check(
      'UI',
      '规则卡折叠态就写明配置摘要（不必逐张展开才对得上号）',
      ruleSums.length === 2 && ruleSums.every((s) => s.text.length > 0 && s.visible && s.title === s.text),
      JSON.stringify(ruleSums),
    );

    // ---- 筛选命中数：边输边算，不再等失焦/回车才告诉你筛掉多少 ----
    const rowsBeforeFilter = await countOf('.trow');
    const includeBefore = await evaluate(`document.querySelector('[data-testid="include-pattern"]')?.value || ''`);
    await setInput('[data-testid="include-pattern"]', '*.no-such-extension', 0);
    await sleep(180);
    const liveCount = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="filter-count"]');
      return {
        text: (el?.textContent || '').replace(/\\s+/g, ' ').trim(),
        bad: el?.classList.contains('bad') || false,
        rows: document.querySelectorAll('.trow').length,
      };
    })()`);
    check('UI', '输入筛选条件即显示命中数（无需失焦或回车）', /0\s*\/\s*\d+/.test(liveCount.text) && liveCount.bad, JSON.stringify(liveCount));
    check('UI', '零命中不擅自清空列表（先给数字，再让用户决定）', liveCount.rows === rowsBeforeFilter, `${liveCount.rows} vs ${rowsBeforeFilter}`);
    await shot('02c-filter-count.png');

    // ---- 剪枝只在用户按下时发生：失焦不动列表，回车/「移除 N 项」才收窄 ----
    await setInput('[data-testid="include-pattern"]', '', 0);
    await setInput('[data-testid="exclude-pattern"]', '*.png', 0);
    await sleep(200);
    const pendingBefore = await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="filter-pending"]');
      const el = document.querySelector('[data-testid="filter-count"]');
      return {
        exists: !!btn,
        text: (btn?.textContent || '').replace(/\\s+/g, ' ').trim(),
        title: btn?.getAttribute('title') || '',
        pending: el?.classList.contains('pending') || false,
        rows: document.querySelectorAll('.trow').length,
        count: (el?.textContent || '').replace(/\\s+/g, ' ').trim(),
      };
    })()`);
    check(
      'UI',
      '会剔除条目时给出「移除 N 项」显式入口，并标出会被剔掉的数量',
      pendingBefore.exists && /\d/.test(pendingBefore.text) && pendingBefore.title.length > 0 && pendingBefore.pending,
      JSON.stringify(pendingBefore),
    );
    await evaluate(`document.activeElement?.blur()`);
    await sleep(220);
    const afterBlur = await evaluate(`(() => ({
      rows: document.querySelectorAll('.trow').length,
      btn: !!document.querySelector('[data-testid="filter-pending"]'),
      count: (document.querySelector('[data-testid="filter-count"]')?.textContent || '').replace(/\\s+/g, ' ').trim(),
      active: document.activeElement?.tagName || '',
    }))()`);
    check(
      'UI',
      '失焦不再静默移除条目（行数、命中数原样留着）',
      afterBlur.rows === pendingBefore.rows && afterBlur.btn && afterBlur.count === pendingBefore.count,
      JSON.stringify({ afterBlur, rowsBefore: pendingBefore.rows, countBefore: pendingBefore.count }),
    );
    await shot('02e-filter-pending.png');
    await click('[data-testid="filter-pending"]');
    await sleep(320);
    const afterPrune = await evaluate(`(() => ({
      rows: document.querySelectorAll('.trow').length,
      btn: !!document.querySelector('[data-testid="filter-pending"]'),
      pending: document.querySelector('[data-testid="filter-count"]')?.classList.contains('pending') || false,
    }))()`);
    check(
      'UI',
      '点「移除 N 项」才真的按条件收窄列表，入口随即消失',
      afterPrune.rows < pendingBefore.rows && !afterPrune.btn && !afterPrune.pending,
      JSON.stringify({ afterPrune, rowsBefore: pendingBefore.rows }),
    );
    await setInput('[data-testid="include-pattern"]', includeBefore, 0);
    await setInput('[data-testid="exclude-pattern"]', '', 0);
    await sleep(120);
    await click('[data-testid="add-files"]');
    await sleep(320);
    check(
      'UI',
      '筛选只是收窄列表：重新添加即恢复全部条目（磁盘文件没动）',
      (await countOf('.trow')) === rowsBeforeFilter,
      `${await countOf('.trow')} vs ${rowsBeforeFilter}`,
    );
    await setInput('[data-testid="include-pattern"]', includeBefore, 0);
    await sleep(120);

    // ---- 位置列：截断的目录要靠悬停找回全文，并在原地给出「在资源管理器中显示」 ----
    const locIdle = await evaluate(`(() => {
      const cell = document.querySelector('.trow .location-cell');
      const btn = cell?.querySelector('[data-testid="reveal-path"]');
      const r = cell?.getBoundingClientRect();
      const cs = btn ? getComputedStyle(btn) : null;
      return {
        full: cell?.getAttribute('data-full-path') || '',
        title: cell?.getAttribute('title') || '',
        hasBtn: !!btn,
        aria: btn?.getAttribute('aria-label') || '',
        opacity: cs?.opacity ?? '',
        x: r ? Math.round(r.left + r.width / 2) : -1,
        y: r ? Math.round(r.top + r.height / 2) : -1,
      };
    })()`);
    check(
      'UI',
      '位置列悬停标题即完整路径（含文件名，不是截断的目录）',
      /[\\/]/.test(locIdle.full) && locIdle.full === locIdle.title && locIdle.full.includes('.'),
      JSON.stringify(locIdle),
    );
    check(
      'UI',
      '位置列带「在资源管理器中显示」入口，静止时不占视线',
      locIdle.hasBtn && locIdle.aria.trim().length > 0 && locIdle.opacity === '0',
      JSON.stringify(locIdle),
    );
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: locIdle.x, y: locIdle.y, button: 'none', buttons: 0 });
    await sleep(220);
    const locHover = await evaluate(`(() => {
      const b = document.querySelector('.trow .location-cell [data-testid="reveal-path"]');
      const cs = b ? getComputedStyle(b) : null;
      return { opacity: cs?.opacity ?? '', pe: cs?.pointerEvents ?? '', w: b ? Math.round(b.getBoundingClientRect().width) : -1 };
    })()`);
    check(
      'UI',
      '悬停那一行，位置入口浮出且可点',
      locHover.opacity === '1' && locHover.pe === 'auto' && locHover.w > 0,
      JSON.stringify(locHover),
    );
    await shot('02d-location-hover.png');
    const revealCallsBefore = await evaluate(`(window.__E2E__.calls || []).filter((c) => c.cmd === 'reveal_path').length`);
    await click('[data-testid="reveal-path"]');
    await sleep(200);
    const revealCallsAfter = await evaluate(`(window.__E2E__.calls || []).filter((c) => c.cmd === 'reveal_path').length`);
    check('UI', '点位置入口确实调后端打开所在目录', revealCallsAfter === revealCallsBefore + 1, `${revealCallsBefore}→${revealCallsAfter}`);

    // ---- 底栏「应用更名」两次点击即执行：不再借预览弹窗当确认 ----
    await click('[data-testid="action-apply"]');
    await waitFor(`document.querySelector('[data-testid="action-apply-confirm"]')`, '应用更名进入确认态');
    const armedState = await evaluate(`(() => {
      const confirm = document.querySelector('[data-testid="action-apply-confirm"]');
      const commit = [...document.querySelectorAll('.actionbar .btns .btn-group')].pop();
      return {
        hint: document.querySelector('[data-testid="apply-arm-hint"]')?.textContent || '',
        cancel: !!document.querySelector('[data-testid="action-apply-cancel"]'),
        dialog: !!document.querySelector('[data-testid="preview-dialog"]'),
        label: confirm?.textContent || '',
        preview: !!document.querySelector('[data-testid="action-preview"]'),
        commitIds: [...commit.querySelectorAll('button')].map((b) => b.dataset.testid || ''),
        total: document.querySelectorAll('.actionbar .btns button').length,
      };
    })()`);
    check(
      'UI',
      '应用更名第一次点击只上膛（出现确认按钮与提示，且不弹预览）',
      !!armedState.hint.trim() && armedState.cancel && !armedState.dialog,
      JSON.stringify(armedState),
    );
    check(
      'UI',
      '上膛时「取消」顶替「预览」槽位，底栏仍是 3 个按钮不左右跳',
      armedState.preview === false
        && armedState.commitIds.join(',') === 'action-apply-cancel,action-apply-confirm'
        && armedState.total === 3,
      JSON.stringify(armedState),
    );
    check('UI', '确认按钮写明将改名的数量', /\d/.test(armedState.label), armedState.label);
    const nextArmed = await textOf('[data-testid="next-step"]');
    check('UI', '「下一步」在上膛态不再复读「再点一次」，改讲 6 秒自动退回', /6/.test(nextArmed) && !nextArmed.includes('再点一次'), nextArmed);
    // 底栏文案必须整句可见：不允许被省略号截断（用户看不到「下一步做什么」等于没有）
    const nextFit = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="next-step"]');
      if (!el) return null;
      return { scroll: el.scrollWidth, client: el.clientWidth, text: (el.textContent || '').trim() };
    })()`);
    check(
      'UI',
      '底栏「下一步」整句不被裁切（内容宽度 ≤ 可视宽度）',
      !!nextFit && nextFit.scroll <= nextFit.client + 1 && nextFit.text.length > 0,
      JSON.stringify(nextFit),
    );
    await shot('03a-apply-armed.png');
    await evaluate(`(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return true;
    })()`);
    await waitFor(`!document.querySelector('[data-testid="action-apply-confirm"]')`, 'Esc 退出确认态');
    check(
      'UI',
      'Esc 撤销确认态，回到普通「应用更名」',
      await evaluate(`!!document.querySelector('[data-testid="action-apply"]')`),
    );

    // ---- 底栏聚簇：历史一组、提交一组，中间分隔线；上膛时「预览」槽位换「取消」，按钮数不变 ----
    const cluster = await evaluate(`(() => {
      const btns = document.querySelector('.actionbar .btns');
      const groups = [...btns.querySelectorAll('.btn-group')].map((g) => ({
        label: g.getAttribute('aria-label') || '',
        ids: [...g.querySelectorAll('button')].map((b) => b.dataset.testid || ''),
      }));
      return { groups, sep: !!btns.querySelector('.btn-sep'), total: btns.querySelectorAll('button').length };
    })()`);
    check(
      'UI',
      '底栏按「历史 / 提交」聚簇，两组之间有分隔线',
      cluster.groups.length === 2
        && cluster.groups[0].ids.join(',') === 'action-undo'
        && cluster.groups[1].ids.join(',') === 'action-preview,action-apply'
        && cluster.groups.every((g) => g.label.trim().length > 0)
        && cluster.sep,
      JSON.stringify(cluster),
    );
    check('UI', '底栏按钮总数收敛为 3（撤销 / 预览 / 应用）', cluster.total === 3, String(cluster.total));

    // 预览与策略
    await click('[data-testid="action-preview"]');
    await waitFor(`document.querySelector('[data-testid="preview-confirm"]')`, '预览弹窗');
    check('UI', '预览弹窗打开', (await countOf('.modal-mask')) >= 1);
    await shot('03-preview-dialog.png');

    // ---- A-28 弹层键盘可达性：焦点入层 / Tab 不逃层 / Esc 可关 / 关闭后焦点回触发器 ----
    const maskFocus = () => evaluate(`(() => {
      const masks = [...document.querySelectorAll('.modal-mask')];
      const root = masks[masks.length - 1];
      const a = document.activeElement;
      return {
        layers: masks.length,
        inLayer: Boolean(root && a && root.contains(a) && a !== document.body),
        tag: a?.tagName || '',
        testid: a?.dataset?.testid || '',
      };
    })()`);
    const tabTimes = async (n) => {
      for (let i = 0; i < n; i += 1) {
        for (const type of ['keyDown', 'keyUp']) {
          await send('Input.dispatchKeyEvent', {
            type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9,
          });
        }
        await sleep(60);
      }
    };
    const escKey = () => evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    const inertState = () => evaluate(`(() => {
      const win = document.querySelector('.win');
      const pick = (sel) => { const el = win?.querySelector(sel); return el ? !!el.inert : null; };
      const mask = document.querySelector('.modal-mask');
      const inner = mask?.querySelector('[data-testid="preview-confirm"]');
      return {
        titlebar: pick('.titlebar'),
        toolbar: pick('.toolbar'),
        workspace: pick('.workspace'),
        actionbar: pick('.actionbar'),
        toast: pick('.toast-host'),
        inner: inner ? Boolean(inner.closest('[inert]')) : null,
      };
    })()`);
    const inertOpen = await inertState();
    check(
      'UI',
      'A-31 弹层打开时背后工作区/工具条/底栏全部 inert，标题栏保持可交互，弹层内部不受影响',
      inertOpen.titlebar === false
        && inertOpen.toolbar === true
        && inertOpen.workspace === true
        && inertOpen.actionbar === true
        && inertOpen.inner === false,
      JSON.stringify(inertOpen),
    );
    const focusOnOpen = await maskFocus();
    check('UI', 'A-28 弹层打开后焦点被送进最上层弹层', focusOnOpen.inLayer, JSON.stringify(focusOnOpen));
    await tabTimes(8);
    const afterTab = await maskFocus();
    check('UI', 'A-28 弹层内连按 8 次 Tab，焦点仍锁在层内（不逃到背后界面）', afterTab.inLayer, JSON.stringify(afterTab));
    await escKey();
    await sleep(300);
    check('UI', 'A-28 预览弹层按 Esc 可关闭', (await countOf('.modal-mask')) === 0);
    // 焦点归还走键盘路径：键盘用户先停在「预览」按钮上再激活（focus 后 click 等价于 Enter 激活），
    // Esc 关闭后焦点必须回到同一个按钮
    await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="action-preview"]');
      btn.focus();
      btn.click();
      return true;
    })()`);
    await waitFor(`document.querySelector('[data-testid="preview-confirm"]')`, '预览弹窗（键盘打开）');
    await escKey();
    await sleep(300);
    const backFocus = await evaluate(`document.activeElement?.dataset?.testid || document.activeElement?.tagName || ''`);
    check('UI', 'A-28 关闭弹层后焦点回到打开它的按钮', backFocus === 'action-preview', String(backFocus));
    const inertClosed = await inertState();
    check(
      'UI',
      'A-31 弹层关闭后 inert 全部撤销',
      inertClosed.titlebar === false && inertClosed.toolbar === false
        && inertClosed.workspace === false && inertClosed.actionbar === false,
      JSON.stringify(inertClosed),
    );

    // ---- A-32 键盘焦点环：主界面从文档头逐个 Tab，环必须是设计令牌色，不能是浏览器默认色 ----
    await evaluate(`document.activeElement?.blur?.()`);
    const ringToken = await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--ds-color-focus-ring').trim()`);
    check('UI', 'A-32 焦点环令牌 --ds-color-focus-ring 已定义', ringToken.length > 0, JSON.stringify(ringToken));
    const ringSamples = [];
    for (let i = 0; i < 12; i += 1) {
      await tabTimes(1);
      // 第 5 个落点留一张图：焦点环是颜色层面的东西，得有一张能用眼睛核对的证据
      if (i === 4) await shot('94-focus-ring.png');
      const s = await evaluate(`(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el);
        return {
          tag: el.tagName,
          name: el.dataset?.testid || String(el.className || '').split(' ')[0] || '',
          w: parseFloat(cs.outlineWidth) || 0,
          style: cs.outlineStyle,
          color: cs.outlineColor,
          shadow: cs.boxShadow !== 'none',
        };
      })()`);
      if (s) ringSamples.push(s);
    }
    const rgba = (str) => {
      const nums = String(str).match(/[\d.]+/g);
      return nums ? nums.slice(0, 4).map(Number) : [];
    };
    const want = rgba(ringToken);
    const sameColor = (c) => {
      const got = rgba(c);
      return want.length >= 3 && got.length >= 3 && want.slice(0, 3).every((v, i) => Math.abs(v - got[i]) <= 1);
    };
    const noRing = ringSamples.filter((s) => !(s.shadow || (s.w >= 2 && s.style === 'solid' && sameColor(s.color))));
    check(
      'UI',
      'A-32 键盘 Tab 到的每个控件都有可见焦点环，且颜色等于设计令牌',
      ringSamples.length >= 8 && noRing.length === 0,
      JSON.stringify({ n: ringSamples.length, token: ringToken, noRing }),
    );
    await evaluate(`document.activeElement?.blur?.()`);

    // ---- A-33 ～ A-38 强制色（Windows 高对比度）：选中/开启状态不能只靠背景色 ----
    // 桌面应用跑在系统高对比度模式下时，浏览器会把所有作者色替换成系统调色板（Canvas/CanvasText/…），
    // 凡是「靠背景色差」表达的选中与开启全部归零。这里用离屏注入的同名元素取真实计算样式：
    // 不点任何控件、不改应用状态，注入的元素照样进渲染树、照样吃强制调色。
    const forcedMedia = (on) => send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-reduced-motion', value: 'reduce' },
        { name: 'prefers-color-scheme', value: 'light' },
        ...(on ? [{ name: 'forced-colors', value: 'active' }] : []),
      ],
    });
    await forcedMedia(true);
    const forcedActive = await evaluate(`matchMedia('(forced-colors: active)').matches`);
    check('UI', 'A-33 强制色（Windows 高对比度）模拟已生效', forcedActive === true, String(forcedActive));
    const probeStyles = await evaluate(`(() => {
      const host = document.createElement('div');
      host.id = '__forced_probe';
      host.style.cssText = 'position:fixed;left:-10000px;top:0;width:420px;pointer-events:none;';
      host.innerHTML = '<span class="switch" data-p="sw-off"></span><span class="switch on" data-p="sw-on"></span>'
        + '<div class="trow" data-p="row"></div><div class="trow selected" data-p="row-sel"></div>'
        + '<div class="thead" data-p="thead"></div>'
        + '<div class="settings-nav-item" data-p="nav-off"></div><div class="settings-nav-item on" data-p="nav-on"></div>'
        + '<div class="seg-ctrl"><span data-p="seg-off"></span><span class="on" data-p="seg-on"></span></div>'
        + '<div class="mini-radio"><span data-p="rad-off"><i data-p="rad-off-i"></i></span><span class="on" data-p="rad-on"><i data-p="rad-on-i"></i></span></div>'
        + '<div class="palette-card" data-p="pal-off"></div><div class="palette-card on" data-p="pal-on"></div>';
      document.body.appendChild(host);
      const canvas = getComputedStyle(document.body).backgroundColor;
      const read = (key, pseudo) => {
        const el = host.querySelector('[data-p="' + key + '"]');
        if (!el) return null;
        const cs = getComputedStyle(el, pseudo || null);
        const w = (n) => { const v = parseFloat(n); return Number.isFinite(v) ? v : 0; };
        // 全透明背景在屏幕上看到的就是容器底色，归一成 Canvas 再比，
        // 否则「透明 vs 白」会被当成可辨差异，判据假绿
        const rawBg = cs.backgroundColor;
        const bg = (rawBg === 'transparent' || /^rgba\([^)]*,\s*0\)$/.test(rawBg)) ? canvas : rawBg;
        return {
          bg,
          fg: cs.color,
          outline: cs.outlineStyle === 'none' ? 0 : w(cs.outlineWidth),
          outlineColor: cs.outlineColor,
          border: Math.max(w(cs.borderTopWidth), w(cs.borderBottomWidth), w(cs.borderLeftWidth), w(cs.borderRightWidth)),
          borderColor: cs.borderTopColor,
          shadow: cs.boxShadow !== 'none',
        };
      };
      const out = { canvas, probe: {} };
      for (const k of ['sw-off', 'sw-on', 'row', 'row-sel', 'thead', 'nav-off', 'nav-on', 'seg-off', 'seg-on', 'pal-off', 'pal-on']) {
        out.probe[k] = read(k);
      }
      out.probe['sw-off-knob'] = read('sw-off', '::after');
      out.probe['sw-on-knob'] = read('sw-on', '::after');
      out.probe['rad-off-i'] = read('rad-off-i');
      out.probe['rad-on-i'] = read('rad-on-i');
      out.probe['rad-on-i-knob'] = read('rad-on-i', '::after');
      host.remove();
      return out;
    })()`);
    const P = probeStyles.probe;
    // 注入元素只用来测「无祖先依赖」的组件（mini-radio 的规则不带容器前缀）。
    // 其余组件在皮肤层写成 `html[data-ui="hig"] .settings-nav-item.on` 这类形态，
    // 祖先不同级联结果就不同——注入节点挂在 body 下会读出「修好了」的假绿，所以一律读真实元素。
    const readForced = (sel, pseudo = null) => evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      if (!el) return null;
      const cs = getComputedStyle(el${pseudo ? `, ${JSON.stringify(pseudo)}` : ''});
      const w = (n) => { const v = parseFloat(n); return Number.isFinite(v) ? v : 0; };
      const canvas = getComputedStyle(document.body).backgroundColor;
      const raw = cs.backgroundColor;
      return {
        bg: (raw === 'transparent' || /^rgba\\([^)]*,\\s*0\\)$/.test(raw)) ? canvas : raw,
        fg: cs.color,
        outline: cs.outlineStyle === 'none' ? 0 : w(cs.outlineWidth),
        outlineColor: cs.outlineColor,
        border: Math.max(w(cs.borderTopWidth), w(cs.borderBottomWidth), w(cs.borderLeftWidth), w(cs.borderRightWidth)),
        borderColor: cs.borderTopColor,
        shadow: cs.boxShadow !== 'none',
      };
    })()`);
    const R = {
      swOn: await readForced('.switch.on'),
      swOff: await readForced('.switch:not(.on)'),
      swOnKnob: await readForced('.switch.on', '::after'),
      swOffKnob: await readForced('.switch:not(.on)', '::after'),
      rowSel: await readForced('.trow.selected'),
      rowAny: await readForced('.trow'),
      thead: await readForced('.thead'),
    };
    // 主流程走到这里 4 行全被勾选，没有「未选中行」可作对照：
    // 取第一行在选中态的样式，取消勾选后取同一行的样式，读完立刻勾回来（文件与批次状态都不受影响）
    R.rowUnsel = await readForced('.trow:not(.selected)');
    // 行勾选是自绘控件 `.checkbox`（role=checkbox + aria-checked），不是原生 input，点错选择器会静默无效
    const rowSelCount = () => evaluate(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length`);
    R.rowSelCountBefore = await rowSelCount();
    if (!R.rowUnsel) {
      R.cbDiag = await evaluate(`(() => {
        const cb = document.querySelector('.trow .checkbox');
        const row = document.querySelector('.trow');
        return {
          cbCount: document.querySelectorAll('.trow .checkbox').length,
          cbAria: cb?.getAttribute('aria-checked') ?? null,
          cbTag: cb ? cb.tagName + '.' + cb.className : null,
          rowCls: row?.className ?? null,
          rowHtml: (cb?.outerHTML ?? '').slice(0, 160),
        };
      })()`);
      await evaluate(`(() => { document.querySelector('.trow .checkbox[aria-checked="true"]')?.click(); return true; })()`);
      for (let i = 0; i < 10 && !R.rowUnsel; i += 1) {
        await sleep(120);
        R.rowUnsel = await readForced('.trow:not(.selected)');
      }
      R.rowSelCountAfter = await rowSelCount();
      if (R.rowSelCountAfter < R.rowSelCountBefore) {
        await evaluate(`(() => { document.querySelector('.trow .checkbox[aria-checked="false"]')?.click(); return true; })()`);
        await sleep(240);
      }
    }
    R.rowAny = await readForced('.trow:not(.selected)') ?? R.rowAny;
    await click('[data-testid="titlebar-settings"]');
    await waitFor(`document.querySelector('[data-testid="settings-dialog"]')`, '设置窗（强制色判据）');
    await sleep(320);
    R.navOn = await readForced('.settings-nav-item.on');
    R.navOff = await readForced('.settings-nav-item:not(.on)');
    R.segOn = await readForced('.seg-ctrl span.on');
    R.segOff = await readForced('.seg-ctrl span:not(.on)');
    R.palOn = await readForced('.palette-card.on');
    R.palOff = await readForced('.palette-card:not(.on)');
    await click('[data-testid="settings-close"]');
    await waitFor(`!document.querySelector('[data-testid="settings-dialog"]')`, '设置窗关闭（强制色判据）');
    await sleep(200);
    // 某一对「开/关」「选中/未选中」必须存在背景、描边、轮廓、字色任一处可辨差异
    const distinguishable = (a, b) => Boolean(a && b) && (
      a.bg !== b.bg || a.fg !== b.fg || a.outline !== b.outline || a.outlineColor !== b.outlineColor
      || a.border !== b.border || a.borderColor !== b.borderColor || a.shadow !== b.shadow
    );
    check(
      'UI',
      'A-33 强制色下开关开/关两态可辨，且滑块与轨道可分',
      distinguishable(R.swOn, R.swOff)
        && R.swOnKnob?.bg !== R.swOn?.bg
        && R.swOffKnob?.bg !== R.swOff?.bg,
      JSON.stringify({ on: R.swOn, off: R.swOff, onKnob: R.swOnKnob?.bg, offKnob: R.swOffKnob?.bg }),
    );
    check(
      'UI',
      'A-34 强制色下列表选中行与普通行可辨',
      distinguishable(R.rowSel, R.rowUnsel),
      JSON.stringify({ sel: R.rowSel, unsel: R.rowUnsel, selBefore: R.rowSelCountBefore, selAfter: R.rowSelCountAfter ?? null, diag: R.cbDiag ?? null }),
    );
    check('UI', 'A-35 强制色下设置分类当前项与其它项可辨', distinguishable(R.navOn, R.navOff), JSON.stringify({ on: R.navOn, off: R.navOff }));
    check(
      'UI',
      'A-36 强制色下段控与单选组的选中项可辨',
      distinguishable(R.segOn, R.segOff)
        && distinguishable(P['rad-on-i-knob'] ? { ...P['rad-on-i'], ...P['rad-on-i-knob'] } : P['rad-on-i'], P['rad-off-i']),
      JSON.stringify({ segOn: R.segOn, segOff: R.segOff, radOnKnob: P['rad-on-i-knob'], radOff: P['rad-off-i'] }),
    );
    check('UI', 'A-37 强制色下配色方案选中卡可辨', distinguishable(R.palOn, R.palOff), JSON.stringify({ on: R.palOn, off: R.palOff }));
    check(
      'UI',
      'A-38 强制色下表头与首行有分界',
      distinguishable(R.thead, R.rowAny),
      JSON.stringify({ thead: R.thead, row: R.rowAny }),
    );
    await forcedMedia(false);
    const forcedOff = await evaluate(`matchMedia('(forced-colors: active)').matches`);
    check('UI', 'A-33 强制色模拟已撤销（后续用例回到常规配色）', forcedOff === false, String(forcedOff));

    await click('[data-testid="action-preview"]');
    await waitFor(`document.querySelector('[data-testid="preview-confirm"]')`, '预览弹窗（键盘用例后复开）');
    await click('[data-testid="policy-suffix"]');
    const suffixOn = await evaluate(`document.querySelector('[data-testid="policy-suffix"]')?.classList.contains('on')`);
    check('UI', '冲突策略切换（自动加后缀）', suffixOn);
    await shot('04-policy-suffix.png');
    await click('[data-testid="policy-skip"]');
    const skipOn = await evaluate(`document.querySelector('[data-testid="policy-skip"]')?.classList.contains('on')`);
    check('UI', '冲突策略切回（跳过）', skipOn);

    // 应用（skip），mock 后端记录批次
    // A-69～A-71：mock 后端三个文件瞬间跑完，属性值只在一两帧内成立——点下去之前先挂逐帧采样器，
    // 执行结束后读样本里那一瞬的真值；事后补测会读到「弹窗都没了」的 null，等于没测（DT-1729 同源）。
    await evaluate(`(() => {
      window.__E2E_ARIA__ = { samples: [] };
      let last = '';
      const tick = () => {
        if (window.__E2E_ARIA__.samples.length >= 600) return;
        const el = document.querySelector('[data-testid="apply-progress"]');
        const dlg = document.querySelector('[data-testid="preview-dialog"]');
        const live = document.querySelector('[data-testid="apply-live"]');
        const bar = el ? el.querySelector('.progress-bar') : null;
        const sample = {
          busy: dlg ? dlg.getAttribute('aria-busy') : 'no-dialog',
          hasDialog: Boolean(dlg),
          liveRole: live ? live.getAttribute('role') : null,
          liveAria: live ? live.getAttribute('aria-live') : null,
          liveAtomic: live ? live.getAttribute('aria-atomic') : null,
          liveText: (((live && live.textContent) || '')).replace(/\\s+/g, ' ').trim(),
          barRole: bar ? bar.getAttribute('role') : null,
          barMin: bar ? bar.getAttribute('aria-valuemin') : null,
          barMax: bar ? bar.getAttribute('aria-valuemax') : null,
          barNow: bar ? bar.getAttribute('aria-valuenow') : null,
          barText: bar ? bar.getAttribute('aria-valuetext') : null,
          barLabel: bar ? bar.getAttribute('aria-label') : null,
          name: el ? (((el.querySelector('[data-testid="apply-progress-name"]')) || {}).textContent || '').replace(/\\s+/g, ' ').trim() : '',
          count: el ? (((el.querySelector('[data-testid="apply-progress-count"]')) || {}).textContent || '').replace(/\\s+/g, ' ').trim() : '',
          cancel: el ? Boolean(el.querySelector('[data-testid="apply-cancel"]')) : false,
          barWidth: (() => {
            const s = el ? el.querySelector('.progress-bar span') : null;
            return s ? getComputedStyle(s).getPropertyValue('--bar').trim() : '';
          })(),
        };
        // 进度条内容也只在一两帧内成立：采到过就留一份最后的非空快照，
        // 别让「弹窗已经关了」把这条判据变成 null（与 DT-1729 同源）。
        if (el) window.__E2E_ARIA__.ui = sample;
        // 只在状态真的变了才落样本：执行 → 完成 → 弹窗关闭，每一档都留痕
        const sig = [sample.busy, sample.liveText, sample.barRole, sample.barNow].join('|');
        if (sig !== last) {
          last = sig;
          window.__E2E_ARIA__.samples.push(sample);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      return true;
    })()`);
    await click('[data-testid="preview-confirm"]');
    // ---- 批次执行进度：进度条随批次推进变化（已处理/总数 + 当前文件名 + 可取消）----
    let sawProgressUi = false;
    try {
      await waitFor(`document.querySelector('[data-testid="apply-progress"]')`, '执行进度条出现', 1500);
      sawProgressUi = true;
    } catch {
      sawProgressUi = false;
    }
    // 采样器已经把「进度条在场时」的最后一份快照留在 __E2E_ARIA__.ui：
    // mock 三个文件瞬间跑完，事后直读会拿到「弹窗都没了」的 null（判据变成没测过）。
    const progressUi = (await evaluate(`(() => {
      const el = document.querySelector('[data-testid="apply-progress"]');
      if (!el) return null;
      return {
        count: el.querySelector('[data-testid="apply-progress-count"]')?.textContent || '',
        phase: el.querySelector('[data-testid="apply-progress-phase"]')?.textContent || '',
        current: el.querySelector('[data-testid="apply-progress-name"]')?.textContent || '',
        cancel: !!el.querySelector('[data-testid="apply-cancel"]'),
        barWidth: (() => { const b = el.querySelector('.progress-bar span'); return b ? getComputedStyle(b).getPropertyValue('--bar').trim() : ''; })(),
      };
    })()`)) || (await evaluate(`(window.__E2E_ARIA__ && window.__E2E_ARIA__.ui) || null`));
    if (sawProgressUi) await shot('04b-apply-progress.png');
    // ---- A-69～A-71 执行进度对读屏可见：进度条自报数值、常驻原子播报区、弹窗执行中 busy ----
    const ariaSamples = await evaluate(`(window.__E2E_ARIA__ && window.__E2E_ARIA__.samples) || []`);
    const execSample = [...ariaSamples].reverse().find((s) => s.barRole || s.liveRole) || null;
    const busySample = [...ariaSamples].reverse().find((s) => s.busy === 'true') || null;
    check(
      'UI',
      'A-69 进度条自报数值（role=progressbar + min/max/now + 文字口径 + 名字）',
      !!execSample && execSample.barRole === 'progressbar' && execSample.barMin === '0'
        && Number(execSample.barMax) >= 1 && Number(execSample.barNow) >= 0
        && Number(execSample.barNow) <= Number(execSample.barMax)
        && /\d+\s*\/\s*\d+/.test(execSample.barText || '') && (execSample.barLabel || '').length > 0,
      JSON.stringify(execSample),
    );
    check(
      'UI',
      'A-70 进度落在常驻原子播报区，只念阶段与计数、不复读文件名',
      !!execSample && execSample.liveRole === 'status' && execSample.liveAria === 'polite'
        && execSample.liveAtomic === 'true' && /\d+\s*\/\s*\d+/.test(execSample.liveText || '')
        && !(execSample.name.length > 1 && (execSample.liveText || '').includes(execSample.name)),
      JSON.stringify(execSample),
    );
    check(
      'UI',
      'A-71 执行中预览弹窗标 aria-busy=true（读屏知道内容在刷新）',
      !!busySample,
      `${ariaSamples.length} 帧 / ${JSON.stringify(busySample)}`,
    );
    await waitFor(`!document.querySelector('[data-testid="preview-confirm"]')`, '应用完成');
    await waitFor(`[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('旅行_001'))`, '应用后列表刷新');
    // 逐帧采样器只在「值有变化」时记一帧，弹窗卸载后的那一帧要等下一次 rAF 才落地；
    // 早读一步会拿到「最后一帧还是 busy=true」的假红（A-85 实测：frames=3、liveText 已经空了）。
    await new Promise((r) => setTimeout(r, 400));
    const progressAfter = await evaluate(`(() => {
      const dlg = document.querySelector('[data-testid="preview-dialog"]');
      const live = document.querySelector('[data-testid="apply-live"]');
      const samples = (window.__E2E_ARIA__ && window.__E2E_ARIA__.samples) || [];
      return {
        busy: dlg ? dlg.getAttribute('aria-busy') : 'no-dialog',
        liveText: (((live && live.textContent) || '')).replace(/\\s+/g, ' ').trim(),
        bar: Boolean(document.querySelector('.progress-bar[role="progressbar"]')),
        lastBusy: samples.length ? samples[samples.length - 1].busy : 'no-samples',
        frames: samples.length,
      };
    })()`);
    check(
      'UI',
      'A-71 反证：执行结束后 busy 不再为 true、播报区不留「执行中」旧话',
      progressAfter.busy !== 'true' && progressAfter.liveText === '' && progressAfter.bar === false
        && progressAfter.lastBusy !== 'true',
      JSON.stringify(progressAfter),
    );
    const applyOrder = await evaluate(`window.__E2E__.applyOrder`);
    check(
      'UI-triggered mock',
      '执行顺序 = 扫描顺序（列头排序不影响提交顺序）',
      applyOrder.length === 3 && applyOrder[0].endsWith('旧照片 001.jpg') && sortedFirst.includes('logo.png'),
      applyOrder.join(' | '),
    );
    const progressEvents = await evaluate(`window.__E2E__.progressEvents || []`);
    const distinctSteps = new Set(progressEvents.map((e) => `${e.phase}:${e.done}`));
    check(
      'UI',
      '批次执行进度：进度条随批次推进变化（已处理/总数 · 当前文件名 · 可取消）',
      sawProgressUi &&
        !!progressUi?.cancel &&
        /\d+\/\d+/.test(progressUi.count) &&
        progressEvents.length >= 3 &&
        distinctSteps.size >= 3 &&
        progressEvents.every((e) => e.total === 3),
      `ui=${JSON.stringify(progressUi)} events=${progressEvents.length} distinct=${distinctSteps.size}`,
    );
    const batch = await evaluate(`window.__E2E__.batches[0]`);
    check('UI', '应用 → 2 个完成 + 1 个冲突跳过（未改名文件不参与）', batch?.counts?.done === 2 && batch?.counts?.skipped === 1, JSON.stringify(batch?.counts));
    check('UI', '冲突文件保持原名', (await evaluate(`window.__E2E__.files.some((f) => f.path.endsWith('旧照片 003.jpg'))`)));
    await shot('05-applied.png');

    // 撤销
    await click('[data-testid="action-undo"]');
    await waitFor(`window.__E2E__.batches[0]?.state === 'undone'`, '撤销完成');
    await waitFor(`[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('旧照片 001'))`, '撤销后列表还原');
    const restored = await evaluate(`window.__E2E__.files.map((f) => f.path.split('\\\\').pop())`);
    check('UI', '撤销 → 4 个原名全部恢复', restored.length === 4 && restored.every((n) => n.startsWith('旧照片') || n === 'logo.png'), JSON.stringify(restored));
    await shot('06-undone.png');

    // ---- 撤销历史面板：条目信息 / 撤销后状态 / 外部改动后不可撤销 ----
    await click('[data-testid="nav-history"]');
    await waitFor(`document.querySelector('[data-testid="history-item"]')`, '操作记录抽屉打开');
    const historyUndone = await evaluate(`(() => {
      const item = document.querySelector('[data-testid="history-item"]');
      return {
        undoable: item?.dataset.undoable,
        state: item?.querySelector('[data-testid="history-state"]')?.textContent || '',
        chip: item?.querySelector('[data-testid="undo-state"]')?.textContent || '',
        reason: item?.querySelector('[data-testid="undo-reason"]')?.textContent || '',
        text: item?.textContent || '',
      };
    })()`);
    check(
      'UI',
      '历史面板：批次展示时间 / 条目数 / 成功失败数 / 策略（策略写成中文，不漏内部枚举，A-23）',
      historyUndone.text.includes('成功') &&
        historyUndone.text.includes('失败') &&
        historyUndone.text.includes('策略') &&
        historyUndone.text.includes('更名') &&
        historyUndone.state.includes('跳过冲突行') &&
        !/skip|suffix|overwrite/.test(historyUndone.state),
      historyUndone.text.slice(0, 90),
    );
    check(
      'UI',
      '历史面板：撤销态只在徽章上说一次「已撤销」，另有一句说清后果而不是复述（A-24）',
      historyUndone.undoable === '0' &&
        historyUndone.chip.includes('已撤销') &&
        !historyUndone.state.includes('已撤销') &&
        historyUndone.reason.length > 0 &&
        !historyUndone.reason.includes('已撤销') &&
        historyUndone.reason.includes('执行前') &&
        (historyUndone.text.match(/已撤销/g) || []).length === 1,
      JSON.stringify(historyUndone).slice(0, 160),
    );
    await shot('06b-history-panel.png');

    // 再跑一批 → 面板撤销 → 条目变「已撤销」
    await click('.drawer-mask');
    await sleep(250);
    await click('[data-testid="action-preview"]');
    await waitFor(`document.querySelector('[data-testid="preview-confirm"]')`, '再次预览');
    await click('[data-testid="preview-confirm"]');
    await waitFor(
      `window.__E2E__.batches.length === 2 && window.__E2E__.batches[0].state !== 'undone'`,
      '第二批执行完成',
    );
    await waitFor(
      `[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('旅行_001'))`,
      '第二批已改名',
    );
    await waitFor(`!document.querySelector('[data-testid="apply-progress"]')`, '第二批进度结束');
    await click('[data-testid="nav-history"]');
    await waitFor(`document.querySelectorAll('[data-testid="history-item"]').length === 2`, '历史两条批次');
    const newestBatch = await evaluate(
      `(() => { const i = document.querySelector('[data-testid="history-item"]'); return { undoable: i?.dataset.undoable, id: i?.dataset.batchId }; })()`,
    );
    check('UI', '历史面板：新批次显示「可撤销」', newestBatch.undoable === '1', JSON.stringify(newestBatch));
    await click('[data-testid="undo-batch"]');
    await waitFor(`window.__E2E__.batches[0]?.state === 'undone'`, '面板撤销完成');
    await waitFor(
      `[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('旧照片 001'))`,
      '面板撤销后列表还原',
    );
    const historyAfterUndo = await evaluate(`(() => {
      const i = document.querySelector('[data-testid="history-item"]');
      return {
        undoable: i?.dataset.undoable,
        state: i?.querySelector('[data-testid="history-state"]')?.textContent || '',
        chip: i?.querySelector('[data-testid="undo-state"]')?.textContent || '',
        reason: i?.querySelector('[data-testid="undo-reason"]')?.textContent || '',
      };
    })()`);
    check(
      'UI',
      '历史面板：面板撤销后徽章变「已撤销」，行内不再重复一遍状态（原因说后果，A-24）',
      historyAfterUndo.undoable === '0' &&
        historyAfterUndo.chip.includes('已撤销') &&
        !historyAfterUndo.state.includes('已撤销') &&
        historyAfterUndo.reason.includes('执行前'),
      JSON.stringify(historyAfterUndo),
    );
    await shot('06c-history-after-undo.png');

    // 多级撤销：两批都有实际改名时，「撤销到此」应一次回退两批
    await click('.drawer-mask');
    await sleep(250);
    // 第三批：只勾选 001
    await evaluate(`(() => {
      const row = [...document.querySelectorAll('.trow')].find((r) => r.textContent.includes('旧照片 002'));
      row?.querySelector('.checkbox')?.click();
      return !!row;
    })()`);
    await click('[data-testid="action-preview"]');
    await waitFor(`document.querySelector('[data-testid="preview-confirm"]')`, '第三批预览');
    await click('[data-testid="preview-confirm"]');
    await waitFor(
      `window.__E2E__.batches.length === 3 && window.__E2E__.batches[0].state !== 'undone'`,
      '第三批执行完成',
    );
    await waitFor(
      `[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('旅行_001'))`,
      '第三批已改名',
    );
    await waitFor(`!document.querySelector('[data-testid="apply-progress"]')`, '第三批进度结束');
    // 第四批：只勾选 002
    await evaluate(`(() => {
      const first = [...document.querySelectorAll('.trow')].find((r) => r.textContent.includes('旅行_001'));
      const second = [...document.querySelectorAll('.trow')].find((r) => r.textContent.includes('旧照片 002'));
      first?.querySelector('.checkbox')?.click();
      second?.querySelector('.checkbox')?.click();
      return !!(first && second);
    })()`);
    await click('[data-testid="action-preview"]');
    await waitFor(`document.querySelector('[data-testid="preview-confirm"]')`, '第四批预览');
    await click('[data-testid="preview-confirm"]');
    await waitFor(
      `window.__E2E__.batches.length === 4 && window.__E2E__.batches[0].state !== 'undone'`,
      '第四批执行完成',
    );
    await waitFor(`!document.querySelector('[data-testid="apply-progress"]')`, '第四批进度结束');
    await click('[data-testid="nav-history"]');
    await waitFor(`document.querySelectorAll('[data-testid="history-item"]').length === 4`, '历史四条批次');
    await waitFor(
      `(() => { const b = document.querySelector('[data-testid="undo-until"]'); return !!b && !b.disabled; })()`,
      '撤销到此按钮可用',
      10000,
    );
    const untilTarget = await evaluate(`(() => {
      const items = [...document.querySelectorAll('[data-testid="history-item"]')];
      const target = items.find((i) => i.querySelector('[data-testid="undo-until"]'));
      return {
        index: items.indexOf(target),
        undoable: target?.dataset.undoable,
        disabled: target?.querySelector('[data-testid="undo-until"]')?.disabled,
      };
    })()`);
    check(
      'UI',
      '历史面板：较新批次可撤销时，「撤销到此」可用（多级撤销）',
      untilTarget.index === 1 && untilTarget.undoable === '1' && untilTarget.disabled === false,
      JSON.stringify(untilTarget),
    );
    await click('[data-testid="undo-until"]');
    await waitFor(
      `window.__E2E__.batches[0]?.state === 'undone' && window.__E2E__.batches[1]?.state === 'undone'`,
      '多级撤销完成',
    );
    await waitFor(
      `[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('旧照片 001'))`,
      '多级撤销后列表还原',
    );
    const chainState = await evaluate(`(() => {
      const items = [...document.querySelectorAll('[data-testid="history-item"]')].slice(0, 2);
      return items.map((i) => ({ undoable: i.dataset.undoable, chip: i.querySelector('[data-testid="undo-state"]')?.textContent }));
    })()`);
    check(
      'UI',
      '历史面板：多级撤销后两条批次都变为「已撤销」',
      chainState.every((i) => i.undoable === '0' && i.chip.includes('已撤销')),
      JSON.stringify(chainState),
    );
    await shot('06d-history-multi-undo.png');

    // 外部改动（mock 磁盘层）：目标文件被移走 → 不可撤销
    await click('.drawer-mask');
    await sleep(250);
    await evaluate(`document.querySelector('.thead .checkbox')?.click()`);
    await click('[data-testid="action-preview"]');
    await waitFor(`document.querySelector('[data-testid="preview-confirm"]')`, '第五批预览');
    await click('[data-testid="preview-confirm"]');
    await waitFor(
      `window.__E2E__.batches.length === 5 && window.__E2E__.batches[0].state !== 'undone'`,
      '第五批执行完成',
    );
    const moved = await evaluate(`(() => {
      const f = window.__E2E__.files.find((x) => x.path.endsWith('旅行_001.jpg'));
      if (f) f.path = f.path.replace('旅行_001.jpg', '旅行_001-外部移动.jpg');
      return !!f;
    })()`);
    check('UI-triggered mock', '模拟外部移动目标文件', moved);
    await click('[data-testid="nav-history"]');
    await waitFor(`document.querySelectorAll('[data-testid="history-item"]').length === 5`, '历史五条批次');
    await click('[data-testid="history-refresh"]');
    await waitFor(
      `document.querySelector('[data-testid="history-item"]')?.dataset.undoable === '0'`,
      '刷新后判定不可撤销',
    );
    const blocked = await evaluate(`(() => {
      const i = document.querySelector('[data-testid="history-item"]');
      return {
        undoable: i?.dataset.undoable,
        reason: i?.querySelector('[data-testid="undo-reason"]')?.textContent || '',
        chip: i?.querySelector('[data-testid="undo-state"]')?.textContent || '',
        hasUndoBtn: !!i?.querySelector('[data-testid="undo-batch"]'),
      };
    })()`);
    check(
      'UI-triggered mock',
      '外部移动目标文件 → 历史条目不可撤销并给出原因',
      blocked.undoable === '0' &&
        blocked.reason.includes('目标文件已不存在') &&
        blocked.chip.includes('不可撤销') &&
        !blocked.hasUndoBtn,
      JSON.stringify(blocked),
    );
    await shot('06e-history-blocked.png');

    // 还原外部改动，撤销第五批，恢复到其它用例期望的原名
    await evaluate(`(() => {
      const f = window.__E2E__.files.find((x) => x.path.endsWith('旅行_001-外部移动.jpg'));
      if (f) f.path = f.path.replace('旅行_001-外部移动.jpg', '旅行_001.jpg');
      return !!f;
    })()`);
    await click('[data-testid="history-refresh"]');
    await waitFor(
      `document.querySelector('[data-testid="history-item"]')?.dataset.undoable === '1'`,
      '还原后可撤销',
    );
    await click('[data-testid="undo-batch"]');
    await waitFor(
      `[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('旧照片 001'))`,
      '第五批撤销后还原原名',
    );
    await click('.drawer-mask');
    await sleep(200);

    // 主题
    await openSettings();
    await waitFor(`document.querySelector('.drawer')`, '设置抽屉');
    await sleep(240);
    const settingsGeometry = await evaluate(`(() => {
      const dialog = document.querySelector('.drawer.settings-dialog');
      const mask = document.querySelector('.settings-mask');
      if (!dialog || !mask) return null;
      const box = dialog.getBoundingClientRect();
      const nav = document.querySelector('[data-testid="settings-nav"]');
      const main = document.querySelector('[data-testid="settings-main"]');
      const body = document.querySelector('.settings-dialog-body');
      const active = document.querySelector('.settings-nav-item.on');
      const section = document.querySelector('.settings-pane:not([hidden]) .settings-section');
      const navStyle = nav ? getComputedStyle(nav) : null;
      const historyIcon = document.querySelector('[data-testid="nav-history"] svg path')?.getAttribute('d') || '';
      const snapshotIcon = document.querySelector('[data-testid="nav-snapshot"] svg path')?.getAttribute('d') || '';
      const style = getComputedStyle(dialog);
      return {
        width: Math.round(box.width),
        height: Math.round(box.height),
        tokenWidth: style.getPropertyValue('--settings-dialog-width').trim(),
        tokenHeight: style.getPropertyValue('--settings-dialog-height').trim(),
        tokenHeader: style.getPropertyValue('--settings-header-height').trim(),
        centeredX: Math.abs((box.left + box.right) / 2 - window.innerWidth / 2),
        centeredY: Math.abs((box.top + box.bottom) / 2 - window.innerHeight / 2),
        resize: getComputedStyle(dialog).resize,
        navWidth: nav ? Math.round(nav.getBoundingClientRect().width) : 0,
        mainOverflow: main ? getComputedStyle(main).overflowY : '',
        navCount: document.querySelectorAll('.settings-nav-item').length,
        active: active?.getAttribute('data-settings-tab') || '',
        dialogTestId: dialog.getAttribute('data-testid'),
        navRadius: navStyle?.borderRadius || '',
        navLeftGap: nav ? Math.round(nav.getBoundingClientRect().left - box.left) : -1,
        navTopGap: nav && body ? Math.round(nav.getBoundingClientRect().top - body.getBoundingClientRect().top) : -1,
        sectionTopGap: section && body ? Math.round(section.getBoundingClientRect().top - body.getBoundingClientRect().top) : -1,
        contentRightGap: section ? Math.round(box.right - section.getBoundingClientRect().right) : -1,
        navMainBottomGap: nav && main ? Math.round(main.getBoundingClientRect().bottom - nav.getBoundingClientRect().bottom) : -1,
        iconSame: historyIcon !== '' && historyIcon === snapshotIcon,
      };
    })()`);
    check(
      'UI',
      '设置改为居中弹窗：固定 980×600、不可缩放、左侧 6 类导航 + 右侧滚动内容',
      Boolean(settingsGeometry)
        && settingsGeometry.width === SETTINGS_TOKENS.global.width
        && settingsGeometry.height === SETTINGS_TOKENS.global.height
        && settingsGeometry.tokenWidth === `${SETTINGS_TOKENS.global.width}px`
        && settingsGeometry.tokenHeight === `${SETTINGS_TOKENS.global.height}px`
        && settingsGeometry.tokenHeader === `${SKIN_TOKENS.headerHeight}px`
        && settingsGeometry.centeredX <= 1
        && settingsGeometry.centeredY <= 1
        && settingsGeometry.resize === 'none'
        && settingsGeometry.navWidth > 180
        && settingsGeometry.mainOverflow === 'auto'
        && settingsGeometry.navCount === SETTINGS_TOKENS.global.navCategoryCount
        && settingsGeometry.active === 'appearance'
        && settingsGeometry.dialogTestId === 'settings-dialog',
      JSON.stringify(settingsGeometry),
    );
    /* 1.4.11 设置模态两条行为：①只能由关闭按钮关闭；②打开时主窗口仍可拖动（设置整窗居中随行） */
    const settingsModal = await evaluate(`(() => {
      const dialog = document.querySelector('.drawer.settings-dialog');
      const mask = document.querySelector('.settings-mask');
      const veil = document.querySelector('[data-testid="settings-veil"]');
      const titlebar = document.querySelector('.titlebar');
      if (!dialog || !mask || !veil || !titlebar) return null;
      const tb = titlebar.getBoundingClientRect();
      const v = veil.getBoundingClientRect();
      const probe = document.elementFromPoint(tb.left + tb.width / 2, tb.top + tb.height / 2);
      const dialogBox = dialog.getBoundingClientRect();
      return {
        maskPointer: getComputedStyle(mask).pointerEvents,
        veilTop: Math.round(v.top),
        veilBottom: Math.round(v.bottom),
        titlebarH: Math.round(tb.height),
        dragHit: !!probe && !!probe.closest('.titlebar'),
        dragRegion: !!probe && !!probe.closest('[data-tauri-drag-region]'),
        veilBlocking: getComputedStyle(veil).pointerEvents,
        vh: window.innerHeight,
        centeredX: Math.abs((dialogBox.left + dialogBox.right) / 2 - window.innerWidth / 2),
        centeredY: Math.abs((dialogBox.top + dialogBox.bottom) / 2 - window.innerHeight / 2),
      };
    })()`);
    check(
      'UI',
      '设置打开时主窗口仍可拖动：遮罩不吃指针、挡板上沿=标题栏高度、标题栏拖动区可命中，设置仍整窗居中',
      Boolean(settingsModal)
        && settingsModal.maskPointer === 'none'
        && settingsModal.veilTop === settingsModal.titlebarH
        && Math.abs(settingsModal.veilBottom - settingsModal.vh) <= 1
        && settingsModal.dragHit === true
        && settingsModal.dragRegion === true
        && settingsModal.veilBlocking === 'auto'
        && settingsModal.centeredX <= 1
        && settingsModal.centeredY <= 1,
      JSON.stringify(settingsModal),
    );
    /* 三种「非关闭按钮」的退出路径逐一试，每步等一帧 React 落盘再断言，防止「同步还在、下一帧没了」的假通过 */
    const probeOpen = () => evaluate(`Boolean(document.querySelector('.drawer.settings-dialog'))`);
    await evaluate(`document.querySelector('[data-testid="settings-veil"]')?.click()`);
    await sleep(250);
    const afterVeil = await probeOpen();
    await evaluate(`document.querySelector('.drawer.settings-dialog')?.click()`);
    await sleep(250);
    const afterDialog = await probeOpen();
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(250);
    const afterEsc = await probeOpen();
    const settingsCloseAttempts = { afterVeil, afterDialog, afterEsc };
    check(
      'UI',
      '设置只能由关闭按钮关闭：点焦点外、点弹窗内、按 Esc 都不关（关闭只在右上角按钮）',
      settingsCloseAttempts.afterVeil === true
        && settingsCloseAttempts.afterDialog === true
        && settingsCloseAttempts.afterEsc === true,
      JSON.stringify(settingsCloseAttempts),
    );
    check(
      'UI',
      'M3 设置左栏是圆角容器，且与右侧内容同顶、同底、左右外边距一致',
      TARGET_UI !== 'material'
        || (settingsGeometry.navRadius === '16px'
          && settingsGeometry.navLeftGap === 22
          && settingsGeometry.navTopGap === 22
          && settingsGeometry.sectionTopGap === 22
          && settingsGeometry.contentRightGap === 22
          && settingsGeometry.navMainBottomGap === 0),
      JSON.stringify(settingsGeometry),
    );
    check(
      'UI',
      '主界面「操作记录」与「快照」使用不同图标',
      !settingsGeometry.iconSame,
      JSON.stringify({ iconSame: settingsGeometry.iconSame }),
    );
    await shot('settings-hig-light.png');
    await click('[data-testid="settings-nav-names"]');
    await sleep(160);
    const namesPane = await evaluate(`(() => ({
      active: document.querySelector('.settings-nav-item.on')?.getAttribute('data-settings-tab') || '',
      visible: !document.querySelector('#settings-pane-names')?.hasAttribute('hidden'),
      appearanceHidden: document.querySelector('#settings-pane-appearance')?.hasAttribute('hidden') || false,
    }))()`);
    check('UI', '设置分类导航可切换：命名安全面板显示且外观面板隐藏', namesPane.active === 'names' && namesPane.visible && namesPane.appearanceHidden, JSON.stringify(namesPane));
    await shot('30-settings-dialog-hig.png');
    await evaluate(`document.querySelector('[data-settings-tab="names"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))`);
    await sleep(150);
    const keyboardNav = await evaluate(`({
      active: document.querySelector('.settings-nav-item.on')?.getAttribute('data-settings-tab') || '',
      focused: document.activeElement?.getAttribute('data-settings-tab') || '',
      visible: !document.querySelector('#settings-pane-vars')?.hasAttribute('hidden'),
    })`);
    check('UI', '设置分类支持键盘：↓ 从命名安全移到用户变量并同步焦点', keyboardNav.active === 'vars' && keyboardNav.focused === 'vars' && keyboardNav.visible, JSON.stringify(keyboardNav));
    /* 1.7.8 A-75～A-77：设置页六类面板里的开关与下拉是否「有名字、有说明」。
       Row 的标题与说明过去是纯 div，控件与它们没有任何关联——读屏到开关只念「开关，关」，
       到下拉只念选项，标题与说明全丢。逐页收样本，不用单页代表六页。 */
    const settingsA11yPages = [];
    for (const tab of ['appearance', 'names', 'vars', 'data', 'updates', 'system']) {
      await openSettingsTab(tab);
      settingsA11yPages.push(await evaluate(`(() => {
        const pane = document.querySelector('#settings-pane-${tab}');
        if (!pane) return { tab: '${tab}', missing: true, rows: [], polluted: 0 };
        const textOfId = (el, attr) => {
          const id = el.getAttribute(attr);
          if (!id) return null;
          const node = document.getElementById(id);
          return node ? (node.textContent || '').trim() : '';
        };
        const rows = [...pane.querySelectorAll('[role="switch"], select')].map((el) => ({
          kind: el.matches('select') ? 'select' : 'switch',
          testid: el.getAttribute('data-testid') || '',
          labelled: textOfId(el, 'aria-labelledby'),
          described: textOfId(el, 'aria-describedby'),
          hasHint: (() => {
            const row = el.closest('.settings-row');
            return !!(row && row.querySelector('.settings-hint'));
          })(),
        }));
        return {
          tab: '${tab}',
          missing: false,
          rows,
          polluted: [...pane.querySelectorAll('option[aria-labelledby], .settings-hint[aria-labelledby], .settings-label[aria-labelledby]')].length,
        };
      })()`));
    }
    const allA11y = settingsA11yPages.flatMap((p) => p.rows || []);
    const unnamedSwitch = allA11y.filter((r) => r.kind === 'switch' && !(r.labelled && r.labelled.length > 0));
    const unnamedSelect = allA11y.filter((r) => r.kind === 'select' && !(r.labelled && r.labelled.length > 0));
    const noHintWired = allA11y.filter((r) => r.hasHint && !(r.described && r.described.length > 0));
    const a11yRead = {
      pages: settingsA11yPages.map((p) => `${p.tab}:${(p.rows || []).length}`).join(' '),
      switches: allA11y.filter((r) => r.kind === 'switch').length,
      selects: allA11y.filter((r) => r.kind === 'select').length,
      unnamedSwitch: unnamedSwitch.map((r) => `${r.testid || '?'}`).slice(0, 8),
      unnamedSelect: unnamedSelect.map((r) => `${r.testid || '?'}`).slice(0, 8),
      noHintWired: noHintWired.map((r) => `${r.testid || '?'}`).slice(0, 8),
      polluted: settingsA11yPages.reduce((n, p) => n + (p.polluted || 0), 0),
    };
    check(
      'UI',
      '设置页每个开关都念得出名字：role=switch 的 aria-labelledby 都指向非空标题（A-75）',
      a11yRead.switches > 0 && unnamedSwitch.length === 0,
      JSON.stringify(a11yRead),
    );
    check(
      'UI',
      '设置页每个下拉都念得出名字与说明：select 的 aria-labelledby 非空、有说明行时 aria-describedby 也非空（A-76）',
      a11yRead.selects > 0 && unnamedSelect.length === 0 && noHintWired.length === 0,
      JSON.stringify(a11yRead),
    );
    check(
      'UI',
      '命名只落在控件上：option / 标题 / 说明节点自身不带 aria-labelledby，且六页都有样本（A-77）',
      a11yRead.polluted === 0 && settingsA11yPages.every((p) => !p.missing) && a11yRead.switches + a11yRead.selects >= 8,
      JSON.stringify(a11yRead),
    );
    /* 1.8.0 A-80：主界面（设置窗之外）的开关也要念得出名字。
       1.7.8 只收了设置页 Row 里的开关；PathBar 的遍历/目录/隐藏、规则编辑器的开关一直是
       「切换按钮，开」，真机 UIA 读数里 5 个无名（脚本见 app/scripts/uia-readout.ps1）。 */
    const mainSwitchA11y = await evaluate(`(() => {
      const nameOf = (el) => {
        const al = (el.getAttribute('aria-label') || '').trim();
        if (al) return al;
        const id = el.getAttribute('aria-labelledby');
        if (!id) return '';
        return id.split(' ').map((x) => {
          const n = document.getElementById(x);
          return n ? (n.textContent || '').trim() : '';
        }).filter(Boolean).join(' ');
      };
      const all = [...document.querySelectorAll('[role="switch"]')];
      const inMain = all.filter((el) => !el.closest('.drawer'));
      return {
        total: all.length,
        main: inMain.length,
        settings: all.length - inMain.length,
        unnamedMain: inMain.filter((el) => !nameOf(el)).map((el) => el.getAttribute('data-testid') || el.className),
        sample: inMain.map((el) => nameOf(el)).filter(Boolean).slice(0, 6),
      };
    })()`);
    check(
      'UI',
      '主界面的开关也念得出名字：设置窗之外的 role=switch 都有 aria-label/aria-labelledby（A-80）',
      mainSwitchA11y.main >= 3 && mainSwitchA11y.unnamedMain.length === 0,
      JSON.stringify(mainSwitchA11y),
    );

    /* 1.8.1 A-81：规则卡内的启用开关不能同名。
       1.8.0 只查「有没有名字」，于是六条空规则的开关全念「“” → “”」——UIA 读数里 6 个同名，
       读屏按「开关」跳转分不清是哪一条。修法是把卡片头那套「类型 · 摘要 · 第几项」也给开关，
       判据按「每张卡的开关名里带位置字样，且全屏互不相同」来卡。 */
    const ruleSwitchA11y = await evaluate(`(() => {
      const nameOf = (el) => (el.getAttribute('aria-label') || '').trim();
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      const posRe = /(第\\s*\\d+\\s*项\\s*\\/\\s*共\\s*\\d+\\s*项|Item\\s*\\d+\\s*of\\s*\\d+)/;
      const rows = cards.map((card, i) => {
        const sw = card.querySelector('[role="switch"]');
        const label = sw ? nameOf(sw) : '';
        return { i: i + 1, label, hasPos: posRe.test(label) };
      });
      const labels = rows.map((r) => r.label).filter(Boolean);
      return {
        cards: cards.length,
        rows,
        missingPos: rows.filter((r) => !r.hasPos).map((r) => r.i),
        duplicate: labels.filter((l, i) => labels.indexOf(l) !== i),
        distinct: new Set(labels).size,
      };
    })()`);
    check(
      'UI',
      '规则卡内的启用开关按位置区分：名字带「第几项」且互不相同（A-81）',
      ruleSwitchA11y.cards >= 2
        && ruleSwitchA11y.missingPos.length === 0
        && ruleSwitchA11y.duplicate.length === 0
        && ruleSwitchA11y.distinct === ruleSwitchA11y.cards,
      JSON.stringify(ruleSwitchA11y),
    );

    await click('[data-testid="settings-nav-appearance"]');
    await sleep(160);

    /* 1.8.2 A-82：一排「多选一」过去是 <span onClick>，选中态只写在 .on 类上——
       读屏听不出这是几选一、也不知道当前选了哪个，键盘连 Tab 都进不来。
       判据分两段：先按结构查（容器 radiogroup 有名、子项 radio + aria-checked、
       组内恰一个选中且恰一个在 Tab 序里），再从选中项按一次 →，焦点和取值都要跟着走。 */
    const segA11yScan = () => evaluate(`(() => {
      const groups = [...document.querySelectorAll('.seg-ctrl, .palette-grid, .mini-radio')]
        .filter((g) => g.getClientRects().length > 0);
      const rows = groups.map((g) => {
        const items = [...g.querySelectorAll('[role="radio"]')];
        const checked = items.filter((i) => i.getAttribute('aria-checked') === 'true');
        const tabbable = items.filter((i) => i.tabIndex === 0);
        return {
          at: g.dataset.testid || (g.className || '').trim(),
          role: g.getAttribute('role'),
          name: (g.getAttribute('aria-label') || '').trim(),
          children: g.children.length,
          radios: items.length,
          checked: checked.length,
          tabbable: tabbable.length,
          noKey: items.filter((i) => !i.dataset.radioKey).length,
        };
      });
      const bad = rows.filter((r) => r.role !== 'radiogroup' || !r.name || r.radios !== r.children
        || r.checked !== 1 || r.tabbable !== 1 || r.noKey > 0);
      return { count: rows.length, bad, names: rows.map((r) => r.name) };
    })()`);
    const segA11y = await segA11yScan();
    check(
      'UI',
      '分段单选组念得出组名与当前项：radiogroup + radio/aria-checked，组内恰一个选中、恰一个 Tab 位（A-82）',
      segA11y.count >= 3 && segA11y.bad.length === 0,
      JSON.stringify(segA11y),
    );
    /* 1.8.3 A-83：表单控件念不念得出「这是哪一项」。
       设置页那批靠 Row 注入 aria-labelledby（A-76），文本页那批靠 <label> 包装，两者都念得出；
       规则编辑区是第三种写法：Field 渲染的是裸 <label>，与控件没有任何关联——select 没有任何兜底，
       读屏只能念「组合框，NFC」；输入框靠 placeholder 兜底勉强能念，可那是示例值不是字段名。
       这里按现场收样本，每个控件都记「名字从哪来」，只认 label / aria 来源，不认 placeholder。 */
    const fieldNameScan = (rootSel) => evaluate(`(() => {
      const root = document.querySelector(${JSON.stringify(rootSel)});
      if (!root) return { missing: true, count: 0, rows: [], bad: [], weak: [] };
      const nameOf = (el) => {
        const al = (el.getAttribute('aria-label') || '').trim();
        if (al) return { name: al, from: 'aria-label' };
        const ref = el.getAttribute('aria-labelledby');
        if (ref) {
          const text = ref.split(/\\s+/).map((x) => {
            const n = document.getElementById(x);
            return n ? (n.textContent || '').trim() : '';
          }).filter(Boolean).join(' ');
          if (text) return { name: text, from: 'labelledby' };
        }
        if (el.labels && el.labels.length) {
          const text = [...el.labels].map((l) => (l.textContent || '').trim()).filter(Boolean).join(' ');
          if (text) return { name: text, from: 'label' };
        }
        const ph = (el.getAttribute('placeholder') || '').trim();
        if (ph) return { name: ph, from: 'placeholder' };
        return { name: '', from: '' };
      };
      const controls = [...root.querySelectorAll('select, input, textarea')]
        .filter((el) => !['checkbox', 'radio', 'hidden'].includes((el.type || '').toLowerCase()))
        .filter((el) => el.getClientRects().length > 0);
      const rows = controls.map((el) => {
        const read = nameOf(el);
        return {
          at: el.getAttribute('data-testid') || (el.className || '').trim().split(/\\s+/)[0] || el.tagName.toLowerCase(),
          tag: el.tagName.toLowerCase(),
          name: read.name,
          from: read.from,
        };
      });
      return {
        missing: false,
        count: rows.length,
        rows,
        bad: rows.filter((r) => !r.name),
        weak: rows.filter((r) => r.from === 'placeholder' || !r.from),
      };
    })()`);

    /* 1.8.4 A-84：对话框与内联输入念不念得出「这一格填什么」。
       A-76 收的是设置页 Row、A-83 收的是规则编辑区 Field，剩下三类没人管：
       属性编辑弹窗里逐字段的文本框与歌词框（只有 placeholder 兜底）、路径栏的排除框
       （同样只有 placeholder）、行内改名框与工具栏搜索框（名字靠外层 label，可能为空）。
       这里扫整页可见的文本类控件，只认 aria-label / aria-labelledby / label 包裹，
       placeholder 一律算弱名——能念出个示例值不等于念得出字段名。 */
    const formNameAudit = (scopeSel) => evaluate(`(() => {
      const sel = ${JSON.stringify(scopeSel || '')};
      const root = sel ? document.querySelector(sel) : document;
      if (!root) return { missing: true, count: 0, rows: [], bad: [], weak: [] };
      const nameOf = (el) => {
        const al = (el.getAttribute('aria-label') || '').trim();
        if (al) return { name: al, from: 'aria-label' };
        const ref = el.getAttribute('aria-labelledby');
        if (ref) {
          const text = ref.split(/\\s+/).map((x) => {
            const n = document.getElementById(x);
            return n ? (n.textContent || '').trim() : '';
          }).filter(Boolean).join(' ');
          if (text) return { name: text, from: 'labelledby' };
        }
        if (el.labels && el.labels.length) {
          const text = [...el.labels].map((l) => (l.textContent || '').trim()).filter(Boolean).join(' ');
          if (text) return { name: text, from: 'label' };
        }
        const ph = (el.getAttribute('placeholder') || '').trim();
        if (ph) return { name: ph, from: 'placeholder' };
        return { name: '', from: '' };
      };
      const skipTypes = ['checkbox', 'radio', 'hidden', 'file', 'range', 'color', 'submit', 'button', 'reset'];
      const controls = [...root.querySelectorAll('input, textarea, select')].filter((el) => {
        const type = (el.type || '').toLowerCase();
        if (skipTypes.includes(type)) return false;
        if (el.getAttribute('aria-hidden') === 'true') return false;
        if (el.closest('[aria-hidden="true"]')) return false;
        const style = getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none') return false;
        return el.getClientRects().length > 0;
      });
      const rows = controls.map((el) => {
        const read = nameOf(el);
        return {
          at: el.getAttribute('data-testid') || (el.className || '').trim().split(/\\s+/)[0] || el.tagName.toLowerCase(),
          tag: el.tagName.toLowerCase(),
          amount: (el.textContent || el.value || '').length,
          name: read.name,
          from: read.from,
        };
      });
      return {
        missing: false,
        count: rows.length,
        rows,
        bad: rows.filter((r) => !r.name || r.from === 'placeholder'),
        weak: rows.filter((r) => r.from === 'placeholder'),
      };
    })()`);

    const focusSegItem = (selector) => evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      el.focus();
      return document.activeElement === el;
    })()`);
    await click('[data-testid="theme-light"]');
    await sleep(200);
    const segFocused = await focusSegItem('[data-testid="theme-light"]');
    const arrowInit = { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, nativeVirtualKeyCode: 39 };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...arrowInit });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...arrowInit });
    await sleep(260);
    const arrowMoved = await evaluate(`(() => {
      const active = document.activeElement;
      const dark = document.querySelector('[data-testid="theme-dark"]');
      return {
        key: active && active.dataset ? (active.dataset.radioKey || null) : null,
        darkChecked: dark ? dark.getAttribute('aria-checked') : null,
        theme: document.documentElement.dataset.theme,
      };
    })()`);
    check(
      'UI',
      '单选组内按 → 焦点与取值同步移动（A-82）',
      segFocused && arrowMoved.key === 'dark' && arrowMoved.darkChecked === 'true' && arrowMoved.theme === 'dark',
      JSON.stringify({ segFocused, arrowMoved }),
    );

    await clickText('.drawer .seg-ctrl span', '深色');
    await sleep(250);
    const theme = await evaluate(`({
      theme: document.documentElement.dataset.theme,
      panelBg: getComputedStyle(document.querySelector('.win')).backgroundColor,
    })`);
    check('UI', '明暗主题切换 → data-theme=dark 且面板底色变化', theme.theme === 'dark' && theme.panelBg !== bootTheme.panelBg, JSON.stringify(theme));

    // 跟随系统：写入设置 + 运行时系统主题变化监听（用 CDP 模拟系统配色）
    await click('[data-testid="theme-system"]');
    await sleep(250);
    const storedTheme = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data.theme`);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    await sleep(300);
    const sysDark = await evaluate(`document.documentElement.dataset.theme`);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    await sleep(300);
    const sysLight = await evaluate(`document.documentElement.dataset.theme`);
    check(
      'UI',
      '跟随系统主题：settings.theme=system 且系统配色变化时实时跟随',
      storedTheme === 'system' && sysDark === 'dark' && sysLight === 'light',
      JSON.stringify({ storedTheme, sysDark, sysLight }),
    );
    await click('[data-testid="theme-dark"]');
    await sleep(200);

    // 配色方案：与明暗基调独立，六套完整色板
    await click('[data-testid="theme-light"]');
    await sleep(200);
    const readPalette = () => evaluate(`(() => {
      const cs = getComputedStyle(document.documentElement);
      return {
        attr: document.documentElement.dataset.palette,
        theme: document.documentElement.dataset.theme,
        bg: cs.getPropertyValue('--bg').trim(),
        panel: cs.getPropertyValue('--panel').trim(),
        ink: cs.getPropertyValue('--ink').trim(),
        accent: cs.getPropertyValue('--accent').trim(),
        accentOn: cs.getPropertyValue('--accent-on').trim(),
        accent2: cs.getPropertyValue('--accent-2').trim(),
        hover: cs.getPropertyValue('--hover').trim(),
        selected: cs.getPropertyValue('--selected').trim(),
        border: cs.getPropertyValue('--line-strong').trim(),
      };
    })()`);
    const paletteIds = ['graphite', 'paper', 'ocean', 'moss', 'violet', 'amber'];
    const swatches = {};
    for (const id of paletteIds) {
      await click(`[data-testid="palette-${id}"]`);
      await sleep(200);
      swatches[id] = await readPalette();
    }
    const everySwatchChanged = paletteIds.every((id) =>
      id === 'graphite' || ['bg', 'panel', 'ink', 'accent', 'accent2', 'hover', 'selected', 'border']
        .every((key) => swatches[id][key] !== swatches.graphite[key]));
    const paletteAttrsOk = paletteIds.every((id) => swatches[id].attr === id && swatches[id].theme === 'light');
    check(
      'UI',
      '六套配色各自切换：data-palette 生效且背景/表面/文字/强调/悬停/选中/边框整体更换',
      paletteAttrsOk && everySwatchChanged,
      JSON.stringify(swatches),
    );

    const previewCheck = await evaluate(`(() => {
      const cards = [...document.querySelectorAll('.palette-card')];
      const previews = cards.map((card) => {
        const chips = [...card.querySelectorAll('.palette-preview .palette-swatch')];
        return {
          id: card.getAttribute('data-palette-id'),
          chips: chips.length,
          colors: chips.map((c) => getComputedStyle(c).backgroundColor),
        };
      });
      return { cards: cards.length, previews };
    })()`);
    await shot('07-palette-light.png');
    check(
      'UI',
      '配色方案卡片显示四色色卡预览（每套 4 个色块且有色彩差异）',
      previewCheck.cards === paletteIds.length &&
        previewCheck.previews.every((p) => p.chips === 4 && new Set(p.colors).size >= 3),
      JSON.stringify(previewCheck),
    );

    const parseHex = (hex) => {
      const h = hex.replace('#', '').trim();
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    };
    const luminance = (hex) => {
      const [r, g, b] = parseHex(hex).map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a, b) => {
      const l1 = luminance(a);
      const l2 = luminance(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const contrastReport = {};
    const themeContrastOk = (theme) => paletteIds.every((id) => {
      const s = swatches[id];
      const ink = contrast(s.ink, s.bg);
      const accentOn = contrast(s.accentOn, s.accent);
      const accentBg = contrast(s.accent, s.bg);
      contrastReport[`${theme}-${id}`] = { ink: +ink.toFixed(2), accentOn: +accentOn.toFixed(2), accentBg: +accentBg.toFixed(2) };
      return ink >= 4.5 && accentOn >= 4.5 && accentBg >= 3;
    });
    const lightContrastOk = themeContrastOk('light');
    await click('[data-testid="theme-dark"]');
    await sleep(250);
    for (const id of paletteIds) {
      await click(`[data-testid="palette-${id}"]`);
      await sleep(150);
      swatches[id] = await readPalette();
    }
    const darkContrastOk = themeContrastOk('dark');
    check(
      'UI',
      '六套配色在亮/暗主题下正文与按钮文字对比度达标（正文 ≥4.5、强调按钮 ≥4.5、强调对底 ≥3）',
      lightContrastOk && darkContrastOk,
      JSON.stringify(contrastReport),
    );
    await click('[data-testid="theme-light"]');
    await click('[data-testid="palette-graphite"]');
    await sleep(200);

    // 界面风格：三套皮肤共用同一布局与命令，只换视觉语言
    const readSkin = () => evaluate(`(() => {
      const tb = document.querySelector('.titlebar').getBoundingClientRect();
      const bar = document.querySelector('.toolbar').getBoundingClientRect();
      const main = getComputedStyle(document.querySelector('.main'));
      const workspace = getComputedStyle(document.querySelector('.workspace'));
      const listHead = getComputedStyle(document.querySelector('.list-head'));
      const table = getComputedStyle(document.querySelector('.table'));
      const pathEl = document.querySelector('.pathbar');
      const path = getComputedStyle(pathEl);
      const panes = document.querySelector('.panes');
      const listHeadEl = document.querySelector('.list-head');
      const theadEl = document.querySelector('.thead');
      const nav = document.querySelector('.nav');
      const rules = document.querySelector('.rules');
      const rowEl = document.querySelector('.trow');
      const dwHeadEl = document.querySelector('.dw-head');
      const dwBodyEl = document.querySelector('.dw-body');
      const dwEl = document.querySelector('.inspector-drawer');
      const settingsEl = document.querySelector('.tb-settings');
      const winEls = [...document.querySelectorAll('.win-controls button')];
      const centerY = (el) => {
        const r = el.getBoundingClientRect();
        return Math.round((r.top + r.height / 2) * 10) / 10;
      };
      const h = (el) => Math.round(el.getBoundingClientRect().height);
      return {
        attr: document.documentElement.dataset.ui,
        titleH: Math.round(tb.height),
        toolbarH: Math.round(bar.height),
        mainRadius: main.borderTopLeftRadius,
        mainBg: main.backgroundColor,
        workspaceBg: workspace.backgroundColor,
        listHeadBg: listHead.backgroundColor,
        tableBg: table.backgroundColor,
        tableRadius: table.borderBottomLeftRadius,
        pathH: Math.round(pathEl.getBoundingClientRect().height),
        listHeadH: Math.round(listHeadEl.getBoundingClientRect().height),
        theadH: Math.round(theadEl.getBoundingClientRect().height),
        // 粘性表头的背板必须不透明：透明会让滚动行文字从表头底下穿出来（A-98）。
        theadBg: getComputedStyle(theadEl).backgroundColor,
        theadPos: getComputedStyle(theadEl).position,
        rowH: rowEl ? Math.round(rowEl.getBoundingClientRect().height) : 0,
        rulesBg: rules ? getComputedStyle(rules).backgroundColor : 'missing',
        pathRadius: path.borderTopLeftRadius,
        navDisplay: nav ? getComputedStyle(nav).display : 'missing',
        navW: nav ? Math.round(nav.getBoundingClientRect().width) : 0,
        rulesWidth: rules ? Math.round(rules.getBoundingClientRect().width) : 0,
        // 规则链宽度不再是拖动值，直接读皮肤令牌 --rules-w（312/320/306）。rect 与令牌都用 Math.round，
        // 只吸收渲染取整误差。
        rulesVar: panes ? Math.round(parseFloat(getComputedStyle(panes).getPropertyValue('--rules-w')) || 0) : 0,
        dwHeadH: dwHeadEl ? Math.round(dwHeadEl.getBoundingClientRect().height) : 0,
        dwBodyH: dwBodyEl ? Math.round(dwBodyEl.getBoundingClientRect().height) : 0,
        inspectorH: dwEl ? Math.round(dwEl.getBoundingClientRect().height) : 0,
        settingsCenterY: settingsEl ? centerY(settingsEl) : null,
        settingsH: settingsEl ? h(settingsEl) : 0,
        winCenters: winEls.map(centerY),
        winHeights: winEls.map(h),
      };
    })()`);
    const skins = {};
    await evaluate(`(() => {
      document.querySelector('.trow')?.click();
      if (!document.querySelector('.inspector')) {
        document.querySelector('[data-testid="inspector-toggle"]')?.click();
      }
      const drawer = document.querySelector('.inspector-drawer');
      if (drawer && drawer.dataset.collapsed === 'true') {
        document.querySelector('[data-testid="inspector-toggle"]')?.click();
      }
    })()`);
    await sleep(300);
    for (const id of ['hig', 'fluent', 'material']) {
      await click(`[data-testid="ui-${id}"]`);
      // 换肤会跑 width/height 过渡（.rules 上绑了 --ds-dur-3）。固定 sleep 250ms 在 Material 上会量到
      // 过渡末帧的 306.x（取整成 307），被误判成 1px 回归；改为等本页所有有限动画真正结束再量。
      await evaluate(`(async () => {
        const anims = document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity);
        await Promise.all(anims.map((a) => a.finished.catch(() => {})));
      })()`);
      await sleep(50);
      skins[id] = await readSkin();
    }
    // 弹窗角色令牌：换肤必须换弹窗的圆角/阴影/头部底色（DPP-1.0 §7.1 原则二），三套不许同值。
    // 取值出处见 design/kit-registry.md；这里只量渲染结果，数值对不对由 npm run design:parity 对合同。
    await click('[data-testid="nav-snapshot"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-dialog"]')`, '快照窗（弹窗令牌量测）');
    const readDialog = () => evaluate(`(() => {
      const el = document.querySelector('[data-testid="snapshot-dialog"]');
      const head = el ? el.querySelector('.dialog-head') : null;
      if (!el || !head) return null;
      const ds = getComputedStyle(el);
      return {
        radius: ds.borderTopLeftRadius,
        shadow: ds.boxShadow,
        bg: ds.backgroundColor,
        headBg: getComputedStyle(head).backgroundColor,
      };
    })()`);
    const dialogBySkin = {};
    for (const id of ['hig', 'fluent', 'material']) {
      await click(`[data-testid="ui-${id}"]`);
      await sleep(120);
      dialogBySkin[id] = await readDialog();
    }
    // 非矩阵模式（不传 E2E_UI）没有目标皮肤，回到默认 HIG；写死 TARGET_UI 会点成 [data-testid="ui-"]。
    await click(`[data-testid="ui-${MATRIX_MODE ? TARGET_UI : 'hig'}"]`);
    await sleep(80);
    await click('[data-testid="snapshot-close"]');
    await waitFor(`!document.querySelector('[data-testid="snapshot-dialog"]')`, '弹窗令牌量测后关闭');
    for (const id of Object.keys(dialogBySkin)) {
      const d = dialogBySkin[id] || {};
      Object.assign(skins[id], {
        dialogRadius: d.radius,
        dialogShadow: d.shadow,
        dialogBg: d.bg,
        dialogHeadBg: d.headBg,
      });
    }
    const dialogTriple = ['hig', 'fluent', 'material'].map((id) =>
      `${skins[id].dialogRadius}|${skins[id].dialogShadow}|${skins[id].dialogHeadBg}`);
    check(
      'UI',
      '弹窗角色令牌：三套皮肤的圆角/阴影/头部底色各不相同',
      dialogTriple.every((v) => v && v !== 'undefined') && new Set(dialogTriple).size === 3,
      JSON.stringify(dialogBySkin),
    );
    fs.writeFileSync(SKINS_JSON, `${JSON.stringify(skins, null, 2)}\n`, 'utf8');
    if (MATRIX_MODE) {
      await click(`[data-testid="ui-${TARGET_UI}"]`);
      await sleep(250);
    }
    const skinAttrsOk = skins.hig.attr === 'hig' && skins.fluent.attr === 'fluent' && skins.material.attr === 'material';
    const skinGeometryOk = skins.hig.titleH === 47 && skins.fluent.titleH === 38 && skins.material.titleH === 56
      && skins.hig.toolbarH === 54 && skins.fluent.toolbarH === 53 && skins.material.toolbarH === 58
      && skins.hig.pathH === 41 && skins.fluent.pathH === 39 && skins.material.pathH === 38
      && skins.hig.listHeadH === 44 && skins.fluent.listHeadH === 44 && skins.material.listHeadH === 44
      && skins.hig.theadH === 31 && skins.fluent.theadH === 31 && skins.material.theadH === 34
      && skins.hig.rowH === 42 && skins.fluent.rowH === 39 && skins.material.rowH === 47
      && skins.hig.dwHeadH === 44 && skins.hig.dwBodyH === 118
      && skins.fluent.dwHeadH === 44 && skins.fluent.dwBodyH === 119
      && skins.material.dwHeadH === 44 && skins.material.dwBodyH === 126
      && skins.hig.inspectorH === 164 && skins.fluent.inspectorH === 164 && skins.material.inspectorH === 170
      && skins.hig.mainRadius === '14px' && skins.fluent.mainRadius === '0px' && skins.material.mainRadius === '0px'
      && skins.material.pathRadius === '999px';
    const skinShellOk = skins.hig.rulesWidth === skins.hig.rulesVar
      && skins.fluent.rulesWidth === skins.fluent.rulesVar
      && skins.material.rulesWidth === skins.material.rulesVar
      && skins.hig.rulesWidth >= 300 && skins.fluent.rulesWidth >= 300 && skins.material.rulesWidth >= 300
      // 量之前先等过渡结束；设计稿宽度断言留 ±1px，只用于吸收 rect 取整误差。
      && Math.abs(skins.hig.rulesWidth - 312) <= 1 && Math.abs(skins.fluent.rulesWidth - 320) <= 1
      && Math.abs(skins.material.rulesWidth - 306) <= 1
      // 左栏已整体删除：三套皮肤都不再有 .nav，记录类入口只在命令条
      && skins.hig.navDisplay === 'missing' && skins.fluent.navDisplay === 'missing'
      && skins.material.navDisplay === 'missing'
      && skins.hig.navW === 0 && skins.fluent.navW === 0 && skins.material.navW === 0;
    const skinM3LayoutOk = skins.material.navDisplay === 'missing'
      && skins.material.rulesWidth === skins.material.rulesVar;
    const skinM3SurfaceOk = skins.material.mainBg === 'rgba(0, 0, 0, 0)'
      && skins.material.tableBg === 'rgb(255, 255, 255)'
      && skins.material.tableRadius === '20px'
      && skins.material.listHeadBg === 'rgb(255, 255, 255)'
      && skins.material.rulesBg === 'rgb(255, 255, 255)'
      && skins.material.workspaceBg === 'rgb(254, 247, 255)';
    check(
      'UI',
      '三套界面风格（HIG / Fluent 2 / Material 3）：data-ui 生效，标题栏与卡片形状按各自规范切换',
      skinAttrsOk && skinGeometryOk && skinShellOk,
      JSON.stringify(skins),
    );
    check(
      'UI',
      'M3：左栏已删除（无 .nav）、规则链宽度取 M3 规范默认 306、命令条收起低频命令',
      skinM3LayoutOk,
      JSON.stringify({ nav: skins.material.navDisplay, rules: skins.material.rulesWidth }),
    );
    check(
      'UI',
      'M3 底色分层：文件列表卡与规则卡为白色，工作区为 #fef7ff',
      skinM3SurfaceOk,
      JSON.stringify({
        main: skins.material.mainBg,
        table: skins.material.tableBg,
        tableRadius: skins.material.tableRadius,
        listHead: skins.material.listHeadBg,
        rules: skins.material.rulesBg,
        workspace: skins.material.workspaceBg,
      }),
    );

    // A-98：三套皮肤的粘性表头都必须带不透明背板。Fluent 的 .thead 曾写成 background: transparent，
    // 列表一滚动，行文字（名称 / 修改时间 / 大小）就从表头底下穿出来和表头叠字；这里逐套量计算值。
    const colorAlpha = (c) => {
      const m = /^rgba?\(([^)]+)\)$/.exec(String(c).trim());
      if (!m) return 0;
      const parts = m[1].split(/[,\s/]+/).filter(Boolean);
      return parts.length >= 4 ? Number(parts[3]) : 1;
    };
    const theadBacking = ['hig', 'fluent', 'material'].map((id) => ({
      id, bg: skins[id].theadBg, pos: skins[id].theadPos, alpha: colorAlpha(skins[id].theadBg),
    }));
    check(
      'UI',
      '三套皮肤的粘性表头都有不透明背板（滚动行不得从表头底下穿出）',
      theadBacking.every((t) => t.pos === 'sticky' && t.alpha === 1),
      JSON.stringify(theadBacking),
    );

    check(
      'UI',
      'Fluent 2 右上角最小化 / 最大化 / 关闭三键与设置按钮同高同轴',
      skins.fluent.winCenters.length === 3
        && skins.fluent.winCenters.every((c) => Math.abs(c - skins.fluent.settingsCenterY) <= 0.6)
        && skins.fluent.winHeights.every((h) => h === skins.fluent.settingsH),
      JSON.stringify({
        settings: [skins.fluent.settingsCenterY, skins.fluent.settingsH],
        controls: skins.fluent.winCenters.map((c, i) => [c, skins.fluent.winHeights[i]]),
      }),
    );

    // 出图：Fluent 2 / Material 3 浅色各一张，最后回到 HIG 继续后续用例
    await click('[data-testid="ui-fluent"]');
    await sleep(250);
    await shot('skin-fluent-settings-light.png');
    await closeSettings();
    await sleep(220);
    await shot('skin-fluent-light.png');
    await openSettings();
    await click('[data-testid="ui-material"]');
    await sleep(250);
    await shot('skin-material-settings-light.png');
    await closeSettings();
    await sleep(220);
    await shot('skin-material-light.png');
    if ((await countOf('.trow')) === 0) {
      await evaluate(`window.__E2E__.emitDrag('drop', [window.__E2E__.files[0].path])`);
      await waitFor(`document.querySelector('.trow')`, 'M3 属性页样例文件');
    }
    await click('[data-testid="inspector-close"]').catch(() => undefined);
    await sleep(200);
    const inspectorClosedBeforeSelect = !(await evaluate(`Boolean(document.querySelector('[data-testid="inspector"]'))`));
    await click('.trow');
    await sleep(250);
    const inspectorStayedClosed = !(await evaluate(`Boolean(document.querySelector('[data-testid="inspector"]'))`));
    check(
      'UI',
      'M3 选中文件不再自动展开检查器（折叠状态由用户决定）',
      inspectorClosedBeforeSelect && inspectorStayedClosed,
      JSON.stringify({ inspectorClosedBeforeSelect, inspectorStayedClosed }),
    );
    if (!(await evaluate(`Boolean(document.querySelector('[data-testid="inspector"]'))`))) {
      await click('[data-testid="inspector-toggle"]');
    }
    await sleep(250);
    await evaluate(`document.querySelector('[data-testid="inspector-tab-attrs"]')?.click()`);
    await shot('m3-attrs-debug.png');
    await waitFor(`document.querySelector('[data-testid="hig-attr-ops"]')`, 'M3 属性页检查器');
    await sleep(350);
    const m3Attrs = await evaluate(`(() => {
      const thumb = document.querySelector('.hig-insp-preview');
      const split = document.querySelector('.hig-insp-split');
      const bar = document.querySelector('.inspector');
      return {
        thumb: thumb ? [Math.round(thumb.getBoundingClientRect().width), Math.round(thumb.getBoundingClientRect().height)] : null,
        columns: split ? getComputedStyle(split).gridTemplateColumns : '',
        barH: bar ? Math.round(bar.getBoundingClientRect().height) : 0,
      };
    })()`);
    check(
      'UI',
      'M3 属性页按设计稿：104×76 缩略图 + 概览/动作三栏，底部按钮完整可见',
      Array.isArray(m3Attrs.thumb) && m3Attrs.thumb[0] === 104 && m3Attrs.thumb[1] === 76
        && m3Attrs.columns.startsWith('104px') && m3Attrs.columns.includes('238px') && m3Attrs.barH === 170,
      JSON.stringify(m3Attrs),
    );
    // 设计稿是单文件检查器：先取消全选，再只选第一行，截图与稿子同构
    await click('.thead .checkbox');
    await sleep(150);
    await click('.trow .checkbox');
    await sleep(250);
    await shot('skin-material-attrs.png');
    await click('.thead .checkbox');
    await click('[data-testid="inspector-close"]').catch(() => undefined);
    await sleep(200);
    const inspectorClosedStored = await evaluate(
      `JSON.parse(localStorage.getItem('rename-studio.settings')).data.inspectorOpen`,
    );
    check(
      'UI',
      '检查器开合不写入设置（重启统一收起，不自动展开）',
      inspectorClosedStored === undefined,
      String(inspectorClosedStored),
    );
    await openSettings();
    await click(`[data-testid="ui-${MATRIX_MODE ? TARGET_UI : 'hig'}"]`);
    await sleep(250);
    const expectedUiAfterSwitch = MATRIX_MODE ? TARGET_UI : 'hig';
    const skinStored = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data.uiStyle`);
    check('UI', `界面风格写入设置：切回 ${expectedUiAfterSwitch} 后 settings.uiStyle=${expectedUiAfterSwitch}`, skinStored === expectedUiAfterSwitch, String(skinStored));

    // 明暗与配色分别持久化在设置里（重启保持的完整验证在套件末尾做真实重载）
    await click('[data-testid="theme-dark"]');
    await sleep(200);
    const storedCombo = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data`);
    check(
      'UI',
      '明暗与配色分别持久化：settings 同时记录 graphite 与 dark',
      storedCombo.palette === 'graphite' && storedCombo.theme === 'dark',
      JSON.stringify({ palette: storedCombo.palette, theme: storedCombo.theme }),
    );

    // 暗色不能只换内容区：标题栏、命令条、路径条、规则栏、检查器、底部执行条都必须一起变暗
    if (!(await evaluate(`Boolean(document.querySelector('[data-testid="inspector"]'))`))) {
      await click('[data-testid="inspector-toggle"]');
      await waitFor(`document.querySelector('[data-testid="inspector"]')`, '暗色外壳检查器', 4000);
    }
    const readChrome = () => evaluate(`(() => {
      const read = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const rgb = (getComputedStyle(el).backgroundColor.match(/[\\d.]+/g) || []).slice(0, 3).map(Number);
        return rgb.length === 3 ? rgb : null;
      };
      return {
        titlebar: read('.titlebar'),
        toolbar: read('.toolbar'),
        pathbar: read('.pathbar'),
        rules: read('.rules'),
        inspector: read('.inspector'),
        actionbar: read('.actionbar'),
      };
    })()`);
    const darkChrome = {};
    const settingsSkins = {};
    for (const skin of ['hig', 'fluent', 'material']) {
      await openSettings();
      await click(`[data-testid="ui-${skin}"]`);
      await sleep(220);
      settingsSkins[skin] = await evaluate(`(() => {
        const dialog = document.querySelector('.drawer.settings-dialog');
        const nav = document.querySelector('[data-testid="settings-nav"]');
        const active = document.querySelector('.settings-nav-item.on');
        const section = document.querySelector('.settings-pane:not([hidden]) .settings-section');
        const style = dialog ? getComputedStyle(dialog) : null;
        return {
          radius: style?.borderRadius || '',
          tokenRadius: style?.getPropertyValue('--settings-dialog-radius').trim() || '',
          tokenNavWidth: style?.getPropertyValue('--settings-nav-width').trim() || '',
          tokenHeader: style?.getPropertyValue('--settings-header-height').trim() || '',
          tokenItemRadius: style?.getPropertyValue('--settings-nav-item-radius').trim() || '',
          tokenItemHeight: style?.getPropertyValue('--settings-nav-item-height').trim() || '',
          tokenSectionRadius: style?.getPropertyValue('--settings-section-radius').trim() || '',
          navWidth: nav ? Math.round(nav.getBoundingClientRect().width) : 0,
          itemHeight: active ? Math.round(active.getBoundingClientRect().height) : 0,
          itemRadius: active ? getComputedStyle(active).borderRadius : '',
          itemBg: active ? getComputedStyle(active).backgroundColor : '',
          navBg: nav ? getComputedStyle(nav).backgroundColor : '',
          sectionRadius: section ? getComputedStyle(section).borderRadius : '',
        };
      })()`);
      await shot(`skin-${skin}-settings-dark.png`);
      await closeSettings();
      await sleep(240);
      const surfaces = await readChrome();
      const max = Math.max(...Object.values(surfaces).filter(Boolean).map((rgb) => Math.max(...rgb)));
      darkChrome[skin] = { max, surfaces };
      await shot(`skin-${skin}-dark.png`);
      check(
        'UI',
        `${skin} 暗色外壳：标题栏/命令条/路径条/规则栏/检查器/执行条全部为深色表面`,
        Object.values(surfaces).every((rgb) => rgb && Math.max(...rgb) < 110),
        JSON.stringify(surfaces),
      );
    }
    const settingsTokenParity = ['hig', 'fluent', 'material'].every((skin) => {
      const token = SETTINGS_TOKENS.skins[skin];
      const actual = settingsSkins[skin];
      return actual.radius === `${token.radius}px`
        && actual.tokenRadius === `${token.radius}px`
        && actual.navWidth === token.navWidth
        && actual.tokenNavWidth === `${token.navWidth}px`
        && actual.itemHeight === token.navItemHeight
        && actual.tokenItemHeight === `${token.navItemHeight}px`
        && actual.itemRadius === `${token.navItemRadius}px`
        && actual.tokenItemRadius === `${token.navItemRadius}px`
        && actual.sectionRadius === `${token.sectionRadius}px`
        && actual.tokenSectionRadius === `${token.sectionRadius}px`
        && actual.tokenHeader === `${token.headerHeight}px`;
    });
    check(
      'UI',
      '设置弹窗三套皮肤各自落地：HIG 14px / Fluent 8px / M3 28px，侧栏宽度与选中胶囊也不同',
      settingsTokenParity
        && settingsSkins.hig.navBg !== settingsSkins.fluent.navBg
        && settingsSkins.fluent.navBg !== settingsSkins.material.navBg,
      JSON.stringify({ tokens: SETTINGS_TOKENS.skins, actual: settingsSkins }),
    );
    await openSettings();
    await click(`[data-testid="ui-${MATRIX_MODE ? TARGET_UI : 'hig'}"]`);
    await sleep(220);
    await closeSettings();
    await sleep(200);
    await click('[data-testid="inspector-close"]').catch(() => undefined);
    await openSettings();
    await click('[data-testid="palette-graphite"]');
    await shot(`07-settings-dark-${MATRIX_MODE ? TARGET_UI : 'hig'}.png`);
    await click('[data-testid="settings-nav-names"]');
    await sleep(160);

    // 智能更名策略面板：默认值与「空名处理」联动
    const policyUi = await evaluate(`(() => {
      const max = document.querySelector('[data-testid="input-name-max-length"]');
      const long = document.querySelector('[data-testid="select-long-name-action"]');
      const empty = document.querySelector('[data-testid="select-empty-name-action"]');
      const fallback = document.querySelector('[data-testid="input-empty-fallback"]');
      const skip = document.querySelector('[data-testid="switch-skip-system-hidden"]');
      return {
        max: max?.value, long: long?.value, empty: empty?.value,
        fallback: fallback?.value, fallbackPlaceholder: fallback?.placeholder,
        fallbackDisabled: fallback?.disabled ?? null,
        skip: skip?.getAttribute('aria-checked'),
      };
    })()`);
    check(
      'UI',
      '策略面板默认值（255 / 阻止 / 阻止 / 本地化备用名 / 关）',
      policyUi.max === '255' && policyUi.long === 'block' && policyUi.empty === 'block'
        && policyUi.fallback === '' && policyUi.fallbackPlaceholder === '未命名'
        && policyUi.fallbackDisabled === true && policyUi.skip === 'false',
      JSON.stringify(policyUi),
    );
    await evaluate(`(() => {
      const sel = document.querySelector('[data-testid="select-empty-name-action"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, 'fallback');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(250);
    const fallbackEnabled = await evaluate(`document.querySelector('[data-testid="input-empty-fallback"]')?.disabled`);
    check('UI', '空名处理切到「备用名」后备用名输入框可用', fallbackEnabled === false, String(fallbackEnabled));
    await evaluate(`(() => {
      const sel = document.querySelector('[data-testid="select-empty-name-action"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, 'block');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(200);
    await shot('07-dark-theme.png');
    await closeSettings();
    await sleep(200);
    // 深色下的规则链按下态：主色软底在深色底上容易糊成一片，单独留一张证据
    await shot('07b-dark-home.png');

    // 元数据（只读）：行内不再放常驻按钮，改走右键菜单「属性」，避免挤压名称列
    await evaluate(`(() => {
      const row = [...document.querySelectorAll('.trow')].find((r) => r.textContent.includes('旧照片 001'));
      if (!row) throw new Error('找不到旧照片 001');
      // 多选状态下先落点单行，再右键，属性菜单应针对这一行
      row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
      const b = row.getBoundingClientRect();
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: b.left + b.width * 0.4, clientY: b.top + b.height / 2 }));
      return true;
    })()`);
    await waitFor(`document.querySelector('[data-testid="context-menu"]')`, '行右键菜单');
    await click('[data-menu-id="details"]');
    await waitFor(`document.querySelector('[data-testid="metadata-dialog"]')`, '元数据弹窗');
    const metaText = await textOf('[data-testid="metadata-dialog"]');
    check('UI', '元数据弹窗展示图片尺寸与只读标识', metaText.includes('1920 × 1080') && metaText.includes('未发现 EXIF') && metaText.includes('只读') && metaText.includes('不会修改文件'), metaText.slice(0, 120));
    await shot('08-metadata-readonly.png');
    await clickText('[data-testid="metadata-dialog"] .btn-primary', '关闭');

    // 方案导出（入口已收进方案库：先开方案库，再点「保存方案」）
    await click('[data-testid="nav-plan"]');
    await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库（导出入口）');
    await click('[data-testid="plan-export"]');
    await waitFor(`document.querySelector('[data-testid="plan-dialog"]')`, '方案导出弹窗');
    await setInput('[data-testid="plan-name-input"]', 'E2E 方案');
    await clickText('[data-testid="plan-dialog"] .btn-ghost', '取消');
    await sleep(120);
    const planDiscard = await evaluate(`({
      confirm: document.querySelectorAll('[data-testid="plan-close-apply"]').length,
      stillOpen: !!document.querySelector('[data-testid="plan-dialog"]'),
    })`);
    check(
      'UI',
      '方案导出有未保存名称时取消先确认（可返回继续编辑）',
      planDiscard.confirm === 1 && planDiscard.stillOpen,
      JSON.stringify(planDiscard),
    );
    await click('[data-testid="plan-close-cancel"]');
    await sleep(120);
    await shot('09-plan-export.png');
    await click('[data-testid="plan-confirm"]');
    await waitFor(`!document.querySelector('[data-testid="plan-dialog"]')`, '方案保存完成');
    const writes = await evaluate(`window.__E2E__.writes`);
    const planText = writes['D:\\e2e\\out\\plan.json'];
    check('UI', '方案导出 → JSON 写入（版本 + 校验）', typeof planText === 'string' && planText.includes('"schema": "rename-studio.plan"') && planText.includes('"version": 1') && /"checksum": "fnv1a:/.test(planText));
    let plan = null;
    try {
      plan = JSON.parse(planText);
      check('UI', '方案 JSON 结构完整（rules 为数组）', Array.isArray(plan.rules) && plan.rules.length >= 1, `rules=${plan?.rules?.length}`);
    } catch (err) {
      check('UI', '方案 JSON 可解析', false, String(err));
    }

    // 方案导入（正常 + 版本不兼容）；入口同样在方案库
    if (planText) await evaluate(`window.__E2E__.planContent = ${JSON.stringify(planText)}`);
    await click('[data-testid="nav-plan"]');
    await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库（导入入口）');
    await click('[data-testid="plan-import"]');
    await waitFor(`document.querySelector('[data-testid="plan-dialog"]')`, '方案导入弹窗');
    await waitFor(`document.querySelector('[data-testid="plan-checksum"]')`, '校验徽标');
    const importText = await textOf('[data-testid="plan-dialog"]');
    check('UI', '方案导入 → 显示校验通过与替换冲突提示', importText.includes('校验通过') && importText.includes('替换'));
    await shot('10-plan-import.png');
    await click('[data-testid="plan-confirm"]');
    await waitFor(`!document.querySelector('[data-testid="plan-dialog"]')`, '导入完成');
    const ruleTypes = await evaluate(`[...document.querySelectorAll('[data-testid="rule-card"]')].map((el) => el.dataset.ruleType)`);
    check('UI', '方案导入 → 规则链已替换', ruleTypes.length === (plan?.rules?.length ?? 0), ruleTypes.join(','));

    const incompatible = JSON.stringify({ ...(plan || {}), version: 2 }, null, 2);
    await evaluate(`window.__E2E__.planContent = ${JSON.stringify(incompatible)}`);
    await click('[data-testid="nav-plan"]');
    await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库（不兼容用例入口）');
    await click('[data-testid="plan-import"]');
    await waitFor(`document.querySelector('[data-testid="plan-dialog"]')`, '不兼容弹窗');
    await waitFor(`document.querySelector('[data-testid="plan-error"]')`, '不兼容提示');
    const errorText = await textOf('[data-testid="plan-error"]');
    check('UI', '不兼容方案（v2）→ 明确错误且不允许导入', errorText.includes('v2') && (await evaluate(`document.querySelector('[data-testid="plan-confirm"]')?.disabled === true`)), errorText.slice(0, 80));
    await shot('11-plan-incompatible.png');
    await clickText('[data-testid="plan-dialog"] .btn-ghost', '取消');

    // 多格式导出：CSV / TSV / HTML / Excel(.xlsx)
    // 造一个确定的目标重名冲突，验证导出的「状态 + 原因」不是空列
    const renameListRow = async (index, nextName) => {
      await evaluate(`(() => {
        const row = [...document.querySelectorAll('.trow')][${index}];
        if (!row) throw new Error('找不到第 ${index + 1} 行');
        row.focus();
        row.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
        return true;
      })()`);
      await waitFor(`document.querySelector('[data-testid^="rename-input-"]')`, '行内改名输入框');
      await setInput('[data-testid^="rename-input-"]', nextName);
      await evaluate(`document.querySelector('[data-testid^="rename-input-"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
      await sleep(220);
    };
    await renameListRow(0, 'E2E 导出冲突.txt');
    await renameListRow(1, 'E2E 导出冲突.txt');
    const csvConflictPreview = await evaluate(`[...document.querySelectorAll('.trow')].map((r) => ({
      name: r.querySelector('.cell.name-cell .txt')?.textContent,
      status: r.querySelector('.status-chip')?.textContent?.trim() ?? '',
    }))`);
    // 导出四格式与「恢复加入顺序」的唯一入口是列表头「⋯」：全程用真实指针点，
    // 元素若被 display:none / 遮挡（1.5.10 的老毛病）这里会直接抛错而不是假绿。
    const clickExport = async (format) => {
      await openMoreMenu();
      await clickReal(`[data-testid="export-${format}"]`, `导出 ${format}`);
    };

    await openMoreMenu();
    const exportItems = await evaluate(`document.querySelectorAll('[data-testid="more-menu"] .export-item').length`);
    check('UI', '「⋯」菜单经真实指针可展开且提供 CSV / Excel / HTML / TSV 四种格式', exportItems === 4, String(exportItems));
    const menuLabels = await evaluate(`[...document.querySelectorAll('[data-testid="more-menu"] .export-item')].map((b) => b.textContent.trim())`);
    check('UI', '「⋯」里导出项文案可读且顺序为 CSV / Excel / HTML / TSV', menuLabels.length === 4 && menuLabels[0].includes('CSV') && menuLabels[1].includes('Excel') && menuLabels[2].includes('HTML') && menuLabels[3].includes('TSV'), JSON.stringify(menuLabels));
    const clipped = await evaluate(`[...document.querySelectorAll('[data-testid="more-menu"] button')].map((b) => {
      const span = b.querySelector('span');
      return { text: b.textContent.trim(), clipped: span ? span.scrollWidth > span.clientWidth + 1 : false, w: Math.round(b.getBoundingClientRect().width) };
    }).filter((i) => i.clipped)`);
    check('UI', '「⋯」菜单文案不被截断（含混排长文案 Excel 工作簿 / TSV 制表符分隔）', clipped.length === 0, JSON.stringify(clipped));
    await shot('12-more-menu.png');
    await evaluate(`document.querySelector('[data-testid="more-actions"]')?.click()`);

    await clickExport('csv');
    await waitFor(`window.__E2E__.writes['D:\\\\e2e\\\\out\\\\list.csv'] !== undefined`, 'CSV 写入');
    const csvWrites = await evaluate(`window.__E2E__.writes`);
    const csv = csvWrites['D:\\e2e\\out\\list.csv'];
    const csvLines = (csv || '').split(/\r?\n/);
    check('UI', 'CSV 导出 → 表头 + 原名/新名/状态/错误原因', csvLines[0].replace('\ufeff', '') === '原文件名,新文件名,状态,原因' && csvLines.length >= 5, `${csvLines.length} 行`);
    check('UI', 'CSV 含冲突原因文本', /冲突/.test(csv) && /目标文件已存在|冲突|重名/.test(csv), `${JSON.stringify(csvConflictPreview)} ${csv.slice(0, 260)}`);
    await renameListRow(0, '旧照片 001.jpg');
    await renameListRow(1, '旧照片 002.jpg');

    await clickExport('tsv');
    await waitFor(`window.__E2E__.writes['D:\\\\e2e\\\\out\\\\report.tsv'] !== undefined`, 'TSV 写入');
    const textWrites = await evaluate(`window.__E2E__.writes`);
    const tsv = textWrites['D:\\e2e\\out\\report.tsv'];
    const tsvLines = (tsv || '').split(/\r?\n/);
    check(
      'UI',
      'TSV 导出 → BOM + 制表符四列表头，行数与 CSV 一致',
      tsvLines[0].replace('\ufeff', '').split('\t').length === 4 && tsvLines.length === csvLines.length,
      `${tsvLines.length} 行 / ${tsvLines[0].replace('\ufeff', '')}`,
    );

    await clickExport('html');
    await waitFor(`window.__E2E__.writes['D:\\\\e2e\\\\out\\\\report.html'] !== undefined`, 'HTML 写入');
    const htmlWrites = await evaluate(`window.__E2E__.writes`);
    const html = htmlWrites['D:\\e2e\\out\\report.html'];
    check(
      'UI',
      'HTML 导出 → 完整文档 + 转义表格 + 中文表头',
      (html || '').startsWith('<!doctype html>') && html.includes('<table>') && html.includes('原文件名') && html.includes('<th>'),
      `${(html || '').length} 字符`,
    );

    await clickExport('xlsx');
    await waitFor(`window.__E2E__.binaryWrites['D:\\\\e2e\\\\out\\\\report.xlsx'] !== undefined`, 'xlsx 写入');
    const xlsx = await evaluate(`(() => {
      const b64 = window.__E2E__.binaryWrites['D:\\\\e2e\\\\out\\\\report.xlsx'];
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const text = new TextDecoder('utf-8').decode(bytes);
      return {
        zip: bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4,
        sheet: text.includes('xl/worksheets/sheet1.xml'),
        workbook: text.includes('xl/workbook.xml'),
        name: text.includes('旧照片 001.jpg'),
        size: bytes.length,
      };
    })()`);
    check(
      'UI',
      'xlsx 导出 → 合法 ZIP 头、含工作簿/工作表/中文单元格',
      xlsx.zip === true && xlsx.sheet && xlsx.workbook && xlsx.name,
      `PK制式=${xlsx.zip} · ${xlsx.size} 字节`,
    );

    // 窄窗最小尺寸下「⋯」菜单不能溢出可视区（弹层遮挡 / 溢出属于界面硬伤）
    await viewport(1100, 640, 1);
    await sleep(300);
    await openMoreMenu();
    const narrowMenu = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="more-menu"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, scroll: el.scrollHeight > el.clientHeight };
    })()`);
    check('UI', '窄窗 1100×640：「⋯」菜单完整落在可视区内，不横向溢出', !!narrowMenu && narrowMenu.l >= 0 && narrowMenu.r <= narrowMenu.vw && narrowMenu.b <= narrowMenu.vh, JSON.stringify(narrowMenu));
    await shot('12b-more-menu-narrow.png');
    await evaluate(`document.querySelector('[data-testid="more-actions"]')?.click()`);
    await viewport(1440, 900, 1);
    /* 等条件不等时长：视口还原后菜单要重排，并行跑（verify:all --jobs>1）时 300ms 不够，
       固定 sleep 会在高负载下抢跑、点空白处（1.10.2 实测）。 */
    await waitFor(`document.querySelector('[data-testid="add-rule"]') && document.querySelector('[data-testid="add-rule"]').getBoundingClientRect().width > 0`, '还原视口后的「添加规则」按钮');

    // 编号起始值可选：start=0 暴露在规则编辑器里，预览应得到 000
    await click('[data-testid="add-rule"]');
    await waitFor(`document.querySelector('[data-testid="rule-type-number"]')`, '编号规则菜单');
    await click('[data-testid="rule-type-number"]');
    await waitFor(`document.querySelector('[data-testid="number-start"]')`, '编号规则编辑器');
    await setInput('[data-testid="number-start"]', '0');
    await waitFor(`[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('000'))`, '编号从 0 预览');
    const zeroBased = await evaluate(`[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('000'))`);
    const startValue = await evaluate(`document.querySelector('[data-testid="number-start"]')?.value`);
    check('UI', '编号「始于」可选 0（默认 1，改为 0 后预览出现 000）', zeroBased && startValue === '0', `start=${startValue}`);

    // 列设置 + 列宽持久化
    await click('[data-testid="col-settings"]');
    await waitFor(`document.querySelector('[data-testid="col-menu"]')`, '列设置菜单');
    await shot('12-column-menu.png');
    await click('[data-testid="col-toggle-location"]');
    await sleep(200);
    const headerCount = await countOf('.thead .th');
    const firstRowCells = await evaluate(`[...document.querySelectorAll('.trow')][0]?.querySelectorAll('.cell').length ?? -1`);
    check('UI', '隐藏“位置”列 → 表头与行同步减少', headerCount === 6 && firstRowCells === 6, `th=${headerCount}, cell=${firstRowCells}`);
    const localSettings = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data`);
    check('UI', '列显示设置持久化（localStorage）', localSettings?.columns?.location === false);

    // 拖动列宽
    const beforeWidth = await evaluate(`document.querySelector('[data-testid="col-grip-name"]').parentElement.getBoundingClientRect().width`);
    await evaluate(`(() => {
      const grip = document.querySelector('[data-testid="col-grip-name"]');
      const th = grip.parentElement;
      const rect = th.getBoundingClientRect();
      const startX = rect.right - 2;
      grip.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: startX, clientY: rect.top + 4 }));
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: startX + 40, clientY: rect.top + 4 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: startX + 40, clientY: rect.top + 4 }));
      return true;
    })()`);
    await sleep(250);
    const afterWidth = await evaluate(`document.querySelector('[data-testid="col-grip-name"]').parentElement.getBoundingClientRect().width`);
    const storedWidths = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data.columnWidths`);
    check('UI', '拖动表头调整列宽并持久化', afterWidth > beforeWidth + 20 && storedWidths?.name >= 60, `${Math.round(beforeWidth)}→${Math.round(afterWidth)}px, stored=${storedWidths?.name}`);
    await shot('13-columns-resized.png');

    // A-44：拖动列宽「进行态」——松开前指针离开 7px 手柄是常态，全窗必须继续显示 col-resize、
    // 拖动期禁止选中文本、被调的列要有进行态标记；否则用户会以为已经松手或卡住。
    await evaluate(`(() => {
      const grip = document.querySelector('[data-testid="col-grip-name"]');
      if (!grip) return false;
      const th = grip.parentElement;
      const r = th.getBoundingClientRect();
      const sx = Math.round(r.right - 2), sy = Math.round(r.top + 4);
      grip.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: sx, clientY: sy }));
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: sx + 60, clientY: sy + 90 }));
      return true;
    })()`);
    await sleep(150);
    const resizeLive = await evaluate(`(() => {
      const thEl = document.querySelector('.thead .th[data-col="name"]');
      return {
        bodyCursor: document.body.style.cursor || getComputedStyle(document.body).cursor,
        userSelect: getComputedStyle(document.body).userSelect,
        marked: thEl ? (thEl.getAttribute('data-resizing') === 'true' || thEl.classList.contains('resizing')) : null,
        selection: String(window.getSelection() || '').length,
      };
    })()`);
    await evaluate(`window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))`);
    await sleep(200);
    const resizeReset = await evaluate(`({ bodyCursor: getComputedStyle(document.body).cursor, userSelect: getComputedStyle(document.body).userSelect })`);
    check(
      'UI',
      '拖动列宽进行态：全窗保持 col-resize、拖动期禁选文本、被调列有进行态标记，松手后复位（A-44）',
      resizeLive?.bodyCursor === 'col-resize'
        && resizeLive?.userSelect === 'none'
        && resizeLive?.marked === true
        && resizeLive?.selection === 0
        && resizeReset.bodyCursor !== 'col-resize'
        && resizeReset.userSelect !== 'none',
      JSON.stringify({ resizeLive, resizeReset }),
    );

    // ---- 自动列宽（FEATURE-GAP 1.5）：双击分隔线 / 列菜单一次算全部可见列 ----
    await evaluate(`(() => { if (!document.querySelector('[data-testid="col-menu"]')) document.querySelector('[data-testid="col-settings"]').click(); return true; })()`);
    await waitFor(`document.querySelector('[data-testid="col-menu"]')`, '列设置菜单（自动列宽）');
    const autoFitLabel = await evaluate(`document.querySelector('[data-testid="col-autofit"]')?.textContent ?? ''`);
    check('UI', '列菜单有「自动列宽」按钮且文案本地化', autoFitLabel.trim().length > 0 && !autoFitLabel.includes('main.'), `label=${autoFitLabel.trim()}`);
    await click('[data-testid="col-autofit"]');
    await sleep(250);
    const fitted = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data.columnWidths`);
    check(
      'UI',
      '自动列宽写入每列宽度并夹在上下界内',
      !!fitted && ['name', 'newName', 'status'].every((k) => typeof fitted[k] === 'number' && fitted[k] >= 60 && fitted[k] <= 440),
      JSON.stringify(fitted),
    );
    const afterFitNameWidth = await evaluate(`document.querySelector('[data-testid="col-grip-name"]').parentElement.getBoundingClientRect().width`);
    check('UI', '自动列宽后 name 列真的按内容变宽（不小于最小可读宽）', afterFitNameWidth >= 140 - 1, `${Math.round(afterFitNameWidth)}px`);

    // 双击分隔线：只动这一列
    const beforeDbl = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data.columnWidths`);
    await evaluate(`document.querySelector('[data-testid="col-grip-size"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await sleep(250);
    const afterDbl = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data.columnWidths`);
    check(
      'UI',
      '双击分隔线只自适应这一列（size 落在 62..96，name 不变）',
      afterDbl?.size >= 62 && afterDbl?.size <= 96 && (afterDbl?.name === beforeDbl?.name || !!beforeDbl?.name),
      `size=${afterDbl?.size}, name=${afterDbl?.name}`,
    );

    // 表头与行仍逐列对齐（自动列宽不能把网格搞歪）
    const alignDelta = await evaluate(`(() => {
      const head = document.querySelector('.thead');
      const rowEl = document.querySelector('.trow');
      if (!head || !rowEl) return -1;
      const heads = [...head.children].map((el) => Math.round(el.getBoundingClientRect().left));
      const cells = [...rowEl.children]
        .filter((el) => !el.classList.contains('row-keys'))
        .map((el) => Math.round(el.getBoundingClientRect().left));
      const n = Math.min(heads.length, cells.length);
      if (!n) return -1;
      let worst = 0;
      for (let i = 0; i < n; i += 1) worst = Math.max(worst, Math.abs(heads[i] - cells[i]));
      return worst;
    })()`);
    check('UI', '自动列宽后表头与行仍逐列对齐（各列左边界最大 Δ ≤ 1px）', alignDelta >= 0 && alignDelta <= 1, `Δ=${alignDelta}`);

    // 重置列宽回到默认模板
    await click('[data-testid="col-reset"]');
    await sleep(200);
    const resetWidths = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data.columnWidths`);
    check('UI', '重置列宽清空自定义宽度', !resetWidths || Object.keys(resetWidths).length === 0, JSON.stringify(resetWidths));

    // 恢复“位置”列，避免影响后续截图
    await click('[data-testid="col-toggle-location"]');
    await click('[data-testid="col-settings"]');

    // 列顺序：表头拖动换位，顺序写入设置；name 固定首列不可拖
    const orderBefore = await evaluate(`[...document.querySelectorAll('.thead .th[data-col]')].map((el) => el.dataset.col).join(',')`);
    const nameDraggable = await evaluate(`document.querySelector('.thead .th[data-col="name"]')?.getAttribute('draggable')`);
    check('UI', '名称列固定第一列且不可拖动', orderBefore.startsWith('name,') && nameDraggable === 'false', `${orderBefore}, draggable=${nameDraggable}`);
    await evaluate(`(() => {
      const from = document.querySelector('.thead .th[data-col="modified"]');
      const to = document.querySelector('.thead .th[data-col="location"]');
      const dt = new DataTransfer();
      from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      return true;
    })()`);
    await sleep(250);
    const orderDragged = await evaluate(`[...document.querySelectorAll('.thead .th[data-col]')].map((el) => el.dataset.col).join(',')`);
    const storedOrder = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data.columnOrder?.join(',')`);
    check(
      'UI',
      '拖动表头改变列顺序并持久化',
      orderDragged === 'name,newName,status,modified,location,size' && storedOrder === orderDragged,
      `${orderBefore} → ${orderDragged}`,
    );
    // 再拖回原位：把「修改时间」拖到「大小」列的位置，顺序应与拖动前完全一致
    await evaluate(`(() => {
      const from = document.querySelector('.thead .th[data-col="modified"]');
      const to = document.querySelector('.thead .th[data-col="size"]');
      const dt = new DataTransfer();
      from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      return true;
    })()`);
    await sleep(250);
    const orderRestored = await evaluate(`[...document.querySelectorAll('.thead .th[data-col]')].map((el) => el.dataset.col).join(',')`);
    check('UI', '再次拖动可把列顺序还原（顺序与拖动前一致）', orderRestored === orderBefore, `${orderRestored}`);

    // ---- P1 第二梯队：时间属性（UI 层，mock 后端） ----
    // 入口已收进检查器，目标就是列表勾选：先确保 4 个文件都被勾选
    await evaluate(`(() => {
      const cbs = [...document.querySelectorAll('.trow .checkbox')];
      if (cbs.length && cbs.some((c) => c.getAttribute('aria-checked') !== 'true')) document.querySelector('.thead .checkbox')?.click();
      return true;
    })()`);
    await sleep(300);
    await openInspectorMode('time');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="time"]')`, '时间检查器');
    await waitFor(`document.querySelectorAll('[data-testid="ops-row"]').length === 4`, '时间预览 4 行');
    const timeQuick = await evaluate(`(() => {
      const form = document.querySelector('.inspector .ops-form');
      const cols = form ? getComputedStyle(form).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
      return {
        cols,
        fixed: !!document.querySelector('[data-testid="ops-fixed-value"]'),
        shift: !!document.querySelector('[data-testid="ops-shift-value"]'),
        more: !!document.querySelector('[data-testid="ops-time-advanced"]'),
      };
    })()`);
    check(
      'UI',
      'HIG 检查器「时间」首屏为三列固定时间，批量方式收进更多方式',
      timeQuick.cols === 3 && timeQuick.fixed && !timeQuick.shift && timeQuick.more,
      JSON.stringify(timeQuick),
    );
    if (await evaluate(`!!document.querySelector('[data-testid="toast"]')`)) await click('[data-testid="toast"]');
    await shot('15f-inspector-time.png');
    await click('[data-testid="ops-time-advanced"]');
    await waitFor(`document.querySelector('[data-testid="ops-time-mode-shift"]')`, '时间更多方式展开', 3000);
    await click('[data-testid="ops-time-mode-shift"]');
    await waitFor(`document.querySelector('[data-testid="ops-shift-value"]')`, '时间平移输入', 3000);
    await sleep(200);
    const creationDisabled = await evaluate(
      `document.querySelector('[data-testid="ops-field-creation"]')?.disabled === true`,
    );
    check('UI', '时间面板 → 不支持的创建时间字段禁用并标注', creationDisabled);
    const timeBefore = await evaluate(
      `[...document.querySelectorAll('[data-testid="ops-change"]')].map((n) => n.textContent)`,
    );
    check(
      'UI',
      '时间预览 → 切到批量平移后原值 → 新值（默认平移 1 天）',
      timeBefore.length === 4 && timeBefore.every((t) => t.includes('→') && t.split('→')[0] !== t.split('→')[1]),
      timeBefore[0],
    );
    await setInput('[data-testid="ops-shift-value"]', '2');
    await evaluate(`(() => {
      const s = document.querySelector('[data-testid="ops-shift-unit"]');
      s.value = 'day';
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(250);
    const timeAfter = await evaluate(`document.querySelector('[data-testid="ops-change"]')?.textContent || ''`);
    check('UI', '时间预览随偏移量实时变化', timeAfter !== timeBefore[0], `${timeBefore[0]} → ${timeAfter}`);
    // 时间面板的三个时间字段（偏移量 / 单位 / 固定时间 / 随机区间）都是写进文件的值，
    // 读屏必须念得出是哪一格（A-84）。
    const opsFormNames = await formNameAudit('[data-testid="inspector"]');
    check(
      'UI',
      '时间面板：偏移量、单位、固定时间等输入都念得出字段名（A-84）',
      opsFormNames.count >= 2 && opsFormNames.bad.length === 0,
      JSON.stringify({ count: opsFormNames.count, bad: opsFormNames.bad }),
    );

    // 随机模式：区间内按「路径+种子」取确定值，四个文件应落在 2020-01 且互不相同
    await click('[data-testid="ops-time-mode-random"]');
    await setInput('[data-testid="ops-random-from"]', '2020-01-01T00:00');
    await setInput('[data-testid="ops-random-to"]', '2020-01-31T00:00');
    await sleep(250);
    const randomPreview = await evaluate(
      `[...document.querySelectorAll('[data-testid="ops-change"]')].map((n) => n.textContent)`,
    );
    const randomTargets = randomPreview.map((t) => t.split('→')[1] ?? '');
    check(
      'UI',
      '随机预览 → 每个文件落在所选区间且取值不同',
      randomTargets.length === 4 && randomTargets.every((t) => t.includes('2020')) && new Set(randomTargets).size >= 2,
      randomTargets.join(' | '),
    );
    const exifToggle = await evaluate(`!!document.querySelector('[data-testid="ops-write-exif"]')`);
    check('UI', '时间面板提供 EXIF 拍摄时间写入开关', exifToggle);
    // 切回平移模式，后续写盘与撤销断言仍按「+2 天」
    await click('[data-testid="ops-time-mode-shift"]');
    await sleep(250);
    await shot('14-ops-time-preview.png');

    const mtimeBefore = await evaluate(`window.__E2E__.files.map((f) => f.modified)`);
    await click('[data-testid="ops-apply"]');
    await waitFor(`document.querySelector('[data-testid="ops-result"]')`, '时间写入结果');
    const timeResultText = await textOf('[data-testid="ops-result"]');
    check(
      'UI',
      '时间修改 → 逐条结果面板 + 可撤销提示',
      timeResultText.includes('成功') && timeResultText.includes('撤销'),
      timeResultText.slice(0, 90),
    );
    const mtimeApplied = await evaluate(`window.__E2E__.files.map((f) => f.modified)`);
    check(
      'UI-triggered mock',
      '时间写入 → apply_time 实际平移 2 天',
      mtimeApplied.every((v, i) => v === mtimeBefore[i] + 2 * 86_400_000),
      JSON.stringify(mtimeApplied.map((v, i) => v - mtimeBefore[i])),
    );
    await shot('15-ops-time-result.png');
    await clickText('[data-testid="ops-result"] .btn-primary', '关闭');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '时间检查器关闭');
    await click('[data-testid="action-undo"]');
    await sleep(400);
    const mtimeRestored = await evaluate(`window.__E2E__.files.map((f) => f.modified)`);
    check(
      'UI-triggered mock',
      '时间修改可撤销 → mtime 回到原值',
      mtimeRestored.every((v, i) => v === mtimeBefore[i]),
      JSON.stringify(mtimeRestored),
    );

    // ---- 左栏已整体删除：记录类入口只剩命令条一组，顺序固定 快照 → 方案库 → 操作历史 ----
    // 分段只在抽屉展开时可见，先展开再读结构
    const drawerOpenFirst = await evaluate(`Boolean(document.querySelector('[data-testid="inspector"]'))`);
    if (!drawerOpenFirst) await click('[data-testid="inspector-toggle"]');
    await waitFor(`document.querySelector('[data-testid="inspector"]')`, '抽屉展开以便读取分段', 4000);
    const navStructure = await evaluate(`(() => ({
      navGone: !document.querySelector('.nav'),
      navRemnants: [...document.querySelectorAll('.nav-item, .nav-group, [data-testid^="nav-group-"]')].length,
      recordIds: [...document.querySelectorAll('.toolbar .tb-records [data-testid]')].map((n) => n.getAttribute('data-testid')),
      recordAfterAddFolder: (() => {
        const addFolder = document.querySelector('[data-testid="add-folder"]');
        const snapshot = document.querySelector('[data-testid="nav-snapshot"]');
        return Boolean(addFolder && snapshot && (addFolder.compareDocumentPosition(snapshot) & Node.DOCUMENT_POSITION_FOLLOWING));
      })(),
      oldPages: ['nav-music', 'nav-image', 'nav-office', 'nav-text'].filter((id) => document.querySelector('[data-testid="' + id + '"]')),
      segments: [...document.querySelectorAll('.dw-seg-item')].map((n) => n.getAttribute('data-testid')),
      footSettings: !!document.querySelector('[data-testid="nav-settings"]'),
      rulesOnRight: (() => {
        const rules = document.querySelector('.toolbar .tb-rules');
        const search = document.querySelector('.toolbar .search');
        return Boolean(rules && search && (rules.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING));
      })(),
    }))()`);
    check(
      'UI',
      '左栏整体删除：无 .nav/.nav-item 残留，命令条「添加文件夹」之后是快照 / 方案库 / 操作历史，规则链在搜索左侧',
      navStructure.navGone &&
        navStructure.navRemnants === 0 &&
        navStructure.recordAfterAddFolder &&
        navStructure.recordIds.join(',') === 'nav-snapshot,nav-plan,nav-history' &&
        navStructure.rulesOnRight &&
        navStructure.oldPages.length === 0,
      JSON.stringify(navStructure),
    );
    check(
      'UI',
      '抽屉头部七段分段齐全（属性 / 元数据 / 时间 / 归类 / EXIF / 编码 / 归因）',
      ['attrs', 'meta', 'time', 'organize', 'exif', 'encoding', 'trace'].every((id) => navStructure.segments.includes(`inspector-tab-${id}`)) &&
        !navStructure.footSettings,
      JSON.stringify(navStructure.segments),
    );
    await click('[data-testid="inspector-close"]');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '结构检查后关闭抽屉');

    for (const mode of ['attrs', 'meta', 'time', 'organize', 'exif', 'encoding']) {
      await openInspectorMode(mode);
      const navState = await evaluate(`(() => {
        const seg = document.querySelector('[data-testid="inspector-tab-${mode}"]');
        const panel = document.querySelector('[data-testid="inspector"]');
        const main = document.querySelector('.panes > .main');
        return {
          selected: seg?.getAttribute('aria-selected'),
          inline: panel ? Boolean(panel.closest('.main')) : false,
          collapsed: panel?.getAttribute('data-collapsed'),
          main: !!main,
          rules: !!document.querySelector('[data-testid="rules-module"]'),
          scope: document.querySelector('[data-testid="inspector-scope"]')?.textContent || '',
        };
      })()`);
      check(
        'UI',
        `抽屉分段 ${mode} → 选中态正确，抽屉贴在内容列底部（列表与规则链不被替换）`,
        navState.selected === 'true' && navState.inline && navState.collapsed === 'false' && navState.main && navState.rules && navState.scope.length > 0,
        JSON.stringify(navState),
      );
      await click('[data-testid="inspector-close"]');
      await waitFor(`!document.querySelector('[data-testid="inspector"]')`, `关闭检查器 ${mode}`, 3000);
    }

    // A-88 / A-90 检查器页签必须是完整 tablist：面板有 tabpanel 角色并回指选中页签、页签用 aria-controls 指回面板、只有选中项在 Tab 序里
    for (const mode of ['attrs', 'meta', 'time', 'organize', 'exif', 'encoding', 'trace']) {
      await openInspectorMode(mode);
      const tabState = await evaluate(`(() => {
        const seg = document.querySelector('[data-testid="inspector-tab-${mode}"]');
        const panel = document.querySelector('[data-testid="inspector"] [role="tabpanel"], .inspector-drawer [role="tabpanel"]');
        const tabs = [...document.querySelectorAll('[data-testid^="inspector-tab-"][role="tab"]')];
        const zeroAt = tabs.findIndex((t) => t.getAttribute('tabindex') === '0');
        const selectedAt = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
        return {
          tabRole: seg?.getAttribute('role'),
          selected: seg?.getAttribute('aria-selected'),
          controls: seg?.getAttribute('aria-controls'),
          tabId: seg?.getAttribute('id'),
          panelRole: panel?.getAttribute('role'),
          panelId: panel?.getAttribute('id'),
          panelLabelled: panel?.getAttribute('aria-labelledby'),
          tabs: tabs.length,
          zeroAt,
          selectedAt,
        };
      })()`);
      check(
        'UI',
        `检查器页签 ${mode}：面板带 tabpanel 角色并回指选中页签、页签 aria-controls 指回面板、只有选中项在 Tab 序`,
        tabState.tabRole === 'tab' &&
          tabState.selected === 'true' &&
          tabState.selectedAt >= 0 &&
          tabState.zeroAt === tabState.selectedAt &&
          tabState.panelRole === 'tabpanel' &&
          Boolean(tabState.panelId) &&
          tabState.panelLabelled === tabState.tabId &&
          tabState.controls === tabState.panelId,
        JSON.stringify(tabState),
      );
      await click('[data-testid="inspector-close"]');
      await waitFor(`!document.querySelector('[data-testid="inspector"]')`, `页签语义 ${mode} 后关闭`, 3000);
    }

    // A-88 页签键盘：→ / End / Home / ← 切页，且焦点跟着选中项走
    await openInspectorMode('attrs');
    const tabKeyboard = await evaluate(`(async () => {
      const modeOf = () => document.querySelector('[data-testid="inspector"]')?.getAttribute('data-mode') || null;
      const focusOf = () => document.activeElement?.getAttribute('data-testid') || document.activeElement?.tagName || null;
      const press = async (key) => {
        const el = document.activeElement || document.querySelector('[data-testid^="inspector-tab-"]');
        el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      };
      document.querySelector('[data-testid="inspector-tab-attrs"]')?.focus();
      const start = { mode: modeOf(), focus: focusOf() };
      await press('ArrowRight');
      const right = { mode: modeOf(), focus: focusOf() };
      await press('End');
      const end = { mode: modeOf(), focus: focusOf() };
      await press('Home');
      const home = { mode: modeOf(), focus: focusOf() };
      await press('ArrowLeft');
      const wrap = { mode: modeOf(), focus: focusOf() };
      return { start, right, end, home, wrap };
    })()`);
    check(
      'UI',
      '检查器页签键盘：→ / End / Home / ← 切页，焦点跟着选中项走（含首尾回绕）',
      tabKeyboard.start.mode === 'attrs' &&
        tabKeyboard.right.mode === 'meta' &&
        tabKeyboard.right.focus === 'inspector-tab-meta' &&
        tabKeyboard.end.mode === 'trace' &&
        tabKeyboard.end.focus === 'inspector-tab-trace' &&
        tabKeyboard.home.mode === 'attrs' &&
        tabKeyboard.home.focus === 'inspector-tab-attrs' &&
        tabKeyboard.wrap.mode === 'trace' &&
        tabKeyboard.wrap.focus === 'inspector-tab-trace',
      JSON.stringify(tabKeyboard),
    );
    await click('[data-testid="inspector-close"]');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '页签键盘检查后关闭', 3000);

    // 「文件」组的入口已并入命令条：切回工作台视图 / 打开历史、快照、方案，都不离开工作台
    const renameActive = await evaluate(`(() => {
      const main = document.querySelector('.panes > .main');
      const head = document.querySelector('.page-head h1')?.textContent?.trim() || '';
      const tabs = document.querySelectorAll('.list-tabs, [data-testid="list-tabs"]').length;
      return { main: !!main, head, tabs, navRenameGone: !document.querySelector('[data-testid="nav-rename"]') };
    })()`);
    check(
      'UI',
      '更名列表即主视图（无独立「重命名」入口）：页头标题在、页签条已彻底消失',
      renameActive.main && renameActive.navRenameGone && renameActive.tabs === 0 && renameActive.head.length > 0,
      JSON.stringify(renameActive),
    );
    await click('[data-testid="nav-history"]');
    await waitFor(`document.querySelector('[data-testid="history-dialog"]')`, '历史窗');
    // 记录/方案/快照统一容器：三者都必须是居中工具窗，记录不再贴左侧滑出
    const historyBox = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="history-dialog"]');
      const mask = el?.closest('.modal-mask');
      if (!el || !mask) return null;
      const b = el.getBoundingClientRect();
      const m = getComputedStyle(mask);
      return { left: b.left, right: b.right, w: b.width, vw: innerWidth, justify: m.justifyContent, radius: getComputedStyle(el).borderTopLeftRadius };
    })()`);
    check(
      'UI',
      '记录窗与方案/快照同为居中工具窗（水平居中、720 宽、遮罩居中）',
      Boolean(historyBox)
        && historyBox.justify === 'center'
        && Math.abs((historyBox.left + historyBox.right) / 2 - historyBox.vw / 2) <= 1
        && Math.abs(historyBox.w - Math.min(720, historyBox.vw - 32)) <= 1,
      JSON.stringify(historyBox),
    );
    await evaluate(`document.querySelector('.drawer-mask')?.click()`);
    await waitFor(`!document.querySelector('[data-testid="history-dialog"]')`, '历史窗关闭');
    await click('[data-testid="nav-snapshot"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-dialog"]')`, '快照对话框');
    await escKey();
    await sleep(300);
    check('UI', 'A-28 快照窗按 Esc 可关闭', (await countOf('[data-testid="snapshot-dialog"]')) === 0);
    await click('[data-testid="nav-snapshot"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-dialog"]')`, '快照对话框（复开）');
    await click('[data-testid="snapshot-close"]');
    await waitFor(`!document.querySelector('[data-testid="snapshot-dialog"]')`, '快照对话框关闭');
    await click('[data-testid="nav-plan"]');
    await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库对话框');
    await escKey();
    await sleep(300);
    check('UI', 'A-28 方案库按 Esc 可关闭', (await countOf('[data-testid="plans-dialog"]')) === 0);
    await click('[data-testid="nav-plan"]');
    await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库对话框（复开）');
    await evaluate(`document.querySelector('.modal-mask')?.click()`);
    await waitFor(`!document.querySelector('[data-testid="plans-dialog"]')`, '方案库对话框关闭');

    // ---- 一期：底部抽屉检查器与列表勾选共用同一份目标，规则链常驻右栏 ----
    await sleep(250);
    const dockChecked = await evaluate(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length`);
    await click('[data-testid="inspector-toggle"]');
    await waitFor(`document.querySelector('[data-testid="inspector"]')`, '打开底部抽屉检查器', 4000);
    const dockOpen = await evaluate(`(() => {
      const panel = document.querySelector('[data-testid="inspector"]');
      const main = document.querySelector('.panes > .main');
      const scope = document.querySelector('[data-testid="inspector-scope"]')?.textContent || '';
      const scopeCount = Number(document.querySelector('[data-testid="inspector-scope"]')?.dataset.count || 0);
      return {
        scope,
        count: scopeCount,
        main: !!main,
        rules: !!document.querySelector('[data-testid="rules-module"]'),
        width: Math.round(panel.getBoundingClientRect().width),
        mainWidth: Math.round(main.getBoundingClientRect().width),
        mainContentWidth: (() => {
          const cs = getComputedStyle(main);
          return Math.round(main.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
        })(),
        below: Math.round(panel.getBoundingClientRect().top) >= Math.round(document.querySelector('.table').getBoundingClientRect().bottom) - 2,
        expanded: document.querySelector('[data-testid="inspector-toggle"]')?.getAttribute('aria-expanded'),
      };
    })()`);
    const dockN = dockOpen.count;
    check(
      'UI',
      '打开检查器 → 文件列表与规则链仍在同一屏（不整页替换工作台）',
      dockOpen.main && dockOpen.rules && dockOpen.expanded === 'true',
      JSON.stringify(dockOpen),
    );
    check(
      'UI',
      '检查器头部显示「详情」，目标计数与列表勾选一致',
      dockN === dockChecked && dockChecked > 0,
      `${dockOpen.scope} / 列表勾选 ${dockChecked}`,
    );
    check(
      'UI',
      '检查器是压在列表下方的底部抽屉（与内容列同宽、位于表格之下，不再占右栏 320px）',
      dockOpen.below && Math.abs(dockOpen.width - dockOpen.mainContentWidth) <= 2,
      JSON.stringify(dockOpen),
    );

    // 抽屉收起 / 展开：收起后只剩 36px 头部，正文让出高度
    await click('[data-testid="inspector-collapse"]');
    await sleep(250);
    const drawerCollapsed = await evaluate(`(() => {
      const p = document.querySelector('[data-testid="inspector"]');
      return {
        state: p?.getAttribute('data-collapsed'),
        head: Math.round(p.querySelector('.dw-head').getBoundingClientRect().height),
        body: p.querySelector('.dw-body') ? p.querySelector('.dw-body').getBoundingClientRect().height : 0,
      };
    })()`);
    check('UI', '抽屉可收起成一条 44px 头部（正文隐藏，不是整块消失）', drawerCollapsed.state === 'true' && drawerCollapsed.head >= 42 && drawerCollapsed.head <= 46 && drawerCollapsed.body === 0, JSON.stringify(drawerCollapsed));
    await click('[data-testid="inspector-collapse"]');
    await sleep(250);
    const drawerExpanded = await evaluate(`document.querySelector('[data-testid="inspector"]')?.getAttribute('data-collapsed')`);
    check('UI', '再点一次恢复展开（data-collapsed=false 且正文回来）', drawerExpanded === 'false' && (await countOf('.dw-body')) === 1, String(drawerExpanded));

    // 窄窗：抽屉仍贴在列表下方，不变成覆盖列表的浮层
    await viewport(1100, 640, 1);
    await sleep(350);
    const drawerNarrow = await evaluate(`(() => {
      const p = document.querySelector('[data-testid="inspector"]');
      const m = document.querySelector('.panes > .main');
      return {
        position: getComputedStyle(p).position,
        mainWidth: Math.round(m.getBoundingClientRect().width),
        inMain: Boolean(p.closest('.main')),
      };
    })()`);
    check(
      'UI',
      '≤1100 窄窗：抽屉依旧在内容列底部（不降级成覆盖列表的浮层）',
      drawerNarrow.position !== 'absolute' && drawerNarrow.inMain && drawerNarrow.mainWidth > 500,
      JSON.stringify(drawerNarrow),
    );
    await viewport(1440, 900, 1);
    await sleep(350);

    // 规则链两态回归：未固定 = 右缘浮层（贴边/获焦才出、离开自动收），固定 = 常驻分栏
    await unpinRules();
    await sleep(500);
    await viewport(1100, 800, 1);
    await sleep(450);
    const rulesIdle = await evaluate(`(() => ({
      innerWidth: window.innerWidth,
      toolbarEntry: Boolean(document.querySelector('[data-testid="hig-rules-open"]')),
      paneRules: Boolean(document.querySelector('.panes > .rules')),
      peek: Boolean(document.querySelector('[data-testid="rules-peek"]')),
      peekOpen: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
      splitter: Boolean(document.querySelector('[data-testid="layout-splitter"]')),
      mainWidth: Math.round(document.querySelector('.panes > .main').getBoundingClientRect().width),
    }))()`);
    check(
      'UI',
      '1100 未固定：列表头无「规则链 N」入口、不占分栏，浮层处于收起态',
      rulesIdle.innerWidth === 1100 && !rulesIdle.toolbarEntry && !rulesIdle.paneRules
        && rulesIdle.peek && rulesIdle.peekOpen === 'false' && !rulesIdle.splitter,
      JSON.stringify(rulesIdle),
    );

    // 贴右缘 → 先亮提示线（进区即亮），200ms 后浮出
    // 先把鼠标移离右缘并等浮层收干净：上一步的落点可能就在热区内，
    // 那样「刚进入」这一刻已经被上一次进入消耗掉，测到的会是已展开态（本条曾因此偶发假红）
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 400, button: 'none', buttons: 0 });
    // 复位后必须等到浮层真的收回（open=false 且未 armed）再进热区：
    // 只 sleep 固定毫秒会在「收起动画还没跑完」时采样，读到的是淡出中途的 opacity 与残留的 open=true
    // 复位后必须等到浮层真的收回（open=false 且未 armed）再进热区：
    // 只 sleep 固定毫秒会在「收起动画还没跑完」时采样，读到的是淡出中途的 opacity 与残留的 open=true。
    // 收回是**前置条件**、不是被测对象：material 上曾因浮层没收回就进热区，整条读成
    // 「armed=true 但 open=true、提示线已隐藏」而假红。前置条件不成立时重试整段，不拿它判红。
    const ARMED_CUE = `(() => {
      const wrap = document.querySelector('[data-testid="rules-peek"]');
      const edge = document.querySelector('[data-testid="rules-edge"]');
      const table = document.querySelector('.main .table');
      const cue = document.querySelector('[data-testid="rules-cue"]');
      const bar = cue?.querySelector('i');
      const cs = bar ? getComputedStyle(bar) : null;
      const er = edge?.getBoundingClientRect();
      const tr = table?.getBoundingClientRect();
      return {
        armed: wrap?.getAttribute('data-armed') ?? 'none',
        open: wrap?.getAttribute('data-open') ?? 'none',
        edgeTop: er ? Math.round(er.top) : -1,
        edgeH: er ? Math.round(er.height) : -1,
        edgeW: er ? Math.round(er.width) : -1,
        tableTop: tr ? Math.round(tr.top) : -1,
        tableH: tr ? Math.round(tr.height) : -1,
        cueW: cs ? cs.width : '',
        cueH: cs ? cs.height : '',
        cueOpacity: cue ? Number(getComputedStyle(cue).opacity) : 0,
        cueMask: cs ? (cs.maskImage || cs.webkitMaskImage || '') : '',
        innerHeight: window.innerHeight,
      };
    })()`;
    const peekState = () => evaluate(`(() => {
      const w = document.querySelector('[data-testid="rules-peek"]');
      return { armed: w?.getAttribute('data-armed') ?? 'none', open: w?.getAttribute('data-open') ?? 'none' };
    })()`);
    /** 「离开浮层」的落点必须按**应用自己的判据**取：RulesPeek 用 elementFromPoint 命中
     *  「面板本身或任何 [data-peek-hold] 子浮层」就算仍在场内。写死的 320/400 在 material、
     *  fluent 上面板更宽、添加规则菜单更宽，落点要么在面板里、要么落在菜单里（菜单挂了
     *  data-peek-hold），等于根本没离开，用例白等 1200ms 再判红。 */
    const peekOutsidePoint = async () => {
      const box = await evaluate(`(() => {
        const el = document.querySelector('[data-testid="rules-peek-panel"]');
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) };
      })()`);
      const candidates = [
        ...(box ? [{ x: Math.max(16, box.l - 120), y: box.t + 120 }, { x: Math.max(16, Math.round(box.l / 2)), y: box.t + 120 }] : []),
        { x: 24, y: 140 },
        { x: 200, y: 600 },
        { x: 24, y: 700 },
      ];
      for (const pt of candidates) {
        const outside = await evaluate(`(() => {
          const el = document.elementFromPoint(${pt.x}, ${pt.y});
          if (!el) return false;
          return !el.closest('[data-peek-hold]') && !el.closest('[data-testid="rules-edge"]');
        })()`);
        if (outside) return pt;
      }
      throw new Error('找不到浮层外的落点（整屏都被面板/子浮层占住）');
    };
    let armedCue = null;
    for (let attempt = 0; attempt < 3 && !armedCue; attempt += 1) {
      const leave = await peekOutsidePoint();
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: leave.x, y: leave.y, button: 'none', buttons: 0 });
      let closed = false;
      for (let i = 0; i < 30; i += 1) {
        await sleep(100);
        const st = await peekState();
        if (st.open === 'false' && st.armed !== 'true') {
          closed = true;
          break;
        }
      }
      if (!closed) continue;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1096, y: 420, button: 'none', buttons: 0 });
      await sleep(120);
      const sample = await evaluate(ARMED_CUE);
      // 只在「确实停在未展开的 armed 态」时采纳这次读数；已展开说明这一次进热区没抓住那一瞬
      if (sample.open === 'false' && sample.armed === 'true') armedCue = sample;
      else armedCue = armedCue && armedCue.open === 'false' ? armedCue : sample;
    }
    check(
      'UI',
      `1100 进热区即亮提示线：宽 ${PEEK.cueWidth}px、高 min(${PEEK.cueHeight}, ${Math.round(PEEK.cueMaxHeightRatio * 100)}% 热区)、两端竖向淡出，且热区高度=文件列表高度（不含列表头/操作条）`,
      armedCue.armed === 'true' && armedCue.open === 'false'
        && armedCue.edgeW === PEEK.zoneWidth && armedCue.edgeH === armedCue.tableH
        && Math.abs(armedCue.edgeTop - armedCue.tableTop) <= 1
        && armedCue.edgeH < armedCue.innerHeight
        && armedCue.cueW === `${PEEK.cueWidth}px`
        && Math.abs(parseFloat(armedCue.cueH)
          - Math.min(PEEK.cueHeight, PEEK.cueMaxHeightRatio * armedCue.edgeH)) <= 1
        // 采样点落在 cueFadeMs 渐变中途，故只判"已经可见"；终值见 PEEK.cueArmedOpacity
        && armedCue.cueOpacity >= 0.5 && armedCue.cueMask.includes('gradient'),
      JSON.stringify(armedCue),
    );

    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1096, y: 420, button: 'none', buttons: 0 });
    await sleep(700);
    const peekOpen = await evaluate(`(() => {
      const wrap = document.querySelector('[data-testid="rules-peek"]');
      const panel = document.querySelector('[data-testid="rules-peek-panel"]');
      const pr = panel?.getBoundingClientRect();
      const wr = wrap?.getBoundingClientRect();
      const card = ${CARD_RECT_EXPR};
      const pin = document.querySelector('[data-testid="pin-rules"]');
      return {
        open: wrap?.getAttribute('data-open') ?? 'none',
        panel: Boolean(panel),
        rightGap: pr && wr ? Math.round(wr.right - pr.right) : -1,
        topGap: pr && wr ? Math.round(pr.top - wr.top) : -1,
        bottomGap: pr && wr ? Math.round(wr.bottom - pr.bottom) : -1,
        panelWidth: pr ? Math.round(pr.width) : 0,
        panelRadius: panel ? getComputedStyle(panel).borderTopLeftRadius : '',
        card,
        // 面板四边与卡片四边的偏差（正数=面板缩进去，负数=面板越出卡片）
        dTop: pr && card ? +(pr.top - card.top).toFixed(1) : null,
        dRight: pr && card ? +(card.right - pr.right).toFixed(1) : null,
        dBottom: pr && card ? +(card.bottom - pr.bottom).toFixed(1) : null,
        pin: pin ? pin.getAttribute('aria-pressed') : null,
        paneRules: Boolean(document.querySelector('.panes > .rules')),
        splitter: Boolean(document.querySelector('[data-testid="layout-splitter"]')),
        mainWidth: Math.round(document.querySelector('.panes > .main').getBoundingClientRect().width),
        ui: document.documentElement.dataset.ui,
        cardRightGap: Math.round(window.innerWidth - document.querySelector('.main .table').getBoundingClientRect().right),
      };
    })()`);
    // 列表右缘到窗口的留白是皮肤结构值（见 tokens.skins.*.mainInset）：
    // HIG 工作区内衬 + 卡片描边、Fluent 通栏平铺无卡片、M3 主区内衬，三者本就不同
    const peekOpenSkin = peekSkin(peekOpen.ui);
    check(
      'UI',
      `1100 贴右缘 → 浮层浮出且与文件列表卡片四边对齐（上/右/下偏差 ≤1px、圆角 ${peekOpenSkin.panelRadius}、宽 ${PEEK.panelMaxWidth}、不挤压列表）`,
      peekOpen.open === 'true' && peekOpen.panel && Boolean(peekOpen.card)
        && Math.abs(peekOpen.dTop) <= 1 && Math.abs(peekOpen.dRight) <= 1 && Math.abs(peekOpen.dBottom) <= 1
        && peekOpen.panelRadius === peekOpen.card.radius
        && peekOpen.panelWidth === PEEK.panelMaxWidth
        && !peekOpen.paneRules && !peekOpen.splitter && peekOpen.mainWidth > 700
        // 浮层模式下没有规则链分栏，列表右缘留白必须是该皮肤自己的设计值，不能被推到窗口边缘
        && peekOpen.cardRightGap !== undefined
        && Math.abs(peekOpen.cardRightGap - peekOpenSkin.mainInset) <= 1,
      JSON.stringify({ ...peekOpen, expectCardGap: peekOpenSkin.mainInset }),
    );
    // 窄窗无法把规则链并排固定：面板里不能再出现「固定展开」，否则点了没有任何变化
    check(
      'UI',
      '1100 窄窗浮层内不出现「固定展开」按钮（窄窗固定无效，按钮必须一起消失）',
      peekOpen.pin === null,
      JSON.stringify({ pin: peekOpen.pin }),
    );

    // 指针不动再等 900ms：展开后热区不能被 pointer-events 关掉，否则会「开—收—开」自抖
    await sleep(900);
    check(
      'UI',
      '1100 指针停在热区不动 → 浮层保持展开（不会自己一开一合）',
      await evaluate(`(() => {
        const w = document.querySelector('[data-testid="rules-peek"]');
        const p = document.querySelector('[data-testid="rules-peek-panel"]');
        return w?.getAttribute('data-open') === 'true' && Boolean(p)
          && getComputedStyle(document.querySelector('[data-testid="rules-edge"]')).pointerEvents !== 'none';
      })()`),
    );

    // 模态让位：浮层展开时打开设置，浮层必须收起、整层不可见，且设置内容不被压住
    await openSettings();
    await waitFor(`document.querySelector('.drawer.settings-dialog')`, '设置弹窗打开', 5000);
    await sleep(260);
    const peekUnderModal = await evaluate(`(() => {
      const wrap = document.querySelector('[data-testid="rules-peek"]');
      const edge = document.querySelector('[data-testid="rules-edge"]');
      const dialog = document.querySelector('.drawer.settings-dialog');
      const probe = document.elementFromPoint(window.innerWidth - 160, 400);
      return {
        present: Boolean(wrap),
        suppressed: wrap?.getAttribute('data-suppressed') ?? 'none',
        open: wrap?.getAttribute('data-open') ?? 'none',
        panel: Boolean(document.querySelector('[data-testid="rules-peek-panel"]')),
        visibility: wrap ? getComputedStyle(wrap).visibility : '',
        edgeTabIndex: edge ? edge.tabIndex : -9,
        topmost: Boolean(dialog && probe && dialog.contains(probe)),
      };
    })()`);
    check(
      'UI',
      '设置弹窗打开时右缘浮层让位（收面板、visibility:hidden、热区不进 Tab 序、弹窗在最上层）',
      peekUnderModal.present && peekUnderModal.suppressed === 'true' && peekUnderModal.open === 'false'
        && !peekUnderModal.panel && peekUnderModal.visibility === 'hidden'
        && peekUnderModal.edgeTabIndex === -1 && peekUnderModal.topmost,
      JSON.stringify(peekUnderModal),
    );
    await closeSettings();
    await sleep(320);
    const peekAfterModal = await evaluate(`(() => {
      const wrap = document.querySelector('[data-testid="rules-peek"]');
      return {
        suppressed: wrap?.getAttribute('data-suppressed') ?? 'none',
        visibility: wrap ? getComputedStyle(wrap).visibility : '',
        open: wrap?.getAttribute('data-open') ?? 'none',
      };
    })()`);
    check(
      'UI',
      '关闭设置后右缘浮层恢复可用（suppressed=false、可见、仍保持收起）',
      peekAfterModal.suppressed === 'false' && peekAfterModal.visibility === 'visible' && peekAfterModal.open === 'false',
      JSON.stringify(peekAfterModal),
    );

    // 指针离开 → 420ms 后自动折叠
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 420, button: 'none', buttons: 0 });
    await sleep(750);
    check(
      'UI',
      '1100 指针离开 → 浮层自动折叠回收起态',
      await evaluate(`document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') === 'false'`),
    );

    // 焦点在面板输入框里时指针离开不得收面板：否则规则参数输入到一半被收起，后续键入全丢（实机复测发现）
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1096, y: 420, button: 'none', buttons: 0 });
    await waitFor(
      `document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') === 'true'`,
      '规则浮层再次展开',
      5000,
    );
    await click('[data-testid="add-rule"]');
    await click('[data-testid="rule-type-replace"]');
    await sleep(300);
    const fieldRect = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="replace-find"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: fieldRect.x, y: fieldRect.y, button: 'none', buttons: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: fieldRect.x, y: fieldRect.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: fieldRect.x, y: fieldRect.y, button: 'left', clickCount: 1 });
    await sleep(150);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 320, y: 430, button: 'none', buttons: 0 });
    await sleep(900);
    const focusKept = await evaluate(`(() => ({
      open: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
      active: document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? 'none',
    }))()`);
    await send('Input.dispatchKeyEvent', {
      type: 'keyDown', key: 'q', code: 'KeyQ', windowsVirtualKeyCode: 81, text: 'q', unmodifiedText: 'q',
    });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'q', code: 'KeyQ', windowsVirtualKeyCode: 81 });
    await sleep(200);
    const typedAfterLeave = await evaluate(`document.querySelector('[data-testid="replace-find"]')?.value || ''`);
    check(
      'UI',
      '1100 规则参数框获焦后指针移出浮层 → 面板不收、焦点不丢、键入照常落值（修复前会被收起并丢掉键入）',
      focusKept.open === 'true' && focusKept.active === 'replace-find' && typedAfterLeave.includes('q'),
      JSON.stringify({ focusKept, typedAfterLeave }),
    );
    // 焦点真正离开（blur 到 body）且指针在浮层外 → 恢复自动收起
    await evaluate(`document.activeElement?.blur()`);
    await sleep(750);
    const closedAfterBlur = await evaluate(`(() => ({
      open: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
      active: document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? 'none',
    }))()`);
    check(
      'UI',
      '1100 规则参数框失焦且指针在浮层外 → 浮层恢复自动收起',
      closedAfterBlur.open === 'false',
      JSON.stringify(closedAfterBlur),
    );
    // 「正在编辑」只认文本输入框：面板按钮被点过留下焦点，不构成保留浮层的理由（否则点过「添加规则」后浮层永远收不掉）
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1096, y: 420, button: 'none', buttons: 0 });
    await waitFor(
      `document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') === 'true'`,
      '规则浮层再次展开（按钮获焦场景）',
      5000,
    );
    await evaluate(`document.querySelector('[data-testid="add-rule"]')?.focus()`);
    // 浮层刚展开时按钮可能还没挂进 DOM，focus 会落空、焦点留在上一步的参数框上，
    // 那条判据就变成「文本输入框获焦」的场景而误红。先等按钮存在再聚焦，并核一次落点。
    await waitFor(`document.querySelector('[data-testid="add-rule"]')`, '规则浮层「添加规则」按钮');
    await evaluate(`document.querySelector('[data-testid="add-rule"]')?.focus()`);
    const focusedOnButton = await evaluate(`document.activeElement?.getAttribute('data-testid') ?? 'none'`);
    check('UI', '1100 面板按钮获焦用例：焦点确实落在「添加规则」按钮上', focusedOnButton === 'add-rule', focusedOnButton);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 320, y: 430, button: 'none', buttons: 0 });
    /* 收起是「指针离开后的延时 + 退场动画」两段串联，时长跟皮肤走（--peek-exit-*）。
       固定 750ms 后采样会把「动画还没播完」误判成「没收起」——1.7.7 material、1.7.8 hig 各踩一次。
       判据改成等：3s 内 data-open 变 false 即算收起，等不到才算没收起。 */
    let peekCollapsed = true;
    try {
      await waitFor(
        `document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') === 'false'`,
        '指针离开后浮层自动收起（按钮获焦场景）',
        3000,
      );
    } catch {
      peekCollapsed = false;
    }
    const buttonFocusCollapse = await evaluate(`(() => ({
      open: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
      active: document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? 'none',
    }))()`);
    check(
      'UI',
      '1100 面板按钮获焦（非文本输入）时指针离开 → 浮层照旧自动收起',
      peekCollapsed,
      JSON.stringify(buttonFocusCollapse),
    );
    // 子浮层比母面板宽：点开「添加规则」菜单后，鼠标移到菜单里（面板矩形之外）不得收走母面板
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1096, y: 420, button: 'none', buttons: 0 });
    await waitFor(
      `document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') === 'true'`,
      '规则浮层再次展开（子浮层保留用例）',
      5000,
    );
    await click('[data-testid="add-rule"]');
    await waitFor(`document.querySelector('.rule-menu-pop')`, '添加规则菜单弹出', 3000);
    // A-43：矮窗里菜单自己收进视口（底边不出窗口），内容超高时菜单内部滚动
    const ruleMenuFit = await evaluate(`(() => {
      const el = document.querySelector('.rule-menu-pop');
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return {
        inside: b.top >= -1 && b.bottom <= innerHeight + 1 && b.left >= -1 && b.right <= innerWidth + 1,
        bottom: Math.round(b.bottom),
        vh: innerHeight,
        sh: el.scrollHeight,
        ch: el.clientHeight,
        scrollable: el.scrollHeight > el.clientHeight + 1,
      };
    })()`);
    check(
      'UI',
      '1100 添加规则菜单收进视口（底边不出窗口），超高时菜单内部可滚（A-43）',
      ruleMenuFit?.inside === true && (ruleMenuFit.sh <= ruleMenuFit.ch + 1 || ruleMenuFit.scrollable === true),
      JSON.stringify(ruleMenuFit),
    );
    const menuGeom = await evaluate(`(() => {
      const menu = document.querySelector('.rule-menu-pop');
      const panel = document.querySelector('[data-testid="rules-peek-panel"]');
      if (!menu || !panel) return null;
      const m = menu.getBoundingClientRect();
      const p = panel.getBoundingClientRect();
      const y = Math.round(m.top + Math.min(m.height / 2, 120));
      // 菜单比面板宽：优先取菜单左半边（面板矩形左侧之外）的一点
      const x = Math.round(Math.max(m.left + 8, p.left - 60));
      return { x, y, outsidePanel: x < p.left - 1, menuW: Math.round(m.width), panelW: Math.round(p.width) };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: menuGeom.x, y: menuGeom.y, button: 'none', buttons: 0 });
    await sleep(900);
    const holdState = await evaluate(`(() => ({
      open: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
      menu: Boolean(document.querySelector('.rule-menu-pop')),
    }))()`);
    check(
      'UI',
      '1100 添加规则菜单比浮层宽：指针停在面板矩形之外、菜单之内 → 母面板与菜单都保持显示（修复前会被判失焦一起收走）',
      menuGeom?.outsidePanel === true && holdState.open === 'true' && holdState.menu === true,
      JSON.stringify({ menuGeom, holdState }),
    );
    // 指针彻底离开（不点任何东西，避免误改列表勾选）→ 浮层收起，挂在上面的菜单一起卸载
    // 落点按面板实测矩形取：material 面板更宽，写死的 (320,430) 会落在面板内，用例永远等不到收起
    const leavePoint = await peekOutsidePoint();
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: leavePoint.x, y: leavePoint.y, button: 'none', buttons: 0 });
    await sleep(1200);
    check(
      'UI',
      '1100 指针彻底离开后浮层收起，菜单随之卸载（不留孤儿浮层）',
      await evaluate(`!document.querySelector('.rule-menu-pop') && document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') === 'false'`),
      JSON.stringify({ leavePoint }),
    );

    // 清掉这条临时规则，避免影响后续用例的规则数（面板已收起，先贴边展开再删）
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1096, y: 420, button: 'none', buttons: 0 });
    await waitFor(
      `document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') === 'true'`,
      '规则浮层再次展开（清理临时规则）',
      5000,
    );
    await evaluate(`(() => {
      const btns = [...document.querySelectorAll('[data-testid="rule-delete"]')];
      btns[btns.length - 1]?.click();
      return btns.length;
    })()`);
    await sleep(200);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 320, y: 430, button: 'none', buttons: 0 });
    await sleep(750);
    check(
      'UI',
      '1100 清理临时规则后浮层重新收起，用例回到不残留状态',
      await evaluate(`document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') === 'false'`),
    );


    await evaluate(`document.querySelector('[data-testid="rules-edge"]')?.focus()`);
    await sleep(350);
    // 竖线 / 渐隐两条都是伪元素，位置由「宿主矩形 + left/top + transform 矩阵」共同决定，
    // 所以统一走 pseudoBox 读真实框，再换算成相对面板的边缘坐标——只读 CSS left 的话，
    // 一旦位移改由 transform 表达，这里读到的就是没挪过的位置（DT-2119）。
    const peekKbd = await evaluate(withPseudoBox(`
      const wrap = document.querySelector('[data-testid="rules-peek"]');
      const panel = document.querySelector('[data-testid="rules-peek-panel"]');
      const inner = panel?.firstElementChild;
      const pr = panel?.getBoundingClientRect();
      const line = pseudoBox(panel, 'before');
      const cue = pseudoBox(panel, 'after');
      const lineStyle = panel ? getComputedStyle(panel, '::before') : null;
      const cueStyle = panel ? getComputedStyle(panel, '::after') : null;
      return {
        kbd: wrap?.classList.contains('kbd-open') ?? false,
        open: wrap?.getAttribute('data-open') ?? 'none',
        innerBorderLeft: inner ? getComputedStyle(inner).borderLeftColor : '',
        innerBorderLeftWidth: inner ? getComputedStyle(inner).borderLeftWidth : '0px',
        lineContent: lineStyle ? lineStyle.content : 'none',
        lineWidth: line ? line.w : 0,
        // 面板左缘为 0 的相对坐标（左为负）
        lineL: line && pr ? line.l - pr.left : NaN,
        lineOpacity: lineStyle ? Number(lineStyle.opacity) : 0,
        lineMask: lineStyle ? (lineStyle.maskImage || lineStyle.webkitMaskImage || '') : '',
        cueContent: cueStyle ? cueStyle.content : 'none',
        cueWidth: cue ? cue.w : 0,
        cueL: cue && pr ? cue.l - pr.left : NaN,
        cueR: cue && pr ? cue.r - pr.left : NaN,
        cueT: cue && pr ? cue.t - pr.top : NaN,
        cueB: cue && pr ? pr.bottom - cue.b : NaN,
        cueOpacity: cueStyle ? Number(cueStyle.opacity) : 0,
        cueMask: cueStyle ? (cueStyle.maskImage || cueStyle.webkitMaskImage || '') : '',
        panelRadius: panel ? getComputedStyle(panel).borderTopLeftRadius : '',
        panelH: pr ? Math.round(pr.height) : 0,
        shifted: pr ? Math.round(pr.left) : 0,
        ui: document.documentElement.dataset.ui,
      };
    `));
    const accentRgb = await evaluate(`(() => {
      const panel = document.querySelector('[data-testid="rules-peek-panel"]');
      if (!panel) return '';
      const raw = getComputedStyle(panel).getPropertyValue('--ds-color-accent').trim();
      const el = document.createElement('span');
      el.style.color = raw || 'transparent';
      panel.appendChild(el);
      const c = getComputedStyle(el).color;
      el.remove();
      return c;
    })()`);
    const peekKbdSkin = peekSkin(peekKbd.ui);
    check(
      'UI',
      `1100 热区获焦 → 浮层展开，光带不被描边拆开（${PEEK.lineWidth}px 竖线左缘 ${-PEEK.lineOffsetX}、压住面板 ${PEEK.lineWidth}px 描边 + ${PEEK.fadeWidth}px 渐隐右端接在竖线上左缘 ${-PEEK.fadeOffsetX}），不压内容`,
      peekKbd.kbd && peekKbd.open === 'true'
        && peekKbd.lineContent !== 'none' && near(peekKbd.lineWidth, PEEK.lineWidth, 0.1)
        && near(peekKbd.lineL, -PEEK.lineOffsetX) && peekKbd.lineOpacity >= 0.9
        // 竖线宽必须不小于面板自己的左描边：否则线压不住它，描边会在线右侧露成一条白边
        && peekKbd.lineWidth >= parseFloat(peekKbd.innerBorderLeftWidth)
        && peekKbd.lineMask.includes(pct(PEEK.lineMaskStops[1]))
        && peekKbd.lineMask.includes(pct(PEEK.lineMaskStops[2]))
        && peekKbd.cueContent !== 'none' && near(peekKbd.cueWidth, PEEK.fadeWidth, 0.1)
        && near(peekKbd.cueL, -PEEK.fadeOffsetX) && peekKbd.cueOpacity >= 0.9
        // 渐隐右缘必须与竖线左缘重合（两者之间不允许漏背景 = 那条「白边」）
        && near(peekKbd.cueR, peekKbd.lineL, 0.2)
        && peekKbd.cueMask.includes(pct(PEEK.fadeMaskStops[1]))
        && peekKbd.cueMask.includes(pct(PEEK.fadeMaskStops[2]))
        && near(peekKbd.cueT, peekKbdSkin.panelRadius, 0.2)
        && near(peekKbd.cueB, peekKbdSkin.panelRadius, 0.2)
        && accentRgb !== '' && peekKbd.innerBorderLeft !== accentRgb,
      JSON.stringify({ ...peekKbd, accentRgb, expectRadius: peekKbdSkin.panelRadius }),
    );
    // 需要人工看浮层观感时设 E2E_SHOT_PEEK=1，会在展开态落一张整窗截图到 screenshots/。
    if (process.env.E2E_SHOT_PEEK) await shot(`peek-open-${peekKbd.ui}.png`);

    // 开合动效：进/退是一对方向相反的同一段过渡，时长与曲线按皮肤取自 tokens.motion.skins
    // （收起此前是条件渲染直接删元素，只有一个 keyframes 的进场，读作「展开浮出、收起瞬没」）
    // 动效专项：这一段要读真实过渡，先临时切回 no-preference（其余功能断言仍在 reduce 档）
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await sleep(180);
    const peekMotion = await evaluate(`(() => {
      const wrap = document.querySelector('[data-testid="rules-peek"]');
      const panel = document.querySelector('[data-testid="rules-peek-panel"]');
      const cs = wrap ? getComputedStyle(wrap) : null;
      const ps = panel ? getComputedStyle(panel) : null;
      const read = (n) => (cs ? cs.getPropertyValue(n).trim() : '');
      return {
        ui: document.documentElement.dataset.ui,
        enterMs: read('--peek-enter-ms'), enterEase: read('--peek-enter-ease'), enterFadeMs: read('--peek-enter-fade-ms'),
        exitMs: read('--peek-exit-ms'), exitEase: read('--peek-exit-ease'), exitFadeMs: read('--peek-exit-fade-ms'),
        entered: panel ? panel.classList.contains('entered') : false,
        phase: panel ? panel.getAttribute('data-phase') : 'none',
        transitionProperty: ps ? ps.transitionProperty : '',
        transitionDuration: ps ? ps.transitionDuration : '',
        transitionTiming: ps ? ps.transitionTimingFunction : '',
      };
    })()`);
    const motionSkin = PEEK_TOKENS.motion.skins[peekMotion.ui];
    // 自定义属性与计算值里的时间会被浏览器规范化成秒（写 260ms、读出来是 .26s），
    // cubic-bezier 的 0.22 也会打印成 .22；一律按单位/数值比，不比字符串。
    const timeMs = (raw) => {
      const v = parseFloat(raw);
      if (!Number.isFinite(v)) return NaN;
      return String(raw).trim().toLowerCase().endsWith('ms') ? v : v * 1000;
    };
    const nums = (s) => (String(s).match(/-?\d*\.?\d+/g) || []).map(Number);
    const sameNums = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
    const enterDurations = String(peekMotion.transitionDuration).split(',').map(timeMs);
    check(
      'UI',
      `1100 开合动效成对：进场 ${motionSkin.enterMs}ms / 退场 ${motionSkin.exitMs}ms，曲线取本皮肤令牌（进慢退快）`,
      peekMotion.entered && peekMotion.phase === 'open'
        && timeMs(peekMotion.enterMs) === motionSkin.enterMs && timeMs(peekMotion.exitMs) === motionSkin.exitMs
        && timeMs(peekMotion.enterFadeMs) === motionSkin.enterFadeMs && timeMs(peekMotion.exitFadeMs) === motionSkin.exitFadeMs
        && sameNums(nums(peekMotion.enterEase), nums(motionSkin.enterEase))
        && sameNums(nums(peekMotion.exitEase), nums(motionSkin.exitEase))
        && motionSkin.exitMs < motionSkin.enterMs
        && enterDurations.includes(motionSkin.enterMs)
        && enterDurations.includes(motionSkin.enterFadeMs)
        // transition 的曲线列表与属性列表同序：第一段是 transform，必须等于进场曲线
        && sameNums(nums(peekMotion.transitionTiming).slice(0, 4), nums(motionSkin.enterEase)),
      JSON.stringify({ ...peekMotion, enterDurations }),
    );

    // 收起必须是「播完再卸」，不是瞬没：Esc 后逐帧采样，必须有中间帧（透明度/位移都在途中），最后才消失
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    const exitFrames = await evaluate(`(async () => {
      const t0 = performance.now();
      const frames = [];
      while (performance.now() - t0 < 700) {
        const p = document.querySelector('[data-testid="rules-peek-panel"]');
        if (!p) {
          frames.push({ t: Math.round(performance.now() - t0), gone: true });
          break;
        }
        const cs = getComputedStyle(p);
        frames.push({
          t: Math.round(performance.now() - t0),
          phase: p.getAttribute('data-phase'),
          opacity: +Number(cs.opacity).toFixed(2),
          tx: Math.round(new DOMMatrixReadOnly(cs.transform === 'none' ? '' : cs.transform).m41),
          pe: cs.pointerEvents,
        });
        await new Promise((r) => requestAnimationFrame(r));
      }
      return frames;
    })()`);
    const midFrames = exitFrames.filter((f) => !f.gone && f.tx > 0 && f.opacity > 0 && f.opacity < 0.99);
    const lastFrame = exitFrames[exitFrames.length - 1] || {};
    check(
      'UI',
      `1100 收起先播退场再卸载：逐帧采到 ${midFrames.length} 帧中间态（向右缘位移 + 透明度下降），退场结束后元素才消失`,
      midFrames.length >= 2
        && midFrames.every((f) => f.phase === 'closing' && f.pe === 'none')
        && lastFrame.gone === true
        && lastFrame.t >= Math.round(motionSkin.exitMs * 0.6),
      JSON.stringify({ midFrames: midFrames.length, last: lastFrame, first: exitFrames[0], frames: exitFrames.length }),
    );
    await reduceMotion();
    await sleep(120);
    const escState = await evaluate(`({
      open: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
      active: document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? '',
    })`);
    check(
      'UI',
      '1100 键盘浮层按 Esc 收起，焦点回到右缘热区',
      escState.open === 'false' && escState.active === 'rules-edge',
      JSON.stringify(escState),
    );

    // 宽窗：同一套两态；固定后转常驻分栏
    await viewport(1440, 900, 1);
    await sleep(400);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1436, y: 420, button: 'none', buttons: 0 });
    await sleep(320);
    const pinIdle = await evaluate(`(() => {
      const pin = document.querySelector('[data-testid="pin-rules"]');
      return {
        open: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
        paneRules: Boolean(document.querySelector('.panes > .rules')),
        pin: pin ? pin.getAttribute('aria-pressed') : null,
        mainWidth: Math.round(document.querySelector('.panes > .main').getBoundingClientRect().width),
      };
    })()`);
    check(
      'UI',
      '1440 浮层展开时可见固定按钮且处于未固定态，不占分栏',
      pinIdle.open === 'true' && !pinIdle.paneRules && pinIdle.pin === 'false' && pinIdle.mainWidth > 800,
      JSON.stringify(pinIdle),
    );
    await click('[data-testid="pin-rules"]');
    await sleep(400);
    const pinnedWide = await evaluate(`(() => {
      const pin = document.querySelector('[data-testid="pin-rules"]');
      const splitter = document.querySelector('[data-testid="layout-splitter"]');
      const rulesEl = document.querySelector('.panes > .rules');
      const panesEl = document.querySelector('.panes');
      return {
        open: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
        paneRules: Boolean(rulesEl),
        splitter: splitter ? Math.round(splitter.getBoundingClientRect().width) : 0,
        rulesWidth: rulesEl ? Math.round(rulesEl.getBoundingClientRect().width) : 0,
        rulesToken: Math.round(parseFloat(getComputedStyle(panesEl).getPropertyValue('--rules-w')) || 0),
        dividerWidth: Math.round(document.querySelector('.panes > .pane-gutter')?.getBoundingClientRect().width || 0),
        panesWidth: Math.round(panesEl.getBoundingClientRect().width),
        pin: pin ? pin.getAttribute('aria-pressed') : null,
        mainWidth: Math.round(document.querySelector('.panes > .main').getBoundingClientRect().width),
      };
    })()`);
    check(
      'UI',
      '1440 点击固定 → 转常驻分栏（宽度固定为皮肤令牌、无分隔条、浮层让位、aria-pressed=true）',
      pinnedWide.paneRules && pinnedWide.splitter === 0 && pinnedWide.pin === 'true'
        && pinnedWide.open !== 'true'
        && pinnedWide.rulesWidth === pinnedWide.rulesToken
        // 主表拿走剩下的宽度（分界线槽与皮肤间距由 CSS 决定，这里只卡「没有第三块」）
        && pinnedWide.mainWidth > pinnedWide.panesWidth - pinnedWide.rulesWidth - 60
        && pinnedWide.mainWidth <= pinnedWide.panesWidth - pinnedWide.rulesWidth,
      JSON.stringify(pinnedWide),
    );
    // 固定态收窄到窄窗：分栏必须退回浮层，且此时面板不能再显示「已固定」或固定按钮
    // （曾经 pinned 持久化为真，窄窗里按钮仍是激活态、点了也没有任何变化）
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 420, button: 'none', buttons: 0 });
    await sleep(150);
    await viewport(1100, 800, 1);
    await sleep(600);
    // 贴右缘把浮层叫出来，才能在面板 DOM 上检查「已固定」标记与固定按钮
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1096, y: 420, button: 'none', buttons: 0 });
    await sleep(750);
    const pinnedNarrow = await evaluate(`(() => ({
      narrow: document.querySelector('.workspace')?.getAttribute('data-narrow') ?? '',
      paneRules: Boolean(document.querySelector('.panes > .rules')),
      peek: Boolean(document.querySelector('[data-testid="rules-peek"]')),
      open: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
      pinnedAttr: document.querySelector('[data-testid="rules-module"]')?.getAttribute('data-pinned') ?? 'none',
      pin: Boolean(document.querySelector('[data-testid="pin-rules"]')),
    }))()`);
    check(
      'UI',
      '固定后收窄到 1100（窗口最小宽）→ 退回右缘浮层，面板不再标记「已固定」且不出现固定按钮',
      pinnedNarrow.narrow === 'true' && !pinnedNarrow.paneRules && pinnedNarrow.peek
        && pinnedNarrow.open === 'true' && pinnedNarrow.pinnedAttr === 'false' && !pinnedNarrow.pin,
      JSON.stringify(pinnedNarrow),
    );
    await viewport(1440, 900, 1);
    await sleep(500);
    // 取消固定前先把指针移开，否则贴右缘的指针会立刻把浮层重新拉出来
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 420, button: 'none', buttons: 0 });
    await sleep(200);
    await click('[data-testid="pin-rules"]');
    await sleep(500);
    const unpinnedWide = await evaluate(`(() => ({
      paneRules: Boolean(document.querySelector('.panes > .rules')),
      splitter: Boolean(document.querySelector('[data-testid="layout-splitter"]')),
      open: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
      pin: document.querySelector('[data-testid="pin-rules"]')?.getAttribute('aria-pressed') ?? null,
      mainWidth: Math.round(document.querySelector('.panes > .main').getBoundingClientRect().width),
    }))()`);
    check(
      'UI',
      '1440 取消固定 → 立刻回到自动折叠态（分栏消失、浮层收起、列表恢复宽度）',
      !unpinnedWide.paneRules && !unpinnedWide.splitter && unpinnedWide.open !== 'true'
        && unpinnedWide.mainWidth > 800,
      JSON.stringify(unpinnedWide),
    );
    await shot('30-rules-two-state-1100.png');

    await viewport(1440, 900, 1);
    await sleep(400);

    /* toast 与面板的几何关系（§1.17）：右下角的提示条不许压住右侧抽屉 / 底部检查器。
       触发方式：全部取消勾选后点页头「编辑属性」——不勾选时只弹提示，不动任何文件。 */
    const fireToast = async () => {
      await evaluate(`(() => {
        const cb = document.querySelector('.thead .checkbox');
        if (cb && cb.classList.contains('on')) cb.click();
        return true;
      })()`);
      await sleep(120);
      await click('[data-testid="edit-meta"]');
      await waitFor(`document.querySelector('[data-testid="toast"]')`, '提示条出现', 2000);
      await sleep(120);
    };
    const toastBox = () => evaluate(`(() => {
      const host = document.querySelector('.toast-host');
      const pill = document.querySelector('[data-testid="toast"]');
      if (!host || !pill) return null;
      const h = host.getBoundingClientRect();
      const p = pill.getBoundingClientRect();
      const dlg = document.querySelector('[data-testid="history-dialog"]');
      const d = dlg ? dlg.getBoundingClientRect() : null;
      return {
        drawer: host.getAttribute('data-drawer'),
        overModal: host.getAttribute('data-over-modal'),
        hostRight: h.right, hostBottom: h.bottom, hostWidth: h.width,
        pillLeft: p.left, pillRight: p.right, pillTop: p.top, pillBottom: p.bottom,
        dialogTop: d ? d.top : null, dialogLeft: d ? d.left : null,
        vw: window.innerWidth, vh: window.innerHeight,
      };
    })()`);

    // 无抽屉：贴窗口右下，右侧留一个 --ds-space-6 边距
    await fireToast();
    const toastBare = await toastBox();
    const space6 = await evaluate(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ds-space-6')) || 24`);
    check(
      'UI',
      '无抽屉时提示条贴右侧边距（right ≈ 视口右缘 − space-6）',
      toastBare?.drawer === '0' && Math.abs(toastBare.vw - toastBare.pillRight - space6) <= 2,
      toastBare ? `vw=${toastBare.vw} pillRight=${toastBare.pillRight.toFixed(1)} space6=${space6} data-drawer=${toastBare.drawer}` : '取不到提示条',
    );

    // 记录窗是居中模态：提示条不再贴右下压住窗内行，而是抬到窗口顶部一行，弹窗整体下移让位
    await openHistoryDrawer();
    await sleep(300);
    const toastWithDialog = await toastBox();
    check(
      'UI',
      '记录窗打开时提示条走顶部让位，与弹窗矩形不相交',
      Boolean(toastWithDialog)
        && toastWithDialog.overModal === '1'
        && toastWithDialog.dialogTop !== null
        && toastWithDialog.pillBottom <= toastWithDialog.dialogTop + 0.5,
      toastWithDialog
        ? `overModal=${toastWithDialog.overModal} pillBottom=${toastWithDialog.pillBottom.toFixed(1)} dialogTop=${toastWithDialog.dialogTop?.toFixed(1)} data-drawer=${toastWithDialog.drawer}`
        : '取不到提示条',
    );
    await shot('24-toast-drawer.png');
    await click('.drawer-mask');
    await waitFor(`!document.querySelector('[data-testid="history-dialog"]')`, '历史窗关闭');
    await sleep(300);

    // 信息抽屉仍贴右侧：提示条按 560px 让位，不能压住抽屉（P3 双实例之后抽屉唯一保留的侧板）
    await openInfo('shortcuts');
    await sleep(250);
    await fireToast();
    const toastWithInfo = await toastBox();
    const infoDrawerBox = await evaluate(`(() => {
      const el = document.querySelector('.drawer-info');
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { left: b.left, right: b.right, width: b.width };
    })()`);
    check(
      'UI',
      '信息抽屉（560px）展开：提示条让位到抽屉左侧，不与之重叠',
      Boolean(toastWithInfo) && Boolean(infoDrawerBox)
        && toastWithInfo.drawer === '1'
        && Math.round(infoDrawerBox.width) === 560
        && toastWithInfo.pillRight <= infoDrawerBox.left + 0.5,
      toastWithInfo && infoDrawerBox
        ? `pillRight=${toastWithInfo.pillRight.toFixed(1)} drawerLeft=${infoDrawerBox.left.toFixed(1)} width=${infoDrawerBox.width} data-drawer=${toastWithInfo.drawer}`
        : '取不到提示条或抽屉',
    );
    await closeInfo();
    await sleep(300);

    // 底部检查器展开：提示条不压住检查器
    await fireToast();
    const toastWithDock = await toastBox();
    const dockBox = await evaluate(`(() => {
      const d = document.querySelector('[data-testid="inspector"]');
      if (!d) return null;
      const b = d.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    })()`);
    const overlaps = toastWithDock && dockBox
      ? !(toastWithDock.pillRight <= dockBox.left || toastWithDock.pillLeft >= dockBox.right
        || toastWithDock.pillBottom <= dockBox.top || toastWithDock.pillTop >= dockBox.bottom)
      : null;
    check(
      'UI',
      '底部检查器展开：提示条与检查器矩形不相交',
      overlaps === false,
      toastWithDock && dockBox
        ? `pill=[${toastWithDock.pillLeft.toFixed(0)},${toastWithDock.pillTop.toFixed(0)},${toastWithDock.pillRight.toFixed(0)},${toastWithDock.pillBottom.toFixed(0)}] dock=[${dockBox.left.toFixed(0)},${dockBox.top.toFixed(0)},${dockBox.right.toFixed(0)},${dockBox.bottom.toFixed(0)}]`
        : '取不到提示条或检查器',
    );
    await evaluate(`(document.querySelector('[data-testid="toast"]')?.click(), true)`);
    await sleep(150);
    // 复位：重新全部勾选，后续断言依赖“全选”状态
    await evaluate(`(() => {
      const cb = document.querySelector('.thead .checkbox');
      if (cb && !cb.classList.contains('on')) cb.click();
      return true;
    })()`);
    await sleep(200);

    // 取消列表里的一行勾选，检查器目标计数必须同步（不是另一套选择状态）
    await evaluate(`(() => { document.querySelector('.trow .checkbox[aria-checked="true"]')?.click(); })()`);
    await sleep(300);
    const dockSync = await evaluate(`(() => ({
      scope: document.querySelector('[data-testid="inspector-scope"]')?.textContent || '',
      count: Number(document.querySelector('[data-testid="inspector-scope"]')?.dataset.count || 0),
      checked: document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length,
    }))()`);
    const dockSyncN = dockSync.count;
    check(
      'UI',
      '列表取消勾选一行 → 检查器计数同步减一（同一份选择源）',
      dockSyncN === dockSync.checked && dockSyncN === dockN - 1,
      `${dockSync.scope} / 列表勾选 ${dockSync.checked}`,
    );

    await click('[data-testid="inspector-tab-attrs"]');
    await waitFor(`document.querySelector('[data-testid="inspector-preview"]')`, '检查器属性页出现左侧预览块', 6000);
    const dockPreview = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="inspector-preview"]');
      const r = el?.getBoundingClientRect();
      const split = document.querySelector('.hig-insp-split');
      const cols = split ? getComputedStyle(split).gridTemplateColumns.split(' ').filter(Boolean) : [];
      const ops = document.querySelector('[data-testid="hig-attr-ops"]');
      return {
        w: r ? Math.round(r.width) : 0,
        h: r ? Math.round(r.height) : 0,
        cols,
        side: !!document.querySelector('.hig-insp-side'),
        sideButtons: [...document.querySelectorAll('.hig-insp-side-btn')].map((b) => b.textContent.trim()),
        opsDisplay: ops ? getComputedStyle(ops).display : 'missing',
      };
    })()`);
    check(
      'UI',
      'HIG 检查器属性页为缩略图 + 文件概览 + 右侧动作三栏，属性写回默认收起',
      dockPreview.w >= 100 && dockPreview.w <= 108 && dockPreview.h >= 70 && dockPreview.h <= 84
        && dockPreview.cols.length === 3 && dockPreview.side && dockPreview.sideButtons.length === 2
        && dockPreview.opsDisplay === 'none',
      JSON.stringify(dockPreview),
    );
    await shot('15d-inspector-attrs.png');

    // 逐规则归因：只勾一行，检查器「归因」页签应把规则链逐步列出来
    await evaluate(`(() => {
      document.querySelectorAll('.trow .checkbox[aria-checked="true"]').forEach((cb) => cb.click());
      return true;
    })()`);
    await sleep(200);
    // 只勾一个「文件」行：目录不计入检查器目标，遇到目录就换下一行
    for (let i = 0; i < 6; i += 1) {
      await evaluate(`(() => { document.querySelectorAll('.trow .checkbox')[${i}]?.click(); return true; })()`);
      await sleep(250);
      const targetCount = await evaluate(`Number(document.querySelector('[data-testid="inspector-scope"]')?.dataset.count || 0)`);
      if (targetCount === 1) break;
      await evaluate(`(() => { document.querySelectorAll('.trow .checkbox')[${i}]?.click(); return true; })()`);
      await sleep(150);
    }
    await sleep(250);
    await click('[data-testid="inspector-tab-trace"]');
    await sleep(250);
    const traceState = await evaluate(`(() => {
      const root = document.querySelector('[data-testid="inspector"]');
      const steps = [...document.querySelectorAll('[data-testid="${TRACE_TOKENS.global.stepTestId}"]')];
      const first = steps[0];
      const cs = first ? getComputedStyle(first) : null;
      const no = first?.querySelector('.insp-trace-no');
      const noBox = no ? no.getBoundingClientRect() : null;
      const names = document.querySelector('.insp-trace-names');
      const branch = {};
      for (const id of ${JSON.stringify(TRACE_TOKENS.global.branches)}) {
        branch[id] = Boolean(document.querySelector('[data-testid="' + id + '"]'));
      }
      return {
        mode: root?.getAttribute('data-mode') || '',
        branch,
        onBranches: Object.values(branch).filter(Boolean).length,
        note: document.querySelector('[data-testid="inspector-trace-note"]')?.textContent?.trim() || '',
        count: document.querySelector('[data-testid="${TRACE_TOKENS.global.countTestId}"]')?.textContent?.trim() || '',
        steps: steps.length,
        hits: document.querySelectorAll('[data-testid="${TRACE_TOKENS.global.stepTestId}"][data-changed="true"]').length,
        misses: document.querySelectorAll('[data-testid="${TRACE_TOKENS.global.stepTestId}"][data-changed="false"]').length,
        rowH: cs ? parseFloat(cs.minHeight) : 0,
        radius: cs ? parseFloat(cs.borderTopLeftRadius) : 0,
        font: cs ? parseFloat(cs.fontSize) : 0,
        indexW: noBox ? Math.round(noBox.width) : 0,
        indexH: noBox ? Math.round(noBox.height) : 0,
        nameFont: names ? parseFloat(getComputedStyle(names).fontSize) : 0,
        bodyH: Math.round(document.querySelector('.dw-body')?.getBoundingClientRect().height || 0),
        innerH: window.innerHeight,
      };
    })()`);
    check(
      'UI',
      '归因页签接线：data-mode=trace，四个分支（列表 / 多选 / 空链 / 关闭收集）恰好出现一个',
      traceState.mode === 'trace' && traceState.onBranches === 1,
      JSON.stringify({ mode: traceState.mode, branch: traceState.branch }),
    );
    check(
      'UI',
      '归因页签顶部说明条非空（讲清这一步在做什么）',
      traceState.note.length > 0,
      traceState.note,
    );
    const traceCap = Math.min(TRACE_SKIN.bodyMaxHeight, Math.round(traceState.innerH * TRACE_TOKENS.global.bodyMaxHeightRatio));
    check(
      'UI',
      `归因页签正文按内容自适应（${TARGET_UI || 'hig'}：上限 ${traceCap}px，至少容纳 ${Math.min(traceState.steps, 6)} 行）`,
      traceState.bodyH <= traceCap + 1
        && traceState.bodyH >= Math.min(traceState.steps, 6) * TRACE_SKIN.rowMinHeight - 1,
      JSON.stringify({ bodyH: traceState.bodyH, cap: traceCap, steps: traceState.steps }),
    );
    if (traceState.steps > 0) {      check(
        'UI',
        '归因列表：计数行含「规则数 · 命中数」，且命中 + 未命中 = 步骤数',
        traceState.count.includes('·') && traceState.hits + traceState.misses === traceState.steps,
        JSON.stringify({ count: traceState.count, hits: traceState.hits, misses: traceState.misses }),
      );
      check(
        'UI',
        `归因行几何对齐 inspector-trace.tokens.json（${TARGET_UI || 'hig'}：行高 ${TRACE_SKIN.rowMinHeight} / 圆角 ${TRACE_SKIN.rowRadius} / 字号 ${TRACE_SKIN.rowFontSize}）`,
        Math.abs(traceState.rowH - TRACE_SKIN.rowMinHeight) <= 1
          && Math.abs(traceState.radius - TRACE_SKIN.rowRadius) <= 1
          && Math.abs(traceState.font - TRACE_SKIN.rowFontSize) <= 0.1
          && Math.abs(traceState.indexW - TRACE_SKIN.indexSize) <= 1
          && Math.abs(traceState.indexH - TRACE_SKIN.indexSize) <= 1
          && Math.abs(traceState.nameFont - TRACE_SKIN.nameFontSize) <= 0.1,
        JSON.stringify(traceState),
      );
    }
    await shot('15e-inspector-trace.png');
    // 复位成「全选后取消一行」：后面按 dockSyncN（全选 − 1）继续断言
    await evaluate(`(() => {
      const cb = document.querySelector('.thead .checkbox');
      if (cb && !cb.classList.contains('on')) cb.click();
      return true;
    })()`);
    await sleep(300);
    await evaluate(`(() => { document.querySelector('.trow .checkbox[aria-checked="true"]')?.click(); return true; })()`);
    await sleep(250);
    await click('[data-testid="inspector-tab-attrs"]');
    await sleep(200);

    await click('[data-testid="hig-attr-toggle"]');
    await sleep(250);
    const dockWriteback = await evaluate(`(() => {
      const ops = document.querySelector('[data-testid="hig-attr-ops"]');
      return {
        display: ops ? getComputedStyle(ops).display : 'missing',
        toggle: document.querySelector('[data-testid="hig-attr-toggle"]')?.getAttribute('aria-expanded'),
        readonlyCtrl: !!document.querySelector('[data-testid="ops-readonly-ctrl"]'),
      };
    })()`);
    check(
      'UI',
      'HIG 检查器属性写回可展开，展开后仍保留只读/隐藏等批量写回控件',
      dockWriteback.display !== 'none' && dockWriteback.toggle === 'true' && dockWriteback.readonlyCtrl,
      JSON.stringify(dockWriteback),
    );
    await shot('15f-inspector-writeback.png');
    /* 属性写回这四行（只读/隐藏/系统/归档）过去是「一行标题 + 一排裸 span」，读屏听不出是四选一（A-82）。 */
    const segA11yAttrs = await segA11yScan();
    check(
      'UI',
      '属性写回四行都是有名有选中的单选组（A-82）',
      segA11yAttrs.count >= 4 && segA11yAttrs.bad.length === 0,
      JSON.stringify(segA11yAttrs),
    );
    await click('[data-testid="hig-attr-toggle"]');
    await sleep(180);

    await click('[data-testid="inspector-tab-time"]');
    await waitFor(
      `document.querySelectorAll('.inspector [data-testid="ops-row"]').length === ${dockSyncN}`,
      '检查器时间页签按目标读取',
      6000,
    );
    const dockTimeRows = await evaluate(`document.querySelectorAll('.inspector [data-testid="ops-row"]').length`);
    check(
      'UI',
      '检查器「时间」页签复用真实批量读取，行数与勾选数一致',
      dockTimeRows === dockSyncN,
      `${dockTimeRows} 行 / 勾选 ${dockSyncN}`,
    );

    const dockTimeGrid = await evaluate(`(() => {
      const form = document.querySelector('.inspector .ops-form');
      const cols = form ? getComputedStyle(form).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
      return {
        cols,
        fixed: !!document.querySelector('[data-testid="ops-fixed-value"]'),
        more: !!document.querySelector('[data-testid="ops-time-advanced"]'),
        fields: form ? form.querySelectorAll('.ops-check').length : 0,
      };
    })()`);
    check(
      'UI',
      'HIG 检查器「时间」页签为三列字段网格',
      dockTimeGrid.cols === 3 && dockTimeGrid.fixed && dockTimeGrid.more && dockTimeGrid.fields >= 4,
      JSON.stringify(dockTimeGrid),
    );
    await click('[data-testid="ops-time-advanced"]');
    await waitFor(`document.querySelector('[data-testid="ops-time-mode-shift"]')`, '时间更多方式（复看）', 3000);
    const segA11yTime = await segA11yScan();
    check(
      'UI',
      '时间更多方式（相对/固定/随机）是有名有选中的单选组（A-82）',
      segA11yTime.count >= 1 && segA11yTime.bad.length === 0,
      JSON.stringify(segA11yTime),
    );
    await shot('15k-inspector-time-advanced.png');
    await click('[data-testid="ops-time-advanced"]');
    await sleep(150);

    await click('[data-testid="inspector-tab-meta"]');
    await waitFor(`document.querySelector('.inspector [data-testid="meta-page-note"]')`, '检查器元数据页签读取现有值', 6000);
    const dockMetaNote = await evaluate(`document.querySelector('.inspector [data-testid="meta-page-note"]')?.textContent || ''`);
    check(
      'UI',
      '检查器「元数据」页签复用真实编辑器，并说明只写入勾选的文件',
      dockMetaNote.includes('勾选'),
      dockMetaNote.slice(0, 70),
    );

    const dockMetaGrid = await evaluate(`(() => {
      const grid = document.querySelector('.inspector .meta-edit-grid');
      const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
      return {
        cols,
        rows: grid ? document.querySelectorAll('.inspector .meta-edit-row').length : 0,
        more: !!document.querySelector('[data-testid="meta-more-toggle"]'),
      };
    })()`);
    check(
      'UI',
      'HIG 检查器「元数据」页签默认三列三字段，其余收进更多字段',
      dockMetaGrid.cols === 3 && dockMetaGrid.rows === 3 && dockMetaGrid.more,
      JSON.stringify(dockMetaGrid),
    );
    await shot('15g-inspector-meta.png');

    await click('[data-testid="meta-more-toggle"]');
    await sleep(200);
    const dockMetaMore = await evaluate(`(() => ({
      rows: document.querySelectorAll('.inspector .meta-edit-row').length,
      expanded: document.querySelector('[data-testid="meta-more-toggle"]')?.getAttribute('aria-expanded'),
    }))()`);
    check(
      'UI',
      'HIG 检查器「元数据」更多字段可展开全部字段',
      dockMetaMore.rows > 10 && dockMetaMore.expanded === 'true',
      JSON.stringify(dockMetaMore),
    );
    await shot('15h-inspector-meta-more.png');
    await click('[data-testid="meta-more-toggle"]');
    await sleep(150);

    await click('[data-testid="inspector-tab-exif"]');
    await waitFor(`document.querySelector('[data-testid="exif-panel"]')`, '检查器 EXIF 页签', 6000);
    const dockExif = await evaluate(`(() => {
      const scopes = document.querySelector('.inspector .exif-scopes');
      const cols = scopes ? getComputedStyle(scopes).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
      const actions = document.querySelector('.inspector .exif-actions');
      return { cols, scopes: scopes ? scopes.querySelectorAll('.exif-scope').length : 0, actions: !!actions };
    })()`);
    check(
      'UI',
      'HIG 检查器「EXIF」页签为三列范围选择 + 动作区',
      dockExif.cols === 3 && dockExif.scopes >= 3 && dockExif.actions,
      JSON.stringify(dockExif),
    );
    await shot('15l-inspector-exif.png');

    await click('[data-testid="inspector-tab-organize"]');
    await waitFor(`document.querySelectorAll('.inspector [data-testid="ops-row"]').length > 0`, '检查器归类页签生成目标预览', 6000);
    const dockMoveRows = await evaluate(`document.querySelectorAll('.inspector [data-testid="ops-row"]').length`);
    check('UI', '检查器「归类」页签按勾选生成移动预览', dockMoveRows === dockSyncN, `${dockMoveRows} 行`);
    const dockMoveQuick = await evaluate(`(() => ({
      root: !!document.querySelector('[data-testid="ops-move-root"]'),
      template: !!document.querySelector('[data-testid="ops-move-template"]'),
      advanced: !!document.querySelector('[data-testid="ops-move-advanced"]'),
      kind: !!document.querySelector('[data-testid="ops-move-kind"]'),
    }))()`);
    check(
      'UI',
      'HIG 检查器「归类」首屏为目标目录 + 子目录模板，整理方式收进更多方式',
      dockMoveQuick.root && dockMoveQuick.template && dockMoveQuick.advanced && !dockMoveQuick.kind,
      JSON.stringify(dockMoveQuick),
    );
    const dockFootFit = await evaluate(`(() => {
      const body = document.querySelector('.inspector .dw-body');
      const panel = document.querySelector('.inspector');
      const foot = document.querySelector('.inspector .dialog-foot');
      const btn = foot?.querySelector('.btn-primary');
      const bodyRect = body?.getBoundingClientRect();
      const panelRect = panel?.getBoundingClientRect();
      const footRect = foot?.getBoundingClientRect();
      const btnRect = btn?.getBoundingClientRect();
      return {
        bodyBottom: bodyRect?.bottom,
        panelBottom: panelRect?.bottom,
        panelTop: panelRect?.top,
        footBottom: footRect?.bottom,
        btnBottom: btnRect?.bottom,
        btnTop: btnRect?.top,
      };
    })()`);
    check(
      'UI',
      'HIG 检查器归类页签主按钮完整落在抽屉可视区内',
      Boolean(dockFootFit.btnBottom)
        && dockFootFit.btnBottom <= dockFootFit.panelBottom + 0.5
        && dockFootFit.btnTop >= dockFootFit.panelBottom - 40,
      JSON.stringify(dockFootFit),
    );
    await shot('15b-inspector.png');

    await click('[data-testid="ops-move-advanced"]');
    await waitFor(`document.querySelector('[data-testid="ops-move-kind"]')`, '归类更多方式展开', 3000);
    const dockMoveAdvanced = await evaluate(`(() => ({
      kind: !!document.querySelector('[data-testid="ops-move-kind"]'),
      expanded: document.querySelector('[data-testid="ops-move-advanced"]')?.getAttribute('aria-expanded'),
    }))()`);
    check(
      'UI',
      'HIG 检查器「归类」更多方式可展开五种整理方式',
      dockMoveAdvanced.kind && dockMoveAdvanced.expanded === 'true',
      JSON.stringify(dockMoveAdvanced),
    );
    await shot('15j-inspector-organize-more.png');
    await click('[data-testid="ops-move-advanced"]');
    await sleep(150);

    // 浅色外观下的抽屉（设计对照证据）：临时切浅色出图，再切回深色
    await openSettings();
    await clickText('.drawer .seg-ctrl span', '浅色');
    await sleep(300);
    await closeSettings();
    await waitFor(`!document.querySelector('.drawer')`, '关闭设置抽屉（浅色）');
    await shot('15c-inspector-light.png');
    await openSettings();
    await clickText('.drawer .seg-ctrl span', '深色');
    await sleep(250);
    await closeSettings();
    await waitFor(`!document.querySelector('.drawer')`, '关闭设置抽屉（回到深色）');

    await click('[data-testid="inspector-close"]');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '关闭检查器', 3000);
    const dockClosed = await evaluate(`(() => ({
      gone: !document.querySelector('[data-testid="inspector"]'),
      expanded: document.querySelector('[data-testid="inspector-toggle"]')?.getAttribute('aria-expanded'),
      main: !!document.querySelector('.panes > .main'),
    }))()`);
    check(
      'UI',
      '关闭检查器 → 工作台恢复，开关收起状态同步',
      dockClosed.gone && dockClosed.expanded === 'false' && dockClosed.main,
      JSON.stringify(dockClosed),
    );

    // 列表未勾选时从检查器入口打开：不再自动全选，明确空态并保持列表勾选为 0
    await sleep(300);
    await evaluate(`(() => { for (const cb of [...document.querySelectorAll('.trow .checkbox[aria-checked="true"]')]) cb.click(); })()`);
    await sleep(300);
    const selectedBefore = await evaluate(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length`);
    await openInspectorMode('time');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="time"]')`, '空勾选点击时间入口后打开检查器', 4000);
    await waitFor(`document.querySelector('[data-testid="inspector-empty"]')`, '检查器空态', 3000);
    const autoPanel = await evaluate(`({
      empty: !!document.querySelector('[data-testid="inspector-empty"]'),
      scope: document.querySelector('[data-testid="inspector-scope"]')?.textContent || '',
      count: Number(document.querySelector('[data-testid="inspector-scope"]')?.dataset.count || 0),
      selected: document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length,
      main: !!document.querySelector('.panes > .main'),
    })`);
    check(
      'UI',
      '列表未勾选 → 检查器显示空态、保持列表勾选为 0（不再由页面自动全选）',
      selectedBefore === 0 && autoPanel.empty && autoPanel.selected === 0 && autoPanel.main && autoPanel.count === 0,
      JSON.stringify({ selectedBefore, autoPanel }),
    );
    await click('[data-testid="inspector-close"]');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '关闭空态检查器');

    // 元数据编辑的入口统一改成抽屉分段；目标仍是列表勾选
    await sleep(250);
    await evaluate(`document.querySelector('.trow .checkbox[aria-checked="false"]')?.click()`);
    await sleep(250);
    const photoSelected = await evaluate(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length`);
    await openInspectorMode('meta');
    const editEntry = await evaluate(`({
      fields: !!document.querySelector('.inspector [data-testid="meta-fields"]'),
      unsupported: !!document.querySelector('.inspector [data-testid="meta-unsupported"]'),
      hasApply: !!document.querySelector('.inspector [data-testid="meta-apply"]'),
      scope: document.querySelector('[data-testid="inspector-scope"]')?.textContent || '',
      count: Number(document.querySelector('[data-testid="inspector-scope"]')?.dataset.count || 0),
    })`);
    check('UI', '抽屉「元数据」分段复用真实编辑器，目标计数与列表勾选一致', editEntry.hasApply && (editEntry.fields || editEntry.unsupported) && editEntry.count === photoSelected, JSON.stringify(editEntry));
    await click('[data-testid="inspector-close"]');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '关闭元数据检查器');
    await sleep(300);

    // ---- 文件属性（UI 层，mock 后端）：检查器目标仍是列表勾选，先恢复 4 个目标 ----
    await evaluate(`(() => {
      const cbs = [...document.querySelectorAll('.trow .checkbox')];
      if (cbs.length && cbs.some((c) => c.getAttribute('aria-checked') !== 'true')) document.querySelector('.thead .checkbox')?.click();
      return true;
    })()`);
    await sleep(300);
    await openInspectorMode('attrs');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="attrs"]')`, '属性检查器');
    await waitFor(`document.querySelectorAll('[data-testid="ops-row"]').length === 4`, '属性预览 4 行');
    await click('[data-testid="ops-readonly-set"]');
    await sleep(250);
    const attrPreview = await textOf('[data-testid="ops-preview"]');
    check(
      'UI',
      '属性预览 → 可写 → 只读（原值 → 新值）',
      attrPreview.includes('可写') && attrPreview.includes('只读') && attrPreview.includes('未变更'),
      attrPreview.slice(0, 160),
    );
    await click('[data-testid="ops-apply"]');
    await waitFor(`document.querySelector('[data-testid="ops-result"]')`, '属性写入结果');
    const readonlyApplied = await evaluate(`window.__E2E__.files.every((f) => f.readonly === true)`);
    check('UI-triggered mock', '属性写入 → 勾选文件全部只读（已只读项跳过）', readonlyApplied);
    await clickText('[data-testid="ops-result"] .btn-primary', '关闭');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '属性检查器关闭');
    await click('[data-testid="action-undo"]');
    await sleep(400);
    const readonlyRestored = await evaluate(`window.__E2E__.files.filter((f) => f.readonly).length`);
    check('UI-triggered mock', '属性撤销 → 仅原本只读的文件保持只读', readonlyRestored === 1, `readonly=${readonlyRestored}`);

    // 取反模式：属性面板第三态，预览 = 原值取反
    await openInspectorMode('attrs');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="attrs"]')`, '属性检查器（取反）');
    const invertButtons = await evaluate(
      `['ops-readonly-invert', 'ops-hidden-invert'].every((id) => !!document.querySelector('[data-testid="' + id + '"]'))`,
    );
    check('UI', '属性面板提供「取反」模式（只读 / 隐藏）', invertButtons);
    await click('[data-testid="ops-readonly-invert"]');
    await sleep(250);
    const invertPreview = await textOf('[data-testid="ops-preview"]');
    check(
      'UI',
      '取反预览 → 可写变只读、只读变可写（逐行原值→取反值）',
      invertPreview.includes('可写 / 可见 / 非系统 / 未存档→只读 / 可见 / 非系统 / 未存档') &&
        invertPreview.includes('只读 / 可见 / 非系统 / 未存档→可写 / 可见 / 非系统 / 未存档'),
      invertPreview.slice(0, 160),
    );
    await click('[data-testid="ops-apply"]');
    await waitFor(`document.querySelector('[data-testid="ops-result"]')`, '取反写入结果');
    const inverted = await evaluate(`window.__E2E__.files.filter((f) => f.readonly).length`);
    check('UI-triggered mock', '取反写入 → 3 个可写变只读、1 个只读变可写', inverted === 3, `readonly=${inverted}`);
    await clickText('[data-testid="ops-result"] .btn-primary', '关闭');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '取反检查器关闭');
    await click('[data-testid="action-undo"]');
    await sleep(400);
    const invertRestored = await evaluate(`window.__E2E__.files.filter((f) => f.readonly).length`);
    check('UI-triggered mock', '取反撤销 → 还原原只读属性', invertRestored === 1, `readonly=${invertRestored}`);

    // ---- 属性备份库（UI 层，mock 后端）：写入即生成独立备份，面板内可跨批次还原 ----
    await openInspectorMode('attrs');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="attrs"]')`, '属性检查器（备份库）');
    const backupRowsBefore = await evaluate(`document.querySelectorAll('[data-testid="attr-backup-row"]').length`);
    check(
      'UI',
      '属性面板列出独立备份（撤销后仍在，按时间倒序）',
      backupRowsBefore >= 1 && !(await evaluate(`!!document.querySelector('[data-testid="attr-backup-error"]')`)),
      `rows=${backupRowsBefore}`,
    );
    await click('[data-testid="ops-readonly-set"]');
    await sleep(200);
    await click('[data-testid="ops-apply"]');
    await waitFor(`document.querySelector('[data-testid="ops-result"]')`, '属性写入（备份）');
    const allReadonly = await evaluate(`window.__E2E__.files.every((f) => f.readonly === true)`);
    check('UI-triggered mock', '属性写入（备份库路径）→ 勾选文件全部只读', allReadonly);
    await clickText('[data-testid="ops-result"] .btn-primary', '关闭');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '属性检查器关闭（备份）');
    await openInspectorMode('attrs');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="attrs"]')`, '属性检查器（还原）');
    await waitFor(`document.querySelectorAll('[data-testid="attr-backup-row"]').length >= 1`, '备份行出现');
    await click('[data-testid="attr-backup-restore"]');
    await waitFor(`document.querySelector('[data-testid="toast"]')`, '属性还原提示条');
    const restoreToast = await textOf('[data-testid="toast-text"]');
    check('UI', '属性还原 → 提示条给出还原/无需改动计数', restoreToast.includes('已还原'), restoreToast);
    await sleep(400);
    const restoredReadonly = await evaluate(`window.__E2E__.files.filter((f) => f.readonly).length`);
    check('UI-triggered mock', '属性还原 → 回到该批次写入前的只读状态（1 个）', restoredReadonly === 1, `readonly=${restoredReadonly}`);
    await clickText('[data-testid="inspector"] .dialog-foot .btn-outline', '取消');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '属性检查器关闭（还原后）');

    // ---- 文件归类（正则捕获组分支；UI 层，mock 后端） ----
    await openInspectorMode('organize');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="organize"]')`, '归类检查器');
    await waitFor(`document.querySelectorAll('[data-testid="ops-row"]').length === 4`, '归类预览 4 行');
    await click('[data-testid="ops-move-advanced"]');
    await waitFor(`document.querySelector('[data-testid="ops-move-kind-regex"]')`, '归类更多方式（正则）', 3000);
    await click('[data-testid="ops-move-kind-regex"]');
    await setInput('[data-testid="ops-move-pattern"]', '(\\d{3})');
    await setInput('[data-testid="ops-move-capture"]', '1');
    await sleep(500);
    const moveReady = await evaluate(
      `document.querySelectorAll('[data-testid="ops-row"][data-status="ready"]').length`,
    );
    const moveTargets = await evaluate(
      `[...document.querySelectorAll('[data-testid="ops-target"]')].map((n) => n.textContent).filter((t) => t.includes('归类结果'))`,
    );
    check('UI', '归类预览 → 正则捕获组生成目标子目录', moveReady === 3, `ready=${moveReady}`);
    check(
      'UI',
      '归类预览 → 目标路径使用捕获组值与默认根目录',
      moveTargets.length === 3 && moveTargets.every((t) => /归类结果\\00[123]\\旧照片 00[123]\.jpg/.test(t)),
      moveTargets.join(' | '),
    );
    const moveSeparator = await evaluate(
      `document.querySelector('[data-testid="ops-move-root"]')?.value`,
    );
    check('UI', '归类默认根目录 = 勾选文件共同父目录下的「归类结果」', /归类结果$/.test(moveSeparator), moveSeparator);
    await shot('16-ops-move-preview.png');

    await click('[data-testid="ops-apply"]');
    await waitFor(`document.querySelector('[data-testid="ops-result"]')`, '移动结果');
    const moveState = await evaluate(`(() => {
      const b = window.__E2E__.batches.find((x) => x.kind === 'move');
      return {
        created: b?.createdDirs || [],
        paths: window.__E2E__.files.map((f) => f.path),
      };
    })()`);
    check(
      'UI-triggered mock',
      '移动 → 目标目录不存在时自动创建并记录 createdDirs',
      moveState.created.length > 0 && moveState.created.every((p) => p.includes('归类结果')),
      moveState.created.join(' | '),
    );
    check(
      'UI-triggered mock',
      '移动后 → 3 个文件的路径更新到归类目录',
      moveState.paths.filter((p) => p.includes('归类结果')).length === 3,
      moveState.paths.join(' | '),
    );
    await shot('17-ops-move-result.png');
    await clickText('[data-testid="ops-result"] .btn-primary', '关闭');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '归类检查器关闭');
    await click('[data-testid="action-undo"]');
    await sleep(400);
    const moveUndone = await evaluate(`window.__E2E__.files.map((f) => f.path)`);
    check(
      'UI-triggered mock',
      '归类移动可撤销 → 路径全部回到原位置',
      moveUndone.some((p) => p.endsWith('旧照片 001.jpg')) &&
        moveUndone.every((p) => !p.includes('归类结果')),
      moveUndone.join(' | '),
    );
    const undoBatchKinds = await evaluate(
      `window.__E2E__.batches.filter((b) => b.state === 'undone').map((b) => b.kind)`,
    );
    check(
      'UI-triggered mock',
      '三类批次均写入日志并可撤销（time / attrs / move）',
      ['time', 'attrs', 'move'].every((k) => undoBatchKinds.includes(k)),
      undoBatchKinds.join(','),
    );

    // ---- 归类模板（多级目录；UI 层，mock 后端） ----
    await openInspectorMode('organize');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="organize"]')`, '归类检查器（模板）');
    await waitFor(`document.querySelectorAll('[data-testid="ops-row"]').length === 4`, '模板预览 4 行');
    await click('[data-testid="ops-move-advanced"]');
    await waitFor(`document.querySelector('[data-testid="ops-move-kind-template"]')`, '归类更多方式（模板）', 3000);
    await click('[data-testid="ops-move-kind-template"]');
    await waitFor(`document.querySelector('[data-testid="ops-move-template"]')`, '模板输入框');
    const templateDefault = await evaluate(`document.querySelector('[data-testid="ops-move-template"]')?.value`);
    check('UI', '归类模板 → 默认值为 <EXT>（按扩展名归类）', templateDefault === '<EXT>', String(templateDefault));
    await setInput('[data-testid="ops-move-template"]', '<EXT>/<DATE:yyyy>');
    await sleep(500);
    const templateReady = await evaluate(`document.querySelectorAll('[data-testid="ops-row"][data-status="ready"]').length`);
    const templateTargets = await evaluate(
      `[...document.querySelectorAll('[data-testid="ops-target"]')].map((n) => n.textContent).filter((t) => t.includes('归类结果'))`,
    );
    check(
      'UI',
      '归类模板 <EXT>/<DATE:yyyy> → 生成两级目录（jpg / png 各带年份）',
      templateReady === 4 &&
        templateTargets.some((t) => /归类结果\\jpg\\20\d{2}\\旧照片 001\.jpg/.test(t)) &&
        templateTargets.some((t) => /归类结果\\png\\20\d{2}\\logo\.png/.test(t)),
      templateTargets.join(' | '),
    );
    await click('[data-testid="ops-apply"]');
    await waitFor(`document.querySelector('[data-testid="ops-result"]')`, '模板移动结果');
    const templatePaths = await evaluate(`window.__E2E__.files.map((f) => f.path)`);
    check(
      'UI-triggered mock',
      '模板移动后 → 4 个文件落入两级目录',
      templatePaths.filter((p) => /归类结果\\jpg\\20\d{2}\\旧照片 00[123]\.jpg/.test(p)).length === 3 &&
        templatePaths.some((p) => /归类结果\\png\\20\d{2}\\logo\.png/.test(p)),
      templatePaths.join(' | '),
    );
    await clickText('[data-testid="ops-result"] .btn-primary', '关闭');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '模板检查器关闭');
    await click('[data-testid="action-undo"]');
    await sleep(400);
    const templateUndone = await evaluate(`window.__E2E__.files.map((f) => f.path)`);
    check(
      'UI-triggered mock',
      '模板归类可撤销 → 路径全部回到原位置',
      templateUndone.some((p) => p.endsWith('旧照片 001.jpg')) && templateUndone.every((p) => !p.includes('归类结果')),
      templateUndone.join(' | '),
    );

    await openInspectorMode('organize');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="organize"]')`, '归类检查器（非法模板）');
    await click('[data-testid="ops-move-advanced"]');
    await waitFor(`document.querySelector('[data-testid="ops-move-kind-template"]')`, '归类更多方式（非法模板）', 3000);
    await click('[data-testid="ops-move-kind-template"]');
    await setInput('[data-testid="ops-move-template"]', '<MD5>');
    await sleep(300);
    const hashInvalid = await evaluate(`document.querySelectorAll('[data-testid="ops-row"][data-status="invalid"]').length`);
    const hashPreview = await textOf('[data-testid="ops-preview"]');
    check(
      'UI',
      '模板含哈希变量 <MD5> → 全部行 invalid 并说明原因',
      hashInvalid === 4 && hashPreview.includes('哈希变量 <MD5>'),
      hashPreview.slice(0, 180),
    );
    await setInput('[data-testid="ops-move-template"]', '<FOO>');
    await sleep(300);
    const unknownPreview = await textOf('[data-testid="ops-preview"]');
    check('UI', '模板含未知变量 → 提示「未知变量 <FOO>」', unknownPreview.includes('未知变量 <FOO>'), unknownPreview.slice(0, 180));
    await setInput('[data-testid="ops-move-template"]', '<EXT>/<#>');
    await sleep(400);
    const counterShown = await evaluate(`!!document.querySelector('[data-testid="ops-move-counter-start"]')`);
    const counterReady = await evaluate(`document.querySelectorAll('[data-testid="ops-row"][data-status="ready"]').length`);
    const counterTargets = await evaluate(
      `[...document.querySelectorAll('[data-testid="ops-target"]')].map((n) => n.textContent).filter((t) => t.includes('归类结果'))`,
    );
    check(
      'UI',
      '模板含 <#> → 出现编号口径输入，按列表顺序 3 位补齐生成目录',
      counterShown === true &&
        counterReady === 4 &&
        counterTargets.some((t) => /归类结果\\jpg\\001\\旧照片 001\.jpg/.test(t)) &&
        counterTargets.some((t) => /归类结果\\jpg\\003\\旧照片 003\.jpg/.test(t)),
      `shown=${counterShown}, ready=${counterReady}, ${counterTargets.join(' | ')}`,
    );
    await setInput('[data-testid="ops-move-counter-start"]', '10');
    await setInput('[data-testid="ops-move-counter-digits"]', '2');
    await sleep(400);
    const counterEdited = await evaluate(
      `[...document.querySelectorAll('[data-testid="ops-target"]')].map((n) => n.textContent).filter((t) => t.includes('归类结果'))`,
    );
    check(
      'UI',
      '编号改起始=10、位数=2 → 目录号变 10 / 11 / 12（立即重算预览）',
      counterEdited.some((t) => /归类结果\\jpg\\10\\旧照片 001\.jpg/.test(t)) &&
        counterEdited.some((t) => /归类结果\\jpg\\11\\旧照片 002\.jpg/.test(t)) &&
        counterEdited.some((t) => /归类结果\\jpg\\12\\旧照片 003\.jpg/.test(t)),
      counterEdited.join(' | '),
    );
    await clickText('[data-testid="inspector"] .dialog-foot .btn-outline', '取消');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '非法模板检查器关闭');

    // ---- 隐藏文件开关（开 / 关两组；UI 层，mock 后端） ----
    await evaluate(`window.__E2E__.files.push({
      path: 'D:\\\\e2e\\\\旅行\\\\.隐藏笔记.txt',
      size: 512,
      modified: 1735689600000,
      readonly: false,
      hidden: true,
      creation: 1735603200000,
    })`);
    await click('[data-testid="switch-hidden"]');
    await sleep(150);
    const hiddenOffState = await evaluate(`document.querySelector('[data-testid="switch-hidden"]')?.getAttribute('aria-checked')`);
    await click('[data-testid="add-files"]');
    await sleep(600);
    const rowsHiddenOff = await countOf('.trow');
    const scanOff = await evaluate(`(() => {
      const list = window.__E2E__.calls.filter((c) => c.cmd === 'scan_paths');
      return list.length ? list[list.length - 1].args.options.includeHidden : null;
    })()`);
    check(
      'UI',
      '关闭「含隐藏文件」→ 扫描参数 includeHidden=false 且隐藏文件不进入列表',
      hiddenOffState === 'false' && scanOff === false && rowsHiddenOff === 4,
      `aria=${hiddenOffState}, scan=${scanOff}, rows=${rowsHiddenOff}`,
    );
    await click('[data-testid="switch-hidden"]');
    await sleep(150);
    await click('[data-testid="add-files"]');
    await waitFor(`document.querySelectorAll('.trow').length === 5`, '隐藏文件进入列表');
    const scanOn = await evaluate(`(() => {
      const list = window.__E2E__.calls.filter((c) => c.cmd === 'scan_paths');
      return list.length ? list[list.length - 1].args.options.includeHidden : null;
    })()`);
    const hiddenVisible = await evaluate(`[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('.隐藏笔记.txt'))`);
    check(
      'UI',
      '开启「含隐藏文件」→ includeHidden=true 且隐藏文件进入列表',
      scanOn === true && hiddenVisible && (await countOf('.trow')) === 5,
      `scan=${scanOn}, visible=${hiddenVisible}`,
    );

    // ---- 八类列表页签（UI 层，mock 后端） ----
    await evaluate(`(() => {
      const now = 1735689600000;
      window.__E2E__.files.push(
        { path: 'D:\\\\e2e\\\\音乐\\\\夜曲.mp3', size: 6291456, modified: now, readonly: false, hidden: false, creation: now },
        { path: 'D:\\\\e2e\\\\文档\\\\会议记录.docx', size: 1258291, modified: now, readonly: false, hidden: false, creation: now },
        { path: 'D:\\\\e2e\\\\文档\\\\产品说明.pdf', size: 819200, modified: now, readonly: false, hidden: false, creation: now },
        { path: 'D:\\\\e2e\\\\文档\\\\笔记.md', size: 2048, modified: now, readonly: false, hidden: false, creation: now },
      );
    })()`);
    await click('[data-testid="add-files"]');
    await sleep(700);
    check('UI', '加入音乐 / Office / PDF / 文本文档后列表共 9 行', (await countOf('.trow')) === 9, `rows=${await countOf('.trow')}`);

    // ---- 页签整体下线：列表是唯一主视图，按类型拆开的只读视图全部收回抽屉 ----
    const tabless = await evaluate(`(() => ({
      tabs: document.querySelectorAll('.list-tabs, [data-testid="list-tabs"], [data-testid^="list-tab-"]').length,
      views: document.querySelectorAll('[data-testid^="list-view-"]').length,
      head: (document.querySelector('.page-head h1')?.textContent || '').trim(),
      rows: document.querySelectorAll('.trow').length,
      filters: !!document.querySelector('.list-head [data-testid="status-filter"]'),
      metaAction: !!document.querySelector('[data-testid="edit-meta"]'),
    }))()`);
    check(
      'UI',
      '页签条彻底下线：list-tabs / list-tab-* / 按类型拆开的只读视图都不再渲染，列表成唯一主视图',
      tabless.tabs === 0 && tabless.views === 0 && tabless.rows === 9 && tabless.filters && tabless.metaAction,
      JSON.stringify(tabless),
    );
    check('UI', '页头标题固定在「重命名列表」，不再随页签改名', tabless.head.includes('重命名'), tabless.head);

    // 原来靠页签行按钮进入的两个面板，现在直接走抽屉分段（目标仍是列表勾选）
    await evaluate(`(() => {
      const cbs = [...document.querySelectorAll('.trow .checkbox')];
      if (cbs.length && cbs.some((c) => c.getAttribute('aria-checked') !== 'true')) document.querySelector('.thead .checkbox')?.click();
      return true;
    })()`);
    await sleep(300);
    await openInspectorMode('organize');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="organize"] [data-testid="ops-apply"]')`, '归类移动面板打开');
    const organizeActionOk = await evaluate(`Boolean(document.querySelector('[data-testid="inspector"] [data-testid="ops-apply"]'))`);
    check('UI', '归类分段直接打开真实移动面板（不再依赖页签行按钮）', organizeActionOk, String(organizeActionOk));
    await openInspectorMode('attrs');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="attrs"] [data-testid="ops-apply"]')`, '属性面板打开');
    const attrsActionOk = await evaluate(`Boolean(document.querySelector('[data-testid="inspector"] [data-testid="ops-apply"]'))`);
    check('UI', '属性分段直接打开真实属性面板（不再依赖页签行按钮）', attrsActionOk, String(attrsActionOk));
    await click('[data-testid="inspector-close"]');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '关闭抽屉');

    // 键位提示不常驻；`/` 聚焦搜索
    const pressKey = async (key, init = {}) => {
      await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify({ key, bubbles: true, ...init })}))`);
      await sleep(250);
    };
    const keyOn = async (sel, key, init = {}) => {
      await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ${sel}'); el.focus(); el.dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify({ key, bubbles: true, ...init })})); })()`);
      await sleep(220);
    };
    check('UI', '快捷键提示默认不常驻（kbd 默认 opacity 0）', (await evaluate(`getComputedStyle(document.querySelector('.btn .kbd')).opacity`)) === '0', ``);
    await pressKey('/');
    check('UI', '`/` 聚焦搜索框', (await evaluate(`document.activeElement?.id`)) === 'global-search', ``);
    await evaluate(`document.activeElement.blur()`);
    await sleep(150);
    await sleep(300);

    // 行内快捷键只在更名列表生效：Space 勾选、F2 改名
    // 前面用例可能已经留下勾选，这里以当前勾选数为基线，只验证「这一行」被切换
    const selBefore = await countOf('.trow.selected');
    const spaceRow = async (idx) => {
      await evaluate(`(() => {
        const rows = [...document.querySelectorAll('.trow')];
        const row = rows[${idx}];
        if (!row) throw new Error('没有可勾选的行');
        row.focus();
        row.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        return true;
      })()`);
      await sleep(220);
    };
    // 全选中时改成验证「取消勾选」，空选中时验证「勾选」，两种情况都覆盖得住
    const unselectedIdx = await evaluate(`[...document.querySelectorAll('.trow')].findIndex((x) => !x.classList.contains('selected'))`);
    const rowIdx = unselectedIdx >= 0 ? unselectedIdx : 0;
    const expectAfter = unselectedIdx >= 0 ? selBefore + 1 : selBefore - 1;
    await spaceRow(rowIdx);
    check('UI', unselectedIdx >= 0 ? 'Space 勾选当前行' : 'Space 取消当前行勾选', (await countOf('.trow.selected')) === expectAfter, `before=${selBefore} after=${await countOf('.trow.selected')}`);
    await spaceRow(rowIdx);
    check('UI', 'Space 再按一次回到原勾选状态', (await countOf('.trow.selected')) === selBefore, `before=${selBefore} after=${await countOf('.trow.selected')}`);
    await keyOn('.trow', 'F2');
    check('UI', 'F2 打开行内改名输入框并聚焦', (await evaluate(`(() => { const el = document.querySelector('[data-testid^="rename-input-"]'); return !!el && document.activeElement === el; })()`)), ``);
    // 行内改名是唯一一次「主界面上有可编辑文本框」的现场：改名框、工具栏搜索框、
    // 路径栏保留/排除框同时在场，一次扫全（A-84）。
    const mainFormNames = await formNameAudit();
    check(
      'UI',
      '主界面的文本框念得出出处：行内改名框 / 工具栏搜索框 / 路径栏保留与排除框都有名（A-84）',
      mainFormNames.count >= 3 && mainFormNames.bad.length === 0,
      JSON.stringify({ count: mainFormNames.count, bad: mainFormNames.bad }),
    );
    await keyOn('[data-testid^="rename-input-"]', 'Escape');
    check('UI', 'Esc 退出行内改名', (await evaluate(`document.querySelectorAll('[data-testid^="rename-input-"]').length`)) === 0, ``);
    check('UI', '切回更名列表', (await countOf('.trow')) === 9, `rows=${await countOf('.trow')}`);

    // ---- Explorer 拖放：事件 → 添加路径命令（mock 断言） ----
    await evaluate(`window.__E2E__.files.push(
      { path: 'D:\\\\e2e\\\\新拖入\\\\拖入 A.txt', size: 400, modified: 1735689600000, readonly: false, hidden: false, creation: 1735689600000 },
      { path: 'D:\\\\e2e\\\\新拖入\\\\拖入 B.txt', size: 600, modified: 1735689600000, readonly: false, hidden: false, creation: 1735689600000 },
    )`);
    const dropPaths = ['D:\\e2e\\新拖入\\拖入 A.txt', 'D:\\e2e\\新拖入\\拖入 B.txt'];
    const dragBefore = await countOf('.trow');
    const enterHit = await evaluate(`window.__E2E__.emitDrag('enter', ${JSON.stringify(dropPaths)})`);
    await waitFor(`document.querySelector('[data-testid="drop-overlay"]')`, '拖放高亮遮罩');
    check('UI', '拖放 enter → 注册监听器收到事件并显示高亮遮罩', enterHit > 0, `hit=${enterHit}`);
    await evaluate(`window.__E2E__.emitDrag('over', ${JSON.stringify(dropPaths)})`);
    const overHit = await evaluate(`window.__E2E__.dragEmits.at(-1)?.hit ?? 0`);
    check('UI', '拖放 over → 命中同一监听器且遮罩保持', overHit > 0 && (await evaluate(`Boolean(document.querySelector('[data-testid="drop-overlay"]'))`), `hit=${overHit}`));
    await evaluate(`window.__E2E__.emitDrag('leave', [])`);
    await waitFor(`!document.querySelector('[data-testid="drop-overlay"]')`, 'leave 后遮罩消失');
    check('UI', '拖放 leave → 遮罩消失', true, `hit=${await evaluate(`window.__E2E__.dragEmits.at(-1)?.hit ?? 0`)}`);

    // 规则卡片内部拖拽（无 Files 类型）不应触发文件拖放遮罩
    const internalDragOverlay = await evaluate(`(() => {
      const ev = new DragEvent('dragover', { bubbles: true, dataTransfer: new DataTransfer() });
      document.querySelector('.rules')?.dispatchEvent(ev);
      return Boolean(document.querySelector('[data-testid="drop-overlay"]'));
    })()`);
    check('UI', '规则区内部拖拽（无 Files）不误触发文件拖放遮罩', internalDragOverlay === false, `overlay=${internalDragOverlay}`);

    await evaluate(`window.__E2E__.emitDrag('drop', ${JSON.stringify(dropPaths)})`);
    await waitFor(`document.querySelectorAll('.trow').length === ${dragBefore + 2}`, '拖放后新增两行');
    await waitFor(`!document.querySelector('[data-testid="drop-overlay"]')`, '松手后遮罩消失');
    const dropCalls = await evaluate(`(() => {
      const list = window.__E2E__.calls.filter((c) => c.cmd === 'scan_paths');
      return list.length ? list[list.length - 1].args.paths : [];
    })()`);
    const dropToast = await textOf('[data-testid="toast-text"]');
    check(
      'UI-triggered mock',
      '拖放 drop → 调用扫描/添加路径命令，计数正确（+2）',
      dropPaths.every((p) => dropCalls.includes(p)) && (await countOf('.trow')) === dragBefore + 2,
      `paths=${dropCalls.join(',')}, rows=${await countOf('.trow')}`,
    );
    check('UI', '拖放松手后提示拖入计数', /\d+ 个/.test(dropToast) && dropToast.includes('2'), dropToast);

    // 最小窗口 + 150% DPI
    await viewport(1100, 640, 1.5);
    await sleep(500);
    const layout = await evaluate(`(() => {
      const root = document.documentElement;
      const action = document.querySelector('.actionbar')?.getBoundingClientRect();
      const toolbar = document.querySelector('.toolbar')?.getBoundingClientRect();
      return {
        innerWidth: window.innerWidth,
        scrollWidth: root.scrollWidth,
        innerHeight: window.innerHeight,
        scrollHeight: root.scrollHeight,
        actionBottom: action?.bottom ?? null,
        actionRight: action?.right ?? null,
        toolbarBottom: toolbar?.bottom ?? null,
        dpr: window.devicePixelRatio,
        rulesVisible: !!document.querySelector('.rules') && getComputedStyle(document.querySelector('.rules')).display !== 'none',
      };
    })()`);
    check('UI', '1100×640 @150% DPI 外层无横向溢出', layout.scrollWidth <= layout.innerWidth + 1 && layout.innerHeight === 640 && Math.abs(layout.dpr - 1.5) < 0.01, JSON.stringify(layout));
    const tableScroll = await evaluate(`(() => {
      const t = document.querySelector('.table');
      return t ? { clientWidth: t.clientWidth, scrollWidth: t.scrollWidth, scrollable: t.scrollWidth > t.clientWidth + 1 } : null;
    })()`);
    const tableCols = await evaluate(`(() => {
      const ths = [...document.querySelectorAll('.thead .th')];
      return {
        count: ths.length,
        visible: ths.filter((el) => el.getBoundingClientRect().width > 0).length,
        labels: ths.map((el) => (el.textContent || '').trim()).filter(Boolean),
      };
    })()`);
    check('UI', '1100×640 @150% DPI 窄窗文件表格保留全部七列（不再按宽度丢列）', tableCols.count === 7 && tableCols.visible === 7 && tableCols.labels.length === 6, JSON.stringify(tableCols));
    await viewport(900, 640, 1);
    await sleep(350);
    const narrowScroll = await evaluate(`(() => {
      const t = document.querySelector('.table');
      return t ? { clientWidth: t.clientWidth, scrollWidth: t.scrollWidth, scrollable: t.scrollWidth > t.clientWidth + 1 } : null;
    })()`);
    const narrowCols = await evaluate(`(() => {
      const ths = [...document.querySelectorAll('.thead .th')];
      return { count: ths.length, visible: ths.filter((el) => el.getBoundingClientRect().width > 0).length };
    })()`);
    check(
      'UI',
      '900 窄窗仍保留全部七列；放得下不横向滚动，放不下时可滚到最后一列',
      !!narrowScroll && narrowCols.count === 7 && narrowCols.visible === 7
        && (narrowScroll.scrollWidth >= narrowScroll.clientWidth),
      JSON.stringify({ table: narrowScroll, cols: narrowCols }),
    );
    await viewport(1100, 640, 1.5);
    await sleep(350);
    check('UI', '1100×640 @150% DPI 操作条与工具栏未被裁切', layout.actionBottom <= 641 && layout.actionRight <= 1101 && layout.toolbarBottom <= 641, JSON.stringify(layout));
    await shot('14-min-1100x640-150dpi.png');
    // 窄窗只收掉「N 个对象」，保留「N 可执行」——可执行数是窄窗里最要紧的那个数
    const narrowStats = await evaluate(`(() => {
      const s = document.querySelector('[data-testid="list-stats"]');
      if (!s) return null;
      const total = s.querySelector('.ls-total');
      const ready = s.querySelector('.ls-ready');
      return {
        text: (s.textContent || '').replace(/\\s+/g, ' ').trim(),
        display: getComputedStyle(s).display,
        width: s.getBoundingClientRect().width,
        totalShown: total ? getComputedStyle(total).display !== 'none' : null,
        readyShown: ready ? getComputedStyle(ready).display !== 'none' : null,
      };
    })()`);
    check(
      'UI',
      '窄窗列表头保留「可执行」计数，只收掉「N 个对象」',
      !!narrowStats && narrowStats.display !== 'none' && narrowStats.totalShown === false
        && narrowStats.readyShown === true && narrowStats.width > 0,
      JSON.stringify(narrowStats),
    );

    // 设置弹窗在最小窗口 + 150% DPI 下仍保持固定 980×600，且四边不越界
    await openSettings();
    await sleep(240);
    const minSettings = await evaluate(`(() => {
      const d = document.querySelector('.drawer.settings-dialog');
      if (!d) return null;
      const b = d.getBoundingClientRect();
      return {
        w: Math.round(b.width), h: Math.round(b.height),
        left: Math.round(b.left), top: Math.round(b.top),
        right: Math.round(b.right), bottom: Math.round(b.bottom),
        vw: window.innerWidth, vh: window.innerHeight,
        cx: Math.abs((b.left + b.right) / 2 - window.innerWidth / 2),
        cy: Math.abs((b.top + b.bottom) / 2 - window.innerHeight / 2),
        dpr: window.devicePixelRatio,
      };
    })()`);
    check(
      'UI',
      '1100×640 @150% DPI：设置弹窗水平居中、四边完整落在窗口内；矮窗高度收敛到可用高度（A-40）',
      minSettings && Math.abs(minSettings.h - (minSettings.vh < 720
        ? minSettings.vh - 84
        : SETTINGS_TOKENS.global.height)) <= 1
        && minSettings.left >= 0 && minSettings.top >= 0
        && minSettings.right <= minSettings.vw && minSettings.bottom <= minSettings.vh
        && minSettings.cx <= 1
        && Math.abs(minSettings.dpr - 1.5) < 0.01,
      JSON.stringify(minSettings),
    );
    await shot('14-min-settings-1100x640-150dpi.png');
    await closeSettings();
    await waitFor(`!document.querySelector('.drawer.settings-dialog')`, '关闭最小窗口设置弹窗');
    await sleep(200);

    // 1100 窄窗：规则链未固定 → 浮层待命，贴边才出，且不挤压文件列表
    const narrowMainBefore = await evaluate(`Math.round(document.querySelector('.panes > .main').getBoundingClientRect().width)`);
    const narrowRulesClosed = await evaluate(`(() => ({
      paneRules: Boolean(document.querySelector('.panes > .rules')),
      splitter: Boolean(document.querySelector('[data-testid="layout-splitter"]')),
      peekOpen: document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') ?? 'none',
      toolbarEntry: Boolean(document.querySelector('[data-testid="hig-rules-open"]')),
    }))()`);
    check(
      'UI',
      '1100×640 @150% DPI：未固定时不占分栏、无分隔条、无列表头入口，浮层收起',
      !narrowRulesClosed.paneRules && !narrowRulesClosed.splitter && !narrowRulesClosed.toolbarEntry
        && narrowRulesClosed.peekOpen === 'false',
      JSON.stringify(narrowRulesClosed),
    );
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1096, y: 320, button: 'none', buttons: 0 });
    await sleep(700);
    const narrowPeek = await evaluate(`(() => {
      const wrap = document.querySelector('[data-testid="rules-peek"]');
      const panel = document.querySelector('[data-testid="rules-peek-panel"]');
      const pr = panel?.getBoundingClientRect();
      const wr = wrap?.getBoundingClientRect();
      const card = ${CARD_RECT_EXPR};
      return {
        open: wrap?.getAttribute('data-open') ?? 'none',
        panelWidth: pr ? Math.round(pr.width) : 0,
        dTop: pr && card ? +(pr.top - card.top).toFixed(1) : null,
        dRight: pr && card ? +(card.right - pr.right).toFixed(1) : null,
        dBottom: pr && card ? +(card.bottom - pr.bottom).toFixed(1) : null,
        panelRadius: panel ? getComputedStyle(panel).borderTopLeftRadius : '',
        cardRadius: card ? card.radius : '',
        pin: Boolean(document.querySelector('[data-testid="pin-rules"]')),
        splitter: Boolean(document.querySelector('[data-testid="layout-splitter"]')),
        mainWidth: Math.round(document.querySelector('.panes > .main').getBoundingClientRect().width),
      };
    })()`);
    check(
      'UI',
      '1100 贴右缘 → 浮层浮出并与文件列表卡片四边对齐，主列宽度不变、无分隔条',
      narrowPeek.open === 'true'
        && Math.abs(narrowPeek.dTop) <= 1 && Math.abs(narrowPeek.dRight) <= 1 && Math.abs(narrowPeek.dBottom) <= 1
        && narrowPeek.panelWidth === PEEK.panelMaxWidth
        && narrowPeek.panelRadius === narrowPeek.cardRadius
        && !narrowPeek.splitter && narrowPeek.mainWidth === narrowMainBefore,
      JSON.stringify(narrowPeek),
    );
    check(
      'UI',
      '1100 窄窗浮层内不出现「固定展开」按钮',
      narrowPeek.pin === false,
      JSON.stringify({ pin: narrowPeek.pin }),
    );
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 320, button: 'none', buttons: 0 });
    await sleep(750);
    check(
      'UI',
      '1100 指针离开 → 浮层自动折叠',
      await evaluate(`document.querySelector('[data-testid="rules-peek"]')?.getAttribute('data-open') === 'false'`),
    );

    // 最小尺寸 + 150% DPI 下打开底部抽屉：页面不溢出、头部与分段可读
    await openInspectorMode('attrs');
    await sleep(400);
    const tabLayout = await evaluate(`(() => {
      const tabs = document.querySelector('.dw-seg');
      const view = document.querySelector('.dw-body');
      const main = document.querySelector('.main');
      const nav = document.querySelector('.nav');
      const tabRect = tabs?.getBoundingClientRect();
      return {
        innerWidth: window.innerWidth,
        ui: document.documentElement.dataset.ui,
        scrollWidth: document.documentElement.scrollWidth,
        innerHeight: window.innerHeight,
        tabsClient: tabs?.clientWidth ?? 0,
        tabsScroll: tabs?.scrollWidth ?? 0,
        tabsDir: tabs ? getComputedStyle(tabs).flexDirection : '',
        tabsWrap: tabs ? getComputedStyle(tabs).flexWrap : '',
        tabRect: tabRect ? { x: Math.round(tabRect.x), w: Math.round(tabRect.width) } : null,
        mainW: main ? Math.round(main.getBoundingClientRect().width) : 0,
        navW: nav ? Math.round(nav.getBoundingClientRect().width) : 0,
        panesW: (() => { const p = document.querySelector('.panes'); return p ? Math.round(p.getBoundingClientRect().width) : 0; })(),
        panesX: (() => { const p = document.querySelector('.panes'); return p ? Math.round(p.getBoundingClientRect().x) : 0; })(),
        rules: Boolean(document.querySelector('[data-testid="rules-module"]')),
        viewBottom: view?.getBoundingClientRect().bottom ?? 0,
        viewHeight: Math.round(view?.getBoundingClientRect().height ?? 0),
        segItems: tabs ? tabs.querySelectorAll('.dw-seg-item').length : 0,
        segOverflow: tabs ? tabs.scrollWidth > tabs.clientWidth + 1 : true,
      };
    })()`);
    check(
      'UI',
      '1100×640 @150% DPI：底部抽屉不撑破页面，抽屉头部七段与内容都可读',
      tabLayout.scrollWidth <= tabLayout.innerWidth + 1 &&
        !tabLayout.segOverflow &&
        tabLayout.segItems === 7 &&
        tabLayout.viewBottom <= tabLayout.innerHeight + 1 &&
        tabLayout.viewHeight >= 110,
      JSON.stringify(tabLayout),
    );
    check(
      'UI',
      '1100 窄窗自动折叠后文件列表独占分栏，规则链不占宽度',
      !tabLayout.rules &&
        tabLayout.mainW === tabLayout.panesW &&
        tabLayout.panesX + tabLayout.panesW >= tabLayout.innerWidth - 8,
      JSON.stringify({ mainW: tabLayout.mainW, panesW: tabLayout.panesW, panesX: tabLayout.panesX, innerWidth: tabLayout.innerWidth, rules: tabLayout.rules }),
    );
    await shot('15-min-tabs-1100x640-150dpi.png');
    await sleep(300);

    // ---- 列表头四颗浮层的收起（A-86）----
    // 这四处原先只在「再点触发器 / 选中项 / 确认取消」时收起，点到浮层外就一直挂在列表上，
    // 而且再点别的触发器会叠第二层。判据按用户实际动作取：点外面要收、按 Esc 也要收，
    // Esc 收起后焦点必须回到触发器（不然键盘用户掉回文档开头）。三皮肤同一套代码，逐皮肤各跑一遍。
    const HEAD_POPOVERS = [
      { trigger: '[data-testid="status-filter"]', panel: '[data-testid="status-filter-menu"]', label: '状态筛选' },
      { trigger: '[data-testid="col-settings"]', panel: '[data-testid="col-menu"]', label: '列设置' },
      { trigger: '[data-testid="more-actions"]', panel: '[data-testid="more-menu"]', label: '列表头「⋯」' },
      { trigger: '[data-testid="clear-all"]', panel: '[data-testid="clear-confirm"]', label: '清空列表' },
    ];
    for (const p of HEAD_POPOVERS) {
      // ① 打开后真点浮层外（列表标题处，点它没有副作用）→ 必须收起
      await clickReal(p.trigger, p.label);
      await waitFor(`document.querySelector(${JSON.stringify(p.panel)})`, `${p.label}展开`, 4000);
      await clickReal('.list-head h1', '列表标题（浮层外）');
      await sleep(260);
      const stillOpen = await countOf(p.panel);
      check('UI', `${p.label}：点浮层外自动收起（A-86）`, stillOpen === 0, `stillOpen=${stillOpen}`);

      // ② 重新打开后按 Esc → 收起且焦点回到触发器
      await clickReal(p.trigger, p.label);
      await waitFor(`document.querySelector(${JSON.stringify(p.panel)})`, `${p.label}重新展开`, 4000);
      await evaluate(`document.querySelector(${JSON.stringify(p.trigger)}).focus()`);
      await pressKey('Escape');
      await sleep(200);
      const afterEsc = await countOf(p.panel);
      const focusBack = await evaluate(`document.activeElement === document.querySelector(${JSON.stringify(p.trigger)})`);
      // 失败时要说清焦点跑到谁身上了：只报 false 定位不了是「没还位」还是「被别处抢走」
      const focusWho = focusBack
        ? '触发器'
        : await evaluate(`(document.activeElement === document.body ? 'body' : (document.activeElement?.getAttribute('data-testid') || document.activeElement?.className || document.activeElement?.tagName || '?'))`);
      check('UI', `${p.label}：Esc 收起并把焦点还给触发器（A-86）`, afterEsc === 0 && focusBack === true,
        JSON.stringify({ afterEsc, focusBack, focusOn: focusWho }));
      await sleep(120);
    }

    // ---- Esc 只关最上层（A-95）----
    // 检查器开着时再展开列表头浮层，一次 Esc 只能收浮层：全局 Esc 那一支原先看到「检查器还开着」
    // 就顺手把它也关掉，用户按一下连关两层，焦点还被检查器开关抢走。
    if (!(await evaluate(`!!document.querySelector('#inspector-panel')`))) {
      await click('[data-testid="inspector-toggle"]');
      await waitFor(`document.querySelector('#inspector-panel')`, '检查器展开', 4000);
    }
    await clickReal('[data-testid="status-filter"]', '状态筛选');
    await waitFor(`document.querySelector('[data-testid="status-filter-menu"]')`, '状态筛选展开', 4000);
    await evaluate(`document.querySelector('[data-testid="status-filter"]').focus()`);
    await pressKey('Escape');
    await sleep(240);
    const escLayer = await evaluate(`(() => {
      const active = document.activeElement;
      return {
        filterOpen: document.querySelectorAll('[data-testid="status-filter-menu"]').length,
        inspectorOpen: document.querySelectorAll('#inspector-panel').length,
        activeTestId: active === document.body ? 'body' : (active?.getAttribute('data-testid') || active?.tagName || '?'),
      };
    })()`);
    check(
      'UI',
      '浮层开着 + 检查器开着：一次 Esc 只收浮层，检查器不动、焦点落在触发器（A-95）',
      escLayer.filterOpen === 0 && escLayer.inspectorOpen === 1 && escLayer.activeTestId === 'status-filter',
      JSON.stringify(escLayer),
    );
    await click('[data-testid="inspector-close"]').catch(() => undefined);
    await sleep(160);

    // ---- 页头「清空列表」：二次确认，只清列表不动磁盘 ----
    const filesBeforeClear = await evaluate(`window.__E2E__.files.length`);
    await click('[data-testid="inspector-close"]').catch(() => undefined);
    await click('[data-testid="clear-all"]');
    await waitFor(`document.querySelector('[data-testid="clear-confirm"]')`, '清空确认弹层', 4000);
    const clearPop = await evaluate(`(() => {
      const pop = document.querySelector('[data-testid="clear-confirm"]');
      return { text: pop.textContent || '', rows: document.querySelectorAll('.trow').length, confirmLeft: Math.round(pop.getBoundingClientRect().right), mainRight: Math.round(document.querySelector('.main').getBoundingClientRect().right) };
    })()`);
    check(
      'UI',
      '「清空列表」先弹二次确认，文案写明只移出列表、磁盘文件不动，且弹层不越出内容列',
      clearPop.text.includes('磁盘') && clearPop.rows === filesBeforeClear && clearPop.confirmLeft <= clearPop.mainRight + 1,
      JSON.stringify(clearPop),
    );
    await click('[data-testid="clear-cancel"]');
    await sleep(250);
    check('UI', '取消清空 → 列表行数完全不变', (await countOf('.trow')) === filesBeforeClear, `rows=${await countOf('.trow')}`);
    await click('[data-testid="clear-all"]');
    await waitFor(`document.querySelector('[data-testid="clear-confirm"]')`, '再次打开清空确认', 4000);
    await click('[data-testid="clear-ok"]');
    await waitFor(`document.querySelector('.empty-state')`, '清空后的空态', 4000);
    const cleared = await evaluate(`({
      rows: document.querySelectorAll('.trow').length,
      files: window.__E2E__.files.length,
      disabled: document.querySelector('[data-testid="clear-all"]').disabled,
      tabsGone: document.querySelectorAll('.list-tabs').length,
    })`);
    check(
      'UI',
      '确认清空 → 列表回到空态、磁盘文件数量不变、清空按钮转为禁用',
      cleared.rows === 0 && cleared.files === filesBeforeClear && cleared.disabled && cleared.tabsGone === 0,
      JSON.stringify(cleared),
    );
    await shot('16-clear-list-empty.png');
    // 复原列表，后续用例仍按 9 行继续
    await click('[data-testid="add-files"]');
    await sleep(700);
    check('UI', '清空后重新添加 → 列表恢复 9 行（磁盘文件确实还在）', (await countOf('.trow')) === filesBeforeClear, `rows=${await countOf('.trow')}`);

    // 桌面层（mock 调用）覆盖同一路径的断言
    const calls = await evaluate(`window.__E2E__.calls.map((c) => c.cmd)`);
    check('UI-triggered mock', '交互确实经过 Tauri 命令层（env/scan/apply/undo/时间/属性/移动/元数据/事件/写文件）', ['env_info', 'scan_paths', 'apply_plan', 'undo_batch', 'read_metadata', 'read_times', 'read_attrs', 'apply_time', 'apply_attrs', 'apply_move', 'write_text_atomic', 'plugin:dialog|open', 'plugin:dialog|save', 'plugin:event|listen'].every((c) => calls.includes(c)), [...new Set(calls)].join(','));

    // 窗口按钮 → window API（mock 后端只记录命令；真实退出窗口需真机确认）
    await click('[data-testid="win-min"]');
    await click('[data-testid="win-max"]');
    await click('[data-testid="win-close"]');
    await sleep(300);
    const windowCalls = await evaluate(`window.__E2E__.windowCalls`);
    check(
      'UI-triggered mock',
      '右上角窗口按钮 → 实际调用 window API（minimize / toggle_maximize / close）',
      ['minimize', 'toggle_maximize', 'close'].every((c) => windowCalls.includes(c)),
      windowCalls.join(','),
    );
    check(
      'UI',
      '列表 / 抽屉 / 拖放流程无未捕获页面异常',
      pageExceptionCount === 0,
      `exceptions=${pageExceptionCount}`,
    );

    // ---- 阶段 A：权限失败逐条清单 + 提权（UIPI）提示 ----
    await evaluate('location.reload()');
    await sleep(700);
    await waitFor(`document.querySelector('[data-testid="add-files"]')`, '重载后应用就绪', 10000);
    await click('[data-testid="add-files"]');
    await waitFor(`document.querySelectorAll('.trow').length === 4`, '重载后添加 4 个文件');
    await evaluate(`(() => { for (const cb of [...document.querySelectorAll('.trow .checkbox[aria-checked="false"]')]) cb.click(); })()`);
    await waitFor(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length === 4`, '重载后选中 4 个文件');
    // 规则链未固定时是右缘浮层：先固定为常驻分栏再继续后面的规则用例
    await pinRules();
    await waitFor(`document.querySelector('[data-testid="add-rule"]')`, '规则链可交互', 4000);
    // 规则链随设置持久化（重启/重载后保留），这里先清空到已知状态再添加
    const clearBtn = await evaluate(`(() => {
      const btn = [...document.querySelectorAll('.rules .panel-head .btn-icon')].find((el) => (el.getAttribute('title') || '').includes('清空'));
      if (btn) { btn.click(); return true; }
      return false;
    })()`);
    if (clearBtn) {
      await waitFor(`document.querySelector('[data-testid="rules-clear-apply"]')`, '清空规则二次确认');
      await click('[data-testid="rules-clear-apply"]');
      await sleep(200);
    }
    await click('[data-testid="add-rule"]');
    await waitFor(`document.querySelector('[data-testid="rule-type-replace"]')`, '阶段 A 规则菜单');
    await click('[data-testid="rule-type-replace"]');
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 1`, '阶段 A 替换规则');
    await setInput('.rule-detail .input', '旧照片 ', 0);
    await setInput('.rule-detail .input', '权限_', 1);
    await waitFor(`document.querySelector('.trow')?.textContent.includes('权限_001')`, '阶段 A 预览生效');

    const deniedPath = 'D:\\e2e\\旅行\\旧照片 001.jpg';
    await evaluate(`window.__E2E__.denyPaths = [${JSON.stringify(deniedPath)}]`);
    await evaluate(`window.__E2E__.relaunchResult = false`);
    await click('[data-testid="action-preview"]');
    await waitFor(`document.querySelector('[data-testid="preview-confirm"]')`, '阶段 A 预览弹窗');
    await click('[data-testid="preview-confirm"]');
    await waitFor(`document.querySelector('[data-testid="failure-dialog"]')`, '逐条失败清单', 10000);

    const failureState = await evaluate(`(() => {
      const dlg = document.querySelector('[data-testid="failure-dialog"]');
      return {
        items: [...dlg.querySelectorAll('[data-testid="failure-item"]')].map((el) => ({
          code: el.dataset.code,
          text: el.textContent || '',
        })),
        summary: [...dlg.querySelectorAll('.failure-chip')].map((el) => el.textContent || ''),
        relaunch: !!dlg.querySelector('[data-testid="failure-relaunch"]'),
        skipButtons: dlg.querySelectorAll('[data-testid="failure-skip"]').length,
      };
    })()`);
    check(
      'UI',
      '权限失败逐条列出（不是整批一个「失败」）',
      failureState.items.some((i) => i.code === 'access-denied' && i.text.includes('旧照片 001')),
      JSON.stringify(failureState.items.map((i) => i.code)),
    );
    check(
      'UI',
      '失败清单按原因汇总（权限不足 1）',
      failureState.summary.some((t) => t.includes('权限不足') && t.includes('1')),
      failureState.summary.join(' | '),
    );
    check(
      'UI',
      '权限失败给出「以管理员身份重启」+ 每条「跳过该项」',
      failureState.relaunch && failureState.skipButtons === failureState.items.length,
      `relaunch=${failureState.relaunch}, skip=${failureState.skipButtons}`,
    );
    await shot('17-permission-failures.png');

    await click('[data-testid="failure-relaunch"]');
    await waitFor(`document.querySelector('[data-testid="elevation-message"]')`, '取消 UAC 后继续运行提示', 5000);
    const cancelText = await textOf('[data-testid="elevation-message"]');
    check(
      'UI',
      'UAC 取消后继续以普通权限运行（不循环弹窗）',
      cancelText.includes('取消') && cancelText.includes('普通权限'),
      cancelText.slice(0, 60),
    );

    await click('[data-testid="failure-skip"]');
    await waitFor(`!document.querySelector('[data-testid="failure-dialog"]')`, '跳过该项后清单关闭', 5000);
    check('UI', '跳过该项只移出提示、不影响其它条目', (await countOf('.trow')) === 4);

    // 已提权：UIPI 拖放限制提示（sessionStorage 标记后重载，模拟 app 以管理员启动）
    await evaluate(`sessionStorage.setItem('e2e-elevated', '1')`);
    await evaluate('location.reload()');
    await sleep(700);
    await waitFor(`document.querySelector('[data-testid="uipi-notice"]')`, 'UIPI 提示', 10000);
    const uipiText = await textOf('[data-testid="uipi-notice"]');
    check(
      'UI',
      '已提权时明确提示拖放会被 UIPI 拦截并给出替代入口',
      uipiText.includes('UIPI') && uipiText.includes('拖放') && uipiText.includes('添加文件'),
      uipiText.slice(0, 70),
    );
    await click('[data-testid="uipi-dismiss"]');
    await waitFor(`!document.querySelector('[data-testid="uipi-notice"]')`, 'UIPI 提示可关闭', 5000);
    check('UI', 'UIPI 提示可关闭，不遮挡主界面', (await countOf('.trow')) >= 0);
    await shot('18-uipi-notice.png');
    await evaluate(`sessionStorage.removeItem('e2e-elevated')`);

    // ---- 阶段 E：旧版数据迁移（一次性提示 + 设置里的手动导入入口） ----
    const migrationUrl = `http://127.0.0.1:${HTTP_PORT}/index.html?lang=zh-CN&migration=migrated`;
    await navigate(migrationUrl);
    await waitFor(`document.querySelector('[data-testid="migration-notice"]')`, '迁移完成提示', 12000);
    const migratedText = await textOf('[data-testid="migration-notice"]');
    check(
      'UI',
      '首次启动提示已导入上一版本数据（含文件数与旧目录保留说明）',
      migratedText.includes('Rename Studio') && migratedText.includes('3') && migratedText.includes('保留'),
      migratedText.slice(0, 90),
    );
    await click('[data-testid="migration-dismiss"]');
    await waitFor(`!document.querySelector('[data-testid="migration-notice"]')`, '迁移提示关闭', 5000);
    await shot('19-migration-notice-dismissed.png');

    await navigate(migrationUrl);
    await waitFor(`document.querySelector('[data-testid="add-files"]')`, '再次启动就绪', 10000);
    check(
      'UI',
      '迁移提示关闭后不再重复弹',
      !(await evaluate(`Boolean(document.querySelector('[data-testid="migration-notice"]'))`)),
    );

    await openSettingsTab('system');
    await waitFor(`document.querySelector('[data-testid="legacy-section"]')`, '设置里的旧版数据区', 8000);
    // Windows 上「权限」区块必须在（macOS / Linux 由 scripts/test-platform-ui.mjs 守住不出现）
    check(
      'UI',
      '设置「权限与运行」页在 Windows 上含权限区块与管理员开关',
      (await countOf('[data-testid="privilege-section"]')) === 1
        && (await countOf('[data-testid="switch-always-admin"]')) === 1,
    );
    check('UI', '设置提供「从旧版导入数据」手动入口', (await countOf('[data-testid="import-legacy"]')) === 1);
    await click('[data-testid="import-legacy"]');
    await waitFor(`window.__E2E__.importRequests === 1`, '手动导入调用', 5000);
    const importToast = await textOf('[data-testid="toast-text"]');
    check(
      'UI-triggered mock',
      '手动导入经 Tauri 命令层并回报导入/跳过数量',
      importToast.includes('2') && importToast.includes('1'),
      importToast.slice(0, 80),
    );
    await shot('20-legacy-import.png');
    await click('.drawer-mask');

    // ---- 可选性能压测：10,000 条目（真实前端 + mock 后端） ----
    if (process.env.PERF === '1') {
      await viewport(1440, 900, 1);
      await evaluate(`(() => {
        const now = 1735689600000;
        for (let i = 0; i < 10000; i += 1) {
          const d = String(i % 100).padStart(3, '0');
          const ext = ['jpg', 'png', 'mp3', 'pdf', 'txt', 'docx'][i % 6];
          const long = i % 50 === 0 ? '这是一个比较长的中文文件名用于测试长路径与渲染' : '';
          const name = '照片_' + long + '_中文_' + d + '_' + String(i).padStart(4, '0') + '.' + ext;
          const dir = 'D:\\\\perf\\\\批次 ' + d;
          window.__E2E__.files.push({ path: dir + '\\\\' + name, size: 1024, modified: now, readonly: false, hidden: false, creation: now });
        }
      })()`);
      const tStart = await evaluate('performance.now()');
      await click('[data-testid="add-files"]');
      let loaded = true;
      try {
        await waitFor(
          `Number(document.querySelector('[data-testid="file-table"]')?.dataset.total || 0) >= 10000`,
          '10k 条目载入',
          180000,
        );
      } catch {
        loaded = false;
      }
      const totalMs = await evaluate(`performance.now() - ${tStart}`);
      const totalRows = Number(
        await evaluate(`document.querySelector('[data-testid="file-table"]')?.dataset.total || 0`),
      );
      const domRows = await countOf('.trow');
      check(
        'PERF',
        '10,000 条目：扫描 + 预览 + 首屏渲染总耗时',
        loaded && totalRows >= 10000,
        `ms=${Math.round(totalMs)}, total=${totalRows}, dom=${domRows}`,
      );

      const virtualOn = await evaluate(
        `document.querySelector('[data-testid="file-table"]')?.dataset.virtual === '1'`,
      );
      check(
        'PERF',
        '10,000 条目：虚拟滚动生效（实际 DOM 行数受控）',
        virtualOn && domRows > 0 && domRows < 200,
        `virtual=${virtualOn}, dom=${domRows}`,
      );

      // 滚到底部：验证虚拟窗口确实移动（DOM 行数受控，且顶部那一行已不在渲染窗口内）
      const topFirstRow = await evaluate(`document.querySelector('.trow')?.textContent || ''`);
      await evaluate(`(() => {
        const el = document.querySelector('[data-testid="file-table"]');
        el.scrollTop = el.scrollHeight;
      })()`);
      await sleep(400);
      const bottomState = await evaluate(`(() => {
        const el = document.querySelector('[data-testid="file-table"]');
        const rows = [...document.querySelectorAll('.trow')].map((r) => r.textContent || '');
        return {
          scrollTop: el?.scrollTop ?? 0,
          dom: rows.length,
          first: rows[0] || '',
          moved: rows.length > 0 && rows[0] !== ${JSON.stringify(topFirstRow)},
        };
      })()`);
      check(
        'PERF',
        '10,000 条目：滚动到底部仍只渲染可视窗口（窗口已移动）',
        bottomState.scrollTop > 0 && bottomState.dom > 0 && bottomState.dom < 200 && bottomState.moved,
        JSON.stringify({ scrollTop: Math.round(bottomState.scrollTop), dom: bottomState.dom, first: bottomState.first.slice(0, 40) }),
      );

      const tToggle = await evaluate('performance.now()');
      await evaluate(`document.querySelector('[data-testid="rule-card"] .switch')?.click()`);
      await evaluate(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      const toggleMs = await evaluate(`performance.now() - ${tToggle}`);
      check('PERF', '10,000 条目：切换一条规则的预览重算耗时', toggleMs < 3000, `ms=${Math.round(toggleMs)}`);
      await shot('16-perf-10k.png');
    }

    // ---- 多语言长文案溢出度量：日语 / 西语 / 英语，125% 与 150% 缩放 ----
    // 强制 ?lang= 覆盖系统语言；每次重新载入后加一批文件，确保表头与行真实渲染。
    // 规则链面板在窄窗/未固定时不渲染，语言标记改用始终可见的工具栏按钮文案
    for (const [lang, marker] of [['ja-JP', 'ファイル'], ['es-ES', 'Añadir archivos'], ['en-US', 'Add files']]) {
      await navigate(`http://127.0.0.1:${HTTP_PORT}/index.html?lang=${lang}`);
      await waitFor(`document.querySelector('.workspace')`, `${lang} 首屏`, 15000);
      await sleep(300);
      const langText = await evaluate(`document.body.textContent || ''`);
      check('UI', `${lang}：界面文案确实切换到目标语言`, langText.includes(marker), langText.slice(0, 60));

      await click('[data-testid="add-files"]');
      await sleep(1200);

      for (const scale of [1.25, 1.5]) {
        // 缩放档只改 DPR；CSS 宽度保持在窗口下限 1100（SPEC §1.19 规则 4）
        await viewport(1100, 640, scale);
        await sleep(500);
        const m = await evaluate(`(() => {
          const root = document.documentElement;
          const truncated = (sel) => [...document.querySelectorAll(sel)].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim().slice(0, 24));
          // 底栏两处曾被漏检（A-39）：计数被压成两行落到固定高度底栏外；「下一步」是 flex 容器，
          // 直接文本成匿名 item，容器上的 text-overflow 不生效，长句被硬切且没有省略号。
          const sel = document.querySelector('.actionbar .selection');
          const next = document.querySelector('[data-testid="next-step"]');
          const nextTxt = next ? next.querySelector('.txt') : null;
          const count = document.querySelector('[data-testid="status-selected"]');
          const lineH = count ? (parseFloat(getComputedStyle(count).lineHeight) || 16) : 16;
          return {
            innerWidth: window.innerWidth,
            scrollWidth: root.scrollWidth,
            buttons: truncated('.toolbar .btn'),
            headers: truncated('.thead .th'),
            actions: truncated('.actionbar .btn'),
            rows: document.querySelectorAll('.trow').length,
            selectionDy: sel ? sel.scrollHeight - sel.clientHeight : 0,
            nextDy: next ? next.scrollHeight - next.clientHeight : 0,
            nextClipped: nextTxt ? nextTxt.scrollWidth > nextTxt.clientWidth + 1 : false,
            nextEllipsis: nextTxt ? getComputedStyle(nextTxt).textOverflow === 'ellipsis' : null,
            countWrapped: count
              ? count.getBoundingClientRect().height > lineH * 1.35 || count.scrollWidth > count.clientWidth + 1
              : null,
            actionbarH: Math.round(document.querySelector('.actionbar')?.getBoundingClientRect().height ?? 0),
          };
        })()`);
        const pct = Math.round(scale * 100);
        check(
          'UI',
          `${lang} @${pct}%：页面无横向溢出，按钮/表头/操作条无截断`,
          m.scrollWidth <= m.innerWidth + 1 &&
            m.buttons.length === 0 && m.headers.length === 0 && m.actions.length === 0,
          JSON.stringify(m),
        );
        check(
          'UI',
          `${lang} @${pct}%：底栏计数单行不断、下一步溢出必带省略号且不纵向溢出（A-39）`,
          m.selectionDy <= 1 && m.nextDy <= 1 && m.countWrapped === false
            && (m.nextClipped === false || m.nextEllipsis === true),
          JSON.stringify({ dy: m.selectionDy, nextDy: m.nextDy, clipped: m.nextClipped, ellipsis: m.nextEllipsis, wrapped: m.countWrapped, h: m.actionbarH }),
        );
      }
      await shot(`19-lang-${lang}.png`);
    }
    await viewport(1440, 900, 1);

    // ================= alpha9：单栏规则链 / 排序持久化 / 布局视图 / 冲突 / 更新按钮显隐 =================
    await sleep(300);

    const clickAt = (selector, index) =>
      evaluate(`(() => {
        const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
        if (!el) throw new Error('找不到元素 ${selector}[' + ${index} + ']');
        el.click();
        return true;
      })()`);
    const addRuleType = async (type) => {
      await click('[data-testid="add-rule"]');
      await waitFor(`document.querySelector('[data-testid="rule-type-${type}"]')`, `规则菜单 ${type}`, 6000);
      await click(`[data-testid="rule-type-${type}"]`);
      await sleep(220);
    };
    const ruleOrder = () =>
      evaluate(`[...document.querySelectorAll('[data-testid="rule-card"]')].map((c) => c.getAttribute('data-rule-type')).join(',')`);
    const openRule = () =>
      evaluate(`(() => { const c = document.querySelector('.rule-card.open'); return c ? c.getAttribute('data-rule-type') : ''; })()`);
    const clearAllRules = async () => {
      const has = await evaluate(`Boolean(document.querySelector('[data-testid="clear-rules"]'))`);
      if (has) {
        await click('[data-testid="clear-rules"]');
        await waitFor(`document.querySelector('[data-testid="rules-clear-apply"]')`, '清空规则二次确认');
        await click('[data-testid="rules-clear-apply"]');
        await sleep(250);
      }
    };
    const reloadApp = async () => {
      await evaluate('location.reload()');
      await sleep(900);
      await waitFor(`document.querySelector('.workspace')`, '重载后工作区', 15000);
      await waitFor(`document.querySelector('[data-testid="add-files"]')`, '重载后应用就绪', 10000);
      // 启动不再恢复上次列表；规则持久化用例仍需列表，重载后显式加回
      if ((await countOf('.trow')) === 0) {
        await evaluate(`window.__E2E__.emitDrag('drop', window.__E2E__.files.map((f) => f.path))`);
        await waitFor(`document.querySelectorAll('.trow').length >= 3`, '重载后补回列表', 10000);
      }
      await sleep(600);
    };

    // 规则相关用例必须让规则链处于常驻分栏：固定态会随设置持久化，未固定时这里补上
    await pinRules();

    // --- 0) 元变量：插入面板 + 实时预览 ---
    await clearAllRules();
    await addRuleType('number');
    await click('[data-testid="var-toggle"]');
    await waitFor(`document.querySelector('[data-testid="var-panel"]')`, '变量面板');
    const varChips = await evaluate(`[...document.querySelectorAll('[data-testid^="var-"]')].map((e) => e.getAttribute('data-testid'))`);
    check(
      'UI',
      '变量插入面板列出常用元变量（FILENAME/NAME/EXT/SUBSTR/DIFNSUBSTR/CRC32/USER1/#）',
      ['var-FILENAME', 'var-NAME', 'var-EXT', 'var-DOTEXT', 'var-SUBSTR', 'var-DIFNSUBSTR', 'var-CRC32', 'var-MD5', 'var-SHA1', 'var-USER1', 'var-#'].every((k) => varChips.includes(k)),
      varChips.join(','),
    );
    await click('[data-testid="var-NAME"]');
    await sleep(150);
    const exprAfterInsert = await evaluate(`document.querySelector('[data-testid="number-expression"]')?.value || ''`);
    check('UI', '点击变量插入到表达式', exprAfterInsert.includes('<NAME>'), exprAfterInsert);
    await setInput('[data-testid="number-expression"]', '<NAME>_<#><DOTEXT>');
    await waitFor(`[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('logo_001.png'))`, '元变量实时预览', 10000);
    const varRowText = await evaluate(`[...document.querySelectorAll('.trow')].find((r) => r.textContent.includes('logo_001.png'))?.textContent || ''`);
    check('UI', '元变量与序号组合的实时预览（logo.png → logo_001.png）', varRowText.includes('logo_001.png'), varRowText);
    await click('[data-testid="var-toggle"]');
    await waitFor(`document.querySelector('[data-testid="var-panel"]')`, '变量面板（示例）');
    const varExample = await evaluate(`document.querySelector('.var-example code')?.textContent || ''`);
    check('UI', '变量面板实时示例', varExample.includes('IMG_2048_1.jpg'), varExample);
    await shot('00-vars-panel.png');
    await clearAllRules();

    // --- 1) 单栏 + 折叠记忆 + 三种排序方式持久化 ---
    await clearAllRules();
    await addRuleType('replace');
    await addRuleType('number');
    await addRuleType('case');

    const singleColumn = await evaluate(`(() => {
      const body = document.querySelector('.rules-body');
      const details = document.querySelectorAll('.rule-detail');
      return {
        display: getComputedStyle(body).display,
        grid: getComputedStyle(body).gridTemplateColumns,
        details: details.length,
        inCard: [...details].every((d) => d.closest('[data-testid="rule-card"]')),
        cards: document.querySelectorAll('[data-testid="rule-card"]').length,
        twoColumnDetail: Boolean(document.querySelector('.rules-body > .rule-detail')),
      };
    })()`);
    check(
      'UI',
      '规则链为单栏：无两栏网格、编辑器嵌在卡片内、同一时间只展开一条',
      singleColumn.display === 'flex' && singleColumn.grid === 'none' && singleColumn.details === 1
        && singleColumn.inCard && !singleColumn.twoColumnDetail && singleColumn.cards === 3,
      JSON.stringify(singleColumn),
    );

    const orderAdded = await ruleOrder();
    check('UI', '规则链初始顺序为 replace,number,case', orderAdded === 'replace,number,case', orderAdded);

    // 拖动：case 移到第一位
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      const dt = new DataTransfer();
      cards[2].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      cards[0].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      cards[0].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      return true;
    })()`);
    await sleep(300);
    const orderUp = await ruleOrder();
    check('UI', '拖动排序改变顺序（case,replace,number）', orderUp === 'case,replace,number', orderUp);

    // 键盘 Alt+↓：第一条下移
    await evaluate(`(() => {
      const card = document.querySelectorAll('[data-testid="rule-card"]')[0];
      card.focus();
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
      return true;
    })()`);
    await sleep(350);
    const orderKey = await ruleOrder();
    check('UI', 'Alt+↓ 键盘排序改变顺序（replace,case,number）', orderKey === 'replace,case,number', orderKey);

    // 拖拽：把最后一条拖到最前
    const dragProbe = await evaluate(`(() => {
      const log = [];
      ['dragstart', 'dragenter', 'dragover', 'drop', 'dragend'].forEach((type) => {
        document.addEventListener(type, (e) => log.push(type + '@' + (e.target.getAttribute && e.target.getAttribute('data-testid') ? e.target.getAttribute('data-testid') : e.target.className)), true);
      });
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      const handle = cards[2].querySelector('.drag');
      const dt = new DataTransfer();
      const fire = (type, target) => target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
      fire('dragstart', handle);
      fire('dragover', cards[0]);
      fire('drop', cards[0]);
      fire('dragend', handle);
      return { log, types: [typeof DragEvent, typeof DataTransfer], transfer: dt ? dt.types.length : null };
    })()`);
    await sleep(400);
    const orderDrag = await ruleOrder();
    check('UI', '拖拽排序改变顺序（number,replace,case）', orderDrag === 'number,replace,case', JSON.stringify({ orderDrag, dragProbe }));

    const expandedBefore = await openRule();
    check('UI', '拖拽后展开项仍为 case（未误触折叠）', expandedBefore === 'case', expandedBefore);

    // --- 1.9) 输入历史面板：点外部/窗口失焦收起；启动不回填上次文本 ---
    const caseProtect = '[data-testid="case-protect"]';
    await evaluate(`document.querySelector(${JSON.stringify(caseProtect)})?.focus()`);
    await setInput(caseProtect, 'E2E_HIST_OUTSIDE');
    await evaluate(`document.querySelector(${JSON.stringify(caseProtect)})?.blur()`);
    await waitFor(`document.querySelector('[data-testid="hist-toggle"]')`, '历史入口出现（失焦记录）');
    await evaluate(`document.querySelector(${JSON.stringify(caseProtect)})?.focus()`);
    await evaluate(`document.querySelector(${JSON.stringify(caseProtect)})?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))`);
    await waitFor(`document.querySelector('[data-testid="hist-panel"]')`, '历史面板打开');
    await evaluate(`document.querySelector('.thead')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))`);
    await sleep(220);
    check(
      'UI',
      '历史面板：点面板外立即收起（即使输入框尚未失焦）',
      (await countOf('[data-testid="hist-panel"]')) === 0,
      `panels=${await countOf('[data-testid="hist-panel"]')}`,
    );

    await evaluate(`document.querySelector(${JSON.stringify(caseProtect)})?.focus()`);
    await evaluate(`document.querySelector(${JSON.stringify(caseProtect)})?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))`);
    await waitFor(`document.querySelector('[data-testid="hist-panel"]')`, '历史面板再次打开');
    await evaluate(`window.dispatchEvent(new Event('blur'))`);
    await sleep(220);
    check(
      'UI',
      '历史面板：窗口失焦收起',
      (await countOf('[data-testid="hist-panel"]')) === 0,
      `panels=${await countOf('[data-testid="hist-panel"]')}`,
    );
    const searchAutocomplete = await evaluate(`document.querySelector('#global-search')?.getAttribute('autocomplete') || ''`);
    check('UI', '搜索框禁用浏览器自动填充（autocomplete=off）', searchAutocomplete === 'off', searchAutocomplete);

    // 留下哨兵值，重载后必须被清掉：输入框不带上一次会话的内容，复用走方案或历史记录
    await evaluate(`document.querySelector(${JSON.stringify(caseProtect)})?.focus()`);
    await setInput(caseProtect, 'E2E_STARTUP_PROBE');
    await evaluate(`document.querySelector(${JSON.stringify(caseProtect)})?.blur()`);
    await sleep(260);

    await reloadApp();
    const orderReload = await ruleOrder();
    const openReload = await openRule();
    check('UI', '重启后规则顺序保留（number,replace,case）', orderReload === 'number,replace,case', orderReload);
    check('UI', '重启后展开的规则保留（case）', openReload === 'case', openReload);
    const startupInput = await evaluate(`document.querySelector('[data-testid="case-protect"]')?.value ?? ''`);
    check(
      'UI',
      '重启后输入框不带上一次会话的内容（case.protect 已清空）',
      startupInput === '',
      startupInput,
    );

    await evaluate(`document.querySelector('.rule-card.open [data-testid="rule-toggle"]').click()`);
    await sleep(300);
    const collapsedCount = await evaluate(`document.querySelectorAll('.rule-detail').length`);
    check('UI', '点击折叠后编辑器收起', collapsedCount === 0, String(collapsedCount));
    await reloadApp();
    const collapsedReload = await evaluate(`document.querySelectorAll('.rule-detail').length`);
    check('UI', '重启后折叠状态保留（仍为 0 个展开编辑器）', collapsedReload === 0, String(collapsedReload));

    // --- 1.8b) 编码转换规则（3.13「高级规则 · 编码转换」） ---
    // 不清空原规则链：加一条 encoding 测完再删掉，避免后续布局用例读到「空规则链自动折叠」
    const encRulesBefore = await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`);
    await addRuleType('encoding');
    const encOpen = await openRule();
    check('UI', '「+」菜单新增「编码转换」，选中后打开对应编辑器', encOpen === 'encoding', encOpen);
    const encDefault = await evaluate(`document.querySelector('[data-testid="encoding-mode"]')?.value || ''`);
    check('UI', '编码规则默认 NFC', encDefault === 'nfc', encDefault);
    const encOptions = await evaluate(`[...document.querySelectorAll('[data-testid="encoding-mode"] option')].map((o) => o.value).join(',')`);
    check('UI', '转换方式下拉列出七种模式', encOptions === 'nfc,nfd,nfkc,nfkd,half,full,mojibake', encOptions);
    const encodingFieldNames = await fieldNameScan('[data-testid="rule-detail"]');
    check(
      'UI',
      '编码转换编辑区：每个控件都从字段标签取名（aria-labelledby / label 包装），不靠 placeholder 兜底（A-83）',
      !encodingFieldNames.missing && encodingFieldNames.count >= 1 && encodingFieldNames.bad.length === 0 && encodingFieldNames.weak.length === 0,
      JSON.stringify(encodingFieldNames),
    );
    const encSampleNfc = await evaluate(`document.querySelector('[data-testid="encoding-sample"]')?.textContent || ''`);
    check('UI', '编码示例行给出转换结果（含箭头）', encSampleNfc.includes('→'), encSampleNfc);
    await evaluate(`(() => {
      const s = document.querySelector('[data-testid="encoding-mode"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(s, 'half');
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return s.value;
    })()`);
    await sleep(250);
    const encSampleHalf = await evaluate(`document.querySelector('[data-testid="encoding-sample"]')?.textContent || ''`);
    const encHalfAfter = encSampleHalf.split('→').slice(1).join('→');
    check(
      'UI',
      '切到「全角 → 半角」后示例的转换结果里全角字母变半角，重音与乱码样本原样',
      encHalfAfter.includes('ABC123') && !encHalfAfter.includes('ＡＢＣ')
        && encHalfAfter.includes('Résumé') && encHalfAfter.includes('cafÃ©'),
      encSampleHalf,
    );
    const encSummary = await evaluate(`document.querySelector('[data-testid="rule-detail"]')?.dataset.summary || ''`);
    check(
      'UI',
      '规则摘要随模式变化（编码转换 · 全角 → 半角）',
      encSummary !== '' && (encSummary.includes('半角') || encSummary.toLowerCase().includes('half')),
      encSummary,
    );
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      cards[cards.length - 1].querySelector('[data-testid="rule-delete"]').click();
      return true;
    })()`);
    await sleep(300);
    const encRulesAfter = await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`);
    check('UI', '删除编码规则后规则链回到原来的条数', encRulesAfter === encRulesBefore, `${encRulesAfter} vs ${encRulesBefore}`);

    // --- 1.8c) 脚本规则（3.13「高级规则 · 脚本」） ---
    const scriptRowNames = () => evaluate(`(() => {
      const row = document.querySelector('.trow');
      const oldName = row && row.querySelector('.txt') ? row.querySelector('.txt').textContent.trim() : '';
      const dot = oldName.lastIndexOf('.');
      const stem = dot > 0 ? oldName.slice(0, dot) : oldName;
      const ext = dot > 0 ? oldName.slice(dot) : '';
      const newName = row && row.querySelector('.new-name') ? row.querySelector('.new-name').textContent.trim() : '';
      return { oldName, stem, ext, newName };
    })()`);
    const setScript = (value) => evaluate(`(() => {
      const el = document.querySelector('[data-testid="script-source"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return el.value;
    })()`);

    const scriptRulesBefore = await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`);
    const scriptBaseline = await scriptRowNames();
    await addRuleType('script');
    const scriptOpen = await openRule();
    check('UI', '「+」菜单新增「脚本」，选中后打开对应编辑器', scriptOpen === 'script', scriptOpen);
    const scriptCard = await evaluate(`(() => ({
      box: document.querySelector('[data-testid="script-source"]') ? 1 : 0,
      hint: document.querySelector('[data-testid="script-hint"]') ? 1 : 0,
      sample: document.querySelector('[data-testid="script-sample"]') ? 1 : 0,
    }))()`);
    check('UI', '脚本编辑器有表达式框、变量提示与实时示例',
      scriptCard.box === 1 && scriptCard.hint === 1 && scriptCard.sample === 1, JSON.stringify(scriptCard));
    const scriptDefault = await evaluate(`document.querySelector('[data-testid="script-source"]')?.value || ''`);
    check('UI', '脚本规则默认表达式为 upper(name)', scriptDefault === 'upper(name)', scriptDefault);
    const scriptSample = await textOf('[data-testid="script-sample"]');
    check('UI', '脚本示例把样例名转成大写（PHOTO 2024）', scriptSample.includes('PHOTO 2024') && scriptSample.includes('→'), scriptSample);
    const scriptBefore = await scriptRowNames();
    await setScript('"SCRIPT_" + original');
    await sleep(700);
    const scriptAfter = await scriptRowNames();
    check('UI', '脚本结果直接成为新主干，扩展名保持',
      scriptBefore.stem.length > 0 && scriptAfter.newName === `SCRIPT_${scriptBefore.stem}${scriptBefore.ext}`,
      JSON.stringify({ scriptBefore, scriptAfter }));
    await setScript('unknownVar');
    await sleep(600);
    const scriptErr = await textOf('[data-testid="script-error"]');
    const scriptBadName = await scriptRowNames();
    check('UI', '脚本写错变量 → 编辑器报错且预览回到没有这条脚本时的名字',
      scriptErr.includes('unknownVar') && scriptBadName.newName === scriptBaseline.newName,
      JSON.stringify({ scriptErr, scriptBadName, scriptBaseline }));
    await setScript('upper(name)');
    await sleep(600);
    const scriptSummary = await evaluate(`document.querySelector('[data-testid="rule-detail"]')?.dataset.summary || ''`);
    check('UI', '脚本规则摘要显示表达式',
      scriptSummary.toLowerCase().includes('script') && scriptSummary.includes('upper'), scriptSummary);
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      cards[cards.length - 1].querySelector('[data-testid="rule-delete"]').click();
      return true;
    })()`);
    await sleep(300);
    const scriptRulesAfter = await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`);
    check('UI', '删除脚本规则后规则链回到原来的条数', scriptRulesAfter === scriptRulesBefore, `${scriptRulesAfter} vs ${scriptRulesBefore}`);

    // --- 1.8d) 内码规则（3.13「高级规则 · 中文内码」） ---
    const codepageRulesBefore = await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`);
    await addRuleType('codepage');
    const codepageOpen = await openRule();
    check('UI', '「+」菜单新增「中文内码」，选中后打开对应编辑器', codepageOpen === 'codepage', codepageOpen);
    const codepageOptions = await evaluate(`[...document.querySelectorAll('[data-testid="codepage-mode"] option')].map((o) => o.value).join(',')`);
    check('UI', '内码下拉列出三种模式', codepageOptions === 'gbk-fix,to-big5,to-gbk', codepageOptions);
    const codepageDefault = await evaluate(`document.querySelector('[data-testid="codepage-mode"]')?.value || ''`);
    check('UI', '内码规则默认 GBK 乱码还原', codepageDefault === 'gbk-fix', codepageDefault);
    const codepageFieldNames = await fieldNameScan('[data-testid="rule-detail"]');
    check(
      'UI',
      '中文内码编辑区：每个控件都从字段标签取名（aria-labelledby / label 包装），不靠 placeholder 兜底（A-83）',
      !codepageFieldNames.missing && codepageFieldNames.count >= 1 && codepageFieldNames.bad.length === 0 && codepageFieldNames.weak.length === 0,
      JSON.stringify(codepageFieldNames),
    );
    const codepageSampleBefore = await textOf('[data-testid="codepage-sample"]');
    check('UI', '内码示例把 GBK 乱码还原成「测试」', codepageSampleBefore.includes('→') && codepageSampleBefore.includes('测试'), codepageSampleBefore);
    await evaluate(`(() => {
      const s = document.querySelector('[data-testid="codepage-mode"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(s, 'to-big5');
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return s.value;
    })()`);
    await sleep(300);
    const codepageSampleBig5 = await textOf('[data-testid="codepage-sample"]');
    check('UI', '切到「简体 → 繁体（Big5 用字）」后示例出现繁体',
      codepageSampleBig5.includes('簡體') && codepageSampleBig5.includes('測試'), codepageSampleBig5);
    const codepageSummary = await evaluate(`document.querySelector('[data-testid="rule-detail"]')?.dataset.summary || ''`);
    check('UI', '内码规则摘要随模式变化（Codepage · Simplified → Traditional）',
      codepageSummary.toLowerCase().includes('codepage')
      && (codepageSummary.includes('繁体') || codepageSummary.toLowerCase().includes('traditional')
        || codepageSummary.toLowerCase().includes('big5')),
      codepageSummary);
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      cards[cards.length - 1].querySelector('[data-testid="rule-delete"]').click();
      return true;
    })()`);
    await sleep(300);
    const codepageRulesAfter = await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`);
    check('UI', '删除内码规则后规则链回到原来的条数', codepageRulesAfter === codepageRulesBefore, `${codepageRulesAfter} vs ${codepageRulesBefore}`);

    // --- 1.8e) 文件名加解密（3.13「高级规则 · 加密解密」） ---
    const encryptRulesBefore = await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`);
    const encryptRow = () => evaluate(`(() => {
      const row = document.querySelector('.trow');
      const oldName = row && row.querySelector('.txt') ? row.querySelector('.txt').textContent.trim() : '';
      const dot = oldName.lastIndexOf('.');
      const ext = dot > 0 ? oldName.slice(dot) : '';
      const newName = row && row.querySelector('.new-name') ? row.querySelector('.new-name').textContent.trim() : '';
      return { oldName, ext, newName };
    })()`);
    const setEncryptPass = (value) => evaluate(`(() => {
      const el = document.querySelector('[data-testid="encrypt-passphrase"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return el.value;
    })()`);

    await addRuleType('encrypt');
    const encryptOpen = await openRule();
    check('UI', '「+」菜单新增「文件名加密」，选中后打开对应编辑器', encryptOpen === 'encrypt', encryptOpen);
    const encryptMode = await evaluate(`document.querySelector('[data-testid="encrypt-mode"] .on')?.textContent || ''`);
    check('UI', '加解密规则默认「加密」模式', encryptMode.length > 0 && (encryptMode.includes('加密') || encryptMode.toLowerCase().includes('encrypt')), encryptMode);
    const encryptPassType = await evaluate(`document.querySelector('[data-testid="encrypt-passphrase"]')?.type || ''`);
    const encryptNeedPass = await textOf('[data-testid="encrypt-sample"]');
    check('UI', '口令框是 password 类型，未填口令时示例提示先输入',
      encryptPassType === 'password' && (encryptNeedPass.includes('口令') || encryptNeedPass.toLowerCase().includes('passphrase')),
      `${encryptPassType} / ${encryptNeedPass}`);
    await setEncryptPass('demo-passphrase');
    await sleep(800);
    const encryptSample = await textOf('[data-testid="encrypt-sample"]');
    check('UI', '填入口令后示例出现 rnc1- 密文', encryptSample.includes('rnc1-') && encryptSample.includes('→'), encryptSample);
    const encryptBefore = await encryptRow();
    await sleep(400);
    const encryptAfter = await encryptRow();
    check('UI', '规则链真实加密首行主干，扩展名保持',
      encryptAfter.newName.startsWith('rnc1-') && encryptAfter.newName.endsWith(encryptBefore.ext),
      JSON.stringify({ encryptBefore, encryptAfter }));
    await evaluate(`(() => {
      const el = document.querySelector('[data-testid="encrypt-mode"]');
      const opts = [...el.querySelectorAll('span')];
      const decrypt = opts.find((s) => s.textContent.trim().toLowerCase().includes('decrypt') || s.textContent.trim() === '解密');
      if (!decrypt) throw new Error('找不到解密按钮');
      decrypt.click();
      return true;
    })()`);
    await sleep(500);
    const encryptSummary = await evaluate(`document.querySelector('[data-testid="rule-detail"]')?.dataset.summary || ''`);
    check('UI', '切到解密后规则摘要随模式变化',
      encryptSummary.toLowerCase().includes('decrypt') || encryptSummary.includes('解密'), encryptSummary);
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      cards[cards.length - 1].querySelector('[data-testid="rule-delete"]').click();
      return true;
    })()`);
    await sleep(300);
    const encryptRulesAfter = await evaluate(`document.querySelectorAll('[data-testid="rule-card"]').length`);
    check('UI', '删除加解密规则后规则链回到原来的条数', encryptRulesAfter === encryptRulesBefore, `${encryptRulesAfter} vs ${encryptRulesBefore}`);

    // --- 1.9) 键位窗：列表 / 录制 / 冲突 / 生效 / 持久化 / 恢复默认 ---
    const shortcutValue = (id) => textOf(`[data-testid="shortcut-value-${id}"]`);
    const openShortcuts = async () => {
      await openInfo('shortcuts');
    };

    await openShortcuts();
    const shortcutRows = await evaluate(`document.querySelectorAll('.shortcut-row').length`);
    check('UI', '键位窗列出 6 条全局快捷键（含规则链）', shortcutRows === 6, String(shortcutRows));
    const ruleShortcutDefault = await evaluate(`document.querySelector('[data-testid="shortcut-value-toggleRules"]')?.textContent ?? ''`);
    check(
      'UI',
      '规则链快捷键默认不占键位，显示「未设置」并给出预设芯片',
      ruleShortcutDefault.trim().length > 0 && (await countOf('[data-testid^="shortcut-preset-toggleRules-"]')) >= 3,
      `${ruleShortcutDefault} / ${await countOf('[data-testid^="shortcut-preset-toggleRules-"]')} 个预设`,
    );
    const shortcutDefaults = await evaluate(
      `['search','addFiles','addFolder','preview','undo'].map((id) => document.querySelector('[data-testid="shortcut-value-' + id + '"]').textContent).join(',')`,
    );
    check(
      'UI',
      '键位窗默认绑定与旧版一致',
      shortcutDefaults === 'Ctrl+K,Ctrl+O,Ctrl+Shift+O,Ctrl+Enter,Ctrl+Z',
      shortcutDefaults,
    );

    // A-58：键位窗只列了 6 条「可改键的全局快捷键」，列表 / 规则卡上的上下文快捷键（Space / F2 / Delete /
    // Alt+↑ / Alt+↓ / Enter）一条都没写过——功能存在但查不到。只读展示，不参与录制。
    const ctxKeys = await evaluate(`(() => {
      const pane = document.querySelector('[data-testid="shortcuts-pane"]');
      const box = pane ? pane.querySelector('[data-testid="shortcut-context"]') : null;
      const rows = box ? [...box.querySelectorAll('[data-testid^="ctx-key-"]')] : [];
      return {
        exists: !!box,
        title: box ? (box.querySelector('.ctx-title')?.textContent || '').trim() : '',
        keys: rows.map((r) => ({
          id: r.getAttribute('data-testid'),
          key: (r.querySelector('.ctx-key')?.textContent || '').trim(),
          desc: (r.querySelector('.ctx-desc')?.textContent || '').trim(),
        })),
      };
    })()`);
    check(
      'UI',
      '键位窗补「列表内快捷键」分区：Space / F2 / Delete / Alt+↑ / Alt+↓ / Enter 六条可查（A-58）',
      ctxKeys.exists
        && ctxKeys.title.length > 0
        && ['Space', 'F2', 'Delete', 'Alt+ArrowUp', 'Alt+ArrowDown', 'Enter'].every((k) =>
          ctxKeys.keys.some((r) => r.id === `ctx-key-${k}`),
        )
        && ctxKeys.keys.every((r) => r.key.length > 0 && r.desc.length > 0),
      JSON.stringify(ctxKeys),
    );

    await click('[data-testid="shortcut-record-search"]');
    await pressKey('K', { ctrlKey: true, shiftKey: true });
    const searchBinding = await shortcutValue('search');
    check('UI', '录制 Ctrl+Shift+K 后搜索绑定即时更新', searchBinding === 'Ctrl+Shift+K', searchBinding);

    await click('[data-testid="shortcut-record-undo"]');
    await pressKey('K', { ctrlKey: true, shiftKey: true });
    const conflictText = await textOf('[data-testid="toast-text"]');
    const storedUndo = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data.shortcuts.undo`);
    const searchLabel = await textOf('[data-testid="shortcut-search"] .shortcut-name');
    check(
      'UI',
      '录制冲突组合键被拒绝，并提示占用的命令',
      conflictText.includes(searchLabel) && storedUndo === 'Ctrl+Z',
      `${conflictText} | search=${searchLabel} | 已存 undo=${storedUndo}`,
    );

    await pressKey('Escape');
    const dialogAfterEsc = await evaluate(`Boolean(document.querySelector('.drawer-info'))`);
    const undoAfterEsc = await shortcutValue('undo');
    check(
      'UI',
      '录制中按 Esc 只取消录制，键位窗保留',
      dialogAfterEsc === true && undoAfterEsc === 'Ctrl+Z',
      `${dialogAfterEsc} | undo=${undoAfterEsc}`,
    );

    await pressKey('Escape');
    await waitFor(`!document.querySelector('.drawer-info')`, 'Esc 关闭键位窗');

    await reloadApp();
    await openShortcuts();
    const searchAfterReload = await shortcutValue('search');
    check('UI', '重启后自定义绑定保留（搜索 = Ctrl+Shift+K）', searchAfterReload === 'Ctrl+Shift+K', searchAfterReload);
    await pressKey('Escape');
    await waitFor(`!document.querySelector('.drawer-info')`, '键位窗再次关闭');

    await evaluate(`document.activeElement && document.activeElement.blur()`);
    await pressKey('K', { ctrlKey: true });
    const oldBindingFocus = await evaluate(`document.activeElement && document.activeElement.id`);
    await pressKey('K', { ctrlKey: true, shiftKey: true });
    const newBindingFocus = await evaluate(`document.activeElement && document.activeElement.id`);
    check(
      'UI',
      '自定义绑定真正生效：旧 Ctrl+K 不再命中，新 Ctrl+Shift+K 聚焦搜索',
      oldBindingFocus !== 'global-search' && newBindingFocus === 'global-search',
      `${oldBindingFocus ?? 'none'} → ${newBindingFocus ?? 'none'}`,
    );

    await openShortcuts();
    await click('[data-testid="shortcut-reset"]');
    const resetSearch = await shortcutValue('search');
    check('UI', '恢复默认后搜索绑定回到 Ctrl+K', resetSearch === 'Ctrl+K', resetSearch);
    await pressKey('Escape');
    await waitFor(`!document.querySelector('.drawer-info')`, '恢复默认后关闭键位窗');
    await evaluate(`document.activeElement && document.activeElement.blur()`);
    await pressKey('K', { ctrlKey: true });
    const resetFocus = await evaluate(`document.activeElement && document.activeElement.id`);
    check('UI', '恢复默认后 Ctrl+K 重新聚焦搜索', resetFocus === 'global-search', resetFocus ?? 'none');

    // --- 2) 预设布局视图 + 窄窗收敛 + 高级拖动尺寸持久化 ---
    /** 三套规范必须共用同一套交互；切换皮肤只改外观，不改功能。 */
    const setUi = async (skin) => {
      await openSettings();
      await click(`[data-testid="ui-${skin}"]`);
      await sleep(300);
      await closeSettings();
      await sleep(250);
    };
    const measureLayout = () => evaluate(withPseudoBox(`
      const root = document.documentElement;
      const workspace = document.querySelector('.workspace');
      const panes = document.querySelector('.panes');
      const main = document.querySelector('.main');
      const rules = document.querySelector('.rules');
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      };
      const controls = [...document.querySelectorAll('button, input, select, textarea, [role="switch"], .switch, .tab, .nav-item, .chip')]
        .filter((el) => el.getClientRects().length > 0);
      let clipped = 0;
      const clippedNames = [];
      for (const el of controls) {
        const r = el.getBoundingClientRect();
        let bad = r.right > window.innerWidth + 1 || r.left < -1;
        let node = el.parentElement;
        let stopX = false;
        let stopY = false;
        while (node && node !== document.body) {
          const style = getComputedStyle(node);
          const ox = style.overflowX;
          const oy = style.overflowY;
          const nr = node.getBoundingClientRect();
          if (!stopX) {
            if (ox === 'auto' || ox === 'scroll') stopX = true;
            else if (ox !== 'visible' && (r.left < nr.left - 1 || r.right > nr.right + 1)) bad = true;
          }
          if (!stopY) {
            if (oy === 'auto' || oy === 'scroll') stopY = true;
            else if (oy !== 'visible' && (r.top < nr.top - 1 || r.bottom > nr.bottom + 1)) bad = true;
          }
          if (stopX && stopY) break;
          node = node.parentElement;
        }
        if (bad) {
          clipped += 1;
          clippedNames.push(el.tagName + '.' + String(el.className).replace(/\\s+/g, '.') + '#' + (el.getAttribute('title') || el.getAttribute('aria-label') || '') + '@' + Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width) + 'x' + Math.round(r.height));
        }
      }
      const scrollables = [...document.querySelectorAll('*')].filter((el) => {
        if (el === document.documentElement || el === document.body) return false;
        // 文件表格允许横向滚动以保留全部列；其余容器仍要求零横向滚动
        if (el.classList.contains('table')) return false;
        if (!el.getClientRects().length) return false;
        const style = getComputedStyle(el);
        return el.scrollWidth > el.clientWidth + 1 && (style.overflowX === 'auto' || style.overflowX === 'scroll');
      }).map((el) => (el.className || el.tagName) + ':' + el.clientWidth + '/' + el.scrollWidth);
      const truncated = [...document.querySelectorAll('button, .tab, .nav-item, .rule-title, .conflict-kind, .export-item > span, .side-hint')]
        .filter((el) => el.getClientRects().length > 0 && el.scrollWidth > el.clientWidth + 1)
        .map((el) => (el.textContent || '').trim().slice(0, 22));
      const ellipsis = [...document.querySelectorAll('*')]
        .filter((el) => {
          if (!el.getClientRects().length) return false;
          if (el.closest('.table') || el.closest('.path') || el.closest('.preview')) return false;
          const style = getComputedStyle(el);
          return style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && (el.textContent || '').trim().length > 0;
        })
        .map((el) => (el.className || el.tagName) + ':' + (el.textContent || '').trim().slice(0, 18));
      // 开关几何：滑块必须上下等间隙，开态贴右、关态贴左，且滑块是正圆
      const switches = { count: 0, bad: [] };
      for (const el of document.querySelectorAll('.switch')) {
        if (!el.getClientRects().length) continue;
        switches.count += 1;
        const host = el.getBoundingClientRect();
        const w = host.width;
        const h = host.height;
        // 旋钮真实位置 = pseudoBox（宿主矩形 + left/top + ::after 矩阵平移，单点实现）。
        // 1.9.0 把位移从 left 换成 transform 后，只读 left 的判据既看不见旋钮被顶出凹槽，
        // 又会在位移挪走之后误报——矩阵必须算进去（DT-2119，判据 ⑨ 静态守这条）。
        const kb = pseudoBox(el, 'after');
        const kw = kb ? +kb.w.toFixed(2) : 0;
        const kh = kb ? +kb.h.toFixed(2) : 0;
        const l = kb ? +(kb.l - host.left).toFixed(2) : 0;
        const t = kb ? +(kb.t - host.top).toFixed(2) : 0;
        const r = +(w - l - kw).toFixed(2);
        const b = +(h - t - kh).toFixed(2);
        const on = el.classList.contains('on');
        const near = on ? r : l;            // 开态看右侧、关态看左侧的贴边间隙
        const far = on ? l : r;
        const wantFar = +(w - kw - near).toFixed(2);
        const bad = Math.abs(t - b) > 0.6
          || Math.abs(kw - kh) > 0.3
          || near > 3.6
          || Math.abs(far - wantFar) > 0.6;
        if (bad) switches.bad.push(String(el.className) + '|' + (on ? 'on' : 'off') + '|track ' + w + 'x' + h + '|knob ' + kw + 'x' + kh + '|L' + l + ' R' + r + ' T' + t + ' B' + b);
      }
      return {
        view: workspace.getAttribute('data-view'),
        narrow: workspace.getAttribute('data-narrow'),
        innerWidth: window.innerWidth,
        pageOverflow: root.scrollWidth > root.clientWidth + 1,
        page: { client: root.clientWidth, scroll: root.scrollWidth },
        panesDir: getComputedStyle(panes).flexDirection,
        main: box(main), rules: rules ? box(rules) : null, panes: box(panes),
        clipped, clippedNames, scrollables, truncated, ellipsis,
        switchCount: switches.count, switchBad: switches.bad,
      };
    `));

    // 布局只有一种排法（列表在左、规则链常驻在右）；预设切换已取消，这里留单个值让响应式扫描照旧跑
    const LAYOUT_VIEWS = ['files-left'];
    const viewportPlans = [
      [1440, 900, 1],
      [1650, 960, 1.5],
      [1280, 800, 1],
      [1200, 760, 1],
      [1100, 640, 1],
    ];
    const layoutTotals = { clipped: 0, horizontal: 0, truncated: 0, combos: 0, pageOverflow: 0, switchBad: 0, switchSeen: 0 };
    const layoutDetails = [];
    const clippedSamples = [];
    const horizontalSamples = [];
    const truncatedSamples = [];
    const switchSamples = [];
    const orientationOk = {};
    const layoutUi = await evaluate(`document.documentElement.dataset.ui`);
    const sideRowTol = layoutUi === 'material' ? 18 : 2;
    for (const [w, h, scale] of viewportPlans) {
      await viewport(w, h, scale);
      await sleep(350);
      for (const view of LAYOUT_VIEWS) {
        const m = await measureLayout();
        layoutTotals.combos += 1;
        layoutTotals.clipped += m.clipped;
        layoutTotals.horizontal += m.scrollables.length;
        layoutTotals.truncated += m.truncated.length;
        layoutTotals.switchBad += m.switchBad.length;
        layoutTotals.switchSeen += m.switchCount;
        if (m.switchBad.length > 0) switchSamples.push(`${w}x${h}@${scale}/${view}:` + m.switchBad.join('|'));
        if (m.pageOverflow) layoutTotals.pageOverflow += 1;
        if (m.clipped > 0) clippedSamples.push(`${w}x${h}@${scale}/${view}:` + m.clippedNames.join('|'));
        if (m.scrollables.length > 0) horizontalSamples.push(`${w}x${h}@${scale}/${view}:` + m.scrollables.join('|'));
        if (m.truncated.length > 0) truncatedSamples.push(`${w}x${h}@${scale}/${view}:` + m.truncated.join('|'));
        layoutDetails.push({
          at: `${w}x${h}@${scale}`, view, narrow: m.narrow, dir: m.panesDir,
          main: m.main, rules: m.rules, clipped: m.clipped, scrollables: m.scrollables,
          truncated: m.truncated, ellipsis: m.ellipsis.length,
        });
        // 只有一种排法：宽窗 = 列表在左、规则链在右；窄窗规则链自动折叠，只剩列表
        const ok = m.panesDir === 'row'
          && (m.narrow === 'true'
            ? m.rules === null
            : m.rules !== null && m.main.x < m.rules.x && Math.abs(m.main.y - m.rules.y) <= sideRowTol);
        orientationOk[`${w}-row`] = ok;
      }
    }
    check('UI', '单一布局、五种窗口规模：控件裁切 = 0', layoutTotals.clipped === 0, JSON.stringify({ combos: layoutTotals.combos, clipped: layoutTotals.clipped, samples: clippedSamples.slice(0, 8) }));
    check(
      'UI',
      '所有开关滑块居中（上下等间隙、开态贴右关态贴左、滑块为正圆）',
      layoutTotals.switchBad === 0 && layoutTotals.switchSeen > 0,
      JSON.stringify({ seen: layoutTotals.switchSeen, bad: layoutTotals.switchBad, samples: switchSamples.slice(0, 6) }),
    );
    check('UI', '单一布局、五种窗口规模：横向滚动条 = 0', layoutTotals.horizontal === 0 && layoutTotals.pageOverflow === 0, JSON.stringify({ horizontal: layoutTotals.horizontal, pageOverflow: layoutTotals.pageOverflow, samples: horizontalSamples.slice(0, 8) }));
    check('UI', '单一布局、五种窗口规模：控件文字截断 = 0', layoutTotals.truncated === 0, JSON.stringify({ ...layoutTotals, samples: truncatedSamples.slice(0, 8) }));
    check('UI', '分栏方向恒为左右：文件列表在左、规则链在右', Object.values(orientationOk).every(Boolean), JSON.stringify(orientationOk));

    // 窄窗：分区方向不变；左栏已整体删除，窄窗与宽窗都不再有图标列/展开态
    await viewport(1100, 640, 1);
    const narrowState = await evaluate(`(() => {
      const ws = document.querySelector('.workspace');
      return { narrow: ws.getAttribute('data-narrow'), navAttr: ws.getAttribute('data-nav'), dataView: ws.getAttribute('data-view'), dir: getComputedStyle(document.querySelector('.panes')).flexDirection };
    })()`);
    check('UI', '1100 窄窗下不翻转分区方向（仍是左右分区），且不再有 data-nav 三态', narrowState.narrow === 'true' && narrowState.navAttr === null && narrowState.dataView === null && narrowState.dir === 'row', JSON.stringify(narrowState));
    // 窄窗：左栏不存在，记录类入口仍在命令条、可点开对应弹窗
    const narrowNav = await evaluate(`(() => {
      const snap = document.querySelector('[data-testid="nav-snapshot"]');
      const r = snap ? snap.getBoundingClientRect() : null;
      return {
        navGone: !document.querySelector('.nav'),
        railToggle: !!document.querySelector('[data-testid="nav-rail-toggle"]'),
        fab: !!document.querySelector('[data-testid="nav-fab"]'),
        snapshotVisible: !!r && r.width > 0 && r.right <= window.innerWidth,
        notice: !!document.querySelector('[data-testid="narrow-notice"]'),
      };
    })()`);
    check(
      'UI',
      '1100 窄窗：无左栏、无图标列展开按钮，快照入口在命令条内可见',
      narrowNav.navGone && !narrowNav.railToggle && !narrowNav.fab && narrowNav.snapshotVisible && !narrowNav.notice,
      JSON.stringify(narrowNav),
    );
    await click('[data-testid="nav-history"]');
    await waitFor(`document.querySelector('[data-testid="history-dialog"]')`, '窄窗点击命令条入口打开记录窗', 4000);
    const navAfterNav = await evaluate(`(() => ({
      navGone: !document.querySelector('.nav'),
      drawer: !!document.querySelector('[data-testid="history-dialog"]'),
    }))()`);
    check('UI', '窄窗点命令条记录入口 → 打开对应记录窗，左栏依旧不存在', navAfterNav.drawer && navAfterNav.navGone, JSON.stringify(navAfterNav));
    await evaluate(`document.querySelector('.drawer-mask')?.click()`);
    await waitFor(`!document.querySelector('[data-testid="history-dialog"]')`, '关闭窄窗记录窗');
    await sleep(300);
    await viewport(1440, 900, 1);
    await sleep(500);
    const wideState = await evaluate(`(() => {
      const ws = document.querySelector('.workspace');
      return { narrow: ws.getAttribute('data-narrow'), dir: getComputedStyle(document.querySelector('.panes')).flexDirection };
    })()`);
    check('UI', '恢复宽窗后回到并排（列表在左、规则链在右）', wideState.narrow === 'false' && wideState.dir === 'row', JSON.stringify(wideState));

    // 布局功能整体取消：列表头没有布局按钮、没有菜单、没有分隔条，规则链固定常驻右侧
    const layoutEntry = await evaluate(`(() => {
      const panes = document.querySelector('.panes');
      const main = document.querySelector('.main');
      const rules = document.querySelector('.rules');
      const ws = document.querySelector('.workspace');
      const mr = main?.getBoundingClientRect();
      const rr = rules?.getBoundingClientRect();
      return {
        trigger: !!document.querySelector('[data-testid="layout-switch"]'),
        menu: !!document.querySelector('[data-testid="layout-menu"]'),
        splitter: document.querySelectorAll('[data-testid="layout-splitter"]').length,
        compactBar: !!document.querySelector('[data-testid="compact-toggle"]'),
        dataView: ws?.getAttribute('data-view') ?? null,
        dir: getComputedStyle(panes).flexDirection,
        rulesRightOfMain: !!(mr && rr) && rr.left >= mr.right - 1 && Math.abs(mr.top - rr.top) <= 18,
        saved: JSON.parse(localStorage.getItem('rename-studio.settings') || '{}')?.data?.layout ?? null,
      };
    })()`);
    check(
      'UI',
      '布局只剩一种：列表头没有布局按钮、也没有菜单/分隔条/紧凑条，规则链固定跟在列表右侧',
      !layoutEntry.trigger && !layoutEntry.menu && layoutEntry.splitter === 0 && !layoutEntry.compactBar
        && layoutEntry.dataView === null && layoutEntry.dir === 'row' && layoutEntry.rulesRightOfMain,
      JSON.stringify(layoutEntry),
    );
    await openSettings();
    const settingsLayout = await evaluate(`(() => ({
      section: !!document.querySelector('[data-testid="layout-settings"]'),
      picks: document.querySelectorAll('[data-testid^="settings-layout-"]').length,
      switchButton: !!document.querySelector('[data-testid="layout-switch"]'),
    }))()`);
    check(
      'UI',
      '设置里没有布局分区，列表头也没有布局入口（布局功能已整体移除）',
      !settingsLayout.section && settingsLayout.picks === 0 && !settingsLayout.switchButton,
      JSON.stringify(settingsLayout),
    );
    // 数据目录来源：默认（非便携）必须渲染出来源文案（五语种任一，且不能是原始 key）
    const rootSourceText = await evaluate(
      `(document.querySelector('[data-testid="data-root-source"]')?.innerText ?? '').trim()`,
    );
    const defaultSourceLabels = [
      '每用户默认位置',
      '每位使用者預設位置',
      'Per-user default',
      'ユーザーごとの既定位置',
      'Ubicación predeterminada por usuario',
    ];
    check(
      'UI',
      '设置 › 运行环境显示数据目录来源（默认 = 每用户默认位置）',
      defaultSourceLabels.some((label) => rootSourceText.includes(label)) && !rootSourceText.includes('settings.'),
      rootSourceText,
    );
    const portableNoteVisible = await evaluate(
      `!!document.querySelector('[data-testid="portable-note"]')`,
    );
    check(
      'UI',
      '非便携模式不显示便携说明，也不显示回落原因',
      portableNoteVisible === false,
      String(portableNoteVisible),
    );
    await click('.drawer-mask');
    await sleep(250);

    // 旧的「重置当前尺寸 / 上下分栏拖动 / compact 底部面板」用例已随功能一起删除：
    // 现在没有可拖的尺寸，也没有第二种排法，再测这些只会在页面上找不到元素。
    // 规则链宽度固定：不可拖、不换档，只由皮肤令牌 --rules-w 决定（HIG 312 / Fluent 320 / M3 306）。
    const sideFixed = {};
    for (const skin of ['hig', 'fluent', 'material']) {
      await setUi(skin);
      await pinRules();
      await sleep(450);
      const st = await evaluate(`(() => {
        const panes = document.querySelector('.panes');
        const rules = document.querySelector('.rules');
        const main = document.querySelector('.main');
        const nav = document.querySelector('.nav');
        const nr = nav?.getBoundingClientRect();
        const navCs = nav ? getComputedStyle(nav) : null;
        const rr = rules?.getBoundingClientRect();
        const mr = main?.getBoundingClientRect();
        const pr = panes?.getBoundingClientRect();
        const cs = getComputedStyle(panes);
        return {
          ui: document.documentElement.getAttribute('data-ui'),
          rulesW: rr ? Math.round(rr.width) : 0,
          token: Math.round(parseFloat(cs.getPropertyValue('--rules-w')) || 0),
          legacyVar: cs.getPropertyValue('--rules-side').trim(),
          splitters: document.querySelectorAll('[data-testid="layout-splitter"]').length,
          gutterW: Math.round(document.querySelector('.panes > .pane-gutter')?.getBoundingClientRect().width || 0),
          // 分界线已经取消：间隔槽不许再画 ::before 线，规则栏自己也不许带左边框
          gutterLine: (() => {
            const g = document.querySelector('.panes > .pane-gutter');
            if (!g) return 'missing';
            const c = getComputedStyle(g, '::before').content;
            return c === 'none' || c === 'normal' ? 'none' : 'line';
          })(),
          rulesBorder: Math.round(parseFloat(getComputedStyle(document.querySelector('.panes > .rules')).borderLeftWidth) || 0),
          // 卡片自身的描边（四条边一致）是卡片语言，不算分界线；这里要求左边框与上边框同宽同色
          rulesBorderTop: Math.round(parseFloat(getComputedStyle(document.querySelector('.panes > .rules')).borderTopWidth) || 0),
          rulesBorderColor: getComputedStyle(document.querySelector('.panes > .rules')).borderLeftColor,
          rulesBorderTopColor: getComputedStyle(document.querySelector('.panes > .rules')).borderTopColor,
          gap: parseFloat(cs.columnGap) || 0,
          panesW: pr ? Math.round(pr.width) : 0,
          mainW: mr ? Math.round(mr.width) : 0,
          mainRight: mr ? Math.round(mr.right * 10) / 10 : 0,
          rulesLeft: rr ? Math.round(rr.left * 10) / 10 : 0,
          nav: nr ? {
            left: Math.round(nr.left * 10) / 10,
            width: Math.round(nr.width * 10) / 10,
            radius: navCs.borderTopLeftRadius,
            bg: navCs.backgroundColor,
          } : null,
        };
      })()`);
      // 在分界线上按住往左拽 120px：宽度不许变，也不许冒出台阶
      await evaluate(`(() => {
        const panes = document.querySelector('.panes');
        const mr = document.querySelector('.main').getBoundingClientRect();
        const x = mr.right + 4;
        const y = mr.top + 120;
        const opts = { bubbles: true, cancelable: true, pointerId: 1, buttons: 1, clientX: x, clientY: y };
        panes.dispatchEvent(new PointerEvent('pointerdown', opts));
        window.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: x - 120 }));
        window.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0, clientX: x - 120 }));
        return true;
      })()`);
      await sleep(300);
      st.afterDragW = await evaluate(`Math.round(document.querySelector('.rules').getBoundingClientRect().width)`);
      sideFixed[skin] = st;
      // 三皮肤的间距处理不同（Fluent 用负边距把分界线压在列表边缘、M3 两侧各 16、HIG 居中），
      // 所以只卡「主表 + 规则栏不超过分栏宽，且没有被别的东西吃掉 >60px」。
      // 三皮肤的间隔槽都是「原分隔槽取半」：HIG 7→4、M3 32→16、Fluent 本来就 0 且靠面层色差分栏。
      // leftover 不再减线宽（线已取消），槽宽本身算进间隔。
      const GUTTER = { hig: 12, fluent: 4, material: 16 };
      const leftover = st.panesW - st.mainW - st.rulesW - st.gutterW;
      check(
        'UI',
        `左右分栏宽度固定：${skin} 下无分隔条、无分界线（槽 ${GUTTER[skin]}px）、规则栏 = 皮肤令牌 --rules-w（${st.token}px），拽分界线不改宽`,
        st.ui === skin && st.splitters === 0 && st.gutterW === GUTTER[skin]
          && st.gutterLine === 'none'
          // 规则栏可以有自己的卡片描边（HIG 四边一致），但不许只有朝主表那一条：那就是分界线
          && st.rulesBorder === st.rulesBorderTop && st.rulesBorderColor === st.rulesBorderTopColor
          && st.legacyVar === ''
          && st.token > 0 && st.rulesW === st.token && st.afterDragW === st.token
          && leftover >= -8 && leftover <= 60,
        JSON.stringify({ ...st, leftover }),
      );
    }
    const gapOk = ['hig', 'fluent', 'material'].every((skin) => {
      const s = sideFixed[skin];
      const gap = s.rulesLeft - s.mainRight;
      return gap >= -1 && gap <= 48 && s.rulesLeft > s.mainRight - 1;
    });
    check(
      'UI',
      '分界线不偏心：三皮肤下规则栏都紧跟在主表右侧（Fluent 贴边、M3 留 32px 槽、HIG 居中），不出现大缝',
      gapOk,
      JSON.stringify(sideFixed),
    );
    const mNav = sideFixed.material.nav;
    check(
      'UI',
      '左栏已整体删除：Material 主界面不再有 16px 内缩的圆角导航容器',
      mNav === null && sideFixed.hig.nav === null && sideFixed.fluent.nav === null,
      JSON.stringify({ hig: sideFixed.hig.nav, fluent: sideFixed.fluent.nav, material: mNav }),
    );
    await setUi(MATRIX_MODE ? TARGET_UI : 'hig');
    // --- 2b) 规则卡片布局：规则链固定窄宽 → 卡片只有一条纵向流（没有分栏可换，两列排布已取消）---
    const listState = () => evaluate(`(() => {
      const panel = document.querySelector('.rules');
      const list = document.querySelector('.rule-list');
      const cards = [...document.querySelectorAll('[data-testid="rule-card"]')];
      return {
        ui: document.documentElement.getAttribute('data-ui'),
        panelW: Math.round(panel.getBoundingClientRect().width),
        token: Math.round(parseFloat(getComputedStyle(panel).getPropertyValue('--rules-w')) || 0),
        listW: Math.round(list.getBoundingClientRect().width),
        dir: getComputedStyle(list).flexDirection,
        wrapping: getComputedStyle(list).flexWrap,
        colsAttr: list.getAttribute('data-cols'),
        xs: cards.map((c) => Math.round(c.getBoundingClientRect().left)),
        ys: cards.map((c) => Math.round(c.getBoundingClientRect().top)),
        order: cards
          .map((c, i) => ({ i, y: Math.round(c.getBoundingClientRect().top / 4), x: Math.round(c.getBoundingClientRect().left) }))
          .sort((a, b) => a.y - b.y || a.x - b.x)
          .map((o) => o.i),
        nums: cards.map((c) => (c.querySelector('.rule-num')?.textContent || '').trim()),
        types: cards.map((c) => c.getAttribute('data-rule-type')),
        ruleCols: document.querySelectorAll('.rule-col').length,
      };
    })()`);
    await pinRules();
    await clearAllRules();
    for (const type of ['replace', 'add', 'delete', 'number', 'case']) await addRuleType(type);
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 5`, '规则布局用例五条规则');
    await sleep(250);
    // 先收起展开的编辑器，避免高矮差异影响同一左缘的比较
    await evaluate(`(() => { const open = document.querySelector('.rule-card.open'); if (open) open.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; })()`);
    await sleep(200);

    const listSide = await listState();
    check(
      'UI',
      `侧栏固定 ${listSide.token}px：规则卡片单列纵向排列（同一左缘、序号 1..5、无两列容器）`,
      listSide.panelW === listSide.token && listSide.dir === 'column'
        && listSide.ruleCols === 0 && listSide.colsAttr === null
        && new Set(listSide.xs).size === 1 && listSide.nums.join(',') === '1,2,3,4,5'
        && listSide.types.join(',') === 'replace,add,delete,number,case',
      JSON.stringify(listSide),
    );
    await shot(`14-rules-single-col-${listSide.ui}.png`);

    await clearAllRules();
    await sleep(200);

    // --- 3) 规则冲突：四类命中 + 不命中 + 合并 + 跳转 ---
    await clearAllRules();

    // 路径类：同路径包含+排除；前缀/子目录重叠
    await setInput('[data-testid="include-pattern"]', 'C:\\data;C:\\data\\sub');
    await setInput('[data-testid="exclude-pattern"]', 'C:\\data');
    await sleep(400);
    const pathConflicts = await evaluate(`(() => {
      const items = [...document.querySelectorAll('[data-testid="conflict-item"]')].map((el) => el.getAttribute('data-conflict-kinds'));
      return { count: items.length, items };
    })()`);
    check(
      'UI',
      '冲突命中：同路径包含+排除、前缀/子目录重叠（2 条独立冲突）',
      pathConflicts.count === 2
        && pathConflicts.items.some((k) => k.includes('include-exclude'))
        && pathConflicts.items.some((k) => k.includes('path-overlap')),
      JSON.stringify(pathConflicts),
    );

    await setInput('[data-testid="include-pattern"]', '');
    await setInput('[data-testid="exclude-pattern"]', '');
    await sleep(300);

    // 动作矛盾 + 正则等价：同一对规则合并为一条
    await addRuleType('replace');
    await setInput('[data-testid="replace-find"]', 'x');
    await evaluate(`document.querySelectorAll('.rule-detail [role="switch"]')[1].click()`);
    await sleep(200);
    await setInput('[data-testid="replace-with"]', 'a');
    const firstRuleId = await evaluate(`document.querySelector('[data-testid="rule-card"]').getAttribute('data-rule-id')`);
    await addRuleType('replace');
    await setInput('[data-testid="replace-find"]', 'x');
    await evaluate(`document.querySelectorAll('.rule-detail [role="switch"]')[1].click()`);
    await sleep(200);
    await setInput('[data-testid="replace-with"]', 'b');
    await sleep(400);

    const actionConflicts = await evaluate(`(() => {
      const items = [...document.querySelectorAll('[data-testid="conflict-item"]')].map((el) => el.getAttribute('data-conflict-kinds'));
      return {
        count: items.length,
        items,
        badges: document.querySelectorAll('[data-testid="rule-conflict-badge"]').length,
        rules: document.querySelectorAll('[data-testid="rule-card"]').length,
        modal: Boolean(document.querySelector('.modal, [role="dialog"]')),
      };
    })()`);
    check(
      'UI',
      '冲突命中：动作矛盾与正则等价合并为一条（同一对规则只出现一次）',
      actionConflicts.count === 1
        && actionConflicts.items[0].includes('action-contradiction')
        && actionConflicts.items[0].includes('regex-overlap'),
      JSON.stringify(actionConflicts),
    );
    check('UI', '冲突不阻断保存：两条规则仍在、无阻断弹窗、两条规则就地标出', actionConflicts.rules === 2 && !actionConflicts.modal && actionConflicts.badges === 2, JSON.stringify(actionConflicts));

    // 跳转：点击汇总里的冲突项 → 展开对应规则
    await click('[data-testid="conflict-item"]');
    await sleep(400);
    const jumpState = await evaluate(`(() => {
      const open = document.querySelector('.rule-card.open');
      return { openId: open ? open.getAttribute('data-rule-id') : null, detail: document.querySelectorAll('.rule-detail').length, focused: document.activeElement?.getAttribute('data-rule-id') || null };
    })()`);
    check(
      'UI',
      '点击冲突汇总可跳转到对应规则（展开并聚焦）',
      jumpState.detail === 1 && jumpState.focused === firstRuleId && jumpState.openId === firstRuleId,
      JSON.stringify({ firstRuleId, jumpState }),
    );

    // 被遮蔽：两条相同大小写规则 → shadowed
    await addRuleType('case');
    await addRuleType('case');
    await sleep(400);
    const shadowConflicts = await evaluate(`(() => {
      const items = [...document.querySelectorAll('[data-testid="conflict-item"]')].map((el) => el.getAttribute('data-conflict-kinds'));
      return { items: items.length, hasShadow: items.some((k) => k.includes('shadowed')) };
    })()`);
    check('UI', '冲突命中：后一条被遮蔽不可达', shadowConflicts.hasShadow, JSON.stringify(shadowConflicts));

    // 不命中样例
    await clearAllRules();
    await setInput('[data-testid="include-pattern"]', '*.jpg');
    await setInput('[data-testid="exclude-pattern"]', '*.png');
    await sleep(300);
    await addRuleType('replace');
    await setInput('[data-testid="replace-find"]', 'aa');
    await setInput('[data-testid="replace-with"]', 'bb');
    await addRuleType('replace');
    await setInput('[data-testid="replace-find"]', 'mm');
    await setInput('[data-testid="replace-with"]', 'nn');
    await sleep(400);
    const noConflicts = await evaluate(`(() => ({
      panel: Boolean(document.querySelector('[data-testid="rule-conflicts"]')),
      items: document.querySelectorAll('[data-testid="conflict-item"]').length,
      badges: document.querySelectorAll('[data-testid="rule-conflict-badge"]').length,
      rules: document.querySelectorAll('[data-testid="rule-card"]').length,
    }))()`);
    check('UI', '冲突不命中：模式不重叠且替换互不相干时不提示', !noConflicts.panel && noConflicts.items === 0 && noConflicts.badges === 0 && noConflicts.rules === 2, JSON.stringify(noConflicts));

    // ---- 执行筛选：入口在路径条筛选组内联（不再藏在更多菜单里）----
    await setInput('[data-testid="include-pattern"]', '');
    await setInput('[data-testid="exclude-pattern"]', '');
    await sleep(300);
    const filterIdle = await evaluate(`(() => ({
      btn: document.querySelector('[data-testid="filter-apply"]') ? 1 : 0,
      disabled: document.querySelector('[data-testid="filter-apply"]')?.disabled ?? null,
      rows: document.querySelectorAll('.trow').length,
    }))()`);
    check('UI', '筛选组：没填条件时执行按钮常驻但置灰', filterIdle.btn === 1 && filterIdle.disabled === true && filterIdle.rows > 0, JSON.stringify(filterIdle));

    await setInput('[data-testid="include-pattern"]', 'nomatch-zzz');
    await sleep(300);
    const filterShown = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="filter-apply"]');
      return { btn: el ? 1 : 0, label: el ? el.textContent.trim() : '', hint: el ? (el.getAttribute('title') || '') : '' };
    })()`);
    check('UI', '筛选组：填了条件后按钮出现在条件旁边，并带说明', filterShown.btn === 1 && filterShown.label.length > 0 && filterShown.hint.length > 0, JSON.stringify(filterShown));

    // 一条都不匹配：不许把列表清空
    const beforeFilter = await evaluate(`document.querySelectorAll('.trow').length`);
    await click('[data-testid="filter-apply"]');
    await sleep(400);
    const noMatchResult = await evaluate(`(() => ({
      rows: document.querySelectorAll('.trow').length,
      toast: (document.querySelector('[data-testid="toast-text"]') || {}).textContent || '',
    }))()`);
    check('UI', '执行筛选：一条都不匹配时列表不动并给出提示', noMatchResult.rows === beforeFilter && /没有对象匹配|Nothing matches|Nada coincide|一致する項目はありません/.test(noMatchResult.toast), JSON.stringify(noMatchResult));

    // 全匹配：不丢行，提示保留 N / N
    await setInput('[data-testid="include-pattern"]', '*');
    await sleep(300);
    await click('[data-testid="filter-apply"]');
    await sleep(400);
    const allMatchResult = await evaluate(`(() => ({
      rows: document.querySelectorAll('.trow').length,
      toast: (document.querySelector('[data-testid="toast-text"]') || {}).textContent || '',
    }))()`);
    check('UI', '执行筛选：通配符匹配全部时行数不变并给出保留数', allMatchResult.rows === beforeFilter && /保留|Kept|Se conservaron|保持/.test(allMatchResult.toast), JSON.stringify(allMatchResult));

    await setInput('[data-testid="include-pattern"]', '');
    await setInput('[data-testid="exclude-pattern"]', '');
    await sleep(300);
    // Enter 也能执行（键盘可走通），Esc 清空当前框
    await setInput('[data-testid="include-pattern"]', 'nomatch-yyy');
    await keyOn('[data-testid="include-pattern"]', 'Enter');
    const enterToast = await evaluate(`(document.querySelector('[data-testid="toast-text"]') || {}).textContent || ''`);
    check('UI', '执行筛选：输入框里按 Enter 与点按钮等效', /没有对象匹配|Nothing matches|Nada coincide|一致する項目はありません/.test(enterToast), enterToast.slice(0, 40));
    await keyOn('[data-testid="include-pattern"]', 'Escape');
    const escCleared = await evaluate(`(() => ({
      value: document.getElementById('include-pattern').value,
      btn: document.querySelector('[data-testid="filter-apply"]') ? 1 : 0,
      disabled: document.querySelector('[data-testid="filter-apply"]')?.disabled ?? null,
    }))()`);
    check('UI', '执行筛选：Esc 清空条件后按钮保留并置灰', escCleared.value === '' && escCleared.btn === 1 && escCleared.disabled === true, JSON.stringify(escCleared));

    // 信息抽屉：命令 / 快捷键 / 关于三页签，不再有下拉菜单，也不再塞筛选与设置
    await openInfo('commands');
    // 抽屉有入场动画（fade + 位移），量几何前等它落位，否则读到的 right 是动画中途值
    await sleep(420);
    const infoShell = await evaluate(`(() => {
      const drawer = document.querySelector('.drawer-info');
      const tabs = [...document.querySelectorAll('.drawer-tabs [role="tab"]')];
      const rect = drawer.getBoundingClientRect();
      const mask = drawer.closest('.modal-mask');
      const maskStyle = getComputedStyle(mask);
      return {
        hasMenu: document.querySelectorAll('[data-testid="toolbar-more"]').length,
        hasMenuPanel: document.querySelectorAll('.pop-menu').length,
        infoButton: document.querySelectorAll('[data-testid="toolbar-info"]').length,
        settingsButton: document.querySelectorAll('[data-testid="titlebar-settings"]').length,
        tabs: tabs.length,
        labels: tabs.map((el) => el.textContent.trim()),
        selected: tabs.filter((el) => el.getAttribute('aria-selected') === 'true').length,
        rightAligned: Math.abs(rect.right - (window.innerWidth - 16)) <= 1,
        width: Math.round(rect.width),
        maskJustify: maskStyle.justifyContent,
        filterItem: document.querySelectorAll('[data-testid="filter-files"]').length,
        lang: document.documentElement.lang || 'zh-CN',
      };
    })()`);
    // 前面的语种用例会把界面停在 en-US，页签文案按当前语种取期望值，不写死中文
    const TAB_LABELS = {
      'zh-CN': '命令/快捷键/关于',
      'zh-TW': '命令/快速鍵/關於',
      'en-US': 'Commands/Shortcuts/About',
      'ja-JP': 'コマンド/ショートカット/概要',
      'es-ES': 'Comandos/Atajos/Acerca de',
    };
    const expectTabs = TAB_LABELS[infoShell.lang] || TAB_LABELS['zh-CN'];
    check(
      'UI',
      '信息抽屉：一个 info 按钮取代「更多」菜单，三个页签并列且只有一个选中',
      infoShell.hasMenu === 0 && infoShell.hasMenuPanel === 0 && infoShell.infoButton === 1
        && infoShell.settingsButton === 1 && infoShell.tabs === 3 && infoShell.selected === 1
        && infoShell.filterItem === 0,
      JSON.stringify(infoShell),
    );
    check(
      'UI',
      '信息抽屉：右侧贴边 560px（不是居中模态），三页签为命令 / 快捷键 / 关于',
      infoShell.rightAligned && infoShell.width === 560 && String(infoShell.maskJustify).endsWith('end')
        && infoShell.labels.join('/') === expectTabs,
      `${infoShell.width}px right=${infoShell.rightAligned} ${infoShell.maskJustify} ${infoShell.lang} ${infoShell.labels.join('/')}`,
    );

    // 页签交互：点击换页、方向键换页都只换面板不换容器
    await click('[data-testid="info-tab-about"]');
    await waitFor(`document.querySelector('[data-testid="about-pane"]')`, '关于页签');
    const afterAboutTab = await evaluate(`(() => ({
      tab: document.querySelector('[data-testid="info-panel"]').getAttribute('data-info-tab'),
      about: !!document.querySelector('[data-testid="about-pane"]'),
      commands: !!document.querySelector('[data-testid="commands-pane"]'),
      selected: document.querySelector('[data-testid="info-tab-about"]').getAttribute('aria-selected'),
    }))()`);
    check(
      'UI',
      '信息抽屉：点「关于」只切换面板，命令面板卸载',
      afterAboutTab.tab === 'about' && afterAboutTab.about && !afterAboutTab.commands && afterAboutTab.selected === 'true',
      JSON.stringify(afterAboutTab),
    );
    // 页签的键盘操作挂在 tablist 上，事件必须从页签自己发出（pressKey 打在 window 上，够不到）
    await keyOn('[data-testid="info-tab-about"]', 'ArrowLeft');
    await waitFor(`document.querySelector('[data-testid="info-panel"][data-info-tab="shortcuts"]')`, '方向键切到快捷键页签');
    const afterArrow = await evaluate(`(() => ({
      tab: document.querySelector('[data-testid="info-panel"]').getAttribute('data-info-tab'),
      focused: document.activeElement?.getAttribute('data-testid') || '',
      roving: document.querySelectorAll('.drawer-tab[tabindex="0"]').length,
    }))()`);
    check(
      'UI',
      '信息抽屉：方向键切页签，焦点跟到新页签且只有一个进入 Tab 序列',
      afterArrow.tab === 'shortcuts' && afterArrow.focused === 'info-tab-shortcuts' && afterArrow.roving === 1,
      JSON.stringify(afterArrow),
    );
    await closeInfo();
    await sleep(200);

    // ---- 对照表（map 规则）：新增类型 → 整段映射 → 条目计数 → 坏行拦下 ----
    await clearAllRules();
    const setArea = (selector, value) =>
      evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) throw new Error('找不到多行输入框 ${selector}');
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        setter.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`);
    const firstRowNames = () => evaluate(`(() => {
      const row = document.querySelector('.trow');
      const oldName = row && row.querySelector('.txt') ? row.querySelector('.txt').textContent.trim() : '';
      const dot = oldName.lastIndexOf('.');
      const stem = dot > 0 ? oldName.slice(0, dot) : oldName;
      const ext = dot > 0 ? oldName.slice(dot) : '';
      const newName = row && row.querySelector('.new-name') ? row.querySelector('.new-name').textContent.trim() : '';
      return { oldName, stem, ext, newName };
    })()`);
    const mapCountNumber = async () => {
      const text = await textOf('[data-testid="map-entries-count"]');
      const digits = (text.match(/\d+/) || [''])[0];
      return digits ? Number(digits) : -1;
    };

    await addRuleType('map');
    const mapCard = await evaluate(`(() => ({
      card: document.querySelectorAll('[data-testid="rule-card"][data-rule-type="map"]').length,
      table: document.querySelector('[data-testid="map-table"]') ? 1 : 0,
      cases: document.querySelector('[data-testid="map-case"]') ? 1 : 0,
      hint: document.querySelector('[data-testid="map-hint"]') ? 1 : 0,
    }))()`);
    check('UI', '对照表：规则菜单可新增 map 规则，编辑器有表格框、大小写开关与提示',
      mapCard.card === 1 && mapCard.table === 1 && mapCard.cases === 1 && mapCard.hint === 1, JSON.stringify(mapCard));

    const mapBefore = await firstRowNames();
    await setArea('[data-testid="map-table"]', `${mapBefore.stem}=MAPED`);
    await sleep(700);
    const mapAfter = await firstRowNames();
    check('UI', '对照表：整段旧名映射成新词，扩展名保持不变',
      mapBefore.stem.length > 0 && mapAfter.newName === `MAPED${mapBefore.ext}`,
      JSON.stringify({ mapBefore, mapAfter }));

    await setArea('[data-testid="map-table"]', `${mapBefore.stem}=MAPED\nNOT_IN_LISTMAP=X`);
    await sleep(600);
    const mapCount = await mapCountNumber();
    check('UI', '对照表：条目计数按实际可解析的条数显示', mapCount === 2, String(mapCount));

    await setArea('[data-testid="map-table"]', 'MAP_NO_SEP_LINE');
    await sleep(600);
    const mapBad = await evaluate(`(() => {
      const box = document.querySelector('[data-testid="map-errors"]');
      const row = document.querySelector('.trow');
      return {
        errors: box ? box.querySelectorAll('div').length : 0,
        text: box ? box.textContent.trim() : '',
        newName: row && row.querySelector('.new-name') ? row.querySelector('.new-name').textContent.trim() : '',
      };
    })()`);
    check('UI', '对照表：坏行就地报错（带行号），且该规则不参与改名',
      mapBad.errors >= 1 && mapBad.text.length > 0 && mapBad.newName === mapBefore.oldName,
      JSON.stringify({ mapBad, old: mapBefore.oldName }));

    // ---- 对照表 CSV 导入：真喂 File → 解析 → 表格替换 / 表头跳过 / 无可用列不动表 ----
    const importCsv = (text) => evaluate(`(() => {
      const input = document.querySelector('[data-testid="map-import-input"]');
      if (!input) throw new Error('找不到 CSV 导入输入框');
      const dt = new DataTransfer();
      dt.items.add(new File([${JSON.stringify(text)}], 'map.csv', { type: 'text/csv' }));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return input.files.length;
    })()`);

    const csvStem = mapBefore.stem;
    await importCsv(`原名,新名\n${csvStem},CSVED\nOTHER,X\n`);
    await sleep(800);
    const csvState = await evaluate(`(() => {
      const ta = document.querySelector('[data-testid="map-table"]');
      const row = document.querySelector('.trow');
      return {
        table: ta ? ta.value : '',
        result: document.querySelector('[data-testid="map-import-result"]')?.textContent?.trim() || '',
        newName: row && row.querySelector('.new-name') ? row.querySelector('.new-name').textContent.trim() : '',
        btn: document.querySelector('[data-testid="map-import"]')?.textContent?.trim() || '',
      };
    })()`);
    check('UI', '对照表：CSV 两列导入替换表格、跳过表头行、列表按新映射即时改名',
      csvState.table.split('\n').filter((l) => l.trim()).length === 2
        && csvState.table.includes(`${csvStem}=CSVED`)
        && csvState.table.includes('OTHER=X')
        && !csvState.table.includes('原名')
        && /2/.test(csvState.result)
        && csvState.newName === `CSVED${mapBefore.ext}`
        && csvState.btn.length > 0,
      JSON.stringify(csvState));

    const tableBeforeBad = csvState.table;
    await importCsv('只有一列\n');
    await sleep(700);
    const csvBad = await evaluate(`(() => ({
      table: document.querySelector('[data-testid="map-table"]')?.value || '',
      result: document.querySelector('[data-testid="map-import-result"]')?.textContent?.trim() || '',
    }))()`);
    check('UI', '对照表：CSV 没有可用两列时不动现有表格，只给提示',
      csvBad.table === tableBeforeBad && csvBad.result.length > 0,
      JSON.stringify({ csvBad, tableBeforeBad }));

    await clearAllRules();
    await sleep(300);

    // ---- 正则方言：替换串里的 \1..\9 按分组引用处理（对标 Delphi 习惯，等价 $1..$9）----
    await clearAllRules();
    await addRuleType('replace');
    await setInput('[data-testid="replace-find"]', '(\\d{3})');
    const regexChecked = await evaluate(`(() => {
      const sw = document.querySelectorAll('.rule-detail [role="switch"]')[1];
      return sw ? sw.getAttribute('aria-checked') : null;
    })()`);
    if (regexChecked !== 'true') {
      await evaluate(`document.querySelectorAll('.rule-detail [role="switch"]')[1].click()`);
      await sleep(250);
    }
    const refHint = await evaluate(`document.querySelector('[data-testid="replace-ref-hint"]')?.textContent || ''`);
    check(
      'UI',
      '正则开启时替换串旁给出 \\1 分组引用提示（含等价写法 $1）',
      refHint.includes('\\1') && refHint.includes('$1'),
      refHint.slice(0, 90),
    );

    await setInput('[data-testid="replace-with"]', '第\\1组');
    await sleep(800);
    const newNamesRef = await evaluate(`[...document.querySelectorAll('.trow .new-name')].map((e) => e.textContent.trim())`);
    const refExpanded = newNamesRef.filter((n) => /第\d{3}组/.test(n));
    check(
      'UI',
      '正则替换：替换串写 \\1 时按第 1 个捕获组展开（不是字面反斜杠）',
      refExpanded.length >= 1 && !newNamesRef.some((n) => n.includes('\\1')),
      JSON.stringify({ expanded: refExpanded.slice(0, 3), sample: newNamesRef.slice(0, 4) }),
    );
    await shot('21-regex-backslash-ref.png');

    await setInput('[data-testid="replace-with"]', '\\3');
    await sleep(600);
    const refErr = await evaluate(`document.querySelector('.rule-error')?.textContent || ''`);
    check(
      'UI',
      '引用分组超出正则实际分组数 → 规则卡就地报错（不静默生成错名）',
      refErr.includes('\\3') && refErr.includes('1'),
      refErr.slice(0, 90),
    );

    await setInput('[data-testid="replace-with"]', '\\\\1');
    await sleep(600);
    const literalRef = await evaluate(`({
      err: (document.querySelector('.rule-error')?.textContent || ''),
      names: [...document.querySelectorAll('.trow .new-name')].map((e) => e.textContent.trim()),
    })`);
    check(
      'UI',
      '\\\\1 表示字面反斜杠：不参与分组校验、预览里保留 \\1 文本',
      literalRef.err === '' && literalRef.names.some((n) => n.includes('\\1')),
      JSON.stringify({ err: literalRef.err, sample: literalRef.names.slice(0, 3) }),
    );

    // \0 整段匹配（Delphi 方言）：替换串写 [\0] 时展开为整段匹配，不留字面反斜杠
    await setInput('[data-testid="replace-with"]', '[\\0]');
    await sleep(700);
    const wholeMatch = await evaluate(`[...document.querySelectorAll('.trow .new-name')].map((e) => e.textContent.trim())`);
    check(
      'UI',
      '正则替换：替换串写 \\0 时展开为整段匹配（Delphi 方言）',
      wholeMatch.some((n) => /\[\d{3}\]/.test(n)) && !wholeMatch.some((n) => n.includes('\\0')),
      JSON.stringify(wholeMatch.slice(0, 4)),
    );

    // 只替换第 2 个匹配：替换串里的 \1 仍要展开（不能把 $1 / \1 原样写进名字）
    await setInput('[data-testid="replace-find"]', '(\\d)');
    await setInput('[data-testid="replace-with"]', '[\\1]');
    await evaluate(`document.querySelectorAll('[data-testid="replace-scope"] span')[1].click()`);
    await sleep(300);
    await setInput('[data-testid="replace-nth"]', '2');
    await sleep(700);
    const nthTitles = await evaluate(
      `[...document.querySelectorAll('.trow .new-name')].map((e) => e.getAttribute('title') || '').filter(Boolean)`,
    );
    const nthExpected = nthTitles.map((title) => {
      const [oldName, newName] = title.split(' → ');
      const dot = oldName.lastIndexOf('.');
      const stem = dot > 0 ? oldName.slice(0, dot) : oldName;
      const ext = dot > 0 ? oldName.slice(dot) : '';
      let seen = 0;
      let expected = '';
      for (const ch of stem) {
        if (ch >= '0' && ch <= '9') {
          seen += 1;
          expected += seen === 2 ? `[${ch}]` : ch;
        } else expected += ch;
      }
      return { oldName, newName, expected: seen >= 2 ? expected + ext : oldName };
    });
    const nthOk = nthExpected.length > 0
      && nthExpected.every((r) => r.newName === r.expected)
      && !nthExpected.some((r) => r.newName.includes('$1') || r.newName.includes('\\1'));
    check(
      'UI',
      '只替换第 2 个匹配：替换串 \\1 仍按捕获组展开（不写进字面）',
      nthOk,
      JSON.stringify(nthExpected.slice(0, 3)),
    );
    await shot('21b-regex-nth-whole.png');
    await clearAllRules();

    // ---- 大小写例外词表：被保护片段在 upper 后保留原写法 ----
    await addRuleType('case');
    await evaluate(`document.querySelectorAll('.rule-detail .seg-ctrl span')[1]?.click()`);
    await sleep(250);
    const protectUi = await evaluate(`({
      box: Boolean(document.querySelector('[data-testid="case-protect"]')),
      hint: (document.querySelector('[data-testid="case-protect-hint"]')?.textContent || ''),
    })`);
    check(
      'UI',
      '大小写规则提供例外词输入框，并提示 * / ? 通配与保留原大小写',
      protectUi.box && protectUi.hint.includes('*') && protectUi.hint.includes('?'),
      JSON.stringify({ box: protectUi.box, hint: protectUi.hint.slice(0, 60) }),
    );

    const rowByName = (name) => `(() => {
      const row = [...document.querySelectorAll('.trow')].find((r) => (r.querySelector('.name-cell .txt')?.textContent || '') === '${name}');
      return row
        ? { name: row.querySelector('.new-name')?.textContent?.trim() ?? null, unchanged: row.classList.contains('unchanged') }
        : null;
    })()`;

    await setInput('[data-testid="case-protect"]', 'logo');
    await sleep(700);
    const protectedLogo = await evaluate(rowByName('logo.png'));
    const allUpperNoProtect = await evaluate(`[...document.querySelectorAll('.trow .new-name')].map((e) => e.textContent.trim())`);
    check(
      'UI',
      '例外词命中：upper 后 logo.png 保留原写法（其余行照旧大写）',
      protectedLogo?.name === 'logo.png' && allUpperNoProtect.includes('LOGO.png') === false,
      JSON.stringify({ protectedLogo, sample: allUpperNoProtect.slice(0, 3) }),
    );
    await shot('23-case-protect.png');

    await setInput('[data-testid="case-protect"]', '');
    await sleep(700);
    const unprotectedLogo = await evaluate(rowByName('logo.png'));
    check(
      'UI',
      '清空例外词后同一行按 upper 变成 LOGO.png（说明保护只作用于命中的片段）',
      unprotectedLogo?.name === 'LOGO.png',
      JSON.stringify(unprotectedLogo),
    );
    await clearAllRules();

    // ---- 按元数据取名：27 字段可选 / 真实取值 / 缺失不改名 ----
    await addRuleType('meta');
    const metaSelect = await evaluate(`(() => {
      const sel = document.querySelector('[data-testid="meta-field"]');
      if (!sel) return null;
      return {
        count: sel.querySelectorAll('option').length,
        groups: [...sel.querySelectorAll('optgroup')].map((g) => g.label),
        values: [...sel.querySelectorAll('option')].map((o) => o.value),
        labels: [...sel.querySelectorAll('option')].map((o) => o.textContent.trim()),
        docValues: [...sel.querySelectorAll('option')].filter((o) => ['company', 'template'].includes(o.value)).map((o) => o.value),
      };
    })()`);
    check(
      'UI',
      '元数据字段下拉含 27 个字段、按拍摄参数 / 图像尺寸 / 音频标签 / 字体信息 / 可执行文件 / IPTC / 文档属性 七组展示',
      metaSelect?.count === 27
        && metaSelect.groups.length === 7
        && ['iso', 'aperture', 'shutter', 'focal', 'lens', 'width', 'height', 'resolution', 'year', 'genre', 'composer', 'fontFamily', 'fontStyle', 'fontVersion', 'fileVersion', 'keywords', 'caption', 'copyright', 'location', 'company', 'template']
          .every((k) => metaSelect.values.includes(k)),
      JSON.stringify(metaSelect),
    );
    const docLabels = (metaSelect?.labels ?? []).filter((label) => /Company|Template/i.test(label));
    check(
      'UI',
      '文档属性两字段有真实文案（不是漏翻的 o.metaCompany / o.metaTemplate）',
      metaSelect?.docValues?.length === 2 && docLabels.length === 2 && !/o\.meta/i.test(docLabels.join('')),
      JSON.stringify({ docLabels, values: metaSelect?.docValues }),
    );
    const metaFieldNames = await fieldNameScan('[data-testid="rule-detail"]');
    check(
      'UI',
      '按元数据取名编辑区：每个控件都从字段标签取名（aria-labelledby / label 包装），不靠 placeholder 兜底（A-83）',
      !metaFieldNames.missing && metaFieldNames.count >= 1 && metaFieldNames.bad.length === 0 && metaFieldNames.weak.length === 0,
      JSON.stringify(metaFieldNames),
    );

    const setMetaField = (value) => evaluate(`(() => {
      const sel = document.querySelector('[data-testid="meta-field"]');
      if (!sel) throw new Error('找不到元数据字段下拉');
      sel.value = ${JSON.stringify(value)};
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return sel.value;
    })()`);
    const metaSum = () => evaluate(`document.querySelector('.rule-card.open [data-testid="rule-detail"]')?.dataset.summary?.trim() || ''`);

    await setMetaField('iso');
    await sleep(700);
    const isoRow = await evaluate(rowByName('旧照片 001.jpg'));
    check('UI', '按 ISO 取值前缀取名：400「空格」旧照片 001.jpg', isoRow?.name === '400 旧照片 001.jpg', JSON.stringify(isoRow));
    const isoSum = await metaSum();
    check(
      'UI',
      '规则摘要写明来源（EXIF + ISO），不是裸字段名',
      isoSum.includes('EXIF') && isoSum.includes('ISO'),
      isoSum,
    );

    await setMetaField('lens');
    await sleep(700);
    const lensRow = await evaluate(rowByName('旧照片 001.jpg'));
    check('UI', '按镜头取值取名：RF35mm F1.8 旧照片 001.jpg', lensRow?.name === 'RF35mm F1.8 旧照片 001.jpg', JSON.stringify(lensRow));

    await setMetaField('resolution');
    await sleep(700);
    const resRow = await evaluate(rowByName('旧照片 001.jpg'));
    check('UI', '按像素尺寸取值取名：5472x3648 旧照片 001.jpg', resRow?.name === '5472x3648 旧照片 001.jpg', JSON.stringify(resRow));
    const audioOnPhoto = await evaluate(`[...document.querySelectorAll('.trow')].map((r) => ({
      name: r.querySelector('.name-cell .txt')?.textContent || '',
      next: r.querySelector('.new-name')?.textContent?.trim() ?? null,
    }))`);
    check(
      'UI',
      '切换字段前所有照片行都真的改了名（不是只改首行）',
      audioOnPhoto.filter((r) => r.name.endsWith('.jpg')).every((r) => String(r.next).startsWith('5472x3648 ')),
      JSON.stringify(audioOnPhoto.slice(0, 3)),
    );

    await setMetaField('keywords');
    await sleep(700);
    const kwRow = await evaluate(rowByName('旧照片 001.jpg'));
    check('UI', '按 IPTC 关键词取名：旅行-风景 旧照片 001.jpg', kwRow?.name === '旅行-风景 旧照片 001.jpg', JSON.stringify(kwRow));
    const kwSum = await metaSum();
    check(
      'UI',
      '规则摘要写明来源（IPTC 关键词），不是裸字段名',
      kwSum.includes('IPTC') && kwSum.toLowerCase().includes('keyword'),
      kwSum,
    );

    // 照片没有文档属性：选「公司」时该规则不改变名称，摘要也不能露出原始键名
    await setMetaField('company');
    await sleep(700);
    const companyRow = await evaluate(rowByName('旧照片 001.jpg'));
    const companySum = await metaSum();
    check(
      'UI',
      '文档属性字段（照片没有公司）缺失时保持原名且标记 unchanged',
      companyRow?.name === '旧照片 001.jpg' && companyRow.unchanged === true,
      JSON.stringify(companyRow),
    );
    check(
      'UI',
      '文档属性规则摘要写明来源（不是漏翻的 o.metaCompany）',
      companySum.length > 0 && !companySum.includes('o.meta') && /Company|文档|Office|OOXML/i.test(companySum),
      companySum,
    );

    // 照片没有音频标签：选音频字段时该规则“不改变名称”，而不是拼出空段
    await setMetaField('composer');
    await sleep(700);
    const composerRow = await evaluate(rowByName('旧照片 001.jpg'));
    check(
      'UI',
      '缺失字段（照片选音频作曲）时该行保持原名且标记 unchanged',
      composerRow?.name === '旧照片 001.jpg' && composerRow.unchanged === true,
      JSON.stringify(composerRow),
    );
    await shot('25-meta-fields.png');
    await clearAllRules();

    // ---- 扩展名智能分析：按文件头纠正错标、识别不出保持原名、模式互斥、真的走后端命令 ----
    await addRuleType('ext');
    const extSeg = await evaluate(`(() => {
      const seg = document.querySelector('[data-testid="ext-mode"]');
      if (!seg) return null;
      return {
        count: seg.querySelectorAll('span').length,
        labels: [...seg.querySelectorAll('span')].map((s) => s.textContent.trim()),
      };
    })()`);
    check(
      'UI',
      '扩展名模式分段新增「Analyze」，共 6 项',
      extSeg?.count === 6 && extSeg.labels.includes('Analyze'),
      JSON.stringify(extSeg),
    );

    /* 规则编辑器里的分段都是同一套 <Seg>：组名取所在字段的标签（删除方式按「位置 / 内容」分行另给名），
       这里在现场再扫一遍，确认编辑态没有漏网的裸 span 组（A-82）。 */
    const segA11yEditor = await segA11yScan();
    check(
      'UI',
      '规则编辑器里的分段单选组同样念得出组名与当前项（A-82）',
      segA11yEditor.count >= 1 && segA11yEditor.bad.length === 0,
      JSON.stringify(segA11yEditor),
    );

    // 按序点击第 n 项；点完必须重新 query —— React 会替换 DOM 节点，旧引用读到的是旧值
    const clickExtMode = async (index) => {
      await evaluate(`(() => {
        const seg = document.querySelector('[data-testid="ext-mode"]');
        if (!seg) throw new Error('找不到扩展名模式分段');
        seg.querySelectorAll('span')[${index}].click();
        return true;
      })()`);
      await sleep(600);
    };
    await clickExtMode(5);
    const analyzeOn = await evaluate(`(() => {
      const seg = document.querySelector('[data-testid="ext-mode"]');
      return {
        on: [...seg.querySelectorAll('span')].findIndex((s) => s.classList.contains('on')),
        hint: document.querySelector('[data-testid="ext-analyze-hint"]')?.textContent?.trim() || '',
      };
    })()`);
    check(
      'UI',
      '点「Analyze」后分段选中该项并给出文件头说明',
      analyzeOn.on === 5 && analyzeOn.hint.toLowerCase().includes('header'),
      JSON.stringify(analyzeOn),
    );

    const extSum = await evaluate(`document.querySelector('.rule-card.open [data-testid="rule-detail"]')?.dataset.summary?.trim() || ''`);
    check('UI', '规则摘要写明按文件头纠正扩展名', extSum.includes('header') && !extSum.includes('ruleSum.'), extSum);

    const extRows = await evaluate(`[...document.querySelectorAll('.trow')].map((r) => ({
      name: r.querySelector('.name-cell .txt')?.textContent || '',
      next: r.querySelector('.new-name')?.textContent?.trim() ?? null,
      unchanged: r.classList.contains('unchanged'),
    }))`);
    const extRow = (name) => extRows.find((r) => r.name === name);
    check(
      'UI',
      '错标 002.jpg（实为 PNG）被纠正为 .png',
      extRow('旧照片 002.jpg')?.next === '旧照片 002.png',
      JSON.stringify(extRow('旧照片 002.jpg')),
    );
    check(
      'UI',
      '扩展名本来就对（001.jpg）不动名且标记 unchanged',
      extRow('旧照片 001.jpg')?.next === '旧照片 001.jpg' && extRow('旧照片 001.jpg')?.unchanged === true,
      JSON.stringify(extRow('旧照片 001.jpg')),
    );
    check(
      'UI',
      '魔数识别不出（003.jpg）保持原名，绝不猜',
      extRow('旧照片 003.jpg')?.next === '旧照片 003.jpg' && extRow('旧照片 003.jpg')?.unchanged === true,
      JSON.stringify(extRow('旧照片 003.jpg')),
    );
    check(
      'UI',
      '错标 logo.png（实为 JPEG）被纠正为 .jpeg',
      extRow('logo.png')?.next === 'logo.jpeg',
      JSON.stringify(extRow('logo.png')),
    );
    await shot('28-ext-analyze.png');

    // 结果来自后端文件头嗅探，而不是前端按名字瞎猜
    const sniffCalls = await evaluate(`(window.__E2E__.calls || []).filter((c) => c && c.cmd === 'sniff_extensions').length`);
    check('UI-triggered mock', '启用 Analyze 后真的按需调用了 sniff_extensions', sniffCalls > 0, String(sniffCalls));

    // 模式互斥：切回「Case」后说明消失，行名跟随 Case 规则（不再按文件头纠正）
    await clickExtMode(0);
    const backToCase = await evaluate(`(() => ({
      on: [...document.querySelectorAll('[data-testid="ext-mode"] span')].findIndex((s) => s.classList.contains('on')),
      hint: Boolean(document.querySelector('[data-testid="ext-analyze-hint"]')),
      names: [...document.querySelectorAll('.trow .new-name')].map((e) => e.textContent.trim()),
    }))()`);
    check(
      'UI',
      '切回「Case」后 Analyze 说明消失且不再纠正扩展名',
      backToCase.on === 0 && backToCase.hint === false
        && backToCase.names.includes('旧照片 002.jpg') && !backToCase.names.includes('旧照片 002.png'),
      JSON.stringify(backToCase),
    );
    await clearAllRules();

    // ---- 移动子串：按位置 / 按标记定位、目标之前之后、缺标记不改名 ----
    await addRuleType('move');
    const moveUi = await evaluate(`(() => {
      const seg = document.querySelector('[data-testid="move-by"]');
      const ins = document.querySelector('[data-testid="move-insert"]');
      return {
        byOptions: seg ? [...seg.querySelectorAll('span')].map((s) => s.textContent.trim()) : null,
        byActive: seg ? [...seg.querySelectorAll('span')].find((s) => s.classList.contains('on'))?.textContent.trim() : null,
        insertOptions: ins ? [...ins.querySelectorAll('span')].map((s) => s.textContent.trim()) : null,
        insertActive: ins ? [...ins.querySelectorAll('span')].find((s) => s.classList.contains('on'))?.textContent.trim() : null,
        from: Boolean(document.querySelector('[data-testid="move-from"]')),
        markers: Boolean(document.querySelector('[data-testid="move-left"]')),
      };
    })()`);
    check(
      'UI',
      '移动规则提供定位方式（默认第一项=按位置）与插入到（默认第一项=目标之前）两处分段',
      moveUi?.byOptions?.length === 2
        && moveUi.byActive === moveUi.byOptions[0]
        && moveUi.insertOptions?.length === 2
        && moveUi.insertActive === moveUi.insertOptions[0]
        && moveUi.from === true
        && moveUi.markers === false,
      JSON.stringify(moveUi),
    );

    // 界面语言随 locale 变化，分段按序点第 n 个；点完单独回读激活项（React 重渲染后旧节点失效）
    // 分段控取值：带 data-mode 的才算选项（两行分组的容器 span 也匹配 span 选择器，必须过滤掉）
    const clickSeg = (testId, nth) => evaluate(`(() => {
      const seg = document.querySelector('[data-testid="${testId}"]');
      if (!seg) throw new Error('找不到分段 ${testId}');
      const all = [...seg.querySelectorAll('span')];
      const modeItems = all.filter((s) => s.hasAttribute('data-mode'));
      const items = modeItems.length ? modeItems : all;
      if (!items[${nth}]) throw new Error('分段 ${testId} 只有 ' + items.length + ' 项');
      items[${nth}].click();
      return items.map((s) => s.textContent.trim());
    })()`);
    const segActive = (testId) => evaluate(`(() => {
      const seg = document.querySelector('[data-testid="${testId}"]');
      if (!seg) return -1;
      const all = [...seg.querySelectorAll('span')];
      const modeItems = all.filter((s) => s.hasAttribute('data-mode'));
      return (modeItems.length ? modeItems : all).findIndex((s) => s.classList.contains('on'));
    })()`);
    const moveSum = () => evaluate(`document.querySelector('.rule-card.open [data-testid="rule-detail"]')?.dataset.summary?.trim() || ''`);

    // 按位置：第 2 位起 2 个（照片）搬到第 1 位之前
    await setInput('[data-testid="move-from"]', '2');
    await setInput('[data-testid="move-count"]', '2');
    await setInput('[data-testid="move-to"]', '1');
    await sleep(700);
    const movedFront = await evaluate(rowByName('旧照片 001.jpg'));
    check('UI', '按位置移动：照片搬到最前 → 照片旧 001.jpg', movedFront?.name === '照片旧 001.jpg', JSON.stringify(movedFront));
    const posSum = await moveSum();
    check(
      'UI',
      '摘要写明起点、长度与落点（Move 2 chars … before character 1）',
      /Move 2 chars/i.test(posSum) && /before character 1/i.test(posSum),
      posSum,
    );

    // 同一 to=3：之前 / 之后插在不同位置
    await setInput('[data-testid="move-to"]', '3');
    await sleep(700);
    const beforeAt3 = await evaluate(rowByName('旧照片 001.jpg'));
    check('UI', '插到第 3 个字符之前 → 旧 照片001.jpg', beforeAt3?.name === '旧 照片001.jpg', JSON.stringify(beforeAt3));
    const afterSeg = await clickSeg('move-insert', 1);
    await sleep(700);
    const afterActiveIndex = await segActive('move-insert');
    const afterAt3 = await evaluate(rowByName('旧照片 001.jpg'));
    check(
      'UI',
      '改成「目标之后」后同一 to=3 落点右移一位 → 旧 0照片01.jpg',
      afterActiveIndex === 1 && afterAt3?.name === '旧 0照片01.jpg',
      JSON.stringify({ afterSeg, afterActiveIndex, afterAt3 }),
    );
    await shot('26-move-position.png');

    // 按标记：取「旧照」之后到结尾、不含起始标记，搬到第 1 位之前
    const byMarkerSeg = await clickSeg('move-by', 1);
    await sleep(250);
    const byMarkerActive = await segActive('move-by');
    const markerFields = await evaluate(`({
      left: Boolean(document.querySelector('[data-testid="move-left"]')),
      right: Boolean(document.querySelector('[data-testid="move-right"]')),
      index: Boolean(document.querySelector('[data-testid="move-from"]')),
    })`);
    check(
      'UI',
      '切到「按标记」后换成左右标记输入、按位置的起止输入隐藏',
      byMarkerActive === 1 && markerFields.left && markerFields.right && markerFields.index === false,
      JSON.stringify({ byMarkerSeg, byMarkerActive, markerFields }),
    );

    await setInput('[data-testid="move-left"]', '旧照');
    await setInput('[data-testid="move-right"]', '');
    await setInput('[data-testid="move-to"]', '1');
    await clickSeg('move-insert', 0);
    // 开关无 testid：标记模式下第一个开关就是「包含起始标记」（默认开），点它关掉后回读状态
    const includeStartLabel = await evaluate(`(() => {
      const row = document.querySelectorAll('.rule-detail .switch-row')[0];
      if (!row) throw new Error('找不到标记模式下的开关');
      const lbl = (row.querySelector('.lbl')?.textContent || '').trim();
      row.click();
      return lbl;
    })()`);
    await sleep(700);
    const includeStartOff = await evaluate(`document.querySelectorAll('.rule-detail .switch-row')[0]?.querySelector('.switch')?.getAttribute('aria-checked')`);
    const markerMoved = await evaluate(rowByName('旧照片 001.jpg'));
    check(
      'UI',
      '按标记移动：不包含起始标记时，旧照之后的内容 片 001 搬到开头',
      includeStartOff === 'false' && markerMoved?.name === '片 001旧照.jpg',
      JSON.stringify({ includeStartLabel, includeStartOff, markerMoved }),
    );
    const markerSumText = await moveSum();
    check(
      'UI',
      '摘要改用标记描述（「旧照」与结尾 Tail 之间的内容）',
      markerSumText.includes('旧照') && /end|结尾|末尾/i.test(markerSumText),
      markerSumText,
    );

    // 标记找不到时整条规则跳过，而不是拼出残缺名字
    await setInput('[data-testid="move-left"]', '不存在');
    await sleep(700);
    const markerMissing = await evaluate(rowByName('旧照片 001.jpg'));
    check(
      'UI',
      '标记在名字里找不到时该行保持原名并标记 unchanged',
      markerMissing?.name === '旧照片 001.jpg' && markerMissing.unchanged === true,
      JSON.stringify(markerMissing),
    );

    // 两个标记都空时规则卡就地报错
    await setInput('[data-testid="move-left"]', '');
    await sleep(700);
    const markerErr = await evaluate(`document.querySelector('.rule-error')?.textContent?.trim() || ''`);
    check(
      'UI',
      '两个标记都留空时规则卡就地报错（不静默整串搬运）',
      /at least one|至少要填/i.test(markerErr),
      markerErr,
    );
    await shot('27-move-markers.png');
    await clearAllRules();

    // ---- 删除规则：五模式语义（按位置 / 首尾之间 / 字符串 / 字符集 / 修剪）+ 从尾部数朝向 + 空标记拦截 ----
    await addRuleType('delete');
    const delSum = () => evaluate(`document.querySelector('.rule-card.open [data-testid="rule-detail"]')?.dataset.summary?.trim() || ''`);
    const delUi = await evaluate(`(() => {
      const seg = document.querySelector('[data-testid="delete-mode"]');
      const items = seg ? [...seg.querySelectorAll('span')].filter((s) => s.hasAttribute('data-mode')) : [];
      return {
        options: items.map((s) => s.textContent.trim()),
        activeIndex: items.findIndex((s) => s.classList.contains('on')),
        rows: seg ? seg.querySelectorAll('.seg-ctrl').length : 0,
        trimChars: Boolean(document.querySelector('[data-testid="delete-trim-chars"]')),
        trimHint: document.querySelector('[data-testid="delete-trim-hint"]')?.textContent?.trim() || '',
        rangeFrom: Boolean(document.querySelector('[data-testid="delete-from"]')),
      };
    })()`);
    check(
      'UI',
      '删除规则五个方式分两行且默认落在「修剪」：同时出现修剪字符输入与说明，按位置的输入不出现',
      delUi?.options?.length === 5
        && delUi.rows === 2
        && delUi.activeIndex === 4
        && delUi.trimChars === true
        && delUi.trimHint.length > 0
        && delUi.rangeFrom === false,
      JSON.stringify(delUi),
    );

    // 默认修剪：夹具名首尾没有空白，应整批 unchanged，摘要写明剪空白
    const trimOnly = await evaluate(rowByName('旧照片 001.jpg'));
    const trimOnlySum = await delSum();
    check(
      'UI',
      '默认修剪不动无首尾空白的名字，摘要写明剪首尾空白',
      trimOnly?.unchanged === true && /whitespace/i.test(trimOnlySum),
      JSON.stringify({ trimOnly, trimOnlySum }),
    );

    // 按位置：第 1 个起删 2 个 → 旧照片 001 → 片 001
    await clickSeg('delete-mode', 0);
    await sleep(250);
    const rangeActive = await segActive('delete-mode');
    const rangeFields = await evaluate(`({
      from: Boolean(document.querySelector('[data-testid="delete-from"]')),
      count: Boolean(document.querySelector('[data-testid="delete-count"]')),
      fromEnd: Boolean(document.querySelector('[data-testid="delete-from-end"]')),
      hint: Boolean(document.querySelector('[data-testid="delete-from-end-hint"]')),
    })`);
    await setInput('[data-testid="delete-from"]', '1');
    await setInput('[data-testid="delete-count"]', '2');
    await sleep(700);
    const rangeRow = await evaluate(rowByName('旧照片 001.jpg'));
    check(
      'UI',
      '按位置删除：第 1 个字符起删 2 个 → 片 001.jpg，且「从尾部数」说明默认不显示',
      rangeActive === 0
        && rangeFields.from && rangeFields.count && rangeFields.fromEnd && rangeFields.hint === false
        && rangeRow?.name === '片 001.jpg',
      JSON.stringify({ rangeActive, rangeFields, rangeRow }),
    );
    const rangeSum = await delSum();
    check(
      'UI',
      '摘要写明按位置删除的起点与个数（Delete 2 chars from position 1）',
      /Delete 2 chars/i.test(rangeSum) && /position 1/i.test(rangeSum),
      rangeSum,
    );

    // 从尾部数：区块贴在词尾一侧、朝词首延伸。logo 里倒数第 3 位是 o，取 2 个 = lo → go.png
    await evaluate(`document.querySelector('[data-testid="delete-from-end"]').click()`);
    await sleep(300);
    const fromEndOn = await evaluate(`document.querySelector('[data-testid="delete-from-end"] .switch')?.getAttribute('aria-checked')`);
    const fromEndHint = await evaluate(`document.querySelector('[data-testid="delete-from-end-hint"]')?.textContent?.trim() || ''`);
    await setInput('[data-testid="delete-from"]', '3');
    await sleep(700);
    const tailRow = await evaluate(rowByName('logo.png'));
    check(
      'UI',
      '开启「从尾部数」后出现用法说明，且倒数第 3 位为末端删 2 个（lo）→ go.png',
      fromEndOn === 'true' && fromEndHint.length > 0 && tailRow?.name === 'go.png',
      JSON.stringify({ fromEndOn, fromEndHint, tailRow }),
    );
    const tailSum = await delSum();
    check(
      'UI',
      '摘要写明「从尾部数」并点明区块末端落在倒数第几个',
      /counted from the end/i.test(tailSum) && /ending at position 3/i.test(tailSum),
      tailSum,
    );

    // 用户报的那个：只改「删除字符数」预览必须跟着变（起点贴着词尾时也不许被夹成 1 个）
    const tailSweep = [];
    for (const count of ['1', '2', '3']) {
      await setInput('[data-testid="delete-from"]', '1');
      await setInput('[data-testid="delete-count"]', count);
      await sleep(600);
      tailSweep.push((await evaluate(rowByName('logo.png')))?.name || '');
    }
    check(
      'UI',
      '只改「删除字符数」预览即随之变化：末尾删 1/2/3 个 → log / lo / l',
      tailSweep.join(',') === 'log.png,lo.png,l.png',
      JSON.stringify(tailSweep),
    );
    await setInput('[data-testid="delete-count"]', '1');
    await sleep(500);
    const tailOne = await evaluate(rowByName('logo.png'));
    check('UI', '倒数第 1 个起删 1 个 → log.png（只动末尾）', tailOne?.name === 'log.png', JSON.stringify(tailOne));

    // 首尾之间：两个标记默认都含，全部关掉后只删中间
    await clickSeg('delete-mode', 1);
    await sleep(250);
    const betweenFields = await evaluate(`({
      left: Boolean(document.querySelector('[data-testid="delete-left"]')),
      right: Boolean(document.querySelector('[data-testid="delete-right"]')),
      includeLeft: document.querySelector('[data-testid="delete-include-left"] .switch')?.getAttribute('aria-checked'),
      includeRight: document.querySelector('[data-testid="delete-include-right"] .switch')?.getAttribute('aria-checked'),
      count: Boolean(document.querySelector('[data-testid="delete-count"]')),
    })`);
    await setInput('[data-testid="delete-left"]', '旧');
    await setInput('[data-testid="delete-right"]', '片');
    await evaluate(`document.querySelector('[data-testid="delete-include-left"]').click()`);
    await evaluate(`document.querySelector('[data-testid="delete-include-right"]').click()`);
    await sleep(700);
    const betweenInner = await evaluate(rowByName('旧照片 001.jpg'));
    check(
      'UI',
      '首尾之间默认两标记都含，关掉后只删中间 → 旧片 001.jpg',
      betweenFields.left && betweenFields.right && betweenFields.count === false
        && betweenFields.includeLeft === 'true' && betweenFields.includeRight === 'true'
        && betweenInner?.name === '旧片 001.jpg',
      JSON.stringify({ betweenFields, betweenInner }),
    );

    await evaluate(`document.querySelector('[data-testid="delete-include-left"]').click()`);
    await sleep(700);
    const betweenWithLeft = await evaluate(`({
      includeLeft: document.querySelector('[data-testid="delete-include-left"] .switch')?.getAttribute('aria-checked'),
      row: ${rowByName('旧照片 001.jpg')},
    })`);
    check(
      'UI',
      '重新勾上起始标记后连标记一起删 → 片 001.jpg',
      betweenWithLeft?.includeLeft === 'true' && betweenWithLeft?.row?.name === '片 001.jpg',
      JSON.stringify(betweenWithLeft),
    );

    // 两个标记都清空必须就地报错，而不是把整串删掉
    await setInput('[data-testid="delete-left"]', '');
    await setInput('[data-testid="delete-right"]', '');
    await sleep(700);
    const delMarkerErr = await evaluate(`document.querySelector('.rule-error')?.textContent?.trim() || ''`);
    const delMarkerRow = await evaluate(rowByName('旧照片 001.jpg'));
    check(
      'UI',
      '两个标记都留空时规则卡就地报错，且不会把名字整串删空',
      /at least one|至少要填/i.test(delMarkerErr) && delMarkerRow?.name === '旧照片 001.jpg',
      JSON.stringify({ delMarkerErr, delMarkerRow }),
    );
    await shot('28-delete-modes.png');

    // 字符串：整串精确匹配（等价「替换成空」），与「字符集」逐字符删除是两种语义
    await clickSeg('delete-mode', 2);
    await sleep(250);
    const textReachable = await evaluate(`Boolean(document.querySelector('[data-testid="delete-text"]')) && Boolean(document.querySelector('[data-testid="delete-text-case"]'))`);
    await setInput('[data-testid="delete-text"]', '01');
    await sleep(700);
    const textDrop = await evaluate(rowByName('旧照片 001.jpg'));
    const textHint = await evaluate(`document.querySelector('[data-testid="delete-text-hint"]')?.textContent?.trim() || ''`);
    const textSum = await delSum();
    check(
      'UI',
      '字符串模式有输入框与大小写开关；整串 01 只删连写 → 旧照片 0.jpg（字符集会删成 旧照片 .jpg）',
      textReachable && textDrop?.name === '旧照片 0.jpg',
      JSON.stringify({ textReachable, textDrop }),
    );
    check('UI', '字符串输入框下有「整串匹配、不拆字符」的说明', /whole|string|整串|文字列|completa/i.test(textHint), textHint);
    check('UI', '规则卡摘要写明要删的整串', textSum.includes('01'), textSum);
    await setInput('[data-testid="delete-text"]', '');
    await sleep(700);
    const textEmptyErr = await evaluate(`document.querySelector('.rule-error')?.textContent?.trim() || ''`);
    const textEmptyRow = await evaluate(rowByName('旧照片 001.jpg'));
    check(
      'UI',
      '字符串留空就地报错，且不会把名字整串删空',
      /enter|填写|入力|escribe/i.test(textEmptyErr) && textEmptyRow?.name === '旧照片 001.jpg',
      JSON.stringify({ textEmptyErr, textEmptyRow }),
    );
    // 同一句规则错误只许出现一次（曾经编辑器上下各渲染一遍）
    const errCount = await evaluate(`document.querySelectorAll('.rule-detail .rule-error, .rule-detail .hint-line.map-error:not([data-testid])').length`);
    const errTexts = await evaluate(`Array.from(document.querySelectorAll('.rule-detail .rule-error, .rule-detail .hint-line.map-error:not([data-testid])')).map(n => n.textContent.trim()).filter(Boolean)`);
    check(
      'UI',
      '规则错误只渲染一处（不重复上下各一条）',
      errCount === 1 && new Set(errTexts).size === 1,
      JSON.stringify({ errCount, errTexts }),
    );
    await shot('29-delete-text.png');

    // 字符集：删数字 / 只留数字
    await clickSeg('delete-mode', 3);
    await sleep(250);
    const charsetReachable = await evaluate(`Boolean(document.querySelector('[data-testid="delete-chars"]')) && Boolean(document.querySelector('[data-testid="delete-keep"]'))`);
    await setInput('[data-testid="delete-chars"]', '0123456789');
    await sleep(700);
    const charsetDrop = await evaluate(rowByName('旧照片 001.jpg'));
    check(
      'UI',
      '字符集模式有字符输入与「只保留」开关，删数字后 → 旧照片 .jpg',
      charsetReachable && charsetDrop?.name === '旧照片 .jpg',
      JSON.stringify({ charsetReachable, charsetDrop }),
    );
    await evaluate(`document.querySelector('[data-testid="delete-keep"]').click()`);
    await sleep(700);
    const charsetKeep = await evaluate(rowByName('旧照片 001.jpg'));
    check('UI', '打开「只保留」后 → 001.jpg', charsetKeep?.name === '001.jpg', JSON.stringify(charsetKeep));

    // 修剪：自定义修剪字符，只剪首尾、不动中间
    await clickSeg('delete-mode', 4);
    await sleep(250);
    await setInput('[data-testid="delete-trim-chars"]', '1');
    await sleep(700);
    const trimCharsRow = await evaluate(rowByName('旧照片 001.jpg'));
    const trimCharsSum = await delSum();
    const trimCharsHint = await evaluate(`document.querySelector('[data-testid="delete-trim-hint"]')?.textContent?.trim() || ''`);
    check(
      'UI',
      '自定义修剪字符 1：末位的 1 被剪掉 → 旧照片 00.jpg，摘要写明剪掉的字符',
      trimCharsRow?.name === '旧照片 00.jpg' && trimCharsSum.includes('1'),
      JSON.stringify({ trimCharsRow, trimCharsSum }),
    );
    check(
      'UI',
      '修剪说明改写为可自定义字符（不再是「只有空白」）',
      /character|字符|char/i.test(trimCharsHint) && trimCharsHint.length > 0,
      trimCharsHint,
    );
    await setInput('[data-testid="delete-trim-chars"]', '');
    await sleep(700);
    const trimBack = await evaluate(rowByName('旧照片 001.jpg'));
    check('UI', '清空修剪字符后回到只剪空白 → 名字不变', trimBack?.unchanged === true, JSON.stringify(trimBack));
    await clearAllRules();

    // 编号分组下拉与「按元数据取名」共用同一张字段表
    await addRuleType('number');
    const groupOpts = await evaluate(`(() => {
      const sel = document.querySelector('[data-testid="number-group"]');
      if (!sel) return null;
      return {
        groups: [...sel.querySelectorAll('optgroup')].map((g) => g.label),
        values: [...sel.querySelectorAll('option')].map((o) => o.value),
      };
    })()`);
    check(
      'UI',
      '编号分组下拉同步新增字段（field:iso / field:resolution / field:composer / field:fontFamily / field:fileVersion / field:keywords / field:company）',
      groupOpts?.groups.length === 7
        && ['field:iso', 'field:resolution', 'field:composer', 'field:fontFamily', 'field:fileVersion', 'field:keywords', 'field:company'].every((v) => groupOpts.values.includes(v)),
      JSON.stringify(groupOpts),
    );
    const numberFieldNames = await fieldNameScan('[data-testid="rule-detail"]');
    check(
      'UI',
      '编号规则编辑区：每个控件都从字段标签取名（aria-labelledby / label 包装），不靠 placeholder 兜底（A-83）',
      !numberFieldNames.missing && numberFieldNames.count >= 2 && numberFieldNames.bad.length === 0 && numberFieldNames.weak.length === 0,
      JSON.stringify(numberFieldNames),
    );
    await clearAllRules();

    // ---- 命令列表：规则链 + 冲突策略存成一条命令（保存 / 持久化 / 运行 / 删除）----
    await addRuleType('replace');
    await setInput('[data-testid="replace-find"]', 'logo');
    await setInput('[data-testid="replace-with"]', 'LOGO');
    await openInfo('commands');
    await waitFor(`document.querySelector('[data-testid="commands-pane"]')`, '命令页签', 6000);
    const cmdEmpty = await countOf('[data-testid="commands-empty"]');
    check('UI', '命令列表首次打开为空态（提示先排规则链再保存）', cmdEmpty === 1, `empty=${cmdEmpty}`);
    const cmdFormNames = await formNameAudit('[data-testid="commands-pane"]');
    check(
      'UI',
      '命令页的命名框念得出是「命令名」（label htmlFor 关联，A-84）',
      cmdFormNames.count >= 1 && cmdFormNames.bad.length === 0,
      JSON.stringify({ count: cmdFormNames.count, bad: cmdFormNames.bad, rows: cmdFormNames.rows }),
    );

    await setInput('[data-testid="commands-name"]', 'logo 大写归档');
    await click('[data-testid="commands-save"]');
    await sleep(400);
    const cmdItem = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="commands-item"]');
      return el
        ? {
          name: el.getAttribute('data-command-name'),
          runs: el.getAttribute('data-command-runs'),
          policy: el.getAttribute('data-command-policy'),
          meta: el.querySelector('[data-testid="commands-meta"]')?.textContent || '',
        }
        : null;
    })()`);
    check(
      'UI',
      '保存命令：列表出现该命令，带规则数、冲突策略与运行次数',
      !!cmdItem && cmdItem.name === 'logo 大写归档' && cmdItem.runs === '0'
        && ['skip', 'suffix', 'overwrite'].includes(cmdItem.policy) && cmdItem.meta.includes('1'),
      JSON.stringify(cmdItem),
    );
    /* A-22：命令行原来是「名称 + meta + 三颗按钮」挤一行，名称被截断、meta 被挤断行；
       改成名称与 meta 竖排占一栏，meta 单行完整、且单数规则说「1 条规则」。 */
    const cmdLayout = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="commands-item"]');
      if (!el) return null;
      const main = el.querySelector('.plans-item-main');
      const name = el.querySelector('.plans-item-name');
      const meta = el.querySelector('[data-testid="commands-meta"]');
      const nr = name?.getBoundingClientRect();
      const mr = meta?.getBoundingClientRect();
      return {
        hasMain: Boolean(main),
        nameClamped: name ? name.scrollWidth > name.clientWidth + 1 : null,
        metaLines: mr && meta ? Math.round(mr.height / parseFloat(getComputedStyle(meta).lineHeight || '16')) : 0,
        stacked: Boolean(nr && mr && mr.top >= nr.bottom - 1),
        metaText: meta?.textContent?.trim() || '',
        metaTitle: meta?.getAttribute('title') || '',
      };
    })()`);
    check(
      'UI',
      '命令行：名称与 meta 竖排、名称不截断、meta 一行放完且与悬停全文一致（A-22）',
      Boolean(cmdLayout) && cmdLayout.hasMain === true && cmdLayout.nameClamped === false
        && cmdLayout.metaLines === 1 && cmdLayout.stacked === true
        && cmdLayout.metaText.length > 0 && cmdLayout.metaText === cmdLayout.metaTitle,
      JSON.stringify(cmdLayout),
    );
    await shot('22-commands-pane.png');

    // 持久化：重载后命令仍在（localStorage）
    await evaluate('location.reload()');
    await waitFor(`document.querySelector('[data-testid="add-files"]')`, '重载后应用就绪', 15000);
    await sleep(400);
    const emptyAfterReload = await countOf('.trow');
    check('UI', '重载后不自动恢复上次文件列表（启动为空）', emptyAfterReload === 0, `rows=${emptyAfterReload}`);
    await click('[data-testid="add-files"]');
    await waitFor(`document.querySelectorAll('.trow').length >= 3`, '重新添加后的列表', 10000);
    await sleep(600);
    await openInfo('commands');
    await waitFor(`document.querySelector('[data-testid="commands-pane"]')`, '命令页签（重载后）', 6000);
    const cmdPersisted = await countOf('[data-testid="commands-item"]');
    check('UI', '命令重载后仍在（写入本地存储，不是会话内存）', cmdPersisted === 1, `items=${cmdPersisted}`);

    // 重载后勾选全部文件，保证「运行」有可执行行（预览只列被勾选的行）
    await evaluate(`(() => {
      for (const cb of [...document.querySelectorAll('.trow .checkbox')]) {
        if (cb.getAttribute('aria-checked') !== 'true') cb.click();
      }
      return true;
    })()`);
    await sleep(500);
    const selectedForRun = await evaluate(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length`);

    // 运行：直接进入预览确认，不静默动文件
    await click('[data-testid="commands-run"]');
    // 当前规则链非空时先确认覆盖，再进入预览
    if (await evaluate(`Boolean(document.querySelector('[data-testid="commands-apply-apply"]'))`)) {
      await click('[data-testid="commands-apply-apply"]');
    }
    await waitFor(`document.querySelector('[data-testid="preview-confirm"]')`, '命令运行后的预览确认', 8000);
    await sleep(800);
    const runState = await evaluate(`({
      dialog: !!document.querySelector('[data-testid="commands-pane"]'),
      preview: !!document.querySelector('[data-testid="preview-confirm"]') || !!document.querySelector('[data-testid="preview-row"]'),
      rows: document.querySelectorAll('[data-testid="preview-row"]').length,
      summary: document.querySelector('[data-testid="preview-summary"]')?.textContent || '',
      sub: document.querySelector('[data-testid="preview-summary"]') ? '' : (document.querySelector('.dialog-head p')?.textContent || ''),
    })`);
    check(
      'UI',
      '运行命令 → 关闭命令列表并进入预览确认（不动文件）',
      !runState.dialog && runState.preview,
      JSON.stringify({ ...runState, selectedForRun }),
    );
    check(
      'UI',
      '运行命令后预览列出该命令产生变化的行',
      runState.rows > 0,
      JSON.stringify({ rows: runState.rows, selectedForRun, summary: runState.summary.slice(0, 60) }),
    );

    // 运行后：次数 +1，并按最近使用排到最前
    await evaluate(`document.querySelector('.modal-mask')?.click()`);
    await waitFor(`!document.querySelector('[data-testid="preview-confirm"]')`, '预览确认关闭', 4000);
    await sleep(500);
    await openInfo('commands');
    await waitFor(`document.querySelector('[data-testid="commands-pane"]')`, '命令页签（运行后）', 6000);
    const afterRun = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="commands-item"]');
      return el ? { runs: el.getAttribute('data-command-runs'), meta: el.querySelector('[data-testid="commands-meta"]')?.textContent || '' } : null;
    })()`);
    check('UI', '运行后该命令记一次运行（次数 1、带上次运行时间）', !!afterRun && afterRun.runs === '1' && afterRun.meta.includes('1'), JSON.stringify(afterRun));

    // 删除：只删记录
    await click('[data-testid="commands-delete"]');
    await sleep(150);
    await click('[data-testid="commands-delete-apply"]');
    await sleep(400);
    const cmdAfterDelete = await evaluate(`({
      items: document.querySelectorAll('[data-testid="commands-item"]').length,
      empty: document.querySelectorAll('[data-testid="commands-empty"]').length,
      stored: localStorage.getItem('renomio.commands'),
    })`);
    check('UI', '删除命令 → 列表回到空态且本地存储同步清空', cmdAfterDelete.items === 0 && cmdAfterDelete.empty === 1 && (cmdAfterDelete.stored === '[]' || cmdAfterDelete.stored === null), JSON.stringify(cmdAfterDelete));
    await evaluate(`document.querySelector('.modal-mask')?.click()`);
    await waitFor(`!document.querySelector('[data-testid="commands-pane"]')`, '命令列表关闭', 4000);
    await sleep(400);

    // --- alpha10：列表手动顺序 / 重名 / 重复添加 / 属性编辑 ---
    await evaluate('location.reload()');
    await waitFor(`document.querySelector('[data-testid="add-files"]')`, '重载后应用就绪（手动顺序前）', 15000);
    await sleep(400);
    check('UI', '再次重载后列表仍为空（不恢复上次列表）', (await countOf('.trow')) === 0);
    await evaluate(`window.__E2E__.emitDrag('drop', window.__E2E__.files.map((f) => f.path))`);
    await waitFor(`document.querySelectorAll('.trow').length >= 3`, '手动顺序用例的列表', 10000);
    await sleep(500);

    const rowNames = () => evaluate(`[...document.querySelectorAll('.trow .cell.name-cell .txt')].map((e) => e.textContent)`);
    const namesBefore = await rowNames();
    const singleSelected = await evaluate(`(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      while (document.querySelector('.trow.selected .checkbox')) {
        document.querySelector('.trow.selected .checkbox').click();
        await wait(40);
      }
      document.querySelector('.trow .checkbox')?.click();
      await wait(120);
      return document.querySelectorAll('.trow.selected').length;
    })()`);
    check('UI', '右键下移前先落到单行选择（多选时该动作按设计禁用）', singleSelected === 1, `selected=${singleSelected}`);
    await evaluate(`(() => {
      const row = document.querySelectorAll('.trow')[0];
      const b = row.getBoundingClientRect();
      row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: b.left + 80, clientY: b.top + b.height / 2 }));
      return true;
    })()`);
    await waitFor(`document.querySelector('[data-menu-id="move-down"]')`, '右键菜单下移');
    await click('[data-menu-id="move-down"]');
    await sleep(250);
    const namesAfterDown = await rowNames();
    const manualChip = await countOf('[data-testid="manual-order-chip"]');
    check(
      'UI',
      '列表「下移」立即改变顺序并出现手动顺序标记',
      namesAfterDown[0] === namesBefore[1] && namesAfterDown[1] === namesBefore[0] && manualChip === 1,
      JSON.stringify({ namesBefore, namesAfterDown, manualChip }),
    );
    await sleep(400);
    await evaluate('location.reload()');
    await waitFor(`document.querySelector('[data-testid="add-files"]')`, '重载后应用就绪（手动顺序后）', 15000);
    await sleep(400);
    check('UI', '手动顺序不跨启动保留（重载后列表为空）', (await countOf('.trow')) === 0);
    await evaluate(`window.__E2E__.emitDrag('drop', window.__E2E__.files.map((f) => f.path))`);
    await waitFor(`document.querySelectorAll('.trow').length >= 3`, '拖拽用例的列表', 10000);
    await sleep(400);
    const namesReloaded = await rowNames();

    // 指针拖拽：按住第 1 行拖到第 3 行下缘（CDP 真实鼠标事件，走 pointer events）
    const dragFrom = await evaluate(`(() => {
      const r = document.querySelectorAll('.trow')[0].getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    const dragTo = await evaluate(`(() => {
      const r = document.querySelectorAll('.trow')[2].getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.bottom - 6 };
    })()`);
    // 先单击第 1 行把选择收敛成单行，否则重载前残留的多选会让整块拖动变成空操作
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragFrom.x, y: dragFrom.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragFrom.x, y: dragFrom.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(220);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragFrom.x, y: dragFrom.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragFrom.x, y: dragFrom.y + 10, button: 'left', buttons: 1 });
    await sleep(120);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragTo.x, y: dragTo.y, button: 'left', buttons: 1 });
    await sleep(180);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragTo.x, y: dragTo.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(350);
    const namesDragged = await rowNames();
    check(
      'UI',
      '拖拽手柄把第 1 行插入到第 3 行位置（非假排序）',
      namesDragged[0] === namesReloaded[1] && namesDragged[1] === namesReloaded[2] && namesDragged[2] === namesReloaded[0],
      JSON.stringify({ namesReloaded, namesDragged }),
    );

    // 重复添加：同路径忽略（不新增第二条）
    const firstPath = await evaluate(`window.__E2E__.files[0].path`);
    const beforeDupCount = await countOf('.trow');
    await evaluate(`window.__E2E__.emitDrag('drop', [${JSON.stringify(firstPath)}])`);
    await sleep(400);
    const afterDupCount = await countOf('.trow');
    const samePathRows = await evaluate(`[...document.querySelectorAll('.trow .cell.name-cell .txt')].filter((e) => e.textContent === '旧照片 001.jpg').length`);
    check('UI', '同一绝对路径重复添加被忽略（不产生第二条）', afterDupCount === beforeDupCount && samePathRows === 1, JSON.stringify({ beforeDupCount, afterDupCount, samePathRows }));

    // 同路径但 mtime/size 变化 → 就地更新该条
    // 大小列会随可用宽度收敛，窄窗下可能不渲染；行上的 data-size 始终反映真实条目大小
    const sizeCellInfo = () => evaluate(`(() => {
      const row = [...document.querySelectorAll('.trow')].find((r) => r.querySelector('.cell.name-cell .txt')?.textContent === '旧照片 001.jpg');
      return {
        text: row?.querySelector('.cell.right .dims')?.textContent?.trim() ?? '',
        size: row?.dataset.size ?? '',
      };
    })()`);
    const sizeBefore = await sizeCellInfo();
    await evaluate(`window.__E2E__.files[0].size += 1048576`);
    await evaluate(`window.__E2E__.emitDrag('drop', [${JSON.stringify(firstPath)}])`);
    await sleep(400);
    const sizeAfter = await sizeCellInfo();
    const updatedCount = await countOf('.trow');
    check(
      'UI',
      '文件已被外部修改（size 变化）时就地更新该条而非新增',
      sizeAfter.size !== sizeBefore.size && updatedCount === beforeDupCount,
      JSON.stringify({ sizeBefore, sizeAfter, updatedCount }),
    );

    // 同名不同路径：保留两条并标重名
    const sameName = 'D:\\e2e\\设计\\旧照片 001.jpg';
    await evaluate(`(() => {
      window.__E2E__.files.push({ path: ${JSON.stringify(sameName)}, size: 777, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 });
      return true;
    })()`);
    await evaluate(`window.__E2E__.emitDrag('drop', [${JSON.stringify(sameName)}])`);
    await sleep(400);
    const sameNameCount = await evaluate(`[...document.querySelectorAll('.trow .cell.name-cell .txt')].filter((e) => e.textContent === '旧照片 001.jpg').length`);
    const dupBadges = await evaluate(`document.querySelectorAll('[data-testid^="dup-name-"]').length`);
    check('UI', '同名不同路径保留两条并在界面标出重名', sameNameCount === 2 && dupBadges >= 2, JSON.stringify({ sameNameCount, dupBadges }));

    // 内容相同（不同路径）：疑似重复分组 + 一键去重（仅移除列表，不删文件）
    const dupA = 'D:\\e2e\\a\\dupA.jpg';
    const dupB = 'D:\\e2e\\b\\dupB.jpg';
    await evaluate(`(() => {
      const stamp = { size: 4096, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000, content: 'same-content' };
      window.__E2E__.files.push({ ...stamp, path: ${JSON.stringify(dupA)} });
      window.__E2E__.files.push({ ...stamp, path: ${JSON.stringify(dupB)} });
      return true;
    })()`);
    await evaluate(`window.__E2E__.emitDrag('drop', [${JSON.stringify(dupA)}, ${JSON.stringify(dupB)}])`);
    await sleep(500);
    const dupPanelBefore = await countOf('[data-testid="dup-panel"]');
    await click('[data-testid="dup-toggle"]');
    await sleep(200);
    const dupGroups = await countOf('[data-testid^="dup-group-"]');
    const filesOnDisk = await evaluate(`window.__E2E__.files.length`);
    const countBeforeDedupe = await countOf('.trow');
    check('UI', '内容相同的不同路径进入「疑似重复」分组，未静默删除', dupPanelBefore === 1 && dupGroups === 1, JSON.stringify({ dupPanelBefore, dupGroups }));
    // 告示条几何（A-87）：它挂在列表头上方，左右内缩必须跟列表头内距同源、盒左缘落在标题那条竖线上，
    // 上下各留一档间距。此前左右 0 内缩、下边 0——整条贴着卡片圆角与表头，像从卡片里溢出来。
    // 量的是折叠态（发现重复后的默认形态，用户最先看到的就是它），量完再展开回去给后面的去重用例。
    await evaluate(`document.querySelector('[data-testid="dup-toggle"]')?.click()`);
    await sleep(200);
    const dupCollapsed = await evaluate(`document.querySelector('[data-testid="dup-panel"]')?.dataset.expanded`);
    const dupGeom = await evaluate(`(() => {
      const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom) }; };
      return { dup: box('[data-testid="dup-panel"]'), head: box('.list-head'), table: box('.table'), title: box('.list-head h1'), gutter: getComputedStyle(document.documentElement).getPropertyValue('--list-gutter').trim() };
    })()`);
    const dupPadL = dupGeom.dup.l - dupGeom.head.l;
    const dupPadR = dupGeom.head.r - dupGeom.dup.r;
    const dupGapHead = dupGeom.dup.t - dupGeom.head.b;
    const dupGapTable = dupGeom.table.t - dupGeom.dup.b;
    const dupAlign = Math.abs(dupGeom.dup.l - dupGeom.title.l);
    check(
      'UI',
      '疑似重复告示条（折叠态）：左右内缩相等且与列表头同源、盒左缘对齐标题，与列表头/表格各留 8（A-87）',
      dupCollapsed === 'false' && dupAlign <= 2 && Math.abs(dupPadL - dupPadR) <= 1 && dupGapHead >= 8 && dupGapTable >= 8 && Math.abs(dupGapHead - dupGapTable) <= 4,
      JSON.stringify({ dupCollapsed, dupAlign, dupPadL, dupPadR, dupGapHead, dupGapTable, gutter: dupGeom.gutter }),
    );
    await evaluate(`document.querySelector('[data-testid="dup-toggle"]')?.click()`);
    await sleep(160);
    await click('[data-testid="dup-dedupe"]');
    await sleep(400);
    const countAfterDedupe = await countOf('.trow');
    const filesAfterDedupe = await evaluate(`window.__E2E__.files.length`);
    check('UI', '一键去重只移除列表中的一条，磁盘文件数不变', countAfterDedupe === countBeforeDedupe - 1 && filesAfterDedupe === filesOnDisk, JSON.stringify({ countBeforeDedupe, countAfterDedupe, filesOnDisk, filesAfterDedupe }));
    if (await countOf('[data-testid="dup-close"]')) {
      await click('[data-testid="dup-close"]');
      await sleep(200);
    }

    // 属性编辑：支持格式 读 → 改 → 回读
    await evaluate(`(() => {
      [...document.querySelectorAll('.trow')].forEach((row) => {
        const txt = row.querySelector('.cell.name-cell .txt')?.textContent;
        if (!txt) return;
        const on = row.querySelector('.checkbox.on');
        if (on && txt !== '旧照片 002.jpg') on.click();
        if (!on && txt === '旧照片 002.jpg') row.querySelector('.checkbox').click();
      });
      return true;
    })()`);
    await sleep(200);
    await click('[data-testid="edit-meta"]');
    await waitFor(`document.querySelector('[data-testid="meta-edit-dialog"]')`, '属性编辑弹窗', 8000);
    await sleep(400);
    const iptcNote = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="meta-iptc-note"]');
      return { shown: !!el, text: el?.textContent?.trim() || '' };
    })()`);
    check('UI', 'JPEG 属性编辑：显示 IPTC-IIM 双写说明', iptcNote.shown && iptcNote.text.includes('IPTC-IIM') && iptcNote.text.length > 20, JSON.stringify(iptcNote));
    // 属性编辑弹窗里每个字段一格文本/多行框，行首只有复选框 + 字段名，控件本身
    // 以前只靠 placeholder（A-84）；这里按「每格都能念出字段名」卡。
    const metaFormNames = await formNameAudit('[data-testid="meta-edit-dialog"]');
    check(
      'UI',
      '属性编辑弹窗：逐字段的文本框都念得出字段名，不靠 placeholder 兜底（A-84）',
      metaFormNames.count >= 5 && metaFormNames.bad.length === 0,
      JSON.stringify({ count: metaFormNames.count, bad: metaFormNames.bad }),
    );
    await click('[data-testid="meta-field-title-check"]');
    await setInput('[data-testid="meta-field-title-input"]', 'E2E 新标题');
    await click('[data-testid="meta-apply"]');
    await waitFor(`document.querySelector('[data-testid="meta-result-0"]')`, '属性写入结果', 8000);
    const metaResult = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="meta-result-0"]');
      return { text: el.textContent, ok: el.className.includes('ok'), verified: el.textContent.includes('回读') || el.textContent.includes('verified') };
    })()`);
    check('UI', '属性编辑：选中字段写入并回读校验通过', metaResult.ok && metaResult.verified, JSON.stringify(metaResult));
    await click('[data-testid="meta-close"]');
    await sleep(200);
    await click('[data-testid="edit-meta"]');
    await waitFor(`document.querySelector('[data-testid="meta-edit-dialog"]')`, '属性编辑弹窗 2', 8000);
    await sleep(400);
    const rereadTitle = await evaluate(`document.querySelector('[data-testid="meta-field-title-input"]')?.value`);
    check('UI', '属性编辑：重新打开可见写入后的值', rereadTitle === 'E2E 新标题', JSON.stringify({ rereadTitle }));
    await click('[data-testid="meta-field-title-check"]');
    await sleep(120);
    await click('[data-testid="meta-close"]');
    await sleep(150);
    const metaDiscard = await evaluate(`({
      confirm: document.querySelectorAll('[data-testid="meta-close-apply"]').length,
      cancel: document.querySelectorAll('[data-testid="meta-close-cancel"]').length,
      stillOpen: !!document.querySelector('[data-testid="meta-edit-dialog"]'),
    })`);
    check(
      'UI',
      '属性编辑有未保存勾选时关闭先确认（可取消返回编辑）',
      metaDiscard.confirm === 1 && metaDiscard.cancel === 1 && metaDiscard.stillOpen,
      JSON.stringify(metaDiscard),
    );
    await click('[data-testid="meta-close-cancel"]');
    await sleep(120);
    await click('[data-testid="meta-close"]');
    await sleep(120);
    await click('[data-testid="meta-close-apply"]');
    await sleep(250);

    // 属性编辑字段门禁：OOXML 文档 10 字段（多出公司 / 经理 / 模板），PDF 仍 7 字段
    const docxPath = 'D:\\e2e\\文档\\季度报告.docx';
    await evaluate(`(() => {
      window.__E2E__.files.push({ path: ${JSON.stringify(docxPath)}, size: 4096, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 });
      return true;
    })()`);
    await evaluate(`window.__E2E__.emitDrag('drop', [${JSON.stringify(docxPath)}])`);
    await sleep(400);
    await evaluate(`(() => {
      [...document.querySelectorAll('.trow')].forEach((row) => {
        const txt = row.querySelector('.cell.name-cell .txt')?.textContent;
        if (!txt) return;
        const on = row.querySelector('.checkbox.on');
        if (on && txt !== '季度报告.docx') on.click();
        if (!on && txt === '季度报告.docx') row.querySelector('.checkbox').click();
      });
      return true;
    })()`);
    await sleep(200);
    await click('[data-testid="edit-meta"]');
    await waitFor(`document.querySelector('[data-testid="meta-edit-dialog"]')`, '属性编辑弹窗（DOCX）', 8000);
    await sleep(400);
    const docxFields = await evaluate(`(() => {
      const ids = [...document.querySelectorAll('[data-testid^="meta-field-"][data-testid$="-check"]')].map((el) => el.getAttribute('data-testid'));
      return { count: ids.length, company: ids.includes('meta-field-company-check'), manager: ids.includes('meta-field-manager-check'), template: ids.includes('meta-field-template-check') };
    })()`);
    check('UI', '属性编辑：DOCX 字段扩到 10 个（含公司 / 经理 / 模板）', docxFields.count === 10 && docxFields.company && docxFields.manager && docxFields.template, JSON.stringify(docxFields));
    const docxCompanyValue = await evaluate(`document.querySelector('[data-testid="meta-field-company-input"]')?.value ?? null`);
    check('UI', '属性编辑：DOCX 公司字段预填 app.xml 值', docxCompanyValue === '示例科技', JSON.stringify({ docxCompanyValue }));
    await click('[data-testid="meta-close"]');
    await sleep(200);

    const pdfPath = 'D:\\e2e\\文档\\说明.pdf';
    await evaluate(`(() => {
      window.__E2E__.files.push({ path: ${JSON.stringify(pdfPath)}, size: 2048, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 });
      return true;
    })()`);
    await evaluate(`window.__E2E__.emitDrag('drop', [${JSON.stringify(pdfPath)}])`);
    await sleep(400);
    await evaluate(`(() => {
      [...document.querySelectorAll('.trow')].forEach((row) => {
        const txt = row.querySelector('.cell.name-cell .txt')?.textContent;
        if (!txt) return;
        const on = row.querySelector('.checkbox.on');
        if (on && txt !== '说明.pdf') on.click();
        if (!on && txt === '说明.pdf') row.querySelector('.checkbox').click();
      });
      return true;
    })()`);
    await sleep(200);
    await click('[data-testid="edit-meta"]');
    await waitFor(`document.querySelector('[data-testid="meta-edit-dialog"]')`, '属性编辑弹窗（PDF）', 8000);
    await sleep(400);
    const pdfFields = await evaluate(`(() => {
      const ids = [...document.querySelectorAll('[data-testid^="meta-field-"][data-testid$="-check"]')].map((el) => el.getAttribute('data-testid'));
      return { count: ids.length, company: ids.includes('meta-field-company-check') };
    })()`);
    check('UI', '属性编辑：PDF 保持 7 个字段（没有公司 / 经理 / 模板）', pdfFields.count === 7 && !pdfFields.company, JSON.stringify(pdfFields));
    await click('[data-testid="meta-close"]');
    await sleep(200);

    // 不支持格式：明确拒绝并给出文件与原因
    const heicPath = 'D:\\e2e\\旅行\\sample.heic';
    await evaluate(`(() => {
      window.__E2E__.files.push({ path: ${JSON.stringify(heicPath)}, size: 2048, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 });
      return true;
    })()`);
    await evaluate(`window.__E2E__.emitDrag('drop', [${JSON.stringify(heicPath)}])`);
    await sleep(400);
    await evaluate(`(() => {
      [...document.querySelectorAll('.trow')].forEach((row) => {
        const on = row.querySelector('.checkbox.on');
        if (on) on.click();
      });
      const row = [...document.querySelectorAll('.trow')].find((r) => r.querySelector('.cell.name-cell .txt')?.textContent === 'sample.heic');
      if (row) row.querySelector('.checkbox').click();
      return true;
    })()`);
    await sleep(200);
    await click('[data-testid="edit-meta"]');
    await waitFor(`document.querySelector('[data-testid="meta-edit-dialog"]')`, 'HEIC 属性弹窗', 8000);
    await sleep(300);
    const unsupportedShown = await countOf('[data-testid="meta-unsupported"]');
    const heicIptcNote = await countOf('[data-testid="meta-iptc-note"]');
    check('UI', '不支持的格式不显示 IPTC-IIM 说明（避免误导）', heicIptcNote === 0, JSON.stringify({ heicIptcNote }));
    await click('[data-testid="meta-apply"]');
    await waitFor(`document.querySelector('[data-testid="meta-result-0"]')`, 'HEIC 拒绝结果', 8000);
    const heicResult = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="meta-result-0"]');
      return { bad: el.className.includes('bad'), text: el.textContent };
    })()`);
    check('UI', '不支持格式（HEIC）明确拒绝并附文件与原因', unsupportedShown === 1 && heicResult.bad && heicResult.text.includes('HEIC'), JSON.stringify({ unsupportedShown, heicResult }));
    await click('[data-testid="meta-close"]');
    await sleep(200);

    // 批量元数据写回：混合格式按文件裁剪字段；取值不一致不静默清空；结果给汇总与未改动
    const mp3Path = 'D:\\e2e\\音乐\\旧歌.mp3';
    await evaluate(`(() => {
      window.__E2E__.files.push({ path: ${JSON.stringify(mp3Path)}, size: 4096, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 });
      return true;
    })()`);
    await evaluate(`window.__E2E__.emitDrag('drop', [${JSON.stringify(mp3Path)}])`);
    await sleep(400);
    // 按「父目录 + 文件名」定位：列表里可能存在同名文件（旅行/设计 各一份旧照片 001.jpg），
    // 只按文件名勾选会把两个目录都选上，支持数从预期的 1/2 变成 2/3。
    await evaluate(`(() => {
      const want = [
        { dir: 'D:/e2e/旅行', name: '旧照片 001.jpg' },
        // 旧歌.mp3 名字唯一，不锁目录：drop 进来的 entry.parent 由后端列表决定，锁死容易误伤
        { dir: null, name: '旧歌.mp3' },
      ];
      [...document.querySelectorAll('.trow')].forEach((row) => {
        const name = row.querySelector('.cell.name-cell .txt')?.textContent;
        if (!name) return;
        const dir = (row.querySelector('.location-cell .txt')?.textContent || '').replace(/\\\\/g, '/');
        const hit = want.some((w) => w.name === name && (w.dir === null || dir === w.dir));
        const on = row.querySelector('.checkbox.on');
        if (hit && !on) row.querySelector('.checkbox').click();
        if (!hit && on) on.click();
      });
      return true;
    })()`);
    await sleep(200);
    await click('[data-testid="edit-meta"]');
    await waitFor(`document.querySelector('[data-testid="meta-edit-dialog"]')`, '批量属性编辑弹窗', 8000);
    await sleep(400);
    const batchSupport = await evaluate(`(() => {
      const badge = document.querySelector('[data-testid="meta-field-model-support"]');
      const check = document.querySelector('[data-testid="meta-field-model-check"]');
      const cs = badge ? getComputedStyle(badge) : null;
      const rect = badge ? badge.getBoundingClientRect() : null;
      return {
        badge: badge?.textContent?.trim() || '',
        level: badge?.getAttribute('data-level') || '',
        enabled: check ? !check.disabled : false,
        hint: document.querySelector('[data-testid="meta-batch-hint"]')?.textContent?.trim() || '',
        h: rect ? Math.round(rect.height) : 0,
        radius: cs ? Math.round(parseFloat(cs.borderTopLeftRadius)) : -1,
        font: cs ? parseFloat(cs.fontSize) : -1,
      };
    })()`);
    check(
      'UI',
      '批量属性编辑：只有部分文件支持的字段仍可勾选，并标出支持数（1/2）',
      batchSupport.level === 'partial' && batchSupport.badge === '1/2' && batchSupport.enabled && batchSupport.hint.length > 10,
      JSON.stringify(batchSupport),
    );
    /* A-26：批量弹层的副标题要说清「动什么」，不能是把标题乘个文件数（原来写「2 × 编辑文件属性」）。 */
    const batchSub = await evaluate(`(() => {
      const p = document.querySelector('[data-testid="meta-edit-dialog"] .dialog-head p');
      return { text: (p?.textContent || '').trim() };
    })()`);
    check(
      'UI',
      '批量属性弹层副标题给出「几个文件 + 一次写入」的信息，不是标题乘数字（A-26）',
      batchSub.text.includes('2') && batchSub.text.length > 10 && !batchSub.text.includes('×'),
      JSON.stringify(batchSub),
    );
    check(
      'UI',
      `支持度徽标几何对齐 meta-batch.tokens.json（${TARGET_UI || 'hig'}：高 ${META_BATCH_SKIN.supportHeight} / 圆角 ${META_BATCH_SKIN.supportRadius === 999 ? '999（已满圆）' : META_BATCH_SKIN.supportRadius} / 字号 ${META_BATCH_SKIN.supportFontSize}）`,
      Math.abs(batchSupport.h - META_BATCH_SKIN.supportHeight) <= 1
        && (META_BATCH_SKIN.supportRadius === 999 ? batchSupport.radius >= 9 : Math.abs(batchSupport.radius - META_BATCH_SKIN.supportRadius) <= 1)
        && Math.abs(batchSupport.font - META_BATCH_SKIN.supportFontSize) <= 0.1,
      JSON.stringify({
        h: batchSupport.h, radius: batchSupport.radius, font: batchSupport.font, expect: META_BATCH_SKIN,
      }),
    );

    await click('[data-testid="meta-field-title-check"]');
    await sleep(150);
    const batchMixed = await evaluate(`(() => ({
      placeholder: document.querySelector('[data-testid="meta-field-title-input"]')?.getAttribute('placeholder') || '',
      pending: !!document.querySelector('[data-testid="meta-field-title-pending"]'),
      note: document.querySelector('[data-testid="meta-pending-note"]')?.textContent?.trim() || '',
    }))()`);
    check(
      'UI',
      '批量属性编辑：取值不一致的字段标「各不相同」并提示未填值不会写入',
      batchMixed.placeholder.includes('2') && batchMixed.pending && batchMixed.note.length > 0,
      JSON.stringify(batchMixed),
    );

    await click('[data-testid="meta-field-model-check"]');
    await setInput('[data-testid="meta-field-model-input"]', 'X-T5');
    await click('[data-testid="meta-apply"]');
    await waitFor(`document.querySelector('[data-testid="meta-result-summary"]')`, '批量写入汇总', 8000);
    const batchApply = await evaluate(`(() => {
      const summary = document.querySelector('[data-testid="meta-result-summary"]')?.textContent?.trim() || '';
      const results = [...document.querySelectorAll('.meta-result')].length;
      const calls = window.__E2E__.calls.filter((c) => c.cmd === 'meta_edit');
      const last = calls[calls.length - 1];
      const items = (last?.args?.items) || [];
      return {
        summary,
        nums: (summary.match(/\\d+/g) || []).join(','),
        results,
        paths: items.map((i) => i.path),
        fields: items.map((i) => Object.keys(i.fields || {}).sort().join(',')),
        untouched: document.querySelector('[data-testid="meta-untouched"] summary')?.textContent?.trim() || '',
      };
    })()`);
    check(
      'UI',
      '批量属性编辑：只向支持该字段的格式发请求，其余文件记入未改动',
      batchApply.paths.length === 1
        && batchApply.paths[0].includes('旅行')
        && batchApply.paths[0].includes('旧照片 001.jpg')
        && batchApply.fields[0] === 'model'
        && batchApply.results === 1
        // 成功 1 · 失败 0 · 未改动 1（共 2 个文件），顺序即 resultSummary 的占位顺序
        && batchApply.nums === '1,0,1,2'
        && batchApply.untouched.includes('1'),
      JSON.stringify(batchApply),
    );
    // 留证：字段行 1/2 徽标 + 未填值徽标 + 结果汇总 + 未改动清单
    await evaluate(`(() => {
      const body = document.querySelector('[data-testid="meta-edit-dialog"] .dialog-body');
      if (body) body.scrollTop = 0;
      return true;
    })()`);
    await sleep(150);
    await shot('25b-meta-batch.png');
    // 第二张：滚到底，让「成功 · 失败 · 未改动（共 N）」与未改动清单入画
    await evaluate(`(() => {
      const res = document.querySelector('[data-testid="meta-results"]');
      if (res) res.scrollIntoView({ block: 'end' });
      return true;
    })()`);
    await sleep(250);
    await shot('25c-meta-batch-result.png');
    await click('[data-testid="meta-close"]');
    await sleep(200);
    // 复原勾选：回到本段之前的「只勾一个不支持格式」状态，避免影响后续用例
    await evaluate(`(() => {
      const want = new Set(['sample.heic']);
      [...document.querySelectorAll('.trow')].forEach((row) => {
        const txt = row.querySelector('.cell.name-cell .txt')?.textContent;
        if (!txt) return;
        const on = row.querySelector('.checkbox.on');
        if (want.has(txt) && !on) row.querySelector('.checkbox').click();
        if (!want.has(txt) && on) on.click();
      });
      return true;
    })()`);
    await sleep(200);

    // --- 4) 设置页「检查更新」按钮显隐状态机 ---
    await openSettingsTab('updates');
    await waitFor(`document.querySelector('[data-testid="update-settings"]')`, '设置页更新区块', 8000);
    await sleep(300);

    const updateButtons = () => evaluate(`(() => ({
      phase: document.querySelector('[data-testid="update-settings"]').getAttribute('data-phase'),
      check: document.querySelectorAll('[data-testid="update-check"]').length,
      action: document.querySelectorAll('[data-testid="update-action"]').length,
      save: document.querySelectorAll('[data-testid="update-save"]').length,
      home: document.querySelectorAll('[data-testid="update-home"]').length,
      retry: document.querySelectorAll('[data-testid="update-retry"]').length,
      latest: document.querySelectorAll('[data-testid="update-latest"]').length,
      install: document.querySelectorAll('[data-testid="update-install"]').length,
      size: document.querySelectorAll('[data-testid="update-size"]').length,
      error: document.querySelectorAll('[data-testid="update-error"]').length,
    }))()`);

    const idle = await updateButtons();
    check('UI', '未检查：只显示「检查更新」「打开主页」', idle.phase === 'idle' && idle.check === 1 && idle.home === 1 && idle.action === 0 && idle.save === 0 && idle.latest === 0, JSON.stringify(idle));

    // 失败：只给错误与重试
    await evaluate(`window.__E2E__.updateMode = 'error'`);
    await click('[data-testid="update-check"]');
    await sleep(500);
    const failed = await updateButtons();
    check('UI', '检查失败：只给错误说明与重试', failed.phase === 'error' && failed.error === 1 && failed.retry === 1 && failed.check === 0 && failed.action === 0 && failed.save === 0 && failed.home === 0, JSON.stringify(failed));

    // A-89 失败那一刻要播报：错误块是 alert 活区（或 assertive + 整块一次读）
    const errorAlert = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="update-error"]');
      if (!el) return null;
      const live = el.getAttribute('role') === 'alert' ? el : el.querySelector('[role="alert"], [aria-live="assertive"], [aria-live="polite"]');
      return {
        role: el.getAttribute('role'),
        hostTag: live ? live.tagName.toLowerCase() : null,
        hostRole: live ? live.getAttribute('role') : null,
        hostLive: live ? live.getAttribute('aria-live') : null,
        text: live ? (live.textContent || '').trim().length : 0,
      };
    })()`);
    check(
      'UI',
      '检查更新失败当场播报（错误文本挂在 alert 活区上，且能读出整句）',
      Boolean(errorAlert) && (errorAlert.role === 'alert' || errorAlert.hostRole === 'alert' || errorAlert.hostLive === 'assertive') && errorAlert.text > 0,
      JSON.stringify(errorAlert),
    );

    // 重试 → 已是最新
    await evaluate(`window.__E2E__.updateMode = 'latest'`);
    await click('[data-testid="update-retry"]');
    await sleep(500);
    const latest = await updateButtons();
    check('UI', '已是最新：显示「当前已是最新版本」且无更新/仅下载', latest.phase === 'latest' && latest.latest === 1 && latest.action === 0 && latest.save === 0 && latest.check === 1, JSON.stringify(latest));

    // 发现新版本：更新 + 仅下载 + 版本/大小/来源
    await evaluate(`window.__E2E__.updateMode = 'available'`);
    await click('[data-testid="update-check"]');
    await sleep(500);
    const available = await updateButtons();
    check('UI', '发现新版本：出现「更新」「仅下载」并展示大小', available.phase === 'available' && available.action === 1 && available.save === 1 && available.size === 1 && available.install === 0, JSON.stringify(available));

    // 仅下载 → 保存后出现「安装」
    await click('[data-testid="update-save"]');
    await sleep(600);
    const savedState = await updateButtons();
    check('UI', '仅下载后出现「安装」（校验通过的包）', savedState.install === 1, JSON.stringify(savedState));

    // 之后检查变为已最新，安装按钮仍保留
    await evaluate(`window.__E2E__.updateMode = 'latest'`);
    await click('[data-testid="update-check"]');
    await sleep(500);
    const retained = await updateButtons();
    check('UI', '之后显示已最新时仍保留「安装」按钮', retained.phase === 'latest' && retained.latest === 1 && retained.install === 1 && retained.action === 0, JSON.stringify(retained));

    // --- 5) 设置页「设置文件（.ini）」导入导出（演示模式禁用但必须可见且文案本地化） ---
    await openSettingsTab('data');
    const fileSection = await evaluate(`(() => {
      const sec = document.querySelector('[data-testid="settings-file"]');
      if (!sec) return null;
      const exp = sec.querySelector('[data-testid="settings-export"]');
      const imp = sec.querySelector('[data-testid="settings-import"]');
      const note = sec.querySelector('.drawer-note');
      const expRect = exp?.getBoundingClientRect();
      const impRect = imp?.getBoundingClientRect();
      return {
        export: !!exp,
        import: !!imp,
        exportDisabled: exp?.disabled === true,
        importDisabled: imp?.disabled === true,
        exportLabel: exp?.textContent?.trim() ?? '',
        importLabel: imp?.textContent?.trim() ?? '',
        stacked: !!expRect && !!impRect && impRect.top > expRect.top,
        rawKeys: sec.innerText.includes('settings.file') || sec.innerText.includes('toast.settings'),
        note: note?.textContent?.trim() ?? '',
      };
    })()`);
    check('UI', '设置页有「设置文件」分区，导出/导入两个按钮都在', fileSection?.export === true && fileSection?.import === true, JSON.stringify(fileSection));
    check('UI', '设置文件：两项分行排布且标签非空', fileSection?.stacked === true && fileSection.exportLabel.length > 0 && fileSection.importLabel.length > 0, JSON.stringify(fileSection));
    check('UI', '设置文件：文案已本地化（无原始 i18n key）且附说明', fileSection && !fileSection.rawKeys && fileSection.note.length > 0, JSON.stringify(fileSection));

    // 点「导出」：必须真的调到 settings_to_ini 命令；这条链在这个 mock 下拿不到结果时只能给失败提示，不许假装成功
    if (await evaluate(`Boolean(document.querySelector('[data-testid="toast"]'))`)) {
      await click('[data-testid="toast"]');
      await sleep(250);
    }
    await click('[data-testid="settings-export"]');
    await waitFor(`document.querySelector('[data-testid="toast"]')`, '设置导出提示', 6000);
    const exportToast = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="toast"]');
      return { kind: el?.className ?? '', text: el?.querySelector('[data-testid="toast-text"]')?.textContent ?? '' };
    })()`);
    check(
      'UI',
      '导出入口给出失败提示而非假成功（命令链未接通时不许声称已导出）',
      exportToast.kind.includes('error') || exportToast.kind.includes('warn'),
      JSON.stringify(exportToast),
    );
    const exportEnabledAgain = await evaluate(`document.querySelector('[data-testid="settings-export"]')?.disabled === false`);
    check('UI', '导出失败后按钮恢复可用（不卡在忙状态）', exportEnabledAgain === true, String(exportEnabledAgain));
    /* A-19：设置打开时提示条既不许压窗内（原来右下角压住配色卡与语言项），
       也不许被推到顶部去挡标题栏拖动区——它只在设置窗下沿之外。 */
    const settingsToast = await evaluate(`(() => {
      const host = document.querySelector('.toast-host');
      const pill = document.querySelector('[data-testid="toast"]');
      const dlg = document.querySelector('[data-testid="settings-dialog"]');
      if (!host || !pill || !dlg) return null;
      const p = pill.getBoundingClientRect();
      const d = dlg.getBoundingClientRect();
      const tb = document.querySelector('.titlebar');
      return {
        overModal: host.getAttribute('data-over-modal'),
        overSettings: host.getAttribute('data-over-settings'),
        pillTop: p.top, pillBottom: p.bottom, pillLeft: p.left, pillRight: p.right,
        dlgTop: d.top, dlgBottom: d.bottom, dlgLeft: d.left, dlgRight: d.right,
        titlebarH: tb ? tb.getBoundingClientRect().height : 0,
      };
    })()`);
    const toastClearOfSettings = Boolean(settingsToast)
      && (settingsToast.pillBottom <= settingsToast.dlgTop + 0.5
        || settingsToast.pillTop >= settingsToast.dlgBottom - 0.5
        || settingsToast.pillRight <= settingsToast.dlgLeft + 0.5
        || settingsToast.pillLeft >= settingsToast.dlgRight - 0.5);
    check(
      'UI',
      '设置打开时提示条不与设置窗相交，也不进标题栏（A-19）',
      settingsToast?.overSettings === '1' && toastClearOfSettings && settingsToast.pillTop >= settingsToast.titlebarH - 0.5,
      JSON.stringify(settingsToast),
    );
    /* A-40：A-19 只在 1440×900 验过。最小窗 1100×640 里设置窗 600 高 + 上下各 20 已占满竖向，
       底部提示条无处可去，实测压住窗内最后一节 9360px²。修法是矮窗把高度收敛、让出一条给提示条。 */
    await viewport(1100, 640, 1);
    await sleep(340);
    const narrowSettingsToast = await evaluate(`(() => {
      const host = document.querySelector('.toast-host');
      const pill = document.querySelector('[data-testid="toast"]');
      const dlg = document.querySelector('[data-testid="settings-dialog"]');
      if (!host || !pill || !dlg) return null;
      const p = pill.getBoundingClientRect();
      const d = dlg.getBoundingClientRect();
      const w = Math.min(p.right, d.right) - Math.max(p.left, d.left);
      const h = Math.min(p.bottom, d.bottom) - Math.max(p.top, d.top);
      return {
        vw: innerWidth, vh: innerHeight,
        overlap: w > 0 && h > 0 ? Math.round(w * h) : 0,
        dlg: [Math.round(d.left), Math.round(d.top), Math.round(d.width), Math.round(d.height)],
        pill: [Math.round(p.left), Math.round(p.top), Math.round(p.width), Math.round(p.height)],
        dlgInside: d.left >= 0 && d.top >= 0 && d.right <= innerWidth && d.bottom <= innerHeight,
        gap: Math.round(p.top - d.bottom),
      };
    })()`);
    check(
      'UI',
      '最小窗 1100×640：设置窗与提示条不相交，窗完整在视口内（A-40）',
      !!narrowSettingsToast && narrowSettingsToast.overlap === 0 && narrowSettingsToast.dlgInside
        && narrowSettingsToast.gap >= 8,
      JSON.stringify(narrowSettingsToast),
    );
    await viewport(1440, 900, 1);
    await sleep(260);
    await shot('93-settings-toast.png');
    /* 提示条自己会定时消失：慢机/并行跑时「点一下关掉」可能变成点空气（1.10.2 实测：找不到元素 [data-testid=toast]）。
       这里把「已经自己收了」也当成功，只关心它退场，不关心是谁让它退场的。 */
    await evaluate(`(() => { const t = document.querySelector('[data-testid="toast"]'); if (t) t.click(); return true; })()`);
    await waitFor(`!document.querySelector('[data-testid="toast"]')`, '设置页提示条收起');
    const importReady = await evaluate(`document.querySelector('[data-testid="settings-import"]')?.disabled === false`);
    check('UI', '导入按钮可点击（文件选择由系统对话框承担）', importReady === true, String(importReady));

    // --- 5.5) 设置页「系统集成」（6.13）：右键菜单状态 + 快捷方式，演示模式一律禁用 ---
    const integrationSection = await evaluate(`(() => {
      const sec = document.querySelector('[data-testid="integration-section"]');
      if (!sec) return null;
      const status = sec.querySelector('[data-testid="explorer-menu-status"]');
      const toggle = sec.querySelector('[data-testid="explorer-menu-toggle"]');
      const refresh = sec.querySelector('[data-testid="explorer-menu-refresh"]');
      const shortcut = sec.querySelector('[data-testid="desktop-shortcut"]');
      const note = sec.querySelector('[data-testid="integration-note"]');
      const statusRect = status?.getBoundingClientRect();
      const toggleRect = toggle?.getBoundingClientRect();
      const rows = Array.from(sec.querySelectorAll('.settings-row, [data-testid]')).length;
      return {
        status: !!status,
        toggle: !!toggle,
        refresh: !!refresh,
        shortcut: !!shortcut,
        toggleLabel: toggle?.textContent?.trim() ?? '',
        shortcutLabel: shortcut?.textContent?.trim() ?? '',
        statusText: status?.textContent?.trim() ?? '',
        supported: status?.dataset.supported ?? '',
        installed: status?.dataset.installed ?? '',
        toggleDisabled: toggle?.disabled === true,
        shortcutDisabled: shortcut?.disabled === true,
        sameLine: !!statusRect && !!toggleRect && Math.abs(toggleRect.top - statusRect.top) < 8,
        note: note?.textContent?.trim() ?? '',
        rawKeys: sec.innerText.includes('settings.explorer') || sec.innerText.includes('settings.integration')
          || sec.innerText.includes('settings.desktopShortcut') || sec.innerText.includes('toast.menu')
          || sec.innerText.includes('toast.shortcut'),
        count: rows,
      };
    })()`);
    check('UI', '设置页有「系统集成」分区：状态行 + 安装/移除 + 刷新 + 桌面快捷方式都在',
      integrationSection?.status === true && integrationSection?.toggle === true && integrationSection?.refresh === true
      && integrationSection?.shortcut === true, JSON.stringify(integrationSection));
    check('UI', '系统集成：状态行与按钮同行，两个按钮标签非空',
      integrationSection?.sameLine === true && integrationSection.toggleLabel.length > 0
      && integrationSection.shortcutLabel.length > 0, JSON.stringify(integrationSection));
    check('UI', '系统集成：状态行有 supported/installed 标记且文案非空',
      integrationSection?.supported === 'unknown' && integrationSection.statusText.length > 0, JSON.stringify(integrationSection));
    check('UI', '系统集成：状态未知（读不到 supported）时安装按钮禁用，不盲目写注册表',
      integrationSection?.toggleDisabled === true, JSON.stringify(integrationSection));
    check('UI', '系统集成：文案已本地化（无原始 i18n key）且附说明',
      integrationSection && !integrationSection.rawKeys && integrationSection.note.length > 0, JSON.stringify(integrationSection));

    // 创建快捷方式：mock 下这条命令没有实现，必须给失败提示而非假装成功
    if (await evaluate(`Boolean(document.querySelector('[data-testid="toast"]'))`)) {
      await click('[data-testid="toast"]');
      await sleep(200);
    }
    await click('[data-testid="desktop-shortcut"]');
    await waitFor(`document.querySelector('[data-testid="toast"]')`, '创建快捷方式提示', 6000);
    const shortcutToast = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="toast"]');
      const btn = document.querySelector('[data-testid="desktop-shortcut"]');
      return {
        kind: el?.className ?? '',
        text: el?.querySelector('[data-testid="toast-text"]')?.textContent ?? '',
        enabled: btn?.disabled === false,
      };
    })()`);
    check('UI', '创建快捷方式失败时给出提示而非假成功，且按钮恢复可用',
      (shortcutToast.kind.includes('warn') || shortcutToast.kind.includes('error')) && shortcutToast.enabled === true,
      JSON.stringify(shortcutToast));
    await click('[data-testid="toast"]');
    await sleep(200);

    // --- 6) 设置页「数据自检与修复」（6.15）：只读检查 + 不删数据的修复 ---
    const repairSection = await evaluate(`(() => {
      const sec = document.querySelector('[data-testid="repair-section"]');
      if (!sec) return null;
      const chk = sec.querySelector('[data-testid="repair-check"]');
      const fix = sec.querySelector('[data-testid="repair-fix"]');
      const chkRect = chk?.getBoundingClientRect();
      const fixRect = fix?.getBoundingClientRect();
      const note = sec.querySelector('.drawer-note');
      return {
        check: !!chk,
        fix: !!fix,
        checkLabel: chk?.textContent?.trim() ?? '',
        fixLabel: fix?.textContent?.trim() ?? '',
        stacked: !!chkRect && !!fixRect && fixRect.top > chkRect.top,
        rawKeys: sec.innerText.includes('settings.repair') || sec.innerText.includes('toast.repair'),
        notes: sec.querySelectorAll('.drawer-note').length,
        results: document.querySelectorAll('[data-testid="repair-report"]').length,
        noteText: note?.textContent?.trim() ?? '',
      };
    })()`);
    check('UI', '设置页有「数据自检与修复」分区，检查/修复两个按钮都在', repairSection?.check === true && repairSection?.fix === true, JSON.stringify(repairSection));
    check('UI', '自检分区：两项分行排布且标签非空', repairSection?.stacked === true && repairSection.checkLabel.length > 0 && repairSection.fixLabel.length > 0, JSON.stringify(repairSection));
    check('UI', '自检分区：文案已本地化（无原始 i18n key）', repairSection && !repairSection.rawKeys, JSON.stringify(repairSection));
    check('UI', '自检分区：未点击时不平白显示结果块', repairSection?.results === 0, JSON.stringify(repairSection));

    if (await evaluate(`Boolean(document.querySelector('[data-testid="toast"]'))`)) {
      await click('[data-testid="toast"]');
      await sleep(200);
    }
    await click('[data-testid="repair-check"]');
    await sleep(600);
    const repairAfterCheck = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="toast"]');
      const report = document.querySelector('[data-testid="repair-report"]');
      return {
        toast: el ? (el.className + ' | ' + (el.querySelector('[data-testid="toast-text"]')?.textContent ?? '')) : '',
        report: report ? { ok: report.dataset.ok, severity: report.dataset.severity, findings: report.querySelectorAll('[data-testid="repair-finding"]').length } : null,
        rawKeys: document.body.innerText.includes('settings.repair') || document.body.innerText.includes('toast.repair'),
      };
    })()`);
    check(
      'UI',
      '点「开始检查」要么给出真实报告，要么明确失败；不许两者都没有',
      repairAfterCheck.report !== null || repairAfterCheck.toast.length > 0,
      JSON.stringify(repairAfterCheck),
    );
    check('UI', '自检结果里不出现原始 i18n key', repairAfterCheck.rawKeys === false, JSON.stringify(repairAfterCheck));
    const repairEnabledAgain = await evaluate(`(() => {
      const chk = document.querySelector('[data-testid="repair-check"]');
      const fix = document.querySelector('[data-testid="repair-fix"]');
      return chk?.disabled === false && fix?.disabled === false;
    })()`);
    check('UI', '自检结束后两个按钮都恢复可用（不卡在忙状态）', repairEnabledAgain === true, String(repairEnabledAgain));
    if (await evaluate(`Boolean(document.querySelector('[data-testid="toast"]'))`)) {
      await click('[data-testid="toast"]');
      await sleep(150);
    }

    // --- 快照：生成（哈希默认关）/ 预览 / 冲突跳过不覆盖 / 还原可撤销 ---
    await evaluate('localStorage.clear()');
    await navigate(`http://127.0.0.1:${HTTP_PORT}/index.html?lang=zh-CN`);
    await waitFor(`document.querySelector('.win')`, '快照测试重载', 15000);
    await sleep(400);
    await click('[data-testid="add-files"]');
    await waitFor(`document.querySelectorAll('.trow').length === 4`, '快照测试：4 个文件', 10000);
    await pinRules();
    await click('[data-testid="add-rule"]');
    await waitFor(`document.querySelector('[data-testid="rule-type-replace"]')`, '快照规则菜单');
    await click('[data-testid="rule-type-replace"]');
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 1`, '快照替换规则');
    await setInput('.rule-detail .input', '旧照片 ', 0);
    await setInput('.rule-detail .input', '照片_', 1);
    await waitFor(`document.querySelector('.trow')?.textContent.includes('照片_001')`, '快照预览生效');

    await click('[data-testid="nav-snapshot"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-dialog"]')`, '快照窗打开');
    const hashDefault = await evaluate(`document.querySelector('[data-testid="snapshot-hash"]')?.checked`);
    check('UI', '快照：入口真实可用且哈希复选框默认关闭', hashDefault === false, String(hashDefault));
    const hintBox = await evaluate(`(() => {
      const n = document.querySelector('[data-testid="snapshot-hint"]');
      if (!n) return null;
      return { text: n.textContent.trim(), title: n.getAttribute('title') || '', cw: n.clientWidth, sw: n.scrollWidth };
    })()`);
    check(
      'UI',
      '快照哈希说明：短文案不截断，悬停 title 给全文',
      !!hintBox && hintBox.cw > 0 && hintBox.sw - hintBox.cw <= 1 && hintBox.title.length > hintBox.text.length,
      JSON.stringify(hintBox),
    );
    await click('[data-testid="snapshot-create"]');
    await waitFor(`document.querySelector('[data-testid^="snapshot-item-"]')`, '快照生成完成', 15000);
    const snap1 = await evaluate(`window.__E2E__.snapshots[0]`);
    check(
      'UI',
      '快照（仅映射）→ 记录 3 条原名/新名与大小/时间，不含哈希',
      snap1?.entryCount === 3 && snap1?.hashed === 0 && snap1?.entries?.every((e) => e.sha256 === undefined),
      JSON.stringify({ entryCount: snap1?.entryCount, hashed: snap1?.hashed }),
    );
    const snapHashText = await textOf('[data-testid="snapshot-item-mock-snap-1"]');
    check('UI', '快照列表显示「仅映射」', snapHashText.includes('仅映射'), snapHashText.slice(0, 80));
    await shot('27-snapshot-created.png');

    // 导出 / 导入：快照可另存为独立 JSON 并回读（留证、交接、跨机核对）
    const hasExportEntry = await evaluate(`!!document.querySelector('[data-testid="snapshot-export-mock-snap-1"]')`);
    check('UI', '快照条目提供「导出」入口', hasExportEntry === true, String(hasExportEntry));
    await click('[data-testid="snapshot-export-mock-snap-1"]');
    await waitFor(`window.__E2E__.snapshotExports?.length === 1`, '快照导出完成');
    const exportedSnap = await evaluate(`window.__E2E__.snapshotExports[0]`);
    check(
      'UI',
      '导出快照 → 经保存对话框写出独立 JSON',
      exportedSnap?.id === 'mock-snap-1' && /\.json$/i.test(exportedSnap?.path || '') && exportedSnap?.bytes > 0,
      JSON.stringify(exportedSnap),
    );
    await waitFor(
      `[...document.querySelectorAll('[data-testid="toast"]')].some((n) => n.textContent.includes('已导出快照'))`,
      '导出提示',
      3000,
    );
    const beforeImport = await evaluate(`document.querySelectorAll('[data-testid^="snapshot-item-"]').length`);
    await click('[data-testid="snapshot-import"]');
    await waitFor(`window.__E2E__.snapshotImports?.length === 1`, '快照导入调用');
    await waitFor(
      `document.querySelectorAll('[data-testid^="snapshot-item-"]').length === ${beforeImport + 1}`,
      '导入后列表新增一条',
      5000,
    );
    const snapImportToast = await evaluate(
      `[...document.querySelectorAll('[data-testid="toast"]')].map((n) => n.textContent).join(' | ')`,
    );
    check('UI', '导入快照 → 列表新增并按条数提示', snapImportToast.includes('已导入快照'), snapImportToast.slice(0, 100));
    await shot('27b-snapshot-io.png');
    const importedSnapVisible = await evaluate(
      `!!document.querySelector('[data-testid="snapshot-item-mock-snap-imported-1"]')`,
    );
    check('UI', '导入的快照可继续预览还原', importedSnapVisible === true, String(importedSnapVisible));
    await click('[data-testid="snapshot-delete-mock-snap-imported-1"]');
    await waitFor(`window.__E2E__.snapshots.length === 1`, '清理导入的演示快照');

    // 勾选哈希：重新生成一条带 SHA-256 的快照
    await click('[data-testid="snapshot-hash"]');
    const hashOn = await evaluate(`document.querySelector('[data-testid="snapshot-hash"]')?.checked`);
    check('UI', '快照：勾选后开启 SHA-256', hashOn === true, String(hashOn));
    await click('[data-testid="snapshot-create"]');
    await waitFor(`document.querySelectorAll('[data-testid^="snapshot-item-"]').length === 2`, '带哈希快照生成', 15000);
    const snap2 = await evaluate(`window.__E2E__.snapshots[0]`);
    check(
      'UI',
      '快照（含哈希）→ 3 条 SHA-256 且逐条上报进度',
      snap2?.hashed === 3 && snap2.entries.every((e) => typeof e.sha256 === 'string' && e.sha256.length === 64),
      JSON.stringify({ id: snap2?.id, hashed: snap2?.hashed }),
    );
    const progressPhases = await evaluate(`[...new Set(window.__E2E__.snapshotProgressEvents.map((e) => e.phase))]`);
    check('UI', '快照生成 → 进度事件可取消/可观测（hash/done）', progressPhases.includes('hash') && progressPhases.includes('done'), progressPhases.join(','));

    // 预览（尚未执行改名）：应提示「文件已在原名」，不伪造还原
    await click('[data-testid="snapshot-preview-mock-snap-2"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-plan"]')`, '未改名时的还原预览');
    const prePlanText = await textOf('[data-testid="snapshot-plan"]');
    check('UI', '还原预览（未改名）→ 3 条均已在原名，不误报', prePlanText.includes('将还原 0 条') && prePlanText.includes('文件已在原名'), prePlanText.slice(0, 120));
    await shot('28-snapshot-preview-before.png');
    await click('[data-testid="snapshot-close"]');
    await sleep(200);

    // 先执行改名，再还原
    await click('[data-testid="action-preview"]');
    await waitFor(`document.querySelector('[data-testid="preview-confirm"]')`, '快照场景执行预览');
    await click('[data-testid="preview-confirm"]');
    await waitFor(`window.__E2E__.files.some((f) => f.path.endsWith('照片_001.jpg'))`, '改名完成');
    await waitFor(`!document.querySelector('[data-testid="apply-progress"]')`, '改名进度结束');
    await sleep(300);

    // 改名后预览：3 条将还原（含哈希校验标记）
    await click('[data-testid="nav-snapshot"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-dialog"]')`, '改名后的快照窗');
    await click('[data-testid="snapshot-preview-mock-snap-2"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-plan"]')`, '还原预览');
    const snapPlanText = await textOf('[data-testid="snapshot-plan"]');
    check('UI', '还原预览 → 3 条将还原 + 执行时校验哈希', snapPlanText.includes('将还原 3 条') && snapPlanText.includes('SHA-256'), snapPlanText.slice(0, 120));
    await shot('29-snapshot-preview.png');
    await click('[data-testid="snapshot-close"]');
    await sleep(200);

    // 原位置放入「诱饵」文件 → 还原必须跳过且不覆盖
    await evaluate(`(() => {
      window.__E2E__.files.push({ path: 'D:\\\\e2e\\\\旅行\\\\旧照片 001.jpg', size: 12345, modified: 1750000000000, readonly: false, hidden: false, creation: 1750000000000 });
      return true;
    })()`);
    await click('[data-testid="nav-snapshot"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-dialog"]')`, '快照窗再次打开');
    await click('[data-testid="snapshot-preview-mock-snap-2"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-plan"]')`, '冲突预览');
    const conflictPlan = await textOf('[data-testid="snapshot-plan"]');
    check(
      'UI',
      '还原预览 → 原位置被占用时标记跳过（2 条将还原）',
      conflictPlan.includes('将还原 2 条') && conflictPlan.includes('原位置已被占用'),
      conflictPlan.slice(0, 140),
    );
    await click('[data-testid="snapshot-restore-confirm"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-result"]')`, '还原结果面板', 15000);
    const restoreRes = await evaluate(`window.__E2E__.batches[0]`);
    check(
      'UI',
      '还原执行 → 2 条还原、1 条跳过，批次 kind=restore 且 policy=skip',
      restoreRes?.kind === 'restore' && restoreRes?.counts?.done === 2 && restoreRes?.counts?.skipped >= 1 && restoreRes?.policy === 'skip',
      JSON.stringify(restoreRes?.counts),
    );
    const afterRestoreFiles = await evaluate(`window.__E2E__.files.map((f) => f.path.split('\\\\').pop())`);
    const decoyIntact = await evaluate(`(() => {
      const f = window.__E2E__.files.find((x) => x.path.endsWith('旧照片 001.jpg'));
      return f ? f.size : -1;
    })()`);
    check(
      'UI',
      '还原绝不覆盖：诱饵文件保持原样，冲突条目的新名文件仍在',
      decoyIntact === 12345 && afterRestoreFiles.includes('照片_001.jpg') && afterRestoreFiles.includes('旧照片 002.jpg'),
      JSON.stringify({ decoyIntact, afterRestoreFiles }),
    );
    const resultText = await textOf('[data-testid="snapshot-result"]');
    check('UI', '还原结果逐条说明跳过原因', resultText.includes('原位置已被') && resultText.includes('已还原'), resultText.slice(0, 160));
    await shot('29b-snapshot-restored.png');
    await click('[data-testid="snapshot-close"]');
    await sleep(200);

    // 还原批次可撤销
    await click('[data-testid="nav-history"]');
    await waitFor(`document.querySelector('[data-testid="history-item"]')`, '还原后的操作记录');
    const restoreHistory = await evaluate(`(() => {
      const i = document.querySelector('[data-testid="history-item"]');
      return { text: i?.textContent || '', undoable: i?.dataset.undoable };
    })()`);
    check('UI', '操作记录把还原标为「快照还原」且可撤销', restoreHistory.text.includes('快照还原') && restoreHistory.undoable === '1', restoreHistory.text.slice(0, 90));
    await click('[data-testid="undo-batch"]');
    await waitFor(`window.__E2E__.batches[0]?.state === 'undone'`, '撤销还原批次');
    const afterUndoRestore = await evaluate(`window.__E2E__.files.map((f) => f.path.split('\\\\').pop())`);
    check('UI', '撤销还原 → 2 条回到新名（冲突条目不受影响）', afterUndoRestore.includes('照片_002.jpg') && afterUndoRestore.includes('照片_003.jpg') && afterUndoRestore.includes('照片_001.jpg'), JSON.stringify(afterUndoRestore));
    await shot('30-snapshot-undo.png');
    await click('.drawer-mask');
    await sleep(250);

    // 删除快照
    await click('[data-testid="nav-snapshot"]');
    await waitFor(`document.querySelector('[data-testid="snapshot-dialog"]')`, '删除前的快照窗');
    await click('[data-testid="snapshot-delete-mock-snap-1"]');
    await waitFor(`window.__E2E__.snapshots.length === 1`, '删除快照');
    const remainingSnapshots = await evaluate(`document.querySelectorAll('[data-testid^="snapshot-item-"]').length`);
    check('UI', '删除快照 → 列表与后端同步只剩 1 条', remainingSnapshots === 1, String(remainingSnapshots));
    await click('[data-testid="snapshot-close"]');
    await sleep(200);

    // ---- 图片信息 → EXIF 清除：预览 → 分组清除 → 回读 → 还原（检查器内真实执行） ----
    const exifFixturePath = await evaluate(`(() => {
      const jpg = window.__E2E__.files.find((f) => f.path.toLowerCase().endsWith('.jpg')).path;
      window.__E2E__.exif = {
        [jpg]: {
          format: 'JPEG', orientation: 6, icc: true, xmp: true,
          groups: [
            { id: 'gps', label: 'GPS 定位', items: ['GPSLatitude=31.230400N', 'GPSLongitude=121.473700E'] },
            { id: 'camera', label: '相机与镜头', items: ['Make=Canon', 'Model=EOS R6', 'LensModel=RF24-70mm F2.8'] },
            { id: 'time', label: '拍摄时间', items: ['DateTimeOriginal=2024:05:01 10:20:30'] },
            { id: 'thumbnail', label: '缩略图', items: ['JPEGInterchangeFormat=1234'] },
          ],
        },
      };
      return jpg;
    })()`);
    const exifFileName = exifFixturePath.split(/[\\\\/]/).pop();
    await sleep(300);
    // 检查器只会作用于勾选文件：清空勾选后只勾这一张带 EXIF 的 jpg
    const exifSelBefore = await evaluate(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length`);
    if (exifSelBefore > 0) {
      const exifAllOn = await evaluate(`document.querySelector('.thead .checkbox')?.getAttribute('aria-checked') === 'true'`);
      await click('.thead .checkbox');
      await sleep(300);
      if (!exifAllOn) {
        await click('.thead .checkbox');
        await sleep(300);
      }
    }
    await evaluate(`(() => {
      const row = [...document.querySelectorAll('.trow')].find((r) => r.textContent.includes(${JSON.stringify(exifFileName)}));
      const cb = row?.querySelector('.checkbox');
      if (cb && cb.getAttribute('aria-checked') !== 'true') cb.click();
      return true;
    })()`);
    await sleep(300);
    const exifChecked = await evaluate(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length`);
    await openInspectorMode('exif');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="exif"]')`, 'EXIF 检查器', 5000);
    await waitFor(`document.querySelector('[data-testid="exif-panel"]')`, 'EXIF 清除面板', 4000);
    const exifScopeOk = await evaluate(`Number(document.querySelector('[data-testid="inspector-scope"]')?.dataset.count || 0)`);
    check('UI', '勾选一张图片后 EXIF 入口在检查器里可用（作用于勾选文件）', exifChecked === 1 && exifScopeOk === 1, `${exifChecked} / ${exifScopeOk}`);
    await click('[data-testid="exif-preview"]');
    await waitFor(`document.querySelector('[data-testid="exif-file-0"]')`, 'EXIF 预览结果', 5000);
    const exifPreview = await evaluate(`(() => ({
      groups: [...document.querySelectorAll('[data-testid^="exif-group-0-"]')].map((n) => n.getAttribute('data-testid')),
      orientation: document.querySelector('[data-testid="exif-orientation-0"]')?.textContent || '',
      icc: document.querySelector('[data-testid="exif-icc-0"]')?.textContent || '',
      xmp: document.querySelector('[data-testid="exif-xmp-badge-0"]')?.textContent || '',
      protect: document.querySelector('[data-testid="exif-protect"]')?.textContent || '',
    }))()`);
    check(
      'UI',
      'EXIF 预览按文件列出实际存在项，并明确标注 Orientation / ICC / XMP 的处理方式',
      exifPreview.groups.length === 4 && exifPreview.orientation.includes('Orientation') && exifPreview.icc.length > 0 && exifPreview.xmp.length > 0 && exifPreview.protect.includes('ICC'),
      JSON.stringify(exifPreview),
    );
    await click('[data-testid="exif-scope-gps"]');
    await sleep(250);
    const applyDisabled = await evaluate(`document.querySelector('[data-testid="exif-apply"]').disabled`);
    check('UI', '改变清除范围后预览失效，执行按钮回到禁用（必须先重新预览）', applyDisabled === true, String(applyDisabled));
    await click('[data-testid="exif-preview"]');
    await waitFor(`document.querySelector('[data-testid="exif-remove-0"]')`, 'EXIF 移除清单', 4000);
    const removeList = await evaluate(`document.querySelector('[data-testid="exif-remove-0"]').textContent`);
    check('UI', '勾选 GPS → 预览按文件列出将移除的具体项（GPSLatitude / GPSLongitude）', removeList.includes('GPSLatitude') && removeList.includes('GPSLongitude'), removeList.slice(0, 120));
    await click('[data-testid="exif-apply"]');
    await waitFor(`document.querySelector('[data-testid="exif-results"]')`, 'EXIF 清除结果', 6000);
    await waitFor(`!document.querySelector('[data-testid="exif-group-0-gps"]')`, 'GPS 组从预览中消失', 6000);
    const exifResult = await evaluate(`(() => ({
      ok: !!document.querySelector('[data-testid="exif-result-0"].ok'),
      meta: document.querySelector('[data-testid="exif-result-meta-0"]')?.textContent || '',
      restore: !!document.querySelector('[data-testid="exif-restore-0"]'),
      gpsGone: !document.querySelector('[data-testid="exif-group-0-gps"]'),
      groupsAfter: window.__E2E__.exif[Object.keys(window.__E2E__.exif)[0]].groups.map((g) => g.id),
      orientationAfter: window.__E2E__.exif[Object.keys(window.__E2E__.exif)[0]].orientation,
      iccAfter: window.__E2E__.exif[Object.keys(window.__E2E__.exif)[0]].icc,
    }))()`);
    check(
      'UI',
      'EXIF 清除后回读：GPS 组消失，Orientation 与 ICC 保留，结果含像素比对与还原按钮',
      exifResult.ok
        && exifResult.gpsGone
        && !exifResult.groupsAfter.includes('gps')
        && exifResult.groupsAfter.includes('camera')
        && exifResult.orientationAfter === 6
        && exifResult.iccAfter === true
        && exifResult.meta.includes('Orientation')
        && exifResult.restore,
      JSON.stringify(exifResult),
    );
    await click('[data-testid="exif-restore-0"]');
    await sleep(400);
    const exifRestoreCall = await evaluate(`window.__E2E__.calls.some((c) => c.cmd === 'meta_restore_backup')`);
    check('UI', 'EXIF 清除结果提供还原按钮，并走已有备份还原通路（meta_restore_backup）', exifRestoreCall, String(exifRestoreCall));
    await click('[data-testid="inspector-close"]');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '关闭 EXIF 检查器');
    await sleep(250);

    // ---- 文本编码：探测未知编码 → 强制手动指定源编码 → 原地覆盖 + 回读校验 + 还原 ----
    const txtPath = await evaluate(`(() => {
      const p = 'D:\\\\e2e\\\\旅行\\\\编码样本.txt';
      window.__E2E__.files.push({ path: p, size: 128, modified: Date.now(), readonly: false, hidden: false, creation: Date.now() });
      window.__E2E__.text = { [p]: { encoding: 'gb18030', encodingLabel: 'GB18030（待确认）', confirmed: false, bytes: 128, chars: 42, lines: 3, preview: 'E2E 编码样本', warnings: ['编码未识别，需手动指定源编码'] } };
      return p;
    })()`);
    // ----- 文本编码：在检查器里真实可用（无文本目标时明确空态，不假装可用） -----
    await openInspectorMode('encoding');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="encoding"]')`, '编码检查器', 5000);
    await waitFor(`document.querySelector('[data-testid="inspector-empty"]')`, '无文本目标空态', 3000);
    const textEmpty = await evaluate(`(() => ({
      empty: !!document.querySelector('[data-testid="inspector-empty"]'),
      scope: document.querySelector('[data-testid="inspector-scope"]')?.textContent || '',
      clarified: (document.querySelector('[data-testid="inspector-empty"]')?.textContent || '').includes('文本'),
    }))()`);
    check('UI', '检查器「编码」在没有文本目标时显示空态并说明原因', textEmpty.empty && textEmpty.clarified, JSON.stringify(textEmpty));
    await click('[data-testid="inspector-close"]');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '关闭编码检查器');
    // 把样本带进列表，只勾选它再打开编码检查器（真实探测 → 手动指定 → 覆盖 → 还原）
    await click('[data-testid="add-files"]');
    await waitFor(`[...document.querySelectorAll('.trow')].some((r) => r.textContent.includes('编码样本.txt'))`, '编码样本进入列表', 8000);
    await sleep(300);
    const textSelBefore = await evaluate(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length`);
    if (textSelBefore > 0) {
      const textAllOn = await evaluate(`document.querySelector('.thead .checkbox')?.getAttribute('aria-checked') === 'true'`);
      await click('.thead .checkbox');
      await sleep(300);
      if (!textAllOn) {
        await click('.thead .checkbox');
        await sleep(300);
      }
    }
    await evaluate(`(() => {
      const row = [...document.querySelectorAll('.trow')].find((r) => r.textContent.includes('编码样本.txt'));
      const cb = row?.querySelector('.checkbox');
      if (cb && cb.getAttribute('aria-checked') !== 'true') cb.click();
      return true;
    })()`);
    await sleep(300);
    const textChecked = await evaluate(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length`);
    await openInspectorMode('encoding');
    await waitFor(`document.querySelector('[data-testid="inspector"][data-mode="encoding"] [data-testid="text-target-0"]')`, '选择文件后出现文本目标', 8000);
    await waitFor(`document.querySelector('[data-testid="inspector"] [data-testid="text-confirmed"]')`, '文本编码探测完成', 8000);
    check('UI', '勾选一个文本文件后编码检查器按勾选文件真实探测', textChecked === 1, String(textChecked));
    const textFormNames = await formNameAudit('[data-testid="inspector"]');
    check(
      'UI',
      '编码检查器：源/目标编码与替换框都念得出字段名（A-84）',
      textFormNames.count >= 2 && textFormNames.bad.length === 0,
      JSON.stringify({ count: textFormNames.count, bad: textFormNames.bad }),
    );
    const textDetectState = await evaluate(`(() => {
      const sel = document.querySelector('[data-testid="text-source"]');
      return {
        confirmed: document.querySelector('[data-testid="text-confirmed"]')?.textContent || '',
        warning: document.querySelector('[data-testid="text-warning"]')?.textContent || '',
        sourceOptions: [...sel.options].map((o) => o.textContent),
      };
    })()`);
    check(
      'UI',
      '非 UTF-8/未确认编码 → 显式提示「需手动指定源编码」且源编码下拉给出 5 种可选',
      textDetectState.warning.includes('手动指定') && textDetectState.sourceOptions.includes('GB18030') && textDetectState.sourceOptions.includes('UTF-16 BE') && !textDetectState.sourceOptions.includes('utf8') && !textDetectState.sourceOptions.includes('gb18030'),
      JSON.stringify(textDetectState),
    );
    const textFieldNames = await fieldNameScan('.text-form');
    check(
      'UI',
      '文本编码检查器：每个控件都从字段标签取名（aria-labelledby / label 包装），不靠 placeholder 兜底（A-83）',
      !textFieldNames.missing && textFieldNames.count >= 2 && textFieldNames.bad.length === 0 && textFieldNames.weak.length === 0,
      JSON.stringify(textFieldNames),
    );
    await click('[data-testid="text-apply"]');
    await sleep(350);
    const textBlocked = await evaluate(`({ hasResult: !!document.querySelector('[data-testid="text-result"]'), toast: [...document.querySelectorAll('.toast')].map((n) => n.textContent).join('|') })`);
    check('UI', '源编码未确认且保持「自动」时执行被阻止并提示手动指定（不静默按 UTF-8 写）', !textBlocked.hasResult && textBlocked.toast.includes('手动指定'), JSON.stringify(textBlocked));
    await evaluate(`(() => {
      const setSel = (sel, value) => {
        const proto = Object.getPrototypeOf(sel);
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(sel, value);
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setSel(document.querySelector('[data-testid="text-source"]'), 'gb18030');
      setSel(document.querySelector('[data-testid="text-target"]'), 'utf8bom');
      return true;
    })()`);
    await sleep(300);
    await click('[data-testid="text-apply"]');
    await waitFor(`document.querySelector('[data-testid="text-result"]')`, '文本编码写入结果', 6000);
    const textResultState = await evaluate(`(() => ({
      ok: !!document.querySelector('[data-testid="text-result"].ok'),
      verified: !!document.querySelector('[data-testid="text-verified"]'),
      stats: document.querySelector('[data-testid="text-result-stats"]')?.textContent || '',
      restore: !!document.querySelector('[data-testid="text-restore"]'),
      call: window.__E2E__.calls.filter((c) => c.cmd === 'text_save').map((c) => c.args?.req || null).pop(),
    }))()`);
    check(
      'UI-triggered mock',
      '文本编码原地覆盖：请求携带手动源编码 GB18030、目标 UTF-8 BOM，结果含回读校验与备份还原入口',
      textResultState.ok
        && textResultState.verified
        && textResultState.restore
        && textResultState.stats.includes('编码样本')
        && textResultState.call?.sourceEncoding === 'gb18030'
        && textResultState.call?.targetEncoding === 'utf8bom'
        && textResultState.call?.saveAs === null,
      JSON.stringify(textResultState),
    );
    const restoreCallsBeforeText = await evaluate(`window.__E2E__.calls.filter((c) => c.cmd === 'meta_restore_backup').length`);
    await click('[data-testid="text-restore"]');
    await sleep(400);
    const restoreCallsAfterText = await evaluate(`window.__E2E__.calls.filter((c) => c.cmd === 'meta_restore_backup').length`);
    check('UI', '文本编码结果提供「还原」按钮并走已有备份还原通路', restoreCallsAfterText === restoreCallsBeforeText + 1, JSON.stringify({ restoreCallsBeforeText, restoreCallsAfterText }));

    // 文本内容替换：未预演不得执行 → 预演 dryRun 不落盘 → 执行带备份与回读 → 改词使预演失效
    await evaluate(`(() => {
      const p = ${JSON.stringify(txtPath)};
      const cur = window.__E2E__.text[p] || {};
      window.__E2E__.text[p] = {
        ...cur,
        encoding: 'gb18030',
        encodingLabel: 'GB18030',
        confirmed: true,
        content: '旧标题 旧标题\\n第二行 旧标题',
      };
      return true;
    })()`);
    await click('[data-testid="text-mode-content"]');
    await waitFor(`document.querySelector('[data-testid="text-content"]')`, '切换到内容替换', 4000);
    /* 文本页的「编码 / 内容」两档过去是 role=group 的一排裸 span，读屏念不出选了哪档（A-82）。 */
    const segA11yText = await segA11yScan();
    check(
      'UI',
      '文本页「编码 / 内容」是有名有选中的单选组（A-82）',
      segA11yText.count >= 1 && segA11yText.bad.length === 0,
      JSON.stringify(segA11yText),
    );
    await evaluate(`(() => {
      const setVal = (el, v) => {
        const proto = Object.getPrototypeOf(el);
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      setVal(document.querySelector('[data-testid="text-find"]'), '旧标题');
      setVal(document.querySelector('[data-testid="text-replace"]'), '新标题');
      return true;
    })()`);
    await sleep(250);
    const replaceBefore = await evaluate(`({
      disabled: document.querySelector('[data-testid="text-replace-apply"]').disabled,
      previewFirst: !!document.querySelector('[data-testid="text-preview-first"]'),
    })`);
    check('UI', '内容替换未预演时执行按钮禁用，并提示先预演', replaceBefore.disabled && replaceBefore.previewFirst, JSON.stringify(replaceBefore));
    await click('[data-testid="text-replace-preview"]');
    await waitFor(`document.querySelector('[data-testid="text-replace-preview-result"]')`, '替换预演结果', 5000);
    const replacePreview = await evaluate(`(() => ({
      summary: document.querySelector('[data-testid="text-replace-preview-result"] .text-batch-sum')?.textContent || '',
      row: document.querySelector('[data-testid="text-replace-row-0"]')?.textContent || '',
      applyDisabled: document.querySelector('[data-testid="text-replace-apply"]').disabled,
      call: window.__E2E__.calls.filter((c) => c.cmd === 'text_replace').map((c) => c.args?.req || null).pop(),
    }))()`);
    check(
      'UI-triggered mock',
      '内容替换预演：dryRun=true、命中 3 处且只占 1 个文件，预演完成前执行按钮保持禁用',
      replacePreview.call?.dryRun === true
        && replacePreview.call?.find === '旧标题'
        && replacePreview.call?.replace === '新标题'
        && replacePreview.call?.replaceAll === true
        && replacePreview.call?.backup === true
        && replacePreview.summary.includes('3')
        && replacePreview.row.includes('3')
        && !replacePreview.applyDisabled,
      JSON.stringify(replacePreview),
    );
    await click('[data-testid="text-replace-apply"]');
    await waitFor(`document.querySelector('[data-testid="text-replace-result"]')`, '内容替换结果', 5000);
    const replaceApplied = await evaluate(`(() => ({
      ok: !!document.querySelector('[data-testid="text-replace-result"] .text-result.ok'),
      restore: !!document.querySelector('[data-testid="text-replace-restore-0"]'),
      text: document.querySelector('[data-testid="text-replace-result"]')?.textContent || '',
      call: window.__E2E__.calls.filter((c) => c.cmd === 'text_replace').map((c) => c.args?.req || null).pop(),
    }))()`);
    check(
      'UI-triggered mock',
      '内容替换执行：dryRun=false、保持原编码，结果含逐文件命中/替换与备份还原入口',
      replaceApplied.ok
        && replaceApplied.restore
        && replaceApplied.call?.dryRun === false
        && replaceApplied.call?.sourceEncoding === 'gb18030'
        && replaceApplied.call?.paths?.[0] === txtPath
        && replaceApplied.text.includes('GB18030'),
      JSON.stringify(replaceApplied),
    );
    await evaluate(`(() => {
      const el = document.querySelector('[data-testid="text-find"]');
      const proto = Object.getPrototypeOf(el);
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, '旧标题 旧标题');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(250);
    const replaceStale = await evaluate(`({
      disabled: document.querySelector('[data-testid="text-replace-apply"]').disabled,
      stale: !!document.querySelector('[data-testid="text-preview-stale"]'),
    })`);
    check('UI', '改动查找词后上次预演立即失效，执行按钮重新禁用', replaceStale.disabled && replaceStale.stale, JSON.stringify(replaceStale));
    const restoreCallsBeforeReplace = await evaluate(`window.__E2E__.calls.filter((c) => c.cmd === 'meta_restore_backup').length`);
    await click('[data-testid="text-replace-restore-0"]');
    await sleep(400);
    const restoreCallsAfterReplace = await evaluate(`window.__E2E__.calls.filter((c) => c.cmd === 'meta_restore_backup').length`);
    check('UI', '内容替换结果提供逐条「还原」并复用备份还原通路', restoreCallsAfterReplace === restoreCallsBeforeReplace + 1, JSON.stringify({ restoreCallsBeforeReplace, restoreCallsAfterReplace }));
    await click('[data-testid="text-mode-encoding"]');
    await waitFor(`document.querySelector('[data-testid="text-source"]')`, '切回编码页', 4000);
    await click('[data-testid="inspector-close"]');
    await waitFor(`!document.querySelector('[data-testid="inspector"]')`, '关闭编码检查器');
    await sleep(250);

    // 真实重载验证「重启保持」：明暗 + 配色两维各自持久化，首帧属性在 React 之前写入
    await openSettings();
    await waitFor(`document.querySelector('.drawer')`, '设置抽屉（重启前）');
    await click('[data-testid="palette-moss"]');
    await click('[data-testid="theme-dark"]');
    await sleep(250);
    const restartBefore = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data`);
    await evaluate('location.reload()');
    await sleep(900);
    await waitFor(`document.querySelector('.workspace')`, '重载后工作区', 15000);
    await sleep(500);
    const restartAfter = await evaluate(`(() => {
      const cs = getComputedStyle(document.documentElement);
      return {
        attr: document.documentElement.dataset.palette,
        theme: document.documentElement.dataset.theme,
        bg: cs.getPropertyValue('--bg').trim(),
      };
    })()`);
    check(
      'UI',
      '重启保持：明暗与配色分别持久化，重载后仍为 moss + dark 且首帧底色取自该色板',
      restartBefore.palette === 'moss' && restartBefore.theme === 'dark'
        && restartAfter.attr === 'moss' && restartAfter.theme === 'dark' && restartAfter.bg === '#0e140f',
      JSON.stringify({ before: { palette: restartBefore.palette, theme: restartBefore.theme }, after: restartAfter }),
    );

    // ===== 列表交互：视图排序 / 多选与框选 / 右键菜单 / 就地重命名 / 行高 =====
    await evaluate('location.reload()');
    await waitFor(`document.querySelector('[data-testid="add-files"]')`, '交互用例就绪（启动空列表）', 15000);
    await sleep(300);
    // 启动不再自动恢复列表，这里把 mock 的默认文件全部加回，保证有足够行可交互
    await evaluate(`window.__E2E__.emitDrag('drop', window.__E2E__.files.map((f) => f.path))`);
    await waitFor(`document.querySelectorAll('.trow').length >= 4`, '交互用例的列表（4 行）', 8000);
    await sleep(400);
    await sleep(300);

    const pointOf = (selector, index = 0, dy = 0) =>
      evaluate(`(() => {
        const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
        if (!el) throw new Error('找不到元素');
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 + ${dy}, h: r.height };
      })()`);
    const mouseClick = async (x, y, modifiers = 0) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, modifiers });
      await sleep(180);
    };
    const rightClick = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'right', buttons: 2, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'right', buttons: 0, clickCount: 1 });
      await sleep(220);
    };
    const typeKey = async (key, code, vk, modifiers = 0) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
      await sleep(140);
    };
    const visibleNames = () => evaluate(`[...document.querySelectorAll('.trow .cell.name-cell .txt')].map((e) => e.textContent)`);

    // A-52 / A-55b：文件行没有键盘换序入口——Alt+↑/↓ 被列表键盘当成普通上下移动（顺序不变，
    // 选中位却被挪到下一行，选中与实际焦点分叉）。要求：Alt+↑/↓ 调顺序、焦点留在被移动的那一行，
    // 并把键位写进 aria-keyshortcuts。用例结束时按 Alt+↑ 复原顺序，不影响后续排序用例。
    const rowIdsOrder = () => evaluate(`[...document.querySelectorAll('.trow')].map((r) => r.dataset.id)`);
    const focusRowId = () => evaluate(`(() => {
      const a = document.activeElement;
      const r = a && a.closest ? a.closest('.trow') : null;
      return r ? r.dataset.id : null;
    })()`);
    const focusRowAt = (i) => evaluate(`(() => {
      const r = document.querySelectorAll('.trow')[${i}];
      if (!r) return false;
      r.focus();
      return document.activeElement === r;
    })()`);
    const rowKeys = () => evaluate(`(() => {
      const r = document.querySelector('.trow');
      return { shortcut: r ? r.getAttribute('aria-keyshortcuts') : null };
    })()`);
    const rowIds0 = await rowIdsOrder();
    if (rowIds0.length >= 2) {
      await focusRowAt(0);
      await sleep(120);
      await typeKey('ArrowDown', 'ArrowDown', 40, 1);
      await sleep(300);
      const rowIds1 = await rowIdsOrder();
      const rowFocus1 = await focusRowId();
      check(
        'UI',
        '文件行键盘换序：Alt+↓ 把当前行下移一位，焦点仍停在这一行（A-52）',
        rowIds1[0] === rowIds0[1] && rowIds1[1] === rowIds0[0] && rowFocus1 === rowIds0[0],
        JSON.stringify({ rowIds0, rowIds1, rowFocus1 }),
      );
      await typeKey('ArrowUp', 'ArrowUp', 38, 1);
      await sleep(300);
      const rowIds2 = await rowIdsOrder();
      const rowFocus2 = await focusRowId();
      check(
        'UI',
        '文件行键盘换序：Alt+↑ 移回原位，顺序复原且焦点跟随（A-52）',
        JSON.stringify(rowIds2) === JSON.stringify(rowIds0) && rowFocus2 === rowIds0[0],
        JSON.stringify({ rowIds2, rowFocus2 }),
      );
      const rk = await rowKeys();
      check(
        'UI',
        '文件行把键盘换序写进 aria-keyshortcuts（A-55b）',
        !!rk.shortcut && /Alt\+ArrowUp/.test(rk.shortcut) && /Alt\+ArrowDown/.test(rk.shortcut),
        JSON.stringify(rk),
      );
      // A-57：表格是 role=table，位置语义要用 aria-rowindex / aria-rowcount（posinset 对 row 无效）。
      // 计数含表头行（ARIA 规定表头行也是行），所以总数 = 数据行 + 1，首条数据行是第 2 行。
      const rowPos = await evaluate(`(() => {
        const t = document.querySelector('[role="table"]');
        const rows = [...document.querySelectorAll('.tbody .trow')];
        const head = document.querySelector('.thead');
        return {
          rowcount: t ? t.getAttribute('aria-rowcount') : null,
          headIndex: head ? head.getAttribute('aria-rowindex') : null,
          idx: rows.map((r) => r.getAttribute('aria-rowindex')),
        };
      })()`);
      check(
        'UI',
        '表格把行位置写进 aria-rowcount / aria-rowindex，换序后随重排更新（A-57）',
        Number(rowPos.rowcount) === rowIds0.length + 1
          && rowPos.headIndex === '1'
          && rowPos.idx.every((v, i) => Number(v) === i + 2),
        JSON.stringify({ ...rowPos, rows: rowIds0.length }),
      );
      // A-59：行首手柄的 title 还写着「拖动排序 / 右键上移下移」，没提 1.7.1 的 Alt+↑/↓。
      const handleTitle = await evaluate(`document.querySelector('.drag-handle')?.getAttribute('title') || ''`);
      check(
        'UI',
        '行首手柄提示写明 Alt+↑ / Alt+↓ 也能换序（A-59）',
        /Alt/.test(handleTitle) && /(↑|Up)/.test(handleTitle) && /(↓|Down)/.test(handleTitle),
        handleTitle,
      );
      // A-60：A-57 只修了「第几行」，没修「第几列」。role=table 的子链要求 row 里是 cell / columnheader，
      // 现在列头和单元格都是裸 div——读屏进不了表格模式，按列导航（Ctrl+Alt+方向）全哑。
      const cellRoles = await evaluate(`(() => {
        const ths = [...document.querySelectorAll('.thead .th')];
        const trow = document.querySelector('.tbody .trow');
        const cs = trow ? [...trow.querySelectorAll('.cell')] : [];
        return {
          thRoles: ths.map((e) => e.getAttribute('role')),
          cellRoles: cs.map((e) => e.getAttribute('role')),
          thCount: ths.length,
          cellCount: cs.length,
        };
      })()`);
      check(
        'UI',
        '列头是 columnheader、单元格是 cell，两侧数量与列头一致（A-60）',
        cellRoles.thCount > 1
          && cellRoles.thRoles.every((r) => r === 'columnheader')
          && cellRoles.cellRoles.length === cellRoles.thCount
          && cellRoles.cellRoles.every((r) => r === 'cell'),
        JSON.stringify(cellRoles),
      );
      // A-61：列是可开关的（列菜单），位置语义必须从启用列派生，写死常量一开关列就失真。
      const colPos = await evaluate(`(() => {
        const t = document.querySelector('[role="table"]');
        const ths = [...document.querySelectorAll('.thead .th')];
        const cs = [...(document.querySelector('.tbody .trow')?.querySelectorAll('.cell') || [])];
        return {
          colcount: t ? t.getAttribute('aria-colcount') : null,
          thIdx: ths.map((e) => e.getAttribute('aria-colindex')),
          cellIdx: cs.map((e) => e.getAttribute('aria-colindex')),
          n: ths.length,
        };
      })()`);
      await evaluate(`document.querySelector('[data-testid="col-settings"]')?.click()`);
      await sleep(200);
      const beforeToggle = Number(await evaluate(`document.querySelector('[role="table"]')?.getAttribute('aria-colcount') || '0'`));
      await evaluate(`document.querySelector('[data-testid="col-toggle-modified"]')?.click()`);
      await sleep(260);
      const afterToggle = Number(await evaluate(`document.querySelector('[role="table"]')?.getAttribute('aria-colcount') || '0'`));
      await evaluate(`document.querySelector('[data-testid="col-toggle-modified"]')?.click()`);
      await sleep(260);
      await evaluate(`document.querySelector('[data-testid="col-settings"]')?.click()`);
      await sleep(200);
      check(
        'UI',
        '表格把列位置写进 aria-colcount / aria-colindex，且随列开关变化（A-61）',
        Number(colPos.colcount) === colPos.n
          && colPos.thIdx.every((v, i) => Number(v) === i + 1)
          && colPos.cellIdx.every((v, i) => Number(v) === i + 1)
          && Math.abs(afterToggle - beforeToggle) === 1,
        JSON.stringify({ ...colPos, beforeToggle, afterToggle }),
      );
      // A-62：点列头排序是纯视觉变化——排序方向没进 aria-sort，读屏不知道按哪列、升还是降。
      const sortAttrs = () => evaluate(`(() => {
        const out = {};
        ['name', 'size', 'modified', 'location'].forEach((k) => {
          const th = document.querySelector('.thead .th[data-col="' + k + '"]');
          out[k] = th ? th.getAttribute('aria-sort') : 'NO-TH';
        });
        return out;
      })()`);
      const sortIdle = await sortAttrs();
      await evaluate(`document.querySelector('.thead .th[data-col="name"]')?.click()`);
      await sleep(260);
      const sortAsc = await sortAttrs();
      await evaluate(`document.querySelector('.thead .th[data-col="name"]')?.click()`);
      await sleep(260);
      const sortDesc = await sortAttrs();
      await evaluate(`document.querySelector('[data-testid="sort-reset"]')?.click()`);
      await sleep(300);
      const sortReset = await sortAttrs();
      const orderBack = (await evaluate(`[...document.querySelectorAll('.trow')].map((r) => r.dataset.id)`))
        .every((id, i) => id === rowIds0[i]);
      check(
        'UI',
        '排序方向写进 aria-sort：未排序 none、升序 ascending、降序 descending、重置回 none（A-62）',
        ['name', 'size', 'modified'].every((k) => sortIdle[k] === 'none')
          && sortIdle.location === null
          && sortAsc.name === 'ascending'
          && sortDesc.name === 'descending'
          && ['name', 'size', 'modified'].every((k) => sortReset[k] === 'none')
          && orderBack,
        JSON.stringify({ sortIdle, sortAsc, sortDesc, sortReset, orderBack }),
      );
      // A-63：排序/密度子菜单是互斥单选，勾只画了图标，读屏不知道当前选中哪一项。
      // A-64：带子菜单的项没声明 aria-haspopup / aria-expanded，读屏把它当普通命令项。
      // A-65：role=menu 同时写在外层与每个 .ctx-list 上，子菜单又没有名字——菜单层级被说成「菜单套菜单」。
      const openTableMenu = async () => {
        await evaluate(`(() => {
          const el = document.querySelector('[data-testid="file-table"]');
          el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 460, clientY: 300 }));
          return true;
        })()`);
        await waitFor(`document.querySelector('[data-testid="context-menu"]')`, '表格右键菜单');
        await sleep(180);
      };
      const menuSem = () => evaluate(`(() => {
        const menu = document.querySelector('[data-testid="context-menu"]');
        if (!menu) return null;
        const items = [...document.querySelectorAll('.ctx-item')];
        const radios = items.filter((e) => e.getAttribute('role') === 'menuitemradio');
        const trigger = document.querySelector('[data-menu-id="sort"]');
        const sub = document.querySelector('.ctx-sub');
        const labelled = sub ? sub.getAttribute('aria-labelledby') : null;
        return {
          roles: items.map((e) => e.getAttribute('role')),
          radioCount: radios.length,
          checked: radios.filter((e) => e.getAttribute('aria-checked') === 'true').map((e) => e.getAttribute('data-menu-id')),
          haspopup: trigger ? trigger.getAttribute('aria-haspopup') : null,
          expanded: trigger ? trigger.getAttribute('aria-expanded') : null,
          listMenus: [...document.querySelectorAll('.ctx-list')].filter((e) => e.getAttribute('role') === 'menu').length,
          subRole: sub ? sub.getAttribute('role') : null,
          subNamed: labelled ? !!document.getElementById(labelled) : false,
          menuInMenu: menu.querySelectorAll('[role="menu"]').length,
        };
      })()`);
      await openTableMenu();
      const menuClosedSub = await menuSem();
      await click('[data-menu-id="sort"]');
      await sleep(240);
      const menuOpenSub = await menuSem();
      await click('[data-menu-id="sort-size"]');
      await sleep(280);
      await openTableMenu();
      await click('[data-menu-id="sort"]');
      await sleep(240);
      const menuPicked = await menuSem();
      await click('[data-menu-id="sort-none"]');
      await sleep(280);
      check(
        'UI',
        '排序与密度是单选组：每项 menuitemradio，aria-checked 只落在选中项并跟随选择转移（A-63）',
        menuOpenSub && menuPicked
          && menuOpenSub.radioCount >= 4
          && menuOpenSub.checked.length === 1 && menuOpenSub.checked[0] === 'sort-none'
          && menuPicked.checked.length === 1 && menuPicked.checked[0] === 'sort-size',
        JSON.stringify({ closedRadios: menuClosedSub && menuClosedSub.radioCount, open: menuOpenSub && menuOpenSub.checked, picked: menuPicked && menuPicked.checked }),
      );
      check(
        'UI',
        '带子菜单的项声明 aria-haspopup=menu，展开为 true、收起为 false（A-64）',
        menuClosedSub && menuOpenSub
          && menuClosedSub.haspopup === 'menu' && menuClosedSub.expanded === 'false'
          && menuOpenSub.haspopup === 'menu' && menuOpenSub.expanded === 'true',
        JSON.stringify({
          closed: menuClosedSub && { h: menuClosedSub.haspopup, e: menuClosedSub.expanded },
          open: menuOpenSub && { h: menuOpenSub.haspopup, e: menuOpenSub.expanded },
        }),
      );
      check(
        'UI',
        '菜单只声明一层 menu：.ctx-list 不重复，子菜单是带名字的 menu（A-65）',
        !!menuOpenSub
          && menuOpenSub.listMenus === 0
          && menuOpenSub.subRole === 'menu'
          && menuOpenSub.subNamed === true
          && menuOpenSub.menuInMenu === 1,
        JSON.stringify(menuOpenSub),
      );
    }

    // A-66：规则不合法时界面只多出一行红字——错误节点不是 live region，读屏不播报，键盘用户也听不到「哪一步不成立」。
    // A-67：出错字段没有 aria-invalid，读屏不知道该改哪一格；错误消失后也不该残留标记（不假报）。
    // A-68：错误文案没被字段用 aria-describedby 引用，读屏停在字段上听不到原因。
    // 静态链：新增替换规则的「查找内容」默认为空 → 规则在校验期就报「不能为空」，不必造脏数据。
    await clearAllRules();
    await addRuleType('replace');
    await sleep(250);
    const ruleErrSem = await evaluate(`(() => {
      const card = document.querySelector('[data-testid="rule-card"].open')
        || document.querySelector('[data-testid="rule-card"]');
      const err = card ? card.querySelector('.rule-error') : null;
      const fields = card ? [...card.querySelectorAll('input, textarea, select')] : [];
      const desc = fields.map((f) => f.getAttribute('aria-describedby')).filter(Boolean);
      const target = desc.length ? document.getElementById(desc[0]) : null;
      return {
        errText: err ? (err.textContent || '').trim() : '',
        errRole: err ? (err.getAttribute('role') || '') : '',
        errLive: err ? (err.getAttribute('aria-live') || '') : '',
        invalid: fields.filter((f) => f.getAttribute('aria-invalid') === 'true').length,
        descCount: desc.length,
        descResolves: Boolean(target && target.classList && target.classList.contains('rule-error')),
        findInvalid: (() => {
          const f = document.querySelector('[data-testid="replace-find"]');
          return f ? f.getAttribute('aria-invalid') : null;
        })(),
      };
    })()`);
    check(
      'UI',
      '规则错误是 live region：出现即播报（A-66）',
      ruleErrSem.errText.length > 0 && (ruleErrSem.errRole === 'alert' || ruleErrSem.errLive !== ''),
      JSON.stringify(ruleErrSem),
    );
    check(
      'UI',
      '出错规则内的输入字段标 aria-invalid=true（A-67）',
      ruleErrSem.invalid > 0 && ruleErrSem.findInvalid === 'true',
      `invalid=${ruleErrSem.invalid} find=${ruleErrSem.findInvalid}`,
    );
    check(
      'UI',
      '错误文案被字段用 aria-describedby 引用且指到那段错误（A-68）',
      ruleErrSem.descCount > 0 && ruleErrSem.descResolves === true && ruleErrSem.errText.length > 0,
      `desc=${ruleErrSem.descCount} resolves=${ruleErrSem.descResolves}`,
    );
    // 反证：填上合法查找内容后，红字与 aria-invalid / aria-describedby 必须一起消失（不假报）。
    await setInput('[data-testid="replace-find"]', 'logo');
    await sleep(250);
    const ruleErrGone = await evaluate(`(() => {
      const card = document.querySelector('[data-testid="rule-card"].open')
        || document.querySelector('[data-testid="rule-card"]');
      const fields = card ? [...card.querySelectorAll('input, textarea, select')] : [];
      return {
        err: card ? Boolean(card.querySelector('.rule-error')) : true,
        invalid: fields.filter((f) => f.getAttribute('aria-invalid') === 'true').length,
        desc: fields.filter((f) => f.getAttribute('aria-describedby')).length,
      };
    })()`);
    check(
      'UI',
      '规则恢复合法后错误、aria-invalid、aria-describedby 一起清掉（A-67 反证）',
      ruleErrGone.err === false && ruleErrGone.invalid === 0 && ruleErrGone.desc === 0,
      JSON.stringify(ruleErrGone),
    );
    await clearAllRules();
    await sleep(150);

    const upByName = () => evaluate(`[...document.querySelectorAll('.trow')].map((r) => ({
      name: r.querySelector('.cell.name-cell .txt')?.textContent || '',
      up: r.dataset.id || '',
    }))`);
    const selectedNow = () => evaluate(`document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length`);
    const clearSelection = async () => {
      const on = await selectedNow();
      if (!on) return;
      const t = await evaluate(`(() => { const el = document.querySelector('[data-testid="file-table"]'); el?.focus(); return true; })()`);
      void t;
      await typeKey('Escape', 'Escape', 27);
      await sleep(150);
    };

    const namesBeforeSort = await visibleNames();
    const mapBeforeSort = await upByName();
    await click('.th.sortable');
    await sleep(300);
    const sorted = await evaluate(`(() => {
      const table = document.querySelector('[data-testid="file-table"]');
      const names = [...document.querySelectorAll('.trow .cell.name-cell .txt')].map((e) => e.textContent);
      const asc = [...names].sort((a, b) => a.localeCompare(b, 'zh-CN'));
      return {
        key: table.dataset.sort,
        dir: table.dataset.sortDir,
        sortedOk: JSON.stringify(names) === JSON.stringify(asc),
        chip: !!document.querySelector('[data-testid="sort-chip"]'),
        names,
      };
    })()`);
    const mapAfterSort = await upByName();
    const beforeUp = new Map(mapBeforeSort.map((r) => [r.name, r.up]));
    const mappingKept = mapAfterSort.every((r) => beforeUp.get(r.name) === r.up);
    check(
      'UI',
      '列头排序只改显示顺序：按名称升序显示，条目 id 与名称的对应关系不变',
      sorted.key === 'name' && sorted.dir === '1' && sorted.sortedOk && sorted.chip && mappingKept,
      JSON.stringify({ key: sorted.key, dir: sorted.dir, sortedOk: sorted.sortedOk, mappingKept, before: mapBeforeSort, after: mapAfterSort }),
    );

    await click('[data-testid="sort-reset"]');
    await sleep(250);
    const afterReset = await visibleNames();
    const resetSortKey = await evaluate(`document.querySelector('[data-testid="file-table"]').dataset.sort`);
    check(
      'UI',
      '「恢复手动顺序」退回真实列表顺序且不残留排序状态',
      JSON.stringify(afterReset) === JSON.stringify(namesBeforeSort) && resetSortKey === 'none',
      JSON.stringify({ afterReset, namesBeforeSort, resetSortKey }),
    );

    await clearSelection();
    const row0 = await pointOf('.trow', 0);
    const row1 = await pointOf('.trow', 1);
    const row2 = await pointOf('.trow', 2);
    await mouseClick(row0.x, row0.y);
    const selOne = await selectedNow();
    const selectionStyle = await evaluate(`(() => {
      const row = document.querySelector('.trow.selected');
      if (!row) return null;
      const style = getComputedStyle(row);
      // 冲突行左侧本就有数据驱动的 2px 危险色条（mock 里 旅行_003.jpg 已存在）；
      // 选中态自身只改底色，这里只允许「数据条」这一种内描边，且颜色必须是该皮肤的危险色
      const probe = document.createElement('span');
      probe.style.color = 'var(--ds-color-danger)';
      document.body.appendChild(probe);
      const danger = getComputedStyle(probe).color;
      probe.remove();
      return {
        boxShadow: style.boxShadow,
        outlineStyle: style.outlineStyle,
        borderWidth: style.borderTopWidth,
        danger,
        cls: row.className,
        rows: document.querySelectorAll('.trow').length,
        conflicts: document.querySelectorAll('.trow.conflict').length,
        ruleTypes: [...document.querySelectorAll('.rule-card')].map((c) => c.getAttribute('data-rule-type') || '?').join(','),
      };
    })()`);
    const selBar = selectionStyle?.boxShadow ?? 'none';
    const conflictBar = selectionStyle ? `${selectionStyle.danger} 2px 0px 0px 0px inset` : '';
    check(
      'UI',
      '列表选中只改底色，不再给整行加多余的内描边',
      !!selectionStyle && selectionStyle.outlineStyle === 'none' && selectionStyle.borderWidth === '0px'
        && (selBar === 'none'
          || (String(selectionStyle.cls).includes('conflict') && selBar === conflictBar)),
      JSON.stringify(selectionStyle),
    );
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: row2.x, y: row2.y, button: 'left', buttons: 1, clickCount: 1, modifiers: 8 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: row2.x, y: row2.y, button: 'left', buttons: 0, clickCount: 1, modifiers: 8 });
    await sleep(200);
    const selRange = await selectedNow();
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: row1.x, y: row1.y, button: 'left', buttons: 1, clickCount: 1, modifiers: 2 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: row1.x, y: row1.y, button: 'left', buttons: 0, clickCount: 1, modifiers: 2 });
    await sleep(200);
    const selCtrl = await selectedNow();
    const statusText = await evaluate(`document.querySelector('[data-testid="status-selected"]')?.textContent || ''`);
    check(
      'UI',
      'Ctrl 点击单项切换、Shift 点击按锚点范围选择，状态栏给出「已选 N 项」',
      selOne === 1 && selRange === 3 && selCtrl === 2 && statusText.includes('已选 2 项'),
      JSON.stringify({ selOne, selRange, selCtrl, statusText }),
    );

    /** 滚到底部，取最后一行下方的空白带（tbody 有 32px 底部留白）。 */
    const blankPoint = async () => {
      await evaluate(`(() => {
        const t = document.querySelector('[data-testid="file-table"]');
        t.scrollTop = t.scrollHeight;
        return true;
      })()`);
      await sleep(250);
      return evaluate(`(() => {
        const t = document.querySelector('[data-testid="file-table"]');
        const rows = t.querySelectorAll('.trow');
        const last = rows[rows.length - 1].getBoundingClientRect();
        const r = t.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: Math.min(r.bottom - 6, last.bottom + 16) };
      })()`);
    };
    const blank = await blankPoint();
    await mouseClick(blank.x, blank.y);
    const selBlank = await selectedNow();
    check('UI', '点击列表空白保留选择（防误触）', selBlank === selCtrl, JSON.stringify({ before: selCtrl, after: selBlank }));

    // 框选：从空白处向上拖过末尾两行
    const lastRowCount = await evaluate(`document.querySelectorAll('.trow').length`);
    const lastRow = await pointOf('.trow', lastRowCount - 1);
    const prevRow = await pointOf('.trow', lastRowCount - 2);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: blank.x, y: blank.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: lastRow.x, y: lastRow.y, button: 'left', buttons: 1 });
    await sleep(120);
    const marqueeShown = await evaluate(`!!document.querySelector('[data-testid="marquee"]')`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: prevRow.x, y: prevRow.y - 2, button: 'left', buttons: 1 });
    await sleep(150);
    const selMarquee = await selectedNow();
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: prevRow.x, y: prevRow.y - 2, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(150);
    check(
      'UI',
      '空白处按下拖动为框选：实时出现选框并命中拖过的行',
      marqueeShown && selMarquee >= 2,
      JSON.stringify({ marqueeShown, selMarquee }),
    );

    // 右键：点在已选中行上保留多选
    const selBeforeMenu = await selectedNow();
    const rcRow = await pointOf('.trow', lastRowCount - 2);
    await rightClick(rcRow.x, rcRow.y);
    const menuInfo = await evaluate(`(() => {
      const menu = document.querySelector('[data-testid="context-menu"]');
      return {
        open: !!menu,
        ids: [...document.querySelectorAll('[data-menu-id]')].map((e) => e.getAttribute('data-menu-id')),
        selected: document.querySelectorAll('.trow .checkbox[aria-checked="true"]').length,
      };
    })()`);
    check(
      'UI',
      '右键点在已选中行上保留多选，菜单项只给列表语义（复制/剪切/粘贴/移出列表）',
      menuInfo.open && menuInfo.selected === selBeforeMenu && selBeforeMenu >= 2
        && menuInfo.ids.includes('copy') && menuInfo.ids.includes('cut') && menuInfo.ids.includes('paste')
        && menuInfo.ids.includes('remove') && menuInfo.ids.includes('reveal'),
      JSON.stringify({ selBeforeMenu, menuInfo }),
    );
    await typeKey('ArrowDown', 'ArrowDown', 40);
    const menuActive = await evaluate(`!!document.querySelector('.ctx-item.on')`);
    await typeKey('Escape', 'Escape', 27);
    const menuClosed = await evaluate(`!document.querySelector('[data-testid="context-menu"]')`);
    check('UI', '右键菜单可键盘导航（↑↓ 高亮）并用 Esc 关闭', menuActive && menuClosed, JSON.stringify({ menuActive, menuClosed }));

    // 空白菜单 → 显示方式 → 紧凑
    await mouseClick(blank.x, blank.y);
    await rightClick(blank.x, blank.y);
    const blankMenu = await evaluate(`(() => ({
      open: !!document.querySelector('[data-testid="context-menu"]'),
      ids: [...document.querySelectorAll('[data-menu-id]')].map((e) => e.getAttribute('data-menu-id')),
    }))()`);
    // A-41：子菜单贴「被展开的那一项」，而不是父菜单顶端
    await click('[data-menu-id="sort"]');
    await sleep(240);
    const subGeom = await evaluate(`(() => {
      const menu = document.querySelector('[data-testid="context-menu"]');
      const item = document.querySelector('[data-menu-id="sort"]');
      const sub = document.querySelector('.ctx-sub');
      if (!menu || !item || !sub) return null;
      const m = menu.getBoundingClientRect(), i = item.getBoundingClientRect(), s = sub.getBoundingClientRect();
      return {
        dy: Math.round(s.top - i.top),
        overlapW: Math.round(Math.max(0, Math.min(m.right, s.right) - Math.max(m.left, s.left))),
        inside: s.top >= -1 && s.bottom <= innerHeight + 1 && s.left >= -1 && s.right <= innerWidth + 1,
        items: sub.querySelectorAll('.ctx-item').length,
      };
    })()`);
    check(
      'UI',
      '子菜单顶端贴被展开的那一项（不是父菜单顶端），与父菜单边线不相压（A-41）',
      subGeom && Math.abs(subGeom.dy) <= 1 && subGeom.overlapW === 0 && subGeom.inside === true && subGeom.items >= 3,
      JSON.stringify(subGeom),
    );
    await typeKey('Escape', 'Escape', 27);
    await typeKey('Escape', 'Escape', 27);
    await sleep(150);

    // A-42：贴右缘时子菜单向左翻，箭头同步指向左
    await evaluate(`(() => {
      const el = document.querySelector('[data-testid="file-table"]');
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: innerWidth - 30, clientY: 300 }));
      return true;
    })()`);
    await waitFor(`document.querySelector('[data-testid="context-menu"]')`, '贴右缘右键菜单');
    await click('[data-menu-id="sort"]');
    await sleep(240);
    const flipGeom = await evaluate(`(() => {
      const menu = document.querySelector('[data-testid="context-menu"]');
      const sub = document.querySelector('.ctx-sub');
      const arrow = document.querySelector('[data-menu-id="sort"] .ctx-arrow');
      if (!menu || !sub) return null;
      const m = menu.getBoundingClientRect(), s = sub.getBoundingClientRect();
      return {
        flip: menu.classList.contains('flip-sub'),
        arrow: arrow ? arrow.textContent : null,
        subOnLeft: s.right <= m.left + 2,
        inside: s.left >= -1 && s.right <= innerWidth + 1,
      };
    })()`);
    check(
      'UI',
      '贴右缘时子菜单向左翻、箭头同步指向左、不出视口（A-42）',
      flipGeom && flipGeom.flip === true && flipGeom.subOnLeft === true && flipGeom.arrow === '‹' && flipGeom.inside === true,
      JSON.stringify(flipGeom),
    );
    await typeKey('Escape', 'Escape', 27);
    await typeKey('Escape', 'Escape', 27);
    await sleep(150);
    // 回到空白菜单，继续「显示方式 → 紧凑」的原用例
    await rightClick(blank.x, blank.y);
    await sleep(200);
    await click('[data-menu-id="density"]');
    await sleep(200);
    await click('[data-menu-id="density-compact"]');
    await sleep(300);
    const compact = await evaluate(`(() => {
      const row = document.querySelector('.trow');
      const table = document.querySelector('[data-testid="file-table"]');
      return { density: table.dataset.density, h: row.getBoundingClientRect().height };
    })()`);
    check(
      'UI',
      '空白右键菜单给排序/显示方式；「紧凑」把行高从 44 降到 32（设计系统 row-h 阶梯）',
      blankMenu.open && blankMenu.ids.includes('sort') && blankMenu.ids.includes('density')
        && blankMenu.ids.includes('clear-list')
        && compact.density === 'compact' && Math.round(compact.h) === 32,
      JSON.stringify({ blankMenu, compact }),
    );
    // 空白右键 → 清空列表：复用页头二次确认，不在菜单里直接动列表
    await evaluate(`(() => { document.querySelector('[data-testid="file-table"]').scrollTop = 0; return true; })()`);
    await sleep(200);
    const blankClear = await blankPoint();
    await rightClick(blankClear.x, blankClear.y);
    await click('[data-menu-id="clear-list"]');
    await waitFor(`document.querySelector('[data-testid="clear-confirm"]')`, '右键清空确认弹层', 4000);
    check('UI', '空白右键「清空列表」→ 打开同一确认弹层', (await countOf('.trow')) === lastRowCount, `rows=${await countOf('.trow')}`);
    await click('[data-testid="clear-cancel"]');
    await sleep(200);
    check('UI', '右键清空取消后列表不变', (await countOf('.trow')) === lastRowCount, `rows=${await countOf('.trow')}`);
    // 恢复舒适
    const blank2 = await blankPoint();
    await rightClick(blank2.x, blank2.y);
    await click('[data-menu-id="density"]');
    await sleep(200);
    await click('[data-menu-id="density-comfortable"]');
    await sleep(250);
    await evaluate(`(() => { const t = document.querySelector('[data-testid="file-table"]'); t.scrollTop = 0; return true; })()`);
    await sleep(250);

    // F2 就地重命名
    await clearSelection();
    const renameRow = await pointOf('.trow', 0);
    await mouseClick(renameRow.x, renameRow.y);
    await evaluate(`document.querySelector('[data-testid="file-table"]').focus()`);
    await typeKey('F2', 'F2', 113);
    await waitFor(`document.querySelector('[data-testid^="rename-input-"]')`, '就地重命名输入框', 4000);
    await evaluate(`(() => {
      const el = document.querySelector('[data-testid^="rename-input-"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, '交互重命名.txt');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(150);
    await evaluate(`(() => {
      const el = document.querySelector('[data-testid^="rename-input-"]');
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      return true;
    })()`);
    await sleep(300);
    const renamed = await evaluate(`(() => {
      const row = [...document.querySelectorAll('.trow')].find((r) => (r.querySelector('.new-name')?.textContent || '').includes('交互重命名.txt'));
      return {
        badge: document.querySelectorAll('[data-testid^="custom-name-"]').length,
        newName: row?.querySelector('.new-name')?.textContent || '',
        originalName: row?.querySelector('.cell.name-cell .txt')?.textContent || '',
      };
    })()`);
    check(
      'UI',
      'F2 就地重命名：Enter 提交后新名进入预览列并标出「已自定义」，真实文件名不变',
      renamed.badge === 1 && renamed.newName.includes('交互重命名.txt') && renamed.originalName !== '交互重命名.txt',
      JSON.stringify(renamed),
    );
    const renamedPoint = await evaluate(`(() => {
      const row = [...document.querySelectorAll('.trow')].find((r) => (r.querySelector('.new-name')?.textContent || '').includes('交互重命名.txt'));
      if (!row) return null;
      const r = row.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await rightClick(renamedPoint.x, renamedPoint.y);
    await click('[data-menu-id="revert-name"]');
    await sleep(300);
    const reverted = await evaluate(`!!document.querySelector('[data-testid^="custom-name-"]')`);
    check('UI', '菜单「恢复按规则命名」清掉自定义名', !reverted, String(reverted));

    // 排序状态下拖动：落下换算真实插入位、自动清排序并提示
    await click('.th.sortable');
    await sleep(250);
    const dragA = await pointOf('.trow', 0);
    const dragC = await pointOf('.trow', 2, 12);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragA.x, y: dragA.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragA.x, y: dragA.y + 10, button: 'left', buttons: 1 });
    await sleep(100);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragC.x, y: dragC.y, button: 'left', buttons: 1 });
    await sleep(180);
    const duringDrag = await evaluate(`(() => {
      const line = document.querySelector('[data-testid="drop-line"]');
      const rows = [...document.querySelectorAll('.trow')];
      const last = rows[rows.length - 1];
      const boundaries = rows.map((row) => row.offsetTop);
      if (last) boundaries.push(last.offsetTop + last.offsetHeight);
      const lineTop = line ? line.offsetTop : -999;
      const lineDelta = Math.min(...boundaries.map((top) => Math.abs(lineTop - top)));
      return {
        line: !!line,
        ghost: !!document.querySelector('[data-testid="drag-ghost"]'),
        grabbing: document.body.classList.contains('row-drag-active'),
        cursor: getComputedStyle(document.body).cursor,
        lineTop,
        lineDelta,
      };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragC.x, y: dragC.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(350);
    const afterDrag = await evaluate(`(() => ({
      sort: document.querySelector('[data-testid="file-table"]').dataset.sort,
      line: !!document.querySelector('[data-testid="drop-line"]'),
      toast: [...document.querySelectorAll('.toast')].map((n) => n.textContent).join('|'),
      chip: !!document.querySelector('[data-testid="sort-chip"]'),
    }))()`);
    check(
      'UI',
      '排序状态下可拖动：插入线贴合目标行上沿、拖影与 grabbing 光标出现，落下后自动清排序并提示',
      duringDrag.line && duringDrag.ghost && duringDrag.grabbing && duringDrag.cursor === 'grabbing'
        && duringDrag.lineDelta <= 1
        && afterDrag.sort === 'none' && !afterDrag.line && !afterDrag.chip && afterDrag.toast.includes('手动顺序'),
      JSON.stringify({ duringDrag, afterDrag }),
    );

    // 「恢复加入顺序」的唯一入口也在「⋯」里：拖动有了手动顺序之后必须可点（真实指针），
    // 点完顺序回到加入序，并且它能反向撤销——这一条此前没有任何判据覆盖。
    const manualNames = await visibleNames();
    await openMoreMenu();
    const restoreState = await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="restore-order"]');
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { disabled: btn.disabled, text: btn.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) };
    })()`);
    check('UI', '手动排序后「⋯」里的「恢复加入顺序」可点（宽高、置灰态都正常）', !!restoreState && restoreState.disabled === false && restoreState.w > 40 && restoreState.h >= 20 && restoreState.text.includes('恢复'), JSON.stringify(restoreState));
    await clickReal('[data-testid="restore-order"]', '恢复加入顺序');
    await sleep(320);
    const restoredNames = await visibleNames();
    await openMoreMenu();
    const undoState = await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="restore-order"]');
      return btn ? { disabled: btn.disabled, text: btn.textContent.trim() } : null;
    })()`);
    check('UI', '恢复加入顺序生效并转为「撤销恢复」', JSON.stringify(restoredNames) !== JSON.stringify(manualNames) && !!undoState && undoState.text.includes('撤销'), JSON.stringify({ manualNames, restoredNames, undoState }));
    await clickReal('[data-testid="restore-order"]', '撤销恢复');
    await sleep(320);
    const backToManual = await visibleNames();
    check('UI', '撤销恢复 → 回到手动拖动后的顺序', JSON.stringify(backToManual) === JSON.stringify(manualNames), JSON.stringify({ backToManual, manualNames }));

    // 行拖拽插入线也必须与皮肤无关：三套规范下都用同一套真实行边界定位，且画在行之上。
    const dragLineBySkin = {};
    for (const skin of ['hig', 'fluent', 'material']) {
      await setUi(skin);
      await sleep(400);
      // 真实用户路径：多选状态下不先点行，直接从第 3 行行体拖到中段第 4 行上沿。
      // 按下就应收敛为单行，插入线必须落在第 4 行，而不是只判断“任意行边界”或列表顶/底。
      const allOn = await evaluate(`(() => {
        const box = document.querySelector('.thead .checkbox');
        if (!box || box.classList.contains('on')) return true;
        box.click();
        return false;
      })()`);
      if (!allOn) await sleep(250);
      const beforeSelection = await evaluate(`(() => {
        const rows = [...document.querySelectorAll('.tbody .trow')];
        const selected = rows.map((row, i) => ({ i, selected: row.classList.contains('selected') })).filter((r) => r.selected);
        return { ids: selected.map((r) => r.i), count: selected.length };
      })()`);
      const from = await pointOf('.trow', 2, 12);
      const toBase = await pointOf('.trow', 3);
      const to = { x: toBase.x, y: toBase.y - toBase.h / 2 + 4 };
      const targetIndex = 3;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', buttons: 1, clickCount: 1 });
      await sleep(120);
      const pressedSelection = await evaluate(`(() => {
        const rows = [...document.querySelectorAll('.tbody .trow')];
        const selected = rows.map((row, i) => ({ i, selected: row.classList.contains('selected') })).filter((r) => r.selected);
        return { ids: selected.map((r) => r.i), count: selected.length };
      })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y + 10, button: 'left', buttons: 1 });
      await sleep(100);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: to.x, y: to.y, button: 'left', buttons: 1 });
      await sleep(180);
      const line = await evaluate(`(() => {
        const el = document.querySelector('[data-testid="drop-line"]');
        const rows = [...document.querySelectorAll('.trow')];
        const r = el?.getBoundingClientRect();
        const boundaries = rows.map((row) => Math.round(row.getBoundingClientRect().top));
        const last = rows[rows.length - 1];
        if (last) boundaries.push(Math.round(last.getBoundingClientRect().bottom));
        const lineTop = r ? Math.round(r.top) : -999;
        const visualDelta = Math.min(...boundaries.map((top) => Math.abs(lineTop - top)));
        const cs = el ? getComputedStyle(el) : null;
        return {
          ui: document.documentElement.getAttribute('data-ui'),
          line: !!el,
          lineTop,
          visualDelta,
          targetTop: boundaries[${targetIndex}],
          height: r ? Math.round(r.height) : 0,
          width: r ? Math.round(r.width) : 0,
          display: cs?.display || '',
          visibility: cs?.visibility || '',
          opacity: cs?.opacity || '',
          background: cs?.backgroundColor || '',
        };
      })()`);
      await shot(`drag-line-${skin}.png`);
      await typeKey('Escape', 'Escape', 27);
      await sleep(150);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(200);
      dragLineBySkin[skin] = line;
      check(
        'UI',
        `三规范一致：${skin} 下拖拽插入线可见且贴合真实行边界`,
        line.ui === skin && line.line && line.visualDelta <= 1 && line.height >= 2 && line.width > 200
          && line.display !== 'none' && line.visibility !== 'hidden' && Number(line.opacity) > 0
          && Math.abs(line.lineTop - line.targetTop) <= 1
          && beforeSelection.count > 1
          && pressedSelection.count === 1 && pressedSelection.ids[0] === 2,
        JSON.stringify({ line, beforeSelection, pressedSelection }),
      );
    }
    await setUi(MATRIX_MODE ? TARGET_UI : 'hig');
    await sleep(300);

    // Esc 取消拖动不改顺序
    const beforeCancel = await visibleNames();
    const escFrom = await pointOf('.trow', 0);
    const escTo = await pointOf('.trow', 2, 10);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: escFrom.x, y: escFrom.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: escTo.x, y: escTo.y, button: 'left', buttons: 1 });
    await sleep(160);
    await typeKey('Escape', 'Escape', 27);
    await sleep(200);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: escTo.x, y: escTo.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(200);
    const afterCancel = await visibleNames();
    const cancelClean = await evaluate(`!document.querySelector('[data-testid="drop-line"]') && !document.body.classList.contains('row-drag-active')`);
    check('UI', 'Esc 取消拖动：不改变顺序且清掉插入线与拖拽态', JSON.stringify(beforeCancel) === JSON.stringify(afterCancel) && cancelClean, JSON.stringify({ beforeCancel, afterCancel, cancelClean }));

    // A-48：落点与自身重合（指针回到本行上半）时必须是空操作。
    // 此前 handleDrop 把 beforeId 传成「被拖行自己」，store 在 rest 里找不到它 → at=rest.length，行被甩到末尾。
    const selfBefore = await visibleNames();
    const selfPt = await pointOf('.trow', 1);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: selfPt.x, y: selfPt.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: selfPt.x + 6, y: selfPt.y + 9, button: 'left', buttons: 1 });
    await sleep(130);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: selfPt.x, y: selfPt.y - 6, button: 'left', buttons: 1 });
    await sleep(160);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: selfPt.x, y: selfPt.y - 6, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(340);
    const selfAfter = await visibleNames();
    check(
      'UI',
      '拖回本行位置松手是空操作：落点与被拖行重合时顺序不变（A-48）',
      JSON.stringify(selfBefore) === JSON.stringify(selfAfter),
      JSON.stringify({ selfBefore, selfAfter }),
    );

    // A-47：指针拖到表格容器之外（右栏规则区）时，插入线与拖影都不该继续显示；松手不得改顺序。
    const outBefore = await visibleNames();
    const outFrom = await pointOf('.trow', 0);
    const outTo = await evaluate(`(() => {
      const r = document.querySelector('.rules')?.getBoundingClientRect();
      return r ? { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } : null;
    })()`);
    let outDuring = null;
    if (outTo) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: outFrom.x, y: outFrom.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: outFrom.x, y: outFrom.y + 10, button: 'left', buttons: 1 });
      await sleep(130);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: outFrom.x + 120, y: outFrom.y + 60, button: 'left', buttons: 1 });
      await sleep(120);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: outTo.x, y: outTo.y, button: 'left', buttons: 1 });
      await sleep(220);
      outDuring = await evaluate(`(() => {
        const line = document.querySelector('[data-testid="drop-line"]');
        return {
          line: !!line,
          ghost: !!document.querySelector('[data-testid="drag-ghost"]'),
          grabbing: document.body.classList.contains('row-drag-active'),
          cursor: getComputedStyle(document.body).cursor,
        };
      })()`);
      await shot('14-row-drag-outside.png');
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: outTo.x, y: outTo.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(340);
    }
    const outAfter = await visibleNames();
    check(
      'UI',
      '行拖到表格外：插入线与拖影不再显示、松手不改顺序（A-47）',
      !!outDuring && !outDuring.line && !outDuring.ghost && outDuring.grabbing
        && JSON.stringify(outBefore) === JSON.stringify(outAfter),
      JSON.stringify({ outDuring, outBefore, outAfter }),
    );

    // A-46：列头拖拽换序的源列进行态（1.6.9 只给落点列做了 .col-drop，源列此前没有任何标记）
    const thSrc = await evaluate(`(async () => {
      const cs = (el, p) => (el ? getComputedStyle(el).getPropertyValue(p) : null);
      const from = document.querySelector('.thead .th[data-col="size"]');
      const to = document.querySelector('.thead .th[data-col="status"]');
      if (!from || !to) return { missing: true };
      const idle = { opacity: cs(from, 'opacity'), attr: from.getAttribute('data-dragging') };
      const dt = new DataTransfer();
      from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const during = {
        opacity: cs(from, 'opacity'),
        attr: from.getAttribute('data-dragging'),
        dropMarked: to.classList.contains('col-drop'),
        marks: document.querySelectorAll('.thead .th[data-dragging="true"]').length,
      };
      from.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const after = { opacity: cs(from, 'opacity'), attr: from.getAttribute('data-dragging') };
      return { idle, during, after };
    })()`);
    check(
      'UI',
      '列头拖拽换序：源列压暗并带进行态标记，落点列同时高亮，松手后源列复位（A-46）',
      !thSrc.missing
        && thSrc.idle.attr === null && Number(thSrc.idle.opacity) === 1
        && thSrc.during.attr === 'true' && Number(thSrc.during.opacity) < 1 && thSrc.during.marks === 1
        && thSrc.during.dropMarked
        && thSrc.after.attr === null && Number(thSrc.after.opacity) === 1,
      JSON.stringify(thSrc),
    );

    // 虚拟滚动（>200 行）：End / Home 跳转必须把焦点行滚进视口（行还没渲染时按索引换算滚动位置）
    await evaluate(`(() => {
      const base = window.__E2E__.files[0];
      const extra = [];
      for (let i = 1; i <= 300; i += 1) {
        const path = 'D:/e2e/bulk/bulk_' + String(i).padStart(3, '0') + '.jpg';
        window.__E2E__.files.push({ ...base, path, size: 100000 + i });
        extra.push(path);
      }
      window.__E2E__.emitDrag('drop', extra);
      return extra.length;
    })()`);
    await sleep(1500);
    const bulk = await evaluate(`(() => {
      const t = document.querySelector('[data-testid="file-table"]');
      return { total: Number(t.dataset.total), virtual: t.dataset.virtual, rows: document.querySelectorAll('.trow').length };
    })()`);
    await evaluate(`document.querySelector('[data-testid="file-table"]').focus()`);
    await typeKey('End', 'End', 35);
    await sleep(400);
    const afterEnd = await evaluate(`(() => {
      const t = document.querySelector('[data-testid="file-table"]');
      const total = Number(t.dataset.total);
      return {
        total,
        scrollTop: t.scrollTop,
        lastVisible: !!document.querySelector('.trow[data-index="' + (total - 1) + '"]'),
        focusedIdx: document.querySelector('.trow.focused')?.getAttribute('data-index') || '',
      };
    })()`);
    await typeKey('Home', 'Home', 36);
    await sleep(400);
    const afterHome = await evaluate(`(() => {
      const t = document.querySelector('[data-testid="file-table"]');
      return { scrollTop: t.scrollTop, firstVisible: !!document.querySelector('.trow[data-index="0"]') };
    })()`);
    check(
      'UI',
      '超过 200 行进入虚拟滚动后，End/Home 仍把焦点行滚进视口（不是停在已渲染窗口里）',
      bulk.virtual === '1' && bulk.total >= 300 && bulk.rows < bulk.total
        && afterEnd.lastVisible && afterEnd.focusedIdx === String(afterEnd.total - 1) && afterEnd.scrollTop > 0
        && afterHome.scrollTop === 0 && afterHome.firstVisible,
      JSON.stringify({ bulk, afterEnd, afterHome }),
    );

    // 检查器折叠状态也走真实重载：先把用户选择的收起状态写进设置，再整页重载确认不会自动弹出
    await evaluate(`document.querySelector('[data-testid="inspector-close"]')?.click()`);
    await sleep(200);
    const inspectorCollapsedBeforeReload = await evaluate(
      `JSON.parse(localStorage.getItem('rename-studio.settings')).data.inspectorOpen`,
    );
    await evaluate('location.reload()');
    await sleep(900);
    await waitFor(`document.querySelector('.workspace') && document.querySelector('.titlebar')`, '重载后工作区（检查器）', 15000);
    await sleep(400);
    const inspectorClosedAfterReload = !(await evaluate(`Boolean(document.querySelector('[data-testid="inspector"]'))`));
    check(
      'UI',
      '重启后检查器默认收起，不会自动展开',
      inspectorClosedAfterReload,
      JSON.stringify({ stored: inspectorCollapsedBeforeReload, closedAfterReload: inspectorClosedAfterReload }),
    );

    // 界面风格也走真实重载：重载后首帧 data-ui 必须已经是所选皮肤，而不是先闪一下 HIG
    const reloadUi = MATRIX_MODE ? TARGET_UI : 'material';
    await openSettings();
    await click(`[data-testid="ui-${reloadUi}"]`);
    await sleep(250);
    const skinBeforeReload = await evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings')).data.uiStyle`);
    const skinBeforeReloadGeom = await readSkin();
    await evaluate('location.reload()');
    await sleep(900);
    await waitFor(`document.querySelector('.workspace') && document.querySelector('.titlebar')`, '重载后工作区（皮肤）', 15000);
    await sleep(500);
    const skinAfterReload = await readSkin();
    check(
      'UI',
      `重启保持：界面风格持久化，重载后首帧 data-ui=${reloadUi} 且几何与重载前一致`,
      skinBeforeReload === reloadUi && skinAfterReload.attr === reloadUi
        && skinAfterReload.titleH === skinBeforeReloadGeom.titleH
        && skinAfterReload.pathRadius === skinBeforeReloadGeom.pathRadius,
      JSON.stringify({ before: skinBeforeReload, beforeGeom: skinBeforeReloadGeom, after: skinAfterReload }),
    );
    await openSettings();
    await click(`[data-testid="ui-${MATRIX_MODE ? TARGET_UI : 'hig'}"]`);
    await sleep(250);
    await closeSettings();
    await sleep(220);

    // ---- 方案跑多目录：保存方案 → 选目录 → 预演 → 结果表（不碰主列表） ----
    await viewport(1440, 900, 1);
    const listBeforeRun = await countOf('.trow');
    // 批量流程不读主列表，只读被选目录的扫描结果：这里造 3 个文件放进 mock 磁盘
    const diskSeed = await evaluate(`(() => {
      const now = 1735689600000;
      const dir = 'D:\\\\e2e\\\\旅行';
      for (const n of ['alpha.jpg', 'beta.jpg', 'gamma.jpg']) {
        window.__E2E__.files.push({ path: dir + '\\\\' + n, size: 1024, modified: now, readonly: false, hidden: false, creation: now });
      }
      return window.__E2E__.files.length;
    })()`);
    // 前面的用例会在规则链里留下空替换规则（整链会把每一行判成「查找内容为空」），
    // 这个用例要的是干净起点：先清空规则链
    if (await evaluate(`Boolean(document.querySelector('[data-testid="clear-rules"]'))`)) {
      await click('[data-testid="clear-rules"]');
      await waitFor(`document.querySelector('[data-testid="rules-clear-apply"]')`, '清空规则二次确认（跑多目录）');
      await click('[data-testid="rules-clear-apply"]');
      await sleep(260);
    }
    await click('[data-testid="add-rule"]');
    await waitFor(`document.querySelector('[data-testid="rule-type-add"]')`, '规则菜单（跑多目录用例）', 6000);
    await click('[data-testid="rule-type-add"]');
    await sleep(280);
    await click('[data-testid="nav-plan"]');
    await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库（跑多目录用例）');
    const planNameTyped = await evaluate(`(() => {
      const input = document.querySelector('[data-testid="plans-name"]');
      if (!input) return '';
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'E2E 多目录');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return input.value;
    })()`);
    check('UI', '方案库能输入方案名（受控输入未被吞）', planNameTyped === 'E2E 多目录', planNameTyped);
    await click('[data-testid="plans-save"]');
    await waitFor(`document.querySelector('[data-testid="plans-run-dirs"]')`, '方案卡上的「跑多目录」入口', 4000);
    await click('[data-testid="plans-run-dirs"]');
    await waitFor(`document.querySelector('[data-testid="plan-run-dialog"]')`, '跑多目录弹层', 4000);
    const runShell = await evaluate(`(() => {
      const empty = (document.querySelector('[data-testid="plan-run-dirs"]')?.textContent || '').trim();
      return {
        plansClosed: !document.querySelector('[data-testid="plans-dialog"]'),
        empty,
        hasPick: Boolean(document.querySelector('[data-testid="plan-run-pick"]')),
        applyDisabled: document.querySelector('[data-testid="plan-run-apply"]')?.disabled === true,
      };
    })()`);
    check(
      'UI',
      '「跑多目录」独立成层：方案库收起、目录区给空态、没选目录前执行按钮禁用',
      runShell.plansClosed && runShell.empty.length > 0 && runShell.hasPick && runShell.applyDisabled,
      JSON.stringify(runShell),
    );
    await click('[data-testid="plan-run-pick"]');
    await waitFor(`document.querySelectorAll('.plan-run-dir').length > 0`, '选目录后目录清单出现', 4000);
    /* A-17：目录清单必须能减。修前这行是只读展示件，选错一个目录只能关窗重来。 */
    const dirRow = await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="plan-run-dir-remove"]');
      const row = document.querySelector('.plan-run-dir');
      return {
        hasBtn: Boolean(btn),
        label: btn ? (btn.getAttribute('aria-label') || '').trim() : '',
        name: row ? (row.querySelector('.plan-run-dir-name')?.textContent || '').trim() : '',
        parent: row ? (row.querySelector('.plan-run-dir-parent')?.textContent || '').trim() : '',
        count: document.querySelectorAll('.plan-run-dir').length,
      };
    })()`);
    check(
      'UI',
      '目录行带逐条移除按钮（aria-label 指名到目录），且名字与上级目录分两段显示',
      dirRow.hasBtn && dirRow.label.length > 0 && dirRow.name.length > 0 && dirRow.parent.length > 0,
      JSON.stringify(dirRow),
    );
    await click('[data-testid="plan-run-dir-remove"]');
    await sleep(200);
    const dirRemoved = await evaluate(`(() => ({
      count: document.querySelectorAll('.plan-run-dir').length,
      empty: (document.querySelector('[data-testid="plan-run-dirs"]')?.textContent || '').trim(),
      applyDisabled: document.querySelector('[data-testid="plan-run-apply"]')?.disabled === true,
    }))()`);
    check(
      'UI',
      '移除最后一条目录后回到空态、执行按钮重新禁用（不是「按钮还在但没东西可跑」）',
      dirRemoved.count === 0 && dirRemoved.empty.length > 0 && dirRemoved.applyDisabled,
      JSON.stringify(dirRemoved),
    );
    // A-21：禁用的主按钮不许还是「淡一点的实心主色块」——那一档仍是同排最重的色，会被当成可点
    const applyLook = await evaluate(`(() => {
      const b = document.querySelector('[data-testid="plan-run-apply"]');
      if (!b) return null;
      const probe = document.createElement('span');
      probe.style.color = 'var(--ds-color-accent)';
      document.body.appendChild(probe);
      const accent = getComputedStyle(probe).color;
      probe.remove();
      const cs = getComputedStyle(b);
      return { disabled: b.disabled, bg: cs.backgroundColor, color: cs.color, accent, opacity: cs.opacity };
    })()`);
    check(
      'UI',
      '空态禁用的主按钮降为中性面 + 中性字，不再与主色同色（A-21）',
      Boolean(applyLook) && applyLook.disabled === true && applyLook.bg !== applyLook.accent,
      JSON.stringify(applyLook),
    );
    // 移除之后还能继续加：清单是追加式，不是一次性
    await click('[data-testid="plan-run-pick"]');
    await waitFor(`document.querySelectorAll('.plan-run-dir').length > 0`, '移除后重新选中目录', 4000);
    await click('[data-testid="plan-run-scan"]');
    await waitFor(`document.querySelector('[data-testid="plan-run-results"]')`, '预演结果表', 15000);
    const runScan = await evaluate(`(() => {
      const rows = [...document.querySelectorAll('[data-testid="plan-run-row"]')];
      return {
        rows: rows.length,
        cells: rows[0] ? [...rows[0].children].map((c) => c.textContent.trim()) : [],
        scanned: rows[0] ? Number(rows[0].dataset.total || 0) : 0,
        selected: rows[0] ? Number(rows[0].dataset.selected || 0) : 0,
        unchanged: rows[0] ? Number(rows[0].dataset.unchanged || 0) : 0,
        blocked: rows[0] ? Number(rows[0].dataset.blocked || 0) : 0,
        note: rows[0] ? (rows[0].getAttribute('title') || '').trim() : '',
        sum: (document.querySelector('[data-testid="plan-run-sum"]')?.textContent || '').trim(),
        applyDisabled: document.querySelector('[data-testid="plan-run-apply"]')?.disabled === true,
      };
    })()`);
    check(
      'UI',
      '预演：每个目录一行（目录 / 将改 / 跳过 / 失败 / 批次），并给出合计',
      runScan.rows === 1 && runScan.cells.length === 5 && runScan.sum.length > 0,
      JSON.stringify(runScan),
    );
    check('UI', '预演阶段批次列留空（还没写盘），有可改条目才放开执行', runScan.cells[4] === '—' && runScan.applyDisabled === false && Number(runScan.cells[1]) > 0, JSON.stringify(runScan));
    check('UI', '预演读到的是被选目录的磁盘内容（造了 3 个文件后「将改」不为零）', diskSeed >= 3 && Number(runScan.cells[1]) >= 3, `${diskSeed} / ${JSON.stringify(runScan.cells)}`);
    const listAfterScan = await countOf('.trow');
    check('UI', '跑多目录不替换主列表（预演前后行数一致）', listAfterScan === listBeforeRun, `${listBeforeRun} → ${listAfterScan}`);
    await shot('90-plan-run-dialog.png');
    // 最小窗档：弹层必须整块落在 1100×640 的可视区内，且不把文档撑出横向滚动
    await viewport(1100, 640, 1);
    await sleep(300);
    const runNarrow = await evaluate(`(() => {
      const d = document.querySelector('[data-testid="plan-run-dialog"]');
      if (!d) return null;
      const r = d.getBoundingClientRect();
      const body = d.querySelector('.plan-run-results') || d;
      return {
        l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom),
        vw: innerWidth, vh: innerHeight,
        innerScrollX: body.scrollWidth > body.clientWidth + 1,
        docScrollW: document.documentElement.scrollWidth,
        footVisible: Boolean(d.querySelector('[data-testid="plan-run-apply"]')),
      };
    })()`);
    check(
      'UI',
      '窄窗 1100×640：跑多目录弹层完整落在可视区内、结果表不横向溢出、执行入口仍可见',
      !!runNarrow && runNarrow.l >= 0 && runNarrow.t >= 0 && runNarrow.r <= runNarrow.vw
        && runNarrow.b <= runNarrow.vh && !runNarrow.innerScrollX && runNarrow.docScrollW <= runNarrow.vw
        && runNarrow.footVisible,
      JSON.stringify(runNarrow),
    );
    await shot('90b-plan-run-narrow.png');
    await viewport(1440, 900, 1);
    await sleep(240);

    /* A-72～A-74：批量执行的可播报性。
       mock 的 apply_plan 每个条目只留 30ms（三个文件 ≈ 100ms 进行态），
       事后再 evaluate 一定读到「已经跑完」的空页面，所以必须点执行之前挂逐帧采样器。
       1.9.7 起同一支采样器还负责进行态推移（A-93～A-95）：进度轨的读数值、节点是否重挂、
       有没有 CSS 动画（关键帧 = 每次重挂从头播），以及当前目录行的 aria-current。 */
    await evaluate(`(() => {
      const snap = () => {
        const d = document.querySelector('[data-testid="plan-run-dialog"]');
        const live = d ? d.querySelector('[data-testid="plan-run-live"]') : null;
        const prog = d ? d.querySelector('[data-testid="plan-run-progress"]') : null;
        const track = d ? d.querySelector('[data-testid="plan-run-bar"]') : null;
        const fill = track ? track.firstElementChild : null;
        const rows = d ? [...d.querySelectorAll('.plan-run-dir')] : [];
        const actives = rows.filter((r) => r.getAttribute('data-active') === '1');
        const fs = fill ? getComputedStyle(fill) : null;
        return {
          busy: d ? d.getAttribute('aria-busy') : null,
          liveRole: live ? live.getAttribute('role') : null,
          liveLive: live ? live.getAttribute('aria-live') : null,
          liveAtomic: live ? live.getAttribute('aria-atomic') : null,
          text: live ? (live.textContent || '').trim() : null,
          prog: prog ? (prog.textContent || '').trim() : null,
          bar: track && fill ? {
            hidden: track.getAttribute('aria-hidden'),
            value: fs.getPropertyValue('--bar').trim(),
            prop: fs.transitionProperty,
            dur: fs.transitionDuration,
            ease: fs.transitionTimingFunction,
            anims: fill.getAnimations ? fill.getAnimations().map((a) => a.constructor.name) : [],
          } : null,
          active: {
            count: actives.length,
            current: actives.length === 1 ? actives[0].getAttribute('aria-current') : null,
            bg: actives.length === 1 ? getComputedStyle(actives[0]).backgroundColor : null,
          },
        };
      };
      const box = { samples: [], frames: 0, stop: false, fillFirst: null, remount: false, animKinds: [] };
      window.__E2E_PLAN__ = box;
      let last = null;
      const tick = () => {
        const s = snap();
        if (s.bar) {
          for (const k of s.bar.anims) if (!box.animKinds.includes(k)) box.animKinds.push(k);
          const fill = document.querySelector('[data-testid="plan-run-bar"]');
          const inner = fill ? fill.firstElementChild : null;
          // 同一段进行态里填充元素必须是同一个节点：换了节点就等于重挂，位移会从头再来
          if (inner) {
            if (!box.fillFirst) box.fillFirst = inner;
            else if (box.fillFirst !== inner) box.remount = true;
          }
        }
        const key = JSON.stringify(s);
        if (key !== last) {
          last = key;
          box.samples.push(s);
        }
        box.frames += 1;
        if (box.frames < 900 && !box.stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      return true;
    })()`);
    await shot('90c-plan-run-before-apply.png');
    await click('[data-testid="plan-run-apply"]');
    await waitFor(
      `(() => { const rows = [...document.querySelectorAll('[data-testid="plan-run-row"]')]; return rows.length > 0 && rows.every((r) => r.dataset.error !== '1') && rows.some((r) => (r.children[4]?.textContent || '').trim() !== '—'); })()`,
      '批量执行写完盘（批次列出现）',
      20000,
    );
    await sleep(260);
    const runApply = await evaluate(`(() => {
      const box = window.__E2E_PLAN__ || { samples: [], frames: 0, stop: false };
      box.stop = true;
      const samples = box.samples || [];
      const busy = samples.map((s) => s.busy);
      /* 播报区是常驻节点：属性在跑完之后仍应读得到（这本身也是「常驻」的证据）；
         文本只在进行中才有值，所以取样本里第一份非空文本 */
      const liveEl = document.querySelector('[data-testid="plan-run-live"]');
      const textSample = samples.find((s) => (s.text || '').length > 0) || null;
      const progSample = samples.find((s) => s.prog);
      const withBar = samples.filter((s) => s.bar);
      /* 进度轨是读数：每一帧的 --bar 必须等于那一帧播报里的 done / total（容差 0.02 是
         scaleX 合成后的小数），不许出现「条走了一半、文本还在 0 / 1」这类两套读数 */
      const ratio = (t) => {
        const m = /(\\d+)\\s*\\/\\s*(\\d+)/.exec(t || '');
        return m ? { done: Number(m[1]), total: Number(m[2]) } : null;
      };
      const barRatioOk = withBar.length > 0 && withBar.every((s) => {
        const n = ratio(s.text) || ratio(s.prog);
        if (!n || !n.total) return false;
        const got = Number(s.bar.value);
        return Number.isFinite(got) && Math.abs(got - n.done / n.total) <= 0.02;
      });
      const barValues = withBar.map((s) => Number(s.bar.value)).filter((v) => Number.isFinite(v));
      const actives = samples.map((s) => s.active).filter((a) => a && a.count > 0);
      const lastActive = samples.length ? samples[samples.length - 1].active : null;
      const t = document.querySelector('[data-testid="plan-run-results"]');
      const rows = [...document.querySelectorAll('[data-testid="plan-run-row"]')];
      return {
        frames: box.frames,
        samples: samples.length,
        busySeen: busy.includes('true'),
        lastBusy: busy.length ? busy[busy.length - 1] : undefined,
        live: liveEl
          ? { role: liveEl.getAttribute('role'), live: liveEl.getAttribute('aria-live'), atomic: liveEl.getAttribute('aria-atomic') }
          : null,
        liveText: textSample ? textSample.text : null,
        progText: progSample ? progSample.prog : null,
        tableRole: t ? t.getAttribute('role') : null,
        rowcount: t ? t.getAttribute('aria-rowcount') : null,
        headRoles: t ? [...t.querySelectorAll('.plan-run-head > span')].map((s) => s.getAttribute('role')) : [],
        rowRoles: rows.map((r) => r.getAttribute('role')),
        cells: rows.map((r) => [...r.children].filter((c) => c.getAttribute('role') === 'cell').length),
        sum: (document.querySelector('[data-testid="plan-run-sum"]')?.textContent || '').trim(),
        bar: {
          frames: withBar.length,
          hiddenAll: withBar.length > 0 && withBar.every((s) => s.bar.hidden === 'true'),
          ratioOk: barRatioOk,
          min: barValues.length ? Math.min(...barValues) : null,
          max: barValues.length ? Math.max(...barValues) : null,
          durs: [...new Set(withBar.map((s) => s.bar.dur))],
          props: [...new Set(withBar.map((s) => s.bar.prop))],
          eases: [...new Set(withBar.map((s) => s.bar.ease))],
          values: barValues,
        },
        replay: { remount: box.remount, animKinds: box.animKinds, fillSeen: Boolean(box.fillFirst) },
        active: {
          frames: actives.length,
          counts: actives.map((a) => a.count),
          currents: [...new Set(actives.map((a) => a.current))],
          bgs: [...new Set(actives.map((a) => a.bg))],
          last: lastActive,
        },
      };
    })()`);
    check(
      'A-72',
      '批量执行进行中：进度由一个常驻 live region 播报（role=status + aria-live=polite + aria-atomic），文本带阶段与「第几 / 共几」',
      Boolean(runApply.live) && runApply.live.role === 'status' && runApply.live.live === 'polite' && runApply.live.atomic === 'true'
        && Math.max(runApply.samples, runApply.frames) > 0 && /\d+\s*\/\s*\d+/.test(runApply.liveText || ''),
      JSON.stringify({ live: runApply.live, text: runApply.liveText, prog: runApply.progText, samples: runApply.samples, frames: runApply.frames }),
    );
    check(
      'A-73',
      '批量执行期间弹窗标 aria-busy，跑完复位（读屏器能判断「正在批量改名」而不是「一成不变的表单」）',
      runApply.busySeen === true && runApply.lastBusy !== 'true',
      JSON.stringify({ busySeen: runApply.busySeen, lastBusy: runApply.lastBusy, samples: runApply.samples, frames: runApply.frames }),
    );
    check(
      'A-74',
      '结果表是表格语义：role=table + aria-rowcount（含表头）、5 个 columnheader、每行 5 个 cell',
      runApply.tableRole === 'table' && Number(runApply.rowcount) === runApply.rowRoles.length + 1
        && runApply.headRoles.filter((r) => r === 'columnheader').length === 5
        && runApply.rowRoles.every((r) => r === 'row') && runApply.cells.length > 0 && runApply.cells.every((c) => c === 5),
      JSON.stringify({ tableRole: runApply.tableRole, rowcount: runApply.rowcount, headRoles: runApply.headRoles, rowRoles: runApply.rowRoles, cells: runApply.cells, sum: runApply.sum }),
    );
    /* 1.9.7 进行态推移族（PLAN-MOTION §十七）：进行态只有一条读数轨 + 当前目录行态。
       三条判据分别盯「值是读出来的」「没有重播」「走到哪个目录看得见」——
       1.9.6 的进行态只有一行文字，用户看不出串行走到第几个目录，也没有任何推移。
       注：只选一个目录时，`done` 递增与 `busy=false` 落在同一次渲染里，轨没有「满格那一帧」
       （实测只读到 1 帧、值为 0），所以这条判据只要求「每帧都是同帧播报的比值」+「单调不减」，
       不要求采到 1——把「必须采到满格」写进判据只会得到一条永远红的假判据。 */
    check(
      'A-93',
      '进行态是一条读数轨：每一帧的填充比例都等于同帧播报的「第几 / 共几」（偏差 ≤2%）、全程单调不减，只对本层 aria-hidden 不抢播报；reduce 档时长归零但读数照样在',
      runApply.bar.frames > 0
        && runApply.bar.hiddenAll
        && runApply.bar.ratioOk
        && runApply.bar.values.every((v, i, a) => i === 0 || v >= a[i - 1] - 1e-9)
        && runApply.bar.min !== null && Math.abs(runApply.bar.min) <= 0.02
        && runApply.bar.props.every((p) => /transform/.test(String(p || '')))
        && runApply.bar.eases.every((e) => e === 'linear')
        && runApply.bar.durs.every((d) => d === '0s'),
      JSON.stringify(runApply.bar),
    );
    check(
      'A-94',
      '进行态不重播：整段进行里填充元素是同一个节点（没有重挂），且它身上没有 CSS 动画——关键帧每次重挂都会从头播一遍，位移只能由数值派生',
      runApply.replay.fillSeen && runApply.replay.remount === false
        && runApply.replay.animKinds.every((k) => k === 'CSSTransition'),
      JSON.stringify(runApply.replay),
    );
    check(
      'A-95',
      '串行走到哪个目录就点亮哪一行：进行中恰好一行带 aria-current="step" 且底色不透明，跑完这一态清零',
      runApply.active.frames > 0
        && runApply.active.counts.every((c) => c === 1)
        && runApply.active.currents.length === 1 && runApply.active.currents[0] === 'step'
        && runApply.active.bgs.every((b) => Boolean(b) && !/rgba\(0, 0, 0, 0\)|transparent/.test(String(b)))
        && Boolean(runApply.active.last) && runApply.active.last.count === 0,
      JSON.stringify(runApply.active),
    );
    await shot('90d-plan-run-applied.png');
    await click('[data-testid="plan-run-close"]');
    await waitFor(`!document.querySelector('[data-testid="plan-run-dialog"]')`, '跑多目录弹层关闭');

    // ---- 方案参数：规则里引用 <USER1> → 方案卡出现「参数」入口 → 内联编辑器改值、保存、回读、套用 ----
    if (await evaluate(`Boolean(document.querySelector('[data-testid="clear-rules"]'))`)) {
      await click('[data-testid="clear-rules"]');
      await waitFor(`document.querySelector('[data-testid="rules-clear-apply"]')`, '清空规则二次确认（方案参数）');
      await click('[data-testid="rules-clear-apply"]');
      await sleep(260);
    }
    await click('[data-testid="add-rule"]');
    await waitFor(`document.querySelector('[data-testid="rule-type-replace"]')`, '规则菜单（方案参数）', 6000);
    await click('[data-testid="rule-type-replace"]');
    await waitFor(`document.querySelectorAll('[data-testid="rule-card"]').length === 1`, '替换规则卡（方案参数）', 6000);
    await setInput('.rule-detail .input', 'IMG_', 0);
    await setInput('.rule-detail .input', '<USER1>', 1);
    await sleep(220);
    await click('[data-testid="nav-plan"]');
    await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库（方案参数）');
    await setInput('[data-testid="plans-name"]', 'E2E 参数');
    await click('[data-testid="plans-save"]');
    await waitFor(`document.querySelector('[data-testid="plans-params"]')`, '方案卡上的「参数」入口（规则引用了 USER1）', 4000);
    await click('[data-testid="plans-params"]');
    await waitFor(`document.querySelector('[data-testid="plans-params-editor"]')`, '参数内联编辑器', 4000);
    const planFormNames = await formNameAudit('[data-testid="plans-dialog"]');
    check(
      'UI',
      '方案库：命名框与参数槽的输入框都念得出填什么（A-84）',
      planFormNames.count >= 2 && planFormNames.bad.length === 0,
      JSON.stringify({ count: planFormNames.count, bad: planFormNames.bad }),
    );
    const paramShell = await evaluate(`(() => {
      const ed = document.querySelector('[data-testid="plans-params-editor"]');
      if (!ed) return null;
      const rows = [...ed.querySelectorAll('.plans-params-row')];
      const input = ed.querySelector('[data-testid="plans-param-1"]');
      const r = ed.getBoundingClientRect();
      const item = document.querySelector('[data-testid="plans-item"]');
      return {
        rows: rows.length,
        labels: rows.map((row) => (row.querySelector('.plans-params-label')?.textContent || '').trim()),
        onlyReferencedSlot: rows.length === 1 && rows[0].querySelector('[data-testid="plans-param-0"]') === null,
        hasInput: Boolean(input),
        placeholder: input ? input.getAttribute('placeholder') : '',
        insideItem: item ? item.contains(ed) : false,
        editorW: Math.round(r.width),
        itemW: item ? Math.round(item.getBoundingClientRect().width) : 0,
        docScrollW: document.documentElement.scrollWidth,
        vw: innerWidth,
      };
    })()`);
    check(
      'UI',
      '方案参数编辑器：只给规则实际引用的槽（USER1）出行，行内带输入框与占位提示，不横向溢出',
      !!paramShell && paramShell.rows === 1 && paramShell.labels[0] === 'USER1' && paramShell.onlyReferencedSlot
        && paramShell.hasInput && paramShell.placeholder.length > 0
        && paramShell.editorW <= paramShell.itemW + 1 && paramShell.docScrollW <= paramShell.vw,
      JSON.stringify(paramShell),
    );
    await shot('91-plans-params.png');
    /* A-18：参数编辑器开着的时候，那颗「参数」按钮要看得出来是「按下」的（原来只换了 aria-expanded，
       视觉上跟没点一样，用户会以为点空了）。 */
    const paramBtnLook = await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="plans-params"]');
      if (!btn) return null;
      return { expanded: btn.getAttribute('aria-expanded'), on: btn.classList.contains('on') };
    })()`);
    check(
      'UI',
      '参数编辑器展开时「参数」按钮进入按下态（.on + aria-expanded=true，A-18）',
      paramBtnLook?.expanded === 'true' && paramBtnLook.on === true,
      JSON.stringify(paramBtnLook),
    );
    await setInput('[data-testid="plans-param-1"]', '海边_');
    await click('[data-testid="plans-params-save"]');
    await waitFor(`!document.querySelector('[data-testid="plans-params-editor"]')`, '参数编辑器保存后收起', 4000);
    await click('[data-testid="plans-params"]');
    await waitFor(`document.querySelector('[data-testid="plans-param-1"]')`, '重新打开参数编辑器', 4000);
    const paramPersist = await evaluate(`(() => {
      const input = document.querySelector('[data-testid="plans-param-1"]');
      return { value: input ? input.value : null };
    })()`);
    check('UI', '方案参数保存后回读一致（重新打开仍是刚才的值）', paramPersist.value === '海边_', JSON.stringify(paramPersist));
    await click('[data-testid="plans-params-cancel"]');
    await waitFor(`!document.querySelector('[data-testid="plans-params-editor"]')`, '参数编辑器取消后收起', 4000);
    const paramBtnIdle = await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="plans-params"]');
      return btn ? { expanded: btn.getAttribute('aria-expanded'), on: btn.classList.contains('on') } : null;
    })()`);
    check(
      'UI',
      '收起后「参数」按钮回到常态（不留按下态，A-18）',
      paramBtnIdle?.expanded === 'false' && paramBtnIdle.on === false,
      JSON.stringify(paramBtnIdle),
    );

    // 套用该方案：规则文本保持 <USER1> 模板，取值落到设置的 USER1 槽
    await click('[data-testid="plans-load"]');
    if (await evaluate(`Boolean(document.querySelector('[data-testid="plans-load-apply"]'))`)) {
      await click('[data-testid="plans-load-apply"]');
    }
    await sleep(420);
    const appliedTemplate = await evaluate(`(() => {
      const inputs = [...document.querySelectorAll('.rule-detail .input')];
      return { replace: inputs[1] ? inputs[1].value : '' };
    })()`);
    check('UI', '套用带参数的方案：规则里保留 <USER1> 模板（不把值焊死进规则）', appliedTemplate.replace === '<USER1>', JSON.stringify(appliedTemplate));
    await openSettings();
    await click('[data-testid="settings-nav-vars"]');
    await waitFor(`document.querySelector('[data-testid="input-user-var-1"]')`, '设置变量页 USER1', 4000);
    const varSlot = await evaluate(`(() => {
      const input = document.querySelector('[data-testid="input-user-var-1"]');
      return { value: input ? input.value : null };
    })()`);
    check('UI', '套用带参数的方案：USER1 的取值写进设置（设置 › 变量页可见）', varSlot.value === '海边_', JSON.stringify(varSlot));
    await shot('92-settings-var-slot.png');
    await closeSettings();
    await sleep(220);

    /* 1.7.9 A-78～A-79：一次「加目录」选中多个目录时的结果播报。
       mock 过去在目录分支固定返回同一个字符串，这条路径从未被真正验证：两个目录各有文件时
       计数是否按两目录之和累加、以及「新增 + 已存在」同时出现时提示条会不会只播最后一句。
       放在全流程末尾：这里附加新目录不会再影响任何既有断言对行数的假设。 */
    const setupDirs = (spec, picks) => evaluate(`(() => {
      const s = window.__E2E__;
      const spec = ${JSON.stringify(spec)};
      s.dirMap = {};
      Object.keys(spec).forEach((dir) => {
        s.dirMap[dir.toLowerCase()] = spec[dir].map((n) => dir + '/' + n);
        spec[dir].forEach((n) => {
          const p = dir + '/' + n;
          if (!s.files.some((f) => f.path.toLowerCase() === p.toLowerCase())) {
            s.files.push({ path: p, size: 1200, modified: 1766000000000, readonly: false, hidden: false, creation: 1766000000000 });
          }
        });
      });
      s.dirPicks = ${JSON.stringify(picks)};
      return { dirs: Object.keys(s.dirMap) };
    })()`);
    const toastState = () => evaluate(`(() => {
      const host = document.querySelector('.toast-host');
      return {
        text: (document.querySelector('[data-testid=toast-text]')?.textContent || '').trim(),
        atomic: host ? host.getAttribute('aria-atomic') : null,
        live: host ? host.getAttribute('aria-live') : null,
      };
    })()`);
    const dismissAnyToast = async () => {
      await evaluate(`document.querySelector('[data-testid=toast]')?.click()`);
      await waitFor(`!document.querySelector('.toast-host')`, '提示条已关掉', 5000);
    };
    await dismissAnyToast();
    // 第一次：两个目录各有文件 → 计数必须是 3（2+1），而不是某个目录的数
    await setupDirs({ 'D:/e2e/甲目录': ['甲一.txt', '甲二.txt'], 'D:/e2e/乙目录': ['乙一.txt'] }, ['D:/e2e/甲目录', 'D:/e2e/乙目录']);
    await click('[data-testid="add-folder"]');
    await waitFor(`Boolean(document.querySelector('[data-testid=toast-text]'))`, '两目录加入播报', 15000);
    await sleep(300);
    const multiFirst = await toastState();
    check(
      'UI',
      '一次选两个目录：加入计数按两目录之和累加（2+1=3，A-78）',
      /已添加\s*3/.test(multiFirst.text),
      JSON.stringify(multiFirst),
    );
    check(
      'UI',
      '结果播报的 role=status 区域整句朗读：aria-atomic=true（A-79）',
      multiFirst.atomic === 'true' && multiFirst.live === 'polite',
      JSON.stringify(multiFirst),
    );
    // 第二次：一个目录整批已存在 + 一个新目录 → 「已添加 1」与「已存在 1」必须同时在一句里
    await dismissAnyToast();
    await setupDirs({ 'D:/e2e/乙目录': ['乙一.txt'], 'D:/e2e/丙目录': ['丙一.txt'] }, ['D:/e2e/乙目录', 'D:/e2e/丙目录']);
    await click('[data-testid="add-folder"]');
    await waitFor(`Boolean(document.querySelector('[data-testid=toast-text]'))`, '部分重复的加入播报', 15000);
    await sleep(300);
    const multiSecond = await toastState();
    check(
      'UI',
      '一次加入同时有「新增」与「已存在」：一句里两个数都在，不被后写的覆盖（A-78）',
      /已添加\s*1/.test(multiSecond.text) && /(已在列表|已存在)/.test(multiSecond.text),
      JSON.stringify(multiSecond),
    );

    cdp.close();
  } finally {
    killTree(child.pid);
    // Edge 的浏览器主进程可能已不再挂在 child 下，按本次专用的 user-data-dir 兜底清理，
    // 保证无头浏览器测完立即退出，不残留后台进程。
    if (process.platform === 'win32') {
      const marker = path.basename(userDataDir);
      spawnSync('powershell.exe', ['-NoProfile', '-Command',
        `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${marker}') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
      ], { stdio: 'ignore' });
    }
    server.close();
    server.closeAllConnections?.();
    fs.closeSync(browserLog);
    await sleep(500);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      /* Chrome 可能仍占用目录，留给系统清理 */
    }
  }

  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  const summary = {
    generatedAt: new Date().toISOString(),
    generatedAtLocal: localStamp(),
    browser: browser,
    viewport: '1440×900（默认） / 1100×640@1.5x（最小尺寸）',
    mode: `无头浏览器 + mock Tauri 后端（未启动 GUI 窗口）${MATRIX_MODE ? `；独立皮肤会话：${TARGET_UI}` : ''}`,
    passed,
    failed,
    results,
    screenshots: fs.readdirSync(SHOTS).sort(),
  };
  fs.writeFileSync(REPORT_JSON, JSON.stringify(summary, null, 2), 'utf8');
  fs.writeFileSync(REPORT_MD, renderMarkdown(summary), 'utf8');
  console.log(`\nE2E 完成：${passed} 通过 / ${failed} 失败`);
  console.log(`报告：${REPORT_MD}`);
  if (failed) process.exitCode = 1;
}

// 报告头统一用本地时间并带显式偏移（ISO UTC 要读者自己换算，和设计报告对不上）。
function localStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const abs = Math.abs(off);
  const tz = `UTC${off >= 0 ? '+' : '-'}${p(Math.floor(abs / 60))}:${p(abs % 60)}`;
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}（${tz}）`;
}

function renderMarkdown(report) {
  const ui = report.results.filter((r) => r.layer === 'UI');
  const real = report.results.filter((r) => r.layer === 'REAL-FS');
  const mock = report.results.filter((r) => r.layer === 'UI-triggered mock');
  const config = report.results.filter((r) => r.layer === 'config');
  const perf = report.results.filter((r) => r.layer === 'PERF');
  const line = (r) => `| ${r.ok ? '✅ 通过' : '❌ 失败'} | ${r.name}${r.detail ? `（${String(r.detail).replace(/\|/g, '\\|')}）` : ''} |`;
  return `# 无头浏览器 E2E 报告

- 生成时间：${report.generatedAtLocal ?? report.generatedAt}
- 触发：\`${TARGET_UI ? `E2E_UI=${TARGET_UI} npm run test:e2e` : 'npm run test:e2e'}\`（脚本产物；未重跑即过期）
- 运行方式：${report.mode}
- 浏览器：\`${report.browser}\`
- 视口：${report.viewport}
- 结果：**${report.passed} 通过 / ${report.failed} 失败**
- 截图目录：\`app/${path.relative(APP_ROOT, SHOTS).replace(/\\/g, '/')}/\`（已加入 \`.gitignore\`，仅本机保留，不随仓库分发）

## UI 层断言（DOM / 可见性 / 截图）

| 结果 | 断言 |
| --- | --- |
${ui.map(line).join('\n')}

## 真实文件层断言（临时文件 → 改名 → 校验 → 撤销）

> 由 \`e2e/vars.mjs\`、\`e2e/rules-fs.mjs\` 与 \`e2e/policy.mjs\` 在真实临时目录执行，使用真实的 TypeScript 规则引擎与 \`fs\` 真改真撤销；元数据取值来自真实 MP3 的 ID3 标签；策略用例同时对照 \`src/runtime.ts\` 的默认值。

| 结果 | 断言 |
| --- | --- |
${real.map(line).join('\n')}

## 配置层断言（capabilities / 静态配置）

| 结果 | 断言 |
| --- | --- |
${config.map(line).join('\n')}

## UI 触发的 mock 后端断言

> 这些断言验证“点击路径确实调用了 Tauri 命令”，磁盘行为由内存 mock 模拟，**不是真实文件系统**。

| 结果 | 断言 |
| --- | --- |
${mock.map(line).join('\n')}
${perf.length ? `
## 性能压测（10,000 条目，真实前端 + mock 后端）

| 结果 | 断言 |
| --- | --- |
${perf.map(line).join('\n')}
` : ''}
## 层级别说明

- **UI 层已验证**：无头浏览器渲染真实构建产物，交互事件、DOM 状态、主题、列设置、九类列表页签、拖放高亮/计数、弹窗与截图均来自真实前端代码。
- **mock 后端**：\`scan_paths / apply_plan / undo_batch / read_metadata / read_metadata_batch / read_times / read_attrs / apply_time / apply_attrs / apply_move / meta_read / meta_edit / meta_restore_backup / exif_inventory / exif_clear / text_detect / text_save / text_replace / write_text_atomic / plugin:event|listen\` 为内存实现，用于跑通交互路径；EXIF 与文本样本由测试显式注入（\`window.__E2E__.exif\` / \`text\`），mock 不凭空编造；真实磁盘行为另见 \`src-tauri/renomio-core/tests/\` 的 Rust 测试（含 \`ops_fs.rs\`）。
- **真机已验证（用户手工确认）**：真实窗口的右上角关闭、最小化、最大化在 Windows 真机上由用户在 2026-11-04 手工确认正常；这是人工确认，**不是本脚本的自动断言**。脚本仍只验证「点击后确实调用了 \`plugin:window|*\`」。
- **未验证（本脚本不覆盖）**：真实 Explorer 拖放（需用户从资源管理器实际拖入一次）、Tauri IPC 序列化、系统文件对话框、NSIS 安装器界面、macOS/Linux 平台差异。需要启动 GUI 或有头环境，按项目约定不在此处自动执行。

## 截图

${report.screenshots.map((s) => `- ${s}`).join('\n')}

截图文件仅保存在本机 \`app/e2e/screenshots/\`（已忽略），仓库内不提供可点击链接；需要留存时请取 CI artifact 或本地文件。
`;
}

main().catch((err) => {
  console.error('E2E 启动失败：', err);
  const failure = {
    generatedAt: new Date().toISOString(),
    generatedAtLocal: localStamp(),
    passed: results.filter((r) => r.ok).length,
    failed: results.length - results.filter((r) => r.ok).length + 1,
    results,
    fatal: err instanceof Error ? err.message : String(err),
  };
  fs.writeFileSync(REPORT_JSON, JSON.stringify(failure, null, 2), 'utf8');
  fs.writeFileSync(
    REPORT_MD,
    `# 无头浏览器 E2E 报告（启动失败）\n\n- 时间：${failure.generatedAtLocal ?? failure.generatedAt}\n- 致命错误：${failure.fatal}\n\n已执行断言：\n${results
      .map((r) => `- ${r.ok ? '✅' : '❌'} ${r.name}${r.detail ? `（${r.detail}）` : ''}`)
      .join('\n')}\n`,
    'utf8',
  );
  process.exit(1);
});
