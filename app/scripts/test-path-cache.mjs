import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'renomio-pathcache-'));

writeFileSync(join(outDir, 'i18n.mjs'), 'export function t(key) { return key; }\n');

const source = readFileSync(join(root, 'src', 'lib', 'pathCache.ts'), 'utf8').replace(/from '\.\/(validate|types)'/g, "from './$1.mjs'");
writeFileSync(join(outDir, 'pathCache.mjs'), ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const validateSource = readFileSync(join(root, 'src', 'lib', 'validate.ts'), 'utf8').replace("from '../i18n'", "from './i18n.mjs'");
writeFileSync(join(outDir, 'validate.mjs'), ts.transpileModule(validateSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);

const M = await import(pathToFileURL(join(outDir, 'pathCache.mjs')).href);

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass += 1; console.log(`  PASS  ${name}`); }
  else { fail += 1; console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
};

const win = { os: 'windows', separator: '\\', caseSensitive: false, componentLimit: 255, pathHardLimit: 32767, pathWarnThreshold: 1000 };
const mac = { ...win, os: 'macos', separator: '/', caseSensitive: false };
const linux = { ...win, os: 'linux', separator: '/', caseSensitive: true };

{
  const cache = { 'D:\\a\\x.txt': true, 'D:\\a\\y.txt': true };
  const out = M.dropPathKeys(cache, ['D:\\a\\x.txt'], win);
  check('命中：删掉指定项', !('D:\\a\\x.txt' in out) && 'D:\\a\\y.txt' in out, JSON.stringify(out));
  check('命中：返回新对象', out !== cache);
  check('命中：不改原对象', 'D:\\a\\x.txt' in cache);
}

{
  const cache = { 'D:\\a\\x.txt': true };
  const out = M.dropPathKeys(cache, ['D:\\a\\missing.txt'], win);
  check('未命中：引用不变', out === cache);
}

{
  const cache = { 'd:\\a\\x.txt': 1 };
  const out = M.dropPathKeys(cache, ['D:\\A\\X.TXT'], win);
  check('Windows 大小写/分隔符折叠后命中', Object.keys(out).length === 0, JSON.stringify(out));
  const macOut = M.dropPathKeys({ '/a/x.txt': 1 }, ['/A/X.TXT'], mac);
  check('macOS 大小写不敏感也命中', Object.keys(macOut).length === 0, JSON.stringify(macOut));
  const linuxOut = M.dropPathKeys({ '/a/x.txt': 1 }, ['/A/X.TXT'], linux);
  check('Linux 大小写敏感不误删', Object.keys(linuxOut).length === 1, JSON.stringify(linuxOut));
}

{
  const cache = { a: 1, b: 2, c: 3 };
  const out = M.dropPathKeys(cache, [], win);
  check('空路径：引用不变', out === cache);
}

{
  const cache = { 'C:/a/one.bin': 'png', 'C:/a/two.bin': 'jpg' };
  const out = M.dropPathKeys(cache, ['C:\\a\\one.bin'], win);
  check('缓存键用斜杠、路径用反斜杠也能对上', Object.keys(out).join(',') === 'C:/a/two.bin', JSON.stringify(out));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
