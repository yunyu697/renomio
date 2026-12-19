/**
 * 方案参数（USER0–USER9 随方案保存与套用）自测：
 * A 段 normalizeParams 兼容旧数据；B 段 planUserSlots 只认规则真正引用的槽；
 * C 段 planParamsPatch 只写非空槽；D 段方案落盘与按 id 改参数。
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const outDir = path.join(appRoot, 'node_modules', '.cache', 'plans-params-test');

// plans.ts 走 localStorage：先装一个内存实现再 import
const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => { memory.set(key, String(value)); },
  removeItem: (key) => { memory.delete(key); },
  clear: () => memory.clear(),
};

buildSync({
  entryPoints: [path.join(appRoot, 'src', 'lib', 'plans.ts')],
  bundle: true,
  format: 'esm',
  outdir: outDir,
  logLevel: 'silent',
});

const {
  PARAM_SLOTS, loadSavedPlans, normalizeParams, planParamsPatch, planUserSlots,
  savePlan, savePlanParams,
} = await import(pathToFileURL(path.join(outDir, 'plans.js')).href);

let pass = 0;
const fail = [];
const check = (name, ok, detail = '') => {
  if (ok) { pass += 1; return; }
  fail.push(`${name}${detail ? ` — ${detail}` : ''}`);
  console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
};

// A. normalizeParams
const empty = normalizeParams(undefined);
check('缺省参数补齐为 10 个空串', empty.length === PARAM_SLOTS && empty.every((v) => v === ''));
const short = normalizeParams(['甲', '乙']);
check('短数组按索引落位、尾巴补空', short.length === PARAM_SLOTS && short[0] === '甲' && short[1] === '乙' && short[2] === '');
const long = normalizeParams(Array.from({ length: 14 }, (_, i) => `v${i}`));
check('超长数组截断到 10 槽', long.length === PARAM_SLOTS && long[9] === 'v9');
const dirty = normalizeParams([1, null, 'x', {}, 'y']);
check('非字符串槽退回空串', dirty[0] === '' && dirty[1] === '' && dirty[2] === 'x' && dirty[4] === 'y');

// B. planUserSlots
const addRule = { id: 'r1', type: 'add', enabled: true, mode: 'direct', position: 'suffix', text: '<USER1>-', applyExt: false, applyDir: false };
check('add 模板里的 USER1 被认出', JSON.stringify(planUserSlots([addRule])) === '[1]');

const numberRule = { id: 'r2', type: 'number', enabled: true, mode: 'sequence', start: 1, step: 1, digits: 3, expression: '<USER3>-<#>' };
check('number 表达式里的 USER3 被认出', JSON.stringify(planUserSlots([numberRule])) === '[3]');

const replaceRule = { id: 'r3', type: 'replace', enabled: true, find: 'a', replace: '<USER0>x', useRegex: false, caseSensitive: true };
check('replace 里的 USER0 落到 0 号槽', JSON.stringify(planUserSlots([replaceRule])) === '[0]');

const dupRule = { id: 'r4', type: 'add', enabled: true, mode: 'direct', position: 'suffix', text: '<USER1><USER9>', applyExt: false, applyDir: false };
check('多个槽去重并按槽号排序', JSON.stringify(planUserSlots([addRule, dupRule])) === '[1,9]');

const plainRule = { id: 'r5', type: 'add', enabled: true, mode: 'direct', position: 'suffix', text: '<NAME>', applyExt: false, applyDir: false };
check('不引用 USER 的方案没有参数槽', planUserSlots([plainRule]).length === 0);

// C. planParamsPatch
const onlyZero = planParamsPatch(['零号', '', '', '', '', '', '', '', '', '']);
check('只填 USER0 时只写 userVar0', JSON.stringify(Object.keys(onlyZero)) === '["userVar0"]' && onlyZero.userVar0 === '零号');
const withRest = planParamsPatch(['', '', '二号', '', '', '', '', '', '', '']);
check('填了 USER2 时写 userVars 且不碰 userVar0', !('userVar0' in withRest) && Array.isArray(withRest.userVars) && withRest.userVars[1] === '二号');
check('全空参数不产生设置补丁', Object.keys(planParamsPatch(undefined)).length === 0);

// D. 落盘：保存 → 按 id 改参数 → 载入读回
const rules = [addRule];
const saved = savePlan('相机整理', rules);
check('保存方案写入一条', saved.length === 1 && saved[0].name === '相机整理');
check('未给参数时参数全空', saved[0].params.length === PARAM_SLOTS && saved[0].params.every((v) => v === ''));

const withParams = savePlanParams(saved[0].id, ['项目甲', '', '', '', '', '', '', '', '', '']);
check('按 id 改参数成功', withParams[0].params[0] === '项目甲');
check('改参数不动规则条数', withParams[0].rules.length === 1);

const overwritten = savePlan('相机整理', rules, ['项目乙']);
check('同名覆盖时采用传入的参数', overwritten[0].params[0] === '项目乙');
const inherited = savePlan('相机整理', rules);
check('同名覆盖未给参数时沿用上次的值', inherited[0].params[0] === '项目乙');

const reloaded = loadSavedPlans();
check('重新读取仍是同一份参数', reloaded.length === 1 && reloaded[0].params[0] === '项目乙');

// 旧数据兼容：手写一条没有 params 的记录
memory.set('renomio.saved-plans', JSON.stringify([
  { id: 'legacy', name: '旧方案', rules: [plainRule], savedAt: 1 },
]));
const legacy = loadSavedPlans();
check('旧方案缺 params 字段时补成空槽', legacy.length === 1 && legacy[0].params.length === PARAM_SLOTS && legacy[0].params.every((v) => v === ''));

console.log(`\n方案参数守卫：${pass} 通过 / ${fail.length} 失败`);
if (fail.length) process.exit(1);