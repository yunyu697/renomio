# Renomio 1.4.2 — 焦点竖线贴合面板、渐隐两端更软；macOS 更新通道修复

发布日：2026-12-01 ｜ 类型：正式版补丁 ｜ 上一版：1.4.1

## 这一版改了什么

两件事：规则链浮层的焦点竖线观感收口；以及 1.4.1 暴露出来的 macOS 更新被拒问题。

### 焦点竖线：贴死面板左缘，两端渐隐拉长

1.4.1 里那条 2px 强调竖线画在面板左缘外 3px 处，中间留着一道窗口背景色的缝，看起来是「一条线 + 一块板」两个东西。现在竖线左边距等于线宽（2px），右缘正好落在面板边缘上，间距 0，读作面板自己的一条亮边。

两端的竖向淡出也一并拉长：原来是短渐变（10% / 14% / 12% 起淡），观感像一根「有硬头的线」；现在三处比例统一拉长到约四分之一高度，两端落到完全透明：

| 位置 | 参数 | 1.4.1 | 1.4.2 |
| --- | --- | --- | --- |
| 收起态提示线 | `cueMaskStops` | 12% / 88% | 24% / 76% |
| 展开态竖线 | `lineMaskStops` | 10% / 90% | 22% / 78% |
| 展开态侧向渐隐 | `fadeMaskStops` | 14% / 86% | 26% / 74% |
| 竖线左边距 | `lineOffsetX` | 3px | 2px（= `lineWidth`，无缝） |

数值只写在 `app/design/rules-peek.tokens.json`（升到 v5），样式与 e2e 期望值都从这份文件读，用例里没有字面量。

### macOS 更新被拒

1.4.1 首次发布时，macOS 上的 1.4.0 客户端报「清单里的安装包文件名（`Renomio.app.tar.gz`）与版本 1.4.1 不一致，已拒绝」：客户端要求清单资产名里出现版本号，而 Tauri 给 macOS 更新归档的固定命名不带版本。

服务端已经改名重签（`Renomio_1.4.1_aarch64.app.tar.gz`，字节不变）把当次救回来；这一版再把判定放宽成白名单：`Renomio.app.tar.gz` 这类 Tauri 固定名允许通过，真正的版本绑定继续由签名 trusted comment 的 `version:` 承担，旧包名照样被拒（新增单测 `asset_name_binding_accepts_versioned_and_mac_archive`）。

## 验证

三套皮肤各跑一遍完整 E2E，全部通过：

- HIG：**490 通过 / 0 失败**
- Fluent 2：**490 通过 / 0 失败**
- Material 3：**490 通过 / 0 失败**

同视口实测（窗口 1272×800，展开态）：竖线 `left = -2px`、宽 2px（右缘与面板左缘重合，间距 0）；`::before` mask 为 `transparent 0 → #000 22% → #000 78% → transparent 100%`，`::after` 为 `26% / 74%`，收起态提示线为 `24% / 76%`。`design:parity` **33 项通过 / 0 项不一致**，令牌校验 69 个通过。

## 产物

三平台包由 tag CI `46556091819` 构建（十个 job 全绿），连同 `.sig`、`SHA256SUMS`、`latest.json` 与本文共 16 个资产进入 `v1.4.2` Release 并标记 latest：

| 平台 | 文件 | 大小 | SHA-256 |
| --- | --- | --- | --- |
| Windows NSIS | `Renomio_1.4.2_x64-setup.exe` | 3,399,299 | `793DD740B5C35B8AF87E3C365DC574980B6B9A8CD4FDCD93D345E1134A8A89E3` |
| Windows MSI | `Renomio_1.4.2_x64_en-US.msi` | 4,284,416 | `2312B45786B3AA39E7C7158FA24838B6F6BB11948C7CA077033F8F72D64BE6D2` |
| macOS 更新归档 | `Renomio_1.4.2_aarch64.app.tar.gz` | 4,125,423 | `37987F0D00CEFB31D215E356609D959E84D9957D30B7F0033C9510E93EB9ABEA` |
| macOS dmg | `Renomio_1.4.2_aarch64.dmg` | 4,571,007 | `267F990DFFB12CDB21A7DC37B2898F9C5FE57508192A4F705B5BD7CDD020041D` |
| macOS zip | `Renomio_1.4.2_arm64.app.zip` | 3,997,622 | `7CA1BD7F46B0099CDCC3FAD05F37F7F9B433ADB683EE2DEFDB6DD1C9F78FB139` |
| Linux AppImage | `Renomio_1.4.2_amd64.AppImage` | 87,849,464 | `9C605347FC042D6D4C3BC9D9A988F2B6AC0C2E17CE78E648BAB984F7A8877C7A` |
| Linux deb | `Renomio_1.4.2_amd64.deb` | 4,382,596 | `CA6E2FAB0A0805A7BA31293253DEAB965818CED3D166714C2AD60D32C2BB1CAB` |

macOS 的更新归档 CI 仍产出固定名 `Renomio.app.tar.gz`，上传前改名 `Renomio_1.4.2_aarch64.app.tar.gz`（字节不变）并以 `--app-version 1.4.2` 重签，这样 1.4.1 及更早的客户端也不会被清单校验拦下。滚动清单 `latest.json`（2060 B，SHA-256 `7976ED2843698B1FF2C4837EC92E76890F09A46BEC830B6F830B25B97160AF8F`）已覆盖到 `updates` release，三平台 `url` / `size` / `signature` 与上表一致；匿名下载回读的 NSIS 与 mac 归档字节数、SHA-256 与本地一致。main CI `46556075886` 同样十 job 全绿（前一个提交 `6c3cc31` 的 main CI `46549159665` 曾因 runner 下载打包工具损坏失败，与代码无关）。

## 已知事项

- Windows 安装包仍未做 Authenticode 签名，SmartScreen 会提示；更新包 `.sig` 已用发布密钥签好。
- 淡出比例是按 574px 面板高调的；若以后面板默认高度变化很大，需要回来复核两端渐变长度。
