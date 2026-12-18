# 界面自查台账（audit-ledger）

口径：每轮复核全部未关闭项，不「只报新增」。状态四值：`open`（待修）/ `deferred`（明确延后，须写理由 + 复查触发）/ `fixed`（已修待验）/ `wontfix`（明确不做，须写理由）。
分级：P0 功能入口丢失或数据错 · P1 入口/展示与声明不符 · P2 一致性/可达性/观感 · P3 极端视口或微差。

首次登记：2026-12-18，Renomio 1.5.10（commit `0f8720c`），见 `docs/界面自查-2026-12-18.md`。

| ID | 级别 | 问题一句话 | 状态 | 首见 | 最近核对 | 延后理由 | 复查触发 |
|---|---|---|---|---|---|---|---|
| A-01 | P1 | 导出四格式与「恢复加入顺序」三皮肤下无入口（CSS `display:none`，「更多」菜单从未实现这两项） | fixed | 2026-12-18 | 2026-12-18 | — | 下次动工具栏/工具栏菜单时 |
| A-02 | P1 | 首次启动引导与底栏三处指引指向不存在的规则链面板（默认 `pinned:false`） | fixed | 2026-12-18 | 2026-12-18 | 1.6.0 | 下次动规则链默认态或引导文案时 |
| A-03 | P1 | E2E「导出菜单 4 格式」为假绿：对 `display:none` 元素直接 `el.click()` | fixed | 2026-12-18 | 2026-12-18 | — | 下次改 E2E 判据时 |
| A-04 | P2 | 底栏冲突数并列两处（next-step 与红 chip） | open | 2026-12-18 | 2026-12-18 | — | 下次动 ActionBar 时 |
| A-05 | P2 | ≤1180px 以 `display:none` 删除列表头统计，无替代位 | open | 2026-12-18 | 2026-12-18 | — | 下次动列表头或断点时 |
| A-06 | P2 | 规则卡 312px 内错误尾字/占位符/摘要三处截断 | open | 2026-12-18 | 2026-12-18 | — | 下次动规则卡布局时 |
| A-07 | P2 | 底栏 next-step 长文案被裁（en-US 明显） | open | 2026-12-18 | 2026-12-18 | — | 下次动底栏文案时 |
| A-08 | P2 | Toast 压在已打开的弹层内容上 | open | 2026-12-18 | 2026-12-18 | — | 下次动 toast/遮罩层级时 |
| A-09 | P2 | EXIF 保护项说明使用成功色条（语义色误用） | open | 2026-12-18 | 2026-12-18 | — | 下次动检查器 EXIF 页时 |
| A-10 | P2 | 工具栏「规则链」无可见固定态（只有 `aria-pressed`） | fixed | 2026-12-18 | 2026-12-18 | 1.6.0 | 下次动工具栏按钮态时 |
| A-11 | P2 | 21 处内联 margin（Drawer 8 / OpsBodies 5 / RuleEditor 8） | open | 2026-12-18 | 2026-12-18 | — | 下次动卡内间距令牌时 |
| A-12 | P2 | 操作记录窗裸露 `-batch-1`，「已撤销」三处表达 | open | 2026-12-18 | 2026-12-18 | — | 下次动历史窗行模板时 |
| A-13 | P3 | 检查器页签选中底对比 1.06:1 | open | 2026-12-18 | 2026-12-18 | — | 下次动分段控件令牌时 |
| A-14 | P3 | 首屏 edge-hint 与底栏提示重复讲规则链 | open | 2026-12-18 | 2026-12-18 | — | 下次动 edge-hint 时 |
| A-15 | P3 | 「筛选」触发件权重低于保留/排除 chip | open | 2026-12-18 | 2026-12-18 | — | 下次动路径条时 |
| A-16 | P3 | 空态第 3 步用「上膛/落盘」黑话 | open | 2026-12-18 | 2026-12-18 | — | 下次动 i18n 文案时 |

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

