# Renomio 1.9.9 发布说明

- 版本：**1.9.9**（M7「状态通道全站清点」）
- 日期：2026-12-26
- tag：`v1.9.9`
- 上一版：1.9.8（2026-12-26）

## 这一版解决什么

高对比度（Windows「对比度主题」）下，「选中 / 开启 / 当前」这类状态一直有个慢性的漏：专项补了七轮，但每轮都是**按已经想到的元素逐个补**，1.9.7 新加的进行态就漏了（1.9.8 才补回来）。根子不是补得慢，是没有一张「界面上到底有多少个状态面」的清单——补到哪儿算完没人说得清。

这一版先把清单立起来（`app/design/forced-states.json`，27 个面），再照清单补通道，最后用「清单门禁 + 真渲染探针 + 反证」三层兜住，让它不再靠人记。

## 清点结果

扫五份样式（`app.css` / `shell.css` / `hig-refresh.css` / `fluent-refresh.css` / `material-refresh.css`）里所有状态词、且只声明 `background / box-shadow / color`、没有 `border / outline` 的规则：42 条候选，归并成 27 个面。其中历轮专项已覆盖 9 个，**其余 18 个面在高对比度下整片自失明**——状态只活在一层作者颜色里，那一层被系统色抹平，界面就看不出「哪一条是当前项」。

## 补的是什么（21 组规则，不动几何）

`app/src/styles/forced-colors.css` 115 → 247 行，全部写在 `@media (forced-colors: active)` 内、只用系统色关键字、不改任何尺寸、内距、行高与位移：

| 类别 | 通道 | 覆盖的界面 |
| --- | --- | --- |
| 菜单 / 按钮类「一列里当前这一条」 | `Highlight` 实底 + `HighlightText` 反色 | 筛选项、右键菜单当前项、抽屉页签、检查器段控、预设 chip、文本编码目标、图标按钮开钉、撤回条目、规则查找菜单、设置左侧分类、迷你单选 |
| 行 / 卡类「里面有数据」 | `2px` 系统色内描边（不反转底色） | 表格选中行、规则卡当前、迷你表格当前行、迷你单选当前行 |
| 形状类 | 空心 / 实心形状差 | 规则启用点（底色 `Canvas` + `CanvasText` 描边 → 开态 `CanvasText` 实心） |
| 语义要分开的两种态 | 实线 `Highlight` vs 虚线 `CanvasText` | 规则卡「当前」对「拖放落点」 |
| 二次确认 | `CanvasText` 实描边；危险项再加 `Highlight` 环 + 反色实底 | 执行确认、删除确认 |

## 判据三层（都在仓库里，跑一次就能复现）

1. **清单门禁**：`test:motion` 第 ⑬ 条 `forced-state`——状态选择器没在清单归属即红；清单登记的 `forced` 选择器必须逐字出现在样式里；每个面必须有探针读数或写明 `staticOnly` 理由；清单里不许有死条目；`@media (forced-colors)` 内禁止声明动效。首跑 26 处红，改完 0 违规，夹具自测 32/32。
2. **真渲染**：`probe-motion` 第 ⑪ 段，走真实入口把面点出来再读 computed——表头全选复选框、右键菜单当前项（用方向键真的把当前项摆出来）、规则启用徽标、规则卡当前/展开、规则说明开关开态、筛选菜单当前项、筛选触发按钮。矩阵 259 → **301 条**。
3. **反证**：摘掉 `forced-colors.css` 的改动 → 重建 → 复红，装回去 → 复绿。

## 读数

| 项 | 读数 |
| --- | --- |
| `probe-motion` 矩阵 | **301 / 301**（3 皮肤 × 2 明暗 × 3 档） |
| 反证（摘 CSS + 重建） | **87 / 14**（7 面 × 2 明暗复红） |
| `test:motion` | 0 违规（11 条判据），自证 **32 / 32** |
| 三皮肤 E2E | 各 **697 / 0**（HIG / Fluent / Material） |
| `design:parity` / `test:plans` / `test:planrun` / `test:meta` / `tokens:check` / `test:preview` | 42/0 · 20/0 · 28/0 · 78/0 · 69 · 65/0 |

## 顺手修掉的真缺陷与假判据

- **同一语义两套系统色**：复选框 1.6.6 写的是 `background: CanvasText` 实底，单跑 HIG 皮肤看不出来（对照法过关），全量三皮肤才在 Fluent 上红——Fluent 的 `.thead` 是透明的，对照法失效、`CanvasText` 又不等于 `Highlight`。已统一为 `Highlight` 实底 + `HighlightText` 反色勾（半选 `Canvas` 底 + `Highlight` 描边 + 横杠）。
- **四条假判据**：① 只查「实心底色 alpha=1」会被 UA 骗——强制色档把作者底色一律压成不透明 `Canvas`，`on` / `off` 都不透明；② 拿容器当对照会被「按钮 vs 背景」的天然差异骗；③ 换成同排另一枚按钮仍不够——那枚透明的，`alpha 1 vs 0` 又成假通道；④ 对照不在场（只有一张规则卡时 `.rule-card:not(.active)` 必然落空）不等于判据该红，走描边通道的面不该配对照。终解是**系统色自证**：现场注入探针量出这一档 `Highlight` 的真实取值，判据要求状态底色**就是**它，透明度差异不再算通道。

## 产物与校验

> 由 CI（`v1.9.9` tag，run `51880864301`）构建并签名；各平台 `.sig` 与 `SHA256SUMS`、`latest.json` 同步上传。

| 产物 | 大小（字节） | SHA-256 |
| --- | --- | --- |
| `Renomio_1.9.9_x64-setup.exe`（Windows NSIS） | 3,437,058 | `64306df59ddfc7e836686b549ca84b7d2badef45fe5f2b9f4531c092790f4b78` |
| `Renomio_1.9.9_x64_en-US.msi`（Windows MSI） | 4,321,280 | `414a420546d2e3f331d80f1078de2015d085694e59c6ecfa4357fa4f080c4824` |
| `Renomio_1.9.9_arm64.app.zip`（macOS arm64） | 4,036,393 | `4d544216d90ba7947b0952f643c7d17f80407e6c232d4d3409733ecd2b825eae` |
| `Renomio_1.9.9_aarch64.dmg`（macOS arm64 安装包） | 4,611,907 | `f6c36c790145330100c79f347a61d3357aa6886732213a04e5070ca37ea3fa4d` |
| `Renomio.app.tar.gz`（macOS 更新包） | 4,165,099 | `697ae7ecf4f443df5b7296086c6cbcd265159fe8a21a8c2155725ee3d6c8057a` |
| `Renomio_1.9.9_amd64.AppImage`（Linux） | 82,795,000 | `4b6a24425a213365887e3528e8e5ef5f1d3e22437ea77f9bf7220b8bc1539a10` |
| `Renomio_1.9.9_amd64.deb`（Debian/Ubuntu） | 4,421,932 | `647ae1f0dcc3e7b25a743ae62537d698528c8b8339afb4ca3fdb46436ed621c3` |

15 个资产；`.sig` 六个（Windows ×2、macOS 更新包、dmg、AppImage、deb）逐一验签通过（`keyid=a1d8edb60bbc50fd`，6 通过 / 0 失败，绑定名与版本均为 1.9.9），`SHA256SUMS` 13 行 1,231 字节，`latest.json` 2,485 字节（三平台 sizes 3,437,058 / 4,611,907 / 82,795,000）。CI 十 job 全绿。

## 五、升级提示

- 覆盖安装即可，数据目录、规则链与方案结构不变。
- 常规显示下与 1.9.8 完全一致；开高对比度的用户会看到每个「当前项」都多了一条不依赖颜色的通道。
