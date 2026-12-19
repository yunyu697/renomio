/**
 * 命名方案库与最近记录。
 *
 * 方案只保存规则链（不含路径），与「保存方案 JSON」同源；最近记录保存方案与目录，
 * 各最多 10 条；命名方案最多保留 30 条（与命令库一致），写入 WebView 的 localStorage，关掉重开后仍在。
 */

import type { Rule } from './types';
import { normalizeRules } from './rules';
import { scanTemplate, varFieldsOf } from './vars';

export const SAVED_PLANS_KEY = 'renomio.saved-plans';
export const RECENT_ITEMS_KEY = 'renomio.recent-items';
export const RECENT_LIMIT = 10;
export const SAVED_PLAN_LIMIT = 30;

/** 方案参数槽数量：索引 0 是 USER0，1–9 是 USER1–USER9（与设置页同序）。 */
export const PARAM_SLOTS = 10;

export interface SavedPlan {
  id: string;
  name: string;
  rules: Rule[];
  /** 方案自带的 USER0–USER9 取值；空串表示「沿用设置里的全局值」 */
  params: string[];
  savedAt: number;
}

export type RecentItem =
  | { kind: 'plan'; id: string; name: string; rules: Rule[]; params: string[]; at: number }
  | { kind: 'dir'; id: string; path: string; at: number };

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 存储不可用时只影响记忆功能，不影响当前会话
  }
}

function normalizePlan(raw: unknown): SavedPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Partial<SavedPlan>;
  const name = typeof source.name === 'string' ? source.name.trim() : '';
  if (!name || !Array.isArray(source.rules)) return null;
  const rules = normalizeRules(source.rules as Rule[]);
  if (!rules.length) return null;
  return {
    id: typeof source.id === 'string' && source.id ? source.id : newId(),
    name,
    rules,
    params: normalizeParams(source.params),
    savedAt: typeof source.savedAt === 'number' ? source.savedAt : Date.now(),
  };
}

/** 参数数组统一成长度 10 的字符串数组；旧方案没有这个字段，补齐为空串。 */
export function normalizeParams(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: PARAM_SLOTS }, (_, i) => {
    const value = list[i];
    return typeof value === 'string' ? value : '';
  });
}

/**
 * 方案规则实际引用到的 USER 槽（按槽号升序）。方案库只给这些槽显示输入框，
 * 避免 10 个空格子铺满弹层——没用到的槽摆在那里既占地方又不说明任何事。
 */
export function planUserSlots(rules: Rule[]): number[] {
  const need = new Set<number>();
  for (const rule of rules) {
    for (const text of varFieldsOf(rule)) {
      const scan = scanTemplate(text);
      if (scan.user0) need.add(0);
      for (const slot of scan.users) need.add(slot);
    }
  }
  return [...need].sort((a, b) => a - b);
}

/** 非空槽转成设置补丁；空槽不写，避免把用户已填的全局值清空。 */
export function planParamsPatch(params: string[] | undefined): Record<string, unknown> {
  const list = normalizeParams(params);
  const patch: Record<string, unknown> = {};
  const rest: string[] = [];
  for (let slot = 1; slot < PARAM_SLOTS; slot += 1) rest.push(list[slot] ?? '');
  if (list[0]) patch.userVar0 = list[0];
  if (rest.some((value) => value !== '')) patch.userVars = rest;
  return patch;
}

export function loadSavedPlans(): SavedPlan[] {
  const raw = readJson(SAVED_PLANS_KEY);
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizePlan)
    .filter((item): item is SavedPlan => item !== null)
    .sort((a, b) => b.savedAt - a.savedAt);
}

/** 同名方案直接覆盖（按名称去重），返回最新列表。 */
export function savePlan(name: string, rules: Rule[], params?: string[]): SavedPlan[] {
  const trimmed = name.trim();
  const normalized = normalizeRules(rules);
  if (!trimmed || !normalized.length) return loadSavedPlans();
  const before = loadSavedPlans();
  const existing = before.find((item) => item.name === trimmed);
  const list = before.filter((item) => item.name !== trimmed);
  // 同名覆盖时沿用已有参数：用户只改规则、不该丢掉上次填好的取值
  const inherited = normalizeParams(params ?? existing?.params);
  list.unshift({ id: newId(), name: trimmed, rules: normalized, params: inherited, savedAt: Date.now() });
  const capped = list.slice(0, SAVED_PLAN_LIMIT);
  writeJson(SAVED_PLANS_KEY, capped);
  return capped;
}

/** 只写参数，不动规则与时间戳排序（保存时间保持为规则那次）。 */
export function savePlanParams(id: string, params: string[]): SavedPlan[] {
  const list = loadSavedPlans().map((item) => (
    item.id === id ? { ...item, params: normalizeParams(params) } : item
  ));
  writeJson(SAVED_PLANS_KEY, list);
  return list;
}

export function deletePlan(id: string): SavedPlan[] {
  const list = loadSavedPlans().filter((item) => item.id !== id);
  writeJson(SAVED_PLANS_KEY, list);
  return list;
}

function normalizeRecent(raw: unknown): RecentItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const at = typeof source.at === 'number' ? source.at : Date.now();
  if (source.kind === 'dir') {
    const path = typeof source.path === 'string' ? source.path : '';
    if (!path) return null;
    return { kind: 'dir', id: `dir:${path}`, path, at };
  }
  if (source.kind === 'plan') {
    const name = typeof source.name === 'string' ? source.name.trim() : '';
    if (!name || !Array.isArray(source.rules)) return null;
    const rules = normalizeRules(source.rules as Rule[]);
    if (!rules.length) return null;
    return { kind: 'plan', id: `plan:${name}`, name, rules, params: normalizeParams(source.params), at };
  }
  return null;
}

export function loadRecentItems(): RecentItem[] {
  const raw = readJson(RECENT_ITEMS_KEY);
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeRecent)
    .filter((item): item is RecentItem => item !== null)
    .sort((a, b) => b.at - a.at)
    .slice(0, RECENT_LIMIT);
}

function storeRecent(items: RecentItem[]): RecentItem[] {
  const kept = items.slice(0, RECENT_LIMIT);
  writeJson(RECENT_ITEMS_KEY, kept);
  return kept;
}

export function pushRecentPlan(name: string, rules: Rule[], params?: string[]): RecentItem[] {
  const trimmed = name.trim();
  const normalized = normalizeRules(rules);
  if (!trimmed || !normalized.length) return loadRecentItems();
  const rest = loadRecentItems().filter((item) => item.id !== `plan:${trimmed}`);
  return storeRecent([
    { kind: 'plan', id: `plan:${trimmed}`, name: trimmed, rules: normalized, params: normalizeParams(params), at: Date.now() },
    ...rest,
  ]);
}

export function pushRecentDir(path: string): RecentItem[] {
  if (!path) return loadRecentItems();
  const rest = loadRecentItems().filter((item) => item.id !== `dir:${path}`);
  return storeRecent([{ kind: 'dir', id: `dir:${path}`, path, at: Date.now() }, ...rest]);
}

export function removeRecentItem(id: string): RecentItem[] {
  return storeRecent(loadRecentItems().filter((item) => item.id !== id));
}
