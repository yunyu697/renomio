/**
 * 规则链输入历史自测：纯逻辑，不依赖窗口。
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const outfile = path.join(here, '..', 'node_modules', '.cache', 'rule-history-test.mjs');
buildSync({
  entryPoints: [path.join(here, '..', 'src', 'lib', 'history.ts')],
  bundle: true,
  format: 'esm',
  outfile,
  logLevel: 'silent',
});
const startupOutfile = path.join(here, '..', 'node_modules', '.cache', 'startup-rules-test.mjs');
buildSync({
  entryPoints: [path.join(here, '..', 'src', 'lib', 'rules.ts')],
  bundle: true,
  format: 'esm',
  outfile: startupOutfile,
  logLevel: 'silent',
});
const blankOutfile = path.join(here, '..', 'node_modules', '.cache', 'startup-blank-test.mjs');
buildSync({
  entryPoints: [path.join(here, '..', 'src', 'lib', 'startupRules.ts')],
  bundle: true,
  format: 'esm',
  outfile: blankOutfile,
  logLevel: 'silent',
});
const {
  HISTORY_DEFAULT_LIMIT, HISTORY_MAX_LIMIT, HISTORY_MIN_LIMIT,
  applyHistoryLimit, clampHistoryLimit, emptyHistory, normalizeHistory,
  pushHistoryEntry, removeHistoryEntry, truncateHistory,
} = await import(pathToFileURL(outfile).href);
const { normalizeRules } = await import(pathToFileURL(startupOutfile).href);
const { blankStartupRuleInputs } = await import(pathToFileURL(blankOutfile).href);

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

// 1. 默认上限与范围
check('默认上限 50', HISTORY_DEFAULT_LIMIT === 50);
check('下限 10', HISTORY_MIN_LIMIT === 10);
check('上限 200', HISTORY_MAX_LIMIT === 200);
check('clamp(5) → 10', clampHistoryLimit(5) === 10);
check('clamp(500) → 200', clampHistoryLimit(500) === 200);
check('clamp(NaN) → 50', clampHistoryLimit(Number.NaN) === 50);

// 2. 记录与去重
const a = pushHistoryEntry([], '  photo  ', 50);
check('空白值不记录', pushHistoryEntry([], '   ', 50).length === 0);
check('前后空白被裁剪', a[0] === 'photo');
const b = pushHistoryEntry(['x', 'y'], 'y', 50);
check('重复内容提到最前、不堆叠', b.join(',') === 'y,x', b.join(','));
const c = pushHistoryEntry(['a', 'b', 'c'], 'd', 50);
check('新内容插到最前', c.join(',') === 'd,a,b,c');

// 3. 超限淘汰最旧
const words = Array.from({ length: 60 }, (_, i) => `v${i}`);
const capped = pushHistoryEntry(words, 'newest', 50);
check('超限后长度 = 上限', capped.length === 50);
check('最旧被淘汰', !capped.includes('v59'));
check('最新在最前', capped[0] === 'newest');

// 4. 单条删除
const removed = removeHistoryEntry(['a', 'b', 'c'], 'b');
check('单条删除只删目标', removed.join(',') === 'a,c');
check('删除不存在的内容不变', removeHistoryEntry(['a'], 'z').join(',') === 'a');

// 5. 上限调小：每个字段保留最新 N 条
const big = {
  version: 1,
  limit: 50,
  fields: {
    'replace.find': Array.from({ length: 50 }, (_, i) => `f${i}`),
    'replace.replace': ['only'],
        empty: [],
  },
};
const shrunk = applyHistoryLimit(big, 10);
check('调小后每个字段长度 ≤ 10', shrunk.fields['replace.find'].length === 10);
check('保留的是最新 10 条', shrunk.fields['replace.find'][0] === 'f0' && shrunk.fields['replace.find'][9] === 'f9');
check('短字段不受影响', shrunk.fields['replace.replace'].join(',') === 'only');
check('空字段被丢弃', !('empty' in shrunk.fields));
check('limit 已同步', shrunk.limit === 10);

// 6. 坏数据归一化
check('null → 空历史', normalizeHistory(null).fields && Object.keys(normalizeHistory(null).fields).length === 0);
const dirty = normalizeHistory({
  limit: 3,
  fields: { k: ['a', 'a', 7, ' b '], bad: 'nope' },
});
check('limit 被夹到 10', dirty.limit === 10);
check('重复与非字符串被清理', dirty.fields.k.join(',') === 'a,b', dirty.fields.k?.join(','));
check('非数组字段被忽略', !('bad' in dirty.fields));
check('空历史默认 limit 50', emptyHistory().limit === 50);
check('truncate 不改动短列表', truncateHistory(['a', 'b'], 50).length === 2);

// 7. 启动不复用上次会话的输入：规则链结构保留，输入框一律回到空串
const startupSource = [
  { id: 'a1', type: 'add', enabled: false, mode: 'direct', text: 'last-add', anchor: 'start', position: 1, fromEnd: false, padTo: 4, padChar: '0' },
  { id: 'r1', type: 'replace', enabled: true, find: 'last-find', replace: 'last-replace', caseSensitive: true, regex: true, nth: 2 },
  { id: 'c1', type: 'case', enabled: true, mode: 'upper', separators: 'last-seps', protect: 'last-protect' },
  { id: 'm1', type: 'map', enabled: true, table: 'last=table', caseSensitive: false },
  { id: 's1', type: 'script', enabled: true, source: 'upper(name) + "-last"' },
  { id: 'e1', type: 'encrypt', enabled: true, mode: 'encrypt', passphrase: 'last-pass' },
];
const normalized = normalizeRules(startupSource);
const startupRules = blankStartupRuleInputs(normalized);
const byId = Object.fromEntries(startupRules.map((r) => [r.id, r]));
check('启动清空 add.text', byId.a1.text === '', byId.a1.text);
check('启动清空 replace.find / replace', byId.r1.find === '' && byId.r1.replace === '', `${byId.r1.find}|${byId.r1.replace}`);
check('启动清空 case.separators / protect', byId.c1.separators === '' && byId.c1.protect === '', `${byId.c1.separators}|${byId.c1.protect}`);
check('启动清空 map.table / script.source（也是输入框）', byId.m1.table === '' && byId.s1.source === '');
check('启动清空 encrypt.passphrase（口令不落启动）', byId.e1.passphrase === '', byId.e1.passphrase);
check('非文本选项保留（add.enabled / replace.regex / case.mode / replace.nth / add.padTo）',
  byId.a1.enabled === false && byId.r1.regex === true && byId.c1.mode === 'upper' && byId.r1.nth === 2 && byId.a1.padTo === 4);
check('规则顺序与类型不变', startupRules.map((r) => r.type).join(',') === 'add,replace,case,map,script,encrypt',
  startupRules.map((r) => r.type).join(','));
check('不修改输入数组对象', startupSource[0].text === 'last-add' && startupSource[1].find === 'last-find');
check('normalizeRules 本身不动文本（复位只发生在启动路径）', normalized[1].find === 'last-find');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
