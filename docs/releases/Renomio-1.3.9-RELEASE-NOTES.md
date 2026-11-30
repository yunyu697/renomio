# Renomio 1.3.9

发布日期：2026-11-30

这是 `1.3.8` 的补丁版：修掉 2 类「预览放过、执行失败」与「改名用旧数据」的问题——父文件夹与子项同批改名时预览全绿但执行必然失败、文件被外部改动或元数据写回后嗅探/元数据/哈希缓存不失效导致按旧内容取名。安装后原有设置、规则链、方案与撤销历史均保留。

## 本版变更

### 父文件夹与子项同批改名：预览提前拦下子项

「添加文件夹（勾选包含文件夹）」会把目录本身和它里面的文件一起放进列表。若目录改了名、里面某个子项也改了名，此前预览显示两行都可执行，实际执行必失败：core 先把所有源挪到临时名，再把父目录改走，子项随后的源路径与临时路径都落在已改名的旧路径下，一步都走不下去。

场景（本版已有回归用例）：

- `photos → albums` 与 `photos\a.txt → b.txt` 同批勾选：此前两行都显示可执行，现在目录可执行、子项判「所在文件夹本批次改名」并禁止执行；
- 孙项（`photos\sub\deep.txt`）同样被拦；
- 目录本身被判冲突（目标已存在）时不连带拦子项——目录不动，子项照常可改；
- 目录未勾选时子项照常执行。

判定按归一化路径做前缀匹配（Windows/macOS 折叠大小写、统一分隔符），并与「目标已存在」一起做单调收敛，避免两件事互相影响后漏判。

### 外部改动与元数据写回后，按路径的缓存真正失效

以路径为键的嗅探扩展名（`sniffTypes`）、元数据字段（`metaFields`）、内容哈希（`fileFacts`）此前只增不减：

- 文件被外部改过、再次拖进列表（同路径就地更新大小/时间）时，仍用旧的嗅探结果和旧哈希取名——`<CRC32>`/`<MD5>` 会把旧值写进文件名，「扩展名智能分析」也会按旧格式改；
- 在属性弹窗里写入元数据后，文件内容已变，但字段快照与哈希不刷新；
- 清空列表后重新加入同路径文件，缓存残留。

本版新增 `lib/pathCache.ts` 的 `dropPathKeys()`（按平台归一化后比较路径，未命中时返回原对象），并在三处接入：重新加入/就地更新文件时失效对应路径、元数据写回刷新后失效、清空列表时把三张缓存与磁盘存在性检查一起归零。

## 产物

本版三平台产物由 tag CI `46371763777` 构建，带 updater `.sig`；完整 SHA-256 见同 Release 的 `SHA256SUMS`。

| 平台 | 文件 | 大小 (B) | SHA-256 |
| --- | --- | ---: | --- |
| Windows | `Renomio_1.3.9_x64-setup.exe` | 3,399,434 | `5BA81F75C7A583ACA92D2A5C0BDA2DB5EA251A330C2C8B9D92374C3518047DDD` |
| Windows | `Renomio_1.3.9_x64_en-US.msi` | 4,284,416 | `921AF8229AFDA101F33291B6FE34F1F2E657A5C51F977B679CDB4FAD2F9A34BD` |
| macOS | `Renomio_1.3.9_aarch64.dmg` | 4,569,651 | `03FD181E0927DE8BAC78AFCD877E73AF37E4A7AB12CE0BF99441727FF8ADAA8B` |
| macOS | `Renomio_1.3.9_arm64.app.zip` | 3,996,533 | `27FA565CAB81D9DC0BCE4D6FBAF0F3ED677D96F0B552C013E136B880AAE18898` |
| macOS | `Renomio.app.tar.gz` | 4,123,961 | `3AD102A391B8C1BFBBD107A39AE0658CAB0BD85C274B030A3BEAB082779EADB8` |
| Linux | `Renomio_1.3.9_amd64.AppImage` | 87,849,464 | `2186C0900201ADC01C750BE31999200BDC24866E1B5578B0D38470CF1BF6C3D7` |
| Linux | `Renomio_1.3.9_amd64.deb` | 4,380,892 | `8E6B80D6EA7FB9FAE190197EF05C0A36AB3F1177C924888AEC27B651BADCDFA6` |

应用内更新走滚动清单 `latest.json`（Release tag `updates`），其 `version` 已为 `1.3.9`，三平台 `url`/`size`/`signature` 与本表一一对应。

## 验证

- 预览与收尾：`test:preview` 54/54（新增父目录/孙项/目录冲突/目录未勾选四组场景，随机 300 组仍与朴素参考实现逐条一致）
- 路径缓存：`test:pathcache` 9/9（命中/未命中、Windows 与 macOS 大小写折叠、Linux 大小写敏感、斜杠与反斜杠混用）
- 扩展名接线：`test:ext` 60/60（新增缓存失效接线断言）
- 三皮肤 E2E：488 通过 / 0 失败
- 其余脚本：`test:vars` 26、`test:overrides` 6、`test:case` 19、`test:regex` 31、`test:i18n` 25、`test:contrast`、`test:css` 0 孤儿、`test:columns` 56、`test:drop` 21、`test:history` 32、`test:del` 77、`test:move` 44、`test:map` 71、`test:filter` 23、`test:encoding` 56、`test:script` 58、`test:codepage` 45、`test:encrypt` 61、`test:meta` 78、`test:iptc` 45、`test:repair` 90、`test:attrbackup` 41、`test:integration` 45、`test:update` 40、`test:ini` 66、`test:platform` 28、`test:datadir` 44 全部通过
- Rust core：`test:core` 全部通过
- 版本校验：`VERSION=1.3.9`，清单 5 处一致

## 安装说明

- Windows 提供 NSIS 与 MSI 两种安装包；NSIS 可选安装范围，MSI 为机器级安装。
- 安装包未做 Authenticode 代码签名，首次运行 Windows SmartScreen 会提示未知发布者。
- macOS 为 ad-hoc 签名、未公证，Gatekeeper 首次打开需手动放行。
- updater 签名已生成，应用内自动更新可用。
- 安装与更新均不会删除 `%APPDATA%\app.renomio.desktop` 下的用户数据。
