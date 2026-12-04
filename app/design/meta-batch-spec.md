# 元数据批量写回规范

> 规范依据：`DESIGN-PARITY-STANDARD.md` §7.1 / §7.2 / §7.3 / §10（版本不写进本文件，按标准正文头部与 `python tools/parity/kits.py check` 的输出为准；本节于 2026-12-05 02:49 核对）。
> 本项目状态：**pending-baseline**——没有定稿设计 HTML；三套 kit 已下载并解包取节点（2026-12-05），但取证结果是「Fluent 有对应组件但现值不符，HIG 与 M3 的 kit 里没有该组件」，数值尚未按 kit 改写，故仍不得宣称已对齐任一规范，见 §0。
> 数值唯一源：`app/design/meta-batch.tokens.json`；E2E 从这里取期望值，用例里不写死数字。
> kit 登记方式见 §0：引用 `design-system/tools/parity/kits.json` 的 id，不在本项目写任何绝对路径或 kit 副本。

## 0. kit 溯源（§7.2 / §7.3 登记口径）

| 皮肤 | kit id（清单） | kit 名称 | 版本 / 发布日期 | 获取地址 | 取值组件 |
| --- | --- | --- | --- | --- | --- |
| HIG | `hig-macos` | Apple Design Resources — macOS UI Kit | macOS 27 · Sketch 2026.3.1 (196/234013) · Cloud share `57153a31` | developer.apple.com/design/resources | Text Fields/1 Mn（120×16，焦点环 r=4，值文本 10px）+ Caption1 文本样式 10/13 |
| Fluent 2 | `fluent2` | Fluent 2 Design Toolkit | Fluent 2 Web (Community) · 导出 2026-12-04T19:41Z | fluent2.microsoft.design | Badge/Size=Small, Appearance=Filled（49×16，r=4，10/14，左右内距 2） |
| M3 | `m3` | Material 3 Design Kit | Material 3 Design Kit (Community) · 导出 2026-12-04T19:39Z | m3.material.io | Assistive chip（85×32，r=8，label 14/20）；字阶 label/small 11/16 |

版本与节点号的完整指向（含 objectId 与实测字段）在 `meta-batch.tokens.json` 的 `source.kit.*.version / node`。

### 0.1 怎么取的（可复跑）

- `.sketch`（HIG）是 zip：解包后组件与文本样式直接是 JSON。文本字阶 67 条在 `document.json` 的 `layerTextStyles`，组件在 `pages/<id>.json`。取值脚本读 `layerTextStyles[].value.textStyle.encodedAttributes.MSAttributedStringFontAttribute.attributes.size` 与 `paragraphStyle.minimumLineHeight`。
- `.fig`（Fluent / M3）不是不透明的：它是 zip，内含 `canvas.fig`，格式为 `fig-kiwi` + 版本号 + kiwi schema（deflate）+ 数据段（**zstd**，magic `28 b5 2f fd`）。用 `fig-kiwi` 的 `FigmaArchiveParser` 切 chunk、`kiwi-schema` 编译 schema、Node 内置 `zstdDecompressSync` 解数据，即可拿到完整节点树（Fluent 42 930 个节点、M3 87 523 个节点）。
- 组件圆角与内边距常被设计变量接管：节点 `variableConsumptionMap` 里 `RECTANGLE_*_CORNER_RADIUS` / `STACK_PADDING_*` 指向 VARIABLE 的 guid，需要沿 alias 链解析到最终 FLOAT。Fluent Badge Small 的 4px 与 2px 就是这样解出来的。

### 0.2 三套实测 vs 现值

| 项 | HIG 现值 | HIG kit | Fluent 现值 | Fluent kit | M3 现值 | M3 kit |
| --- | --- | --- | --- | --- | --- | --- |
| 高 | 14 | 16（文本框，非标签组件） | 16 | **16**（Badge Small） | 18 | 32（chip） |
| 圆角 | 4 | 4（焦点环） | 2 | **4** | 999 | 8 |
| 字号 | 9.5 | 10（Caption1） | 11 | **10** | 11 | 14（chip label） |
| 行高 | 未存 | 13 | 未存 | **14** | 未存 | 20 |
| 水平内距 | 4 | 未取 | 6 | **2** | 8 | 未取 |

**结论**：三套里只有 Fluent 的 16px 高与 kit 完全一致，其余全部对不上。

### 0.3 为什么不能直接把 16 / 4 / 10 抄到 HIG 上

§7.2 强制项第 3 条：「kit 里没有该组件，属于**规范未覆盖**：按 §8 偏离流程记录，原因写「kit 未覆盖」，**不得从相邻组件类推一个值顶上**。」

- HIG 没有「带底色的文字标签」这种组件（Apple 用文本层级而不是容器表达次要状态），Text Fields 1 Mn 的 16/4/10 是从相邻控件量的，不能拿来给徽标顶值。
- M3 的 chip 只有 32dp 一档，没有 18px 级容器；label/small 11/16 是纯文本层级，也不能当作 chip 容器值。
- 因此 HIG 与 M3 只有两条路：(a) 按 §8 记偏离、保持自定义形态；(b) 把徽标改成 kit 里真实存在的形态（HIG 改纯文本 Caption1 10/13，M3 改 label/small 11/16 或 32dp chip）。**这一步需要产品决定，本轮不动实现。**

Fluent 有组件对应（Badge Small），现值 16/2/11/6 与 kit 的 16/4/10/2 不符，属于「数值取自自拟」，按 §7.2 属冒用，必须改成 kit 值或改名 `custom`。

本文件不写 kit 缓存绝对路径，也不存放 kit 副本（§7.3 判定：项目目录出现 kit 副本即「资源管理不合规」）。

## 1. 用途与边界

批量元数据写回答的是「一次改很多个文件的标签」这件事在**混合格式**下还讲不讲得通。

- 范围：`MetaEditorBody`（对话框与检查器共用）+ `app/src/lib/metaBatch.ts` 的规划函数。
- 后端不改：`meta_edit` 本来就是批量语义（`items: MetaEditRequestDto[]` → 逐文件结果），且对「该格式不认识的字段」**整文件拒绝**。本项只解决前端怎么发、怎么解释。
- 不做：字段值批量编辑（逐条改写内容）、跨文件继承/模板、写入前的文件级预演快照。

## 2. 数据契约

```ts
MetaBatchInput  = { snaps, selected, cleared, values, mixed, touched, coverPath, clearCover, coverSupported }
MetaBatchPlan   = { requests, untouched, pending, skippedByField, coverage }
MetaBatchSummary= { total, requested, ok, failed, untouched }
```

规则（`planMetaBatch`）：

1. 逐文件裁剪：`fields` 只包含该文件 `supportedFields` 里、且本次勾中的字段。这是**硬不变量**——后端遇到不适用字段会拒绝整个文件。
2. 不可写文件仍发一条空 `fields` 请求，让后端回明确原因（顶部 `meta-unsupported` 之外，逐条结果也保留）。
3. 空值三分法：
   - 点「清空」→ `cleared`，写空串；
   - 手动删光输入框 → `touched`，写空串（视为明确清空）；
   - 没动过且为空 → 不写（原文可能本来就是空）。
4. `pending`：`mixed` 字段被勾选、没填值、没点清空 → 不写，界面标「未填值」。
5. `untouched`：可写文件在裁剪后没有任何字段、也没有封面操作 → 不发请求、不生成 `.bak`。
6. `coverage` / `skippedByField` 只统计可写文件。

## 3. 结构

```
.meta-edit-hint[data-testid=meta-batch-hint]      多选时说明「逐文件判断」
.meta-edit-grid[data-testid=meta-fields]
  .meta-edit-row[data-support=full|partial|none]
    label.meta-edit-pick
      input[data-testid=meta-field-<id>-check]
      span                                   字段名
      span.meta-support[data-testid=meta-field-<id>-support][data-level=partial]   1/2
      span.meta-pending[data-testid=meta-field-<id>-pending]                        未填值
    input/textarea.meta-edit-input[data-testid=meta-field-<id>-input]
    button.mini[data-testid=meta-field-<id>-clear]
.meta-edit-actions
  span.meta-pending-note[data-testid=meta-pending-note]   勾了未填的字段数
.meta-results
  .meta-results-head  >  span + span.meta-result-sum[data-testid=meta-result-summary]
  .meta-result.ok|.bad                                    逐条
  details.meta-untouched[data-testid=meta-untouched]       未改动清单（收起）
```

## 4. 语义

| 场景 | 旧行为 | 现行为 |
| --- | --- | --- |
| jpg + mp3 多选 | `shared` 要求全支持，图片/音频专属字段整行禁用 | 只要有任一文件属于该字段的格式就展示，部分支持仍可勾，徽标 `1/2`，只发给支持的文件 |
| 两文件 title 不同，勾选 title 不填 | 预填空 → 提交把两边 title 全部清空 | 标「各不相同 · 2 种」+「未填值」，不写入 |
| 只勾了某格式不适用的字段 | 两种格式都发同一 payload，全部整文件失败 | 不适用的文件不进 `requests`，记「未改动」 |
| 5000 个文件多选 | `Promise.allSettled` 一次性打满 IPC | 8 路并发 + 每 4 个回报进度 |
| 结果区 | 逐条平铺，不知成功几个 | 顶部汇总「成功 · 失败 · 未改动（共 N）」，未改动收进 details |

## 5. 数值

见 `meta-batch.tokens.json`。三皮肤的表达手段不同：

- **HIG**：9.5px 浅灰小标签（surface-2 底、4px 圆角、14px 高），靠字号与留白区分；未填值只用 warn 文字，不加底。
- **Fluent 2**：Badge(subtle) 形态——11px、2px 方角、16px 高、surface-2 底；未填值 warn 文字 + 4px 内距。
- **M3**：小号 assist chip——11px、满圆角、18dp 高、accent-weak 容器 + accent 文字；未填值换成 warn-weak 容器。

检查器内嵌（compact）另有更小一档：HIG 12/9/3，Fluent 12/9/3，M3 14/10/4。

**这些数值不是 kit 实测值**，逐项对照见 §0.2。三套的状态不同：

| 皮肤 | kit 里有对应组件吗 | 现值是否等于 kit | 接下来能做什么 |
| --- | --- | --- | --- |
| HIG | 没有（无标签容器） | — | §8 记「kit 未覆盖」，或改纯文本 Caption1 |
| Fluent 2 | 有（Badge Small） | 否（16/2/11/6 vs 16/4/10/2） | 必须改 kit 值，否则属冒用规范名 |
| M3 | 只有 32dp chip | 否（18/999/11 vs 32/8/14） | §8 记「kit 未覆盖」，或改 32dp chip / label small 文本 |

字高与圆角之外，`inspectorSupport*` 那一档（12/9/3 与 14/10/4）同样没有 kit 出处，一并待定。

## 6. 高度与溢出

- 徽标不换行（`white-space: nowrap`），行内 `margin-left: auto` 贴右；字段名过长时先截字段名，不截徽标。
- 结果区汇总行 `flex-wrap`，窄窗自动换行；未改动清单默认收起，避免大列表把结果区拉长。

## 7. 实现映射

| 规范 | 实现 |
| --- | --- |
| 逐文件裁剪 / pending / untouched / 汇总 | `app/src/lib/metaBatch.ts` |
| 读取并发与进度 | `MetaEditDialog.tsx` 的 `readSnaps`（8 路，每 4 个回报） |
| 混合取值检测 | `mixedFields()`：只对「所有可写文件都支持」的字段判断 |
| 徽标结构 | `MetaEditDialog.tsx` 字段行（`.meta-support` / `.meta-pending`） |
| 三皮肤数值 | `hig-refresh.css` / `fluent-refresh.css` / `material-refresh.css` 末尾 meta-batch 段 |
| 共用结构 | `app.css` 的 `.meta-support/.meta-pending/.meta-result-sum/.meta-untouched`（无字号/行高/圆角） |
| 文案 | 五语种 `meta.supportCount / supportPartial / valueMixed / pendingBadge / pendingNote / batchHint / readProgress / resultSummary / untouchedTitle / untouchedNote` |
| 守卫 | `app/scripts/test-metabatch.mjs`（36 条）、`e2e/run.mjs` 批量用例 3 条 + 几何 1 条 |

## 8. 验收

- `npm run test:metabatch` 36/0；`test:i18n` 25/0；`test:css` 0 孤儿；`test:trace` 14/0；`test:preview` 54/0。
- 三皮肤 E2E 各跑一遍，批量用例断言：
  1. `model` 徽标 `data-level=partial`、文本 `1/2`、复选框可用、批量说明非空；
  2. `title` 占位含不同取值数、勾选后出现 `pending` 徽标、操作栏出现 pending-note；
  3. 只勾 `model` 写入：`meta_edit` 只收到 1 条（jpg），`fields` 仅 `model`；汇总 `1 succeeded · 0 failed · 1 unchanged (2 files)`；
  4. 徽标 `min-height / border-radius / font-size` 等于 tokens 的 `supportHeight / supportRadius / supportFontSize`。

2026-12-05 实测（`app/e2e/report-{hig,fluent,material}.md`）：

| 皮肤 | 实现值（高/圆角/字） | kit 实测（高/圆角/字） | 差异 | E2E |
| --- | --- | --- | --- | --- |
| HIG | 14 / 4 / 9.5 | 16 / 4 / 10（相邻控件，不可顶替） | 高 −2、字 −0.5 | 542 / 0 |
| Fluent 2 | 16 / 2 / 11 | 16 / 4 / 10 | 圆角 −2、字 +1 | 542 / 0 |
| M3 | 18 / 999（满圆，实测 ≥9 判满）/ 11 | 32 / 8 / 14 | 高 −14、圆角 +991、字 −3 | 542 / 0 |

三套的数值各不相同，来源仅 `meta-batch.tokens.json`；用例里所有期望值都从令牌文件读，不手写。E2E 542/0 只证明「实现 = 令牌」，不证明「令牌 = kit」，两者本轮已分别取证。

## 9. 收敛限制

- 三皮肤 kit 版本与节点号已登记（`source.kit.*`），但**数值还没按 kit 改**：Fluent 有明确 kit 值待落，HIG 与 M3 属「kit 未覆盖」需按 §8 偏离或换组件形态。状态因此仍是 `pending-baseline`。
- 三皮肤 E2E 542/0 证明的是「实现与令牌一致」，**不等于**「与规范对齐」——令牌自身的 kit 出处补齐前，不能说这三套已符合 HIG / Fluent / M3。
- 未做「写入前预演」：目前用 `untouched + coverage` 事后解释，不做逐文件写入预览。
- 结果区不做失败排序/分页；文件数极大时仍靠 `dialog-body` 滚动。
- `pending` 的解除只有两条路（填值 / 点清空），不支持「显式保留各文件原值」这个第三选项——如需，要加「保持原样」勾选。
