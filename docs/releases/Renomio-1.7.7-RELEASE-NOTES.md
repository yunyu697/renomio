# Renomio 1.7.7

1.7.6 补的是「执行那几秒钟」的语义，但它只覆盖了单目录预览那条链。同一个产品里还有第二条执行链——**用方案跑多个目录**——它在自动化里一直跑到「预演」就收工，真正执行的那段从没被量过。

把这条链跑起来后露出三个洞：进行中的进度区虽然写了 `role="status"`，却是跟着执行一起插入的，插入那一帧读屏根本不会念，而且缺 `aria-atomic`，计数与目录路径会被拆成两次念；批量弹窗执行中没有 `aria-busy`，读屏分不清结果表是最终结果还是正在被逐目录重写；结果表是纯 `div` 网格，5 列数字读出来就是一串没有归属的裸数字。

## 本版修正

- **进行中有常驻播报区**。批量的进度播报改由一块常驻的视觉隐藏区域承担（`role="status"` + `aria-live="polite"` + `aria-atomic="true"`），节点一直在、只在执行时换文本；播报口径是「阶段 · 第几 / 共几」，目录路径刻意不进——多目录执行时逐条念路径会把计数淹没。视觉进度条不再兼任 live region，同一句不会被念两遍。
- **执行中弹窗说自己忙**。批量执行期间弹窗标 `aria-busy="true"`，跑完立刻撤掉。
- **结果表有了表格语义**。结果表补 `role="table"`、`aria-label`、`aria-rowcount`（含表头）与 `aria-colcount`，表头 5 个 `columnheader`、每行 `row`、每格 `cell`；读屏现在能说出「这一格属于哪一列、一共几个目录」。汇总条与阻塞提示留在卡片里，但不参与表格结构——它们不是某一列的值。

## 验收

- 三皮肤 E2E：hig / fluent / material 各 **651 通过 / 0 失败**（比 1.7.6 多 3 条判据；判据先行时 hig 648 通过 / 3 失败，读数 `live:null / busySeen:false / tableRole:null,rowcount:null,headRoles:[null×5]` 与源码一致才动代码）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
- 本版无视觉变化：弹层几何、结果表排版与配色一处未动，只加了看不见的属性与一块视觉隐藏的播报节点。
- 未覆盖：批量执行期间主列表未标 `aria-busy`（被弹窗遮住，是否值得标待定）；E2E 里只有一个目录（mock 选择器每次返回同一路径并去重），多目录的播报累积性没有样本；NVDA / 讲述人实听未做。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.7.7_x64-setup.exe` | 待 CI | 待 CI |
| Windows | `Renomio_1.7.7_x64_en-US.msi` | 待 CI | 待 CI |
| macOS (arm64) | `Renomio_1.7.7_aarch64.dmg` | 待 CI | 待 CI |
| macOS (arm64) | `Renomio_1.7.7_aarch64.app.tar.gz` | 待 CI | 待 CI |
| macOS (arm64) | `Renomio_1.7.7_arm64.app.zip` | 待 CI | 待 CI |
| Linux | `Renomio_1.7.7_amd64.AppImage` | 待 CI | 待 CI |
| Linux | `Renomio_1.7.7_amd64.deb` | 待 CI | 待 CI |

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。
