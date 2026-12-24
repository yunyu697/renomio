# UIA 读屏读数：不看 DOM 属性，直接问 Windows 的无障碍接口「这个控件叫什么、读屏会念什么」。
# 用途：E2E 判据读的是 HTML 属性，这一支读的是 WebView2 把它映射给 UIA 之后的结果，
# 用来拦住「属性加了、真机读屏却仍念不出来」的情况（1.7.8 的设置页就是这种史）。
#
# 已知边界（实测，别再试第二条路）：WebView2 的 UIA provider 不支持 LiveSetting 属性，
# 读它、用它构造 PropertyCondition 都抛「不支持的属性。」，所以「播报会不会被念出来」
# 这一支无法自动化，只能真读屏（NVDA/讲述人）人工确认。本脚本不假装能验播报。
#
# 用法（任意 cwd 均可）：
#   pwsh -NoProfile -File app\scripts\uia-readout.ps1 -Exe app\src-tauri\target\release\renomio.exe -Out probe-out\uia.json
#   pwsh -NoProfile -File app\scripts\uia-readout.ps1 -KeepOpen          # 复用一个已开的窗口
#
# 退出码：0 = 读数成功且无名开关为 0；2 = 读到了，但存在没有可访问名的开关（判据见红）；
#         1 = 拿不到窗口/控件（视为失败，不许当作「没问题」）

param(
  [string]$Exe = '',
  [string]$Out = '',
  [switch]$KeepOpen,
  [int]$WaitMs = 12000
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
$CT = [System.Windows.Automation.ControlType]
$started = $null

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
  $started = Start-Process -FilePath $Exe -PassThru
  $deadline = (Get-Date).AddMilliseconds($WaitMs)
  while ((Get-Date) -lt $deadline -and -not $win) {
    Start-Sleep -Milliseconds 400
    $win = Get-Window 'Renomio'
  }
  if (-not $win) { Write-Error "启动后 $WaitMs ms 内没拿到窗口"; exit 1 }
  Start-Sleep -Milliseconds 1500
}

function Get-All { $win.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition) }

function Invoke-Click($el) { $el.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }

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

# 收当前可见树里所有带 TogglePattern 的元素（role=switch/checkbox 都会带）
function Get-Toggles {
  $out = @()
  foreach ($e in (Get-All)) {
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

# ---- 1. 主界面（PathBar 的遍历/目录/隐藏、规则卡开关都在这一层）----
$mainToggles = @(Get-Toggles)

# ---- 2. 设置窗：逐页签读 ----
$settingsOpened = $false
$openSettings = Find-Button '设置'
if ($openSettings) {
  Invoke-Click $openSettings
  Start-Sleep -Milliseconds 1600
  $settingsOpened = $true
}

$tabs = @()
if ($settingsOpened) {
  foreach ($e in (Get-All)) { if ($e.Current.ControlType -eq $CT::TabItem) { $tabs += $e.Current.Name } }
}

$pageReads = @()
if ($settingsOpened) {
  foreach ($tabName in $tabs) {
    if (-not (Select-Tab $tabName)) { continue }
    $labels = @()
    foreach ($e in (Get-All)) {
      $n = $e.Current.Name
      if ($n -and $e.Current.ControlType -eq $CT::Text -and $n.Length -le 24) { $labels += $n }
    }
    $sw = @(Get-Toggles)
    $pageReads += [pscustomobject]@{ tab = $tabName; switches = $sw; labels = @($labels | Select-Object -Unique) }
  }
}

# ---- 3. 汇总 ----
$unnamed = @()
foreach ($s in $mainToggles) { if (-not $s.name) { $unnamed += "main/$($s.type)/$($s.state)" } }
foreach ($p in $pageReads) { foreach ($s in $p.switches) { if (-not $s.name) { $unnamed += "$($p.tab)/$($s.type)/$($s.state)" } } }

$result = [pscustomobject]@{
  window             = $win.Current.Name
  mainSwitchCount    = $mainToggles.Count
  mainSwitches       = $mainToggles
  settingsOpened     = $settingsOpened
  tabs               = $tabs
  pages              = $pageReads
  totalSwitchCount   = $mainToggles.Count + (@($pageReads | ForEach-Object { $_.switches }).Count)
  unnamedSwitchCount = $unnamed.Count
  unnamed            = $unnamed
  liveSettingSupported = $false   # 实测：WebView2 provider 不支持，播报类只能真读屏
  readAt             = (Get-Date).ToString('s')
}

$json = $result | ConvertTo-Json -Depth 7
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

if ($unnamed.Count -gt 0) {
  Write-Host "判据见红：$($unnamed.Count) 个开关在 UIA 里没有可访问名 -> $($unnamed -join ', ')"
  exit 2
}
Write-Host "判据通过：$($result.totalSwitchCount) 个开关全部有可访问名"
exit 0
