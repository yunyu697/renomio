# Renomio 1.6.2 — 对照表能直接吃 CSV，改名能在命令行无头跑

发布日：2026-12-20 ｜ 类型：正式版 ｜ 上一版：1.6.1

两件事：一件把「名字映射」从手抄变成导入，一件把「执行改名」从窗口里搬出来。两条都不动既有界面结构。

## 一、对照表：CSV / TSV 两列直接导入

以前要按对照表改名，只能把旧名新名一行行敲进表格框。现在对照表下面多一个「从 CSV 导入」：

- **认格式**：按首行引号外出现次数最多的字符判分隔符（逗号 / 分号 / 制表符），逗号和 TSV 都能直接吃；RFC 4180 子集——引号里的分隔符与换行不算分隔、`""` 是转义引号、BOM 与 CRLF 都容得下。
- **认表头**：首行两列都像列名（`old`/`new`、`原名`/`新名`、`from`/`to` 等）才当表头跳过；否则第一行就是正经数据，不会被吞掉。
- **转义**：旧名里的 `\` 写成 `\\`、`=` 写成 `\=`、首尾空格写成 `\s`，导入后与手写表格等价，往返不丢字符。
- **不静默毁掉已有内容**：CSV 一列都没有可用行时（只有一列、全是空行、引号没闭合），**现有表格一个字都不动**，只在下面说一句为什么没导入。
- 导入后给一行结果：「已导入 N 行 · 跳过表头 · M 行无法导入」，坏行不阻塞好行。

## 二、命令行：`apply` / `undo` / `dry-run`

`renomio.exe` 现在能直接当命令行工具用：

```text
renomio apply --plan plan.json --dry-run --report dry.json
renomio apply --plan plan.json
renomio undo  --data-dir <dir> --batch <batchId>
```

- **吃的是同一份计划**：`{dataDir, items, options}` 与界面「应用」的入参同形。同一份计划在界面点「应用」和在命令行跑，走**同一条两阶段改名**、写**同一份批次日志**，所以命令行改的名能在界面「操作历史」里撤销，反之亦然。
- **先体检再动手**：`--dry-run` 走 core 的 `preflight`，逐条给 `rename / skip / conflict / invalid`，判定用的是与真执行完全相同的那套校验（非法字符、路径长度、只读、源是否存在、批次内重名）。它**不写盘、不建批次**。
- **退出码能进脚本**：0 成功 / 1 有条目失败 / 2 参数或文件错误 / 3 dry-run 发现阻断项。stdout 每次打一行 JSON，`--report` 另落一份完整明细。
- **路径不必迁就内部实现**：正斜杠、相对路径都收得住（core 的 `\\?\` 长路径前缀不接受 `/`，这一层已统一规范化）。
- **无控制台也能看到输出**：发布构建是窗口程序，CLI 在打印前 `AttachConsole` 挂回调用方控制台。

边界说清楚：CLI **不算规则**。13 类规则（替换 / 编号 / 模板 / 脚本 / 内码 / 加密…）的引擎在前端 TypeScript，Rust 只管执行算好的计划。要在这台机器上批量改名，流程是「别处算好名字 → 生成计划 → `apply`」，而不是「给它一个目录、它自己想规则」。这样做的理由是避免同一份语义在两侧各写一遍、早晚分叉。用法与计划形状见 `docs/CLI.md`。

## 三、判据

1. 对照表 CSV：两列导入后表格恰好两行、不含表头、列表按新映射即时改名（e2e，真喂 `File`）；
2. 对照表 CSV：只有一列时表格内容与导入前逐字相同（e2e）；
3. CLI：`--dry-run` 报出 2 rename / 1 skip 且**磁盘文件未变、批次目录未建**；
4. CLI：`apply` 真改名、`undo` 真还原（`npm run test:cli`，31 条）。

## 四、验证

- `npm run build` 通过；`version:check` 清单一致（1.6.2）。
- `test:csvmap` 42 / 0；`test:map` 71 / 0；`test:i18n` 25 / 0；`test:css` 0 孤儿；`test:preview` 65 / 0；`test:del` 98 / 0；`design:parity` 45 / 0。
- `test:cli` **31 / 0**（真跑 debug 产物：dry-run 计数与不落盘、真改名、真撤销、冲突 exit 3、非法名与缺失源 exit 3、`--report` 可解析、`--help`、未知参数与缺参 exit 2、正斜杠回归）。
- `test:core` 全绿（含新增 `preflight` 相关用例）。
- 三套皮肤完整 E2E 各 **568 通过 / 0 失败**（1.6.1 基线 566，本轮新增 2 条）。
- **打包产物实测**（不是 debug 产物）：把 `Renomio_1.6.2_x64_en-US.msi` 用 `msiexec /a` 解出来（不安装），对里面的 `renomio.exe` 跑完 `--help`（19 行输出）、`--version`（1.6.2）、未知参数（exit 2，stdout JSON + stderr 各一份）、以及「dry-run → apply → undo」三步：2 个文件改成中文名、再整体撤销回原名，退出码 0/0/0。发布构建是窗口程序，这一串证明了 `AttachConsole` 那条路径在实际产物上有效。

## 产物

tag `v1.6.2` 的 CI（run `50536511200`）十 job 一次全绿：`version`、`frontend`、`backend`、`cross-os` × 3（ubuntu / windows / macos）、`bundle-windows`、`bundle-macos`、`bundle-linux`、`bundle-checks`。macOS 的 `Renomio.app.tar.gz` 发布前改名为 `Renomio_1.6.2_aarch64.app.tar.gz`，并按 `--app-version 1.6.2` 重签（签名 trusted comment 绑定「文件名 + 版本」，应用端 `update.rs` 逐字比对）；六个 `.sig` 离线验签 6/6 通过（keyid `a1d8edb60bbc50fd`）。

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.6.2_x64-setup.exe` | 3,437,127 | `CB510F76150CE0EF4D48D6648265FB6BA71EDBC452D73FE9BCA219209A8EB714` |
| Windows MSI | `Renomio_1.6.2_x64_en-US.msi` | 4,329,472 | `2822910A2F8D5A323EE7EA1CB82870CE42187763BCCD1F816502F357EB4CC8E4` |
| macOS dmg | `Renomio_1.6.2_aarch64.dmg` | 4,622,113 | `1679157C206F1532BF91D9DE8B491296FD6EA3C605B918D461D752465E311C37` |
| macOS app.tar.gz | `Renomio_1.6.2_aarch64.app.tar.gz` | 4,172,915 | `AE452A5E01BB0127CF50CDD2B661F643D7307C158D671FAD1682CA438139FDAE` |
| macOS app.zip | `Renomio_1.6.2_arm64.app.zip` | 4,045,322 | `352ECBF4C5F87E9F321E9E01CB6B105315F04D53B95D8C2CC214B386860CC095` |
| Linux AppImage | `Renomio_1.6.2_amd64.AppImage` | 87,886,328 | `3C74314A65C00471007B05F00F25EE6E6DD073CFE45ECC32C751B206D44400AC` |
| Linux deb | `Renomio_1.6.2_amd64.deb` | 4,425,894 | `7113B32E67F3B77D6A7BD4460E7BD8485788E057F07FF3E0A6CDF9702B388A7B` |

Release `v1.6.2` 共 16 个资产（11 产物、6 `.sig` 计在产物内、`Renomio_1.6.2_arm64.app.zip`、`latest.json` 2,265 字节、`SHA256SUMS` 15 行、发布说明 md），非草稿、非预发布、已置 latest。

**更新通道**：`gh release upload updates latest.json --clobber` 已执行，等 CDN 缓存翻新后实测 `https://github.com/yunyu697/renomio/releases/download/updates/latest.json` 返回 HTTP 200 / 2,265 字节 / `version = 1.6.2`，三平台 `windows-x86_64`、`darwin-aarch64`、`linux-x86_64` 齐全。