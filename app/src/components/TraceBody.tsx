import { useTranslation } from '../i18n';
import type { Entry, PreviewRow, Rule } from '../lib/types';
import { ruleSummary } from '../lib/rules';
import { Icon } from './Icon';

/**
 * 逐规则归因：把一行目标名拆回规则链的每一步。
 *
 * 数据来自 PreviewRow.trace（见 rules.ts 的 ApplyTraceStep）：
 * 每步记下「这条规则把主体/扩展名从什么改成了什么」，changed=false 即未命中。
 * 这里只负责呈现，不做任何求值，所以看到的顺序就是真实执行顺序。
 */
export function TraceBody({
  targets,
  row,
  rules,
  maxRows,
  maxRules,
}: {
  targets: Entry[];
  row?: PreviewRow;
  rules: Rule[];
  maxRows: number;
  maxRules: number;
}) {
  const { t } = useTranslation();

  if (targets.length > 1) {
    return (
      <div className="insp-trace-note" data-testid="inspector-trace-multi">
        <Icon name="info" size={14} />
        <div>
          <p>{t('inspector.traceMulti')}</p>
          <p className="insp-trace-note-sub">{t('inspector.traceMultiHint', { count: targets.length })}</p>
        </div>
      </div>
    );
  }

  if (!row || row.trace === undefined) {
    return (
      <div className="insp-trace-note" data-testid="inspector-trace-off">
        <Icon name="info" size={14} />
        <div>
          <p>{t('inspector.traceDisabled', { rows: maxRows, rules: maxRules })}</p>
        </div>
      </div>
    );
  }

  if (row.trace.length === 0) {
    return (
      <div className="insp-trace-note" data-testid="inspector-trace-empty">
        <Icon name="info" size={14} />
        <div>
          <p>{t('inspector.traceEmpty')}</p>
        </div>
      </div>
    );
  }

  const hits = row.trace.filter((step) => step.changed).length;
  const ruleById = new Map(rules.map((rule) => [rule.id, rule]));

  return (
    <div className="insp-trace" data-testid="inspector-trace">
      <div className="insp-trace-head">
        <div className="insp-trace-names">
          <span className="insp-trace-origin" title={row.entry.name}>{row.entry.name}</span>
          <Icon name="chevron-right" size={12} />
          <span className="insp-trace-final" title={row.newName}>{row.newName}</span>
        </div>
        <span className="insp-trace-count" data-testid="inspector-trace-count">
          {t('inspector.traceSummary', { rules: row.trace.length, hits })}
        </span>
      </div>
      <ol className="insp-trace-list">
        {row.trace.map((step, index) => {
          const rule = ruleById.get(step.ruleId);
          const stemChanged = step.beforeStem !== step.afterStem;
          const extChanged = step.beforeExt !== step.afterExt;
          return (
            <li
              className="insp-trace-step"
              key={`${step.ruleId}-${index}`}
              data-changed={step.changed ? 'true' : 'false'}
              data-testid="inspector-trace-step"
            >
              <span className="insp-trace-no">{index + 1}</span>
              <span className="insp-trace-rule" title={rule ? ruleSummary(rule) : step.type}>
                {rule ? ruleSummary(rule) : step.type}
              </span>
              <span className="insp-trace-delta">
                {stemChanged && (
                  <span className="insp-trace-part" data-part="stem">
                    <s>{step.beforeStem || '∅'}</s>
                    <Icon name="chevron-right" size={10} />
                    <b>{step.afterStem || '∅'}</b>
                  </span>
                )}
                {extChanged && (
                  <span className="insp-trace-part" data-part="ext">
                    <s>{step.beforeExt ? `.${step.beforeExt}` : '∅'}</s>
                    <Icon name="chevron-right" size={10} />
                    <b>{step.afterExt ? `.${step.afterExt}` : '∅'}</b>
                  </span>
                )}
                {!step.changed && <span className="insp-trace-miss">{t('inspector.traceMiss')}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
