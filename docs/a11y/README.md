# 读屏实听走查（N-01）

自动化只能证明「可访问名存在、不重名、引用不悬空」，证不了**读出来顺不顺**。这一页把「人工听一遍」做成可执行、可签字的走查，不再靠临场回忆该听什么。

- 走查脚本：`app/scripts/screenreader-script.ps1`（12 步，含语料生成与记录落盘）
- 记录真身：`docs/a11y/读屏记录-<yyyy-MM-dd-HHmm>.md`（每次走查一份，只增不改）
- 期望播报只写**要点**（该读到哪个名字 / 哪个状态），不写猜出来的整句；具体字符串以 `app/scripts/uia-readout.ps1` 导出的可访问名为准
- 不占前台：脚本本身只读键盘输入，启动的应用窗口是给人看的；`uia-readout.ps1` 默认也不占前台，只有显式 `-AllowForeground` 才取前台读数

## 怎么走

前置：Windows 上开着 NVDA 或讲述人（Windows 11 自带），关掉其它播报源；用**发版产物**起，不用 `npm run dev`。

```powershell
# 1) 建语料 + 逐步提示（会启动应用；按脚本提示操作，回答「实际 / 结论」）
pwsh -NoProfile -File app\scripts\screenreader-script.ps1 `
  -Exe "release\1.10.2\upload\Renomio_1.10.2_x64-setup.exe"

# 2) 只过流程、不启动应用（自查脚本本身是否可跑）
pwsh -NoProfile -File app\scripts\screenreader-script.ps1 -Exe app\src-tauri\target\release\renomio.exe -NoLaunch

# 3) 指定记录文件与语料目录
pwsh -NoProfile -File app\scripts\screenreader-script.ps1 -Exe <exe> `
  -Out docs\a11y\读屏记录-2026-12-26-1530.md -Corpus D:\tmp\sr-corpus
```

参数：`-Exe`（必填，发版 exe 或 MSI 安装后的可执行文件）/ `-Out` / `-Corpus` / `-NoLaunch`。

## 12 步覆盖什么

启动与首屏 → 预置语料加载列表 → ↑↓ 导航 → 列头排序 → 状态筛选浮层（含 Esc 回焦）→ 规则字段下拉 → 预览刷新 → 检查器开关（回焦）→ 信息抽屉 Esc → 设置窗三页签 → 多目录批量执行 → 取消与报错定位。

脚本自动造的语料专门挑读屏容易含糊的形状：前导空格、尾部空格、多点扩展名（`.a.b.c.tar.gz`）、60 字长名、大小写混排、`09.txt` 这类序号。

## 记录表怎么填

每步四栏：

| 栏 | 填什么 |
| --- | --- |
| 动作 | 脚本给的动作，照做即可 |
| 期望播报 | 脚本给的要点，只核对「名字 / 状态」是否读到 |
| 实际 | 听到什么就写什么，听不清写「未读到」 |
| 结论 | `1` 符合 · `2` 不符 · `3` 跳过（跳过要写原因） |

结论为 `2` 的步骤，当场补一条台账（`pitfall.ps1 add -Tag DT`），把「播报错在哪」写清楚，别只写「读屏有问题」。

## 何时算关掉 N-01

照脚本走完 12 步、记录文件落盘、结论栏无 `2`（或有 `2` 但都开了台账条目并注明后续处理），由走查人签字（记录文件末尾写名字与日期）即认定关闭。脚本能跑通不代表走完了——空跑一次只证明工具链没坏。
