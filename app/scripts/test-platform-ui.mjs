/**
 * 平台差异自测（设置页「权限」区块只在 Windows 出现）。
 *
 * 判据五条：
 *  A. 界面：`权限` 区块整体挂在 `env.os === 'windows'` 上，非 Windows 连 testid 都不渲染。
 *  B. 导航：非 Windows 时该页签标题不再是「权限与运行」，而是「运行环境」。
 *  C. 启动：`alwaysAdmin` 只在 Windows 上触发管理员重启（否则 macOS / Linux 每次启动报一次错）。
 *  D. 命令：`relaunchElevated` 在非 Windows 直接返回，不调桥接、不弹失败提示。
 *  E. 事实：Rust 侧非 Windows 的 `relaunch_elevated` 明确返回错误（界面闸门的依据）。
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const read = (rel) => {
  const abs = path.join(appRoot, rel);
  return existsSync(abs) ? readFileSync(abs, 'utf8') : '';
};

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const drawer = read(path.join('src', 'components', 'Drawer.tsx'));
const store = read(path.join('src', 'store.ts'));
const rust = read(path.join('src-tauri', 'src', 'lib.rs'));

console.log('\nA. 界面：权限区块按平台出现');
check('权限区块有 testid', drawer.includes('data-testid="privilege-section"'));
check(
  '权限区块挂在 env.os === windows 上',
  /\{env\.os === 'windows' && \(\s*<section className="settings-section" data-testid="privilege-section">/.test(drawer),
);
check(
  '管理员开关仍只在权限区块内（不被挪到别处）',
  (drawer.match(/switch-always-admin/g) || []).length === 1,
);

console.log('\nB. 导航：非 Windows 改叫「运行环境」');
check(
  '页签标题按平台取 settings.navSystem / settings.runtime',
  /item\.id === 'system' && env\.os !== 'windows' \? t\('settings\.runtime'\) : t\(item\.labelKey\)/.test(drawer),
);

console.log('\nC. 启动：只在 Windows 尝试提权');
check('启动分支带 env.os === windows', /settings\.alwaysAdmin && env\.os === 'windows'/.test(store));
check('不会再无条件调用（旧写法已消失）', !/else if \(settings\.alwaysAdmin\) \{/.test(store));

console.log('\nD. 命令：非 Windows 不调用桥接');
check(
  'relaunchElevated 先判平台再调桥接',
  /relaunchElevated: async \(\) => \{[\s\S]{0,400}?get\(\)\.env\?\.os !== 'windows'[\s\S]{0,200}?return;[\s\S]{0,600}?relaunchAsAdmin\(\)/.test(store),
);
check('平台兜底有日志点比（elevation.unsupported）', store.includes("'elevation.unsupported'"));

console.log('\nE. 事实：Rust 非 Windows 明确不支持');
check(
  'not(windows) 的 relaunch_elevated 返回错误',
  /#\[cfg\(not\(windows\)\)\]\s*fn relaunch_elevated\(\) -> Result<bool, String> \{\s*Err\(/.test(rust),
);

console.log(`\n平台差异自测 ${pass}/${pass + fail} 通过`);
if (fail > 0) process.exit(1);
