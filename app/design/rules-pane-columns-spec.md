# 规则链两列布局规范

版本 v1（2026-12-01）。令牌源：`app/design/rules-cols.tokens.json`。本文只描述侧栏常驻态（`files-left` / `rules-left`）下的规则卡片排布，其余面板几何见 `panel-peek-spec.md`。

## 1. 触发条件

- 只按**面板自身净宽**判定，不看窗口宽度：窗口宽但规则栏被拖窄时仍是单列，反之亦然。
- 阈值 `twoColumnMinWidth = 560`（HIG / Fluent 2 / M3 同值）。低于阈值回落单列，卡片保持原有纵向流。
- 上下分栏（`files-top` / `rules-top`）与紧凑视图（`compact`）本来就是「横向平铺 + 自动换行」，卡片最小 240，不参与两列判定，也不会出现双列双滚动。
- 右缘浮层（未固定态，面板最大 320）永远单列。

## 2. 结构

```
aside.rules[data-cols="1|2"]
└ .rules-body
  ├ .conflict-panel     整宽，不进列
  ├ .hash-progress      整宽，不进列
  └ .rule-list[data-cols="1|2"]
    ├ [单列] .rule-card × n
    └ [两列] .rule-col × 2
        └ .rule-card × ceil(n/2) / floor(n/2)
```

- 两列是**两个独立的纵向流**，不是 CSS multicol：展开的 `.rule-detail` 只在自己那一列里长高，另一列卡片顶边不动；也不会出现「一张卡片被列高切成两半」。
- 冲突汇总、哈希进度、空态都在 `.rule-list` 之外或跨越整宽，始终是整宽块。

## 3. 顺序与编号

- 链的顺序只有一个：数组下标。切列只是把前 `ceil(n/2)` 条放进左列。
- 阅读顺序 = 先自上而下，再自左向右。序号 `.rule-num` 取全局下标 `index + 1`，跨列连续，不在右列重新从 1 开始。
- 键盘：`↑ / ↓` 仍按全局下标 ±1 移动焦点，因此左列末条按 `↓` 落到右列首条；`Alt + ↑ / ↓` 与拖拽排序同样按全局下标落位，与视觉列无关。

## 4. 数值

| 项 | HIG | Fluent 2 | M3 | 说明 |
| --- | --- | --- | --- | --- |
| 阈值 | 560 | 560 | 560 | 同一个断点，避免三皮肤在窗口缩放时跳变时机不同 |
| 栏间距 | 12 | 8 | 16 | 各规范自己的间距栅格 |
| 卡片间距 | 6 | 6 | 6 | 沿用既有 `--ds-space-3` |
| 列表内衬 | 12 | 12 | 12 | 沿用既有 `--ds-space-5` |
| 最小可排栏宽 | 240 | 240 | 240 | 低于此值即使过阈值也保持单列（当前不会触发） |

560 时单列净宽：HIG 257 / Fluent 259 / M3 255，均高于 240。

## 5. 实现映射

| 设计项 | 令牌 / 变量 | 实现位置 |
| --- | --- | --- |
| 阈值 | `--rules-cols-min: 560px` | `app/src/styles/app.css` 的 `.rules` |
| 栏间距 | `--rules-cols-gap: 12 / 8 / 16px` | `app.css`（HIG 基线）+ `hig-refresh.css` / `fluent-refresh.css` / `material-refresh.css` |
| 列数判定 | 组件读 `--rules-cols-min`，`ResizeObserver` 观察面板宽度 | `RulesPanel.tsx` 的 `useLayoutEffect` |
| 列结构 | `data-cols="2"` + `.rule-col` | `RulesPanel.tsx` 的 `columnLists` / `renderCard` |
| 两列排布 | `.rule-list[data-cols="2"] { flex-direction: row }` + `.rule-col { flex: 1 1 0 }` | `app.css` |

组件里不写像素：只把计算出的阈值与实测宽度比较，再把结果写成 `data-cols`，样式由 CSS 令牌决定。

## 6. 验收

`app/e2e/run.mjs` 直接读 `rules-cols.tokens.json`，在 1440×900 / 同一视口下对三皮肤逐条断言：单列 ↔ 两列的切换点、两列卡片分配数量、序号连续性、栏间距实测值、展开不串列、`↓` 跨列顺序。判定值全部来自实测 `getBoundingClientRect`，不接受手写期望值。

## 7. 变更记录

- v1（2026-12-01）：首版。阈值 560、两列独立纵向流、展开不串列；三皮肤栏间距 12 / 8 / 16。
