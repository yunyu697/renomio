# Renomio 1.8.2

1.8.0 与 1.8.1 量的都是「开关」——有没有名字、名字能不能区分。这一版量另一类控件：界面上到处是**几选一**的分段控件（界面风格、主题、配色方案、冲突策略、规则编辑器里十来处方式选择、属性写回的四行、时间方式、文本页的编码/内容），它们全是一排 `<span onClick>`，选中态只写在 `.on` 这个类上。

结果是两头都断：读屏听到的是几个孤立词，听不出「这是几选一」，也不知道当前选了哪个；键盘用户按 Tab 根本进不到组里，主题因此**只能用鼠标切**。

## 本版修正

- **分段单选组统一语义（A-82）**。新增 `app/src/components/RadioGroup.ts`：容器 `role="radiogroup"` + `aria-label`，子项 `role="radio"` + `aria-checked`；整组只占一个 Tab 位（选中的那项 `tabIndex=0`、其余 `-1`），组内用方向键 / Home / End 移动并即时选中。焦点环不另写样式，复用 `app.css` 已有的 `[tabindex]:focus-visible` 规则。
- **一处组件覆盖 12 组**：设置外观页三组（界面风格 / 主题 / 调色板）、预览对话框冲突策略、规则编辑器 13 处 `<Seg>`（组名取所在字段的标签，新增 `FieldLabelContext`；删除方式的两行「位置 / 内容」与扩展名「大小写」三处不在字段里，显式给组名）、属性写回四行（抽成一处 `attrRow`）、时间更多方式、归类依据与日期精度、文本页「编码 / 内容」。
- **调色板从按钮改成单选**：过去是 `button aria-pressed` 塞在 `radiogroup` 里，容器与子项角色自相矛盾。
- **五语种补 4 个键**：`ops.moveKind`、`ops.dateGranularity`、`f.modePos`、`f.modeContent`。
- **E2E 补 6 条同族判据**：外观页三组结构 + 方向键移动、属性写回四行、时间更多方式、规则编辑器现场、文本页，共用同一段扫描（容器角色与名字、子项角色与选中态、组内恰一个选中、恰一个在 Tab 序里）。

本版无视觉变化：布局、颜色、间距一字未动。唯一能被摸到的差异是 **Tab 序**——整组一个 Tab 位、组内用方向键，这是 radio group 的惯例（此前每个可点项都不是 Tab 目标，整组直接跳过）。

## 已知边界

- 组名沿用原有可见文案（例如时间方式那一组的名字是「时间属性」、调色板是「配色方案」），没有为了读屏另造新词。
- 预览对话框的冲突策略组只由既有交互用例点过，未纳入结构扫描。
- NVDA / 讲述人**实听**仍未做：本版证据是 DOM 属性 + 真机 UIA 读数 + E2E，三者都不等于「真的听了一遍」。
- UIA 读数只在 MS-7B18 单机做过，Windows 10 未复验。

## 验收

- 判据先行（1.8.1 源码 + 同一份 E2E）：**659 通过 / 3 失败**——界面风格组 3 个子项 `tabbable=0`、`noKey=3`；主题组 `role=null`、无名；配色方案组 `radios=0`（子项是按钮）；规则编辑器 `ext-mode` 与删除方式第二行 `role=null`；键盘面主题项聚焦失败、按 → 无反应。
- 真机 UIA 读数（本版本地 exe，MS-7B18）：**39 个开关 + 48 个字段，无名 0、同名 0**。字段比 1.8.1 的 35 多 13，多出来的正是新暴露的 `RadioButton`（名字是「Apple HIG / 浅色 / 石墨 · light / 全部 / 仅第 N 处」这类档位文案）；开关从 45 降到 39 是同一件事的另一面——调色板 6 张卡过去是 `button aria-pressed`，UIA 当开关读。
- 三皮肤 E2E：hig / fluent / material 各 **665 通过 / 0 失败**（1.8.1 基线 659，新增 6 条判据）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过；`npx tsc --noEmit` 无输出。

## 产物（tag `v1.8.2`，CI run [51535387672](https://github.com/yunyu697/renomio/actions/runs/51535387672)）

| 平台 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.8.2_x64-setup.exe` | 3,447,726 字节（3.29 MiB） | `aa45e23da341c50e206e0eca3276e5466080940034d3fad98045c36826d16aae` |
| Windows MSI | `Renomio_1.8.2_x64_en-US.msi` | 4,333,568 字节（4.13 MiB） | `c74b8787dae97325362d404f5d911f281877fa2a1d77f9a14e6ed9c794ef11a3` |
| macOS dmg | `Renomio_1.8.2_aarch64.dmg` | 4,630,682 字节（4.42 MiB） | `29a11bc8481da0bd03023e59e3c376fc5e939ab384a5bfddc4ae20f378661943` |
| macOS app.zip | `Renomio_1.8.2_arm64.app.zip` | 4,054,159 字节（3.87 MiB） | `ea39d6d8be4e46279f7b59d23438f9859adc173cb2860f850dda33e16882ea9d` |
| macOS 更新归档 | `Renomio.app.tar.gz` | 4,182,536 字节（3.99 MiB） | `61f6b9205fe84d1b3d27302a4cf0f5536b8eed5cee170fc518d790f7e5674425` |
| Linux AppImage | `Renomio_1.8.2_amd64.AppImage` | 82,803,192 字节（78.97 MiB） | `2050714fd01381cc602ce28bd4014a3ecacd95d02a29db4e47f2d22f36445e38` |
| Linux deb | `Renomio_1.8.2_amd64.deb` | 4,439,070 字节（4.23 MiB） | `54563b6a8b997b167aacb2a7d53589451352f95ebc6372db96a2ed415b31b12e` |

Release 共 15 个资产、合计 107,896,911 字节（102.9 MiB），另含六个 `.sig`、`SHA256SUMS`（1,218 字节）与滚动 `latest.json`（2,164 字节）。六个签名已用 `release/1.8.2/verify-sigs.mjs` 离线验签全部 PASS（keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `file:` 与 `version:1.8.2` 逐字相符）。macOS 归档名仍是 `Renomio.app.tar.gz`（客户端自己挂载 dmg，更新清单只指 dmg）。两个 Windows 包未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。

## CI

tag `v1.8.2` 指向 `6791578`，push 自动触发 run [51535387672](https://github.com/yunyu697/renomio/actions/runs/51535387672)（十 job）。首轮 `cross-os (macos-latest)` 排队 15m02s、`steps=0` 即被取消（上游 macOS arm64 runner 容量不足，见 DP-33，与本版代码无关），`gh run rerun --failed` 第一次重排队就拿到机器、30 秒 success，run 最终**十 job 全 success**：`version` / `frontend` / `backend` / `bundle-checks` / `bundle-windows` / `bundle-macos` / `bundle-linux` / `cross-os`（ubuntu / windows / macos）。产物统一取自这个 run（`release/1.8.2/raw` 16 文件，含 `renomio-linux-smoke` 的两张冒烟截图与 `appimage-run.log`）。同一 push 顺带触发的 main 分支 run 51535360965 已 `gh run cancel`，不作为产物来源。