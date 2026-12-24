# Renomio 1.8.1

1.8.0 把尺子换成真机 UIA 读数，第一次量出「DOM 有名字 ≠ 读屏念得出」。这一版接着往下量一层：**名字有了，能不能区分**。答案是先不能。

读数脚本原来只采一个现场（「有 2 条规则」的主界面），空态与多规则长列表从没分开取过；判据只查名字是否为空。把现场补齐、把判据推进到「同名即红」之后，立刻见红：**空态 6 个、长列表 11 个规则开关，名字全是 `“” → “”`**。规则卡头的 label 早就是「类型 · 摘要 · 第几项」，卡内那个启用开关却只念摘要——两条空规则（或两条同类型同参数的规则）摘要相同，读屏按「开关」逐个跳过去，六条念出来一模一样，等于没有名字。

## 本版修正

- **规则卡启用开关按位置区分（A-81）**。卡片头那套名字抽成一份，卡片与卡内开关共用：现在念的是 `替换 · “” → “” · 第 3 项 / 共 5 项`，换序后位置随之重算。
- **读数脚本改成三现场**：空态 / 加 5 条规则的长列表 / 展开最后一条规则的编辑区，外加设置窗六页签；同时读开关与字段（输入框、下拉、单选、滑块、数字微调）。
- **判据从「有没有名字」扩到「同名即红」**：同一现场两组以上开关同名直接判红（退出码 2），这正是 1.8.0 漏掉的那一类。
- **探针不再碰真实数据**：读数默认在临时目录里跑，并且同时隔离 `WEBVIEW2_USER_DATA_FOLDER`（规则链与设置存在 WebView2 的 localStorage 里，只改 `--data-dir` 是改不到的），跑完不可逆删除；`-UseRealProfile` 只读真实链、强制不造规则。
- **E2E 补 A-81 判据**：每张规则卡的开关名必须带「第几项」且全屏互不相同（样本 ≥2 张卡）。

本版无视觉变化：一处布局、颜色、间距、文案都没动。

## 已知边界

- `LiveSetting` 在 WebView2 的 UIA provider 上仍不支持，播报级别只能真读屏人工确认（1.8.0 起脚本里固定写 `liveSettingSupported: false`）。
- 其余 8 个 `<select>`（导出、元数据、规则编辑器内）与各对话框里的输入框未逐条读数：它们不在主界面与设置窗的读数路径上，要读得先驱动对话框。
- UIA 读数只在 MS-7B18 单机做过，Windows 10 未复验。

## 验收

- 真机 UIA 读数（1.8.1 exe，MS-7B18）：**45 个开关 + 35 个字段，无名 0、同名 0**。空态 6 开关 / 3 字段；长列表与编辑区各 14 开关 / 5 字段；设置窗六页签 11 开关 / 22 字段。
- 判据先行：同一脚本跑 1.8.0 exe 时退出码 2，三组同名开关（`empty ×6` / `rules ×11` / `rule-editor ×11`）。
- 三皮肤 E2E：hig / fluent / material 各 **659 通过 / 0 失败**（1.8.0 基线 658，新增 A-81 一条判据）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过；`npx tsc --noEmit` 无输出。

## 产物

| 文件 | 字节 | SHA256 前 16 位 |
| --- | --- | --- |
| `Renomio_1.8.1_x64-setup.exe` | 3,447,200 | `593916a013cff0dd` |
| `Renomio_1.8.1_x64_en-US.msi` | 4,333,568 | `e614349800d5f79e` |
| `Renomio_1.8.1_aarch64.dmg` | 4,626,805 | `f876e6afe3b76952` |
| `Renomio.app.tar.gz` | 4,180,965 | `f6a3e1e111e5c20ef` |
| `Renomio_1.8.1_arm64.app.zip` | 4,053,001 | `cb87b7dbeed9cc5f` |
| `Renomio_1.8.1_amd64.AppImage` | 82,807,288 | `f44f50df2be210ee` |
| `Renomio_1.8.1_amd64.deb` | 4,436,246 | `3a32ca4d7032fdaa` |
| `SHA256SUMS` | 1,296（14 行） | — |
| `latest.json` | 2,151 | `d77140bf19edacbc` |

Release 共 15 件资产；滚动清单 `latest.json` 三个平台：windows 3,447,200 / darwin 4,626,805 / linux 82,807,288。六个签名包全部通过校验（`verify-sigs.mjs`：6 通过 / 0 失败，keyid `a1d8edb60bbc50fd`）。

## CI

run [`51517333213`](https://github.com/yunyu697/renomio/actions/runs/51517333213)（`workflow_dispatch` @ `v1.8.1`）：10 个 job 全 success。

这版出包卡了一轮：tag push 触发的 `51515497240` 与随后 dispatch 的首轮，`bundle-macos` 与 `cross-os (macos-latest)` 都是排队 15m02s 后 `steps=0` 被取消，注释写着「Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times.」——是 GitHub 侧 macOS arm64 runner 容量不足（自 2026-11 起），不是配置问题。原地重试两次（每次仍 15 分钟被取消），第三次才被领取，3m33s 跑完。同一轮重试里的 Windows / Linux 产物字节与首轮完全一致，不存在两轮产物混用。

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者；macOS 包为 ad-hoc 签名、未公证，首次打开需右键「打开」。
