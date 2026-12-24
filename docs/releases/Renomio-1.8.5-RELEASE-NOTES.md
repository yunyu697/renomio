# Renomio 1.8.5 发布说明

**发布日期**：2026-12-24
**版本类型**：正式版（无新增功能，无障碍与可达性收口）

## 这一版做了什么

### 1. 列表行复选框有了名字

列表每一行前面的勾选框此前在 Windows UI Automation 里是**没有名字**的复选框，读屏逐个跳过去只念「复选框，已选中」，听不出选的是哪个文件。现在每一行都念「勾选 照片_001.jpg」，行名跟着文件名走；新增五语种文案，视觉零变化。

### 2. 检查器面板恢复可达

三套皮肤（HIG / Fluent / M3）都在样式里把列表头的「检查器 N」开关写成 `display:none`，而检查器面板默认是关的（`inspector.open = false`）——两边一叠，**整个检查器（属性 / 元数据 / 时间 / 归类 / EXIF / 编码 / 追踪七个页签，以及「编辑元数据」入口）在界面上打不开**，只剩右键菜单一条路能摸到属性。现在三套皮肤都恢复这颗开关，外观与「全部 / 列 / 清空」同一排、同一尺寸；关闭仍由同一颗开关与面板收起箭头承担。

### 3. 右键「用 Renomio 打开」真正生效

资源管理器右键菜单注册的命令是 `renomio.exe "%1"`，但程序只认 `--data-dir`，`"%1"` 一直被丢掉——右键一个目录「用 Renomio 打开」什么也不会发生。现在启动参数解析同时接受：

- `--open <路径>` / `--open=<路径>`
- 第一个存在的位置参数（就是右键菜单传进来的 `%1`）

带 `--data-dir` 时不会再把它后面的值当路径打开；提权重启那一轮不重复读入，避免同一批文件被加两次。

## 验收

- 真机 UIA 读数（`npm run test:uia`，本机 exe）：**12 个现场、172 个开关 + 96 个字段，无名 0、同名 0**，现场覆盖空态、有文件列表、勾选态、行内改名框、检查器元数据页签、方案库、五类规则编辑区、设置六页签。
- 三套皮肤 E2E：**各 676 通过 / 0 失败**。
- 静态检查：文案五语种 29/0、CSS 0 孤儿、设计令牌 69 一致、`design:parity` 45/0、对比度 12 套配色 × 2 基调全过。

## 已知边界

- NVDA / 讲述人**实听**整段流程仍未做，读数只证明控件名字存在且不重名。
- 设置页仍未接 `aria-errormessage`（错误文本随 `aria-describedby` 一并读出）。
- 批量执行期间主列表未加 `aria-busy`。
- 原生「选择目录」对话框在自动化会话里打不开，读数脚本改用启动参数造现场。

## 产物（tag `v1.8.5`，CI run [51596083190](https://github.com/yunyu697/renomio/actions/runs/51596083190)）

| 平台 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.8.5_x64-setup.exe` | 3,448,959 字节（3.29 MiB） | `176a1b4d15c6a442b427992c07ffb3675c435b206f53479b6cb961d611a7784a` |
| Windows MSI | `Renomio_1.8.5_x64_en-US.msi` | 4,341,760 字节（4.14 MiB） | `076a3f08197a8ac053b8a451194c5e111396383ae5553a7a456c4155fae14173` |
| macOS dmg | `Renomio_1.8.5_aarch64.dmg` | 4,633,009 字节（4.42 MiB） | `6e73ad453db335ea82274b94bf11a7a084530460175b99392228ad05cd1ce9c4` |
| macOS app.zip | `Renomio_1.8.5_arm64.app.zip` | 4,056,341 字节（3.87 MiB） | `f96bf9f2436b5aca0b478c63486995eacb695a6809ec813435af3a41a4934d41` |
| macOS 更新归档 | `Renomio.app.tar.gz` | 4,185,702 字节（3.99 MiB） | `45c0a1c976593071455fa2734fb4fd2a95d4fd7516a0de4e1e42431860787a7c` |
| Linux AppImage | `Renomio_1.8.5_amd64.AppImage` | 82,807,288 字节（78.97 MiB） | `0dc0a0962de78da39746180139f67eab1f2232bf557ab24d52e4629a0a31c414` |
| Linux deb | `Renomio_1.8.5_amd64.deb` | 4,440,632 字节（4.23 MiB） | `d16741dfbdfbb2ce0f6fa3245ef6f140785fc21cb0ae25708c758fcb00749284` |

Release 共 15 个资产、合计 107,919,765 字节（102.9 MiB），另含六个 `.sig`、`SHA256SUMS`（1,218 字节）与滚动 `latest.json`（2,260 字节）。六个签名已用 `release/1.8.5/verify-sigs.mjs` 离线验签全部 PASS（keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `file:` 与 `version:1.8.5` 逐字相符）。`latest.json` 同时传 Release 与 `updates`（`--clobber`），回读 HTTP 200 / 2,260 字节 / SHA-256 与本地一致，`gh api .../releases/latest` 已指 `v1.8.5`，九个下载地址（七包 + `SHA256SUMS` + `latest.json`）HEAD 全 200 且字节数与本地逐个相符。macOS 归档名仍是 `Renomio.app.tar.gz`。两个 Windows 包未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。

## CI

tag `v1.8.5` 指向 `6762836`，push 自动触发 run [51596083190](https://github.com/yunyu697/renomio/actions/runs/51596083190)。`version` / `frontend` / `backend` / `bundle-checks` / `bundle-windows` / `bundle-linux` / `bundle-macos` / `cross-os` ubuntu + windows **八个 job 全 success 一次过**（这一版 macOS 构建首轮就拿到机器，没有再出现 `steps=0` 被取消的情况）；`cross-os (macos-latest)` 只是契约用例、不产生产物，仍在排队。**取产物以各 bundle job 的 success 为准，不必等整个 run 变绿**——七个包在 `bundle-*` 三 job 全部 success 后即下载（`release\1.8.5\raw`，`gh run download` 会按 artifact 名分子目录，取件要按文件名递归找）。同一 push 顺带触发的 main 分支 run 51596055899 已 `gh run cancel`。