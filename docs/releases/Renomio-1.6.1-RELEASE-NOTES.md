# Renomio 1.6.1 — 自查剩余 12 条收口：底栏不再复读、页签看得见选中、提示条不再压弹窗

发布日：2026-12-18 ｜ 类型：正式版 ｜ 上一版：1.6.0

1.6.0 修掉了自查清单里最要紧的四条（导出入口、规则链常驻、命令条按下态、判据假绿），这一版把 `audit-ledger.md` 里剩下的十二个 open 项一次收完。清单来源与方法见 `docs/界面自查-2026-12-18.md`。

## 一、底栏：一句话只说一件事

- **冲突时不再报两遍数**（A-04）：原来左边写「先解决 2 个冲突的重名」，右边再挂一个红色的「2 冲突」。现在数字只由右侧 chip 说，左边只讲下一步做什么。`nextStep` 增加 `key` 字段，底栏分支不再靠文案猜身份。
- **「下一步」整句不再被裁断**（A-07）：`.next-step` 的 `max-width: 46ch` 换成 `flex: 0 1 auto`，选择区吃满剩余宽度；英文两条长句（`next.brokenRule`、`next.conflict`）一并改短。判据新增「内容宽度 ≤ 可视宽度」。
- **规则链提示不再和底栏复读**（A-14）：两者说的是同一件事时，右缘提示既不显示也不启动 9 秒计时（`EdgeHint` 新增 `suppress`）。

## 二、列表与规则卡

- **窄窗列表头只收「N 个对象」**（A-05）：原来整块 `display:none`，把「8 可执行」也一起藏了——而窄窗里最要紧的恰好是那个数。现在拆成 `.ls-total` / `.ls-ready`，三皮肤窄窗只藏前者。
- **规则名不再被 312px 切掉**（A-06）：`nowrap + ellipsis` 改两行 `line-clamp` + `overflow-wrap:anywhere`，规则错误文本同样允许任意断词；英文占位符缩短成 `From the start` / `To the end`。

## 三、视觉层级与语义色

- **EXIF 保护块不再假装「已成功」**（A-09）：「保护元数据」是默认状态、不是操作结果，原来用 success 底色 + success 文字，读起来像刚刚成功过。改中性面 + 常规描边 + 次级文字。
- **页签选中看得见**（A-13）：选中态底色与容器的对比只有 1.06:1，等于没选中。改为主色 20% 混合面 + 34% 主色内描边。
- **筛选触发件有可见面**（A-15）：原来只有悬停才显出按钮，静息态像一段普通文字。补 surface 底 + 1px 边，图标改 `currentColor`。
- **提示条不再压住弹窗**（A-08）：`Toast` 用 MutationObserver 观察是否有弹窗打开，命中就在 `documentElement` 上打 `data-toast-over-modal`，提示条改走顶部一行、弹窗整体下移让位。不靠抢 z-index，所以弹窗里的按钮不会突然点不到。

## 四、间距与操作记录

- **21 处内联 margin 收进令牌**（A-11）：`.stack-field`（字段间 12）/ `.inline-gap`（控件间 8）/ `.push-right` / `.kv-gap`（6）四个类，散在 `Drawer` / `OpsBodies` / `RuleEditor` 里的 `marginTop:8|9|10` 全部收口。原 9px / 10px 不在间距阶梯上，按 DPP「不得引入阶梯外新值」统一到字段间 12。同时删掉随之变成孤儿的 `.cnt` 选择器（`test:css` 抓到）。
- **操作记录一行只说一遍状态**（A-12）：删掉行尾 `batch-1` 尾巴列（对用户没有信息量），batch id 移到第一行 `title`；撤销态原来在 `.when` 里再复述一次，现在只在徽章上说，另给一句原因。

## 五、文案

- **A-16**：五语清掉「上膛 / 落盘 / 已上膛 / armed / writes」这类内部黑话，改成人话（「已进入确认态：6 秒内不点就自动退回」）。

## 六、顺带修掉的一个真回归

统一给 `.drawer-note` 加上间距后，HIG 的 E2E 立刻红了一条「系统集成：状态行与按钮同行」。原因是这个类名同时用在两种位置：设置分区里**独占一行的说明块**（该有上间距），和**行内状态文字**（「资源管理器右键菜单」那一行的状态 span，有上间距就会和按钮错行）。现在基础类只给排版，间距只给 `.settings-section > .drawer-note` 这一种位置。

## 七、判据

新增三条，全部是为了让这轮修的东西以后不会再退化：

1. 冲突时底栏不把同一个数字说两遍（chip 报数，`next-step` 里不出现 chip 的数字）；
2. 底栏「下一步」`scrollWidth ≤ clientWidth`（整句不被省略号吃掉）；
3. 窄窗 1100×640 下列表头「可执行」仍在，只收掉「N 个对象」。

历史窗三处撤销态断言改为「只在徽章上说一次」口径（`chip` 含「已撤销」、`state` 不含、`reason` 有一句解释、整行只出现一次「已撤销」）；记录窗的提示条断言由「不预留侧栏空间」改为「走顶部让位、与弹窗矩形不相交」。

## 八、验证

- `npm run build` 通过；`version:check` 清单一致（1.6.1）。
- `test:css` 0 孤儿选择器；`test:i18n` 25 / 0；`test:preview` 65 / 0；`test:del` 98 / 0；`design:parity` 45 / 0。
- 三套皮肤完整 E2E 各 **566 通过 / 0 失败**（1.6.0 基线 563，本轮新增 3 条）。
- 一次 Fluent 首跑出现过 2 条红（右缘提示线的动画中间态被采样到），复跑即绿，已按「判据健康度」记入台账，未改判据阈值。

## 产物

tag `v1.6.1` 的 CI（run `50292496519`）十 job 一次全绿：`version`、`frontend`、`backend`、`cross-os` × 3（ubuntu / windows / macos）、`bundle-windows`、`bundle-macos`、`bundle-linux`、`bundle-checks`。macOS 的 `Renomio.app.tar.gz` 发布前改名为 `Renomio_1.6.1_aarch64.app.tar.gz`，并按 `--app-version 1.6.1` 重签（签名 trusted comment 绑定「文件名 + 版本」，应用端 `update.rs` 逐字比对）；六个 `.sig` 离线验签 6/6 通过（keyid `a1d8edb60bbc50fd`）。

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.6.1_x64-setup.exe` | 3,419,476 | `24917F369D49B0F370DD321A45A720126263B27099EA03009734DEF87B5D30A6` |
| Windows MSI | `Renomio_1.6.1_x64_en-US.msi` | 4,308,992 | `3C231481F4945E09A64D28160AEF2A1547BB63AF7EAA553E3D27928C7264AC81` |
| macOS dmg | `Renomio_1.6.1_aarch64.dmg` | 4,600,376 | `D1BE4D04362DBB71FE1CEE13F0B878FBC898B4DB4A0A8FC561145DE1FAD47C2A` |
| macOS app.tar.gz | `Renomio_1.6.1_aarch64.app.tar.gz` | 4,153,833 | `A0F8A20F6B0DD3556D0591339EBA393113D2DE133D44A8702B5C8BD23127E248` |
| macOS app.zip | `Renomio_1.6.1_arm64.app.zip` | 4,024,836 | `5B44AC8C0D097BCF48FA902A59C958C2087446FCEC8F194D64B1F40CFD562CFB` |
| Linux AppImage | `Renomio_1.6.1_amd64.AppImage` | 87,865,848 | `27CB50ECA51D8CC2A29B16DCE74E320EA90C6C019E88B737CA7EB90092BABB29` |
| Linux deb | `Renomio_1.6.1_amd64.deb` | 4,405,330 | `38DEAEE8D01C363A4C7EA099EAD4C8B7F7383A97C3AF8A79019EEC606726A24E` |

Release `v1.6.1` 共 16 个资产（12 产物 + 6 `.sig` 中的一部分计在产物内、`latest.json` 2,164 字节、`SHA256SUMS` 15 行、发布说明 md），非草稿、非预发布、已置 latest。

**更新通道（本版补上的一步）**：客户端 `update.rs` 读的清单是硬编码的
`https://github.com/yunyu697/renomio/releases/download/updates/latest.json`，即 tag 名为 `updates` 的那个滚动 Release，与本版 Release 自己的 `latest.json` 不是同一个东西。1.6.0 发版时只核验了 `releases/latest/download/latest.json`（它确实指向 1.6.0），但 `updates` 通道里的清单一直停在 1.5.10（2026-12-13），**因此从 1.6.0 起应用内「检查更新」检查不到任何新版**。本版已 `gh release upload updates latest.json --clobber`，并确认该 URL（含不带缓存参数的请求）返回 `version: 1.6.1`。