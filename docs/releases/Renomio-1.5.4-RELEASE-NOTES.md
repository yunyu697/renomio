# Renomio 1.5.4 — 快照可导出导入、归类模板补编号变量、设计令牌各自归位

发布日：2026-12-05 ｜ 类型：正式版补丁 ｜ 上一版：1.5.3

## 这一版改了什么

四块：快照能带出去、也能带回来；归类模板补上编号变量；设计令牌把「谁是真相」写清楚（几何归渲染实测、弹窗归官方 kit）；设计核对报告不再把未量到的项报成达标。

### 快照导出 / 导入

此前快照只进不出，换机器、备份、比对都只能连整个应用目录。现在每条快照可单独导出成 JSON，也可从 JSON 回读导入。

- **core**：新增 `snapshot::export` / `snapshot::import`。导入按「创建时间 + 条目数 + 首尾条目」判重，同内容不重复写；快照 ID 冲突或非法时自动换发，不覆盖既有快照；单文件上限 20 万条；统计以实际条目为准而不是文件里声明的数字。
- **Tauri**：`export_snapshot` / `import_snapshot` 两条命令并注册。
- **界面**：列表每条加「导出」，底部加「导入」；成功 / 重复 / 失败都有明确提示；五语种文案齐。
- **测试**：core 新增 4 条真实文件测试（往返、去重、坏文件、ID 冲突）；三皮肤 E2E 各 546 通过 0 失败。

### 归类模板编号变量 `<#>`

FEATURE-GAP 6.5 与 README 一直写着「归类模板不支持 `<#>`」，理由是「没有编号上下文」。核对后发现模板引擎 `vars.ts` 早就支持 `<#>` / `<<#>>` / `<IF:#…>`，真正缺的是没把编号上下文传进去——是没接线，不是做不到。

- `<#>` 是当前编号，语义与改名「编号」规则同名同义：按「勾选的、非目录」条目在列表里的位置连续分配，前面某行失败不跳号；
- 起始 / 步长 / 位数 / 补齐字符可配，默认 `1 / 1 / 3 / 0`（即 001、002、003）；
- `<<#>>` 支持整数四则（`<<#>+10>>`、`<<#> * 2 - 1`），结果沿用位数与补齐字符；`<IF:#…>` 条件里可引用编号；
- 负数只补数字部分（`-3`、5 位 → `-00003`，不出 `00-03` 这种怪串）；
- 哈希变量在归类模板里仍拒绝（没有内容上下文），未知变量仍逐行报「未知变量」；
- 编号口径四个输入只在模板里出现 `#` 时才显示，改任何一项立即重算预览；
- 原版的 `#0~#9` 写法不复刻：编号语义已覆盖，语法统一用本产品的 `<#>`，避免两套变量语法。
- 自测：`npm run test:movecounter` 31 条；三皮肤 E2E 各 **549 / 0**（原 548：去掉「`<#>` 被拒」的断言，加了「按 3 位补齐生成目录」与「改起始 = 10、位数 = 2 立即变 10 / 11 / 12」两条）。

### 设计令牌各自归位

上一版发现「material 基线漂移」，查两轮才定因：不是有人改坏设计稿，而是两个生成器争写同一批几何键——`design:contract` 按设计稿声明值写，`design:render` 按真实渲染量矩形回写。

- **几何归渲染实测**：`design-contract.mjs` 增 `RENDER_OWNED` 键集，整份重生成时保留上一版渲染值，只打印「保留渲染值 X（稿里声明 Y）」并写 `geometrySource`。13 处声明值与实测本就不等（例：M3 `.titlebar` 写死 56 而 `--titlebar-h:43px` 无人消费；inspector 被 flex 压矮 226→170），按「改了声明值另一个视口会更错」的结论不追平，而是记清归属。
- **弹窗按三套官方 kit 取角色令牌**：HIG Alert/3 Options 260×316 r=10 / #F6F6F6 / 38-90 投影三道；Fluent Dialog 600px r=8 / #FFFFFF / 32-64 + 0-8 投影；M3 Basic dialog r=28 / #ECE6F0（深色 #2B2930）/ Elevation 3。三份设计稿同步 `--dialog-r` / `--dialog-bg` / `--dialog-head-bg` / `--dialog-shadow`；实现层三皮肤加 `--ds-radius-` / `shadow` / `color-role-dialog(-head)`，`.dialog` 不再写死阴影。
- **核对能力补强**：`design:parity` 加颜色归一与阴影分层比较，弹窗 12 条断言；报告头改为回显每个皮肤的数据来源文件；`DEVIATIONS.md` 增至 5 条，新增 D-HIG-03 / D-FLUENT-01（深色弹窗 kit 未覆盖，回落项目 `--ds-color-surface`）。
- **报告不再自欺**：设计一致性、渲染核对、E2E 报告头统一带生成命令与本地时间；设计核对输出如实化，未量到的项不再报成达标；对账表 4.2 与快照说明不再截断。
- 验证：整份重生成除 `generatedAt` 外值零变化、幂等（sha256 `54d4d727df7c`）；`design:render` 通过（90 组 0 未达标）；`design:parity` 45 / 0。

## 验证

- `npm run build` 通过；`version:check` 5 处清单一致（1.5.4），MSI ProductVersion 同步。
- 32 个 node 守卫全部 exit=0（含 `test:movecounter` 31 / 0、`test:i18n` 25 / 0、`test:css` 0 孤儿）。
- `renomio-core` **454 / 0**（450 + 快照 4 条真实文件测试）。
- 三套皮肤完整 E2E 各 **549 / 0**，报告 `report-{hig,fluent,material}.md` 随版本提交。
- `design:parity` 45 / 0、`design:render` 通过（90 组 0 未达标）；三皮肤弹窗圆角 / 阴影 / 底色与 heads 背景均按 kit 值实测。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.5.4_x64-setup.exe` | 3,413,108 | `3F8ADE0ADD323DB9D7710DB67CD859522BB1216E885D8B5671CC826FFBE63038` |
| Windows | `Renomio_1.5.4_x64_en-US.msi` | 4,300,800 | `6895A90765EA4166CA01616B2B2214DB4182E942481339C2B668EA1D13F0C580` |
| macOS | `Renomio_1.5.4_aarch64.dmg` | 4,591,085 | `841969E4C16FB572B5064FCBD53D6F7CDB44E32D93FD07AC9DFD7BC423C0D02C` |
| macOS | `Renomio_1.5.4_aarch64.app.tar.gz` | 4,143,843 | `FFF63291AF731089FCC613FA9ABA71E0CDC2D18340E099E859ED6D5F2938A368` |
| macOS | `Renomio_1.5.4_arm64.app.zip` | 4,016,021 | `6E4F97F92CAF0E304B1CECF614603879F03651B88552025DF4C428FCCC77C9FF` |
| Linux | `Renomio_1.5.4_amd64.AppImage` | 87,857,656 | `CBB6D3948203A2A99C05CCF90A17101769F468E5EF803CC11216FF30D7BB4D89` |
| Linux | `Renomio_1.5.4_amd64.deb` | 4,394,114 | `3BB832A8C1A71D6623EFB18ECB3690D3A8396E59033DA9DE251C741F355EC988` |
| 更新清单 | `latest.json` | 2,078 | `C8528AD9AF5A4A2E0C1919306C1289354E7184E913F4556DD63D608CFD9A474F` |

- 全部由 tag CI `47475904495` 构建（10 个 job 全 success），`SHA256SUMS` 14 行逐条核对一致。
- 六个 `.sig` 用 `tauri.conf.json` 里的公钥离线复核，**文件签名与全局签名 6/6 通过**，keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `1.5.4` 与实际文件名；macOS 更新归档改名后以 `--app-version 1.5.4` 重签。
- GitHub Release `v1.5.4` 共 **15 个资产**（7 包 + 6 签名 + `latest.json` + `SHA256SUMS`），已标记 latest；`latest.json` 同时覆盖到滚动 channel release `updates`，回读 version `1.5.4`、字节哈希与本地逐字节一致。
- 本机（MS-7B18）签名预检构建：NSIS 3,395,200 / MSI 4,272,128，`test:bundle` 全过；与 CI 字节不同属正常，两者各带自己的 `.sig`。

## 边界

- 快照导入是「合并」不是「替换」：同内容判重、ID 冲突换发，不会删掉你现有的快照；单文件 20 万条是防呆上限，超过会直接报错而不是截断。
- 编号变量只对归类移动生效；哈希变量在归类模板里没有内容上下文，仍拒绝。
- 几何键的「声明值 ≠ 实测值」是渲染事实，不是待修缺陷；要改动线只能改设计稿布局，不能把声明值改成实测值——换视口会更错。
- HIG / Fluent 深色弹窗在官方 kit 里没有对应节点，回落项目 surface 并登记为 D-HIG-03 / D-FLUENT-01，不等于完全对齐。
- Windows 安装包仍未做 Authenticode 代码签名，SmartScreen 会提示未知发布者；updater `.sig` 已验签。
- macOS 仍为 ad-hoc 签名、不公证，首次打开需右键打开或放行 Gatekeeper。
