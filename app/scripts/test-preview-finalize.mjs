/**
 * 收尾（finalizePreview）与换序增量（reorderRows）自测：纯逻辑断言，不启动 GUI。
 *
 * 做法与 e2e/policy.mjs 相同：用 TypeScript 的 transpileModule 把 preview.ts 及其依赖
 * （rules / validate / vars）转成 ESM 后直接导入；i18n 换成保留 key 的桩，便于断言具体原因。
 *
 * 重点覆盖：
 * - 两遍收尾与旧实现（按行 map + 多次 filter）逐条语义等价，含随机表对照；
 * - 批次内重名、目标已存在且源在本批、排除列表、未选中、规则 off；
 * - 换序后只重算号码变了的行，结果与全量重算一致。
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'renomio-preview-'));

writeFileSync(
  join(outDir, 'i18n.mjs'),
  'export function t(key, params = {}) { return key + ":" + Object.entries(params).map(([k, v]) => k + "=" + v).join(","); }\n',
);

function transpile(name) {
  const source = readFileSync(join(root, 'src', 'lib', `${name}.ts`), 'utf8')
    .replace("from '../i18n'", "from './i18n.mjs'")
    .replace(/from '\.\/(rules|validate|vars|types|metaFields|mapTable|encoding|script|codepage|encrypt)'/g, "from './$1.mjs'")
    .replace("from 'iconv-lite'", `from '${pathToFileURL(join(root, 'node_modules', 'iconv-lite', 'lib', 'index.js')).href}'`)
    .replace("from 'opencc-js/cn2t'", `from '${pathToFileURL(join(root, 'node_modules', 'opencc-js', 'dist', 'esm', 'cn2t.js')).href}'`)
    .replace("from 'opencc-js/t2cn'", `from '${pathToFileURL(join(root, 'node_modules', 'opencc-js', 'dist', 'esm', 't2cn.js')).href}'`)
    .replace("from 'crypto-js'", `from '${pathToFileURL(join(root, 'node_modules', 'crypto-js', 'index.js')).href}'`);
  const out = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const file = join(outDir, `${name}.mjs`);
  writeFileSync(file, out);
  return pathToFileURL(file).href;
}

const urls = {
  preview: transpile('preview'),
  rules: transpile('rules'),
  validate: transpile('validate'),
  vars: transpile('vars'),
  metaFields: transpile('metaFields'),
  mapTable: transpile('mapTable'),
  encoding: transpile('encoding'),
  script: transpile('script'),
  codepage: transpile('codepage'),
  encrypt: transpile('encrypt'),
};
const P = await import(urls.preview);
const R = await import(urls.rules);
const V = await import(urls.validate);
const { t } = await import(pathToFileURL(join(outDir, 'i18n.mjs')).href);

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

const env = {
  os: 'windows',
  separator: '\\',
  caseSensitive: false,
  componentLimit: 255,
  pathWarnThreshold: 1000,
  pathHardLimit: 32767,
  dataDir: '',
  creationTimeWritable: true,
  longPathSupport: true,
};
const DIR = 'D:\\renomio';
const optsOf = (extra = {}) => ({
  env, strictWindowsNames: true, readonlySkip: false, diskExists: {}, ...extra,
});

let serial = 0;
function entry(name, extra = {}) {
  serial += 1;
  const path = `${DIR}\\${name}`;
  return {
    id: `${path}#${serial}`,
    path,
    name,
    parent: DIR,
    isDir: false,
    size: 10,
    modified: 1700000000000,
    readonly: false,
    selected: true,
    ...extra,
  };
}

const numberRule = (extra = {}) => ({
  id: 'n1',
  type: 'number',
  enabled: true,
  expression: '<#>',
  start: 1,
  step: 1,
  digits: 2,
  padChar: '0',
  groupBy: 'none',
  exclude: '',
  byPath: false,
  writeVar: '',
  onlyChecked: false,
  ...extra,
});

const normPath = (path) => V.normalizePath(path, env);

/**
 * 参考实现：朴素不动点。
 *
 * 和产品实现（每轮增量收缩、跑够 total 轮就停）刻意用不同写法：这里每轮都从「当前状态」整表重算
 * 「会腾空的目标集合」，直到没有新冲突为止，且不设轮数上限（只靠状态单调性保证结束）。
 * 这样两边不会因为抄同一套循环而一起错。
 */
function referenceFinalize(built, opts) {
  const rows = built.map((item) => ({ ...item.row, status: item.status, reasons: [...item.reasons] }));
  const executes = (i) => built[i].row.entry.selected
    && built[i].row.newName !== built[i].row.entry.name
    && built[i].status !== 'invalid'
    && built[i].status !== 'off'
    && !(opts.readonlySkip && built[i].row.entry.readonly);

  // 批次内重名：按行序先到先占
  const claimed = new Map();
  built.forEach((item, index) => {
    if (!executes(index)) return;
    const key = `${item.normParent}|${item.normNewName}`;
    const previous = claimed.get(key);
    if (previous !== undefined) {
      rows[index].status = 'conflict';
      rows[index].reasons = [t('v.duplicate', { row: previous + 1 })];
    } else {
      claimed.set(key, index);
    }
  });

  // 父目录改名与本批次腾空互相影响：反复整表重算，直到不再出现新的 invalid / conflict。
  // 这里刻意每轮都把「会动的目录」和「会腾空的源」从当前状态整表重建，不沿用上一轮的集合。
  const separator = env.separator;
  const inside = (child, parent) => child !== parent && child.startsWith(parent.endsWith(separator) ? parent : `${parent}${separator}`);
  for (;;) {
    let touched = false;

    // 先判目标已存在（父目录自己撞车时不该连带拦下子项）
    const moving = new Set();
    built.forEach((item, index) => {
      if (executes(index) && rows[index].status !== 'conflict' && rows[index].status !== 'invalid') moving.add(item.normSource);
    });
    built.forEach((item, index) => {
      if (!executes(index) || rows[index].status === 'conflict' || rows[index].status === 'invalid') return;
      if (opts.diskExists[item.normTarget] && item.normTarget !== item.normSource && !moving.has(item.normTarget)) {
        rows[index].status = 'conflict';
        rows[index].reasons = [t('v.exists')];
        touched = true;
      }
    });

    // 再拦父目录改名的子项（core 先挪临时名再改父目录，子项执行必然失败）
    const movingDirs = built
      .map((item, index) => ({ item, index }))
      .filter(({ item, index }) => executes(index) && rows[index].status !== 'conflict' && rows[index].status !== 'invalid' && item.row.entry.isDir)
      .map(({ item }) => ({ source: item.normSource, name: item.row.entry.name, newName: item.row.newName }));
    built.forEach((item, index) => {
      if (!executes(index) || rows[index].status === 'conflict' || rows[index].status === 'invalid') return;
      const dir = movingDirs.find((candidate) => inside(item.normSource, candidate.source));
      if (!dir) return;
      rows[index].status = 'invalid';
      rows[index].reasons = [t('v.parentMoved', { dir: dir.name, to: dir.newName })];
      touched = true;
    });

    if (!touched) break;
  }

  const counts = {
    total: rows.length,
    selected: rows.filter((r) => r.entry.selected).length,
    ready: rows.filter((r) => r.status === 'ready').length,
    conflict: rows.filter((r) => r.status === 'conflict').length,
    warn: rows.filter((r) => r.status === 'warn').length,
    invalid: rows.filter((r) => r.status === 'invalid').length,
    unchanged: rows.filter((r) => r.status === 'unchanged').length,
    off: rows.filter((r) => r.status === 'off').length,
  };
  return { rows, counts };
}

const shape = (row) => `${row.entry.id}\u0000${row.status}\u0000${row.newName}\u0000${row.reasons.join('|')}`;
function sameResult(a, b) {
  if (a.rows.length !== b.rows.length) return false;
  if (JSON.stringify(a.counts) !== JSON.stringify(b.counts)) return false;
  return a.rows.every((row, i) => shape(row) === shape(b.rows[i]));
}

// 1. 批次内重名：先到先占，后到者引用先占行的行号
{
  const list = [entry('a1.txt'), entry('a2.txt'), entry('a3.txt')];
  const nameOverrides = {};
  for (const item of list) nameOverrides[item.path] = 'same.txt';
  const result = P.computePreview(list, [], optsOf({ nameOverrides }));
  check('批次内重名：首个占位为 ready', result.rows[0].status === 'ready', result.rows[0].status);
  check('批次内重名：后到者为 conflict',
    result.rows[1].status === 'conflict' && result.rows[2].status === 'conflict',
    `${result.rows[1].status}/${result.rows[2].status}`);
  check('批次内重名：原因指向先占行', result.rows[1].reasons[0] === t('v.duplicate', { row: 1 }), result.rows[1].reasons[0]);
  check('批次内重名：计数', result.counts.ready === 1 && result.counts.conflict === 2,
    JSON.stringify(result.counts));
}

// 2. 目标已存在（磁盘）：同批次的源会被先移走，不算冲突
{
  const source = entry('a.txt');
  const target = entry('b.txt');
  const diskExists = { [normPath(`${DIR}\\b.txt`)]: true };
  const nameOverrides = { [source.path]: 'b.txt', [target.path]: 'c.txt' };

  const both = P.computePreview([source, target], [], optsOf({ nameOverrides, diskExists }));
  check('目标已存在且源在本批：两行都不冲突',
    both.rows.every((r) => r.status === 'ready'), both.rows.map((r) => `${r.status}:${r.reasons.join('|')}`).join(' / '));

  const sourceOff = P.computePreview([source, { ...target, selected: false }], [], optsOf({ nameOverrides, diskExists }));
  check('目标已存在且源未选中：判冲突',
    sourceOff.rows[0].status === 'conflict' && sourceOff.rows[0].reasons[0] === t('v.exists'),
    `${sourceOff.rows[0].status}:${sourceOff.rows[0].reasons[0]}`);

  const sourceStays = P.computePreview([source, entry('b.txt')], [], optsOf({
    nameOverrides: { [source.path]: 'b.txt' },
    diskExists,
  }));
  check('目标已存在且源不改名：判冲突', sourceStays.rows[0].status === 'conflict', sourceStays.rows[0].status);
}

// 2.1 不会执行的行不能算「源会移走」：隐藏跳过行仍留在磁盘，别的行以它为目标是真实冲突
{
  const hidden = entry('hidden.txt', { hidden: true });
  const normal = entry('a.txt');
  const result = P.computePreview([hidden, normal], [], optsOf({
    skipSystemHidden: true,
    diskExists: { [normPath(`${DIR}\\hidden.txt`)]: true },
    nameOverrides: { [hidden.path]: 'renamed.txt', [normal.path]: 'hidden.txt' },
  }));
  check('隐藏跳过行状态为 off', result.rows[0].status === 'off', result.rows[0].status);
  check('目标指向隐藏跳过行 → 判冲突', result.rows[1].status === 'conflict' && result.rows[1].reasons[0] === t('v.exists'),
    `${result.rows[1].status}:${result.rows[1].reasons[0]}`);
}

// 2.1b 按设置会跳过的只读行同样不算「源会移走」
{
  const readonly = entry('readonly.txt', { readonly: true });
  const normal = entry('a.txt');
  const result = P.computePreview([readonly, normal], [], optsOf({
    readonlySkip: true,
    diskExists: { [normPath(`${DIR}\\readonly.txt`)]: true },
    nameOverrides: { [readonly.path]: 'renamed.txt', [normal.path]: 'readonly.txt' },
  }));
  check('只读跳过行保留 warn 状态', result.rows[0].status === 'warn', result.rows[0].status);
  check('目标指向只读跳过行 → 判冲突', result.rows[1].status === 'conflict' && result.rows[1].reasons[0] === t('v.exists'),
    `${result.rows[1].status}:${result.rows[1].reasons[0]}`);
}

// 2.2 被判成冲突的行不会真的移动：它的源必须从「会腾空」集合里退出（否则预览放行、执行时撞车）
{
  // 场景 a：a→same、c→same（c 判重名冲突）、d→c → d 必须也是冲突
  const a = entry('a.txt');
  const c = entry('c.txt');
  const d = entry('d.txt');
  const result = P.computePreview([a, c, d], [], optsOf({
    // c.txt 是真实存在的文件（在列表里就说明它在磁盘上）
    diskExists: { [normPath(`${DIR}\\c.txt`)]: true },
    nameOverrides: { [a.path]: 'same.txt', [c.path]: 'same.txt', [d.path]: 'c.txt' },
  }));
  check('冲突行的源不算腾空（重名场景）',
    result.rows[2].status === 'conflict' && result.rows[2].reasons[0] === t('v.exists'),
    `${result.rows[2].status}:${result.rows[2].reasons[0]}`);
}

// 2.3 父目录在本批改名：子项执行必然失败（core 先挪临时名再改父目录，子项源/临时名都会失效）
{
  const dir = entry('photos', { isDir: true, parent: DIR, path: `${DIR}\\photos` });
  const child = entry('a.txt', { parent: `${DIR}\\photos`, path: `${DIR}\\photos\\a.txt` });
  const nested = entry('deep.txt', { parent: `${DIR}\\photos\\sub`, path: `${DIR}\\photos\\sub\\deep.txt` });
  const result = P.computePreview([dir, child, nested], [], optsOf({
    nameOverrides: { [dir.path]: 'albums', [child.path]: 'b.txt', [nested.path]: 'deep2.txt' },
  }));
  check('父目录改名：目录本身 ready', result.rows[0].status === 'ready', result.rows[0].status);
  check('父目录改名：直接子项 invalid', result.rows[1].status === 'invalid', result.rows[1].status);
  check('父目录改名：孙项也 invalid', result.rows[2].status === 'invalid', result.rows[2].status);
  check('父目录改名：原因带目录与新名',
    result.rows[1].reasons[0] === t('v.parentMoved', { dir: 'photos', to: 'albums' }), result.rows[1].reasons[0]);
  check('父目录改名：计数 invalid=2', result.counts.invalid === 2, JSON.stringify(result.counts));
}

// 2.3b 父目录改名被取消执行（目标已存在 → conflict）时，子项不受影响
{
  const dir = entry('photos', { isDir: true, parent: DIR, path: `${DIR}\\photos` });
  const child = entry('a.txt', { parent: `${DIR}\\photos`, path: `${DIR}\\photos\\a.txt` });
  const result = P.computePreview([dir, child], [], optsOf({
    diskExists: { [normPath(`${DIR}\\albums`)]: true },
    nameOverrides: { [dir.path]: 'albums', [child.path]: 'b.txt' },
  }));
  check('父目录冲突：目录 conflict', result.rows[0].status === 'conflict', `${result.rows[0].status}:${result.rows[0].reasons[0]}`);
  check('父目录冲突：子项仍可执行', result.rows[1].status === 'ready', result.rows[1].status);
}

// 2.3c 目录未勾选时子项照常执行（没有父目录改名这回事）
{
  const dir = entry('photos', { isDir: true, parent: DIR, path: `${DIR}\\photos`, selected: false });
  const child = entry('a.txt', { parent: `${DIR}\\photos`, path: `${DIR}\\photos\\a.txt` });
  const result = P.computePreview([dir, child], [], optsOf({
    nameOverrides: { [dir.path]: 'albums', [child.path]: 'b.txt' },
  }));
  check('目录未勾选：目录 off', result.rows[0].status === 'off', result.rows[0].status);
  check('目录未勾选：子项 ready', result.rows[1].status === 'ready', result.rows[1].status);
}

// 2.3d 父目录改名但子项未勾选：子项本来就不执行，不需要拦
{
  const dir = entry('photos', { isDir: true, parent: DIR, path: `${DIR}\\photos` });
  const child = entry('a.txt', { parent: `${DIR}\\photos`, path: `${DIR}\\photos\\a.txt`, selected: false });
  const result = P.computePreview([dir, child], [], optsOf({
    nameOverrides: { [dir.path]: 'albums', [child.path]: 'b.txt' },
  }));
  check('父目录改名且子项未选：目录 ready', result.rows[0].status === 'ready', result.rows[0].status);
  check('父目录改名且子项未选：子项保持 off', result.rows[1].status === 'off', result.rows[1].status);
}
{
  // 场景 b：a→b、b→d 且 d 已存在（b 判目标已存在冲突）→ a 也必须冲突
  const a = entry('a.txt');
  const b = entry('b.txt');
  const diskExists = {
    [normPath(`${DIR}\\b.txt`)]: true,
    [normPath(`${DIR}\\d.txt`)]: true,
  };
  const result = P.computePreview([a, b], [], optsOf({
    diskExists,
    nameOverrides: { [a.path]: 'b.txt', [b.path]: 'd.txt' },
  }));
  check('冲突行的源不算腾空（目标已存在场景）', result.rows[1].status === 'conflict', result.rows[1].status);
  check('链条上游随之判冲突', result.rows[0].status === 'conflict' && result.rows[0].reasons[0] === t('v.exists'),
    `${result.rows[0].status}:${result.rows[0].reasons[0]}`);
}
{
  // 合法链条：a→b、b→c，c 不在磁盘 → 两行都 ready（不能把正常换位误判成冲突）
  const a = entry('a.txt');
  const b = entry('b.txt');
  const result = P.computePreview([a, b], [], optsOf({
    diskExists: { [normPath(`${DIR}\\b.txt`)]: true },
    nameOverrides: { [a.path]: 'b.txt', [b.path]: 'c.txt' },
  }));
  check('a→b、b→c 的换位链条仍然全 ready',
    result.rows.every((r) => r.status === 'ready'),
    result.rows.map((r) => `${r.newName}/${r.status}`).join(' / '));
}
{
  // 三轮链条 + 末端冲突：a→b、b→c、c→d，d 已存在 → 依次收敛成三行冲突
  const a = entry('a.txt');
  const b = entry('b.txt');
  const c = entry('c.txt');
  const result = P.computePreview([a, b, c], [], optsOf({
    diskExists: {
      [normPath(`${DIR}\\b.txt`)]: true,
      [normPath(`${DIR}\\c.txt`)]: true,
      [normPath(`${DIR}\\d.txt`)]: true,
    },
    nameOverrides: { [a.path]: 'b.txt', [b.path]: 'c.txt', [c.path]: 'd.txt' },
  }));
  check('三轮链条末端冲突向上逐级收敛',
    result.rows.every((r) => r.status === 'conflict'),
    result.rows.map((r) => `${r.newName}/${r.status}`).join(' / '));
}

// 2.3 预览选项单一来源：previewOptionsFrom 必须把设置与索引数据全部带上
{
  const settings = {
    strictWindowsNames: true,
    readonlySkip: true,
    userVars: ['u1'],
    userVar0: 'u0',
    replaceInvalid: true,
    invalidReplacement: '-',
    nameMaxLength: 120,
    longNameAction: 'truncate',
    emptyNameAction: 'fallback',
    emptyNameFallback: '  未命名  ',
    skipSystemHidden: true,
  };
  const overrides = { [entry('x.txt').path]: 'y.txt' };
  const opts = P.previewOptionsFrom({
    env,
    settings,
    diskExists: { a: true },
    meta: { m: {} },
    sniff: { s: 'jpg' },
    facts: { f: {} },
    nameOverrides: overrides,
    emptyNameFallbackDefault: 'DEFAULT',
  });
  const missing = [
    ['replaceInvalid', opts.replaceInvalid === true],
    ['invalidReplacement', opts.invalidReplacement === '-'],
    ['nameMaxLength', opts.nameMaxLength === 120],
    ['longNameAction', opts.longNameAction === 'truncate'],
    ['emptyNameAction', opts.emptyNameAction === 'fallback'],
    ['emptyNameFallback', opts.emptyNameFallback === '未命名'],
    ['skipSystemHidden', opts.skipSystemHidden === true],
    ['nameOverrides', opts.nameOverrides === overrides],
    ['userVars', opts.userVars === settings.userVars],
    ['user0', opts.user0 === 'u0'],
  ].filter(([, ok]) => !ok).map(([name]) => name);
  check('previewOptionsFrom 带全所有选项', missing.length === 0, missing.join(','));
  const fallback = P.previewOptionsFrom({
    env,
    settings: { ...settings, emptyNameFallback: '   ' },
    diskExists: {},
    emptyNameFallbackDefault: 'DEFAULT',
  });
  check('空名备用名留空时回落到本地化默认值', fallback.emptyNameFallback === 'DEFAULT', fallback.emptyNameFallback);
}


{
  const badRule = {
    id: 'bad-empty-find', type: 'replace', enabled: true,
    find: '', replace: 'x', regex: false, caseSensitive: false, nth: 0,
  };
  const result = P.computePreview([entry('a.txt')], [badRule], optsOf());
  check('空查找词 → 行 invalid', result.rows[0].status === 'invalid', result.rows[0].status);
  check('空查找词 → 显示规则错误', result.rows[0].reasons[0] === R.ruleError(badRule),
    `${result.rows[0].reasons[0]} / ${R.ruleError(badRule)}`);
  check('空查找词 → 可执行计数为 0', result.counts.ready === 0 && result.counts.invalid === 1,
    JSON.stringify(result.counts));
}

{
  const list = [entry('a.txt'), entry('skip.tmp'), entry('b.txt')];
  const result = P.computePreview(list, [numberRule({ exclude: '*.tmp' })], optsOf());
  check('排除列表：命中项保持原名', result.rows[1].newName === 'skip.tmp' && result.rows[1].status === 'unchanged',
    `${result.rows[1].newName}/${result.rows[1].status}`);
  check('排除列表：给出排除原因', result.rows[1].reasons.includes(t('v.numberExcluded')), result.rows[1].reasons.join('|'));
  check('排除列表：命中项不占号',
    result.rows[0].newName === '01.txt' && result.rows[2].newName === '02.txt',
    `${result.rows[0].newName}/${result.rows[2].newName}`);
}

// 4. 未选中：保持 off，不占重名位
{
  const list = [entry('u1.txt', { selected: false }), entry('u2.txt')];
  const nameOverrides = { [list[0].path]: 'same.txt', [list[1].path]: 'same.txt' };
  const result = P.computePreview(list, [], optsOf({ nameOverrides }));
  check('未选中：状态为 off', result.rows[0].status === 'off', result.rows[0].status);
  check('未选中：不占重名位', result.rows[1].status === 'ready', result.rows[1].status);
  check('未选中：计数', result.counts.selected === 1 && result.counts.off === 1, JSON.stringify(result.counts));
}

// 5. 规则 off：整条规则不生效
{
  const list = [entry('a.txt'), entry('b.txt')];
  const result = P.computePreview(list, [numberRule({ enabled: false })], optsOf());
  check('规则 off：不改名', result.rows.every((r) => r.newName === r.entry.name && r.status === 'unchanged'),
    result.rows.map((r) => `${r.newName}/${r.status}`).join(' / '));
}

// 6. 随机表对照：两遍扫描与旧实现逐条一致
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function randomCase(seed) {
  const rand = mulberry32(seed);
  const list = [];
  const nameOverrides = {};
  const diskExists = {};
  for (let i = 0; i < 24; i += 1) {
    const bad = rand() < 0.08;
    const name = bad
      ? `bad:${i}.txt`
      : `f${Math.floor(rand() * 5)}.${rand() < 0.2 ? 'tmp' : 'txt'}`;
    const item = entry(name, { selected: rand() > 0.12 });
    list.push(item);
    if (rand() < 0.5) nameOverrides[item.path] = `t${Math.floor(rand() * 8)}.txt`;
    if (rand() < 0.3) diskExists[normPath(`${DIR}\\t${Math.floor(rand() * 8)}.txt`)] = true;
  }
  const rules = rand() < 0.5 ? [numberRule({ exclude: '*.tmp' })] : [];
  return { list, rules, opts: optsOf({ nameOverrides, diskExists }) };
}

{
  let mismatch = 0;
  let nonTrivial = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    const { list, rules, opts } = randomCase(seed);
    const built = P.buildPreviewRows(list, rules, opts);
    const next = P.finalizePreview(built, opts);
    const ref = referenceFinalize(built, opts);
    if (!sameResult(next, ref)) {
      mismatch += 1;
      if (mismatch === 1) {
        const at = next.rows.findIndex((row, i) => shape(row) !== shape(ref.rows[i]));
        console.log(`    首个差异 seed=${seed} index=${at} new=${shape(next.rows[at])} old=${shape(ref.rows[at])}`);
      }
    }
    if (next.counts.conflict > 0 || next.counts.off > 0 || next.counts.invalid > 0) nonTrivial += 1;
  }
  check('随机表 300 组与旧实现逐条一致', mismatch === 0, `不一致 ${mismatch} 组`);
  check('随机表确实覆盖到冲突 / 未选中 / 非法', nonTrivial >= 100, `有效样本 ${nonTrivial} 组`);
}

// 7. 换序增量：只重算号码变了的行，结果与全量重算一致
{
  const list = Array.from({ length: 200 }, (_, i) => entry(`p${String(i).padStart(3, '0')}.txt`));
  const rules = [numberRule()];
  const opts = optsOf();
  const plans1 = P.planNumbers(list, rules, opts);
  const built1 = P.buildPreviewRows(list, rules, opts, plans1, null);
  const oldById = new Map(built1.map((item) => [item.id, item]));

  const moved = list.slice();
  const [picked] = moved.splice(10, 1);
  moved.splice(11, 0, picked);
  const plans2 = P.planNumbers(moved, rules, opts);
  const inc = P.reorderRows(moved, rules, opts, plans2, null, {
    built: built1,
    numbers: P.numbersFor(list, plans1),
  });
  const rebuilt = inc.built.filter((item) => oldById.get(item.id) !== item).length;
  check('同屏内移动一格：只重算 2 行', rebuilt === 2, `重算 ${rebuilt} 行`);

  const full = P.buildPreviewRows(moved, rules, opts, plans2, null);
  check('增量结果与全量重算一致（逐条）',
    inc.built.every((item, i) => item.row.newName === full[i].row.newName
      && item.status === full[i].status
      && JSON.stringify(item.reasons) === JSON.stringify(full[i].reasons)),
    '逐条比对失败');
  check('增量结果与全量重算一致（收尾计数）',
    sameResult(P.finalizePreview(inc.built, opts), P.finalizePreview(full, opts)),
    '计数比对失败');

  // 跨 150 行：号码区间整体平移，增量仍须与全量重算等价
  const far = list.slice();
  const [farPicked] = far.splice(10, 1);
  far.splice(160, 0, farPicked);
  const plans3 = P.planNumbers(far, rules, opts);
  const incFar = P.reorderRows(far, rules, opts, plans3, null, {
    built: built1,
    numbers: P.numbersFor(list, plans1),
  });
  const fullFar = P.buildPreviewRows(far, rules, opts, plans3, null);
  check('跨 150 行移动：增量与全量重算一致',
    incFar.built.every((item, i) => item.row.newName === fullFar[i].row.newName && item.status === fullFar[i].status),
    '逐条比对失败');
}

// 旧存档兼容：replace 分支曾对 nth === 0 做严格判断，缺字段时界面显示「全部」但引擎静默跳过
const legacyReplace = R.normalizeRule({
  id: 'legacy-replace',
  type: 'replace',
  enabled: true,
  find: '2026-11-05',
  replace: '2026-11-03',
  regex: false,
  caseSensitive: false,
});
check('旧替换规则缺 nth → 归一为「全部」', legacyReplace.nth === 0, String(legacyReplace.nth));
const legacyApplied = R.applyRules(
  { stem: '2026-11-05_报告', ext: '.pdf' },
  false,
  [legacyReplace],
  DIR,
  { nextNumber: () => 1, peekNumber: () => 1, vars: { users: [] } },
  true,
);
check('缺 nth 的替换规则仍然改写名称', legacyApplied.stem === '2026-11-03_报告', legacyApplied.stem);

// 查找词带不可见首尾空格：精确无命中时忽略首尾空格，避免整条替换静默失效
const spacedReplace = {
  id: 'spaced-replace', type: 'replace', enabled: true,
  find: ' 1', replace: '_', regex: false, caseSensitive: false, nth: 0,
};
const spacedApplied = R.applyRules(
  { stem: '1_914400007076854103_d4412fc59a72436480902f29673b46fe', ext: '.pdf' },
  false,
  [spacedReplace],
  DIR,
  { nextNumber: () => 1, peekNumber: () => 1, vars: { users: [] } },
  true,
);
check(
  '查找词前导空格、文件名无该空格 → 回退到去空格查找并改写',
  spacedApplied.stem.startsWith('__9') && !spacedApplied.stem.includes('1'),
  spacedApplied.stem,
);
const literalSpaced = R.applyRules(
  { stem: 'a 1b', ext: '.txt' },
  false,
  [spacedReplace],
  DIR,
  { nextNumber: () => 1, peekNumber: () => 1, vars: { users: [] } },
  true,
);
check('文件名真的含前导空格 → 仍按精确查找命中', literalSpaced.stem === 'a_b', literalSpaced.stem);

// 首尾空格兜底的精确判断必须遵守「区分大小写」开关：否则大小写不同时整条替换仍静默无命中
const caseSpaced = {
  id: 'case-spaced', type: 'replace', enabled: true,
  find: ' FOO', replace: '_', regex: false, caseSensitive: false, nth: 0,
};
const caseSpacedApplied = R.applyRules(
  { stem: 'foo', ext: '' },
  false,
  [caseSpaced],
  DIR,
  { nextNumber: () => 1, peekNumber: () => 1, vars: { users: [] } },
  true,
);
check('不区分大小写时，带前导空格的查找词仍能回退命中', caseSpacedApplied.stem === '_', caseSpacedApplied.stem);
const caseSpacedLiteral = R.applyRules(
  { stem: 'a foo', ext: '' },
  false,
  [caseSpaced],
  DIR,
  { nextNumber: () => 1, peekNumber: () => 1, vars: { users: [] } },
  true,
);
check('文件名真的含前导空格时不回退，按精确查找命中', caseSpacedLiteral.stem === 'a_', caseSpacedLiteral.stem);

// 关闭正则时替换串是纯文本：$& / $1 不能被 JS 当成匹配引用展开
const literalDollar = {
  id: 'literal-dollar', type: 'replace', enabled: true,
  find: 'a', replace: '[$&]', regex: false, caseSensitive: true, nth: 0,
};
const literalDollarApplied = R.applyRules(
  { stem: 'a-a', ext: '' },
  false,
  [literalDollar],
  DIR,
  { nextNumber: () => 1, peekNumber: () => 1, vars: { users: [] } },
  true,
);
check('关闭正则 → $& 原样写入文件名', literalDollarApplied.stem === '[$&]-[$&]', literalDollarApplied.stem);
const nthDollar = R.applyRules(
  { stem: 'a-a', ext: '' },
  false,
  [{ ...literalDollar, nth: 2 }],
  DIR,
  { nextNumber: () => 1, peekNumber: () => 1, vars: { users: [] } },
  true,
);
check('关闭正则 + 仅第 N 个 → $& 仍原样写入', nthDollar.stem === 'a-[$&]', nthDollar.stem);
const regexDollar = R.applyRules(
  { stem: 'a-a', ext: '' },
  false,
  [{ ...literalDollar, regex: true }],
  DIR,
  { nextNumber: () => 1, peekNumber: () => 1, vars: { users: [] } },
  true,
);
check('开启正则 → $& 仍展开为整段匹配', regexDollar.stem === '[a]-[a]', regexDollar.stem);

/* ---------- 首尾空白标记（edgeSpace）：只描述「看不看得见」，不参与改名 ---------- */
const ws = (s) => P.edgeSpace(s);
check('edgeSpace 普通名字 → 无空白', ws('报告 v2.txt').lead === 0 && ws('报告 v2.txt').trail === 0);
check('edgeSpace 一个前导空格', ws(' 报告.txt').lead === 1);
check('edgeSpace 三个前导空格', ws('   报告.txt').lead === 3);
check('edgeSpace 两个尾随空格', ws('报告.txt  ').trail === 2);
check('edgeSpace 前后都有', ws(' a ').lead === 1 && ws(' a ').trail === 1);
check('edgeSpace 全是空白 → 只算开头，不重复计数', ws('   ').lead === 3 && ws('   ').trail === 0);
check('edgeSpace 全角空格与不换行空格都算', ws('\u3000名\u00a0').lead === 1 && ws('\u3000名\u00a0').trail === 1);
check('edgeSpace 前导空格后紧跟尾随空格（" " 单空格）', ws(' ').lead === 1 && ws(' ').trail === 0);
check('edgeSpace 中间空格不计数（只标首尾）', ws('中 文 名').lead === 0 && ws('中 文 名').trail === 0);
check('edgeSpace 空串', ws('').lead === 0 && ws('').trail === 0);
check('edgeSpace 不吞代理对（emoji 后跟空格）', ws('🎬 ')
  .trail === 1);

rmSync(outDir, { recursive: true, force: true });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
