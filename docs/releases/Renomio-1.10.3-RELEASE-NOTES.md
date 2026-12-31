# Renomio 1.10.3

> 一处实机可见的界面缺陷（A-98）：Fluent 2 皮肤下主列表的粘性表头没有背板，列表一滚动，行文字就从表头底下透上来，与「修改时间 / 大小 / 位置」表头叠在一起。HIG 与 Material 3 两套皮肤不受影响；界面结构、文案与产品行为没有其他变化。

## A-98：Fluent 表头背板

**现象**：Fluent 皮肤里选中一批文件往下滚，列表头那一行（名称 / 新名称（预览）/ 执行状态 / 位置 / 大小 / 修改时间）与刚滚上去的行文字叠成重影，像两张字压在同一行上。HIG 与 M3 看不到。

**根因**：`.thead` 是 `position: sticky; z-index: 2`，行从它下面穿过时全靠表头自己的底色把行遮住。基座 `app.css` 给的底色是 `var(--ds-color-surface-2)`，HIG 与 M3 的表头各有一层实色 `var(--ds-color-surface)`，只有 Fluent 的外观层把它写成了 `background: transparent`——于是表头变成一块透明板，滚到下面的行原样透上来。这与 1.4.7 修过的 HIG 表头穿透是同一类问题（当时只修了 HIG），Fluent 2 外观层重写时又把 transparent 写了回去，而且三皮肤 E2E 全绿也抓不到：当时没有任何一条断言量表头背板。

**修法**（`app/src/styles/fluent-refresh.css`）：`.thead` 的 `background` 由 `transparent` 改为 `var(--ds-color-surface)`，与 HIG / M3 取同一个 surface，与 Fluent 行卡的 `::before` 同色；`border-bottom: 1px solid var(--ds-color-line)` 与 31px 高度不变，表头与行之间仍靠那条底描边分界。

**判据**（`app/e2e/run.mjs`）：`readSkin()` 增读 `.thead` 的 `backgroundColor` 与 `position`，新断言「三套皮肤的粘性表头都有不透明背板（滚动行不得从表头底下穿出）」逐套量 `position === 'sticky'` 且计算底色 alpha 恰为 1。三套皮肤各自跑一遍，因此任何一套将来再被写成透明都会当场见红。

**先见红**：在新的构建（仍带 `transparent`）上单独跑 Fluent E2E → **698 通过 / 1 失败**，唯一红的就是新增那条，读数 `[{"id":"hig","bg":"rgb(255, 255, 255)","pos":"sticky","alpha":1},{"id":"fluent","bg":"rgba(0, 0, 0, 0)","pos":"sticky","alpha":0},{"id":"material","bg":"rgb(255, 255, 255)","pos":"sticky","alpha":1}]`。改 CSS 重建后再跑 → 全绿。

**取证**：另用无头 Edge 探针在 1440×900 造 64 行、滚 120px，三套皮肤各读一次 `.thead` 计算值与行 / 表头矩形并截图：修前 Fluent `bg = rgba(0, 0, 0, 0)`、表头矩形内命中行文字（名称 / 2025-01-03 08:00 等），修后 Fluent `bg = rgb(255, 255, 255)`，截图里表头是一条干净白带、底描边清晰、行从表头下方开始；HIG / M3 修前修后均为 `rgb(255, 255, 255)`，不受影响。

## 读数

- 本机 MS-7B18（2027-01-01）：`node scripts/verify-all.mjs --jobs=4 --heavy=4` → **20 步全 0（PASS）· 峰值并发 4 · 833.1s**；`summary.json` 记 `passed=20 / jobs=4 / heavyJobs=4 / peakJobs=4 / elapsedMs=833127`。
- 三皮肤 E2E：HIG **699 / 0**（282.8s）、Fluent **699 / 0**（265.3s）、Material **699 / 0**（266.7s）——比 1.10.2 基线 698 多出的 1 条就是本版新增的表头背板判据。
- 其余步骤同步见绿：`BUILD`、`MOTION-PROBE` 397/0、`A11Y-PROBE`、`DESIGN-AUDIT`（几何 ≤2px）、`MOTION`、`PARITY` 42/0、`PLANS`、`PLANRUN`、`META`、`TOKENS`、`PREVIEW`、`VERSION`、`TODO`、`TODO-SELF`、`A11Y`、`A11Y-SELF` 全部退出码 0。
- 发版链（见文末回填）：`VERSION` 1.10.2 → 1.10.3，`npm run version:sync` 注入五处清单；tag `v1.10.3` → CI 十 job → Release 资产与滚动 `latest.json`。

## 结论

只动两处：Fluent 的 `.thead` 底色，以及 E2E 的表头背板判据。HIG / M3 观感、布局尺寸与产品行为不变。
