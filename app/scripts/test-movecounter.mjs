/**
 * 归类模板编号变量自测（6.5 补「编号变量」）：纯逻辑，不启动窗口。
 *
 * 口径（与改名「编号」规则同名同义）：
 * - `<#>` 当前编号，`<<#>>` 可做整数四则，`<IF:#…>` 条件里可引用编号；
 * - 编号按「勾选的、非目录」条目在当前列表里的位置连续分配，前面某行失败不跳号；
 * - 起始 / 步长 / 位数 / 补齐字符可配，负数补位只补数字部分；
 * - 哈希变量仍拒绝（归类模板没有内容上下文），未知变量仍报未知。
 */
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const outfile = path.join(appRoot, 'node_modules', '.cache', 'move-counter-test.mjs');
buildSync({
  entryPoints: [path.join(appRoot, 'src', 'lib', 'moveRules.ts')],
  bundle: true,
  format: 'esm',
  outfile,
  logLevel: 'silent',
});

const { buildMoveRows, formatMoveCounter, DEFAULT_MOVE_COUNTER } = await import(pathToFileURL(outfile).href);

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
  pathWarnThreshold: 200,
  pathHardLimit: 260,
  dataDir: 'C:\\data',
  dataRootSource: 'os-default',
  portable: false,
  dataRootNote: null,
  creationTimeWritable: true,
};

const entry = (id, name, extra = {}) => ({
  id,
  name,
  path: `D:\\src\\${name}`,
  parent: 'D:\\src',
  selected: true,
  isDir: false,
  size: 1024,
  modified: Date.UTC(2025, 0, 2, 3, 4, 5),
  ...extra,
});

const rowsOf = (tpl, entries, counter) =>
  buildMoveRows(entries, {
    kind: 'template',
    root: 'D:\\归类结果',
    keepStructure: false,
    dateGranularity: 'month',
    pattern: '',
    capture: 0,
    template: tpl,
    users: [],
    user0: '',
    counter,
  }, env, {});
const subdirs = (tpl, entries, counter) => rowsOf(tpl, entries, counter).map((r) => r.subdir);
const three = [entry('a', 'A.jpg'), entry('b', 'B.jpg'), entry('c', 'C.jpg')];

// 1. 默认口径：1 起、步长 1、3 位补零
check('默认口径常量是 1/1/3/0', DEFAULT_MOVE_COUNTER.start === 1 && DEFAULT_MOVE_COUNTER.step === 1 &&
  DEFAULT_MOVE_COUNTER.digits === 3 && DEFAULT_MOVE_COUNTER.padChar === '0', JSON.stringify(DEFAULT_MOVE_COUNTER));
const def = subdirs('<#>', three);
check('<#> 默认 → 001 / 002 / 003', JSON.stringify(def) === JSON.stringify(['001', '002', '003']), JSON.stringify(def));

// 2. 起始 / 位数 / 步长 / 补齐字符
const s10 = subdirs('<#>', three, { start: 10, step: 1, digits: 2, padChar: '0' });
check('起始 10、2 位 → 10 / 11 / 12', JSON.stringify(s10) === JSON.stringify(['10', '11', '12']), JSON.stringify(s10));
const s5 = subdirs('<#>', three, { start: 1, step: 5, digits: 3, padChar: '0' });
check('步长 5 → 001 / 006 / 011', JSON.stringify(s5) === JSON.stringify(['001', '006', '011']), JSON.stringify(s5));
const sDash = subdirs('<#>', three, { start: 1, step: 1, digits: 5, padChar: '-' });
check('补齐字符 - → ----1', sDash[0] === '----1', sDash[0]);
const sZero = subdirs('<#>', three, { start: 0, step: 1, digits: 1, padChar: '0' });
check('起始 0、1 位 → 0 / 1 / 2', JSON.stringify(sZero) === JSON.stringify(['0', '1', '2']), JSON.stringify(sZero));

// 3. 多级目录 + 编号组合
const nested = subdirs('<EXT>/<#>', three);
check('<EXT>/<#> → jpg/001 这类两级目录', JSON.stringify(nested) === JSON.stringify(['jpg\\001', 'jpg\\002', 'jpg\\003']), JSON.stringify(nested));

// 4. 表达式与条件
const expr = subdirs('<<#>+10>>', three, { start: 1, step: 1, digits: 3, padChar: '0' });
check('<<#>+10>> → 011（沿用位数补齐）', expr[0] === '011', expr[0]);
const exprMul = subdirs('<<#> * 2 - 1>>', three, { start: 1, step: 1, digits: 2, padChar: '0' });
check('<<#> * 2 - 1>> → 01 / 03 / 05', JSON.stringify(exprMul) === JSON.stringify(['01', '03', '05']), JSON.stringify(exprMul));
const cond = subdirs('<IF:#>=2|多|少>', three);
check('<IF:#>=2|多|少> → 少 / 多 / 多', JSON.stringify(cond) === JSON.stringify(['少', '多', '多']), JSON.stringify(cond));

// 5. 计数只算「勾选的、非目录」条目
const mixed = [
  entry('a', 'A.jpg'),
  entry('b', 'B.jpg', { selected: false }),
  entry('c', 'C.jpg', { isDir: true }),
  entry('d', 'D.jpg'),
];
const picked = subdirs('<#>', mixed);
check('未勾选与目录不占号 → 001 / 002', JSON.stringify(picked) === JSON.stringify(['001', '002']), JSON.stringify(picked));

// 6. 非法输入照旧拦截
const badExpr = rowsOf('<<#>abc>>', three);
check('非法算式 → 行 invalid 且说明序号算式', badExpr.every((r) => r.status === 'invalid') &&
  (badExpr[0].reasons[0] ?? '').includes('序号算式'), badExpr[0].reasons.join('|'));
const badCond = rowsOf('<IF:#|a|b>', three);
check('非法条件 → 行 invalid 且说明条件表达式', badCond.every((r) => r.status === 'invalid') &&
  (badCond[0].reasons[0] ?? '').includes('条件表达式'), badCond[0].reasons.join('|'));
const hash = rowsOf('<#>/<MD5>', three);
check('哈希变量仍拒绝（顺带用到编号也拦）', hash.every((r) => r.status === 'invalid') &&
  (hash[0].reasons[0] ?? '').includes('哈希变量'), hash[0].reasons.join('|'));
const unknown = rowsOf('<#>//<FOO>', three);
check('未知变量仍报未知', unknown.every((r) => r.status === 'invalid') &&
  (unknown[0].reasons[0] ?? '').includes('未知变量'), unknown[0].reasons.join('|'));

// 7. 格式化边界
check('负数补位只补数字部分', formatMoveCounter(-3, 5, '0') === '-00003', formatMoveCounter(-3, 5, '0'));
check('位数越界钳到 1..12', formatMoveCounter(7, 0, '0') === '7' && formatMoveCounter(7, 99, '0') === '000000000007',
  `${formatMoveCounter(7, 0, '0')} / ${formatMoveCounter(7, 99, '0')}`);

// 8. 五语种文案：新键齐全、旧「不支持 <#>」已删除
const newKeys = [
  'ops.moveCounterStart', 'ops.moveCounterStep', 'ops.moveCounterDigits', 'ops.moveCounterPad',
  'move.counterBadExpr', 'move.badCond',
];
for (const lang of ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'es-ES']) {
  const src = readFileSync(path.join(appRoot, 'src', 'locales', `${lang}.ts`), 'utf8');
  const missing = newKeys.filter((key) => !src.includes(`'${key}':`));
  check(`${lang} 的编号变量文案齐全（${newKeys.length} 条）`, missing.length === 0, missing.join(','));
  check(`${lang} 已删除「不支持 <#>」旧键`, !src.includes("'move.counterVar':"), lang);
}

// 9. 界面确实接线（防「引擎改了、面板没入口」）
const bodySrc = readFileSync(path.join(appRoot, 'src', 'components', 'OpsBodies.tsx'), 'utf8');
const moveBlock = bodySrc.slice(bodySrc.indexOf('export function MoveBody'));
check('归类面板有编号输入（起始/步长/位数/补齐）',
  ['ops-move-counter-start', 'ops-move-counter-step', 'ops-move-counter-digits', 'ops-move-counter-pad']
    .every((id) => moveBlock.includes(id)));
check('编号输入按模板是否含 <#> 条件显示', moveBlock.includes('scanTemplate(template).counter') && moveBlock.includes('needsCounter && counterFields'));
check('编号参数进入预览依赖（改了会重算）', /counterStart, counterStep, counterDigits, counterPad/.test(moveBlock));
const rulesSrc = readFileSync(path.join(appRoot, 'src', 'lib', 'moveRules.ts'), 'utf8');
check('引擎不再把 <#> 当错误', !rulesSrc.includes('move.counterVar'));

console.log(`\n归类编号变量自测：${pass} 通过 / ${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
