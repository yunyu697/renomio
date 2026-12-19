# CLI（无头执行）守卫脚本：把「计划 JSON → dry-run → 执行 → 撤销」整条链路跑一遍。
# 前置：先 `cargo build --manifest-path src-tauri/Cargo.toml`（脚本只检测产物，不代为构建）。
# 用法：pwsh -NoProfile -File scripts/test-cli.ps1
$ErrorActionPreference = 'Stop'
$ErrorActionPreference = 'Continue'

$appRoot = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $appRoot 'src-tauri\target\debug\renomio.exe'
if (-not (Test-Path -LiteralPath $exe)) {
  Write-Host "找不到 $exe" -ForegroundColor Red
  Write-Host "先构建：cargo build --manifest-path src-tauri/Cargo.toml" -ForegroundColor Yellow
  exit 2
}

$script:pass = 0
$script:fail = New-Object System.Collections.Generic.List[string]
function Assert($ok, $name, $detail) {
  if ($ok) { $script:pass++ }
  else { $script:fail.Add("$name → $detail") }
}

function Invoke-Cli([string[]]$argv) {
  $out = & $exe @argv 2>&1 | ForEach-Object { "$_" }
  $code = $LASTEXITCODE
  $text = ($out -join "`n").Trim()
  $json = $null
  foreach ($line in $out) {
    $line = $line.Trim()
    if ($line.StartsWith('{')) {
      try { $json = $line | ConvertFrom-Json } catch { }
    }
  }
  return [pscustomobject]@{ Code = $code; Text = $text; Json = $json }
}

function Write-Plan($path, $obj) {
  $json = $obj | ConvertTo-Json -Depth 8
  [IO.File]::WriteAllText($path, $json, (New-Object System.Text.UTF8Encoding($false)))
}

function Names($dir) { (Get-ChildItem -LiteralPath $dir -Name | Sort-Object) -join ', ' }

# 临时根必须用长名绝对路径：$env:TEMP 会返回 8.3 短名（C:\Users\XXXXXX~1\...），
# 与 core 的 \\?\ 长路径前缀组合后会找不到文件（台账 WT-589 同源坑）。
$tempParent = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Temp'
$root = Join-Path $tempParent ("renomio-cli-test-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
$files = Join-Path $root 'files'
$data = Join-Path $root 'data'
New-Item -ItemType Directory -Path $files, $data -Force | Out-Null
$fwd = ($files.Replace('\', '/'))
$d4 = ($data.Replace('\', '/'))

try {
  foreach ($n in 'IMG_0001.jpg', 'IMG_0002.jpg', 'keep.txt') {
    [IO.File]::WriteAllText((Join-Path $files $n), $n)
  }
  $planPath = Join-Path $root 'plan.json'
  $dryPath = Join-Path $root 'dry.json'
  $applyPath = Join-Path $root 'apply.json'
  $undoPath = Join-Path $root 'undo.json'
  $reportPath = Join-Path $root 'report-default.json'

  # 全部 source 用正斜杠写，回归「\\?\ 不吃 /」这个坑
  Write-Plan $planPath @{
    dataDir = $d4
    items = @(
      @{ id = '1'; source = "$fwd/IMG_0001.jpg"; targetName = '2024 春 001.jpg'; isDir = $false },
      @{ id = '2'; source = "$fwd/IMG_0002.jpg"; targetName = '2024 春 002.jpg'; isDir = $false },
      @{ id = '3'; source = "$fwd/keep.txt"; targetName = 'keep.txt'; isDir = $false }
    )
    options = @{ policy = 'skip'; skipReadonly = $true; windowsSafe = $true; roots = @($fwd) }
  }

  # 1. dry-run：只报不写
  $r = Invoke-Cli @('apply', '--plan', $planPath, '--dry-run', '--report', $dryPath)
  Assert ($r.Code -eq 0) 'dry-run exit=0' "实际 $($r.Code)：$($r.Text)"
  Assert ($null -ne $r.Json) 'dry-run 输出 JSON' $r.Text
  if ($null -ne $r.Json) {
    Assert ($r.Json.rename -eq 2) 'dry-run rename=2' "实际 $($r.Json.rename)"
    Assert ($r.Json.skip -eq 1) 'dry-run skip=1' "实际 $($r.Json.skip)"
    Assert ($r.Json.invalid -eq 0) 'dry-run invalid=0' "实际 $($r.Json.invalid)"
    Assert ($r.Json.blocked -eq $false) 'dry-run 不阻断' "实际 $($r.Json.blocked)"
  }
  Assert (Test-Path -LiteralPath $dryPath) 'dry-run 写出 --report' 'report 文件不存在'
  if (Test-Path -LiteralPath $dryPath) {
    $dryJson = Get-Content -LiteralPath $dryPath -Raw | ConvertFrom-Json
    Assert ($dryJson.report.items.Count -eq 3) 'report.report.items 三条' "实际 $($dryJson.report.items.Count)"
    Assert ($dryJson.dryRun -eq $true) 'report 标注 dryRun' "实际 $($dryJson.dryRun)"
  }
  Assert ((Names $files) -eq 'IMG_0001.jpg, IMG_0002.jpg, keep.txt') 'dry-run 不动文件' (Names $files)
  $batchDir = Join-Path $data 'batches'
  Assert (-not (Test-Path -LiteralPath $batchDir)) 'dry-run 不建批次日志' "存在 $batchDir"

  # 2. 真执行
  $r = Invoke-Cli @('apply', '--plan', $planPath, '--report', $applyPath)
  Assert ($r.Code -eq 0) 'apply exit=0' "实际 $($r.Code)：$($r.Text)"
  if ($null -ne $r.Json) {
    Assert ($r.Json.applied -eq 2) 'apply applied=2' "实际 $($r.Json.applied)"
    Assert ($r.Json.failed -eq 0) 'apply failed=0' "实际 $($r.Json.failed)"
    $batch = $r.Json.batch
  } else { $batch = $null }
  Assert ((Names $files) -eq '2024 春 001.jpg, 2024 春 002.jpg, keep.txt') 'apply 真改名' (Names $files)

  # 3. 撤销
  if ($batch) {
    $r = Invoke-Cli @('undo', '--data-dir', $d4, '--batch', $batch, '--report', $undoPath)
    Assert ($r.Code -eq 0) 'undo exit=0' "实际 $($r.Code)：$($r.Text)"
    if ($null -ne $r.Json) { Assert ($r.Json.restored -eq 2) 'undo restored=2' "实际 $($r.Json.restored)" }
    Assert ((Names $files) -eq 'IMG_0001.jpg, IMG_0002.jpg, keep.txt') 'undo 真还原' (Names $files)
  } else {
    $script:fail.Add('undo → 拿不到批次号')
  }

  # 4. 冲突：目标已存在 + skip 策略 → exit 3
  $conflictPath = Join-Path $root 'conflict.json'
  Write-Plan $conflictPath @{
    dataDir = $d4
    items = @(@{ id = '1'; source = "$fwd/IMG_0001.jpg"; targetName = 'IMG_0002.jpg'; isDir = $false })
    options = @{ policy = 'skip' }
  }
  $r = Invoke-Cli @('apply', '--plan', $conflictPath, '--dry-run')
  Assert ($r.Code -eq 3) '冲突 dry-run exit=3' "实际 $($r.Code)"
  if ($null -ne $r.Json) { Assert ($r.Json.conflict -eq 1) '冲突 conflict=1' "实际 $($r.Json.conflict)" }
  Assert ((Names $files) -eq 'IMG_0001.jpg, IMG_0002.jpg, keep.txt') '冲突 dry-run 不动文件' (Names $files)

  # 5. 非法名 + 缺失源 → 都记 invalid，exit 3
  $badPath = Join-Path $root 'bad.json'
  Write-Plan $badPath @{
    dataDir = $d4
    items = @(
      @{ id = '1'; source = "$fwd/IMG_0001.jpg"; targetName = 'bad/name.jpg'; isDir = $false },
      @{ id = '2'; source = "$fwd/missing.jpg"; targetName = 'x.jpg'; isDir = $false }
    )
  }
  $r = Invoke-Cli @('apply', '--plan', $badPath, '--dry-run')
  Assert ($r.Code -eq 3) '非法名 dry-run exit=3' "实际 $($r.Code)"
  if ($null -ne $r.Json) { Assert ($r.Json.invalid -eq 2) '非法名 invalid=2' "实际 $($r.Json.invalid)" }

  # 6. 参数与用法
  $r = Invoke-Cli @('--help')
  Assert ($r.Code -eq 0) '--help exit=0' "实际 $($r.Code)"
  Assert ($r.Text -match '用法') '--help 有用法段' $r.Text.Substring(0, [Math]::Min(60, $r.Text.Length))
  $r = Invoke-Cli @('apply', '--bogus')
  Assert ($r.Code -eq 2) '未知参数 exit=2' "实际 $($r.Code)"
  $r = Invoke-Cli @('apply')
  Assert ($r.Code -eq 2) '缺 --plan exit=2' "实际 $($r.Code)"
  $r = Invoke-Cli @('apply', '--plan', (Join-Path $root 'nope.json'))
  Assert ($r.Code -eq 2) '计划不存在 exit=2' "实际 $($r.Code)"
  $r = Invoke-Cli @('undo', '--batch', 'deadbeef')
  Assert ($r.Code -eq 2) 'undo 缺 --data-dir exit=2' "实际 $($r.Code)"

  Write-Plan $reportPath @{
    dataDir = $d4
    items = @(@{ id = '1'; source = "$fwd/IMG_0001.jpg"; targetName = 'IMG_0001.jpg'; isDir = $false })
  }
  $r = Invoke-Cli @('apply', '--plan', $reportPath, '--dry-run')
  Assert ($r.Code -eq 0) '名称未变更算 skip 不阻断' "实际 $($r.Code)"
  if ($null -ne $r.Json) { Assert ($r.Json.skip -eq 1) '同名 skip=1' "实际 $($r.Json.skip)" }

  # 7. 仅大小写差异：执行时源会先挪到临时名、目标路径随即腾空，所以 dry-run 不能报阻断
  # （曾在这里判成「目标已存在」→ dry-run exit 3，而真执行却成功，脚本会误判为不可执行）
  $casePath = Join-Path $root 'case-only.json'
  Write-Plan $casePath @{
    dataDir = $d4
    items = @(@{ id = '1'; source = "$fwd/keep.txt"; targetName = 'KEEP.TXT'; isDir = $false })
    options = @{ policy = 'skip' }
  }
  $r = Invoke-Cli @('apply', '--plan', $casePath, '--dry-run')
  Assert ($r.Code -eq 0) '仅改大小写 dry-run exit=0' "实际 $($r.Code)：$($r.Text)"
  if ($null -ne $r.Json) { Assert ($r.Json.rename -eq 1) '仅改大小写 rename=1' "实际 $($r.Json.rename)" }
  $r = Invoke-Cli @('apply', '--plan', $casePath)
  Assert ($r.Code -eq 0) '仅改大小写 apply exit=0' "实际 $($r.Code)"
  $actual = @(Get-ChildItem -LiteralPath $files -Name)
  Assert ($actual -ccontains 'KEEP.TXT') '目录项大小写已改' ($actual -join ', ')
}
finally {
  if (Test-Path -LiteralPath $root) {
    [IO.Directory]::Delete($root, $true)
  }
}

Write-Host ""
if ($script:fail.Count -eq 0) {
  Write-Host "CLI 守卫：$($script:pass) 通过 / 0 失败" -ForegroundColor Green
  exit 0
}
Write-Host "CLI 守卫：$($script:pass) 通过 / $($script:fail.Count) 失败" -ForegroundColor Red
$script:fail | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
exit 1