# 发布说明索引

每个 tag 对应一份 `Renomio-<版本>-RELEASE-NOTES.md`，正文即当时 Release 的内容（1.5.3 起含完整产物表：字节与 SHA-256）。

- 当前最新：**1.9.3**（2026-12-25）
- 下载与校验：Release 页 <https://github.com/yunyu697/renomio/releases>；滚动更新清单在 `updates` release 的 `latest.json`
- 版本号唯一来源是仓库根 `VERSION`，发版流程见 [`docs/签名与打包流程.md`](../签名与打包流程.md)

## 1.6.x

| 版本 | 主题 | 说明 |
| --- | --- | --- |
| [1.9.3](Renomio-1.9.3-RELEASE-NOTES.md) | 交互动画第四批（M4 过程族）：拖放落点线、越界遮罩、规则卡落点底色、右缘提示位移、空态进场五处接上动效；三处进度条改按真实比例线性推进 | 前三批动的是控件、反馈与容器，这一版动「正在进行的过程」。拖放落点线 `dropline-in` 120ms（只淡入，不画运动轨迹）、拖到规则面板外 `overlay-in` 160ms（只淡入）、规则卡接住的落点底色 120ms 过渡、右缘提示线 200ms 滑入（`translateX(-6px→0)`，朝内不朝外）、空列表 `empty-in` 160ms（只淡入，与表体互斥）。**进度条回到「读数不是过渡」**：`.hash-bar` / `.progress-bar` / `.update-bar` 三处填充统一 `transform: scaleX(var(--bar, 0))` + `linear` + 120ms，缺省值从 `.78` 改成 `0`——原来的首帧会先跳到 78% 再等真实值，卡住时看上去也像在走。**删掉一族**：方案表里的「撤销倒计时」在产品里不存在（撤销是整批多级命令 `undoUntil`，没有时间窗），按「不得用动画掩盖状态缺失」整族删掉、不造假时钟，`test:motion` 的 `linear` 白名单同步从六条收成三条并新增「白名单活性」判据（白名单里的选择器必须在样式里真实存在）。判据先行：`test:motion` 在 1.9.2 源码上 3 处违规、`probe-motion` 新增过程族 36 条 **163 / 30 见红**，修后 **0 违规 / 193 / 0**；反证把 `dropline-in` 改回 `dur-3` 精确红 6 条后复绿。另修一条与动效无关但被这批抓出来的缺陷：「去修规则」的定位请求（`ruleFocus`）处理完未消费，右缘浮层每次重挂都会把焦点抢回上次那条规则的输入框，浮层因此永远不自动收起。**本版有可见变化**：上述五处过程动效与进度条首帧 |
| [1.9.2](Renomio-1.9.2-RELEASE-NOTES.md) | 交互动画第三批（M3 容器族）：抽屉、遮罩、对话框、检查器展开折叠、行出现、行状态六处容器接上进场动效 | 上一版动的是控件，这一版动的是容器。抽屉 `drawer-in` 200ms（淡入 + 从下方 6px 落位）、遮罩 `mask-in` 260ms（只淡入）、对话框 `dialog-in` 260ms（淡入 + 从 98% 放大到 100%）、检查器 `panel-in` 200ms（淡入 + 从下方 4px 抬起，折叠仍是不渲染正文、不做高度动画）、行出现 `row-in` 160ms（只淡入，排序换序不重播）、行状态 120ms（HIG / Fluent 把底色画在 `::before` 上，这一层同样挂了过渡）。**同族只留一种入场**：设置窗原来的 `settings-pop-in` 与记录窗的 `slide-in` 合并成一条 `drawer-in`，左栏删除后已无引用的 `slide-in` / `slide-in-left` 一并清掉。**一处口径微调**：§三 表里抽屉写的是 `translateX`，但本产品抽屉一半是贴边侧板、一半是居中工具窗，横滑会把居中窗从右侧抽进来，故位移轴取纵向 `translateY(6px→0)`、时长 120ms → 200ms，理由见 PLAN-MOTION §12.1。判据先行：`probe-motion` 新增容器族判据层，**不造假元素**——真开设置窗、真开方案库、真开检查器再点两下折叠/展开、真点选一行读真容器 computed，入场形态从 CSSOM 的 `@keyframes` 首帧核对，1.9.1 源码上 **121 / 36 见红**，实现后 157/0；反证把 `mask-in` 时长改回 `--ds-dur-4`，精确红 6 条（只遮罩族）后复绿。顺手修掉一条假红：`design:parity` 原来比 `--rail-w`，可左栏 1.6.x 起已整体删除（E2E 断言 `.nav` 不存在），实测恒 0、设计稿仍留 54px，两边永远对不上，本批把该指标从比对面剔除并在报告头部写明理由，报告回到 42 / 0。`test:motion` 0 违规、十二项静态检查全绿、三皮肤 E2E 各 694/0。**本版有可见变化**：上述六处容器的进场与行状态过渡 |
| [1.9.1](Renomio-1.9.1-RELEASE-NOTES.md) | 交互动画第二批（M2 高频反馈族）：悬停/聚焦、按下、开关、复选、页签、分段、下拉气泡菜单、Toast 八族补上动效 | 1.9.0 只造尺子不加动效，这一版开始真的动。八族的刻度：悬停 120ms（背景/描边/文字/阴影一起过渡，避免只动一半出现「半跳」）、按下 80ms、开关旋钮位移 80ms、复选底槽 120ms + 勾形 `scale(.6→1)` 淡入、页签与分段 200ms、菜单与 Toast 160ms 进场。曲线统一 `--ds-ease-standard`（颜色与位移）与 `--ds-ease-enter`（进场），出场一律瞬时——只写进场关键帧，不写退场、不给卸载加延迟。**一处口径微调**：§三 表里页签/分段写的是「指示条/底槽 translateX」，实测两种控件都没有独立指示条元素（页签选中是底边 2px 主色 + 字重，分段选中是按主色自算的一层面 + 一圈内描边），做滑条要往 DOM 塞绝对定位 pill、属结构与视觉变更，故本批改为颜色/描边/阴影一起过渡并取 200ms，理由记入 PLAN-MOTION §11.1。**按下不再位移**：原 `.btn:active` 的 `translateY(1px)` 按 §三 口径换成一层 `inset 0 0 0 999px` 的文字色 6% 内阴影压暗，七个按钮变体与三皮肤共用一条规则。判据先行：`probe-motion` 新增族级判据层（把八族代表元素临时挂到页面左上角 `opacity:.01`、fixed、不参与布局，读 computed 的「属性↔时长↔曲线」配对；按下族用真实左键 `mousePressed` 读 `:active`，不读源码文本），1.9.0 源码上 **55 / 60 见红**，实现后 115/0；反证把 `.switch::after` 时长改回 `--ds-dur-3`，精确红 6 条（只开关族）后复绿。`test:motion` 0 违规、`@keyframes` 12 条，十二项静态检查全绿。**本版有可见变化**：上述八族的过渡与进场 |
| [1.9.0](Renomio-1.9.0-RELEASE-NOTES.md) | 交互动画第一批（M1 门禁与合规）：**这一版不加任何新动效**，只把已有动效拉回令牌、把拿布局属性做动画的 6 处清零、补全局「减少动态效果」兜底 | 1.8.x 十五版量的都是语义与可达性，动效一直是野生的：时长 8 处手写字面量（`.12s` / `150ms` / `120ms` / `260ms` / `420ms`）、曲线 23 处写 `ease`、`ease-out` 或手搓 `cubic-bezier`、6 处拿布局属性做动画（开关旋钮动 `left`，哈希/批量执行/更新下载三条进度条动 `width`，规则分栏动 `width`+`flex-basis`，Toast 让位动 `right`+`width`），而 `prefers-reduced-motion` 只有 5 块零散覆盖、没有总闸。先把尺子造出来：新增第 12 项静态检查 `npm run test:motion`（时长令牌化 / 禁布局属性动画 / 曲线白名单 / reduced 全局兜底必须存在 / `@keyframes` 必须真有定义，五条判据 + 10 组夹具自证会红会绿），判据先行在 1.8.7 源码上**39 处违规**（曲线 23 / 时长 7 / 布局 8 / 无兜底 1）。再补真渲染探针 `node e2e/probe-motion.mjs`：3 皮肤 × 2 明暗 × 3 档（正常 / `reduce` / `forced-colors`）= 18 现场、55 条判据，全量扫 `document` 元素并单独读 `.switch::after`，**基线 30 通过 / 25 失败**（含「明暗两档确实两套配色」这条此前恒绿的假判据，原因是应用主题来自 URL `?theme=` 而不是 `prefers-color-scheme`）。改：字面量时长全部换 `--ds-dur-*`（420ms 超 320 上限收顶格）、23 处曲线换 `--ds-ease-standard|enter`、开关旋钮改 `transform: translateX()`、三条进度条改 `width:100%` + `transform: scaleX(var(--bar))`（组件改写比例）、规则分栏与 Toast 让位的过渡**直接删**（本就不该有），`app.css` 末尾加 `*, *::before, *::after` 的时长归零 `!important` 块。功能断言与动效解耦：`e2e/run.mjs` 全程固定 `reduce`，唯一要读真实过渡的规则浮层开合两段临时切回 `no-preference` 再切回，694 条「点完立刻读状态」的判据不再跟着动效变脆。反证：给产物 CSS 注入 `body{transition-duration:150ms!important}`，探针立刻 37/18 见红，撤掉复绿。读数：`test:motion` 39 → 0、`test:motion:selftest` 10/10、`probe-motion` 30/25 → 55/0、三皮肤 E2E 各 694/0（reduce 档）、静态检查 11 → 12 项全绿。**本版界面视觉无变化** |
| [1.8.7](Renomio-1.8.7-RELEASE-NOTES.md) | 半套语义那一层：检查器七页签只有「页签」没有「页签面板」、检查更新失败读屏一声不响 | 1.8.0～1.8.6 修的都是「控件有没有名字、摸不摸得到、点了收不收」。这一版量的是**语义有没有配套**，两处都是「只做了一半」而不是「没做」。① 检查器头部七个页签（属性/元数据/时间/归类/EXIF/编码/归因）在 1.8.2 就有 `role="tablist"` 与 `role="tab"`+`aria-selected`，但面板 `.dw-body` 是普通 `div`（无 `tabpanel`）、页签无 `id` 无 `aria-controls`、整组无键盘处理、七个页签全在 Tab 序里——读屏切页听不到面板换了，Tab 要连按七次才穿得过这一排，方向键没反应；而同产品设置页/信息窗（`Drawer.tsx`）是完整实现，所以判据不能只断「有 `role="tab"`」。判据先行（1.8.6 源码）**685 通过 / 9 失败**：七页签逐条 `controls:null`/`tabId:null`/`zeroAt:-1`、键盘四次按键后 `mode` 始终 `attrs`、错误块无 `role`。改：页签补 `id`/`aria-controls`/穿梭 `tabIndex`，新增 `onTabKey`（`→ / ← / Home / End`，切页并 `focus()` 到页签、首尾回绕），面板补 `role="tabpanel"`+`id`+`aria-labelledby`（折叠态面板不渲染，主动撤掉 `aria-controls` 不留悬空引用）。② 设置页「检查更新」失败只有红字，`.update-error` 是普通 `div`：读屏点了按钮等半天一声不响（1.7.6～1.7.9 的播报只覆盖执行流程）。改：错误文本 span 挂 `role="alert"`（挂纯文本节点，避免把「重试」念进报错句）。E2E 新增 9 条判据（七页签关联 7 + 页签键盘 1 + 失败播报 1）。**本版界面视觉无变化**。三皮肤 E2E 各 694/0 |
 列表头那一层：四个浮层点外面不收起、重复告示条与列表头错位 12～14px、读数脚本抢前台 | 1.8.0～1.8.5 量的都是控件本身，这一版换到列表头这块地方，三条都是「用户天天摸」的问题：① 状态筛选 / 列显示 / 「⋯」更多 / 清空确认四个浮层此前只认「再点一次触发器」，没有 document 级兜底，点列表、搜个词、切走窗口都悬着不走。判据先行用新写的无头探针 `app/e2e/probe-dismiss.mjs`（三皮肤 × 1440×900 / 1100×640 六场景）对四个浮层「打开 → 在表格中心发真实 `mousePressed/Released` → 必须收起」，24 项全红。改：新建 `app/src/hooks/usePopoverDismiss.ts`（捕获阶段 `pointerdown` + `rootRef.contains` 守卫、Esc 收起并把焦点 `focus({preventScroll:true})` 还给触发器、`window blur`/`resize` 也收起），`MainPane.tsx` 给四处各配 root/trigger 两个 ref + 关闭器 + 一次调用。② 告示条左缘与列表标题左缘差 12～14px（hig 9 vs 23、fluent 0 vs 12、material 16 vs 30）、与表格间距 0 而上方是 8——根因是同一段水平内距在皮肤 `.list-head`（14/12/14）与 `app.css` 的 `.dup-panel`（左右 0）各写一套。改：三皮肤各加皮肤级 `--list-gutter`，`.list-head` / `.page-head` 与 `.dup-panel` 同源，上下仍留 8。修后六场景左内距 14/14（hig、material）、12/12（fluent），`alignGap ≤2`、`gapH = gapT = 8`。③ 读数脚本 `uia-readout.ps1` 新增 `[switch]$AllowForeground` 且默认关：关闸时不进 `SetForegroundWindow` / `mouse_event` / `keybd_event`，行内改名现场整段跳过并计入分母，JSON 增 `foregroundAllowed`/`foregroundSkipped`——**本版因此没有真机 UIA 读数**，验收由无头探针 + 三皮肤 E2E 承担。E2E 补 9 条判据（四浮层 × 外点 / Esc 八条 + 告示条折叠态几何一条）。**本版有可见变化**：告示条与列表头对齐、上下留 8。三皮肤 E2E 各 685/0 |
| [1.8.5](Renomio-1.8.5-RELEASE-NOTES.md) | 可达性那一层：检查器整块在界面上打不开、行复选框没有名字、右键「用 Renomio 打开」被无视 | 1.8.0～1.8.4 量的都是「控件有没有名字」，但**有些控件根本摸不到**。取证三条：① 三套皮肤都写了 `.list-actions [data-testid=inspector-toggle] { display:none }`，而 store 里 `inspector.open` 默认 `false`，两边一叠——检查器七个页签与「编辑元数据」在界面上等于不存在（`material` 那处注释还写着「列表头保留显式开关」，与实现相反）；② 列表行复选框无名，读屏只念「复选框，已选中」；③ 右键菜单注册的是 `"renomio.exe" "%1"`，而程序只认 `--data-dir`，`%1` 一直被丢掉，右键「用 Renomio 打开」什么也不发生。改：三皮肤放开开关（关闭仍由同一颗开关与收起箭头承担）、行复选框补 `aria-label`「勾选 文件名」（五语种 `list.selectRow`）、`lib.rs` 新增 `StartupOpen` + `parse_startup_open`（认 `--open X` / `--open=X` / 首个存在的位置参数，先吃掉 `--data-dir` 的值，提权重启不重复读入）。读数脚本改成「有文件现场」口径（启动参数打开 jpg 夹具，现场覆盖列表 / 勾选 / 行内改名 / 检查器元数据页 / 方案库 / 五类规则编辑区 / 设置六页签），缺失场景即退出码 2 判红——判据先行时 11 个现场缺 `meta-editor` 与 `rename-inline`。E2E 顺带修掉一条假红：逐帧采样器只在值变化时记帧，弹窗卸载后那一帧要等下一次 rAF，早读一步会拿到「最后一帧还是 busy=true」，改为等 400ms 再读。真机读数 12 现场、172 开关 + 96 字段、无名 0 同名 0。**本版有可见变化**：列表头多出「检查器 N」开关。三皮肤 E2E 各 676/0 |
| [1.8.4](Renomio-1.8.4-RELEASE-NOTES.md) | 对话框那一层：文本框的名字一直靠 placeholder 顶着，框里有值就哑了 | 1.8.0～1.8.3 量的都是开关、几选一与下拉，可对话框里的文本框从没进过尺子。这类控件的名字全靠 `placeholder`：读屏念的是「编辑框，旧照片 002.jpg」——一个示例值，不是字段名，框里一有值 placeholder 被顶掉就彻底哑了。取证：全站 47 个 `<input>`，设置页由 `Drawer` 的 `injectRowIds()` 命名、规则编辑器由 A-83 的 `injectFieldIds()` 命名、文本页与时间面板多半被 `<label>` 包着，真正的缺口是属性编辑弹窗 16 个逐字段文本框与主界面 F2 行内改名框。判据先行见红 **672/2**（`meta-field-*-input` 16 个 `name=""`、`rename-input-3` `name=""`；同轮命令页、方案库、路径栏、工具栏搜索框见绿）。改：`MetaEditDialog` 逐字段标签订 `id` + 文本控件 `aria-labelledby`（部分文件支持时 `aria-describedby` 指「支持 N/M」徽标），`MainPane` 改名框 `aria-label` 带当前文件名（新增 `list.renameAria` 五语种）。E2E 新增 `formNameAudit()` 整页扫描 + 6 条判据，覆盖主界面 / 命令页 / 方案库 / 属性编辑 / 时间面板 / 编码检查器，**placeholder 一律算弱名**。真机读数 118 开关 + 82 字段、无名 0 同名 0（对话框字段不在读数内）。无视觉变化。三皮肤 E2E 各 676/0 |
| [1.8.3](Renomio-1.8.3-RELEASE-NOTES.md) | 下拉框那一层：字段标签和控件没关系，读屏只念「组合框，NFC」 | 1.8.0～1.8.2 量的都是开关和几选一，规则编辑器里的下拉框从没进过尺子。全站 13 个 `<select>`，设置窗 5 个由 `Drawer` 自动命名、文本页 2 个被 `<label>` 包着，剩下 5 个在 `Field` 里——`Field` 渲染的是裸 `<label>`，既不 `htmlFor` 也不包裹控件，而下拉没有 placeholder 可退；编号规则 8 个控件里 6 个完全没有名字。判据先行见红 **666/4**（三个下拉名字为空、编号 6 个无名 2 个只靠 placeholder；同轮文本页那条见绿）。改：`Field` 标签订 `id`，新增 `FieldIdContext` 与递归 `injectFieldIds()`（原生 select/input/textarea 补 `aria-labelledby`、已带 aria-label 的不覆盖），`TextInput`/`NumberInput` 从 context 认领。判据 +5，共用 `fieldNameScan()`，**placeholder 只算弱名不算合格**。真机读数 118 开关 + 82 字段、无名 0 同名 0，五个下拉念出「计数分组 / 序号写入变量 / 字段 / 转换方式 / 内码方式」。读数脚本补四类编辑区现场（编号 / 元数据 / 编码 / 内码）：编辑区同时只开一张、卡倒序排列，另加「已有 renomio 进程就报错退出」的守卫。无视觉变化。三皮肤 E2E 各 670/0 |
| [1.8.2](Renomio-1.8.2-RELEASE-NOTES.md) | 几选一那一层：分段控件听不出是单选组、键盘进不去、主题只能用鼠标切 | 1.8.0 / 1.8.1 量的都是开关，这一版量「几选一」。界面上十二组分段控件全是一排 `<span onClick>`，选中态只写在 `.on` 类上：读屏听到几个孤立词、听不出组与当前项；键盘按 Tab 进不到组里，主题切不了。判据先行见红 **659/3**（界面风格 3 项 `tabbable=0`、主题组 `role=null`、配色方案容器是 radiogroup 而子项是按钮、`ext-mode` 无角色、主题项聚焦失败）。改：新增 `RadioGroup.ts`（容器 `radiogroup` + 名字，子项 `radio` + `aria-checked` + 穿梭 tabIndex，组内方向键/Home/End 即时选中），一处组件覆盖十二组；调色板从 `button aria-pressed` 改成单选。真机读数 39 开关 + 48 字段、无名 0 同名 0（字段多出的 13 个就是新暴露的单选按钮，开关少了 6 个是调色板不再按开关读）。无视觉变化，Tab 序按设计变为整组一位。判据 +6，三皮肤 E2E 各 665/0 |
| [1.8.1](Renomio-1.8.1-RELEASE-NOTES.md) | 名字有了，能不能区分：六条空规则的开关念成同一个名字 | 1.8.0 换来真机读数，这一版往下量一层。读数脚本原来只采「有 2 条规则」一个现场，判据只查名字是否为空；补成三现场（空态 / 加 5 条规则的长列表 / 展开最后一条规则的编辑区）+ 字段（输入框、下拉、单选、滑块、数字微调）后立刻见红：**空态 6 个、长列表 11 个规则开关，名字全是 `“” → “”`**——卡头早就是「类型 · 摘要 · 第几项」，卡内启用开关却只念摘要，两条空规则时读屏分不清是哪一条。改：卡头 label 抽成一份共用，开关名字变成 `替换 · “” → “” · 第 3 项 / 共 5 项`。判据从「有没有名字」扩到「同屏同名即红」，读数默认在临时目录里跑并同时隔离 `WEBVIEW2_USER_DATA_FOLDER`（只改 `--data-dir` 改不到 WebView2 的 localStorage）。实现后 **45 开关 + 35 字段、无名 0、同名 0**。判据 +1，三皮肤 E2E 各 659/0 |
| [1.8.0](Renomio-1.8.0-RELEASE-NOTES.md) | 换一把尺子：不问 DOM，直接问 UIA 读屏会念什么 | 1.7.x 十五版的判据读的都是 HTML 属性。这一版改用 Windows UIA 读真机：设置页六页签 11 个开关全部有名（1.7.8 的修复在真机层生效，首次拿到证据），但主界面 11 个开关里有 **5 个 `name=''`**——PathBar 的遍历/目录/隐藏、规则编辑器的两个开关；规则卡启用开关念的是「启用此规则」这个动作而不是「哪条规则」。改：三处补 `aria-label`（与可见文字同词条）、规则卡改念规则摘要。实现后 **22 个开关、无名 0**。新增 `app/scripts/uia-readout.ps1` + `npm run test:uia`（无名非 0 退出码 2），E2E 补 A-80。边界：WebView2 不支持 `LiveSetting`，播报类仍只能真读屏。判据 +1，三皮肤 E2E 各 658/0 |
| [1.7.9](Renomio-1.7.9-RELEASE-NOTES.md) | 加入结果那一层语义：多目录播报被顶掉、整句不朗读 | 1.7.8 补的是「读到控件时它叫什么」，这一版回到「做完一件事，读屏听见了什么」。`addPaths` 把「已存在 N 项」「已添加 M 个对象」分两次弹，提示条只有一个槽位，后写覆盖先写，紧接着自动跑的重复扫描又播一条把加入结果整条顶掉（判据先行实测连加第二批只剩 `已添加 1 个对象`、`aria-atomic:null`）。改：新增 / 已存在 / 扫描截断 / 读取告警按「；」合成一句、严重级取最高；`scanDuplicates` 改走新增的 `appendToast` 接在现有提示条后面；`role="status"` 容器补 `aria-atomic="true"`。测试侧给 mock 加 `dirPicks`/`dirMap` 两个默认不启用的开关，「一次选多个目录」首次可验。判据 +3，三皮肤 E2E 各 657/0 |
| [1.7.8](Renomio-1.7.8-RELEASE-NOTES.md) | 设置页那一层语义：开关念不出名字、下拉的说明读不到 | 1.7.6 / 1.7.7 补的是「事情发生那一刻读屏听见什么」，这一版补更靠前的一步。设置页六页签所有行都由 `Row` 渲染，标题与说明是纯 `div`、与控件零关联，开关是空 `span role="switch"`，五个下拉同样无声（判据先行实测 `unnamedSwitch` 5 项 / `unnamedSelect` 5 项 / `noHintWired` 8 项）。改：`Row` 用 `useId()` 生成 `-label`/`-hint` 两个 id，`injectRowIds()` 递归给原生 `select`/`input`/`textarea` 与 `switch`/`slider`/`spinbutton`/`combobox` 角色挂 `aria-labelledby`/`aria-describedby`；自绘开关不是原生元素，改走 `RowA11yContext` 认领同一对 id；分段控件与盘面卡片（自带可见文本）及已带 `aria-label` 的元素一律跳过。判据 +3，三皮肤 E2E 各 654/0 |
| [1.7.7](Renomio-1.7.7-RELEASE-NOTES.md) | 批量执行那一层：进行中没人播报、执行中不说自己忙、结果表没有表格语义 | 1.7.6 只覆盖单目录预览的执行态，「用方案跑多目录」在 E2E 里一直跑到预演就收工。批量进度区写了 `role="status"` 却是条件渲染（插入那一帧不播报）且缺 `aria-atomic`（实测采样 3 帧 `live:null`）；`plan-run-dialog` 无 `aria-busy`（`busySeen:false`）；结果表是纯 `div` 网格（`tableRole:null` / `headRoles:[null×5]`）。改：常驻视觉隐藏播报区（`role=status` + `aria-live=polite` + `aria-atomic=true`，口径「阶段 · 第几/共几」、目录路径不进）、视觉进度区不再兼任 live region、弹窗执行中 `aria-busy="true"` 结束即撤、结果表补 `role=table` + `aria-rowcount`（含表头）/`aria-colcount` + 5 个 `columnheader` + `row` + `cell`（汇总条与阻塞提示不参与表格结构）。判据 +3，三皮肤 E2E 各 651/0 |
| [1.7.6](Renomio-1.7.6-RELEASE-NOTES.md) | 执行那几秒钟的语义：进度条没数值、变化不播报、弹窗不说自己在忙 | 预览里点执行之后，进度条只是普通 `div`（`barRole:null`），读屏拿不到「第几个 / 一共几个」；阶段、计数、当前文件名三块纯文本没有 live region（`liveRole:null`）；执行中的 `preview-dialog` 没有 `aria-busy`（`busy:null`）。改：进度条 `role="progressbar"` + min/max/now + `aria-valuetext`（阶段 · x/y）+ 名字、新增**常驻**视觉隐藏播报区（`role=status` + `aria-live=polite` + `aria-atomic=true`，节点常驻只在执行时换文本，口径只放阶段与计数、不念文件名）、弹窗执行中 `aria-busy="true"` 结束即撤。判据 +3 另加 1 条反证，三皮肤 E2E 各 648/0 |
| [1.7.5](Renomio-1.7.5-RELEASE-NOTES.md) | 字段出错那一层语义：红字不播报、不标 invalid、不挂原因 | 规则编辑器里规则不成立时那段 `.rule-error` 只是普通 `div`，无 `role` 无 `aria-live`，读屏一声不响；出错字段 `aria-invalid` 全为 `null`，错误消失也不留口径；`aria-describedby` 计数 0，读屏停在字段上听不到原因。改：错误节点 `role="alert"` + 稳定 id、新增 `RuleErrorContext`/`useRuleErrorAria()` 给文本·数字·多行输入标 `aria-invalid` 并回指错误 id、合法时属性全撤（反证钉住）。判据 +3 另加 1 条反证，三皮肤 E2E 各 644/0 |
| [1.7.4](Renomio-1.7.4-RELEASE-NOTES.md) | 右键菜单那一层语义：勾选只在图标里、子菜单没声明、menu 套了两层 | 1.6.8 只量了子菜单摆在哪儿。排序方式（名称/修改时间/大小/手动）与行高密度（舒适/紧凑）是互斥单选，勾只画在对勾图标上、角色仍是 `menuitem`；「排序方式」「行高密度」展开子菜单却没有 `aria-haspopup`/`aria-expanded`；`role="menu"` 同时写在外层 `.ctx-menu` 与每层 `.ctx-list`，真正那层 `.ctx-sub` 反而无角色无名。改：`checked` 项转 `menuitemradio` + `aria-checked`、触发项 `aria-haspopup="menu"` + `aria-expanded` + `id="ctx-trigger-…"`、`.ctx-list` 退回布局容器、`.ctx-sub` 拿 `role="menu"` + `aria-labelledby`。判据 +3，三皮肤 E2E 各 640/0 |
| [1.7.3](Renomio-1.7.3-RELEASE-NOTES.md) | 行之外那一维：表头与单元格没有表格角色、列位置缺失、排序方向不进 aria-sort | 1.7.2 只修了「第几行」。`role=table` 下的列头与单元格是裸 `div`，读屏不进表格模式、按列导航一步就掉出；列可在列菜单开关但表没写 `aria-colcount`、列没写 `aria-colindex`；点列头排序只有画出来的箭头，`aria-sort` 一个没有。改：7 个列头 `columnheader` + 7 个单元格 `cell`、`aria-colcount` 从启用列派生（关一列立刻 7→6）、`aria-colindex` 首列 1 数据列从 2、名称/大小/修改三列 `aria-sort` 走 none→ascending→descending→none（不可排序列留空不假报）。判据 +3，三皮肤 E2E 各 637/0 |
| [1.7.2](Renomio-1.7.2-RELEASE-NOTES.md) | 换序之后的下一句话：读屏不知道第几项、快捷键页签不列列表内快捷键、手柄提示没提 Alt | 卡片是 `role=button`、行在 `role=table` 下是 `role=row`，`aria-posinset/setsize` 对这两类角色都不生效，位置改为拼进卡片 `aria-label`（类型 · 摘要 · 第 N 项 / 共 M 项）与表格 `aria-rowcount/aria-rowindex`（表头 1、数据行从 2 起，虚拟滚动裁掉的行仍是真实行号）；快捷键页签补只读「列表与规则卡内」分区（Space / F2 / Delete / Alt+↑ / Alt+↓ / Enter，可改键的 6 条不变）；`list.dragHint` 补 Alt+↑/↓（五语言）。判据 +4，三皮肤 E2E 各 634/0 |
| [1.7.1](Renomio-1.7.1-RELEASE-NOTES.md) | 键盘换序族：文件行的 Alt+↑/↓ 被当成普通移动吃掉、换序静默、到边界装死、键位没人说 | 规则卡从 1.3 起就有 `Alt+↑/↓`，但只覆盖规则卡：文件行走 `useListKeys` 的 `ArrowDown/Up` 分支不看 `altKey`，顺序不动却把焦点行挪走；`moveRule` 换序后无播报、到首尾 `return {}` 静默，与「按键没生效」无法区分。改 `useListKeys` 增 `onMoveEntry`（`altKey` 且无 Shift/Ctrl 才走）、MainPane 按 DOM 焦点行兜底并 rAF 回收焦点、`moveRule` 复用 `toast.orderMoved` + 新增 `toast.orderEdgeFirst/Last`（五语言）、卡片与行补 `aria-keyshortcuts`、手柄提示写明 Alt。判据 +6，三皮肤 E2E 各 630/0 |
| [1.7.0](Renomio-1.7.0-RELEASE-NOTES.md) | 规则卡拖拽的三个坑：手在卡上抖一下落点消失、拖回原位仍亮落点、卡间缝隙里没有落点 | 规则卡走原生 HTML5 拖放，与文件行的 pointer 实现是两条路：`dragleave` 不看 `relatedTarget`，指针移到卡内子元素就把落点清掉，改为卡内不清；`dragover` 自身也置落点但松手 `from === index` 直接返回，落点标记收口 `markOver()` 且等于被拖卡时不画；卡间 6px 缝里 target 是 `.rule-list`，落点整块消失，列表按 `clientY` 取第一张中线不低于指针的卡、缝隙里松手也按该落点落位。判据 +3，三皮肤 E2E 各 624/0 |
| [1.6.10](Renomio-1.6.10-RELEASE-NOTES.md) | 拖放族的三个坑：源列看不出谁在动、拖到列表外仍乱序、拖回原位被甩到末尾 | 列头拖拽只有落点列高亮，源列改 `data-dragging` + `opacity:.55`；行拖到右栏规则区时插入线仍在表格里、松手真按表内槽位改顺序，改 `insideBox()` 越界即收掉提示、松手等同取消；落点等于被拖行自身时 `beforeId` 指向它，`moveEntriesTo` 在剔除后的 `rest` 里找不到 → 追加到末尾，改 `moving.has(beforeId)` 直接返回空操作。判据 +3，三皮肤 E2E 各 621/0 |
| [1.6.9](Renomio-1.6.9-RELEASE-NOTES.md) | 拖动过程看得见：拖列宽光标不再中途变箭头，拖规则卡能看出会落在第几条 | 拖列宽此前一离开 7px 手柄光标就落回普通箭头、拖动期不禁选文本、被调列无标记，改 `body.col-resize-active` 接管全窗光标与禁选 + 列头 `resizing` 整块换底；规则卡拖拽换序的 `dragOver` 存在 `useRef` 里不触发渲染且 CSS 无对应规则，导致零落点反馈，改两个 state + `data-dragging`/`data-drag-over`。无新增功能 |
| [1.6.8](Renomio-1.6.8-RELEASE-NOTES.md) | 右键菜单与规则菜单的边界收口 | 子菜单此前恒贴父菜单顶端，第 4 项「排序方式」展开的首项实际对齐第 1 项，改按触发项定位并纵向收敛；翻转后箭头仍是 ›，改随翻转取 ‹；规则类型菜单在 1100×640 下底边 670 > 视口 640，定位判据用 min(height,320) 兜底 + 死值 max-height，改量自然高再比上下空间、按可用空间收敛并内部滚动。无新增功能 |
| [1.6.7](Renomio-1.6.7-RELEASE-NOTES.md) | 极端内容 × 极端窗口收口：底栏不再折行硬切，最小窗设置窗不再被提示条压住 | 西语等长语种下底栏计数折两行掉出底栏、「下一步」溢出 82px 且省略号不生效（文本是匿名 flex item）两处结构问题一并修；1100×640 下设置窗与提示条相交 9360 px²，改矮窗（vh<720）高度收敛。含一次口径变更：矮窗设置窗高度不再是 600。无新增功能 |
| [1.6.6](Renomio-1.6.6-RELEASE-NOTES.md) | Windows 高对比度收口：状态不再只靠底色说话 | 强制色下开关开/关同色、选中行无标记、设置分类无当前项、段控与单选组无选中项、配色卡无差别、表头与首行连成一片，六条一并修；新增 `forced-colors.css` 用系统色关键字补通道，开关改 2px 高亮描边 + 滑块位置双通道。无新增功能 |
| [1.6.5](Renomio-1.6.5-RELEASE-NOTES.md) | 键盘与读屏专项收口：弹层困住焦点、读屏不再读层外、焦点环回到设计色 | 弹层内 Tab 在层内循环、Esc 覆盖快照/方案库/元数据/批量元数据/跑多目录/失败报告六层、关层后焦点回入口按钮；弹层打开时层外内容设 inert（标题栏除外，保留主窗口拖动）；补 `--ds-color-focus-ring` 映射与三皮肤 `--focus`，加全局 `:focus-visible` 兜底。无新增功能 |
| [1.6.4](Renomio-1.6.4-RELEASE-NOTES.md) | 自查后一轮修复：弹层能撤回、提示不挡窗、状态看得全 | 跑多目录目录行可逐个移除、空态收回执行；设置打开时提示条落窗外底部窄条；预览状态原因两行 + 悬停全文；禁用主按钮降权；命令页名称与条数竖排；历史窗策略显示中文、撤销态不重复；批量编辑副标题说清选中数与写入方式。无新增功能 |
| [1.6.3](Renomio-1.6.3-RELEASE-NOTES.md) | 方案能带参数复用，一套方案一次跑多个文件夹 | 方案保存/套用 USER0–USER9 取值（只列规则真正用到的槽、只写非空槽）；方案卡片新增「跑多目录」：预演逐目录汇总 → 按批次执行，不动主文件列表；顺带修 CLI 仅改大小写误报冲突、Linux 产物 glibc 基线钉到 2.35、西语/日语译名收口 |
| [1.6.2](Renomio-1.6.2-RELEASE-NOTES.md) | 对照表能直接吃 CSV，改名能在命令行无头跑 | 对照表新增 CSV/TSV 两列导入（分隔符自动判定、表头跳过、转义往返、无可用行不动表）；`renomio` 新增 `apply` / `undo` / `--dry-run`，吃与界面同形的计划 JSON、共用同一份批次日志，退出码 0/1/2/3。不动既有界面结构 |
| [1.6.1](Renomio-1.6.1-RELEASE-NOTES.md) | 自查剩余 12 条收口：底栏不再复读、页签看得见选中、提示条不再压弹窗 | 底栏一句话只说一件事、规则卡不再被 312px 切掉、语义色与间距收口、五语清内部黑话；并补上 1.6.0 起漏推的更新通道 |
| [1.6.0](Renomio-1.6.0-RELEASE-NOTES.md) | 自查四修：入口补进「⋯」、规则链默认就在右边 | 导出入口、规则链常驻、命令条按下态、判据假绿四条收口 |

## 1.5.x

| 版本 | 主题 | 说明 |
| --- | --- | --- |
| [1.5.10](Renomio-1.5.10-RELEASE-NOTES.md) | 左侧 200px 图标栏整体删除（含窄窗三态），快照 / 方案库 / 操作历史并入命令条；规则链按钮移到右半区搜索框前；方案导入导出收进方案库弹窗底部 | 含产物表 |
| [1.5.9](Renomio-1.5.9-RELEASE-NOTES.md) | 布局功能整体取消（五种预设 / 拖动分隔条 / 紧凑面板 / 设置布局分区全删），规则链常驻右侧、宽度不可调；首尾空白不再隐形（等宽描边块 + 输入框提示，不插字符） | 含产物表 |
| [1.5.8](Renomio-1.5.8-RELEASE-NOTES.md) | 删除/裁剪新增「字符串」整串精确匹配（填 `09` 只删连写的 `09`，不再逐字符削）；规则链浮层的子菜单不再被误判失焦收走；文件列表与规则链之间去掉分隔线、间隔各取一半；规则报错只说一遍 | 含产物表 |
| [1.5.7](Renomio-1.5.7-RELEASE-NOTES.md) | 预览不再骗人：规则输入的前导空格照样占位、删除/移动「从尾部数」的区块朝词首延伸（改个数预览立刻变）；规则链侧栏宽度定死；八处贴边竖色条清除 | 含产物表 |
| [1.5.6](Renomio-1.5.6-RELEASE-NOTES.md) | 可用性三批改造：更名两次点击、报错可点定位、筛选命中数、默认列序、规则摘要、三步上手、下一步指引、底栏聚簇、路径悬停；筛选剪枝改为回车/显式移除 | 含产物表 |
| [1.5.5](Renomio-1.5.5-RELEASE-NOTES.md) | 文本文件正文批量查找替换（预演先行、保持原编码、`.bak` 可逐条还原） | 含产物表 |
| [1.5.4](Renomio-1.5.4-RELEASE-NOTES.md) | 快照导出 / 导入、归类模板编号变量、设计令牌按官方 kit 归位 | 含产物表 |
| [1.5.3](Renomio-1.5.3-RELEASE-NOTES.md) | 检查器逐规则归因、批量元数据写回、三皮肤徽标按 kit 收口 | 含产物表 |
| [1.5.2](Renomio-1.5.2-RELEASE-NOTES.md) | 规则链侧栏改固定两档，宽档在默认窗口可用 | 含产物表 |

1.5.0 / 1.5.1 当时未留归档说明（说明只发在 Release body，仓库内无副本）。

## 1.4.x

| 版本 | 主题 |
| --- | --- |
| [1.4.7](Renomio-1.4.7-RELEASE-NOTES.md) | 按 v3 自查把可见缺陷与交互不一致一次修完 |
| [1.4.6](Renomio-1.4.6-RELEASE-NOTES.md) | 规则链浮窗收起不再瞬隐，开合变成一对动画 |
| [1.4.5](Renomio-1.4.5-RELEASE-NOTES.md) | 规则链浮窗与文件列表卡片对齐，窄窗不再给「固定展开」 |
| [1.4.4](Renomio-1.4.4-RELEASE-NOTES.md) | 规则链拉宽后改排两列 |
| [1.4.3](Renomio-1.4.3-RELEASE-NOTES.md) | 设置弹窗不再被浮层压住；启动不再带回上次输入 |
| [1.4.2](Renomio-1.4.2-RELEASE-NOTES.md) | 焦点竖线贴合面板、渐隐两端更软；macOS 更新通道修复 |
| [1.4.1](Renomio-1.4.1-RELEASE-NOTES.md) | 右边距回归、提示与三皮肤一致性修复 |
| [1.4.0](Renomio-1.4.0-RELEASE-NOTES.md) | 规则链右缘指示与触发区收口 |

## 1.3.x

| 版本 | 说明 |
| --- | --- |
| [1.3.10](Renomio-1.3.10-RELEASE-NOTES.md) | 规则链仅「固定 / 自动折叠」两态 |
| [1.3.9](Renomio-1.3.9-RELEASE-NOTES.md) | 见正文 |
| [1.3.8](Renomio-1.3.8-RELEASE-NOTES.md) | 见正文 |
| [1.3.7](Renomio-1.3.7-RELEASE-NOTES.md) | 见正文 |
| [1.3.6](Renomio-1.3.6-RELEASE-NOTES.md) | 见正文 |
| [1.3.5](Renomio-1.3.5-RELEASE-NOTES.md) | 见正文 |
| [1.3.4](Renomio-1.3.4-RELEASE-NOTES.md) | 见正文 |
| [1.3.3](Renomio-1.3.3-RELEASE-NOTES.md) | 见正文 |
| [1.3.2](Renomio-1.3.2-RELEASE-NOTES.md) | 见正文 |
| [1.3.1](Renomio-1.3.1-RELEASE-NOTES.md) | 见正文 |
| [1.3.0](Renomio-1.3.0-RELEASE-NOTES.md) | 1.3.0 正式版 |
| [1.3.0-RC14](Renomio-1.3.0-RC14-RELEASE-NOTES.md) | 候选版 |
| [1.3.0-RC13](Renomio-1.3.0-RC13-RELEASE-NOTES.md) | 候选版 |
| [1.3.0-RC12](Renomio-1.3.0-RC12-RELEASE-NOTES.md) | 候选版 |

## 归档

- [真机升级实测（1.0.0 → 1.1.0-alpha1）](归档-升级实测.md)：早期匿名下载、静默安装与覆盖升级的现场记录，含仍未验证的项。

## 维护约定

- 新增版本：在对应系列表格最上方加一行，`release/<版本>/notes.md` 作为 Release body，`Renomio-<版本>-RELEASE-NOTES.md` 归档到本目录（含产物表）。
- README 只保留当前版本的产物表与三条要点，历史数值全部回到本目录，避免 README 逐版变长。
- 旧版本不再改正文；如需更正，在该版标题后加「（YYYY-MM-DD 修订）」并说明原因。
