# 命令行无头执行

Renomio 的规则引擎在前端 TypeScript（替换 / 编号 / 模板 / 脚本 / 内码 / 加密等 13 类规则），
Rust 侧只做一件事：**执行算好的改名计划**。所以命令行不做「给它一个空目录、它自己想规则」，
而是吃一份与界面「应用」完全同形的计划 JSON——同一份计划在界面点「应用」和在命令行跑，
走的是同一条两阶段改名、同一份批次日志，撤销也共享。

这样做的代价与收益：

- 代价：要先有工具（脚本 / Excel / 别的程序）把名字算出来。
- 收益：规则语义只有一套，CLI 不会和界面出现「同一个正则两边结果不同」这类分裂。

## 用法

```text
renomio apply --plan <plan.json> [--dry-run] [--report <out.json>]
              [--data-dir <dir>] [--policy skip|suffix|overwrite]
renomio undo  --data-dir <dir> --batch <batchId> [--report <out.json>]
renomio --version
renomio --help
```

| 参数 | 说明 |
| --- | --- |
| `--plan` | 计划 JSON 路径（必填，`apply` 用） |
| `--dry-run` | 只体检不执行：逐条给 `rename / skip / conflict / invalid`，不写盘、不建批次日志 |
| `--report` | 把完整结果（含逐条明细）另写一份 JSON，方便下游脚本解析 |
| `--data-dir` | 数据目录；不写则用计划里的 `dataDir`。`undo` 必填 |
| `--policy` | 覆盖计划里的冲突策略：`skip` / `suffix` / `overwrite` |
| `--batch` | 要撤销的批次号（`apply` 的输出里有） |

## 计划 JSON

```json
{
  "dataDir": "C:\\Users\\me\\AppData\\Roaming\\app.renomio.desktop",
  "items": [
    { "id": "1", "source": "D:/a/IMG_0001.jpg", "targetName": "2024 春 001.jpg", "isDir": false }
  ],
  "options": {
    "policy": "skip",
    "skipReadonly": true,
    "windowsSafe": true,
    "roots": ["D:/a"]
  }
}
```

- `items[].id` 只要求批次内唯一（撤销时按它对应回原路径）；`targetName` 只是**文件名**，不含目录。
- `options` 可整体省略，字段也各有默认值（`policy=skip`、`windowsSafe=true`）。
- `roots` 是界面侧的「限定在本目录内」护栏；命令行可按需给出，留空即不设限。
- 路径可写正斜杠，也可写相对路径：CLI 入口统一转成本机分隔符并补成绝对路径再交给 core
  （core 的 `\\?\` 长路径前缀不接受 `/`，这是踩过的坑）。

## 输出与退出码

每次调用都在 stdout 打**一行 JSON**（`--report` 写的是同一份内容），错误信息另走 stderr：

```json
{"ok":true,"dryRun":true,"total":3,"rename":2,"skip":1,"conflict":0,"invalid":0,"blocked":false,"report":{...}}
```

| 退出码 | 含义 |
| --- | --- |
| 0 | 成功；`--dry-run` 且无阻断项也算 0 |
| 1 | 有条目失败（`apply` 的 `failed > 0` / `undo` 的 `failed > 0`） |
| 2 | 参数或文件错误（缺 `--plan`、计划不存在、JSON 坏、批次不存在……） |
| 3 | `--dry-run` 发现阻断项（源不可访问、目标名非法、按策略会跳过） |

阻断项口径与界面一致：`skip` 策略下「目标已存在」记 `conflict` 并阻断；
`suffix` / `overwrite` 记 `rename`，在 `reason` 里说明会怎么处理。

**只改大小写不算冲突**：`A.txt → a.txt` 这类只有大小写差异的计划判为 `rename`——执行时源会先挪到
临时名，目标路径随即腾空，`dry-run` 与真执行的结论因此一致。（1.6.3 前这里曾判成 `conflict`、
`dry-run` 报 exit 3，而真执行却成功。）

## 示例（PowerShell）

```powershell
# 1) 体检：先看清会发生什么
renomio apply --plan .\plan.json --dry-run --report .\dry.json
if ($LASTEXITCODE -eq 3) { throw "有阻断项，先看 dry.json 的 report.items" }

# 2) 执行：拿到批次号
$out = renomio apply --plan .\plan.json | ConvertFrom-Json
$out | Select-Object applied, skipped, failed, batch

# 3) 反悔：按批次号整体撤销（界面的「操作历史」里也能撤）
$dataDir = (Get-Content .\plan.json -Raw | ConvertFrom-Json).dataDir
renomio undo --data-dir $dataDir --batch $out.batch
```

文中的 `renomio` 指 `renomio.exe` 本体：装好的用安装目录里那个，本地开发用
`app\src-tauri\target\debug\renomio.exe`（debug 构建不隐藏控制台）。`--data-dir` 必须是执行时用的那一个。

## 边界

- **不隐藏窗口的问题**：发布构建是 `windows_subsystem = "windows"`（无控制台），所以 CLI 在打印前
  先 `AttachConsole(ATTACH_PARENT_PROCESS)` 挂到调用方控制台。从 `cmd` / PowerShell 直接调用正常；
  从某些 IDE 的「不建控制台」方式启动时可能拿不到 stdout，此时用 `--report` 落文件更稳。
- **不做的**：CLI 不算规则、不读界面方案库、不监听目录。要在没有界面的机器上批量改名，
  目前的做法是「别处算好名字 → 生成计划 → `apply`」。
- 撤销依赖数据目录里的批次日志；把 `dataDir` 指到别的目录，`undo` 会报「批次不存在」。

## 守卫

`npm run test:cli`（`scripts/test-cli.ps1`，35 条）跑完整链路：dry-run 计数与「不动文件、不建批次」、
真改名、真撤销、冲突 exit 3、非法名与缺失源 exit 3、`--report` 落盘可解析、`--help`、未知参数 exit 2、
缺参 exit 2、「正斜杠路径」与「仅改大小写不报阻断」两条回归。前置是先 `cargo build`（脚本只检测产物，不代为构建）。