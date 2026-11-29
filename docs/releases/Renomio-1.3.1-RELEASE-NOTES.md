# Renomio 1.3.1

发布日期：2026-11-29

这是 `1.3.0` 的补丁版，只修界面入口与分栏交互，不改文件处理、规则语义与数据结构。安装后原有设置、规则链、快照与撤销历史均保留。

## 本版变更

### 布局入口移到列表头，三套皮肤都可见

`1.3.0` 把布局按钮放在路径条右侧，但 HIG / Fluent 2 / Material 3 三套皮肤 CSS 都写了 `.pathbar .layout-switch { display: none; }`，入口被整条隐藏；用户在实际界面里找不到按钮。

1.3.1 把 `LayoutSwitch` 从 `PathBar` 移到列表头右侧动作区（`.list-actions` 第一位），三套皮肤共用同一位置：

- 按钮显示 grid 图标 + “布局” + chevron，`title` / `aria-label` 带当前视图名；
- 菜单仍是 5 个预设加「重置当前视图尺寸」；
- 设置里不再有重复的布局分区。

### 分栏宽度拖动成为默认能力

原分隔条实际宽度只有 `1px`，命中区仅靠伪元素向两侧扩，鼠标很难抓住；视觉上也没有握把，用户反馈“调整宽度没实现”。

现在：

- 分隔条本体为 `7px` 透明命中区，`::before` 画中间 `1px` 线，hover / 拖动时变为 `2px` 强调色；
- 水平分栏与上下分栏都按同一命中尺寸处理；
- `startResize` 增加 pointer capture 与 `pointercancel` 清理，松手把当前视图尺寸写入设置；
- 窄窗不再移除分隔条，任何宽度都可拖动调宽；
- 双击分隔条恢复当前视图默认尺寸。

### 规则链收起行为三套规范统一

此前 HIG 有一条专属逻辑：窄窗且 `files-left` 时自动收起规则链，展开时变成贴右缘的绝对定位浮层并带遮罩；Fluent 2 与 Material 3 没有相同行为。另外 `RulesPanel` 在 `≥1280` 时强制展开，宽窗下「收起」实际不生效。

1.3.1 统一为同一套行为：

- 任何宽度都不再按窗口宽度自动收起规则链；
- 收起后规则链从布局里移除，列表头右侧出现「规则链 N」按钮；
- 点击按钮原地展开，不再是浮层、不再有遮罩；
- 分隔条始终保留，收起与展开都不影响拖动调宽。

## 产物

本版三平台产物由 tag CI `46247408879` 构建，10/10 通过，带 updater `.sig`；完整 SHA-256 见同 Release 的 `SHA256SUMS`。

| 平台 | 文件 | 大小 (B) | SHA-256 |
| --- | --- | ---: | --- |
| Windows | `Renomio_1.3.1_x64-setup.exe` | 3,389,776 | `2E6C7552B1D55F45DA1F03C6A4DEBC0BE763FE791E3A23C4892241487250E394` |
| Windows | `Renomio_1.3.1_x64_en-US.msi` | 4,272,128 | `8B8C004FAB5AC539CC5E95732567C6D75363A490E395DBCF64D7DFBCCAB62D04` |
| macOS | `Renomio_1.3.1_aarch64.dmg` | 4,555,157 | `F040B4DAB96207E1E567694FB307B790F53E099D7A1022C8C77FE156C221BB19` |
| macOS | `Renomio_1.3.1_arm64.app.zip` | 3,982,637 | `DEE9A09F2A71046A5092AFAB86D75CC9BEDF0263BEB5E9EEDE34A44417EA20B2` |
| macOS | `Renomio.app.tar.gz` | 4,111,212 | `F080F747E992BC1DCF22A1061AE8E753DE733CA6829631A96234111BD57F5BDA` |
| Linux | `Renomio_1.3.1_amd64.AppImage` | 87,837,176 | `316F2E560132718F7E5D1B87BB401C11C6F6732DEFC19D9020F6E06564C8B9FC` |
| Linux | `Renomio_1.3.1_amd64.deb` | 4,366,572 | `A4F5CCAB0F599D55BD2F09B65B4B761FBE4286DE401D8BE7935FD10D15BEFD23` |

6 个 updater 包全部通过离线验签：`file_sig PASS` + `global_sig PASS`，keyid `a1d8edb60bbc50fd`。

## 验证

- 全量 E2E：445 通过 / 0 失败
- Rust core：449 通过 / 0 失败
- 版本自测：23/23
- 设计令牌：69 项一致
- 离线打包断言：14/14（Windows 产物断言由 CI 的 `bundle-checks` 执行）
- 布局：列表头按钮真实可见、菜单 5 个预设、无高级开关、分隔条命中区 7px、拖动生效、重启保留、重置当前视图
- 规则链：1272px 常驻、手动收起后列表头按钮出现、点击原地展开、无遮罩、分隔条恢复
- TypeScript 与 Vite 构建：通过
- 孤儿样式：0
- 版本校验：`VERSION=1.3.1`，清单 5 处一致

## 安装说明

- Windows 提供 NSIS 与 MSI 两种安装包；NSIS 可选安装范围，MSI 为机器级安装。
- 安装包未做 Authenticode 代码签名，首次运行 Windows SmartScreen 会提示未知发布者。
- macOS 为 ad-hoc 签名、未公证，Gatekeeper 首次打开需手动放行。
- updater 签名已生成，应用内自动更新可用。
- 安装与更新均不会删除 `%APPDATA%\app.renomio.desktop` 下的用户数据。
