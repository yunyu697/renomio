/**
 * 五语种文案守卫。
 *
 * 只看源码里实际写死的 t('key') / translate('key')：
 *  A. 每个 key 必须在五套 locale 字典里都能找到；
 *  B. 同一 key 的 {placeholder} 集合必须完全一致，避免翻译时漏掉变量；
 *  C. 基础合理性：locale 文件可解析、已引用 key 数量足够。
 *
 * common.* / state.* / unit.* 由 foundation 的公共词条提供，不在各 locale 字典里，
 * 因此这里按前缀放行；其余 key 缺一个都算失败。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const srcRoot = path.join(appRoot, 'src');
const localeRoot = path.join(srcRoot, 'locales');
const locales = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'es-ES'];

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

const read = (file) => fs.readFileSync(file, 'utf8');
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

function parseLocale(file) {
  const text = read(file);
  const dict = new Map();
  const re = /(?:^|\n)\s*'([^']+)'\s*:\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")\s*,/g;
  for (const match of text.matchAll(re)) {
    dict.set(match[1], match[2] ?? match[3] ?? '');
  }
  return dict;
}

function placeholders(value) {
  return [...new Set([...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join(',');
}

const dicts = new Map();
for (const locale of locales) {
  const file = path.join(localeRoot, `${locale}.ts`);
  check(`locale 文件存在：${locale}`, fs.existsSync(file), file);
  const dict = parseLocale(file);
  check(`${locale} 词条可解析（>= 1400 条）`, dict.size >= 1400, `${dict.size} 条`);
  dicts.set(locale, dict);
}

const used = new Set();
const dynamic = new Set();
for (const file of walk(srcRoot)) {
  if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue;
  if (file.startsWith(localeRoot)) continue;
  const text = read(file);
  for (const match of text.matchAll(/\bt\(\s*'([^']+)'/g)) used.add(match[1]);
  for (const match of text.matchAll(/\btranslate\(\s*'([^']+)'/g)) used.add(match[1]);
  for (const match of text.matchAll(/\b(?:labelKey|titleKey|hintKey|descKey)\s*:\s*'([^']+)'/g)) used.add(match[1]);
  for (const match of text.matchAll(/\bt\(\s*`([^`]+)`/g)) dynamic.add(match[1]);
}

const foundationKeys = (key) => /^(common|state|unit)\./.test(key);
const required = [...used].filter((key) => !foundationKeys(key));

check('已引用的字面量文案 key 数量合理（>= 900）', required.length >= 900, `${required.length} 个`);
console.log(`  INFO  ${dynamic.size} 个模板字符串 key（枚举值由各自功能测试覆盖）：${[...dynamic].slice(0, 6).join(' | ')}`);

// 模板 key 无法从源码直接取到枚举值，这里把关键枚举族显式列出，避免再漏。
const dynamicRequired = [
  ...['gps', 'camera', 'time', 'thumbnail', 'all'].map((id) => `exif.scope.${id}`),
  ...['skip', 'suffix', 'overwrite'].map((id) => `policy.${id}`),
  ...['checking', 'download', 'verify', 'verified', 'ready', 'installing', 'restarting'].map(
    (id) => `update.phase.${id}`,
  ),
  ...['graphite', 'paper', 'ocean', 'moss', 'violet', 'amber'].map((id) => `palette.${id}`),
  ...['title', 'description', 'keywords', 'author', 'copyright', 'software', 'takenAt', 'headline',
    'bylineTitle', 'credit', 'source', 'model', 'city', 'location', 'latitude', 'longitude', 'artist',
    'album', 'year', 'track', 'genre', 'comment', 'albumArtist', 'lyrics', 'cover', 'subject',
    'lastModifiedBy', 'category', 'company', 'manager', 'template'].map((id) => `meta.field.${id}`),
  ...[1, 2, 3, 4, 5, 6].map((n) => `about.scope${n}`),
  ...[1, 2, 3].map((n) => `about.not${n}`),
  ...['taken', 'camera', 'iso', 'aperture', 'shutter', 'focal', 'lens', 'width', 'height', 'resolution',
    'title', 'artist', 'album', 'track', 'year', 'genre', 'composer', 'fontFamily', 'fontStyle',
    'fontVersion', 'fileVersion', 'keywords', 'caption', 'copyright', 'location', 'company', 'template']
    .map((id) => `o.meta${id[0].toUpperCase()}${id.slice(1)}`),
  ...['root-is-file', 'missing-root', 'missing-dir', 'bad-batch', 'batch-id-mismatch', 'bad-snapshot',
    'snapshot-id-mismatch', 'bad-rule-history', 'leftover-temp', 'orphan-backup']
    .map((code) => `settings.repairCode.${code}`),
  ...['create-dir', 'quarantine', 'delete-temp'].map((action) => `settings.repairAction.${action}`),
];
for (const locale of locales) {
  const dict = dicts.get(locale);
  const missing = dynamicRequired.filter((key) => !dict.has(key));
  check(`${locale} 覆盖模板 key 的已知枚举值`, missing.length === 0, missing.slice(0, 5).join(', '));
}

for (const locale of locales) {
  const dict = dicts.get(locale);
  const missing = required.filter((key) => !dict.has(key));
  check(`${locale} 覆盖全部已引用 key`, missing.length === 0, missing.slice(0, 5).join(', '));
}

const baseLocale = 'zh-CN';
const base = dicts.get(baseLocale);
for (const locale of locales) {
  if (locale === baseLocale) continue;
  const dict = dicts.get(locale);
  const mismatched = [];
  for (const key of required) {
    const baseValue = base.get(key);
    const value = dict.get(key);
    if (baseValue === undefined || value === undefined) continue;
    if (placeholders(baseValue) !== placeholders(value)) {
      mismatched.push(`${key} [${placeholders(baseValue)} != ${placeholders(value)}]`);
    }
  }
  check(`${locale} 的 {placeholder} 与 ${baseLocale} 一致`, mismatched.length === 0, mismatched.slice(0, 5).join(', '));
}

// 术语一致性：同一样东西只能有一种写法。机翻在这里最容易翻车——
// ja 曾出现「中文の約物」（中文残留 + 印刷术语）与 フォルダ / フォルダー 混用，
// es 曾用 subdirectorios 指代 carpeta 的子层级。都属人工校对范畴，靠断言钉住。
const glossary = [
  { locale: 'ja-JP', name: '统一写「フォルダー」', bad: /フォルダ(?!ー)/, hint: '改成 フォルダー' },
  { locale: 'ja-JP', name: '不出现简体中文词「中文」', bad: /中文/, hint: '改成 中国語' },
  { locale: 'es-ES', name: '目录只用 carpeta 系列', bad: /directorio/i, hint: '改成 carpeta / subcarpeta' },
  { locale: 'es-ES', name: '不出现中文汉字', bad: /[\u4e00-\u9fff]/, hint: '残留中文' },
];
for (const rule of glossary) {
  const dict = dicts.get(rule.locale);
  if (!dict) continue;
  const hits = [];
  for (const [key, value] of dict) {
    if (rule.bad.test(value)) hits.push(`${key}（${rule.hint}）`);
  }
  check(`${rule.locale} ${rule.name}`, hits.length === 0, hits.slice(0, 5).join(', '));
}

console.log(`\n文案五语种守卫：${pass} 通过 / ${fail} 失败`);
if (fail > 0) process.exit(1);
