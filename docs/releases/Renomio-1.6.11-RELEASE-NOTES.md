# Renomio 1.6.11

1.6.11 接 1.6.10，继续修拖拽：上一版修的是文件行的拖拽，这一版修的是**右侧规则链的拖拽**。规则卡用的是浏览器原生拖放，和文件行的实现完全不同，所以上一版修过的三件事在这里原样存在。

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
| Windows | `Renomio_1.6.11_x64-setup.exe` | 待 CI | 待 CI |
| Windows | `Renomio_1.6.11_x64_en-US.msi` | 待 CI | 待 CI |
| macOS (arm64) | `Renomio_1.6.11_aarch64.dmg` | 待 CI | 待 CI |
| macOS (arm64) | `Renomio_1.6.11_aarch64.app.tar.gz` | 待 CI | 待 CI |
| macOS (arm64) | `Renomio_1.6.11_arm64.app.zip` | 待 CI | 待 CI |
| Linux | `Renomio_1.6.11_amd64.AppImage` | 待 CI | 待 CI |
| Linux | `Renomio_1.6.11_amd64.deb` | 待 CI | 待 CI |

两个 Windows 包均未做 Authenticode 代码签名，首次运行 SmartScreen 会提示未知发布者。
