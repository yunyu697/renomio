// 发布构建时隐藏控制台窗口
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();

    // 命令行模式：先挂上父进程控制台（发布构建是无控制台的 GUI 子系统），再解析。
    // 必须在任何 println 之前完成，否则 stdout 句柄会先被取成空。
    if rename_studio_lib::cli::is_cli(&args) {
        rename_studio_lib::cli::attach_console();
        rename_studio_lib::cli::run(&args);
    }

    // 版本查询：与 Cargo.toml 的包版本一致（构建前由 VERSION 注入），故与发布 tag 一致。
    if std::env::args().any(|a| a == "--version" || a == "-V") {
        println!("renomio {}", env!("CARGO_PKG_VERSION"));
        return;
    }

    // 进程起点时间戳：GUI 子系统下 stdout 不可靠，直接落盘到 startup.log
    rename_studio_lib::mark_process_start();
    rename_studio_lib::run()
}