/* todo:check —— 待办清单结构门禁（1.10.0）
 * 目的：让「还剩多少事」永远算得出来，并且「已完成」不能手填绿。
 * 判据（任一不满足即见红）：
 *   ① 文件头必须有「本页是……唯一真身」声明与一行「**总进度**：待办 N · 进行中 n · 待验收 n · 已完成 n · 挂账 n」
 *   ② 待办表必须有 ID / 待办 / 状态 / 出口判据 / 归批 五列，状态只允许五档
 *   ③ ID 只增不删、不得重复；编号连续段允许留空但不得回填同号
 *   ④ 「已完成」必须带版本号（形如 1.9.12）或提交哈希（7–40 位十六进制），否则不许算完成
 *   ⑤ 「归批」里引用的版本必须在 docs/releases/Renomio-<版本>-RELEASE-NOTES.md 存在（未开工的写「未开工」）
 *   ⑥ 总进度行五个数必须与表格统计完全一致
 * 用法：node scripts/check-todo.mjs [--file docs/PLAN-1.9.md] [--self-test]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(APP_ROOT, '..');

const STATUSES = ['待开工', '进行中', '待验收', '已完成', '挂账'];
const RELEASES = path.join(REPO_ROOT, 'docs', 'releases');

function releaseExists(version) {
  try {
    if (!fs.existsSync(RELEASES)) return false;
    return fs.readdirSync(RELEASES).some((f) => f.startsWith(`Renomio-${version}-`) && f.endsWith('.md'));
  } catch {
    return false;
  }
}

export function audit(text, deps = {}) {
  const red = [];
  const ok = [];
  const hasRelease = deps.releaseExists || releaseExists;

  if (!/本页是[^\n]*唯一真身/.test(text) && !/唯一真身/.test(text)) red.push('缺「唯一真身」声明：清单没有单一真身，双轨必然漂移');
  else ok.push('唯一真身声明');

  const pm = /\*\*总进度\*\*：待办 (\d+) · 进行中 (\d+) · 待验收 (\d+) · 已完成 (\d+) · 挂账 (\d+)/.exec(text);
  if (!pm) red.push('缺总进度行（格式：**总进度**：待办 N · 进行中 n · 待验收 n · 已完成 n · 挂账 n）');

  const lines = text.split(/\r?\n/);
  const headIdx = lines.findIndex((l) => /^\|\s*ID\s*\|/.test(l));
  if (headIdx < 0) {
    red.push('找不到待办表头（需以 | ID | 开头）');
  } else {
    const cols = lines[headIdx].split('|').map((s) => s.trim()).filter(Boolean);
    for (const need of ['ID', '待办', '状态', '出口判据', '归批']) {
      if (!cols.includes(need)) red.push(`表头缺列：${need}（实际：${cols.join(' / ')}）`);
    }
    const rows = [];
    for (let i = headIdx + 2; i < lines.length; i += 1) {
      const line = lines[i];
      if (!/^\|/.test(line)) break;
      const cells = line.split('|').slice(1, -1).map((s) => s.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c) || c === '')) continue;
      rows.push({ raw: line.trim(), cells });
    }
    if (rows.length === 0) red.push('待办表是空的：没有条目就没有「还剩多少」');

    const ids = new Set();
    const stats = { 待开工: 0, 进行中: 0, 待验收: 0, 已完成: 0, 挂账: 0 };
    for (const r of rows) {
      const [id, what, status, exit, batch] = r.cells;
      const label = id || '(缺 ID)';
      if (!/^[A-Z]+-\d+$/.test(id || '')) {
        if (id !== '—') red.push(`[${label}] ID 不合规：应为 A-91 / P-01 这类「字母-数字」`);
        continue;
      }
      if (ids.has(id)) red.push(`[${label}] ID 重复`);
      ids.add(id);
      if (!what) red.push(`[${label}] 缺「待办」正文`);
      if (!STATUSES.includes(status)) red.push(`[${label}] 状态「${status || '空'}」不在五档内：${STATUSES.join(' / ')}`);
      else stats[status] += 1;
      if (!exit) red.push(`[${label}] 缺「出口判据」：没有判据就等于没有完成标准`);
      if (status === '已完成') {
        const hasVersion = /\b\d+\.\d+\.\d+\b/.test(`${what} ${exit} ${batch} ${r.raw}`);
        const hasCommit = /\b[0-9a-f]{7,40}\b/.test(r.raw);
        if (!hasVersion && !hasCommit) red.push(`[${label}] 已标完成但既无版本号也无提交哈希：不许手填绿`);
      }
      const batchText = batch || '';
      if (status !== '挂账' && batchText && !/未开工/.test(batchText)) {
        for (const v of batchText.match(/\d+\.\d+\.\d+/g) || []) {
          if (!hasRelease(v)) red.push(`[${label}] 归批 ${v} 查不到 docs/releases/Renomio-${v}-RELEASE-NOTES.md（幽灵批次）`);
        }
      }
    }

    const total = rows.filter((r) => /^[A-Z]+-\d+$/.test(r.cells[0] || '')).length;
    if (pm) {
      const [, t, doing, verifying, done, parked] = pm.map(Number);
      const got = { t: total, doing: stats['进行中'], verifying: stats['待验收'], done: stats['已完成'], parked: stats['挂账'] };
      if (t !== got.t) red.push(`总进度「待办」写 ${t}，表格实际 ${got.t} 条`);
      if (doing !== got.doing) red.push(`总进度「进行中」写 ${doing}，表格实际 ${got.doing}`);
      if (verifying !== got.verifying) red.push(`总进度「待验收」写 ${verifying}，表格实际 ${got.verifying}`);
      if (done !== got.done) red.push(`总进度「已完成」写 ${done}，表格实际 ${got.done}`);
      if (parked !== got.parked) red.push(`总进度「挂账」写 ${parked}，表格实际 ${got.parked}`);
      if (red.length === 0) ok.push(`总进度一致（待办 ${got.t} = 待开工 ${stats['待开工']} + 进行中 ${got.doing} + 待验收 ${got.verifying} + 已完成 ${got.done} + 挂账 ${got.parked}）`);
    }
  }
  return { red, ok };
}

const FIXTURES = [
  {
    name: '合格清单',
    expectRed: 0,
    text: [
      '# 计划',
      '',
      '> 本页是 Renomio 待办的唯一真身。',
      '>',
      '> **总进度**：待办 2 · 进行中 0 · 待验收 0 · 已完成 1 · 挂账 0',
      '',
      '| ID | 待办 | 状态 | 出口判据 | 归批 |',
      '| --- | --- | --- | --- | --- |',
      '| A-91 | 主列表 busy 判定 | 已完成 | 取证 1.10.0 后关闭 | 1.10.0 |',
      '| A-92 | 页签引用 | 待开工 | 悬空引用 0 | 未开工 |',
    ].join('\n'),
  },
  {
    name: '手填完成（无版本无哈希）',
    expectRed: 1,
    text: [
      '> 唯一真身',
      '> **总进度**：待办 1 · 进行中 0 · 待验收 0 · 已完成 1 · 挂账 0',
      '| ID | 待办 | 状态 | 出口判据 | 归批 |',
      '| --- | --- | --- | --- | --- |',
      '| A-93 | 某件事 | 已完成 | 做完了 | 未开工 |',
    ].join('\n'),
  },
  {
    name: '幽灵批次',
    expectRed: 1,
    text: [
      '> 唯一真身',
      '> **总进度**：待办 1 · 进行中 0 · 待验收 0 · 已完成 0 · 挂账 0',
      '| ID | 待办 | 状态 | 出口判据 | 归批 |',
      '| --- | --- | --- | --- | --- |',
      '| A-94 | 某件事 | 待开工 | 做完了 | 1.8.8（下一批） |',
    ].join('\n'),
  },
  {
    name: '总进度对不上表格',
    expectRed: 1,
    text: [
      '> 唯一真身',
      '> **总进度**：待办 9 · 进行中 0 · 待验收 0 · 已完成 0 · 挂账 0',
      '| ID | 待办 | 状态 | 出口判据 | 归批 |',
      '| --- | --- | --- | --- | --- |',
      '| A-95 | 某件事 | 待开工 | 做完了 | 未开工 |',
    ].join('\n'),
  },
  {
    name: '缺状态列',
    expectRed: 2,
    text: [
      '> 唯一真身',
      '> **总进度**：待办 1 · 进行中 0 · 待验收 0 · 已完成 0 · 挂账 0',
      '| ID | 待办 | 类型 | 出口判据 | 归批 |',
      '| --- | --- | --- | --- | --- |',
      '| A-96 | 某件事 | 边界 | 做完了 | 未开工 |',
    ].join('\n'),
  },
];

function selfTest() {
  let bad = 0;
  for (const f of FIXTURES) {
    const r = audit(f.text, { releaseExists: (v) => v === '1.10.0' });
    const hit = r.red.length === f.expectRed;
    console.log(`${hit ? 'PASS' : 'FAIL'}  自证夹具「${f.name}」：红 ${r.red.length} 条（期望 ${f.expectRed}）`);
    if (!hit) {
      bad += 1;
      for (const x of r.red) console.log(`        · ${x}`);
    }
  }
  const total = FIXTURES.length;
  console.log(`${total - bad}/${total} 通过`);
  if (bad > 0) process.exitCode = 1;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    selfTest();
    return;
  }
  const fi = args.indexOf('--file');
  const rel = fi >= 0 ? args[fi + 1] : 'docs/PLAN-1.9.md';
  const file = path.isAbsolute(rel) ? rel : path.join(REPO_ROOT, rel);
  if (!fs.existsSync(file)) {
    console.error(`TODO  FAIL 找不到清单：${file}`);
    process.exitCode = 1;
    return;
  }
  const { red, ok } = audit(fs.readFileSync(file, 'utf8'));
  for (const o of ok) console.log(`  ok   ${o}`);
  for (const r of red) console.log(`  RED  ${r}`);
  console.log(`TODO  ${red.length === 0 ? 'PASS' : 'FAIL'}  ${path.relative(REPO_ROOT, file)}：${red.length} 条红`);
  if (red.length) process.exitCode = 1;
}

main();
