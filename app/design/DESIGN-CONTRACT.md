# Renomio 设计契约（HIG / Fluent 2 / Material 3）

设计稿在目标浏览器、目标视口下的渲染实测值是唯一来源。`design-contract.json` 的尺寸令牌与 `render` 段由 `npm run design:verify` 回写，应用样式和验收读同一份数据，禁止手写“47 / 54 / 41”之类期望值。

- 项目对齐状态：`design/PARITY.md`
- 共享方法：`D:\Users\Tyler Zhang\Documents\Trae-CN\design-system\PARITY.md`

- 设计稿：
  - `Renomio-重设计-Apple-HIG.html`
  - `Renomio-重设计-Fluent-2.html`
  - `Renomio-重设计-Material-3.html`
- 生成：`npm run design:contract`
- 实测采集：`npm run test:e2e`（无头 Edge，写入 `e2e/skins.json`）
- 对比：`npm run design:parity`（输出 `design/design-parity.md`）

## 1. 尺寸令牌

| 令牌 | HIG | Fluent 2 | Material 3 | 应用落点 |
| --- | --- | --- | --- | --- |
| `--titlebar-h` | 47 | 38 | 56 | `.titlebar` |
| `--command-h` | 54 | 53 | 58 | `.toolbar` |
| `--scope-h` | 41 | 39 | 38 | `.pathbar` |
| `--list-head-h` | 44 | 44 | 44 | `.list-head` |
| `--thead-h` | 31 | 31 | 34 | `.thead` |
| `--row-h` | 42 | 39 | 47 | `.trow` |
| `--inspector-h` | 164 | 164 | 170 | `.dw-head` + `.dw-body` |
| `--rules-w` | 312 | 320 | 306 | `.rules` |
| `--rail-w` | 0 | 0 | 0 | 已删除（无 `.nav`） |

检查器拆分（实测）：HIG `44 + 118 + 2`，Fluent `44 + 119 + 1`，M3 `44 + 126`；一致性门禁按外框总高比对。


## 1.1 渲染级验收（唯一基准）

`npm run design:verify` 会构建应用，并在同一浏览器、同一视口分别渲染 `dist` 与三份设计 HTML，读取每个元素的矩形、底色、圆角后逐项比对；几何容差 2px，规则卡高度随规则条数、行卡宽度按可视区（设计稿有滚动条）单独处理。

- 输出：`design/render-audit/audit.md`、`design/render-audit/audit.json`
- 令牌回写：`design-contract.json` 的 `themes.*.light` 尺寸令牌与 `render` 段由这次实测覆盖，应用 CSS 和验收读同一组数字
- 当前结果：**通过，0 项未达标**
- 旧 `npm run design:parity` 仅比对 E2E 少量 computed style，保留作快速回归，不再作为设计定稿验收依据

## 2. 结构规则

### Apple HIG
- 文件列表是白色圆角卡：`.main` 外圆角 14px，列表头透明，表体透明，白色由 `.main` 承载。
- 规则链是独立白卡：宽 312px、内容高度、`border: 1px`、`border-radius: 14px`；空态不拉满整栏。
- 检查器贴列表底部：头部 44 + 正文 118 + 边框，总高 164，圆角与外框沿用列表卡。
- 左轨不显示。

### Fluent 2
- 无左侧图标轨：记录类入口在命令条「添加文件夹」之后（快照 / 方案库 / 操作历史）。
- 文件列表白色，直角，列表头与表体同一平面。
- 规则链靠右，宽 320px、内容高度，仅左边框分隔，直角，无外卡阴影。
- 检查器直角，头部 44px，正文 119px，总高 164。

### Material 3
- 工作区 `#fef7ff`；文件列表外框透明，`padding: 14px 10px 14px 15px`（外层 workbench 不再叠加缩进）。
- 列表标题条白卡、上圆角 20px；表体白卡、下圆角 20px、轻阴影；两段拼成一张卡。\n- 行卡视觉层左右内缩 9px、圆角 13px；行网格保持整宽，表头与行逐列对齐。\n- 规则链宽 306px、内容高度、上边距 14px、圆角 22px；检查器上边距 10px、圆角 20px、总高 170（44 + 126）。
- 规则链白卡：`margin: 14px 14px 14px 0`、`border-radius: 22px`。
- 检查器白卡、上圆角 20px；无左轨，工作区单列。

## 3. 颜色与组件映射

| 设计令牌 | 用途 | 应用变量 / 选择器 |
| --- | --- | --- |
| `--window-bg` | 窗口底 | `--ds-color-bg` / `.win` |
| `--surface` | 卡面 | `--ds-color-surface` |
| `--surface-2` | 次级面 | `--ds-color-surface-2` |
| `--text` | 正文 | `--ds-color-text` |
| `--muted` | 次要文字 | `--ds-color-text-muted` |
| `--accent` | 强调色 | `--ds-color-accent` |
| `--line` | 分隔线 | `--ds-color-line` |
| `--rules-bg` | 规则链底 | `.rules` |
| `--inspector-bg` | 检查器底 | `.inspector-drawer` |

Material 3 的中性色是固定值，不随六套配色改变：`bg #fef7ff`、`surface #fff`、`surface-2 #f7f2fa`、`line #e7e0ec`。HIG / Fluent 的表面颜色允许被配色层染色，这是现有六套配色方案的行为；几何与结构不受配色影响。

## 4. 验收口径

1. `design:contract` 从设计 HTML 解析令牌，生成 JSON。
2. E2E 在同一视口（1440×900）切换三套皮肤，采集 computed style 到 `skins.json`。
3. `design:parity` 逐项比对并生成报告；任何一项不一致即退出码 1，不得交付。

当前纳入自动比对：标题栏、命令条、路径条、列表头、表头、数据行、规则链宽、左轨宽、检查器总高，以及 M3 的五处面板颜色与表体下圆角。
