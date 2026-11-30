# Renomio 1.3.7

发布日期：2026-11-30

这是 `1.3.6` 的补丁版：规则链改成「贴右缘自动浮出」的动态展开，顺带修掉三处影响可见性的布局缺陷与两处会把错误结果写进文件名的问题。安装后原有设置、规则链、方案与撤销历史均保留。

## 本版变更

### 规则链：鼠标贴右侧边缘就自动展开

以前收起规则链后必须先去点列表头的「规则链 N」按钮才能展开。本版新增右侧边缘热区：

- 鼠标进入窗口最右侧 8px 并停留约 0.12s，规则链以浮层从右侧滑出，不需要点击；
- 浮层不遮罩列表、不挤压表格宽度、不写入任何设置，等价于临时预览；
- 指针移开面板约 0.32s 后自动收回；拖拽（滚动条、分隔条、行拖动）期间不触发，避免抢焦点；
- 按 `Esc` 也能立即收起浮层；列表头按钮与键盘路径保持可用。

### M3 皮肤 + 紧凑视图：规则链重新有入口

紧凑视图下规则链是底部面板，展开状态由 `layout.compactOpen` 决定，但列表头按钮的显隐仍按旧的「未收起」判定，于是按钮被当成「已展开」。叠加 M3 皮肤里「展开态隐藏列表头按钮」的规则后，紧凑视图 + M3 下规则链既没有面板也没有按钮，彻底无法进入。

本版按视图选择判定来源：

- 普通视图看 `ruleUi.collapsed`；
- 紧凑视图看 `layout.compactOpen`；
- 窄窗看覆盖层状态。

### 窄窗 + 紧凑视图不再绕过覆盖层

窄窗约定是「规则链只能临时覆盖展开」，但紧凑视图此前仍会渲染底部面板与紧凑条，等于在窄窗里把列表压掉一块。本版窄窗下不再渲染紧凑条与底部面板，入口统一走列表头按钮的覆盖层。

### 大小写例外词在长度变化时不再整体失效

`ß → SS`、`ﬁ → FI` 这类映射会改变字符长度。旧实现一旦发现变换前后长度不同就整体放弃还原，用户明明把某个词填进例外词表，结果还是被改写。

本版改为先把命中的原片段替换成占位符再做大写/小写/标题式变换，最后按占位符还原原文，长度变化不再影响例外词。

### 正则替换的 `$n` 引用超出分组数会直接报错

开启正则后，替换串里的 `$2` 在只有 1 个捕获组时不会被 JS 展开，而是原样写进文件名。此前只校验 `\n` 形式的引用，`$n` 漏网。

本版把 `$n` 与 `\n` 一起校验，引用超过分组数就标红该规则并提示分组数；`$$` 转义与 `$&` 不受影响。

### 手填命名不再显示与最终名字无关的告警

列表里手动改过名字的行，最终写盘用的是手填值。此前仍会显示「已替换非法字符」「已按长度截断」「已使用备用名」等来自规则产物的告警，与实际结果不符。本版在存在手填名时不再输出这几条原因。

### 死代码与死样式清理

- 删除恒为 `false` 的 `data-compact` 属性与配套的 `.table[data-compact="1"]` 死规则；
- 删除大小写求值里永远走不到的 `title` 分支（标题式大小写由独立实现负责）。

## 产物

本版三平台产物由 tag CI `46363396218`（十 job 全绿）构建，带 updater `.sig`；完整 SHA-256 见同 Release 的 `SHA256SUMS`。

| 平台 | 文件 | 大小 (B) | SHA-256 |
| --- | --- | ---: | --- |
| Windows | `Renomio_1.3.7_x64-setup.exe` | 3,398,632 | `CC5954B203EA1BCEDB6EC1C386C4DF155E68013A0F5749139092E90FBF14997E` |
| Windows | `Renomio_1.3.7_x64_en-US.msi` | 4,280,320 | `E18A2E789613197B28518517C2B5259A40850C07038CA05779BF8F444EB511FA` |
| macOS | `Renomio_1.3.7_aarch64.dmg` | 4,567,504 | `2A7D9972E7DDB45D091AE73AD2681E93B80DD1A56A995C26EFB4C485EEBCDFAF` |
| macOS | `Renomio_1.3.7_arm64.app.zip` | 3,994,558 | `32006375177444F165158FD0395A2B3C6DE184AC0A46FDEA1AB95D1CE8DF4E2` |
| macOS | `Renomio.app.tar.gz` | 4,121,628 | `9BC761EF6D39ABA64B4B12DCCE7D15502D59A3F20FC60454AAC8BB20A1A180DD` |
| Linux | `Renomio_1.3.7_amd64.AppImage` | 87,849,464 | `448289775B10FA9711699A36593CD21116BDDE712964EB0BF4DD65E646CA3EFF` |
| Linux | `Renomio_1.3.7_amd64.deb` | 4,380,862 | `DE1CFA0D3692B7DD7A0887293D724FA0B1A990E876A2366C384588561C336AC0` |

应用内更新走滚动清单 `latest.json`（Release tag `updates`），其 `version` 已为 `1.3.7`，三平台 `url`/`size`/`signature` 与本表一一对应。本机签名构建与 CI 构建字节不同（时间戳与压缩差异），对外分发的唯一基准是上表 CI 产物。

## 验证

- 三皮肤 E2E：488 通过 / 0 失败，含 1272 窄窗贴右缘自动浮出与移开自动收回、1440 折叠态浮层不占布局宽度、紧凑视图 + M3 入口可见、1100 窄窗 + 紧凑视图走覆盖层
- 预览与冲突：`test:preview` 36/36
- 规则与契约：`test:case` 19/19（新增 ß/ﬁ 长度变化回归）、`test:regex` 31/31（新增 `$n` 越界回归）
- 其余脚本：`test:i18n`、`tokens:check`、`test:contrast`、`design:parity`、`test:css`、`test:columns`、`test:drop`、`test:history`、`test:regex:real`、`test:del`、`test:move`、`test:ext`、`test:map`、`test:filter`、`test:encoding`、`test:script`、`test:codepage`、`test:encrypt`、`test:meta`、`test:iptc`、`test:repair`、`test:attrbackup`、`test:integration`、`test:update`、`test:ini`、`test:platform`、`test:datadir` 全部通过
- Rust core：`test:core` 全部通过
- 版本校验：`VERSION=1.3.7`，清单 5 处一致

## 安装说明

- Windows 提供 NSIS 与 MSI 两种安装包；NSIS 可选安装范围，MSI 为机器级安装。
- 安装包未做 Authenticode 代码签名，首次运行 Windows SmartScreen 会提示未知发布者。
- macOS 为 ad-hoc 签名、未公证，Gatekeeper 首次打开需手动放行。
- updater 签名已生成，应用内自动更新可用。
- 安装与更新均不会删除 `%APPDATA%\app.renomio.desktop` 下的用户数据。
