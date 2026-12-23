import { useEffect, useState } from 'react';
import { usePreview } from '../hooks/usePreview';
import { displayBinding } from '../lib/shortcuts';
import { firstBrokenRule } from '../lib/rules';
import { useTranslation } from '../i18n';
import { useApp } from '../store';
import { Icon } from './Icon';

/**
 * 规则链入口移到右缘后，第一次启动在状态栏说明一句，10 秒后自行淡出并记成已读。
 * 只提示一次，之后靠右缘热区或用户自己设的快捷键进入。
 */
function EdgeHint({ suppress }: { suppress: boolean }) {
  const { t } = useTranslation();
  const seen = useApp((s) => s.settings.rulesEdgeHintSeen);
  const pinned = useApp((s) => s.settings.ruleUi.pinned);
  const layoutNarrow = useApp((s) => s.layoutNarrow);
  const dismiss = useApp((s) => s.dismissRulesEdgeHint);
  const [leaving, setLeaving] = useState(false);
  // 只有确实固定在分栏上时才不必提示「规则链在右缘」；窄窗里即使 pinned 为真，
  // 规则链仍然在右缘浮动，提示必须留在原位，否则和实际行为对不上。
  const docked = pinned && !layoutNarrow;

  useEffect(() => {
    if (seen || suppress) return undefined;
    const timer = window.setTimeout(() => {
      setLeaving(true);
      dismiss();
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [seen, suppress, dismiss]);

  // 底栏「下一步」已经在讲规则链时不再补一句同样的指引：同一件事一次说清
  if (seen || docked || suppress) return null;
  return (
    <span className={`edge-hint${leaving ? ' leaving' : ''}`} data-testid="rules-edge-hint">
      <Icon name="rules" size={12} />
      {t('rules.edgeHint')}
    </span>
  );
}

/**
 * 底部执行条（合并了原状态栏）。
 * HIG：底栏只放「与当前选中内容直接相关」的少量信息，其余（平台、数据目录、版本号）属于设置/关于。
 * 因此这里只保留：选中计数 · 当前批次状态 · 冲突提示 · 三个与选中项直接相关的动作。
 */
export function ActionBar() {
  const { t } = useTranslation();
  const entries = useApp((s) => s.entries);
  const openPreview = useApp((s) => s.openPreview);
  const undoLast = useApp((s) => s.undoLast);
  const applying = useApp((s) => s.applying);
  const applyProgress = useApp((s) => s.applyProgress);
  const scanning = useApp((s) => s.scanning);
  const undoBusy = useApp((s) => s.undoBusy);
  const batches = useApp((s) => s.batches);
  const readonlySkip = useApp((s) => s.settings.readonlySkip);
  const shortcuts = useApp((s) => s.settings.shortcuts);
  const applyPolicy = useApp((s) => s.applyPolicy);
  const applyRows = useApp((s) => s.applyRows);
  const cancelApply = useApp((s) => s.cancelApply);
  const preview = usePreview();
  /**
   * 「应用更名」两次点击即执行：第一次把按钮切换成确认态，第二次真正落盘。
   * 不再借用预览弹窗当确认，避免「点了执行却弹出一个预览框」的落差。
   */
  const [armed, setArmed] = useState(false);

  const selected = entries.filter((e) => e.selected).length;
  const rules = useApp((s) => s.rules);
  const brokenRule = firstBrokenRule(rules);
  const canUndo = batches.some((b) => b.state === 'completed' || b.state === 'partial' || b.state === 'pending');
  const skippedReadonly = readonlySkip
    ? preview.rows.filter((r) => r.entry.selected && r.entry.readonly).length
    : 0;

  const statusText = scanning
    ? t('status.scanning')
    : applying
      ? applyProgress
        ? `${t('status.applying', { done: applyProgress.done, total: applyProgress.total })}${applyProgress.current ? ` · ${applyProgress.current}` : ''}`
        : t('status.executing')
      : t('status.ready');

  /** 与 applyRows 内部同一套筛选口径：这里报的数量必须就是执行的数量 */
  const candidates = preview.rows.filter(
    (r) => r.entry.selected && r.newName !== r.entry.name && r.status !== 'invalid' && r.status !== 'off',
  );
  const candidateConflicts = candidates.filter((r) => r.status === 'conflict').length;
  const armable = candidates.length > 0 && !applying;

  /**
   * 底栏不再只说一句「就绪」：按眼前状态直接告诉用户下一步做什么。
   * 顺序就是优先级——先灭掉挡住执行的事（坏规则、冲突），再提示怎么往前走。
   */
  const nextStep = scanning || applying
    ? null
    : !entries.length
      ? { key: 'empty', tone: '', text: t('next.empty') }
      : brokenRule
        ? { key: 'brokenRule', tone: 'warn', text: t('next.brokenRule', { name: t(`ruleType.${brokenRule.type}`) }) }
        : armed && candidates.length > 0
          ? { key: 'armed', tone: 'accent', text: t('next.armed') }
          : candidateConflicts > 0
            // 冲突的条数交给右边那枚红 chip 说；这一句只说「先处理什么」，同一个数字不在一行里出现两次
            ? { key: 'conflict', tone: 'warn', text: t('next.conflict') }
            : candidates.length > 0
              ? { key: 'apply', tone: 'accent', text: t('next.apply', { count: candidates.length }) }
              : selected === 0
                ? { key: 'select', tone: '', text: t('next.select') }
                : !rules.length
                  ? { key: 'rules', tone: '', text: t('next.rules') }
                  : { key: 'noChange', tone: '', text: t('next.noChange') };

  // 确认态只活 6 秒：摆着不点就退回普通态，避免一次误点被记成已确认
  useEffect(() => {
    if (!armed) return undefined;
    const timer = window.setTimeout(() => setArmed(false), 6000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setArmed(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [armed]);

  // 列表或结果变了（重扫、撤销、改名完成）就退出确认态：确认的必须是眼前这份计划
  useEffect(() => {
    setArmed(false);
  }, [candidates.length, applying]);

  return (
    <div className="actionbar">
      <div className="selection">
        <span className="sel-count" data-testid="status-selected">{t('status.selected', { count: selected })}</span>
        <span className="sep" />
        {nextStep ? (
          <span className={`next-step${nextStep.tone ? ` ${nextStep.tone}` : ''}`} data-testid="next-step">
            <Icon name={nextStep.tone === 'warn' ? 'alert' : 'info'} size={12} />
            {/* 文本必须自成一项：flex 容器的直接文本子节点是匿名 item，text-overflow 对它不生效（A-39） */}
            <span className="txt">{nextStep.text}</span>
          </span>
        ) : (
          <span className="state">{statusText}</span>
        )}
        <EdgeHint suppress={nextStep?.key === 'rules'} />
      </div>
      {preview.counts.conflict > 0 ? (
        <div className="conflict-chip">
          <Icon name="alert" size={14} />
          {t('action.conflicts', { count: preview.counts.conflict })}
        </div>
      ) : preview.counts.warn > 0 ? (
        <span className="chip chip-warn" style={{ height: 26 }}>
          <Icon name="alert" size={13} />{t('action.warn', { count: preview.counts.warn })}
        </span>
      ) : null}
      {skippedReadonly > 0 && (
        <span style={{ fontSize: 11.5, color: 'var(--ds-color-text-2)' }}>{t('action.readonlySkip', { count: skippedReadonly })}</span>
      )}
      <div className="spacer" />
      {/* 主操作区按「能做什么」聚簇：历史回退单独一组，提交（预览 → 应用）一组，中间一条分隔线。
          上膛时提交组左边那格从「预览变更」换成「取消」——按钮数量不变，底栏不左右跳。 */}
      <div className="btns">
        {armed && !applying && (
          <span className={`arm-hint${candidateConflicts > 0 ? ' warn' : ''}`} data-testid="apply-arm-hint">
            <Icon name="info" size={12} />
            {candidateConflicts > 0
              ? t('action.armHintConflict', { count: candidates.length, conflict: candidateConflicts })
              : t('action.armHint', { count: candidates.length })}
          </span>
        )}
        <div className="btn-group" role="group" aria-label={t('action.groupHistory')}>
          <button className="btn btn-soft" type="button" data-testid="action-undo" onClick={() => void undoLast()} disabled={!canUndo || undoBusy || applying}>
            <Icon name="undo" />{t('action.undo')}
            {shortcuts.undo && <span className="kbd">{displayBinding(shortcuts.undo)}</span>}
          </button>
        </div>
        <span className="btn-sep" aria-hidden="true" />
        <div className="btn-group" role="group" aria-label={t('action.groupCommit')}>
          {armed && !applying ? (
            <button className="btn btn-ghost" type="button" data-testid="action-apply-cancel" onClick={() => setArmed(false)}>
              {t('action.armCancel')}
            </button>
          ) : (
            <button className="btn btn-ghost" type="button" data-testid="action-preview" onClick={openPreview} disabled={!entries.length || applying}>
              <Icon name="eye" />{t('action.preview')}
              {shortcuts.preview && <span className="kbd">{displayBinding(shortcuts.preview)}</span>}
            </button>
          )}
          {applying ? (
            <button className="btn btn-ghost" type="button" data-testid="action-cancel-apply" onClick={() => void cancelApply()}>
              <Icon name="ban" />{t('action.cancelApply')}
            </button>
          ) : armed ? (
            <button
              className={`btn btn-primary armed${candidateConflicts > 0 ? ' danger' : ''}`}
              type="button"
              data-testid="action-apply-confirm"
              onClick={() => {
                setArmed(false);
                void applyRows(preview.rows, applyPolicy);
              }}
            >
              <Icon name="play" />{t('action.applyConfirm', { count: candidates.length })}
            </button>
          ) : (
            <button
              className="btn btn-primary"
              type="button"
              data-testid="action-apply"
              onClick={() => setArmed(true)}
              disabled={!armable}
              title={armable ? t('action.applyHint') : t('action.applyDisabled')}
            >
              <Icon name="play" />{t('action.apply')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
