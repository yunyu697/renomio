# Renomio 1.7.6

1.7.6 补的是**执行那几秒钟的语义**：前几版依次量过表格说了什么、菜单说了什么、字段出错时说了什么，但从「点了执行」到「跑完」之间，界面其实对读屏是沉默的——进度条在动，耳边什么都没有。

同一段问法搬到执行态上露出三个洞：进度条只是普通 `div`，没有角色也没有数值，读屏拿不到「第几个 / 一共几个」；执行区的阶段、计数、当前文件名是三块纯文本，没有 live region，变化不会播报；执行中的预览弹窗没有 `aria-busy`，读屏分不清眼前这份列表是最终结果还是正在被重写。

## 本版修正

- **进度条自报数值**。进度条带 `role="progressbar"` 与 `aria-valuemin` / `aria-valuemax` / `aria-valuenow`，并用 `aria-valuetext` 给出「阶段 + 已处理/总数」的文字口径，聚焦或查询时都能读到进度本身。
- **进度变化有播报**。新增一块常驻的视觉隐藏播报区（`role="status"` + `aria-live="polite"` + `aria-atomic="true"`）：节点一直在、只在执行时换文本——跟着执行态一起插入的 live region，插入那一帧读屏不会念。播报口径只放阶段与计数，当前文件名刻意不进：批量改名时每步念一遍长文件名，会把「到第几个了」整个淹没。
- **执行中弹窗说自己忙**。执行期间预览弹窗标 `aria-busy="true"`，结束后立刻撤掉，读屏不会把半截的旧列表当成最新结果。

## 验收

- 三皮肤 E2E：hig / fluent / material 各 **648 通过 / 0 失败**（比 1.7.5 多 4 条判据：三条正向 + 一条「执行结束后 busy 撤掉、播报区清空」的反证；判据先行时 hig 645 通过 / 3 失败，读数 `barRole:null / liveRole:null / 采样 4 帧无 busy=true` 与源码一致才动代码）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
- 本版无视觉变化：进度区、弹窗与列表的几何与配色一处未动，只加了看不见的属性与一块视觉隐藏的播报节点。
- 未覆盖：跑多目录弹层的进度已有 `role="status"`，但尚未加 `aria-atomic`（E2E 目前只跑到预演，缺一条会真跑的执行用例）；执行期间主列表未标 `aria-busy`（被弹窗遮住，是否值得标待定）；NVDA / 讲述人实听播报时机未做。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.7.6_x64-setup.exe` | 待 CI | 待 CI |
| Windows | `Renomio_1.7.6_x64_en-US.msi` | 待 CI | 待 CI |
| macOS (arm64) | `Renomio_1.7.6_aarch64.dmg` | 待 CI | 待 CI |
| macOS (arm64) | `Renomio_1.7.6_aarch64.app.tar.gz` | 待 CI | 待 CI |
| macOS (arm64) | `Renomio_1.7.6_arm64.app.zip` | 待 CI | 待 CI |
| Linux | `Renomio_1.7.6_amd64.AppImage` | 待 CI | 待 CI |
| Linux | `Renomio_1.7.6_amd64.deb` | 待 CI | 待 CI |

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。CI 出包后本表会填上真实字节与 SHA-256 并重写 Release 正文。
