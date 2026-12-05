# Renomio 1.5.5 — 文本文件正文批量查找替换

发布日：2026-12-05 ｜ 类型：正式版补丁 ｜ 上一版：1.5.4

## 这一版改了什么

对准清单第 17 项「Office 摘要、PDF 属性、文本编码与内容批量修改」的最后一处空白：文本文件的**正文**批量修改。Office 摘要（5.12）、PDF 属性（5.13）、IPTC 编码（5.15）、文本编码转换（1.1.0 起）此前都已落地，缺的只是「内容」这一侧。

### 检查器拆成「编码 / 内容」两页

- 编码页保持原样：探测、转换、批量转换、单条还原；
- 内容页是新增的**字面量查找 / 替换**：查找、替换为、`全部替换`（关掉只替每个文件的第一处）、预演、执行；
- **预演先行**：预演只算「哪些文件命中、命中几处、字节会变多少」，不落盘、不备份；查找词、替换词、范围、文件集中任何一项改动都会让预演立即失效，执行按钮重新变灰；
- 逐文件结果给「编码 · 命中 · 已替换 · 字节变化 · 回读校验」，每条可单独还原（走既有备份还原通道，进撤销历史）。

### 实现

- **core**：`renomio-core/src/textedit.rs` 新增 `replace()` / `replace_one()` / `replace_inner()`。命中数按 `matches(find).count()` 计；`replaceAll=false` 走 `replacen(…, 1)`；`changed` 以替换后文本是否真变为准（而不是以命中数为准）；`dryRun` 不落盘、不建备份；执行路径 `backup_path()` → `write_atomic()` → 回读解码逐字符比对 → `verify_bom()`（从 `save_inner` 抽出复用，保证 BOM 与写入一致）；
- **Tauri**：新增 `text_replace` 命令（`spawn_blocking`）并加入 `invoke_handler`；
- **界面**：`TextEncodingBody` 顶部加「编码 / 内容」分段控件（复用既有样式，零新增 CSS）；`previewKey` 负责让预演随输入失效；结果区复用 `.text-batch / .text-result` 类；
- **五语种**：zh-CN / zh-TW / en-US / ja-JP / es-ES 各补 22 键。

### 安全边界（刻意做窄）

- **探测出的 GB18030 未确认时拒绝改正文**：换编码猜错还能再转回来，改正文猜错就把内容写坏了；此时要求手动指定源编码；
- 源编码探测为 `unknown`、查找词为空，逐条报错，不跳过、不静默；
- GB18030 无法表示替换字符时整条不写，不留半截文件；
- 不做整段正文编辑器：改行结构不属于改名工具的职责。

## 验证

- `npm run build` 通过；`version:check` 5 处清单一致（1.5.5），MSI ProductVersion 同步。
- 35 个 node 守卫全部 exit=0（含 `test:i18n` 25 / 0、`test:css` 0 孤儿、`test:encoding`、`test:metabatch` 等）。
- `renomio-core` **458 / 0**（textedit 模块 8 / 0，其中 4 条为本版新增）。
- 三套皮肤完整 E2E 各 **554 / 0**，报告 `report-{hig,fluent,material}.md` 随版本提交。
- `design:parity` 45 / 0、`design:render` 通过。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.5.5_x64-setup.exe` | 3,421,361 | `553E7F9A04B57126EC03D44C833B1ECD3E19C75E2E6650019B7B4D2F7989F159` |
| Windows | `Renomio_1.5.5_x64_en-US.msi` | 4,308,992 | `D146203118BEAF45CC226BD3BD9DD7418C4A4FAB4676BBDA661CAC69D94382F9` |
| macOS | `Renomio_1.5.5_aarch64.dmg` | 4,598,962 | `23B2262F1A53B9361ABAD4745D81860DB0132C9D55718015EBA2B0E545340565` |
| macOS | `Renomio_1.5.5_aarch64.app.tar.gz` | 4,153,384 | `641709D2C3239BAEC4046D1CF5F88EDE0B6F1ED63935F2D87E9C5EC2BA8074E9` |
| macOS | `Renomio_1.5.5_arm64.app.zip` | 4,024,335 | `E2AD6A85160184BD1CCFD8E978E0DC6E13A6DF6D6E47070D8F48799D679D7F92` |
| Linux | `Renomio_1.5.5_amd64.AppImage` | 87,861,752 | `40B740C2F73446E810341A510669B6330AE9C20AAA32E559B9E199F519F0C427` |
| Linux | `Renomio_1.5.5_amd64.deb` | 4,405,988 | `A591B07AC44815A78C2B01DC171655BDFEEDAB85B314BA34FD785A2761143B5F` |
| 更新清单 | `latest.json` | 2,064 | `989FACB3833B69D9CA24B774A77C02FE8E0C356714043E1AC5185B11DE4C64ED` |

- 全部由 tag CI `47483120652` 构建（10 个 job 全 success），`SHA256SUMS` 14 行逐条核对一致，GitHub 侧 15 个资产摘要与本地逐一相同。
- 六个 `.sig` 用 `tauri.conf.json` 里的公钥离线复核，**文件签名与全局签名 6/6 通过**，keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `1.5.5` 与实际文件名；macOS 更新归档改名后以 `--app-version 1.5.5` 重签。
- GitHub Release `v1.5.5` 共 **15 个资产**（7 包 + 6 签名 + `latest.json` + `SHA256SUMS`），已标记 latest；`latest.json` 同时覆盖到滚动 channel release `updates`，回读字节哈希与本地逐字节一致。
- 本机（MS-7B18）签名预检构建：NSIS 3,403,797 / MSI 4,284,416，`test:bundle` 全过；与 CI 字节不同属正常，两者各带自己的 `.sig`。

## 边界

- 查找/替换是字面量匹配，不解析正则；要正则改名请用规则链里的正则替换。
- 只改文本类文件；编码探测认不出的文件先转成明确编码再改内容。
- 自动探测出的 GB18030 一律按「未确认」处理，改正文前需手动指定。
- Windows 安装包仍未做 Authenticode 代码签名，SmartScreen 会提示未知发布者；updater `.sig` 已验签。
- macOS 仍为 ad-hoc 签名、不公证，首次打开需右键打开或放行 Gatekeeper。
