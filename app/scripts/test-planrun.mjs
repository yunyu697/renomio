/**
 * 「一套方案跑多目录」纯逻辑自测：
 * A 段 isRunnableRow 与 applyRows 的候选口径一致；B 段 summarizeRows 四类计数；
 * C 段只读跳过影响 ready/blocked；D 段 toApplyItems 字段映射；
 * E 段 applyOptionsFor 的 roots 归并；F 段 totalOf 汇总；G 段 emptyResult 初值。
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const outDir = path.join(appRoot, 'node_modules', '.cache', 'planrun-test');

buildSync({
  entryPoints: [path.join(appRoot, 'src', 'lib', 'planRun.ts')],
  bundle: true,
  format: 'esm',
  outdir: outDir,
  logLevel: 'silent',
});

const {
  applyOptionsFor, emptyResult, isRunnableRow, summarizeRows, toApplyItems, totalOf,
} = await import(pathToFileURL(path.join(outDir, 'planRun.js')).href);

let pass = 0;
const fail = [];
const check = (name, ok, detail = '') => {
  if (ok) { pass += 1; return; }
  fail.push(`${name}${detail ? ` — ${detail}` : ''}`);
  console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
};

const row = (name, newName, status = 'ready', extra = {}) => ({
  entry: {
    id: `id-${name}`,
    path: `C:\\work\\a\\${name}`,
    name,
    parent: 'C:\\work\\a',
    isDir: false,
    selected: true,
    readonly: false,
    ...extra,
  },
  newName,
  status,
});

// A. isRunnableRow
check('A1 勾选且改名 → 提交', isRunnableRow(row('a.txt', 'A.txt')) === true);
check('A2 未勾选 → 不提交', isRunnableRow({ ...row('a.txt', 'A.txt'), entry: { ...row('a.txt', 'A.txt').entry, selected: false } }) === false);
check('A3 名字没变 → 不提交', isRunnableRow(row('a.txt', 'a.txt')) === false);
check('A4 invalid → 不提交', isRunnableRow(row('a.txt', 'A.txt', 'invalid')) === false);
check('A5 off → 不提交', isRunnableRow(row('a.txt', 'A.txt', 'off')) === false);
check('A6 conflict 仍提交（交给策略）', isRunnableRow(row('a.txt', 'A.txt', 'conflict')) === true);
check('A7 目录也提交', isRunnableRow(row('sub', '子目录', 'ready', { isDir: true })) === true);

// B. summarizeRows
const mixed = [
  row('a.txt', 'A.txt'),
  row('b.txt', 'b.txt'),
  row('c.txt', 'C.txt', 'conflict'),
  row('d.txt', 'D.txt', 'invalid'),
  row('e.txt', 'E.txt', 'off'),
  { ...row('f.txt', 'F.txt'), entry: { ...row('f.txt', 'F.txt').entry, selected: false } },
];
const stat = summarizeRows(mixed, false);
check('B1 total 数全部行', stat.total === 6, String(stat.total));
check('B2 selected 只数勾选', stat.selected === 5, String(stat.selected));
check('B3 ready 含冲突行', stat.ready === 2, String(stat.ready));
check('B4 unchanged 单列', stat.unchanged === 1, String(stat.unchanged));
check('B5 conflict 单列', stat.conflict === 1, String(stat.conflict));
check('B6 blocked 含 invalid 与 off', stat.blocked === 2, String(stat.blocked));

// C. 只读跳过
const ro = [row('r.txt', 'R.txt', 'ready', { readonly: true }), row('s.txt', 'S.txt')];
check('C1 开启只读跳过 → ready 只剩 1', summarizeRows(ro, true).ready === 1);
check('C2 只读行落进 blocked', summarizeRows(ro, true).blocked === 1);
check('C3 关闭只读跳过 → ready 为 2', summarizeRows(ro, false).ready === 2);

// D. toApplyItems
const items = toApplyItems(mixed);
check('D1 只保留可提交行（ready + conflict）', items.length === 2, String(items.length));
check('D2 字段映射完整', items[0].source === 'C:\\work\\a\\a.txt' && items[0].targetName === 'A.txt' && items[0].isDir === false);
check('D3 保留 id', items[0].id === 'id-a.txt');
check('D4 冲突行也在提交清单里', items.some((it) => it.targetName === 'C.txt'));

// E. applyOptionsFor
const roots = applyOptionsFor(mixed, 'skip', true, false);
check('E1 roots 去重', roots.roots.length === 1, JSON.stringify(roots.roots));
check('E2 策略与开关透传', roots.policy === 'skip' && roots.skipReadonly === true && roots.windowsSafe === false);

// F. totalOf
const total = totalOf([
  { ...emptyResult('C:\\a', stat), applied: 2, skipped: 1, failed: 0, batch: '1-000' },
  { ...emptyResult('C:\\b', stat), error: 'denied' },
]);
check('F1 出错目录不计入 dirs', total.dirs === 1, String(total.dirs));
check('F2 出错目录单独计数', total.failedDirs === 1);
check('F3 applied 累加', total.applied === 2);
check('F4 ready 累加', total.ready === 4, String(total.ready));

// G. emptyResult
const blank = emptyResult('C:\\z', { total: 3, selected: 2, ready: 1, unchanged: 1, conflict: 0, blocked: 0 });
check('G1 带上目录与统计', blank.dir === 'C:\\z' && blank.ready === 1);
check('G2 执行字段初始为零', blank.applied === 0 && blank.skipped === 0 && blank.failed === 0 && blank.batch === '' && blank.error === '');

console.log(`\n方案跑多目录：${pass} 通过 / ${fail.length} 失败`);
if (fail.length) process.exit(1);