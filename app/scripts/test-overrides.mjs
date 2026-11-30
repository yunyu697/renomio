/**
 * 手填名生命周期自测：pruneOverrides / dropOverrides。
 *
 * 这两条清理规则对应真实可感知的 BUG：
 * - 清空列表（或移除行/按筛选移除）后重新拖入同路径文件，旧手填名会「复活」；
 * - 改名成功后旧路径的手填名无人回收，映射无限增长。
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'renomio-overrides-'));
const source = readFileSync(join(root, 'src', 'lib', 'overrides.ts'), 'utf8');
const out = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const file = join(outDir, 'overrides.mjs');
writeFileSync(file, out);
const O = await import(pathToFileURL(file).href);

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : ` — ${detail}`}`);
};

const DIR = 'D:\\renomio';
const e = (name) => ({ path: `${DIR}\\${name}` });

// 1. 清空列表：全部清掉
{
  const overrides = { [`${DIR}\\a.txt`]: '甲.txt', [`${DIR}\\b.txt`]: '乙.txt' };
  const next = O.pruneOverrides(overrides, []);
  check('列表为空时清掉全部手填名', Object.keys(next).length === 0, JSON.stringify(next));
}

// 2. 移除部分行：只保留仍存在路径
{
  const overrides = { [`${DIR}\\a.txt`]: '甲.txt', [`${DIR}\\b.txt`]: '乙.txt' };
  const next = O.pruneOverrides(overrides, [e('b.txt')]);
  check('移除行后只删对应路径', Object.keys(next).length === 1 && next[`${DIR}\\b.txt`] === '乙.txt',
    JSON.stringify(next));
}

// 3. 无需变化时返回同一对象（避免每次 list 变动都触发无意义重渲染/重算）
{
  const overrides = { [`${DIR}\\a.txt`]: '甲.txt' };
  const next = O.pruneOverrides(overrides, [e('a.txt')]);
  check('无变化时返回原对象', next === overrides);
}

// 4. 改名成功：按被应用行的源路径删除
{
  const overrides = { [`${DIR}\\a.txt`]: '甲.txt', [`${DIR}\\b.txt`]: '乙.txt' };
  const next = O.dropOverrides(overrides, [`${DIR}\\a.txt`]);
  check('按源路径删手填名', Object.keys(next).length === 1 && next[`${DIR}\\b.txt`] === '乙.txt',
    JSON.stringify(next));
  check('一条都没命中时返回原对象', O.dropOverrides(overrides, ['D:\\other\\c.txt']) === overrides);
}

// 5. 大小写不同视为不同路径（键就是 entry.path 原样，避免与 buildRow 取值口径不一致）
{
  const overrides = { 'D:\\renomio\\A.TXT': '甲.txt' };
  const next = O.pruneOverrides(overrides, [e('a.txt')]);
  check('按原样比较路径，不做大小写折叠', Object.keys(next).length === 0, JSON.stringify(next));
}

rmSync(outDir, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
