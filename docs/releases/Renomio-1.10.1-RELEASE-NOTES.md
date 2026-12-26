# Renomio 1.10.1 发布说明

- 版本：**1.10.1**（M10「键盘走到哪儿，账上就记到哪儿」）
- 日期：2026-12-26
- tag：`v1.10.1`
- 上一版：1.10.0（2026-12-26）

## 这一版解决什么

1.10.0 把「引用对不对」量清楚了，但键盘用户真正的问题还没量过：**按 Tab 会走到哪儿、关掉弹层以后焦点还在不在原地**。这一版把这件事做成真按键（不是算 DOM 顺序），顺带把探针矩阵从 9 个场景扩到 15 个，并把 20 道门禁收成一条命令。

## A-93：焦点链与关闭回焦——**查出并修掉一个真缺陷**

探针用 CDP `Input.dispatchKeyEvent` 真按 Tab 键，逐步记录 `document.activeElement`（`data-testid`、是否落在 `inert` 或 `aria-hidden="true"` 里、是否在弹层容器内），关闭后再看焦点落在谁身上。首轮读数：

| 现场 | 类型 | Tab 链 | 关闭后焦点 | 结论 |
| --- | --- | --- | --- | --- |
| 信息抽屉 | modal | 6 步全在 `.drawer-info` 内 | `toolbar-info` | 通过 |
| 设置窗 | modal | 7 步全在 `.drawer.settings-dialog` 内 | `titlebar-settings` | 通过 |
| 检查器 | 非弹层侧栏 | 第 1 步在开关上，第 7 步进到 `inspector-tab-attrs` | **空（body）** | **缺陷** |

检查器关闭按钮把面板整块卸载，焦点无处可落，掉到 `body`——键盘用户关掉检查器就丢掉了位置，只能从头 Tab。改法（`MainPane.tsx`）：给开关留 `ref`，用 `inspectorWasOpen` 记录上一次开合状态，`open→false` 时把焦点还给 `inspector-toggle`。修后同一探针：关闭后 `closedTo = inspector-toggle`，**0 红**。

判据固化成 `a11y:check` 的 ⑥⑦⑧：真实 Tab 链上不许落在 `inert` / `aria-hidden` 元素；modal 弹层每步必须在容器内；非弹层侧栏必须至少一步能进去（检查器不强制锁焦——它是侧栏不是弹层，锁了反而挡路）；关闭后焦点必须回到触发控件。

## A-94：探针矩阵 9 → 15 场景

新增 6 个场景，都要求 0 悬空引用、0 重复 id：

- 窄窗三档（820×680）：`narrow-base` / `narrow-inspector` / `narrow-info-drawer`；
- 强制色两档（`forced-colors: active`）：`forced-colors-base` / `forced-colors-settings`；
- `rules-open`：规则链面板展开。

场景清单本身也进了门禁（判据 ⑤）：`REQUIRED_SCENES` 少一个就红——**掉场景比掉判据更隐蔽**，探针悄悄少扫几档，门禁照样打绿。

## P-03：`verify:all` 一条命令跑完 19 步

以前全链是 19 行 `cmd` 批处理 + 手敲 npm，谁漏一步只有自己知道，`[X]=-1`（被 kill）还要人肉分辨。现在 `npm run verify:all`：逐步打 `[ID]=退出码`、每步日志落 `e2e/probe-out/verify-all/<ID>.log`、任一步非 0 整体非 0、默认跑完全部步骤（隔离判据不该因为前面红了就跳过），`--fail-fast` / `--only=` / `--list` 可选，子进程全部 `windowsHide` 不占前台。自证 3/3：全绿→0、中间红→非 0、红不掩盖后续。

## A-95：一次 Esc 只关一层（A-93 的还位逻辑自己带出来的回归）

A-93 的还位改成「检查器一关就把焦点送给开关」，第一批全链立刻红了三条：**三个皮肤各 1 条**——「状态筛选：Esc 收起并把焦点还给触发器（A-86）」`focusBack:false`，而这三条在 1.10.0 是全绿的。这不是偶发：HIG 复跑同样红。

查下去是两个问题叠在一起：

1. **全局 Esc 和浮层各关各的**。列表头四颗浮层（筛选 / 列设置 / ⋯ / 清空确认）展开时按 Esc，浮层在 window 捕获阶段收起并把焦点送回触发器；`App.tsx` 那一支全局 Esc 随后拿实时 store 一看「检查器还开着」，就顺手把检查器也关了。用户按一下，连关两层——这与代码里「浮层展开时 Esc 归浮层」的注释本来就是矛盾的，只是这条注释当时只兜了规则浮层。
2. **还位逻辑不看现场**。检查器一关，A-93 的 `useEffect` 无条件把焦点抢到检查器开关上，于是浮层刚送回去的焦点被夺走，键盘用户落到一个自己没去过的地方。

改法（两处，各自管一件事）：

- `usePopoverDismiss.ts` 里加一个展开计数 `anyPopoverOpen()`，`App.tsx` 的全局 Esc 在 `rulesPeekControl.isOpen()` 之后多看它一眼：浮层展开时这一下 Esc 归浮层，检查器 / 抽屉 / 预览都不动。
- `MainPane.tsx` 的还位只在**焦点真的掉到 `body`** 时才做：别处已经接住焦点就不抢。

判据进 E2E：浮层开着 + 检查器开着时按一次 Esc，要求浮层收起、检查器仍在、焦点落在触发器（A-95）。顺带把 A-86 那条断言失败时的诊断信息补上「焦点落在谁身上」（`focusOn`），下次不必靠猜是没还位还是被抢走。

## 结论

三个条目一批做完、一次出包，A-95 是这一批里自己红出来的回归、一并修完。界面观感与 1.10.0 完全一致，行为变化两条：**关掉检查器后焦点回到「检查器」开关**；**浮层开着时按 Esc 只收浮层，不再连带关掉检查器**。

## 读数

`npm run verify:all` 一次跑完 **19 步全 0**（约 17.5 分钟；逐步日志 `app/e2e/probe-out/verify-all/<ID>.log`，汇总 `summary.json`）：

- `BUILD` 0（13.4s）· `MOTION-PROBE` 0（224.3s）· `A11Y-PROBE` 0（15.7s）
- `E2E-HIG` / `E2E-FLUENT` / `E2E-MATERIAL` 三皮肤各 **698 通过 / 0 失败**（260.5s / 262.2s / 260.8s）
- 静态门禁：`MOTION` 0 违规（11 条判据）· 自证 33/33 · `PARITY` 42/0 · `PLANS` 20/0 · `PLANRUN` 28/0 · `META` 78/0 · `TOKENS` 69 个令牌两套值一致 · `PREVIEW` 65/0 · `VERSION` 1.10.1 五处一致 · `TODO` 0 红 / 自证 5/5 · `A11Y` 0 红 / 自证 **9/9**
- 探针读数：`probe-motion` **397 / 0**；`probe-a11y` **15 场景 / findings 0**；焦点现场三处 `inspectorModal=false, closedTo=inspector-toggle`、`info-drawer 6/6 容器内 → toolbar-info`、`settings 7/7 容器内 → titlebar-settings`
