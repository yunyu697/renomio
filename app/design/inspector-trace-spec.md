# 检查器「归因」页签规范

版本 v1（2026-12-05）。令牌源：`app/design/inspector-trace.tokens.json`（三皮肤行几何与正文高度的唯一数值源）。本文只描述检查器第七段「归因」（`data-mode="trace"`）的结构、语义、数值、实现映射与验收；其余六段见 `docs/界面重构-HIG基线.md` §11–§12。

## 1. 用途与边界

- 一句话：把预览里的**一行目标名**拆回规则链的**每一步**，回答两个问题——「这条规则改了什么」「哪条没命中」。
- 只读呈现，不重算：面板渲染的就是 `applyRules` 真实执行产生的那条步骤序列，顺序即执行顺序。
- 一次只服务**一个目标**：多选时给「按行查看」的引导，不提供跨行聚合（聚合会让「哪条没命中」失去意义）。
- 不写盘、不参与写回校验，与预览的最终名（`PreviewRow.newName`）无二次求值关系。

## 2. 数据契约

```ts
type ApplyTraceStep = {
  ruleId: string;
  type: string;        // 规则类型，规则被删时用作兜底摘要
  beforeStem: string;  // 这条规则执行前的主干
  afterStem: string;
  beforeExt: string;   // 不带点
  afterExt: string;
  changed: boolean;    // 主体或扩展名任一变化
};
```

- 每行一条数组：`PreviewRow.trace?: ApplyTraceStep[]`。
- `undefined` = 本次预览未收集（超阈值或未开启）；`[]` = 收集了但链上没有可执行规则。两者在界面上是**不同分支**，不可合并。
- `changed` 由「循环头快照 vs 循环尾实值」比对得出，不由规则自己申报：规则内部 `break` 掉（编号命中排除词、目录遇扩展名规则）自然得到 `false`。

## 3. 结构

```
.inspector[data-mode="trace"]
├ .dw-tabs > button[data-testid="inspector-tab-trace"]    第七段
└ .dw-body
  ├ .meta-edit-hint.page-note.insp-trace-hint             说明条（单行省略 + title 全文）
  └ TraceBody[targets, row, rules, maxRows, maxRules]
    ├ [targets.length > 1]  .insp-trace-note  (inspector-trace-multi)
    ├ [row?.trace === undefined] .insp-trace-note (inspector-trace-off)
    ├ [trace.length === 0]  .insp-trace-note  (inspector-trace-empty)
    └ [正常] .insp-trace (inspector-trace)
      ├ .insp-trace-head
      │ ├ .insp-trace-names  原名（删除线）→ 新名（加粗）
      │ └ .insp-trace-count  「{rules} 条规则 · {hits} 条命中」
      └ ol.insp-trace-list
        └ li.insp-trace-step[data-changed="true|false"]
          ├ .insp-trace-no     序号
          ├ .insp-trace-rule   规则摘要（ruleSummary，超长省略）
          └ .insp-trace-delta  主体/扩展名 before→after，或「未命中」
```

- 四个分支**互斥**，任何时刻只有一个带 `data-testid` 的主节点存在（E2E 靠这条判「页面没同时渲染两种状态」）。
- 步骤行是三列网格：序号 / 规则摘要 / 变化，列宽随皮肤改（见 §5），摘要列有下限 `minmax(84–92px, 30–32%)`，保证长规则名不把变化列挤没。
- 变化列可换行：主体与扩展名各是一段 `.insp-trace-part[data-part="stem|ext"]`，都改变时两段并排、窄窗自动折行。

## 4. 语义

| 情形 | 是否产生步骤 | `changed` | 界面表现 |
| --- | --- | --- | --- |
| 规则未启用 / `ruleError` | 否（`continue`） | — | 不出现，计数里也不算 |
| 规则执行但目标未匹配 | 是 | `false` | 灰字 + 「未命中」 |
| 编号规则命中排除列表 | 是 | `false` | 同上（`break` 后名未变） |
| 扩展名规则作用在目录上 | 是 | `false` | 同上 |
| 主体或扩展名变化 | 是 | `true` | 命中样式 + before→after |
| 空串（如删空主干） | 是 | `true` | 显示 `∅` |

- 计数行的两个数都可从步骤数组验证：`rules === trace.length`，`hits === trace.filter(s => s.changed).length`，`hits + misses === steps`。
- 规则被删除后 `trace` 里仍留着步骤（`ruleId` 指向不存在的规则）：摘要退回显示 `type`，不丢弃步骤——否则历史预览会「少一步」。

## 5. 数值

| 项 | HIG | Fluent 2 | M3 | 依据 |
| --- | --- | --- | --- | --- |
| 行最小高 `rowMinHeight` | 24 | 32 | 36 | 各皮肤检查器既有行高（25 / 39 / 44）向下取一档 |
| 行圆角 `rowRadius` | 6 | 4 | 12 | HIG 小组件圆角 / Fluent 4px 网格 / M3 12dp 容器 |
| 行字号 `rowFontSize` | 10.5 | 12 | 13 | HIG 小字密排 / Fluent 命令条 12 / M3 body-medium |
| 行间距 `rowGap` | 1 | 2 | 3 | 与行高同比，避免密排皮肤粘成一整块 |
| 序号尺寸 `indexSize` | 16 圆 | 20 方角 4 | 22 胶囊 | HIG 圆形徽标 / Fluent 方角 / M3 胶囊 |
| 名称字号 `nameFontSize` | 11 | 12 | 13 | 原名与新名同一行，取正文档 |
| 计数字号 `countFontSize` | 9.5 | 11 | 12 | 计数是辅助信息，比正文低一档 |
| 正文上限 `bodyMaxHeight` | 216 | 272 | 304 | 6 × 行高 + 56（头部 + 说明条） |
| 全局比例 `bodyMaxHeightRatio` | 0.46 | 0.46 | 0.46 | 矮窗时上限 = 窗口高 × 46% |

命中态的表达方式**三皮肤各不相同**，不是同一骨架换色：

- HIG：`success-weak` 55% 混合底 + 绿色序号底，主色仍是中性。
- Fluent 2：`surface-2` 底 + 左侧 2px accent 内阴影条，序号底 `accent-weak`。
- M3：`accent-weak` 容器底 + 序号 `accent` 实心 + `on-accent` 文字。

## 6. 高度策略

- 归因正文**按内容自适应**：`flex: 0 0 auto; height: auto; max-height: min(<bodyMaxHeight>, 46vh)`。三条规则就只占三行，不为了填满而留白。
- 上限含义是「最多铺 6 行」，超过 6 行在页签内滚动；矮窗由 46% 比例压回，列表仍保住主体面积。
- 切到其它页签即回落各皮肤原高度（`data-mode` 一变选择器即失效），不做动画、不记住上次高度。

## 7. 实现映射

| 设计项 | 令牌 / 变量 | 实现位置 |
| --- | --- | --- |
| 步骤采集 | `ApplyContext.trace?` | `app/src/lib/rules.ts` 的 `applyRules`（循环头存 before、循环尾统一回调） |
| 类型定义 | `ApplyTraceStep` | `app/src/lib/types.ts`（`rules.ts` 再导出，避免循环 import） |
| 开关与透传 | `PreviewOptions.collectTrace` / `previewOptionsFrom` | `app/src/lib/preview.ts` |
| 收集阈值 | `TRACE_MAX_SELECTED` / `TRACE_MAX_RULES` | `app/src/hooks/usePreview.ts`（按已勾选文件数判断） |
| 四分支与列表 | 类名 `.insp-trace*` | `app/src/components/TraceBody.tsx` |
| 页签与说明条 | `TABS` 第七项 / `insp-trace-hint` | `app/src/components/Inspector.tsx` |
| 行几何（HIG） | 见 §5 | `app/src/styles/app.css` 的 `.insp-trace-step` 等 |
| 行几何（Fluent 2 / M3） | 见 §5 | `fluent-refresh.css` / `material-refresh.css` 的 `html[data-ui=...] .insp-trace*` |
| 自适应高度 | `bodyMaxHeight` / `bodyMaxHeightRatio` | 三份 CSS 的 `.inspector[data-mode='trace'] .dw-body` |
| 文案 | `inspector.tab.trace` 等 8 键 | `app/src/i18n/*.ts`（五语种） |

## 8. 验收

- 逻辑层：`npm run test:trace` 14 条 —— 命中链两步对应两规则、未命中仍保留步骤、编号排除 `changed=false`、禁用规则不占步骤、目录的扩展名规则记未命中、`collectTrace=false` 时 `trace === undefined`。
- 回归：`npm run test:preview` 54 条（finalize 浅拷贝后 trace 不丢）、`npm run test:i18n` 25/25、`npm run test:css` 0 孤儿。
- 界面层：E2E 读同一份令牌生成期望值，三皮肤各 **538 通过 / 0 失败**（1.5.2 基线 533，本轮 +5：页签接线、说明条非空、计数可加和、行几何、正文高度）。实测（3 条规则）：

| 皮肤 | 行高 | 圆角 | 字号 | 序号 | 名称字号 | 正文高 |
| --- | --- | --- | --- | --- | --- | --- |
| HIG | 24 | 6 | 10.5 | 16×16 | 11 | 139 |
| Fluent 2 | 32 | 4 | 12 | 20×20 | 12 | 169 |
| M3 | 36 | 12 | 13 | 22×22 | 13 | 186 |

截图：`app/e2e/screenshots/ui-{hig,fluent,material}/15e-inspector-trace.png`。

## 9. 收敛限制

- 阈值 2000 行 / 24 条规则是首版取值，宁可明确降级（`inspector.traceDisabled` 说明原因）也不让预览为了归因变慢；实测阈值内单行采集开销可忽略，超阈值只在整表关闭收集。
- 多选不聚合、不导出；用户要跨行统计时走「导出预览」（已有能力），不在页签里塞第二套表格。
