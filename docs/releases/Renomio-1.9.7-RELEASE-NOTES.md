# Renomio 1.9.7 发布说明

> 进行态推移族（M5）：一套方案跑多目录时，批量执行窗终于能看出「串行走到第几个目录」。
> 口径一句话：**进行态是读数，不是表演**——位移只能由 `--bar` 派生，不挂 `@keyframes`。
> 判据与归因见 `docs/PLAN-MOTION.md` §17，规则见 `AGENTS.md` 动效口径第 19 条。

## 一、这一版做了什么

**1. 批量执行窗补上一条读数轨**

`PlanRunDialog` 的进行态原先只有一行文字「正在改名 · 1 / 2」+ 当前路径，串行跑多个目录时看不出走到第几个。现在这行文字下面多一条 `.plan-run-bar`：`width:100%` + `transform: scaleX(var(--bar))`，`--bar = 已完成的目录数 / 目录总数`，`linear` + `--ds-dur-2`。轨 `aria-hidden`，播报仍由原常驻 `live region` 承担，读屏器不会听到两遍。

**2. 当前目录行态**

正在处理的那一行加 `data-active="1"` 与 `aria-current="step"`：底色用 `color-mix(in srgb, var(--ds-color-accent) 12%, transparent)`，圆角取 `--ds-radius-role-chip`，过渡只写在点亮态上（离开瞬时归位，符合「出场瞬时、不做退场」既有口径）。不加贴边竖条、不做位移。

**3. 新增静态门禁第 ⑩ 条 `running-replay`**

`app/scripts/test-motion.mjs`：凡选择器命中 `progress|indeterminate|bar`（不误伤 `-bar` 后缀）且声明了非 `none` 的 `animation*`，即判红；白名单为空。理由：关键帧在「同一个进行态反复进入」时每次重挂都从头播一遍，而串行批处理正是最常见的路径——这一族的位移只能由数值派生。夹具从 21 条增到 25 条。

## 二、判据先行（先见红，再变绿）

| 门禁 | 摘掉实现（HEAD 源码） | 1.9.7 |
| --- | --- | --- |
| HIG E2E | 694 通过 / **3 失败**（A-93/94/95） | **697 / 0** |
| fluent E2E | 同上三项 | **697 / 0** |
| material E2E | 同上三项 | **697 / 0** |
| `npm run test:motion` | — | 0 违规（10 条判据 / `@keyframes` 16） |
| `npm run test:motion:selftest` | — | 夹具 25 / 25 |

先红读数是把实现 `git stash` 掉、重建 HEAD 源码后跑出来的，三条红项读数分别是：

- A-93 `{"frames":0,"hiddenAll":false,"ratioOk":false}` —— 进行态根本没有轨；
- A-94 `{"remount":false,"animKinds":[],"fillSeen":false}` —— 没有可跟的填充元素；
- A-95 `{"frames":0,"counts":[]}` —— 没有任何行态。

三条判据的最终形态：

| 条目 | 断言 |
| --- | --- |
| A-93 | 每帧填充比例 = 同帧播报的 `done / total`（偏差 ≤2%）、全程单调不减、起点 0、`aria-hidden`、reduce 档 `0s`、`transform` + `linear` |
| A-94 | 整段进行期里填充元素是同一节点（`remount === false`），动画构造名只有 `CSSTransition` |
| A-95 | 进行中恰好一行 `aria-current="step"` 且行底色非透明，结束后归零 |

## 三、这一版没有做（避免误会）

- **没有改动进行态以外的界面**：`app.css` 只新增 13 行（`.plan-run-dir[data-active='1']`、`.plan-run-bar` 间距），删 0 行；组件 34 增 9 删。
- **没有做循环/条纹等「不确定态」动画**：只在有真实分母时才画轨，单个目录跑起来轨就是 0 宽——这是读数，不是缺失。
- **没有为动效加设置开关**：既有口径不变，减少动态效果只跟随系统 `prefers-reduced-motion`。

## 四、产物

> 由 CI（`v1.9.7` tag，run `51762817520`）构建并签名；各平台 `.sig` 与 `SHA256SUMS`、`latest.json` 同步上传。

| 产物 | 大小（字节） | SHA-256 |
| --- | --- | --- |
| `Renomio_1.9.7_x64-setup.exe`（Windows NSIS） | 3,436,885 | `a0e2d6ad8d741e6bfde3c077d0082d0d3fb6c4c180cce05fab7e428d7d7740c6` |
| `Renomio_1.9.7_x64_en-US.msi`（Windows MSI） | 4,321,280 | `d4ec0ce858598d119a4facd1e0fb0d40421905ac82692eae7cab1cfb320b5c8e` |
| `Renomio_1.9.7_arm64.app.zip`（macOS arm64） | 4,036,520 | `611cdc816e33b4b7b119e1f6fb59eb0956d58d6e814b9e97309d35a72d744aa9` |
| `Renomio_1.9.7_aarch64.dmg`（macOS arm64 安装包） | 4,611,867 | `47cc2495b1b941cfd7f59128cbcf6c4db50be0559cd1b5bb9e22af8bcac10528` |
| `Renomio.app.tar.gz`（macOS 更新包） | 4,165,049 | `c04896066d89bbc3b54b1b357988967c86580c1f718845d828033f4562442d6c` |
| `Renomio_1.9.7_amd64.AppImage`（Linux） | 82,795,000 | `9ed070a9e83a0ae2a3063a5007eb32d5e15dad80e02df565489760ac53ea3f77` |
| `Renomio_1.9.7_amd64.deb`（Debian/Ubuntu） | 4,421,942 | `4e5b247b1c71e330a4d2e94e26bba753393d8299b69d158b6bbea39bd82a41e6` |

15 个资产；`.sig` 六个（Windows ×2、macOS 更新包、dmg、AppImage、deb）逐一验签通过（`keyid=a1d8edb60bbc50fd`，6 通过 / 0 失败，绑定名与版本均对得上），`SHA256SUMS` 13 行 1,218 字节，`latest.json` 2,406 字节（三平台 sizes 3,436,885 / 4,611,867 / 82,795,000）。远端逐件 HEAD 复核：15/15 HTTP 200 且 `content-length` 与本地字节数一致；`latest.json` 远端与本地 SHA-256 同为 `68194485…72e7`，三平台 `signature` 字段与对应 `.sig` 逐字相等。

> 两个 macOS job 首轮又排队拿不到机器被 cancel（`steps=0`，DP-33），`gh run rerun --failed` 一次后拿到机器，十 job 全 success。

## 五、升级提示

- 覆盖安装即可，数据目录、规则链与方案结构不变。
- 只有「跑多目录」这一处的进行态变了，其余界面行为与 1.9.6 一致。
