# UIA 读屏读数：不看 DOM 属性，直接问 Windows 的无障碍接口「这个控件叫什么、读屏会念什么」。
# 用途：E2E 判据读的是 HTML 属性，这一支读的是 WebView2 把它映射给 UIA 之后的结果，
# 用来拦住「属性加了、真机读屏却仍念不出来」的情况（1.7.8 的设置页就是这种史）。
#
# 采两现场（1.8.1 起）：空态（无文件、无规则）与多规则长列表（默认加 5 条）各读一遍。
# 单现场读数是 1.8.0 的漏洞：主界面读数取自「有 2 条规则」的现场，空态与长列表没分开取过，
# 而「同名开关」只在多规则时才暴露（两条空规则摘要都念“” → “”）。
#
# 读两类控件：开关（TogglePattern，role=switch/checkbox）与字段（Edit/ComboBox/RadioButton/
# Slider/Spinner）。字段是 1.8.0 的盲区：13 个 <select> 一个都没 aria-label，UIA 里念的是
# 选中项文本而不是设置名，读屏用户听到「跟随系统 组合框」不知道在改哪一项。
#
# 已知边界（实测，别再试第二条路）：WebView2 的 UIA provider 不支持 LiveSetting 属性，
# 读它、用它构造 PropertyCondition 都抛「不支持的属性。」，所以「播报会不会被念出来」
# 这一支无法自动化，只能真读屏（NVDA/讲述人）人工确认。本脚本不假装能验播报。
#
# 用法（任意 cwd 均可）：
#   pwsh -NoProfile -File app\scripts\uia-readout.ps1 -Exe app\src-tauri\target\release\renomio.exe -Out probe-out\uia.json
#   pwsh -NoProfile -File app\scripts\uia-readout.ps1 -Exe ... -AddRules 0        # 只读空态，不造多规则现场
#   pwsh -NoProfile -File app\scripts\uia-readout.ps1 -UseRealProfile            # 读用户真实数据目录（只读，不造规则）
#   pwsh -NoProfile -File app\scripts\uia-readout.ps1 -KeepOpen -KeepDataDir     # 留着窗口与临时数据目录排查
#   pwsh -NoProfile -File app\scripts\uia-readout.ps1 -EditorKinds ''          # 只读替换规则的编辑区（1.8.2 及以前的口径）
#
# 有文件现场（1.8.5 起默认）：启动时把 -OpenPath 当命令行参数传给程序，默认在临时目录下造 3 个 .txt，
# 于是「列表行 / 检查器 / 属性编辑弹窗 / 方案库 / 行内改名」这些必须先加载文件才上屏的控件也进读数。
# 要读空态用 -OpenPath ''（此时只读主界面空状态）。
#
# 默认在 %TEMP% 下开一个新目录，并同时隔离 WEBVIEW2_USER_DATA_FOLDER 与 RENOMIO_DATA_DIR
# 启动，跑完删除：造规则只写进这个临时 localStorage，不碰用户真实规则链。
#
# 退出码：0 = 读数成功且无名控件为 0；2 = 读到了，但存在没有可访问名的开关/字段（判据见红）；
#         1 = 拿不到窗口/控件（视为失败，不许当作「没问题」）

param(
  [string]$Exe = '',
  [string]$Out = '',
  [string]$DataDir = '',
  [int]$AddRules = 5,
  # 逐个打开这些类型的编辑区各读一遍：1.8.3 的字段名关联只用编号 / 元数据 / 编码 / 内码四种规则才上屏，
  # 默认只加替换规则的话，规则编辑器的 5 个下拉从来不在画面上（1.8.2 的「无名 0」就是这样漏掉的）。
  [string[]]$EditorKinds = @('自动编号', '按元数据取名', '编码转换', '中文内码', '大小写'),
  # 有文件现场（A-85）：给了路径就拿它当启动参数，程序启动即把目录读进列表，
  # 读数才覆盖得到「列表行 / 检查器 / 属性编辑弹窗 / 方案库 / 行内改名」这些
  # 必须先真的加载文件才上屏的控件——1.8.4 及以前这些现场一次都没读过。
  # 传空目录时脚本自己造 FixtureFiles 个 .txt（绝不碰已有文件）。
  [string]$OpenPath = 'auto',
  [int]$FixtureFiles = 3,
  [switch]$UseRealProfile,
  [switch]$KeepOpen,
  [switch]$KeepDataDir,
  # 前台交互总闸（1.8.6）：默认关。关着时脚本只用 UIA 的 Invoke/Expand/Toggle 读与操作，
  # 绝不 SetForegroundWindow、绝不动真鼠标真键盘——跑测试不许把用户正在打的东西顶掉。
  # 行内改名、F2/Esc、右键菜单这些只能靠真实按键的现场，关闸时一律跳过并记进
  # foregroundSkipped，不拿来充「无名 0」的分母。
  [switch]$AllowForeground,
  [int]$WaitMs = 18000
)

# 已经有一个 Renomio 在跑时不要继续：脚本会「找到任何一个 renomio 窗口」就去读，
# 1.8.3 第一版就接到了上一轮没退干净的进程上，读到空态、加规则全失败，却照样退出 0 判「通过」。
$stale = @(Get-Process renomio -ErrorAction SilentlyContinue)
if ($stale.Count -gt 0) {
  $pids = ($stale | ForEach-Object { $_.Id }) -join ', '
  Write-Host "失败：已有 Renomio 进程在运行（PID $pids），它会让读数接到错误的窗口上。请先关闭再重跑。"
  exit 1
}
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

# 前台交互总闸：关着（默认）时，需要 SetForegroundWindow 或真实鼠标键盘的步骤直接跳过，
# 跳过的现场记进 foregroundSkipped，在汇总里明写「没读」，绝不因为没点过就判绿。
$fg = $AllowForeground.IsPresent
$script:foregroundSkipped = @()
if (-not $fg) {
  Write-Host '前台交互：关（默认）。只用 UIA 的 Invoke/Expand/Toggle 读，不抢前台、不动真鼠标真键盘；'
  Write-Host '            行内改名 / F2·Esc / 右键菜单等按键现场会跳过，要跑它们请显式加 -AllowForeground。'
}

$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
$CT = [System.Windows.Automation.ControlType]
$started = $null

# ---- 数据目录：默认开一个临时目录，避免往用户真实方案库里造规则 ----
# 只改 --data-dir / RENOMIO_DATA_DIR 不够：规则链与设置存在 WebView2 的 localStorage 里
# （%LOCALAPPDATA%\app.renomio.desktop\EBWebView\...\leveldb），跟应用数据目录无关。
# 1.8.0 的探针就栽在这上面——以为开了临时目录，实际把 10 条空规则写进了用户真实规则链。
# 隔离必须同时给 WEBVIEW2_USER_DATA_FOLDER（实测有效：换掉它就是一个全新的 localStorage）。
$tempRoot = $null
$envSaved = @{}
if ($UseRealProfile) {
  $dataRootNote = 'real-profile'
  if ($AddRules -gt 0) {
    Write-Host '提示：-UseRealProfile 下不造规则（会写进真实规则链），AddRules 强制按 0 处理'
    $AddRules = 0
  }
} else {
  if (-not $DataDir) {
    $tempRoot = Join-Path $env:TEMP ("renomio-uia-" + (Get-Date -Format 'MMdd-HHmmss'))
    $DataDir = $tempRoot
  }
  if (-not (Test-Path -LiteralPath $DataDir)) { [IO.Directory]::CreateDirectory($DataDir) | Out-Null }
  $udf = Join-Path $DataDir 'webview2'
  [IO.Directory]::CreateDirectory($udf) | Out-Null
  $envSaved['WEBVIEW2_USER_DATA_FOLDER'] = $env:WEBVIEW2_USER_DATA_FOLDER
  $envSaved['RENOMIO_DATA_DIR'] = $env:RENOMIO_DATA_DIR
  $env:WEBVIEW2_USER_DATA_FOLDER = $udf
  $env:RENOMIO_DATA_DIR = $DataDir
  $dataRootNote = $DataDir
}

# ---- 有文件现场（A-85）：先把要「打开」的目录准备好 ----
# 默认值 'auto' = 在临时数据目录下开一个 files 子目录并造 FixtureFiles 个 .txt；
# 目录里已有文件就一个都不动（只在自己造的现场里写字）。
if ($OpenPath -eq 'auto') {
  if ($UseRealProfile) {
    Write-Host '提示：-UseRealProfile 下不造有文件现场（会给真实方案库加文件），改为只读主界面'
    $OpenPath = ''
  } elseif ($tempRoot) {
    $OpenPath = Join-Path $tempRoot 'files'
  } else {
    $OpenPath = Join-Path $DataDir 'files'
  }
}
if ($OpenPath) {
  if (-not (Test-Path -LiteralPath $OpenPath)) { [IO.Directory]::CreateDirectory($OpenPath) | Out-Null }
  $openItem = Get-Item -LiteralPath $OpenPath
  $script:expectedRows = 1
  if ($openItem.PSIsContainer) {
    $existing = @(Get-ChildItem -LiteralPath $OpenPath -File)
    if ($existing.Count -eq 0) {
      # 必须用可写元数据的格式：.txt 在「元数据」页签里只有「该格式不支持写入」的空态，
      # 逐字段输入框永远不出现——1.8.4 之前那次「空现场」的读数就是这么自我安慰过去的。
      $jpeg = [Convert]::FromBase64String('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==')
      for ($i = 1; $i -le $FixtureFiles; $i++) {
        $name = ('照片_{0:D3}.jpg' -f $i)
        [IO.File]::WriteAllBytes((Join-Path $OpenPath $name), $jpeg)
      }
      $script:expectedRows = $FixtureFiles
    } else {
      $script:expectedRows = $existing.Count
    }
  }
  Write-Host "有文件现场：$OpenPath（作为启动参数打开）"
}

function Get-Window([string]$name) {
  $cond = New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, $name)
  return $AE::RootElement.FindFirst($TS::Children, $cond)
}

$win = Get-Window 'Renomio'
if (-not $win) {
  if (-not $Exe -or -not (Test-Path -LiteralPath $Exe)) {
    Write-Error '没有已打开的 Renomio 窗口，且未提供可用的 -Exe'
    exit 1
  }
  # 有文件现场时把目标目录当启动参数传过去（程序侧 A-85 支持位置参数 / --open <path>）
  if ($OpenPath) {
    $started = Start-Process -FilePath $Exe -ArgumentList @("`"$OpenPath`"") -PassThru
  } else {
    $started = Start-Process -FilePath $Exe -PassThru
  }
  $deadline = (Get-Date).AddMilliseconds($WaitMs)
  while ((Get-Date) -lt $deadline -and -not $win) {
    Start-Sleep -Milliseconds 400
    $win = Get-Window 'Renomio'
  }
  if (-not $win) { Write-Error "启动后 $WaitMs ms 内没拿到窗口"; exit 1 }
  Start-Sleep -Milliseconds 2200
}

function Get-All($root = $null) { if (-not $root) { $root = $win }; $root.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition) }

# 按钮不一定支持 Invoke：「添加规则」是下拉触发器，实测只支持 ExpandCollapse（UseInvoke 会抛
# 「不支持的模式。」）。按 Invoke → ExpandCollapse → LegacyIAccessible 依次试，返回用了哪种。
function Invoke-Click($el) {
  foreach ($id in @(10000, 10005, 10020)) {
    try {
      $pat = $el.GetCurrentPattern([System.Windows.Automation.AutomationPattern]::LookupById($id))
      switch ($id) {
        10000 { $pat.Invoke(); return 'invoke' }
        10005 { $pat.Expand(); return 'expand' }
        10020 { $pat.DoDefaultAction(); return 'legacy' }
      }
    } catch {}
  }
  # 图标按钮（顶栏「信息」）三种模式全不支持，只能照它的矩形真点一下——那要抢前台，关闸时放弃
  if (-not $fg) { return '' }
  $r = $el.Current.BoundingRectangle
  if (-not [double]::IsNaN($r.X) -and $r.Width -gt 0) {
    [UiaKeys]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
    Start-Sleep -Milliseconds 400
    return 'mouse'
  }
  return ''
}

# 加一条规则：点开「添加规则」下拉，再在该菜单里选第一个可用项
function Add-OneRule([string]$kind = '') {
  $btn = Find-Button '添加规则'
  if (-not $btn) { $btn = Find-Button 'Add rule' }
  if (-not $btn) { return $false }
  if (-not (Invoke-Click $btn)) { return $false }
  Start-Sleep -Milliseconds 450
  $items = @()
  foreach ($e in (Get-All $root)) {
    if ($e.Current.ControlType -eq $CT::MenuItem -and $e.Current.IsEnabled) { $items += $e }
  }
  if ($items.Count -eq 0) { return $false }
  if ($kind) {
    $hit = @($items | Where-Object { $_.Current.Name -like ('*' + $kind + '*') })
    if ($hit.Count -eq 0) { return $false }
    return [bool](Invoke-Click $hit[0])
  }
  return [bool](Invoke-Click $items[0])
}

# 编辑区是「同时只开一张」的：点开另一张，前一张自动收起。所以要逐张点开、每张各读一次，
# 不能「全展开再读一次」——那样读到的永远是最后点开的那张。也不能只点「最后一个」按钮：
# 卡按新增顺序倒序排，最后一个是最旧那条，1.8.3 第一版就因此错位一格、中文内码的编辑区从未被读到。
function Read-Each-Editor([string]$prefix) {
  for ($i = 0; $i -lt 16; $i++) {
    # 只挑「当前是收起态」的那张：已经展开的卡按钮名同样是「展开编辑」（名字来自 aria-label），
    # 按名字挑会一直点同一张，把已经展开的编辑区反复开合——1.8.3 第一版读到 16 份一模一样的样本就是这么来的。
    $target = $null
    foreach ($e in (Get-All $root)) {
      if ($e.Current.ControlType -ne $CT::Button) { continue }
      if ($e.Current.Name -notmatch '^(展开编辑|Expand)') { continue }
      $state = $null
      try {
        $pat = $e.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
        $state = $pat.Current.ExpandCollapseState
      } catch { $state = $null }
      if ($null -eq $state) { continue }
      if ($state -eq [System.Windows.Automation.ExpandCollapseState]::Collapsed) { $target = $e; break }
    }
    if (-not $target) { return }
    if (-not (Invoke-Click $target)) { return }
    Start-Sleep -Milliseconds 600
    $script:samples += Get-Sample ($prefix + '-' + $i)
  }
}
# 展开最后一张规则卡的编辑区并读数（1.8.3 的字段名只在编辑区里上屏）
function Get-Editor-Sample([string]$label) {
  $expand = @()
  foreach ($e in (Get-All $root)) {
    if ($e.Current.ControlType -eq $CT::Button -and $e.Current.Name -match '^(展开编辑|Expand)') { $expand += $e }
  }
  if ($expand.Count -eq 0) { return $false }
  if (-not (Invoke-Click $expand[-1])) { return $false }
  Start-Sleep -Milliseconds 800
  $script:samples += Get-Sample $label
  return $true
}
function Find-Button([string]$name) {
  $cond = New-Object System.Windows.Automation.AndCondition(
    (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Button)),
    (New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, $name)))
  return $win.FindFirst($TS::Descendants, $cond)
}

function Select-Tab([string]$name) {
  $cond = New-Object System.Windows.Automation.AndCondition(
    (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::TabItem)),
    (New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, $name)))
  $tab = $win.FindFirst($TS::Descendants, $cond)
  if (-not $tab) { return $false }
  $tab.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
  Start-Sleep -Milliseconds 550
  return $true
}

function Read-ToggleState($el) {
  try { return $el.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState.ToString() } catch { return '' }
}

function Read-Value($el) {
  try { return [string]$el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch { return '' }
}

# 开关：任何带 TogglePattern 的元素（role=switch 与 checkbox 都会带）
function Get-Toggles($root = $null) {
  $out = @()
  foreach ($e in (Get-All $root)) {
    $state = Read-ToggleState $e
    if ($state -eq '') { continue }
    $c = $e.Current
    $out += [pscustomobject]@{
      name  = $c.Name
      state = $state
      type  = ($c.ControlType.ProgrammaticName -replace 'ControlType\.', '')
      cls   = $c.ClassName
      help  = $c.HelpText
    }
  }
  return $out
}

# 字段：输入框、下拉、单选、滑块、数字微调。开关已经由 Get-Toggles 覆盖，这里不重复收。
$fieldTypes = @('Edit', 'ComboBox', 'RadioButton', 'Slider', 'Spinner')
function Get-Fields($root = $null) {
  $out = @()
  foreach ($e in (Get-All $root)) {
    $t = ($e.Current.ControlType.ProgrammaticName -replace 'ControlType\.', '')
    if ($fieldTypes -notcontains $t) { continue }
    $c = $e.Current
    $out += [pscustomobject]@{
      name  = $c.Name
      type  = $t
      value = (Read-Value $e)
      help  = $c.HelpText
      cls   = $c.ClassName
    }
  }
  return $out
}

# ---- 有文件现场的取控件与按键（A-85）----
# 列表行复选框从 1.8.5 起有名（「勾选 照片_001.txt」），表头那个是「全选」。
# 读数要知道「加载进来几行」「第一行怎么点」，都得先把这个集合拿到。
function Get-CheckBoxes {
  $out = @()
  foreach ($e in (Get-All $root)) {
    if ($e.Current.ControlType -eq $CT::CheckBox) { $out += $e }
  }
  return $out
}

# 等到列表里真的出现文件行：复选框数量 ≥ 表头 1 + 期望行数。
# 启动参数把目录读进列表是异步的，早读一次必然是空态——那正是 1.8.4 之前的读法。
function Wait-Rows([int]$expected, [int]$timeoutMs = 15000) {
  $deadline = (Get-Date).AddMilliseconds($timeoutMs)
  while ((Get-Date) -lt $deadline) {
    if (@(Get-CheckBoxes).Count -ge ($expected + 1)) { return $true }
    Start-Sleep -Milliseconds 400
  }
  return (@(Get-CheckBoxes).Count -ge ($expected + 1))
}

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class UiaKeys {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  public static void Click(int x, int y) {
    SetCursorPos(x, y);
    System.Threading.Thread.Sleep(120);
    mouse_event(0x0002, 0, 0, 0, IntPtr.Zero);
    System.Threading.Thread.Sleep(60);
    mouse_event(0x0004, 0, 0, 0, IntPtr.Zero);
  }
  public static void Tap(int vk, int times) {
    for (int i = 0; i < times; i++) {
      keybd_event((byte)vk, 0, 0, UIntPtr.Zero);
      System.Threading.Thread.Sleep(30);
      keybd_event((byte)vk, 0, 2, UIntPtr.Zero);
      System.Threading.Thread.Sleep(70);
    }
  }
  public static void ShiftF10() {
    keybd_event(0x10, 0, 0, UIntPtr.Zero);
    System.Threading.Thread.Sleep(40);
    keybd_event(0x79, 0, 0, UIntPtr.Zero);
    System.Threading.Thread.Sleep(60);
    keybd_event(0x79, 0, 2, UIntPtr.Zero);
    keybd_event(0x10, 0, 2, UIntPtr.Zero);
  }
}
"@ -ErrorAction SilentlyContinue

# 表格行在 Chromium 里不可聚焦（SetFocus 报「无法接收焦点」），行内快捷键与右键菜单
# 只能先真实点一下行拿到焦点，再按 Shift+F10 把右键菜单叫出来。
# 三套皮肤都把列表动作区的 [data-testid=edit-meta] 写成 display:none，
# 「属性/详细信息」只在右键菜单里，所以这两步必须走菜单，不能照 1.8.4 之前的「点按钮」。
function Click-Row([int]$x, [int]$y) {
  if (-not $fg) { return $false }
  [UiaKeys]::SetForegroundWindow([IntPtr]$win.Current.NativeWindowHandle) | Out-Null
  Start-Sleep -Milliseconds 200
  [UiaKeys]::Click($x, $y)
  Start-Sleep -Milliseconds 500
  return $true
}

function Invoke-RowMenu([string]$name) {
  if (-not $fg) { return $false }
  [UiaKeys]::SetForegroundWindow([IntPtr]$win.Current.NativeWindowHandle) | Out-Null
  Start-Sleep -Milliseconds 200
  [UiaKeys]::ShiftF10()
  Start-Sleep -Milliseconds 900
  $mi = $win.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.AndCondition(
    (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::MenuItem)),
    (New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, $name)))))
  if (-not $mi) { return $false }
  # Chromium 的 menuitem：InvokePattern 抛「无法识别的错误」，有的菜单项矩形又是 NaN，
  # 唯一稳的路子是 Shift+F10 之后菜单拿焦点，按顺序敲 ↓ 到目标项再回车。
  $items = @($win.FindAll($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::MenuItem))) |
    Where-Object { $_.Current.Name -and $_.Current.Name -ne '系统' })
  $idx = 0
  for ($k = 0; $k -lt $items.Count; $k++) { if ($items[$k].Current.Name -eq $name) { $idx = $k; break } }
  [UiaKeys]::Tap(0x28, $idx)   # ↓ 到底目标项
  Start-Sleep -Milliseconds 150
  [UiaKeys]::Tap(0x0D, 1)      # Enter 执行
  Start-Sleep -Milliseconds 500
  return $true
}

# 发一个功能键（Esc / F2）：UIA 没有「按键」模式，键盘态只能用真实按键走一遍；
# 关闸时直接放弃（返回值 false），调用方据此把现场记成「没读到」而不是「读到了没问题」
function Send-Key([int]$vk) {
  if (-not $fg) { return $false }
  [UiaKeys]::SetForegroundWindow([IntPtr]$win.Current.NativeWindowHandle) | Out-Null
  Start-Sleep -Milliseconds 220
  [UiaKeys]::keybd_event([byte]$vk, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [UiaKeys]::keybd_event([byte]$vk, 0, 2, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 600
  return $true
}

# 在某块区域（弹窗）里找按钮：整窗找「关闭」会命中标题栏那个，直接把程序关掉
function Find-In($scope, [string]$name) {
  if (-not $scope) { return $null }
  return $scope.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.AndCondition(
    (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Button)),
    (New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, $name)))))
}

# 带计数的按钮（「规则链 2」「检查器 1」）名字后面跟着数字，精确名匹配永远落空
function Find-Button-Prefix([string]$prefix) {
  $cond = New-Object System.Windows.Automation.AndCondition(
    (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Button)),
    (New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, $prefix, [System.Windows.Automation.PropertyConditionFlags]::None)))
  $exact = $win.FindFirst($TS::Descendants, $cond)
  if ($exact) { return $exact }
  foreach ($e in (Get-All $root)) {
    if ($e.Current.ControlType -eq $CT::Button -and $e.Current.Name -like ($prefix + '*')) { return $e }
  }
  return $null
}

# 按名字找一块 role=dialog 的区域（属性编辑弹窗 / 方案库）
function Find-Dialog([string]$name) {
  return $win.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, $name)))
}

function Get-Sample([string]$id, $root = $null) {
  $sw = @(Get-Toggles $root)
  $fld = @(Get-Fields $root)
  $unnamedSw = @($sw | Where-Object { -not $_.name } | ForEach-Object { "$id/$($_.type)/$($_.state)" })
  $unnamedFld = @($fld | Where-Object { -not $_.name } | ForEach-Object { "$id/$($_.type)" })
  return [pscustomobject]@{
    id             = $id
    switches       = $sw
    fields         = $fld
    switchCount    = $sw.Count
    fieldCount     = $fld.Count
    unnamedSwitches = $unnamedSw
    unnamedFields   = $unnamedFld
  }
}

$samples = @()

# ---- 现场 1：空态（临时目录里没有规则、没有文件）----
# 有文件现场时启动就把目录读进来了，空态不复存在，只能记一条说明，不许假装读过。
if ($OpenPath) {
  Write-Host '提示：有文件现场下没有空态可读，跳过 empty 现场（要读空态就 -OpenPath '''')'
} else {
  $samples += Get-Sample 'empty'
}

# ---- 现场 1b：有文件现场（A-85）----
# 列表行、检查器、属性编辑弹窗、方案库、行内改名框，只有真的加载了文件才上屏；
# 1.8.4 及以前的读数全在空态里跑，这些控件一次都没被真机读过。
if ($OpenPath) {
  if (-not (Wait-Rows $expectedRows)) {
    Write-Host "提示：$WaitMs 之外仍没等到 $expectedRows 行文件（启动参数没生效，或目录读失败）"
  }
  $boxes = @(Get-CheckBoxes)
  $samples += Get-Sample 'files'

  # 勾第一行：文件名复选框带名字，选中后右侧检查器才会出现
  if ($boxes.Count -ge 2) {
    $target = $boxes[1]
    $state = $null
    try { $state = $target.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState } catch {}
    if ($state -ne [System.Windows.Automation.ToggleState]::On) {
      try { $target.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Toggle() } catch {
        Write-Host "提示：勾选第一行失败：$($_.Exception.Message)"
      }
    }
    Start-Sleep -Milliseconds 1200
    $samples += Get-Sample 'files-selected'

    # 行内改名：先真实点一下行拿焦点（Chromium 表格行不可聚焦，UIA SetFocus 会报错），再按 F2。
    # 必须排在打开检查器之前：检查器一开，主列表整体 aria-hidden，行既点不到也拿不到焦点。
    $fresh = @(Get-CheckBoxes)
    $clickPoint = $null
    if ($fresh.Count -ge 2) {
      $rr = $fresh[1].Current.BoundingRectangle
      if (-not [double]::IsNaN($rr.X) -and $rr.Width -gt 0) {
        $clickPoint = @([int]($rr.X + 160), [int]($rr.Y + $rr.Height / 2))
      }
    }
    if ($clickPoint -and $fg) {
      Click-Row $clickPoint[0] $clickPoint[1]
      Send-Key 0x71
      Start-Sleep -Milliseconds 700
      $renameFields = @((Get-Fields) | Where-Object { $_.name -match '^(重命名|Rename|名前を変更|Renombrar|重新命名)' })
      if ($renameFields.Count -gt 0) {
        $samples += Get-Sample 'rename-inline'
        Send-Key 0x1B
        Start-Sleep -Milliseconds 500
      } else {
        Write-Host '提示：F2 没打开行内改名框，rename-inline 现场跳过'
      }
    } else {
      $script:foregroundSkipped += 'rename-inline（要真实点行 + F2 才能上屏）'
      Write-Host '提示：前台交互已关，rename-inline 现场跳过（要读它请加 -AllowForeground）'
    }

    # 行元数据编辑器：列表头「检查器 N」→ 面板「元数据」页签 → 内联元数据编辑器。
    # 三套皮肤曾把 [inspector-toggle] 写成 display:none，而 store 里 inspector.open 默认 false，
    # 整块检查器（七页签 + 编辑元数据）在界面上等于不存在——A-85 已把入口放开，这里顺着它读。
    # 面板一开主列表整片 aria-hidden，收尾必须按 Esc 关掉（此时那颗开关的矩形已是 NaN，点不动）。
    $baseFields = 0
    $filesSample = $samples | Where-Object { $_.id -eq 'files-selected' } | Select-Object -First 1
    if ($filesSample) { $baseFields = $filesSample.fieldCount }

    $insp = $null
    for ($try = 0; $try -lt 3 -and -not $insp; $try++) {
      $insp = Find-Button-Prefix '检查器'
      if (-not $insp) { Start-Sleep -Milliseconds 600 }
    }
    if ($insp -and (Invoke-Click $insp)) {
      Start-Sleep -Milliseconds 1800
      # 页签是 role=tab，名字就是「元数据」；选中后再等字段渲染（异步读文件头）
      $metaTab = Select-Tab '元数据'
      if ($metaTab) {
        $ready = $false
        for ($wait = 0; $wait -lt 20; $wait++) {
          Start-Sleep -Milliseconds 500
          if (@(Get-Fields).Count -gt ($baseFields + 2)) { $ready = $true; break }
        }
        if ($ready) {
          $samples += Get-Sample 'meta-editor'
        } else {
          # 选中态有时不触发渲染，照页签矩形真点一次再等
          $tabEl = $win.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.AndCondition(
            (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::TabItem)),
            (New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, '元数据')))))
          if ($tabEl -and $fg) {
            $tr = $tabEl.Current.BoundingRectangle
            if (-not [double]::IsNaN($tr.X) -and $tr.Width -gt 0) {
              [UiaKeys]::Click([int]($tr.X + $tr.Width / 2), [int]($tr.Y + $tr.Height / 2))
            }
          }
          for ($wait = 0; $wait -lt 20; $wait++) {
            Start-Sleep -Milliseconds 500
            if (@(Get-Fields).Count -gt ($baseFields + 2)) { $ready = $true; break }
          }
          if ($ready) { $samples += Get-Sample 'meta-editor' }
          else { Write-Host '提示：元数据页签里的字段没上屏，元数据编辑现场跳过' }
        }
      } else {
        Write-Host '提示：检查器里没找到「元数据」页签，元数据编辑现场跳过'
      }
      # 关检查器：前台可用按 Esc；关着闸就只能再点回那颗开关（UIA 的 Invoke 不抢前台）
      if (-not (Send-Key 0x1B) -and $insp) { Invoke-Click $insp | Out-Null }
      Start-Sleep -Milliseconds 1200
    } else {
      Write-Host '提示：列表头没有「检查器」入口，元数据编辑现场跳过'
    }
  } else {
    Write-Host '提示：列表里没有文件行，跳过 files-selected / meta-editor / rename-inline 现场'
  }

  # 方案库（工具栏记录类入口）：弹窗里的保存/载入控件只有这里会出现
  $plansBtn = Find-Button '方案库'
  if ($plansBtn -and (Invoke-Click $plansBtn)) {
    Start-Sleep -Milliseconds 1500
    if (Find-Dialog '方案库与最近记录') {
      $samples += Get-Sample 'plans-dialog'
      # 同上：关着闸时用弹窗自己的「关闭」按钮收起，不按 Esc
      if (-not (Send-Key 0x1B)) {
        $dlg = Find-Dialog '方案库与最近记录'
        $closeBtn = Find-In $dlg '关闭'
        if ($closeBtn) { Invoke-Click $closeBtn | Out-Null }
      }
      Start-Sleep -Milliseconds 700
    } else {
      Write-Host '提示：方案库弹窗没出现，plans-dialog 现场跳过'
    }
  } else {
    Write-Host '提示：没找到「方案库」入口，plans-dialog 现场跳过'
  }
}

# ---- 现场 2：多规则长列表 ----
$added = 0
if ($AddRules -gt 0) {
  for ($i = 0; $i -lt $AddRules; $i++) {
    if (-not (Add-OneRule)) { break }
    $added++
  }
  if ($added -gt 0) {
    Start-Sleep -Milliseconds 700
    $samples += Get-Sample 'rules'

    # 现场 2b：展开最后一条规则，读规则编辑区（范围/通配符/替换 + 两个开关）
    if (-not (Get-Editor-Sample 'rule-editor')) {
      Write-Host "提示：没找到「展开编辑」按钮，跳过规则编辑区现场"
    }
  } else {
    Write-Host "提示：没能加出规则，跳过 $AddRules 条规则的长列表现场"
  }
}

# ---- 现场 2c：按类型各加一条，每加一条就把新卡的编辑区点开读一次 ----
# 编号 / 元数据 / 编码 / 内码这四个编辑区里的下拉只在这里上屏，默认只加替换规则的话它们从不出现。
if ($AddRules -gt 0 -and $EditorKinds.Count -gt 0) {
  $n = 0
  foreach ($kind in $EditorKinds) {
    if (-not (Add-OneRule $kind)) {
      Write-Host "提示：没能加出「$kind」规则，跳过它的编辑区现场"
      continue
    }
    Start-Sleep -Milliseconds 700
    $n++
    if (-not (Get-Editor-Sample ('editor-' + $n))) {
      Write-Host "提示：没能展开「$kind」那条规则的编辑区，跳过该现场"
    }
  }
}

# ---- 现场 3：设置窗逐页签 ----
$settingsOpened = $false
$openSettings = Find-Button '设置'
if ($openSettings) {
  Invoke-Click $openSettings
  Start-Sleep -Milliseconds 1600
  $settingsOpened = $true
}

$tabs = @()
if ($settingsOpened) {
  foreach ($e in (Get-All $root)) { if ($e.Current.ControlType -eq $CT::TabItem) { $tabs += $e.Current.Name } }
}

if ($settingsOpened) {
  foreach ($tabName in $tabs) {
    if (-not (Select-Tab $tabName)) { continue }
    $samples += Get-Sample ("settings/" + $tabName)
  }
}

# ---- 汇总 ----
$unnamedSwitches = @()
$unnamedFields = @()
foreach ($s in $samples) { $unnamedSwitches += $s.unnamedSwitches; $unnamedFields += $s.unnamedFields }

# 同名开关：同一现场里两条以上开关念同一个名字，读屏按「开关」跳转时分不清是哪一条
$dupes = @()
foreach ($s in $samples) {
  $named = @($s.switches | Where-Object { $_.name } | Group-Object name | Where-Object { $_.Count -gt 1 })
  foreach ($g in $named) { $dupes += "$($s.id)：「$($g.Name)」×$($g.Count)" }
}

$totalSwitch = (@($samples | ForEach-Object { $_.switchCount }) | Measure-Object -Sum).Sum
$totalField = (@($samples | ForEach-Object { $_.fieldCount }) | Measure-Object -Sum).Sum

# ---- 场景覆盖判据（A-85）----
# 只查「有没有无名控件」是不够的：1.8.4 的读数全部跑在空态里，属性弹窗那 16 个字段
# 根本不在画面上，于是「无名 0」是拿没读到的控件换来的。这里把该覆盖的场景列成清单，
# 少一个就判红——读数的分母不许悄悄变窄。
$required = @()
if ($OpenPath) {
  $required = @('files', 'files-selected', 'meta-editor', 'plans-dialog', 'rename-inline')
  if ($FixtureFiles -ge 1) { $required += 'rules' }
} else {
  $required = @('empty')
}
# 关着前台闸时不把「靠真实按键才上屏」的现场算进必读清单：它们根本读不到，
# 算进去就永远红；不算进去又容易被当成「全绿」，所以单独记进 foregroundSkipped 并在收尾打印。
if (-not $fg) { $required = @($required | Where-Object { $_ -ne 'rename-inline' }) }
$haveIds = @($samples | ForEach-Object { $_.id })
$missing = @()
foreach ($need in $required) {
  # settings/xxx 这类页签名随语言变，只校验前缀
  if ($need -like 'settings/*') {
    if (-not (@($haveIds) | Where-Object { $_ -like 'settings/*' })) { $missing += $need }
    continue
  }
  if ($haveIds -notcontains $need) { $missing += $need }
}
$openPathNote = if ($OpenPath) { $OpenPath } else { '' }

$result = [pscustomobject]@{
  window               = $win.Current.Name
  dataRoot             = $dataRootNote
  openPath             = $openPathNote
  rulesAdded           = $added
  samples              = $samples
  scenarioIds          = @($haveIds)
  requiredScenarios    = @($required)
  missingScenarios     = @($missing)
  totalSwitchCount     = $totalSwitch
  totalFieldCount      = $totalField
  unnamedSwitchCount   = $unnamedSwitches.Count
  unnamedFieldCount    = $unnamedFields.Count
  unnamedSwitches      = $unnamedSwitches
  unnamedFields        = $unnamedFields
  duplicateSwitchNames = @($dupes | Select-Object -Unique)
  foregroundAllowed    = $fg       # 是否允许抢前台/动真鼠标键盘（默认 false）
  foregroundSkipped    = @($script:foregroundSkipped)
  liveSettingSupported = $false   # 实测：WebView2 provider 不支持，播报类只能真读屏
  readAt               = (Get-Date).ToString('s')
}

$json = $result | ConvertTo-Json -Depth 8
if ($Out) {
  $full = [IO.Path]::GetFullPath($Out)
  $dir = [IO.Path]::GetDirectoryName($full)
  if ($dir -and -not (Test-Path -LiteralPath $dir)) { [IO.Directory]::CreateDirectory($dir) | Out-Null }
  [IO.File]::WriteAllText($full, $json, (New-Object Text.UTF8Encoding($false)))
  Write-Host "读数已写入 $full"
}

$json

if ($started -and -not $KeepOpen) {
  try { $started.CloseMainWindow() | Out-Null; Start-Sleep -Milliseconds 800; if (-not $started.HasExited) { $started.Kill() } } catch {}
}
# 环境变量只借用一次，读完就还回去，别把后续构建/命令也带偏
foreach ($k in $envSaved.Keys) {
  if ($null -eq $envSaved[$k]) { Remove-Item "Env:$k" -ErrorAction SilentlyContinue } else { Set-Item "Env:$k" $envSaved[$k] }
}
if ($tempRoot -and -not $KeepDataDir -and (Test-Path -LiteralPath $tempRoot)) {
  Start-Sleep -Milliseconds 900
  $ok = $false
  for ($try = 0; $try -lt 3 -and -not $ok; $try++) {
    try { [IO.Directory]::Delete($tempRoot, $true); $ok = $true } catch { Start-Sleep -Milliseconds 700 }
  }
  if (-not $ok) {
    Get-Process renomio -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq (Resolve-Path -LiteralPath $Exe).Path } | ForEach-Object { $_.Kill() }
    Start-Sleep -Milliseconds 900
    try { [IO.Directory]::Delete($tempRoot, $true) } catch { Write-Host "临时数据目录没删干净：$tempRoot" }
  }
}

$red = @()
if ($unnamedSwitches.Count -gt 0) { $red += "$($unnamedSwitches.Count) 个开关无名：$($unnamedSwitches -join ', ')" }
if ($unnamedFields.Count -gt 0) { $red += "$($unnamedFields.Count) 个字段无名：$($unnamedFields -join ', ')" }
# 同名开关也是红：1.8.0 只查「有没有名字」，于是六条空规则都念「“” → “”」也判通过。
# 一张屏上两个开关念同一个名字，读屏按「开关」跳转时分不清是哪一条，等于没有名字。
if ($dupes.Count -gt 0) { $red += "$($dupes.Count) 组同名开关：$($dupes -join ' / ')" }
# 场景缺口也是红：漏读一个现场就等于把判据的分母偷偷缩小（A-85）。
if ($missing.Count -gt 0) { $red += "$($missing.Count) 个场景没读到：$($missing -join ', ')" }
if ($red.Count -gt 0) {
  Write-Host ("判据见红：" + ($red -join '；'))
  exit 2
}
$skippedNote = if ($script:foregroundSkipped.Count -gt 0) {
  "；前台交互已关，跳过 $($script:foregroundSkipped.Count) 个现场（$($script:foregroundSkipped -join ' / ')），它们没算进本次分母"
} else { '' }
Write-Host "判据通过：$($samples.Count) 个现场 / $totalSwitch 个开关 + $totalField 个字段全部有可访问名，无同名开关，场景无缺口$skippedNote"
exit 0
