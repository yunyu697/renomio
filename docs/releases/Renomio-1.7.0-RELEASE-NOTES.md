# Renomio 1.7.0

1.7.0 接 1.6.10，继续修拖拽：上一版修的是文件行的拖拽，这一版修的是**右侧规则链的拖拽**。规则卡用的是浏览器原生拖放，和文件行的实现完全不同，所以上一版修过的三件事在这里原样存在。

## 本版修正

- **手在卡上抖一下，落点不再消失**。此前指针从卡面移到卡内的文字上时，浏览器会认为「离开这张卡」，落点高亮被清掉。现在只有真正离开这张卡才收。
- **拖到自己这张卡上不再亮落点**。此前把卡拖回原位，这张卡自己也亮成落点，松手却什么都不发生。现在落点等于被拖的卡时不给高亮，卡本身仍保持变淡。
- **卡与卡之间的缝隙里也有落点**。三张卡之间各有 6px 缝隙，指针落进缝里时落点整块消失，连续拖过三张卡会闪两次。现在缝隙归到最近的那张卡，且在缝隙里松手也按这个落点落位——不再出现「亮着落点、松手却取消」。

## 验收

- 三皮肤 E2E：hig / fluent / material 各 **624 通过 / 0 失败**（比 1.6.10 多 3 条判据；判据先行时 621 通过 / 3 失败，红过才修）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过。

## 产物

| 平台 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| Windows | `Renomio_1.7.0_x64-setup.exe` | 3441481 | `d55c17f16840377c00f7b89f67cbc74796bae17110439fa3a4388558c358d154` |
| Windows | `Renomio_1.7.0_x64_en-US.msi` | 4333568 | `2f5e92bbf00660078f3c31940258ab3c301285365550e4473302e19c5039d0af` |
| macOS (arm64) | `Renomio_1.7.0_aarch64.dmg` | 4626296 | `28f015106054ea81e26d65a63eea47a3b0f170a5cda3acec8ddc5b39e0fc59a8` |
| macOS (arm64) | `Renomio_1.7.0_aarch64.app.tar.gz` | 4178621 | `5a863ee8f096e668546aa3763517c8d7b535b59bd213321539e3ef2cf7e602f4` |
| macOS (arm64) | `Renomio_1.7.0_arm64.app.zip` | 4050310 | `5919dfc5b1f5d66c1d51f1e6ff79212c741f2c103e2054b6874b32697b40465e` |
| Linux | `Renomio_1.7.0_amd64.AppImage` | 82803192 | `8d0acdb855ae84414a291e5b5ca83b55e09dd711c5ad011f49af6b5350a5d104` |
| Linux | `Renomio_1.7.0_amd64.deb` | 4435312 | `6a8226ab774c810c9abc76cf02beb5b414bdd38ad3e6f9cd4e1494b13b70489f` |

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。
