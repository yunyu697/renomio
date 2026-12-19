//! 命令行入口（无头执行）：把「算好的改名计划」交给 core 跑，或撤销某个批次。
//!
//! 为什么不在这里算规则：规则引擎在 `src/lib`（TypeScript：替换 / 编号 / 模板 / 脚本 /
//! 内码 / 加密等 13 类规则），Rust 侧只负责**执行计划**。所以 `apply --plan` 吃的是
//! `{dataDir, items, options}`，与前端 `apply_plan` 入参同形——同一份计划在界面里点「应用」
//! 和在命令行里跑，走的是同一条两阶段改名与同一份批次日志，撤销也共享。
//!
//! 用法：
//! ```text
//! renomio apply --plan <plan.json> [--dry-run] [--report <out.json>]
//!                [--data-dir <dir>] [--policy skip|suffix|overwrite]
//! renomio undo  --data-dir <dir> --batch <batchId> [--report <out.json>]
//! renomio --version | --help
//! ```
//!
//! 退出码：0 成功（dry-run 且无阻断项）／1 有条目失败／2 参数或文件错误／3 dry-run 发现阻断项。
//! 阻断项 = 源不可访问、目标名非法、按策略会跳过（目标已存在且策略为 skip）。

use std::fs;
use std::path::PathBuf;
use std::process::exit;

use renomio_core::platform::native_path;
use renomio_core::rename::{ApplyItem, ApplyOptions};
use renomio_core::Core;
use serde::Deserialize;

const EXIT_OK: i32 = 0;
const EXIT_FAILED: i32 = 1;
const EXIT_USAGE: i32 = 2;
const EXIT_BLOCKED: i32 = 3;

const USAGE: &str = "\
Renomio 命令行（无头执行）

用法：
  renomio apply --plan <plan.json> [--dry-run] [--report <out.json>]
                [--data-dir <dir>] [--policy skip|suffix|overwrite]
  renomio undo  --data-dir <dir> --batch <batchId> [--report <out.json>]
  renomio --version
  renomio --help

plan.json 形状（与界面「应用」的入参一致）：
  {
    \"dataDir\": \"C:\\\\Users\\\\me\\\\AppData\\\\Roaming\\\\app.renomio.desktop\",
    \"items\": [{ \"id\": \"1\", \"source\": \"D:\\\\a\\\\IMG_0001.jpg\",
                \"targetName\": \"2024 春 001.jpg\", \"isDir\": false }],
    \"options\": { \"policy\": \"skip\", \"skipReadonly\": true,
                 \"windowsSafe\": true, \"roots\": [\"D:\\\\a\"] }
  }

退出码：0 成功／1 有条目失败／2 参数或文件错误／3 dry-run 发现阻断项。";

#[derive(Default)]
struct Flags {
    plan: Option<String>,
    data_dir: Option<String>,
    report: Option<String>,
    policy: Option<String>,
    batch: Option<String>,
    dry_run: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlanFile {
    #[serde(default)]
    data_dir: Option<String>,
    #[serde(default)]
    items: Vec<ApplyItem>,
    #[serde(default)]
    options: ApplyOptions,
}

/// 发布构建是 `windows_subsystem = "windows"`（无控制台），从 cmd/PowerShell 调用时
/// 要主动挂到父进程控制台，否则 println 全部落空。必须在**首次**访问 stdout 之前调用。
#[cfg(windows)]
pub fn attach_console() {
    use windows::Win32::System::Console::{AttachConsole, ATTACH_PARENT_PROCESS};
    unsafe {
        let _ = AttachConsole(ATTACH_PARENT_PROCESS);
    }
}

#[cfg(not(windows))]
pub fn attach_console() {}

/// 参数首位是这些词就按命令行处理，不去开窗口。
pub fn is_cli(args: &[String]) -> bool {
    matches!(
        args.first().map(|s| s.as_str()),
        Some("apply") | Some("undo") | Some("help") | Some("--help") | Some("-h")
    )
}

fn fail(message: impl Into<String>) -> ! {
    let message = message.into();
    println!("{}", serde_json::json!({ "ok": false, "error": message }));
    eprintln!("renomio: {message}");
    exit(EXIT_USAGE);
}

/// 把命令行/计划里的路径收敛成 core 能吃的样子。
///
/// 两个必须处理的事实：
/// 1. `native_path` 会给绝对路径加 `\\?\` 前缀，而 `\\?\` **不接受 `/` 分隔符**
///    （`fs::rename` 会报 os error 123）。外部脚本用正斜杠写 JSON 很常见，这里统一换回本机分隔符。
/// 2. 相对路径在 `\\?\` 下语义不明，先按当前工作目录转绝对。
fn local_path(raw: &str) -> String {
    let text = if cfg!(windows) { raw.replace('/', "\\") } else { raw.to_string() };
    let path = PathBuf::from(&text);
    if path.is_absolute() {
        return text;
    }
    match std::env::current_dir() {
        Ok(cwd) => cwd.join(path).to_string_lossy().to_string(),
        Err(_) => text,
    }
}

fn finish(value: serde_json::Value, report: Option<&str>, code: i32) -> ! {
    let text = value.to_string();
    if let Some(path) = report {
        if let Err(err) = fs::write(native_path(&PathBuf::from(local_path(path))), text.as_bytes()) {
            eprintln!("renomio: 写报告失败：{err}");
            exit(EXIT_USAGE);
        }
    }
    println!("{text}");
    exit(code);
}

fn parse_flags(args: &[String]) -> Flags {
    let mut flags = Flags::default();
    let mut i = 0;
    while i < args.len() {
        let mut step = 1;
        match args[i].as_str() {
            "--plan" => {
                flags.plan = Some(
                    args.get(i + 1)
                        .cloned()
                        .unwrap_or_else(|| fail("--plan 缺少取值")),
                );
                step = 2;
            }
            "--data-dir" => {
                flags.data_dir = Some(
                    args.get(i + 1)
                        .cloned()
                        .unwrap_or_else(|| fail("--data-dir 缺少取值")),
                );
                step = 2;
            }
            "--report" => {
                flags.report = Some(
                    args.get(i + 1)
                        .cloned()
                        .unwrap_or_else(|| fail("--report 缺少取值")),
                );
                step = 2;
            }
            "--policy" => {
                let value = args
                    .get(i + 1)
                    .cloned()
                    .unwrap_or_else(|| fail("--policy 缺少取值"));
                if !matches!(value.as_str(), "skip" | "suffix" | "overwrite") {
                    fail(format!("--policy 只接受 skip | suffix | overwrite，收到 {value}"));
                }
                flags.policy = Some(value);
                step = 2;
            }
            "--batch" => {
                flags.batch = Some(
                    args.get(i + 1)
                        .cloned()
                        .unwrap_or_else(|| fail("--batch 缺少取值")),
                );
                step = 2;
            }
            "--dry-run" => flags.dry_run = true,
            "--help" | "-h" => {
                println!("{USAGE}");
                exit(EXIT_OK);
            }
            other => fail(format!("未知参数：{other}（用 --help 看用法）")),
        }
        i += step;
    }
    flags
}

fn read_plan(path: &str) -> PlanFile {
    let raw = fs::read_to_string(local_path(path))
        .unwrap_or_else(|err| fail(format!("读计划失败：{err}")));
    let mut plan: PlanFile = serde_json::from_str(&raw)
        .unwrap_or_else(|err| fail(format!("计划 JSON 解析失败：{err}")));
    for item in plan.items.iter_mut() {
        item.source = local_path(&item.source);
    }
    if let Some(dir) = plan.data_dir.clone() {
        plan.data_dir = Some(local_path(&dir));
    }
    plan
}

fn run_apply(args: &[String]) -> ! {
    let flags = parse_flags(args);
    let plan_path = flags
        .plan
        .as_deref()
        .unwrap_or_else(|| fail("apply 需要 --plan <plan.json>"));
    let plan = read_plan(plan_path);
    let data_dir = flags
        .data_dir
        .clone()
        .map(|d| local_path(&d))
        .or(plan.data_dir.clone())
        .unwrap_or_else(|| fail("缺少数据目录：用 --data-dir 指定，或在计划里写 dataDir"));

    let mut opts = plan.options;
    if let Some(policy) = flags.policy.clone() {
        opts.policy = policy;
    }

    let core = Core::new(&data_dir);
    if flags.dry_run {
        let report = core.preflight(plan.items, &opts);
        let blocked = report.blocked;
        let value = serde_json::json!({
            "ok": true,
            "dryRun": true,
            "total": report.items.len(),
            "rename": report.rename,
            "skip": report.skip,
            "conflict": report.conflict,
            "invalid": report.invalid,
            "blocked": blocked,
            "report": report,
        });
        finish(value, flags.report.as_deref(), if blocked { EXIT_BLOCKED } else { EXIT_OK });
    }

    let outcome = core
        .apply(plan.items, &opts)
        .unwrap_or_else(|err| fail(format!("改名失败：{err}")));
    let failed = outcome.failed.len();
    let value = serde_json::json!({
        "ok": true,
        "dryRun": false,
        "batch": outcome.batch.id,
        "applied": outcome.applied.len(),
        "skipped": outcome.skipped.len(),
        "failed": failed,
        "report": outcome,
    });
    finish(
        value,
        flags.report.as_deref(),
        if failed > 0 { EXIT_FAILED } else { EXIT_OK },
    );
}

fn run_undo(args: &[String]) -> ! {
    let flags = parse_flags(args);
    let data_dir = flags
        .data_dir
        .clone()
        .map(|d| local_path(&d))
        .unwrap_or_else(|| fail("undo 需要 --data-dir <dir>"));
    let batch = flags
        .batch
        .clone()
        .unwrap_or_else(|| fail("undo 需要 --batch <batchId>"));
    let core = Core::new(&data_dir);
    let outcome = core
        .undo(&batch)
        .unwrap_or_else(|err| fail(format!("撤销失败：{err}")));
    let failed = outcome.failed.len();
    let value = serde_json::json!({
        "ok": true,
        "batch": outcome.batch.id,
        "restored": outcome.restored.len(),
        "failed": failed,
        "report": outcome,
    });
    finish(
        value,
        flags.report.as_deref(),
        if failed > 0 { EXIT_FAILED } else { EXIT_OK },
    );
}

/// 入口；不返回（内部按退出码 exit）。
pub fn run(args: &[String]) -> ! {
    match args.first().map(|s| s.as_str()) {
        Some("apply") => run_apply(&args[1..]),
        Some("undo") => run_undo(&args[1..]),
        Some("help") | Some("--help") | Some("-h") => {
            println!("{USAGE}");
            exit(EXIT_OK);
        }
        _ => fail("未知子命令（用 --help 看用法）"),
    }
}