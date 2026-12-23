# Renomio 1.7.2

1.7.2 补的是**换序之后的下一句话**：东西能挪了，但读屏和帮助页还不知道「这是第几项」和「这些键能用」。

1.7.1 让 `Alt+↑ / Alt+↓` 在规则卡和文件行上都生效，并且换了会播报。但还有三处空白：读屏聚焦一张规则卡或一行文件时不会说它在第几位；信息抽屉的「快捷键」页签只列了 6 条可改键的全局快捷键，列表里那些键一条都没写；行首手柄的提示也还停在「拖动排序 / 右键上移下移」。

## 本版修正

- **规则卡会说自己排第几**。卡片是按钮语义，`aria-posinset / aria-setsize` 对按钮不生效，所以位置改拼进 `aria-label`：「替换 · 旧词 → 新词 · 第 2 项 / 共 5 项」。换序之后这个数字随重排一起更新，不是打开那一刻的旧值。
- **表格行会说自己排第几**。文件表补上 `aria-rowcount（含表头行）` 与 `aria-rowindex`（表头是第 1 行，数据行从第 2 行起）。虚拟滚动裁掉的行仍然报真实行号，滚回去也不会跳号。
- **快捷键页签新增「列表与规则卡内」**。列出 `Space`（勾选当前行）、`F2`（改名）、`Delete`（移除选中项）、`Alt+↑ / Alt+↓`（换序，焦点跟随）、`Enter`（展开 / 收起规则卡），并标明这一组固定不可改键。上面那 6 条可录制、可恢复默认的全局快捷键不变。
- **行首手柄提示补全换序键**。由「拖动行首手柄调整顺序；也可右键选择上移/下移」改为「……或按 Alt+↑ / Alt+↓ 换序」，五语言同步。

## 验收

- 三皮肤 E2E：hig / fluent / material 各 **634 通过 / 0 失败**（比 1.7.1 多 4 条判据；判据先行时 630 通过 / 4 失败，四条读数与探针完全一致才动代码）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.7.2_x64-setup.exe` | 3445574 | `ddbab7a24302e0568a20c39cc94a69821306671eb78114f48277d3db04dff23c` |
| Windows | `Renomio_1.7.2_x64_en-US.msi` | 4333568 | `86e846ab2121d238c4a8d4a4b3a3bb4dd57b2330f341981042404e3ecad3ec56` |
| macOS (arm64) | `Renomio_1.7.2_aarch64.dmg` | 4628793 | `1f3e8b6ae0f8b3fd0c94032be3c69833d4558f9b3fb642895f7082b883aec9f5` |
| macOS (arm64) | `Renomio_1.7.2_aarch64.app.tar.gz` | 4180743 | `dc35c05a04f6e3c7a8c0fd619acc59ccb0f037d06c45ebdc509f37688052257e` |
| macOS (arm64) | `Renomio_1.7.2_arm64.app.zip` | 4052677 | `82e9755137e35734c1af0a604d2923f920bdb507b7b0353d7b5c9fe25d67f1fe` |
| Linux | `Renomio_1.7.2_amd64.AppImage` | 82807288 | `242a3ff6b422b327016d9eba0f54e5b5d8d0205505a0d4bdb61d50767c996233` |
| Linux | `Renomio_1.7.2_amd64.deb` | 4437180 | `550817389b15192f91879a55e97a3575f7c1b2ac99f999ef50b972d492832e89` |

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。
