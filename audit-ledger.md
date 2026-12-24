# 界面自查台账（audit-ledger）

口径：每轮复核全部未关闭项，不「只报新增」。状态四值：`open`（待修）/ `deferred`（明确延后，须写理由 + 复查触发）/ `fixed`（已修待验）/ `wontfix`（明确不做，须写理由）。
分级：P0 功能入口丢失或数据错 · P1 入口/展示与声明不符 · P2 一致性/可达性/观感 · P3 极端视口或微差。

首次登记：2026-12-18，Renomio 1.5.10（commit `0f8720c`），见 `docs/界面自查-2026-12-18.md`。

| ID | 级别 | 问题一句话 | 状态 | 首见 | 最近核对 | 延后理由 | 复查触发 |
|---|---|---|---|---|---|---|---|
| A-01 | P1 | 导出四格式与「恢复加入顺序」三皮肤下无入口（CSS `display:none`，「更多」菜单从未实现这两项） | fixed | 2026-12-18 | 2026-12-18 | — | 下次动工具栏/工具栏菜单时 |
| A-02 | P1 | 首次启动引导与底栏三处指引指向不存在的规则链面板（默认 `pinned:false`） | fixed | 2026-12-18 | 2026-12-18 | 1.6.0 | 下次动规则链默认态或引导文案时 |
| A-03 | P1 | E2E「导出菜单 4 格式」为假绿：对 `display:none` 元素直接 `el.click()` | fixed | 2026-12-18 | 2026-12-18 | — | 下次改 E2E 判据时 |
| A-04 | P2 | 底栏冲突数并列两处（next-step 与红 chip） | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动 ActionBar 时 |
| A-05 | P2 | ≤1180px 以 `display:none` 删除列表头统计，无替代位 | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动列表头或断点时 |
| A-06 | P2 | 规则卡 312px 内错误尾字/占位符/摘要三处截断 | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动规则卡布局时 |
| A-07 | P2 | 底栏 next-step 长文案被裁（en-US 明显） | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动底栏文案时 |
| A-08 | P2 | Toast 压在已打开的弹层内容上 | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动 toast/遮罩层级时 |
| A-09 | P2 | EXIF 保护项说明使用成功色条（语义色误用） | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动检查器 EXIF 页时 |
| A-10 | P2 | 工具栏「规则链」无可见固定态（只有 `aria-pressed`） | fixed | 2026-12-18 | 2026-12-18 | 1.6.0 | 下次动工具栏按钮态时 |
| A-11 | P2 | 21 处内联 margin（Drawer 8 / OpsBodies 5 / RuleEditor 8） | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动卡内间距令牌时 |
| A-12 | P2 | 操作记录窗裸露 `-batch-1`，「已撤销」三处表达 | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动历史窗行模板时 |
| A-13 | P3 | 检查器页签选中底对比 1.06:1 | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动分段控件令牌时 |
| A-14 | P3 | 首屏 edge-hint 与底栏提示重复讲规则链 | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动 edge-hint 时 |
| A-15 | P3 | 「筛选」触发件权重低于保留/排除 chip | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动路径条时 |
| A-16 | P3 | 空态第 3 步用「上膛/落盘」黑话 | fixed | 2026-12-18 | 2026-12-18 | 1.6.1 | 下次动 i18n 文案时 |
| A-17 | P1 | 跑多目录弹层已选目录无法移除：只有追加没有撤回，误选只能关层重来；多目录同名只显示末级名 | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 下次动跑多目录层时 |
| A-18 | P2 | 方案卡「参数」有 `aria-expanded` 但三皮肤无对应视觉，开合在按钮上完全一样 | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 下次动方案库行模板时 |
| A-19 | P2 | 设置打开时 Toast 不让位，压在设置窗右下（A-08 同源复发：`settings-mask` 被 `:not(.drawer-mask)` 排除） | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 下次动 Toast 让位判据时 |
| A-20 | P2 | 预览确认「状态」列原因被截且无 `title`，与底栏「原因看预览里那一行」互相打脸 | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 下次动预览弹层表格时 |
| A-21 | P2 | 空态禁用态主按钮仍实心主色软底，与本排其它禁用件（灰字幽灵）不一致 | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 下次动按钮禁用令牌时 |
| A-22 | P2 | 信息抽屉·命令页行内名称与 meta 截断到不可读（`logo 大…`/`run 0…`）；en-US `1 rules` 单复数错 | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 下次动命令页行模板时 |
| A-23 | P2 | 操作记录行显示内部枚举「策略 skip」 | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 下次动记录窗行模板时 |
| A-24 | P3 | 撤销态「已撤销」徽章与「该批次已经撤销」同义复读（A-12 未真正收口） | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 下次动记录窗撤销态时 |
| A-25 | P3 | 跑多目录底栏只有左对齐「关闭」，与方案库/快照「按钮组在右」不一致；busy 点关闭只给 toast | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 下次动跑多目录层时 |
| A-26 | P3 | 批量元数据副标题「2 × Edit file properties」与标题同义重复 | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 下次动批量元数据文案时 |
| A-27 | P3 | 1100 窄窗 Toast 压住列表右侧两行内容（与 A-19 同根因） | fixed | 2026-12-20 | 2026-12-20 | 1.6.4 | 与 A-19 一并处理 |
| A-28 | P1 | 弹层内 Tab 不锁层内：焦点连按到背后的窗口控制按钮，键盘用户可能误触最大化/关闭 | fixed | 2026-12-21 | 2026-12-21 | — | 下次动弹层键盘逻辑时 |
| A-29 | P1 | 多数弹层 Esc 关不掉（快照、方案库、元数据、批量元数据、跑多目录、失败报告） | fixed | 2026-12-21 | 2026-12-21 | — | 新增任何弹层时 |
| A-30 | P2 | 关闭弹层后焦点掉到 body，键盘用户要重新摸回入口 | fixed | 2026-12-21 | 2026-12-21 | — | 下次动弹层焦点时 |
| A-31 | P2 | 弹层打开时屏幕阅读器仍能「看」到层外的表格、工具条与底栏（只有视觉遮罩，没有语义隔离） | fixed | 2026-12-21 | 2026-12-21 | 1.6.5 | 新增任何弹层时 |
| A-32 | P2 | `--ds-color-focus-ring` 只有引用从未赋值，两处自写焦点环规则整条失效，实际看到的是浏览器默认环 | fixed | 2026-12-21 | 2026-12-21 | 1.6.5 | 改令牌映射或加焦点态样式时 |
| A-33 | P2 | Windows 高对比度下开关开/关两态完全同色（轨道与滑块一起被抹成 Canvas），看不出规则是否启用 | fixed | 2026-12-22 | 2026-12-22 | 1.6.6 | 新增/改动任何靠底色表达状态的控件时 |
| A-34 | P2 | 高对比度下列表选中行与普通行无差别，批量操作范围看不出来 | fixed | 2026-12-22 | 2026-12-22 | 1.6.6 | 同上 |
| A-35 | P2 | 高对比度下设置左侧分类当前项无标记，看不出在哪一类 | fixed | 2026-12-22 | 2026-12-22 | 1.6.6 | 同上 |
| A-36 | P2 | 高对比度下界面风格段控与主题单选组的选中项无标记 | fixed | 2026-12-22 | 2026-12-22 | 1.6.6 | 同上 |
| A-37 | P2 | 高对比度下配色方案卡选中项与其它卡无差别 | fixed | 2026-12-22 | 2026-12-22 | 1.6.6 | 同上 |
| A-38 | P3 | 高对比度下表头与首行连成一片（表头刻意靠底色分开，§1.14） | fixed | 2026-12-22 | 2026-12-22 | 1.6.6 | 改表头或行底色时 |
| A-39 | P2 | 底栏在长语种（es-ES）下「N seleccionados」被压成两行、第二行溢出固定高度底栏；「下一步」横向溢出 82px 且设了省略号却不生效（硬切） | fixed | 2026-12-23 | 2026-12-23 | 1.6.7 | 改底栏结构或任何 flex 容器内直接放文本节点时 |
| A-40 | P2 | 最小窗 1100×640 下设置窗与底部提示条相交 9360 px²，提示条压住窗底「Idioma」说明段 | fixed | 2026-12-23 | 2026-12-23 | 1.6.7 | 改弹层几何、窗口最小尺寸或提示条定位时 |

## 修复记录

### 2026-12-18 · A-01 + A-03（导出与恢复加入顺序补进列表头「⋯」）

- 做法：新增 `app/src/components/ExportItems.tsx`（只渲染四个菜单项，不带触发器与弹层），在 `MainPane.tsx` 的 `more-menu` 里内联渲染；同菜单补「恢复加入顺序 / 撤销恢复」一项。`Toolbar.tsx` 整体删除 `.tb-history` 与 `.tb-io` 两组，`ExportMenu.tsx` 删除，三皮肤 CSS 的 `display:none` 隐藏块与 `.export-pop` 样式一并清掉。撤销（底栏「撤销上次」）与刷新（右键菜单）不复述，避免一个命令两条入口。
- 菜单宽度：`min-width: 232px`（`max-width: 320px`），因为 `.export-item > span` 允许省略号收缩，「Excel 工作簿（.xlsx）」在 176px 下会被截断，括号丢失会被误读成旧版 xls。
- 判据修复（A-03）：E2E 新增 `clickReal()`——先验 `display/visibility/opacity/rect` 与 `elementFromPoint` 命中，再用 CDP 原生 `mousePressed/mouseReleased` 点元素中心；导出四格式与恢复顺序全程走它。同一根因的判据从此不会对不可见元素假绿。
- 新增判据：菜单四格式条数与顺序、文案不被截断（`scrollWidth <= clientWidth`）、手动排序后「恢复加入顺序」可点、点后顺序变化且转为「撤销恢复」、撤销后回到手动顺序、窄窗 1100×640 菜单不溢出。
- 复核：`npm run build` 通过；三皮肤 E2E 各 **561 通过 / 0 失败**（HIG / Fluent / Material）；`test:css` 0 孤儿选择器、`test:i18n` 25 通过、`test:preview` 65 通过、`test:del` 98 通过、`design:parity` 45 项一致。
- 未动：A-02（规则链默认不显示与引导口径）仍 open，等下一轮决定。

### 2026-12-18 · A-02 + A-10（规则链默认常驻 + 命令条可见固定态）

- 做法：`DEFAULT_SETTINGS.ruleUi.pinned` 与 `normalizeSettings` 的兜底都改成 `true`；规则链默认就是右侧常驻分栏，空态三步、底栏「下一步」、「右缘提示」三处文案写的「右侧规则链」从此都指向真实存在的面板。
- 迁移：只把默认值改掉不够——1.5.10 及以前会把 `pinned:false` 这个旧默认值写进设置文件，升级用户读到 false 就永远看不到面板。`RuleUiState` 新增 `pinnedTouched`，只有用户亲手点过固定/解除时才置 true 并在归一化时透传；没有该标记的存档一律按「从没表过态」走新默认。
- **根因（比 A-02 本身更值得记）**：`init()` 之前直接吃 `settingsStore.value` 并写进 store，绕过 `normalizeSettings`，于是 `normalizeSettings` 里补的任何默认值都会被旧存档原样覆盖——这就是「改了默认值、启动后毫无变化」的机制。现在 `init()` 与 `updateSettings()` 两条写入路径都过归一化。
- A-10：命令条「规则链」的 `aria-pressed` 与面板同口径（`pinned && !layoutNarrow`，窄窗不谎报常驻），并新增 `.toolbar .btn-ghost[aria-pressed='true']` 的主色软底 + 主色文字按下态；选择器限定在 `.toolbar` 内，规则卡与抽屉里同名的 `aria-pressed` 不受影响。
- 新增判据：首屏「规则链固定在右侧（占分栏、右缘提示不再出现）」与「命令条规则链按下态：aria-pressed=true 且底色/文字色都区别于普通命令按钮」，三皮肤各 **563 通过 / 0 失败**。
- 复核：`npm run build`、`test:css` 0 孤儿、`test:i18n` 25、`test:preview` 65、`test:del` 98、`test:core` ok、`design:parity` 45 项一致。证据图 `00-empty-light.png`、`07b-dark-home.png`（HIG）。

### 2026-12-18 · A-04 ～ A-16 十二项同轮收口（1.6.1）

口径：这十二项都属于「界面上同时说了两遍 / 说了却看不见 / 用了不该用的语义色」，一次改完，不留碎片。

- **A-04 底栏冲突数并列**：`ActionBar.tsx` 的 `nextStep` 增加 `key`（empty / brokenRule / armed / conflict / apply / select / rules / noChange），冲突分支改读不带 count 的 `t('next.conflict')`；条数只由右侧红 chip 说。五语文案同步改口。
- **A-05 窄窗列表头统计**：`MainPane.tsx` 的 `.list-stats` 拆成 `.ls-total`（N 个对象 + 分隔点）与 `.ls-ready`（N 可执行）；三皮肤 `@media (max-width: 1180px)` 由 `.list-stats{display:none}` 改为只藏 `.ls-total`。
- **A-06 规则卡 312px 截断**：`.rule-row .rule-name > span` 由 `nowrap + ellipsis` 改 `-webkit-line-clamp:2` + `overflow-wrap:anywhere`，`.rule-error` 同样允许任意断词；en-US 的 `ph.left` / `ph.right` 缩短为 `From the start` / `To the end`。
- **A-07 next-step 被裁**：`.actionbar .next-step` 去掉 `max-width:46ch` 改 `flex:0 1 auto`；新增 `.actionbar .selection{display:flex;gap:var(--ds-space-4);flex:1 1 auto;min-width:0}` 与 `.selection .sep{flex:0 0 auto}`；en-US `next.brokenRule` 缩短。
- **A-08 Toast 压弹窗**：`Toast.tsx` 新增 `overModal` 状态 + MutationObserver（观察 body 子树与 class/style），命中 `.modal-mask:not(.drawer-mask)` 或历史窗（`.modal-mask[data-drawer="history"]`，虽带 drawer-mask 但已居中）时在 `documentElement` 打 `data-toast-over-modal="1"`；`shell.css` 让提示条改走顶部一行（`width:min(520px,100vw-32px)`、`transition:none`）并把弹窗 `padding-top` 下移一行。不靠 z-index 抢层级。
- **A-09 EXIF 语义色误用**：`.exif-protect` 由 success-weak 底 + success 文字 + success 25% 边，改 `surface-2` 底 + `line` 边 + `text-2` 文字。
- **A-11 内联 margin**：21 处内联 margin 全部清掉，收成四个类——`.stack-field`（字段间，`--ds-space-role-field`=12）、`.inline-gap`（控件间，`--ds-space-role-control`=8）、`.push-right`（auto）、`.kv-gap`（`--ds-space-3`=6）。原 9px / 10px 不在间距阶梯上，按 DPP「不得引入阶梯外新值」统一到 12。顺带发现 `.undo-item .cnt` 因 A-12 变成孤儿选择器，已删（`test:css` 抓到）。
- **A-12 操作记录窗**：删 `STATE_KEY` 与第三行 `.when` 里的状态复述，改 `canUndo ? history.meta(policy, undo:撤销) : history.policyOnly(policy)`（新增 i18n 键 `history.policyOnly`，五语）；`.cnt`（用户看到的 `-batch-1` 尾巴）整列删除，batch id 挂到第一行 `title`；连带的 `BatchSummary` 类型删除（`noUnusedLocals` 报错三次才清干净）。
- **A-13 页签选中对比 1.06:1**：`.dw-seg-item.on` 改 `color-mix(in srgb, var(--ds-color-accent) 20%, var(--ds-color-surface-2))` + 主色 34% 的 inset 1px 描边。
- **A-14 edge-hint 与底栏重复**：`EdgeHint` 增加 `suppress` prop（`nextStep?.key === 'rules'`），命中时既不显示也不启动 9 秒计时。
- **A-15 筛选触发件权重**：`.filter-trigger` 补 `color:var(--ds-color-text)` + `background:var(--ds-color-surface)` + `1px solid var(--ds-color-line)`，`.on` 走 accent-weak，`svg` 改 `currentColor`。
- **A-16 黑话**：五语 `onboard.step3Desc` 去掉「上膛 / 落盘 / arms / writes」，`next.armed` 去掉「已上膛 / Armed」，改成「已进入确认态：6 秒内不点就自动退回」。

**同一轮引入又当场修掉的回归（记下来，因为它是一类问题）**：为了消灭 A-11 的内联 margin，曾统一给 `.drawer-note` 加 `margin-top`。HIG 的 E2E 立刻红了「系统集成：状态行与按钮同行」（`sameLine=false`）——因为 `.drawer-note` 同时出现在两种位置：设置分区里**独占一行的说明块**（该有上间距）与**行内状态文字**（「资源管理器右键菜单」那一行的 status span，有上间距就和按钮错行）。修法：基础类只给排版，间距只给 `.settings-section > .drawer-note`。教训：**同一个类名在一个页面里承担两种位置语义时，不能用一条 margin 规则统一处理**；改公共类之前先 `grep` 它的全部使用位置并分类。

**判据**：新增三条——① 冲突时底栏不把同一个数字说两遍（`next-step` 里不出现 chip 的数字）；② 底栏「下一步」`scrollWidth ≤ clientWidth + 1`（整句不被省略号吃掉）；③ 窄窗 1100×640 列表头 `.ls-ready` 仍显示、`.ls-total` 已隐、`.list-stats` 本身有宽度。历史窗三处撤销态断言改「只在徽章上说一次」，`toastBox()` 增 `overModal` / `dialogTop` / `dialogLeft`，记录窗提示条断言改为「走顶部让位、与弹窗矩形不相交」。

**过程留痕（判据健康度）**：Fluent 首跑 564/2，两条红（右缘提示线 `cueOpacity=0.488` 中间态、「按钮获焦后指针离开应收起」）在复跑中均转绿，未改任何阈值——属于动画采样抖动，不是回归。HIG 与 Material 首跑即 566/0。

**复核**：三皮肤 E2E 各 566 通过 / 0 失败（1.6.0 基线 563 + 新增 3）；`test:css` 0 孤儿、`test:i18n` 25/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`version:check` 通过（1.6.1）。

### 2026-12-20 · 全量复核（1.6.3，commit 39bea4e）

**本轮性质**：全量复核，不改产品代码。上轮 16 条（A-01～A-16）逐条复验，重点取证 1.6.2/1.6.3 新增的两个界面对象（方案参数编辑器、跑多目录弹层）。详见 `docs/界面自查-2026-12-20.md`。

**复验结论**：A-01/A-02/A-03/A-04/A-05/A-06/A-07/A-09/A-10/A-11/A-13/A-14/A-15/A-16 在实际界面上确认生效；A-08 对居中弹窗生效、对设置抽屉失效（转 A-19）；A-12 部分回归（batch id 已消失，两句同义转 A-24）。

**新增 11 条**：A-17（跑多目录不能移除已选目录，P1）、A-18（「参数」无开合态）、A-19（设置打开时 Toast 不让位）、A-20（预览状态原因被截且无 title）、A-21（禁用态主按钮仍实心）、A-22（命令页行内截断 + `1 rules`）、A-23（`策略 skip` 外露）、A-24（撤销态两句同义）、A-25（跑多目录底栏左对齐）、A-26（批量元数据副标题同义）、A-27（窄窗 Toast 压列表）。

**判据增量（已落地，非仅记账）**：`app/e2e/run.mjs` 在跑多目录段后新增 5 条断言 + 3 张截图——窄窗 1100×640 弹层几何与不溢出、参数编辑器只给被引用的槽出行、参数保存回读一致、套用后规则保留 `<USER1>` 模板、套用后 USER1 写进设置变量页。补图原因：`plans-params-editor` 上线以来在内层从未被程序验证，`plan-run-dialog` 只有标准档。新图 `90b-plan-run-narrow.png`、`91-plans-params.png`、`92-settings-var-slot.png`。

**复核**：三皮肤 E2E 各 579 通过 / 0 失败（1.6.3 基线 574 + 新增 5）。

**未覆盖**：元素比未统计（未跑枚举探针）；检查器 8 单元、设置 4 页、四个确认框等 34 个单元只由判据覆盖，未人眼看图；批量元数据「滚到底」末行是否被底栏永久遮挡未验证；1024/390 档不适用；macOS 侧未量。

### 2026-12-20 · A-17 ～ A-27 十一项同轮修完

口径：这批全是「说了做不了 / 说了两遍 / 状态看不见 / 内部值外泄」，一次改完，不留碎片。修完三皮肤 E2E 各 587 通过 / 0 失败。

- **A-17 目录可撤（P1）**：`PlanRunDialog.tsx` 的 `pick()` 由「替换」改「去重追加」，新增 `removeDir()` 与 `parentOf()`；目录行拆成 `Icon + .plan-run-dir-name + .plan-run-dir-parent + 移除按钮`（`data-testid="plan-run-dir-remove"`，`aria-label` 指名到目录、busy 时禁用）。同名不同盘的目录从此靠上级路径区分。
- **A-18 参数开合态**：`PlansDialog.tsx` 参数按钮复用既有 `.mini.on`（主色字 + `accent-weak` 底），`aria-expanded` 保留——此前全库没有任何 `[aria-expanded]` 的 CSS，属性写了等于没写。
- **A-19 Toast 与设置窗**：`Toast.tsx` 的 `overModal` 判据补 `.modal-mask.settings-mask`（设置 mask 是 `modal-mask drawer-mask settings-mask`，被 `:not(.drawer-mask)` 整条排除是根因）；但**没有**跟着把设置窗下移——试过 `padding-top` 让位，E2E 立刻红「设置整窗居中」（`centeredY=20`），且把提示条挪到顶部又挡住标题栏拖动区（`dragHit=false`）。最终：设置窗一动不动，提示条走 `data-over-settings="1"` 的窗口底部窄条（`width:min(360px,…)`），落在窗下沿之外。教训：**让位不该只考虑「弹出物之间」，还要看被让的那块本身有没有几何契约**。
- **A-20 预览状态可读全**：`.mini-status` 由 `nowrap + ellipsis` 改两行 `-webkit-line-clamp` + `overflow-wrap:anywhere`，并给该 span 补 `title`（原来 title 只挂「更名后」列，底栏却说「原因看预览里那一行」）。
- **A-21 禁用主按钮**：`.btn-primary:disabled` 降为 `surface-3` 底 + `text-muted` 字 + `line` 边 + `opacity:.85`，与幽灵件禁用同权；此前只有全局 `.btn:disabled{opacity:.4}`，主色实心块淡到 40% 仍是同排最重的色。
- **A-22 命令行模板**：`CommandsDialog.tsx` 名称与 meta 收进 `.plans-item-main` 竖排（meta 左对齐、单行放完），三颗按钮右侧不再和文本抢宽；新增 `commands.metaOne`（五语）修 en-US `1 rules` 单复数。
- **A-23 策略外泄**：`Drawer.tsx` 历史行改走 `policyText()` 映射 `policy.*`，不再原样吐 `skip`。
- **A-24 撤销态复读**：`history.alreadyUndone` 与 Rust `journal::undo_status` 的 `undo_reason` 同改为「名字已回到执行前，这一批没有可再撤销的内容」——徽章说状态，原因说后果，各说一次。
- **A-25 跑多目录底栏**：底栏改 `.foot-note`（左，1 1 auto、min-width 0）+ `.right` 按钮组，与方案库/快照同构；busy 时关闭按钮禁用并改文案 `planRun.busyClose`（原来是点了弹 toast）。顺带删掉无调用点的 `planRun.wait` 与 body 末尾的 `.plan-run-note` 段。
- **A-26 批量副标题**：`MetaEditDialog.tsx` 的 `{count} × 标题` 改 `meta.editBatchSub`（「已选 N 个文件 · 同一组属性一次写入」，五语）。
- **A-27 窄窗 Toast**：`@media (max-width:1180px)` 下非弹层态提示条收窄到 `min(320px, 100vw-2*space-4)`、`bottom:76px`，body 限两行。定位是缓解被盖住的行走与列宽，不是消除覆盖。

**判据（同轮加，不是只记账）**：`app/e2e/run.mjs` 新增 8 条——目录行带移除按钮且名字/上级分两段、移除到空态后执行按钮重新禁用、空态禁用的主按钮底色 ≠ 主色、参数按钮展开 `.on` / 收起回常态、设置打开时提示条与设置窗矩形不相交且不进标题栏、命令行名称不截断且 meta 单行与 title 一致、历史行策略为中文且不含 `skip`、批量副标题不是「标题 × 数字」。历史窗两条旧断言（「原因含『已经撤销』」）随之改为「原因含『执行前』且不重复状态」。截图新增 `93-settings-toast.png`。

**过程留痕**：HIG 首跑 585/2（A-24 的 reason 来自 Rust 侧字符串、A-26 断言按中文写而该段是 en-US），改完后 587/0；Fluent 首跑一条「1100 热区提示线 `cueOpacity=0`」、次跑一次「ja-JP 首屏等待超时」，复跑均转绿，未改阈值；Material 复跑 587/0。`cargo test --workspace` 29 通过。

**复核**：`npm run build` 通过；`test:css` 0 孤儿（`test-css` 抓到修 A-25 时留下的 `.plan-run-note`，已删）、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0。

**版本**：十一项同批进入 1.6.4（tag `v1.6.4` / commit `5aa5659` / tag CI `50569684343` 十 job 全绿），Release 16 资产、已 latest。

### 2026-12-21 · A-28 ～ A-30 弹层键盘可达性

口径：这三项截图一张都查不出来（无鼠标不可达的动态态），只能靠代码判据与真实按键取证。根因是一个：`App.tsx` 里负责「模态层让位」的全局 keydown effect 依赖写死为 `[]`，闭包里的 `modalOpen` 永远停在首渲染的 `false`，整段模态分支从未执行过。

- **A-28 Tab 锁层内（P1）**：改为在 `onKey` 里用 `useApp.getState()` 现算 `modalNow`（与 `modalOpen` 同口径，加 `planRun`），模态分支才真正生效。修复前取证：预览层连按 8 次 Tab 后 `document.activeElement` 是 `win-max`——焦点已经跑到弹层背后的窗口最大化按钮上，键盘用户一个 Enter 就能误触。修复后同一条判据的落点是 `preview-next`（层内首焦点）。
- **A-29 Esc 全覆盖（P1）**：模态分支的 Esc 链补齐 `planRun`（并加 `!planRunBusy` 保护，与层内关闭按钮同权：跑批中途不给关）。此前 Esc 实际只有预览/检查器/抽屉/规则浮层四个出口（来自非模态兜底分支），快照、方案库、元数据、批量元数据、跑多目录、失败报告六层按 Esc 完全无反应。
- **A-30 焦点归还（P2）**：焦点入层 effect 里记录开层前的 `activeElement`，`modalOpen` 转 `false` 时 `isConnected` 才还给原控件。此前焦点留在已卸载节点上，落到 `body`，键盘用户得从头 Tab 回入口。

**判据（同轮加）**：`app/e2e/run.mjs` 新增 6 条——开层后焦点在层内、层内连按 8 次 Tab 仍在层内、预览层 Esc 可关、关闭后焦点回到 `action-preview`、快照窗 Esc 可关、方案库 Esc 可关。Tab 用 CDP `Input.dispatchKeyEvent`（`window.dispatchEvent` 不会移动焦点，测不出逃层）；焦点归还用「先 `focus()` 到按钮再激活」建立前提——`el.click()` 不移动焦点，直接用它开层会让判据假红。

**过程留痕**：HIG 首跑 589/4（Tab 逃层落 `win-max`、焦点不归还落 `BODY`、快照与方案库 Esc 无效），修完后 5/6 转绿、焦点归还仍红，根因是判据用 `el.click()` 开层没把焦点放到按钮上；改判据后 HIG 593/0。

**复核**：`npm run build` 通过；三皮肤 E2E 各 593 通过 / 0 失败；`test:css` 0 孤儿、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0。

### 2026-12-21 · A-31 ～ A-32 屏幕阅读器隔离与焦点环令牌

延续 A-28 ～ A-30 的键盘线：那三项解决「键盘走不过去」，这两项解决「读屏能读穿」和「焦点环是系统默认色」。

- **A-31 层外语义隔离（P2）**：弹层打开时只有视觉遮罩，`.workspace`/`.toolbar`/`.actionbar` 对屏幕阅读器完全可见，读屏用户仍能在层外表格里逐行浏览。改为在 `App.tsx` 用一段跟随 `modalOpen` 的 effect，把 `.win` 下非弹层、非 `.toast-host` 的直接子节点设 `el.inert = true`（跳过 `.modal-mask`/`.drawer-mask` 及其祖先链），关闭时只还原自己设过的节点。**标题栏明确排除**：遮罩从标题栏下沿开始、本来就挡不住它，而「弹层打开时主窗口仍可拖动」是保留行为（A-19 期定过），inert 会把拖动与窗口按钮一起禁掉。
- **A-32 焦点环走令牌（P2）**：缺陷不是「没有焦点环」，而是环用的是浏览器默认色，并且两处自写环规则整条失效——`packages/foundation/src/tokens.css` 的 `--ds-color-*` 映射表缺 `focus-ring` 这一项，`--ds-color-focus-ring` **只有引用、从未赋值**，`.row-sub-fix:focus-visible` 与 `.settings-nav-item:focus-visible` 里的 `outline: 2px solid var(--ds-color-focus-ring)` 因此整条声明被丢弃（实测 `outlineWidth:1, outlineStyle:auto`）。修法三处：映射表补 `--ds-color-focus-ring: var(--focus)`；三个皮肤 refresh 文件的 light/dark 各补 `--focus`（数值一律取 `app/design/design-contract.json` 的 `--focus`，不自估）；`app.css` 加 `:where(a[href], button, summary, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="option"], [tabindex]):focus-visible` 全局兜底，`shell.css` 三处误用 `--ds-color-accent` 的环统一改回 `--ds-color-focus-ring`、`.palette-card` 的 offset 由 1px 统一到 2px。

**判据（同轮加 4 条）**：弹层打开时 `.toolbar`/`.workspace`/`.actionbar` 均 `inert===true` 且标题栏 `false`、弹层内部 `closest('[inert]')===null`；关闭后四者全 `false`；`--ds-color-focus-ring` 计算值非空；连按 12 次 Tab 的每个落点 `outlineStyle==='solid' && outlineWidth>=2` 且颜色等于令牌值（否则要求有非 none 的 `boxShadow`）。另留 `94-focus-ring.png` 作为肉眼可核对的环颜色证据。

**过程留痕**：判据先行跑 HIG 594/2（inert 全 false、环采样 `outlineWidth:1/outlineStyle:auto`）；补实现后 596/1，剩下一条是**既有判据拦下的真实回归**——设置打开时 `dragHit:false`、拖动区命中失败，根因正是 inert 把标题栏一起冻了；把标题栏从 inert 集合排除后 HIG 597/0。第一版 A-32 判据按 `w>=2` 判定会被 UA 默认环骗过，已改为「颜色必须等于令牌值」。

**复核**：`npm run build` 通过；三皮肤 E2E 各 597 通过 / 0 失败；`test:css` 0 孤儿、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0。

### 2026-12-23 · A-39 ～ A-40 极端内容 × 极端窗口的漏检区

延续前两轮的「真实系统状态」线：A-28～A-32 管键盘与读屏，A-33～A-38 管高对比度，这一轮管**内容与窗口同时到极端**时既有判据量不到的两处结构问题。

**取证方式**：两支新的只读探针，都不入库（产物在 `app/e2e/probe-out/`，已 gitignore）。`probe-stress.mjs` 沿用 `probe-extremes.mjs` 的 `serveDist`+最小 CDP 骨架，但改了一件关键的事：不再往 DOM 里注入节点，而是在 mock 后端之后追加一段 `Page.addScriptToEvaluateOnNewDocument`，向 `window.__E2E__.files` 前插三个极端样本（121 字符中文长名、180 字符无空格 ASCII 名、9 级深目录 + 长 PDF 名），让它们真实走 `scan_paths` → React 渲染；11 个场景交叉窗口（1100/1440/1920/2560）、缩放（125%/150%）、语种（es-ES/ja-JP/zh-TW @1100）与两处浮层。`probe-dialogs.mjs` 在 1100×640 × {es-ES, zh-CN} 下逐个打开五类弹层，量视口内含否、主滚动区能否真滚、底部主按钮可达性，以及**与 `.toast` 的矩形相交面积**。

- **A-39（P2）底栏长语种既断行又硬切**：es-ES 1100 下「7 seleccionados」折成两行、第二行溢出固定 52px 高的底栏；「下一步」溢出 82px 且 `text-overflow: ellipsis` 写在容器上不生效。根因是两层结构性错位：① 底栏右侧 flex 里计数 span 默认可收缩，长语种先折行；② `.next-step` 自身 `inline-flex`、文本是**直接文本子节点**（浏览器当匿名 flex item），容器上的 `text-overflow` 管不到这一层——这也是既有「量 `.actionbar .btn` 的 scrollWidth」判据一直漏掉它的原因，`next-step` 不是 `.btn`。修法：`ActionBar.tsx` 把文本包进 `<span className="txt">`、计数 span 加 `sel-count`；`app.css` 让 `.sel-count` 与 `.state` `flex: 0 0 auto; white-space: nowrap`，`.next-step .txt` 单独承担 `min-width:0` + ellipsis。修后 es-ES 1100：`next-step` 339 宽、`dx=dy=0`、单行、真出省略号；计数「7 elementos」单行 58 宽。
- **A-40（P2）最小窗设置窗与提示条重叠 9360 px²**：A-19 的让位规则只在 1440×900 被验证过。1100×640 里 600 高窗 + 上下各 20 已占满竖向，居中提示条（594..632）只能压在窗底「Idioma」段上，与语言无关。修法：`shell.css` 新增 `@media (max-height: 719px)`，遮罩 `padding-bottom: calc(16px + 52px)`、窗 `max-height: calc(100vh - 16px - 52px - 16px)`。**没有按「此刻有没有提示条」改高度**——那会让每次弹提示窗高抖一次；矮窗统一让一条，窗内 `.settings-main` 本来可滚。

**取证后明确不改的三档**：2560 超宽列宽（严格按 `2fr : 1.5fr : .85fr` 分配，表头与行零偏差）、125%/150% 缩放（布局不变、控件全整数、无半像素断裂）、右边界（各档 `cell.right == contentRight`、`overflowRight=0`、`tableScrollW == tableClientW`，目视疑似贴边被数据否证）。另有一条 headless 伪影：`el.click()` 不是真实指针，脚本开层后 `focus()` 关闭按钮会亮 `:focus-visible` 蓝环，真机鼠标点开没有。

**判据（扩 1 / 改 1 / 新 1）**：① 扩写既有「多语言长文案溢出度量」段（ja/es/en × 1.25/1.5 @1100），加「底栏计数单行不断、下一步溢出必带省略号且不纵向溢出（A-39）」，判 `selectionDy<=1 && nextDy<=1 && countWrapped===false && (nextClipped===false || nextEllipsis===true)`——把量测对象从「按钮族」扩到「底栏两段文本」，A-39 才无处可逃。② 改口径：原「设置弹窗固定 980×600 且居中」改为「水平居中、四边在视口内；vh<720 时高度收敛到 `vh-84`，否则取 `SETTINGS_TOKENS.global.height`」。这是**一次有意的设计口径变更**：640 视口里「600 高 + 完全居中 + 提示条不进窗」三条数学上不可能同真，让的是高度。③ 新增窄窗相交判据（`overlap===0 && dlgInside && gap>=8`）。

**复核**：`npm run build` 通过；三皮肤 E2E 各 **613 通过 / 0 失败**（1.6.6 基线 606，+7 条新判据）；`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 6 套配色 × 2 基调 720 对全过。

### 2026-12-23 · A-41 ～ A-43 浮层与菜单的边界

接上一轮的「极端内容 × 极端窗口」，这一轮换成**从未被系统量过的浮层族**：右键菜单及其子菜单、规则链面板与规则类型菜单。窗口两档（1100×640 / 1440×900）× 各落点，全部只读取证后再决定改不改。

**取证方式**：新建只读探针 `app/e2e/probe-overlay.mjs`（不入库，产物在 `app/e2e/probe-out/`），沿用 `probe-dialogs.mjs` 的 `pickPort`/`findBrowser`/`serveDist`/最小 CDP 骨架。场景 S1 空白右键→「排序方式」子菜单、S2 贴右缘/贴底边右键（含展开子菜单）、S3 最后一行右键、S4 选中行 + 检查器抽屉、S5 规则链（窄窗浮层 / 宽窗常驻）、S5b 规则类型菜单、S6 暗色三皮肤。三条采样式 `MENU_AUDIT`/`DRAWER_AUDIT`/`PEEK_AUDIT` 分别量矩形、越界、翻转、子菜单与父菜单的重叠宽高、`elementFromPoint` 命中层级、抽屉与底栏/表格的间隙、列表可视行数、浮层与底栏相交面积。

**取证踩坑（均已解决）**：① 用真实 `Input.dispatchMouseEvent` 贴边右键多次「打不开菜单」，实为落点压在 12px 滚动条与右下角提示条上，不是产品缺陷；改为向 `[data-testid="file-table"]` 派发 `contextmenu` 精确指定 `clientX/clientY`。② `DRAWER_AUDIT` 找 `.table-scroll/.table-wrap`（不存在）导致 `viewH=null`、假阳性「列表可视不足两行」；真实滚动容器就是 `.table`，减掉 `.thead` 后 1100 可视 4.5 行、1440 可视 10.7 行。③ 暗色三皮肤首轮截图三张相同，因设置窗关闭后 `[data-testid="ui-*"]` 不存在；改为「开设置→点皮肤→关设置→重新导航」。④ S5 分支提前 Esc 把浮层收掉，`add-rule` 已卸载。另证实旧疑点：窄窗（<1180）规则链折叠为右缘热区浮层（`rules-peek`），DOM 里本无常驻 `.rules`，「`paneW=null`」是按设计而非取证失效。

- **A-41（P2）子菜单顶端错位**：`.ctx-sub { top: 0 }` 使子菜单顶端恒贴父菜单顶端。两档实测 `sub.y = menu.y + 1`，而触发项「排序方式」在父菜单第 4 项（`trigger.topDelta=101`），视觉上子菜单首项「名称」对齐的是「全部选中」，用户根本没停在那一项上。修法：`ContextMenu.tsx` 新增 `subTop` state 与 `subTopOf(id)`（读 `[data-menu-id]` 的 `offsetTop`），`pick()` 与键盘 `ArrowRight` 都写入；`useLayoutEffect` 在子菜单高于菜单余量时把 `subTop` 收进 `menuH - subH`；`.ctx-sub` 改 inline `top`；`left/right: 100%` 改 `calc(100% + 1px)` 消除 1px 边线重叠。修后 `subOverlapW=0`、子菜单首项与触发项平齐。
- **A-42（P3）翻转后箭头方向没跟着翻**：`flipSub=true` 时子菜单整体翻到父菜单左侧，箭头字符仍是 `›`。修法：`renderLevel` 内改为 `{pos.flipSub ? '‹' : '›'}`。实测贴右缘时 `arrow='‹'`、`subOnLeft=true`。
- **A-43（P1）规则类型菜单在矮窗出视口**：1100×640 下 `.rule-menu-pop` 实测 `{x:492,y:193,w:600,h:478,b:670}`，底边 670 > 视口 640，最后一项**完全看不见也点不到**。根因是 `RulesPanel.tsx` 的定位 effect 判据为 `below >= Math.min(height, 320)`（320 硬兜底），height=478 > below=446 仍判「放下方」，且 `.rule-menu-pop` 的 `max-height:520` 是死值。修法：`MenuPos` 加 `maxHeight`，effect 先临时清掉 `max-height` 量自然高，再比较 `spaceBelow/spaceAbove`（`spaceBelow >= want || spaceBelow >= spaceAbove` 才放下方），`maxHeight` 取可用空间并 clamp 到 `[160, 520]`，`top` 反算。修后 1100 为 600×440（底边 632 在视口内，内部可滚 `sh=476 > ch=438`），1440 维持 600×478 不变。

**取证后明确不改的两项**：① 检查器抽屉展开时提示条抬到抽屉上方会压住列表最后一行——`Toast.tsx` 的 `useDockLift` 注释写明「抬到检查器上面，不许压住抽屉右下角」，是既定取舍；② 子菜单与提示条几何重叠但菜单在上层——`elementFromPoint` 实测子菜单首项中心命中 `.ctx-label`（`inMenu:true, inToast:false`），`.ctx-menu` z=90 > `.toast-host` z=80，层级正确。

**判据（同轮加 3 条）**：① 右键 →「排序方式」判 `|dy|<=1 && overlapW===0 && inside && items>=3`（A-41），再贴右缘右键重开判 `flip && subOnLeft && arrow==='‹' && inside`（A-42）；② 打开规则类型菜单判 `inside && (scrollHeight <= clientHeight+1 || scrollable)`（A-43）。

**复核**：`npm run build` 通过；三皮肤 E2E 各 **616 通过 / 0 失败**（1.6.7 基线 613，+3 条）；`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
### 2026-12-23 · A-44 ～ A-45 进行态 × 多层叠加

前几轮量的都是「静止下来之后长什么样」，这一轮专门量**手还按着的时候**：拖列宽、拖列头换序、拖规则卡换序，以及三档浮层同时在场时的让位与命中。

**取证方式**：新建只读探针 `app/e2e/probe-live.mjs`（本轮入库，产物 `app/e2e/probe-out/lv-*.png` 与 `probe-live.json` 走 gitignore），沿用 `probe-overlay.mjs` 的 `pickPort`/`findBrowser`/`serveDist`/最小 CDP 骨架 + `mock-backend.js`。四条采样式 `RESIZE_AUDIT`/`THDROP_AUDIT`/`RULEDROP_AUDIT`/`LAYER_AUDIT`，场景 S1 列宽拖动（前/中/拖到正文上方/后）、S2 列头拖拽换序（idle/over）、S3 规则卡拖拽换序、S4 检查器抽屉 + 设置窗、S5 提示条 + 右键菜单 + 抽屉、S6 窄窗 1100 规则热区浮层 + 设置窗、S7 暗色。

- **A-44（P2）拖动列宽的过程态全丢**：`beginResize` 只挂了 `mousemove/mouseup` 监听，没有任何过程态——指针一旦离开 7px 手柄就落回正文，实测 `bodyCursor=auto`、`bodyUserSelect=auto`、`.resizing` 计数 0，用户看不出「还在拖」。修法同 `.row-drag-active` 口径：`MainPane.tsx` 新增 `resizingKey` state，`beginResize` 里 `document.body.classList.add('col-resize-active')` + `getSelection()?.removeAllRanges()`，`mouseup` 卸类并清 state；被调列头带 `resizing` 类；`app.css` 给 `body.col-resize-active`（含 `*`）`cursor: col-resize` + `user-select: none`，`.thead .th.resizing` 用 `--ds-color-surface-selected` 整块换底（与 `.col-drop` 同源，不画色条）。修后拖动中 `bodyCursor=col-resize`、`userSelect=none`、`selLen=0`、`resizing` 计数 1，松手全部复位。
- **A-45（P2）规则卡拖拽换序零落点反馈**：`dragOver` 存的是 `useRef`，`onDragOver` 里写入不触发渲染，`data-drag-over` 因此永远拿不到 `'true'`；`app.css` 里也没有任何 `[data-drag-over]` 规则，即便渲染了也没有视觉。修法：`RulesPanel.tsx` 把落点与源行都搬进 state（`dragOverIndex` / `dragFromIndex`），卡片上分别输出 `data-drag-over` 与 `data-dragging`；`app.css` 给源卡 `opacity:.55`、落点卡 `--ds-color-surface-selected` + `--ds-color-accent-weak-2` 边框。修后 `dragging=true/opacity=0.55`、落点卡底色 `rgb(238,243,255)`、idle 三卡全 `null`。

**取证后明确不改的三处**：① 列头拖拽换序本来就有落点反馈（`.th.col-drop` 实测底色 `rgb(238,243,255)`、`data-col` 命中），不动；② 多层叠加健康——设置窗打开时 `[data-testid="rules-peek"]` 被 `data-suppressed` 抑制不渲染、`inertRoots` 四根（toolbar/pathbar/workspace/actionbar）齐备、1100 下设置窗 980×556 与提示条 594..632 留 22px 间隙、提示条 + 右键菜单同屏时 `elementFromPoint` 命中 `.ctx-label`（菜单 z=90 在 `.toast-host` z=80 之上）；③ 列宽无上限（可拖到把别列压到 min）属既定能力，不夹。

**取证踩坑（均已解决）**：① 检查器抽屉第一轮 `drawer:null`——点的是文字按钮，真实入口是 `[data-testid="inspector-toggle"]`；② 窄窗规则浮层 `peek:null`——悬停的是容器 `rules-peek`，真正热区是 `[data-testid="rules-edge"]`，且展开有 160→200ms 延迟，等待提到 700ms；③ 规则落点标记挂在 `.rule-card` 而非 `.rule-row`，按行读永远是 `null`；④ 为量落点临时加的第二张规则卡会把第一张折叠（`openRule` 单值），删除后必须重新展开，否则后续 `.rule-detail .input` 找不到；⑤ 两个探针进程并跑会抢 CDP 端口，串行跑。

**判据（+2）**：① 拖动列宽：按下 → 移出 7px 手柄 → 判 `bodyCursor==='col-resize' && userSelect==='none' && 列头带 resizing && selLen===0`，松手再判两项复位（A-44）；② 规则卡 dragstart + 跨卡 dragover → 判 `源卡 data-dragging==='true' && 落点卡 data-drag-over==='true' && 两卡底色不同`，用例末尾删卡复原（A-45）。

**复核**：`npm run build` 通过；三皮肤 E2E 各 **618 通过 / 0 失败**（1.6.8 基线 616，+2 条判据）；`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
### 2026-12-23 · A-46 ～ A-48 拖放族：源列、越界与自身落点

1.6.9 量了「手还按着」的过程态，但只量了列宽与规则卡两类。这一轮把**拖放**这个族补全：列表头的源列、行拖到列表外、以及行落回自己原位，另外把拖入文件的遮罩放进多层叠加里核了一遍。

**取证方式**：新建只读探针 `app/e2e/probe-drop.mjs`（本轮入库，产物 `app/e2e/probe-out/dd-*.png` 与 `probe-drop.json` 走 gitignore），沿用 `probe-live.mjs` 的 CDP 骨架 + `mock-backend.js`。四条采样式 `THSRC_AUDIT` / `ROWDRAG_AUDIT` / `DROP_LAYER_AUDIT`，场景 S1 列头拖拽（idle/拖拽中/dragend 后）、S2 行拖拽（表格内/拖到右栏规则区/松手后）、S3 遮罩 × 设置窗、S4 遮罩 × 右键菜单与提示条、S5 窄窗 1100 暗色。

- **A-46（P2）列头拖拽只有落点、没有源**：`dragCol` 存 `useRef`，源列没有任何标记，实测拖拽中 `opacity=1`、`data-dragging=null`、`[data-dragging="true"]` 计数 0，而落点列 `.col-drop` 底色 `rgb(238,243,255)` 正常——同一族交互（规则卡）1.6.9 已给源卡压暗，列表头没跟上。修法：`MainPane.tsx` 新增 `draggingCol` state，列头输出 `data-dragging`，`dragend`/`drop` 两处都清；`app.css` 给 `.thead .th[data-dragging="true"]` `opacity: .55`（与 `.rule-card[data-dragging]` 同值同口径，不加箭头不加色条）。修后拖拽中源列 `attr=true / opacity=0.55 / marks=1`，落点列同时 `col-drop`，松手 `opacity=1 / marks=0`。
- **A-47（P1）行拖到列表外仍在「说谎」**：`compute()` 不管指针在哪都算槽位，指针移到右栏规则区时插入线仍画在表格里（实测 `line=true`，位置落在第 1 行上沿），拖影跟着指针飘到规则栏上，松手**真的改顺序**（`001` 被移到第 2 位）。修法：`useRowDrag.ts` 的 `Session` 加 `outside`，`compute()` 先判 `insideBox(容器, x, y)`，越界即 `setDrag(null)` 收掉插入线与拖影并置 `outside`，指针回容器内自动恢复；`onUp` 只在 `active && !outside` 时落位，越界松手等同取消（但仍保留 `row-drag-active` 的光标与禁选，手感不断）。修后越界时 `line=false / ghost=null / draggingRows=0`，松手顺序不变。
- **A-48（P1）落回自己原位会把行甩到末尾**：`handleDrop` 取 `beforeId = rows[slot]?.entry.id`，槽位等于被拖行自己的位置时 `beforeId` 就是它本身；`store.moveEntriesTo` 从 `rest`（已剔除被拖块）里找它找不到 → `at` 落到 `rest.length`，于是「插到自己前面」被执行成「追加到末尾」。实测把第 2 行拖回自身位置松手，`旧照片 001` 从第 2 位跳到第 4 位。修法：`moveEntriesTo` 里 `if (moving.has(beforeId)) return [];`——落点落在被拖块内部即空操作（与 `clampSlotOutsideBlock` 的「块内插入无意义」同一语义，把兜底补在 store 侧才覆盖所有调用方）。

**取证后明确不改的两处**：① 拖入文件遮罩（`z-index: 70`）会压在设置窗（`.modal-mask` 60 / 模态自身 1）之上——遮罩 `pointer-events: none` 实测不会挡住窗内控件（`elementFromPoint` 命中 `palette-swatch`、`inOverlay:false`），且拖入是全局动作，压在最上层是有意取舍；② 遮罩与右键菜单（z=90）、提示条（`.toast-host` 80）的先后正确，遮罩在下，不改。

**取证踩坑**：① `DROP_LAYER_AUDIT` 里先声明 `return` 再写 `function cs()`，靠函数提升兜住，换成常量就会 ReferenceError；② 首轮 `probe-drop.mjs` 跑完 JSON 已落盘但 node 进程不退（WebSocket 未关），需按命令行精准杀掉，别按进程名全杀浏览器；③ 遮罩的 toast 命中要读 `.toast-host` 的层级，`.toast` 自身 `z-index:auto`，只看它看不出谁在上。

**判据（+3）**：① 列头 dragstart + dragover → 判 `源列 data-dragging==='true' && opacity<1 && marks===1 && 落点列 col-drop`，dragend 后判两项复位（A-46）；② 行按下 → 拖到 `.rules` 中心 → 判 `!line && !ghost && grabbing`，松手判顺序不变（A-47）；③ 行按下 → 微移回到本行上半 → 松手判顺序不变（A-48）。

**复核**：`npm run build` 通过；三皮肤 E2E 各 **621 通过 / 0 失败**（1.6.9 基线 618，+3 条判据；判据先行时 618 通过 / 3 失败）；`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
### 2026-12-23 · A-49 ～ A-51 规则卡落点族：卡内移动、自身落点与卡间缝隙

1.6.10 修的是「行」拖拽的越界与自身落点，规则卡走的是原生 HTML5 拖放，另一条实现路径，同三族缺陷原样存在。本轮扩 `probe-drop.mjs` 加场景 S6（`rule-drag-*`，八态）与 `RULEDRAG_AUDIT`，量 `data-dragging` / `data-drag-over` 的计数与索引。

- **A-49（P1）指针在落点卡内部移动时落点消失**：`onDragLeave` 无条件清 `dragOverIndex`。浏览器从卡面移到卡内的 `.rule-name` 时会在卡上派发 `dragleave`（`relatedTarget` 是子元素），落点被清掉——用户手在卡上抖一下就看不到要插到哪。实测 `rule-drag-over-2` 有 `overIdx=[1]`，紧接着 `rule-drag-leave-inner` 变 `overCount=0`。修法：`relatedTarget` 仍在 `currentTarget` 内则不清。
- **A-50（P2）拖到自己这张卡上仍画落点高亮**：`onDragOver` 不看被拖的是谁，`dragover` 自身也置 `dragOverIndex=index`，而 `onDrop` 里 `from === index` 直接 return——高亮承诺了一次不会发生的移动。实测 `rule-drag-self` 的 `overIdx=[0]` 且 `dragIdx=[0]`。修法：落点标记收口到 `markOver()`，`index === dragFromIndex` 时不画；源卡的 `data-dragging` 保留。
- **A-51（P1）卡与卡之间的缝隙里没有落点**：落点只由「命中的卡」决定，卡间有 6px gap（实测 `gaps=[6,6]`），指针落进缝里时 target 是 `.rule-list`，`dragOverIndex` 停在空——连续拖过三张卡会闪两次。修法：`.rule-list` 加 `dragover`，命中卡的交回卡处理，否则按 `clientY` 取第一张中线不低于指针的卡（即「插到它前面」，与卡上 hover 语义一致）；`drop` 同样落到列表，缝隙里松手按当前落点落位，不再「有高亮但松手取消」。

**取证后明确不改**：拖出面板到表格时源卡保持 `opacity=.55`（进行态仍在，正确），落点随 `dragleave` 清空、松手由 `dragend` 复位（实测 `overCount=0 / dragCount=1` → `0/0`）；这是 1.6.10 行拖拽越界判定的同义行为，不需要额外提示。

**取证踩坑**：① 合成 `dragover` 不带 `clientY` 时是 0，若落点按 y 计算会把合成事件全判到第一张卡——所以卡上的 `dragover` 只认命中卡，只有非卡目标才走 y 计算；② 探针「拖出面板」只对源卡派发 `dragleave` 会看到落点残留，那是场景不完整（真实会同时对落点卡与列表各发一次 `dragleave`），补齐后才与真机一致；③ 右缘浮层展开要先落一次普通坐标再贴边，直接 `mouseMoved` 到 `innerWidth-4` 在新建页面上不触发。

**判据（+3）**：① 落点卡 `dragover` → 在卡内子元素上派发 `dragleave`（`relatedTarget`=子元素）→ 判落点仍在（A-49）；② 对被拖卡自身 `dragover` → 判自身与其它卡都无 `data-drag-over`、源卡 `data-dragging` 仍在（A-50）；③ 各卡 `dragleave` 后向 `.rule-list` 在缝隙中线派发 `dragover` → 判落点恰好一处且不在被拖卡（A-51）。

**复核**：`npx tsc --noEmit` 无输出、`npm run build` 通过；三皮肤 E2E 各 **624 通过 / 0 失败**（1.6.10 基线 621，+3 条判据；判据先行时 621 通过 / 3 失败）；`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
**发布（1.7.0）**：功能 `93580c8`、文档 `e3b406b`、升版 `5925249`，tag `v1.7.0`。升版时 `VERSION` 先写成 1.6.11，被 `version:check` 的段位规则拒（除第一段外每段 ≤10），已删本地与远端 `v1.6.11` 并整批改判 1.7.0、发布说明改名 `Renomio-1.7.0-RELEASE-NOTES.md`。tag CI `51335525611`：attempt 1 与 attempt 2（整轮 rerun）都在 `bundle-macos` 空转 15 分钟被 cancel，attempt 3 用 `gh run rerun --failed` 后 macOS 池立即分配并全绿。Release 14 资产（7 包 + 6 sig + `SHA256SUMS` 15 行 1,401 B），六个 `.sig` 验签 6/6，`latest.json` 2,355 B 已 `--clobber` 且回读 `version=1.7.0`；MSI 第八版同字节 4,333,568，COM 读到 `ProductVersion=1.7.0`。
### 2026-12-23 · A-52 ～ A-55 键盘换序族：文件行没接、换序静默、边界装死、键位没人说

1.7.0 修完规则卡拖拽的落点族，顺着同一块面板转到键盘这条线。先纠正一个前提：规则卡的 `Alt+↑/↓` **从 1.3 起就存在**（`RulesPanel.tsx` 的 `onKeyDown` 里有 `e.altKey && ArrowUp/Down` 分支，`e2e/run.mjs` 也有「Alt+↓ 键盘排序改变顺序」的断言），所以缺口不在「规则卡没有键盘换序」，而在它旁边的三件事与文件行上完全没接的那条路。新建只读探针 `app/e2e/probe-key.mjs`（真键盘事件走 `Input.dispatchKeyEvent` + `modifiers:1`，不用合成 `KeyboardEvent`，否则 `keyCode` 分支会漏），采样 `KEYORDER_AUDIT` 与 `ROWKEY_AUDIT`。

- **A-52（P1）文件行没有键盘换序，Alt+↑/↓ 被当普通上下移动吃掉**：`useListKeys` 的 `ArrowDown/Up` 分支不看 `altKey`，直接 `onMove(±1)`。实测 `row-kbd-alt-down` 后行 ids 完全不变（001/002/003/logo），`tabIndex` 却从 `[0,-1,-1,-1]` 变成 `[-1,0,-1,-1]`、`focusIdx` 仍为 0——顺序没动，焦点行被挪走，选中位与 DOM 焦点分叉。修法：`useListKeys` 增 `onMoveEntry(delta)`，仅在 `altKey && !shiftKey && !ctrl/meta` 时走；MainPane 里按「DOM 焦点行的 `data-id` → 兜底 `selection.focusId`」取目标，调 `moveEntry`，补 `selection.focus(id)`，再 `requestAnimationFrame` 把焦点收回该行（行重排会先移除再插入，DOM 焦点会丢）。
- **A-53（P2）规则卡换序后没有位置播报**：`moveRule` 换完只 `set({rules})`，没有 toast；文件行的 `moveEntry` 早就有 `toast.orderMoved`。实测 `kbd-alt-down` 的 `toasts` 只剩旧的「已添加 4 个对象」。修法：`moveRule` 复用 `toast.orderMoved`，`name` 取 `translate('ruleType.<type>')`、`index` 取新位置 +1，与文件行完全同口径。
- **A-54（P2）到首/尾静默**：`moveRule` 边界 `return {}`、`moveEntry` 边界 `return`，用户分不清「到底了」与「按键没生效」。实测 `kbd-bound-first` 前后 ids 与 `focusIdx` 完全一致、`live` 文本不变。修法：新增 `toast.orderEdgeFirst` / `toast.orderEdgeLast`（五语言），两处在边界时各自播报。
- **A-55（P2）Alt+↑/↓ 不可发现**：卡片 `title` 为空，手柄 `.drag` 的 `title` 只说「拖动排序」，全界面只有源码注释提过这个键。修法：`rules.drag` 五语言补「（也可以按 Alt+↑ / Alt+↓ 换序）」，卡片与文件行各补 `aria-keyshortcuts`（卡片 `Enter Space Alt+ArrowUp Alt+ArrowDown`，行在原 `Space F2 Delete` 后追加两项）。
- **A-55b**：文件行的 `aria-keyshortcuts` 同样补齐（判据单列，避免只改卡片就收工）。

**探针踩坑**：① 场景 S3 想开「键位窗」，实际快捷键不是独立弹窗，而是抽屉里的「快捷键」页签 `[data-testid="shortcuts-pane"]`，选择器没命中，读数 `opened=null`——记下来，别把它当失败判据；② 探针跑完 node 进程不退（WebSocket 未关），产物已落盘但调用会超时，需按命令行 `renomio-key-` 精准清理。

**判据（+6，判据先行见红 5 条）**：① 焦点第 1 行 → Alt+↓ → 判前两行互换且焦点仍在该行（A-52）；② 再 Alt+↑ → 判顺序复原且焦点跟随（A-52）；③ 焦点第 1 张卡 → Alt+↓ → 判顺序变且出现「第 2 位」播报（A-53）；④ 焦点第 1 张卡 → Alt+↑ → 判顺序不变且出现「已经是第 1 项」（A-54）；⑤ 卡片 `aria-keyshortcuts` 含 `Alt+ArrowUp/ArrowDown` 且手柄 `title` 含 `Alt`（A-55）；⑥ 行 `aria-keyshortcuts` 同样两项（A-55b）。

**复核**：`npm run build` 通过；三皮肤 E2E 各 **630 通过 / 0 失败**（1.7.0 基线 624，+6 条判据；判据先行时 625 通过 / 5 失败）；`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
**发布（1.7.1）**：功能 `9a96c7d`、文档 `519f1c0`、升版 `1956ce0`，tag `v1.7.1`。tag CI `51354734995` 前四轮 `bundle-macos` 空转被 cancel（attempt 1 原跑、attempt 2 `--failed`、attempt 3 整轮 rerun、attempt 4 `--failed` 只救回 `cross-os(macos)`），attempt 5 `--failed` 才分到 macOS 机器并全绿——DP-33 从「选对重跑方式」修正为「重试直到分到机器」。Release 15 资产（7 包 + 6 sig + `SHA256SUMS` + `latest.json`），六个 `.sig` 验签 6/6，`SHA256SUMS` 15 行 1,401 B，`latest.json` 2,374 B 已 `--clobber` 且回读 `version=1.7.1`；MSI 第九版同字节 4,333,568，COM 读到 `ProductVersion=1.7.1`；抽样下载 NSIS 3,445,154 B 与 `SHA256SUMS` 一致。
### 2026-12-24 · A-56 ～ A-59 位置语义与上下文快捷键：属性加错了角色、快捷键页签只列全局键

1.7.1 让 `Alt+↑/↓` 在规则卡与文件行上都生效、换了会播报、到边界也会说话。顺着「能不能被发现」再查一层，落在三处：读屏聚焦一张卡或一行时不知道「这是第几项」；信息抽屉的快捷键页签只列 6 条可改键的全局快捷键，列表里那套键一条都没写；行首手柄的提示还停在「拖动排序 / 右键上移下移」。

- **A-56（P2）位置语义加在无效角色上等于没加**：规则卡是 `role="button"`，ARIA 里 `aria-posinset / aria-setsize` 只对 `listitem / option / menuitem / row / treeitem` 这类「集合成员」角色生效，加在按钮上读屏直接忽略。实测三张卡的 `posinset / setsize / aria-label` 全为 `null`。修法：位置拼进 `aria-label`（`类型 · 摘要 · 第 N 项 / 共 M 项`），随重排重算；因为 label 会盖掉内部文本，类型名与摘要要自己带上，不能只丢一个「第 2 项」。
- **A-57（P1）表格行位置缺 `aria-rowindex`**：文件表是 `role="table"`，行是 `role="row"`，`posinset` 同样无效；正解是 `aria-rowcount`（在 table 上）+ `aria-rowindex`（每行）。实测 `rowcount / rowindex` 全 `null`。修法：table 输出 `aria-rowcount = 数据行 + 1`，表头 `aria-rowindex=1`，数据行从 2 起；虚拟滚动裁掉的行仍报真实行号，滚回去不跳号。
- **A-58（P1）快捷键页签只列全局键**：`ShortcutsPane` 只渲染 `SHORTCUT_IDS`（6 条可录制）。实测页签文本里 `Space / F2 / Delete / Alt+↑ / Alt+↓` 一处没有。修法：新增只读分区 `[data-testid="shortcut-context"]`，六行 `ctx-key-<id>`（Space / F2 / Delete / Alt+ArrowUp / Alt+ArrowDown / Enter），标明不可改键；可改键的 6 条与 `shortcut-row` 数量断言不受影响。
- **A-59（P2）行首手柄提示没提换序键**：`list.dragHint` 仍是「拖动行首手柄调整顺序；也可右键选择上移/下移」，而 1.7.1 已经让 Alt+↑/↓ 在行上生效。修法：五语言补「或按 Alt+↑ / Alt+↓ 换序」。

**取证踩坑**：① 探针 S3 上轮就失败过，这次按真实路径改：`[data-testid="toolbar-info"]` → `info-tab-shortcuts` → `shortcuts-pane`，不再找不存在的独立弹窗；② 读「位置」只能读 `aria-rowindex` / `aria-label` 这类实际生效的属性，别把 `posinset` 写进判据当作「已对齐」（不修也会因为 `null === null` 之外的值而恒假，或修了也恒真）；③ 表格行的显示序号不能用 `entryIndexOf`（那是全量下标，筛选后会跳号），要按 `visibleRows` 的下标算。

**判据（+4，判据先行见红 4 条）**：① 规则卡逐张判 `aria-label` 含「第 i+1 项」与「共 N 项」（A-56）；② 表格判 `aria-rowcount === 行数 + 1`、表头 `rowindex=1`、数据行 `i+2`（A-57）；③ 快捷键页签判 `shortcut-context` 存在且六个 `ctx-key-*` 齐全、键名与说明都非空（A-58）；④ 手柄 `title` 含 `Alt` 且同时含上/下方向（A-59）。
**复核**：`npx tsc --noEmit` 无输出、`npm run build` 通过；三皮肤 E2E 各 **634 通过 / 0 失败**（1.7.1 基线 630，+4 条判据；判据先行时 630 通过 / 4 失败，四条读数与探针完全一致）；`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
**发布（1.7.2）**：功能 `e07da80`、文档 `fa00159`、升版 `2e86d5a`，tag `v1.7.2`。tag CI `51384096338` attempt 1～7 的 `bundle-macos` 全部 `steps=0` 被 cancel（attempt 4 只让 `cross-os(macos)` 分到机器），累计约 80 分钟；改用 `gh workflow run ci.yml --ref v1.7.2` 新开一条 run `51408602474` 后**十 job 一次全绿**——DP-33 再补一格：同一 run 反复 rerun 会一直排在同一条队列的老位置，换一条新 run 等于换排队位置。两个 run 同 commit 但 NSIS 不同字节（3,444,247 vs 3,445,574），**Release 与验收必须锁定同一 run 的一整套产物**。Release 15 资产（7 包 + 6 sig + `SHA256SUMS` + `latest.json`），六个 `.sig` 验签 6/6；`SHA256SUMS` 改 **14 行 1,324 B**（只覆盖 13 个发布件 + `latest.json`，**不再写自身行**——自引用哈希写完即失真）；`latest.json` 2,393 B 已 `--clobber` 且脱缓存回读 `version=1.7.2`，三档 size 与本地一致（windows 3,445,574 / darwin 4,628,793 / linux 82,807,288）；MSI 第十版同字节 4,333,568，COM 读到 `ProductVersion=1.7.2`，NSIS `FileVersion`/`ProductVersion` 均 1.7.2；抽样下载 NSIS 3,445,574 B 与 `SHA256SUMS` 逐字节一致。
### 2026-12-24 · A-60 ～ A-62 表格列语义与排序状态：列头没有角色、列位置写不出来、排序方向只画在箭头里

A-57 把「第几行」补完，同一族还剩「列」这一维没量。三处都在 `role="table"` 的子链上：

- **A-60（P1）列头与单元格缺映射角色**：表头 `.th`、行内 `.cell` 全是裸 `div`，只有外层 `role="table"` 与 `role="row"`。ARIA 要求 `row` 拥有 `columnheader / cell`，缺这层映射读屏根本不会进入表格模式，`Ctrl+Alt+方向` 按列走一步就掉出表格。实测 7 个表头 7 个单元格的 `role` 全是 `null`。修法：`.th` 统一 `role="columnheader"`（含首列勾选/拖拽列）、行内 7 个 `.cell` 统一 `role="cell"`，两侧数量与列头一致。
- **A-61（P1）列位置缺失，而列数是可变的**：表没有 `aria-colcount`、列没有 `aria-colindex`。列能直接在列菜单里开关，写死常量一开关就失真——修法是 `aria-colcount={shownKeys.length + 1}`（1 是勾选列），列头与单元格各写 `aria-colindex`（首列 1、数据列从 2 起），关掉「修改时间」一列立刻 7→6。
- **A-62（P2）排序方向只画在箭头里**：名称 / 大小 / 修改时间三列可点排序，升序降序全靠图标 `chevron-up/down` 表达，`aria-sort` 四阶段全是 `null`。修法：可排序列在表头上写 `aria-sort`（未排序 `none` / `ascending` / `descending`），不可排序列（位置、新名称、状态）不写这个属性——留空而不是假报 `none`，否则读屏会把不可排序列也念成「未排序」。

**判据（+3，判据先行见红 3 条）**：① 列头全 `columnheader`、单元格全 `cell`、两侧数量与列头一致（A-60，读数 `{"thRoles":[null×7],"cellRoles":[null×7],"thCount":7,"cellCount":7}`）；② `aria-colcount === 列头数`、两侧 `aria-colindex` 从 1 连续、隐藏一列后 `colcount` 差 1（A-61，读数 `{"colcount":null,…,"beforeToggle":0,"afterToggle":0}`，`0` 是因为属性缺失被兜底成 0）；③ `aria-sort` 四阶段 `none → ascending → descending → none`、不可排序列为 `null`、重置后行序回到初始（A-62，四阶段读数全 `null`）。只看读数不动代码，见红 `634 通过 / 3 失败`。

**复核**：`npx tsc --noEmit` 无输出、`npm run build` 通过；三皮肤 E2E 各 **637 通过 / 0 失败**（1.7.2 基线 634，+3 条判据）；`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套 × 2 基调全过。探针 `table-audit` 独立读数：`colcount=7`、`thIdx=1..7`、`cellIdx=1..7`、`sorts={name:none,size:none,modified:none,location:null,newName:null,status:null}`。本版无视觉变化。
**发布（1.7.3）**：功能 `492baea`、文档 `2fed1c7`、升版 `d807c2e`，tag `v1.7.3` → `d807c2e`。**本版撞上 GitHub macOS arm64 池容量事故**：tag push 的 run `51417977210` 里 `bundle-macos` 排队 20 分钟未分到机器，`workflow_dispatch` 换 run `51420515474` 后两个 macOS job 在 15 分钟窗口末被平台取消（`steps=[]`、无 annotation），`--failed` 重跑同一 run 仍在 15 分钟内被取消——这是 2026-11 起 GitHub 已知的 hosted macOS arm64 容量问题（社区 issue #211885 / #212069 / #214701），**排队时长不受 `timeout-minutes` 影响，代码侧无解，只能换 run 重排队碰分配**。第三次 `gh workflow run ci.yml --ref v1.7.3` 得 run `51427842672`：`bundle-macos` 约 19 分钟分到机器并 success，`bundle-windows` / `bundle-linux` / `frontend` / `backend` / `version` / `bundle-checks` / 两个 `cross-os` 共八 job 全 success；仅 `cross-os(macos)` 再次被取消（已 `--failed` 重排队，不影响产物）。**产物只取自 run `51427842672` 这一套**（`release\1.7.3\raw` 16 文件 108,077,636 B）。Release **15 资产**（7 包 + 6 sig + `SHA256SUMS` + `latest.json`）、非预发布、已 latest；`SHA256SUMS` **14 行 1,324 B**（13 个发布件 + `latest.json`，不含自身行，沿用 1.7.2 口径），六个 `.sig` 离线验签 6/6（keyid `a1d8edb60bbc50fd`），macOS 归档改名 `Renomio_1.7.3_aarch64.app.tar.gz` 后按 `--app-version 1.7.3` 重签（444 B sig）；`updates` 的 `latest.json` **2,280 B** 已 `--clobber`，脱缓存回读 `version=1.7.3` 且三档 size 与本地一致（windows 3,446,052 / darwin 4,626,536 / linux 82,803,192）。产物：NSIS 3,446,052、MSI 4,333,568、dmg 4,626,536、app.tar.gz 4,179,051、app.zip 4,050,966、AppImage 82,803,192、deb 4,436,002。**MSI 连续十一版字节数相同（4,333,568）**；`Invoke-WebRequest` 抽样下载 NSIS 3,446,052 B，SHA-256 `8fa26195…f921c7297f` 与 `SHA256SUMS` 首行逐字节一致。三皮肤 E2E 各 **637/0**（1.7.2 基线 634，+3 条列语义判据）。

### 2026-12-24 · A-63 ～ A-65 菜单与浮层控件语义：勾选只在图标里、子菜单没声明、menu 套了两层

A-41～A-43 量过子菜单的几何，语义层一直空着。三处都在 `ContextMenu.tsx`，勾、箭头、缩进等视觉一律未动：

- **A-63（P1）勾选项只在图标里**：排序方式（名称 / 修改时间 / 大小 / 手动）与行高密度（舒适 / 紧凑）都是互斥单选，勾只画在 `.ctx-item` 的 `check` 图标上，角色仍是 `menuitem`、无 `aria-checked`——读屏把六项念成六个命令，说不出当前选的是哪一项。修法：`role={checked === undefined ? 'menuitem' : 'menuitemradio'}` + `aria-checked={checked}`。
- **A-64（P2）子菜单触发项没声明**：带 `children` 的两项没有 `aria-haspopup`，展开后也没有 `aria-expanded`（实测皆 `null`）。修法：触发项给 `aria-haspopup="menu"` 与 `aria-expanded={openSub === item.id}`，并加 `id="ctx-trigger-<id>"` 供子菜单回指。
- **A-65（P1）menu 角色套了两层，子菜单反而无名**：`role="menu"` 同时写在外层 `.ctx-menu` 与每个 `.ctx-list` 上（展开一层即 `listMenus=2 / menuInMenu=2`），`.ctx-sub` 自己既无 `role` 也无名字。修法：`.ctx-list` 只当布局容器（去掉 `role`）、`.ctx-sub` 给 `role="menu"` + `aria-labelledby="ctx-trigger-<openSub>"`，读数变成 `listMenus=0 / subRole=menu / subNamed=true / menuInMenu=1`。

**判据（+3，判据先行见红 3 条）**：① 单选组每项 `menuitemradio`、`aria-checked` 只落在选中项并随选择转移（A-63，读数 `{"closedRadios":0,"open":[],"picked":[]}`）；② 触发项 `aria-haspopup=menu`、展开 `true`、收起 `false`（A-64，读数 `{"closed":{"h":null,"e":null},"open":{"h":null,"e":null}}`）；③ 菜单只声明一层 `menu`、`.ctx-list` 不重复、子菜单有名字（A-65，读数 `{"radioCount":0,"haspopup":null,"listMenus":2,"subRole":null,"subNamed":false,"menuInMenu":2}`）。动态验证走一条链：展开排序子菜单时 `sort-none` 是唯一 `aria-checked` → 选「大小」重开后转移到 `sort-size` → 选回「手动」恢复初始序，下游用例基线不变。只看读数不动代码，见红 `637 通过 / 3 失败`。

**复核**：`npx tsc --noEmit` 无输出、`npm run build` 通过；三皮肤 E2E 各 **640 通过 / 0 失败**（1.7.3 基线 637，+3 条判据）；`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套 × 2 基调全过。本版无视觉变化。

**发布（1.7.4）**：功能 `33d74f2`、文档 `ccd6d8e`、升版 `bacfbe4`，tag `v1.7.4` → `bacfbe4`。tag push run `51437323427` 的 `bundle-macos` 与 `cross-os(macos)` 排队 15 分钟双双 `cancelled`（`steps=0`，其余八 job 全绿），未在旧 run 上 rerun，直接 `gh workflow run ci.yml --ref v1.7.4` 换 run `51440638886`：`bundle-macos` 落位 17 步 success，其余八 job 全绿，仅 `cross-os(macos)` 仍 `steps=0`（不产生产物）。**「一次 tag run + 一次 dispatch」为当前最省时组合**。产物统一取自 run `51440638886`（16 文件 108,076,368 B）。Release **15 资产**、非预发布、已 latest；`SHA256SUMS` **14 行 1,324 B**，六个 `.sig` 验签 6/6（keyid `a1d8edb60bbc50fd`），macOS 归档改名后按 `--app-version 1.7.4` 重签（444 B）；`latest.json` **2,271 B** 已 `--clobber`，脱缓存回读 `version=1.7.4` 且三档 size 与本地一致（windows 3,443,148 / darwin 4,626,421 / linux 82,803,192）。产物：NSIS 3,443,148、MSI 4,333,568、dmg 4,626,421、app.tar.gz 4,179,596、app.zip 4,051,444、AppImage 82,803,192、deb 4,436,730。**MSI 连续十二版同字节（4,333,568）**；抽样下载 NSIS 3,443,148 B，SHA-256 `56001e48…b5eb5a7a80b7` 与 `SHA256SUMS` 一致。三皮肤 E2E 各 **640/0**（1.7.3 基线 637，+3 条判据）。


### 2026-12-24 · A-66 ～ A-68 表单校验的可读性：错误不播报、不标 invalid、不挂原因

§9 量过弹层的 Tab 与焦点回归、§10 量过焦点环、§20 量过菜单与浮层的角色，但「字段填得不合法时读屏能不能知道」一直空着。取证走新增替换规则这条最稳的链（「查找内容」默认为空 → 校验期直接报「查找内容为空」），采样 `.rule-error` 的 `role / aria-live / id` 与规则卡内 `input, textarea, select` 的 `aria-invalid / aria-describedby`，并用 `getElementById` 反查引用目标。三处都在 `RuleEditor.tsx`，红字位置与卡片几何一律未动：

- **A-66（P1）错误出现没人说**：`.rule-error` 是普通 `div`，既无 `role` 也无 `aria-live`（实测 `errText:"查找内容为空" / errRole:"" / errLive:""`）。读屏用户把规则改坏，界面多一行红字，耳边什么都没有。修法：错误节点 `role="alert"`，文案随每次校验结果变化即播报。
- **A-67（P1）错在哪一栏不说**：规则卡内输入 `aria-invalid` 全为 `null`（实测 `invalid:0`、`findInvalid:null`），错误消失后也无残留口径——两头都不对。修法：新增 `RuleErrorContext` + `useRuleErrorAria()`，非法时给文本 / 数字 / 多行输入标 `aria-invalid="true"`，合法时返回空对象、一个属性都不留（反证判据钉住）。
- **A-68（P2）原因没跟字段绑**：`aria-describedby` 计数 0（实测 `descCount:0 / descResolves:false`）。修法：错误节点带稳定 id（`rule-error-<useId 去冒号>`），输入控件 `aria-describedby` 回指，`getElementById` 必须真取到那段 `.rule-error`。

**判据（+3，另加 1 条反证；判据先行见红 3 条）**：① 错误节点是 live region 且文案非空（A-66）；② 出错规则内字段 `aria-invalid="true"`（A-67）；③ `aria-describedby` 解析到那段 `.rule-error`（A-68）；④ 反证——填上合法查找内容后红字与两个属性一起清掉（`{"err":false,"invalid":0,"desc":0}`）。

**复核**：`npx tsc --noEmit` 无输出、`npm run build` 通过；三皮肤 E2E 各 **644 通过 / 0 失败**（1.7.4 基线 640，+4 条）；`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。本版无视觉变化。

**发布（1.7.5）**：功能 `7f49da4`、文档 `a6eeb98`、升版 `22b9378`，tag `v1.7.5` → `22b9378`。**DP-33 连空转两轮**：tag push run `51447530745` 两个 macOS job 15 分钟 `steps=0` 被 cancel，第一次 dispatch run `51449304766` 同样双 cancel，第三次 dispatch run `51452316762` 才落位（`bundle-macos` 17 步 success，仅 `cross-os(macos)` 仍 `queued/steps=0`）；产物统一取自 run `51452316762`（`release\1.7.5\raw` 16 文件 108,092,797 B）。Release **15 资产**（7 包 + 6 sig + `SHA256SUMS` + `latest.json`）、非预发布、已 latest；`SHA256SUMS` **14 行 1,324 B**，六 `.sig` 离线验签 6/6（keyid `a1d8edb60bbc50fd`），macOS 归档改名后按 `--app-version 1.7.5` 重签（444 B），`updates` 的 `latest.json` **2,235 B** 已 `--clobber`，脱缓存回读 `version=1.7.5` 且三档 size 与本地一致（windows 3,445,083 / darwin 4,629,359 / linux 82,807,288）。产物：NSIS 3,445,083、MSI **4,337,664**、dmg 4,629,359、app.tar.gz 4,181,031、app.zip 4,052,857、AppImage 82,807,288、deb 4,437,246——**MSI 连续十二版 4,333,568 的记录本版被打破**（源码多了 `aria-*` 属性），抽样下载 NSIS 3,445,083 B、SHA-256 `c1844aab…5880e2ac` 与 `SHA256SUMS` 一致。三皮肤 E2E 各 **644/0**（1.7.4 基线 640，+3 条判据 +1 条反证）。台账 DT-1729（E2E 跑 dist 产物）已入库，`未推送提交数：0`，1698 条 DT。
### 2026-12-24 · A-69 ～ A-71 执行进度的可播报性：进度条没数值、变化不播报、弹窗不说自己在忙

§9 / §20 / §21 量过弹层焦点、菜单角色与校验错误，「点了执行之后读屏听得到什么」一直空白。取证走真实执行链（预览 → 确认执行），**在点下确认之前**挂逐帧采样器（rAF，状态真变才落样本）：mock 后端三个条目几帧就跑完，事后补测读到的是「弹窗都没了」的 null，等于没测（与 DT-1729 同源）。

- **A-69（P1）进度条没有数值**：`.progress-bar` 只是普通 `div`（实测 `barRole:null`），改 `role="progressbar"` + `aria-valuemin=0` / `aria-valuemax=total` / `aria-valuenow=done` / `aria-valuetext`（「阶段 B · 落到目标 2/3」）/ `aria-label`。
- **A-70（P1）进度变化没人播报**：执行区只有阶段、计数、当前文件名三块纯文本，无 live region（实测 `liveRole:null`）。新增**常驻**视觉隐藏播报区（`role="status"` + `aria-live="polite"` + `aria-atomic="true"`），节点常驻、只在执行时换文本——跟着 `applying` 一起插入的 live region 插入那一帧不会播报；播报口径只放阶段与计数，当前文件名刻意不进（每步念长文件名会淹掉「到第几个了」）。
- **A-71（P2）执行中弹窗不说自己在忙**：`[data-testid="preview-dialog"]` 无 `aria-busy`（实测 `busy:null`），改为执行中 `aria-busy="true"`、结束即撤掉。

三处全在 `PreviewDialog.tsx`，视觉零变化。

**判据（+3，另加 1 条反证）**：① 进度条 `role=progressbar` 且 min=0、max≥1、now 落在区间内、`aria-valuetext` 含「x/y」、有名字（A-69）；② 播报区 `role=status` / `aria-live=polite` / `aria-atomic=true`、文本含「x/y」且**不含当前文件名**（A-70）；③ 执行中弹窗 `aria-busy=true`（A-71）；④ 反证：执行结束后 busy 不为 true、播报区文本为空、progressbar 随进度区一起消失。判据先行读数 `barRole:null` / `liveRole:null` / 采样 4 帧无 `busy=true`，hig 645 通过 / 3 失败。

**复核**：`npx tsc --noEmit` 无输出、`npm run build` 通过；三皮肤 E2E 各 **648 通过 / 0 失败**（1.7.5 基线 644，+4 条判据）；`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。仍未覆盖：`PlanRunDialog` 的 `plan-run-progress` 未加 `aria-atomic`（E2E 只跑到预演，缺真跑多目录的进度样本）；执行期间主列表未标 `aria-busy`；真机 NVDA 实听未做。
**发布（1.7.6）**：功能 `51ccf31`、文档 `025ea4d`、升版 `2088cf2`，tag `v1.7.6` → `2088cf2`。**一次落位**：tag push run `51461241690` 直接 success（`bundle-macos` 17 步、`cross-os(macos)` 23 步均正常），main push run `51461210096` 已取消。产物取自该 run（`release\1.7.6\raw` 16 文件 108,089,357 B）。Release **15 资产**（7 包 + 6 sig + `SHA256SUMS` + `latest.json`）、非预发布、已 latest；`SHA256SUMS` **14 行 1,324 B**，六 `.sig` 离线验签 6/6（keyid `a1d8edb60bbc50fd`），macOS 归档改名后按 `--app-version 1.7.6` 重签（444 B），`updates` 的 `latest.json` **2,172 B** 已 `--clobber`，脱缓存回读 `version=1.7.6` 且三档 size 与本地一致（windows 3,445,569 / darwin 4,629,704 / linux 82,807,288）。产物：NSIS 3,445,569、MSI **4,333,568**、dmg 4,629,704、app.tar.gz 4,181,300、app.zip 4,053,423、AppImage 82,807,288、deb 4,436,236——MSI 从 1.7.5 的 4,337,664 回到 4,333,568（本版同样改了 `PreviewDialog` 的属性，体积却回落到基线，说明 wix 体积不能反推是否改过代码）。抽样下载 NSIS 3,445,569 B、SHA-256 `3b2f0d37…db6f70e` 与 `SHA256SUMS` 一致。三皮肤 E2E 各 **648/0**。
**1.7.7 批量执行的可播报性与结果表语义（A-72～A-74）**

§22 只覆盖单目录预览的执行态；「用方案跑多个目录」在 E2E 里一直跑到预演就收工，执行态零样本。本节把这条链真正跑起来（选文件夹 → 预演 → 执行改名，mock 每个条目留 30ms），同样在点执行之前挂逐帧采样器（rAF，状态真变才落样本）。

- **A-72（P1）进行中没有任何可播报区域**：`.plan-run-progress` 写了 `role="status"`，但它是条件渲染——跟着 `busy` 一起插入，插入那一帧不播报；也没有 `aria-atomic`，区内「计数 + 目录路径」两段各自变化会被拆成两次念。实测采样 3 帧、`live:null`。改为**常驻**视觉隐藏 live region（`role="status"` / `aria-live="polite"` / `aria-atomic="true"`），文本只放「阶段 · 第几 / 共几」，目录路径刻意不进（多目录逐条念路径会淹没计数）；视觉进度区不再兼任 live region，否则同一句被念两遍。
- **A-73（P1）执行中弹窗不说自己忙**：`plan-run-dialog` 无 `aria-busy`（实测 `busySeen:false`），读屏无法判断结果表是「最终结果」还是「正在被逐目录重写」。改为执行中 `aria-busy="true"`、结束即撤（反证钉住不留 true）。
- **A-74（P2）结果表没有表格语义**：5 列表格是纯 `div` 网格（实测 `tableRole:null` / `rowcount:null` / `headRoles:[null×5]`），读屏只得到一长串裸数字，分不清哪个数属于哪一列、一共几个目录。改为 `role="table"` + `aria-label` + `aria-rowcount`（含表头）/ `aria-colcount`，表头 5 个 `columnheader`、数据行 `row`、每格 `cell`；汇总条与阻塞提示留在卡片容器内、不参与表格结构。

三处全在 `PlanRunDialog.tsx`，另把只看不排版的 `SR_ONLY` 提到 `lib/a11y.ts` 与预览弹窗共用（同一份语义，不再复制常量），视觉零变化。新增文案键 `planRun.resultsAria` 已落五语种。

**判据（+3）**：① 常驻 live region 三属性齐全且进行中文本带「第几 / 共几」（A-72）；② 执行中 `aria-busy=true`、跑完复位（A-73）；③ 表格 `role=table` / `aria-rowcount` 等于行数加表头 / 5 个 `columnheader` / 每行 `row` 且 5 个 `cell`（A-74）。判据先行读数 `live:null` / `busySeen:false` / `tableRole:null,rowcount:null,headRoles:[null×5],cells:[0]`，hig 648 通过 / 3 失败。

**一处判据自身的缺陷（已修）**：第一版从采样里 `find` 第一个带 live 角色的样本，取到的是「还没开始执行、文本为空」的首帧——属性齐了却判红。改为播报区属性直接读结束时的 DOM（常驻节点跑完仍在，这本身就是常驻性的证据），文本取第一份非空样本。

**复核**：`npx tsc --noEmit` 无输出、`npm run build` 通过（vite 3.88s）；三皮肤 E2E 各 **651 通过 / 0 失败**（1.7.6 基线 648，+3 条判据）；`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。material 首跑有一条既有用例「1100 面板按钮获焦后指针离开浮动层照旧收起」瞬时失败（`active:"replace-find"`），单跑复现为 651/0，判为悬停/焦点时序 flaky，未改判据。

仍未覆盖：批量执行期间主列表未标 `aria-busy`；真机 NVDA / 讲述人实听整段批量流程未做；E2E 只有一个目录（mock 选择器每次返回同一路径并去重），多目录播报累积性没有样本。

### 2026-12-24 · A-80 真机读屏读数：主界面开关在 UIA 里没有名字

§9～§25 的判据读的全是 HTML 属性。本节换尺子：不问 DOM 上写了什么，直接问 Windows 的无障碍接口（UIA）——读屏实际会念出什么。可行性先验证：Tauri 窗口 `class=Tauri Window`、`Document aid=RootWebArea`、126 个后代元素可读，按钮名完整（`设置` / `添加文件` / `快照` / `方案库`），`Edit` 的 Name 来自 placeholder（`搜索文件` / `保留通配符`）；`InvokePattern` 与 `SelectionItemPattern` 能驱动界面，所以「点开设置 → 逐页签切换 → 读开关」可以脚本化。

判据先行读数（**1.7.9 已发布 exe**，MS-7B18）：主界面 11 个带 `TogglePattern` 的元素里 **5 个 `name=''`** ——PathBar 的「遍历 / 目录 / 隐藏」、规则编辑器里的两个开关；规则卡的启用开关名字来自 `title`，念出来是「启用此规则 / 停用此规则」这个**动作**，不是「哪条规则」，一屏十几条规则时分不清。同一份读数里设置页六页签 11 个开关全部有名，说明 1.7.8 的命名在真机层是生效的（这是 1.7.x 系列第一次拿到真机读屏层证据）。对照 2026-12-18 的旧构建，设置页开关也全空，这条判据确实能拦住回归。

- **A-80（P1）主界面开关念不出名字**：`PathBar.tsx` 三处 `role="switch"` 补 `aria-label`（与屏上可见文字同一词条，不另写字）；`RuleEditor.tsx` 的 `Toggle` 补 `aria-label={label}`；`RulesPanel.tsx` 规则启用开关改 `aria-label={ruleSummary(rule) || undefined}`，动作词退回 `title` 只做悬停提示。

实现后同一脚本读数：**22 个开关、无名 0**；主界面 11 个名字依次是 `规则链 2` / `遍历` / `目录` / `隐藏` / `全选 / 取消全选` / `取消固定展开` / `“” 从 1 起，步长 1，2 位 · 按目录` / `“” → “”` / `区分大小写` / `正则表达式` / `说明`。

**一条无法自动化的边界（已否证两条路）**：WebView2 的 UIA provider 不支持 `LiveSetting` 属性——直接 `GetCurrentPropertyValue` 抛「不支持的属性。」，用 `AutomationElementIdentifiers.LiveSettingProperty` 构造 `PropertyCondition` 同样抛「不支持的属性。」。所以「提示条会不会被念出来」这一支不能靠 UIA 验，只能真读屏（NVDA / 讲述人）人工确认；脚本里把这条固定写成 `liveSettingSupported: false`，不假装能验。

**工具化**：新增 `app/scripts/uia-readout.ps1`（`-Exe` / `-Out` / `-KeepOpen` / `-WaitMs`），启动 exe、点开设置、逐页签读所有开关，输出 JSON；**存在无名开关即退出码 2**，可用 `npm run test:uia` 一行跑。E2E 补 A-80 对应判据：设置窗之外的每个 `role="switch"` 都要有 `aria-label` 或非空的 `aria-labelledby`，并且样本不少于 3 个——防的是「DOM 有名字、真机仍为空」。

**复核**：三皮肤 E2E 各 **658 通过 / 0 失败**（1.7.9 基线 657，+1 条判据）；`npx tsc --noEmit` 无输出、`npm run build` 通过；`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。本版无视觉变化。

仍未覆盖：真机 NVDA / 讲述人实听（`LiveSetting` 读不到，只能人工）；规则卡内非开关控件（下拉、文本输入）的真机名字未逐条读；UIA 读数只在 MS-7B18 单机做过，未在 Windows 10 上复验；主界面读数是在「有 2 条规则」的现场取的，空态与多规则长列表未分别取样。

**发布（1.8.0）**：功能 `ff0521c`、文档 `7ddddf4`、升版 `315ad14`、说明 `e65abd2`，tag `v1.8.0` → `e65abd2`。**DP-33 照旧**：tag push run `51505259409` 九 job 全绿，`bundle-macos` 排队 15 分钟 `steps=0` 被取消（同 run 的 `cross-os(macos)` 反而 success），未 rerun，`gh workflow run ci.yml --ref v1.8.0` 换 run `51507780166` 后十 job 全 success。产物取自 `51507780166`（`release\1.8.0\raw` 16 文件；下载前必须清空 raw——首个 run 留下的 linux smoke 同名文件会让 `gh run download` 报 `file exists`）。Release **15 资产**、非预发布、已 latest；`SHA256SUMS` **14 行 1,296 B**，六 `.sig` 验签 6/6（keyid `a1d8edb60bbc50fd`），macOS 归档仍为 `Renomio.app.tar.gz`；`latest.json` **2,240 B** 已 `--clobber`，回读与本地逐字节一致、`version=1.8.0`、三档 size 与包一致（windows 3,443,945 / darwin 4,627,745 / linux 82,807,288）。产物：NSIS 3,443,945、MSI 4,333,568、dmg 4,627,745、app.tar.gz 4,180,838、app.zip 4,052,801、AppImage 82,807,288、deb 4,436,444。**NSIS 构建非确定性**：首个 run 出 3,446,637、全绿 run 出 3,443,945，文档只能用最终取用那一轮的数字。抽样下载 NSIS 3,443,945 B、SHA-256 `23f315cb…13405` 与 `SHA256SUMS` 一致。三皮肤 E2E 各 **658/0**。台账 **DT-1782**。

**发布（1.8.1）**：功能 `c8d6b78`、文档 `1c95f17`、升版 `960276e`、`Cargo.lock` `fac94aa`，tag `v1.8.1` → `fac94aa`。**macOS 池这次是同 run 重排队拿到的**：tag push run `51515497240` 与首轮 dispatch `51517333213` 的双 macOS job 都排队 15m02s `steps=0` 被取消，在同 run 上 `gh run rerun --failed` 第 1 次仍取消、第 2 次（第三次排队）`bundle-macos` 3m33s success + `cross-os(macos)` 30s success，十 job 全 success——修正 1.7.3「同 run `--failed` 无效」的结论：不是无效，是概率低。产物统一取自 **`51517333213`**（`release\1.8.1\raw` 16 文件）；重试那一轮连带重跑 windows / linux，字节与首轮完全一致，未出现两轮混用。Release **15 资产**、非预发布、已 latest；`SHA256SUMS` **14 行 1,296 B**，六 `.sig` 验签 6/6（keyid `a1d8edb60bbc50fd`），macOS 归档仍为 `Renomio.app.tar.gz`；`latest.json` **2,151 B** 已 `--clobber`，`Invoke-WebRequest` 回读 `version=1.8.1`、三档 size 与包一致（windows 3,447,200 / darwin 4,626,805 / linux 82,807,288），`HEAD` 抽样 NSIS 200 / 3,447,200 B。产物：NSIS 3,447,200、MSI 4,333,568、dmg 4,626,805、app.tar.gz 4,180,965、app.zip 4,053,001、AppImage 82,807,288、deb 4,436,246。三皮肤 E2E 各 **659/0**。台账 **DT-1804**。

### 2026-12-24 · A-81 多现场读数：六条空规则的开关念成同一个名字

§26 结尾自己记了三条未覆盖，本节吃掉其中两条：主界面读数只在「有 2 条规则」的现场取过、规则卡内非开关控件的真机名字没读。做法是把读数脚本从单现场改成多现场，并把判据从「有没有名字」推进到「名字能不能区分」。

读数升级（`app/scripts/uia-readout.ps1`）：三现场——空态、加 5 条规则后的长列表、展开最后一条规则的编辑区，另加设置窗六页签；读两类控件——开关（`TogglePattern`）与字段（`Edit` / `ComboBox` / `RadioButton` / `Slider` / `Spinner`）；判红三项——开关无名、字段无名、**同一现场两组以上开关同名**。

**一处必须先踩的坑**：临时数据目录 ≠ 干净现场。`--data-dir` / `RENOMIO_DATA_DIR` 只改应用数据目录（批次、历史），规则链与设置存在 WebView2 的 localStorage（`%LOCALAPPDATA%\app.renomio.desktop\EBWebView\...\leveldb`）。第一版脚本以为开了临时目录就是空态，实际把 10 条空规则写进了真实规则链（读数里出现「规则链 12」）。改法是同时把 `WEBVIEW2_USER_DATA_FOLDER` 指向临时目录——实测换掉它就是一个全新 localStorage，空态读到「规则链」不带计数、真实链仍是 2 条；并已把误加的 10 条按「第 N 项」位置逐条删回 2 条（`自动编号` + `替换`，与 1.8.0 读数一致）。

判据先行读数（**1.8.0 已发布 exe**）：三个现场各有一组同名开关——空态 6 个、长列表 11 个、编辑区 11 个，名字全是 `“” → “”`。根因：`RulesPanel.tsx` 卡片头早就有「类型 · 摘要 · 第几项」，但卡内启用开关的 `aria-label` 只写 `ruleSummary(rule)`；两条空规则（或两条同类型同参数的规则）摘要一样，读屏按「开关」跳转分不清是哪一条，等于没有名字。

- **A-81（P1）规则卡开关同名**：卡片头那套 label 抽成局部 `cardLabel`，卡片本身与卡内开关共用；开关名字变成 `替换 · “” → “” · 第 3 项 / 共 5 项`，顺序变化时随重排重算。

实现后同一脚本读数：空态 6 开关 / 3 字段，长列表与编辑区各 14 开关 / 5 字段，设置窗六页签 11 开关 / 22 字段，**全站 45 开关 + 35 字段、无名 0、同名 0**；五条新加规则的开关名依次带「第 1～5 项 / 共 5 项」。

**字段读数暂时没有缺口**：设置页 5 个下拉的 UIA 名字就是设置名（`语言` / `名称长度上限` / `空名处理` / `默认冲突策略` / `下载源`），不是选中项文本；`Edit` 的名字来自 placeholder。

**工具化**：新增 `-AddRules N`（默认 5）、`-UseRealProfile`（只读真实链，且强制 `AddRules=0` 免得再污染）、`-DataDir` / `-KeepDataDir` / `-KeepOpen`；借用的环境变量读完还原，临时目录跑完不可逆删除（失败重试 3 次后先杀进程再删）。E2E 补 A-81 判据：每张规则卡的开关名必须带「第几项」且全屏互不相同（样本 ≥2 张卡）。

**复核**：三皮肤 E2E 各 **659 通过 / 0 失败**（1.8.0 基线 658，+1 条判据）；`npx tsc --noEmit` 无输出、`npm run build` 通过；`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。本版无视觉变化。

仍未覆盖：真机 NVDA / 讲述人实听；其余 8 个 `<select>`（导出、元数据、规则编辑器内）与各对话框里的 `Edit` 未逐条读——它们不在主界面与设置窗的读数路径上，要读得先驱动对话框；UIA 读数仍只在 MS-7B18 单机做过，Windows 10 未复验。

**1.7.9 加入结果播报的完整性（A-78～A-79）**

§23 末尾自己记过「E2E 只有一个目录（mock 选择器每次返回同一路径并去重），多目录播报累积性没有样本」；本节先补这条基础设施，再问「一次加多个目录、其中一部分已存在时，最终留在屏上的那句说了几件事」。mock 的 `plugin:dialog|open` 目录分支过去固定返回同一个字符串、`scan_paths` 对解析不出的路径回落成全部文件，新增两个**默认不启用**的开关 `dirPicks`（目录选择一次返回哪些路径）/ `dirMap`（目录 → 子集），既有用例零改动。判据先行读数：hig 654 通过 / 3 失败，`{"text":"发现 1 组疑似重复（仅列出，未删除文件）","atomic":null,"live":"polite"}`。

- **A-78（P1）同一次加入的多种结果互相顶掉**：`addPaths` 依次 `showToast`「已存在 N 项」「已添加 M 个对象」，提示条只有一个槽位，后写替换先写；紧接着 `scanDuplicates()` 的「发现 K 组疑似重复」又把加入结果整条换掉。实测「1 项已存在 + 1 项新增」后屏上只剩 `已添加 1 个对象`，那 1 项为什么没进来全丢。改为 `addPaths` 内合成一句（新增 / 已存在 / 截断 / 告警按「；」拼接，严重级取最高），store 增 `appendToast()` 让附带结论接在当前提示条后面，`scanDuplicates` 改用它。
- **A-79（P2）播报区不是原子的**：`toast-host` 只有 `role="status"` + `aria-live="polite"`，`aria-atomic` 实测 `null`（默认 false），一句里两个数字会被拆成两次念。补 `aria-atomic="true"`。

实现落在 `store.ts`（`addPaths` 尾部、新增 `appendToast`、`scanDuplicates` 改用它）与 `Toast.tsx`（一个属性），文案新增 `toast.addedWithExisting` 五语种。视觉零变化。

**一处判据位置的返工**：A-78 最初插在设置页判据之后（流程中段），加进去的目录文件改变了后续断言对行数的假设，`时间预览 4 行` 立刻红；挪到全流程末尾后稳定。判据表达的是「屏上那句有没有丢信息」，与既有用例的行数假设无关，不该插在会改变数据的地方。

**复核**：`npx tsc --noEmit` 无输出、`npm run build` 通过；三皮肤 E2E 各 **657 通过 / 0 失败**（1.7.8 基线 654，+3 条判据）；`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。

仍未覆盖：真机 NVDA / 讲述人实听一次加多目录的播报节奏未做；跨目录同名文件的冲突播报未验；`appendToast` 只在提示条存续期（4.5s）内追加，附带结论若晚于此会另起一条（重复扫描目前远快于此，未触发）。

**发布（1.7.9）**：功能 `992e36e`、文档 `dd061e1`、升版 `a548b5d`、说明 `e671544`，tag `v1.7.9` → `e671544`。**这一版一次落位**：tag push run `51493020197` 十一个 job 全 success（`bundle-macos` 17 步正常跑完，`bundle-linux` 的依赖安装一步耗时约二十分钟、整轮仍稳定收工），main push run `51492995812` 已取消。产物取自 run `51493020197`（`release\1.7.9\raw` 16 文件）。Release **15 资产**（7 包 + 6 sig + `SHA256SUMS` + `latest.json`）、非预发布、已 latest；`SHA256SUMS` **14 行 1,296 B**，六 `.sig` 离线验签 6/6（keyid `a1d8edb60bbc50fd`）——**这一版 macOS 归档没改名**，CI 产物本就是 `Renomio.app.tar.gz`，签名天然绑定它，省掉了前几版的 `--app-version` 重签一步；`updates` 的 `latest.json` **2,211 B** 已 `--clobber`，回读与本地逐字节一致、`version=1.7.9`、三档 size 与包一致（windows 3,446,516 / darwin 4,630,586 / linux 82,807,288），v1.7.9 Release 内的同名资产也是 2,211 B 且同样逐字节一致。产物：NSIS 3,446,516、MSI **4,333,568**、dmg 4,630,586、app.tar.gz 4,181,880、app.zip 4,053,949、AppImage 82,807,288、deb 4,436,502。抽样 `gh release download` NSIS 3,446,516 B、SHA-256 `e64a846c…9653990e5` 与 `SHA256SUMS` 一致，抽样文件取完即删。三皮肤 E2E 各 **657/0**。

**1.7.8 设置页控件的可命名性（A-75～A-77）**

§9～§23 补的都是「读屏能不能听见变化」；本节补更靠前的一步——读到设置页某个开关或下拉时，它叫什么、是干什么的。设置页六页签的所有行都由 `Drawer.tsx` 的 `Row` 渲染，标题与说明是纯 `div`（无 id、与控件零关联），开关是空 `span role="switch"`，五个 `<select>` 同样无声。判据先行读数：`pages: appearance:1 names:7 vars:0 data:0 updates:1 system:1`、`switches:5`、`selects:5`、`unnamedSwitch:["?","?","switch-replace-invalid","switch-skip-system-hidden","switch-always-admin"]`、`unnamedSelect:5`、`noHintWired:8`、`polluted:0`，hig 651 通过 / 3 失败。

- **A-75（P1）开关念不出名字**：`role="switch"` 无任何可命名来源。改为 `Row` 用 `useId()` 生成 `${uid}-label`，控件 `aria-labelledby` 指向它。
- **A-76（P1）下拉的说明读不到**：`select` 的标题与说明都拿不到。改为 `Row` 另生成 `${uid}-hint`，有说明行时控件再挂 `aria-describedby`。
- **A-77（P2）命名只许落在控件上**：注入对象限定原生 `select`/`input`/`textarea` 与 `switch`/`slider`/`spinbutton`/`combobox` 角色；`radio`/`checkbox` 刻意排除（分段控件与盘面卡片的选项自带可见文本，注入会把三个选项念成同一标题），已带 `aria-label`/`aria-labelledby` 的跳过。判据同时反证 `option` / `.settings-label` / `.settings-hint` 自身不带 `aria-labelledby`。

实现两处都在 `Drawer.tsx`：`Row` 生成两个 id 并交给 `injectRowIds()`（`Children.map` 递归、对原生控件 `cloneElement` 注入）；自绘 `Switch` 不是原生元素、拿不到注入属性，改走 `RowA11yContext` 从所在行认领同一对 id。视觉零变化。

**一处返工（本族唯一）**：第一版只做原生元素注入，首跑仍是 652 通过 / 2 失败、五个开关全哑——`<Switch>` 是 React 组件，`isValidElement` 为真但 `type` 不是字符串，`isControl` 不成立、children 也是 undefined，属性注入整个绕过。补 context 后 `unnamedSwitch` / `noHintWired` 同时归零。

**两处判据自身的缺陷（已修）**：① A-77 的样本下限原写「开关+下拉 ≥20」，六页实测只有 10 个（变量页与数据页没有此类控件是正常结构），按 20 判会因样本量而非缺陷红，降到 8；② `1100 面板按钮获焦（非文本输入）时指针离开 → 浮层照旧自动收起` 原来固定 `sleep(750)` 后采样，而收起是「延时 + 退场动画」两段串联、时长跟皮肤走（`--peek-exit-*`），1.7.7 material 与 1.7.8 hig 各误红一次；改为 `waitFor` 等 3s 内 `data-open` 变 false，等不到才红——判据表达的是「会不会收起」，不是「多久收起」。

**复核**：`npx tsc --noEmit` 无输出、`npm run build` 通过；三皮肤 E2E 各 **654 通过 / 0 失败**（1.7.7 基线 651，+3 条判据）；`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。

仍未覆盖：设置页没有就地校验错误，未接 `aria-errormessage`；分段控件与盘面卡片的命名依赖可见文本，`role="radiogroup"` 之类的分组语义未验证；真机 NVDA / 讲述人实听六个页签的朗读顺序未做。

**发布（1.7.8）**：功能 `fb52b2a`、文档 `ff68fcd`、升版 `8549db6`、说明 `f2e22c8`，tag `v1.7.8` → `f2e22c8`。**这一版一次落位**：tag push run `51484171174` 的 `bundle-macos` 首查 `queued/steps=0`，约 5 分钟后再查已落位并跑到第 16 步，最终 success、其余九 job 全绿；main push run `51484162685` 已取消。产物取自 run `51484171174`（`release\1.7.8\raw` 16 文件）。Release **15 资产**（7 包 + 6 sig + `SHA256SUMS` + `latest.json`）、非预发布、已 latest；`SHA256SUMS` **14 行 1,324 B**，六 `.sig` 离线验签 6/6（keyid `a1d8edb60bbc50fd`），macOS 归档改名后按 `--app-version 1.7.8` 重签（444 B），`updates` 的 `latest.json` **2,217 B** 已 `--clobber`，回读 `version=1.7.8` 且三档 size 与本地一致（windows 3,447,160 / darwin 4,628,223 / linux 82,807,288）。产物：NSIS 3,447,160、MSI **4,333,568**、dmg 4,628,223、app.tar.gz 4,180,742、app.zip 4,052,975、AppImage 82,807,288、deb 4,437,058。抽样 `gh release download` NSIS 3,447,160 B、SHA-256 `a568dc68…ec71d86` 与 `SHA256SUMS` 一致。三皮肤 E2E 各 **654/0**。**两条新操作纪律**：`verify-sigs.mjs` / `make-latest.mjs` 按 cwd 读 `VERSION`，必须从仓库根跑（在 `release\<ver>\` 里跑会 `ENOENT` 找 `release\<ver>\VERSION`）；`gh release create` 用 `upload` 目录里除 `latest.json` 外的文件建，创建后要再 `gh release upload v<ver> …\latest.json` 补第 15 件，才会与 1.7.5～1.7.7 的资产口径一致。

**发布（1.7.7）**：功能 `ba1f129`、文档 `fb7c2cc`、升版 `54df916`，tag `v1.7.7` → `54df916`。**DP-33 又是「tag run 空转 + 一次 dispatch」**：tag push run `51470368195` 的 `bundle-macos` 15 分钟 `steps=0` 被平台取消（其余八 job 全绿），`gh workflow run ci.yml --ref v1.7.7` 换 run `51472986733` 后 `bundle-macos` 17 步 success、其余 job 全绿（`cross-os(macos)` 仍 queued，不产生产物）；main push run `51470338509` 已取消。产物取自 run `51472986733`（`release\1.7.7\raw` 16 文件 108,082,601 B）。Release **15 资产**（7 包 + 6 sig + `SHA256SUMS` + `latest.json`）、非预发布、已 latest；`SHA256SUMS` **14 行 1,324 B**，六 `.sig` 离线验签 6/6（keyid `a1d8edb60bbc50fd`），macOS 归档改名后按 `--app-version 1.7.7` 重签（444 B），`updates` 的 `latest.json` **2,259 B** 已 `--clobber`，回读 `version=1.7.7` 且三档 size 与本地一致（windows 3,443,244 / darwin 4,626,988 / linux 82,807,288）。产物：NSIS 3,443,244、MSI **4,333,568**、dmg 4,626,988、app.tar.gz 4,179,821、app.zip 4,051,769、AppImage 82,807,288、deb 4,437,654。抽样下载 NSIS 3,443,244 B、SHA-256 `b3210b35…1bdab` 与 `SHA256SUMS` 一致。三皮肤 E2E 各 **651/0**。发布说明产物表回填提交 `670792e`。**一条新坑**：`latest.json` 是滚动 release `updates` 的资产，回读地址为 `releases/download/updates/latest.json`；用 `raw.githubusercontent.com/.../updates/latest.json` 会 404（`updates` 是 tag 不是分支）。
