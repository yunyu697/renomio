# Renomio 交互动画方案（PLAN-MOTION）

> 1.8.0～1.8.7 把语义与可达性收口完了。这一份把「交互动画」当作一条独立的工作线：先定口径，再按族清点，判据先行，分批出包。
> 数值只有一个来源：DPP `tokens.json` 的 `motion` 段（时长 0/1～6，曲线 standard/enter/exit）。本页不写任何自估数值。

## 一、口径（先定调，避免来回改）

1. **动效只交代两件事**：状态变了（按下、选中、勾上、失败）、层级变了（浮层/抽屉/对话框盖在谁上面）。不做入场表演（首屏淡入、逐项飞入），不做装饰性循环。
2. **只动不触发布局的属性**：`transform`、`opacity`、`background-color`、`border-color`、`box-shadow`。`width / height / left / right / top / bottom / flex-basis` 上的过渡属缺陷，一律改掉（现状有 6 处，见 §二）。
3. **时长与曲线只取令牌**，不新造数值；`cubic-bezier` 手写视同硬编码。
4. **三皮肤共用一套时长与曲线**：DPP 的 `motion` 段本就是三套规范的公共最小集，官方 kit 里没有可直接取值的 motion 组件条目——按 §7.2 这就不能「声称按 HIG/Fluent/M3 各自的动效规范」，只能登记为**共用值**。将来若要按皮肤分叉，必须先从对应官方 kit 取到值并登记 kit 名/版本/取件，不许凭记忆。**已有例外**：规则链右缘浮层的开合动效早在 1.7.x 就按实机反馈登记为三皮肤各自一套（值在 `app/design/rules-peek.tokens.json` 的 `motion.skins`，被 `tokens:check` 与 E2E 判据锁住），不在本方案的重定值范围内，详见 §十。
5. **必须认 `prefers-reduced-motion`**，且每一族都有降级：时长归 `--ds-dur-0`，但状态仍然可见（换色/立即出现），不能因为关动画就丢失反馈。
6. **动画不参与交互**：不移动焦点、不拦截 `pointer-events`、不改变 Tab 序与点击热区；动画期间控件必须已经可点。
7. **不加「动画强度」设置项**：默认跟随系统开关即可。设置页已有六个页签，为一个开关再加一页不划算；系统级「减少动态效果」已是标准出口。

## 二、现状实测（2026-12-25，1.8.7 之后，仓库 `app/`）

| 项 | 实测 | 出处 |
| --- | --- | --- |
| 含动效的规则块 | **36 个**（`app.css` 命中 28 行、`shell.css` 20 行，含重复声明） | 全量 CSS 扫描 |
| `@keyframes` | **9 个**：`drawer-in` / `rule-flash` / `edge-hint-in`（app.css）、`settings-pop-in` / `fade-in` / `slide-in` / `slide-in-left` / `view-in` / `panel-up`（shell.css） | 同上 |
| 硬编码时长 | **8 处**：`.12s`×3（L375 / L821 / L1602 两属性）、`150ms`（L1885）、`120ms`（L1905）、`260ms`（L4724）、`420ms`（L4725）、`1.4s`（L1810 `rule-flash`） | app.css |
| `prefers-reduced-motion` 覆盖 | **5 块**（app.css L384 / L1818 / L2021，shell.css L1135 / L1270），**无全局兜底** | 同上 |
| layout 属性动画 | **6 处**：`.switch::after` 的 `left`；`.pane` 的 `width`+`flex-basis`（app.css L963）；`.hash-bar span` 的 `width`（L2372）；`.progress-bar span` 的 `width`（L3214）；`.toast-host` 的 `right`+`width`（shell.css L1076）；计数条 `width`（shell.css L1350） | 同上 |
| 主要交互族**没有**过渡 | 下拉/气泡/菜单、页签切换与指示条、复选框与单选、分段控件、列表行状态、检查器展开折叠（现有 `.switch` 是唯一的控件级过渡，且动的是 `left`） | 同上 |

结论：动效不是「没有」，而是**零散且不合规**——有 9 个关键帧却只覆盖少数一次性提示，控件级反馈几乎没有，同时 8 处时长绕过了令牌、6 处动画在动布局、reduced-motion 只覆盖了零星几块。

## 三、对象族 → 动效定义

「族」按用户的动作命名，不按 DOM 命名；同一族在所有皮肤里一致。

| 族 | 触发 | 动什么 | 时长 | 曲线 | 减少动效时 |
| --- | --- | --- | --- | --- | --- |
| 悬停 / 聚焦 | hover、`:focus-visible` | 背景色、边框色、阴影 | `--ds-dur-2`（120ms） | standard | 0ms，颜色直接到位 |
| 按下 | `:active` | 仅背景色加深（**不加位移/缩放**） | `--ds-dur-1`（80ms） | standard | 0ms |
| 开关 | 点击开关 | 旋钮 `translateX` | `--ds-dur-1`（80ms） | standard | 0ms，旋钮直接到端点 |
| 复选框 / 单选 | 勾选 | 勾形 `scale`+`opacity` | `--ds-dur-2` | standard | 0ms，勾直接出现 |
| 页签切换 | 点页签 / 方向键切页 | 指示条 `translateX`，面板 `opacity` | `--ds-dur-4`（200ms） | standard | 0ms |
| 分段控件 | 选段 | 选中底槽 `translateX` | `--ds-dur-4` | standard | 0ms |
| 下拉 / 气泡 / 菜单 | 打开 | `opacity` + `translateY(-4px→0)` | `--ds-dur-3`（160ms） | enter | 0ms，直接出现 |
| 抽屉（设置 / 信息窗） | 打开 | `translateX` + `opacity` | `--ds-dur-4` | enter | 0ms |
| 对话框 + 遮罩 | 打开 | 遮罩 `opacity`；对话框 `scale(.98→1)`+`opacity` | `--ds-dur-5`（260ms） | standard / enter | 0ms |
| Toast | 弹出 | `opacity` + `translateY` | `--ds-dur-3` | enter | 0ms |
| 检查器展开 / 折叠 | 点收起箭头 | 面板 `opacity` + `translateY(4px→0)`（**不做高度动画**，折叠时面板本就不渲染） | `--ds-dur-4` | enter | 0ms |
| 行状态 | 勾选、出错、脏标记 | 行背景色 | `--ds-dur-2` | standard | 0ms |
| 行出现 | 载入目录、新增结果 | `opacity` | `--ds-dur-3` | enter | 0ms |
| 批量执行进度 | 执行中 | 进度条 `scaleX` | `--ds-dur-2` | **linear**（登记豁免，见 §五） | 0ms |
| 拖放 | 悬停落点、越界 | 落点描边色 `dur-2`；边缘提示位移 `dur-4` | 见左 | standard / enter | 0ms |
| 撤销倒计时 | 出现后倒走 | `scaleX` 线性，时长由剩余时间驱动 | 数据驱动（豁免令牌） | linear | 0ms，直接隐藏进度 |

统一规则：**只有进场有动画，出场一律瞬时**。理由是出场动画需要延迟卸载 DOM，会把「点完立刻消失」变成「等 160ms 才消失」，与这版刚补完的浮层收起/焦点回归语义冲突。

## 四、皮肤、主题、高对比度

- **皮肤**：时长与曲线共用；皮肤只允许改**颜色端点**（已由色令牌承担），不允许改时长。
- **明暗**：不改变动效，只换颜色端点。
- **高对比度 / forced-colors**：颜色类动画会被系统色覆盖，因此判据在高对比度档只断言 `transform` / `opacity` 类族，不断言颜色过渡；不得为高对比度单独写一套关键帧。

## 五、判据与门禁（先红后绿）

### 5.1 静态门禁 `npm run test:motion`（第 12 项检查，已落地）

实现：`app/scripts/test-motion.mjs`（含 `--self-test` 夹具自证，`npm run test:motion:selftest`）。五条判据：

1. **时长必须令牌化**：`transition` / `animation` 里的时长必须匹配 `var(--ds-dur-{0..6})`、`0s`、或已登记的项目动效变量 `var(--peek-*ms, …)`；白名单仅 `rule-flash` 的 `1.4s`（一次性强调，语义是「闪一下」不是过渡）。
2. **禁止 layout 属性动画**：`transition-property` 与 `@keyframes` 内不得出现 `width/height/left/right/top/bottom/margin/padding/flex-basis/grid-template-*/inset`，也不许 `transition-property: all`；白名单为空。
3. **曲线白名单**：只允许 `var(--ds-ease-standard|enter|exit)` 与已登记的 `var(--peek-*ease, …)`；`linear` 仅限进度类选择器（脚本按选择器白名单校验），手写 `cubic-bezier` 视同硬编码。
4. **reduced 全局兜底**：必须存在 `@media (prefers-reduced-motion: reduce)` 里选择器为 `*, *::before, *::after` 的块，同时把 `animation-duration` 与 `transition-duration` 归零且 `!important`。
5. **`@keyframes` 存在性**：`animation` 引用到的名字必须真有定义（跨文件算数），防改名后留下死动画。

### 5.2 真渲染探针 `app/e2e/probe-motion.mjs`（第 9 个探针，UFA 上限 18 之内，已落地）

- 矩阵：**3 皮肤 × 2 明暗 × 3 档（正常 / `prefers-reduced-motion:reduce` / `forced-colors:active`）= 18 个现场**，每个现场全量扫 `document` 元素（含 `.switch::after` 这类只在伪元素上动的），报告逐条给读数。
- 读法：`getComputedStyle` 的 `transitionProperty / transitionDuration / animationDuration`；`reduce` 与 `forced` 档先断言 `matchMedia` 真的生效（防「档没切过去」），再判行为。
- M1 的五类断言：① 抽样不失真（正常档必须有 ≥5 个真在动的对象，否则「全 0」是空断言）；② 无布局属性过渡；③ 正常/forced 档里每一段时长都等于令牌值；④ reduce 档全文档时长归零；⑤ 明暗两档确实是两套配色。
- 族级进场断言按批开（M2 起逐族 `active`），避免「全 pending = 恒绿」的假门禁；逐族序列帧截图同批补上，报告注明「无头渲染序列帧」，不冒充机侧原图，也不拼对照板。
- 反证：给构建产物注入 `body{transition-duration:150ms!important}`，探针必须变红（见 §十）。

### 5.3 功能断言与动画解耦

现有 694 条功能判据里有多处在「点完立刻读状态」。加动效后这类断言必然变脆。处理方式：`run.mjs` 与既有探针统一用 CDP `Emulation.setEmulatedMedia({features:[{name:'prefers-reduced-motion',value:'reduce'}]})` 跑功能断言（动画归零，时序回到 1.8.7 水平），动效本身只由 `probe-motion.mjs` 负责；真要读真实过渡的个别段落自己临时切回 `no-preference`。这条是 M1 的硬前提——不先做，后面每一批都会红。**已落地**（见 §十.5）。

## 六、分批（一批一次出包）

| 批 | 版本 | 内容 | 出口 |
| --- | --- | --- | --- |
| **M1 门禁与合规** | 1.9.0 | 新增 `test:motion` + `probe-motion.mjs`（先跑 1.8.7 源码必须见红）；8 处硬编码改令牌；6 处 layout 动画换 `transform`；补全局 reduced 兜底；`run.mjs` 加 `reducedMotion` 仿真 | 门禁能红；`test:motion` 0 违规；功能断言仍 694+/0；**本批不加任何新动效** —— **已发版 1.9.0**，读数见 §十 |
| **M2 高频反馈族** | 1.9.1 | 悬停/聚焦、按下、开关、复选框、页签、分段、下拉气泡菜单、Toast | 8 族在 3 皮肤 × 2 明暗 × 3 档全绿 |
| **M3 容器族** | 1.9.2 | 抽屉、对话框+遮罩、检查器展开折叠、行出现 | 4 族全绿；折叠态仍是「不渲染」而非高度动画 |
| **M4 过程族** | 1.9.3 | 批量执行进度、拖放线索、撤销倒计时、空态切换 | 4 族全绿；进度类为 linear 且与真实进度等比 |
| **M5 进行态推移族** | 1.9.4–1.9.7 | 伪元素读数单点化、15px 差值归属、跑多目录进行态（进度轨 + 当前目录行态） | 视口与容器两处几何读写收口；进度轨 = 读数不是过渡；矩阵 **211/0** —— **已发版 1.9.7**，读数见 §十七 |
| **M6 矩阵收口** | 1.9.8 | 进行态族进 `probe-motion` 矩阵（3 皮肤 × 2 明暗 × 3 档，真开方案库跑真批量）；强制色档补非底色通道 | 矩阵 **259/0**（新增 8 条 × 6 现场 = 48 条）；反证撤回修复 → **247/12** 复红 —— **已发版 1.9.8**，读数见 §十八 |

## 七、停止条件（写死）

1. §三 表里 16 族全部在 `probe-motion` 矩阵上见绿，且每族有有效反证；
2. `test:motion` 0 违规：无硬编码时长、无 layout 动画、每个关键帧有 reduced 兜底、曲线白名单内；
3. 功能断言不被动画影响：三皮肤 E2E 各 ≥694/0、十一项既有静态检查 + `test:motion` 全绿；
4. 台账 open=0，本线新踩的坑已入库且 `save.ps1` 见「未推送提交数：0」。

## 八、明确不做

- 首屏入场动画、逐项飞入、空态插画动图；
- 装饰性循环（呼吸、跑马灯、背景流动）；
- overshoot / 弹性回弹（HIG 与 Fluent 都不是默认口径，M3 的 emphasized 也不等于弹跳）；
- `hover` 放大/上浮按钮；
- 出场动画与延迟卸载；
- 为动效单独加设置页签；
- 用动画掩盖状态缺失（状态本身没说清的，先补语义，不靠动效补）。

## 九、风险与对策

| 风险 | 对策 |
| --- | --- |
| WebView2 上 `will-change` 滥用显存 | 只用 `transform/opacity`，不批量 `will-change`；仅对抽屉/对话框这类全程参与的容器临时加，动画结束即撤 |
| `backdrop-filter` 叠动画掉帧 | 遮罩只动 `opacity`，不在遮罩上叠滤镜动画 |
| 动画让既有 E2E 时序变脆 | M1 先做 `reducedMotion` 仿真，功能断言与动效彻底解耦 |
| 皮肤差异被抹平 | 时长共用是**登记口径**而非忽略差异；颜色端点仍逐皮肤取值 |
| 用户觉得「动画太多」 | 口径已限制在状态与层级两类，且出场瞬时；系统「减少动态效果」是唯一总闸 |

## 十、M1 落地记录（1.9.0，2026-12-25）

### 10.1 口径上唯一要补充的一句

§一.4 的「三皮肤共用」只管**本方案新定义的族**。规则链右缘浮层 `.rules-peek-panel` 的开合动效在 1.7.x 就按实机反馈登记为三皮肤各自一套（进/退时长与曲线逐皮肤取值，`app/design/rules-peek.tokens.json` 的 `motion.skins`），已经被 `tokens:check` 与 E2E「1100 开合动效成对」判据锁住。它不进本方案的重定值范围：静态门禁按 `var(--peek-*)` 识别为已登记令牌放行，要改它的时长必须改那份令牌文件，不许在 CSS 里写数。

### 10.2 判据先行（在 1.8.7 源码上先见红）

| 门禁 | 1.8.7 源码读数 | 修后 |
| --- | --- | --- |
| `npm run test:motion`（本版新增） | **39 处违规**：曲线关键字 23、字面量时长 7、布局动画 8、无全局 reduced 兜底 1 | **0 违规**（5 条判据） |
| `npm run test:motion:selftest` | 10 组夹具，规则可红可绿 | 10 / 10 |
| `node e2e/probe-motion.mjs`（本版新增） | **30 通过 / 25 失败**（55 条判据，18 个现场） | **55 / 0** |

### 10.3 这一批改了什么（全部是把已有动效拉回令牌，没有新增一族）

1. **时长**：`.kbd` / `.filter-remove` / `.loc-reveal` 的 `.12s` → `var(--ds-dur-2)`；`.rules-cue` 的 `150ms` → `var(--cue-fade-ms, 150ms)`、展开态切换的 `120ms` → `var(--cue-fade-out-ms, 120ms)`（两个值登记在 `rules-peek.tokens.json` 的 `cueFadeMs` / `cueFadeOutMs`）；`.edge-hint` 的 `260ms` / `420ms` → `var(--ds-dur-5)` / `var(--ds-dur-6)`（420ms 超 320ms 上限，收回令牌顶格）。`rule-flash 1.4s` 保留，登记为唯一豁免：一次性强调，不是过渡。
2. **曲线**：23 处 `ease` / `ease-out` / 手写 `cubic-bezier` 全部换令牌——默认位移与颜色变化用 `var(--ds-ease-standard)`，出现/展开类（`drawer-in`、`view-in`、`fade-in`、`slide-in`、`settings-pop-in`、`edge-hint-in`、`rule-flash`）用 `var(--ds-ease-enter)`。
3. **布局动画 6 处清零**：`.switch::after` 的 `left` → `transform: translateX()`；`.hash-bar span` / `.progress-bar span` / `.update-bar span` 的 `width` 过渡 → `width:100%` + `transform: scaleX(var(--bar))`，三个组件改为写 `--bar` 比例（不再写行内宽度），E2E 读数同步改读计算后的 `--bar`；`.panes > .rules` 的 `width`+`flex-basis` 与 `.toast-host` 的 `right`+`width` 过渡**直接删**——分栏宽度与 toast 让位不该有过渡，删掉后瞬时到位，不留半途帧。
4. **全局 reduced 兜底**：`app.css` 末尾新增 `@media (prefers-reduced-motion: reduce)` 的 `*, *::before, *::after` 块（`animation-duration` / `transition-duration` 归零、`animation-iteration-count: 1`、`scroll-behavior: auto`）。原有 5 块组件级 media 块保留，它们负责语义侧收尾（peek 的卸载与 `pointer-events`）。
5. **功能断言与动效解耦**：`run.mjs` 所有导航与强制色现场固定 `prefers-reduced-motion: reduce`；唯一要读真实过渡的「规则浮层开合」两段自己临时切回 `no-preference`，采完立刻切回 reduce。

### 10.4 这一批的读数

- 三皮肤 E2E 各 **694 / 0**（HIG / Fluent / M3，全部跑在 reduce 档）；十二项静态检查全绿（新增 `test:motion` 为第 12 项）。
- `probe-motion` 18 现场 55 判据 **55 / 0**。
- **反证**：给构建产物的 CSS 注入 `body{transition-duration:150ms!important}`，探针立刻 **37 / 18** 见红（令牌值判据与 reduce 归零判据同时命中），撤掉复绿。

### 10.5 留给 M2 的

§三 的 16 族进场动效一条都还没加（本批只做合规）。`probe-motion.mjs` 现有的五类断言是各族进场断言的地基：M2 逐族把期望值写进探针并配「期望值改坏就变红」的反证，再补逐族序列帧截图。

## 十一、M2 落地记录（1.9.1，2026-12-25）

### 11.1 一处口径微调：页签与分段不做滑条

§三 表里页签写「指示条 translateX」、分段写「选中底槽 translateX」。实测这两种控件在本产品都没有独立指示条 / pill 元素：`.drawer-tab` 的选中是「底边 2px 主色 + 字重 600」，`.dw-seg-item.on` / `.seg-ctrl span.on` 的选中是「按主色自算的一层面 + 一圈内描边」。要做滑条就得往 DOM 里塞一个绝对定位的 pill，属于**结构与视觉变更**，不是动效补批该做的事。

本批口径改为：**切换时颜色、描边、阴影一起过渡，时长取 `--ds-dur-4`（200ms）**，不做位移。这与 §一.3「动的是状态，不是位置」一致；M3 若确定要滑条，再按新形态单独评审，不在本批偷加。

### 11.2 判据先行（在 1.9.0 源码上先见红）

`probe-motion.mjs` 新增**族级判据**层：把八个族的代表元素临时挂到页面左上角（`opacity:.01`、fixed、不参与布局），读 computed 的「属性 ↔ 时长 ↔ 曲线」配对，读完撤掉；按下族用真实左键 `mousePressed` 读 `:active` 态，不读源码文本。

| 门禁 | 1.9.0 源码 | 本批实现后 |
| --- | --- | --- |
| `node e2e/probe-motion.mjs` | **55 通过 / 60 失败**（115 条判据 = 原 55 + 族级 10×6 现场） | **115 / 0** |
| 反证：把 `.switch::after` 时长改回 `--ds-dur-3` | —— | **109 / 6**，红的正好是六个现场的「开关旋钮位移=dur-1」，别族不动 |
| `npm run test:motion` | 0 违规 | 0 违规（`@keyframes` 12 条，含本批 3 条） |

### 11.3 八族的落地值

| 族 | 选择器 | 会动的属性 | 时长 | 曲线 |
| --- | --- | --- | --- | --- |
| 悬停 / 聚焦 | `.btn` `.btn-icon` `.trow` | background-color、border-color、color、box-shadow | `--ds-dur-2` 120ms | standard |
| 按下 | `.btn:active` `.btn-icon:active` | 只压暗底色（`inset 0 0 0 999px` 一层 text 色 6% 内阴影），**去掉原 `translateY(1px)`**、不缩放 | `--ds-dur-1` 80ms | standard |
| 开关 | `.switch::after`（旋钮）/ `.switch`（底槽） | transform / background-color | 80ms / 120ms | standard |
| 复选 / 单选 | `.checkbox` / `.checkbox.on svg` | 底槽颜色 / 勾形 `check-in`（scale .6→1 + opacity） | 120ms | standard |
| 页签 | `.drawer-tab`（含 `.settings-pane` 面板 `fade-in`） | background-color、border-color、color、box-shadow | `--ds-dur-4` 200ms | standard |
| 分段 | `.dw-seg-item` `.seg-ctrl span` | 同上（选中底槽 = 背景 + 内描边） | 200ms | standard |
| 下拉 / 气泡 / 菜单 | `.popover` `.filter-menu` `.more-menu` `.col-menu` `.ctx-menu` `.rule-menu-pop` | `menu-in`：opacity + `translateY(-4px→0)` | `--ds-dur-3` 160ms | enter |
| Toast | `.toast` | `toast-in`：opacity + `translateY(8px→0)` | 160ms | enter |

出场一律瞬时：只写进场关键帧与过渡，不写退场动画、不给卸载延迟；`app.css` 末尾的全局 reduced 兜底块（M1）在本批新块**之后**仍然生效，系统「减少动态效果」时八族全部归零。

### 11.4 这一批的读数

- 静态：`test:motion` 0 违规、`test:motion:selftest` 10/10，十二项静态检查全绿（`test:i18n` / `test:css` / `tokens:check` / `design:parity` / `design:contract` / `test:contrast` / `test:plans` / `test:planrun` / `test:preview` / `test:del` / `test:meta` / `test:script`）。
- 真渲染：`probe-motion` 18 现场 115 判据 **115 / 0**（3 皮肤 × 2 明暗 × 3 档 + 6 个族级现场）。
- 三皮肤 E2E（全部 reduce 档）：HIG **694 / 0**、Fluent **694 / 0**、M3 **694 / 0**，与 M1 基线持平——动效在 reduce 档归零，694 条功能判据一条没跟着变脆。

### 11.5 留给 M3 的

行状态（勾选 / 出错 / 脏标记）、拖放落点、进度与执行态这些**容器与过程族**一条都还没动；`.trow` 目前只补了悬停过渡，选中/出错仍是无过渡的硬切。

## 十二、M3 落地记录（1.9.2，2026-12-25）

### 12.1 一处口径微调：抽屉的位移轴取纵向

§三 表里「抽屉」写的是 `translateX` + `opacity`。本产品的抽屉一半是贴边侧板（记录 / 命令 / 关于），一半已统一成**居中工具窗**（设置、方案库这类），横滑会把居中窗从窗口右侧抽进来，与「同一类入口一种容器语言」冲突。因此这一批：

- 位移轴取纵向 `translateY(6px → 0)`，沿用已有 `drawer-in` 关键帧，只把时长从 `dur-3` 提到 `dur-4`（200ms），并把设置窗原来单独的 `settings-pop-in` 合并进 `drawer-in`（同族不许两种入场）；
- 横向位移留给真正贴边的东西（拖放边缘提示等），不在容器族里用。

### 12.2 判据先行（在 1.9.1 源码上先见红）

`probe-motion` 增加容器族判据层，与族级不同：**不造假元素**，逐个真实打开 / 真实点击后读真容器的 computed。

| 现场动作 | 判据 |
| --- | --- |
| 真开设置窗（`titlebar-settings`） | 抽屉 `drawer-in` = `dur-4` + `ease-enter`；遮罩 `mask-in` = `dur-5` |
| 真开方案库（`nav-plan`） | 对话框 `dialog-in` = `dur-5` + `ease-enter`，并从 CSSOM 核首帧 `scale(0.98)` / `opacity 0` |
| 真开检查器（`inspector-toggle`）再点两下折叠 / 展开 | 展开 `panel-in` = `dur-4` + 首帧 `translateY(4px)`；折叠与展开两态同名同时长，折叠时正文已卸载 |
| 真实三行数据 | 行出现 `row-in` = `dur-3` 且首帧只有 `opacity`、无位移 |
| 真点选一行 | 底色层（`.trow` 或 `.trow::before`，谁画底色认谁）= `background-color` `dur-2` |

读数：6 现场（3 皮肤 × 2 明暗）× 6 条 = 36 条。1.9.1 源码跑出 **121 通过 / 36 失败**。

反证：把 `mask-in` 的时长从 `dur-5` 改回 `dur-4` → **151 / 6**，红的正好是六个现场的「遮罩进场」，其余 30 条容器判据与 115 条 M2 判据一条不动；撤回即复绿。

踩到的一个坑：第一版探针直接读 `.inspector-drawer`，读回「容器不在场」——检查器只在 `inspector.open` 为真时才渲染，不先按真实入口打开就永远读不到（已入台账）。

### 12.3 五族的落地值

| 族 | 选择器 | 动什么 | 时长 / 曲线 |
| --- | --- | --- | --- |
| 抽屉 | `.drawer`、`.drawer.settings-dialog` | `opacity` + `translateY(6px→0)` | `drawer-in` `dur-4` / enter |
| 遮罩 | `.modal-mask` | 只 `opacity` | `mask-in` `dur-5` / enter |
| 对话框 | `.dialog` | `opacity` + `scale(.98→1)` | `dialog-in` `dur-5` / enter |
| 检查器展开折叠 | `.inspector-drawer` | `opacity` + `translateY(4px→0)` | `panel-in` `dur-4` / enter |
| 行出现 | `.trow` | 只 `opacity` | `row-in` `dur-3` / enter |
| 行状态 | `.trow` 与 `.trow::before` | `background-color` | `dur-2` / standard |

清掉的死动画：`settings-pop-in`（并入 `drawer-in`）、`slide-in`、`slide-in-left`（左栏删除后已无引用）。

另外顺手修掉一条**假红**：设计一致性报告原来拿 `--rail-w` 比对，可左栏 1.6.x 起已整体删除（E2E 断言 `.nav` 不存在），实测恒为 0、设计稿仍留 54px，两边永远对不上。这一批把该指标从比对面里剔除并在报告头部写明理由，报告回到 42 项通过 / 0 项不一致。

### 12.4 这一批的读数

- 静态：`test:motion` 0 违规、`test:motion:selftest` 通过，其余十一项静态检查全绿（`design:parity` 42/0，已剔除左轨宽）。
- 真渲染：`probe-motion` **157 / 0**（M2 的 115 条 + 容器族 36 条 + 6 条其它）。
- 三皮肤 E2E（全部 reduce 档）：HIG **694 / 0**、Fluent **694 / 0**、M3 **694 / 0**。material 首跑出现过 1 条偶发红（边缘提示线的 `opacity` 在挂上那一帧读到 0），重跑不复现，按读数抖动记台账，不改判据。

### 12.5 留给 M4 的

批量执行进度（`scaleX` + `linear`）、拖放线索（落点描边 / 边缘提示位移）、撤销倒计时（数据驱动）、空态切换这四族还没动；进度类要兑现「与真实进度等比」，不能用固定时长的假动画盖住卡住的进度。

M3 已随 1.9.2 发版（Release v1.9.2，15 资产）。下一批 M4 排 1.9.3，判据先行的口径待定，其中「进度与真实进度等比」怎么量是首要难点：静态 computed 读不出比例，需要在探针里驱动一次真实进度回调、按两帧的 `--bar` 与真实百分比逐帧比对容差，而不是只看 `transition-timing-function: linear`。

## 十三、M4 落地记录（1.9.3，2026-12-25）

### 13.1 一处口径修正：撤销倒计时族不存在，删族

§三 表里第四族写的是「撤销倒计时（数据驱动）」，§八 又强调「不得用动画掩盖状态缺失」。取证时把这一族翻遍：

- 全仓没有撤销时间窗、没有倒计时 UI、没有 `setTimeout(undo…)`；
- `undoUntil` 是 store 里的**多级撤销命令**（`Drawer.tsx:293`、`OpsBodies.tsx:31/36`），一次撤销一整批，不存在「还有几秒可撤」这个状态；
- 白名单里那三个词 `count-bar` / `meter-bar` / `undo-timer` 也没有任何样式引用，是在给不存在的对象留后门。

结论：这一族**删掉，不补时钟**。按 §八 的口径，产品里没有的状态不该用一段动画去假装有。同一趟把 `test:motion` 的 linear 白名单从六条收成三条（`hash-bar` / `progress-bar` / `update-bar`，都是真实存在的进度填充），并新增一条判据专门防这种后门再长回来。

### 13.2 判据先行（在 1.9.2 源码上先见红）

**静态（`test:motion` 第 ⑥⑦ 条，判据数 5 → 7）**

| 判据 | 查什么 | 1.9.2 读数 |
| --- | --- | --- |
| ⑥ `progress-contract` 进度填充契约 | 三处进度填充必须 `transform` + `linear` + `var(--ds-dur-2)`，且 `transform: scaleX(var(--bar, X))` 的缺省 X 必须是 `0` | 3 处违规 |
| ⑦ `linear-whitelist` 白名单活性 | 白名单里的选择器必须在样式里真实存在，死条目不许留 | 0（新增即用） |

夹具从 10 条扩到 12 条 CSS 夹具 + 2 条白名单夹具（`deadLinearWords` 反向自证），`test:motion:selftest` 判据本身可红可绿 **14/14**。

**真渲染（`probe-motion` 第 ⑧ 段 过程族，6 现场 × 6 条 = 36）**

| 现场动作 | 判据 |
| --- | --- |
| 真拖一行到规则面板上（拖拽中在第 6 条规则卡上悬停） | 规则卡落点底色 `background-color` = `dur-2` |
| 同上，指针拖到面板外 | 越界遮罩 `overlay-in` = `dur-3`，且首帧只有 `opacity`（不位移、不缩放） |
| 同上，回到落点 | 落点线 `dropline-in` = `dur-2`，首帧只淡入 |
| 指针贴近右缘（未固定、未展开） | 边缘提示线位移 `dur-4`，`.armed` 到位后 `transform` 归零 |
| 清空文件列表 | 空态 `empty-in` = `dur-3`，首帧只淡入 |
| 同上 | 空态与表体互斥（同一时刻只有一个在场） |

读数：1.9.2 源码 **163 通过 / 30 失败**（5 现场 × 6，空态那组本来就是绿的）。修完 **193 / 0**。

反证：把 `.drop-line` 的 `dropline-in` 从 `dur-2` 改成 `dur-3` → 精确红 6 条（六个现场的「落点线」），其余 187 条判据一条不动；撤回即复绿。

### 13.3 五族的落地值

| 族 | 选择器 | 动什么 | 时长 / 曲线 |
| --- | --- | --- | --- |
| 规则卡落点 | `.rule-card`（基类） | `background-color` / `border-color` / `opacity` | `dur-2` / standard |
| 越界遮罩 | `.drop-overlay` | 只 `opacity`（`overlay-in`） | `dur-3` / enter |
| 落点线 | `.drop-line` | 只 `opacity`（`dropline-in`） | `dur-2` / enter |
| 边缘提示位移 | `.rules-cue` | `transform: translateX(-6px → 0)`，`.armed` 到位 | `dur-4` / standard |
| 空态 | `.empty-state` | 只 `opacity`（`empty-in`） | `dur-3` / enter |
| 进度填充（读数族） | `.hash-bar span`、`.progress-bar span`、`.update-bar span` | `transform: scaleX(var(--bar))` | `dur-2` / **linear** |

进度条按「读数不是过渡」定：`linear` + `dur-2` + 缺省 `--bar: 0`。缺省 `.78` 是假进度——首帧先跳到 78% 再等真实值，卡住时看上去也像在走。

### 13.4 一处实现级缺陷（E2E 抓到的，不是探针）

`.rules-cue` 第一版写的是 `transform: translateX(6px)`，**朝右缘外面推**。它贴在右缘，这一推把整页顶出一条横向溢出，右缘热区从 1402–1434 挪到 1408–1440，E2E 里写死的 `x=1436` 命中不到热区，`data-open` 一直是 `false`，`pin-rules` 不存在，三皮肤 E2E 直接抛错全挂。改为朝内 `translateX(-6px)` 后立刻恢复。

教训写进台账：**贴视口边缘的固定层，位移只能朝内**；`overflow-x` 不报错、页面照样能滚，只有量 `mainWidth` 与热区矩形才看得见。

### 13.5 一条偶发红的根因不在动效

material 首跑红了一条「面板按钮获焦（非文本输入）时指针离开 → 浮层照旧自动收起」，读数里 `active` 却是 `replace-find`。根因与动效无关：`ruleFocus` 是「去修规则」的**一次性定位请求**（递增计数），面板处理完没有消费掉，于是右缘浮层**每一次重挂**都会拿旧计数把焦点重新抢回上次那条规则的输入框；浮层里的文本输入框一旦有焦点，收起逻辑按设计判定「正在编辑」而拒绝自动收起，浮层就永远收不掉。修法是把请求读到即消费（`RulesPanel.tsx`），并有意不给这段 effect 加清理函数——消费动作本身会改计数触发重跑，在清理里取消那两帧 rAF 会让定位永远等不到执行。

### 13.6 这一批的读数

- 静态：`test:motion` **0 违规 / 7 条判据 / `@keyframes` 16 条**；`test:motion:selftest` 夹具 **14/14**；`design:parity` **42 / 0**；`tokens:check` 69 令牌一致；`tsc --noEmit` 0。
- 真渲染：`probe-motion` **193 / 0**。
- 三皮肤 E2E（全部 reduce 档）：HIG **694 / 0**、Fluent **694 / 0**、M3 **694 / 0**。

### 13.7 留给下一批的

族表里还剩「进行态」的横向推移（批量执行时行内进度、多目录串行切换）没有统一口径；那一族要先定「同一行重复进入同一状态不许重播」，再谈时长。

M4 已随 1.9.3 发版（Release v1.9.3）。

## 十四、回归修复（1.9.4，2026-12-25）：开关旋钮位移双写

### 14.1 现象与根因

用户截图：工具栏「遍历 / 隐藏」两个开态开关，旋钮不在槽里，整颗白圆贴在槽右侧外面。实测不是样式画错配色，是**位置被算了两次**：

```css
.switch.on::after {
  left: calc(var(--sw-w) - var(--sw-h) + var(--sw-pad));  /* 14px：槽宽 28 − 滑块 16 + 内边 2 */
  transform: translateX(calc(var(--sw-w) - var(--sw-h))); /* 再来 12px */
}
```

`left` 与 `transform` 同轴叠加 → 旋钮左缘落在 26px，槽只有 28px 宽、旋钮 12px 宽，右缘算出 **−10px**，整颗被顶出槽外。origin 是 1.9.0（M1）把「过渡 `left`」换成「过渡 `transform`」时只加了新属性、没删旧属性，`fcabe6d` 那一版的 `left` 原封不动留在同一条规则里。

### 14.2 门禁为什么四版都没红

两层都读错了同一个地方：

1. `probe-motion` 的开关族只核对**过渡**（`transform` 是不是 `dur-1`），从不看旋钮在不在槽里——时长对了就绿。
2. 三皮肤 E2E 里早有「所有开关滑块居中（开态贴右、关态贴左）」这条判据，但它读的是 `getComputedStyle(el,'::after').left`，**没有把 `transform` 的矩阵算进去**。带上 `left: 14px` 时它算出「右留白 2px，完美」，而真实位置在 38px 处；等位移真的挪到 `transform` 上（本版修复后），它反过来把走得对的旋钮判成错。

一条判据读错属性，比没有判据更糟：它把 1.9.0–1.9.3 四个版本都盖成了绿。

### 14.3 修法与新增判据

- 删掉 `.switch.on::after` 的 `left`，位移只留 `transform` 一行，并在代码里写明原因（防止下一个人再补一行 `left`）。
- `test-motion` 新增第 ⑧ 条判据 **`double-offset`（位移双写）**：同一条规则里同时出现 `left` 与 `translateX`（或 `top` 与 `translateY`）且都不是百分比/0/auto 时判红。百分比居中（`left: 50%` + `translateX(-50%)`）、撑满盒子的 `left: 0` + 入场位移不算——两类都做了放行夹具。夹具 17 条（原 14 + 3）。
- `probe-motion` 新增第 ⑨ 层 **开关旋钮几何**：读真开关的 track 矩形 + `::after` 的 `left/top/width/height` + 矩阵，量三件事——整颗旋钮落在槽内、端点留白 = `--sw-pad`、上下留白 = `--sw-pad`；一个真开关都采不到也判红（防止这一层静默空跑）。3 皮肤 × 2 明暗 × 3 条 = 18 条，判据总数 193 → 211。
- 三皮肤 E2E 的开关几何判据改成 `left + translateX/top + translateY` 的真实位置。

### 14.4 判据先行（先见红，再变绿）

在 1.9.3 源码上：

| 门禁 | 修复前 | 修复后 |
| --- | --- | --- |
| `npm run test:motion`（第 ⑧ 条 double-offset） | **1 处违规**：`app.css:861 .switch.on::after 里 left: calc(...) 与 transform: translateX(...) 同轴叠加` | 0 违规（8 条判据 / `@keyframes` 16 条） |
| `test:motion:selftest` | 夹具 17 条 | 17 / 17 |
| `node e2e/probe-motion.mjs` | **199 / 12**：每个现场两条（旋钮落槽内、端点留白），读数 `左留白 26.00 右留白 -10.00` | **211 / 0** |
| 三皮肤 E2E 开关几何 | 旧判据读 `left`，假绿 | 真位置，三皮肤各 **694 / 0** |

反证：把 `left` 那行加回去，`test:motion` 立刻回到 1 处违规、探针回到 199/12；删掉复绿。证明这两条判据盯的就是这处缺陷，不是顺带绿。

### 14.5 教训（写进口径）

- 「把过渡从布局属性换到 `transform`」这类改写，**换的是实现，不是加一层**：旧的定位声明必须同时删掉。这把尺子（`double-offset`）以后专门拦这一类。
- 判据读到「漂亮数字」时也要问一句：它读的是不是真实位置。本次修的是同一条判据的读取方式，不是放宽阈值。
## 十五、判据体检（1.9.5，2026-12-25）：量几何收成一个来源

### 15.1 这一批为什么先改判据、不改界面

1.9.4 的教训不是「滑块挪错了」，而是**同一件事有三个读数实现，其中两个读错了属性**。修完开关那一处之后还留着两份：

- `e2e/run.mjs` 的右缘浮层判据读 `.rules-peek-panel::before/::after` 的 `left`（静态 −44 与 0）当边缘；
- `e2e/design-audit.mjs` 读 `.trow::before` 的 `left/right` 当行卡左右内缩。

这两处**当前**读数是对的，因为这两层眼下只用 `left/width`、没有 `transform`。也就是说它们靠「还没人给这两层加位移」运气活着；谁把浮层光带或行卡内缩改成 `translate` 表达，它们立刻变成第二个 DT-2119。所以这批不加一个新动效，只做一件事：把「量伪元素几何」收成一个入口，并用静态门禁钉住。

### 15.2 单点读取器 `app/e2e/lib/pseudo-box.mjs`

伪元素的真实框 = 宿主矩形 + 计算样式 `left/top` + `transform` 矩阵平移；`width/height` 取到 `auto` 时用 `right/bottom` 反解。导出：

```js
import { withPseudoBox } from './lib/pseudo-box.mjs';
await evaluate(withPseudoBox(`const b = pseudoBox(el, 'after'); return { l: b.l, w: b.w };`));
```

页内函数 `pseudoBox(host, 'before'|'after')` 返回 `{ l, t, r, b, w, h, matrix }`，`content` 为 `none` 时返回 `null`（不存在就别装作量到了）。三处读数全部改走它：右缘浮层（竖线左缘、渐隐右缘与竖线左缘重合、上下端 = 面板圆角）、行卡 `::before` 内缩、`probe-motion` 第 ⑨ 层开关旋钮（原先是页内手拼一份矩阵，这次也并进来）。

读数口径随之改成相对宿主边缘的像素值 + `near(a, b, tol)` 容差比较（伪元素框经矩阵合成后会出现小数，浮点全等会假红）；`cueRight === lineLeft` 这类「两条边必须重合」的判据改成 `near(cueR, lineL, 0.2)`，比原来「两个静态 left 相加」更接近肉眼那件事。

### 15.3 判据 ⑨ `pseudo-geom`（静态，先见红）

`scripts/test-motion.mjs` 新增第 ⑨ 条：扫 `app/e2e/**/*.mjs`，凡 `const x = getComputedStyle(el, '::before'|'::after')`（含三元写法）之后 14 行内读到 `x.left/.top/.right/.bottom`，而同窗口内既无 `matrix` 也无 `pseudoBox`，判红。四组夹具：只读 `left` 见红、读 `left` + 解析矩阵见绿、只读颜色/宽度见绿、走 `pseudoBox` 见绿。

在 1.9.4 源码上先跑一次：**2 处违规**（`design-audit.mjs:97` 行卡内缩、`run.mjs:4375` 浮层光带）。这条判据的第一版只匹配 `= getComputedStyle(...)` 的直赋形式，漏掉了 `const line = panel ? getComputedStyle(...) : null` 的三元写法——是「扫出 1 处而不是 2 处」这个读数先暴露的；补上三元后才是 2 处。

### 15.4 读数

| 门禁 | 改前（1.9.4 源码） | 改后 |
| --- | --- | --- |
| `npm run test:motion` | **2 处违规**（`design-audit.mjs:97`、`run.mjs:4375`） | 0 违规（9 条判据 / `@keyframes` 16 条） |
| `test:motion:selftest` | 夹具 17 条 | **21 / 21** |
| `node e2e/probe-motion.mjs` | 211 / 0（页内手拼一份矩阵） | 211 / 0（改走 `pseudoBox`，读数同值） |
| 三皮肤 E2E | 694 / 0（HIG、Fluent、M3） | 694 / 0 × 3 |
| 其余静态 | — | `tokens:check` 69、`design:parity` 42/0、`test:plans` 20/0、`test:planrun` 28/0、`test:meta` 78/0、`test:preview` 65/0、`tsc --noEmit` 0 |

反证：把 `design-audit.mjs` 里那行改回 `parseFloat(p.left)` 并删掉 `pseudoBox` 调用，`test:motion` 立刻回到 1 处违规；撤回即复绿。

一处环境噪声照实记：material 首跑在「行右键菜单」等待超时（同时刻本机还有别的项目的 `cargo build` 在跑，CPU ~50%），空跑重跑 694/0，与本次改动无关；`report-material` 是重跑的那份。

### 15.5 教训与遗留

- 一条判据读错属性，四版全绿（1.9.4）；三份实现里两份读错，只是暂时还没被触发（1.9.5）。**同一个量只许一个读数入口**，和「位置只许一个来源」是同一条道理的两面。
- 静态判据要写两组自测：不只看「能不能红」，还要看「该绿的是不是绿」——本次第一版正则漏了三元写法，是靠「算出 1 处」而不是「算出 2 处」发现的。
- 遗留（下一批）：`npm run design:render`（`e2e/design-audit.mjs`）的快照停在 2026-12-12，重跑后 25 项超差——三皮肤都是「应用侧列表/表体/检查器比设计稿宽 15px、行卡另加 15」，规则面板宽度两边一致（312）。15px 正好是滚动条宽度量级，方向待查（是设计稿页面被滚动条吃掉，还是应用侧中列多吃了槽宽）。这批没动它：先把量法收口，再按新口径重测，避免拿旧快照的差值当结论。

## 十六、对稿基线的判据（1.9.6，2026-12-25）

对稿红项必须先分清「谁偏了」，再决定改谁。判据四条：

1. **设计稿是有版本的产物**。产品结构变了（删左栏、间隔改值），定稿 HTML 不会自己跟着变；对稿红项先查 `git log` 里有没有对应的口径提交，再谈像素。15px 那批的归属是 `f5f4783`（间隔各取一半）与 1.6.x 的左栏删除，不是应用漂移。
2. **同一处偏离只许记一次、必须可核对**。偏离写在 `app/design/design-baseline.json` 的 `approved[]`（`id / skins / css / why / ref`），由脚本在设计侧注入后再量；不许在报告里口头解释，也不许改设计稿掩盖。
3. **偏离是双向的**：`expected.gutter` 同样约束应用侧——应用真实间隔与批准值不符要判红。只让设计稿迁就产品而不反向核，等于放弃这条判据。
4. **覆盖必须与设计稿同优先级**：设计稿的形态规则多挂在复合选择器上（`.workspace.has-rail`），覆盖写 `.workspace` 会被特异性压掉，量出来的仍是旧结构——这种「覆盖没生效」只会表现为「红项没变」，不会报错。

遗留：三份定稿 HTML 仍停在 2026-12-05 结构，靠覆盖层承担；若刷新到现行结构（去 `has-rail`、间隔 12 / 4 / 16、M3 内距 16），覆盖层可缩到只剩 `window-chrome` 一条。

## 十七、进行态推移族（1.9.7，2026-12-25）

这一族守的是一句话：**进行态是读数，不是表演**。

### 17.1 缺口

`PlanRunDialog` 的进行态原先只有一行文字「正在改名 · 1 / 2」+ 当前路径。一套方案跑多目录时，用户看不到「串行走到第几个目录」，也看不出「这一趟走到哪一步」——文字里的 `1 / 2` 是唯一线索，且每次都要重读。

### 17.2 口径（可判定的三条）

1. **位移只能由数值派生**：`--bar` → `scaleX(var(--bar, 0))`，`linear` + `--ds-dur-2`，**不许挂 `@keyframes`**。关键帧在「同一个进行态反复进入」时（串行批处理最常见路径）每次重挂都从头播，读数是假的。
2. **节点常驻**：整段进行期不随 `done` 之类数值改 `key`，跨批次不重挂。
3. **走到哪一个用行态**：目录行 `data-active` 过渡底色 + `aria-current="step"`，不加贴边竖条、不做位移；轨 `aria-hidden`，播报仍归常驻 `live region`。

### 17.3 判据（4 条，先红后绿）

静态第 ⑩ 条 `running-replay`（`test-motion.mjs`）：选择器命中 `progress|indeterminate|bar`（非 `-bar` 后缀误伤）且声明了非 `none` 的 `animation*`，即红；白名单空。夹具 21 → 25。

真渲染三条（`e2e/run.mjs` 的 plan-run 段，逐帧 rAF 采样）：

| 条目 | 断言 |
| --- | --- |
| A-93 | 每帧填充比例 = 同帧播报的 `done / total`（偏差 ≤2%）、全程单调不减、`aria-hidden`、reduce 档 0s、`transform` + `linear` |
| A-94 | 整段进行期里填充元素是同一节点（`remount === false`），动画构造名只有 `CSSTransition` |
| A-95 | 进行中恰好一行 `aria-current="step"` 且行底色非透明，结束后归零 |

**先红读数**（用 `git stash push -u -- app/src` 摘掉实现、重建 HEAD 源码）：694 通过 / 3 失败，三条即 A-93/94/95；摘掉时读数分别是 `{"frames":0,"hiddenAll":false,"ratioOk":false}`、`{"remount":false,"animKinds":[],"fillSeen":false}`、`{"frames":0,"counts":[]}`。

### 17.4 一条假判据（已撤回）

A-93 初版要求「采到满格」（`max === 1`），实测只读到 1 帧、值为 0。原因是单目录场景下 `done` 递增与 `busy = false` 落在同一次 React 渲染里，于是**满格那一帧根本不存在**：轨在 `done === total` 时已经跟着 `busy` 一起卸载。改成「每帧都是同帧播报的比值 + 单调不减 + 起点为 0」，实测三皮肤 697/0。

教训与 1.9.5 第 17 条同源：判据量的必须是产品真实存在的那一帧。把「过程一定采得到终态」写进判据，只会得到一条永远红的假判据，而它一旦被 `sleep()` 调大之类的噪声掩盖，就会变成长期假绿。

### 17.5 落地读数（1.9.7）

`app.css` +13 / -0，`PlanRunDialog.tsx` 34 / 9。三皮肤 E2E 各 697 通过 / 0 失败；`test:motion` 0 违规（10 条判据，@keyframes 16）；夹具自测 25 / 25；`tokens:check` 69 令牌、`design:parity` 42 / 0、`test:plans` 20 / 0、`test:planrun` 28 / 0、`test:meta` 78 / 0、`test:preview` 通过、`design:render` 通过、`version:check` 通过。

## 十八、矩阵收口与强制色档进行态（1.9.8，2026-12-25）

### 18.1 缺口

1.9.7 把「批量执行进度」只做进了 E2E（A-93～A-95，reduce 档、单现场），`probe-motion` 的 3 皮肤 × 2 明暗 × 3 档真渲染矩阵里仍然没有这一族——于是十六族里唯一一族不在这张矩阵上，§七 停止条件第 1 条实际没满足。补进矩阵时暴露了真缺陷：**高对比度档下进行态整段自失明**。

### 18.2 缺陷与机制

进行态的两条通道都只靠作者颜色：进度填充是 accent 渐变（`linear-gradient` 的 accent 色块 + `scaleX`），当前目录行是 `color-mix(accent 12%)` 底色。`forced-colors: active` 下 UA 会把**非 `url()` 的 `background-image` 抹成 `none`**、并把底色换回系统色，两处同时归零：填充只剩一条空槽，行态与普通行同色。读数为填充 `outline=3/none、底色 rgba(255,255,255,0)、渐变 none`，行态 `outline=3/none`、底色仍是作者混色但没有任何描边——「走到第几个目录」只剩播报文本。

这也是本项目长期专项的反面教材：Windows 高对比度适配扫过七轮（1.6.6 起），但每次都是**按已存在的元素逐个补**，1.9.7 新加的进行态没进那张清单。

### 18.3 修法（只加系统色通道，不动几何）

`src/styles/forced-colors.css` +16 行，两条规则，全部用系统色关键字、不改任何尺寸与位移：

- `html[data-ui] .progress-bar span { background: CanvasText; }`——填充的宽度仍由 `scaleX(var(--bar))` 表达，这里只把「看得见」换成实心系统色；三处进度条（跑多目录 / 批次执行 / 快照哈希）共用同一条契约，一处补齐全覆盖。
- `html[data-ui] .plan-run-dir[data-active='1'] { outline: 2px solid Highlight; outline-offset: -2px; }`——与列表选中行同一口径：系统色内描边，负 offset 不占行高、不改内距。

### 18.4 判据（新增 48 条 = 8 条 × 6 现场）

`probe-motion` 第 ⑩ 段：真开方案库 → 存方案（同名先真切掉，避免复用旧规则链）→ 跑多目录 → 选目录 → 扫描 → 执行，每档（normal/reduce/forced）重新铺盘面并逐帧抓 `plan-run-bar` 与 `data-active` 行。

| # | 断言 | 档 |
| --- | --- | --- |
| 1 | 轨是 `transform: scaleX(var(--bar))` + `linear` + `--ds-dur-2`，且 `getAnimations()` 里没有 `CSSAnimation` | normal |
| 2 | 每帧填充宽度 = 同帧 `data-done/data-total` 的比值 | normal |
| 3 | 填充宽度单调不减 | normal |
| 4 | 进行中恰好一行 `aria-current="step"` | normal |
| 5 | 轨仍在场、过渡归零 | reduce |
| 6 | 轨道有独立描边通道 | forced |
| 7 | 填充有实心底色（alpha = 1 且无渐变）**或**独立描边——渐变不算通道 | forced |
| 8 | 当前目录行有 2px 内描边 | forced |

### 18.5 先红后绿与反证

- 先红：⑩ 段接入时矩阵 **259 条 / 通过 247 / 失败 12**，红的正好是 6 现场的 forced 填充 + 6 现场的 forced 行态。
- 反证：`git stash push -- app/src/styles/forced-colors.css` → 重建 → **247 / 12** 复红；`git stash pop` 后复绿。
- 终态：**259 / 259**。

### 18.6 三条假判据（同 1.9.7 的教训）

1. `getAnimations()` 把 `CSSTransition` 也算进关键帧动画 → 「进行态挂了关键帧」假红。只认 `CSSAnimation`。
2. 判「有没有描边」只看 `outline-width`：浏览器默认 `outline-style: none` 时宽度仍是 3px，于是无描边的元素被判成有通道 → 假绿。必须宽度与 style 同时满足。
3. 探针里读 `rules-peek` 的 `data-open` 属性——该属性根本不存在（展开是 class `open`），等于永远判「没展开」，上一段拖拽把指针留在热区（进区 200ms 自动展开）时就读到展开态的 120ms 淡出时长，把一条本来绿的 dur-4 判红。改读 `classList.contains('open')`，并把进区读数压到 70ms 之内、展开则退回重取。

### 18.7 静态门禁的配套修正

⑥ 进度填充契约原本要求**每条**命中 `.progress-bar span` 的规则都自带 `transform` + `transition`，强制色档那行只换底色，因此被判红。改为：位于 `@media (forced-colors)` 内的命中规则豁免几何契约，反过来禁止它声明几何与动效（`width/left/margin/padding/transform/transition/animation/opacity/border-radius` 等，夹具进 `SELF_TEST`）——覆盖层只许换系统色，几何与动效必须与常规档同源。

### 18.8 落地读数（1.9.8）

`probe-motion.mjs` +328 行（⑩ 段）、`forced-colors.css` +16 行、`test-motion.mjs` +17 行。矩阵 259 / 0；三皮肤 E2E 各 697 / 0；`test:motion` 0 违规（`@keyframes` 16）；夹具自测 25 / 25；`tokens:check` 69、`design:parity` 42 / 0、`test:plans` 20 / 0、`test:planrun` 28 / 0、`test:meta` 78 / 0、`test:preview` 65 / 0、`version:check` 通过。

## 十九、状态通道全站清点（1.9.9，2026-12-26）

### 19.1 缺口

强制色档专项从 1.6.6 起做了七轮，但每一轮都是**按已存在的元素逐个补**：1.9.7 的进行态漏了（1.9.8 补），再往前开关、行选中、段控这类常被点到的也补得早。问题不在补得慢，在于**没有一张「有哪些状态面」的清单**——补到哪儿算完，谁也说不清。这一版改成先清点、再补、再用三层判据兜住。

### 19.2 清点：42 条规则 → 27 个面

扫 `app.css` / `shell.css` / `hig-refresh.css` / `fluent-refresh.css` / `material-refresh.css` 五份样式里所有状态词（`on` / `selected` / `active` / `current` / `armed` / `is-*` / `invalid` / `disabled` / `tone-*`）且**只声明 `background|box-shadow|color`、没有 `border|outline`** 的规则，得 42 条候选，按语义归并成 **27 个面**，落在新文件 `app/design/forced-states.json`。其中原先已被历轮专项覆盖的只有 9 个，其余 18 个面在 `forced-colors: active` 下整片自失明。

清点表每面五件事：`id` / `meaning`（这面在界面上是什么）/ `sources`（样式里的来源选择器）/ `forced`（强制色档该出现的选择器，逐字与 CSS 对齐）/ `probe` 或 `staticOnly`（带理由）/ `channel`（用哪条通道）。另有 `ignored` 一条：`ctx-item.disabled` 的 `opacity .55` 在强制色档仍生效，已是非颜色通道，再补描边会跟「当前项」撞通道。

### 19.3 实现：21 组规则，统一三套说法

`src/styles/forced-colors.css` +132 行（115→247），全部位于 `@media (forced-colors: active)` 内、只用系统色关键字、不动任何几何：

- **菜单/按钮类**「一列里当前这一条」→ `background: Highlight; color: HighlightText`（筛选项、菜单当前项、抽屉页签、段控、预设 chip、文本编码目标、图标按钮开钉、撤回条目、规则查找菜单、设置左侧分类）。
- **行/卡类**「里面有数据」→ `2px` 系统色内描边，不反转底色（当前行、规则卡当前、迷你表格当前行、迷你单选当前行）。
- **形状类**（规则启用点）→ 空心/实心形状差：底点 `background: Canvas; border: 1px solid CanvasText`，开态 `background: CanvasText`，失色也不丢。
- **语义要分开的两种态**：`.rule-card.active` 实线 Highlight 对 `.rule-card.on[data-drag-over='true']` 虚线 CanvasText；二次确认 `.btn-primary.armed` CanvasText 实描边，`.armed.danger` 再加 Highlight 环 + 反色实底。

判据同时在 `test-motion` 里收紧：`@media (forced-colors)` 内**禁止声明动效**（`FORCED_MOTION_BANNED` 只含 `transform` / `transition*` / `animation*`；几何与 `inset` / `border-radius` 放行，因为 1.6.6 的 `.mini-radio` 内点本来就是常规档同源画法）。

### 19.4 判据三层

1. **清点表门禁**（静态，`test-motion` 第 ⑬ 条 `forced-state`）：逐条扫状态选择器（按顶层逗号拆、剥 `html[data-ui(="skin")]` 前缀、忽略 `:hover/:focus/::`），未在清单归属即红；每面登记的 `forced` 选择器必须逐字出现在 `forced-colors.css`；面必须「有 probe 读数」或「写了 staticOnly 理由」；清单里不许有死条目；`@media (forced-colors)` 内禁止动效。首跑 **26 处红**，自证 32/32（新增 5 条夹具）。
2. **真渲染**（`probe-motion` 第 ⑪ 段）：每场景 6 条成对判据，走真实入口把面点出来再读 computed —— 表头全选复选框、右键菜单当前项（键盘方向键真的把 `on` 摆出来）、规则启用徽标、规则卡当前/展开、规则说明开关开态、筛选菜单当前项、筛选触发按钮。
3. **反证**：`git stash push -- app/src/styles/forced-colors.css` → 重建 → **87/14** 复红（7 面 × 2 明暗），`stash pop` 后复绿。

### 19.5 四条假判据（本版最贵的一课）

1. **只查 alpha 的「实心底色」判据会被 UA 骗**：强制色档下作者底色一律被压成不透明的 `Canvas`，于是 `on` 与 `off` 都是不透明，第一版判据给出 7 面里只红 2 面的假绿。
2. **拿容器当对照也会被骗**：筛选触发按钮（`.mini`）对 `.list-filters` 天然「按钮 vs 背景」就有差异，摘掉 CSS 也是绿。换同排另一枚 `.mini` 仍不够——那枚是透明的，`alpha 1 vs 0` 又成了假通道。
3. **终解是系统色自证**：现场注入一个 1px 探针 `background: Highlight; color: HighlightText; border-color: CanvasText`，量出这一档 Highlight 的真实取值（本机 light `rgb(55,0,110)` / dark `rgb(26,235,255)`），`fill` 判据要求「状态底色**就是** Highlight」，且透明度差异不再算通道；对照只作为第二种认法，且两边都必须真的不透明。
4. **对照不在场不等于判据该红**：只有一张规则卡时 `.rule-card:not(.active)` 必然落空，而那一面走的是描边通道、通道本身自证，于是这类面改为不配对照。

### 19.6 三皮肤才暴露的真缺陷：同一语义两套系统色

单跑 `PROBE_SKINS=hig` 是 **101/101**，全量三皮肤却是 **299/2**——红的正是 fluent 的全选复选框。原因：复选框 1.6.6 写的是 `background: CanvasText`，hig 下 `.thead` 有实底、对照法过关，fluent 下 `.thead` 是透明的、对照法失效，而 `CanvasText` 又不等于 Highlight，自证法也过不了。这次不是判据错，是**同一个「选中」在两个皮肤里用了两套系统色**，只测一个皮肤看不见。修法：复选框统一到 `Highlight` 实底 + `HighlightText` 反色勾（半选改 `Canvas` 底 + `Highlight` 描边 + 横杠），与菜单当前项共用一套说法。改后全量 **301/301**。

### 19.7 落地读数（1.9.9）

`forced-colors.css` +132 行、`test-motion.mjs` +155 行（第 ⑬ 条 + 自证 5 条）、`probe-motion.mjs` +218 行（第 ⑪ 段 + `PROBE_SKINS` 过滤）、新建 `app/design/forced-states.json`（27 面 + 1 ignored）。矩阵 259 → **301 / 0**；反证 **87/14**；`test:motion` 0 违规（11 条判据）、自证 **32/32**；`design:parity` 42/0、`test:plans` 20/0、`test:planrun` 28/0、`test:meta` 78/0、`tokens:check` 69、`test:preview` 65/0。

### 19.8 留下的账

`probe` 只覆盖 7 面，其余 16 面为 `staticOnly` 并写明理由（抽屉页签、快捷键 chip、撤回条目、预览 `current` 行、规则查找历史、文本编码目标、图标按钮开钉、二次确认、拖放落点、方案库启用点等，都要额外夹具），登记为 M8 补。三层判据的边界照旧：清点表管「有没有登记」，探针管「真渲染里分不分得出来」，反证管「判据自己会不会说谎」——三者缺一层就会像本轮这样先假绿再假红。

## 二十、状态面全覆盖（1.9.10，2026-12-26）

### 20.1 这一版不许再留账

1.9.9 把 27 面里的 19 面写进真渲染矩阵，剩下 16 面以 `staticOnly` + 理由登记为「M8 补」。这一版的要求是**把这 16 面一次收完，且清点表里从此不许再出现 `staticOnly`**——否则每版都能靠「写一条理由」把账往后推，清单就退化成备忘录。16 面：设置左侧分类 `on`、设置单选 `on`、调色板卡 `on`、抽屉页签 `on`、抽屉段控 `on`、历史条目当前、预览迷你行当前、预设 chip `on`、规则卡拖放落点、规则启用点、撤回条目当前、规则查找菜单当前项、文本编码目标 `on`、图标按钮开态、二次确认 `armed`、检查器写回开关开态。

### 20.2 十六站的接线（探针 ⑫ 段）

`probe-motion.mjs` 在 ⑪ 段末尾 `status-filter-all` 之后、`if (!dark)` 之前新增 ⑫ 段，起点 ⓪ + ①～⑯ 站，逐站走**真实入口**把面点出来再读 computed，复用 ⑪ 段的 `surface` / `readState` / `sysProbe` / `hl` / `norm`，另加局部工具 `closeAll` / `openRules` / `chainN` / `addType` / `setField` / `pointerTo` / `readPseudo`：

| 站 | 入口 | 读数对象 |
| --- | --- | --- |
| ① 设置左侧分类 | `titlebar-settings` → `settings-nav-appearance` | `.settings-nav-item.on` |
| ② 设置单选 | 同上 | `.radio-row span.on i::after` |
| ③ 调色板卡 | 同上 | `.palette-card.on` |
| ④ 抽屉页签 | `toolbar-info` | `.drawer-tab.on` |
| ⑤ 抽屉段控 | 同上 → `info-tab-shortcuts` | `.drawer-seg span.on i::after` |
| ⑥ 预览迷你行 | `action-preview` | `[data-testid="preview-dialog"] .mini-row.current` |
| ⑦ 二次确认 | `action-apply` → `action-apply-confirm` | `.btn-primary.armed` |
| ⑧ 撤回条目 | `nav-history` | `.undo-item.current` |
| ⑨ 图标按钮开钉 | `open-rules` → `pin-rules` | `.btn-icon.active` |
| ⑩ 规则查找菜单 | `add-rule` + `rule-type-replace` | `.rule-menu-pop .rule-menu-item`（真实指针 `mouseMoved`） |
| ⑪ 规则卡拖放落点 | 两张 `[data-testid="rule-card"]` | `[data-drag-over='true']` |
| ⑫ 方案库启用点 | `nav-plan` → `plan-export` | `[data-testid="plan-preview-export"] .rule-dot` |
| ⑬ 历史条目当前 | `hist-toggle` → `hist-panel` | `.hist-item`（`pointerTo` 移入） |
| ⑭ 文本编码目标 | drop 两个文本文件 → `text-targets` | `.text-target.on` |
| ⑮ 移动分档单选 | `inspector-toggle` → `ops-move-advanced` → `ops-move-kind-date` | `.mini-radio span.on i::after` |
| ⑯ 检查器写回开关 | `inspector-toggle` → attrs 页 | `.hig-insp-writeback.on` |

### 20.3 两条新认法与伪元素读取

- **系统色实底也算通道**：`surface` 增 `shapeSysOk`——状态底色**就是** `CanvasText` 时也认。理由：被 UA 压平的一律是 `Canvas`，而 `CanvasText` 是作者显式挑的系统色，语义上与原底色等价。`sysProbe` 相应增测 `background-color: CanvasText`（`textBg`）。
- **伪元素单点读形状**：单选点这类「一个 `::after` 圆点」的状态不走底色通道，改 `readPseudo` 读 `span.on i::after`，要求 `content` 非空、alpha = 1、底色是 `CanvasText` 或 `Highlight`，且未选项的 `::after` 为 `none` 或 alpha 0（成对判据，两种态必须分得开）。

### 20.4 接线过程暴露的五个问题

1. **状态面只在非默认分支渲染**：`.rule-dot` 只长在 `PlanDialog` 的导入分支（`!isExport`），导出确认窗根本没有 `.plan-preview`，而原生文件选择器在自动化里打不开 → 不动探针绕过，改成**给导出确认窗补一份规则组成预览**（`data-testid="plan-preview-export"`，显示类型 + 启用点 + 编号，>6 条折成 `plan-more`）。这是本版唯一的产品改动：导出前能直接看到这条链由哪些规则组成、哪些是启用状态。
2. **`.text-target` 为什么一直是空**：目标是 `.jpg`，而 `textTargets = targets.filter(matchesKind('text', e))` 为空 → 站内先 seed 并 drop 两个文本文件（`.txt` / `.md`）再勾选。这是夹具问题，不是产品问题。
3. **`.trow` 的选中走 `onPointerDown`**（`beginRowPress`），`element.click()` 不会勾选 → 改点行内 `.checkbox`。
4. **紧凑形态的 ops 体默认模板态**：检查器里的 `MoveBody` 是 compact，默认 `kind=template`，没有类型段控 → 先点 `ops-move-advanced`（更多方式）再切 `ops-move-kind-date`，`.mini-radio span.on` 才存在。
5. **历史下拉 `active` 初值 -1**：必须真指针移入 `.hist-item` 才有当前项；且入历史要先写入与现值**不同**的内容再失焦（写同值不脏、不产生历史）。

### 20.5 判据收紧：staticOnly 零容忍

`test-motion.mjs` 的 `forcedStateIssues` 增一条：面若仍带 `staticOnly` 一律红——「清点表不再接受只写理由」。自证夹具同步 +1（`只写 staticOnly 理由、没有探针站 → 红`，`FS_FIXTURES` 支持逐条声明期望红绿），自证 32/32 → **33/33**。清点表 16 面全部把 `staticOnly` 换成 `probe: "⑫ 状态面全覆盖（第 X 站）"`，`git diff --numstat` 16/16 行。

### 20.6 反证两轮

- 摘掉 `html[data-ui] .hig-insp-writeback.on` 一行 → HIG **131/2**，红的正是「检查器写回开关开态」（light / dark 各一）。
- 把 `.mini-radio span.on i::after` 的 `CanvasText` 改成 `Canvas` → HIG **131/2**，红的正是「移动日期分档单选点」。
- 两次均 `git checkout -- src/styles/forced-colors.css` 复原（该文件本版零改动，纯探针与判据改动）。

### 20.7 落地读数（1.9.10）

`probe-motion.mjs` +400 行（⑫ 段 16 站 + 7 个局部工具）、`test-motion.mjs` +17 行（staticOnly 零容忍 + 1 条夹具）、`forced-states.json` 16 面翻 probe、`PlanDialog.tsx` 导出窗 +规则组成预览。矩阵 301 → **397 / 0**（16 面 × 6 格 = +96）；三皮肤 E2E 各 **697 / 0**；反证 **131/2** 两轮；`test:motion` 0 违规（11 条判据）、自证 **33/33**；`design:parity` 42/0、`plans:params` 20/0、`planrun` 28/0、`meta:fields` 78/0、`tokens:check` 69、`preview:finalize` 65/0。清点表 **0 个 staticOnly**。
