/* verify:all —— 门禁单入口（1.10.1 · P-03；1.10.2 · A-96 并行调度）
 *
 * 为什么要有：1.10.0 之前的全链是 19 行 `cmd` 批处理 + 手敲 npm，谁漏一步只有自己知道，
 * 而且 `[X]=-1` 这种「被 kill 掉」的读数还要靠人肉分辨。这里把同一串步骤收进一个脚本：
 *   · 逐步打 `[ID]=退出码`，任一步非 0 整体非 0；
 *   · 默认跑完全部步骤（隔离的判据不该因为前面红了就不跑），`--fail-fast` 才提前停；
 *   · 每步 stdout/stderr 落到 `e2e/probe-out/verify-all/<ID>.log`，控制台只留结论；
 *   · 子进程一律 `windowsHide`，不占前台。
 *
 * 1.10.2 只动调度，不动判据：19 步按依赖图并行，`--jobs=N` 给并发上限（默认按核数收敛，
 * `--jobs=1` 复现老的全串行行为）。依赖只有两条是真依赖：
 *   · 探针与三皮肤 E2E 读 `dist` → 必须等 BUILD；
 *   · `a11y:check` 读 `e2e/probe-out/a11y.json` → 必须等 A11Y-PROBE，`a11y:selftest` 再等 `a11y:check`。
 * 其余各步互不共享输入：三皮肤 E2E 端口各自现取、`user-data-dir` 带 pid、截图与报告按皮肤分家。
 *
 * 用法：
 *   node scripts/verify-all.mjs              全跑（并行，默认 jobs）
 *   node scripts/verify-all.mjs --jobs=1     复现 1.10.1 的全串行
 *   node scripts/verify-all.mjs --list       只列步骤与依赖
 *   node scripts/verify-all.mjs --only=BUILD,A11Y
 *   node scripts/verify-all.mjs --fail-fast
 *   node scripts/verify-all.mjs --self-test  自证 5 条（聚合、红不掩盖、依赖未完成不启动、并发上限）
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const OUT = path.join(APP_ROOT, 'e2e', 'probe-out', 'verify-all');

/** 顺序即控制台汇报顺序；`deps` 才是调度顺序。BUILD 之外读 dist 的步骤都写 BUILD。
 *  `heavy: true` = 起浏览器 / 跑渲染矩阵的重步骤：它们之间再分一层并发上限，
 *  否则三皮肤 E2E 加动效矩阵同时压在同一台机上，CDP 会超时、固定 sleep 会不够（实测踩过）。 */
/** 并发跑时 CDP 单条命令的预算。串行 12s 够用，多进程抢同一台机时同一句 evaluate 会排队，
 *  不放宽就会把「排队长」判成「页面没响应」（1.10.2 首轮 4 并发踩过：Runtime.evaluate 超时）。 */
const E2E_ENV = { E2E_CDP_TIMEOUT_MS: '30000', E2E_WAIT_TIMEOUT_MS: '40000' };

const STEPS = [
  { id: 'BUILD', name: 'tsc + vite 构建', npm: 'build' },
  { id: 'MOTION-PROBE', name: '动效真渲染探针（probe-motion）', node: 'e2e/probe-motion.mjs', deps: ['BUILD'], heavy: true, group: 'render', groupLimit: 2 },
  { id: 'A11Y-PROBE', name: '无障碍与焦点探针（probe-a11y）', node: 'e2e/probe-a11y.mjs', deps: ['BUILD'], heavy: true, group: 'render', groupLimit: 2 },
  /* 设计稿是几何基准（design-audit 直接量它们）：稿侧漂一寸，parity 的令牌还可能是绿的，
     所以把「稿 ↔ 应用」的渲染级核对本身也纳入门禁，别让改稿变成没人核的静默变更。 */
  { id: 'DESIGN-AUDIT', name: '设计稿渲染核对（稿 ↔ 应用）', node: 'e2e/design-audit.mjs', deps: ['BUILD'], heavy: true, group: 'render', groupLimit: 2 },
  { id: 'E2E-HIG', name: '三皮肤 E2E · HIG', node: 'e2e/run.mjs', env: { E2E_UI: 'hig', ...E2E_ENV }, deps: ['BUILD'], heavy: true, group: 'app' },
  { id: 'E2E-FLUENT', name: '三皮肤 E2E · Fluent', node: 'e2e/run.mjs', env: { E2E_UI: 'fluent', ...E2E_ENV }, deps: ['BUILD'], heavy: true, group: 'app' },
  { id: 'E2E-MATERIAL', name: '三皮肤 E2E · Material', node: 'e2e/run.mjs', env: { E2E_UI: 'material', ...E2E_ENV }, deps: ['BUILD'], heavy: true, group: 'app' },
  { id: 'MOTION', name: '动效静态门禁', npm: 'test:motion' },
  { id: 'MOTION-SELF', name: '动效门禁自证', npm: 'test:motion:selftest', deps: ['MOTION'] },
  { id: 'PARITY', name: '设计对齐门禁', npm: 'design:parity' },
  { id: 'PLANS', name: '方案参数门禁', npm: 'test:plans' },
  { id: 'PLANRUN', name: '多目录执行门禁', npm: 'test:planrun' },
  { id: 'META', name: '元信息字段门禁', npm: 'test:meta' },
  { id: 'TOKENS', name: '设计令牌门禁', npm: 'tokens:check' },
  { id: 'PREVIEW', name: '预览收口门禁', npm: 'test:preview' },
  { id: 'VERSION', name: '版本一致性门禁', npm: 'version:check' },
  { id: 'TODO', name: '待办清单门禁', npm: 'todo:check' },
  { id: 'TODO-SELF', name: '待办门禁自证', npm: 'todo:selftest', deps: ['TODO'] },
  { id: 'A11Y', name: '无障碍引用与焦点门禁', npm: 'a11y:check', deps: ['A11Y-PROBE'] },
  { id: 'A11Y-SELF', name: '无障碍门禁自证', npm: 'a11y:selftest', deps: ['A11Y'] },
];

/** 默认并发：按核数收敛到 [2,4]，再高对这三家（浏览器 / 渲染 / 静态检查混跑）没有收益。 */
function defaultJobs() {
  const cores = os.cpus()?.length || 4;
  return Math.min(4, Math.max(2, Math.floor(cores / 4)));
}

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

/**
 * 依赖图调度：只有「依赖全部结束且未拉红」的步骤才会被放行。
 * 依赖拉红（或 fail-fast 已触发）的步骤记 `skipped`，不计入通过数——跳过的步骤不许冒充绿。
 */
async function runPlan(steps, { jobs = 1, heavyJobs = 1, failFast = false, runner = runStep, log = (s) => process.stdout.write(`${s}\n`) } = {}) {
  const t0 = Date.now();
  const byId = new Map(steps.map((s) => [s.id, s]));
  const done = new Map(); // id -> { code, ms, skipped? }
  const queue = [...steps];
  const running = new Map(); // id -> Promise
  let heavyRunning = 0;
  let peak = 0;
  let failed = false;

  /* 同组互斥：`group` 把「抢同一份机器资源」的步骤圈在一起（三皮肤 E2E 各起一个应用实例，
     并行跑不是排队而是互相拖死：实测 3 个并发各自 691/786/805s，单跑只需 119/193s）。
     组内默认只跑一个，`groupLimit` 可放宽。组限制与 heavy 限制是两把独立的闸，同时生效。 */
  const groupRunning = new Map();
  const groupLimitOf = (step) => (step.group ? (Number(step.groupLimit) || 1) : Infinity);
  const groupFull = (step) => Boolean(step.group) && (groupRunning.get(step.group) || 0) >= groupLimitOf(step);

  const usable = (step) => (step.deps || []).filter((d) => byId.has(d));

  while (queue.length > 0 || running.size > 0) {
    let started = false;
    if (!(failFast && failed)) {
      for (let i = 0; i < queue.length && running.size < jobs;) {
        const step = queue[i];
        const deps = usable(step);
        const ready = deps.every((d) => done.has(d) && done.get(d).code === 0);
        const blocked = deps.some((d) => done.has(d) && done.get(d).code !== 0);
        if (!done.has(step.id) && (ready || blocked)) {
          queue.splice(i, 1);
          if (blocked) {
            done.set(step.id, { code: -1, ms: 0, skipped: true, blockedBy: deps.filter((d) => done.get(d).code !== 0) });
            log(`[${step.id}] 跳过：依赖 ${done.get(step.id).blockedBy.join(',')} 未通过`);
          } else if (step.heavy && heavyRunning >= heavyJobs) {
            queue.splice(i, 0, step); // 重步骤排到下个空位，不占轻步骤的名额
            i += 1;
          } else if (groupFull(step)) {
            queue.splice(i, 0, step); // 同组已满：让位给别的组，别把并发浪费在互相拖死上
            i += 1;
          } else {
            if (step.heavy) heavyRunning += 1;
            if (step.group) groupRunning.set(step.group, (groupRunning.get(step.group) || 0) + 1);
            running.set(step.id, runner(step).then((r) => {
              if (step.heavy) heavyRunning -= 1;
              if (step.group) groupRunning.set(step.group, (groupRunning.get(step.group) || 1) - 1);
              done.set(step.id, r);
              running.delete(step.id);
              return r;
            }));
            started = true;
          }
        } else {
          i += 1;
        }
      }
    }
    peak = Math.max(peak, running.size);
    if (running.size === 0 && queue.length === 0) break;
    if (running.size === 0 && !started) {
      /* 死锁兜底：剩下的是被 fail-fast 拦下的，直接跳过 */
      for (const step of queue.splice(0)) done.set(step.id, { code: -1, ms: 0, skipped: true, blockedBy: ['fail-fast'] });
      break;
    }
    if (running.size > 0) {
      const r = await Promise.race([...running.entries()].map(([id, p]) => p.then((res) => ({ id, res }))));
      if (r.res.code !== 0) {
        failed = true;
        for (const line of tail(r.res.log, 6)) log(`      ${line}`);
      }
    }
  }

  const elapsedMs = Date.now() - t0;
  const results = steps.map((s) => ({ id: s.id, name: s.name, ...(done.get(s.id) || { code: -1, ms: 0, skipped: true }) }));
  const red = results.filter((r) => r.code !== 0);
  return { results, red, elapsedMs, peak };
}

async function runAll(steps, { jobs, heavyJobs, failFast }) {
  fs.mkdirSync(OUT, { recursive: true });
  const startedAt = Date.now();
  /* 调用方没给 --heavy 时按默认口径补齐；不能留 undefined，否则 runPlan 的默认值会退成 1，
     实测表现为「4 并发却只有一个重步骤在跑」（1.10.2 踩过）。 */
  heavyJobs = Math.max(1, Math.min(Number(heavyJobs) || Math.min(4, jobs), jobs));
  process.stdout.write(`verify:all  ${steps.length} 步 · jobs=${jobs} · heavy=${heavyJobs}\n`);
  const runner = (step) => {
    process.stdout.write(`[${step.id}] 开始 · ${step.name}\n`);
    return runStep(step).then((r) => {
      process.stdout.write(`[${step.id}]=${r.code}  ${(r.ms / 1000).toFixed(1)}s\n`);
      return r;
    });
  };
  const { results, red, elapsedMs, peak } = await runPlan(steps, {
    jobs,
    heavyJobs,
    failFast,
    runner,
    log: (s) => process.stdout.write(`${s}\n`),
  });
  const summary = {
    at: new Date(startedAt).toISOString(),
    jobs,
    heavyJobs,
    peakJobs: peak,
    elapsedMs,
    total: results.length,
    passed: results.filter((r) => !r.skipped && r.code === 0).length,
    skipped: results.filter((r) => r.skipped).map((r) => r.id),
    red: red.map((r) => r.id),
    steps: results.map(({ id, code, ms, skipped }) => ({ id, code, ms, ...(skipped ? { skipped: true } : {}) })),
  };
  fs.writeFileSync(path.join(OUT, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  process.stdout.write(`\n${'='.repeat(60)}\n`);
  for (const r of results) {
    const tag = r.skipped ? 'SKIP' : r.code === 0 ? 'PASS' : 'FAIL';
    process.stdout.write(`${tag}  ${r.id.padEnd(12)} ${(r.ms / 1000).toFixed(1)}s  ${r.name}\n`);
  }
  process.stdout.write(`VERIFY-ALL  ${red.length === 0 ? 'PASS' : 'FAIL'}  ${summary.passed}/${results.length} 通过 · jobs=${jobs}/heavy=${heavyJobs}（峰值 ${peak}）· 总耗时 ${(elapsedMs / 1000).toFixed(1)}s\n`);
  return red.length === 0 ? 0 : 1;
}

/* 自证：不跑真门禁，用假的步骤与假 runner 证明调度语义 */
async function selfTest() {
  const fake = (id, code, ms = 0) => ({
    id,
    name: `假步骤 ${id}`,
    run: () => new Promise((r) => { setTimeout(() => r({ code, ms, log: path.join(OUT, 'self-test.log') }), ms); }),
  });
  const quiet = () => {};
  const plan = async (steps, jobs, heavyJobs = jobs) => {
    const byId = new Map(steps.map((s) => [s.id, s]));
    const wrapped = steps.map((s) => ({ id: s.id, name: s.name, deps: s.deps || [], heavy: s.heavy === true, group: s.group, groupLimit: s.groupLimit, __fake: s }));
    const out = await runPlan(wrapped, {
      jobs,
      heavyJobs,
      runner: (w) => byId.get(w.id).run(),
      log: quiet,
    });
    return { ...out, ran: out.results.filter((r) => !r.skipped).map((r) => r.id) };
  };

  const cases = [
    {
      name: '三步全绿 → 整体 0',
      expect: 0,
      run: () => plan([fake('A', 0), fake('B', 0), fake('C', 0)], 1).then((o) => ({ got: o.red.length ? 1 : 0, note: `跑到 ${o.ran.join(',')}` })),
    },
    {
      name: '中间一步红 → 整体非 0',
      expect: 1,
      run: () => plan([fake('A', 0), fake('B', 7), fake('C', 0)], 1).then((o) => ({ got: o.red.length ? 1 : 0, note: `红 ${o.red.map((r) => r.id).join(',')}` })),
    },
    {
      name: '红不掩盖后续步骤（三步都跑到）',
      expect: 1,
      run: () => plan([fake('A', 2), fake('B', 0), fake('C', 0)], 1).then((o) => ({ got: o.red.length ? 1 : 0, ok: o.ran.length === 3, note: `跑到 ${o.ran.join(',')}` })),
    },
    {
      name: '依赖未完成不启动（依赖拉红 → 后继跳过）',
      expect: 1,
      run: () => {
        const a = fake('A', 3);
        const b = fake('B', 0);
        b.deps = ['A'];
        return plan([a, b], 2).then((o) => ({ got: o.red.length ? 1 : 0, ok: !o.ran.includes('B') && o.results.find((r) => r.id === 'B').skipped === true, note: `实际跑 ${o.ran.join(',') || '（无）'}` }));
      },
    },
    {
      name: '并发上限生效（6 步 × 40ms，jobs=2 → 峰值 ≤2 且 >1）',
      expect: 0,
      run: () => {
        const steps = ['A', 'B', 'C', 'D', 'E', 'F'].map((id) => fake(id, 0, 40));
        return plan(steps, 2).then((o) => ({ got: o.red.length ? 1 : 0, ok: o.peak <= 2 && o.peak > 1, note: `峰值并发 ${o.peak}` }));
      },
    },
    {
      name: '重步骤单独限流（4 个 heavy、jobs=4 但 heavy=1 → 峰值 1）',
      expect: 0,
      run: () => {
        const steps = ['A', 'B', 'C', 'D'].map((id) => ({ ...fake(id, 0, 40), heavy: true }));
        return plan(steps, 4, 1).then((o) => ({ got: o.red.length ? 1 : 0, ok: o.peak === 1, note: `峰值 ${o.peak}（期望 1）` }));
      },
    },
    {
      /* 同组互斥：三皮肤 E2E 并行不是排队而是互相拖死（实测 691/786/805s vs 单跑 119/193s），
         所以组闸必须真的只放一个进去，且旁边别的组还能同时跑（别把并发整体压成 1）。 */
      name: '同组互斥（同组 3 步 + 异组 2 步、jobs=4 → 同组同时只有 1 个）',
      expect: 0,
      run: () => {
        const perGroup = new Map();
        let maxInGroup = 0;
        let maxAll = 0;
        let live = 0;
        const mk = (id, group) => ({
          id,
          name: id,
          deps: [],
          heavy: true,
          group,
          run: async () => {
            live += 1;
            maxAll = Math.max(maxAll, live);
            if (group) { const n = (perGroup.get(group) || 0) + 1; perGroup.set(group, n); maxInGroup = Math.max(maxInGroup, n); }
            await new Promise((r) => setTimeout(r, 40));
            if (group) perGroup.set(group, (perGroup.get(group) || 1) - 1);
            live -= 1;
            return { code: 0, ms: 40, log: path.join(OUT, 'self-test.log') };
          },
        });
        const steps = [mk('E1', 'app'), mk('E2', 'app'), mk('E3', 'app'), mk('R1', 'render'), mk('R2', 'render')];
        return plan(steps, 4, 4).then((o) => ({ got: o.red.length ? 1 : 0, ok: maxInGroup === 1 && maxAll > 1, note: `同组峰值 ${maxInGroup}（期望 1）、总峰值 ${maxAll}（期望 >1）` }));
      },
    },
  ];

  let bad = 0;
  for (const c of cases) {
    const { got, ok = true, note } = await c.run();
    const hit = got === c.expect && ok;
    console.log(`${hit ? 'PASS' : 'FAIL'}  自证「${c.name}」：${note}，整体退出码 ${got}（期望 ${c.expect}）`);
    if (!hit) bad += 1;
  }
  console.log(`${cases.length - bad}/${cases.length} 通过`);
  if (bad > 0) process.exitCode = 1;
}

const argv = process.argv.slice(2);
if (argv.includes('--list')) {
  for (const s of STEPS) {
    const deps = (s.deps || []).join(',') || '—';
    console.log(`${s.id.padEnd(12)} ${s.name}  → ${s.node || `npm run ${s.npm}`}  依赖 ${deps}`);
  }
  process.exit(0);
}
if (argv.includes('--self-test')) {
  await selfTest();
} else {
  const only = (argv.find((a) => a.startsWith('--only=')) || '').replace('--only=', '');
  const jobsArg = (argv.find((a) => a.startsWith('--jobs=')) || '').replace('--jobs=', '');
  const heavyArg = (argv.find((a) => a.startsWith('--heavy=')) || '').replace('--heavy=', '');
  const jobs = jobsArg ? Math.max(1, Number(jobsArg) || 1) : defaultJobs();
  const heavyJobs = heavyArg ? Math.max(1, Number(heavyArg) || 1) : Math.min(4, jobs);
  const picked = only
    ? STEPS.filter((s) => only.split(',').map((x) => x.trim().toUpperCase()).includes(s.id))
    : STEPS;
  if (picked.length === 0) {
    console.error(`没有匹配的步骤：${only}`);
    process.exit(1);
  }
  const code = await runAll(picked, { jobs, heavyJobs, failFast: argv.includes('--fail-fast') });
  process.exitCode = code;
}
