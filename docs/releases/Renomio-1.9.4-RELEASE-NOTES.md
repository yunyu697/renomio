# Renomio 1.9.4 发布说明

> 交互动画线第五批，只做一件事：**修回开关旋钮**。1.9.0–1.9.3 四个版本里，工具栏「遍历 / 目录 / 隐藏」三个开关的白色滑块被顶到凹槽外面（开态最明显，整颗圆贴在槽右侧），这一版修好，并把「为什么四版门禁都没拦住」补成两道新判据。
> 根因、判据设计、读数与反证见 `docs/PLAN-MOTION.md` §十四。

## 一、这一版做了什么

**1. 开关旋钮回到槽里（1.9.0 起带病，本版修好）**

`.switch.on::after` 同时写了 `left` 与 `transform: translateX(...)`：前者 14px、后者再来 12px，同轴叠成 26px，而槽只有 28px 宽、滑块 12px 宽 → 右缘算出 −10px，滑块整颗被顶到槽外。这是 1.9.0 把「过渡 `left`」改成「过渡 `transform`」时只加没删留下的双写。修法是删掉 `left`，位移只走 `transform` 一条路，并在代码里写明原因。

**2. 新增静态判据：位移双写（`double-offset`）**

`npm run test:motion` 第 ⑧ 条：同一条规则里 `left` 与 `translateX`（或 `top` 与 `translateY`）同时出现且都带实值时判红。居中用法的 `left: 50% + translateX(-50%)`、撑满盒子的 `left: 0` + 入场位移按合法放行。夹具 14 → 17。

**3. 新增真渲染探针：开关旋钮几何**

`node e2e/probe-motion.mjs` 第 ⑨ 层，3 皮肤 × 2 明暗 × 3 条，量三件事：整颗滑块落在槽内、端点留白等于 `--sw-pad`、上下留白等于 `--sw-pad`；一个真开关都采不到也判红（防这一层静默空跑）。判据总数 193 → 211。

**4. 修掉一条读错属性的老判据**

三皮肤 E2E 里早有「所有开关滑块居中（开态贴右、关态贴左）」，但它读的是 `::after` 的 `left`、**没有算 `transform` 的矩阵**：带病时算出「右留白 2px，完美」（假绿四版），位移挪正后反而误报。本版改成 `left + 矩阵平移` 的真实位置，与探针同源。

## 二、判据先行（先见红，再变绿）

| 门禁 | 1.9.3 源码 | 1.9.4 |
| --- | --- | --- |
| `npm run test:motion`（第 ⑧ 条 double-offset） | **1 处违规**：`app.css:861 .switch.on::after 里 left 与 transform: translateX 同轴叠加` | 0 违规（8 条判据 / `@keyframes` 16 条） |
| `npm run test:motion:selftest` | 夹具 17 条 | 17 / 17 |
| `node e2e/probe-motion.mjs` | **199 通过 / 12 失败**：六个现场各两条，读数 `左留白 26.00 右留白 −10.00`（槽 28、滑块 12） | **211 / 0** |
| 三皮肤 E2E HIG / Fluent | 693 / 1（旧判据假红） | 各 694 / 0 |
| 三皮肤 E2E M3 | 693 / 1（旧判据假红） | 694 / 0 |

**反证**：把 `left` 那行加回去，静态判据立刻回到 1 处违规、探针回到 199 / 12；删掉复绿。两把尺子盯的就是这处缺陷。

## 三、这一版没有做（避免误会）

- 没改滑块尺寸、配色与过渡时长：`--sw-pad 2px / --sw-h 16px / --sw-w 28px` 与三皮肤的时长曲线全部沿用 1.9.0 定下的口径。
- 没动其它控件的位置实现：全仓「同块内 `left/top` + `translate`」扫描只此一处命中，其余（居中、入场起点、抽屉纵向位移）均为单一来源。
- 不引入新的动效，也不给开关加「按下回弹」之类的新手感。

## 四、产物

> 由 CI（`v1.9.4` tag，run `51723691101`）构建并签名；各平台 `.sig` 与 `SHA256SUMS`、`latest.json` 同步上传。

| 产物 | 大小（字节） | SHA-256 |
| --- | --- | --- |
| `Renomio_1.9.4_x64-setup.exe`（Windows NSIS） | 3,437,204 | `cd01e51137a37f1cdd3ce6f47d2524d1386d12a2d5f25a2e764d60e25e17ed79` |
| `Renomio_1.9.4_x64_en-US.msi`（Windows MSI） | 4,321,280 | `870dde9fa8b867e9e281ce3615bd98370d5ad99a52018de46970b8496b4dc3ac` |
| `Renomio_1.9.4_arm64.app.zip`（macOS arm64） | 4,036,285 | `fa9df6776bef696455dd57bde5a1333abcfb48153bfe144c9bfd9cb206224904` |
| `Renomio_1.9.4_aarch64.dmg`（macOS arm64 安装包） | 4,611,894 | `d7b8a4e185e31f54cc2f1f375f16be299916f3fe28ee1c839edc909aab3c2aaf` |
| `Renomio.app.tar.gz`（macOS 更新包） | 4,164,842 | `5d3020771e63dfd33897ad55de714913b9337643003f7a67ba2b93b6600e07e1` |
| `Renomio_1.9.4_amd64.AppImage`（Linux） | 82,795,000 | `1b838a4d3b4682bf936083119df0ddda17eb4656da404ec2245bc01bb47b0828` |
| `Renomio_1.9.4_amd64.deb`（Debian/Ubuntu） | 4,421,966 | `2439a5e0e1b8678392c78c25152d931a905d1230b41e33af72a31ee7cf12bb62` |

15 个资产、107,794,622 字节；`.sig` 六个（Windows ×2、macOS 更新包、dmg、AppImage、deb）逐一验签通过（`keyid=a1d8edb60bbc50fd`，6 通过 / 0 失败），`SHA256SUMS` 13 行 1,218 字节，`latest.json` 2,337 字节（三平台 sizes 3,437,204 / 4,611,894 / 82,795,000）。15 件资产逐件 GET 核验：HTTP 200、字节数与 SHA-256 均与本地一致；滚动 `updates` 的 `latest.json` 下载后与本机同哈希。

## 五、升级提示

- 覆盖安装即可，数据目录、规则链与方案结构不变。
- 若系统打开了「减少动态效果」，开关过渡瞬时完成、落位不变，这是设计口径。
