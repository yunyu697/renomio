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
| Windows | `Renomio_1.5.5_x64-setup.exe` | 待回填 | 待回填 |
| Windows | `Renomio_1.5.5_x64_en-US.msi` | 待回填 | 待回填 |
| macOS | `Renomio_1.5.5_aarch64.dmg` | 待回填 | 待回填 |
| macOS | `Renomio_1.5.5_aarch64.app.tar.gz` | 待回填 | 待回填 |
| macOS | `Renomio_1.5.5_arm64.app.zip` | 待回填 | 待回填 |
| Linux | `Renomio_1.5.5_amd64.AppImage` | 待回填 | 待回填 |
| Linux | `Renomio_1.5.5_amd64.deb` | 待回填 | 待回填 |
| 更新清单 | `latest.json` | 待回填 | 待回填 |

## 边界

- 查找/替换是字面量匹配，不解析正则；要正则改名请用规则链里的正则替换。
- 只改文本类文件；编码探测认不出的文件先转成明确编码再改内容。
- 自动探测出的 GB18030 一律按「未确认」处理，改正文前需手动指定。
- Windows 安装包仍未做 Authenticode 代码签名，SmartScreen 会提示未知发布者；updater `.sig` 已验签。
- macOS 仍为 ad-hoc 签名、不公证，首次打开需右键打开或放行 Gatekeeper。
