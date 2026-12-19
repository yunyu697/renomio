/**
 * CSV → 对照表（`map` 规则）的导入层。
 *
 * 场景：档案、行政、素材库的「旧名 → 新名」通常已经有一张表（Excel 另存的 CSV/TSV），
 * 手抄进 textarea 既慢又容易错。这里把前两列读成 `parseMapTable` 能吃的表格文本，
 * 让导入与手填走**同一条**解析与替换路径（不新增第二套语义）。
 *
 * 口径：
 * - 前两列 = 旧名 / 新名；第三列及以后忽略（Excel 常带备注列）。
 * - 分隔符按首行自动判定（`,` / `;` / 制表符），引号内的分隔符与换行按 RFC 4180 处理。
 * - 首行若写着 old/new/原名/新名 之类的表头，自动跳过（`headerSkipped`）。
 * - 生成时按 `mapTable` 的语法转义：`\` → `\\`、`=` → `\=`、首尾空格 → `\s`。
 *   含制表符的单元格**跳过并报错**——表格语法里制表符就是分隔符，没有任何写法能表达它。
 * - 新名为空 = 删掉命中的片段（与手填空值同义）。
 */

export type CsvMapErrorCode =
  | 'too-few-columns'
  | 'empty-key'
  | 'unclosed-quote'
  | 'tab-in-field';

export interface CsvMapError {
  code: CsvMapErrorCode;
  /** 记录起始的物理行号（1 起，含表头） */
  line: number;
  /** 出问题的原文，截断到 60 字仅供展示 */
  text: string;
}

export interface CsvMapResult {
  /** 可直接写入 `rule.table` 的文本；没有有效行时为空串 */
  table: string;
  /** 实际写入的映射条数 */
  rows: number;
  headerSkipped: boolean;
  delimiter: ',' | ';' | '\t';
  errors: CsvMapError[];
}

/** 错误码 → 文案键（编辑器与测试共用一张表） */
export function csvMapErrorKey(code: CsvMapErrorCode): string {
  return {
    'too-few-columns': 'ruleErr.mapCsvColumns',
    'empty-key': 'ruleErr.mapCsvEmptyKey',
    'unclosed-quote': 'ruleErr.mapCsvQuote',
    'tab-in-field': 'ruleErr.mapCsvTab',
  }[code];
}

const HEADER_OLD = new Set([
  'old', 'old name', 'oldname', 'from', 'original',
  '原名', '旧名', '旧名称', '原文件名', '原名（含扩展名）', '原名称',
]);
const HEADER_NEW = new Set([
  'new', 'new name', 'newname', 'to', 'target',
  '新名', '新名称', '现名', '新文件名', '改名后', '目标名',
]);

/** 首行是不是表头：两列都写着列名才算（只看一列容易把真实数据当表头跳过） */
export function isMappingHeader(cells: string[]): boolean {
  if (cells.length < 2) return false;
  const a = cells[0].trim().toLowerCase();
  const b = cells[1].trim().toLowerCase();
  return HEADER_OLD.has(a) && HEADER_NEW.has(b);
}

/** 把一段文本写成 `mapTable` 的一个单元格（保留首尾空格、转义分隔符） */
export function escapeMapPart(raw: string): string {
  let text = raw;
  let lead = 0;
  while (lead < text.length && text[lead] === ' ') lead += 1;
  let tail = text.length;
  while (tail > lead && text[tail - 1] === ' ') tail -= 1;
  const head = '\\s'.repeat(lead);
  const back = '\\s'.repeat(text.length - tail);
  const body = text.slice(lead, tail);
  let out = '';
  for (const ch of body) {
    if (ch === '\\') out += '\\\\';
    else if (ch === '=') out += '\\=';
    else out += ch;
  }
  return head + out + back;
}

interface CsvRecord {
  cells: string[];
  line: number;
}

/** 首行引号外出现次数最多的候选分隔符；都没有就按逗号 */
function pickDelimiter(text: string): ',' | ';' | '\t' {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') i += 1;
      else quoted = !quoted;
      continue;
    }
    if (ch === '\n' && !quoted) break;
    if (!quoted && (ch === ',' || ch === ';' || ch === '\t')) counts[ch] += 1;
  }
  let best: ',' | ';' | '\t' = ',';
  let bestCount = 0;
  for (const key of [',', ';', '\t'] as const) {
    if (counts[key] > bestCount) {
      best = key;
      bestCount = counts[key];
    }
  }
  return best;
}

/** RFC 4180 子集：引号包裹、`""` 转义、引号内换行；未闭合的引号收下剩余内容并报错 */
function parseCsv(text: string, delimiter: string): { records: CsvRecord[]; errors: CsvMapError[] } {
  const records: CsvRecord[] = [];
  const errors: CsvMapError[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let recordLine = 1;
  let quoteLine = 1;
  let pendingQuote = false;

  const endCell = () => {
    cells.push(cell);
    cell = '';
  };
  const endRecord = () => {
    endCell();
    const any = cells.some((c) => c.length > 0);
    if (any) records.push({ cells, line: recordLine });
    cells = [];
    recordLine = line + 1;
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
        continue;
      }
      if (ch === '\n') line += 1;
      cell += ch;
      continue;
    }
    if (ch === '"' && cell.length === 0) {
      quoted = true;
      pendingQuote = true;
      quoteLine = line;
      continue;
    }
    if (ch === delimiter) {
      endCell();
      continue;
    }
    if (ch === '\r') continue;
    if (ch === '\n') {
      endRecord();
      line += 1;
      continue;
    }
    cell += ch;
  }
  if (quoted && pendingQuote) {
    errors.push({ code: 'unclosed-quote', line: quoteLine, text: cell.slice(0, 60) });
  }
  endRecord();
  return { records, errors };
}

const clip = (s: string) => (s.length > 60 ? s.slice(0, 60) : s);

/** CSV/TSV 文本 → 对照表文本。空表（没有可用行）返回 `table: ''`。 */
export function csvMappingToTable(source: string): CsvMapResult {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const delimiter = pickDelimiter(text);
  const parsed = parseCsv(text, delimiter);
  const errors = [...parsed.errors];
  const lines: string[] = [];
  let rows = 0;
  let headerSkipped = false;

  parsed.records.forEach((rec, index) => {
    if (index === 0 && isMappingHeader(rec.cells)) {
      headerSkipped = true;
      return;
    }
    const key = rec.cells[0] ?? '';
    const value = rec.cells[1] ?? '';
    if (rec.cells.length < 2) {
      errors.push({ code: 'too-few-columns', line: rec.line, text: clip(rec.cells.join(delimiter)) });
      return;
    }
    if (key.trim() === '') {
      errors.push({ code: 'empty-key', line: rec.line, text: clip(rec.cells.join(delimiter)) });
      return;
    }
    if (key.includes('\t') || value.includes('\t')) {
      errors.push({ code: 'tab-in-field', line: rec.line, text: clip(rec.cells.join(delimiter)) });
      return;
    }
    lines.push(`${escapeMapPart(key)}=${escapeMapPart(value)}`);
    rows += 1;
  });

  return {
    table: lines.join('\n'),
    rows,
    headerSkipped,
    delimiter,
    errors,
  };
}