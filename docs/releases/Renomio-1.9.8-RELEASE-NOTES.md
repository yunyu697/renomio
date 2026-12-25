# Renomio 1.9.8 发布说明

> 矩阵收口（M6）：1.9.7 的批量执行进行态正式进入 3 皮肤 × 2 明暗 × 3 档真渲染矩阵，并修掉由此暴露的真缺陷——**Windows 高对比度下进行态整段看不见**。
> 口径一句话：**状态不许只活在一层颜色里**——靠底色/渐变表达的东西，强制色档必须另有一条系统色通道。
> 判据与归因见 `docs/PLAN-MOTION.md` §18，规则见 `AGENTS.md` 动效口径第 20 条。

## 一、这一版做了什么

**1. 高对比度（强制色档）下，进度轨与当前目录行不再自失明**

1.9.7 的进行态只有两条通道：进度填充是 accent 渐变，当前目录行是 `color-mix(accent 12%)` 底色。开 Windows 高对比度后，浏览器会把非 `url()` 的 `background-image` 抹成 `none`、把底色换回系统色，于是两处同时归零——跑多目录时只剩一行文字，看不出走到第几个。修复只加系统色通道、不动任何几何：

- `forced-colors.css`：`.progress-bar span { background: CanvasText }`（跑多目录 / 批次执行 / 快照哈希三处共用这一条契约）；
- `forced-colors.css`：`.plan-run-dir[data-active='1'] { outline: 2px solid Highlight; outline-offset: -2px }`（与列表选中行同一口径，负 offset 不占行高）。

**2. 进行态族进入真渲染矩阵**

`probe-motion` 新增第 ⑩ 段：真开方案库 → 存方案 → 跑多目录 → 选目录 → 扫描 → 执行，3 皮肤 × 2 明暗 × 3 档（normal / reduce / forced）× 8 条判据 = 新增 48 条。至此十六族全部在这张矩阵上，§七 停止条件第 1 条才真正成立。

**3. 静态门禁的配套修正**

⑥ 进度填充契约原来要求每条命中 `.progress-bar span` 的规则都自带 `transform` + `transition`，强制色档那行只换底色会被误判。改为：`@media (forced-colors)` 内的命中规则豁免几何契约，反过来禁止它声明几何与动效——覆盖层只许换系统色，几何必须与常规档同源。

## 二、判据先行（先见红，再变绿）

| 门禁 | 摘掉修复（HEAD 源码） | 1.9.8 |
| --- | --- | --- |
| `probe-motion` 矩阵 | 247 通过 / **12 失败**（6 现场 forced 填充 + 6 现场 forced 行态） | **259 / 0** |
| HIG E2E | — | **697 / 0** |
| fluent E2E | — | **697 / 0** |
| material E2E | — | **697 / 0** |
| `npm run test:motion` | — | 0 违规（`@keyframes` 16） |
| `npm run test:motion:selftest` | — | 夹具自测全过 |

反证是把 `forced-colors.css` 的改动 `git stash` 掉、重建后跑出来的：填充读数为 `outline=3/none`、底色 `rgba(255,255,255,0)`、渐变 `none`（轨道里什么也没有）；行态为 `outline=3/none`、底色只剩作者的 accent 混色，与普通行无差别。

## 三、这一版没有做（避免误会）

- **没有改任何尺寸、间距、圆角**：修复只有 16 行系统色声明，`outline-offset: -2px` 保证描边不撑开行高。
- **没有引入高对比度专用皮肤**：只是在既有 `forced-colors.css` 里补两条通道，常规档渲染一个像素都没动。
- **没有放宽任何既有判据**：⑩ 段撤掉的两条是假判据（`getAnimations()` 把 `CSSTransition` 当成关键帧；只看 `outline-width` 不看 `outline-style`），不是为过门禁而降标准。

## 四、产物

> 由 CI（`v1.9.8` tag，run `51858358663`）构建并签名；各平台 `.sig` 与 `SHA256SUMS`、`latest.json` 同步上传。

| 产物 | 大小（字节） | SHA-256 |
| --- | --- | --- |
| `Renomio_1.9.8_x64-setup.exe`（Windows NSIS） | 3,438,770 | `de09f39dc213fc0c10266ee72dc3d4dbc0e57cfad311f344853e725668a81542` |
| `Renomio_1.9.8_x64_en-US.msi`（Windows MSI） | 4,321,280 | `0ab40e3af92e9be6cf577a4cba95dddc1ddd089aa293e334daee282a39745f8b` |
| `Renomio_1.9.8_arm64.app.zip`（macOS arm64） | 4,036,408 | `d92b0a63c7846f75c394b689d5934bd91c6e36cc141e89da2b5a1df00415982b` |
| `Renomio_1.9.8_aarch64.dmg`（macOS arm64 安装包） | 4,612,762 | `62e3f9024da7203d897299df2e6eda39874caebf8121e12169ad4140c9a8294b` |
| `Renomio.app.tar.gz`（macOS 更新包） | 4,164,916 | `77e0c4bf594837cfff50f99b1e8cf5ecf328c342067f2259e8b7b81ae40751ff` |
| `Renomio_1.9.8_amd64.AppImage`（Linux） | 82,790,904 | `3a3038a9f8a98b40928ce799707e38282375683e2374174a922933b983f49836` |
| `Renomio_1.9.8_amd64.deb`（Debian/Ubuntu） | 4,420,884 | `1bb3e96cd737847c232f12802888ac157d20e6f28ee64911bce01a6e990d6633` |

15 个资产；`.sig` 六个（Windows ×2、macOS 更新包、dmg、AppImage、deb）逐一验签通过（`keyid=a1d8edb60bbc50fd`，6 通过 / 0 失败，绑定名与版本均为 1.9.8），`SHA256SUMS` 13 行 1,218 字节，`latest.json` 2,406 字节（三平台 sizes 3,438,770 / 4,612,762 / 82,790,904）。

> `bundle-macos` 首轮与两次 `gh run rerun --failed` 都排队拿不到机器被 cancel（`steps=0`，DP-33），第三次重跑拿到机器，17 步 success，十 job 全绿。


## 五、升级提示

- 覆盖安装即可，数据目录、规则链与方案结构不变。
- 常规显示下与 1.9.7 完全一致；开高对比度的用户会第一次看见进行态。
