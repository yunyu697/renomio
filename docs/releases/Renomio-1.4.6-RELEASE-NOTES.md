# Renomio 1.4.6 — 规则链浮窗：收起不再瞬隐，开合变成一对动画

发布日：2026-12-01 ｜ 类型：正式版补丁 ｜ 上一版：1.4.5

## 这一版改了什么

一条界面反馈：**面板的展开折叠没有逻辑——展开是浮出，收起直接消失**。

### 根因：收起时元素被直接删掉，压根没有退场

浮层面板是条件渲染：`{open && !modalOpen && <div className="rules-peek-panel">}`。展开是一次性 `@keyframes` 滑入（300ms），收起时 `open` 变 false，React 同步移除 DOM——CSS 过渡来不及开始。所以问题不在时长或曲线，而在机制上只有进场、没有退场。

### 现在：收起位 / 展开位两态过渡，收起播完才卸载

- **收起位**是面板的默认态：`opacity: 0` + `translateX(calc(100% + --peek-right))`，位移终点正好落在收起态提示线的位置，展开读作「线长成面板」、收起读作「面板缩回成线」。
- **展开位**（`.entered`）是 `opacity: 1` + `translateX(0)`；两个态各自带 `transition`，进场用进场曲线、退场用退场曲线，路径完全同一条。
- **收起先播退场再卸载**：`transitionend` 或 `--peek-exit-*` + 40ms 兜底，播完才从 DOM 移除。JS 的卸载时机**从 CSS 变量读**（按单位换算），令牌改了多少，时机就跟着走，代码里不写毫秒数。
- **中途反向可打断**：退场途中指针回到热区，元素不重挂，过渡从当前值原路退回，不闪不回跳。
- **收起期间不接指针、不进无障碍树**：`pointer-events: none` + `aria-hidden` + `tabIndex=-1`，退回的半块面板不会挡住列表、也不会抢焦点。
- **模态/抽屉打开走跳关**：整层都让位，直接卸载，不播没有观看价值的退场。
- **`prefers-reduced-motion: reduce`**：六个时长变量归零 + `transition: none`，下一帧直接卸载，不留看不见的空壳。

### 三套皮肤各一套节奏

同一段位移路径，时长为各自设计语言的动效值，退场一律短于进场：

| 规范 | 进场 | 退场 | 进场曲线 | 退场曲线 |
| --- | --- | --- | --- | --- |
| Apple HIG | 260ms | 180ms | `cubic-bezier(.22,1,.36,1)` | `cubic-bezier(.4,0,1,1)` |
| Fluent 2 | 250ms | 167ms | `cubic-bezier(.1,.9,.2,1)` | `cubic-bezier(.7,0,1,.5)` |
| Material 3 | 300ms | 200ms | `cubic-bezier(.05,.7,.1,1)` | `cubic-bezier(.3,0,.8,.15)` |

1272×800 无头渲染实测卸载时刻：HIG 196ms（采到 7 帧中间态）、Fluent 169ms（4 帧）、M3 195ms（8 帧）；退场结束后元素才消失。

## 验证

- `npx tsc --noEmit` 通过；`vite build` 成功。
- 三套皮肤各跑完整 E2E：HIG **506 / 0**、Fluent 2 **506 / 0**、Material 3 **506 / 0**（上一版 504，新增 2 条：按令牌核对六个时长/曲线；Esc 后逐帧采样，要求至少 2 帧中间态、且最后才 `gone`）。
- `test:css` 0 孤儿选择器；`npm run test:bundle` 14 条全过（MSI 机器级 / NSIS 双范围）。
- `design:parity` 仍是既有 26 通过 / 7 不一致（检查器总高、规则链宽、M3 标题栏与路径条），报告逐字节未变，与本次改动无关。
- 过程中修掉一个真坑并记入踩坑台账：浏览器把自定义属性里的 `180ms` 读成 `.18s`，`parseFloat` 当毫秒用会让面板 40ms 就卸载；现按「数字 + 单位」解析。

## 产物

三平台包由 tag CI `46604222407` 构建，连同 `.sig`、`SHA256SUMS` 与 `latest.json` 共 15 个资产进入 `v1.4.6` Release 并标记 latest：

| 平台 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.4.6_x64-setup.exe` | 3,400,254 B | `781dcdd952ab02ffb1eeb9c5b5b7fd54327d2f37cd87e514727c39fefbff51f0` |
| Windows MSI | `Renomio_1.4.6_x64_en-US.msi` | 4,288,512 B | `d8afdf7743f96f6e0e71c139ff0ab6d2b58d6bb439594aa63f32db9383166d8a` |
| macOS 更新归档 | `Renomio_1.4.6_aarch64.app.tar.gz` | 4,128,210 B | `a497b4db99731e0017493e7c775cea0056c5776c5542a22cd541df6a6acc313c` |
| macOS dmg | `Renomio_1.4.6_aarch64.dmg` | 4,574,141 B | `c1e7b673cbd4feb82735ea8774dcd32ae41c181ac744c535f0c406f0b8cc9977` |
| macOS zip | `Renomio_1.4.6_arm64.app.zip` | 4,000,395 B | `df6344a12c3e7fa903bb4ad9103d7b44321c4bf8a4591b77d3c4d7b39346c071` |
| Linux AppImage | `Renomio_1.4.6_amd64.AppImage` | 87,853,560 B | `83d2d4c21547c1dd768c0e83259efeecfeee042e18968da5104af1ebcf70564f` |
| Linux deb | `Renomio_1.4.6_amd64.deb` | 4,383,822 B | `f6d9f597009fd6f3fb751b4d26d241c6120a1bf1f118348328256bedebfc1729` |

macOS 更新归档 CI 仍产出固定名 `Renomio.app.tar.gz`，上传前改名 `Renomio_1.4.6_aarch64.app.tar.gz`（字节不变）并以 `--app-version 1.4.6` 重签。滚动清单 `latest.json` 覆盖到 `updates` release 后回读逐字节一致。本机（MS-7B18）签名预检构建的本地两包为 NSIS 3,384,678 / MSI 4,259,840，与 CI 产物字节不同属正常，两者各自带自己的 `.sig`。
