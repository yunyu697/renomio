# Renomio 1.8.7 发布说明

**发布日期**：2026-12-25
**版本类型**：正式版（无新增功能，检查器页签与更新失败播报收口）

## 这一版做了什么

### 1. 检查器那排页签补成完整的页签组

检查器头部七个页签（属性 / 元数据 / 时间 / 归类 / EXIF / 编码 / 归因）此前只有「页签」这一半语义：面板不是「页签面板」，页签与面板之间没有关联，方向键也不响应，七个页签全部排在 Tab 序里。用读屏的结果是——切了页签听不出内容换了，想跳过这一排要连按七次 Tab，方向键按下去没反应。

现在补齐成与设置页、信息窗同一套：

- 面板是 `tabpanel` 角色，并回指当前页签（读屏会念「属性，页签面板」这类关系）；
- 页签用 `aria-controls` 指回自己的面板；
- 只有选中的页签留在 Tab 序里，其余靠方向键进入；
- `→ / ←` 左右切页、`Home / End` 跳到首个 / 最后一个，焦点跟着选中项走（首尾回绕）。

### 2. 检查更新失败会说话了

「检查更新」失败时红字一直在，但那一刻读屏一声不响——用户点完按钮只能自己盯着屏幕判断。现在错误文本挂成 `alert` 活区：进入失败态就整句念出来（「检查更新失败：…」）。报错句与「重试」按钮分开，不会把按钮名念进错误里。

## 验收

- 三套皮肤 E2E：**各 694 通过 / 0 失败**（1.8.6 基线 685，本版新增 9 条判据：七页签各一条关联判据 + 一条键盘判据 + 一条失败播报判据）。
- 判据先行：同一份 E2E 跑 1.8.6 源码 **685 / 9** 见红——七个页签 `aria-controls` 与 `id` 全空、`zeroAt=-1`（无页签在 Tab 序）、四次方向键后 `mode` 一直是 `attrs`、错误块无 `role`。
- 静态检查：文案五语种 29/0、CSS 0 孤儿、设计令牌 69 一致、`design:parity` 45/0、方案 20/0、方案执行 28/0、预览 65/0、删除 98/0、元数据 78/0、脚本 58/0、对比度 12 套配色 × 2 基调全过。

## 已知边界

- 检查器**折叠态**下面板不渲染，页签的 `aria-controls` 主动撤掉（不留悬空引用）；是否给折叠态一个隐藏面板列为 A-92 待判定。
- 批量执行期间主列表的 `aria-busy` 仍待取证判定（A-91）：执行走遮罩弹窗，主列表此时是否还能被读屏遍历需先量。
- NVDA / 讲述人**实听**整段流程仍未做。
- 本版仍不跑真机 UIA 读数（用户要求测试不占前台），验收由三皮肤 E2E + 静态检查承担。

## 产物（tag `v1.8.7`，CI run [51626339529](https://github.com/yunyu697/renomio/actions/runs/51626339529)）

| 平台 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.8.7_x64-setup.exe` | 3,435,525 字节（3.28 MiB） | `2cd8ea6e755936f4f8599e7bbd2823670d7b168035e8ce570406ab8aebd3d8d0` |
| Windows MSI | `Renomio_1.8.7_x64_en-US.msi` | 4,321,280 字节（4.12 MiB） | `eeac197e42d3f456451933107fa01cf20ad953d68bcffcec4ed10db3daadf0ec` |
| macOS dmg | `Renomio_1.8.7_aarch64.dmg` | 4,611,832 字节（4.40 MiB） | `35b61d51ddd85363e07888924236a6f1ccdded9ead80a788e81c69c1a5f8c0db` |
| macOS app.zip | `Renomio_1.8.7_arm64.app.zip` | 4,036,020 字节（3.85 MiB） | `66507a8962504db4f34695ebf6811d1eed4b29fcad52ef5e09e891a1c94ea42f` |
| macOS 更新归档 | `Renomio.app.tar.gz` | 4,164,518 字节（3.97 MiB） | `9fe889c591b405e237e99d1104b90c325cfe1aba45c6f338f794df74313b09fb` |
| Linux AppImage | `Renomio_1.8.7_amd64.AppImage` | 82,790,904 字节（78.96 MiB） | `5371357838b2e03a822c33faf13a0f458332a4bebecf1bd19e3f611c7ffc95d2` |
| Linux deb | `Renomio_1.8.7_amd64.deb` | 4,421,632 字节（4.22 MiB） | `397e35200f4c4e9868ccd64bfa74d7e2bd54a5b14f1c1c9bf7e4771333774995` |

Release 共 15 个资产、合计 107,787,736 字节（102.8 MiB），另含六个 `.sig`、`SHA256SUMS`（1,218 字节）与滚动 `latest.json`（2,211 字节）。六个签名已用 `release/1.8.7/verify-sigs.mjs` 离线验签全部 PASS（keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `file:` 与 `version:1.8.7` 逐字相符）。`latest.json` 同时传 Release 与 `updates`（`--clobber`），回读 HTTP 200 / 2,211 字节 / SHA-256 与本地一致，`gh api .../releases/latest` 指 `v1.8.7`，九个下载地址（七包 + `SHA256SUMS` + `latest.json`）HEAD 全 200 且字节数与本地逐个相符，抽样下载 NSIS 3,435,525 字节、SHA-256 与 `SHA256SUMS` 一致。macOS 归档名仍是 `Renomio.app.tar.gz`。两个 Windows 包未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。

## CI

tag `v1.8.7` 指向 `7e99dd3`，push 自动触发 run [51626339529](https://github.com/yunyu697/renomio/actions/runs/51626339529)。首轮 `cross-os (core + 平台契约，macos-latest)` 在队列等了约 15 分钟后被 GitHub 取消——API 注释原话是 `The job was not acquired by Runner of type hosted even after multiple attempts`，附注 `Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times.`，与代码无关；`gh run rerun 51626339529 --failed` 重试后一次通过。最终 `version` / `frontend` / `backend` / `bundle-checks` / `bundle-windows` / `bundle-linux` / `bundle-macos` / `cross-os` ubuntu + macOS + windows **十个 job 全 success**。`gh run download` 仍按 artifact 名分子目录（三组产物 + `renomio-linux-smoke`），取件按文件名递归归集进 `release/1.8.7/upload`。
