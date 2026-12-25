# Renomio 1.9.6 发布说明

> 设计稿基线对齐，**界面零改动**：把 `design:render` 长期挂着的 25 项超差查清归属，让对稿重新变成可信基线。
> 结论先说：**应用没有偏 15px，是设计稿停在了 2026-12-05 的旧结构上**。三份定稿 HTML 至今仍带 `has-rail` 的左栏列、仍按「列表与规则链之间留分界线」的旧间隔写值（HIG 27 / Material 32+14），而产品在 1.6.x 就删掉了左栏、在 `f5f4783` 把间隔改成各取一半（12 / 16 / 4）。
> 归因与判据见 `docs/PLAN-MOTION.md` §16。

## 一、这一版做了什么

**1. 把「设计稿与产品的既有偏离」显式记账：`app/design/design-baseline.json`**

新增 `approved[]`，每条含 `id / skins / css / why / ref`，另含 `expected.gutter`。当前五条：

| id | 覆盖 | 依据 |
| --- | --- | --- |
| `window-chrome` | 三皮肤：去掉 `.app-window` 左右各 1px 描边 | 设计稿外框 1500×862 **含**描边，内容盒只有 1498；应用窗口没有这层描边 |
| `rail-removed` | fluent / material：网格改 `1fr var(--rules-w)` + `.workspace > .rail{display:none}` | 左栏 1.6.x 起整体删除，应用无 `.nav`，E2E 断言其不存在 |
| `gutter-hig` | hig：`.main{margin-right:12px}` | `f5f4783`（27→12） |
| `gutter-fluent` | fluent：`.main{margin-right:4px}` | `f5f4783`（0→4） |
| `gutter-material` | material：网格 `1fr 322px` + 主列内距 16 + 规则栏右内距 16 | `f5f4783`（32→16）+ 周边统一 16（4dp） |

关键点：**覆盖层不是「把设计稿改掉」，而是把「产品为什么与设计稿不同」写成可核对的事实**——每条都带 `why` 与 `ref`，出报告时逐条列出，谁批的、依据哪次提交，一眼能看到。

**2. 对账脚本改造：`app/e2e/design-audit.mjs`**

- 设计侧量之前先注入 `approved` 的 css（`<style id="audit-baseline">`），量完记 `appliedDeviations`；
- `BOX_JS` 同时量 `windowW / borderL / borderR / workspace / main / listPane / rules` 与 `ml / mr / pl / pr`，应用侧每皮肤多量一份 `appBox`；
- 新增 `gutterOf()`：**反向核对**——应用侧真实间隔必须等于 `expected.gutter`，不等直接判红（防止「只让设计稿迁就产品，产品自己改坏了没人知道」）；
- `audit.md` 新增「差值归因」表（窗口宽 / 主列宽 / 规则栏宽 / 间隔槽 / 主列左内距，应用 vs 设计）与「已批准偏离」表。

**3. 顺带修掉一条陈旧注释**

`fluent-refresh.css` 里写着「间隔由 `.pane-gutter`（0）承担」，实际是 4px（`f5f4783` 之后没跟着改）。改成（4）。

## 二、判据先行（先见红，再变绿）

| 门禁 | 1.9.5 源码 | 1.9.6 |
| --- | --- | --- |
| `npm run design:render` | **25 项失败**（三皮肤 `listHead / table / thead / inspector` 宽 15px、`row` 另加 15） | **0 项**（几何 ≤2px） |
| 归一后读数（应用 vs 设计） | — | hig 列宽 1158 / 1160、fluent 1176 = 1176、material 1146 = 1146；规则栏 312 / 320 / 306 三皮肤全等，`x` 全等 |
| 三皮肤 E2E | 694 / 0 | **各 694 / 0** |
| 其余静态 | — | `tokens:check` 69、`design:parity` 42/0、`test:motion` 0 违规（9 条判据 / `@keyframes` 16）、`test:motion:selftest` 21/21、`probe-motion` 211/0、`test:plans` 20/0、`test:planrun` 28/0、`test:meta` 78/0、`test:preview` 65/0、`version:check` 通过、`tsc --noEmit` 0 |

**反证（两道都做了）**：① 撤掉 `rail-removed` → fluent / material 立刻 **27 项红**，主列与规则栏被 rail 挤到错列（`material.rules.x 1178 vs 0`）；② 把 `expected.gutter.hig` 由 12 改成 11 → 报 `hig.gutter: 应用侧间隔 12 ≠ 批准值 11`，**反向核对那条判据确实会响**。两项撤回后复绿。

**踩坑记录（写进机制里的两条）**：只覆盖网格列而不 `display:none` 掉 `.rail` 元素时，rail 仍占一个网格单元，主列与规则栏整体错列；material 只覆盖 `margin-right` 不够，还剩 4px——设计稿主列左内距 14 与规则栏右内距 14 各差 2，必须把两侧内距一起归一到 16，并按 `322 = 306 + 16` 给网格第三列（右边距落在网格列里）。另外 `.workspace` 的覆盖赢不了设计稿的 `.workspace.has-rail`（特异性更高），必须写成同选择器。

## 三、这一版没有做（避免误会）

- **没有改任何界面样式**：`app/src` 只动了一行注释，三皮肤外观、间距、动效与 1.9.5 完全一致。
- **没有改动三份定稿设计稿 HTML**：它们在 chat 目录里、是用户的产物，未获授权不动。旧结构靠 `design-baseline.json` 的覆盖层承担，代价是覆盖会随皮肤增多而变长。
- 没有回写 `--rules-w` 之类的设计令牌：`.workspace` 覆盖写成同选择器后，material 规则栏实测回到 306，合同里不再出现 304 这种由测量方式导致的假漂移。

**待决**：是否由我直接把三份设计稿刷新到现行结构（去 `has-rail`、间隔改 12 / 4 / 16、M3 内距 16）。刷新后覆盖层可缩到只剩 `window-chrome` 一条；在拿到明确授权前，本批按「覆盖层记账」处理。

## 四、产物

> 由 CI（`v1.9.6` tag，run `51748580596`）构建并签名；各平台 `.sig` 与 `SHA256SUMS`、`latest.json` 同步上传。

| 产物 | 大小（字节） | SHA-256 |
| --- | --- | --- |
| `Renomio_1.9.6_x64-setup.exe`（Windows NSIS） | 3,438,504 | `0cfcf4823a600fb42d548470b2cff3cec1f0d14c04950ae55f6952afd6c47020` |
| `Renomio_1.9.6_x64_en-US.msi`（Windows MSI） | 4,321,280 | `a03e4ca89dc760787d3576065c898274338c3c674e8370ea2aa035b3921b2b63` |
| `Renomio_1.9.6_arm64.app.zip`（macOS arm64） | 4,035,129 | `56e066da5cb4f7a31a36ef950b4afc11ebf969c36fa2fc1e389eb85ddc7d0c3d` |
| `Renomio_1.9.6_aarch64.dmg`（macOS arm64 安装包） | 4,611,446 | `74df7062e341a47d460dfd68eb407c10fc69012cc5c56aaa93d5b18baaad026f` |
| `Renomio.app.tar.gz`（macOS 更新包） | 4,163,582 | `2ab7d31ed0d76ea0af31438d42036762428074047491e7c991c87f9ff2c359e0` |
| `Renomio_1.9.6_amd64.AppImage`（Linux） | 82,790,904 | `18cdebe9e5221a869353e48dd32b53c5594412daf46e564a231e877e7b78d7a5` |
| `Renomio_1.9.6_amd64.deb`（Debian/Ubuntu） | 4,422,124 | `afd0fc743bd11666b69e1a1d24b90adb9277b6d02c4e8debd0d7f6e6a77a4a18` |

15 个资产、107,789,419 字节；`.sig` 六个（Windows ×2、macOS 更新包、dmg、AppImage、deb）逐一验签通过（`keyid=a1d8edb60bbc50fd`，6 通过 / 0 失败），`SHA256SUMS` 13 行 1,218 字节，`latest.json` 2,636 字节（三平台 sizes 3,438,504 / 4,611,446 / 82,790,904）。

> macOS 两个 job 首轮排队 15 分钟拿不到机器被 cancel（`steps=0`，DP-33），`gh run rerun --failed` 两次后拿到机器，十 job 全 success。

## 五、升级提示

- 覆盖安装即可，数据目录、规则链与方案结构不变。
- 本版只有对稿工具与门禁变化，升级后界面行为与 1.9.5 一致。
