# 发布说明索引

每个 tag 对应一份 `Renomio-<版本>-RELEASE-NOTES.md`，正文即当时 Release 的内容（1.5.3 起含完整产物表：字节与 SHA-256）。

- 当前最新：**1.6.3**（2026-12-20）
- 下载与校验：Release 页 <https://github.com/yunyu697/renomio/releases>；滚动更新清单在 `updates` release 的 `latest.json`
- 版本号唯一来源是仓库根 `VERSION`，发版流程见 [`docs/签名与打包流程.md`](../签名与打包流程.md)

## 1.6.x

| 版本 | 主题 | 说明 |
| --- | --- | --- |
| [1.6.3](Renomio-1.6.3-RELEASE-NOTES.md) | 方案能带参数复用，一套方案一次跑多个文件夹 | 方案保存/套用 USER0–USER9 取值（只列规则真正用到的槽、只写非空槽）；方案卡片新增「跑多目录」：预演逐目录汇总 → 按批次执行，不动主文件列表；顺带修 CLI 仅改大小写误报冲突、Linux 产物 glibc 基线钉到 2.35、西语/日语译名收口 |
| [1.6.2](Renomio-1.6.2-RELEASE-NOTES.md) | 对照表能直接吃 CSV，改名能在命令行无头跑 | 对照表新增 CSV/TSV 两列导入（分隔符自动判定、表头跳过、转义往返、无可用行不动表）；`renomio` 新增 `apply` / `undo` / `--dry-run`，吃与界面同形的计划 JSON、共用同一份批次日志，退出码 0/1/2/3。不动既有界面结构 |
| [1.6.1](Renomio-1.6.1-RELEASE-NOTES.md) | 自查剩余 12 条收口：底栏不再复读、页签看得见选中、提示条不再压弹窗 | 底栏一句话只说一件事、规则卡不再被 312px 切掉、语义色与间距收口、五语清内部黑话；并补上 1.6.0 起漏推的更新通道 |
| [1.6.0](Renomio-1.6.0-RELEASE-NOTES.md) | 自查四修：入口补进「⋯」、规则链默认就在右边 | 导出入口、规则链常驻、命令条按下态、判据假绿四条收口 |

## 1.5.x

| 版本 | 主题 | 说明 |
| --- | --- | --- |
| [1.5.10](Renomio-1.5.10-RELEASE-NOTES.md) | 左侧 200px 图标栏整体删除（含窄窗三态），快照 / 方案库 / 操作历史并入命令条；规则链按钮移到右半区搜索框前；方案导入导出收进方案库弹窗底部 | 当前最新；含产物表 |
| [1.5.9](Renomio-1.5.9-RELEASE-NOTES.md) | 布局功能整体取消（五种预设 / 拖动分隔条 / 紧凑面板 / 设置布局分区全删），规则链常驻右侧、宽度不可调；首尾空白不再隐形（等宽描边块 + 输入框提示，不插字符） | 含产物表 |
| [1.5.8](Renomio-1.5.8-RELEASE-NOTES.md) | 删除/裁剪新增「字符串」整串精确匹配（填 `09` 只删连写的 `09`，不再逐字符削）；规则链浮层的子菜单不再被误判失焦收走；文件列表与规则链之间去掉分隔线、间隔各取一半；规则报错只说一遍 | 含产物表 |
| [1.5.7](Renomio-1.5.7-RELEASE-NOTES.md) | 预览不再骗人：规则输入的前导空格照样占位、删除/移动「从尾部数」的区块朝词首延伸（改个数预览立刻变）；规则链侧栏宽度定死；八处贴边竖色条清除 | 含产物表 |
| [1.5.6](Renomio-1.5.6-RELEASE-NOTES.md) | 可用性三批改造：更名两次点击、报错可点定位、筛选命中数、默认列序、规则摘要、三步上手、下一步指引、底栏聚簇、路径悬停；筛选剪枝改为回车/显式移除 | 含产物表 |
| [1.5.5](Renomio-1.5.5-RELEASE-NOTES.md) | 文本文件正文批量查找替换（预演先行、保持原编码、`.bak` 可逐条还原） | 含产物表 |
| [1.5.4](Renomio-1.5.4-RELEASE-NOTES.md) | 快照导出 / 导入、归类模板编号变量、设计令牌按官方 kit 归位 | 含产物表 |
| [1.5.3](Renomio-1.5.3-RELEASE-NOTES.md) | 检查器逐规则归因、批量元数据写回、三皮肤徽标按 kit 收口 | 含产物表 |
| [1.5.2](Renomio-1.5.2-RELEASE-NOTES.md) | 规则链侧栏改固定两档，宽档在默认窗口可用 | 含产物表 |

1.5.0 / 1.5.1 当时未留归档说明（说明只发在 Release body，仓库内无副本）。

## 1.4.x

| 版本 | 主题 |
| --- | --- |
| [1.4.7](Renomio-1.4.7-RELEASE-NOTES.md) | 按 v3 自查把可见缺陷与交互不一致一次修完 |
| [1.4.6](Renomio-1.4.6-RELEASE-NOTES.md) | 规则链浮窗收起不再瞬隐，开合变成一对动画 |
| [1.4.5](Renomio-1.4.5-RELEASE-NOTES.md) | 规则链浮窗与文件列表卡片对齐，窄窗不再给「固定展开」 |
| [1.4.4](Renomio-1.4.4-RELEASE-NOTES.md) | 规则链拉宽后改排两列 |
| [1.4.3](Renomio-1.4.3-RELEASE-NOTES.md) | 设置弹窗不再被浮层压住；启动不再带回上次输入 |
| [1.4.2](Renomio-1.4.2-RELEASE-NOTES.md) | 焦点竖线贴合面板、渐隐两端更软；macOS 更新通道修复 |
| [1.4.1](Renomio-1.4.1-RELEASE-NOTES.md) | 右边距回归、提示与三皮肤一致性修复 |
| [1.4.0](Renomio-1.4.0-RELEASE-NOTES.md) | 规则链右缘指示与触发区收口 |

## 1.3.x

| 版本 | 说明 |
| --- | --- |
| [1.3.10](Renomio-1.3.10-RELEASE-NOTES.md) | 规则链仅「固定 / 自动折叠」两态 |
| [1.3.9](Renomio-1.3.9-RELEASE-NOTES.md) | 见正文 |
| [1.3.8](Renomio-1.3.8-RELEASE-NOTES.md) | 见正文 |
| [1.3.7](Renomio-1.3.7-RELEASE-NOTES.md) | 见正文 |
| [1.3.6](Renomio-1.3.6-RELEASE-NOTES.md) | 见正文 |
| [1.3.5](Renomio-1.3.5-RELEASE-NOTES.md) | 见正文 |
| [1.3.4](Renomio-1.3.4-RELEASE-NOTES.md) | 见正文 |
| [1.3.3](Renomio-1.3.3-RELEASE-NOTES.md) | 见正文 |
| [1.3.2](Renomio-1.3.2-RELEASE-NOTES.md) | 见正文 |
| [1.3.1](Renomio-1.3.1-RELEASE-NOTES.md) | 见正文 |
| [1.3.0](Renomio-1.3.0-RELEASE-NOTES.md) | 1.3.0 正式版 |
| [1.3.0-RC14](Renomio-1.3.0-RC14-RELEASE-NOTES.md) | 候选版 |
| [1.3.0-RC13](Renomio-1.3.0-RC13-RELEASE-NOTES.md) | 候选版 |
| [1.3.0-RC12](Renomio-1.3.0-RC12-RELEASE-NOTES.md) | 候选版 |

## 归档

- [真机升级实测（1.0.0 → 1.1.0-alpha1）](归档-升级实测.md)：早期匿名下载、静默安装与覆盖升级的现场记录，含仍未验证的项。

## 维护约定

- 新增版本：在对应系列表格最上方加一行，`release/<版本>/notes.md` 作为 Release body，`Renomio-<版本>-RELEASE-NOTES.md` 归档到本目录（含产物表）。
- README 只保留当前版本的产物表与三条要点，历史数值全部回到本目录，避免 README 逐版变长。
- 旧版本不再改正文；如需更正，在该版标题后加「（YYYY-MM-DD 修订）」并说明原因。
