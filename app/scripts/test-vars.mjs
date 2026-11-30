/**
 * 元变量模板自测：`<IF:条件|真|假>` 的语法边界与取值。
 *
 * 重点覆盖文档承诺、旧实现却做不到的三类写法：
 * - `>` / `<` 作为比较运算符（`<IF:#>3|多|少>`、`<IF:#<3|少|多>`）；
 * - 条件左侧写 `<EXT>`（带尖括号）与写 `EXT` 等价；
 * - 分支里再嵌变量 / 嵌套 `<IF>`，以及未知变量仍要报错（不能被新解析器吞掉）。
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'renomio-vars-'));

const source = readFileSync(join(root, 'src', 'lib', 'vars.ts'), 'utf8');
const out = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const file = join(outDir, 'vars.mjs');
writeFileSync(file, out);
const V = await import(pathToFileURL(file).href);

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

const ctx = (extra = {}) => ({ ...V.SAMPLE_VARS, ...extra });
const expand = (text, extra = {}) => V.expandTemplate(text, ctx(extra));
const scan = (text) => V.scanTemplate(text);

// 1. `>` 比较运算符：旧实现把它当标签收尾，条件只剩 `#`，整列标红
check('`<IF:#>3|多|少>` 不再被判成条件非法', scan('<IF:#>3|多|少>').condBad === '', scan('<IF:#>3|多|少>').condBad);
check('`<IF:#>3|多|少>` 序号 5 → 多', expand('<IF:#>3|多|少>', { counter: '05', counterRaw: 5 }) === '多',
  expand('<IF:#>3|多|少>', { counter: '05', counterRaw: 5 }));
check('`<IF:#>3|多|少>` 序号 2 → 少', expand('<IF:#>3|多|少>', { counter: '02', counterRaw: 2 }) === '少',
  expand('<IF:#>3|多|少>', { counter: '02', counterRaw: 2 }));

// 2. `<` 比较运算符：旧实现把 `<` 当嵌套起点，整段退化成字面量
check('`<IF:#<3|少|多>` 条件合法', scan('<IF:#<3|少|多>').condBad === '', scan('<IF:#<3|少|多>').condBad);
check('`<IF:#<3|少|多>` 序号 2 → 少', expand('<IF:#<3|少|多>', { counter: '02', counterRaw: 2 }) === '少',
  expand('<IF:#<3|少|多>', { counter: '02', counterRaw: 2 }));
check('`<IF:#<3|少|多>` 序号 5 → 多', expand('<IF:#<3|少|多>', { counter: '05', counterRaw: 5 }) === '多',
  expand('<IF:#<3|少|多>', { counter: '05', counterRaw: 5 }));

// 3. `>=` / `<=` / `!=` 与单词运算符
check('`<IF:#>=3|H|L>` 支持 >=', expand('<IF:#>=3|H|L>', { counter: '03', counterRaw: 3 }) === 'H');
check('`<IF:#<=3|H|L>` 支持 <=', expand('<IF:#<=3|H|L>', { counter: '04', counterRaw: 4 }) === 'L');
check('`<IF:#!=3|H|L>` 支持 !=', expand('<IF:#!=3|H|L>', { counter: '03', counterRaw: 3 }) === 'L');
check('`<IF:# ge 3|多|少>` 支持单词运算符', expand('<IF:# ge 3|多|少>', { counter: '05', counterRaw: 5 }) === '多');

// 4. 字符串比较与带尖括号的左侧变量
check('`<IF:EXT=jpg|J|X>` 命中 jpg', expand('<IF:EXT=jpg|J|X>') === 'J', expand('<IF:EXT=jpg|J|X>'));
check('`<IF:<EXT>=jpg|J|X>` 左侧带尖括号等价', expand('<IF:<EXT>=jpg|J|X>') === 'J', expand('<IF:<EXT>=jpg|J|X>'));
check('`<IF:<EXT>=jpg|J|X>` 左侧带尖括号不报未知变量', scan('<IF:<EXT>=jpg|J|X>').unknown === '',
  scan('<IF:<EXT>=jpg|J|X>').unknown);
check('`<IF:EXT=png|J|X>` 未命中 → 假分支', expand('<IF:EXT=png|J|X>') === 'X');

// 5. 数值比较（右侧是数字字面量）
check('`<IF:SIZE>1000|大|小>` 1MB → 大', expand('<IF:SIZE>1000|大|小>') === '大', expand('<IF:SIZE>1000|大|小>'));
check('`<IF:SIZE<1000|小|大>` 1MB → 大', expand('<IF:SIZE<1000|小|大>') === '大', expand('<IF:SIZE<1000|小|大>'));

// 6. 分支里嵌变量、嵌套 IF
check('真分支里的变量照常展开', expand('<IF:EXT=jpg|<NAME>|X>') === 'IMG_2048', expand('<IF:EXT=jpg|<NAME>|X>'));
check('嵌套 IF 按内层结果取分支',
  expand('<IF:EXT=jpg|<IF:NAME=IMG_2048|双|单>|X>') === '双',
  expand('<IF:EXT=jpg|<IF:NAME=IMG_2048|双|单>|X>'));
check('嵌套 IF 的内层假分支', expand('<IF:EXT=jpg|<IF:#>9|A|B>|X>', { counter: '01', counterRaw: 1 }) === 'B');

// 7. 省略假分支
check('省略假分支时未命中 → 空串', expand('<IF:EXT=png|PNG>') === '', expand('<IF:EXT=png|PNG>'));

// 8. 未知变量仍要报错（新解析器不能把它当字面量放过）
check('条件左侧未知变量仍报错', scan('<IF:FOO>3|A|B>').unknown === 'FOO', scan('<IF:FOO>3|A|B>').unknown);
check('分支里未知变量仍报错', scan('<IF:EXT=jpg|<BAR>|X>').unknown === 'BAR', scan('<IF:EXT=jpg|<BAR>|X>').unknown);

// 9. 没有运算符的条件仍要报错（不能被当成合法标签）
check('条件缺运算符 → condBad', scan('<IF:EXT|A|B>').condBad !== '', scan('<IF:EXT|A|B>').condBad);

// 10. 非 IF 的普通标签不受影响
check('`<DATE:yyyy>` 仍按自定义格式展开', expand('<DATE:yyyy>') === '2026', expand('<DATE:yyyy>'));
check('`<<#>+10>>` 仍按整数运算展开', expand('<<#>+10>>', { counter: '01', counterRaw: 1 }) === '11',
  expand('<<#>+10>>', { counter: '01', counterRaw: 1 }));
check('未闭合的 `<IF:` 按字面保留', expand('<IF:EXT=jpg|J') === '<IF:EXT=jpg|J', expand('<IF:EXT=jpg|J'));

rmSync(outDir, { recursive: true, force: true });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
