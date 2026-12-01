# Renomio 1.4.3 — 设置弹窗不再被浮层压住；启动不再带回上次输入

发布日：2026-12-01 ｜ 类型：正式版补丁 ｜ 上一版：1.4.2

## 这一版改了什么

两处都是「界面状态没让开」的问题：一处是弹窗与浮层的层级，一处是启动把上次会话的文本带回输入框。

### 设置弹窗打开时，右缘浮层整体让位

1.4.2 及更早，规则链未固定时贴在窗口右缘（浮层态）；此时打开设置，浮层还压在上面，盖住「配色方案」卡片和「语言」段。原因有两条：`.rules-peek` 的 `z-index` 是 68，比 `.modal-mask` 的 60 高；而且打开设置时没有任何代码去收浮层。

现在：

| 行为 | 实现 |
| --- | --- |
| 模态一开就收面板 | `RulesPeek` 新增 `selectModalOpen`（抽屉 / 预览 / 方案库 / 命令 / 快照 / 快捷键 / 方案弹窗 / 元数据 / 失败报告任一为真），为真时清计时器、撤销点亮、收面板 |
| 整层不可见且不接指针 | 根节点置 `data-suppressed='true'`，样式 `visibility: hidden; pointer-events: none` |
| 键盘也走不进去 | 热区 `tabIndex` 变 `-1`，`aria-hidden` 同步 |
| 兜底层级 | `.rules-peek` 的 `z-index` 68 → 58（低于遮罩 60），即使状态判断漏掉也不会探头 |

关掉设置后浮层自动恢复可用，仍保持收起态（要贴右缘或键盘聚焦才展开），这是它原本的交互。

### 启动不再回填上一次会话的输入

用户明确要求：启动时任何输入框都不带上次的内容。整条规则链要复用走「方案」，单条规则复用走「历史记录」。

`app/src/lib/startupRules.ts` 的 `blankStartupRuleInputs()` 在启动路径上按 `SESSION_TEXT_FIELDS` 把用户输入型文本字段清成**空串**（不是类型默认值——`' '`、`'前缀_'` 这类默认值本身也是内容），覆盖 12 类规则：

`add.text`、`replace.find/replace`、`delete.left/right/chars/trimChars`、`number.expression/exclude`、`move.left/right`、`case.separators/protect`、`ext.value`、`meta.separator`、`map.table`、`script.source`、`encrypt.passphrase`。

保留的是链本身：规则顺序、开关、非文本选项（大小写模式、插入位置、冲突策略等）原样带回；`normalizeRules` 不动文本，复位只发生在启动路径（单测第 7 节守着这条）。

注意一个副作用：**加密规则的口令也会在重启后清空**，需要重新输入。安全上这样更合理，但和「口令存进方案」的用法有张力，遇到时按方案重新载入即可。

## 验证

- `npx tsc --noEmit` 通过；`node scripts/test-rule-history.mjs` **35 通过 / 0 失败**；`vite build` 成功。
- 三套皮肤各跑一遍完整 E2E，全部通过：HIG **492 / 0**、Fluent 2 **492 / 0**、Material 3 **492 / 0**。
- 本轮新增/改写的断言：设置打开时浮层让位（`data-suppressed`、`visibility`、热区 `tabIndex`、弹窗在最上层）、关闭后恢复；重启后输入框为空串；列表选中行只改底色（冲突行左侧 2px 数据条除外，按皮肤 `--ds-color-danger` 实测比对）。

一条踩坑记录：最初把「浮层让位」断言写在设置用例里，那时规则链是常驻分栏（`panes > .rules`），根本没有 `.rules-peek` 节点，`present:false`；断言必须放在浮层专属用例段（1272×800、贴右缘展开时）。

## 产物

（待本版构建完成后回填：三平台包大小与 SHA-256、`SHA256SUMS`、`latest.json`、CI run 编号）

## 已知事项

- Windows 安装包仍未做 Authenticode 签名，SmartScreen 会提示；更新包 `.sig` 已用发布密钥签好。
- macOS 更新归档仍走「改名 + 重签」路径（`Renomio_1.4.3_aarch64.app.tar.gz`），兼容 1.4.2 之前客户端的清单校验。
