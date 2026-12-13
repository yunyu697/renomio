/**
 * 启动时的规则输入复位。
 *
 * 规则链是「这次要做什么」的现场：类型、顺序、开关、非文本选项按设置持久化，方便下次接着用；
 * 但用户上一次敲进去的内容（查找词、编号表达式、口令这类）不在启动时回填——那些属于「上一次
 * 会话的现场数据」，直接带进新的一批文件容易看起来像已经配好、实际改错名。
 *
 * 想整链复用走「方案」（规则链 + 冲突策略存成命令）；想单独复用某一条走输入框的历史记录。
 * 因此这里只清「用户会敲内容的文本字段」，回到空串（不是各类型默认值——默认值也是一种内容）。
 */
import type { Rule } from './types';

/** 每个规则类型里由用户输入的文本字段；其余字段（模式、开关、阈值）保持设置里的值。 */
const SESSION_TEXT_FIELDS: Partial<Record<Rule['type'], readonly string[]>> = {
  add: ['text'],
  replace: ['find', 'replace'],
  delete: ['left', 'right', 'chars', 'trimChars', 'text'],
  number: ['expression', 'exclude'],
  move: ['left', 'right'],
  case: ['separators', 'protect'],
  ext: ['value'],
  meta: ['separator'],
  map: ['table'],
  script: ['source'],
  encrypt: ['passphrase'],
};

/** 清掉上一次会话留在输入框里的文本，保留规则链结构与所有非文本设置。 */
export function blankStartupRuleInputs(rules: Rule[]): Rule[] {
  return rules.map((rule) => {
    const fields = SESSION_TEXT_FIELDS[rule.type];
    if (!fields || fields.length === 0) return rule;
    const next = { ...rule } as unknown as Record<string, unknown>;
    for (const field of fields) next[field] = '';
    return next as unknown as Rule;
  });
}
