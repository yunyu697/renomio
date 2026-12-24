# Renomio 1.9.0 发布说明

> 交互动画线第一批（M1「门禁与合规」）。**这一版不加任何新动效**：只把已经存在的动效拉回令牌、把拿布局属性做动画的 6 处清零、补上全局的「减少动态效果」兜底，并把功能断言与动效彻底解耦。
> 方案与逐条落地记录见 `docs/PLAN-MOTION.md`（§五 门禁、§十 落地记录）。

## 一、这一版做了什么

**1. 新增第 12 项静态检查 `npm run test:motion`**（`app/scripts/test-motion.mjs`）

五条判据，任一命中即红：时长必须令牌化（只认 `var(--ds-dur-0..6)`、`0s`、以及登记过的 `var(--peek-*ms, …)`，`rule-flash` 的 `1.4s` 是唯一豁免）；禁止布局属性动画（`width/height/left/right/top/bottom/margin/padding/flex-basis/grid-template-*/inset`，也不许 `transition-property: all`）；曲线白名单（`var(--ds-ease-standard|enter|exit)`，`linear` 只给进度类）；reduced 全局兜底必须存在；`animation` 引用的 `@keyframes` 必须真有定义。
配套 `npm run test:motion:selftest` 用 10 组夹具证明这套规则本身会红会绿。

**2. 新增真渲染探针 `node e2e/probe-motion.mjs`**

3 皮肤 × 2 明暗 × 3 档（正常 / `prefers-reduced-motion:reduce` / `forced-colors:active`）= 18 个现场，每个现场全量扫 `document` 元素（连 `.switch::after` 这类只在伪元素上动的也算），55 条判据。全部走无头 Chromium + CDP，**不启动真实窗口、不占前台**。

**3. 已有动效合规化（零新增）**

- 字面量时长 8 处 → 令牌：`.kbd` / `.filter-remove` / `.loc-reveal` 的 `.12s` 改 `--ds-dur-2`；规则提示的 `150ms` / `120ms` 改登记过的 `--cue-fade-ms` / `--cue-fade-out-ms`；边缘提示的 `260ms` / `420ms` 改 `--ds-dur-5` / `--ds-dur-6`（420ms 超令牌上限，收回到 320ms）。
- 曲线 23 处 `ease` / `ease-out` / 手写 `cubic-bezier` → `var(--ds-ease-standard)` 或 `var(--ds-ease-enter)`。
- 布局动画 6 处清零：开关旋钮的 `left` 改 `transform: translateX()`；三条进度条（哈希进度、批量执行进度、更新下载进度）的 `width` 改 `width:100%` + `transform: scaleX(var(--bar))`，组件改成写比例而不是行内宽度；规则分栏的 `width`/`flex-basis` 与 Toast 让位的 `right`/`width` 过渡**直接删掉**——这两处本来就不该有过渡。
- 全局兜底：`app.css` 末尾新增 `@media (prefers-reduced-motion: reduce)` 的 `*, *::before, *::after` 块，动画与过渡时长统一归零。系统打开「减少动态效果」时，全站瞬时到位，状态照样可见。

**4. 功能断言与动效解耦**

`e2e/run.mjs` 的导航与强制色现场固定 `prefers-reduced-motion: reduce`；唯一需要读真实过渡的「规则浮层开合」两段自己临时切回 `no-preference`，采完立刻切回。这样后面三批加动效时，694 条「点完立刻读状态」的功能判据不会跟着变脆。

## 二、判据先行（先见红，再变绿）

| 门禁 | 1.8.7 源码 | 1.9.0 |
| --- | --- | --- |
| `npm run test:motion` | 39 处违规（曲线 23 / 时长 7 / 布局 8 / 无兜底 1） | 0 违规 |
| `npm run test:motion:selftest` | 规则可红可绿 | 10 / 10 |
| `node e2e/probe-motion.mjs` | 30 通过 / 25 失败 | 55 / 0 |
| E2E HIG / Fluent / M3 | 各 694 / 0 | 各 694 / 0（reduce 档） |
| 静态检查 | 11 项全绿 | 12 项全绿 |

**反证**：给构建产物的 CSS 注入 `body{transition-duration:150ms!important}`，探针立刻 37 / 18 见红，撤掉复绿。

## 三、这一版没有做（避免误会）

- 没有任何新动效：悬停/按下/开关/复选框/页签/分段/下拉/Toast（M2 起）与抽屉、对话框、检查器、行出现（M3）、进度/拖放/撤销倒计时（M4）都还没加。
- 不动规则链右缘浮层的开合动效——它在 1.7.x 已按实机反馈登记为三皮肤各自一套（值在 `app/design/rules-peek.tokens.json`），本版只把它算作「已登记令牌」放行，不重定值。
- 不加「动画强度」设置项：系统级「减少动态效果」是唯一总闸。

## 四、产物

> 由 CI（`v1.9.0` tag，run 51661580019，10/10 job 全绿）构建并签名；各平台 `.sig` 与 `SHA256SUMS`、`latest.json` 同步上传，共 15 个资产。

| 产物 | 大小（字节） |
| --- | --- |
| `Renomio_1.9.0_x64-setup.exe`（NSIS） | 3,437,070 |
| `Renomio_1.9.0_x64_en-US.msi` | 4,321,280 |
| `Renomio_1.9.0_aarch64.dmg` | 4,611,810 |
| `Renomio_1.9.0_arm64.app.zip` | 4,035,994 |
| `Renomio.app.tar.gz` | 4,164,407 |
| `Renomio_1.9.0_amd64.AppImage` | 82,790,904 |
| `Renomio_1.9.0_amd64.deb` | 4,422,102 |

## 五、升级提示

- 覆盖安装即可，数据目录与规则链结构不变。
- 若系统打开了「减少动态效果」，本版所有过渡与动画瞬时完成，这是设计口径（出场瞬时、不做退场动画），不是功能缺失。
