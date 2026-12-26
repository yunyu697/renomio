/* refresh-design-boards —— 把三份定稿设计稿追平到 1.10.2 现行结构（N-03）
 *
 * 为什么用脚本改而不是手工重画：这三份 HTML 同时是**几何基准**（`e2e/design-audit.mjs`
 * 直接量它们，`scripts/design-contract.mjs` 从它们抽令牌契约）。手画一遍等于把基准改成
 * 另一份凭记忆的稿子；脚本化改动只剩「结构差异」这一层，改了什么、改了几处都能数出来。
 *
 * 本轮只做结构追平，不重画视觉语言：
 *   ① 删左栏遗留（`.rail*` / `has-rail` / `--rail-w`）——产品 1.5 期已删左栏；
 *   ② 主列与规则栏的间距改成各皮肤现行值（HIG 12 / Fluent 4 / M3 16）；
 *   ③ 检查器补第 7 段「归因」（产品已 7 段：属性/元数据/时间/整理/EXIF/编码/归因）；
 *   ④ 设置板从「单页外观」改成 6 段导航（外观/命名/变量/数据/系统/更新）；
 *   ⑤ 板头与「设计说明」补口径：版本、几何基准说明、以及「哪些状态只在应用侧断言里」。
 *
 * 用法：
 *   node scripts/refresh-design-boards.mjs --check    只算不改（打印每处命中数）
 *   node scripts/refresh-design-boards.mjs            就地改写三份稿
 *   node scripts/refresh-design-boards.mjs --dir=<设计稿目录>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(APP_ROOT, '..');
const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const DIR = (args.find((a) => a.startsWith('--dir=')) || '').replace('--dir=', '')
  || process.env.RENOMIO_DESIGN_DIR
  || 'C:/Users/Tyler Zhang/Doubao/chats/2026-11-24/new-chat-10';
const VERSION = fs.readFileSync(path.join(REPO_ROOT, 'VERSION'), 'utf8').trim();

const BOARDS = [
  { file: 'Renomio-重设计-Apple-HIG.html', skin: 'HIG', gutterPx: 12, gutterFrom: '.main { padding: 8px 0 8px 8px; margin-right: 27px; }', gutterTo: '.main { padding: 8px 0 8px 8px; margin-right: 12px; }', caption: '原生 macOS 语汇 / 底部检查器 / 右侧规则浮层' },
  { file: 'Renomio-重设计-Fluent-2.html', skin: 'Fluent 2', gutterPx: 4, gutterFrom: '.main { margin-right: -2px; }', gutterTo: '.main { margin-right: 4px; }', caption: 'Mica 层次 / 命令条与图标轨 / 固定规则 pane' },
  { file: 'Renomio-重设计-Material-3.html', skin: 'Material 3', gutterPx: 16, gutterFrom: '.main { padding: 14px 0 14px 14px; gap: 10px; margin-right: 34px; }', gutterTo: '.main { padding: 14px 0 14px 16px; gap: 10px; margin-right: 16px; }', rulesW: { from: 320, to: 322 }, extraCss: '.workspace > .rules { margin-right: 16px; }', caption: 'Tonal surface / 侧边规则 sheet / 大标题' },
];

const CSS_EXTRA = `
/* ===== 1.10.2 刷新：归因段、设置分段（结构与产品一致，取值仍走各皮肤令牌） ===== */
.trace-line { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 10px; }
.settings-nav { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 10px; }
`;

const TRACE_FN = `function traceHtml(one, sel) {
  const f = one || sel[0];
  const segs = [
    { text: 'Final', src: '替换名称片段' },
    { text: '_2024-05-18', src: '前置拍摄日期' },
    { text: '_001', src: '连续编号' },
    { text: '.jpg', src: '扩展名小写' },
  ];
  const chips = segs.map((s) => \`<span class="token-chip" title="\${s.src}">\${s.text}</span>\`).join('');
  const list = rules.map((r, i) => \`<div class="detail-item">第 \${i + 1} 段 <b>\${r.title}</b> · \${r.enabled ? '已启用' : '已停用'} · 命中 \${r.hits}</div>\`).join('');
  return \`<div class="detail-main">
    <div class="detail-title"><b>归因</b><span>\${one ? f.newName : \`\${sel.length} 个对象\`}</span></div>
    <div class="trace-line">\${chips}</div>
    <div class="detail-grid">\${list}</div>
    <p class="setting-copy">新名称逐段可追：每段由哪条规则产生、命中几项；没有规则认领的字符按「原样保留」标出。</p>
  </div>
\`;
}
`;

/** 设置板：6 段导航 + 每段一页（结构对齐 SETTINGS_TABS，取值仍由 settings-dialog.tokens.json 定） */
const settingsAside = () => `<aside id="settingsSheet" class="side-sheet wide" hidden aria-label="设置">
<header><div><span class="sheet-kicker">设置</span><h3>设置</h3></div><button class="icon-button quiet" data-action="close-sheet" type="button"><span data-icon="x"></span></button></header>
<div class="sheet-body">
<div class="segmented settings-nav" role="tablist" aria-label="设置分段">
<button class="on" type="button" role="tab" data-settings-page="appearance">外观</button>
<button type="button" role="tab" data-settings-page="names">命名</button>
<button type="button" role="tab" data-settings-page="vars">变量</button>
<button type="button" role="tab" data-settings-page="data">数据</button>
<button type="button" role="tab" data-settings-page="system">系统</button>
<button type="button" role="tab" data-settings-page="updates">更新</button>
</div>
<div class="settings-page" data-settings-body="appearance">
<div class="setting-block"><span class="setting-label">外观</span><div class="segmented appearance-seg" role="group" aria-label="外观模式"><button class="on" type="button" data-mode="light">浅色</button><button type="button" data-mode="dark">深色</button><button type="button" data-mode="system">跟随系统</button></div></div>
<div class="setting-block"><span class="setting-label">配色</span><div class="palette-grid" role="group" aria-label="配色方案">
<button class="palette on" type="button" data-palette="brand"><i class="brand"></i><span>品牌</span></button>
<button class="palette" type="button" data-palette="azure"><i class="azure"></i><span>海蓝</span></button>
<button class="palette" type="button" data-palette="violet"><i class="violet"></i><span>紫罗兰</span></button>
<button class="palette" type="button" data-palette="teal"><i class="teal"></i><span>青绿</span></button>
<button class="palette" type="button" data-palette="amber"><i class="amber"></i><span>琥珀</span></button>
</div></div>
<div class="setting-block"><span class="setting-label">列表密度</span><div class="segmented density-seg"><button class="on" type="button" data-density="comfortable">舒适</button><button type="button" data-density="compact">紧凑</button></div></div>
</div>
<div class="settings-page" data-settings-body="names" hidden>
<div class="setting-block"><span class="setting-label">扩展名</span><label class="setting-row"><span>统一为小写</span><span class="switch on"></span></label><label class="setting-row"><span>保留多点扩展名（.tar.gz 视作一体）</span><span class="switch on"></span></label></div>
<div class="setting-block"><span class="setting-label">冲突</span><label class="setting-row"><span>目标已存在时自动追加序号</span><span class="switch on"></span></label><label class="form-field">冲突策略<select><option>追加序号</option><option>跳过并标记</option><option>覆盖</option></select></label></div>
</div>
<div class="settings-page" data-settings-body="vars" hidden>
<div class="setting-block"><span class="setting-label">可用变量</span><div class="trace-line"><span class="token-chip">{原名}</span><span class="token-chip">{日期}</span><span class="token-chip">{序号}</span><span class="token-chip">{扩展名}</span><span class="token-chip">{父目录}</span></div><p class="setting-copy">变量在规则输入里直接写，预览即时展开；没有对应内容的变量不会留空占位。</p></div>
</div>
<div class="settings-page" data-settings-body="data" hidden>
<div class="setting-block"><span class="setting-label">安全</span><label class="setting-row"><span>更名前写 .bak 备份</span><span class="switch on"></span></label><label class="setting-row"><span>允许从 .bak 逐条还原</span><span class="switch on"></span></label></div>
<div class="setting-block"><span class="setting-label">数据目录</span><p class="setting-copy">规则快照、历史与设置都存在数据目录里；换机器时整目录带走即可。</p></div>
</div>
<div class="settings-page" data-settings-body="system" hidden>
<div class="setting-block"><span class="setting-label">Windows</span><label class="setting-row"><span>长路径支持（>260 字符）</span><span class="switch on"></span></label><label class="setting-row"><span>完成后打开目标目录</span><span class="switch"></span></label></div>
</div>
<div class="settings-page" data-settings-body="updates" hidden>
<div class="setting-block"><span class="setting-label">版本</span><p class="setting-copy">当前 ${VERSION} · 检查更新读仓库 releases 里的滚动清单，下载后核对 SHA256。</p><div class="form-actions"><button class="button soft" type="button">检查更新</button></div></div>
</div>
</div>
</aside>`;

const TAIL_JS = `
/* ===== 1.10.2 刷新：设计说明补覆盖清单 + 设置分段切换 ===== */
$('#notesBody').insertAdjacentHTML('beforeend', \`<div class="note-section"><span class="note-label">覆盖清单（${VERSION}）</span><ul>
<li><b>本稿画到的：</b>主窗（标题栏 / 工具条 / 路径条 / 列表 / 规则链 / 底部动作带）、检查器 7 段、设置 6 段、列表头浮层、预览与命令面。</li>
<li><b>只在应用侧断言里的：</b>窄窗 820×680 的抽屉化、Windows 强制色两档、批量执行进行态、拖放三态与动效矩阵——全是运行时状态，稿里再画一遍只会与实现分叉，故不重画，由 E2E 与探针读数负责。</li>
<li><b>数值来源：</b>design/*.tokens.json 与 design-contract.json。本稿是几何基准，改稿必须同步 design-baseline.json 与判据。</li>
</ul></div>\`);
$$('[data-settings-page]').forEach((b) => b.addEventListener('click', () => {
  $$('[data-settings-page]').forEach((x) => x.classList.toggle('on', x === b));
  $$('[data-settings-body]').forEach((p) => { p.hidden = p.dataset.settingsBody !== b.dataset.settingsPage; });
}));
`;

/** 按「选择器 + 花括号配对」整块删 CSS：多行块、@media 里的缩进块、带前缀的块都能整块拿掉。
 *  行级正则删不掉 `.rail-button {\n ... \n}` 这类多行声明，而漏一行就会留下 --rail-w 引用。 */
function removeCssBlocks(src, selectorRe, bodyFilter = () => true) {
  let out = src;
  let count = 0;
  for (;;) {
    const re = new RegExp(selectorRe.source, 'g');
    let m;
    let hit = null;
    while ((m = re.exec(out)) !== null) {
      const braceAt = out.indexOf('{', m.index + m[0].length - 1);
      if (braceAt < 0) break;
      // 选择器与 { 之间只允许「同一串选择器」的内容：出现 { } ; 或无节制变长就说明匹配到别处
      const between = out.slice(m.index + m[0].length, braceAt);
      if (/[{};]/.test(between) || between.length > 200) continue;
      let depth = 0;
      let end = -1;
      for (let i = braceAt; i < out.length; i += 1) {
        if (out[i] === '{') depth += 1;
        else if (out[i] === '}') {
          depth -= 1;
          if (depth === 0) { end = i; break; }
        }
      }
      if (end > 0 && bodyFilter(out.slice(braceAt, end))) { hit = [m.index, end + 1]; break; }
      re.lastIndex = m.index + m[0].length;
    }
    if (!hit) break;
    let [start, end] = hit;
    while (end < out.length && (out[end] === '\r' || out[end] === '\n')) end += 1;
    out = out.slice(0, start) + out.slice(end);
    count += 1;
  }
  return { out, count };
}

function transform(src, cfg) {
  const log = [];
  const must = (label, cond, detail = '') => {
    if (!cond) throw new Error(`[${cfg.file}] ${label} 未命中${detail ? '：' + detail : ''}`);
    log.push(`${label} ✓`);
  };

  let out = src;

  // ① 删左栏遗留（.rail / .rail-button / .rail-spacer / .workspace.has-rail / --rail-w + 左栏 DOM）
  let removed = 0;
  for (const sel of [/\.rail(?=[\s.:,{-])/, /\.rail-button(?=[\s.:,{-])/, /\.rail-spacer(?=[\s.:,{-])/, /\.workspace\.has-rail(?=[\s.:,{-])/]) {
    const r = removeCssBlocks(out, sel);
    out = r.out;
    removed += r.count;
  }
  /* --rail-w 只剩变量声明：按声明删（整块删会连 .workspace 的主网格一起带走） */
  const declHits = (out.match(/--rail-w\s*:[^;]*;/g) || []).length;
  out = out.replace(/--rail-w\s*:[^;]*;/g, '');
  must('删 --rail-w 声明', declHits >= 3, `实际 ${declHits} 处`);
  /* 声明删空的规则一并收掉（`.theme-fluent .workspace {  }` 这类空壳） */
  let empties = 0;
  for (;;) {
    const next = out.replace(/\n[ \t]*[^\n{}]*\{[ \t]*\}[ \t]*(?=\n)/, () => { empties += 1; return ''; });
    if (next === out) break;
    out = next;
  }
  /* 左栏是 DOM 里的 <nav class="rail">，只删 CSS 会让它变成网格里可见的一列 */
  const railNavRe = /\n[ \t]*<nav class="rail"[\s\S]*?<\/nav>[ \t]*\n/;
  must('左栏 DOM 存在', railNavRe.test(out));
  out = out.replace(railNavRe, '\n');
  must('删左栏 CSS 块', removed >= 3, `实际删 ${removed} 块`);
  must('不再有 .rail 选择器', !/\.rail[\s.:,{-]/.test(out));
  must('不再有 --rail-w', !/--rail-w/.test(out));
  must('不再有左栏 DOM', !/class="rail/.test(out));

  // ② 间距追平
  must('主列间距改写', out.includes(cfg.gutterFrom), cfg.gutterFrom);
  out = out.replace(cfg.gutterFrom, cfg.gutterTo);
  if (cfg.rulesW) {
    /* 规则栏宽按"列宽 = 内容宽 + 右内距"落值：三份稿里每份都有三个主题块，只改最后一个（本皮肤自己那块） */
    const hits = out.split(`--rules-w: ${cfg.rulesW.from}px;`).length - 1;
    must('规则栏宽度令牌', hits === 3, `${cfg.file} 里 --rules-w 出现 ${hits} 次`);
    const at = out.lastIndexOf(`--rules-w: ${cfg.rulesW.from}px;`);
    out = out.slice(0, at) + `--rules-w: ${cfg.rulesW.to}px;` + out.slice(at + `--rules-w: ${cfg.rulesW.from}px;`.length);
  }

  // ③ 检查器第 7 段
  must('检查器页签数组', out.includes("['encoding', '编码']"));
  out = out.replace("['encoding', '编码']", "['encoding', '编码'], ['trace', '归因']");
  must('检查器分支', out.includes('else body.innerHTML = encodingHtml(one);'));
  out = out.replace('else body.innerHTML = encodingHtml(one);', "else if (inspectorTab === 'trace') body.innerHTML = traceHtml(one, sel);\n    else body.innerHTML = encodingHtml(one);");
  must('归因渲染函数插入点', out.includes('function attrsHtml('));
  out = out.replace('function attrsHtml(', `${TRACE_FN}\nfunction attrsHtml(`);

  // ④ 设置板：单页 → 6 段
  const asideRe = /<aside id="settingsSheet"[\s\S]*?\n<\/aside>/;
  must('设置板存在', asideRe.test(out));
  out = out.replace(asideRe, settingsAside());

  // ⑤ 板头 caption 与口径
  must('板头说明', out.includes(`<span class="board-caption">${cfg.caption}</span>`), cfg.caption);
  out = out.replace(
    `<span class="board-caption">${cfg.caption}</span>`,
    `<span class="board-caption">${cfg.caption} · ${cfg.skin} ${VERSION} 结构（检查器 7 段 / 设置 6 段 / 无左栏）</span>`,
  );

  // ⑥ CSS 与尾部脚本
  must('style 收口', out.includes('</style>'));
  /* 间距以「末位同特异度覆盖」收口：稿里 .main 的 margin 有多处声明，改其中一条不保证生效 */
  const gutterOverride = `\n/* 1.10.2 刷新：主列与规则栏的间隔按产品现状（${cfg.skin} ${cfg.gutterPx}px） */\n.main { margin-right: ${cfg.gutterPx}px; }\n${cfg.extraCss ? `${cfg.extraCss}\n` : ''}`;
  out = out.replace('</style>', `${gutterOverride}${CSS_EXTRA}</style>`);
  must('脚本收口', out.includes('</script>'));
  out = out.replace(/<\/script>\s*\n<\/body>/, `${TAIL_JS}</script>\n</body>`);

  return { out, log };
}

/** 目标态判据：稿子刷过一遍之后，同一套改动会「未命中」——那不是错，是没事可改。
 *  但「没事可改」必须能自证确实在目标态，所以逐条核对产物特征，而不是看它有没有抛错。
 *  （1.10.2 收尾时踩到：`--check` 在已刷新的稿子上 3 份全 FAIL，读起来像脚本坏了。） */
const endState = (src, cfg) => {
  const items = [
    ['无左栏 DOM', !/class="rail[\s"]/.test(src)],
    ['无 --rail-w 声明', !/--rail-w\s*:/.test(src)],
    ['主列间隔落皮肤值', src.includes(`margin-right: ${cfg.gutterPx}px`)],
    ['板头带版本与结构口径', src.includes(`${cfg.skin} ${VERSION} 结构（检查器 7 段 / 设置 6 段 / 无左栏）`)],
    ['检查器第 7 段「归因」', src.includes('归因')],
    ['设置 6 段导航', src.includes('settings-nav')],
  ];
  if (cfg.rulesW) items.push([`规则栏列宽 ${cfg.rulesW.to}px`, src.includes(`--rules-w: ${cfg.rulesW.to}px`)]);
  if (cfg.extraCss) items.push(['规则栏右内距覆盖', src.includes(cfg.extraCss)]);
  return items;
};

let bad = 0;
for (const cfg of BOARDS) {
  const file = path.join(DIR, cfg.file);
  if (!fs.existsSync(file)) {
    console.log(`FAIL  ${cfg.file} 找不到：${file}`);
    bad += 1;
    continue;
  }
  const src = fs.readFileSync(file, 'utf8');
  try {
    const { out, log } = transform(src, cfg);
    const delta = out.length - src.length;
    console.log(`${CHECK ? 'CHECK' : 'WRITE'} ${cfg.file}：${log.length} 处断言全中，${src.length} → ${out.length}（${delta >= 0 ? '+' : ''}${delta} 字节）`);
    if (!CHECK) fs.writeFileSync(file, out, 'utf8');
  } catch (e) {
    const st = endState(src, cfg);
    const miss = st.filter(([, ok]) => !ok);
    if (CHECK && miss.length === 0) {
      console.log(`CHECK ${cfg.file}：已是目标态（${st.length} 条产物特征全中，无待改项）`);
    } else {
      console.log(`FAIL  ${e.message}`);
      if (CHECK) console.log(`      目标态缺 ${miss.length} 条：${miss.map(([n]) => n).join(' / ')}`);
      bad += 1;
    }
  }
}
console.log(`${BOARDS.length - bad}/${BOARDS.length} 份稿${CHECK ? '已达标或可改' : '已改写'}`);
if (bad > 0) process.exitCode = 1;
