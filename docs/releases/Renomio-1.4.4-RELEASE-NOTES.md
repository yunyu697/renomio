# Renomio 1.4.4 — 规则链拉宽后改排两列

发布日：2026-12-01 ｜ 类型：正式版补丁 ｜ 上一版：1.4.3

## 这一版改了什么

一条界面需求：规则链面板被拖宽到一定程度后，规则卡片从单列改排两列，让宽面板不再把一条链拉成又长又窄的一溜。

### 阈值与顺序

- 面板自身宽度 **≥ 560px** 时排两列，< 560px 回落单列；阈值只写在令牌文件里，组件与验收脚本都读同一份值。
- 顺序仍是「先自上而下、再自左向右」：前 `ceil(n/2)` 条在左列，其余在右列。序号跨列连续（1…n），不在右列重新从 1 开始。
- 只对侧栏常驻态生效。上下分栏与紧凑视图本来就是卡片横向平铺 + 自动换行，右缘浮层面板最宽 320，都不参与两列判定，避免出现「双列 + 双滚动条」。

### 交互没有被布局改写

序号、拖拽落位、`Alt + ↑↓` 排序、`↑↓` 换焦点全部沿用数组下标语义，所以键盘的阅读顺序天然与视觉一致：左列末条按 `↓` 落到右列首条。

展开的编辑器只在自己那一列里长高，另一列卡片顶边完全不动（E2E 在展开前后逐条比对左列 `top`，完全相等）。冲突汇总、哈希进度、空态仍是整宽块，不进列。

### 三套规范各自的栏间距

| 规范 | 栏间距 | 依据 |
| --- | --- | --- |
| HIG | 12px | 卡片间距 6 的两倍，栏沟要看得出来，与 Apple 侧栏分组的 12 一致 |
| Fluent 2 | 8px | 4/8/12/16 栅格上的一步，栏与栏靠描边分隔而非宽沟 |
| M3 | 16px | 与 M3 窗口内衬同值，两列读作两张等宽 surface |

560px 面板实测单列净宽：HIG 279、Fluent 288、M3 282（含 12px 列表内衬、10px 滚动条与各自栏间距）。

### 实现要点

- `RulesPanel` 用 `ResizeObserver` 观察 `aside.rules` 的实际宽度，阈值读 CSS 变量 `--rules-cols-min`，算出的列数写 `data-cols="1|2"`；TypeScript 里没有像素字面量。
- 两列是两个独立纵向流（`.rule-col`），不是 CSS 多栏：`.rule-list` 自己就是滚动容器且有确定高度，多栏会让内容横向溢出被裁掉。
- 三皮肤覆盖层会给 `.rule-list` 再垫一次 `gap`（卡片间距 6 / 8），所以两列的选择器写成 `.rules .rule-list[data-cols="2"]`，否则栏间距会被压回 6px。

## 验证

- `npx tsc --noEmit` 通过；`vite build` 成功；`tokens:check` 69 项、`tokens:selftest` 9/9、`test:css` 0 孤儿、`test:i18n` 25/0、`test:history` 35/0、`version:selftest` 23/23 全绿。
- 三套皮肤各跑一遍完整 E2E：HIG **500 / 0**、Fluent 2 **500 / 0**、Material 3 **500 / 0**（上一版 492，新增 8 条）。
- 新增断言：`< 560px` 保持单列、`≥ 560px` 两列且 3/2 分配、顺序与序号连续、栏间距等于令牌值、展开不串列、两列无横向溢出且开关与展开箭头都在卡片内、`↑↓` 跨列、收窄回落单列。期望值全部来自 `app/design/rules-cols.tokens.json`，用例里没有手写像素。
- `design:parity` 仍是既有 26 通过 / 7 不一致（检查器总高、规则链宽、M3 标题栏与路径条），`design-parity.md` 逐字未变，与本次改动无关；规则链默认宽度仍是 HIG 312 / Fluent 320 / M3 306，三列几何用例全部照旧通过。

## 产物

三平台包由 tag CI `46583875777` 构建（十个 job 全绿），连同 `.sig`、`SHA256SUMS` 与 `latest.json` 共 15 个资产进入 `v1.4.4` Release 并标记 latest：

| 平台 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.4.4_x64-setup.exe` | 3,403,020 | `C1C900015B87D3672AB1C59CFDB62D3E7C4D9EE9BF515794DA5AB9194DCF0332` |
| Windows MSI | `Renomio_1.4.4_x64_en-US.msi` | 4,284,416 | `3ABEB4561F1EA1320B81487CE26BB03202B5A721169BA967D959D87EA6B8AE55` |
| macOS 更新归档 | `Renomio_1.4.4_aarch64.app.tar.gz` | 4,125,902 | `15EC8DD1C574A3510BF5F348B741ED388BB9729691CF2252F5F865F3FCDDEFE2` |
| macOS dmg | `Renomio_1.4.4_aarch64.dmg` | 4,570,866 | `D4F97A91C51BE38F0723A578B38DD83C1F85581AAA8AD19132492231059476BD` |
| macOS zip | `Renomio_1.4.4_arm64.app.zip` | 3,997,845 | `52FB16002A74E1876F7717230AD5EF8692B4CE0A9518F25ABF06FFDA7F2974A3` |
| Linux AppImage | `Renomio_1.4.4_amd64.AppImage` | 87,853,560 | `72BE0C67A800F87552AFA58E9097A86A9D084E1AFC49104795911C596AE4B312` |
| Linux deb | `Renomio_1.4.4_amd64.deb` | 4,382,602 | `65D7FF0DD70378B9DC9B1919A60401B892B18008C1C6DE4BC5C4005A53A3B277` |

macOS 更新归档 CI 仍产出固定名 `Renomio.app.tar.gz`，上传前改名 `Renomio_1.4.4_aarch64.app.tar.gz`（字节不变）并以 `--app-version 1.4.4` 重签，签名 trusted comment 实测为 `file:Renomio_1.4.4_aarch64.app.tar.gz` / `version:1.4.4`。滚动清单 `latest.json`（2057 B，SHA-256 `AD115F752D894B4C23BEAF679F1A3A3FB1EAE7BCA2ED9ED29C06F6966433C785`）已覆盖到 `updates` release，三平台 `url` / `size` / `signature` 与上表一致，回读文件与本地逐字节相同。本机（MS-7B18）签名预检构建的本地两包为 NSIS 3,383,523 / MSI 4,255,744（`test:bundle` 14 条全过），与 CI 产物字节不同属正常，两者各自带自己的 `.sig`。main CI `46583862731` 同样十 job 全绿。

## 已知事项

- Windows 安装包仍未做 Authenticode 代码签名，SmartScreen 会提示；更新通道用的 `.sig` 照旧随包产出并已验。
- 正常升级路径：1.4.3 及更早可直接通过「检查更新」升到本版，无需手工重装。
