# Renomio 1.3.0-RC14

发布日期：2026-11-29

## 本版变更

### 设置改为固定尺寸居中弹窗

设置不再从右侧拉出一列长抽屉，改为居中的固定尺寸弹窗，宽高锁定 **980 × 600**，不可拖动缩放，也没有缩放手柄。窗口小于 1012 × 632 时仅做四边兜底收敛；产品最小窗口 1100 × 640 下仍保持 980 × 600。

### 左侧分类导航

设置内容由原来的纵向单列拆成 6 类，左侧固定导航、右侧内容独立滚动：

1. 界面外观：界面风格、明暗、配色、语言、布局
2. 命名安全
3. 用户变量 USER0–USER9
4. 数据与集成：规则历史、设置文件、资源管理器菜单、桌面快捷方式、数据自检与修复
5. 权限与运行：管理员权限、旧数据迁移、运行环境
6. 更新

分类支持点击与 `↑↓←→/Home/End` 键切换；打开时焦点落在弹窗容器，关闭保留 X、Esc、点击外部遮罩三种方式。标题栏齿轮仍是唯一设置入口。

### 三套规范各自实现

HIG、Fluent 2、Material 3 使用同一信息架构，但各自落地对应的圆角、侧栏宽度、导航项高度、选中态与控件层级，不是共用同一套 DOM 只换颜色。

| 皮肤 | 圆角 | 侧栏 | 导航项 | 选中态 | 内容卡 |
| --- | --- | --- | --- | --- | --- |
| HIG | 14px | 208px | 34px | 7px 圆角，accent-weak 底 | 10px |
| Fluent 2 | 8px | 212px | 36px | 4px 圆角，白底 + 3px 左侧强调条 | 4px |
| Material 3 | 28px | 220px | 40px | 999px 胶囊 | 16px |

### 设计与自动验收

新增设计令牌源 `app/design/settings-dialog.tokens.json` 与结构规范 `app/design/settings-dialog-spec.md`。E2E 直接读取同一份令牌文件，与三套皮肤同一元素的 CSS 自定义属性逐项比对，不手写期望值。

## 验证

- E2E：441 通过 / 0 失败
- 设置弹窗几何：980 × 600、居中偏差 0、`resize:none`
- 最小窗口 1100 × 640 @150% DPI：仍为 980 × 600，四边不越界
- 分类点击、键盘切换、焦点同步：通过
- 三皮肤设置令牌：radius / navWidth / itemHeight / itemRadius / sectionRadius / headerHeight 全部一致
- 孤儿样式：0
- 设计令牌校验：通过
- TypeScript 与 Vite 构建：通过
- Rust core：沿用 RC13 的 449 / 0，本版未改 core
- 版本校验：`VERSION=1.3.0-RC14`，清单 5 处一致

## 发布产物

| 平台 | 文件 | 大小 |
| --- | --- | --- |
| Windows | `Renomio_1.3.0-RC14_x64-setup.exe` | 3,387,610 B |
| Windows | `Renomio_1.3.0-RC14_x64_en-US.msi` | 4,272,128 B |
| macOS（Apple Silicon） | `Renomio_1.3.0-RC14_aarch64.dmg` | 4,558,387 B |
| macOS（Apple Silicon，更新包） | `Renomio.app.tar.gz` | 4,113,603 B |
| macOS（Apple Silicon，应用打包） | `Renomio_1.3.0-RC14_arm64.app.zip` | 3,984,762 B |
| Linux | `Renomio_1.3.0-RC14_amd64.AppImage` | 87,837,176 B |
| Linux | `Renomio_1.3.0-RC14_amd64.deb` | 4,366,652 B |

完整 SHA-256 见同 Release 的 `SHA256SUMS`。

## 安装说明

- Windows 提供 NSIS 与 MSI 两种安装包；NSIS 可选安装范围，MSI 为机器级安装。
- 安装包未做 Authenticode 代码签名，首次运行 Windows SmartScreen 会提示未知发布者。
- updater 签名已生成，应用内自动更新可用。
- 安装与更新均不会删除 `%APPDATA%\app.renomio.desktop` 下的用户数据。
