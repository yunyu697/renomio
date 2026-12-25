# Renomio

MIT License — 见仓库根目录的 [LICENSE](../LICENSE)

跨平台（Windows / macOS / Linux）批量文件更名工具；能力边界与缺口见 [docs/FEATURE-GAP.md](../docs/FEATURE-GAP.md)。产品名 **Renomio**，**曾用名 Rename Studio**（因重名才改名；不是原地升级，迁移方式见「改名与旧版迁移」）。内部 crate 名 `renomio-core`、Cargo/npm 包名 `rename-studio`、本地设置键 `rename-studio.settings`、方案文件 `rename-studio.plan` 均保留不变。

本版聚焦 **P0：可预览、可撤销、不丢文件的安全更名流程**，并落地 **快照**、**P1 第一梯队**（元数据面板（图片 / 音频 / 文档文本字段可写）、方案导入导出、多格式导出（CSV / Excel `.xlsx` / HTML / TSV）、列设置）、**P1 第二梯队**（时间修改、只读/隐藏属性、归类移动）、**权限体验与边界用例**、**五语言界面**。

- 前端：React 19 + TypeScript + Vite 7
- 桌面壳：Tauri 2（Rust）
- 核心：`src-tauri/renomio-core`（无 Tauri 依赖，可单独 `cargo test`）
- 基础层：`packages/foundation`（workspace 包，供后续“格式工厂”等复用）

## 现在能做什么（P0）

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 添加文件 / 文件夹 | ✅ | 系统对话框 + 拖放；递归扫描、跳过符号链接、深度上限 64、去重 |
| 包含隐藏文件 | ✅ | 默认开启；关闭后 Windows 隐藏属性文件与以 `.` 开头的文件都不进入列表，也不递归隐藏目录 |
| 通配符过滤 | ✅ | 保留 / 排除，`*` `?` 语义与 Rust 后端一致；随扫描生效 |
| 规则链 | ✅ | 添加、替换、删除、自动编号、移动字符、大小写、扩展名；可拖拽排序、逐条启停；侧栏固定常驻右侧、宽度不可调（HIG 312 / Fluent 320 / M3 306），一条纵向卡片流；列表与侧栏之间只有间隔槽、不画分隔线 |
| 实时预览 | ✅ | 原名 / 新名差异分段；编号、大小写、随机大小写均稳定可复现 |
| 冲突检测 | ✅ | 批次内重名 + 磁盘已存在（去抖查询）；大小写敏感度按平台 |
| 冲突策略 | ✅ | 跳过（默认）/ 自动后缀 `name (1).ext` / 覆盖（先备份目标） |
| 执行 | ✅ | 先写临时名，两阶段落到目标；支持交换、环形、仅大小写改名 |
| 批次执行进度 | ✅ | 执行期间显示「已处理/总数 · 当前文件名」，分「阶段 A 移至临时名 / 阶段 B 落到目标」两段推进，可点「取消」；取消只在条目边界生效，未落位的条目自动回退原名，已完成条目保留，批次状态记为「已取消」 |
| 撤销 | ✅ | 两阶段回退；批次日志持久化，**重启后仍可撤销**；撤销前核对磁盘现状，目标被外部移动/删除、备份丢失、批次已撤销等情况会在面板中标明原因 |
| 常见警告 | ✅ | 非法字符、Windows 保留名、结尾空格/点、超长路径、只读、重名 |
| 明暗主题 | ✅ | 令牌化，跟随设置；`?theme=dark` 可强制预览深色 |
| 撤销历史面板 | ✅ | 「操作记录」展示每批时间、类型、条目数、成功/跳过/失败、是否可撤销与原因；支持逐批撤销与「撤销到此」多级回退 |
| 快照 | ✅ | 记录「原名 → 新名 + 大小 + 修改时间」映射，默认轻量；勾选「生成校验哈希」才逐条算 SHA-256（流式、可取消、进度约 80ms 节流）。还原**严格只改回原名**：目标已占用 / 文件已变化 / 跨目录 / 路径非法逐条跳过并说明原因，**绝不覆盖**；还原以 `kind=restore` 写入批次日志，可整批撤销。入口在左侧「快照」 |
| 操作记录 / 设置 | ✅ | 环境信息、冲突策略、只读跳过、Windows 安全字符集开关 |

## P1 第一梯队（已实现）

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 元数据面板（文本字段可写） | ✅ | 行内「元数据」按钮；图片 11 字段、音频 10 字段（含歌词）、Office 10 字段（core 7 + app 公司·经理·模板 3）/ PDF 7 字段可读写清空。图片写 XMP，**JPEG 的 IPTC Core 四字段同时写 IPTC-IIM（APP13 8BIM）**，读 IIM 的老软件也能看到；音频按容器写 `USLT` / `LYRICS` / `©lyr`；不支持编辑的格式在面板顶部标注原因并禁用输入 |
| 方案（规则链）导入导出 | ✅ | JSON 带 `schema` / `version` / FNV-1a 校验；导入时校验版本与规则，高版本或不兼容会明确报错并禁用导入；替换现有规则前提示冲突 |
| 多格式导出 | ✅ | 工具栏「导出」菜单提供 CSV / Excel `.xlsx` / HTML / TSV 四种，均含原名、新名、状态、原因：CSV 走 RFC 4180 + BOM；TSV 用 BOM + 制表符；HTML 为独立完整文档（内联样式、暗色适配、HTML 转义）；xlsx 为自写最小合规 OOXML（store-only ZIP + CRC32 + inlineStr，零依赖），冻结表头并预设列宽。桌面端经 `write_bytes_atomic` 原子写入（覆盖前备份），浏览器端回退 Blob 下载 |
| 列设置 | ✅ | 显示 / 隐藏列（至少保留一列）、拖动表头调列宽，均持久化到本地设置 |

写入类文件操作沿用既有安全机制：导出/方案保存走「同目录临时文件 → `sync_all` → 目标已存在则先备份 → 两阶段改名」。

## P1 第二梯队（已实现）

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 时间修改 | ✅ | 批量平移（秒/分/时/天，可为负）、设为固定值或**区间内随机**；访问 / 修改 / 创建时间可分别勾选；勾选后同时把图片 EXIF 拍摄时间写成新的修改时间。平移以文件当前值为基准，**重复执行会累加**；随机值由「路径 + 种子」的 FNV-1a 决定，预览与执行一致。预览逐行显示「原值 → 新值」；先写批次日志并 fsync，再逐条写入；单条失败逐条给出原因；可撤销（EXIF 写入不随撤销回滚） |
| 文件属性 | ✅ | 只读 / 隐藏批量「保持 / 设置 / 清除 / **取反**」，预览「原值 → 新值」。隐藏属性仅 Windows；每次写入把原值记入批次日志，撤销可还原；写失败逐条标注 |
| 归类移动 | ✅ | 按扩展名 / 修改日期（年、年月、年月日）/ 首字母 / 正则捕获组 / **变量模板**移动到子目录；模板支持 `<EXT>/<DATE:yyyy>` 这类多级目录与全部文本元变量，也支持**编号变量** `<#>`（按列表顺序编号，起始 / 步长 / 位数 / 补齐字符可配）、`<<#>>`（整数四则）与 `<IF:#…>`；哈希变量会被明确拒绝，未知变量逐行报错；可保持原相对目录结构；目标目录不存在时自动创建并记录（撤销时清理空目录）；移动不覆盖同名文件；跨盘走「复制 → 逐字节校验 → 删除源」，任一步失败回滚并保留源；整批可撤销 |
| 批次与撤销扩展 | ✅ | 批次日志新增 `kind` 与通用 `ops` 记录（旧批次 JSON 缺省按 rename 处理，保持兼容）；`undo_batch` 按批次类型分派，时间 / 属性 / 移动同样持久化、重启后可撤销 |
| 快捷键与键位窗 | ✅ | 全局快捷键 Ctrl O / Ctrl Shift O / Ctrl K / Ctrl Enter / Ctrl Z；工具条「?」打开键位窗，可逐条录制新组合、冲突检测与恢复默认；绑定写入设置并持久化；录制中 Esc 只取消录制，不关窗。组合键需含 Ctrl 或 Alt |

时间与属性写入不复制整份文件，失败粒度是「单条」；移动跨盘时会先在同目录生成临时副本，校验通过后才落位并删除源。

**EXIF 拍摄时间可写（1.1.0-alpha1）。** 时间面板可勾选「同时写入图片 EXIF 拍摄时间」：先写 EXIF `DateTimeOriginal`（0x9003）/ `DateTime`（0x0132）与 XMP `photoshop:DateCreated`，再写文件系统时间（元数据改写会刷新 mtime，顺序不能反）；沿用属性编辑的 `.bak` 备份与写后校验。EXIF 写入不随批次撤销回滚，撤销只还原文件系统时间。

**1.1.0-alpha5 修 EXIF 子 IFD 写入**：`DateTimeOriginal` 实际落到 `ExifIFD`（0x9003），并与 `ExifIFD:CreateDate`（0x9004）、`IFD0:ModifyDate`（0x0132）、XMP `photoshop:DateCreated` 保持一致；GPS 按 `IFD0 → GPS IFD` 子指针写入并与 XMP 对齐。改型号时按厂商前缀白名单联动 `IFD0:Make` 与 XMP `tiff:Make`（如 `Fujifilm X-T5` → `FUJIFILM`），认不出厂商则保留原 Make、不清空不猜测。

**1.1.0-alpha6 编号增强与元变量表达式**：编号规则支持计数分组（全局 / 每个目录 / 按拍摄时间、相机型号、标题等元数据字段）、排除列表（通配符，命中不占号并在预览标注）、按完整路径取号、序号写入 `USER0`–`USER9`；元变量新增 `<USER0>`、`<<#>>`（等价当前序号）与 `<<#>算式>>` 整数四则、`<IF:条件|真|假>` 条件分支；模板或算式无法求值会显示明确错误、整列预览标红并跳过执行，不会把 `<...>` 原样写进文件名。预览与执行共用同一份取号计划，看到的序号就是写下去的序号。


## 性能（10,000 个文件的真实测量）

压测语料：100 个多级目录 × 100 个文件，混合扩展名（jpg/png/mp3/pdf/txt/docx），含中文名与超长名；生成在系统临时目录，测完整体删除，不写用户目录。

| 环节 | 测量层 | 耗时 |
| --- | --- | --- |
| 扫描 10,000 个文件 | Rust release，真实磁盘 | **956 ms** |
| 磁盘冲突探测（10,000 个目标路径） | Rust release，真实磁盘 | **315 ms** |
| 规则应用 + 预览计算（5 条规则） | 真实 `preview.ts`，Node V8 | **79 ms**（5 次采样均值，p50 78.8 ms） |
| 应用执行（10,000 次两阶段改名） | Rust release，真实磁盘 | 31,119 ms（约 3.1 ms/文件，磁盘 I/O 主导） |
| 撤销执行（10,000 条回退） | Rust release，真实磁盘 | 24,978 ms |
| 前端首屏（扫描 + 预览 + 首屏渲染） | 无头 Edge，真实前端产物 | 4,931 ms → **171–260 ms**（三次实测） |
| 切换一条规则后的预览重算 | 无头 Edge，真实前端产物 | 1,615 ms → **115–124 ms** |
| 首屏实际 DOM 行数 | 无头 Edge，真实前端产物 | 10,011 → **20** |

结论：**预览引擎本身达标**（10k 文件约 79 ms，交互级）；瓶颈在「10k 行全量 DOM 渲染」，而不是规则计算。优化方式是表内虚拟滚动（行数 > 200 时启用，固定 43px 行高、sticky 表头、视窗外多渲染 8 行），小列表仍全量渲染以保持原有行为。优化前后为同一轮无头 E2E 的实测数据。

> 说明：首轮基线曾报 28.8 s，其中约 24 s 来自 mock 后端 `scan_paths` 的 O(n²) 路径查找（测试脚手架问题，非应用耗时）。将 mock 改为路径索引后，基线为 4,931 ms，再启用虚拟滚动降到 171–260 ms（同一脚本三次运行，差异来自系统负载与磁盘缓存）。真实 Rust 扫描为 956 ms。

### 启动耗时（无可见窗口测量）

方法：`scripts/measure-startup.ps1` 用 `CreateDesktop` 创建独立隐藏桌面，再以 `STARTUPINFO.lpDesktop` 启动**从新 MSI 静默解包出的 `renomio.exe`**（即安装包内的同一文件）；进程内 `main` 入口、Tauri `setup`、`show()` 与前端 `performance.now()` 标记统一写入 `%APPDATA%\app.renomio.desktop\logs\startup.log`（TSV，含 epoch 毫秒与相对进程起点的 elapsed）。测量期间不会在当前桌面创建窗口，也不会抢焦点。冷启动在进程启动前删除 WebView2 用户数据目录（脚本记录 `profileAtLaunch=absent` 作为佐证），热启动复用。

同机冷启动 / 热启动各 3 次；单位 ms：

| 轮次 | 进程启动 → 导航开始 | 进程启动 → `show()` | `show()` → 首屏可交互 | 进程启动 → 可交互 |
| --- | --- | --- | --- | --- |
| 冷 1 | 497 | 648 | ≈0（应用已先就绪） | 626 |
| 冷 2 | 520 | 689 | 3 | 692 |
| 冷 3 | 522 | 684 | ≈0 | 660 |
| 热 1 | 546 | 696 | 3 | 699 |
| 热 2 | 577 | 790 | 7 | 797 |
| 热 3 | 467 | 722 | ≈0 | 572 |

- 冷启动：`show()` 中位数 **684 ms**、最大值 **689 ms**；到可交互中位数 660 ms、最大值 692 ms。
- 热启动：`show()` 中位数 **722 ms**、最大值 **790 ms**；到可交互中位数 699 ms、最大值 797 ms。
- 冷/热差异在本轮测量中 **不显著**（0–40 ms，小于轮次间波动）。`profileAtLaunch` 证实冷启动确实在无用户数据目录的状态下启动，本机首次创建该目录未带来此前假设的数百毫秒；上一轮 1.0–1.3 s 的样本是在构建/解包后立即采集，受系统负载与文件缓存影响，不作为对比基线。
- 分段（热 3 样本）：`main` 入口 → WebView2 导航开始 **468 ms**（Tauri/Wry 与 WebView2 环境初始化）；导航 → `DOMContentLoaded` **82 ms**（内嵌资源加载 + 370 KB 主包解析执行）；React 首次 commit **555 ms**；首次 commit 后双 rAF 上报 **581 ms**；Rust `show()` 返回 **723 ms**；可交互标记 **573 ms**（早于 `show()`，窗口出现时内容已渲染，无空白帧）。
- **应用自身 `setup` 只占 2–3 ms**（`Core::new` 仅记录数据目录）。启动期没有同步读配置、枚举目录、加载方案、检查更新或读钥匙串；批次历史改为打开「操作记录」面板时按需加载；StrictMode 的重复 `init` 也已去除。
- 启动白屏（先出空白窗再出界面）：窗口以 `visible: false` 创建，创建时即带 `backgroundColor`；`index.html` 在样式表与 React 之前内联 `html/body` 底色并按本地设置提前定主题；前端等 React 首次 commit 后再过两帧，才通过 `startup_report` 让 Rust 调 `show()`，另备 500 ms（前端）与 5 s（Rust）兜底。本机 6 轮测量全部由 `reveal_raf` 显窗，两处兜底均未触发。
- 启动耗时主体在 Tauri/WebView2 初始化与页面加载，不在业务代码或磁盘枚举。

> 分层说明：`window_show` 由 Rust 侧 `show()` 返回后记录；隐藏桌面上 Chromium 不产出 `first-paint` 计时条目，因此「首帧绘制」用 React 首次 commit 事件 + 双 `requestAnimationFrame` 的 `reveal_raf` 作为代理，未用像素截图验证。`show()` 在隐藏桌面上返回耗时（上报→返回约 140 ms）可能比真实桌面慢，且真实桌面的合成延迟（约 1 帧）需真机确认。

## 九类列表页签（已实现）

主列表顶部固定 9 个页签，不再有 `P1` 空壳；每类都是真实可用的只读视图（归类页签可直接打开移动面板）：

| 页签 | 实际内容 | 数据来源 / 边界 |
| --- | --- | --- |
| 更名列表 | 原名 / 新名 / 状态 / 错误 | 现有预览引擎 |
| 属性列表 | 名称、类型、只读、隐藏、创建 / 修改 / 访问时间、大小、位置 | `read_times` + `read_attrs`；创建时间与隐藏属性在非 Windows 上显示「暂不支持」 |
| 音乐标签 | 标题、艺术家、专辑、年份、音轨、流派、歌词、采样率、时长、码率 | `read_metadata_batch` 的 ID3 / FLAC / M4A 解析；歌词可在元数据面板写入（MP3 `USLT`、FLAC/OGG `LYRICS`、M4A `©lyr`，多行输入用 textarea） |
| 照片信息 | 尺寸、拍摄时间、相机品牌 / 型号、方向、ISO、快门、光圈、焦距、镜头 | EXIF 只读；拍摄时间可在「时间属性」批量写入（含 EXIF 开关），也可在元数据面板单独写入 |
| 图像信息 | 尺寸、标题、描述、关键词、作者、版权、软件、拍摄时间、Headline、By-line Title、Credit、Source（后四项为 IPTC Core） | EXIF 摘要 / XMP；元数据面板可写上述文本字段（**XMP 为主，JPEG 另写 IPTC-IIM**，两者同值） |
| 图像容器参数 | GIF：版本、尺寸、调色板色数、帧数、是否动画、循环次数、注释、逐帧延时总时长；BMP：头部类型、尺寸、扫描方向、位深、压缩方式、DPI、调色板色数；AVIF：尺寸、位深、通道数、alpha 平面、帧数（`avis`）；HEIC/HEIF：尺寸、位深、通道数、色度采样、alpha 平面、旋转、帧数（序列）、EXIF 拍摄时间与相机型号 | `renomio-core/src/image_container.rs`（GIF 块循环 / BMP 信息头 / AVIF 的 ISOBMFF 盒子）与 `renomio-core/src/heif.rs`（HEVC 品牌容器：`meta` 盒 + `iprp` 属性 + `iloc` 取 Exif 项）**只读**解析；读不到就说明原因（截断位置、尺寸未知、位深未知、无 Exif 项），不填默认值 |
| Office 属性 | 标题、主题、作者、最后修改者、修订号、创建 / 修改时间、页数、字数、生成应用 | DOCX `docProps`；旧版二进制 `.doc/.xls/.ppt` 与加密文档逐行标注读取失败 |
| PDF 属性 | 标题、作者、主题、关键词、创建工具、生成器、创建时间、修改时间、页数、加密算法 | 经典 xref 表 / xref 流 / 对象流均可读（含 PNG 预测器与 Flate）；写回支持经典 xref 表与 xref 流（增量节追加经典表 + `/Prev` 指向旧节），Catalog / Info 在对象流也能写回；加密 PDF 只报算法不解密、明确拒写 |
| 文本编码 | 编码、行数、字符数、内容摘要 | 识别 BOM / UTF-8；非 UTF-8（GBK/ANSI）不做静默猜测：Windows 按 GB18030 试探并标「未确认」需人工确认，其余标「未识别」；GB18030 转换依赖 Windows 系统代码页 54936，**仅 Windows 可用**，macOS / Linux 明确返回「不支持」。检查器分「编码 / 内容」两页：编码页可原地转换或另存（`.bak` + 按目标编码回读逐字符校验，多选走批量）；内容页做正文查找替换（先预演、执行前必须预演、保持原编码不偷加 BOM、逐条可还原） |
| 归类 | 当前位置、归类目标目录、依据、状态 | 按扩展名 / 变量模板生成移动预览；按钮直接打开归类移动面板（目标目录自动创建、可撤销） |

批量读取走新命令 `read_metadata_batch`：单条失败只影响该行，不中断整页。

左侧导航同样不再留假入口：

- 「高级规则」插入一条默认勾选正则的替换规则（JS 正则、`$1` 反向引用）；
- 「扩展名」插入扩展名规则；
- 「特定文件类型」跳到照片页签并提示可切换的类型页签；
- 音乐 / 图片 / Office / PDF / 文本编码直接切换到对应页签；
- 「方案与快照」打开方案导出对话框；快照面板可创建/预览/还原（只回原名、冲突跳过、绝不覆盖）。

## 明确的未实现项（不提供假入口）

- IPTC-IIM（APP13/8BIM）：**JPEG 上四个 IPTC Core 字段已双写**（XMP + IIM，`2:105/2:85/2:110/2:115`，非 ASCII 带 `1:90 ESC % G`，改动后丢弃过期 `0x0406` 摘要由 Photoshop 重建）；PNG/WebP/TIFF 无 IIM 载体，四字段仍只写 XMP。字体（TTF/OTF/TTC）**已支持只读**：`name` 表的族名/字形/全名/PostScript 名/版本/设计者/授权、`maxp` 字形数、`head` 设计网格、`OS/2` 字重与斜体，TTC 报集合内字体数；字体名/字形/字体版本可用于「按元数据取名」，写入不做（需重建表校验和）。EXE/DLL（PE）**已支持只读**：位数/目标架构/子系统/编译时间来自 PE 头，文件版本、产品版本、公司名、产品名、文件说明、版权、原始文件名、内部名、商标、注释、私有构建、特殊构建来自 `.rsrc` 的 `VS_VERSIONINFO`（语言表优先 en-US）；文件版本可用于「按元数据取名」，写入不做（需重建资源节与校验和）。APK（Android 安装包）**已支持只读**：ZIP 中央目录 + 二进制 `AndroidManifest.xml`（包名、版本名、版本号、应用名称、最低/目标/编译 SDK、主活动、声明权限、可调试、允许备份、图标资源）与 `resources.arsc` 的 `@string` 资源引用；签名只判断「APK Signing Block（v2/v3）」与 META-INF v1 是否存在、不做校验，版本名可用于「按元数据取名」，写入不做（需重建 ZIP 与签名块）。IPTC 其余标签仍未读写；EXIF 仅支持随「时间属性」批量写拍摄时间。

## 三条文件安全底线

1. **默认只预览**：工具栏“应用更名”先打开确认对话框；只有“确认执行”才写磁盘。
2. **冲突绝不静默覆盖**：默认 `skip`；`overwrite` 也必须显式选择，且目标先移入备份目录。
3. **临时文件 + 原子替换**：所有源先移到唯一临时名，再落到目标；日志 fsync 后才开始改名。
4. 撤销同样两阶段，专门处理**仅大小写**改名（大小写不敏感文件系统需要两段式）。
5. 批次日志落在应用数据目录，进程重启后仍可撤销；未完成的批次在启动后可见并可恢复。

## 窗口 API 权限（自定义标题栏）

标题栏是自绘的（`decorations: false`），最小化 / 最大化 / 关闭按钮调用 `getCurrentWindow().minimize() / toggleMaximize() / close()`。这些命令受 Tauri 2 ACL 管控，**`core:window:default` 不包含写操作权限**：缺少声明时调用会被拒绝，表现为「点了没反应」。

`src-tauri/capabilities/default.json` 必须显式声明：

```json
"permissions": [
  "core:default",
  "dialog:default",
  "core:window:allow-close",
  "core:window:allow-minimize",
  "core:window:allow-toggle-maximize",
  "core:window:allow-start-dragging"
]
```

新增任何窗口写操作（`setTitle`、`setAlwaysOnTop`、`setSize` 等）时，要同步加对应的 `core:window:allow-*`，否则同样静默失败。前端也做了兜底：按钮调用失败会弹错误提示并写 `console.error`，不再吞异常。

## 快速开始

环境要求：

- Node.js ≥ 20（本机验证于 Node 26）
- Rust ≥ 1.77（本机 1.99.1）+ Cargo
- Windows：WebView2 Runtime、VS Build Tools（C++ 桌面开发）
- macOS：Xcode Command Line Tools

```powershell
cd app
npm install
npm run dev          # 浏览器演示模式（不读写磁盘）
npm run tauri dev    # 真实桌面应用
npm run build        # tsc --noEmit + vite build
npm run test:core    # renomio-core 测试：单测 + 真实文件系统回归（202 项）
npm run test:i18n    # 五语种文案守卫：源码引用的每个 key 与 {placeholder} 均须齐全
npm run test:iptc    # IPTC-IIM 守卫：静态断言 + 真实 JPEG 用 Pillow 独立回读 APP13 8BIM（45 条）
npm run test:platform # 平台能力契约守卫：跑 platform_probe 与宿主 OS 逐字段比对（28 条）
npm run test:datadir # 数据目录契约守卫：跑 datadir_probe 覆盖便携/命令行/环境变量/回落五场景（44 条）
npm run test:e2e     # 无头浏览器 E2E（mock 后端，不启动 GUI 窗口）
npm run test:bundle  # 打包合规检查：读实际 MSI 数据库 + 生成脚本，28 条断言（离线 14 + 产物 14，不弹 UAC）
```

发布构建与签名见 [../docs/签名与打包流程.md](../docs/签名与打包流程.md)。

## 样本库与验证

```powershell
# 生成可重复样本库（中文、emoji、0 字节、只读、冲突候选、深层嵌套、>260 超长路径）
npm run test:corpus

# 独占句柄锁定样本，验证“被占用文件”不会丢数据
powershell -ExecutionPolicy Bypass -File scripts/hold-lock.ps1 -Seconds 90
```

`npm run test:corpus -- --dir D:\样本 --clean` 可指定目录。生成的 `_manifest.json` 列出全部样本与用途。

P0 阶段的真实跑测记录已归档：[../docs/archive/P0-完成度与验证说明.md](../docs/archive/P0-完成度与验证说明.md)。当前验证口径见 [../docs/FEATURE-GAP.md](../docs/FEATURE-GAP.md)。

## 规则语义

按顺序执行，所有规则对“当前文件名（不含目录）”生效，扩展名规则单独作用于扩展名。

| 规则 | 语义 |
| --- | --- |
| 添加 | 直接插入文本（开头 / 扩展名前 / 第 N 个字符，可从末尾数）；或补齐到指定长度 |
| 替换 | 文本替换；可选区分大小写、正则（JS 语法）、仅第 N 处；留空即删除 |
| 删除 | 按位置区间（可「从尾部数」，起点朝词尾延伸）、首尾标记之间（左右标记各可含/不含，两个都空则就地报错）、字符串（整串精确匹配后整段删掉，等价于替换成空：填 `09` 只删连着的 `09`，默认不区分大小写、可切）、字符集（把输入当字符集合逐个删或只保留）、修剪首尾（默认剪空白，也可自定义修剪字符集，只动两端不动中间） |
| 编号 | `<#>` 替换为序号；起始（默认 1，可设为 0）、步长、位数、补位字符；可按目录分组、仅统计勾选行；按扫描顺序取号 |
| 移动 | 从第 N 个字符起取 K 个，移动到指定位置（支持从末尾数） |
| 大小写 | 小写 / 大写 / 词首 / 句首 / 反转 / 随机（稳定种子） |
| 扩展名 | 大小写、替换、添加（扩展名前/后）、用序号作扩展名、删除 |
| 对照表 | 一行一条「旧=新」，单遍最长匹配、插入的新词不再扫描；只改文件名主干 |
| 编码转换 | NFC / NFD / NFKC / NFKD 规范化，全角 ↔ 半角（只碰 ASCII 与全角空格），UTF-8 乱码修复（严格解码成功才生效，解不动原样返回）；只改主干 |
| 脚本 | 受限表达式（不执行任意 JS）：变量 `name/ext/original/dir/modified/size/u0–u9`，函数 `upper/lower/trim/len/contains/startsWith/endsWith/replace/regex/cut/pad/if/date/time`，算术 / 比较 / 逻辑 / 三元；源 ≤600 字符、token ≤400、嵌套 ≤24，空结果保留原名 |
| 中文内码 | `gbk-fix` 还原「UTF-8 被按 GBK 解码」的乱码（整串可逆才替换）；`to-big5` 简→繁并采用 Big5 用字；`to-gbk` 繁→简；只改主干，Emoji 等原样保留 |

文件夹同样进入规则链；扩展名规则对文件夹无效。

### 脚本表达式（3.13）

脚本规则是一个**受限 DSL**，不会执行任意 JavaScript，也不会访问文件系统或网络。规则按链顺序执行，`name` 是当前主干（前序规则改过之后的值），`original` 是扫描时的原主干；`u0`–`u9` 是前面编号 / 元变量规则捕获的 USER 变量。`if(条件, 真值, 假值)` 惰性求值；`regex(文本, 模式, 替换, flags?)` 的第 4 个参数可传 `i` / `g` 等标志。`+` 两边都是数字才做加法，否则拼串。写错（未知变量、未知函数、参数个数不对、正则非法、数字非法、语法错误）时规则卡就地报错并显示位置或名称，该条规则不参与求值，预览仍用上一步的名字。

### 中文内码（3.13）

- `gbk-fix`：把当前串按 GBK 编回字节，先验证 `iconv.decode(bytes,'gbk') === text`（整串无损），再用严格 UTF-8 解码；任一步失败返回原串。所以正常的 UTF-8 中文、日文、重音名不会被误改。
- `to-big5` / `to-gbk`：OpenCC 简繁转换，分别采用 Big5 / GBK 用字（`简体中文测试` ↔ `簡體中文測試`）。
- 三种模式都只作用于文件名主干；Emoji 与字符集外字符原样保留。旧存档缺或非法 `mode` 回落 `gbk-fix`。

### 文件名加解密（3.13）

只加密文件名主干，扩展名保留；**不加密文件内容、不做 Windows EFS**。`encrypt` 生成带 `rnc1-` 前缀的密文，`decrypt` 用同一口令还原。密文是 `rnc1-` + base64url(IV + AES-256-CBC + HMAC-SHA256 截断)，口令走 PBKDF2-SHA256；同口令同名得到同一密文，预览与撤销稳定，但也意味着相同明文可看出相等。明文上限 140 UTF-8 字节；空口令不执行，错误口令 / 密文被篡改 / 无前缀 / 坏载荷都保留原名。口令会随计划文件保存，别把含口令的计划发给别人。


### 名称元变量

「添加」的插入文本、「替换」的替换文本、「编号」的表达式、「扩展名」的值都支持元变量，可与 `<#>` 组合（如 `<NAME>_<#><DOTEXT>` → `IMG_2048_1.jpg`）。变量名大小写不敏感；未知变量名会直接报错，不会原样写进文件名。

| 变量 | 展开结果 |
| --- | --- |
| `<FILENAME>` | 扫描时的原文件名（**含**扩展名，`IMG_2048.jpg`；目录为整个目录名） |
| `<NAME>` | 扫描时的原文件名（不含扩展名），不随前面的规则变化 |
| `<EXT>` | 原扩展名，**不含点**（`jpg`） |
| `<DOTEXT>` | 原扩展名，**含前导点**（`.jpg`）；无扩展名或目录为空串 |
| `<SUBSTR>` | 原名（不含扩展名）的子串。`<SUBSTR>` 取全部；`<SUBSTR:起>` 从第 1 起的第「起」个字符到末尾；`<SUBSTR:起:长>` 再取「长」个字符。**起为负表示从末尾数**（`-1` 是最后一个字符）。按 Unicode 字符计数（中文/emoji 各算 1），越界自动钳到边界：起始超过末尾为空串、长度超过剩余取到末尾 |
| `<DIFNSUBSTR>` | 原名（不含扩展名）**去掉** `<SUBSTR>` 那段后剩下的部分，参数完全相同。`IMG_2048` 上 `<SUBSTR:5:4>` → `2048`，`<DIFNSUBSTR:5:4>` → `IMG_` |
| `<DIR>` | 所在目录名（根目录为空串） |
| `<DATE>` | 文件**修改时间**的日期，默认 `yyyyMMdd`；`<DATE:yyyy-MM-dd>` 自定义（`yyyy yy MM M dd d HH H mm m ss s`） |
| `<TIME>` | 文件**修改时间**的时间，默认 `HHmmss`；`<TIME:HH-mm-ss>` 自定义 |
| `<SIZE>` | 字节数；`<SIZE:KB>`（B/KB/MB/GB，1024 进制、向下取整）；`<SIZE:KB:6>` 再补零到 6 位 |
| `<CRC32>` / `<MD5>` / `<SHA1>` | 文件内容哈希，小写十六进制（8 / 32 / 40 位） |
| `<USER1>`–`<USER9>` | 设置里的用户变量文本；未设置为空串 |
| `<#>` | 序号，仅「编号」规则表达式可用 |

- `<SUBSTR>/<DIFNSUBSTR>` 只作用于**不含扩展名**的原名（与 `<NAME>` 一致）；需要含扩展名的子串时用 `<FILENAME>` 或把扩展名规则另行组合。
- 哈希按需计算：只有启用的规则引用了哈希变量才会读取文件；单遍流式读取，CRC32/MD5/SHA1 一次算完，同一文件多处引用只读一次。
- 计算期间规则面板显示进度并可取消；未算完的行会显示「正在计算内容哈希…」，不会用空值生成名字。
- 读取失败的文件不会自动重试，会在预览里给出失败原因。

### 名称策略（设置 → 名称安全）

| 设置 | 默认值 | 行为 |
| --- | --- | --- |
| 名称长度上限 | `255`（0 = 平台上限） | 只会收紧，不会突破平台单组件上限；Linux 按字节、其他按字符 |
| 超长处理 | `阻止` | 阻止：预览标红不执行；截断：优先截断主体并保留扩展名，预览标黄 |
| 空名处理 | `阻止` | 阻止：主体与扩展名都为空时标红；备用名：用设置的备用名替换主体（空串/纯空白仍按阻止） |
| 跳过系统/隐藏属性 | `关` | 开启后这类行状态为「不处理」，不参与执行 |
| 自动替换非法字符 | `关`，替换字符 `_` | 开启后把 Windows 非法字符替换为指定字符并提示 |
| 只读跳过 | `关` | 开启后只读文件标黄跳过；关闭时照常尝试改名 |

默认值与旧版行为一致；旧配置缺少这些字段时按上表默认值兜底，升级后不会突变。

**执行顺序 = 扫描顺序**：预览、编号、批次提交都按扫描载入顺序（路径升序、稳定排序）。点击列头只改变显示顺序，不会改变执行顺序；列表工具条上有对应提示。

## 语义确认结果（2026-11-04）

> 逐条的「当前实现 / 建议默认 / 改动影响 / 理由」与落地状态见 [../docs/规则语义确认清单.md](../docs/规则语义确认清单.md)。除下方标注的两条外，其余均保持现状。

1. **编号排序基准**：默认从 1 起，按列表载入顺序（扫描顺序）编号，不随表头排序变化；勾选“仅对勾选行计数”时未勾选行不消耗序号。起始值在规则编辑器可改为 0。
2. **编号表达式**：必须包含 `<#>`；同时支持 `<NAME>/<EXT>/<DATE>/<SIZE>/<CRC32>` 等元变量，未实现原版的算术/条件表达式。
3. **正则方言**：使用 JavaScript 正则（`$1` 反向引用），不是 Delphi/POSIX 语法。
4. **首尾之间删除**：找不到标记时按“无操作”处理，不报错；两个标记都留空时规则卡就地报错（不会把名字整串删空）。
5. **随机大小写**：以文件名 + 规则 ID 为种子，保证预览与执行一致；原版为不可复现随机。
6. **扩展名编号**：把 1..N 作为新扩展名（如 `.1`、`.2`），设计稿未给出更多细节。
7. **超长路径阈值**：Windows 240 告警、macOS 900、Linux 3800；硬上限 Windows 32767（`\\?\` 已绕过 260）、macOS 1024、Linux 4096；单组件 255。
8. **Windows 安全字符集**：跨平台默认开启（`strictWindowsNames`），关闭后仍受各平台自身文件系统限制。
9. **只读文件**：默认尝试改名，失败保留源文件；设置开启“只读跳过”后在预览中标黄并跳过。
10. **备份丢失**：覆盖策略的备份文件若被手动删除，撤销无法还原被覆盖的目标，日志会记录失败。
11. **隐藏文件（已落地）**：新增「包含隐藏文件」开关，默认开启；关闭后 Windows 隐藏属性文件与 `.` 开头文件都不扫描，隐藏目录也不递归。
12. **执行顺序（已明确）**：执行与编号顺序 = 扫描顺序；列头排序只影响显示，不改执行顺序。

## 跨平台差异

- 长路径：Windows 统一加 `\\?\` 前缀（UNC 转 `\\?\UNC\`），macOS/Linux 原样。
- 大小写：Windows/macOS 视为不敏感（NFC + lower 比较），Linux 敏感；启动时用探针文件实测。
- 非法字符：Windows 禁用 `< > : " | ? * / \` 与控制字符；保留名 CON/PRN/AUX/NUL/COM1-9/LPT1-9。
- 路径分隔符与名称长度：由 `renomio-core::platform` 按平台提供，UI 不写死 `\`。
- 隐藏文件：Windows 用 `FILE_ATTRIBUTE_HIDDEN`，macOS/Linux 用前导点；两者都算隐藏，由同一个开关控制。
- 时间/属性写入：创建时间与隐藏属性仅 Windows 可写；其它平台在结果面板逐条提示「不支持」，不影响批次内其它条目。

## 目录结构

```
app/
├─ src/                     React 应用
│  ├─ components/           标题栏、工具栏、导航、文件表、规则链、对话框、抽屉
│  ├─ lib/                  规则引擎、预览、校验、bridge、格式化、通配符
│  ├─ hooks/usePreview.ts   预览缓存 + 磁盘冲突去抖
│  ├─ store.ts              zustand 状态与动作
│  └─ styles/               app.css（设计稿）+ shell.css（应用壳层）
├─ packages/foundation/     可复用基础层（tokens / i18n / settings / queue / logger / updater）
├─ src-tauri/
│  ├─ renomio-core/            Rust 核心（扫描、校验、两阶段改名、时间/属性/移动、日志、撤销）
│  ├─ src/lib.rs            Tauri commands
│  ├─ entitlements.plist    macOS Hardened Runtime 权限
│  └─ tauri.conf.json       窗口 / 打包配置（Windows 目标；macOS / Linux 分别由 tauri.macos.conf.json、tauri.linux.conf.json 覆盖原生标题栏与 targets）
├─ e2e/
│  ├─ run.mjs               无头浏览器 E2E（CDP 驱动 + 断言 + 截图 + 报告）
│  ├─ mock-backend.js       注入页面的内存版 Tauri 后端
│  ├─ report.md             最近一次运行结果
│  └─ screenshots/          各流程截图（本机生成，已加入 .gitignore，不随仓库分发）
├─ scripts/
│  ├─ gen-test-corpus.mjs   真实样本库生成器
│  ├─ hold-lock.ps1         锁定文件
│  └─ sign/                 Windows / macOS 签名与打包脚本
└─ screenshots/             界面截图
```

## 基础层复用（格式工厂等）

`@rename/foundation` 提供：

- `tokens.css` / `tokens.ts`：颜色、字阶、间距、控件高度、面板宽度
- `createI18n`：词条 + 插值，内置中英文通用词条
- `SettingsStore`：版本化、迁移、损坏自愈（备份为 `*.corrupt`）
- `TaskQueue`：串行任务、进度、取消、历史
- `Logger`：环形缓冲、sink、localStorage、崩溃处理器
- `Updater`：状态机 + `UpdateBackend` 接口，默认 `unsupported`

详见 `packages/foundation/README.md`。

## 验证与截图

- 类型检查与前端构建：`npm run build` ✅（日志 `build.log` / `release.log`）
- Rust 核心测试：`npm run test:core` → **449 passed / 0 failed（共 449 项）**（含版本契约 13 条：alpha / RC 数值序、RC 介于 alpha 与正式版、大小写 `rc`/`RC` 解析、RC0/RC01 拒绝；其余为 OOXML / PE / APK / IPTC / 字体 / PDF / HEIF / 图像 / 音频 / OLE / 修复 / INI / 平台 / 数据目录等契约与真实文件系统用例）
- IPTC-IIM 守卫：`npm run test:iptc` → **45 通过 / 0 失败**（静态 28 条 + 真实文件 16 条）：造一张带 EXIF 的 JPEG，用 `metaedit_probe` 走生产写路径（`metaedit::edit`，含备份 + 替换）写入四字段，再用 **Pillow 的 `IptcImagePlugin`（独立实现）** 回读 APP13 8BIM 的 `2:105 / 2:85 / 2:110 / 2:115`，逐字段比对；同时断言非 ASCII 自动带 `1:90 ESC % G`、XMP 同步写入、过期 `0x0406` 摘要被移除、清空单字段与全清（APP13 整段消失）、EXIF Make/Model 与像素哈希不变。CI 在 backend job 装 Pillow 并以 `--require-real` 运行，缺依赖即失败
- 平台能力契约：`npm run test:platform` → **28 通过 / 0 失败**（真跑 `cargo run --example platform_probe` 把平台报告当 JSON 读回，逐字段与本 OS 期望表比对：OS 识别、分隔符、大小写默认、`\\?\` 长路径前缀、路径警告/硬上限、btime 三态与跳过原因、只读位、隐藏·系统·存档的「仅 Windows」边界与原因文案；再断言 CI 的 `cross-os` 矩阵真的覆盖 ubuntu / windows / macos 且跑 core 测试与 `--require-probe`，`.github/workflows/ci.yml` 缺矩阵即失败）。
- 数据目录契约：`npm run test:datadir` → **44 通过 / 0 失败**（真跑 `cargo run --example datadir_probe`，用真实临时目录覆盖 5 个场景：无标记 → 每用户目录、有 `renomio.portable` → `<程序目录>/data`（并真的建出来）、`data` 被同名文件占住 → 回落并写明原因、`--cli` 压过标记、`--env` 压过标记；再跑 4 条命令行解析用例，并断言 Tauri 启动处真的调用 `resolve()`/`parse_cli_args()`、覆盖时走 `migrate::info_skipped` 跳过自动迁移、界面与五语种文案齐全、CI 跑了本脚本）。
- 更新通道：`npm run test:update` → **40 通过 / 0 失败**（真跑 `cargo run --example version_probe`，逐条核对 alpha / RC 序号按数值比较：`alpha9 → alpha13` 必须为 newer、`alpha19 → alpha20` 跨数字位宽、`alpha38 → RC1` 必须为 newer、`RC2 < RC10`、正式版高于任何预发布、同版本不算更新；再静态断言 `update.rs` 只调 `renomio_core::version::is_newer`、`src-tauri` 已移除 `semver` 裸比、CI 在 `cross-os` 三平台都跑契约与本源脚本）。
- 设置文件：`npm run test:ini` → **66 通过 / 0 失败**（真跑 `cargo run --example ini_probe`：整份设置导出后逐键导回一致、手写 .ini（注释 / CRLF / 引号 / 数组 / 嵌套）逐字段核对、6 类坏文件必须带行号报错（重复键 / 键在分节前 / 下标跳号 / 引号未闭合 / 缺等号 / 分节名非法）、同一份设置两次导出字节一致；再接线上断言命令注册、前端只走 core、导入白名单、按钮与五语种文案、CI 两步、文档同源）。
- 数据目录自检与修复：`npm run test:repair` → **90 通过 / 0 失败**（真跑 `cargo run --example repair_probe` 覆盖 12 组场景：干净目录零发现、缺 4 个子目录全部 info 且被重建、坏批次**隔离而不删除**且隔离副本字节不变、空文件 detail 写明「空文件」、id 不符是 warn、坏快照与 id 不符各一码、`rule-history.json` 只认顶层数组/对象、临时文件「刚写不删 / 超 24 小时才删」、孤儿备份只提示、同毫秒重跑幂等、缺根目录被建而根是文件不可修、`check` 全程不写盘、报告键名 camelCase；再接线上断言两条 Tauri 命令与 core 委派、前端桥接与界面按钮、五语种 25 条文案、CI 两步、文档同源）。
- 列宽自适应：`npm run test:columns` → **56 通过 / 0 失败**（用 Node 的类型剥离直接 import `src/lib/columnFit.ts` 后真跑纯函数（宿主机不支持时回落 tsc）：夹取上下界、空样本、pad、超长内容、NaN/Infinity 不产出 `px: NaN`、一次算多列；再断言界面六条分隔线的 testid 与双击自适应、列菜单「自动列宽」、空列表提示、宽度写进 settings、五语种两条文案、CI 一步、文档同源）。
- 跨平台实跑：CI `cross-os` 矩阵（ubuntu-latest / windows-latest / macos-latest）各跑一遍 `tests/platform_contract.rs` + `renomio-core` 全量测试 + 平台守卫——「Windows 可写 btime、Linux 只读、macOS 不支持、非 Windows 属性写入必须显式失败」这些结论因此有实机断言，不只是文档说法。
- 桌面壳编译与测试：`cargo test --manifest-path src-tauri/Cargo.toml` → **19 passed / 1 ignored** ✅（含失败原因归类、旧数据迁移 4 例、用真实 journal 验证迁移后仍可撤销）
- 无头浏览器 E2E：`npm run test:e2e` → **409 通过 / 0 失败** ✅（配置层 + UI 层 + UI 触发的 mock 命令层 + 真实文件脚本汇总（元变量、八规则、智能更名策略、编号高级、条件分支、文件名加解密等）；`PERF=1` 时另加 4 项性能断言），仓库只保留最新一次报告文本 `e2e/report.md` / `e2e/report.json`；截图写入本机 `e2e/screenshots/`（已 `.gitignore`），仓库内不提供截图链接，需要留存请取 CI artifact 或本地文件
- 性能压测：`cargo run --release --example perf_10k`（真实磁盘 10k）+ `node scripts/perf-preview.mjs`（真实规则引擎 10k）+ `PERF=1 npm run test:e2e`（真实前端 10k 渲染），数据见上文「性能」表；测试语料生成在系统临时目录并在结束时删除
- 窗口按钮：E2E 断言点击最小化/最大化/关闭确实调用 `plugin:window|*`，并校验 capability 声明；**真实窗口的关闭 / 最小化 / 最大化已在 Windows 真机由用户手工确认正常（2026-11-04）**。这是用户手工确认，不是脚本断言。
- 拖放：E2E 用 mock 事件链路断言「drag-enter 显示高亮遮罩 → drag-drop 调用扫描命令并新增 2 行 → 松手提示计数」，并断言规则区内部拖拽（无 `Files`）不误触发遮罩；**真实 Explorer 拖放仍需用户在真机拖一次**。
- 撤销历史面板：E2E 覆盖「执行一批 → 面板看到条目（时间/类型/条目数/成功跳过失败/策略）→ 撤销 → 条目变『已撤销』并锁定」，以及「目标文件被外部移动 → 刷新后判定不可撤销并给出原因」；真实磁盘上的同类判定由 Rust 测试 `batch_undo_status_detects_external_changes` 覆盖。
- Windows 安装包：`npm run tauri build` ✅ → NSIS + MSI 两个包（见下方「产物」）；主程序构建产物为 `renomio.exe`。**该轮 NSIS 为 `installMode: "both"`（必然提权），未执行静默安装/卸载**；MSI 用 Windows Installer COM 读取包内 `Property` 表确认 `ALLUSERS = 1`、`ProductName = Renomio`。安装范围的选择页、默认路径、快捷方式/ARP 位置均从生成的 `.nsi` / `.wxs` 静态核验（见「安装范围」）。**未验证：双击/启动后的真实窗口、需要 UAC 的安装与卸载、旧版并存拦截弹窗**（按项目约定不启动带 GUI 或会弹 UAC 的进程）。
- 打包合规检查：`npm run test:bundle` → **28/28 断言 PASS**（[scripts/check-bundle.ps1](scripts/check-bundle.ps1)，只读产物与生成脚本，不弹 UAC、不开窗口）。其中离线组 14 条只读配置与 hooks，产物组 14 条读 MSI 数据库（`ALLUSERS = 1`、`ProductName = Renomio`）、WiX 脚本（`InstallScope="perMachine"`、安装根 `ProgramFiles64Folder`、`INSTALLDIR` 名 `Renomio`、新 `UpgradeCode`、x64 根解析）与 NSIS 双范围（`INSTALLMODE "both"`、`MULTIUSER_PAGE_INSTALLMODE`、`MULTIUSER_USE_PROGRAMFILES64`）。任一条不成立即以非零码退出，并逐条打印不成立的断言名与期望值。
- 界面截图（无头 Edge 渲染，1440×900）：`screenshots/main-light.png`、`screenshots/main-dark.png`
- 静态设计稿入口：`../design/index.html`（主界面）、`rules.html`、`states.html`

### E2E 验证分层（如实说明）

| 层次 | 覆盖 | 说明 |
| --- | --- | --- |
| UI 层已验证 | 554 项 DOM / 可见性 / 截图断言（HIG / Fluent / M3 三皮肤各 554，逐皮肤独立会话） | 无头 Edge 加载真实 `dist` 构建产物，注入 mock Tauri 后端；覆盖添加文件、隐藏文件开关（开/关）、规则编辑与排序、列头排序不改变执行顺序、编号 `start=0`、冲突策略、应用、**批次执行进度条（已处理/总数 + 当前文件名 + 可取消，断言事件随批次推进变化）**、撤销、**撤销历史面板（批次信息 / 撤销后『已撤销』/ 不可撤销原因）**、明暗主题（含首屏浅色断言）、元数据、方案导出/导入/版本不兼容、**多格式导出（CSV / TSV / HTML / `.xlsx`）**、**快照（哈希默认关 / 可选 SHA-256 / 预览跳过已在原名或占用的条目 / 还原绝不覆盖 / 还原批次可撤销 / 删除）**、列显隐与列宽、时间/属性/归类移动面板（预览、逐条结果、撤销）、**归类模板多级目录、编号变量 `<#>`（改起始 / 位数即时重算）与变量拦截**、**快捷键键位窗（录制 / 冲突拒绝 / Esc 分层 / 持久化 / 恢复默认）**、**九类列表页签逐页渲染与关键控件**、**拖放高亮 / 松手计数 / 规则区不误触发**、1100×640@150% DPI 外层无溢出与页签条完整可读（表格内部横向滚动）、**日/西/英长文案在 125% 与 150% 缩放下无溢出**、**权限失败逐条清单 / UAC 取消后继续运行 / 提权后 UIPI 提示**、**旧版数据迁移一次性提示（关闭后不重复弹）与设置里的手动导入入口**、**文本编码与正文查找替换（预演先行 / 保持原编码 / `.bak` 逐条还原）** |
| 配置层 | 1 项 | `capabilities/default.json` 必须包含 `core:window:allow-close / allow-minimize / allow-toggle-maximize / allow-start-dragging` |
| UI 触发的 mock 命令层 | 20 项 | 断言上述交互确实经过 `env_info / scan_paths / apply_plan / undo_batch / list_batches / create_snapshot / cancel_snapshot / list_snapshots / preview_snapshot / restore_snapshot / delete_snapshot / read_metadata / read_metadata_batch / read_times / read_attrs / apply_time / apply_attrs / apply_move / write_text_atomic / write_bytes_atomic / plugin:dialog:* / plugin:window:* / plugin:event|listen / import_legacy_data`；包含提交顺序、隐藏扫描参数、拖放事件→扫描命令、窗口按钮命令，且 mock 状态确实被写入、撤销与「外部改动后不可撤销」 |
| 性能层（无头） | 4 项 | 10,000 条目首屏耗时、虚拟滚动生效（DOM 行数受控）、滚动到底部窗口移动、切换规则重算耗时 |
| 真实文件系统（unit 层） | 202 项 Rust 测试（含 15 条数据目录自检契约 + 11 条平台契约 + 11 条数据目录契约 + 11 条版本比较契约 + 15 条设置文件契约，三平台 CI 各跑一遍） | `renomio-core` 在临时目录真实改名与写盘：两阶段、撤销、覆盖备份、同名目标防链式覆盖、取消回滚无临时残留；**撤销前磁盘现状校验（目标被外部移动 → 不可撤销）**；时间平移/固定值/逐条失败/撤销、创建时间（Windows `SetFileTime`）、只读与隐藏属性、目标目录自动创建与撤销清理、正则捕获结果落盘、跨盘复制校验失败回滚（`force_copy`）；**快照 5 条**；**音频歌词三载体 `USLT` / `LYRICS` / `©lyr` 往返与清空**；**IPTC Core 四字段 XMP + IPTC-IIM 双写 6 条（未知 dataset 保留 / 清空后 APP13 整段移除 / 别家 APP13 与缩略图资源不动 / 未勾 IPTC 时字节不变 / XMP 缺失才回退 IIM / 扩展长度往返）**；隐藏文件开关（前导点 + Windows 隐藏属性）；文本编码（UTF-8 / BOM / 非 UTF-8 降级）与批量元数据单条失败隔离 |
| 打包产物层 | 2 个安装包 + 28 条断言（离线 14 + 产物 14） | NSIS：`installMode: "both"`，静态核验范围页/默认 `Program Files`/用户分支 `%LocalAppData%\Programs`/快捷方式与 `SHCTX` ARP（**未执行静默安装，both 必然触发 UAC**）；MSI：定位为机器级单一包，COM 读**实际包内** `ALLUSERS=1` + `ProductName=Renomio` + 生成脚本 `InstallScope="perMachine"`/`ProgramFiles64Folder`(x64)/`INSTALLDIR = Renomio`/新 `UpgradeCode`。以上由 `npm run test:bundle` 自动断言（28/28 PASS）。**安装后启动未验证**（会创建可见窗口） |
| 真机已验证（用户手工确认） | 真实窗口关闭 / 最小化 / 最大化 | 用户在 Windows 真机上于 2026-11-04 手工确认 ✕ 能退出、最小化与最大化正常；**不是自动化断言**，脚本只验证命令调用 |
| 未验证 | 安装后启动与真实窗口交互、**需要 UAC 的安装范围验收**（机器范围装到 `Program Files\Renomio`、用户范围装到 `%LocalAppData%\Programs\Renomio`、两范围交叉安装的 hook 拦截、卸载、ARP 条目 `Renomio`、快捷方式实际落点）、**旧版 Rename Studio 并存拦截弹窗**、**真实用户目录上的首次启动迁移表现与迁移后撤销历史可用性**、**提权后真实 Explorer 拖放行为**、真实 Explorer 拖放、真实物理跨盘移动（用 `force_copy` 模拟复制路径却仍在同盘）、EXIF 写入在真实相机样张上的表现（仅用自造 JPEG 结构测试）、**快照窗在桌面端真实 UI 上的操作**（Rust 真实文件测试与浏览器 mock 均已覆盖）、macOS/Linux 的创建时间与隐藏属性（平台明确报「不支持」）、Tauri IPC 新命令参数序列化（`migration_info` / `import_legacy_data`）、系统文件对话框、NSIS/MSI 安装向导界面、安装包代码签名、macOS/Linux 平台差异 | 需要 GUI/有头环境、UAC 提权、多磁盘机器、签名证书或其它操作系统，按项目约定不在会话中自动执行 |

### 安装范围（Scope）

**定位**：NSIS = 安装时可选范围（默认所有用户 → `C:\Program Files\Renomio`；可选仅当前用户 → `%LocalAppData%\Programs\Renomio`）；MSI = **只有机器级一种**——所有用户、固定 `Program Files`、必须管理员，**不提供用户级安装，向导里也没有范围页**。需要用户范围就用 NSIS 包。

| 项 | NSIS（`...setup.exe`）：可选范围 | MSI（`...msi`）：机器级单一包，不提供范围选择 |
| --- | --- | --- |
| 范围可选 | **是**：向导中的「为所有用户安装 / 仅为我安装」页（生成脚本含 `MULTIUSER_PAGE_INSTALLMODE`）；静默/被动模式跳过该页，按默认范围安装 | **不提供**：Tauri CLI 2.12.4 / tauri 2.12.5 的 `WixConfig` 没有 `installMode` 字段（schema 里只有 `NsisConfig.installMode`），单包固定 `InstallScope="perMachine"`；这是定位而非「暂时没做」 |
| 默认位置 | 提权后默认「所有用户」→ `C:\Program Files\Renomio`（`MULTIUSER_INSTALLMODE_INSTDIR` + `MULTIUSER_USE_PROGRAMFILES64`） | 固定 `C:\Program Files\Renomio`（`INSTALLDIR` 挂在 `PlatformProgramFilesFolder` 下，x64 解析为 `ProgramFiles64Folder`），无其它取值 |
| 选「仅为我安装」 | `%LocalAppData%\Programs\Renomio`（NSIS `FOLDERID_UserProgramFiles`，缺失时回落 `$LOCALAPPDATA\Programs`） | **不提供**——需要用户范围请改用 NSIS 包 |
| 快捷方式 | `SetShellVarContext all/current` 下的 `$DESKTOP` / `$SMPROGRAMS`：机器范围→公共桌面 + 所有用户开始菜单；用户范围→当前用户桌面/开始菜单；卸载按同一上下文删除 | `DesktopFolder` / `ProgramMenuFolder` + `ALLUSERS=1`（perMachine 下解析为公共位置） |
| ARP / 卸载项 | `SHCTX`（NSIS 3 的 shell 上下文根）：机器范围→`HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall\Renomio`；用户范围→同一路径的 `HKCU` | MSI 标准 ARP；实测包内 `Property` 表 `ALLUSERS = 1`（HKLM） |
| 提权 | `MULTIUSER_EXECUTIONLEVEL Highest` → `RequestExecutionLevel highest`：**两个选项都先弹 UAC**（Tauri schema 明说 both 模式即使用户选当前用户也需要管理员）。取消 UAC 时安装器不会启动，也就不会回退到用户目录 | **必然管理员**：perMachine MSI 必弹 UAC；取消 UAC 即安装失败，不会退化为用户级安装 |
| 换范围 / 重装 | 默认沿用上次范围（`${UNINSTKEY}` 里的 `CurrentUser` 值）；若在范围页改成相反范围，[installer-hooks.nsh](src-tauri/installer-hooks.nsh) 会读取相反 hive 的卸载项，提示具体卸载命令后**中止**（先 `RMDir` 空目录，不留半装） | 无范围可切换；重复安装只做升级/修复，永远落在 `Program Files\Renomio` |

**MSI 的定位（正式）**：只做机器级——所有用户 / `C:\Program Files\Renomio` / 必须管理员。同一 `UpgradeCode` 下混用 perMachine 与 perUser 会让升级与卸载互相干扰，为「看起来都能选」再拆出一个 perUser 的 MSI 变体更容易装不干净，因此 MSI **不提供用户级安装**；范围选择统一由 NSIS 提供。该定位不是文档承诺，而是由 `npm run test:bundle` 对**实际产物**断言（真实 `.msi` 的 `ALLUSERS=1` + 生成脚本的 `InstallScope="perMachine"` / `ProgramFiles64Folder`(x64) / `INSTALLDIR` 名 / 新 `UpgradeCode`），配置一旦被改回或改错，检查会失败退出。

跨安装器：NSIS 会识别已安装的 WiX/MSI 版本并在安装前卸载（模板内置 `FindWixInstall` → `PageReinstall`），所以「先 MSI 后 NSIS」是干净的；**MSI 不识别 NSIS 版**，装 MSI 前请先卸载 NSIS 版，否则会留下两条 ARP 与两个同名快捷方式（程序目录相同，卸载可能互删）。这一点**未做自动拦截**。此外 [installer-hooks.nsh](src-tauri/installer-hooks.nsh) 在写文件前按「旧显示名 `Rename Studio`」与「旧 UpgradeCode `B9847038-…`（注册表倒序打包形式）」两条判据检测旧版，命中即提示卸载命令并中止，避免新旧两个应用并存。

数据目录：默认每用户的 `%APPDATA%\app.renomio.desktop`（Tauri `app_data_dir`，随 identifier 变化），不随安装目录走；**切换安装范围不会迁移配置、日志与撤销历史**（同一用户的同一数据目录，两者共享）。**便携模式（alpha13 起）**：程序旁边放 `renomio.portable` 标记文件即改用 `<程序目录>\data`；另有 `--data-dir <路径>` 与 `RENOMIO_DATA_DIR` 环境变量的更高优先级覆盖，四级优先级与回落原因由 `renomio-core::datadir` 唯一解析并在「设置 › 运行环境」显示；覆盖生效时跳过跨目录自动迁移。**自动更新（alpha5 起）**：设置页「检查更新」读取源码仓库 `yunyu697/renomio` 滚动 release `updates` 下的 `latest.json`，安装包也由该仓库下载；以 minisign 签名校验为准，支持镜像回退、仅下载与安装后重启。源码仓库已公开，安装包与更新清单与源码同仓发布；旧发行仓库 `renomio-releases` 已归档，仅保留历史下载。

## 产物（1.9.6，三平台由 CI 构建）

| 安装包 | 文件 | 大小 | SHA-256（tag `v1.9.6` CI 产物） |
| --- | --- | --- | --- |
| NSIS | `Renomio_1.9.6_x64-setup.exe` | 3,438,504 字节（3.28 MiB） | `0cfcf4823a600fb42d548470b2cff3cec1f0d14c04950ae55f6952afd6c47020` |
| MSI | `Renomio_1.9.6_x64_en-US.msi` | 4,321,280 字节（4.12 MiB） | `a03e4ca89dc760787d3576065c898274338c3c674e8370ea2aa035b3921b2b63` |

上表是 tag `v1.9.6` 的 CI 构建产物（run 51748580596，tag push 触发的十个 job 里 macOS 两个 job 排队 15 分钟拿不到机器被取消、`gh run rerun --failed` 两次拿到机器后十 job 全 success），也就是 Release 上实际可下载的那两个包；六个平台的 `.sig` 均已按配置里的 pubkey 逐个验签通过（keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `file:` 与 `version:1.9.6`；macOS 归档仍名为 `Renomio.app.tar.gz`）。两包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。15 个资产全部核过（HTTP 200、content-length 与本机一致，Windows 两包另核 SHA-256）。

- **本版变更（1.9.6）**：**设计稿基线对齐，界面零改动**——把 `npm run design:render` 长期挂着的 25 项超差查清归属。结论：应用侧没有漂移，是**设计稿停在 2026-12-05 的旧结构**。三处叠加：① 三份定稿 HTML 的 `.app-window` 是 1500×862 **含左右各 1px 描边**（内容盒 1498），应用窗口没有这层描边，每列自带 2px 系统差；② Fluent / Material 的 `workspace` 仍带 `has-rail` 网格列、`.rail` 在主题下并未 `display:none`（实测 54 / 70），而产品 1.6.x 起已删除左栏；③ 间隔仍按「列表与规则链之间有分界线」的时代写值（HIG `main mr 27`、M3 `main mr 34` + 规则栏右内距 14、Fluent `main mr -2`），产品已在 `f5f4783` 改到 12 / 16 / 4。做法：新建 `app/design/design-baseline.json` 的 `approved[]`（`window-chrome` / `rail-removed` / `gutter-hig` / `gutter-fluent` / `gutter-material`，每条带 `css` / `why` / `ref` 指到提交或样式行号）与 `expected.gutter`；`e2e/design-audit.mjs` 改成「设计侧先注入 approved 再量、记录 `appliedDeviations`，应用侧每皮肤多量一份 `appBox`，`gutterOf()` 反向核对应用侧真实间隔」，报告新增「差值归因」「已批准偏离」两表。读数：`design:render` **25 红 → 0**（hig 列宽 1158/1160、fluent 1176=1176、material 1146=1146，规则栏 312/320/306 三皮肤全等）；合同按新基线回写 78/78 行（`render` 块 x/w，material 的 `--rules-w` 在覆盖写法改正后回到 306，无令牌漂移）。反证两道：撤 `rail-removed` → 27 项红；`expected.gutter.hig` 12→11 → 应用侧核对报红。三个踩坑：只覆盖网格列不禁用 `.rail` 元素会把主列与规则栏挤错列；M3 只覆盖 `margin-right` 还差 4px（两侧内距与网格第三列 `322 = 306 + 16` 要一起归一）；覆盖写成 `.workspace` 会被设计稿 `.workspace.has-rail` 的特异性压掉、且**不报错**。验收：三皮肤 E2E 各 **694/0**、`tokens:check` 69、`design:parity` 42/0、`test:motion` 0 违规（9 条 / `@keyframes` 16）、`selftest` 21/21、`probe-motion` 211/0、`test:plans` 20/0、`test:planrun` 28/0、`test:meta` 78/0、`test:preview` 65/0、`tsc --noEmit` 0。**本版可见变化**：无（`app/src` 只改了一行陈旧注释）。**待决**：三份定稿 HTML 是否刷新到现行结构（刷新后覆盖层可缩到只剩 `window-chrome` 一条），在拿到授权前按覆盖层记账。- **上版变更（1.9.5）**：**判据体检，界面零改动——把「量几何」收成一个入口**。伪元素（`::before` / `::after`）的真实位置 = 宿主矩形 + `left` / `top` + `transform` 矩阵；1.9.4 只修了开关滑块与它那一条判据，仓里还留着两份同样「只读 `left` / `right`、不算矩阵」的读数实现（设计对账的右缘提示线、`design-audit` 的行卡内缩），当时能对上纯属这两层还没人给加位移。这一版新建 `app/e2e/lib/pseudo-box.mjs`（页内 `pseudoBox(host, which)` 返回 `{l,t,r,b,w,h,matrix}`、`content:none` 返回 `null`、`width/height:auto` 用对边反解，Node 侧 `withPseudoBox(body)` 包成 IIFE 注入），三处读数全部改走它：`run.mjs` 的右缘浮层判据改为相对面板边缘的 `lineL/cueL/cueR/cueT/cueB` 容差比较、开关几何去掉手拼矩阵、`design-audit.mjs` 的行卡内缩用真实框差、`probe-motion.mjs` 第 ⑨ 层开关旋钮同上。判据先行：`test:motion` 新增第 ⑨ 条 `pseudo-geom`（扫 `app/e2e/**/*.mjs`，`getComputedStyle(x,'::before'|'::after')` 的结果在 14 行窗口内被读 `.left/.top/.right/.bottom`、而窗口内既无 `matrix` 也无 `pseudoBox` 即红；夹具 17→21，含「只读 left 判红 / 算矩阵放行 / 只读颜色放行 / 走 pseudoBox 放行」四组），在 1.9.4 源码上 **2 处违规**（`design-audit.mjs:97`、`run.mjs:4375`）→ 0。过程中这条静态判据先只命中 1 处，原因是正则只认 `= getComputedStyle(...)` 直赋、漏了 `const line = panel ? getComputedStyle(...) : null` 的三元写法——命中数比预期少一就是匹配漏了。验收：`test:motion` 0 违规（9 条判据 / `@keyframes` 16 条）、`test:motion:selftest` 21/21、`probe-motion` **211/0**（读数与 1.9.4 同值，证明是换读取器而不是改判据）、三皮肤 E2E 各 **694/0**；其余静态：`tokens:check` 69、`design:parity` 42/0、`test:plans` 20/0、`test:planrun` 28/0、`test:meta` 78/0、`test:preview` 65/0、`tsc --noEmit` 0。`npm run design:render` 的快照停在 2026-12-12，重跑后 **25 项超差**（三皮肤都是应用侧 `listHead` / `table` / `thead` / `inspector` 比设计稿宽 15px，`row` 另加 15，右侧规则面板两边一致 312px）；把本批三个脚本改动 `git stash` 后跑基线得到**同样 25 项、同样数值**，与本批无关，已作为下一批遗留记录（`docs/PLAN-MOTION.md` §15.5）。**本版可见变化**：无。
- **上版变更（1.9.4）**：**回归修复，只做一件事——把开关滑块放回凹槽里**。1.9.0（M1）把开关旋钮的过渡从布局属性 `left` 换成 `transform` 时只加没删：`.switch.on::after` 同时留着 `left: calc(--sw-w - --sw-h + --sw-pad)`（14px）与 `transform: translateX(--sw-w - --sw-h)`（12px），同轴叠成 26px；槽只有 28px 宽、滑块 12px 宽，右缘算出 −10px，整颗白圆贴在槽右侧外面（1.9.0–1.9.3 四个版本带病）。修法：删掉 `left`，位移只走 `transform` 一条路，并在代码里写明原因。**四版门禁为什么都没红**：`probe-motion` 的开关族只核过渡时长与曲线、不看落位；三皮肤 E2E 那条「所有开关滑块居中」读的是 `::after` 的 `left`、不算 `transform` 矩阵——带病时它算出「右留白 2px，完美」，位移挪正后又反过来误报（693/1）。补三层判据：`test:motion` 第 ⑧ 条 `double-offset`（同一规则里 `left`+`translateX` 或 `top`+`translateY` 同轴双写即红；`left:50%`+`translateX(-50%)`、`left:0`+入场位移按合法放行，夹具 14→17）；`probe-motion` 第 ⑨ 层开关旋钮几何（3 皮肤 × 2 明暗 × 3 条：落槽内、端点留白 = `--sw-pad`、上下留白 = `--sw-pad`，采不到开关也判红，判据 193→211）；`e2e/run.mjs` 那条改成读 `left` + 矩阵 `m41/m42` 的真实位置，与探针同源。判据先行：静态 1 处违规（`app.css:861`）、探针 **199 通过 / 12 失败**（读数 `左留白 26.00 右留白 −10.00`）→ 0 违规 / **211 / 0** / 夹具 17/17 / 三皮肤 E2E 各 694/0（开关判据 `seen 27 bad 0`）；反证把 `left` 加回去立刻回到 1 处违规、199/12。其余静态：`tokens:check` 69 一致、`design:parity` 42/0、`test:plans` 20/0、`test:planrun` 28/0、`test:meta` 78/0、`test:preview` 65/0、`tsc --noEmit` 0。**本版可见变化**：开关滑块位置回到槽内。
- **上版变更（1.9.3）**：交互动画线第四批（M4「过程族」），**开始动「进行中的过程」**。拖放落点线 120ms（`dropline-in` 只淡入、不画运动轨迹）、拖到规则面板外 160ms（`overlay-in` 只淡入）、规则卡接住文件时的落点底色 120ms 过渡、右缘提示线 200ms 滑入（`translateX(-6px→0)`，朝内不朝外）、空列表 160ms（`empty-in` 只淡入，与表体互斥）。**进度条回到「读数不是过渡」**：`.hash-bar` / `.progress-bar` / `.update-bar` 三处填充统一 `transform: scaleX(var(--bar, 0))` + `linear` + 120ms，缺省值从 `.78` 改成 `0`——原来首帧会先跳到 78% 再等真实值，卡住时也像在走。**删一族**：方案表里原计划的「撤销倒计时」在产品里不存在（撤销是整批多级命令 `undoUntil`，没有时间窗），按「不得用动画掩盖状态缺失」整族删掉、不造假时钟；`test:motion` 的 `linear` 白名单同步从六条收成三条并新增「白名单活性」判据（白名单里的选择器必须在样式里真实存在）。判据先行：`test:motion` 第 ⑥ 条进度填充契约 + 第 ⑦ 条白名单活性，在 1.9.2 源码上 3 处违规；`probe-motion` 新增 ⑧ 过程族 36 条（真拖一行到规则面板上、真拖到面板外再拖回、真贴右缘、真清空列表），1.9.2 上 **163 通过 / 30 失败** → **193/0**；反证把 `dropline-in` 改回 `dur-3` 精确红 6 条后复绿。**两处实现级缺陷被这批抓出来**：`.rules-cue` 起初朝视口外推（`translateX(6px)`），把贴右缘的固定层顶出边界、整页多一条横向溢出、右缘热区被推出视口；`store.ruleFocus` 是「去修规则」的一次性定位请求却没被消费，规则浮层每次重挂都把焦点抢回上次那条规则的输入框，收起逻辑据此判「正在编辑」而拒绝收起。验收：`test:motion` 0 违规（7 条判据 / `@keyframes` 16 条）、`test:motion:selftest` 14/14、十二项静态检查全绿（`design:parity` 42/0）、三皮肤 E2E 各 694/0。
- **上版变更（1.9.2）**：交互动画线第三批（M3「容器族」），**容器开始有进场动效**。抽屉 200ms（`drawer-in`：淡入 + 从下方 6px 落位，设置 / 记录 / 命令 / 关于四个窗共用）、遮罩 260ms（`mask-in` 只淡入）、对话框 260ms（`dialog-in`：淡入 + `scale(.98→1)`）、检查器 200ms（`panel-in`：淡入 + 从下方 4px 抬起，折叠仍是「不渲染正文」而非高度动画）、列表行出现 160ms（`row-in` 只淡入，排序换序不重播）、行状态底色 120ms（HIG / Fluent 把底色画在 `.trow::before` 上，这一层同样挂了 `background-color` 过渡）。**同族只留一种入场**：设置窗原来的 `settings-pop-in` 与记录窗的 `slide-in` 合并成一条 `drawer-in`，左栏删除后已无引用的 `slide-in` / `slide-in-left` 一并清掉。**一处口径微调**：§三 表里抽屉写 `translateX`，可本产品抽屉一半是贴边侧板、一半是居中工具窗，横滑会把居中窗从右侧抽进来，故位移轴取纵向 `translateY(6px→0)`、时长 120→200ms（§12.1）。判据先行：`probe-motion` 新增容器族判据层，**不造假元素**——真开设置窗、真开方案库、真开检查器再点两下折叠/展开、真点选一行，读真容器 computed，入场形态从 CSSOM 的 `@keyframes` 首帧核对，1.9.1 源码 **121 通过 / 36 失败** → 157/0；反证把 `mask-in` 时长改回 `--ds-dur-4`，精确红 6 条（只遮罩族）后复绿。顺手清掉一条恒假红：`design:parity` 原来比 `--rail-w`，可左栏 1.6.x 起已整体删除（E2E 自己断言 `.nav` 不存在），实测恒 0、设计稿仍留 54px，本批把该指标从比对面剔除并在报告头部写明「不含」，报告 42/0。验收：`test:motion` 0 违规（`@keyframes` 12 条）、十二项静态检查全绿、三皮肤 E2E 各 694/0（reduce 档，与基线持平，material 首跑 693/1 为「边缘提示线挂上那一帧读到 opacity 0」的读数抖动，重跑 694/0，判据未放宽）。

- **上版变更（1.9.1）**：交互动画线第二批（M2「高频反馈族」），**八族开始真的动起来**。悬停/聚焦 120ms（`.btn` / `.btn-icon` / `.trow` 的背景、描边、文字、阴影一起过渡，避免只动一半出现「半跳」）、按下 80ms、开关旋钮位移 80ms（底槽变色 120ms）、复选底槽 120ms + 勾形 `check-in`（`scale(.6→1)` + 淡入）、页签与分段 200ms、菜单与 Toast 160ms 进场（`menu-in` 从上方 4px、`toast-in` 从下方 8px 落位）。曲线统一 `--ds-ease-standard`（颜色与位移）/ `--ds-ease-enter`（进场），出场一律瞬时：只写进场，不写退场、不给卸载加延迟。**按下不再位移**：原 `.btn:active` 的 `translateY(1px)` 按 §三 口径改成 `inset 0 0 0 999px` 的文字色 6% 内阴影压暗，七个按钮变体与三皮肤共用一条规则。**一处口径微调**：§三 表里页签/分段写「指示条/底槽 translateX」，实测两种控件都没有独立指示条元素，做滑条要往 DOM 塞绝对定位 pill、属结构与视觉变更，改颜色/描边/阴影一起过渡并取 200ms（理由见 `docs/PLAN-MOTION.md` §11.1）。判据先行：`probe-motion` 新增族级判据层（八族代表元素临时挂到页面左上角 `opacity:.01`、fixed、不参与布局，读 computed 的「属性↔时长↔曲线」配对；按下族用真实左键 `mousePressed` 读 `:active`），1.9.0 源码 **55 通过 / 60 失败** → 115/0；反证把 `.switch::after` 时长改回 `--ds-dur-3`，精确红 6 条（只开关族）后复绿。验收：`test:motion` 0 违规（`@keyframes` 12 条）、十二项静态检查全绿、三皮肤 E2E 各 694/0（reduce 档，与基线持平）。
- **上版变更（1.9.0）**：交互动画线第一批（M1「门禁与合规」），**不加任何新动效、界面视觉无变化**。动效此前一直是野生的：时长 8 处手写字面量（`.12s` / `150ms` / `120ms` / `260ms` / `420ms`）、曲线 23 处写 `ease` / `ease-out` / 手搓 `cubic-bezier`、6 处拿布局属性做动画（开关旋钮动 `left`，哈希 / 批量执行 / 更新下载三条进度条动 `width`，规则分栏动 `width`+`flex-basis`，Toast 让位动 `right`+`width`），`prefers-reduced-motion` 只有 5 块零散覆盖、没有总闸。先造尺子：新增第 12 项静态检查 `npm run test:motion`（`app/scripts/test-motion.mjs`，五条判据：时长令牌化 / 禁布局属性动画 / 曲线白名单 / reduced 全局兜底必须存在 / `@keyframes` 必须真有定义，另配 10 组 `--self-test` 夹具自证会红会绿），判据先行在 1.8.7 源码上 **39 处违规**（曲线 23 / 时长 7 / 布局 8 / 无兜底 1）。再补真渲染探针 `node e2e/probe-motion.mjs`：3 皮肤 × 2 明暗 × 3 档（正常 / `reduce` / `forced-colors`）= 18 现场、55 条判据，全量扫 `document` 元素并单独读 `.switch::after`，**基线 30 通过 / 25 失败**（顺带修掉一条恒绿假判据：应用主题来自 URL `?theme=` 而非 `prefers-color-scheme`，原写法「明暗两档确为两套配色」永远成立）。改：字面量时长全换 `--ds-dur-*`（420ms 超 320 上限收顶格）、23 处曲线换 `--ds-ease-standard|enter`、开关旋钮改 `transform: translateX()`、三条进度条改 `width:100%` + `transform: scaleX(var(--bar))`（`RulesPanel` / `PreviewDialog` / `Drawer` 改写比例）、规则分栏与 Toast 让位的过渡**直接删**（本就不该有）、`app.css` 末尾加 `*, *::before, *::after` 的动画与过渡时长归零 `!important` 块。功能断言与动效解耦：`e2e/run.mjs` 全程固定 `reduce`，唯一要读真实过渡的规则浮层开合两段临时切回 `no-preference` 再切回。反证：给产物 CSS 注入 `body{transition-duration:150ms!important}`，探针立刻 37/18 见红，撤掉复绿。验收：`test:motion` 39 → 0、`test:motion:selftest` 10/10、`probe-motion` 30/25 → 55/0、三皮肤 E2E 各 694/0（reduce 档）、静态检查 11 → 12 项全绿（`test:i18n` 29/0、`test:css` 0 孤儿、`tokens:check` 69 一致、`design:parity` 45/0、`test:contrast` 12 项、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`test:meta` 78/0、`test:script` 58/0）。
- **上版变更（1.8.7）**：语义配套那一层——两处都是「只做了一半」而不是「没做」。① 检查器头部七个页签（属性 / 元数据 / 时间 / 归类 / EXIF / 编码 / 归因）在 1.8.2 就有 `role="tablist"` 与 `role="tab"` + `aria-selected`，可面板 `.dw-body` 是普通 `div`（无 `tabpanel`）、页签无 `id` 无 `aria-controls`、整组无键盘处理、七个页签全在 Tab 序里——读屏切页听不出面板换了、Tab 要连按七次才穿过这排、方向键没反应；同产品的设置页 / 信息窗（`Drawer.tsx`）反而是完整实现，所以判据不能只断「有 `role="tab"`」。判据先行（同一份 E2E 跑 1.8.6 源码）**685 通过 / 9 失败**：七页签逐条 `controls:null` / `tabId:null` / `zeroAt:-1`、键盘四次按键后 `mode` 始终 `attrs`、错误块无 `role`。改：`Inspector.tsx` 页签补 `id={insp-tab-<id>}`、`aria-controls`（折叠态不给，避免悬空引用）、`tabIndex={选中?0:-1}`，面板补 `role="tabpanel"` + `id` + `aria-labelledby`，新增 `onTabKey`（`→ / ← / Home / End`，切页并 `focus()` 到页签、首尾回绕）。② 设置页「检查更新」失败只有红字，`.update-error` 是普通 `div`，读屏点了按钮等半天一声不响（1.7.6～1.7.9 的执行态播报只覆盖执行流程）。改：错误文本 span 挂 `role="alert"`（挂纯文本节点，不把「重试」念进报错句）。E2E 新增 9 条判据（七页签关联 7 + 页签键盘 1 + 失败播报 1）。**本版界面视觉无变化**。验收三皮肤 E2E 各 694/0（基线 685）、`test:i18n` 29/0、`test:css` 0 孤儿、`tokens:check` 69 一致、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`test:meta` 78/0、`test:script` 58/0。
- **上版变更（1.8.6）**：列表头那一层——三条用户天天摸的问题。① 状态筛选 / 列显示 / 「⋯」更多 / 清空确认四个浮层此前只认「再点一次触发器」，选项自己关、确认按钮自己关、Esc 各管一段，**没有 document 级兜底**：点列表、搜个词、把窗口切走，浮层悬着不走。判据先行：新写无头探针 `app/e2e/probe-dismiss.mjs`（三皮肤 × 1440×900 / 1100×640 六场景），对每个浮层「打开 → 在表格中心发真实 `mousePressed`/`mouseReleased` → 必须收起」，六场景 24 项全红。改：新建 `app/src/hooks/usePopoverDismiss.ts`——捕获阶段听 `pointerdown`，`rootRef.contains()` 命中放行、不命中收起；捕获阶段听 Esc 收起并 `trigger.focus({preventScroll:true})` 把焦点还给触发器；`window blur` / `resize` 也收起；`MainPane.tsx` 四处各配 root/trigger 两个 ref + 一个关闭器 + 一次调用，挂到 `.filter-wrap` / `.col-wrap` / `.more-wrap` / `.clear-wrap`。② 重复告示条左缘与列表标题左缘差 12～14px（hig 9 vs 23、fluent 0 vs 12、material 16 vs 30），与表格间距 0 而上方是 8——根因是同一段水平内距在皮肤 `.list-head`（14/12/14）与 `app.css` 的 `.dup-panel`（左右 0）各写一套。改：三皮肤各加皮肤级 `html[data-ui=…] { --list-gutter: … }`，`.list-head` / `.page-head` 的 padding 改用该变量，`.dup-panel` margin 改成 `var(--ds-space-4) var(--list-gutter, var(--ds-space-4)) var(--ds-space-4)`（缺变量回落 8 不塌）。修后六场景左内距 14/14（hig、material）、12/12（fluent），`alignGap ≤2`、`gapH = gapT = 8`。③ 读数脚本 `uia-readout.ps1` 新增 `[switch]$AllowForeground` 且**默认关**：关闸时 `Invoke-Click` 鼠标兜底直接返回空、`Click-Row` / `Invoke-RowMenu` / `Send-Key` 一律不进 `SetForegroundWindow` / `mouse_event` / `keybd_event`，行内改名现场整段跳过并计入 `$script:foregroundSkipped`，结果 JSON 增 `foregroundAllowed` / `foregroundSkipped`。**本版因此没有真机 UIA 读数**，验收由无头探针 + 三皮肤 E2E 承担。**本版有可见变化**：告示条与列表头对齐、上下留 8。验收：探针 24/24 收起、0 条间距不合格；三皮肤 E2E 各 685/0（基线 676，新增 9 条判据）；`test:i18n` 29/0、`test:css` 0 孤儿、`tokens:check` 69 一致、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`test:meta` 78/0、`test:script` 58/0。
- **上版变更（1.8.5）**：可达性那一层——前五版量的都是「控件有没有名字」，这一版换问题：**控件在界面上根本摸不到**。三条真实缺口：① 三套皮肤都把 `.list-actions` 里的检查器开关写成 `display:none`，而 store 里 `inspector.open` 默认 `false`，唯一打开入口就是那颗被藏掉的开关，七页签检查器与「编辑元数据」在界面上等于不存在（`material` 的注释还写着「列表头保留显式开关」，与实现相反）；② 列表行复选框 UIA `name` 为空，读屏只念「复选框，已选中」；③ 右键菜单注册的是 `"renomio.exe" "%1"`，程序只认 `--data-dir`，`%1` 一直被丢，右键「用 Renomio 打开」什么也不发生。改：三皮肤各追加一条同特异性、位置更后的 `display:inline-flex` 放开入口（关闭仍由同一颗开关与面板收起箭头承担）；行复选框补 `aria-label`「勾选 <文件名>」（五语种 `list.selectRow`）；`lib.rs` 新增 `StartupOpen` + `parse_startup_open`（认 `--open X` / `--open=X` / 首个存在的位置参数，先吃掉 `--data-dir` 的值），`startup_open_request` 取一次即清，`store.init` 读入且提权重启不重复读。判据：`uia-readout.ps1` 从「空态 + 设置窗」扩成有文件现场（`-OpenPath auto` 默认造 jpg 夹具并按启动参数读入，覆盖列表 / 勾选 / 行内改名 / 检查器元数据页 / 方案库 / 五类规则编辑区 / 设置六页签），缺场景即退出码 2；E2E 修掉一条假红（A-71 逐帧采样在弹窗卸载帧读到最后一帧 `busy=true`，改为应用完成后等 400ms）。真机读数 12 现场、172 开关 + 96 字段、无名 0 同名 0。**本版有可见变化**：列表头多出「检查器 N」开关。验收三皮肤 E2E 各 676/0、`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:contrast` 12 套配色 × 2 基调全过、`design:parity` 45/0。
- **上版变更（1.8.4）**：对话框与内联输入的字段名——这一类控件的名字一直靠 `placeholder` 顶着，读屏念出来是「编辑框，旧照片 002.jpg」，那是示例值不是字段名，框里一有值就彻底哑了。判据先行（同一份 E2E 跑 1.8.3 源码）**672/2** 见红：属性编辑弹窗 16 个字段的文本框/歌词框、主界面 F2 行内改名框名字为空；同轮命令页、方案库、路径栏、工具栏搜索框见绿。改：`MetaEditDialog` 给逐字段标签补 `id`，文本控件挂 `aria-labelledby`（部分文件支持时再用 `aria-describedby` 指「支持 N/M」徽标）；`MainPane` 行内改名框加 `aria-label` 并带当前文件名（新增 `list.renameAria` 五语种）。E2E 新增 `formNameAudit()` 整页扫描 + 6 条判据（主界面 / 命令页 / 方案库 / 属性编辑 / 时间面板 / 编码检查器），**placeholder 一律算弱名**。真机读数 118 开关 + 82 字段、无名 0 同名 0（读数只覆盖主界面与设置窗，对话框字段的证据是 DOM + E2E）。无视觉变化；验收三皮肤 E2E 各 676/0、`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`test:meta` 78/0、`test:script` 58/0、`design:parity` 45/0。
- **上版变更（1.8.3）**：下拉框那一层——规则编辑器里 5 个 `<select>` 从来没被量过。设置窗的下拉由 `Drawer` 自动命名、文本页的由 `<label>` 包着，规则编辑器的 `Field` 只渲染裸 `<label>`，与控件零关联；下拉又没有 placeholder 可退，读屏念成「组合框，NFC」，编号规则 8 个控件里更有 6 个完全无名。判据先行（同一份 E2E 跑 1.8.2 源码）**666/4** 见红，同轮文本页那条见绿。改：`Field` 标签订 `id`、新增 `FieldIdContext` 与递归 `injectFieldIds()`（原生元素补 `aria-labelledby`、已带 aria-label 的不覆盖），`TextInput` / `NumberInput` 从 context 认领；E2E 补 5 条判据共用 `fieldNameScan()`，**placeholder 只算弱名不算合格**。真机读数 118 开关 + 82 字段、无名 0 同名 0，五个下拉念出「计数分组 / 序号写入变量 / 字段 / 转换方式 / 内码方式」；读数脚本补四类编辑区现场并加进程守卫。无视觉变化；验收三皮肤 E2E 各 670/0、`test:css` 0 孤儿、`tokens:check` 69 一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0。

逐版的完整产物表（含 dmg / AppImage / deb 与历史版本）、签名口径与真机升级实测，见 [`docs/releases`](../docs/releases/README.md)；本文件不再逐版累积。

## 权限体验（Windows）

- **UIPI 冲突结论（实测依据）**：进程提权后，资源管理器仍以 medium 完整性级别运行，它发往高完整性级别窗口的拖放/剪贴板消息会被 UIPI 拦截，**拖放必然失效**；微软官方文档明确不推荐用 `ChangeWindowMessageFilterEx` 放行拖放消息。因此本版**不静默牺牲拖放**：提权时顶部给出常驻可见提示（说明拖放不可用及原因），并保留「添加文件 / 添加文件夹」等价入口（系统文件对话框不受 UIPI 影响）。该结论来自 Windows UIPI 机制与微软文档，未在真机提权后实测拖放（见「需要用户授权才能验证」）。
- **失败原因分类**：执行结果按 `access-denied`（ACL/权限拒绝）、`in-use`（被其他进程占用）、`not-found`（路径不存在）、`readonly`（只读属性）、`conflict`（目标同名）、`path-too-long`、`invalid-name` 归一，逐条给出对应文案；批量任务展示逐条清单与按原因汇总，不再整批一个「失败」。
- **可操作提醒**：失败清单提供「以管理员身份重启」与每条「跳过该项」；安装目录位于 `Program Files` 或检测到写入被拒时，提示里直接说明原因与可选动作。
- **设置开关**：`设置 → 权限 → 始终以管理员身份运行`（默认关闭，持久化）。开启且当前未提权时通过 `ShellExecuteW(runas)` 重建进程；UAC 取消返回 `Ok(false)`，应用**继续以普通权限运行并给出提示**，不会循环弹 UAC。

## 边界用例（阶段 B）

| 用例 | 改前 | 改后 |
| --- | --- | --- |
| 目标同名冲突（Windows 大小写不敏感） | 仅按原样比较，`A.txt` 与 `a.txt` 在 Windows 上被视为不同目标 | 按平台大小写敏感度判定；Windows 上同名不同大小写也判冲突，按策略跳过/加后缀/覆盖 |
| 仅改大小写（`a.txt` → `A.txt`） | 直接改名可能被判为「目标已存在」或静默失败 | 走两次改名（临时名 → 目标名），并在预检中标记为「仅大小写」；撤销同样走临时名 |
| 超长路径 > 260 | 直接在 Win32 API 上报错 | 检测长度并在预览/警告中标注；可用时加 `\\?\` 长路径前缀，超平台上限单独归类为 `path-too-long` |
| 符号链接 / 硬链接 / 目录联接 | 递归扫描可能跟随链接造成重复或越界 | 扫描跳过符号链接与目录联接；硬链接按普通文件处理（改名只影响目录项、不递归穿透），跨盘移动时**保留**硬链接关系（同一份数据的多个名字不会被拆成多份副本，alpha21） |
| 网络盘 / 只读目录 / 只读文件 | 统一报「失败」 | 分别归类（不可写/拒绝访问/只读属性），逐条给出对应文案；只读文件可在属性面板清除只读后再改名 |
| 文件被其他进程占用（Word / 播放器） | 报通用 IO 错误 | 归类为 `in-use`，文案说明「被其他进程占用，请关闭后重试」 |
| 跨盘移动 | 直接 `rename` 失败 | 复制到目标盘临时文件 → 逐字节校验 → 删除源；任一步失败回滚并保留源，整批可撤销 |
| 撤销跨重启 | 仅进程内可撤 | 批次 journal 落盘并 fsync，重启/崩溃/异常退出后仍可撤销；撤销前核对磁盘现状，目标被外部移动/删除、备份丢失、批次已撤销会标明不可撤销原因 |

撤销边界：**可撤**——本应用写入且磁盘现状与 journal 一致、备份仍存在的批次（改名/时间/属性/移动）；**不可撤**——目标被外部改动或删除、备份丢失、批次已撤销、`pending` 未完成批次、跨版本数据目录未迁移且未手动导入的旧 journal。撤销历史随数据目录长期保留，未做自动清理。

## 预览、模板与规则

- **dry-run 预览**：执行前列出「原文件名 → 新文件名」，标红冲突 / 非法字符 / 超长路径，显示总数、可执行数与冲突数，可导出 CSV（含汇总行）；这是防误操作的核心入口。
- **模板与规则**：序号补零、大小写转换、正则查找替换、按 EXIF（拍摄时间/相机型号）与音频标签（标题/艺术家/专辑/轨道号）取字段；非法字符替换规则可配置并在预览中体现。

## 多语言（阶段 C）

- 支持 **简体中文、繁体中文、English、日本語、Español**；默认跟随系统语言，无法匹配回落简体中文；设置里可手动切换，**即时生效**（`useSyncExternalStore` 重渲染，无需重启）。
- 全部界面字符串集中在 `src/locales/*.ts`，产品名通过 `PRODUCT_NAME` 常量与 `{product}` 占位注入，不在组件里硬编码。
- **译文质量如实标注**：繁中 / 日 / 西由本工具产出，**未经母语审校**（各语言文件头与设置页均有说明）。
- 术语五语一致：模板 template / 模板，撤销 undo / 復原 / undo / 元に戻す / deshacer，冲突 conflict / 衝突 / conflict / 競合 / conflicto，标签 tag / 標籤 / tag / タグ / etiqueta，元数据 metadata / 中繼資料 / metadata / メタデータ / metadatos。
- 溢出度量用日/西/英长文案在 125% 与 150% 缩放重跑：`scrollWidth ≤ innerWidth`，按钮、表头、侧栏、操作条均无截断（E2E 断言）。

## 改名与旧版迁移（阶段 E）

### 旧 → 新 落点

| 项 | 旧（Rename Studio） | 新（Renomio） |
| --- | --- | --- |
| 产品名 / 窗口标题 / 关于页 / 通知 | `Rename Studio`、`更名工坊 · Rename Studio` | `Renomio` |
| 可执行文件 | `rename-studio.exe` | `renomio.exe` |
| identifier | `com.rename.studio` | `app.renomio.desktop` |
| 数据目录 | `%APPDATA%\com.rename.studio` | `%APPDATA%\app.renomio.desktop` |
| 机器级安装目录 | `C:\Program Files\Rename Studio` | `C:\Program Files\Renomio` |
| 用户级安装目录 | `%LocalAppData%\Programs\Rename Studio` | `%LocalAppData%\Programs\Renomio` |
| 快捷方式 / ARP 显示名 | `Rename Studio` | `Renomio` |
| MSI UpgradeCode | `B9847038-2BB9-5D76-A6A3-07C35C086342` | `3C7B1E4A-9F62-4D8B-A5E1-6D2C8F4B7A09` |

**不是原地升级**：新版 identifier 与 UpgradeCode 均已变更，安装器会先检测旧版（旧显示名 + 旧 UpgradeCode 双判据），命中后提示「请先卸载 Rename Studio」并给出卸载命令，然后中止。**卸载旧版时不要勾选删除应用数据**，否则新版无法导入配置与撤销历史。

### 数据迁移（首次启动，Rust `src/migrate.rs`）

1. 条件：新目录 `%APPDATA%\app.renomio.desktop` 不存在，旧目录 `%APPDATA%\com.rename.studio` 存在。
2. 步骤：复制到同卷临时目录 `.renomio-migrate-<pid>-<ts>` → 校验文件数与字节数 → 原子 `rename` 落位 → 写 `migration.json`（来源目录、来源产品、时间、文件数、字节数）并在 `logs/migration.log` 追加一条记录。
3. 失败：清掉临时目录，**旧目录保持不变**，新目录不出现半套数据；界面给出一次性失败提示与手动导入入口。
4. 旧目录**绝不删除**（至少保留一个版本周期，目前不提供自动清理）。
5. 两目录并存：不合并、不覆盖，保留新目录；`设置 → 旧版数据 → 从旧版导入数据` 手动入口，导入前把当前数据目录整份复制到 `import-backup-<ts>`，只补充旧目录独有的文件（已有文件跳过）。
6. 撤销历史随 `batches/` 与 `backups/` 一起复制，`journal` 中记录的是绝对路径，因此**迁移后仍可撤销**（Rust 测试 `migrated_journal_still_undoes` 用真实 `Core` 生成 journal → 迁移 → 在新目录撤销成功；真机用户目录上的迁移表现见待授权清单）。

### 旧名残留白名单（大小写不敏感检索后的结论）

| 位置 | 保留原因 |
| --- | --- |
| `src-tauri/Cargo.toml` / `Cargo.lock` 的包名 `rename-studio`、lib 名 `rename_studio_lib` | 内部 crate 名，不影响用户可见名称；改包名会连带改动构建脚本与 IPC 符号 |
| `package.json` / `package-lock.json` 的 `name: "rename-studio"` | npm 内部包名，不进入安装包界面 |
| `rename-studio.settings` / `rename-studio.logs`（`src/runtime.ts`、`index.html`、foundation 示例） | 既有本地存储键；改名后继续沿用可让**升级用户保留设置**，不迁移 WebView localStorage |
| `rename-studio.plan`（`src/lib/plan.ts`） | 方案文件格式标识；沿用旧值使旧方案文件仍可导入 |
| `e2e/mock-backend.js`、`src-tauri/src/lib.rs`、`migrate.rs`、五个 locale 文件、`bridge.ts` 中的 `Rename Studio` / `com.rename.studio` | 迁移与旧版检测必须引用旧名/旧标识（提示文案「已导入上一版本（Rename Studio）的数据」按需求保留） |
| README / foundation README 中的「原 Rename Studio」 | 说明改名历史 |
| `*.log`、`e2e/report.*` 等生成物 | 历史构建/测试输出，不是产品界面字符串 |

界面可见处已无旧品牌：前端源码中 `Renomio` 只出现在 `src/lib/branding.ts` 一处常量，其余全部通过 `{product}` 占位引用；`tauri.conf.json`、NSIS 生成脚本（`PRODUCTNAME "Renomio"`、`UNINSTKEY ...\Renomio`）、WiX（`Shortcut Name="Renomio"`、`INSTALLDIR Name="Renomio"`）均为新名。

## 工作方式约定

构建、测试、验证一律后台执行；禁止在用户会话中启动带 GUI 的进程（`tauri dev`、有头浏览器、文件管理器）；文件操作验收用临时目录 + 断言脚本，不靠人工点界面。完整约定与常用后台命令见 [../CONTRIBUTING.md](../CONTRIBUTING.md)。



