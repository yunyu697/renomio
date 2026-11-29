# 设置弹窗设计规范（Settings Dialog）

- 适用项目：Renomio
- 组件版本：1.0（2026-11-29）
- 设计基线：用户已确认「三套规范各自设计」——HIG / Fluent 2 / Material 3 各自落地，不共用同一套外观只换颜色。
- 令牌源：`app/design/settings-dialog.tokens.json`
- 实现：`app/src/components/Drawer.tsx`、`app/src/styles/shell.css`、三套 `*-refresh.css`
- 自动验收：`app/e2e/run.mjs` 读取同一份令牌文件，对比 computed style 与 DOM 几何

## 1. 结构规范

```text
.settings-mask（全屏遮罩，点击关闭）
└─ .drawer.settings-dialog（角色 dialog，aria-modal，固定 980×600）
   ├─ .settings-dialog-head（标题 / 说明 / 关闭）
   └─ .settings-dialog-body（grid: 侧栏 + 内容）
      ├─ .settings-nav（固定宽度，6 个分类）
      │  ├─ .settings-nav-eyebrow
      │  ├─ .settings-nav-list[role=tablist]
      │  │  └─ .settings-nav-item × 6（role=tab，↑↓←→/Home/End）
      │  └─ .settings-nav-size（窗口固定尺寸提示）
      └─ .settings-main（独立滚动）
         └─ .settings-pane[role=tabpanel] × 6
```

分类映射：

| 分类 | 面板 id | 内容 |
| --- | --- | --- |
| 界面外观 | `appearance` | 界面风格、明暗、配色、语言、布局 |
| 命名安全 | `names` | 严格 Windows 名、只读跳过、非法字符、长度/空名、隐藏文件、冲突策略 |
| 用户变量 | `vars` | USER0–USER9 |
| 数据与集成 | `data` | 规则历史、设置文件、资源管理器菜单、桌面快捷方式、数据自检与修复 |
| 权限与运行 | `system` | 管理员权限、旧数据迁移、运行环境 |
| 更新 | `updates` | 检查更新、下载、安装、更新源 |

交互约束：

- 尺寸固定，`resize: none`，无拖拽把手；窗口最小 1100×640 时仍为 980×600。
- 仅标题栏齿轮一个入口；关闭方式为 X、Esc、点击弹窗外部遮罩。
- 打开时焦点落在弹窗容器，Tab 可进入分类；分类支持方向键与 Home/End。
- 内容区独立滚动，侧栏不随内容滚动。
- 历史与关于仍为右侧抽屉，不复用设置弹窗容器。

## 2. 设计令牌

全局：

| 令牌 | 值 |
| --- | --- |
| width | 980 |
| height | 600 |
| maskPadding | 16 |
| headerHeight | 56 |
| mainPaddingX | 20 |
| navCategoryCount | 6 |

皮肤差异：

| 令牌 | HIG | Fluent 2 | Material 3 |
| --- | --- | --- | --- |
| radius | 14px | 8px | 28px |
| navWidth | 208px | 212px | 220px |
| navItemHeight | 34px | 36px | 40px |
| navItemRadius | 7px | 4px | 999px |
| sectionRadius | 10px | 4px | 16px |
| headerHeight | 56px | 56px | 62px |

皮肤视觉规则：

- **HIG**：半透明侧栏、发丝线分隔、14px 圆角、选中项 accent-weak 底 + accent 文字。
- **Fluent 2**：8px 圆角、Mica 侧栏、选中项白底 + 左侧 3px accent 竖条 + 1px 外框。
- **Material 3**：28px 大圆角、tonal 侧栏、40px 高胶囊选中项、16px 内容卡圆角、标题 18px/500。

## 3. 实现映射

| 设计对象 | DOM / CSS | 实现文件 |
| --- | --- | --- |
| 固定尺寸 | `--settings-dialog-width/height` | `shell.css` |
| 头部高度 | `--settings-header-height` | `shell.css` + 三套皮肤 |
| 侧栏宽度 / 背景 | `--settings-nav-width`、`--settings-nav-bg` | `shell.css` + 三套皮肤 |
| 分类项 | `--settings-nav-item-height/radius` | `shell.css` + 三套皮肤 |
| 内容卡 | `--settings-section-radius` | `shell.css` + 三套皮肤 |
| 分类状态 | `.settings-nav-item.on`、`aria-selected` | `Drawer.tsx` |
| 面板显隐 | `.settings-pane[hidden]` | `Drawer.tsx` + `shell.css` |
| 独立滚动 | `.settings-main { overflow:auto }` | `shell.css` |
| 关闭 | `closeDrawer`、mask 点击、Esc | `Drawer.tsx` + `App.tsx` |

## 4. 自动验收

`app/e2e/run.mjs` 直接读取 `settings-dialog.tokens.json`，不手写期望值：

- DOM 实测宽高、居中偏差、`resize:none`、侧栏宽度、内容 `overflow:auto`、6 个分类。
- 读取同一元素的 CSS 自定义属性，逐项对比令牌文件。
- 三套皮肤分别读取 radius / navWidth / itemHeight / itemRadius / sectionRadius / headerHeight，并要求侧栏底色不同。
- 最小窗口 1100×640 @150% DPI 下再次验证 980×600 与四边不越界。
- 分类点击、键盘 ↓ 移动焦点、面板显隐。
- 实拍：
  - `app/e2e/screenshots/settings-hig-light.png`
  - `app/e2e/screenshots/30-settings-dialog-hig.png`
  - `app/e2e/screenshots/skin-fluent-settings-light.png`
  - `app/e2e/screenshots/skin-material-settings-light.png`
  - `app/e2e/screenshots/skin-hig-settings-dark.png`
  - `app/e2e/screenshots/skin-fluent-settings-dark.png`
  - `app/e2e/screenshots/skin-material-settings-dark.png`
  - `app/e2e/screenshots/14-min-settings-1100x640-150dpi.png`
