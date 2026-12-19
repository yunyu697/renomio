import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { useTranslation } from '../i18n';
import { isDesktop, pickFolders } from '../lib/bridge';
import { baseName } from '../lib/format';
import { totalOf } from '../lib/planRun';
import { Icon } from './Icon';

/**
 * 一套方案跑多目录：把当前方案（含 USER 参数）当成一个「批处理作业」，
 * 依次扫过用户选中的若干文件夹，先给一份逐目录预演，再一次性执行。
 *
 * 两条硬约束：
 * 1. 不碰主界面的文件列表——每个目录的条目在批量流程里单独扫、单独算、单独提交，
 *    所以跑批量时用户原来的列表不会被打乱；
 * 2. 一个目录一个批次，撤销时按批次回滚，不会把多个目录的改动混在一个日志里。
 */
export function PlanRunDialog() {
  const { t } = useTranslation();
  const ctx = useApp((s) => s.planRun);
  const busy = useApp((s) => s.planRunBusy);
  const phase = useApp((s) => s.planRunPhase);
  const current = useApp((s) => s.planRunCurrent);
  const done = useApp((s) => s.planRunDone);
  const results = useApp((s) => s.planRunResults);
  const close = useApp((s) => s.closePlanRun);
  const run = useApp((s) => s.runPlanDirs);
  const showToast = useApp((s) => s.showToast);

  const [dirs, setDirs] = useState<string[]>([]);

  useEffect(() => {
    if (!ctx) setDirs([]);
  }, [ctx]);

  if (!ctx) return null;

  const pick = async () => {
    const picked = await pickFolders();
    if (!picked.length) return;
    setDirs(picked);
  };

  const scanned = phase === 'done' && results.length > 0;
  const total = totalOf(results);
  const canApply = scanned && total.ready > 0;
  const mode: 'scan' | 'apply' = phase === 'apply' ? 'apply' : 'scan';

  return (
    <div className="modal-mask" onClick={() => (busy ? undefined : close())}>
      <div
        className="dialog dialog-plan dialog-plan-run"
        role="dialog"
        aria-modal="true"
        aria-label={t('planRun.title')}
        data-testid="plan-run-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-head">
          <h4>
            <Icon name="folder" size={16} style={{ color: 'var(--ds-color-accent)' }} />
            {t('planRun.title')}
          </h4>
          <p>{t('planRun.sub', { name: ctx.name })}</p>
        </div>

        <div className="dialog-body">
          <div className="plans-section-title">{t('planRun.dirs')}</div>
          <div className="plan-run-dirs" data-testid="plan-run-dirs">
            {dirs.length === 0 && <div className="foot-note">{t('planRun.empty')}</div>}
            {dirs.map((dir) => (
              <div className="plan-run-dir" key={dir} title={dir}>
                <Icon name="folder" size={12} />
                <span>{baseName(dir) || dir}</span>
              </div>
            ))}
          </div>
          <div className="plan-run-actions">
            <button className="btn btn-soft" type="button" data-testid="plan-run-pick" onClick={() => void pick()} disabled={busy}>
              <Icon name="folder" size={13} />{t('planRun.pick')}
            </button>
            <button
              className="btn btn-soft"
              type="button"
              data-testid="plan-run-scan"
              onClick={() => void run(dirs, 'scan')}
              disabled={busy || dirs.length === 0}
            >
              {t('planRun.preview')}
            </button>
            <button
              className="btn btn-primary"
              type="button"
              data-testid="plan-run-apply"
              onClick={() => void run(dirs, 'apply')}
              disabled={busy || !canApply}
            >
              {t('planRun.apply')}
            </button>
            {!isDesktop && <span className="foot-note">{t('planRun.desktopOnly')}</span>}
          </div>

          {busy && (
            <div className="plan-run-progress" data-testid="plan-run-progress" role="status">
              <span className="plan-run-progress-text">
                {mode === 'apply' ? t('planRun.applying') : t('planRun.scanning')}
                {' · '}
                {t('planRun.progress', { done, total: dirs.length })}
              </span>
              <span className="plan-run-progress-path" title={current}>{current}</span>
            </div>
          )}

          {results.length > 0 && (
            <div className="plan-run-table" data-testid="plan-run-results">
              <div className="plan-run-row plan-run-head">
                <span>{t('planRun.colDir')}</span>
                <span>{t('planRun.colReady')}</span>
                <span>{t('planRun.colSkipped')}</span>
                <span>{t('planRun.colFailed')}</span>
                <span>{t('planRun.colBatch')}</span>
              </div>
              {results.map((item) => (
                <div
                  className="plan-run-row"
                  key={item.dir}
                  data-testid="plan-run-row"
                  data-error={item.error ? '1' : '0'}
                  data-total={item.total}
                  data-selected={item.selected}
                  data-unchanged={item.unchanged}
                  data-blocked={item.blocked}
                  title={item.note}
                >
                  <span title={`${item.dir} · ${t('planRun.scanned', { count: item.total })}`}>{baseName(item.dir) || item.dir}</span>
                  <span>{item.ready}</span>
                  <span>{item.error ? '—' : item.skipped}</span>
                  <span>{item.error ? '—' : item.failed}</span>
                  <span>
                    {item.error ? (
                      <span className="plan-run-err" title={item.error}>{t('planRun.error')}</span>
                    ) : item.batch ? (
                      <span title={item.batch}>{item.batch}</span>
                    ) : (
                      '—'
                    )}
                  </span>
                </div>
              ))}
              <div className="plan-run-sum" data-testid="plan-run-sum">
                {phase === 'apply'
                  ? t('planRun.done', { dirs: total.dirs, applied: total.applied, skipped: total.skipped, failed: total.failed })
                  : t('planRun.scanSum', { dirs: total.dirs, ready: total.ready })}
              </div>
              {results.some((item) => item.note) && (
                <div className="plan-run-blocked" data-testid="plan-run-blocked">
                  {t('planRun.blockedHint', { reason: results.find((item) => item.note)?.note ?? '' })}
                </div>
              )}
            </div>
          )}

          <p className="foot-note plan-run-note">{t('planRun.note')}</p>
        </div>

        <div className="dialog-foot">
          <button className="btn btn-ghost" type="button" data-testid="plan-run-close" onClick={() => (busy ? showToast('info', t('planRun.wait')) : close())}>
            {t('planRun.close')}
          </button>
        </div>
      </div>
    </div>
  );
}