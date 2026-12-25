import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { useApp } from '../store';
import { useTranslation } from '../i18n';
import { isDesktop, pickFolders } from '../lib/bridge';
import { baseName } from '../lib/format';
import { SR_ONLY } from '../lib/a11y';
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

  const [dirs, setDirs] = useState<string[]>([]);

  useEffect(() => {
    if (!ctx) setDirs([]);
  }, [ctx]);

  if (!ctx) return null;

  const pick = async () => {
    const picked = await pickFolders();
    if (!picked.length) return;
    // 再次「选择文件夹…」是追加而非替换：多选窗只管这一次挑的几个，
    // 之前挑过的目录不该因为再挑一次就被顶掉（去重，保持先来后到）
    setDirs((prev) => [...prev, ...picked.filter((dir) => !prev.includes(dir))]);
  };

  const removeDir = (dir: string) => setDirs((prev) => prev.filter((item) => item !== dir));

  /** 只显示末级名时，两个同名文件夹（D:\a\旅行 与 E:\b\旅行）在界面上完全一样，所以带一行父目录 */
  const parentOf = (path: string) => path.replace(/[\\/][^\\/]+[\\/]?$/, '') || path;

  const scanned = phase === 'done' && results.length > 0;
  const total = totalOf(results);
  const canApply = scanned && total.ready > 0;
  const mode: 'scan' | 'apply' = phase === 'apply' ? 'apply' : 'scan';
  /** 进行态的唯一一份读数：done / 总数。轨与播报同源，档内不另行推算 */
  const barValue = dirs.length ? done / dirs.length : 0;

  /**
   * 播报文本刻意不带目录路径：批量跑多目录时路径逐条变，念出来只是一串刷屏；
   * 阶段 + 「第几 / 共几」已经回答了「跑到哪了、还剩几个」（A-72）。
   */
  const progressText = busy
    ? `${mode === 'apply' ? t('planRun.applying') : t('planRun.scanning')} · ${t('planRun.progress', { done, total: dirs.length })}`
    : '';

  return (
    <div className="modal-mask" onClick={() => (busy ? undefined : close())}>
      <div
        className="dialog dialog-plan dialog-plan-run"
        role="dialog"
        aria-modal="true"
        aria-label={t('planRun.title')}
        aria-busy={busy || undefined}
        data-testid="plan-run-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div role="status" aria-live="polite" aria-atomic="true" data-testid="plan-run-live" style={SR_ONLY}>
          {progressText}
        </div>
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
              <div
                className="plan-run-dir"
                key={dir}
                title={dir}
                /* 串行批处理里「正在处理哪一个」是状态，不是装饰：只换这行底色 + aria-current，
                   不加贴边竖条，也不做位移——跨目录切换时颜色过渡没有「从头播一遍」这回事 */
                data-active={busy && current === dir ? '1' : '0'}
                aria-current={busy && current === dir ? 'step' : undefined}
              >
                <Icon name="folder" size={12} />
                <span className="plan-run-dir-name">{baseName(dir) || dir}</span>
                <span className="plan-run-dir-parent">{parentOf(dir)}</span>
                <button
                  className="plan-run-dir-x"
                  type="button"
                  data-testid="plan-run-dir-remove"
                  aria-label={t('planRun.removeDir', { name: baseName(dir) || dir })}
                  title={t('planRun.removeDir', { name: baseName(dir) || dir })}
                  onClick={() => removeDir(dir)}
                  disabled={busy}
                >
                  <Icon name="x" size={11} />
                </button>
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
            /* 视觉进度条不再兼任 live region：播报统一交给上面那个常驻节点，避免同一句被念两遍 */
            <>
              <div className="plan-run-progress" data-testid="plan-run-progress">
                <span className="plan-run-progress-text">
                  {mode === 'apply' ? t('planRun.applying') : t('planRun.scanning')}
                  {' · '}
                  {t('planRun.progress', { done, total: dirs.length })}
                </span>
                <span className="plan-run-progress-path" title={current}>{current}</span>
              </div>
              {/* 进行态的轨与批量执行共用 .progress-bar 的同一份契约（scaleX(var(--bar)) + dur-2 + linear）：
                  读数只从 --bar 来，节点在整段进行里常驻，跨目录切换不重挂、也不挂关键帧（1.9.7 口径） */}
              <div
                className="progress-bar plan-run-bar"
                data-testid="plan-run-bar"
                aria-hidden="true"
                data-done={done}
                data-total={dirs.length}
                style={{ '--bar': barValue } as CSSProperties}
              >
                <span />
              </div>
            </>
          )}

          {results.length > 0 && (
            <div className="plan-run-table">
              <div
                role="table"
                aria-label={t('planRun.resultsAria')}
                aria-rowcount={results.length + 1}
                aria-colcount={5}
                data-testid="plan-run-results"
              >
                <div className="plan-run-row plan-run-head" role="row">
                  <span role="columnheader">{t('planRun.colDir')}</span>
                  <span role="columnheader">{t('planRun.colReady')}</span>
                  <span role="columnheader">{t('planRun.colSkipped')}</span>
                  <span role="columnheader">{t('planRun.colFailed')}</span>
                  <span role="columnheader">{t('planRun.colBatch')}</span>
                </div>
                {results.map((item) => (
                  <div
                    className="plan-run-row"
                    key={item.dir}
                    role="row"
                    data-testid="plan-run-row"
                    data-error={item.error ? '1' : '0'}
                    data-total={item.total}
                    data-selected={item.selected}
                    data-unchanged={item.unchanged}
                    data-blocked={item.blocked}
                    title={item.note}
                  >
                    <span role="cell" title={`${item.dir} · ${t('planRun.scanned', { count: item.total })}`}>{baseName(item.dir) || item.dir}</span>
                    <span role="cell">{item.ready}</span>
                    <span role="cell">{item.error ? '—' : item.skipped}</span>
                    <span role="cell">{item.error ? '—' : item.failed}</span>
                    <span role="cell">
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
              </div>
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
        </div>

        <div className="dialog-foot">
          <div className="foot-note">{t('planRun.note')}</div>
          <div className="right">
            <button
              className="btn btn-ghost"
              type="button"
              data-testid="plan-run-close"
              onClick={close}
              disabled={busy}
            >
              {busy ? t('planRun.busyClose') : t('planRun.close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}