# Renomio 1.3.8

发布日期：2026-11-30

这是 `1.3.7` 的补丁版：修掉 4 处「预览说的和实际做的不一样」的问题——预览把会被判冲突的行当成「源已腾空」、快照/演示态重算漏传一半预览选项、手填名在列表变动后残留、`<IF:>` 条件里的 `>`/`<` 运算符不可用。安装后原有设置、规则链、方案与撤销历史均保留。

## 本版变更

### 预览冲突判断改成收敛计算，不再放行会撞车的行

收尾时「本批哪些源会被移走」原先一次性收集：所有勾选换名的行都算。但被判成冲突的行根本不会移动，它的源文件仍留在磁盘上，于是别的行以它为目标的航被误判为可执行，界面显示可执行、真正执行时报「目标已存在」。

两条可复现场景（本版均已有回归用例）：

- `a.txt→same.txt`、`c.txt→same.txt`（c 判重名冲突）、`d.txt→c.txt`：此前 d 显示可执行，现在 d 判冲突；
- `a.txt→b.txt`、`b.txt→d.txt` 且 `d.txt` 已在磁盘：此前 a 显示可执行，现在 a 判冲突。

实现上改为单调收敛：每轮用「当前仍会执行」的行重建腾空集合，冲突只会越判越多，最多 total 轮即稳定；合法的换位链条（`a→b`、`b→c`，c 空闲）仍然全绿，不会被误判。

### 快照与演示态重算改用同一份预览选项

快照记录的是「源路径 → 目标名」，此前这条链路上重算预览时只传了 10 个字段，漏了「非法字符自动替换」「名称长度上限 / 超长截断」「空名备用名」「跳过系统/隐藏文件」「手填名」。一旦用户开了这些设置，快照里写的目标名和真正写盘的名字不一致，回滚时找不到文件或还原成错名。

本版在 `lib/preview.ts` 增加 `previewOptionsFrom()` 作为唯一来源，界面预览（`usePreview`）、执行后重算、快照生成三处共用同一份拼装逻辑与默认值（含空名备用名的本地化默认值），并补了「选项带全」的断言。

### 手填名随列表条目一起清理

`nameOverrides`（路径 → 手填名）此前只在「清空名字」时删除：清空列表、移除选中行、按筛选移除、改名成功换路径都不会回收，后果是清空列表后重新拖入同路径文件会凭空带回旧名字，映射也会无限增长。

本版在清单变动处统一剪枝（`lib/overrides.ts` 的 `pruneOverrides`）：清空列表直接置空，移除行/筛选后按剩余路径保留，执行改名成功后按被应用行的源路径删除；无变化时返回原对象，避免无意义的整体重算。

### `<IF:条件|真|假>` 真正支持 `>` 与 `<`

文档一直承诺条件运算符支持 `=` `!=` `>` `>=` `<` `<=` 与单词形式 `eq ne gt ge lt le`，但旧实现用「尖括号计数」找标签结束，运算符本身被当成收尾：

- `<IF:#>3|多|少>` 被截成条件 `#`，规则卡片报「条件无效」、整列标红（假错误）；
- `<IF:#<3|少|多>` 让计数永不闭合，整段退化成字面量，最后以「非法字符」告终。

本版改为按语法解析：先读左操作数、运算符、右操作数，再 tag-aware 扫描两个分支（分支内可嵌变量与嵌套 `<IF>`）；条件左侧写 `<EXT>` 与 `EXT` 等价；语法不通但仍写成标签的（如缺运算符）继续报「条件无效」而不是「非法字符」，未知变量仍按设计报错。

## 产物

本版三平台产物由 tag CI `46367096478` 构建，带 updater `.sig`；完整 SHA-256 见同 Release 的 `SHA256SUMS`。

| 平台 | 文件 | 大小 (B) | SHA-256 |
| --- | --- | ---: | --- |
| Windows | `Renomio_1.3.8_x64-setup.exe` | 3,396,766 | `302CDF68DC8F4617CC87C34E7FA5BADB90AC1B119486D8E3187C15FEA8502B5B` |
| Windows | `Renomio_1.3.8_x64_en-US.msi` | 4,284,416 | `868251A7873CDEC812461B778A567EA4350DE15E0B90F4657207A1316ADC96ED` |
| macOS | `Renomio_1.3.8_aarch64.dmg` | 4,569,245 | `70FB22FF0B329680F14E7375EA13EA03ABDC93D2A7E90E1E8790519411F35838` |
| macOS | `Renomio_1.3.8_arm64.app.zip` | 3,996,093 | `ECA9217ABCA710E5572FD6D2E96E5D46B70F94C530E75CDD064DBBE62838DCE9` |
| macOS | `Renomio.app.tar.gz` | 4,123,250 | `CF35AC40943CD5B007877DC5BE6A02241FF522CE9DED2A07C2B32A44D0B130F1` |
| Linux | `Renomio_1.3.8_amd64.AppImage` | 87,849,464 | `220EAA5F7B2481A026E9469781D99CCFC6477A1CF81B2AB051732CE18B5B0012` |
| Linux | `Renomio_1.3.8_amd64.deb` | 4,380,468 | `328DF3F99CCC878A1CAFB782D6B4CE838EBB10548FC01F3E4D3934C489AF8EEF` |

应用内更新走滚动清单 `latest.json`（Release tag `updates`），其 `version` 已为 `1.3.8`，三平台 `url`/`size`/`signature` 与本表一一对应。

## 验证

- 预览与收尾：`test:preview` 43/43（新增两个冲突收敛场景、三轮链条、合法换位链条、`previewOptionsFrom` 字段带全）
- 元变量模板：`test:vars` 26/26（`>` `<` `>=` `<=` `!=` 与单词运算符、`<EXT>` 左侧、嵌套分支、未知变量仍报错、未闭合按字面保留）
- 手填名清理：`test:overrides` 6/6
- 三皮肤 E2E：488 通过 / 0 失败
- 其余脚本：`test:case` 19、`test:regex` 31、`test:i18n` 25、`tokens:check`、`test:contrast`、`design:parity` 33、`test:css` 0 孤儿、`test:columns` 56、`test:drop` 21、`test:history` 32、`test:del` 77、`test:move` 44、`test:ext` 57、`test:map` 71、`test:filter` 23、`test:encoding` 56、`test:script` 58、`test:codepage` 45、`test:encrypt` 61、`test:meta` 78、`test:iptc` 45、`test:repair` 90、`test:attrbackup` 41、`test:integration` 45、`test:update` 40、`test:ini` 66、`test:platform` 28、`test:datadir` 44 全部通过
- Rust core：`test:core` 全部通过
- 版本校验：`VERSION=1.3.8`，清单 5 处一致

## 安装说明

- Windows 提供 NSIS 与 MSI 两种安装包；NSIS 可选安装范围，MSI 为机器级安装。
- 安装包未做 Authenticode 代码签名，首次运行 Windows SmartScreen 会提示未知发布者。
- macOS 为 ad-hoc 签名、未公证，Gatekeeper 首次打开需手动放行。
- updater 签名已生成，应用内自动更新可用。
- 安装与更新均不会删除 `%APPDATA%\app.renomio.desktop` 下的用户数据。
