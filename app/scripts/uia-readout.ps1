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
  [switch]$UseRealProfile,
  [switch]$KeepOpen,
  [switch]$KeepDataDir,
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
  Start-Sleep -Milliseconds 2200
}

function Get-All { $win.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition) }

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
  foreach ($e in (Get-All)) {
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
    foreach ($e in (Get-All)) {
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
  foreach ($e in (Get-All)) {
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

# 字段：输入框、下拉、单选、滑块、数字微调。开关已经由 Get-Toggles 覆盖，这里不重复收。
$fieldTypes = @('Edit', 'ComboBox', 'RadioButton', 'Slider', 'Spinner')
function Get-Fields {
  $out = @()
  foreach ($e in (Get-All)) {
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

function Get-Sample([string]$id) {
  $sw = @(Get-Toggles)
  $fld = @(Get-Fields)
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
$samples += Get-Sample 'empty'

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
  foreach ($e in (Get-All)) { if ($e.Current.ControlType -eq $CT::TabItem) { $tabs += $e.Current.Name } }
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

$result = [pscustomobject]@{
  window               = $win.Current.Name
  dataRoot             = $dataRootNote
  rulesAdded           = $added
  samples              = $samples
  totalSwitchCount     = $totalSwitch
  totalFieldCount      = $totalField
  unnamedSwitchCount   = $unnamedSwitches.Count
  unnamedFieldCount    = $unnamedFields.Count
  unnamedSwitches      = $unnamedSwitches
  unnamedFields        = $unnamedFields
  duplicateSwitchNames = @($dupes | Select-Object -Unique)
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
if ($red.Count -gt 0) {
  Write-Host ("判据见红：" + ($red -join '；'))
  exit 2
}
Write-Host "判据通过：$totalSwitch 个开关 + $totalField 个字段全部有可访问名，且无同名开关"
exit 0
