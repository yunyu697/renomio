/**
 * 删除规则自测：五种模式（按位置 / 首尾之间 / 字符串 / 字符集 / 修剪）+ 边界 + 校验 + 摘要 + 五语种 + 界面接线。
 * 纯逻辑（esbuild 就地打包 src/lib/rules.ts 与 ruleDefaults.ts），不依赖窗口。
 */
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const outDir = path.join(appRoot, 'node_modules', '.cache', 'del-test');
buildSync({
  entryPoints: [path.join(appRoot, 'src', 'lib', 'rules.ts'), path.join(appRoot, 'src', 'lib', 'ruleDefaults.ts')],
  bundle: true,
  format: 'esm',
  outdir: outDir,
  logLevel: 'silent',
});

const { applyRules, normalizeRule, ruleError, ruleSummary } = await import(pathToFileURL(path.join(outDir, 'rules.js')).href);
const { createRuleDefaults } = await import(pathToFileURL(path.join(outDir, 'ruleDefaults.js')).href);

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

const ctx = () => ({
  nextNumber: () => 1,
  peekNumber: () => 1,
  vars: { name: 'x', ext: '', dir: '', parent: '', date: '', size: '', hash: '', user0: '', users: [] },
});

/** 用一条 delete 规则求值，返回新 stem。 */
const run = (stem, patch, { isDir = false } = {}) => {
  const rule = normalizeRule({ id: 'd', type: 'delete', enabled: true, ...patch });
  const out = applyRules({ stem, ext: 'txt' }, isDir, [rule], '', ctx(), true);
  return out.stem;
};

// 1. 默认值
const def = createRuleDefaults('delete', 'x');
check('新增删除规则默认走「修剪首尾」', def.mode === 'trim', def.mode);
check('默认 trimChars 为空串（等价只剪空白）', def.trimChars === '', JSON.stringify(def.trimChars));
check('默认 text 为空串、不区分大小写', def.text === '' && def.caseSensitive === false, JSON.stringify([def.text, def.caseSensitive]));
check('默认值与类型字段齐全', def.from === 1 && def.count === 3 && def.keep === false && def.left === '[' && def.right === ']');

// 2. 按位置（非尾部）
check('第 1 个起删 2 个：abcdef → cdef', run('abcdef', { mode: 'range', from: 1, count: 2, fromEnd: false }) === 'cdef');
check('中段：第 3 个起删 2 个：abcdef → abef', run('abcdef', { mode: 'range', from: 3, count: 2, fromEnd: false }) === 'abef');
check('起点超出长度 → 原名不变', run('abc', { mode: 'range', from: 99, count: 2, fromEnd: false }) === 'abc');
check('个数超出长度 → 删到结尾', run('abcdef', { mode: 'range', from: 3, count: 99, fromEnd: false }) === 'ab');
check('emoji 按码点计：a😀b 删第 2 个 → ab', run('a😀b', { mode: 'range', from: 2, count: 1, fromEnd: false }) === 'ab', run('a😀b', { mode: 'range', from: 2, count: 1, fromEnd: false }));
check('count 为 0 时规则报错而不是删空', ruleError(normalizeRule({ id: 'e0', type: 'delete', enabled: true, mode: 'range', from: 1, count: 0 })) !== null);
check('from 为 0 时规则报错', ruleError(normalizeRule({ id: 'e1', type: 'delete', enabled: true, mode: 'range', from: 0, count: 1 })) !== null);

// 3. 从尾部数：区块贴在词尾一侧、朝词首延伸（起始位置 = 区块靠尾的那一端）
check('从尾部数 位置 3 + 删 2 个：abcdef → abef（倒数第 3 位是 e，朝词首取 de）', run('abcdef', { mode: 'range', from: 3, count: 2, fromEnd: true }) === 'abef', run('abcdef', { mode: 'range', from: 3, count: 2, fromEnd: true }));
check('旧行为（起点朝词尾延伸 → abcf）已不再出现', run('abcdef', { mode: 'range', from: 3, count: 2, fromEnd: true }) !== 'abcf');
check('倒数第 1 个起删 2 个 = 删掉末尾 2 个：abcdef → abcd', run('abcdef', { mode: 'range', from: 1, count: 2, fromEnd: true }) === 'abcd', run('abcdef', { mode: 'range', from: 1, count: 2, fromEnd: true }));
check('倒数第 1 个起删 4 个 = 删掉末尾 4 个：abcdef → ab', run('abcdef', { mode: 'range', from: 1, count: 4, fromEnd: true }) === 'ab', run('abcdef', { mode: 'range', from: 1, count: 4, fromEnd: true }));
// 这一条是用户报的那个：个数变了预览必须跟着变，不能因为紧贴词尾被夹住
const tailSweep = [1, 2, 3, 4].map((count) => run('abcdef', { mode: 'range', from: 1, count, fromEnd: true }));
check('删末尾的个数逐个生效：1/2/3/4 → abcde/abcd/abc/ab', tailSweep.join(',') === 'abcde,abcd,abc,ab', tailSweep.join(','));
check('个数超过词长 → 整串删空（交给空名策略）', run('abc', { mode: 'range', from: 1, count: 99, fromEnd: true }) === '');
const tailFrom2 = run('abcdef', { mode: 'range', from: 2, count: 2, fromEnd: true });
check('倒数第 2 个为末端、朝词首删 2 个（删 de）：abcdef → abcf', tailFrom2 === 'abcf', tailFrom2);
check('倒数第 3 个起删 1 个：abcdef → abcef', run('abcdef', { mode: 'range', from: 3, count: 1, fromEnd: true }) === 'abcef', run('abcdef', { mode: 'range', from: 3, count: 1, fromEnd: true }));
check('从尾部数且起点超出词长 → 原名不变', run('abc', { mode: 'range', from: 99, count: 2, fromEnd: true }) === 'abc', run('abc', { mode: 'range', from: 99, count: 2, fromEnd: true }));
check('emoji 从尾部数：a😀b 倒数第 1 个起删 1 个 → a😀', run('a😀b', { mode: 'range', from: 1, count: 1, fromEnd: true }) === 'a😀', run('a😀b', { mode: 'range', from: 1, count: 1, fromEnd: true }));

// 4. 首尾之间
const between = (stem, patch) => run(stem, { mode: 'between', ...patch });
check('含两侧标记：A[xy]B → AB', between('A[xy]B', { left: '[', right: ']', includeLeft: true, includeRight: true }) === 'AB');
check('不含两侧标记：A[xy]B → A[]B', between('A[xy]B', { left: '[', right: ']', includeLeft: false, includeRight: false }) === 'A[]B');
check('只含左标记、保留右标记：A[xy]B → A]B', between('A[xy]B', { left: '[', right: ']', includeLeft: true, includeRight: false }) === 'A]B', between('A[xy]B', { left: '[', right: ']', includeLeft: true, includeRight: false }));
check('只留左标记（到结尾）：A[xy]B → A', between('A[xy]B', { left: '[', right: '', includeLeft: true, includeRight: false }) === 'A');
check('只留右标记、保留右标记：A[xy]B → ]B', between('A[xy]B', { left: '', right: ']', includeLeft: true, includeRight: false }) === ']B', between('A[xy]B', { left: '', right: ']', includeLeft: true, includeRight: false }));
check('只留右标记、连右标记一起删：A[xy]B → B', between('A[xy]B', { left: '', right: ']', includeLeft: true, includeRight: true }) === 'B', between('A[xy]B', { left: '', right: ']', includeLeft: true, includeRight: true }));
check('两个标记都空 → 不改名（引擎层兜底，界面另有报错）', between('abc', { left: '', right: '', includeLeft: true, includeRight: true }) === 'abc');
check('两个标记都空 → 规则卡报错', ruleError(normalizeRule({ id: 'e2', type: 'delete', enabled: true, mode: 'between', left: '', right: '' })) === '首尾之间模式下，起止标记至少要填一个', String(ruleError(normalizeRule({ id: 'e2', type: 'delete', enabled: true, mode: 'between', left: '', right: '' }))));
check('只填一个标记不算错', ruleError(normalizeRule({ id: 'e3', type: 'delete', enabled: true, mode: 'between', left: '[', right: '' })) === null);
check('左标记找不到 → 原名不变', between('plain', { left: '[', right: ']', includeLeft: true, includeRight: true }) === 'plain');
check('右标记找不到 → 原名不变', between('a[b', { left: '[', right: ']', includeLeft: true, includeRight: true }) === 'a[b');
check('右标记出现在左标记之前 → 原名不变（不反向剪）', between('a]b[c', { left: '[', right: ']', includeLeft: true, includeRight: true }) === 'a]b[c', between('a]b[c', { left: '[', right: ']', includeLeft: true, includeRight: true }));
check('emoji 前导（码元/码点换算）：😀[xy]B → 😀B', between('😀[xy]B', { left: '[', right: ']', includeLeft: true, includeRight: true }) === '😀B', between('😀[xy]B', { left: '[', right: ']', includeLeft: true, includeRight: true }));
check('同一标记成对出现：a|bc|d → ad', between('a|bc|d', { left: '|', right: '|', includeLeft: true, includeRight: true }) === 'ad', between('a|bc|d', { left: '|', right: '|', includeLeft: true, includeRight: true }));
check('多字标记：前缀_保留_文字 → 前缀文字', between('前缀_保留_文字', { left: '_', right: '_', includeLeft: true, includeRight: true }) === '前缀文字');
check('标记之间为空 → 无变化', between('A[]B', { left: '[', right: ']', includeLeft: false, includeRight: false }) === 'A[]B');

// 5. 字符集（按字符集合逐个删 —— 与「字符串」是两种语义）
const charset = (stem, patch) => run(stem, { mode: 'charset', ...patch });
check('删数字：abc123 → abc', charset('abc123', { chars: '0123456789', keep: false }) === 'abc');
check('只保留数字：abc123 → 123', charset('abc123', { chars: '0123456789', keep: true }) === '123');
check('字符集含多字节字符：a😀b1 删 😀 → ab1', charset('a😀b1', { chars: '😀', keep: false }) === 'ab1');
check('中文字符集：旧照片 001 删 旧 → 照片 001', charset('旧照片 001', { chars: '旧', keep: false }) === '照片 001');
check('空字符集报错', ruleError(normalizeRule({ id: 'e4', type: 'delete', enabled: true, mode: 'charset', chars: '' })) !== null);
check('全部字符被删 → 空名（交由空名策略处理）', charset('123', { chars: '0123456789', keep: false }) === '');

// 5b. 字符串（整串精确匹配，等价「替换成空」）
const text = (stem, patch) => run(stem, { mode: 'text', ...patch });
// 用户报的真实输入：字符集填 _90 1 会把 0/9/1/空格/_ 逐个删掉；字符串模式只认这一整串
check('字符串：ABC_90 1 → ABC（只删整串 _90 1）', text('ABC_90 1', { text: '_90 1' }) === 'ABC', text('ABC_90 1', { text: '_90 1' }));
check('同一输入用字符集会逐个删（09a0b9 → ab，证明两种模式语义不同）', charset('09a0b9', { chars: '09', keep: false }) === 'ab', charset('09a0b9', { chars: '09', keep: false }));
check('字符串：09 只删连写，不拆 0 和 9（09a0b9 → a0b9）', text('09a0b9', { text: '09' }) === 'a0b9', text('09a0b9', { text: '09' }));
check('字符串：整串多处出现全部删除（09-09 → -）', text('09-09', { text: '09' }) === '-', text('09-09', { text: '09' }));
check('字符串：找不到 → 原名不变', text('abc', { text: '09' }) === 'abc');
check('字符串：默认不区分大小写（AbC 删 abc → 空名）', text('AbC', { text: 'abc' }) === '');
check('字符串：区分大小写时不匹配 → 原名不变', text('AbC', { text: 'abc', caseSensitive: true }) === 'AbC');
check('字符串：区分大小写且一致 → 正常删除', text('AbC', { text: 'AbC', caseSensitive: true }) === '');
check('字符串：按字面匹配，点号不是通配符（a.b 删 . → ab）', text('a.b', { text: '.' }) === 'ab', text('a.b', { text: '.' }));
check('字符串：点号不匹配任意字符（abc 删 a.c → 原名不变）', text('abc', { text: 'a.c' }) === 'abc', text('abc', { text: 'a.c' }));
check('字符串：正则元字符按字面（a+b 删 + → ab）', text('a+b', { text: '+' }) === 'ab', text('a+b', { text: '+' }));
check('字符串：可删中文整串（旧照片_广州 → 旧照片）', text('旧照片_广州', { text: '_广州' }) === '旧照片', text('旧照片_广州', { text: '_广州' }));
check('字符串：可删前导空格（␠abc 删 ␠ → abc）', text(' abc', { text: ' ' }) === 'abc', JSON.stringify(text(' abc', { text: ' ' })));
check('字符串：空输入报错（不静默删空）', ruleError(normalizeRule({ id: 'e6', type: 'delete', enabled: true, mode: 'text', text: '' })) !== null);
check('字符串：有输入不报错', ruleError(normalizeRule({ id: 'e7', type: 'delete', enabled: true, mode: 'text', text: '09' })) === null);

// 6. 修剪
const trim = (stem, patch = {}) => run(stem, { mode: 'trim', ...patch });
check('默认剪空白：两空格 → ab', trim('  ab  ') === 'ab');
check('全角空格也剪：\\u3000ab\\u3000 → ab', trim('\u3000ab\u3000') === 'ab', JSON.stringify(trim('\u3000ab\u3000')));
check('制表与换行也剪', trim('\t\nab\r\n') === 'ab', JSON.stringify(trim('\t\nab\r\n')));
check('中间空格不受影响：a b → a b', trim('a b') === 'a b');
check('自定义字符连续剪：---ab--- → ab', trim('---ab---', { trimChars: '-' }) === 'ab');
check('自定义字符两端各不同：xxabyy → ab', trim('xxabyy', { trimChars: 'xy' }) === 'ab');
check('自定义字符不剪中间：a-b → a-b', trim('a-b', { trimChars: '-' }) === 'a-b');
check('自定义字符全被剪光：--- → 空名', trim('---', { trimChars: '-' }) === '');
check('自定义多字集合按字符：ababab 剪 ab → 空名', trim('ababab', { trimChars: 'ab' }) === '');
check('trim 模式无值不报错', ruleError(normalizeRule({ id: 'e5', type: 'delete', enabled: true, mode: 'trim' })) === null);

// 7. 旧存档兼容
const legacy = normalizeRule({ id: 'old', type: 'delete', enabled: true, mode: 'trim', from: 1, fromEnd: false, count: 3 });
check('旧规则缺 trimChars → 补空串', legacy.trimChars === '', JSON.stringify(legacy.trimChars));
check('旧规则缺 text / caseSensitive → 补空串与 false', legacy.text === '' && legacy.caseSensitive === false, JSON.stringify([legacy.text, legacy.caseSensitive]));
check('旧规则其余字段不改动', legacy.mode === 'trim' && legacy.count === 3 && legacy.from === 1);
check('旧规则求值等价旧行为（只剪空白）', run('  ab  ', { mode: 'trim' }) === 'ab');

// 8. 目录同样适用（重命名文件夹也要能删字符）
check('目录名同样执行删除规则：两空格目录 → 目录', run('  目录  ', { mode: 'trim' }, { isDir: true }) === '目录', JSON.stringify(run('  目录  ', { mode: 'trim' }, { isDir: true })));

// 9. 摘要
const sumRange = ruleSummary(normalizeRule({ id: 's1', type: 'delete', enabled: true, mode: 'range', from: 2, count: 3, fromEnd: false }));
check('摘要：按位置写明起点与个数', sumRange.includes('2') && sumRange.includes('3'), sumRange);
const sumEnd = ruleSummary(normalizeRule({ id: 's2', type: 'delete', enabled: true, mode: 'range', from: 2, count: 3, fromEnd: true }));
check('摘要：从尾部数用独立文案并点明朝结尾', sumEnd.includes('2') && /end|倒数|末尾/i.test(sumEnd), sumEnd);
const sumTrim = ruleSummary(normalizeRule({ id: 's3', type: 'delete', enabled: true, mode: 'trim', trimChars: '' }));
check('摘要：修剪未填字符时说明剪空白', /空白|whitespace|espacios/i.test(sumTrim), sumTrim);
const sumTrimChars = ruleSummary(normalizeRule({ id: 's4', type: 'delete', enabled: true, mode: 'trim', trimChars: '-' }));
check('摘要：修剪填了字符时写明该字符', sumTrimChars.includes('-') && sumTrimChars !== sumTrim, sumTrimChars);
const sumKeep = ruleSummary(normalizeRule({ id: 's5', type: 'delete', enabled: true, mode: 'charset', chars: '0123', keep: true }));
check('摘要：字符集保留模式写明字符集', sumKeep.includes('0123'), sumKeep);
const sumDrop = ruleSummary(normalizeRule({ id: 's6', type: 'delete', enabled: true, mode: 'charset', chars: '0123', keep: false }));
check('摘要：保留与删除是两句不同文案', sumDrop !== sumKeep, sumDrop);
const sumText = ruleSummary(normalizeRule({ id: 's7', type: 'delete', enabled: true, mode: 'text', text: '_90 1' }));
check('摘要：字符串模式写明要删的整串', sumText.includes('_90 1'), sumText);
const sumTextCase = ruleSummary(normalizeRule({ id: 's8', type: 'delete', enabled: true, mode: 'text', text: '_90 1', caseSensitive: true }));
check('摘要：区分大小写时另有说明', sumTextCase !== sumText && /区分|case|mayúscul|区別/i.test(sumTextCase), sumTextCase);
check('所有摘要都不是裸键', [sumRange, sumEnd, sumTrim, sumTrimChars, sumKeep, sumDrop, sumText, sumTextCase].every((s) => s && !s.includes('ruleSum.')));

// 10. 五语种文案齐全
const keys = ['f.trimChars', 'ph.trimChars', 'ruleErr.delMarkerRequired', 'ruleSum.trimChars', 'ruleSum.rangeEnd', 'o.text', 'f.deleteText', 'f.deleteTextHint', 'ph.deleteText', 'ruleErr.emptyDeleteText', 'ruleSum.textDelete', 'ruleSum.textDeleteInsensitive'];
for (const lang of ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'es-ES']) {
  const src = readFileSync(path.join(appRoot, 'src', 'locales', `${lang}.ts`), 'utf8');
  const missing = keys.filter((key) => !src.includes(`'${key}':`));
  check(`${lang} 的删除规则文案齐全（${keys.length} 条）`, missing.length === 0, missing.join(','));
}

// 11. 界面接线（防「引擎改了、界面没接」）
const editorSrc = readFileSync(path.join(appRoot, 'src', 'components', 'RuleEditor.tsx'), 'utf8');
const block = editorSrc.slice(editorSrc.indexOf('function DeleteEditor'), editorSrc.indexOf('function NumberEditor'));
check('编辑器五种模式都有入口', ['o.range', 'o.between', 'o.text', 'o.charset', 'o.trim'].every((k) => block.includes(`t('${k}')`)), 'modes');
check('五个方式按位置/内容分两行（各是一枚完整段控）', block.includes('data-testid="delete-mode"') && block.includes('testId="delete-mode-pos"') && block.includes('testId="delete-mode-content"'), 'seg-stack');
check('字符串输入带 testid 与说明行', block.includes('testId="delete-text"') && block.includes('data-testid="delete-text-hint"') && block.includes("t('f.deleteTextHint')"), 'text input');
check('字符串模式带大小写开关', block.includes('testId="delete-text-case"'), 'case toggle');
check('按位置的起点/个数输入带 testid', block.includes('testId="delete-from"') && block.includes('testId="delete-count"'));
check('「从尾部数」开关带 testid', block.includes('testId="delete-from-end"'), 'toggle');
check('「从尾部数」打开时给出如何删末尾 N 个的说明', block.includes('data-testid="delete-from-end-hint"') && block.includes("t('f.fromEndHint')"), 'hint');
check('首尾之间左右标记带 testid', block.includes('testId="delete-left"') && block.includes('testId="delete-right"'));
check('字符集输入带 testid', block.includes('testId="delete-chars"'));
check('修剪字符输入带 testid 与提示', block.includes('testId="delete-trim-chars"') && block.includes('data-testid="delete-trim-hint"'));
check('标记包含与「只保留」开关都带 testid（e2e 可点）', ['delete-include-left', 'delete-include-right', 'delete-keep'].every((id) => block.includes(`testId="${id}"`)), 'toggles');

console.log(`\n删除规则自测：${pass} 通过 / ${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
