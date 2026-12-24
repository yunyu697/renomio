# Renomio 1.7.8

1.7.6 与 1.7.7 补的都是「事情发生的那一刻读屏听见什么」。这一版补更靠前的一步：**读到设置页上某个开关或下拉时，它叫什么、是干什么的**。

设置页六页签的所有行都由同一个 `Row` 组件渲染，标题与说明是纯 `div`，与控件没有任何关联；开关是一个空的 `span role="switch"`，五个下拉也没有名字。结果是整页二十多个开关在读屏里全是「开关，关」「开关，开」，下拉只能念出当前选中项，旁边那行解释一个字都读不到。

## 本版修正

- **开关念得出名字**。`Row` 用 `useId()` 为标题生成 id，行内控件通过 `aria-labelledby` 指向它。
- **下拉连说明一起念**。有说明行的控件同时挂 `aria-describedby`，指向同一行的那段解释。
- **命名只落在说不出名字的控件上**。只对原生 `select` / `input` / `textarea` 与 `switch` / `slider` / `spinbutton` / `combobox` 角色注入；分段控件与盘面卡片的选项自带可见文本，一概不动（否则三个选项会被念成同一个标题），已带 `aria-label` 的元素同样跳过。
- 自绘开关不是原生元素、拿不到属性注入，改为从所在行认领同一对 id。

本版无视觉变化：行距、配色、控件尺寸一处未动，只加了看不见的关联属性。

## 验收

- 三皮肤 E2E：hig / fluent / material 各 **654 通过 / 0 失败**（比 1.7.7 多 3 条判据；判据先行时 hig 651 通过 / 3 失败，读数 `unnamedSwitch:["?","?","switch-replace-invalid","switch-skip-system-hidden","switch-always-admin"]`、`unnamedSelect:5`、`noHintWired:8` 与源码一致才动代码）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
- 未覆盖：设置页还没有就地校验错误，因此未接 `aria-errormessage`；分段控件与盘面卡片的命名只靠可见文本，分组语义未验证；NVDA / 讲述人实听设置页朗读顺序未做。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.7.8_x64-setup.exe` | 3447160 | `a568dc6857242aad528f02d54b6cc0895d4c2fbf072a17a98d7b5c590ec71d86` |
| Windows | `Renomio_1.7.8_x64_en-US.msi` | 4333568 | `d06576a7d4dfd26bfa2203fcf264ce28b614db862c8a025a271dd4adc50f1e0c` |
| macOS (arm64) | `Renomio_1.7.8_aarch64.dmg` | 4628223 | `565a05c5a2cf3ca3fdeb1e494bd614144b921ff96bd18135501fe489ce724e7b` |
| macOS (arm64) | `Renomio_1.7.8_aarch64.app.tar.gz` | 4180742 | `d95b770bbd328013bbde55f3b470dc5c93ce20d5b64c774f728fd50264e8be4c` |
| macOS (arm64) | `Renomio_1.7.8_arm64.app.zip` | 4052975 | `640c574cb4890c286b02bad42fe08f15a0c3ceddce5c0cd43024e6c2bfe88b23` |
| Linux | `Renomio_1.7.8_amd64.AppImage` | 82807288 | `00640e4fb9fe9e45830d04e4973fd8aecbe9dfba1296818464c9e84678942a30` |
| Linux | `Renomio_1.7.8_amd64.deb` | 4437058 | `e60be545b0ac4b7092e360165fd6cc49dbdf82d41d709d74d078fa491b55bec5` |

产物取自 tag CI run `51484171174`（一次跑通，`bundle-macos` 正常分到机器）；`SHA256SUMS` 14 行 1,324 B，六个 `.sig` 离线验签 6/6（keyid `a1d8edb60bbc50fd`）。

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。
