import type {
  MetaEditRequestDto, MetaEditResultDto, MetaFieldId, MetaSnapshotDto,
} from './types';

/**
 * 批量元数据写回的纯规划层：把「勾了什么 / 每个文件支持什么」算成逐文件请求。
 *
 * 后端 `meta_edit` 是逐文件独立处理，遇到该格式不认识的字段会**整文件拒绝**
 * （renomio-core/src/metaedit/mod.rs 的 allowed 校验）。多选混合格式时，如果把
 * 同一份 payload 发给所有文件，一个不适用字段就会让整批文件全失败。所以裁剪放在
 * 前端：只把每个文件自己 supportedFields 里的字段发出去，其余记入 skippedByField。
 */

export interface MetaFieldSupport {
  supported: number;
  total: number;
  level: 'none' | 'partial' | 'full';
}

/** 一个字段在本次多选里被几个可写文件支持。 */
export function fieldSupport(snaps: MetaSnapshotDto[], id: MetaFieldId): MetaFieldSupport {
  const writable = snaps.filter((s) => s.writable);
  const supported = writable.filter((s) => s.supportedFields.includes(id)).length;
  const total = writable.length;
  const level = supported === 0 ? 'none' : supported === total ? 'full' : 'partial';
  return { supported, total, level };
}

export interface MetaBatchInput {
  snaps: MetaSnapshotDto[];
  selected: MetaFieldId[];
  cleared: MetaFieldId[];
  values: Partial<Record<MetaFieldId, string>>;
  /** 多文件取值不唯一、无法预填的字段（输入框初始为空） */
  mixed: MetaFieldId[];
  /** 用户手动编辑过的字段：空值 + 编辑过 = 明确清空；空值 + 没编辑过 = 不改 */
  touched: MetaFieldId[];
  coverPath?: string | null;
  clearCover?: boolean;
  coverSupported: boolean;
}

export interface MetaBatchPlan {
  requests: MetaEditRequestDto[];
  /** 可写、但本次没有任何字段/封面会落到它身上的文件（不发请求，避免无意义重写） */
  untouched: string[];
  /** 勾了却不会写进去的字段：多文件取值不一致且用户没填、也没点清空 */
  pending: MetaFieldId[];
  /** 每个字段被多少个可写文件跳过（格式不支持） */
  skippedByField: Partial<Record<MetaFieldId, number>>;
  /** 每个字段会写到多少个文件 */
  coverage: Partial<Record<MetaFieldId, number>>;
}

/** 只在该文件支持的字段里取值；不支持的字段不发，避免后端整文件拒绝。 */
function fieldsFor(
  snap: MetaSnapshotDto,
  input: MetaBatchInput,
  pending: MetaFieldId[],
): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const id of input.selected) {
    if (!snap.supportedFields.includes(id)) continue;
    if (pending.includes(id)) continue;
    const clearing = input.cleared.includes(id);
    const value = input.values[id] ?? '';
    if (!clearing && value === '' && !input.touched.includes(id)) continue;
    fields[id] = clearing ? '' : value;
  }
  return fields;
}

export function planMetaBatch(input: MetaBatchInput): MetaBatchPlan {
  const writable = input.snaps.filter((s) => s.writable);
  const pending = input.mixed.filter((id) => input.selected.includes(id)
    && !input.cleared.includes(id)
    && !input.touched.includes(id)
    && (input.values[id] ?? '') === '');

  const requests: MetaEditRequestDto[] = [];
  const untouched: string[] = [];
  const skippedByField: Partial<Record<MetaFieldId, number>> = {};
  const coverage: Partial<Record<MetaFieldId, number>> = {};

  for (const snap of input.snaps) {
    // 不可写格式仍然发一次空请求：让后端回一条明确的拒绝原因（界面逐条展示），
    // 而不是在前端悄悄吞掉，用户会以为「选都没选中」。
    if (!snap.writable) {
      requests.push({ path: snap.path, fields: {}, backup: true });
      continue;
    }
    const fields = fieldsFor(snap, input, pending);
    const cover = input.coverSupported && Boolean(input.coverPath || input.clearCover);
    if (!Object.keys(fields).length && !cover) {
      untouched.push(snap.path);
      continue;
    }
    const request: MetaEditRequestDto = { path: snap.path, fields, backup: true };
    if (cover) {
      if (input.coverPath) request.coverPath = input.coverPath;
      if (input.clearCover) request.clearCover = true;
    }
    requests.push(request);
  }

  for (const id of input.selected) {
    skippedByField[id] = writable.filter((s) => !s.supportedFields.includes(id)).length;
    coverage[id] = writable.filter((s) => s.supportedFields.includes(id) && !pending.includes(id)).length;
  }

  return { requests, untouched, pending, skippedByField, coverage };
}

export interface MetaBatchSummary {
  /** 本次涉及的文件总数（含未改动） */
  total: number;
  /** 真正发出请求的文件数 */
  requested: number;
  ok: number;
  failed: number;
  untouched: number;
}

export function summarizeMetaBatch(
  results: MetaEditResultDto[],
  untouched: string[],
): MetaBatchSummary {
  const ok = results.filter((r) => r.ok).length;
  return {
    total: results.length + untouched.length,
    requested: results.length,
    ok,
    failed: results.length - ok,
    untouched: untouched.length,
  };
}

export interface MixedField {
  id: MetaFieldId;
  variants: number;
}

/** 多文件取值不一致的字段：预填会误导，界面改用「各不相同（N 种）」占位。 */
export function mixedFields(
  snaps: MetaSnapshotDto[],
  ids: MetaFieldId[],
): MixedField[] {
  const writable = snaps.filter((s) => s.writable);
  if (writable.length < 2) return [];
  const out: MixedField[] = [];
  for (const id of ids) {
    // 只在「所有可写文件都支持」的字段上判断：部分支持时缺值是格式差异，不是取值冲突
    if (!writable.every((s) => s.supportedFields.includes(id))) continue;
    const values = new Set(writable.map((s) => s.fields[id] ?? ''));
    if (values.size > 1) out.push({ id, variants: values.size });
  }
  return out;
}
