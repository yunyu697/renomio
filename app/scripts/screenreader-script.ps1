<#
.SYNOPSIS
  读屏实听脚本（A-97 · N-01）：准备现场 → 逐步提示 → 把「实际 / 结论」当场记进记录文件。

.DESCRIPTION
  为什么要有这份脚本：N-01 一直挂着「需人工配合」，于是每次都靠人记得该听什么。
  这里把 12 步写死成可执行的走查：脚本建语料、逐步给「动作 / 期望播报」，你只填「实际 / 结论」，
  走完得到一份可以直接签字的记录。默认不占前台任何窗口，只在你按键时读控制台；被启动的应用
  是给人看的，不是自动化会话。

  期望播报只写要点（该读到哪个名字、哪个状态），不写猜出来的整句——具体字符串用
  `uia-readout.ps1` 导出的名字对照核对，别把猜测当判据。

.EXAMPLE
  pwsh -NoProfile -File app\scripts\screenreader-script.ps1 -Exe release\1.10.2\upload\Renomio_1.10.2_x64-setup.exe
  pwsh -NoProfile -File app\scripts\screenreader-script.ps1 -Exe app\src-tauri\target\release\renomio.exe -NoLaunch
#>
param(
  [Parameter(Mandatory = $true)][string]$Exe,
  [string]$Out = '',
  [string]$Corpus = '',
  [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $Out) {
  $stamp = Get-Date -Format 'yyyy-MM-dd-HHmm'
  $Out = Join-Path $repo "docs\a11y\读屏记录-$stamp.md"
}
if (-not $Corpus) { $Corpus = Join-Path $env:TEMP 'renomio-screenreader-corpus' }

function Write-Record([string]$text) {
  $dir = Split-Path -Parent $Out
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  [IO.File]::AppendAllText($Out, $text + "`r`n", (New-Object System.Text.UTF8Encoding($false)))
}

function New-Corpus {
  if (Test-Path $Corpus) { cmd /c rd /s /q "`"$Corpus`"" }
  New-Item -ItemType Directory -Path $Corpus -Force | Out-Null
  $files = @(
    '2024 年度 报告 终稿.docx',
    'IMG_0042.JPG',
    ' 前导空格.txt',
    '尾部空格 .txt',
    'a.b.c.tar.gz',
    '长文件名' + ('长' * 60) + '.txt',
    'mixed Case Name.Mp4',
    '09.txt'
  )
  foreach ($f in $files) { [IO.File]::WriteAllText((Join-Path $Corpus $f), 'x', (New-Object System.Text.UTF8Encoding($false))) }
  return $files
}

# ── 12 步：动作 / 期望播报（要点）/ 走查提示 ─────────────────────────────
$STEPS = @(
  @{ n = 1; act = '启动应用（窗口出现后停 3 秒，不要动鼠标）'; exp = '读到窗口名「Renomio」，焦点落在首个可操作控件（工具栏的「添加文件」一类）上，不是空白 body' },
  @{ n = 2; act = '用启动参数预置语料目录（见末尾命令），让列表加载出来'; exp = '读到列表名与行数；列头逐个可读（文件名 / 新文件名 / 状态 一类），不是「表格 表格 表格」' },
  @{ n = 3; act = '在列表里按 ↓ ↑ 各三次'; exp = '每次移动都读「当前行文件名 + 选中」，不重复读整表，不跳行' },
  @{ n = 4; act = '聚焦列头后按 Enter 切换排序'; exp = '读到排序状态变化（升序 / 降序），且只播报一次' },
  @{ n = 5; act = '展开「状态筛选」浮层，读选项后按 Esc'; exp = '展开时读浮层里的筛选项；Esc 收起后焦点回到「状态筛选」按钮本身' },
  @{ n = 6; act = '在规则链里加一条规则，打开「字段」下拉'; exp = '下拉可读、每项带字段名；选中后读「字段 + 值」，不是只读「值」' },
  @{ n = 7; act = '改一处规则参数，等预览刷新'; exp = '读到预览区的新文件名；不读整表重排的过程噪音' },
  @{ n = 8; act = '开「检查器」，再关掉它'; exp = '开时读检查器标题与当前页签；关后焦点回到「检查器」开关（这是 1.10.1 的 A-93）' },
  @{ n = 9; act = '开「信息抽屉」，读里头文字，按 Esc'; exp = '抽屉内容可逐段读；Esc 收起、焦点回到触发按钮' },
  @{ n = 10; act = '打开设置窗，切三个页签（外观 / 任务与输出 / 诊断）'; exp = '每个页签读标题，组内控件带名字与当前值；切页签后焦点留在页签上' },
  @{ n = 11; act = '对多目录执行一次「批量执行」'; exp = '进行态读进度与当前目录；完成时播报结果（成功 / 失败条数），结果表可读行列' },
  @{ n = 12; act = '取消一次执行、再触发一条报错（例如规则填非法正则）'; exp = '取消有明确播报；报错可聚焦、可跳到出错规则，不只靠颜色' }
)

Write-Host ''
Write-Host '=== Renomio 读屏实听（N-01 · A-97）===' -ForegroundColor Cyan
Write-Host "应用：$Exe"
Write-Host "记录：$Out"
Write-Host "语料：$Corpus"
Write-Host '读屏器：NVDA 或 Windows 讲述人（同一台机器一次只开一个）'
Write-Host ''

if (-not (Test-Path $Exe)) { throw "找不到可执行文件：$Exe" }
$ver = (Get-Item $Exe).VersionInfo.FileVersion
Write-Host "文件版本：$ver"

$files = New-Corpus
Write-Host ("语料已建：{0} 个文件（含前导/尾部空格、多点扩展名、超长名、大小写混排）" -f $files.Count)

Write-Record "# Renomio 读屏实听记录（N-01 · A-97）"
Write-Record ''
Write-Record "- 时间：$(Get-Date -Format 'yyyy-MM-dd HH:mm')"
Write-Record "- 应用：``$Exe``（文件版本 $ver）"
Write-Record "- 读屏器：（待填：NVDA 版本 / 讲述人）"
Write-Record "- 皮肤：HIG / Fluent 2 / Material 3（三套各走一遍，用设置窗切换）"
Write-Record "- 语料：``$Corpus``（$($files.Count) 个文件）"
Write-Record ''
Write-Record '| # | 动作 | 期望播报（要点） | 实际播报 | 结论 |'
Write-Record '| --- | --- | --- | --- | --- |'

if (-not $NoLaunch) {
  Write-Host ''
  Write-Host '即将启动应用（窗口会出现，这是给人看的，不是自动化）。' -ForegroundColor Yellow
  Write-Host "启动后应自动打开：$Corpus（参数 --open）" -ForegroundColor Yellow
  Write-Host '按 Enter 启动 …' -ForegroundColor Yellow
  Read-Host | Out-Null
  Start-Process -FilePath $Exe -ArgumentList @('--open', $Corpus) | Out-Null
}

foreach ($s in $STEPS) {
  Write-Host ''
  Write-Host ("── 第 {0}/12 步 ─────────────────────────────" -f $s.n) -ForegroundColor Cyan
  Write-Host ("动作：{0}" -f $s.act)
  Write-Host ("期望：{0}" -f $s.exp) -ForegroundColor DarkGray
  $actual = Read-Host '实际播报（听到什么就写什么，可留空表示没声音）'
  $verdict = Read-Host '结论 [1=符合 2=不符 3=跳过]'
  $label = switch ($verdict) { '1' { '符合' } '2' { '不符' } '3' { '跳过' } default { '未填' } }
  $cell = ($actual -replace '\|', '\|'); if (-not $cell) { $cell = '（无）' }
  Write-Record ("| {0} | {1} | {2} | {3} | {4} |" -f $s.n, $s.act, $s.exp, $cell, $label)
}

Write-Record ''
Write-Record '## 汇总'
Write-Record ''
Write-Record '- 符合 __ 条 / 不符 __ 条 / 跳过 __ 条（三皮肤合计各填一行：HIG __ / Fluent __ / Material __）'
Write-Record '- 不符项请逐条写成「第 n 步 · 实际 vs 期望」，可直接进待办清单编号'
Write-Record '- 签字：______  日期：______'
Write-Host ''
Write-Host "记录已写到：$Out" -ForegroundColor Green
Write-Host '不符项按「第 n 步 · 实际 vs 期望」写清楚，下一轮直接进待办编号。'
