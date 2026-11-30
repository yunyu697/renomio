/**
 * 以路径为键的缓存（嗅探扩展名 / 元数据字段 / 内容哈希）的失效工具。
 *
 * 这些缓存只在「文件内容或属性变了」时才失效：外部改动被重新扫描到、元数据写回之后、
 * 以及列表清空时。按路径比较时统一走 normalizePath，避免 Windows/macOS 上
 * `C:\A\B` 与 `c:\a\b` 被当成两条不同缓存。
 */
import { normalizePath } from './validate';
import type { EnvInfo } from './types';

/**
 * 删掉这些路径对应的缓存项。
 * 一个都没命中时返回原对象（引用不变，订阅方不会白重渲染）。
 */
export function dropPathKeys<T>(map: Record<string, T>, paths: string[], env: EnvInfo): Record<string, T> {
  if (!paths.length) return map;
  const keys = new Set(paths.map((path) => normalizePath(path, env)));
  let out: Record<string, T> | null = null;
  for (const key of Object.keys(map)) {
    if (!keys.has(normalizePath(key, env))) continue;
    if (!out) out = { ...map };
    delete out[key];
  }
  return out ?? map;
}
