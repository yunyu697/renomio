/* 取证探针（1.10.0）：① 全站 ARIA 引用完整性（aria-controls / aria-labelledby / aria-describedby 指向的 id 必须存在，id 不得重复）
 * ② 批量执行期间主列表在无障碍树里的真实可达性（A-91 的判定依据）。
 * 只出证据，不做判断；门禁读 e2e/probe-out/a11y.json（scripts/check-a11y.mjs）。
 * 用法：node e2e/probe-a11y.mjs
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
const LANG = process.env.A11Y_LANG || 'zh-CN';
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

/* 引用完整性：所有 ARIA 引用必须指向真实存在的 id；id 必须唯一 */
const REF_AUDIT = `(() => {
  const attrs = ['aria-controls', 'aria-labelledby', 'aria-describedby', 'aria-owns', 'aria-activedescendant'];
  const dangling = [];
  const dupIds = [];
  const seen = new Map();
  for (const el of document.querySelectorAll('[id]')) {
    const id = el.id;
    if (!id) continue;
    seen.set(id, (seen.get(id) || 0) + 1);
  }
  for (const [id, n] of seen) if (n > 1) dupIds.push({ id, n });
  for (const el of document.querySelectorAll('*')) {
    for (const a of attrs) {
      const v = el.getAttribute(a);
      if (!v) continue;
      for (const id of v.split(/\\s+/).filter(Boolean)) {
        if (!document.getElementById(id)) {
          dangling.push({
            attr: a,
            id,
            owner: (el.getAttribute('data-testid') || el.id || el.tagName.toLowerCase()).slice(0, 48),
            ownerId: el.id || '',
          });
        }
      }
    }
  }
  const tabCount = document.querySelectorAll('[role=tab]').length;
  const panelCount = document.querySelectorAll('[role=tabpanel]').length;
  return { dangling, dupIds, tabCount, panelCount, panels: [...document.querySelectorAll('[role=tabpanel]')].map((p) => p.id || '(no id)') };
})()`;

/* 主列表在 DOM 里的状态面：aria-busy / aria-hidden / inert / 是否在遮罩后 */
const MAIN_STATE = `(() => {
  const t = document.querySelector('[data-testid="file-table"]');
  const main = document.querySelector('.main');
  const mask = document.querySelector('.modal-mask');
  const dlg = document.querySelector('[data-testid="plan-run-dialog"], [data-testid="preview-dialog"]');
  const row = document.querySelector('.trow');
  const attr = (el, a) => (el ? el.getAttribute(a) : null);
  return {
    table: t ? { busy: attr(t, 'aria-busy'), hidden: attr(t, 'aria-hidden'), inert: t.hasAttribute('inert') } : null,
    main: main ? { busy: attr(main, 'aria-busy'), hidden: attr(main, 'aria-hidden'), inert: main.hasAttribute('inert'), hasAriaLabel: !!attr(main, 'aria-label') } : null,
    row: row ? { busy: attr(row, 'aria-busy'), hidden: attr(row, 'aria-hidden') } : null,
    mask: !!mask,
    dialog: dlg ? { testid: attr(dlg, 'data-testid'), modal: attr(dlg, 'aria-modal'), busy: attr(dlg, 'aria-busy'), role: attr(dlg, 'role') } : null,
    focusInsideDialog: dlg ? dlg.contains(document.activeElement) : null,
  };
})()`;

const out = { lang: LANG, scenes: {}, ax: {}, focus: {}, findings: [] };

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('没有可用浏览器');
  const httpPort = await pickPort(4520);
  const cdpPort = await pickPort(9620);
  await serveDist(httpPort);
  const udd = path.join(os.tmpdir(), `renomio-a11y-${process.pid}`);
  const log = fs.openSync(path.join(OUT, 'browser-a11y.log'), 'w');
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
    await send('DOM.enable');
    await send('Accessibility.enable');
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
    const click = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);

    /* ---- 焦点取证（A-93）：真实 Tab 键 + 关闭回焦 ----
     * 不用「DOM 里算出 focusable 顺序」代替真按键：读屏与键盘用户走的就是 Tab 键，
     * 只有真按下去，才能看出焦点会不会掉到 inert / aria-hidden 或被弹层挡在外面的元素上。 */
    const focusOn = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.focus(); return true; })()`);
    const focusStep = (containerSel) => evaluate(`(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return { empty: true };
      const c = document.querySelector(${JSON.stringify(containerSel)});
      return {
        testid: a.getAttribute('data-testid') || '',
        id: a.id || '',
        tag: a.tagName.toLowerCase(),
        role: a.getAttribute('role') || '',
        label: (a.getAttribute('aria-label') || (a.textContent || '').trim()).slice(0, 24),
        blocked: Boolean(a.closest('[inert], [aria-hidden="true"]')),
        inside: c ? c.contains(a) : null,
      };
    })()`);
    const tabOnce = async () => {
      const k = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 };
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...k });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
      await sleep(70);
    };
    const focusRecord = async (scene, triggerSel, containerSel, steps, modal = true) => {
      const arr = [await focusStep(containerSel)]; // 打开瞬间的落点：modal 应该已经把焦点收进弹层
      for (let i = 0; i < steps; i += 1) {
        await tabOnce();
        arr.push(await focusStep(containerSel));
      }
      out.focus[scene] = { trigger: triggerSel, container: containerSel, modal, steps: arr, closedTo: null, closedToWanted: (triggerSel.match(/"([^"]+)"/) || [])[1] || triggerSel };
      return out.focus[scene];
    };
    const recordReturn = async (scene, triggerSel) => {
      await sleep(220);
      const to = await focusStep('body');
      out.focus[scene].closedTo = to.testid || to.id || to.tag || '';
      out.focus[scene].closedToWanted = (triggerSel.match(/"([^"]+)"/) || [])[1] || triggerSel;
    };

    /* 无障碍树里某个选择器节点的真实状态（ignored = 读屏遍历不到） */
    const axOf = async (sel) => {
      const { root } = await send('DOM.getDocument', { depth: 0 });
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      if (!nodeId) return { found: false };
      const { nodes } = await send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
      const n = nodes[0] || {};
      return {
        found: true,
        ignored: Boolean(n.ignored),
        reason: n.ignoredReasons ? n.ignoredReasons.map((r) => r.name || r.value).filter(Boolean).join(',') : '',
        role: n.role ? n.role.value : '',
        name: n.name ? String(n.name.value).slice(0, 40) : '',
      };
    };

    const boot = async () => {
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'light' }] });
      await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?lang=${LANG}` });
      await waitFor(`document.querySelector('.win')`, '首屏');
      await sleep(600);
      if (!(await evaluate(`Boolean(document.querySelector('.trow'))`))) {
        await click('[data-testid="add-files"]');
        await waitFor(`document.querySelector('.trow')`, '文件行');
        await sleep(500);
      }
    };

    const scan = async (name) => {
      const data = await evaluate(REF_AUDIT);
      out.scenes[name] = data;
      if (data.dangling.length) out.findings.push({ scene: name, kind: 'dangling', items: data.dangling });
      if (data.dupIds.length) out.findings.push({ scene: name, kind: 'dupId', items: data.dupIds });
      return data;
    };

    // ① 默认态
    await boot();
    await scan('base');

    // ② 检查器展开
    await focusOn('[data-testid="inspector-toggle"]');
    await click('[data-testid="inspector-toggle"]');
    await waitFor(`document.querySelector('[data-testid="inspector"]')`, '检查器打开');
    await sleep(400);
    await scan('inspector-open');
    out.ax.inspectorOpenTable = await axOf('[data-testid="file-table"]');
    /* 检查器是非弹层侧栏：不要求把焦点锁在面板里，只要求 Tab 不落到 inert / aria-hidden 元素上 */
    await focusRecord('inspector', '[data-testid="inspector-toggle"]', '[data-testid="inspector"]', 6, false);

    // ③ 检查器折叠
    await click('[data-testid="inspector-collapse"]');
    await sleep(400);
    await scan('inspector-collapsed');
    out.ax.inspectorCollapsedBody = await axOf('[data-testid="inspector"]');
    await click('[data-testid="inspector-close"]');
    await recordReturn('inspector', '[data-testid="inspector-toggle"]');
    await sleep(300);

    // ④ 信息抽屉
    await focusOn('[data-testid="toolbar-info"]');
    await click('[data-testid="toolbar-info"]');
    await waitFor(`document.querySelector('.drawer-info')`, '信息抽屉');
    await sleep(400);
    await scan('info-drawer');
    /* 信息抽屉是 modal：打开即把焦点收进抽屉，连续 Tab 不许跑出去 */
    await focusRecord('info-drawer', '[data-testid="toolbar-info"]', '.drawer-info', 5);
    await click('.drawer-mask');
    await recordReturn('info-drawer', '[data-testid="toolbar-info"]');
    await sleep(300);

    // ⑤ 设置窗
    await focusOn('[data-testid="titlebar-settings"]');
    await click('[data-testid="titlebar-settings"]');
    await waitFor(`document.querySelector('.drawer.settings-dialog')`, '设置窗');
    await sleep(400);
    await scan('settings-drawer');
    await focusRecord('settings', '[data-testid="titlebar-settings"]', '.drawer.settings-dialog', 6);
    await click('[data-testid="settings-close"]');
    await recordReturn('settings', '[data-testid="titlebar-settings"]');
    await sleep(300);

    // ⑤′ 窄窗三档（A-94）：820×680 下基础页、检查器、信息抽屉
    await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 680, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    await scan('narrow-base');
    await focusOn('[data-testid="inspector-toggle"]');
    await click('[data-testid="inspector-toggle"]');
    await sleep(500);
    await scan('narrow-inspector');
    await click('[data-testid="inspector-close"]');
    await sleep(320);
    await click('[data-testid="toolbar-info"]');
    await waitFor(`document.querySelector('.drawer-info')`, '窄窗信息抽屉', 6000);
    await sleep(420);
    await scan('narrow-info-drawer');
    await click('.drawer-mask');
    await sleep(320);
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(420);

    // ⑤″ 强制色两档（A-94）：Windows 高对比度等价媒体特性下基础页与设置窗
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    await sleep(500);
    await scan('forced-colors-base');
    await click('[data-testid="titlebar-settings"]');
    await waitFor(`document.querySelector('.drawer.settings-dialog')`, '强制色设置窗', 6000);
    await sleep(420);
    await scan('forced-colors-settings');
    await click('[data-testid="settings-close"]');
    await sleep(320);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'light' }] });
    await sleep(320);

    // ⑤‴ 规则面板（A-94）：规则链展开时的引用完整性
    for (let i = 0; i < 6; i += 1) {
      if (await evaluate(`Boolean(document.querySelector('[data-testid="add-rule"]'))`)) break;
      await click('[data-testid="open-rules"]');
      await sleep(380);
    }
    await sleep(320);
    await scan('rules-open');
    await click('[data-testid="open-rules"]');
    await sleep(320);

    // ⑥ 批量执行进行态（A-91：主列表此时是否还能被读屏遍历）
    const seed = () => evaluate(`(() => {
      const B = String.fromCharCode(92);
      const st = window.__E2E__;
      const stamp = { size: 2048, modified: 1740000000000, readonly: false, hidden: false, creation: 1735603200000 };
      const dirs = [1, 2, 3].map((i) => 'D:' + B + 'a11y' + B + 'pr' + i);
      const dirMap = {};
      for (const dir of dirs) {
        const kids = [];
        for (let k = 1; k <= 4; k += 1) {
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

    const planName = 'a11y-run';
    const openRules = async () => {
      for (let i = 0; i < 6; i += 1) {
        if (await evaluate(`Boolean(document.querySelector('[data-testid="add-rule"]'))`)) return;
        await click('[data-testid="open-rules"]');
        await sleep(380);
      }
      throw new Error('规则面板没打开');
    };
    const setField = (id, value) => evaluate(`(() => {
      const el = document.querySelector('[data-testid="' + ${JSON.stringify(id)} + '"]');
      if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);

    await openRules();
    if (Number((await evaluate(`(document.querySelector('.rules .panel-title .n')?.textContent || '0').trim()`)) || 0) > 0) {
      await click('[data-testid="clear-rules"]');
      await waitFor(`document.querySelector('[data-testid="rules-clear-apply"]')`, '清空规则确认', 4000);
      await click('[data-testid="rules-clear-apply"]');
      await waitFor(`Number((document.querySelector('.rules .panel-title .n')?.textContent || '0').trim()) === 0`, '规则链清空', 5000);
    }
    if (!(await evaluate(`Boolean(document.querySelector('[data-testid="rule-type-replace"]'))`))) {
      await click('[data-testid="add-rule"]');
      await sleep(340);
    }
    await click('[data-testid="rule-type-replace"]');
    await waitFor(`Number((document.querySelector('.rules .panel-title .n')?.textContent || '0').trim()) === 1`, '一条替换规则', 5000);
    if (!(await evaluate(`Boolean(document.querySelector('[data-testid="replace-find"]'))`))) {
      await click('[data-testid="rule-card"][data-rule-type="replace"]');
      await sleep(340);
    }
    await setField('replace-find', 'f');
    await setField('replace-with', 'r');
    await sleep(260);

    await seed();
    await click('[data-testid="nav-plan"]');
    await waitFor(`document.querySelector('[data-testid="plans-dialog"]')`, '方案库');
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
      await click('[data-testid="plans-delete-apply"]');
      await sleep(260);
    }
    await setField('plans-name', planName);
    await click('[data-testid="plans-save"]');
    await sleep(280);
    await evaluate(`(() => {
      const name = ${JSON.stringify(planName)};
      const item = [...document.querySelectorAll('[data-testid="plans-item"]')]
        .find((n) => (n.querySelector('.plans-item-name')?.textContent || '').trim() === name);
      item?.querySelector('[data-testid="plans-run-dirs"]')?.click();
      return true;
    })()`);
    await waitFor(`document.querySelector('[data-testid="plan-run-dialog"]')`, '跑多目录弹层');
    out.ax.planRunOpenTable = await axOf('[data-testid="file-table"]');
    out.scenes['plan-run-open'] = await evaluate(REF_AUDIT);
    out.scenes['plan-run-open'].main = await evaluate(MAIN_STATE);

    await click('[data-testid="plan-run-pick"]');
    await waitFor(`document.querySelectorAll('.plan-run-dir').length >= 3`, '三条目录', 4000);
    await click('[data-testid="plan-run-scan"]');
    await waitFor(`(() => { const b = document.querySelector('[data-testid="plan-run-apply"]'); return Boolean(b) && !b.disabled; })()`, '预演完成、执行可点', 20000);
    await click('[data-testid="plan-run-apply"]');
    await waitFor(`(() => { const d = document.querySelector('[data-testid="plan-run-dialog"]'); return Boolean(d) && d.getAttribute('aria-busy') === 'true'; })()`, '进入进行态', 8000);
    out.busy = { kind: 'plan-run', at: Date.now() };
    out.scenes['plan-run-busy'] = await evaluate(REF_AUDIT);
    out.scenes['plan-run-busy'].main = await evaluate(MAIN_STATE);
    out.ax.planRunBusyTable = await axOf('[data-testid="file-table"]');
    out.ax.planRunBusyRow = await axOf('.trow');
    out.ax.planRunBusyMain = await axOf('.main');
    out.ax.planRunBusyDialog = await axOf('[data-testid="plan-run-dialog"]');
    await waitFor(`(() => { const rows = [...document.querySelectorAll('[data-testid="plan-run-row"]')]; return rows.length >= 3 && rows.every((r) => r.dataset.error !== '1'); })()`, '执行写完', 25000);
    await sleep(200);
    out.scenes['plan-run-done'] = await evaluate(REF_AUDIT);
    out.scenes['plan-run-done'].main = await evaluate(MAIN_STATE);
    await click('[data-testid="plan-run-close"]');
    await sleep(300);

    // ⑦ 执行遮罩（preview 应用）进行态
    await seed();
    await evaluate(`document.querySelector('[data-testid="add-files"]')?.click()`);
    await sleep(400);
    await click('[data-testid="action-preview"]');
    await waitFor(`document.querySelector('[data-testid="preview-dialog"]')`, '预览窗', 8000);
    await click('[data-testid="action-apply"]');
    await sleep(240);
    await click('[data-testid="action-apply-confirm"]');
    /* 等「进行态真的起来了」再取证：并行跑（verify:all --jobs>1）时那 120ms 常常抢在 inert 落地之前，
       于是拍到的仍是常态树，检查器读成「遮罩没生效」——那是取样早了，不是遮罩坏了。
       判据与 check-a11y 同源：主列表自身或任一祖先带 inert / aria-hidden 才算挡上（inert 挂在兄弟子树上，
       不是 `.main` 自己）。 */
    await waitFor(`(() => { const d = document.querySelector('[data-testid="preview-dialog"]'); const t = document.querySelector('[data-testid="file-table"]'); if (!d || !t) return false; for (let n = t; n; n = n.parentElement) { if (n.hasAttribute && (n.hasAttribute('inert') || n.getAttribute('aria-hidden') === 'true')) return true; } return false; })()`, '预览应用进行态（主列表被挡）', 8000);
    out.scenes['preview-busy'] = await evaluate(REF_AUDIT);
    out.scenes['preview-busy'].main = await evaluate(MAIN_STATE);
    out.ax.previewBusyTable = await axOf('[data-testid="file-table"]');
    out.ax.previewBusyDialog = await axOf('[data-testid="preview-dialog"]');
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    fs.writeFileSync(path.join(OUT, 'a11y.json'), `${JSON.stringify(out, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify({ scenes: Object.keys(out.scenes), findings: out.findings.length, ax: out.ax }, null, 2));
    /* CDP 的 WebSocket 与浏览器子进程有时不会自己收干净，留着会把调用方的批处理链卡在这一步 */
    process.exit(0);
  }
}

main().catch((e) => {
  console.error('FAILED', e.message);
  process.exitCode = 1;
});
