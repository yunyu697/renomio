/**
 * 手填名（路径 → 显示名）的生命周期：随列表条目增删一起清理，避免旧名字「复活」。
 *
 * 键就是条目自己的 `path`（buildRow 也按 `nameOverrides[entry.path]` 取值），
 * 所以这里一律按原样精确比较，不做路径归一化，免得两处口径不一致反而漏删。
 */
export function pruneOverrides<T extends { path: string }>(
  overrides: Record<string, string>,
  entries: T[],
): Record<string, string> {
  const keep = new Set(entries.map((e) => e.path));
  let changed = false;
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(overrides)) {
    if (keep.has(key)) next[key] = value;
    else changed = true;
  }
  return changed ? next : overrides;
}

/** 删掉指定路径的手填名（执行改名后按「被应用行的源路径」清理） */
export function dropOverrides(
  overrides: Record<string, string>,
  paths: string[],
): Record<string, string> {
  const drop = new Set(paths);
  let changed = false;
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(overrides)) {
    if (drop.has(key)) changed = true;
    else next[key] = value;
  }
  return changed ? next : overrides;
}
