# Renomio 1.10.0 发布说明

- 版本：**1.10.0**（M9「用取证关门，用门禁防漂」）
- 日期：2026-12-26
- tag：`v1.10.0`
- 上一版：1.9.10（2026-12-26）

## 这一版解决什么

1.9.10 把状态面收干净之后，剩下的两条待办（A-91、A-92）都写着「先取证再定结论」，谁也没真去取；用户又提了两条流程要求——**待办要有一份算得出来的清单**、**清单里多个小改动不许拆批**。这一版把三件事一次做完：两条无障碍悬案用实测证据关掉，并分别固化成门禁，以后不许再靠推断过关。

## A-91：批量执行期间主列表要不要加 `aria-busy`——**结论：不需要，且证明为什么不需要**

新探针 `e2e/probe-a11y.mjs` 用 CDP 的 `Accessibility.getPartialAXTree` 直接读**无障碍树**（不是读 DOM 属性猜）：

| 场景 | 节点 | `ignored` | 理由 | 角色 |
| --- | --- | --- | --- | --- |
| 跑多目录·进行态 | `[data-testid="file-table"]` | `true` | `inertElement` | `none` |
| 跑多目录·进行态 | `.trow`（数据行） | `true` | `inertElement` | `none` |
| 跑多目录·进行态 | `.main` | `true` | `inertElement` | `none` |
| 跑多目录·进行态 | `[data-testid="plan-run-dialog"]` | `false` | — | `dialog`「用方案跑多个目录」 |
| 执行遮罩·进行态 | `[data-testid="file-table"]` | `true` | `inertElement` | `none` |
| 执行遮罩·进行态 | `[data-testid="preview-dialog"]` | `false` | — | `dialog`「应用前确认 · 预览结果」 |
| 检查器展开（对照） | `[data-testid="file-table"]` | `false` | — | `table` |

主列表在进行态已经被遮罩的 modal 语义整块挤出无障碍树，读屏**遍历不到**，加 `aria-busy` 只是写给自己看的字段。所以 A-91 不改产品，改的是**判据**：`a11y:check` 的第 ④ 条要求「进行态主列表 ignored 且理由含 inert、弹层本身可达」，哪天遮罩不再是 modal，这里立刻见红。

## A-92：引用完整性——**16 处悬空引用，一次清完**

取证一次就照出三类同源问题（都属「一个复用的 tabpanel，却让每个页签都声明指向它」）：

| 位置 | 病 | 改法 |
| --- | --- | --- |
| 工具栏「检查器」开关 × 6 个场景 | 检查器没开时仍写 `aria-controls="inspector-panel"`，目标不在树上 | 跟着 `inspector.open` 条件化 |
| 检查器 6 个页签（展开态） | 面板只有一个 `insp-panel-<当前>`，非当前页签全部指向不存在的 id | 只有当前页签写 `aria-controls`；折叠态一律不写 |
| 信息抽屉 2 个页签（`shortcuts`、`about`） | 同上，面板只有一个 `info-panel-<当前>` | 同上 |

修后 `a11y:check`：**悬空引用 0 / 重复 id 0（9 个场景）**。设置窗那组页签原本就没有悬空（所有 pane 都在树上），保持不动——**同形态先量再改，不按印象统一改**。

## 待办清单：从「会写」变成「门禁逼着写」

新增 `scripts/check-todo.mjs`（`npm run todo:check`），六条判据：

1. 文件头必须有「唯一真身」声明与一行 `**总进度**：待办 N · 进行中 n · 待验收 n · 已完成 n · 挂账 n`；
2. 待办表必须有 `ID / 待办 / 状态 / 出口判据 / 归批` 五列，状态只允许五档（待开工 / 进行中 / 待验收 / 已完成 / 挂账）；
3. ID 不合规或重复即红；
4. **「已完成」必须带版本号或提交哈希**，不许手填绿；
5. 「归批」引用的版本必须真有 `docs/releases/Renomio-<版本>-RELEASE-NOTES.md`——1.8.8 那种「下一批」挂了十一个版本的行，从此进不来；
6. 总进度五个数必须与表格统计逐项相等。

自证夹具 5 条（合格清单 / 手填完成 / 幽灵批次 / 总进度对不上 / 缺状态列），`todo:selftest` **5/5**。

## 判据与门禁

- 新探针 `e2e/probe-a11y.mjs`（9 个场景：默认、检查器展开、检查器折叠、信息抽屉、设置窗、跑多目录打开/进行/完成、执行遮罩进行态），读数落 `e2e/probe-out/a11y.json`。
- 新门禁 `scripts/check-a11y.mjs`（`npm run a11y:check`）：悬空引用 0、重复 id 0、tabpanel 有 id、进行态主列表被 inert 屏蔽且弹层可达；自证 4/4。
- 新门禁 `scripts/check-todo.mjs`：见上。

## 读数

- `a11y:check`：**PASS 0 红**（9 场景）；改动前同一份探针对同一构建 **16 红**（先见红后见绿）。
- `todo:check`：本页表 **7 条**（已完成 4 / 挂账 3），总进度一致。
- `todo:selftest` 5/5、`a11y:selftest` 4/4。
- 三皮肤 E2E 各 **697 / 0**；`probe-motion` **397 / 0**；`test:motion` 0 违规（11 条判据）/ 自证 33/33；`design:parity` 42/0；`plans:params` 20/0、`planrun` 28/0、`meta:fields` 78/0、`preview:finalize` 65/0、`tokens:check` 69、`version:check` 通过。
- CI（tag `v1.10.0`，run `51906117470`）：10 个 job 全绿（version / backend / frontend / bundle-checks / cross-os×3 / bundle-windows / bundle-linux / bundle-macos）。
- Release [`v1.10.0`](https://github.com/yunyu697/renomio/releases/tag/v1.10.0)：15 件资产（6 个安装包 + 6 个 `.sig` + `Renomio_1.10.0_arm64.app.zip` + `Renomio.app.tar.gz(+.sig)` 之外的 `latest.json` 与 `SHA256SUMS`）；`verify-sigs.mjs` **6 通过 / 0 失败**（keyid `a1d8edb60bbc50fd`，签名绑定文件名与版本均 1.10.0）。
- 滚动清单 `updates` 下 `latest.json` 已覆盖为 1.10.0（2595 字节），回拉核对 sha `e4d6b1433cc69bc749307492057f7ccb5c15cd0bd8c797bb9cf4336c7552c165` 与本地一致，三平台 url/size 与包一致（3,437,167 / 4,612,190 / 82,795,000）。
