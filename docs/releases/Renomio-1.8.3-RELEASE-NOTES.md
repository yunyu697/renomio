# Renomio 1.8.3

1.8.0～1.8.2 量的全是开关和「几选一」，可规则编辑器里还有一类控件从没进过尺子：**下拉框**。

全站 13 个下拉，设置窗 5 个由 `Drawer` 自动命名、文本页 2 个被 `<label>` 包着，剩下 5 个在规则编辑器的 `Field` 里。`Field` 只渲染一个裸 `<label>`，既不 `htmlFor` 也不包裹控件；下拉框又没有 placeholder 可退，读屏念出来是「组合框，NFC」，用户听不出这是「分组依据」还是「写回变量」。编号规则更糟：8 个控件里 6 个完全没有名字。

## 本版修正

- **字段标签与控件关联（A-83）**。`RuleEditor.tsx` 的 `Field` 给标签补 `id`，新增 `FieldIdContext` 与递归注入 `injectFieldIds()`：原生 `select` / `input` / `textarea` 直接补 `aria-labelledby`（已有 `aria-label` / `aria-labelledby` 的不覆盖），自绘的 `TextInput` / `NumberInput` 从 context 认领。`FieldLabelContext` 的值类型不动，`Seg` 的组名照旧。
- **一处改动覆盖 5 个下拉 + 编号编辑区全部 8 个控件**：编码转换的「转换方式」、中文内码的「内码方式」、按元数据取名的「字段」、编号的「计数分组」「序号写入变量」，以及「始于 / 增量 / 位数 / 补位字符 / 编号表达式 / 排除列表」。
- **E2E 补 5 条同族判据**，共用 `fieldNameScan()`：控件名字只认 `aria-label` / `aria-labelledby` / `el.labels`，**placeholder 只算弱名、不算合格**——「能念出半个词」从此不再骗过读数。

本版无视觉变化：布局、颜色、间距一字未动，只多了读屏才用得上的属性。

## 已知边界

- 真机读数的规则编辑器现场仍是「替换规则 ＋ 四种规则各一条」：编辑区同时只开一张，脚本改为逐条加、逐条点开读。
- NVDA / 讲述人**实听**仍未做：本版证据是 DOM 属性 + 真机 UIA 读数 + E2E，三者都不等于「真的听了一遍」。
- 各对话框（设置内的确认、更新、批量执行）里 `Edit` 的名字仍未逐条取。
- UIA 读数只在 MS-7B18 单机做过，Windows 10 未复验。

## 验收

- 判据先行（1.8.2 源码 + 同一份 E2E）：**666 通过 / 4 失败**——编码转换 `encoding-mode`、中文内码 `codepage-mode`、元数据 `meta-field` 三个下拉 `name=""`；编号规则 8 个控件里 6 个完全无名、2 个只靠 placeholder；同轮文本页那条见绿（判据不是恒红）。
- 真机 UIA 读数（本版本地 exe，MS-7B18）：**118 个开关 + 82 个字段，无名 0、同名 0**；五个下拉分别念出 `计数分组` / `序号写入变量` / `字段` / `转换方式` / `内码方式`。
- 三皮肤 E2E：hig / fluent / material 各 **670 通过 / 0 失败**（1.8.2 基线 665，新增 5 条判据）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过；`npx tsc --noEmit` 无输出。

## 产物（tag `v1.8.3`，CI run [51547097999](https://github.com/yunyu697/renomio/actions/runs/51547097999)）

| 平台 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.8.3_x64-setup.exe` | 3,445,459 字节（3.29 MiB） | `344e47e6946ecd81d208cfb0efbfef1387b6ed7894d53819aefad9e7a742c83d` |
| Windows MSI | `Renomio_1.8.3_x64_en-US.msi` | 4,337,664 字节（4.14 MiB） | `1998a354ea2c4faf63046d991a3fe03032b54386cfc6a441ce50ebd8bdbe7118` |
| macOS dmg | `Renomio_1.8.3_aarch64.dmg` | 4,627,814 字节（4.41 MiB） | `93af584b774e4c7fb44bbd6be87d88a8693949907e924d81bccb23fb362fecda` |
| macOS app.zip | `Renomio_1.8.3_arm64.app.zip` | 4,053,186 字节（3.87 MiB） | `444a8b97fed198fa54daab33ef196664832c5cceca8af63a67842f920101e432` |
| macOS 更新归档 | `Renomio.app.tar.gz` | 4,181,013 字节（3.99 MiB） | `f5fd2cf16582ac73da53faf035d44518a3381823c3a0ab978d6fbda2347dc012` |
| Linux AppImage | `Renomio_1.8.3_amd64.AppImage` | 82,807,288 字节（78.97 MiB） | `b84355a68b69b5c52249094b1e65ea2e58001b54c7816d0a7bfcc7d571b83560` |
| Linux deb | `Renomio_1.8.3_amd64.deb` | 4,439,260 字节（4.23 MiB） | `0663895ccac4c6c2e40badef9db0405bb7a7f34df05ff75b826d2708b777a960` |

Release 共 15 个资产、合计 107,897,724 字节（102.9 MiB），另含六个 `.sig`、`SHA256SUMS`（1,218 字节）与滚动 `latest.json`（2,226 字节）。六个签名已用 `release/1.8.3/verify-sigs.mjs` 离线验签全部 PASS（keyid `a1d8edb60bbc50fd`，trusted comment 绑定 `file:` 与 `version:1.8.3` 逐字相符）。macOS 归档名仍是 `Renomio.app.tar.gz`。两个 Windows 包未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。

## CI

tag `v1.8.3` 指向 `e22220c`，push 自动触发 run [51547097999](https://github.com/yunyu697/renomio/actions/runs/51547097999)，**十 job 一次全 success**（14m21s）：`version` / `frontend` / `backend` / `bundle-checks` / `bundle-windows` / `bundle-macos` / `bundle-linux` / `cross-os`（ubuntu / windows / macos），本轮没有出现 macOS 排队被取消。产物统一取自这个 run（`release/1.8.3/raw` 21 文件）。注意：`renomio-macos-arm64` 的 artifact 是 run 跑到 09:54 才创建的（windows / linux 在 08:41 就已上传），**必须等整个 run 结束再下载**，早下会缺 macOS 五个包。同一 push 顺带触发的 main 分支 run 51547064829 已 `gh run cancel`，不作为产物来源。