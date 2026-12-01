# 边缘折叠面板（Edge Peek Panel）规范

适用：常驻在窗口一侧的功能面板——收起时只在边缘留一条提示线，指针或键盘进入后浮出成浮层，可固定成常驻分栏。
本文是**可移植的规范**，参考实现是 Renomio 的规则链面板（`app/src/components/RulesPeek.tsx`、`app/src/styles/app.css` 中 `.rules-*` 段）。

> **本文刻意不出现具体数值。** 所有像素、毫秒、比例都是参数名，取值只维护在各项目自己的 `design/<component>.tokens.json` 里。
> 换项目时从那份 token 取值，不要从别的项目抄数字：同一套机制在不同设计语言下圆角、留白、时序都不一样（本项目三套皮肤本身就互不相同）。
> 字段名可以按项目习惯调整（例如本项目把上/右留白合成一个 `panelInset`），只要 token、CSS、验收三处引用的是同一套名字。

---

## 1. 状态与互斥

| 状态 | 表现 | 进入条件 |
| --- | --- | --- |
| `collapsed` | 只在边缘留一条提示线（不点亮） | 初始；指针/焦点离开且过了 `closeDelay` |
| `armed` | 提示线点亮，面板未出现 | 指针进入热区，或热区获得焦点 |
| `open` | 面板从边缘滑出，占据一侧留白 | `armed` 持续 `openDelay` |
| `pinned` | 面板变成布局分栏，与内容平级，不再浮层 | 面板头部固定按钮；状态持久化 |

```
                 pointerenter / focus            openDelay 到期
   collapsed  ───────────────────────▶  armed  ─────────────────▶  open
       ▲                                  │                          │
       │        pointerleave / blur      │                          │
       └──────────────────────────────────┘        leave + closeDelay
                                                                     │
                                                                     ▼
                                                                 collapsed

   open ──(头部固定按钮)──▶ pinned ──(再次点击)──▶ open/collapsed
```

互斥规则：

- **`pinned` 与浮层不能同时存在。** 挂载条件写成「未分栏才渲染浮层」（参考实现：`{!dockedRules && (!compact || narrow) && <RulesPeek />}`），不要用 CSS 藏。
- 固定后走布局分栏，宽度由布局分隔条统一控制的变量（本项目 `--rules-side` / `--rules-stack`）决定，不再有热区、提示线、光带。
- 快捷键与控制入口通过一个模块级控制对象暴露（参考实现 `rulesPeekControl.toggle/close/isOpen`），浮层没挂载时是空操作——不要在布局层直接操作面板 DOM。

---

## 2. 触发与收起

### 2.1 热区

- 宽度取 `zoneWidth`，**与提示线、展开判定共用同一个宽度**，否则会出现「线亮了却不展开」。
- 高度**绑定主内容矩形，不是整个窗口**：顶部工具行、底部操作条必须排除，否则点工具栏按钮会被热区抢走。
  实现：用 `ResizeObserver` 观察内容区和容器，把实测矩形写进 CSS 变量（本项目 `--rules-zone-top` / `--rules-zone-h` / `--rules-zone-w`）；内容不存在时退回到"列表头以下到主区底部"。
- 热区本身不可见（透明、无边框、无焦点框），只承担指针与键盘焦点。

### 2.2 延迟

- `openDelay`：进场确认时间。贴边就弹会显得急躁，必须留一点。
- `closeDelay`：离场回摆余量。指针从面板移向内容时不要立刻收。
- 两个计时器互斥：进入热区要先清掉收起计时，离开要清掉展开计时。
- 面板本身 `pointerenter` 要清掉所有计时（防止面板内部移动被判离开）。

### 2.3 键盘

- 热区可聚焦（`tabIndex=0`，`<button>`），`aria-expanded` 反映展开态。
- 热区获得焦点 → 点亮并延时展开，同时把焦点移进面板（`requestAnimationFrame` + `preventScroll`），焦点环才有落点。
- `Esc` 在捕获阶段拦截：先收面板，再把焦点送回热区；**回焦这一次必须被忽略**（一次性旗标），否则 `focus` 事件会立刻把面板拉回来。拦截放捕获阶段，避免连带关掉预览、检查器这类上层浮层。
- 只有键盘触发的展开才画焦点环（`kbd-open` 之类的类名），鼠标点开不画。

### 2.4 指针兜底

浮层在快速划动、拖拽时可能收不到 `pointerleave`。展开期间监听全局 `pointermove`，按面板实测矩形判定一次：在内则清计时，在外则进入收起倒计时。仅对 `mouse` / `pen` 生效，且 `buttons !== 0`（正在拖拽）时跳过。

### 2.5 开合动效（进/退必须成对）

收起不是"把元素删掉"，也不是"再放一个反向动画"：展开与收起是**同一段过渡的两个方向**，靠两个位置态之间的 `transition` 插值。

- **收起位**（面板默认态）= `opacity: 0` + `translateX(calc(100% + --peek-right))`，终点正好落在收起态提示线的位置，读作"线长成面板 / 面板缩回成线"。
- **展开位**（`.entered`）= `opacity: 1` + `translateX(0)`。`transition` 写在两个态各自身上，进场用进场曲线、退场用退场曲线。
- **收起先播退场再卸载**：状态翻成收起后元素留在 DOM 里播完（`transitionend` 或 `--peek-exit-*` + 40ms 兜底），播完才卸载。此前是关 state 就被条件渲染删掉，所以只有进场、没有退场。
- **中途反向要可打断**：退场途中指针回到热区，不重挂元素，直接切回展开位，过渡从当前值继续走，不闪不回跳。
- **退场必须短于进场**（进慢退快），否则收起拖沓。
- **收起期间面板不接指针、不进无障碍树**：`pointer-events: none` + `aria-hidden` + `tabIndex=-1`；`data-phase="closing"` 供验收采样。
- **首帧不给过渡**：首挂载先以收起位渲染一帧，下一帧再切展开位（双 `requestAnimationFrame`，另加 120ms 兜底计时，避免窗口不可见时 rAF 被挂起把面板"卡"在透明态）。
- **模态/抽屉打开走跳关**：整层都让位，直接卸载，不播退场。
- **`prefers-reduced-motion: reduce`**：六个时长变量归零 + `transition: none`，元素下一帧直接卸载，不留看不见的空壳。
- **时长只写一处**：三套皮肤各自的 `--peek-enter-ms / --peek-enter-ease / --peek-enter-fade-ms / --peek-exit-ms / --peek-exit-ease / --peek-exit-fade-ms`，数值源 `design/rules-peek.tokens.json` 的 `motion.skins`；JS 卸载时机**从 CSS 变量读**，不在代码里抄数字。

---

## 3. 收起态提示线

- 与展开后面板的**左缘同一条线**，只是短一截——展开读作"线长成面板"，不是两个不同的指示。
- 长度 = `min(cueHeight, cueMaxHeightRatio × 热区高)`，必须封顶，否则窄窗里会顶满整列。
- 竖向两端按比例淡出（`cueMaskStops`），**不做侧向泛光叠加**：短尺寸下两层渐变会糊成橄榄形。
- 只在 `armed` 时点亮到 `cueArmedOpacity`，`open` 时按 `cueFadeOutMs` 淡出；点亮用 `cueFadeMs`。
- 颜色用强调色（`accent`），一屏只允许这一处强调，不要换色。

---

## 4. 展开态几何

| 项 | 参数 | 规则 |
| --- | --- | --- |
| 上留白 | `panelInsetTop` | 与右侧同值时可读作"悬浮卡片" |
| 右留白 | `panelInsetRight` | 决定面板到窗口边的距离，也是光带能用的空间 |
| 下留白 | `panelInsetBottom` | 通常小于上留白，视觉上更"落地" |
| 宽度 | `panelMaxWidth` / `panelWidthMargin` | `width = min(panelMaxWidth, 100% - panelInsetLeft - panelInsetRight - panelWidthMargin)`，必须带 `min()`，否则窄窗压成 0 |
| 圆角 | `panelRadius`（每皮肤） | 焦点光带的竖向范围 = 面板高 − 2 × `panelRadius`，让开圆角 |
| 滑入 | `slideDurationMs` / `slideEasing` | `translateX(100% + panelInsetRight)`，起点正好是提示线位置 |
| 阴影 | 用层级 token（`elevation` 系列） | 不要手写 `box-shadow` 数值 |

内容层与装饰层分离：

- 光带用 `::before` / `::after` 画在面板**外侧**的留白里，**禁止压到面板内容上**。
- `::before`：`lineOffsetX` 正好等于 `lineWidth` 时竖线**贴死面板左缘、中间不留缝**，读作面板自己的边（留缝会让人看成两条不同的东西）；竖向 `lineMaskStops` 淡出。
- `::after`：再往外的 `fadeOffsetX` / `fadeWidth` 侧向渐隐，横向 `fadeStops`（向窗口内侧散开），竖向 `fadeMaskStops`。
- 竖向淡出的起止点要**足够长**（至少四分之一高度）且两端必须到全透明，否则短渐变会读成"一根有硬头的线"；三处（提示线 / 竖线 / 渐隐）用同一套比例口径。
- 两者竖向范围一致（都让开圆角），展开时 `opacity` 到 `expandedOpacity`。
- `prefers-reduced-motion: reduce` 时关掉滑入动画与光带过渡。

---

## 5. 与主内容的关系（最容易漏的一条）

浮层模式下，主内容（列表 / 文档 / 表单）到窗口边的留白**必须保持**，不能被"分栏时才该生效"的规则清掉。

本项目踩过：某皮肤的样式写了「有分栏时主区内侧留白归零，好跟分隔槽对齐」，但该判定条件（`data-view` 属性）在浮层模式下同样成立，结果内容卡片一直铺到窗口边缘、圆角被裁；浮层那点右留白下面露的是卡片本体而不是背景，用户看到的就是"右边距没了"。

移植时按这个来：

- 这类"让位"规则必须限定成**真的有分栏兄弟节点**（`:has(> .splitter)` / `:has(> .rules)`）或由显式 `docked` 数据属性控制，不能只看布局模式属性。
- 每套皮肤的内容留白本来就不同（卡片式 / 通栏平铺式），验收时按**各自皮肤实测值**，不要拿一个数套三套皮肤。
- 验收断言要覆盖两条：浮层模式留白 = 该皮肤设计值；固定模式内容确实让位。

---

## 5.1 与模态的关系（设置弹窗、方案库、预览确认等）

浮层是"常驻的边缘控件"，任何**模态遮罩**出现时必须整层让位，不能压在上面。本项目 1.4.2 及更早踩过：`.rules-peek` 的 `z-index` 是 68、`.modal-mask` 是 60，设置弹窗打开后浮层仍盖住右侧「配色方案」卡片与「语言」段，且没有任何代码去收它。

约定（四层一起做，缺一条就会漏）：

| 层 | 做法 |
| --- | --- |
| 状态 | 由选择器判断「有没有模态」（抽屉 / 预览 / 方案库 / 命令 / 快照 / 快捷键 / 方案弹窗 / 元数据 / 失败报告任一为真），为真即清收起计时器、撤销点亮、收面板 |
| 可见性 | 根节点 `data-suppressed='true'`，样式 `visibility: hidden; pointer-events: none`（不是只收面板——收起态的提示线同样不该露） |
| 可访问性 | 热区 `tabIndex = -1`，根节点 `aria-hidden`，Tab 序列不能落进去 |
| 层级兜底 | `z-index` 必须低于遮罩（本项目 58 < 60），状态判断漏了也不会探头 |

模态关闭后自动恢复可用，但**保持收起态**：浮层本来就该「贴边或聚焦才展开」，不要在弹窗关掉时顺手替用户打开它。

验收要断四条：`data-suppressed`、`visibility`、热区 `tabIndex`、面板节点不存在；再加一条「弹窗区域内的命中测试落在弹窗上」（`elementFromPoint` 是否在弹窗内）。注意断言位置——浮层节点只在浮层模式下挂载，把断言写在「规则链是常驻分栏」的用例里会得到 `present:false`。

---

## 6. 已知坑

1. **展开即收起自抖**：给展开态的热区加 `pointer-events: none`，浏览器立刻判定指针离开 → `closeDelay` 后收起 → 热区恢复 → 再进入，停着不动也会一开一合。修法：不加；热区与面板只在最右一小段重叠，面板 DOM 在后、层级更高，点击不受影响。
2. **热区盖住工具栏/操作条**：热区没绑内容矩形，点顶部按钮被吞。
3. **提示线与展开判定不同宽**：线亮了但不动。
4. **光带画进面板内侧**：面板内容上有色块，读作脏。
5. **侧向渐变 + 竖向渐变叠加**：短提示线上糊成一团。
6. **`Esc` 回焦又触发重开**：缺一次性忽略标记。
7. **圆角处光带露白**：竖向范围没减 `panelRadius`。
8. **窄窗面板被压成 0**：宽度没走 `min()`。
9. **皮肤硬编码**：把某套皮肤的圆角/留白写进通用断言，另外两套必挂。

---

## 7. 参数表（值只从 tokens 读）

| 参数 | 作用 | 单位 | 约束 / 关系 |
| --- | --- | --- | --- |
| `zoneWidth` | 热区宽度，也是提示线与展开判定宽度 | px | 与 `cueRightOffset` 之和不应超过 `panelInsetRight` 能容纳的范围 |
| `openDelayMs` | 进场确认延迟 | ms | 大于一帧，小于 `closeDelayMs` |
| `closeDelayMs` | 离场回摆余量 | ms | 大于 `openDelayMs` |
| `cueWidth` / `cueHeight` | 提示线粗细与长度 | px | — |
| `cueMaxHeightRatio` | 提示线相对热区高的封顶比例 | 0–1 | 小于 1 |
| `cueMaskStops` | 提示线竖向淡出档位 | 比例数组 | 首尾为 0 / 1 |
| `cueArmedOpacity` / `cueFadeMs` / `cueFadeOutMs` | 点亮程度与进出时长 | 0–1 / ms | 点亮时长宜短于淡出 |
| `panelInsetTop` / `panelInsetRight` / `panelInsetBottom` | 面板三边留白 | px | `panelInsetBottom ≤ panelInsetTop` |
| `panelMaxWidth` / `panelWidthMargin` | 面板宽度上限与窄窗安全余量 | px | 宽度走 `min()` 公式 |
| `panelRadius`（每皮肤） | 面板圆角，同时决定光带竖向让位 | px | 光带竖向 = 面板高 − 2 × 本值 |
| `motion.skins.*.enterMs` / `enterEase` / `enterFadeMs` | 进场（收起位 → 展开位）时长、曲线、透明度时长 | ms / 缓动 | `enterFadeMs ≤ enterMs` |
| `motion.skins.*.exitMs` / `exitEase` / `exitFadeMs` | 退场（展开位 → 收起位）时长、曲线、透明度时长 | ms / 缓动 | **`exitMs < enterMs`**，`exitFadeMs ≤ exitMs` |
| `lineWidth` / `lineOffsetX` / `lineMaskStops` | 外侧竖线 | px / 比例数组 | `lineOffsetX` 为正、方向朝外 |
| `fadeWidth` / `fadeOffsetX` / `fadeStops` / `fadeMaskStops` | 外侧侧向渐隐 | px / 比例数组 | `fadeOffsetX = lineOffsetX + fadeWidth` 一类的连续关系，不要各自拍 |
| `mainInset`（每皮肤） | 浮层模式下主内容到窗口的留白 | px | 浮层模式必须 > 0 或有等价设计说明（通栏式皮肤为 0 时要在 token 里写明"设计如此"） |
| `dockedWidth` | 固定成侧栏时的宽度来源 | px | 与布局分隔条共用同一个变量 |

JSON 骨架（复制到新项目，值全部按本项目设计稿填，**不要填别的项目的数**）：

```json
{
  "version": 1,
  "component": "<面板名>",
  "note": "<这套取值的出处：交互稿第几段 / 哪套设计语言>",
  "source": { "prototype": "<交互稿文件名>", "cssRef": "<行段>", "mapRef": "<行段>" },
  "global": {
    "zoneWidth": "<按设计稿>",
    "openDelayMs": "<按设计稿>",
    "closeDelayMs": "<按设计稿>",
    "panelInsetTop": "<按设计稿>",
    "panelInsetRight": "<按设计稿>",
    "panelInsetBottom": "<按设计稿>",
    "panelMaxWidth": "<按设计稿>",
    "panelWidthMargin": "<按设计稿>",
    "cueWidth": "...", "cueHeight": "...", "cueMaxHeightRatio": "...",
    "cueMaskStops": [], "cueArmedOpacity": "...", "cueFadeMs": "...", "cueFadeOutMs": "...",
    "lineWidth": "...", "lineOffsetX": "...", "lineMaskStops": [],
    "fadeWidth": "...", "fadeOffsetX": "...", "fadeStops": [], "fadeMaskStops": [],
    "expandedOpacity": "..."
  },
  "zone": {
    "bound": "<content-selector>",
    "fallback": "<内容不存在时的退化规则>",
    "vars": ["--zone-top", "--zone-h", "--zone-w"],
    "excludes": ["<顶部工具行>", "<底部操作条>"]
  },
  "skins": {
    "<skin-a>": { "panelRadius": "...", "mainInset": "..." },
    "<skin-b>": { "panelRadius": "...", "mainInset": "..." }
  },
  "motion": {
    "skins": {
      "<skin-a>": { "enterMs": 0, "enterEase": "<cubic-bezier(...)>", "enterFadeMs": 0,
                    "exitMs": 0, "exitEase": "<cubic-bezier(...)>", "exitFadeMs": 0 }
    }
  }
}
```

---

## 8. 实现映射

| 位置 | 职责 |
| --- | --- |
| `components/RulesPeek.tsx`（参考实现） | 状态机（`collapsed/armed/open/closing/kbd-open`）、两个延迟计时器 + 一个退场计时器、热区矩形测量与 CSS 变量写入、`Esc` 捕获、`pointermove` 兜底、焦点回送与一次性忽略、对外 `rulesPeekControl`；退场时长从 `--peek-exit-*` 读，不写数字 |
| `styles/app.css` 的 `.rules-peek` / `.rules-edge` / `.rules-cue` / `.rules-peek-panel` / `::before` / `::after` | 结构、几何、提示线、光带、收起位/展开位两态过渡（`.entered` / `.is-closing`）、`prefers-reduced-motion` |
| `styles/<skin>-refresh.css` | 各皮肤覆盖：`panelRadius`、内容留白、面板底色与描边、`--peek-enter-*` / `--peek-exit-*` 六个动效变量 |
| `App.tsx` | 挂载条件（未固定才渲染浮层）、`--rules-side` 等布局变量 |
| `design/<component>.tokens.json` | 唯一数值源；皮肤差异写在 `skins` 段 |
| `e2e/run.mjs`（验收） | 按参数名断言，三套皮肤各跑一遍 |

移植时保持这个分层：**组件只管行为，CSS 只管几何，数值只在 token**。不要在组件里写死像素，也不要在 CSS 里写死毫秒。

---

## 9. 验收清单

每条都按参数名表述，期望值从该皮肤的 token 取，禁止写字面量：

- [ ] 热区高度 = 主内容实测高度，顶部工具行/底部操作条不在热区内
- [ ] 收起态提示线：宽 `cueWidth`，高 = `min(cueHeight, cueMaxHeightRatio × 热区高)`，竖向两端按 `cueMaskStops` 淡出
- [ ] `armed` 点亮到 `cueArmedOpacity`；`open` 后按 `cueFadeOutMs` 淡出
- [ ] 展开态四边留白 = `panelInsetTop/Right/Bottom`，宽度 = `min(panelMaxWidth, 100% − 左右留白 − panelWidthMargin)`
- [ ] `::before`：宽 `lineWidth`、`left = −lineOffsetX`、实色强调、竖向 `lineMaskStops`
- [ ] `::after`：宽 `fadeWidth`、`left = −fadeOffsetX`、横向 `fadeStops`、竖向 `fadeMaskStops`
- [ ] 光带竖向范围 = 面板高 − 2 × `panelRadius`；`::after.left` 必须为负（不进入面板内侧）
- [ ] 指针停在热区不动 `> closeDelay + 余量`，面板保持展开（不自抖）
- [ ] `Esc` 收起后焦点回到热区，且不自动重开
- [ ] 开合成对：进场 `enterMs` / 退场 `exitMs` 与令牌一致，且 `exitMs < enterMs`
- [ ] 收起不是瞬隐：逐帧采样能采到中间帧（`data-phase="closing"`、透明度 1→0、`translateX` 0→出右缘），播完才卸载
- [ ] 收起期间面板 `pointer-events: none` 且 `aria-hidden`
- [ ] 退场途中指针回到热区：元素不重挂，过渡反向继续（可用 `data-phase` 采样确认没有重建）
- [ ] 浮层模式主内容留白 = 该皮肤 `mainInset`
- [ ] 固定后：主内容让位、面板宽度 = `dockedWidth`、无热区无提示线
- [ ] 三套（或多套）皮肤各跑一遍，全部取各自 token 值

做法（本项目已落地，可直接照搬）：验收脚本启动时读 `design/<component>.tokens.json`，全局参数取 `global`，皮肤值取 `skins[当前皮肤]` 并与全局合并，断言的期望值、方差容差、用例标题里的数字全部由这份 token 生成。改设计 = 只改 token，跑一遍验收即可知道 CSS 有没有跟上；token 与 CSS 漂移会直接变成一条失败断言。

三条实操注意：

- 用例标题也要拼 token 值，不要在标题里写死具体数字，否则数值一改标题就骗人。
- 渐变类断言不要比整串 `mask-image` 字符串，用 token 里的停靠比例生成百分数再判断是否包含，避免浏览器输出格式差异。
- 动画中途采样的不透明度只判"已可见"，终值另设断言，否则会因过渡未完成而偶发失败。

---

## 10. 移植检查清单

1. 确定面板挂在内容区的哪一侧，以及"固定"是分栏还是抽屉。
2. 定 `zoneWidth`：与提示线同宽，且 ≤ 面板右留白能盖住的范围。
3. 用 `ResizeObserver` 把内容矩形写进 CSS 变量，排除工具栏与操作条。
4. 定 `openDelayMs` / `closeDelayMs`，保证 `close > open`。
5. 定提示线长度上限比例，别让窄窗顶满。
6. 定面板三边留白与 `panelMaxWidth`，宽度公式必须带 `min()`。
7. 各皮肤补 `panelRadius` 与 `mainInset`；通栏式皮肤的 0 要在 token 里注明"设计如此"。
8. 光带只画外侧；竖向让开圆角。
9. 键盘：热区可聚焦、进入即展开、`Esc` 回焦、不重开。
10. 全局 `pointermove` 兜底。
11. 固定态与浮层态互斥，宽度交给布局变量。
12. 写验收：先做一遍三皮肤实测，把实测值写进 token，再把断言挂上去。

---

## 11. 变更记录

- v7（本项目，1.4.6）：新增 §2.5「开合动效」——收起不再条件渲染直接删元素，改为收起位/展开位两态过渡：收起先播退场、播完再卸载，退场途中可反向打断；三皮肤各一套 `--peek-enter-*` / `--peek-exit-*`（HIG 260/180、Fluent 250/167、M3 300/200），JS 从 CSS 变量读卸载时机；删除已失效的 `global.slideDurationMs/slideEasing`。配套 e2e：按令牌核对六项时长/曲线 + 逐帧采样中间态。
- v6（本项目，1.4.3）：新增 §5.1「与模态的关系」——任意模态遮罩出现时浮层整层让位（收面板 + `visibility:hidden` + 热区退出 Tab 序 + `z-index` 落到遮罩之下兜底），关闭后恢复可用但保持收起态；配套 e2e 四条断言写在 1272×800 浮层专属用例段。
- v5（本项目）：竖线贴死面板左缘（`lineOffsetX` = `lineWidth`，中间不再留缝，读作面板自己的边）；三处竖向渐隐比例一并拉长到约四分之一高度并保证两端全透明。
- v4（本项目）：验收改为 token 驱动，`e2e/run.mjs` 不再含浮层几何的字面量；token 补 `skins.*.mainInset`（列表右缘留白，皮肤结构值）并校正 `cueMaxHeightRatio` 与实装一致。
- v3（本项目）：面板尺寸收回到交互稿口径——宽度上限下调、底留白小于上留白；光带改到面板外侧；面板宽度改为 `min()` 公式以适配窄窗。
- 相关修复：展开态热区曾因 `pointer-events` 被禁导致自抖，已删除该规则并补回归断言。
- 相关修复：某皮肤"分栏时主区右侧留白归零"的规则在浮层模式下误命中，把内容卡片推到窗口边缘；改为仅在存在分栏兄弟节点时生效，并补按皮肤取值的留白断言。
