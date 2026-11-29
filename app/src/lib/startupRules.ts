/**
 * 启动时的规则文本输入复位。
 *
 * 规则链的类型、顺序、开关与非文本选项仍按设置持久化；但带输入历史的文本字段
 * 不在启动时回填上次会话的内容，而是回到该规则类型的默认值。这样规则卡片和
 * 预览结构还在，又不会把上次随手输入的内容直接带到新会话。
 */
import type { Rule, RuleType } from './types';
import { createRuleDefaults } from './ruleDefaults';

/** 与 RuleEditor 中 historyKey 对应的文本字段；只复位这些“输入框内容”。 */
const HISTORY_INPUT_FIELDS: Partial<Record<RuleType, readonly string[]>> = {
  add: ['text'],
  replace: ['find', 'replace'],
  delete: ['left', 'right', 'chars', 'trimChars'],
  number: ['expression', 'exclude'],
  move: ['left', 'right'],
  case: ['separators', 'protect'],
  ext: ['value'],
  meta: ['separator'],
};

export function resetStartupRuleInputs(rules: Rule[]): Rule[] {
  return rules.map((rule) => {
    const fields = HISTORY_INPUT_FIELDS[rule.type];
    if (!fields || fields.length === 0) return rule;
    const defaults = createRuleDefaults(rule.type, rule.id) as unknown as Record<string, unknown>;
    const next = { ...rule } as unknown as Record<string, unknown>;
    for (const field of fields) next[field] = defaults[field];
    return next as unknown as Rule;
  });
}
