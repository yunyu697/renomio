# Renomio 1.9.5 发布说明

> 交互动画线第六批，**界面零改动**：把「量伪元素几何」从三份各写一套收成一个入口，并用静态门禁钉住。
> 起因是 1.9.4：同一条判据读错了属性（只读 `left`、不算 `transform` 矩阵），把「滑块被顶出凹槽」这个缺陷盖成假绿四版。修开关那一处时，仓里还有两处同样的写法在靠运气活着。
> 根因、判据设计与读数见 `docs/PLAN-MOTION.md` §十五。

## 一、这一版做了什么

**1. 新建单点读取器 `app/e2e/lib/pseudo-box.mjs`**

伪元素（`::before` / `::after`）的真实框 = 宿主矩形 + 计算样式 `left/top` + `transform` 矩阵平移；`width/height` 取到 `auto` 时用 `right/bottom` 反解；`content: none` 直接返回 `null`（不存在就别装作量到了）。页内函数 `pseudoBox(host, which)` 返回 `{ l, t, r, b, w, h, matrix }`，Node 侧用 `withPseudoBox(body)` 包一层注入。

**2. 三处读数全部改走它**

- 右缘浮层（`e2e/run.mjs`）：竖线左缘、渐隐右缘与竖线左缘重合、上下端 = 面板圆角——原先读 `::before/::after` 的静态 `left/top`；
- 行卡内缩（`e2e/design-audit.mjs`）：原先读 `.trow::before` 的 `left/right` 当左右内缩；
- 开关旋钮（`e2e/probe-motion.mjs` 第 ⑨ 层）：原先在页内手拼一份矩阵，这次并进同一个入口。

读数口径同步改成「相对宿主边缘的像素值 + 容差比较」（伪元素框经矩阵合成后会出现小数，浮点全等会假红）。

**3. 新增静态判据：伪元素几何单源（`pseudo-geom`）**

`npm run test:motion` 第 ⑨ 条：扫 `app/e2e/**/*.mjs`，凡拿 `getComputedStyle(x, '::before'|'::after')` 的结果去读 `.left/.top/.right/.bottom`，而附近既无 `matrix` 也无 `pseudoBox` 即判红。四组夹具：只读 `left` 见红、算矩阵放行、只读颜色/宽度放行、走 `pseudoBox` 放行。夹具 17 → 21。

## 二、判据先行（先见红，再变绿）

| 门禁 | 1.9.4 源码 | 1.9.5 |
| --- | --- | --- |
| `npm run test:motion`（第 ⑨ 条 pseudo-geom） | **2 处违规**：`e2e/design-audit.mjs:97` 行卡内缩、`e2e/run.mjs:4375` 浮层光带 | 0 违规（9 条判据 / `@keyframes` 16 条） |
| `npm run test:motion:selftest` | 夹具 17 条 | **21 / 21** |
| `node e2e/probe-motion.mjs` | 211 / 0 | **211 / 0**（读数同值，读取入口换成 `pseudoBox`） |
| 三皮肤 E2E | 694 / 0 | **各 694 / 0**（HIG、Fluent、M3） |
| 其余静态 | — | `tokens:check` 69、`design:parity` 42/0、`test:plans` 20/0、`test:planrun` 28/0、`test:meta` 78/0、`test:preview` 65/0、`tsc --noEmit` 0 |

**反证**：把 `design-audit.mjs` 那行改回 `parseFloat(p.left)`、去掉 `pseudoBox` 调用，`test:motion` 立刻回到 1 处违规；撤回即复绿。

这条判据的第一版正则只认 `= getComputedStyle(...)` 的直赋写法，漏了 `const line = panel ? getComputedStyle(...) : null` 的三元写法——是「只扫出 1 处而不是 2 处」这个读数先暴露的，随后补上三元匹配。

## 三、这一版没有做（避免误会）

- **没有改任何界面样式**：`app/src` 一个字符没动，三皮肤外观、间距、动效与 1.9.4 完全一致。
- 没有加新动效，也没有动 1.9.0–1.9.3 定下的时长与曲线口径。
- 没有去改 `design:render` 的 25 项超差（见下）：先收口量法，再按新口径重测，避免拿过期快照的差值当结论。

**已知遗留（下一批）**：`npm run design:render`（`e2e/design-audit.mjs`）的快照停在 2026-12-12，重跑后 25 项超差——三皮肤都是「应用侧列表头 / 表体 / 检查器比设计稿宽 15px，行卡另加 15」，而右侧规则面板两边宽度一致（312px）。15px 正好是滚动条宽度量级，方向待查（设计稿页面被滚动条吃掉，还是应用侧中列多吃了槽宽）。

## 四、产物

> 由 CI（`v1.9.5` tag，run `51737152979`）构建并签名；各平台 `.sig` 与 `SHA256SUMS`、`latest.json` 同步上传。

| 产物 | 大小（字节） | SHA-256 |
| --- | --- | --- |
| `Renomio_1.9.5_x64-setup.exe`（Windows NSIS） | 3,436,429 | `56b2aea63e9da8c3867b5373aa02caf79fa789b333a5c7575443da436b01cbec` |
| `Renomio_1.9.5_x64_en-US.msi`（Windows MSI） | 4,321,280 | `d5d0979c080cb0bf3b91984394f8f5c82fdac52fbcbb079876b6fb7947bd53bd` |
| `Renomio_1.9.5_arm64.app.zip`（macOS arm64） | 4,036,147 | `70760a6aefacc66a62b25827e1920a63dcb6810d2f1caa60de2270711094abba` |
| `Renomio_1.9.5_aarch64.dmg`（macOS arm64 安装包） | 4,612,050 | `b3e50559c74edae9a0392f063c95e0047cf4038d86e08d51b8381873d64c12aa` |
| `Renomio.app.tar.gz`（macOS 更新包） | 4,164,664 | `55f7d2078d4bb4c3caacd31e241ca50d29e432ddf8eacb046ec3f1c00d7b3561` |
| `Renomio_1.9.5_amd64.AppImage`（Linux） | 82,790,904 | `268fc06b808394c5b2d2449eefa7723dc1c7d1af29f906d2b8be071b40af0698` |
| `Renomio_1.9.5_amd64.deb`（Debian/Ubuntu） | 4,421,476 | `bbf80d547e7933350d7939054b88927df9adb99255a7ee18e136f01f16bd236e` |

15 个资产、107,789,227 字节；`.sig` 六个（Windows ×2、macOS 更新包、dmg、AppImage、deb）逐一验签通过（`keyid=a1d8edb60bbc50fd`，6 通过 / 0 失败），`SHA256SUMS` 13 行 1,218 字节，`latest.json` 2,463 字节（三平台 sizes 3,436,429 / 4,612,050 / 82,790,904）。

## 五、升级提示

- 覆盖安装即可，数据目录、规则链与方案结构不变。
- 本版只有测试与门禁变化，升级后界面行为与 1.9.4 一致。
