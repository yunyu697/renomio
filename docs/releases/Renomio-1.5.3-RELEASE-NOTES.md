# Renomio 1.5.3 — 检查器逐规则归因、批量元数据写回、三皮肤徽标按官方 kit 收口

发布日：2026-12-05 ｜ 类型：正式版补丁 ｜ 上一版：1.5.2

## 这一版改了什么

三块：检查器多一个「归因」页签、批量元数据写回在混合格式下真正可用、三套皮肤的徽标数值从自拟改成官方 Design Kit 实测值。

### 检查器第七段：逐规则归因

点开一行，能看到规则链里每条规则各改了什么、哪条没命中。此前只给「原名 → 新名」的最终结果，改错了只能逐条关规则试。

- **数据层**：`ApplyTraceStep` 定义在 `lib/types.ts`（避免 rules↔types 循环引用），`applyRules` 在循环尾统一埋点——未启用、报错的规则记 `changed=false` 但不丢步，编号规则命中排除列表、目录的扩展名规则也如实记「未命中」。
- **阈值**：`TRACE_MAX_SELECTED = 2000` / `TRACE_MAX_RULES = 24`，按**已勾选文件数**判断而不是总条目数；超限不静默，面板直接写降级原因。
- **界面**：步骤列表给「原名 → 新名」与「N 条规则 · M 条命中」，每步带序号、规则摘要、主体/扩展名 before→after、未命中标记；`data-changed` 同时供样式与断言用。
- **三皮肤各自数值**：行高 24 / 32 / 36，圆角 6 / 4 / 12，序号 16 圆 / 20 方 / 22 胶囊；命中行分别是 success-weak + 绿序号、surface-2 + 2px 强调色左条、accent-weak + accent 实心序号。数值源 `app/design/inspector-trace.tokens.json`，E2E 直接读令牌，用例不写像素；正文高度按内容自适应，上限 `min(216 / 272 / 304, 46vh)`。

### 批量元数据写回

多选后「详情」打开的是批量编辑器，逐文件读取、一次提交。此前「多选时能不能用」是模糊的——`openMetaEditor` 早就收全部路径，真正的缺口在混合格式：

- **支持度从布尔改三态**（full / partial / none）：partial 仍可勾选，提交时**按文件裁剪字段**，每个请求只带该文件真支持的字段。核心不变量：请求里的字段必须在该文件 `supportedFields` 内，否则后端整文件拒绝。
- **「勾了但没填值」不再静默清空**：空值 + 手动编辑 = 明确清空；空值 + 未编辑 + 各文件值不一致 = `pending`，不写入并在行内标「未填值」，操作栏给汇总。旧版这条路径会把所有文件写成空串，是数据破坏。
- **未改动单独归类**：没有任何可落地字段的文件不发请求、不生成 `.bak`，结果区给「成功 · 失败 · 未改动（共 N）」和未改动清单。
- 读取改 8 路并发、每 4 个回报进度（`READ_CONCURRENCY = 8`），替换原先 `Promise.allSettled` 一次性打满 IPC。
- 实现分层：`src/lib/metaBatch.ts` 只做纯函数规划（`fieldSupport` / `planMetaBatch` / `summarizeMetaBatch` / `mixedFields`），`MetaEditDialog.tsx` 只接线。

### 设计合规收口：三皮肤徽标按官方 kit 实测

上一版只把三套官方 Design Kit 解包、登记节点号，数值仍是自拟。这一版按实测改实现：

- **Fluent 2**：收敛到 Badge/Small 实测 **16 高 / 4 圆角 / 10 字号 / 2 内距**，行高 14，结果区/未改动/待填写提示字号 11→10。此前 2 圆角、11 字号属「声称 Fluent、数值自拟」，按 DPP-1.0 属冒用规范名，必须改值。
- **HIG**：字号从 9.5 / 10.5 收到 kit 仅有的一级 **10**，徽标高 14→16、圆角保持 4。HIG kit 没有「带计数的徽标容器」这一形态，按 §7.2 记偏离 **D-HIG-01**；检查器内嵌的紧凑档（12/9/3）记 **D-HIG-02**。
- **Material 3**：徽标圆角从满圆 999 收到 chip 实测 **8**，18dp 高与内距 8 保留（chip 没有这个高度档），记 **D-M3-01**。
- 令牌 `meta-batch.tokens.json` 升 **v3**，`source.status` 从 `pending-baseline` 转 **`active`**，`delta` 逐条标「已改 / 偏离编号」；`DEVIATIONS.md` 新增「规范未覆盖」小节（三条，含 kit 节点 id）；`meta-batch-spec.md` 的头部状态与 §0.2 / §0.3 / §5 / §8 / §9 同步。
- 三套是各自按规范独立重建的数值，不是同一套骨架换色；HIG 与 M3 属「有编号的偏离」，不等于完全对齐。

## 验证

- `npm run build` 通过；`version:check` 5 处清单一致（1.5.3）。
- 三套皮肤完整 E2E 各 **542 / 0**（1.5.2 的 533 → 归因 +5 → 批量再 +4）。几何断言直接打印实测与期望：HIG `16 / 4 / 10`、Fluent `16 / 4 / 10 / 内距 2`、M3 `18 / 8 / 11`。
- `test:trace` 14 / 0；`test:metabatch` 36 / 0；`test:preview` 54 / 0；`test:i18n` 25 / 0；`test:css` 0 孤儿；`renomio-core` 450 / 0。
- `design:audit` 通过：三皮肤全量几何对照在同一浏览器里跑，`design-contract.json` 未被改写（合同基线未动）。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.5.3_x64-setup.exe` | 3,408,132 | `70C7061BF5C8E3E43692CB68BA2F4EE5A70B0A4BC19472A6B1869FFCD92753FB` |
| Windows | `Renomio_1.5.3_x64_en-US.msi` | 4,292,608 | `729FECDCC4EAF818DB441F003282B2571B4AEF6593A5B804C74723E2F988F408` |
| macOS | `Renomio_1.5.3_aarch64.dmg` | 4,583,473 | `8561451479B1F6E9FB8F0CAF530714C49C14F3D91B44EC24BA0834A3AC48276D` |
| macOS | `Renomio_1.5.3_aarch64.app.tar.gz` | 4,136,394 | `F8BAFEB31E0E1D4534E303E0C6D056DDDB4F8F1FEFE8737C5D788C6465931C6E` |
| macOS | `Renomio_1.5.3_arm64.app.zip` | 4,009,972 | `069B62A35F0C1C2B6EC15F4D78C4F3A3A8E80C72E0E10EA7802B58039F0E1AAD` |
| Linux | `Renomio_1.5.3_amd64.AppImage` | 87,853,560 | `7FA4B435A15133467737C4586789023DF2ED7E6364EC1B8DE6681385BF378064` |
| Linux | `Renomio_1.5.3_amd64.deb` | 4,387,196 | `CD5F3AD1297F85923CAFA2783950F9E2447D36A7255CD81B0BA7463FD0BB6A0F` |
| 更新清单 | `latest.json` | 2,075 | `03C5AE96602CF3B8660093C43568E20D158A71938E02FE55C55D33947A92F6A7` |

- 全部由 tag CI `47422773162` 构建（10 个 job 全 success），`SHA256SUMS` 14 行逐条核对一致。
- 六个 `.sig` 用 `tauri.conf.json` 里的公钥离线复核，**文件签名与全局签名 6/6 通过**，keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `1.5.3` 与实际文件名；macOS 更新归档改名后以 `--app-version 1.5.3` 重签。
- GitHub Release `v1.5.3` 共 **15 个资产**（7 包 + 6 签名 + `latest.json` + `SHA256SUMS`），已标记 latest；`latest.json` 同时覆盖到滚动 channel release `updates`，回读 version `1.5.3`、字节哈希与本地逐字节一致。
- 本机（MS-7B18）签名预检构建：NSIS 3,389,296 / MSI 4,268,032，`test:bundle` 全过；与 CI 字节不同属正常，两者各带自己的 `.sig`。

## 边界

- 归因阈值（2000 文件 / 24 规则）是工程取值，不是规范值；超限会给明确提示而不是静默降级。
- 批量写回仍受后端字段白名单约束：不支持的格式整文件拒绝，界面只对可写文件发请求。
- HIG 与 M3 的徽标容器形态是项目自定并已登记偏离，与 kit 不存在一一对应；Fluent 已完全按 kit 数值。
- Windows 安装包仍未做 Authenticode 代码签名，SmartScreen 会提示未知发布者；updater `.sig` 已验签。
- macOS 仍为 ad-hoc 签名、不公证，首次打开需右键打开或放行 Gatekeeper。
