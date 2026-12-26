/* a11y:check —— 无障碍引用与进行态可达性门禁（1.10.0）
 * 读 e2e/probe-out/a11y.json（由 e2e/probe-a11y.mjs 生成），四条判据：
 *   ① 任何场景都不许有悬空引用（aria-controls / aria-labelledby / aria-describedby / aria-owns / aria-activedescendant 指向不存在的 id）
 *   ② 任何场景 id 不得重复（重复 id 会让引用指向错误的那个）
 *   ③ 有 role=tab 的场景必须有 role=tabpanel，且 tabpanel 有 id（没 id 就无法被引用）
 *   ④ 进行态（plan-run-busy / preview-busy）：主列表必须在无障碍树里被屏蔽（ignored 且理由含 inert），
 *      弹层本身必须可达（ignored=false）。这条是 A-91 的证据固化——哪天遮罩不再 modal，这里就见红。
 * 用法：node scripts/check-a11y.mjs [--self-test]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const PROBE = path.join(APP_ROOT, 'e2e', 'probe-out', 'a11y.json');

const BUSY_SCENES = ['plan-run-busy', 'preview-busy'];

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
  return { red, ok };
}

const FIXTURE_OK = {
  scenes: {
    base: { dangling: [], dupIds: [], tabCount: 0, panelCount: 0, panels: [] },
    'plan-run-busy': { dangling: [], dupIds: [], tabCount: 0, panelCount: 0, panels: [] },
    'preview-busy': { dangling: [], dupIds: [], tabCount: 0, panelCount: 0, panels: [] },
  },
  ax: {
    planRunBusyTable: { found: true, ignored: true, reason: 'inertElement' },
    planRunBusyDialog: { found: true, ignored: false, reason: '' },
    previewBusyTable: { found: true, ignored: true, reason: 'inertElement' },
    previewBusyDialog: { found: true, ignored: false, reason: '' },
  },
};

const FIXTURES = [
  { name: '全绿证据', expectRed: 0, data: FIXTURE_OK },
  {
    name: '悬空引用',
    expectRed: 1,
    data: { ...FIXTURE_OK, scenes: { ...FIXTURE_OK.scenes, base: { ...FIXTURE_OK.scenes.base, dangling: [{ attr: 'aria-controls', id: 'ghost', owner: 'x' }] } } },
  },
  {
    name: '进行态主列表仍可达',
    expectRed: 1,
    data: { ...FIXTURE_OK, ax: { ...FIXTURE_OK.ax, planRunBusyTable: { found: true, ignored: false, reason: '' } } },
  },
  {
    name: '弹层自己被屏蔽',
    expectRed: 1,
    data: { ...FIXTURE_OK, ax: { ...FIXTURE_OK.ax, previewBusyDialog: { found: true, ignored: true, reason: 'ariaHidden' } } },
  },
];

function selfTest() {
  let bad = 0;
  for (const f of FIXTURES) {
    const r = audit(f.data);
    const hit = r.red.length === f.expectRed;
    console.log(`${hit ? 'PASS' : 'FAIL'}  自证夹具「${f.name}」：红 ${r.red.length} 条（期望 ${f.expectRed}）`);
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
