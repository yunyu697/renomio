import { useMemo, type KeyboardEvent } from 'react';
import { parentPath } from '../lib/format';
import { applyPatternFilter } from '../lib/patternFilter';
import { useTranslation } from '../i18n';
import { useApp } from '../store';
import { Icon } from './Icon';

export function PathBar() {
  const { t } = useTranslation();
  const entries = useApp((s) => s.entries);
  const includePattern = useApp((s) => s.includePattern);
  const excludePattern = useApp((s) => s.excludePattern);
  const setIncludePattern = useApp((s) => s.setIncludePattern);
  const setExcludePattern = useApp((s) => s.setExcludePattern);
  const recursive = useApp((s) => s.recursive);
  const setRecursive = useApp((s) => s.setRecursive);
  const includeDirs = useApp((s) => s.includeDirs);
  const setIncludeDirs = useApp((s) => s.setIncludeDirs);
  const includeHidden = useApp((s) => s.includeHidden);
  const setIncludeHidden = useApp((s) => s.setIncludeHidden);
  const applyCurrentFilter = useApp((s) => s.applyCurrentFilter);
  const caseSensitive = useApp((s) => s.env.caseSensitive);
  const hasPattern = Boolean(includePattern.trim() || excludePattern.trim());

  /**
   * 通配符的命中数实时算给用户看：以前改完「保留/排除」看不出有没有生效，
   * 列表里不符条件的文件还在，只能怪界面骗人。这里只做纯计算，不写回列表。
   */
  const outcome = useMemo(
    () => applyPatternFilter(entries, includePattern, excludePattern, !caseSensitive, (e) => e.path),
    [entries, includePattern, excludePattern, caseSensitive],
  );
  const noMatch = outcome.status === 'no-match';
  const matchCount = outcome.status === 'applied' ? outcome.kept.length : noMatch ? 0 : entries.length;
  const pendingRemoval = outcome.status === 'applied' ? outcome.removed : 0;

  /**
   * 剪枝只在用户明确要求时发生：回车，或点命中数旁边的「移除 N 项」。
   * 以前是「离开输入框就剪」——打完字随手点一下列表，几行文件就静默消失，看着像文件丢了；
   * 现在失焦只留着命中数与标红，剪枝这一步得自己按下（所以两个输入框都不再挂 onBlur）。
   */

  const rootLabel = useMemo(() => {
    if (!entries.length) return t('path.none');
    const parents = new Map<string, number>();
    for (const entry of entries) parents.set(entry.parent, (parents.get(entry.parent) ?? 0) + 1);
    const top = Array.from(parents.entries()).sort((a, b) => b[1] - a[1])[0];
    const full = parentPath(top[0]);
    return top[1] === entries.length && top[0]
      ? top[0]
      : t('path.locations', { path: full || top[0], count: parents.size });
  }, [entries, t]);

  /** 筛选输入框的键盘约定：Enter 执行筛选，Esc 清空当前框（不回退已填条件）。 */
  const keyInFilter = (event: KeyboardEvent<HTMLInputElement>, clear: () => void) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyCurrentFilter();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      clear();
    }
  };

  return (
    <div className="pathbar">
      <div className="scope-main">
        <span className="path" title={rootLabel}>
          <Icon name="folder" size={14} style={{ color: 'var(--ds-color-accent)' }} />
          {rootLabel}
        </span>
        <span className={`chip ${includePattern ? 'chip-accent' : 'chip-ghost'}`}>
          {t('path.keep')}
          <input
            id="include-pattern"
            className="chip-input"
            value={includePattern}
            placeholder="*.jpg;*.png"
            aria-label={t('path.keepAria')}
            data-testid="include-pattern"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setIncludePattern(e.target.value)}
            onKeyDown={(e) => keyInFilter(e, () => setIncludePattern(''))}
          />
          {includePattern && (
            <button type="button" className="x" onClick={() => setIncludePattern('')} aria-label={t('path.clearKeep')}>×</button>
          )}
        </span>
        <span className={`chip ${excludePattern ? 'chip-warn' : 'chip-ghost'}`}>
          {t('path.exclude')}
          <input
            className="chip-input"
            value={excludePattern}
            placeholder={t('ph.excludeCopy')}
            aria-label={t('path.excludeAria')}
            data-testid="exclude-pattern"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setExcludePattern(e.target.value)}
            onKeyDown={(e) => keyInFilter(e, () => setExcludePattern(''))}
          />
          {excludePattern && (
            <button type="button" className="x" onClick={() => setExcludePattern('')} aria-label={t('path.clearExclude')}>×</button>
          )}
        </span>
        {/* 设计稿里「筛选」是路径条的常驻入口；没有条件时置灰，填了条件即可执行 */}
        <button
          type="button"
          className="chip chip-accent chip-action"
          data-testid="filter-apply"
          disabled={!hasPattern}
          title={t('path.applyFilterHint')}
          aria-label={t('path.applyFilter')}
          onClick={applyCurrentFilter}
        >
          <Icon name="filter" size={12} />
          {t('path.applyFilter')}
        </button>
        {hasPattern && (
          <span
            className={`filter-count${matchCount === 0 ? ' bad' : ''}${pendingRemoval > 0 ? ' pending' : ''}`}
            data-testid="filter-count"
            title={t('path.filterCountHint')}
          >
            {t('path.filterCount', { kept: matchCount, total: entries.length })}
          </span>
        )}
        {pendingRemoval > 0 && (
          <button
            type="button"
            className="filter-remove"
            data-testid="filter-pending"
            title={t('path.filterRemoveHint')}
            onClick={applyCurrentFilter}
          >
            {t('path.filterRemove', { count: pendingRemoval })}
          </button>
        )}
      </div>
      <div className="right">
        <span className="switch-row" title={t('path.recursiveHint')}>
          <span className="lbl">{t('path.recursive')}</span>
          <span
            className={`switch ${recursive ? 'on' : ''}`}
            role="switch"
            aria-checked={recursive}
            aria-label={t('path.recursive')}
            onClick={() => setRecursive(!recursive)}
          />
        </span>
        <span className="switch-row" title={t('path.dirsHint')}>
          <span className="lbl">{t('path.dirs')}</span>
          <span
            className={`switch ${includeDirs ? 'on' : ''}`}
            role="switch"
            aria-checked={includeDirs}
            aria-label={t('path.dirs')}
            onClick={() => setIncludeDirs(!includeDirs)}
          />
        </span>
        <span className="switch-row" title={t('path.hiddenHint')}>
          <span className="lbl">{t('path.hidden')}</span>
          <span
            className={`switch ${includeHidden ? 'on' : ''}`}
            role="switch"
            aria-checked={includeHidden}
            aria-label={t('path.hidden')}
            data-testid="switch-hidden"
            onClick={() => setIncludeHidden(!includeHidden)}
          />
        </span>
      </div>
    </div>
  );
}
