# Renomio 设计对齐状态

- 状态：**active（已通过渲染级门禁）**
- 方法：共享仓库 `design-system/PARITY.md`
- 最近验收：2026-11-29，三套皮肤 × 30 个元素 = 90 组，0 项未达标，几何容差 2px
- 产物版本：RC11

## 基准

| 项 | 值 |
| --- | --- |
| 设计目录 | `C:/Users/Tyler Zhang/Doubao/chats/2026-11-24/new-chat-10` |
| 设计文件 | `Renomio-重设计-Apple-HIG.html` / `-Fluent-2.html` / `-Material-3.html` |
| 设计视口 | 1758×966 |
| 应用视口 | 1500×862 |
| 应用产物 | `app/dist` |
| 配色 | graphite 中性配色 |

## 命令

```powershell
cd D:\Users\Tyler Zhang\Documents\Trae-CN\Renomio\app
npm run design:verify
```

脚本：`e2e/design-audit.mjs`。报告：`design/render-audit/audit.md`、`audit.json`。

## 关键测量值

| 元素 | HIG | Fluent | M3 |
| --- | --- | --- | --- |
| 标题栏 | 47 | 38 | 56 |
| 命令条 | 54 | 53 | 58 |
| 路径条 | 41 | 39 | 38 |
| 列表头 | 44 | 44 | 44 |
| 表头 | 31 | 31 | 34 |
| 数据行 | 42 | 39 | 47 |
| 规则栏 | 312×328 | 320×326 | 306×324 |
| 检查器 | 164 | 164 | 170 |
| 执行条 | 52 | 52 | 52 |

完整值见 `design-contract.json` 的 `render` 段和 `themes.*.light`。

## 结构约束

- 表头与数据行共用同一套六列网格；不允许各自维护列宽。
- 行卡视觉层用 `::before` 左右内缩 + 圆角，真实行保持整宽：HIG 8px/8px，Fluent 9px/4px，M3 9px/13px。
- 检查器正文内距 `2px 14px 12px`，头部 44；HIG/Fluent 总高 164，M3 170。
- 三套皮肤只允许合同列出的尺寸与底色差异，不靠额外 wrapper 或负 margin 补位。

## 允许的验收例外

| 例外 | 原因 |
| --- | --- |
| 行卡宽度容差 10px | 设计稿画布有滚动条占位，应用可视区宽度不同 |
| 规则卡高度不做固定比对 | 高度随规则条数变化，只比对规则栏外框 |
| 颜色按白底合成比较 | 设计稿使用半透明底色，直接比较 rgba 字符串会误判 |

未列入本表的偏离一律视为失败。体验微调造成的新偏离写入 `DEVIATIONS.md`。
