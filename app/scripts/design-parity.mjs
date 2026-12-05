/**
 * 设计契约一致性检查：用设计稿解析出来的 design-contract.json 对比 E2E 采集的 skins.json。
 * 期望值全部来自设计稿，不再手写。
 *
 * 用法：node scripts/design-parity.mjs
 * 输入：design/design-contract.json、e2e/skins.json
 * 输出：design/design-parity.md；有差异时进程退出码 1。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const CONTRACT = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'design', 'design-contract.json'), 'utf8'));
const SKINS = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'e2e', 'skins.json'), 'utf8'));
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
  ['navW', '--rail-w', '左轨宽'],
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
  `- 应用实测：\`e2e/skins.json\`（E2E 无头浏览器 computed style）`,
  `- 结果：**${rows.filter((r) => r.pass).length} 项通过 / ${failed} 项不一致**`,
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
