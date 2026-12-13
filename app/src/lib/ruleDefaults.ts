/** 新增规则时的默认值：与设计稿“规则配置”保持一致 */
import type {
  AddRule, CaseRule, CodepageRule, DeleteRule, EncodingRule, EncryptRule, ExtRule, MapRule, MetaRule, MoveRule,
  NumberRule, ReplaceRule, Rule, RuleType, ScriptRule,
} from './types';

export function createRuleDefaults(type: RuleType, id: string, addPrefix = '前缀_'): Rule {
  switch (type) {
    case 'add': {
      const rule: AddRule = {
        id, type: 'add', enabled: true,
        mode: 'direct', text: addPrefix, anchor: 'start', position: 1, fromEnd: false,
        padTo: 4, padChar: '0',
      };
      return rule;
    }
    case 'replace': {
      // 新增的替换规则不给「替换空格为下划线」这类预设：默认值一旦可执行，
      // 用户还没输入就先把文件名改掉了。留空 → 规则在校验期报「查找内容不能为空」并被预览跳过。
      const rule: ReplaceRule = {
        id, type: 'replace', enabled: true,
        find: '', replace: '', caseSensitive: false, regex: false, nth: 0,
      };
      return rule;
    }
    case 'delete': {
      const rule: DeleteRule = {
        id, type: 'delete', enabled: true,
        mode: 'trim', from: 1, fromEnd: false, count: 3,
        left: '[', right: ']', includeLeft: true, includeRight: true,
        chars: '', keep: false, trimChars: '', text: '', caseSensitive: false,
      };
      return rule;
    }
    case 'number': {
      const rule: NumberRule = {
        id, type: 'number', enabled: true,
        expression: '<#>', start: 1, step: 1, digits: 3, padChar: '0',
        groupBy: 'parent', exclude: '', byPath: false, writeVar: '', onlyChecked: false,
      };
      return rule;
    }
    case 'move': {
      const rule: MoveRule = {
        id, type: 'move', enabled: true,
        by: 'index',
        from: 1, fromEnd: false, count: 2,
        left: '[', right: ']', includeLeft: true, includeRight: true,
        to: 1, toEnd: false, insert: 'before',
      };
      return rule;
    }
    case 'case': {
      const rule: CaseRule = {
        id, type: 'case', enabled: true, mode: 'lower', separators: ' -_.', protect: '',
      };
      return rule;
    }
    case 'ext': {
      const rule: ExtRule = {
        id, type: 'ext', enabled: true, mode: 'case', value: '', position: 'suffix', caseMode: 'lower',
      };
      return rule;
    }
    case 'meta': {
      const rule: MetaRule = {
        id, type: 'meta', enabled: true, field: 'taken', mode: 'prefix', separator: ' ',
      };
      return rule;
    }
    case 'map': {
      const rule: MapRule = {
        id, type: 'map', enabled: true, table: '', caseSensitive: false,
      };
      return rule;
    }
    case 'encoding': {
      const rule: EncodingRule = {
        id, type: 'encoding', enabled: true, mode: 'nfc',
      };
      return rule;
    }
    case 'script': {
      const rule: ScriptRule = {
        id, type: 'script', enabled: true, source: 'upper(name)',
      };
      return rule;
    }
    case 'codepage': {
      const rule: CodepageRule = {
        id, type: 'codepage', enabled: true, mode: 'gbk-fix',
      };
      return rule;
    }
    case 'encrypt': {
      const rule: EncryptRule = {
        id, type: 'encrypt', enabled: true, mode: 'encrypt', passphrase: '',
      };
      return rule;
    }
    default:
      throw new Error(`未知规则类型：${String(type)}`);
  }
}

export const RULE_TYPES: RuleType[] = [
  'replace', 'add', 'delete', 'number', 'move', 'case', 'ext', 'meta', 'map', 'encoding', 'script', 'codepage',
  'encrypt',
];
