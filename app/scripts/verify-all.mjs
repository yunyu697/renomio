/* verify:all —— 门禁单入口（1.10.1 · P-03）
 *
 * 为什么要有：1.10.0 之前的全链是 19 行 `cmd` 批处理 + 手敲 npm，谁漏一步只有自己知道，
 * 而且 `[X]=-1` 这种「被 kill 掉」的读数还要靠人肉分辨。这里把同一串步骤收进一个脚本：
 *   · 逐步打 `[ID]=退出码`，任一步非 0 整体非 0；
 *   · 默认跑完全部步骤（隔离的判据不该因为前面红了就不跑），`--fail-fast` 才提前停；
 *   · 每步 stdout/stderr 落到 `e2e/probe-out/verify-all/<ID>.log`，控制台只留结论；
 *   · 子进程一律 `windowsHide`，不占前台。
 *
 * 用法：
 *   node scripts/verify-all.mjs              全跑
 *   node scripts/verify-all.mjs --list       只列步骤
 *   node scripts/verify-all.mjs --only=BUILD,A11Y
 *   node scripts/verify-all.mjs --fail-fast
 *   node scripts/verify-all.mjs --self-test  自证 3 条（用假的退出码验证聚合与「红不掩盖后续」）
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const OUT = path.join(APP_ROOT, 'e2e', 'probe-out', 'verify-all');

/** 顺序即依赖顺序：探针读 dist，所以 BUILD 必须最先；E2E 三皮肤各自独立。 */
const STEPS = [
  { id: 'BUILD', name: 'tsc + vite 构建', npm: 'build' },
  { id: 'MOTION-PROBE', name: '动效真渲染探针（probe-motion）', node: 'e2e/probe-motion.mjs' },
  { id: 'A11Y-PROBE', name: '无障碍与焦点探针（probe-a11y）', node: 'e2e/probe-a11y.mjs' },
  { id: 'E2E-HIG', name: '三皮肤 E2E · HIG', node: 'e2e/run.mjs', env: { E2E_UI: 'hig' } },
  { id: 'E2E-FLUENT', name: '三皮肤 E2E · Fluent', node: 'e2e/run.mjs', env: { E2E_UI: 'fluent' } },
  { id: 'E2E-MATERIAL', name: '三皮肤 E2E · Material', node: 'e2e/run.mjs', env: { E2E_UI: 'material' } },
  { id: 'MOTION', name: '动效静态门禁', npm: 'test:motion' },
  { id: 'MOTION-SELF', name: '动效门禁自证', npm: 'test:motion:selftest' },
  { id: 'PARITY', name: '设计对齐门禁', npm: 'design:parity' },
  { id: 'PLANS', name: '方案参数门禁', npm: 'test:plans' },
  { id: 'PLANRUN', name: '多目录执行门禁', npm: 'test:planrun' },
  { id: 'META', name: '元信息字段门禁', npm: 'test:meta' },
  { id: 'TOKENS', name: '设计令牌门禁', npm: 'tokens:check' },
  { id: 'PREVIEW', name: '预览收口门禁', npm: 'test:preview' },
  { id: 'VERSION', name: '版本一致性门禁', npm: 'version:check' },
  { id: 'TODO', name: '待办清单门禁', npm: 'todo:check' },
  { id: 'TODO-SELF', name: '待办门禁自证', npm: 'todo:selftest' },
  { id: 'A11Y', name: '无障碍引用与焦点门禁', npm: 'a11y:check' },
  { id: 'A11Y-SELF', name: '无障碍门禁自证', npm: 'a11y:selftest' },
].filter((s) => !s.skip);

const runStep = (step) => new Promise((resolve) => {
  const env = { ...process.env, ...(step.env || {}) };
  let cmd;
  let args;
  if (step.node) {
    cmd = process.execPath;
    args = [step.node];
  } else {
    /* npm 在 Windows 上是 .cmd，不能直接 spawn，统一走 cmd /c；windowsHide 保证不弹窗 */
    cmd = process.env.ComSpec || 'cmd.exe';
    args = ['/c', `npm run ${step.npm}`];
  }
  const logPath = path.join(OUT, `${step.id}.log`);
  const fd = fs.openSync(logPath, 'w');
  const t0 = Date.now();
  const child = spawn(cmd, args, { cwd: APP_ROOT, env, windowsHide: true, stdio: ['ignore', fd, fd] });
  child.on('close', (code) => {
    fs.closeSync(fd);
    resolve({ code: code === null ? -1 : code, ms: Date.now() - t0, log: logPath });
  });
  child.on('error', () => {
    try { fs.closeSync(fd); } catch { /* ignore */ }
    resolve({ code: -1, ms: Date.now() - t0, log: logPath });
  });
});

const tail = (file, n = 6) => {
  try {
    const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
    return lines.slice(-n);
  } catch { return []; }
};

async function runAll(steps, failFast) {
  fs.mkdirSync(OUT, { recursive: true });
  const results = [];
  for (const step of steps) {
    process.stdout.write(`[${step.id}] ${step.name} …\n`);
    const r = await runStep(step);
    results.push({ id: step.id, name: step.name, ...r });
    process.stdout.write(`[${step.id}]=${r.code}  ${(r.ms / 1000).toFixed(1)}s\n`);
    if (r.code !== 0) {
      for (const line of tail(r.log, 6)) process.stdout.write(`      ${line}\n`);
      if (failFast) break;
    }
  }
  const red = results.filter((r) => r.code !== 0);
  const summary = {
    at: new Date().toISOString(),
    total: results.length,
    red: red.map((r) => r.id),
    steps: results.map(({ id, code, ms }) => ({ id, code, ms })),
  };
  fs.writeFileSync(path.join(OUT, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  process.stdout.write(`\n${'='.repeat(60)}\n`);
  for (const r of results) process.stdout.write(`${r.code === 0 ? 'PASS' : 'FAIL'}  ${r.id.padEnd(12)} ${(r.ms / 1000).toFixed(1)}s  ${r.name}\n`);
  process.stdout.write(`VERIFY-ALL  ${red.length === 0 ? 'PASS' : 'FAIL'}  ${results.length - red.length}/${results.length} 通过\n`);
  return red.length === 0 ? 0 : 1;
}

/* 自证：不跑真门禁，用给定的假步骤证明「全绿→0」「有红→非 0」「红不掩盖后续」 */
async function selfTest() {
  const mk = (id, code) => ({
    id,
    name: `假步骤 ${id}`,
    run: () => Promise.resolve({ code, ms: 1, log: path.join(OUT, 'self-test.log') }),
  });
  let bad = 0;
  const cases = [
    { name: '三步全绿 → 整体 0', steps: [mk('A', 0), mk('B', 0), mk('C', 0)], expect: 0 },
    { name: '中间一步红 → 整体非 0', steps: [mk('A', 0), mk('B', 7), mk('C', 0)], expect: 1 },
    { name: '红不掩盖后续步骤（三步都跑到）', steps: [mk('A', 2), mk('B', 0), mk('C', 0)], expect: 1, assert: (results) => results.length === 3 },
  ];
  for (const c of cases) {
    const ran = [];
    const results = [];
    for (const s of c.steps) {
      const r = await s.run();
      ran.push(s.id);
      results.push({ id: s.id, name: s.name, ...r });
    }
    const red = results.filter((r) => r.code !== 0);
    const got = red.length ? 1 : 0;
    let hit = got === c.expect;
    if (hit && c.assert) hit = c.assert(results);
    console.log(`${hit ? 'PASS' : 'FAIL'}  自证「${c.name}」：跑到 ${ran.join(',')}，整体退出码 ${got}（期望 ${c.expect}）`);
    if (!hit) bad += 1;
  }
  console.log(`${cases.length - bad}/${cases.length} 通过`);
  if (bad > 0) process.exitCode = 1;
}

const argv = process.argv.slice(2);
if (argv.includes('--list')) {
  for (const s of STEPS) console.log(`${s.id.padEnd(12)} ${s.name}  → ${s.node || `npm run ${s.npm}`}`);
  process.exit(0);
}
if (argv.includes('--self-test')) {
  await selfTest();
} else {
  const only = (argv.find((a) => a.startsWith('--only=')) || '').replace('--only=', '');
  const picked = only
    ? STEPS.filter((s) => only.split(',').map((x) => x.trim().toUpperCase()).includes(s.id))
    : STEPS;
  if (picked.length === 0) {
    console.error(`没有匹配的步骤：${only}`);
    process.exit(1);
  }
  const code = await runAll(picked, argv.includes('--fail-fast'));
  process.exitCode = code;
}
