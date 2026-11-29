# Renomio 1.3.0-RC12

发布日期：2026-11-29

## 本版变更

### 亮暗主题修复

HIG 与 Fluent 2 两套皮肤此前把标题栏、命令条、路径条、规则栏、检查器与底部执行条写死为浅色，切换到深色主题后只有内容区变暗，形成“上半截白、下半截黑”。现在这些外壳表面统一改为跟随主题的变量，Material 3 一并纳入回归检查。

### 设置入口调整

- 设置从工具栏「更多」菜单移出，改成标题栏右侧的常驻齿轮按钮，占用原亮暗主题切换按钮的位置。
- 亮暗主题切换按钮移除；浅色 / 深色 / 跟随系统仍保留在设置面板内。
- macOS 使用系统原生标题栏、不渲染自绘 `Titlebar`，设置入口自动落到命令条最右侧。

### 回归守卫

- 新增三套皮肤暗色外壳断言：标题栏、命令条、路径条、规则栏、检查器、底部执行条六个表面逐项检查。
- 更多菜单断言改为确认「设置」项已移除、标题栏设置按钮存在。
- E2E 与设计审计脚本同步改用新的设置入口。

## 验证

- CI（tag `v1.3.0-RC12`，run 46225658319）：10 个 job 全部成功
- E2E：431 通过 / 0 失败
- Rust core：449 通过 / 0 失败
- 设计稿同视口渲染审计：通过（几何 ≤2px）
- 版本自测：23/23
- 更新链守卫：40/0
- 打包合规检查：28/28
- 孤儿样式：0（清理 RC11 遗留 6 个）
- 三平台 6 个产物 updater 签名：文件签名与全局签名全部双 PASS，keyid `a1d8edb60bbc50fd`

## 发布产物

| 平台 | 文件 | 大小 |
| --- | --- | --- |
| Windows | `Renomio_1.3.0-RC12_x64-setup.exe` | 3,385,922 B |
| Windows | `Renomio_1.3.0-RC12_x64_en-US.msi` | 4,268,032 B |
| macOS（Apple Silicon） | `Renomio_1.3.0-RC12_aarch64.dmg` | 4,553,888 B |
| macOS（Apple Silicon，更新包） | `Renomio.app.tar.gz` | 4,109,365 B |
| Linux | `Renomio_1.3.0-RC12_amd64.AppImage` | 87,837,176 B |
| Linux | `Renomio_1.3.0-RC12_amd64.deb` | 4,365,956 B |

完整 SHA256 见同 Release 的 `SHA256SUMS`。

## 安装说明

- Windows 提供 NSIS 与 MSI 两种安装包；NSIS 可选安装范围，MSI 为机器级安装。
- 安装包未做 Authenticode 代码签名，首次运行 Windows SmartScreen 会提示未知发布者。
- updater 签名已生成，应用内自动更新可用。
- 安装与更新均不会删除 `%APPDATA%\app.renomio.desktop` 下的用户数据。
