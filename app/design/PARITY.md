# Renomio 设计对齐状态

- 状态：**active（已通过渲染级门禁）**——指与三份定稿 HTML 的 1:1 渲染对齐；官方 kit 取值溯源见 `kit-registry.md`
- 方法：共享仓库 `design-system/PARITY.md`
- 最近验收：2026-12-05 复跑 `npm run design:verify`，三套皮肤 × 30 个元素 = **90 组 0 项未达标**；同轮 `npm run design:parity` **45/0**（含新增的 12 条弹窗角色令牌）；三皮肤 E2E 各 **548/0**
- 复跑修复：用例测量前把规则栏显式固定成常驻分栏（定稿 HTML 里就是常驻，产品默认是右缘浮层），并把「设计稿实测回写合同」改到全绿之后——原实现失败也会回写，等于用当前偏差洗掉基线
- `design-parity.md` 与 `render-audit/audit.md` 各管一段：前者比「合同 vs 应用」（含颜色、阴影、弹窗令牌），后者比「设计稿渲染 vs 应用」（几何）。几何冲突以 `render-audit` 为准
- 产物版本：RC11

## 基准

| 项 | 值 |
| --- | --- |
| 设计目录 | 2026-11-24 会话目录下的 `new-chat-10`（本机绝对路径不入文档，按日期与目录名定位） |
| 设计文件 | `Renomio-重设计-Apple-HIG.html` / `-Fluent-2.html` / `-Material-3.html` |
| 设计视口 | 1758×966 |
| 应用视口 | 1500×862 |
| 应用产物 | `app/dist` |
| 配色 | graphite 中性配色 |

## kit 溯源（§7.2 / §7.3）

| 皮肤 | kit id（`design-system/tools/parity/kits.json`） | kit 名称 | 版本 | 节点 |
| --- | --- | --- | --- | --- |
| HIG | `hig-macos` / `hig-macos-figma` | Apple Design Resources — macOS UI Kit（Sketch 母版 + Figma Community） | `macOS 27 (Sketch 2026.3.1)` / `macOS 27 (Figma Community, 2026-12)` | 弹窗：`SYMBOL Alert/3 Options`、`SYMBOL Sheet/True`（见 `kit-registry.md`） |
| Fluent 2 | `fluent2` | Fluent 2 Design Toolkit | `Fluent 2 Web (Community)` | 弹窗：`FRAME Dialog → SYMBOL`（Size=600px, Layout=Text） |
| M3 | `m3` | Material 3 Design Kit | `Material 3 Design Kit (Community)` | 弹窗：`FRAME Basic dialog → SYMBOL Icon=False`、`ROUNDED_RECTANGLE Elevation 3` |

`python tools/parity/kits.py verify`（以命令输出为准，2026-12-05 复跑）：**本机就绪 7/7，0 项不一致**。

结论：上表 90/90 证明的是「实现与定稿 HTML 一致」，弹窗四项另有 kit 节点出处（`kit-registry.md` 的 §7.2 四项：kit 名 / 版本 / 获取地址 / 取值节点），因此本项目的弹窗数值可以记 `active`；其余历史数值仍按「与 HTML 一致」表述，不冒充 kit 来源。

## 令牌归属：谁写合同的哪些键

合同由两个生成器共同维护，**同一批键只能有一个主人**，否则每次重生成都会互相覆盖：

| 键 | 主人 | 方式 |
| --- | --- | --- |
| 颜色、字号、圆角、阴影、`--dialog-*` 等样式令牌 | `npm run design:contract` | 静态解析设计 HTML 的 `--x: y;` 声明 |
| 几何：`--titlebar-h` `--command-h` `--scope-h` `--list-head-h` `--thead-h` `--row-h` `--inspector-h` `--rules-w` `--row-r` `--card-r` `--inspector-r` | `npm run design:render` | 把设计 HTML 在同一浏览器、同一视口真渲染后量矩形 |

`design:contract` 仍会解析几何令牌的声明值，但只用来**对照**：与渲染值不同时打印「保留渲染值 X（稿里声明 Y）」并不覆盖。已知差异 13 处，全部是声明 ≠ 渲染的正常情形——M3 的 `.titlebar` 写死 56px、`--titlebar-h: 43px` 在该皮肤无人消费；inspector 被 flex 压矮（220/210/226 → 164/164/170）；rules 宽度被容器边距吃掉 8–14px；HIG/Fluent 的 `--card-r` `--inspector-r` 声明了 12/14 与 7 但元素实际是 0。

**别再犯**：不要为了「让重生成不报差异」去把稿里的声明值改成渲染值——声明的 220 是设计意图（视口更矮时才压到 164），改死会让另一个视口更错。

```powershell
cd <本仓库>/app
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
