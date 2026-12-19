/**
 * CSV → 对照表导入（map 规则）自测：
 * A 段纯函数（csvMappingToTable / escapeMapPart / 与 parseMapTable 的往返）
 * B 段接线与文案（五个语种键齐、错误码表、编辑器 testid、样式用令牌）
 */
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const outDir = path.join(appRoot, 'node_modules', '.cache', 'csvmap-test');
buildSync({
  entryPoints: [
    path.join(appRoot, 'src', 'lib', 'csvMap.ts'),
    path.join(appRoot, 'src', 'lib', 'mapTable.ts'),
  ],
  bundle: true,
  format: 'esm',
  outdir: outDir,
  logLevel: 'silent',
});

const { csvMappingToTable, escapeMapPart, csvMapErrorKey, isMappingHeader } =
  await import(pathToFileURL(path.join(outDir, 'csvMap.js')).href);
const { parseMapTable } = await import(pathToFileURL(path.join(outDir, 'mapTable.js')).href);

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
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log('A 纯函数');
{
  const r = csvMappingToTable('旧照片 001.jpg,春节 001.jpg\n旧照片 002.jpg,春节 002.jpg\n');
  check('两列直接映射', r.table === '旧照片 001.jpg=春节 001.jpg\n旧照片 002.jpg=春节 002.jpg' && r.rows === 2);
  check('默认逗号分隔', r.delimiter === ',');
  check('无表头不标跳过', r.headerSkipped === false && r.errors.length === 0);
}
{
  const r = csvMappingToTable('old,new\na.png,b.png\n');
  check('英文表头自动跳过', r.headerSkipped === true && r.rows === 1 && r.table === 'a.png=b.png');
}
{
  const r = csvMappingToTable('原名,新名\nA.jpg,B.jpg\n');
  check('中文表头自动跳过', r.headerSkipped === true && r.rows === 1);
}
{
  const r = csvMappingToTable('a.png;b.png\nc.png;d.png\n');
  check('分号分隔自动判定', r.delimiter === ';' && r.rows === 2);
}
{
  const r = csvMappingToTable('a.png\tb.png\n');
  check('制表符分隔（TSV）', r.delimiter === '\t' && r.rows === 1 && r.table === 'a.png=b.png');
}
{
  const r = csvMappingToTable('"a,1.png","b,2.png"\n');
  check('引号内逗号不算分隔', r.rows === 1 && r.table === 'a,1.png=b,2.png');
}
{
  const r = csvMappingToTable('"a\nb.png",c.png\n');
  check('引号内换行仍是一条', r.rows === 1 && r.table === 'a\nb.png=c.png');
}
{
  const r = csvMappingToTable('"say ""hi"".png",x.png\n');
  check('双引号转义还原', r.rows === 1 && r.table === 'say "hi".png=x.png');
}
{
  const r = csvMappingToTable('\ufeffa.png,b.png\n');
  check('BOM 被去掉', r.table === 'a.png=b.png');
}
{
  const r = csvMappingToTable('a.png,b.png\r\nc.png,d.png\r\n');
  check('CRLF 正常', r.rows === 2 && !r.table.includes('\r'));
}
{
  const r = csvMappingToTable('a.png,b.png,备注,多余\n');
  check('第三列起忽略', r.rows === 1 && r.table === 'a.png=b.png');
}
{
  const r = csvMappingToTable('onlyonecolumn\n');
  check('不足两列报错且不入表', r.rows === 0 && r.table === '' && r.errors[0]?.code === 'too-few-columns');
}
{
  const r = csvMappingToTable(',b.png\n');
  check('旧名为空报错', r.rows === 0 && r.errors[0]?.code === 'empty-key');
}
{
  const r = csvMappingToTable('"a.png,b.png\n');
  check('未闭合引号报错', r.errors.some((e) => e.code === 'unclosed-quote'));
}
{
  const r = csvMappingToTable('"a\tb.png",c.png\n');
  check('字段含制表符跳过并报错', r.rows === 0 && r.errors[0]?.code === 'tab-in-field');
}
{
  const r = csvMappingToTable('');
  check('空文件不产生表', r.rows === 0 && r.table === '' && r.errors.length === 0);
}
{
  const r = csvMappingToTable('old,new\n');
  check('只有表头时 rows 为 0 且标记跳过', r.rows === 0 && r.headerSkipped === true);
}
{
  const r = csvMappingToTable('\n\n a.png , b.png \n\n');
  check('空行忽略、两侧空格保留给 \\s', r.rows === 1 && r.table === '\\sa.png\\s=\\sb.png\\s', r.table);
}
{
  const weird = [' 前导空格.png', '尾随空格.png ', 'a=b.png', 'c\\d.png', '逗号,名.png', '引号"名.png', '等号=与\\反斜杠.png'];
  const csv = weird.map((n, i) => `"${n.replace(/"/g, '""')}",new${i}.png`).join('\n');
  const r = csvMappingToTable(csv);
  const back = parseMapTable(r.table, true);
  check('往返：怪名全部无损进入表格', r.rows === weird.length && back.errors.length === 0,
    `rows=${r.rows} errs=${JSON.stringify(back.errors)}`);
  check('往返：键与原文逐字相同', eq(back.entries.map((e) => e.key), weird),
    JSON.stringify(back.entries.map((e) => e.key)));
  check('往返：值原样', eq(back.entries.map((e) => e.value), weird.map((_, i) => `new${i}.png`)));
}
{
  check('escapeMapPart 转义 = 与反斜杠', escapeMapPart('a=b\\c') === 'a\\=b\\\\c');
  check('escapeMapPart 首尾空格写成 \\s', escapeMapPart(' a ') === '\\sa\\s');
  check('表头只认两列都是列名', isMappingHeader(['old', 'new']) && !isMappingHeader(['a.png', 'new']));
  check('错误码表四码齐全', ['too-few-columns', 'empty-key', 'unclosed-quote', 'tab-in-field']
    .every((c) => typeof csvMapErrorKey(c) === 'string' && csvMapErrorKey(c).startsWith('ruleErr.mapCsv')));
}

console.log('B 接线与文案');
{
  const langs = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'es-ES'];
  const fKeys = ['f.mapImport', 'f.mapImportHint', 'f.mapImportDone', 'f.mapImportHeader', 'f.mapImportErrors', 'f.mapImportEmpty'];
  const eKeys = ['ruleErr.mapCsvColumns', 'ruleErr.mapCsvEmptyKey', 'ruleErr.mapCsvQuote', 'ruleErr.mapCsvTab'];
  for (const lang of langs) {
    const text = readFileSync(path.join(appRoot, 'src', 'locales', `${lang}.ts`), 'utf8');
    const missF = fKeys.filter((k) => !text.includes(`'${k}':`));
    const missE = eKeys.filter((k) => !text.includes(`'${k}':`));
    check(`${lang}：导入文案 6 键 + 错误 4 键齐全`, missF.length === 0 && missE.length === 0,
      `缺 ${[...missF, ...missE].join(',')}`);
    check(`${lang}：带行号的错误文案都含 {line}`, eKeys.every((k) => {
      const line = text.split(/\r?\n/).find((l) => l.trim().startsWith(`'${k}':`)) || '';
      return line.includes('{line}');
    }));
  }
  const editor = readFileSync(path.join(appRoot, 'src', 'components', 'RuleEditor.tsx'), 'utf8');
  check('编辑器：四个导入 testid 都在', ['map-import', 'map-import-input', 'map-import-hint', 'map-import-result']
    .every((id) => editor.includes(`data-testid="${id}"`)));
  check('编辑器：导入走 csvMappingToTable 而不是第二套解析',
    editor.includes('csvMappingToTable(') && editor.includes("from '../lib/csvMap'"));
  check('编辑器：没有可用行时不改表', editor.includes('if (result.rows > 0) patch({ table: result.table });'));
  const css = readFileSync(path.join(appRoot, 'src', 'styles', 'app.css'), 'utf8');
  check('样式：导入按钮只从控件高度令牌取值', /\.map-import-btn\s*{[^}]*var\(--ds-control-h-sm\)/.test(css));
  check('样式：没有硬编码像素', !/\.map-import-btn\s*{[^}]*\b\d+px\b/.test(css));
}

console.log(`\n${pass} 通过 / ${fail} 失败`);
if (fail > 0) process.exit(1);