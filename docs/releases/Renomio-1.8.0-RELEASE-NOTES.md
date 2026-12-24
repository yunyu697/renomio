# Renomio 1.8.0

1.7.x 十五版一直在补「属性」，判据读的都是 HTML。这一版换了一把尺子：**直接问 Windows 的无障碍接口（UIA）——读屏到底会念出什么**。尺子一换，立刻量出 1.7.8 只修了一半。

1.7.8 修了设置页：六页签的开关都有了名字。可主界面上还有 **5 个开关在真机上名字是空的**——PathBar 的「遍历 / 目录 / 隐藏」、规则编辑器里的开关，UIA 读数全部 `name=''`。读屏到这些地方只会念「切换按钮，开」，用户不知道开的是哪一个。规则卡的启用开关名字来自 `title`，念的是「启用此规则」这个动作，而不是「哪条规则」，一个屏上十几条规则时同样分不清。

## 本版修正

- **主界面开关全部有名**。PathBar 三个开关补 `aria-label`（与屏上可见文字同一词条）；规则编辑器开关补 `aria-label={label}`；规则卡的启用开关改成念规则摘要（`自动编号 · 从 1 起…`），动作词退回 `title` 只做悬停提示。
- **把「真机读数」变成可复跑的判据**。新增 `app/scripts/uia-readout.ps1`：启动 exe、点开设置、逐页签读所有开关与它们的名字，输出 JSON，**存在无名开关即退出码 2**。`npm run test:uia` 一行跑完。
- **E2E 补一条对应判据（A-80）**：设置窗之外的每个 `role="switch"` 都必须有 `aria-label` 或 `aria-labelledby`，避免只在 DOM 层「看起来有名字」而真机仍为空。

本版无视觉变化：一处布局、颜色、间距、文案都没动。

## 已知边界

`LiveSetting`（播报级别）在 WebView2 的 UIA provider 上**不支持**：直接读抛「不支持的属性。」，用它构造 `PropertyCondition` 也一样。所以「提示条会不会被念出来」这一支无法自动化，仍只能真读屏（NVDA / 讲述人）人工确认。脚本里把这条写成 `liveSettingSupported: false`，不假装能验。

## 验收

- 真机 UIA 读数（1.8.0 exe，MS-7B18）：**22 个开关，无名 0**。主界面 11 个——`规则链 2` / `遍历` / `目录` / `隐藏` / `全选 / 取消全选` / `取消固定展开` / `“” 从 1 起，步长 1，2 位 · 按目录` / `“” → “”` / `区分大小写` / `正则表达式` / `说明`；设置页六页签 11 个，与 1.7.9 一致。
- 对照：同一台机器上 2026-12-18 的旧构建，主界面有 5 个 `name=''` 的开关——这条判据确实能拦住回归。
- 三皮肤 E2E：hig / fluent / material 各 **658 通过 / 0 失败**（1.7.9 基线 657，新增 A-80 一条判据）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过；`npx tsc --noEmit` 无输出。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.8.0_x64-setup.exe` | 待填 | 待填 |
| Windows | `Renomio_1.8.0_x64_en-US.msi` | 待填 | 待填 |
| macOS (arm64) | `Renomio_1.8.0_aarch64.dmg` | 待填 | 待填 |
| macOS (arm64) | `Renomio.app.tar.gz`（1.8.0） | 待填 | 待填 |
| macOS (arm64) | `Renomio_1.8.0_arm64.app.zip` | 待填 | 待填 |
| Linux | `Renomio_1.8.0_amd64.AppImage` | 待填 | 待填 |
| Linux | `Renomio_1.8.0_amd64.deb` | 待填 | 待填 |

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。
