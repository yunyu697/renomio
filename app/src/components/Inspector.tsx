import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useTranslation } from '../i18n';
import type { InspectorMode, RowStatus } from '../lib/types';
import { useApp } from '../store';
import { Icon, type IconName } from './Icon';
import { MetaEditorBody } from './MetaEditDialog';
import { AttrBody, MoveBody, TimeBody } from './OpsBodies';
import { ExifClearPanel } from './ExifClearPanel';
import { TextEncodingBody } from './TextEncodingBody';
import { TraceBody } from './TraceBody';
import { matchesKind } from '../lib/fileKind';
import { readImagePreview, revealPath } from '../lib/bridge';
import { formatSize, formatTime } from '../lib/format';
import { usePreview, TRACE_MAX_RULES, TRACE_MAX_SELECTED } from '../hooks/usePreview';

const STATUS_KEY: Record<RowStatus, string> = {
  ready: 'row.ready',
  unchanged: 'row.unchanged',
  conflict: 'row.conflict',
  warn: 'row.warn',
  invalid: 'row.invalid',
  off: 'row.off',
};

const TABS: Array<{ id: InspectorMode; labelKey: string; icon: IconName }> = [
  { id: 'attrs', labelKey: 'inspector.tab.attrs', icon: 'eye' },
  { id: 'meta', labelKey: 'inspector.tab.meta', icon: 'tag' },
  { id: 'time', labelKey: 'inspector.tab.time', icon: 'clock' },
  { id: 'organize', labelKey: 'inspector.tab.organize', icon: 'folder' },
  { id: 'exif', labelKey: 'inspector.tab.exif', icon: 'ban' },
  { id: 'encoding', labelKey: 'inspector.tab.encoding', icon: 'text' },
  { id: 'trace', labelKey: 'inspector.tab.trace', icon: 'rules' },
];

/**
 * 检查器：贴在列表下方的底部抽屉（收起时只剩一条 36px 的头部）。
 * 六个段落横向分段，纵向高度固定、内容自身滚动 —— 右栏只留给规则链，
 * 因此表格宽度不再被检查器挤占，选中行与检查器常常同屏。
 */
export function Inspector() {
  const { t } = useTranslation();
  const entries = useApp((s) => s.entries);
  const rules = useApp((s) => s.rules);
  const mode = useApp((s) => s.inspector.mode);
  const closeInspector = useApp((s) => s.closeInspector);
  const setInspectorMode = useApp((s) => s.setInspectorMode);
  const uiStyle = useApp((s) => s.settings.uiStyle ?? 'hig');
  const [collapsed, setCollapsed] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [attrOpen, setAttrOpen] = useState(false);
  const preview = usePreview();

  // 保持引用稳定，避免勾选变化之外的渲染触发面板内部重复读取
  const targets = useMemo(() => entries.filter((e) => e.selected && !e.isDir), [entries]);
  const imageTargets = useMemo(() => targets.filter((e) => matchesKind('image', e)), [targets]);
  const textTargets = useMemo(() => targets.filter((e) => matchesKind('text', e)), [targets]);
  const previewTarget = imageTargets[0] ?? null;

  useEffect(() => {
    let live = true;
    setPreviewUrl(null);
    if (uiStyle !== 'hig' || mode !== 'attrs' || !previewTarget) return () => { live = false; };
    void readImagePreview(previewTarget.path).then((url) => {
      if (live) setPreviewUrl(url);
    });
    return () => {
      live = false;
    };
  }, [uiStyle, mode, previewTarget?.path, previewNonce]);

  const one = targets.length === 1 ? targets[0] : null;
  const subject = one ?? previewTarget ?? targets[0] ?? null;
  const ext = subject?.name.split('.').pop()?.toUpperCase() ?? '';
  const subjectRow = one ? preview.rows.find((r) => r.entry.path === one.path) : undefined;
  const kindLabel = subject?.isDir
    ? t('type.folder')
    : ext
      ? `${ext} · ${t('type.file')}`
      : t('type.file');

  const applicable = mode === 'exif' ? imageTargets : mode === 'encoding' ? textTargets : targets;  const emptyMessage =
    targets.length === 0
      ? t('inspector.empty')
      : !applicable.length
        ? mode === 'exif'
          ? t('inspector.exifEmpty', { count: targets.length })
          : t('inspector.encodingEmpty', { count: targets.length })
        : null;

  // 页签键盘：左右 / Home / End 切页且焦点跟着走，与设置页、信息窗的 tablist 同一套预期
  const modeIndex = Math.max(0, TABS.findIndex((item) => item.id === mode));
  const onTabKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const go = (delta: number) => {
      const index = (modeIndex + delta + TABS.length) % TABS.length;
      setInspectorMode(TABS[index].id);
      setCollapsed(false);
      const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      buttons[index]?.focus();
    };
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'Home') { e.preventDefault(); go(-modeIndex); }
    else if (e.key === 'End') { e.preventDefault(); go(TABS.length - 1 - modeIndex); }
  };

  return (
    <section
      id="inspector-panel"
      className="inspector inspector-drawer"
      data-testid="inspector"
      data-mode={mode}
      data-collapsed={collapsed ? 'true' : 'false'}
      aria-label={t('inspector.title')}
    >
      <header className="dw-head">
        <span className="dw-tag">
          <Icon name="grid" size={13} />
          {t('inspector.title')}
        </span>
        {targets.length > 0 && (
          <span className="dw-subject" title={targets[0].name}>
            {targets.length === 1 ? targets[0].name : `${targets[0].name} …`}
          </span>
        )}
        <span
          className="dw-scope"
          data-testid="inspector-scope"
          data-count={targets.length}
          title={t('inspector.scope', { count: targets.length })}
        >
          {t('inspector.details')}
        </span>
        <div className="dw-seg" role="tablist" aria-label={t('inspector.title')} onKeyDown={onTabKey}>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              id={`insp-tab-${tab.id}`}
              aria-selected={mode === tab.id}
              /* 面板是「一个复用的 tabpanel」，只有当前页签指向得到：非当前页签不写 aria-controls，
                 否则每个非当前页签都指向一个不存在的 id（折叠态与展开态都算悬空引用）。 */
              aria-controls={collapsed || mode !== tab.id ? undefined : `insp-panel-${tab.id}`}
              tabIndex={mode === tab.id ? 0 : -1}
              className={`dw-seg-item${mode === tab.id ? ' on' : ''}`}
              data-testid={`inspector-tab-${tab.id}`}
              title={t(tab.labelKey)}
              onClick={() => {
                setInspectorMode(tab.id);
                setCollapsed(false);
              }}
            >
              <Icon name={tab.icon} size={12} />
              {t(tab.labelKey)}
            </button>
          ))}
        </div>
        <button
          className="btn-icon dw-btn"
          type="button"
          data-testid="inspector-collapse"
          title={collapsed ? t('nav.expand') : t('nav.collapse')}
          aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((v) => !v)}
        >
          <Icon name={collapsed ? 'chevron-up' : 'chevron-down'} size={14} />
        </button>
        <button
          className="btn-icon dw-btn"
          type="button"
          data-testid="inspector-close"
          title={t('inspector.close')}
          aria-label={t('inspector.close')}
          onClick={closeInspector}
        >
          <Icon name="x" size={14} />
        </button>
      </header>

      {!collapsed && (
        <div
          className="dw-body"
          role="tabpanel"
          id={`insp-panel-${mode}`}
          aria-labelledby={`insp-tab-${mode}`}
          data-testid="inspector-body"
        >
          {emptyMessage ? (
            <div className="inspector-empty" data-testid="inspector-empty">
              <Icon name="info" size={22} />
              <p>{emptyMessage}</p>
            </div>
          ) : mode === 'attrs' ? (
            <div className="hig-insp-content" data-attr-open={attrOpen ? 'true' : 'false'}>
                <div className="hig-insp-split">
                  <aside
                    className="hig-insp-preview"
                    data-kind={ext === 'PDF' ? 'pdf' : ['DOC', 'DOCX', 'TXT', 'MD', 'RTF'].includes(ext) ? 'doc' : 'other'}
                    data-testid="inspector-preview"
                  >
                    {previewUrl ? (
                      <img src={previewUrl} alt={previewTarget?.name ?? ''} />
                    ) : (
                      <span className="hig-insp-preview-fallback">
                        <Icon name="image" size={22} />
                      </span>
                    )}
                    {subject && <span className="hig-insp-thumb-label">{one ? ext || 'FILE' : 'MIXED'}</span>}
                  </aside>
                  <div className="hig-insp-detail">
                    <div className="hig-insp-summary" data-testid="inspector-summary">
                      <div className="hig-insp-sum-head">
                        <span className="hig-insp-sum-name" title={subject?.name}>
                          {one ? one.name : t('inspector.multiTitle', { count: targets.length })}
                        </span>
                        <span>
                          {one
                            ? `${formatSize(one.size)} · ${kindLabel}`
                            : `${t('inspector.filesCount', { count: targets.length })} · ${t('inspector.mixedTypes')}`}
                        </span>
                      </div>
                      <div className="hig-insp-sum-grid">
                        <div className="hig-insp-item">
                          <span className="k">{t('lc.type')}</span>
                          <b>{one ? kindLabel : t('inspector.mixedTypes')}</b>
                        </div>
                        <div className="hig-insp-item">
                          <span className="k">{t('lc.location')}</span>
                          <b title={one?.parent}>{one?.parent ?? t('inspector.multiLocation')}</b>
                        </div>
                        <div className="hig-insp-item">
                          <span className="k">{t('lc.modified')}</span>
                          <b>{one ? formatTime(one.modified) : t('inspector.mixedModified')}</b>
                        </div>
                        <div className="hig-insp-item">
                          <span className="k">{t('ops.readonly')}</span>
                          <b>{one ? (one.readonly ? t('inspector.readOnly') : t('inspector.readWrite')) : t('inspector.mixedPermission')}</b>
                        </div>
                        <div className="hig-insp-item">
                          <span className="k">{t('inspector.newNameShort')}</span>
                          <b className="new" title={one ? subjectRow?.newName ?? one.name : undefined}>
                            {one ? subjectRow?.newName ?? one.name : t('inspector.ruleGenerated')}
                          </b>
                        </div>
                        <div className="hig-insp-item">
                          <span className="k">{t('column.status')}</span>
                          <b data-status={subjectRow?.status ?? (one?.selected ? 'ready' : 'off')}>
                            {one
                              ? subjectRow
                                ? t(STATUS_KEY[subjectRow.status])
                                : t(one.selected ? 'row.ready' : 'row.off')
                              : t('inspector.selectedCount', { count: targets.length })}
                          </b>
                        </div>
                      </div>
                    </div>
                    <div className="hig-insp-detail-actions">
                      {subject && (
                        <button
                          className="hig-insp-action"
                          type="button"
                          onClick={() => void revealPath(subject.path).catch(() => undefined)}
                        >
                          <Icon name="folder" size={11} />{t('menu.reveal')}
                        </button>
                      )}
                      <button
                        className="hig-insp-action"
                        type="button"
                        disabled={!previewTarget}
                        onClick={() => setPreviewNonce((n) => n + 1)}
                      >
                        <Icon name="refresh" size={11} />{t('inspector.refreshPreview')}
                      </button>
                      <button
                        className={`hig-insp-action hig-insp-writeback${attrOpen ? ' on' : ''}`}
                        type="button"
                        data-testid="hig-attr-toggle"
                        aria-expanded={attrOpen}
                        aria-controls="hig-attr-ops"
                        onClick={() => setAttrOpen((v) => !v)}
                      >
                        <Icon name="shield" size={11} />
                        {attrOpen ? t('inspector.writebackClose') : t('inspector.writeback')}
                      </button>
                    </div>
                  </div>
                  <aside className="hig-insp-side">
                    <button
                      className="hig-insp-side-btn"
                      type="button"
                      data-testid="hig-edit-meta"
                      onClick={() => {
                        setInspectorMode('meta');
                        setCollapsed(false);
                      }}
                    >
                      <Icon name="tag" size={12} />{t('inspector.editMeta')}
                    </button>
                    <button
                      className="hig-insp-side-btn"
                      type="button"
                      data-testid="hig-organize"
                      onClick={() => {
                        setInspectorMode('organize');
                        setCollapsed(false);
                      }}
                    >
                      <Icon name="folder" size={12} />{t('inspector.organizeAction')}
                    </button>
                    <span className="hig-insp-side-hint">{t('inspector.attrHint')}</span>
                  </aside>
                </div>
                <div
                  className="hig-insp-ops"
                  id="hig-attr-ops"
                  data-open={attrOpen ? 'true' : 'false'}
                  data-testid="hig-attr-ops"
                  aria-hidden={!attrOpen}
                >
                  <div className="hig-insp-ops-head">
                    <span>
                      <Icon name="shield" size={12} />{t('inspector.writeback')}
                    </span>
                    <button
                      className="btn-icon"
                      type="button"
                      title={t('inspector.writebackClose')}
                      aria-label={t('inspector.writebackClose')}
                      onClick={() => setAttrOpen(false)}
                    >
                      <Icon name="chevron-up" size={13} />
                    </button>
                  </div>
                  <AttrBody targets={targets} onClose={closeInspector} />
                </div>
              </div>
          ) : mode === 'meta' ? (
            <MetaEditorBody paths={targets.map((e) => e.path)} note={t('inspector.metaNote')} compact />
          ) : mode === 'time' ? (
            <TimeBody targets={targets} onClose={closeInspector} compact />
          ) : mode === 'exif' ? (
            <>
              <div className="meta-edit-hint page-note" data-testid="inspector-exif-note">
                <Icon name="info" size={13} />{t('inspector.exifNote')}
              </div>
              <ExifClearPanel paths={imageTargets.map((e) => e.path)} />
            </>
          ) : mode === 'encoding' ? (
            <>
              <div className="meta-edit-hint page-note" data-testid="inspector-encoding-note">
                <Icon name="info" size={13} />{t('inspector.encodingNote')}
              </div>
              <TextEncodingBody targets={textTargets} />
            </>
          ) : mode === 'trace' ? (
            <>
              <div
                className="meta-edit-hint page-note insp-trace-hint"
                data-testid="inspector-trace-note"
                title={t('inspector.traceNote')}
              >
                <Icon name="info" size={13} />
                <span className="insp-trace-hint-text">{t('inspector.traceNote')}</span>
              </div>
              <TraceBody
                targets={targets}
                row={subjectRow}
                rules={rules}
                maxRows={TRACE_MAX_SELECTED}
                maxRules={TRACE_MAX_RULES}
              />
            </>
          ) : (
            <MoveBody targets={targets} onClose={closeInspector} compact />
          )}
        </div>
      )}
    </section>
  );
}
