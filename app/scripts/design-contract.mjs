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
 * 用于只想补拆某几个新令牌、其余保持冻结的场合。带了该参数时合同头部会写明本次只并了哪些前缀。
 *
 * 几何令牌归渲染层所有（见 RENDER_OWNED）：本脚本只解析设计稿的**声明值**，而布局真值要等
 * `npm run design:render`（e2e/design-audit.mjs）把设计 HTML 真渲染一遍才拿得到——两者在同一批键上
 * 并不相等（inspector 被 flex 压矮、rules 宽度被容器边距吃掉、个别皮肤把圆角显式置 0）。
 * 所以整份重生成时这里保留上一版合同里的几何值，只把差异打印出来；否则每次重生成都会用
 * 声明值盖掉渲染真值，让 design:parity 报出一堆与本次改动无关的红。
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

/** 渲染层拥有的几何令牌：真值来自 `npm run design:render`（设计 HTML 同视口渲染实测）。 */
const RENDER_OWNED = [
  '--titlebar-h', '--command-h', '--scope-h', '--list-head-h', '--thead-h', '--row-h',
  '--inspector-h', '--rules-w', '--row-r', '--card-r', '--inspector-r',
];

for (const [id, file] of Object.entries(FILES)) {
  const css = readCss(file);
  contract.sources[id] = file;
  contract.themes[id] = {
    light: tokens(block(css, `.theme-${id}`)),
    dark: tokens(block(css, `body.theme-${id}[data-mode="dark"]`)),
  };
}

const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;

// 几何令牌：保留上一版（渲染实测）的值，只把「稿里声明值 ≠ 渲染值」的差异打印出来
const geometryDiffs = [];
if (prev?.themes) {
  for (const id of Object.keys(FILES)) {
    for (const mode of ['light', 'dark']) {
      const frozen = prev.themes?.[id]?.[mode] || {};
      const next = contract.themes[id][mode];
      for (const key of RENDER_OWNED) {
        if (frozen[key] === undefined) continue;
        if (next[key] !== undefined && next[key] !== frozen[key]) {
          geometryDiffs.push(`${id}/${mode} ${key}: 保留渲染值 ${frozen[key]}（稿里声明 ${next[key]}）`);
        }
        next[key] = frozen[key];
      }
    }
  }
}

// --tokens=<前缀,...>：只并指定前缀，其余保持已冻结的基线
let output = contract;
if (MERGE_PREFIXES.length) {
  if (!prev) throw new Error('--tokens 模式需要已存在的合同做基线');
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
  contract.baselineKept = '未匹配 --tokens 前缀的令牌沿用上一版合同';
  console.log(`只并 ${MERGE_PREFIXES.join(', ')}：${merged.length} 处变更`);
  for (const line of merged) console.log(`  ${line}`);
}

// 合同还被 design:render 追加过 render / renderSource 等键，重生成必须原样留着
output = prev ? { ...prev, ...contract } : contract;
if (!MERGE_PREFIXES.length) {
  delete output.mergeOnly;
  delete output.baselineKept;
}
output.geometrySource = '几何令牌的几何真值来自 `npm run design:render`（设计 HTML 同视口渲染实测）；design:contract 只解析声明值做对照，不覆盖';

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`设计契约已生成：${OUT}`);
if (geometryDiffs.length) {
  console.log(`几何令牌保留渲染值，与稿里声明值不同 ${geometryDiffs.length} 处（这是设计稿声明 ≠ 渲染的已知差异，不是回归）：`);
  for (const line of geometryDiffs) console.log(`  ${line}`);
}
if (prev?.render) console.log('render 快照沿用上一版；要复核请跑 `npm run design:render`（会重新渲染设计 HTML 并回写）。');
for (const id of Object.keys(FILES)) {
  const t = contract.themes[id].light;
  console.log(
    `${id}: title=${t['--titlebar-h']} command=${t['--command-h']} scope=${t['--scope-h']} ` +
    `head=${t['--list-head-h']} thead=${t['--thead-h']} row=${t['--row-h']} ` +
    `inspector=${t['--inspector-h']} rules=${t['--rules-w']} rail=${t['--rail-w']}`,
  );
}
