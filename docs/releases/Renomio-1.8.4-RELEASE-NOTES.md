# Renomio 1.8.4

1.8.0～1.8.3 一路把开关、几选一、下拉收进尺子，可**对话框里的文本框**一直没人量。这类控件的名字全靠 placeholder 顶着：读屏念出来是「编辑框，旧照片 002.jpg」，用户听到的是**一个示例值**，不是一个字段名；一旦框里有值、placeholder 被顶掉，就彻底哑了。

## 本版修正

- **属性编辑弹窗的逐字段文本框（A-84）**。`MetaEditDialog.tsx` 给每个字段名 `<span>` 补 `id`，文本框与歌词多行框都挂 `aria-labelledby` 指过去；字段只被部分文件支持时，再用 `aria-describedby` 指向「支持 N/M」那颗徽标。一次覆盖 16 个字段（标题、说明、关键词、作者、版权、软件、拍摄时间、标题栏、署名、致谢、来源、机型，以及城市 / 地点 / 纬度 / 经度）。复选框本来就被 `<label>` 包着，不动。
- **行内改名框（A-84）**。`MainPane.tsx` 的 F2 改名框加了 `aria-label`，名字里带当前文件名（`list.renameAria`，五语种新增一键）。一列里同时只有一只这在编辑，读屏念的是「重命名，当前名称 旧照片 002.jpg」，而不是「编辑框」。
- **E2E 补 5 条同族判据**，共用新的 `formNameAudit()` 整页扫描：只认 `aria-label` / `aria-labelledby` / `el.labels`，**placeholder 一律算弱名**；覆盖主界面（改名框 + 工具栏搜索 + 路径栏保留/排除）、命令页、方案库、属性编辑弹窗、时间面板、编码检查器六个现场。
- **没改的也量了**：路径栏两个 chip 输入框（`path.keepAria` / `path.excludeAria`）、工具栏搜索框、命令页命名框、方案参数槽、文本页源/目标编码与替换框、时间面板与移动面板的字段，本来就是 `aria-label` 或 `<label>` 包裹，这轮进了判据，从此有回归守卫。

本版无视觉变化：布局、颜色、间距一字未动，只多了读屏才用得上的属性。

## 已知边界

- 真机 UIA 读数只覆盖主界面与设置窗（118 个开关 + 82 个字段），**对话框里的字段不在读数里**：这 16 个字段的证据是 DOM 属性 + E2E 判据，不是真机读数。
- NVDA / 讲述人**实听**仍未做：本版证据同样是 DOM 属性 + 真机 UIA 读数 + E2E。
- 设置页的 `aria-errormessage`（校验报错与输入框的显式关联）仍未做，当前靠 `aria-describedby` 一并带上错误文本。
- 批量执行期间主列表的 `aria-busy` 仍未加（执行态已有 `aria-live` 播报，重复播报的收益判断为低）。
- UIA 读数只在 MS-7B18 单机做过，Windows 10 未复验。

## 验收

- 判据先行（1.8.3 源码 + 新判据）：**672 通过 / 2 失败**——属性编辑弹窗 16 个字段文本框 `name=""`、主界面 `rename-input-3` `name=""`；同轮命令页、方案库两条见绿（判据不是恒红）。
- 修后三皮肤 E2E：hig / fluent / material 各 **676 通过 / 0 失败**（1.8.3 基线 670，新增 6 条判据）。
- 真机 UIA 读数（本版本地 exe，MS-7B18）：**118 个开关 + 82 个字段，无名 0、同名 0**。
- 静态与单元：`test:i18n` 29/0（新增 `list.renameAria` 五语种齐）、`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`test:meta` 78/0、`test:script` 58/0；`tsc --noEmit` 无输出。

## 产物（tag `v1.8.4`，CI run [51567782483](https://github.com/yunyu697/renomio/actions/runs/51567782483)）

| 平台 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.8.4_x64-setup.exe` | 3,447,477 字节（3.29 MiB） | `83798ced6e1d22d3515c541c3c0765e573254edb4cdabf82bbc20962be408676` |
| Windows MSI | `Renomio_1.8.4_x64_en-US.msi` | 4,337,664 字节（4.14 MiB） | `158128e2012af7187b59b4c01250b02393f5fd90baefe264a042154584c26a1a` |
| macOS dmg | `Renomio_1.8.4_aarch64.dmg` | 4,628,669 字节（4.41 MiB） | `baf2760bbdfff5f21a3659ccc673adc2da24c12c1cae6f979d3754ec65f0f8f0` |
| macOS app.zip | `Renomio_1.8.4_arm64.app.zip` | 4,053,813 字节（3.87 MiB） | `446b69a265953904cefbf875054ac1b0a9e8ab72827c2f8fef6c9f15f17a5a47` |
| macOS 更新归档 | `Renomio.app.tar.gz` | 4,181,688 字节（3.99 MiB） | `a861b651f2739662e6bf91163e56681da06b706aa0b2e6ec1833cc8145406548` |
| Linux AppImage | `Renomio_1.8.4_amd64.AppImage` | 82,807,288 字节（78.97 MiB） | `9df91725bf5d83a87218dd7c656c165ac56a1f20dac7d899201b1dc9955de71c` |
| Linux deb | `Renomio_1.8.4_amd64.deb` | 4,439,270 字节（4.23 MiB） | `f46e291f8e525d7525d07b084cfcf2bfdc8c756b5f0c1a54eb77bc6bfa9f44a9` |

Release 共 15 个资产、合计 107,901,878 字节（102.9 MiB），另含六个 `.sig`、`SHA256SUMS`（1,231 字节）与滚动 `latest.json`（2,182 字节）。六个签名已用 `release/1.8.4/verify-sigs.mjs` 离线验签全部 PASS（keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `file:` 与 `version:1.8.4` 逐字相符）。`latest.json` 同时传 Release 与 `updates`（`--clobber`），回读 HTTP 200 / 2,182 字节 / SHA-256 与本地一致，`gh api .../releases/latest` 已指 `v1.8.4`，九个下载地址（七包 + `SHA256SUMS` + `latest.json`）HEAD 全 200。macOS 归档名仍是 `Renomio.app.tar.gz`。两个 Windows 包未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。

## CI

tag `v1.8.4` 指向 `0546f16`，push 自动触发 run [51567782483](https://github.com/yunyu697/renomio/actions/runs/51567782483)。**九个 job 一次全 success**（`version` / `frontend` / `backend` / `bundle-checks` / `bundle-windows` / `bundle-linux` / `cross-os` ubuntu + windows），两个 macOS job 首轮排队 15 分钟 `steps=0` 被平台取消（上游容量，DP-33）。`gh run rerun 51567782483 --failed` 第一次：`bundle-macos` 拿到机器、17 步 success（七个产物齐），`cross-os (macos-latest)` 仍 `steps=0` 被取消；第二次重跑同理（`cross-os(macos)` 只是契约用例、不产生产物，run 的最终 `conclusion` 因此仍为 failure）。**取产物以各 bundle job 的 success 为准，不必等整个 run 变绿**——这一版七个包在 `bundle-*` 三 job 全部 success 后即下载（`release\1.8.4\raw`，`gh run download` 会按 artifact 名分子目录，取件要按文件名递归找）。同一 push 顺带触发的 main 分支 run 51567762811 已 `gh run cancel`。

