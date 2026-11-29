# Renomio 1.3.0-RC13

发布日期：2026-11-29

## 本版变更

### 启动不再自动载入上次列表

桌面端此前会从本地会话恢复上次的文件列表，并重新扫描路径。现在每次启动都从空列表开始，同时清理旧版本遗留的会话记录，避免误对上次文件执行批量改名。浏览器演示模式仍保留原有会话行为。

### Fluent 2 窗口控制按钮对齐

Fluent 2 标题栏的最小化 / 最大化 / 关闭按钮改为与设置齿轮同高（28px）、同轴垂直居中，不再贴标题栏顶部排布。

### 窄窗规则链入口修复

布局在窗口宽度小于 1280px 时收起规则链，但三套皮肤的 CSS 到 1220px 就隐藏了展开按钮，导致 1221–1279px 这一段规则面板消失且没有任何入口。现在断点统一为 1280px：该区间列表头保留「规则链 N」按钮，点击后以带遮罩的浮层展开，点遮罩或面板收起按钮可关闭。

### 回归守卫

- 新增启动与重载后列表为空断言；原依赖自动恢复的用例改为显式重新添加文件。
- 新增 Fluent 2 右上角三键与设置按钮同高同轴断言（中心差 ≤0.6px、高度相等）。
- 新增 1272px 窄窗规则链收起 → 入口可见 → 点击展开 → 遮罩可关闭断言。
- 列头排序断言改为按文件名核对真实 entry 下标，不依赖初始顺序。

## 验证

- tag CI（`v1.3.0-RC13`，run 46229037513）：10 个 job 全部成功
- E2E：436 通过 / 0 失败
- Rust core：449 通过 / 0 失败（沿用 RC12 结果，本版未改 core）
- TypeScript 与 Vite 构建：通过
- 设计稿同视口渲染审计：通过（几何 ≤2px）
- 孤儿样式：0
- 版本校验：`VERSION=1.3.0-RC13`，清单 5 处一致
- 三平台 6 个产物 updater 签名：文件签名与全局签名全部双 PASS，keyid `a1d8edb60bbc50fd`

## 发布产物

| 平台 | 文件 | 大小 |
| --- | --- | --- |
| Windows | `Renomio_1.3.0-RC13_x64-setup.exe` | 3,368,495 B |
| Windows | `Renomio_1.3.0-RC13_x64_en-US.msi` | 4,616,192 B |
| macOS（Apple Silicon） | `Renomio_1.3.0-RC13_aarch64.dmg` | CI 产物 |
| macOS（Apple Silicon，更新包） | `Renomio.app.tar.gz` | CI 产物 |
| Linux | `Renomio_1.3.0-RC13_amd64.AppImage` | CI 产物 |
| Linux | `Renomio_1.3.0-RC13_amd64.deb` | CI 产物 |

完整 SHA256 见同 Release 的 `SHA256SUMS`。

## 安装说明

- Windows 提供 NSIS 与 MSI 两种安装包；NSIS 可选安装范围，MSI 为机器级安装。
- 安装包未做 Authenticode 代码签名，首次运行 Windows SmartScreen 会提示未知发布者。
- updater 签名已生成，应用内自动更新可用。
- 安装与更新均不会删除 `%APPDATA%\app.renomio.desktop` 下的用户数据。
