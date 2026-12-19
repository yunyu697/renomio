/**
 * 「一套方案跑多目录」的纯逻辑层。
 *
 * 这里只做三件事：把预览结果按执行口径分类、把可执行行转成 applyPlan 的入参、
 * 把多个目录的结果合成一份汇总。真正的扫描与写盘由 store 里的 runPlanDirs 完成，
 * 单目录的统计口径必须与 store.applyRows 的候选判定完全一致，否则界面数出来的
 * 「将改 N 条」和实际执行条数会对不上。
 */
import type { ApplyItemDto, ConflictPolicy, PreviewRow } from './types';

/** 单个目录在预览阶段的统计：口径与 applyRows 候选筛选一致 */
export interface PlanRunStat {
  /** 扫描到的条目（含目录与未勾选） */
  total: number;
  /** 被勾选的条目 */
  selected: number;
  /** 会真正提交改名的条数（含冲突行，冲突由策略处理） */
  ready: number;
  /** 目标名与原名相同的条数，不提交 */
  unchanged: number;
  /** 目标已被占用，执行时按冲突策略处理 */
  conflict: number;
  /** 名字非法或已关闭，执行时一定不动 */
  blocked: number;
}

export interface PlanDirResult extends PlanRunStat {
  dir: string;
  /** scan 阶段为空串；apply 阶段是批次号，失败时是错误文案 */
  batch: string;
  applied: number;
  skipped: number;
  failed: number;
  error: string;
  /** 有被阻断的行时，记下第一条的原因，供界面解释「为什么这个目录一条都改不了」 */
  note: string;
}

/** 是否属于 applyRows 会提交的行：勾选、名字变了、不是非法/关闭 */
export function isRunnableRow(row: PreviewRow): boolean {
  if (!row.entry.selected) return false;
  if (row.status === 'invalid' || row.status === 'off') return false;
  return row.newName !== row.entry.name;
}

export function summarizeRows(rows: PreviewRow[], readonlySkip = false): PlanRunStat {
  let selected = 0;
  let ready = 0;
  let unchanged = 0;
  let conflict = 0;
  let blocked = 0;
  for (const row of rows) {
    if (!row.entry.selected) continue;
    selected += 1;
    if (row.status === 'invalid' || row.status === 'off' || (readonlySkip && row.entry.readonly)) {
      blocked += 1;
      continue;
    }
    if (row.newName === row.entry.name) {
      unchanged += 1;
      continue;
    }
    ready += 1;
    if (row.status === 'conflict') conflict += 1;
  }
  return { total: rows.length, selected, ready, unchanged, conflict, blocked };
}

export function toApplyItems(rows: PreviewRow[]): ApplyItemDto[] {
  return rows.filter(isRunnableRow).map((row) => ({
    id: row.entry.id,
    source: row.entry.path,
    targetName: row.newName,
    isDir: row.entry.isDir,
  }));
}

/** 执行选项：roots 只放本目录，避免跨目录的批量回滚范围被放大 */
export function applyOptionsFor(
  rows: PreviewRow[],
  policy: ConflictPolicy,
  readonlySkip: boolean,
  windowsSafe: boolean,
) {
  const roots = Array.from(new Set(rows.filter(isRunnableRow).map((row) => row.entry.parent)));
  return { policy, skipReadonly: readonlySkip, windowsSafe, roots };
}

export function emptyResult(dir: string, stat: PlanRunStat): PlanDirResult {
  return { dir, ...stat, batch: '', applied: 0, skipped: 0, failed: 0, error: '', note: '' };
}

/** 第一条被阻断行的原因：整目录都不可改时，界面要能说清原因 */
export function firstBlockedNote(rows: PreviewRow[]): string {
  const hit = rows.find((row) => row.entry.selected && (row.status === 'invalid' || row.status === 'off'));
  return hit?.reasons?.[0] ?? '';
}

/** 汇总一行文案用的合计：多目录跑完给一个总数，不再逐目录加总给用户看 */
export function totalOf(results: PlanDirResult[]) {
  return results.reduce(
    (acc, item) => ({
      dirs: acc.dirs + (item.error ? 0 : 1),
      failedDirs: acc.failedDirs + (item.error ? 1 : 0),
      ready: acc.ready + item.ready,
      applied: acc.applied + item.applied,
      skipped: acc.skipped + item.skipped,
      failed: acc.failed + item.failed,
    }),
    { dirs: 0, failedDirs: 0, ready: 0, applied: 0, skipped: 0, failed: 0 },
  );
}