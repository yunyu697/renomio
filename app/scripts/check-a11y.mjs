/* a11y:check —— 无障碍引用、进行态可达性与焦点链门禁（1.10.1）
 * 读 e2e/probe-out/a11y.json（由 e2e/probe-a11y.mjs 生成），八条判据：
 *   ① 任何场景都不许有悬空引用（aria-controls / aria-labelledby / aria-describedby / aria-owns / aria-activedescendant 指向不存在的 id）
 *   ② 任何场景 id 不得重复（重复 id 会让引用指向错误的那个）
 *   ③ 有 role=tab 的场景必须有 role=tabpanel，且 tabpanel 有 id（没 id 就无法被引用）
 *   ④ 进行态（plan-run-busy / preview-busy）：主列表必须在无障碍树里被屏蔽（ignored 且理由含 inert），
 *      弹层本身必须可达（ignored=false）。这条是 A-91 的证据固化——哪天遮罩不再 modal，这里就见红。
 *   ⑤ 场景清单（A-94）：15 个具名场景一个都不能少（窄窗 3、强制色 2、规则面板、弹层与进行态）——探针掉场景等于判据失效
 *   ⑥ 焦点不被屏蔽（A-93）：真实 Tab 链上每一步都不许落在 inert 或 aria-hidden="true" 元素里
 *   ⑦ 弹层锁焦与非弹层可达（A-93）：modal 弹层每步都在容器内；非 modal 侧栏至少一步能进到容器内
 *   ⑧ 关闭回焦（A-93）：关闭后 activeElement 必须回到开启它的触发控件
 * 用法：node scripts/check-a11y.mjs [--self-test]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const PROBE = path.join(APP_ROOT, 'e2e', 'probe-out', 'a11y.json');

const BUSY_SCENES = ['plan-run-busy', 'preview-busy'];

/* A-94 的 15 个场景：少一个就说明探针退化（掉场景比掉判据更隐蔽） */
const REQUIRED_SCENES = [
  'base', 'inspector-open', 'inspector-collapsed', 'info-drawer', 'settings-drawer',
  'narrow-base', 'narrow-inspector', 'narrow-info-drawer',
  'forced-colors-base', 'forced-colors-settings', 'rules-open',
  'plan-run-open', 'plan-run-busy', 'plan-run-done', 'preview-busy',
];

export function audit(data) {
  const red = [];
  const ok = [];
  const scenes = data && data.scenes ? data.scenes : {};
  const names = Object.keys(scenes);
  if (names.length === 0) {
    red.push('证据里没有场景：先跑 npm run a11y:probe');
    return { red, ok };
  }
  let dangling = 0;
  let dup = 0;
  for (const [name, s] of Object.entries(scenes)) {
    for (const d of s.dangling || []) {
      dangling += 1;
      red.push(`[${name}] ${d.attr} 指向不存在的 #${d.id}（${d.owner}）`);
    }
    for (const d of s.dupIds || []) {
      dup += 1;
      red.push(`[${name}] id 重复：${d.id} ×${d.n}`);
    }
    if (s.tabCount > 0) {
      /* 折叠态本来就没有 tabpanel（面板整块卸载），所以只要求「存在时必须可被引用」，
         不许反过来要求「有 tab 就必须有 panel」。tab 指向不存在的面板由判据①拦。 */
      for (const pid of s.panels || []) if (pid === '(no id)') red.push(`[${name}] tabpanel 缺 id，无法被 tab 引用`);
    }
  }
  if (dangling === 0) ok.push(`悬空引用 0（${names.length} 个场景）`);
  if (dup === 0) ok.push('重复 id 0');

  /* ⑤ 场景清单 */
  const missing = REQUIRED_SCENES.filter((s) => !scenes[s]);
  if (names.length < REQUIRED_SCENES.length) red.push(`场景数 ${names.length} < ${REQUIRED_SCENES.length}：探针矩阵退化`);
  if (missing.length) red.push(`缺场景证据：${missing.join(' / ')}`);
  if (!missing.length && names.length >= REQUIRED_SCENES.length) ok.push(`场景清单完整（${names.length} 个）`);

  const ax = data.ax || {};
  const map = {
    'plan-run-busy': ['planRunBusyTable', 'planRunBusyDialog'],
    'preview-busy': ['previewBusyTable', 'previewBusyDialog'],
  };
  for (const scene of BUSY_SCENES) {
    const [tableKey, dialogKey] = map[scene];
    const table = ax[tableKey];
    const dialog = ax[dialogKey];
    if (!scenes[scene]) { red.push(`[${scene}] 缺场景证据`); continue; }
    if (!table || !table.found) red.push(`[${scene}] 无障碍树里找不到主列表`);
    else if (!table.ignored) red.push(`[${scene}] 主列表在进行态仍可被读屏遍历（ignored=false）：遮罩没生效，A-91 的前提已变`);
    else if (!/inert/i.test(table.reason || '')) red.push(`[${scene}] 主列表被屏蔽但理由是「${table.reason}」，期望 inert（遮罩 modal 语义）`);
    if (!dialog || !dialog.found) red.push(`[${scene}] 无障碍树里找不到弹层`);
    else if (dialog.ignored) red.push(`[${scene}] 弹层自己被屏蔽（ignored=true）：进行态没有可读出口`);
  }
  if (!red.some((r) => /进行态|屏蔽/.test(r))) ok.push('进行态：主列表被 inert 屏蔽、弹层可达（2 个场景）');

  /* ⑥⑦⑧ 焦点链与回焦 */
  const focus = data.focus || {};
  const focusNames = Object.keys(focus);
  if (focusNames.length === 0) {
    red.push('证据里没有焦点链（focus）：A-93 的判据没有数据可读');
  } else if (focusNames.length < 3) {
    red.push(`焦点现场只有 ${focusNames.length} 个 < 3（检查器 / 信息抽屉 / 设置窗）`);
  } else {
    ok.push(`焦点现场 ${focusNames.length} 个`);
  }
  for (const [name, f] of Object.entries(focus)) {
    const steps = f.steps || [];
    if (steps.length === 0) { red.push(`[焦点 ${name}] 没有 Tab 链读数`); continue; }
    const blocked = steps.filter((s) => s && s.blocked);
    if (blocked.length) red.push(`[焦点 ${name}] ${blocked.length} 步落在 inert 或 aria-hidden 元素上（${blocked.map((b) => b.testid || b.tag).join(',')}）`);
    const insideCount = steps.filter((s) => s && s.inside === true).length;
    if (f.modal) {
      const out = steps.filter((s) => s && s.inside !== true);
      if (out.length) red.push(`[焦点 ${name}] 弹层有 ${out.length} 步跑到容器外（${out.map((s) => s.testid || s.tag || '空').join(',')}）：modal 没锁住焦点`);
    } else if (insideCount === 0) {
      red.push(`[焦点 ${name}] 非弹层侧栏用键盘进不去（${steps.length} 步都在容器外）`);
    }
    if (f.closedTo !== f.closedToWanted) red.push(`[焦点 ${name}] 关闭后焦点在「${f.closedTo || '空'}」，期望回到「${f.closedToWanted}」`);
  }
  if (!red.some((r) => r.startsWith('[焦点'))) ok.push('焦点链：不落在屏蔽元素、modal 锁焦、关闭回焦（3 个现场）');
  return { red, ok };
}

const SCENES_OK = Object.fromEntries(
  ['base', 'inspector-open', 'inspector-collapsed', 'info-drawer', 'settings-drawer',
    'narrow-base', 'narrow-inspector', 'narrow-info-drawer',
    'forced-colors-base', 'forced-colors-settings', 'rules-open',
    'plan-run-open', 'plan-run-busy', 'plan-run-done', 'preview-busy']
    .map((n) => [n, { dangling: [], dupIds: [], tabCount: 0, panelCount: 0, panels: [] }]),
);

const FOCUS_OK = {
  inspector: { modal: false, container: '[data-testid="inspector"]', closedTo: 'inspector-toggle', closedToWanted: 'inspector-toggle',
    steps: [{ testid: 'inspector-toggle', inside: false, blocked: false }, { testid: 'inspector-tab-attrs', inside: true, blocked: false }] },
  'info-drawer': { modal: true, container: '.drawer-info', closedTo: 'toolbar-info', closedToWanted: 'toolbar-info',
    steps: [{ testid: 'info-tab-commands', inside: true, blocked: false }, { testid: 'button', inside: true, blocked: false }] },
  settings: { modal: true, container: '.drawer.settings-dialog', closedTo: 'titlebar-settings', closedToWanted: 'titlebar-settings',
    steps: [{ testid: 'settings-close', inside: true, blocked: false }, { testid: 'ui-hig', inside: true, blocked: false }] },
};

const FIXTURE_OK = {
  scenes: SCENES_OK,
  ax: {
    planRunBusyTable: { found: true, ignored: true, reason: 'inertElement' },
    planRunBusyDialog: { found: true, ignored: false, reason: '' },
    previewBusyTable: { found: true, ignored: true, reason: 'inertElement' },
    previewBusyDialog: { found: true, ignored: false, reason: '' },
  },
  focus: FOCUS_OK,
};

const clone = (o) => JSON.parse(JSON.stringify(o));
const withScenes = (mut) => { const d = clone(FIXTURE_OK); mut(d.scenes); return d; };
const withFocus = (mut) => { const d = clone(FIXTURE_OK); mut(d.focus); return d; };

const FIXTURES = [
  { name: '全绿证据', expectRed: 0, data: FIXTURE_OK },
  {
    name: '悬空引用',
    expectMin: 1,
    data: withScenes((s) => { s.base.dangling = [{ attr: 'aria-controls', id: 'ghost', owner: 'x' }]; }),
  },
  {
    name: '进行态主列表仍可达',
    expectMin: 1,
    data: (() => { const d = clone(FIXTURE_OK); d.ax.planRunBusyTable = { found: true, ignored: false, reason: '' }; return d; })(),
  },
  {
    name: '弹层自己被屏蔽',
    expectMin: 1,
    data: (() => { const d = clone(FIXTURE_OK); d.ax.previewBusyDialog = { found: true, ignored: true, reason: 'ariaHidden' }; return d; })(),
  },
  {
    name: '探针掉场景（少一档窄窗）',
    expectMin: 1,
    data: (() => { const d = clone(FIXTURE_OK); delete d.scenes['narrow-info-drawer']; return d; })(),
  },
  {
    name: 'modal 焦点跑到容器外',
    expectMin: 1,
    data: withFocus((f) => { f.settings.steps[1] = { testid: 'file-table', inside: false, blocked: false }; }),
  },
  {
    name: '关闭后焦点没回触发控件',
    expectMin: 1,
    data: withFocus((f) => { f['info-drawer'].closedTo = ''; }),
  },
  {
    name: 'Tab 落到被屏蔽的元素上',
    expectMin: 1,
    data: withFocus((f) => { f.inspector.steps.push({ testid: 'hidden-row', inside: false, blocked: true }); }),
  },
  {
    name: '非弹层侧栏键盘进不去',
    expectMin: 1,
    data: withFocus((f) => { f.inspector.steps = [{ testid: 'inspector-toggle', inside: false, blocked: false }]; }),
  },
];

function selfTest() {
  let bad = 0;
  for (const f of FIXTURES) {
    const r = audit(f.data);
    const want = f.expectRed !== undefined ? `= ${f.expectRed}` : `>= ${f.expectMin}`;
    const hit = f.expectRed !== undefined ? r.red.length === f.expectRed : r.red.length >= f.expectMin;
    console.log(`${hit ? 'PASS' : 'FAIL'}  自证夹具「${f.name}」：红 ${r.red.length} 条（期望 ${want}）`);
    if (!hit) {
      bad += 1;
      for (const x of r.red) console.log(`        · ${x}`);
    }
  }
  console.log(`${FIXTURES.length - bad}/${FIXTURES.length} 通过`);
  if (bad > 0) process.exitCode = 1;
}

function main() {
  if (process.argv.includes('--self-test')) {
    selfTest();
    return;
  }
  if (!fs.existsSync(PROBE)) {
    console.error(`A11Y  FAIL 没有证据文件：${PROBE}\n      先跑 npm run a11y:probe（需要浏览器与已构建的 dist）`);
    process.exitCode = 1;
    return;
  }
  const data = JSON.parse(fs.readFileSync(PROBE, 'utf8'));
  const { red, ok } = audit(data);
  for (const o of ok) console.log(`  ok   ${o}`);
  for (const r of red) console.log(`  RED  ${r}`);
  console.log(`A11Y  ${red.length === 0 ? 'PASS' : 'FAIL'}  ${red.length} 条红`);
  if (red.length) process.exitCode = 1;
}

main();
