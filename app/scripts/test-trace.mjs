/**
 * 逐规则归因（PreviewRow.trace）自测：纯逻辑断言，不启动 GUI。
 *
 * 关键语义（都是「界面上会怎么显示」的直接依据）：
 * - 每条启用且合法的规则都产出一个 step，顺序即执行顺序；
 * - changed=false 必须区分出「模式未命中」「编号被排除」「目录不适用」；
 * - 关闭 collectTrace 时 trace 必须是 undefined（大列表的降级路径）；
 * - finalizePreview 的浅拷贝不能把 trace 弄丢。
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'renomio-trace-'));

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
  env, strictWindowsNames: true, readonlySkip: false, diskExists: {}, collectTrace: true, ...extra,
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

const replaceRule = (extra = {}) => ({
  id: 'r1', type: 'replace', enabled: true,
  find: 'IMG_', replace: 'PHOTO_', caseSensitive: true, regex: false, nth: 0,
  ...extra,
});
const extRule = (extra = {}) => ({
  id: 'e1', type: 'ext', enabled: true,
  mode: 'replace', value: 'png', position: 'prefix', caseMode: 'lower',
  ...extra,
});
const numberRule = (extra = {}) => ({
  id: 'n1', type: 'number', enabled: true, expression: '<#>',
  start: 1, step: 1, digits: 2, padChar: '0',
  groupBy: 'none', exclude: '', byPath: false, writeVar: '', onlyChecked: false,
  ...extra,
});

function rowOf(target, rules, opts) {
  const built = P.buildPreviewRows([target], rules, opts);
  return P.finalizePreview(built, opts).rows[0];
}

// 1) 命中 + 扩展名改动：一步一条，前后值与 changed 都准
{
  const row = rowOf(entry('IMG_001.jpg'), [replaceRule(), extRule()], optsOf());
  const trace = row.trace ?? [];
  check('命中链：两步对应两条规则', trace.length === 2, `got ${trace.length}`);
  check('命中链：最终名正确', row.newName === 'PHOTO_001.png', row.newName);
  check('第 1 步只改主体', trace[0]?.changed === true
    && trace[0]?.beforeStem === 'IMG_001' && trace[0]?.afterStem === 'PHOTO_001'
    && trace[0]?.beforeExt === 'jpg' && trace[0]?.afterExt === 'jpg');
  check('第 2 步只改扩展名', trace[1]?.changed === true
    && trace[1]?.beforeExt === 'jpg' && trace[1]?.afterExt === 'png'
    && trace[1]?.beforeStem === 'PHOTO_001' && trace[1]?.afterStem === 'PHOTO_001');
}

// 2) 模式未命中：changed=false 且前后一致
{
  const row = rowOf(entry('IMG_001.jpg'), [replaceRule({ id: 'r2', find: 'ZZZ' }), replaceRule()], optsOf());
  const trace = row.trace ?? [];
  check('未命中：仍保留该规则的步骤', trace.length === 2);
  check('未命中：changed=false', trace[0]?.changed === false);
  check('未命中：前后主体相同', trace[0]?.beforeStem === trace[0]?.afterStem);
  check('未命中的规则不吞掉后面的命中', trace[1]?.changed === true && row.newName === 'PHOTO_001.jpg', row.newName);
}

// 3) 编号被排除：changed=false（不是「没这条规则」）
{
  const row = rowOf(entry('IMG_001.jpg'), [numberRule({ exclude: 'IMG_*' })], optsOf());
  const trace = row.trace ?? [];
  check('编号排除：仍产出一个步骤', trace.length === 1, `got ${trace.length}`);
  check('编号排除：changed=false', trace[0]?.changed === false);
  check('编号排除：名字不变', row.newName === 'IMG_001.jpg', row.newName);
}

// 4) 未启用的规则不占步骤
{
  const row = rowOf(entry('IMG_001.jpg'), [replaceRule({ enabled: false }), replaceRule({ id: 'r3' })], optsOf());
  check('禁用规则不进归因', (row.trace ?? []).length === 1);
}

// 5) 目录 + 扩展名规则：不适用记作未命中，而不是跳过
{
  const dir = entry('IMG_001', { isDir: true });
  const row = P.finalizePreview(P.buildPreviewRows([dir], [extRule()], optsOf()), optsOf()).rows[0];
  check('目录的扩展名规则记作未命中', row.trace?.[0]?.changed === false);
}

// 6) 关闭收集：trace 必须是 undefined（大列表降级）
{
  const row = rowOf(entry('IMG_001.jpg'), [replaceRule()], optsOf({ collectTrace: false }));
  check('关闭收集时没有 trace 字段', row.trace === undefined);
}

console.log(`\n逐规则归因：${pass} 通过 / ${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
