# Renomio 1.6.0 — 自查四修：入口补进「⋯」、规则链默认就在右边

发布日：2026-12-18 ｜ 类型：正式版 ｜ 上一版：1.5.10

版本号跳 minor 不是因为有新功能：patch 位按项目规则封顶 10（`check-version.mjs`），1.5.10 之后没有 1.5.11 可发，这一版就是 1.5.10 的自查修复版。

## 这一版的由来

1.5.10 发完后对完整界面做了一次功能对账（方法见 `docs/界面自查-2026-12-18.md`，共 16 条，`audit-ledger.md` 逐条登记）。用户先裁定导出类入口「补进列表头『⋯』」，随后要求「修完再发」——把 P1 里剩下那条也一起收掉，于是有了这一版。

四条都是「界面上写着的东西做不到」：菜单里有导出的格式名却没有入口、引导文案让人去右边加规则但右边根本没有规则链、命令条上那个按钮看不出自己在按什么状态、判据本来是绿的却什么都没点到。

## 一、导出四格式与「恢复加入顺序」补进列表头「⋯」

原来 CSV / Excel / HTML / TSV 与「恢复加入顺序」挂在工具栏两处分组里，前者被 1.5.10 的工具栏重排挤到不可达的位置，后者只剩 `display:none` 的壳。

- 菜单顺序：**导出 CSV ｜ 导出 Excel 工作簿（.xlsx）｜ 导出 HTML ｜ 导出 TSV ｜ — ｜ 恢复加入顺序 / 撤销恢复**；
- 空列表导出走提示而不是空文件；导出成功后菜单关闭并给 toast，备份与非备份两种结果的文案分开；
- 菜单宽度 `min-width: 232px`：`.export-item > span` 允许省略号收缩，「Excel 工作簿（.xlsx）」在 176px 下会被截成「Excel 工作簿（…」，括号丢掉就会被读成旧版 xls；
- 撤销留底栏「撤销上次」、刷新留右键菜单，同一个命令不再开两条入口。

## 二、规则链默认就固定在右边

空态三步写「在右侧规则链里加」，底栏下一步写「在右侧加一条规则」，「右缘提示」还教人「鼠标贴边即可展开」——三处指引同时指向一个默认不存在的面板。

- 默认值改成常驻：宽窗下打开应用，规则链就在列表右侧，引导说的那个东西摸得到；
- 迁移：`RuleUiState` 新增 `pinnedTouched`。1.5.10 及以前会把 `pinned:false` 这个旧默认值写进设置文件，升级用户若照读就会永远看不到面板，所以只有用户亲手点过固定/解除才尊重存值，没表过态的一律按新默认；
- **顺带挖出的根因**：`init()` 原先把设置原始对象直接写进状态，绕过 `normalizeSettings`，于是归一化里补的默认值全部被旧存档覆盖——这就是「改了默认值、启动后毫无变化」的机制。现在 `init()` 与 `updateSettings()` 两条写入路径都过归一化。

## 三、命令条「规则链」现在看得出自己在按什么状态

- `aria-pressed` 与面板同口径：`pinned && !layoutNarrow`，窄窗退成浮层时不再谎报「已固定」；
- 新增按下态：主色 12% 软底 + 主色文字，跟随调色板（石墨/纸墨/深海/苔原/紫罗兰/琥珀都各自成立）；
- 选择器限定 `.toolbar` 内，规则卡、抽屉、快捷键窗里同名的 `aria-pressed` 不受影响。

## 四、判据不再假绿

E2E 过去的点击是 `element.click()`：元素 `display:none` 照样「成功」。本轮新增 `clickReal()`——先验 `display/visibility/opacity`、`getBoundingClientRect` 宽高 ≥ 2 且与视口相交、`document.elementFromPoint(中心)` 命中自身或后代，再用 CDP 原生 `mousePressed/mouseReleased` 点真实坐标。导出四格式与恢复顺序全程走它，当轮就抓出上面那条菜单截断。

新增首屏判据两条：「规则链固定在右侧且右缘提示不再出现」「命令条规则链按下态：`aria-pressed=true` 且底色与文字色都区别于普通命令按钮」。

## 五、验证

- `npm run build` 通过；`version:check` 清单一致（1.6.0）；`cargo test` 458 / 0。
- `test:css` 0 孤儿选择器；`test:i18n` 25 / 0；`test:preview` 65 / 0；`test:del` 98 / 0；`design:parity` 45 / 0。
- 三套皮肤完整 E2E 各 **563 通过 / 0 失败**（1.5.10 基线 555，本轮新增 8 条：导出菜单四条格式与顺序、文案不截断、恢复顺序可点可撤销、窄窗 1100×640 菜单不溢出、首屏规则链常驻、按下态可见）。
- 证据图：`app/e2e/screenshots/ui-hig/00-empty-light.png`、`07b-dark-home.png`，三皮肤 `12-more-menu.png`、`ui-hig/12b-more-menu-narrow.png`。

## 产物

tag `v1.6.0` 的 CI（run `50279696423`）出包；首轮 macOS 两个 job 因 runner 排队被取消，重跑后十 job 全绿。macOS 的 `Renomio.app.tar.gz` 发布前改名为 `Renomio_1.6.0_aarch64.app.tar.gz`，已按新文件名重签（签名里的 trusted comment 绑定「文件名 + 版本」）。

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.6.0_x64-setup.exe` | 3,419,876（3.26 MiB） | `B3A4C78B24B7F85BEAC007955AF941664AAA0BB9CCC75695B6213B043A609B18` |
| Windows MSI | `Renomio_1.6.0_x64_en-US.msi` | 4,308,992（4.11 MiB） | `F1D6C4975BD6B2147F0895A2CC32A4A02E5270E244FD374B4592F870E62C155F` |
| macOS dmg | `Renomio_1.6.0_aarch64.dmg` | 4,600,137（4.39 MiB） | `7D42D2B0D6FADF69712F6913F08EF641BD8663AB970832C2D0ED7EA36163C2DE` |
| macOS app.tar.gz | `Renomio_1.6.0_aarch64.app.tar.gz` | 4,153,446（3.96 MiB） | `0C64791936C2EA7A2824069BEA9C73746BED553552FA34460F6C995CCCF387C7` |
| macOS app.zip | `Renomio_1.6.0_arm64.app.zip` | 4,024,372（3.84 MiB） | `89F7A94918D7B445DB8C31A90F766A6AF008E43AD6CF89098F80F78B5C486E55` |
| Linux AppImage | `Renomio_1.6.0_amd64.AppImage` | 87,861,752（83.79 MiB） | `22FD1CD56165547685F6D5111267C8F9DC40E5DD33BBF1B7E95B494FDE09AEC2` |
| Linux deb | `Renomio_1.6.0_amd64.deb` | 4,404,622（4.20 MiB） | `BA3847146A17865E216B8B1A31BD01DE584CA379B77046F503953AD0A48D314D` |

六个平台的 `.sig` 全部按新文件名逐一验签通过（6 通过 / 0 失败，keyid `a1d8edb60bbc50fd`），签名绑定的文件名与版本都和资产一致。滚动更新清单 `updates/latest.json` 已指向 1.6.0（2,172 字节，SHA-256 `10346E1C27B634B28EEAD93E430C82A75E11C7A2A1B2396D1BDC4F23CBCB4009`），Windows / macOS / Linux 三条更新链读取的 size 与上表一致。Release 的 `SHA256SUMS` 共 14 行，与本地逐条核对 0 不符。

Windows 两包未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者；macOS 包为 ad-hoc 签名、未公证。
