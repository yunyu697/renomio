# Renomio 1.8.6 发布说明

**发布日期**：2026-12-24
**版本类型**：正式版（无新增功能，列表头浮层与内距收口）

## 这一版做了什么

### 1. 列表头的四个浮层，点外面就收起

状态筛选、列显示、「⋯」更多、清空确认四个浮层，此前只有「再点一次同一个按钮」这一条收起路径：选项自己关、确认按钮自己关、Esc 各管一段，**没有统一的兜底**——点一下列表、去搜个词、把窗口切走，浮层就悬在原处挡着内容。

现在四个浮层共用一条收起逻辑：

- 在浮层外面按下鼠标（列表、工具栏、空白处都算）→ 收起；
- 在浮层里面点击 → 不动，照常操作；
- 按 `Esc` → 收起，并且焦点回到打开它的那个按钮上（继续按空格能直接再打开）；
- 窗口失焦或大小变化 → 收起，不留孤儿浮层。

### 2. 重复提示条与列表对齐

重复告示条（「发现 N 组重名」那条）此前左缘和列表标题左缘差 12～14px，和表格之间又没有间距——同一行文字看着像错进了另一列。根因是**同一段水平内距在两处各写了一套**：皮肤样式的列表头写 14px（Fluent 12px），告示条自己写 0。

现在这一内距收成一个皮肤级变量 `--list-gutter`，列表头、页头、告示条三处同源：左右内距与列表头严格对齐，上下各留 8px。三套皮肤实测左内距 14 px（HIG / M3）与 12 px（Fluent），左右差 0，与表头错位不超过 2px。

## 验收

- 无头探针（`app/e2e/probe-dismiss.mjs`，三皮肤 × 1440×900 / 1100×640 六场景）：四个浮层的「外点收起」「Esc 收起且焦点回到触发器」**24 项全部通过**，间距量测 0 条不合格。
- 三套皮肤 E2E：**各 685 通过 / 0 失败**（1.8.5 基线 676，本版新增 9 条判据）。
- 静态检查：文案五语种 29/0、CSS 0 孤儿、设计令牌 69 一致、`design:parity` 45/0、方案 20/0、方案执行 28/0、预览 65/0、删除 98/0、元数据 78/0、脚本 58/0、对比度 12 套配色 × 2 基调全过。

## 测试脚本不再抢前台

自动化读数脚本（`app/scripts/uia-readout.ps1`）此前会用 `SetForegroundWindow` 把窗口顶到最前、再发真实鼠标与键盘事件，跑一轮要占着桌面。现在改成**默认不开前台**：鼠标兜底点击、行点击、行右键、按键注入一律不发，需要前台才能读的「行内改名」现场整段跳过并计数，结果 JSON 多出 `foregroundAllowed` / `foregroundSkipped` 两个字段。

代价说清楚：**本版没有真机 UIA 读数**（打开真窗口本身就是抢前台），达标的证据是无头探针 + 三皮肤 E2E；需要真机读数时显式加 `-AllowForeground`。

## 已知边界

- 告示条采用「与列表头同源内缩」的口径，不是贴卡片整宽；若要贴整宽需回退那一行内距并重跑探针。
- `-AllowForeground` 关闸时「行内改名」现场不读，等于默认少读一个现场。
- NVDA / 讲述人**实听**整段流程仍未做。
- 设置页仍未接 `aria-errormessage`；批量执行期间主列表未加 `aria-busy`。

## 产物（tag `v1.8.6`，CI run [51612421472](https://github.com/yunyu697/renomio/actions/runs/51612421472)）

| 平台 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.8.6_x64-setup.exe` | 3,436,269 字节（3.28 MiB） | `d947e8dde2bb2c44b0daf48990680a5649290413cd6ab53aa673093b9d5f89b6` |
| Windows MSI | `Renomio_1.8.6_x64_en-US.msi` | 4,317,184 字节（4.12 MiB） | `4acce768d16375069f23929848a01318e46d1d1342c5a68bb0b25e896524f25c` |
| macOS dmg | `Renomio_1.8.6_aarch64.dmg` | 4,611,064 字节（4.40 MiB） | `b917e6a8d53fc2c8c5f990951f166d25cfb14bee273c02d0e1a7441d3c981e21` |
| macOS app.zip | `Renomio_1.8.6_arm64.app.zip` | 4,034,694 字节（3.85 MiB） | `2a70dfc395e39a1649b200f5328994461e1468c28e9bbdec9dc904567780e58e` |
| macOS 更新归档 | `Renomio.app.tar.gz` | 4,163,369 字节（3.97 MiB） | `4ae0d78497803775c022518d5e147c2e4cc5676c3ba03b086cdd6282b0bdbcdc` |
| Linux AppImage | `Renomio_1.8.6_amd64.AppImage` | 82,790,904 字节（78.96 MiB） | `98d73101ffddab73dcb1594fd9ae571bbd46cf9117dab0799646271f8ba48110` |
| Linux deb | `Renomio_1.8.6_amd64.deb` | 4,421,916 字节（4.22 MiB） | `b435777d1bff5ae9579500882c9fe48cbdb67be5eefed5f9d65a7c4236e9d8d5` |

Release 共 15 个资产、合计 107,781,474 字节（102.8 MiB），另含六个 `.sig`、`SHA256SUMS`（1,218 字节）与滚动 `latest.json`（2,260 字节）。六个签名已用 `release/1.8.6/verify-sigs.mjs` 离线验签全部 PASS（keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `file:` 与 `version:1.8.6` 逐字相符）。`latest.json` 同时传 Release 与 `updates`（`--clobber`），回读 HTTP 200 / 2,260 字节 / SHA-256 与本地一致，`gh api .../releases/latest` 已指 `v1.8.6`，九个下载地址（七包 + `SHA256SUMS` + `latest.json`）HEAD 全 200 且字节数与本地逐个相符，抽样下载 NSIS 3,436,269 字节、SHA-256 与 `SHA256SUMS` 一致。macOS 归档名仍是 `Renomio.app.tar.gz`。两个 Windows 包未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。

## CI

tag `v1.8.6` 指向 `1c0b838`，push 自动触发 run [51612421472](https://github.com/yunyu697/renomio/actions/runs/51612421472)。`version` / `frontend` / `backend` / `bundle-checks` / `bundle-windows` / `bundle-linux` / `bundle-macos` / `cross-os` ubuntu + macOS + windows **九个 job 全 success，约 11 分钟一次过**（macOS 两个 job 这轮都没有排队取消）。同一 push 顺带触发的 main 分支 run 51612410343 已 `gh run cancel`。`gh run download` 仍按 artifact 名分子目录（四组 + `renomio-linux-smoke`），取件按文件名递归归集进 `release/1.8.6/upload`。
