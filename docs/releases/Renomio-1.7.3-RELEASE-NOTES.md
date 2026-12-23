# Renomio 1.7.3

1.7.3 补的是**行之外那一维**：1.7.2 让读屏知道了「第几行」，但列这一维整个是空的——表头和单元格都没有表格角色，按列导航进不去；点列头排序是纯视觉变化，读屏不知道按哪列、升还是降。

1.7.2 给文件表补了 `aria-rowcount` 与 `aria-rowindex`，行位置能读了。顺着同一族往下问就暴露三个洞：`role="table"` 下面的列头和单元格还是裸 `div`，没有 `columnheader` / `cell`，读屏不会进入表格模式，`Ctrl+Alt+方向键` 按列走一步就掉出来；列数是可变的（列菜单能开关列），但表格没写 `aria-colcount`、列没写 `aria-colindex`；点了列头排序，升序箭头是画出来的，`aria-sort` 一个都没有。

## 本版修正

- **列头与单元格补上表格角色**。表头 7 列（含首列勾选/拖拽列）都是 `role="columnheader"`，每行 7 个单元格都是 `role="cell"`，两侧数量与列头一一对应。
- **列位置随列开关变化**。表格写 `aria-colcount`（启用列数 + 1），列头与单元格各自写 `aria-colindex`（首列 1，数据列从 2 起）。列菜单里关掉一列，`aria-colcount` 立刻从 7 变 6，不是写死的常量。
- **排序方向写进 `aria-sort`**。名称 / 大小 / 修改时间三列可排序：未排序报 `none`，点一次 `ascending`，再点 `descending`，点「恢复手动顺序」回到 `none`。位置、新名称、状态三列不可排序，不写这个属性（留空而不是假报 `none`）。

## 验收

- 三皮肤 E2E：hig / fluent / material 各 **637 通过 / 0 失败**（比 1.7.2 多 3 条判据；判据先行时 634 通过 / 3 失败，三条读数与探针 `table-audit` 完全一致才动代码）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
- 本版无视觉变化，皮肤、配色、间距、动效一处未动。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.7.3_x64-setup.exe` | 待发版填 | 待发版填 |
| Windows | `Renomio_1.7.3_x64_en-US.msi` | 待发版填 | 待发版填 |
| macOS (arm64) | `Renomio_1.7.3_aarch64.dmg` | 待发版填 | 待发版填 |
| macOS (arm64) | `Renomio_1.7.3_aarch64.app.tar.gz` | 待发版填 | 待发版填 |
| macOS (arm64) | `Renomio_1.7.3_arm64.app.zip` | 待发版填 | 待发版填 |
| Linux | `Renomio_1.7.3_amd64.AppImage` | 待发版填 | 待发版填 |
| Linux | `Renomio_1.7.3_amd64.deb` | 待发版填 | 待发版填 |

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。
