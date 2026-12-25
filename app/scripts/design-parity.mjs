/**
 * 设计契约一致性检查：用设计稿解析出来的 design-contract.json 对比 E2E 采集的 skins.json。
 * 期望值全部来自设计稿，不再手写。
 *
 * 用法：node scripts/design-parity.mjs
 * 输入：design/design-contract.json、e2e/skins-<皮肤>.json（缺该文件时回退 e2e/skins.json）
 *       E2E 按皮肤跑时会写各自的 skins-<皮肤>.json；旧的三皮肤合并文件 skins.json 只作兜底，
 *       否则新采集的字段（如弹窗令牌）会被旧合并文件盖掉，门禁永远读到过期值。
 * 输出：design/design-parity.md；有差异时进程退出码 1。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const CONTRACT = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'design', 'design-contract.json'), 'utf8'));
const LEGACY_SKINS = path.join(APP_ROOT, 'e2e', 'skins.json');
const LEGACY = fs.existsSync(LEGACY_SKINS) ? JSON.parse(fs.readFileSync(LEGACY_SKINS, 'utf8')) : {};
const SKIN_SOURCES = {};
function readSkin(id) {
  const own = path.join(APP_ROOT, 'e2e', `skins-${id}.json`);
  if (fs.existsSync(own)) {
    const data = JSON.parse(fs.readFileSync(own, 'utf8'));
    if (data[id]) {
      SKIN_SOURCES[id] = `e2e/skins-${id}.json`;
      return data[id];
    }
  }
  if (LEGACY[id]) {
    SKIN_SOURCES[id] = 'e2e/skins.json（兜底：该皮肤没跑过独立 E2E）';
    return LEGACY[id];
  }
  return null;
}
const SKINS = { hig: readSkin('hig'), fluent: readSkin('fluent'), material: readSkin('material') };
const OUT = path.join(APP_ROOT, 'design', 'design-parity.md');

const px = (v) => Math.round(Number.parseFloat(v));

/** 生成戳：本文件是脚本产物，没人重跑就会永久停在旧结论，所以头部必须自带命令与时间。 */
const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const METRICS = [
  ['titleH', '--titlebar-h', '标题栏'],
  ['toolbarH', '--command-h', '命令条'],
  ['pathH', '--scope-h', '路径条'],
  ['listHeadH', '--list-head-h', '列表头'],
  ['theadH', '--thead-h', '表头'],
  ['rowH', '--row-h', '数据行'],
  ['rulesWidth', '--rules-w', '规则链宽'],
  // 左轨宽（--rail-w）不在比对范围：1.6.x 起左栏整体删除，三皮肤都不再有 .nav，
  // E2E 也在断言 navDisplay === 'missing'；设计稿里 fluent / material 仍留 54px 属残留。
  // 拿一个产品里已不存在的面去比对，只会得到「实测 0 / 设计 54」的假红。
];

const rows = [];
let failed = 0;

for (const id of ['hig', 'fluent', 'material']) {
  const tokens = CONTRACT.themes[id].light;
  const actual = SKINS[id];
  if (!actual) {
    rows.push({ theme: id, metric: 'skin', expected: '存在', actual: '缺失', pass: false });
    failed += 1;
    continue;
  }
  for (const [key, token, label] of METRICS) {
    const expected = px(tokens[token]);
    const got = actual[key];
    const pass = expected === got;
    if (!pass) failed += 1;
    rows.push({ theme: id, metric: label, token, expected, actual: got, pass });
  }
  const expectedInspector = px(tokens['--inspector-h']);
  // 设计令牌是检查器外框总高，实测也必须取外框，不能把头/正文相加后漏掉边框。
  const gotInspector = actual.inspectorH;
  const pass = expectedInspector === gotInspector;
  if (!pass) failed += 1;
  rows.push({
    theme: id, metric: '检查器总高', token: '--inspector-h',
    expected: expectedInspector, actual: gotInspector, pass,
  });
}

// 弹窗角色令牌：圆角 / 底色 / 头部底色 / 阴影。DPP-1.0 §7.1 原则二要求三套皮肤各一组 kit 值，
// 不许被共用层抹平成同一组数；§7.2 要求每个值都能追到官方 kit 节点（出处见 design/kit-registry.md）。
const normColor = (v) => {
  const s = String(v ?? '').trim();
  const hex = s.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = hex[1];
    return `rgb(${Number.parseInt(n.slice(0, 2), 16)}, ${Number.parseInt(n.slice(2, 4), 16)}, ${Number.parseInt(n.slice(4, 6), 16)})`;
  }
  const rgb = s.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const p = rgb[1].split(',').map((x) => Number.parseFloat(x));
    return p.length === 4 && p[3] < 1
      ? `rgba(${p[0]}, ${p[1]}, ${p[2]}, ${p[3]})`
      : `rgb(${p[0]}, ${p[1]}, ${p[2]})`;
  }
  return s;
};
const shadowLayers = (v) => String(v ?? '')
  .split(/,(?![^(]*\))/)
  .map((part) => part.trim())
  .filter(Boolean)
  .map((part) => {
    const cm = part.match(/rgba?\(([^)]+)\)/i);
    const color = cm ? cm[1].split(',').map(Number) : [];
    const nums = (part.replace(/rgba?\([^)]*\)/i, ' ').match(/-?\d*\.?\d+/g) || []).map(Number);
    return {
      x: nums[0] ?? 0,
      y: nums[1] ?? 0,
      blur: nums[2] ?? 0,
      spread: nums[3] ?? 0,
      a: Number((color[3] ?? 1).toFixed(2)),
      rgb: color.slice(0, 3).join(','),
    };
  })
  .sort((p, q) => p.y - q.y || p.blur - q.blur || p.a - q.a);
const sameShadow = (a, b) => {
  const x = shadowLayers(a);
  const y = shadowLayers(b);
  if (!x.length || x.length !== y.length) return false;
  return x.every((l, i) => Math.abs(l.x - y[i].x) <= 0.5
    && Math.abs(l.y - y[i].y) <= 0.5
    && Math.abs(l.blur - y[i].blur) <= 0.5
    && Math.abs(l.spread - y[i].spread) <= 0.5
    && Math.abs(l.a - y[i].a) <= 0.01
    && l.rgb === y[i].rgb);
};

const DIALOG_CHECKS = [
  ['弹窗圆角', '--dialog-r', 'dialogRadius', (a, b) => String(a).trim() === String(b).trim()],
  ['弹窗底色', '--dialog-bg', 'dialogBg', (a, b) => normColor(a) === normColor(b)],
  ['弹窗头部底色', '--dialog-head-bg', 'dialogHeadBg', (a, b) => normColor(a) === normColor(b)],
  ['弹窗阴影', '--dialog-shadow', 'dialogShadow', sameShadow],
];

for (const id of ['hig', 'fluent', 'material']) {
  const tokens = CONTRACT.themes[id].light;
  const actual = SKINS[id];
  if (!actual) continue;
  for (const [label, token, field, equal] of DIALOG_CHECKS) {
    const expected = tokens[token];
    const got = actual[field];
    const pass = expected != null && got != null && equal(expected, got);
    if (!pass) failed += 1;
    rows.push({ theme: id, metric: label, token, expected, actual: got ?? '缺失', pass });
  }
}

// M3 的面板层级：工作区 #fef7ff，文件列表与规则链各是一张白卡，列表外框透明。
const m3 = SKINS.material;
const m3ColorChecks = [
  ['工作区底色', 'rgb(254, 247, 255)', m3.workspaceBg],
  ['文件列表外框透明', 'rgba(0, 0, 0, 0)', m3.mainBg],
  ['文件列表表体白卡', 'rgb(255, 255, 255)', m3.tableBg],
  ['列表标题条白卡', 'rgb(255, 255, 255)', m3.listHeadBg],
  ['规则链白卡', 'rgb(255, 255, 255)', m3.rulesBg],
  ['表体下圆角', '20px', m3.tableRadius],
];
for (const [label, expected, actual] of m3ColorChecks) {
  const pass = expected === actual;
  if (!pass) failed += 1;
  rows.push({ theme: 'material', metric: label, token: 'color', expected, actual, pass });
}

const lines = [
  '# 设计契约一致性报告',
  '',
  `- 设计契约：\`design/design-contract.json\`（由三份设计 HTML 自动解析）`,
  `- 应用实测：${Object.entries(SKIN_SOURCES).map(([id, src]) => `${id} ← \`${src}\``).join('；')}（E2E 无头浏览器 computed style）`,
  `- 结果：**${rows.filter((r) => r.pass).length} 项通过 / ${failed} 项不一致**`,
  `- 不含：左轨宽 \`--rail-w\`（1.6.x 起左栏整体删除，三皮肤均无 \`.nav\`；设计稿仍留 54px 属残留，不参与比对）`,
  `- 生成：\`npm run design:parity\` · ${stamp()}（本地时间，脚本产物；未重跑即过期）`,
  '',
  '| 皮肤 | 项目 | 设计稿令牌 | 设计值 | 应用实测 | 结果 |',
  '| --- | --- | --- | --- | --- | --- |',
  ...rows.map((r) => `| ${r.theme} | ${r.metric} | ${r.token} | ${r.expected} | ${r.actual} | ${r.pass ? '✅' : '❌'} |`),
];

fs.writeFileSync(OUT, `${lines.join('\n')}\n`, 'utf8');
console.log(`设计一致性报告：${OUT}`);
console.log(`结果：${rows.filter((r) => r.pass).length} 项通过 / ${failed} 项不一致`);
if (failed) process.exit(1);
