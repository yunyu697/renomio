# Renomio 1.7.9

1.7.8 补的是「读到控件时它叫什么」。这一版回到「做完一件事，读屏听见了什么」——**一次加多个目录、其中一部分文件已经在列表里时，最终留在屏上的那句话说了几件事**。

`addPaths` 过去按「已存在 N 项」「已添加 M 个对象」分两次弹提示，而提示条只有一个槽位，后写的直接替换先写的；紧接着自动跑的重复扫描又播一条「发现 K 组疑似重复」，把加入结果整条顶掉。实测一次加进「1 个已存在 + 1 个新文件」后，屏上只剩 `已添加 1 个对象`，那 1 项为什么没进来完全丢失；再等一步，连这句也被重复扫描的结论替换。

另外，提示条的播报区一直没有 `aria-atomic`，一句里出现两个数字时读屏可能只念变化的那一段。

## 本版修正

- **一次操作的多结果合成一句**。新增 / 已存在 / 扫描截断 / 读取告警按「；」拼成一句，提示条的严重级取其中最高的那个，不再分条覆盖。
- **附带结论不抢主结果**。重复扫描这类后台顺带得出的结论改为接在当前提示条后面（新增 `appendToast`），而不是另起一条把主结果挤掉。
- **播报区改成整句朗读**。`role="status"` 容器补 `aria-atomic="true"`。

本版无视觉变化：提示条外观、位置、停留时长一处未动，只改了它说什么、说几句。

## 验收

- 三皮肤 E2E：hig / fluent / material 各 **657 通过 / 0 失败**（比 1.7.8 多 3 条判据；判据先行时 hig 654 通过 / 3 失败，读数 `{"text":"发现 1 组疑似重复（仅列出，未删除文件）","atomic":null,"live":"polite"}`——抓到的正是「加入结果被重复扫描顶掉」）。
- 测试基础设施：mock 的目录选择过去固定返回同一路径、`scan_paths` 对解析不出的路径回落成「全部文件」，所以「一次选多个目录」这条路径从未被验证过。本版给它加了两个默认不启用的开关（`dirPicks` / `dirMap`），既有用例零改动。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。
- 未覆盖：NVDA / 讲述人实听一次加多目录的播报节奏未做；跨目录同名文件的冲突播报未验。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.7.9_x64-setup.exe` | 3446516 | `e64a846c7d59054a4deca39b867e80c8e0ab3e6bf7e5a0049a4785a9653990e5` |
| Windows | `Renomio_1.7.9_x64_en-US.msi` | 4333568 | `f0bbd5e44b41856437a8c84429c34c7f3160a2801250acf01648c408a6209dd9` |
| macOS (arm64) | `Renomio_1.7.9_aarch64.dmg` | 4630586 | `ac688f63232df1c083101bd77c63c893bff64e94dc5f21189e67fe46bce2ab0e` |
| macOS (arm64) | `Renomio.app.tar.gz`（1.7.9） | 4181880 | `4ea9ba10d08f3263ef322f44b90d67e03fbc41733d13256eb71b751a4c60fef1` |
| macOS (arm64) | `Renomio_1.7.9_arm64.app.zip` | 4053949 | `a24b6b062271d2e5d5c0d09c2ddeef86da60aaf3b2e615a7710035a43d67491a` |
| Linux | `Renomio_1.7.9_amd64.AppImage` | 82807288 | `761bf293ea4b2b412f22f9f5b294f2a353af7e9286a564f108cc52be8ff8b02b` |
| Linux | `Renomio_1.7.9_amd64.deb` | 4436502 | `f87f7184f6d1ed919ae5cc9de671b1bd00d5cfaf38ce2224559d244ed34e141e` |

产物取自 tag CI run `51493020197`（11 个 job 全 success，`bundle-macos` 正常分到机器）；`SHA256SUMS` 14 行 1,296 B，六个 `.sig` 离线验签 6/6（keyid `a1d8edb60bbc50fd`），`latest.json` 2,211 B 已指向本版三个平台。

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。
