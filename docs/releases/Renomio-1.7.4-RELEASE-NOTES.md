# Renomio 1.7.4

1.7.4 补的是**右键菜单那一层语义**：1.6.8 量过子菜单摆在哪儿，但从没量过它对读屏说了什么——当前选中哪一项、这一行下面还有没有菜单、一个菜单里到底有几层。

从 1.7.2 到 1.7.3 都在补「表格说了什么」（第几行、第几列、按哪列排），把同一套问法搬到右键菜单上就露出三个洞：排序方式和行高密度都是互斥单选，勾只画在一个小对勾图标里，读屏听到的是六个普通命令；「排序方式」「行高密度」这两行按下去会展开子菜单，却没声明 `aria-haspopup`，展开后也没有 `aria-expanded`；最外层 `<div role="menu">` 和里面每一层的 `.ctx-list` 都写了 `role="menu"`，真正承担子菜单的容器反而没有角色、也没有名字。

## 本版修正

- **勾选项变成单选组**。排序方式（名称 / 修改时间 / 大小 / 手动）与行高密度（舒适 / 紧凑）的每一项都是 `role="menuitemradio"`，选中态写进 `aria-checked`，与模型里的 `checked` 同源。选另一项后勾选立刻转移，读屏能报「已选中 1/4」而不是沉默。
- **子菜单会声明自己**。带子菜单的两项写 `aria-haspopup="menu"`，展开写 `aria-expanded="true"`、收起写 `"false"`；触发项另有 `id="ctx-trigger-…"`，供子菜单回指。
- **菜单只声明一层 `menu`**。`.ctx-list` 退回纯布局容器，`.ctx-sub`（真正的子菜单）拿到 `role="menu"` 与 `aria-labelledby` 指向展开它的那一项，读屏会念「排序方式，菜单」而不是一段无名菜单。

## 验收

- 三皮肤 E2E：hig / fluent / material 各 **640 通过 / 0 失败**（比 1.7.3 多 3 条判据；判据先行时 hig 637 通过 / 3 失败，三条读数 `radioCount:0 / checked:[]`、`haspopup:null / expanded:null`、`listMenus:2 / subRole:null / subNamed:false / menuInMenu:2` 与探针一致才动代码）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
- 本版无视觉变化：对勾、箭头、缩进、行高、菜单位置与翻转一处未动。
- 未覆盖：NVDA / 讲述人实听 `menuitemradio` 的「已选中 1/4」与子菜单展开播报；列菜单用的是原生 `<input type="checkbox">`，不属本族。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.7.4_x64-setup.exe` | 待填 | 待填 |
| Windows | `Renomio_1.7.4_x64_en-US.msi` | 待填 | 待填 |
| macOS (arm64) | `Renomio_1.7.4_aarch64.dmg` | 待填 | 待填 |
| macOS (arm64) | `Renomio_1.7.4_aarch64.app.tar.gz` | 待填 | 待填 |
| macOS (arm64) | `Renomio_1.7.4_arm64.app.zip` | 待填 | 待填 |
| Linux | `Renomio_1.7.4_amd64.AppImage` | 待填 | 待填 |
| Linux | `Renomio_1.7.4_amd64.deb` | 待填 | 待填 |

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。
