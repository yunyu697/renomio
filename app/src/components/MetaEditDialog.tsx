import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../i18n';
import { metaCapabilities, metaEdit, metaRead, metaRestoreBackup, pickCoverImage, revealPath } from '../lib/bridge';
import type {
  MetaCapabilityDto, MetaEditResultDto, MetaFieldId, MetaSnapshotDto,
} from '../lib/types';
import {
  fieldSupport, mixedFields, planMetaBatch, summarizeMetaBatch,
  type MetaBatchSummary, type MixedField,
} from '../lib/metaBatch';
import { baseName } from '../lib/format';
import { useApp } from '../store';
import { Icon } from './Icon';

/** 可编辑字段的固定展示顺序；是否出现由「文件格式支持」决定。 */
const FIELD_ORDER: MetaFieldId[] = [
  'title', 'description', 'keywords', 'author', 'copyright', 'software', 'takenAt',
  'headline', 'bylineTitle', 'credit', 'source',
  // 图片：机型/地点/坐标统一写 XMP，不改 EXIF 的 0x0110 与 GPS IFD
  'model', 'city', 'location', 'latitude', 'longitude',
  'artist', 'albumArtist', 'album', 'year', 'track', 'genre', 'comment', 'lyrics',
  'subject', 'lastModifiedBy', 'category',
  // 文档（OOXML）：公司 / 经理 / 模板写在 docProps/app.xml，PDF 没有这三项
  'company', 'manager', 'template',
];

/**
 * 多选读取的并发上限：`Promise.allSettled` 会把 N 个 `meta_read` 一次性打到 IPC，
 * 上千个文件时界面会明显卡住（窗口不响应、进度无处显示）。8 路足够吃满单核解析，
 * 又不会把 IPC 队列灌爆。
 */
const READ_CONCURRENCY = 8;
const READ_PROGRESS_EVERY = 4;

type SettledSnap = PromiseSettledResult<MetaSnapshotDto>;

async function readSnaps(
  paths: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<SettledSnap[]> {
  const settled: SettledSnap[] = new Array(paths.length);
  let cursor = 0;
  let done = 0;
  const worker = async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= paths.length) return;
      try {
        settled[index] = { status: 'fulfilled', value: await metaRead(paths[index]) };
      } catch (error) {
        settled[index] = { status: 'rejected', reason: error };
      }
      done += 1;
      if (onProgress && (done % READ_PROGRESS_EVERY === 0 || done === paths.length)) {
        onProgress(done, paths.length);
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(READ_CONCURRENCY, paths.length) }, () => worker()),
  );
  return settled;
}

interface MetaEditorBodyProps {
  paths: string[];
  /** 页面级提示（例如「写入 XMP，不修改 EXIF 结构」） */
  note?: string;
  /** 检查器内只显示设计稿的三个常用字段，其余收进「更多字段」 */
  compact?: boolean;
  /** 对话框模式把「关闭」和主操作放进同一条 sticky 操作栏 */
  onClose?: () => void;
  onRequestClose?: () => void;
  onApplied?: (results: MetaEditResultDto[]) => void;
  /** 关闭前若存在未落盘的勾选/清空/封面改动，由父层先挂起确认 */
  closeConfirm?: boolean;
  onCancelClose?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

/**
 * 元数据编辑器主体：读取现有值 → 逐字段勾选/清空 → 备份写入 → 回读结果 → 可还原。
 * 对话框与侧栏功能页共用同一份实现。
 */
export function MetaEditorBody({ paths, note, compact = false, onClose, onRequestClose, onApplied, closeConfirm = false, onCancelClose, onDirtyChange }: MetaEditorBodyProps) {
  const { t } = useTranslation();
  const refresh = useApp((s) => s.refreshEntriesFromDisk);
  const showToast = useApp((s) => s.showToast);
  const isDemo = useApp((s) => s.isDemo);

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [snaps, setSnaps] = useState<MetaSnapshotDto[]>([]);
  const [selected, setSelected] = useState<MetaFieldId[]>([]);
  const [values, setValues] = useState<Partial<Record<MetaFieldId, string>>>({});
  const [mixed, setMixed] = useState<MixedField[]>([]);
  /** 用户真正动过的输入框：空值 + 动过 = 明确清空；空值 + 没动过 = 不改 */
  const [touched, setTouched] = useState<MetaFieldId[]>([]);
  const [cleared, setCleared] = useState<MetaFieldId[]>([]);
  const [coverPath, setCoverPath] = useState<string | null>(null);
  const [clearCover, setClearCover] = useState(false);
  const [applying, setApplying] = useState(false);
  const [results, setResults] = useState<MetaEditResultDto[] | null>(null);
  const [summary, setSummary] = useState<MetaBatchSummary | null>(null);
  const [untouched, setUntouched] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [caps, setCaps] = useState<MetaCapabilityDto[] | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [showAllFields, setShowAllFields] = useState(false);
  const key = paths.join('\n');
  const dirty = selected.length > 0 || cleared.length > 0 || Boolean(coverPath) || clearCover;

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!paths.length) return;
    let alive = true;
    setLoading(true);
    setLoadError(null);
    setResults(null);
    setSummary(null);
    setUntouched([]);
    setCoverPath(null);
    setClearCover(false);
    setSelected([]);
    setTouched([]);
    setShowAllFields(false);
    setProgress(paths.length > READ_PROGRESS_EVERY ? { done: 0, total: paths.length } : null);
    void readSnaps(paths, (done, total) => {
      if (alive) setProgress({ done, total });
    }).then((settled) => {
      if (!alive) return;
      const ok: MetaSnapshotDto[] = [];
      const errors: { path: string; error: string }[] = [];
      settled.forEach((item, index) => {
        if (item.status === 'fulfilled') ok.push(item.value);
        else {
          errors.push({
            path: paths[index],
            error: item.reason instanceof Error ? item.reason.message : String(item.reason),
          });
        }
      });
      setSnaps(ok);
      setLoadError(errors.length
        ? errors.map((e) => t('meta.loadErrorEntry', { name: baseName(e.path), error: e.error })).join(t('meta.loadErrorSeparator'))
        : null);
      const nextValues: Partial<Record<MetaFieldId, string>> = {};
      const nextMixed = mixedFields(ok, FIELD_ORDER);
      for (const field of FIELD_ORDER) {
        const shared = ok.every((snap) => (snap.fields[field] ?? '') === (ok[0]?.fields[field] ?? ''));
        nextValues[field] = shared ? ok[0]?.fields[field] ?? '' : '';
      }
      setValues(nextValues);
      setMixed(nextMixed);
      setProgress(null);
      setLoading(false);
    });
    void metaCapabilities().then((list) => {
      if (alive) setCaps(list);
    }).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key]);

  const fields = useMemo(() => {
    const union = new Set<MetaFieldId>();
    for (const snap of snaps) {
      for (const id of snap.supportedFields) {
        if (id !== 'cover' && FIELD_ORDER.includes(id as MetaFieldId)) union.add(id as MetaFieldId);
      }
    }
    const out = FIELD_ORDER.filter((id) => union.has(id));
    // 图片专属的 XMP 字段：只要有图片就展示，其余文件按「部分支持」标注并在提交时裁剪。
    // 若要求「全部是图片」才显示，图片+音频混合选择时这些字段整行消失，
    // 用户无法给其中的图片批量写机型/地点，三态支持度也就永远触发不到。
    return out.filter((id) => {
      const imageOnly = ['model', 'city', 'location', 'latitude', 'longitude'].includes(id);
      if (!imageOnly) return true;
      return snaps.some((s) => s.kind === 'image');
    });
  }, [snaps]);

  const primaryFields = useMemo(() => {
    if (!compact) return fields;
    const preferred: MetaFieldId[] = ['title', 'author', 'artist', 'keywords'];
    const out: MetaFieldId[] = [];
    for (const id of preferred) {
      if (fields.includes(id) && !out.includes(id)) out.push(id);
    }
    if (out.length < 3) {
      for (const id of fields) {
        if (!out.includes(id)) out.push(id);
        if (out.length >= 3) break;
      }
    }
    return out.slice(0, 3);
  }, [compact, fields]);
  const extraFields = fields.filter((id) => !primaryFields.includes(id));
  const visibleFields = compact && !showAllFields ? primaryFields : fields;

  const writable = snaps.filter((s) => s.writable);
  const unsupported = snaps.filter((s) => !s.writable);
  const unsupportedGroups = (() => {
    const groups = new Map<string, { key: string; names: string[]; formats: string[]; reason: string }>();
    for (const snap of unsupported) {
      const reason = snap.unsupportedReason ?? t('meta.unsupportedTarget');
      const format = snap.format || '—';
      const key = `${format}|${reason}`;
      const group = groups.get(key) ?? { key, names: [], formats: [], reason };
      group.names.push(baseName(snap.path));
      if (!group.formats.includes(format)) group.formats.push(format);
      groups.set(key, group);
    }
    return [...groups.values()];
  })();
  const allAudio = snaps.length > 0 && snaps.every((s) => s.kind === 'audio');
  const coverSupported = allAudio && snaps.every((s) => s.supportedFields.includes('cover'));
  const first = snaps[0] ?? null;
  const mixedById = useMemo(() => new Map(mixed.map((m) => [m.id, m.variants])), [mixed]);

  /**
   * 勾了、但既没填值也没点清空：多文件取值不一致的字段初始是空框，
   * 直接提交会把每个文件的该字段清空。这类字段一律不写，并在行内与操作栏说明。
   */
  const pending = useMemo(() => mixed
    .filter((m) => selected.includes(m.id)
      && !cleared.includes(m.id)
      && !touched.includes(m.id)
      && (values[m.id] ?? '') === '')
    .map((m) => m.id), [mixed, selected, cleared, touched, values]);

  const toggleField = (id: MetaFieldId, checked: boolean) => {
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
    if (!checked) {
      setCleared((prev) => prev.filter((x) => x !== id));
      setTouched((prev) => prev.filter((x) => x !== id));
      setValues((prev) => ({ ...prev, [id]: '' }));
    }
  };

  const setValue = (id: MetaFieldId, value: string) => {
    setValues((prev) => ({ ...prev, [id]: value }));
    setTouched((prev) => (prev.includes(id) ? prev : [...prev, id]));
    if (cleared.includes(id)) setCleared((prev) => prev.filter((x) => x !== id));
  };

  const toggleClear = (id: MetaFieldId) => {
    const on = !cleared.includes(id);
    setCleared((prev) => (on ? [...prev, id] : prev.filter((x) => x !== id)));
    setTouched((prev) => (prev.includes(id) ? prev : [...prev, id]));
    if (on) {
      setSelected((prev) => (prev.includes(id) ? prev : [...prev, id]));
      setValues((prev) => ({ ...prev, [id]: '' }));
    }
  };

  const apply = async () => {
    const plan = planMetaBatch({
      snaps, selected, cleared, values, touched,
      mixed: mixed.map((m) => m.id),
      coverPath,
      clearCover,
      coverSupported,
    });
    if (writable.length > 0 && !plan.requests.length) {
      showToast('info', t('meta.applyNoField'));
      return;
    }
    setApplying(true);
    setResults(null);
    setSummary(null);
    setUntouched([]);
    try {
      const out = await metaEdit(plan.requests);
      setResults(out);
      setSummary(summarizeMetaBatch(out, plan.untouched));
      setUntouched(plan.untouched);
      const ok = out.filter((r) => r.ok).length;
      const failed = out.length - ok;
      if (!failed) {
        setSelected([]);
        setCleared([]);
        setTouched([]);
        setCoverPath(null);
        setClearCover(false);
        showToast('success', t('meta.applyAllOk', { ok }));
      } else {
        showToast(ok ? 'warn' : 'error', t('meta.applyDone', { ok, failed }));
      }
      void refresh(out.filter((r) => r.ok).map((r) => r.path));
      onApplied?.(out);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setApplying(false);
    }
  };

  const restore = async (item: MetaEditResultDto) => {
    if (!item.backup) return;
    setRestoring(item.path);
    try {
      await metaRestoreBackup(item.backup, item.path);
      showToast('success', t('meta.restored', { name: baseName(item.path) }));
      void refresh([item.path]);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setRestoring(null);
    }
  };

  return (
    <>
      {note && !compact && (
        <div className="meta-edit-hint page-note" data-testid="meta-page-note">
          <Icon name="info" size={13} />{note}
        </div>
      )}
      {loading && (
        <div className="meta-loading" data-testid="meta-loading">
          {progress && progress.total > READ_PROGRESS_EVERY
            ? t('meta.readProgress', { done: progress.done, total: progress.total })
            : t('meta.loading')}
        </div>
      )}

      {!loading && unsupported.length > 0 && (
        <div className="meta-unsupported" data-testid="meta-unsupported">
          <Icon name="ban" size={13} />
          <div>
            {unsupportedGroups.map((group) => (
              <div key={group.key}>
                <strong>
                  {group.names.slice(0, 3).join(t('meta.fileSeparator'))}
                  {group.names.length > 3 ? ` +${group.names.length - 3}` : ''}
                </strong>
                <span title={group.reason}>{t('meta.unsupportedGroup', { formats: group.formats.join('/'), reason: t('meta.unsupportedTarget') })}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {loadError && !loading && (
        <div className="meta-error"><Icon name="alert" size={14} />{loadError}</div>
      )}

      {!loading && fields.length > 0 && (
        <>
          {!compact && (
            <div className="meta-edit-hint" data-testid="meta-batch-hint">
              <Icon name="info" size={13} />
              {paths.length > 1 ? t('meta.batchHint', { count: paths.length }) : t('meta.editSubtitle')}
            </div>
          )}
          {(!compact || showAllFields)
            && snaps.some((s) => s.kind === 'image' && s.supportedFields.includes('headline')) && (
            <div className="meta-edit-hint" data-testid="meta-iptc-note">
              <Icon name="info" size={13} />{t('meta.iptcIimNote')}
            </div>
          )}
          <div className="meta-edit-grid" data-testid="meta-fields">
            {visibleFields.map((id) => {
              const support = fieldSupport(snaps, id);
              const shared = support.level === 'full';
              const on = selected.includes(id);
              const clearing = cleared.includes(id);
              const isPending = pending.includes(id);
              const variants = mixedById.get(id);
              const placeholder = variants === undefined ? '' : t('meta.valueMixed', { count: variants });
              const supportNote = t('meta.supportPartial', { supported: support.supported, total: support.total });
              return (
                <div className={`meta-edit-row ${shared ? '' : 'partial'}`} key={id} data-support={support.level}>
                  <label className="meta-edit-pick" title={shared ? undefined : supportNote}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={support.level === 'none'}
                      data-testid={`meta-field-${id}-check`}
                      onChange={(e) => toggleField(id, e.target.checked)}
                    />
                    <span id={`meta-field-${id}-label`}>{t(`meta.field.${id}`)}</span>
                    {!shared && (
                      <span
                        className="meta-support"
                        id={`meta-field-${id}-support`}
                        data-testid={`meta-field-${id}-support`}
                        data-level={support.level}
                        title={supportNote}
                      >
                        {t('meta.supportCount', { supported: support.supported, total: support.total })}
                      </span>
                    )}
                    {isPending && (
                      <span className="meta-pending" data-testid={`meta-field-${id}-pending`} title={t('meta.pendingNote', { count: 1 })}>
                        {t('meta.pendingBadge')}
                      </span>
                    )}
                  </label>
                  {id === 'lyrics' ? (
                    <textarea
                      className="input meta-edit-input meta-edit-textarea"
                      rows={4}
                      value={clearing ? '' : values[id] ?? ''}
                      disabled={!on || clearing}
                      placeholder={placeholder}
                      aria-labelledby={`meta-field-${id}-label`}
                      aria-describedby={shared ? undefined : `meta-field-${id}-support`}
                      data-testid={`meta-field-${id}-input`}
                      onChange={(e) => setValue(id, e.target.value)}
                    />
                  ) : (
                    <input
                      className="input meta-edit-input"
                      type="text"
                      value={clearing ? '' : values[id] ?? ''}
                      disabled={!on || clearing}
                      placeholder={placeholder}
                      aria-labelledby={`meta-field-${id}-label`}
                      aria-describedby={shared ? undefined : `meta-field-${id}-support`}
                      data-testid={`meta-field-${id}-input`}
                      onChange={(e) => setValue(id, e.target.value)}
                    />
                  )}
                  <button
                    className={`mini ${clearing ? 'on' : ''}`}
                    type="button"
                    disabled={support.level === 'none'}
                    data-testid={`meta-field-${id}-clear`}
                    onClick={() => toggleClear(id)}
                    title={t('meta.clearField')}
                  >
                    <Icon name="ban" size={12} />{t('meta.clearField')}
                  </button>
                </div>
              );
            })}
          </div>
          {compact && extraFields.length > 0 && (
            <button
              className="meta-more"
              type="button"
              data-testid="meta-more-toggle"
              aria-expanded={showAllFields}
              onClick={() => setShowAllFields((v) => !v)}
            >
              <Icon name={showAllFields ? 'chevron-up' : 'chevron-down'} size={12} />
              {showAllFields ? t('meta.fewerFields') : `${t('meta.moreFields')} · ${extraFields.length}`}
            </button>
          )}
        </>
      )}

      {!loading && fields.length === 0 && writable.length > 0 && (
        <div className="meta-empty">{t('meta.empty')}</div>
      )}

      {coverSupported && (
        <div className="meta-cover-row" data-testid="meta-cover">
          <span className="meta-label">{t('meta.field.cover')}</span>
          <span className="meta-value">
            {first?.cover?.present
              ? `${first.cover.mime} · ${first.cover.width}×${first.cover.height} · ${first.cover.bytes} B`
              : t('meta.coverNone')}
            {coverPath ? ` → ${baseName(coverPath)}` : ''}
            {clearCover ? ' → ' + t('meta.coverRemove') : ''}
          </span>
          <button
            className="mini"
            type="button"
            disabled={isDemo}
            data-testid="meta-cover-pick"
            onClick={() => {
              void pickCoverImage().then((path) => {
                if (path) {
                  setCoverPath(path);
                  setClearCover(false);
                }
              });
            }}
          >
            <Icon name="image" size={12} />{t('meta.coverPick')}
          </button>
          <button
            className={`mini ${clearCover ? 'on' : ''}`}
            type="button"
            data-testid="meta-cover-remove"
            onClick={() => {
              setClearCover((v) => !v);
              setCoverPath(null);
            }}
          >
            <Icon name="ban" size={12} />{t('meta.coverRemove')}
          </button>
          <span className="meta-cover-note">{t('meta.coverNote')}</span>
        </div>
      )}

      {results && (
        <div className="meta-results" data-testid="meta-results">
          <div className="meta-results-head">
            <span>{t('meta.resultTitle')}</span>
            {summary && (
              <span className="meta-result-sum" data-testid="meta-result-summary">
                {t('meta.resultSummary', {
                  ok: summary.ok,
                  failed: summary.failed,
                  untouched: summary.untouched,
                  total: summary.total,
                })}
              </span>
            )}
          </div>
          {results.map((item, index) => (
            <div
              className={`meta-result ${item.ok ? 'ok' : 'bad'}`}
              key={item.path}
              data-testid={`meta-result-${index}`}
            >
              <div className="meta-result-line">
                <Icon name={item.ok ? 'check' : 'alert'} size={12} />
                <strong>{baseName(item.path)}</strong>
                <span className="meta-format">{item.format || '—'}</span>
                <span className="meta-result-state">
                  {item.ok ? t('meta.resultOk') : t('meta.resultFail')}
                </span>
                {item.ok && item.verified && <span className="meta-verified">{t('meta.verified')}</span>}
                {item.backup && (
                  <button
                    className="mini"
                    type="button"
                    disabled={restoring === item.path}
                    data-testid={`meta-restore-${index}`}
                    onClick={() => void restore(item)}
                  >
                    {restoring === item.path ? t('meta.restoring') : t('meta.restore')}
                  </button>
                )}
              </div>
              {item.error && <div className="meta-result-msg">{item.error}</div>}
              {item.ok && (
                <div className="meta-result-msg">
                  {item.written.length > 0 && t('meta.resultWritten', { fields: item.written.join(', ') })}
                  {item.cleared.length > 0 && ` · ${t('meta.resultCleared', { fields: item.cleared.join(', ') })}`}
                  {item.ignored.length > 0 && ` · ${t('meta.resultIgnored', { fields: item.ignored.join(', ') })}`}
                </div>
              )}
              <div className="meta-result-msg">
                {t('meta.backupPath')}
                {item.backup ? (
                  <button
                    className="linkish"
                    type="button"
                    onClick={() => void revealPath(item.backup as string).catch(() => undefined)}
                  >
                    {item.backup}
                  </button>
                ) : (
                  t('meta.noBackup')
                )}
              </div>
              {item.warnings.map((w) => (
                <div className="meta-result-msg" key={w}>{w}</div>
              ))}
            </div>
          ))}
          {untouched.length > 0 && (
            <details className="meta-untouched" data-testid="meta-untouched">
              <summary>{t('meta.untouchedTitle', { count: untouched.length })}</summary>
              <p className="meta-untouched-note">{t('meta.untouchedNote')}</p>
              <ul>
                {untouched.map((path) => <li key={path}>{baseName(path)}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}

      {caps && (!compact || showAllFields) && (
        <details className="meta-caps" data-testid="meta-caps">
          <summary>{t('meta.capabilities')}</summary>
          <div className="meta-cap-list">
            {caps.map((cap) => (
              <div className={`meta-cap ${cap.write ? 'ok' : 'no'}`} key={`${cap.kind}-${cap.format}`}>
                <span className="meta-cap-format">{cap.format}</span>
                <span className="meta-cap-state">
                  {cap.write ? t('meta.capWritable') : t('meta.capReadonly')}
                </span>
                {cap.notes && <span className="meta-cap-note">{cap.notes}</span>}
              </div>
            ))}
          </div>
        </details>
      )}

      <div className="meta-editor-actions">
        {pending.length > 0 ? (
          <span className="foot-note meta-pending-note" data-testid="meta-pending-note">
            {t('meta.pendingNote', { count: pending.length })}
          </span>
        ) : (compact || onClose) && (
          <span className="foot-note" data-testid="meta-page-note">
            {compact ? note || t('meta.backupHint') : t('meta.backupHint')}
          </span>
        )}
        <div className="right">
          {closeConfirm ? (
            <div className="inline-confirm" role="alertdialog" aria-modal="false" aria-label={t('common.unsavedConfirm')}>
              <span>{t('common.unsavedConfirm')}</span>
              <button className="btn btn-ghost" type="button" data-testid="meta-close-cancel" onClick={onCancelClose}>
                {t('common.cancel')}
              </button>
              <button className="btn btn-danger" type="button" data-testid="meta-close-apply" onClick={onClose}>
                {t('common.discard')}
              </button>
            </div>
          ) : (
            <>
              {onClose && (
                <button className="btn btn-ghost" type="button" data-testid="meta-close" onClick={onRequestClose ?? onClose}>
                  {t('common.close')}
                </button>
              )}
              <button
                className="btn btn-primary"
                type="button"
                data-testid="meta-apply"
                disabled={applying || loading || !snaps.length}
                onClick={() => void apply()}
              >
                <Icon name="save" size={13} />
                {applying ? t('meta.applying') : t('meta.apply')}
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** 对话框外壳：保留原有入口（列表页签的「编辑元数据」按钮）。 */
export function MetaEditDialog() {
  const { t } = useTranslation();
  const editor = useApp((s) => s.metaEditor);
  const close = useApp((s) => s.closeMetaEditor);
  const isDemo = useApp((s) => s.isDemo);
  const [dirty, setDirty] = useState(false);
  const [closeConfirm, setCloseConfirm] = useState(false);
  useEffect(() => {
    if (!editor.open) {
      setDirty(false);
      setCloseConfirm(false);
    }
  }, [editor.open]);
  if (!editor.open) return null;
  const requestClose = () => {
    if (dirty) setCloseConfirm(true);
    else close();
  };
  return (
    <div className="modal-mask" onClick={requestClose}>
      <div
        className="dialog dialog-meta-edit"
        role="dialog"
        aria-modal="true"
        aria-label={t('meta.editTitle')}
        data-testid="meta-edit-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-head">
          <h4>
            <Icon name="tag" size={16} style={{ color: 'var(--ds-color-accent)' }} />
            {t('meta.editTitle')}
            {isDemo && <span className="readonly-chip"><Icon name="lock" size={11} />{t('title.demoChip')}</span>}
          </h4>
          <p>
            {/* 副标题要说「这次动什么」：`2 × 编辑文件属性` 只是把标题乘了个数（A-26） */}
            {editor.paths.length > 1
              ? t('meta.editBatchSub', { count: editor.paths.length })
              : `${baseName(editor.paths[0] ?? '')} · ${editor.paths[0] ?? ''}`}
          </p>
        </div>
        <div className="dialog-body">
          <MetaEditorBody
            paths={editor.paths}
            onClose={close}
            onRequestClose={requestClose}
            onDirtyChange={setDirty}
            closeConfirm={closeConfirm}
            onCancelClose={() => setCloseConfirm(false)}
          />
        </div>
      </div>
    </div>
  );
}
