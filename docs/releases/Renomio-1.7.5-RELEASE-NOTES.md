# Renomio 1.7.5

1.7.5 补的是**字段出错时那一层语义**：前面几个版本依次量过「表格说了什么」（第几行、第几列、按哪列排）和「菜单说了什么」（选的是哪一项、下面还有没有菜单），但规则编辑器里那句红字一直只给人眼看——读屏用户把规则改坏，界面上多了一行警告，耳边什么都没有。

同一段问法搬到校验态上就露出三个洞：错误文案是普通 `div`，没有角色也没有 live region，出现时不会播报；出错的是哪一格没人说，规则卡里几十个输入全是「正常」；原因和字段也断着，读屏停在「查找内容」上只念标签与当前值，听不到为什么这格不行。

## 本版修正

- **错误出现即播报**。规则不成立时那段红字带 `role="alert"`，文案随每次校验结果变化播报，不再需要用户自己逐格去找哪里变红了。
- **出错字段标出来**。文本、数字、映射表与脚本的多行输入在规则非法时统一标 `aria-invalid="true"`；规则改回合法后，`aria-invalid` 与 `aria-describedby` 一起撤掉，不留「这格一直坏着」的假状态。
- **原因挂在字段上**。错误文案有稳定 id，输入控件用 `aria-describedby` 回指，读屏停在字段上就能听到原因，不必先跳到提示行。

## 验收

- 三皮肤 E2E：hig / fluent / material 各 **644 通过 / 0 失败**（比 1.7.4 多 4 条判据：三条正向 + 一条「恢复合法后属性清空」的反证；判据先行时 hig 641 通过 / 3 失败，读数 `errRole:"" / errLive:"" / invalid:0 / descCount:0 / descResolves:false` 与源码一致才动代码）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
- 本版无视觉变化：红字的位置、颜色、间距与规则卡几何一处未动，只加了看不见的属性。
- 未覆盖：`select` 枚举字段未接入 `aria-describedby`（取值来自固定选项，当前不会触发校验错误）；NVDA / 讲述人实听 `role="alert"` 的播报时机未做。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.7.5_x64-setup.exe` | 3445083 | `c1844aabd6afa7797ac22d2a39f528aeeb738d526cfc6ce0a496c0dd5880e2ac` |
| Windows | `Renomio_1.7.5_x64_en-US.msi` | 4337664 | `c218a973a1e0ac4530673051f204f3248d1434142f2ec751a4868614777c68a1` |
| macOS (arm64) | `Renomio_1.7.5_aarch64.dmg` | 4629359 | `9b1988564be34fbd10047e01b152b7bc0f7fe0822571f2cfe4522c1edc6dbd54` |
| macOS (arm64) | `Renomio_1.7.5_aarch64.app.tar.gz` | 4181031 | `e77c55bed8a574e93bd8d453462895d0b94f48558b7875a5066d01b0bd7f508e` |
| macOS (arm64) | `Renomio_1.7.5_arm64.app.zip` | 4052857 | `e59a7375dab8f7bccdb2a69a7d57b0b9a7df44de5db5d4268971bb73a904e306` |
| Linux | `Renomio_1.7.5_amd64.AppImage` | 82807288 | `53ef775427afc7803e0e69fd656fd655715b566487fe9d491f727184daf6f36e` |
| Linux | `Renomio_1.7.5_amd64.deb` | 4437246 | `b24cf853a87abf21e7d75eb864e2216e87872c37a9df5a0facf265a3c44883be` |

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。
