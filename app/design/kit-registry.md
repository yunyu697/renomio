# 规范取值登记（DPP-1.0 §7.2 强制项）

每个皮肤块声称使用的规范，必须登记 **kit 名称、kit 版本或发布日期、获取地址、取值组件名**。
缺任一项，该皮肤只能记为 `pending-baseline`，不得宣称已对齐该规范。

kit 二进制不进 git。缓存根按机器解析（`python tools/parity/kits.py where`），清单随标准在
`design-system/tools/parity/kits.json`。本机核对时间：2026-12-05。

## 弹窗角色（圆角 / 阴影 / 头部底色）

三套 kit 的弹窗都是**单一材质**：头部没有独立底色，只有一个内容容器 + 分隔线。
所以「头部底色」的真实取值等于容器底色，实现里 `--ds-color-role-dialog-head` 与
`--ds-color-role-dialog` 同值；这是 kit 的原样，不是漏拆了两个令牌。

| 皮肤 | kit 名称 | 版本 | 获取地址 | 取值组件（节点） | 圆角 | 阴影 | 底色 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HIG | Apple Design Resources — macOS 27 (Community) `.fig` | macOS 27 (Figma Community, 2026-12) | https://www.figma.com/community/file/1651309434229735362/macos-27 | `SYMBOL Alert/3 Options` 260×316；`SYMBOL Sheet/True` 700×400 | 10 | 0/38/90 `.25` + 0/0/2 `.05` + 0/0/1 `.60`（Alert effects，另含 background blur 80 `.20`，纯色渲染下不落地） | `#f6f6f6` |
| Fluent | Fluent 2 Design Toolkit `.fig` | Fluent 2 Web (Community) | https://fluent2.microsoft.design/ | `SYMBOL Dialog`「Size=600px, Layout=Text」600×148（Header/Body/Footer 三层均无填充） | 8 | 0/32/64 `.24` + 0/0/8 `.20` | `#ffffff` |
| Material 3 | Material 3 Design Kit `.fig` | Material 3 Design Kit (Community) | https://m3.material.io/ | `FRAME Basic dialog` → `SYMBOL Icon=False` 312×240；`ROUNDED_RECTANGLE Elevation 3` 216×216 | 28 | 0/4/8 spread 3 `.15` + 0/1/3 `.30`（深色档同值） | 浅 `#ece6f0`（surface-container-high）/ 深 `#2b2930` |

HIG 若换用 Sketch 套件（`apple-design-resources-macos.sketch`，macOS 27 / Sketch 2026.3.1），
同样给出 Alert r=10、Sheet r=10 与同一组投影，取值一致，可互为校验。

## 已知未覆盖

| 皮肤 | 项 | 状态 |
| --- | --- | --- |
| HIG | 深色弹窗底色/投影 | kit 只有浅色 Alert 与 Sheet，无深色变体 → 见 `DEVIATIONS.md` D-HIG-03 |
| Fluent | 深色弹窗底色 | Dialog 页只有浅色实例 → 见 `DEVIATIONS.md` D-FLUENT-01 |
| HIG | 弹窗 header 分隔线颜色 | Sheet 里 `Separator` 是不透明纯黑 1px，直接落地过重，沿用项目 `--ds-color-line`，不声称是 kit 值 |

## 取值方式

```
# .fig（外层 zip → canvas.fig → fig-kiwi）
tar -xf <kit>.fig -C <临时目录> canvas.fig
node app/scripts/../tools/parity/fig/fig.mjs query <临时目录>/canvas.fig "Dialog"     # 标准仓 tools/parity/fig
# 需要子层尺寸/填充/effects 时解成 JSON 后按 parentIndex 递归（fig.mjs decode）
```

`.sketch`（HIG）解包后读 `pages/*.json` 的 `symbolMaster` 帧与 `fixedRadius`。
