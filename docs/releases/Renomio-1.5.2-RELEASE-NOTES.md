# Renomio 1.5.2 — 规则链侧栏改成固定两档，宽档在默认窗口即可用

发布日：2026-12-04 ｜ 类型：正式版补丁 ｜ 上一版：1.5.1

## 这一版改了什么

规则链面板此前是连续自由拖动：拖到 560px 才排两列，但默认窗口下三个门槛互锁（窗口 1200 时右栏只能浮动、拖动上限 `MIN_MAIN_PANE` 把可用宽度压到 524、两列判定又只看左右分栏），用户实际**永远看不到两列**。这一版把宽度收成固定两档，并让宽档在首启就成立。

### 两档宽度

- 连续拖动改为**固定两档**：窄档取各皮肤原默认（HIG 312 / Fluent 2 320 / M3 306），宽档 560（等于两列阈值 `--rules-cols-min`），拖分隔条跨过 24px 阈值直接跳档，不再停在中间值。
- 新增三枚令牌 `--rules-w-narrow` / `--rules-w-wide` / `--rules-switch`，定义在 `app.css` 的 `:root`，皮肤覆盖放在各自的 `html[data-ui="…"]` 顶层块。**令牌必须挂在能被 `.panes` 读到的层级**——最初放进 `.rules` 块内，`getPropertyValue` 返回空串又被 `|| 312` 吞成看似正常的值，改动看似生效实则全部退回默认。
- 旧存档的连续宽度会吸附到最近档（600 → 560、340 → 312），不迁移数据、不改存储键。
- 双击分隔条回到窄档；上下分栏仍是连续调高度（垂直方向没有两列问题）。
- 分隔条带 `data-band="narrow|wide"`，E2E 直接断言档位而不是量像素。

### 默认窗口 1200 → 1400

宽档要成立，需要 `560 + 主表 760 = 1320` 的面板区宽度。**「窗口宽 → 面板区宽」三皮肤差值不同**（实测 `panesW = innerWidth − 16 / 54 / 70`，HIG / Fluent 2 / M3），所以按最宽外框倒推：`560 + 760 + 70 = 1390`，默认窗取 1400。试错序列 1340 → 1360 → 1420 → **1400**：1340 只有 HIG 过、1360 的 M3 差 10px，1420 能用但边框留白过大。

### 键盘与无障碍

- 分隔条 `tabIndex={0}`，左右分栏 `←` / `→` 按「移动分隔条」方向切档（焦点在右栏时 `←` 是变宽），`Home` 回窄档、`End` 去宽档；上下分栏 `↑` / `↓` 每次 8px。
- 焦点可见：2px 强调色中线，横竖分栏各一条，三皮肤都用各自的强调色，不再依赖浏览器默认轮廓。
- `aria-valuenow/min/max` 跟随实际档位；窗口放不下宽档时 `aria-valuemax` 退化为窄档值——**不谎报**一个点了也到不了的宽度。

### 文案

- `layout.resize` / `layout.resizeHint` 改成两档语义，新增 `layout.resizeHeight` / `layout.resizeHeightHint`，`layout.resetSize` 补「回到窄档」，zh-CN / en-US / zh-TW / ja-JP / es-ES 五语种同步。

## 验证

- `npm run build` 通过。
- 三套皮肤完整 E2E：HIG **533 / 0**、Fluent 2 **533 / 0**、Material 3 **533 / 0**（上一版 508；新增两档切换、10px 位移不换档、键盘 Switch、分隔条焦点、默认窗宽档可达、1300 窗任何皮肤都不出现宽档）。
- `test:i18n` 25 / 0；`test:css` 0 孤儿选择器。
- 令牌 `app/design/rules-cols.tokens.json` 升 **v3**（新增 `widths` / `window` / `keyboard` 三段与 v3 变更记录），E2E 与组件都从令牌读数值，不写像素。
- 新增截图 `15-rules-wide-default-window-{hig,fluent,material}.png`（1400×760 默认窗宽档两列）与既有 `14-rules-two-cols-*.png`。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.5.2_x64-setup.exe` | 3,403,140 | `B7103855EC1F12E9C02442650D47620DDB75A4339FB941C6D9C72C6221D7DBA2` |
| Windows | `Renomio_1.5.2_x64_en-US.msi` | 4,288,512 | `55DDE637878846AFF0A674425843EC4C356E0095B1EF9E0C78316F384DBD49AB` |
| macOS | `Renomio_1.5.2_aarch64.dmg` | 4,578,730 | `C7EF33FD1404E8E7833B06697FF22F492993A8DAC9FA8CFD48F42B29418C7CE6` |
| macOS | `Renomio_1.5.2_aarch64.app.tar.gz` | 4,132,801 | `2F82987A3FBBE55086CCC657A44840F1F2CE5F2289859819D4BCBE7F2B1859A8` |
| macOS | `Renomio_1.5.2_arm64.app.zip` | 4,005,691 | `D9E870CFD2FC46FD5219E407DD8AFF4D15F842D68B056E1BC6BAE90D73DEB66E` |
| Linux | `Renomio_1.5.2_amd64.AppImage` | 87,853,560 | `4A585C113DC3BE57EDD36AFADC8865E0DC1A8D5AB962ABEB9C99B01F171C9CE5` |
| Linux | `Renomio_1.5.2_amd64.deb` | 4,383,494 | `BAC6933DA330946F6A7EE3C7231C9665924FB33C5AC97AE3611E2BC338594390` |
| 更新清单 | `latest.json` | 2,095 | `8B5F5DF59428A5FFE0C3826D2D15157D3B166FD1BAEAD9FF023CD05A4479EB37` |

- 全部由 tag CI `47360599048` 构建（10 个 job 全 success），`SHA256SUMS` 14 行逐条核对一致。
- 六个 `.sig` 用 `tauri.conf.json` 里的公钥离线复核，**文件签名与全局签名 6/6 通过**，keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `1.5.2` 与实际文件名；macOS 更新归档改名后以 `--app-version 1.5.2` 重签。
- GitHub Release `v1.5.2` 共 **15 个资产**（7 包 + 6 签名 + `latest.json` + `SHA256SUMS`），已标记 latest；`latest.json` 同时覆盖到滚动 channel release `updates`，回读 version `1.5.2`、字节与本地逐字节一致。
- 本机（MS-7B18）签名预检构建：NSIS 3,384,107 / MSI 4,263,936，`test:bundle` 18 条全过；与 CI 字节不同属正常，两者各带自己的 `.sig`。

## 边界

- 1366 宽的笔记本屏会把 1400 窗口夹到屏幕宽，此时宽档不可用（窄档正常）；这是屏幕物理宽度限制，不做伪宽档。
- `design:render` 门禁在 1500×862 有 18 项存量漂移，与本版改动无关。
- Windows 安装包仍未做 Authenticode 代码签名，SmartScreen 会提示未知发布者；updater `.sig` 已验签。
- macOS 仍为 ad-hoc 签名、不公证，首次打开需右键打开或放行 Gatekeeper。
