# Renomio 文档索引

当前事实源：根 `README.md`、`AGENTS.md`、`VERSION` 与 GitHub Release。文档只做解释与证据，出现冲突时以上述事实源为准。

## 当前工程文档

| 主题 | 文档 |
| --- | --- |
| 功能对账与缺口 | [FEATURE-GAP.md](FEATURE-GAP.md) |
| 规则语义与边界 | [规则语义确认清单.md](规则语义确认清单.md) |
| 界面结构与 HIG 基线 | [界面重构-HIG基线.md](界面重构-HIG基线.md) |
| 设置弹窗结构与令牌 | [../app/design/settings-dialog-spec.md](../app/design/settings-dialog-spec.md) |
| 签名与打包流程 | [签名与打包流程.md](签名与打包流程.md) |
| 应用内更新真机记录 | [更新链路真机记录.md](更新链路真机记录.md) |
| 命令行无头执行 | [CLI.md](CLI.md) |

## 版本说明

- [1.4.7](releases/Renomio-1.4.7-RELEASE-NOTES.md) — 按 v3 自查修复 HIG 表头穿透、命令按钮裁切、规则链拖动挤压主表，并统一二次确认与开合行为；三皮肤 E2E 各 508/0，当前正式版
- [1.4.6](releases/Renomio-1.4.6-RELEASE-NOTES.md) — 规则链浮窗展开/收起成为一对动画：收起先播退场再卸载，不再瞬隐；三皮肤各自时长与曲线（tokens v7）
- [1.4.5](releases/Renomio-1.4.5-RELEASE-NOTES.md) — 规则链浮窗与文件列表卡片四边对齐；窄窗/紧凑视图不再显示无效的「固定展开」（含四类显示与行为冲突收口）
- [1.4.4](releases/Renomio-1.4.4-RELEASE-NOTES.md) — 规则链拉宽到 560px 以上后同一条链改排两列，三皮肤栏距 12 / 8 / 16
- [1.4.3](releases/Renomio-1.4.3-RELEASE-NOTES.md) — 设置弹窗打开时右缘浮层整体让位；启动不再回填上一次会话的输入（所有输入框）
- [1.4.2](releases/Renomio-1.4.2-RELEASE-NOTES.md) — 焦点光带贴死面板、竖向渐隐拉长到 1/4 高（tokens v5）；含 macOS 更新包被清单拒绝的白名单修复
- [1.4.1](releases/Renomio-1.4.1-RELEASE-NOTES.md) — 白卡右边距回归、窄窗扫描标签、浮层几何与三皮肤验收口径
- [1.4.0](releases/Renomio-1.4.0-RELEASE-NOTES.md) — 规则链右缘「分隔线渐隐」提示与触发区收口（方案 04）
- [1.3.10](releases/Renomio-1.3.10-RELEASE-NOTES.md) — 规则链收成「固定 / 自动折叠」两态、右缘焦点指示与延迟
- [1.3.9](releases/Renomio-1.3.9-RELEASE-NOTES.md) — 父子同批改名与改名缓存失效修复
- [1.3.8](releases/Renomio-1.3.8-RELEASE-NOTES.md) — 预览冲突单调收敛、预览选项统一来源、`<IF:>` 运算符
- [1.3.7](releases/Renomio-1.3.7-RELEASE-NOTES.md) — 规则链贴右缘自动展开、紧凑视图入口与例外词长度变化修复
- [1.3.6](releases/Renomio-1.3.6-RELEASE-NOTES.md) — 规则错误与冲突检测修复、列表横向滚动、规则链宽窄窗折叠
- [1.3.5](releases/Renomio-1.3.5-RELEASE-NOTES.md) — 规则文本持久化与替换规则静默失效修复
- [1.3.4](releases/Renomio-1.3.4-RELEASE-NOTES.md) — 替换词首尾空格兜底
- [1.3.3](releases/Renomio-1.3.3-RELEASE-NOTES.md) — 更新后置灰与列表选择修复
- [1.3.2](releases/Renomio-1.3.2-RELEASE-NOTES.md) — 布局移出设置并改为始终可拖动
- [1.3.1](releases/Renomio-1.3.1-RELEASE-NOTES.md) — 布局入口、分栏拖动与规则链收起行为统一
- [1.3.0](releases/Renomio-1.3.0-RELEASE-NOTES.md) — 输入框修复与布局独立入口
- [1.3.0-RC14](releases/Renomio-1.3.0-RC14-RELEASE-NOTES.md) — 设置弹窗与三皮肤
- [1.3.0-RC13](releases/Renomio-1.3.0-RC13-RELEASE-NOTES.md)
- [1.3.0-RC12](releases/Renomio-1.3.0-RC12-RELEASE-NOTES.md)

## 历史归档

见 [archive/README.md](archive/README.md)。归档内容只作历史证据，不代表当前实现或当前发布状态。

## 参考

- [商业改名软件实证与跨平台重构方案](reference/商业改名软件-实证分析与跨平台重构方案.md)

## 目录约定

- `docs/` 顶层：当前仍有效的工程文档。
- `docs/releases/`：已发布版本的说明。
- `docs/archive/`：过期交接、阶段收口、旧版发布说明与 P0 设计稿。
- `docs/reference/`：外部产品实证与长期背景资料。
