// 1.3.10 规则链两态实测：无头 Edge + vite preview，按真实视口取值验收
import fs from 'node:fs';
import path from 'node:path';
import { connect, sleep } from './cdp.mjs';

const OUT = process.env.VERIFY_OUT || path.join(process.cwd(), 'verify-out');
const cdp = await connect({ port: process.env.CDP_PORT || '9455' });

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' · ' + extra : ''}`);
};

const state = () => cdp.evaluate(`(() => {
  const peek = document.querySelector('[data-testid="rules-peek"]');
  const panel = document.querySelector('[data-testid="rules-peek-panel"]');
  const docked = document.querySelector('.panes > .rules');
  const ring = panel ? getComputedStyle(panel).boxShadow : '';
  return {
    peekOpen: peek?.getAttribute('data-open') || 'none',
    peekExists: Boolean(peek),
    panel: Boolean(panel),
    docked: Boolean(docked),
    pin: document.querySelector('[data-testid="pin-rules"]')?.getAttribute('aria-pressed') || '',
    toolbarRules: Boolean(document.querySelector('[data-testid="hig-rules-open"]')),
    collapseBtn: Boolean(document.querySelector('[data-testid="collapse-rules"]')),
    hint: Boolean(document.querySelector('[data-testid="rules-edge-hint"]')),
    focusInside: panel ? panel.matches(':focus-within') : false,
    hasRing: /inset/.test(ring),
    panelWidth: panel ? Math.round(panel.getBoundingClientRect().width) : 0,
    panelRight: panel ? Math.round(panel.getBoundingClientRect().right) : 0,
    viewport: window.innerWidth,
  };
})()`);

const mouseTo = (x, y) => cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 0 });
const clickAt = async (testid) => {
  const box = await cdp.evaluate(`(() => { const el = document.querySelector('[data-testid="${testid}"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!box) throw new Error('找不到 ' + testid);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1, buttons: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1, buttons: 0 });
};

await cdp.waitFor(`Boolean(document.querySelector('[data-testid="add-files"]'))`, '应用就绪', 20000);

// 把一次性引导复位，按首次启动的口径验收
const rawSettings = await cdp.evaluate(`localStorage.getItem('rename-studio.settings')`);
const env = JSON.parse(rawSettings);
const holder = env.state ? 'state' : 'data';
env[holder].rulesEdgeHintSeen = false;
await cdp.evaluate(`localStorage.setItem('rename-studio.settings', ${JSON.stringify(JSON.stringify(env))})`);
await cdp.reload();
await sleep(600);

let s = await state();
check('列表头不再有「规则链 N」按钮', !s.toolbarRules);
check('面板内不再有收起按钮', !s.collapseBtn);
check('未固定时浮层存在且初始收起', s.peekExists && s.peekOpen === 'false', `peek=${s.peekOpen}`);
check('首次启动显示一次性引导', s.hint);
check('初始不占用分栏', !s.docked);

// 贴右缘 → 延迟后浮出
const { width, height } = await cdp.evaluate(`({ width: window.innerWidth, height: window.innerHeight })`);
await mouseTo(width - 3, Math.round(height / 2));
await sleep(120);
const early = await state();
await sleep(260);
s = await state();
check('贴边 120ms 内不抢着弹出', early.peekOpen === 'false', `t=${early.peekOpen}`);
check('贴边后约 160ms 浮层展开', s.peekOpen === 'true' && s.panel, `open=${s.peekOpen}`);
check('浮层贴右缘、宽 400', s.panelRight === s.viewport && s.panelWidth === 400, `w=${s.panelWidth} right=${s.panelRight}/${s.viewport}`);
check('鼠标悬停不显示焦点环', !s.hasRing);
// 鼠标打开后再点进面板内部：焦点环依然不出现
await cdp.evaluate(`document.querySelector('[data-testid="rules-peek-panel"] .rules-add')?.focus()`);
await sleep(220);
s = await state();
check('鼠标态点进面板不描焦点环', s.focusInside && !s.hasRing);
await cdp.shot('1310-peek-hover');

// 移开指针 → 延迟折叠
await mouseTo(Math.round(width / 2), Math.round(height / 2));
await sleep(200);
const midLeave = await state();
await sleep(420);
s = await state();
check('离开 200ms 内不立刻收', midLeave.peekOpen === 'true');
check('离开后约 420ms 自动折叠', s.peekOpen === 'false' || !s.panel, `open=${s.peekOpen}`);

// 键盘热区获焦 → 展开 + 焦点环
await cdp.evaluate(`document.querySelector('[data-testid="rules-edge"]').focus()`);
await sleep(300);
s = await state();
check('热区获焦后浮层展开', s.peekOpen === 'true');
check('浮层内获得焦点', s.focusInside);
check('焦点环出现（accent 内描边）', s.hasRing);
await cdp.shot('1310-peek-focus');

// 钉住 → 常驻分栏
await clickAt('pin-rules');
await sleep(400);
s = await state();
check('锁定后 aria-pressed=true', s.pin === 'true', `pin=${s.pin}`);
check('锁定后成为常驻分栏', s.docked);
check('锁定后浮层让位', !s.peekExists || s.peekOpen === 'false');
await cdp.shot('1310-pinned');

// 解除固定 → 回到自动折叠态
await clickAt('pin-rules');
await sleep(400);
s = await state();
check('取消固定后分栏消失', !s.docked);
check('取消固定后浮层回到收起', s.peekExists && s.peekOpen === 'false');

// 快捷键：默认未绑定
const binding = await cdp.evaluate(`JSON.parse(localStorage.getItem('rename-studio.settings') || '{"data":{}}').data.shortcuts.toggleRules ?? 'missing'`);
check('规则链快捷键默认未绑定', binding === '', `value=${JSON.stringify(binding)}`);

fs.writeFileSync(path.join(OUT, '1310-rules-two-state.json'), JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
cdp.close();
if (failed.length) process.exitCode = 1;
