/**
 * 批量元数据写回（metaBatch）自测：纯逻辑，不启动 GUI。
 *
 * 关键语义：
 * - 每个文件的请求只带它自己 supportedFields 里的字段：后端遇到不认识的字段会
 *   **整文件拒绝**（metaedit/mod.rs 的 allowed 校验），带错一个就整批白跑；
 * - 多文件取值不一致且用户没填、也没点清空的字段，不许当成「清空」写下去；
 * - 没有任何字段落在身上的可写文件不发请求（避免无意义重写与 .bak）；
 * - 不可写格式仍发一次空请求，让后端给明确拒绝原因，不被前端吞掉。
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'renomio-metabatch-'));

function transpile(name) {
  const source = readFileSync(join(root, 'src', 'lib', `${name}.ts`), 'utf8');
  // fileName 必须是 .ts：默认按 .tsx 解析会把 `Partial<Record<...>>` 当 JSX 标签拆散
  const out = ts.transpileModule(source, {
    fileName: `${name}.ts`,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const file = join(outDir, `${name}.mjs`);
  writeFileSync(file, out);
  return pathToFileURL(file).href;
}

const M = await import(transpile('metaBatch'));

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

const IMAGE_FIELDS = ['title', 'description', 'keywords', 'model', 'city'];
const AUDIO_FIELDS = ['title', 'artist', 'album', 'comment', 'lyrics', 'cover'];

const snap = (path, format, supportedFields, fields = {}, extra = {}) => ({
  path,
  kind: format === 'MP3' ? 'audio' : 'image',
  format,
  writable: true,
  supportedFields,
  fields,
  cover: null,
  warnings: [],
  unsupportedReason: null,
  ...extra,
});

const JPG = snap('D:\\p\\a.jpg', 'JPEG', IMAGE_FIELDS, { title: '照片 A', model: 'X-T5' });
const MP3 = snap('D:\\p\\b.mp3', 'MP3', AUDIO_FIELDS, { title: '歌名 B', artist: '歌手' });

const base = (extra = {}) => ({
  snaps: [JPG],
  selected: [],
  cleared: [],
  values: {},
  mixed: [],
  touched: [],
  coverPath: null,
  clearCover: false,
  coverSupported: false,
  ...extra,
});

// 1) 单文件：只带勾中且有值的字段
{
  const plan = M.planMetaBatch(base({ selected: ['title'], values: { title: '新标题' } }));
  check('单文件：发 1 条请求', plan.requests.length === 1, JSON.stringify(plan.requests));
  check('单文件：只带勾中的字段', Object.keys(plan.requests[0].fields).join(',') === 'title');
  check('单文件：备份始终开启', plan.requests[0].backup === true);
  check('单文件：没有未改动文件', plan.untouched.length === 0);
  check('单文件：没有待填字段', plan.pending.length === 0);
}

// 2) 混合格式：字段按文件裁剪，不适用字段只发给支持的格式
{
  const plan = M.planMetaBatch(base({
    snaps: [JPG, MP3],
    selected: ['title', 'model'],
    values: { title: '统一标题', model: 'X100' },
  }));
  const byPath = Object.fromEntries(plan.requests.map((r) => [r.path, r]));
  check('混合格式：两个文件各发一条', plan.requests.length === 2, JSON.stringify(plan.requests));
  check('混合格式：jpg 同时带 title 与 model', Object.keys(byPath[JPG.path].fields).sort().join(',') === 'model,title');
  check('混合格式：mp3 只带 title，不带 model', Object.keys(byPath[MP3.path].fields).join(',') === 'title');
  check('混合格式：跳过的文件数按字段统计', plan.skippedByField.model === 1, JSON.stringify(plan.skippedByField));
  check('混合格式：覆盖数按字段统计', plan.coverage.model === 1 && plan.coverage.title === 2, JSON.stringify(plan.coverage));
  const outside = plan.requests.filter((r) => {
    const s = r.path === JPG.path ? JPG : MP3;
    return Object.keys(r.fields).some((id) => !s.supportedFields.includes(id));
  });
  check('不变量：请求里的字段都在该文件的 supportedFields 内', outside.length === 0, JSON.stringify(outside));
}

// 3) 只勾不适用字段：该格式的文件不发请求（不产生无意义重写）
{
  const plan = M.planMetaBatch(base({
    snaps: [JPG, MP3],
    selected: ['model'],
    values: { model: 'X100' },
  }));
  check('只勾图片字段：mp3 记入未改动', plan.untouched.includes(MP3.path));
  check('只勾图片字段：只发 jpg 一条', plan.requests.length === 1 && plan.requests[0].path === JPG.path);
}

// 4) 多文件取值不一致、用户没填也没清空：不许写成空串
{
  const plan = M.planMetaBatch(base({
    snaps: [JPG, MP3],
    selected: ['title'],
    values: { title: '' },
    mixed: ['title'],
  }));
  check('取值不一致且未填：标为待填字段', plan.pending.join(',') === 'title', JSON.stringify(plan.pending));
  check('取值不一致且未填：不产生任何写入请求', plan.requests.length === 0, JSON.stringify(plan.requests));
  check('取值不一致且未填：两个文件都记未改动', plan.untouched.length === 2);
}

// 5) 用户手动清空输入框（touched）：视为明确清空
{
  const plan = M.planMetaBatch(base({
    snaps: [JPG, MP3],
    selected: ['title'],
    values: { title: '' },
    mixed: ['title'],
    touched: ['title'],
  }));
  check('手动清空：不再算待填', plan.pending.length === 0);
  check('手动清空：两个文件都收到空值（清空）',
    plan.requests.length === 2 && plan.requests.every((r) => r.fields.title === ''), JSON.stringify(plan.requests));
}

// 6) 点「清空」按钮：清空优先于待填判断
{
  const plan = M.planMetaBatch(base({
    snaps: [JPG, MP3],
    selected: ['title'],
    cleared: ['title'],
    values: { title: '' },
    mixed: ['title'],
  }));
  check('点清空：不算待填', plan.pending.length === 0);
  check('点清空：各文件都带空串', plan.requests.every((r) => r.fields.title === ''));
}

// 7) 不可写格式：仍发空请求，让后端给明确拒绝原因
{
  const heic = snap('D:\\p\\c.heic', 'HEIC', [], {}, {
    writable: false, unsupportedReason: 'HEIC 解码能力缺失',
  });
  const plan = M.planMetaBatch(base({
    snaps: [JPG, heic],
    selected: ['title'],
    values: { title: 'T' },
  }));
  check('不可写格式：仍有一条请求（拒绝可见）', plan.requests.some((r) => r.path === heic.path));
  check('不可写格式：请求不带字段', Object.keys(plan.requests.find((r) => r.path === heic.path).fields).length === 0);
  check('不可写格式：不计入未改动', !plan.untouched.includes(heic.path));
  check('不可写格式：不计入字段覆盖统计', plan.coverage.title === 1, JSON.stringify(plan.coverage));
}

// 8) 空框且没编辑过（文件本来就是空值）：不写
{
  const plan = M.planMetaBatch(base({ selected: ['description'], values: { description: '' } }));
  check('空框未编辑：不发请求', plan.requests.length === 0 && plan.untouched.length === 1);
  check('空框未编辑：不算待填（原文就是空）', plan.pending.length === 0);
}

// 9) 封面只发给支持封面的音频
{
  const MP3B = snap('D:\\p\\b2.mp3', 'MP3', AUDIO_FIELDS, { title: '歌名 B2' });
  const plan = M.planMetaBatch(base({
    snaps: [MP3, MP3B],
    coverSupported: true,
    coverPath: 'D:\\p\\cover.jpg',
  }));
  check('封面：所有音频请求都带 coverPath',
    plan.requests.length === 2 && plan.requests.every((r) => r.coverPath === 'D:\\p\\cover.jpg'));
  check('封面：只改封面也算改动（不进未改动）', plan.untouched.length === 0);
}

// 10) 结果汇总
{
  const results = [
    { path: 'a', ok: true }, { path: 'b', ok: false }, { path: 'c', ok: true },
  ];
  const sum = M.summarizeMetaBatch(results, ['d', 'e']);
  check('汇总：总数含未改动', sum.total === 5 && sum.requested === 3, JSON.stringify(sum));
  check('汇总：成功/失败/未改动分列', sum.ok === 2 && sum.failed === 1 && sum.untouched === 2, JSON.stringify(sum));
}

// 11) 取值分布
{
  const mixed = M.mixedFields([JPG, MP3], ['title', 'model', 'album']);
  check('取值分布：只返回取值不唯一的字段', mixed.map((m) => m.id).sort().join(',') === 'title', JSON.stringify(mixed));
  check('取值分布：给出不同取值个数', mixed[0]?.variants === 2, JSON.stringify(mixed));
  check('取值分布：单文件不产生不一致', M.mixedFields([JPG], ['title']).length === 0);
}

// 12) 字段支持度三态
{
  check('支持度：全部可写文件支持 = full', M.fieldSupport([JPG, MP3], 'title').level === 'full');
  check('支持度：部分支持 = partial，并给出分数',
    M.fieldSupport([JPG, MP3], 'model').level === 'partial'
    && M.fieldSupport([JPG, MP3], 'model').supported === 1
    && M.fieldSupport([JPG, MP3], 'model').total === 2);
  check('支持度：无人支持 = none', M.fieldSupport([MP3], 'model').level === 'none');
}

console.log(`\n批量元数据写回：${pass} 通过 / ${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
