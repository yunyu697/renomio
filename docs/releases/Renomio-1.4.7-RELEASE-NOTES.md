# Renomio 1.4.7 — 按 v3 自查把可见缺陷与交互不一致一次修完

发布日：2026-12-02 ｜ 类型：正式版补丁 ｜ 上一版：1.4.6

## 这一版改了什么

v3 界面自查与功能对账列出的 P0/P1/P2 已按建议顺序落地。核心不是新增功能，而是把「看得到但不对」和「点了会困惑」的地方收口。

### 可见缺陷

- **HIG 表头穿透**：表头改成实色背景 + `sticky` + 独立层级，滚动行文字不再从表头后面透出来。探针实测 `.thead` 背景 `rgb(255,255,255)`、`z-index:2`、高 31px。
- **命令按钮被裁切**：命令弹窗条目不再出现横向溢出，`Delete` 右缘 984px，小于弹窗右缘 1010px。
- **规则链拖动挤爆主表**：位置列最小宽从 346px 收到 120px，主表六列内容宽降到约 722px；规则链拖到 612px 时主表 `client 768 / scroll 768`，两列规则仍是 3+2，不再为了不溢出把规则链压到只剩一列。
- **HIG 宽窗快照入口**：宽窗下补上快照入口，不再只有窄窗能进。

### 交互一致性

- 检查器开合不再写入设置，重启统一收起，避免「上次展开」把列表挤掉。
- 历史抽屉改为从左侧入场，入口在左、面板也从左出；提示条与抽屉按矩形不相交判断，不再机械要求某一侧让位。
- 900px 窄窗保留七列，放得下不横向滚动、放不下才允许滚动。
- 更多菜单补「关于」，与命令、快捷键组成三项。
- 属性编辑、方案导出、规则清空、方案删除/载入、命令删除/覆写、修复操作都补了页内二次确认；关闭未保存内容时先确认，不再直接丢改动。
- 重复面板默认折叠，展开后标题 sticky、每行只显示文件名，完整路径进 `title`。
- 新名称高亮改用内边距 + 外扩阴影，不再制造视觉上的「假空格」。
- 快捷键窗打开时仍执行 Tab 焦点循环，Esc 交回快捷键窗自身处理。

### 清理

- 删除 `ListTab` / `PhotoGroup` 类型及 store 中对应的 `listTab` / `photoGroup` 字段、接口和初始值。
- 按七个命名空间扫描，确认 105 条零引用文案；五套 locale 各删 105 条，共 525 行；另删 `nav.metaHint` / `nav.viewOnly` 8 行。
- 清掉本轮改动留下的孤儿样式 `.scope-list`，`test:css` 为 0。

## 验证

- `npm run build` 通过；最终产物 `index-BSwdpJ1T.js` 2,645.56 kB、`index-D3H2OUOv.css` 174.85 kB。
- `renomio-core`：**450 通过 / 0 失败**。
- 三套皮肤完整 E2E：HIG **508 / 0**、Fluent 2 **508 / 0**、Material 3 **508 / 0**（上一版 506，新增未保存关闭确认与快捷键窗焦点回归）。
- `test:i18n`：25 / 0；`tokens:check`：69 个令牌、亮/暗两套一致；`test:css`：0 孤儿选择器。
- Windows 签名构建本地预检：NSIS 3,392,273 B、MSI 4,284,416 B；`test:bundle` 14 条全过。
- 六个 updater 包用配置内公钥离线验签 **6/6 PASS**，并核对 trusted comment 的 `file:` 与 `version:1.4.7`。

## 产物

tag CI `46868954076` 十个 job 全绿。三平台产物连同 `.sig`、`SHA256SUMS` 与 `latest.json` 共 15 个资产进入 `v1.4.7` Release 并标记 latest：

| 平台 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.4.7_x64-setup.exe` | 3,399,273 B | `2402121aa178840339cfb25ccae2cdc02426e7f4155c0b38e9acaee56aa0a7c6` |
| Windows MSI | `Renomio_1.4.7_x64_en-US.msi` | 4,284,416 B | `b4380936793ac807b2fa3006d9dca6fd913b90cd2bdcd0b52f428acbc538d706` |
| macOS 更新归档 | `Renomio_1.4.7_aarch64.app.tar.gz` | 4,123,821 B | `dd8d371b593430dccb84f8fef2b4128ed4ffa022c6da7a12dd565f164514ce7e` |
| macOS dmg | `Renomio_1.4.7_aarch64.dmg` | 4,569,712 B | `b38841c7c00f7bf8e61001e362c365069786db6f52e61ece94ae3f9475e3920f` |
| macOS zip | `Renomio_1.4.7_arm64.app.zip` | 3,996,173 B | `4bc08376c2f3d4b88f9d3b79ae8080c556a8afdf2cb497441f150ea136a8211c` |
| Linux AppImage | `Renomio_1.4.7_amd64.AppImage` | 87,849,464 B | `3566e0b4503b8c3abef37beb8c857ac3f772e248b5bf12ac461899917ae4adf3` |
| Linux deb | `Renomio_1.4.7_amd64.deb` | 4,382,230 B | `194f9ed7c46f1910b07b3917f3f2fd9334bf41b6061f867f71b5d2044fdabba3` |

macOS 更新归档在 CI 里固定名 `Renomio.app.tar.gz`，上传前改名 `Renomio_1.4.7_aarch64.app.tar.gz`，字节不变，并以 `--app-version 1.4.7` 重签。滚动清单 `latest.json` 覆盖到 `updates` release 后回读核对。

## 边界

- Windows 安装包仍未做 Authenticode 代码签名，SmartScreen 会提示未知发布者；updater `.sig` 已验签。
- macOS 仍为 ad-hoc 签名、不公证，首次打开需右键打开或放行 Gatekeeper。
- P2-15 只完成命名方案 30 条上限；方案/最近/命令/更新镜像仍在 localStorage，跨机迁移需要 core 侧扩展 INI schema。
- P2-19 一次性提权已在真实安装包上复测成功路径：管理员实例启动、列表保留、UIPI 提示正确；UAC“取消”分支受测试机策略（`ConsentPromptBehaviorAdmin=0`）限制不可达，未验证。
- 真实 Tauri 窗口内已复测原生文件夹/文件对话框与真实 ACL 拒绝；托盘未实现，不属于 1.4.7 能力。显式 DENY ACE 场景下管理员重试仍失败，文案仍提示“管理员重启”，见界面自查报告第九节。
