/**
 * 从确认的设计 HTML 里抽取设计令牌，生成 app/design/design-contract.json。
 * 设计稿是唯一来源；应用 CSS 与设计一致性检查都读这份 JSON，不再手写期望值。
 *
 * 用法：
 *   node scripts/design-contract.mjs [设计稿目录]
 *   node scripts/design-contract.mjs --tokens=--dialog- [设计稿目录]
 * 默认目录：C:/Users/Tyler Zhang/Doubao/chats/2026-11-24/new-chat-10
 *
 * `--tokens=<前缀,...>`：只把名字以该前缀开头的令牌并回现有合同，其余令牌保持原值。
 * 用于设计稿存在未确认的基线漂移时补拆新令牌：整份重生成会把无关历史基线一起改写，
 * 让 design:parity 报出与本次改动无关的红。带了该参数时合同头部会写明本次只并了哪些前缀。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const OUT = path.join(APP_ROOT, 'design', 'design-contract.json');

const ARGS = process.argv.slice(2);
const TOKENS_ARG = ARGS.find((a) => a.startsWith('--tokens='));
const MERGE_PREFIXES = TOKENS_ARG
  ? TOKENS_ARG.slice('--tokens='.length).split(',').map((s) => s.trim()).filter(Boolean)
  : [];
const DESIGN_DIR = ARGS.find((a) => !a.startsWith('--')) || 'C:/Users/Tyler Zhang/Doubao/chats/2026-11-24/new-chat-10';
const FILES = {
  hig: 'Renomio-重设计-Apple-HIG.html',
  fluent: 'Renomio-重设计-Fluent-2.html',
  material: 'Renomio-重设计-Material-3.html',
};

function readCss(file) {
  const html = fs.readFileSync(path.join(DESIGN_DIR, file), 'utf8');
  const style = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  if (!style) throw new Error(`${file} 里没有 <style> 块`);
  return style[1];
}

/** 取 selector 后面第一对花括号内的声明块，花括号按层级配对。 */
function block(css, selector) {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`找不到选择器：${selector}`);
  const open = css.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error(`选择器未闭合：${selector}`);
}

function tokens(decls) {
  const out = {};
  for (const m of decls.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    out[`--${m[1]}`] = m[2].trim();
  }
  return out;
}

const contract = {
  generatedAt: new Date().toISOString(),
  designDir: DESIGN_DIR,
  sources: {},
  themes: {},
};

for (const [id, file] of Object.entries(FILES)) {
  const css = readCss(file);
  contract.sources[id] = file;
  contract.themes[id] = {
    light: tokens(block(css, `.theme-${id}`)),
    dark: tokens(block(css, `body.theme-${id}[data-mode="dark"]`)),
  };
}

// --tokens=<前缀,...>：只并指定前缀，其余保持已冻结的基线
let output = contract;
if (MERGE_PREFIXES.length) {
  const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const merged = [];
  for (const id of Object.keys(FILES)) {
    for (const mode of ['light', 'dark']) {
      const next = { ...(prev.themes?.[id]?.[mode] || {}) };
      for (const [k, v] of Object.entries(contract.themes[id][mode])) {
        if (!MERGE_PREFIXES.some((p) => k.startsWith(p))) continue;
        if (next[k] !== v) merged.push(`${id}/${mode} ${k}: ${next[k] ?? '∅'} → ${v}`);
        next[k] = v;
      }
      contract.themes[id][mode] = next;
    }
  }
  contract.mergeOnly = MERGE_PREFIXES;
  contract.baselineKept = '未匹配 --tokens 前缀的令牌沿用上一版合同（设计稿存在未确认的基线漂移）';
  // 合同还被 design:render 追加过 render / renderSource 等键，局部合并必须原样留着
  output = { ...prev, ...contract };
  console.log(`只并 ${MERGE_PREFIXES.join(', ')}：${merged.length} 处变更`);
  for (const line of merged) console.log(`  ${line}`);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`设计契约已生成：${OUT}`);
for (const id of Object.keys(FILES)) {
  const t = contract.themes[id].light;
  console.log(
    `${id}: title=${t['--titlebar-h']} command=${t['--command-h']} scope=${t['--scope-h']} ` +
    `head=${t['--list-head-h']} thead=${t['--thead-h']} row=${t['--row-h']} ` +
    `inspector=${t['--inspector-h']} rules=${t['--rules-w']} rail=${t['--rail-w']}`,
  );
}
