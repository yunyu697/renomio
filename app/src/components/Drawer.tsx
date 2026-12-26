import {
  Children, cloneElement, createContext, isValidElement, useContext, useEffect, useId, useState,
  type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode,
} from 'react';
import { formatSize, formatTime } from '../lib/format';
import { useTranslation } from '../i18n';
import { PRODUCT_NAME } from '../lib/branding';
import {
  checkUpdate, downloadUpdate, installSavedUpdate, onUpdateProgress, openHomepage,
} from '../lib/bridge';
import type {
  ConflictPolicy, ExplorerMenuStateDto, LocaleSetting, PaletteId, RepairReportDto, SavedUpdate,
  ThemeSetting, UiStyle, UpdateInfo, UpdateProgress,
} from '../lib/types';
import { isDesktop } from '../lib/bridge';
import { actionLabelKey, countReport, findingTitleKey, isClean, sortFindings, worstSeverity } from '../lib/repair';
import { resolveTheme, useApp, type InfoTab } from '../store';
import { BrandMark } from './BrandMark';
import { CommandsPane } from './CommandsDialog';
import { Icon } from './Icon';
import { radioGroup, radioItem } from './RadioGroup';
import { ShortcutsPane } from './ShortcutDialog';

// 状态词的唯一出处是行尾那枚徽章（history.undone / undoPartial / notUndoable），
// 行内不再挂第二份 state 文案表，避免同一状态在一行里说三遍。
const KIND_KEY: Record<string, string> = {
  rename: 'history.kindRename',
  restore: 'history.kindRestore',
  time: 'history.kindTime',
  attrs: 'history.kindAttrs',
  move: 'history.kindMove',
};

export function Drawer() {
  const { t } = useTranslation();
  const drawer = useApp((s) => s.drawer);
  const closeDrawer = useApp((s) => s.closeDrawer);

  if (!drawer) return null;

  if (drawer === 'settings') {
    /* 设置只由关闭按钮关闭：遮罩不再承接点击（此前点焦点外就关，误关率高）。
       遮罩自身 pointer-events: none，只让 .settings-veil 挡内容区；
       挡板从标题栏下沿起，标题栏（data-tauri-drag-region）保持可命中，
       所以设置打开时主窗口照样能拖、设置跟着走；遮罩仍是整窗定位，设置始终居窗口正中。 */
    return (
      <div
        className="modal-mask drawer-mask settings-mask"
        data-drawer={drawer}
      >
        <div className="settings-veil" data-testid="settings-veil" aria-hidden="true" />
        <SettingsPanel />
      </div>
    );
  }

  if (drawer === 'history') {
    // 记录与方案/快照统一成居中工具窗：同一类入口（记录/方案/快照）只允许一种容器语言。
    // 保留 drawer-mask 类名是为了兼容既有 E2E 选择器，定位由 CSS 覆盖成居中。
    return (
      <div
        className="modal-mask drawer-mask"
        data-drawer={drawer}
        onClick={closeDrawer}
      >
        <div
          className="dialog dialog-history"
          data-drawer="history"
          data-testid="history-dialog"
          role="dialog"
          aria-modal="true"
          aria-label={t('history.title')}
          onClick={(e) => e.stopPropagation()}
        >
          <HistoryPanel />
        </div>
      </div>
    );
  }

  // 其余只剩信息抽屉：命令 / 快捷键 / 关于 三个页签共用一块右侧面板
  return (
    <div
      className="modal-mask drawer-mask"
      data-drawer={drawer}
      onClick={closeDrawer}
    >
      <div
        className="drawer drawer-info"
        data-drawer={drawer}
        role="dialog"
        aria-modal="true"
        aria-label={t('info.title')}
        onClick={(e) => e.stopPropagation()}
      >
        <InfoPanel />
      </div>
    </div>
  );
}

/** 信息抽屉的页签顺序：与旧「更多」菜单的排列一致，默认落在第一页 */
const INFO_TABS: Array<{ id: InfoTab; labelKey: string }> = [
  { id: 'commands', labelKey: 'toolbar.commands' },
  { id: 'shortcuts', labelKey: 'toolbar.shortcuts' },
  { id: 'about', labelKey: 'info.tabAbout' },
];

/**
 * 信息抽屉：命令列表 / 键盘快捷键 / 关于。
 * 三件事都是低频、互不依赖，塞进一个右侧面板比三个弹窗 + 一个下拉菜单更好找；
 * 页签按需渲染，切走即卸载（命令与快捷键因此每次进入都重读磁盘，不会看到陈旧列表）。
 */
function InfoPanel() {
  const { t } = useTranslation();
  const tab = useApp((s) => s.infoTab);
  const setInfoTab = useApp((s) => s.setInfoTab);
  const tabIndex = Math.max(0, INFO_TABS.findIndex((item) => item.id === tab));

  // 页签键盘操作：左右/Home/End 切页，焦点跟着走，符合 tablist 的常规预期
  const onTabKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const next = (delta: number) => {
      const index = (tabIndex + delta + INFO_TABS.length) % INFO_TABS.length;
      setInfoTab(INFO_TABS[index].id);
      const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      buttons[index]?.focus();
    };
    if (e.key === 'ArrowRight') { e.preventDefault(); next(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); next(-1); }
    else if (e.key === 'Home') { e.preventDefault(); next(-tabIndex); }
    else if (e.key === 'End') { e.preventDefault(); next(INFO_TABS.length - 1 - tabIndex); }
  };

  return (
    <>
      <DrawerHead
        title={t('info.title')}
        sub={t('about.sub', { product: PRODUCT_NAME, version: __APP_VERSION__ })}
      />
      <div className="drawer-tabs" role="tablist" aria-label={t('info.title')} onKeyDown={onTabKey}>
        {INFO_TABS.map((item) => {
          const selected = item.id === tab;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`info-tab-${item.id}`}
              className={`drawer-tab${selected ? ' on' : ''}`}
              aria-selected={selected}
              /* 只有一个复用中的 tabpanel：非当前页签写 aria-controls 就是悬空引用 */
              aria-controls={selected ? `info-panel-${item.id}` : undefined}
              tabIndex={selected ? 0 : -1}
              data-testid={`info-tab-${item.id}`}
              onClick={() => setInfoTab(item.id)}
            >
              {t(item.labelKey)}
            </button>
          );
        })}
      </div>
      <div
        className="drawer-panel"
        role="tabpanel"
        id={`info-panel-${tab}`}
        aria-labelledby={`info-tab-${tab}`}
        data-testid="info-panel"
        data-info-tab={tab}
      >
        {tab === 'commands' && <CommandsPane />}
        {tab === 'shortcuts' && <ShortcutsPane />}
        {tab === 'about' && <AboutPane />}
      </div>
    </>
  );
}

function DrawerHead({ title, sub }: { title: string; sub: string }) {  const { t } = useTranslation();
  const closeDrawer = useApp((s) => s.closeDrawer);
  return (
    <div className="drawer-head">
      <div>
        <h3>{title}</h3>
        <p>{sub}</p>
      </div>
      <button className="btn-icon" type="button" title={t('drawer.close')} onClick={closeDrawer}>
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}

function HistoryPanel() {
  const { t } = useTranslation();
  const closeDrawer = useApp((s) => s.closeDrawer);
  const batches = useApp((s) => s.batches);
  const refreshBatches = useApp((s) => s.refreshBatches);
  const undoBatch = useApp((s) => s.undoBatch);
  const undoUntil = useApp((s) => s.undoUntil);
  const undoBusy = useApp((s) => s.undoBusy);
  const applying = useApp((s) => s.applying);
  const env = useApp((s) => s.env);
  const isDemo = useApp((s) => s.isDemo);
  const revealPath = (path: string) => {
    void import('../lib/bridge').then(({ revealPath: reveal }) => reveal(path).catch(() => undefined));
  };
  const undoableCount = batches.filter((b) => b.undoable).length;

  /* 策略要写成人话：原样吐 `skip` 等于把内部枚举漏到界面上（A-23） */
  const policyText = (p: string) =>
    p === 'skip' || p === 'suffix' || p === 'overwrite' ? t(`policy.${p}`) : p;

  // 批次历史改为按需加载：只在打开面板时读磁盘，避免启动首屏等待
  useEffect(() => {
    void refreshBatches();
  }, [refreshBatches]);

  return (
    <>
      <div className="dialog-head dialog-head-row">
        <div>
          <h4>
            <Icon name="history" size={16} style={{ color: 'var(--ds-color-accent)' }} />
            {t('history.title')}
          </h4>
          <p>{t('history.sub', { total: batches.length, undoable: undoableCount })}</p>
        </div>
        <button className="btn-icon" type="button" data-testid="history-close" title={t('drawer.close')} onClick={closeDrawer}>
          <Icon name="x" size={14} />
        </button>
      </div>
      <div className="dialog-body">{batches.length === 0 && <div className="drawer-empty">{t('history.empty')}</div>}
        <div className="undo-list">
          {batches.map((batch, index) => {
            const canUndo = batch.undoable === true;
            // 多级撤销：较新的批次必须都可撤销，才能回退到这一批
            const newerBlocked = batches.slice(0, index).find((b) => !b.undoable);
            return (
              <div
                className={`undo-item ${canUndo ? 'current' : ''}`}
                key={batch.id}
                data-testid="history-item"
                data-batch-id={batch.id}
                data-undoable={canUndo ? '1' : '0'}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="when" title={batch.id}>
                    {formatTime(batch.createdAt)} · {KIND_KEY[batch.kind ?? 'rename'] ? t(KIND_KEY[batch.kind ?? 'rename']) : batch.kind}
                  </div>
                  <div className="what" title={batch.roots.join(' · ')}>
                    {t('history.counts', {
                      root: batch.roots[0] ?? t('history.noRoot'),
                      done: batch.counts.done,
                      total: batch.counts.total,
                      skipped: batch.counts.skipped,
                      failed: batch.counts.failed,
                    })}
                  </div>
                  {/* 状态只由右侧那一枚徽章说一次：这一行只说策略与「现在还能不能撤」，
                      撤销态 / 部分撤销 / 不可撤销不再在这里复述一遍。 */}
                  <div className="when" data-testid="history-state">
                    {canUndo
                      ? t('history.meta', { policy: policyText(batch.policy), undoable: t('history.undo') })
                      : t('history.policyOnly', { policy: policyText(batch.policy) })}
                  </div>
                  {!canUndo && batch.undoReason && (
                    <div className="undo-reason" data-testid="undo-reason">
                      {batch.undoReason}
                    </div>
                  )}
                </div>
                {canUndo ? (
                  <>
                    <button
                      className="btn btn-outline"
                      type="button"
                      data-testid="undo-batch"
                      disabled={undoBusy || applying}
                      onClick={() => void undoBatch(batch.id)}
                    >
                      <Icon name="undo" size={12} />{t('history.undo')}
                    </button>
                    {index > 0 && (
                      <button
                        className="btn btn-ghost"
                        type="button"
                        data-testid="undo-until"
                        title={
                          newerBlocked
                            ? t('history.undoToHintBlocked', { reason: newerBlocked.undoReason ?? t('history.unknownState') })
                            : t('history.undoToHint', { count: index })
                        }
                        disabled={undoBusy || applying || !!newerBlocked}
                        onClick={() => void undoUntil(batch.id)}
                      >
                        <Icon name="undo" size={12} />{t('history.undoTo')}
                      </button>
                    )}
                  </>
                ) : (
                  <span className="chip" data-testid="undo-state" style={{ height: 24 }}>
                    {batch.state === 'undone'
                      ? t('history.undone')
                      : batch.state === 'undo-partial'
                        ? t('history.undoPartial')
                        : t('history.notUndoable')}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="dialog-foot">
        <span className="foot-note">
          {isDemo ? t('history.demoOnly') : t('history.dataDir', { dir: env.dataDir })}
        </span>
        {!isDemo && (
          <button className="btn btn-ghost" type="button" onClick={() => revealPath(env.dataDir)}>
            <Icon name="folder" size={13} />{t('history.openDataDir')}
          </button>
        )}
        <button
          className="btn btn-ghost push-right"
          type="button"
          data-testid="history-refresh"
          onClick={() => void refreshBatches()}
        >
          <Icon name="refresh" size={13} />{t('history.refresh')}
        </button>
      </div>
    </>
  );
}

const LANG_OPTIONS: Array<{ value: LocaleSetting; label: string }> = [
  { value: 'system', label: 'settings.languageSystem' },
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'en-US', label: 'English' },
  { value: 'ja-JP', label: '日本語' },
  { value: 'es-ES', label: 'Español' },
];

const UPDATE_MIRROR_KEY = 'renomio.update-mirror';
const UPDATE_MIRRORS = [
  { value: 'auto', key: 'update.mirrorAuto' },
  { value: 'official', key: 'update.mirrorOfficial' },
  { value: 'ghproxy', key: 'update.mirrorGhproxy' },
  { value: 'gh-proxy', key: 'update.mirrorGhProxy' },
  { value: 'ghfast', key: 'update.mirrorGhfast' },
];
const UPDATE_SOURCE_KEY: Record<string, string> = {
  ghproxy: 'update.mirrorGhproxy',
  'gh-proxy': 'update.mirrorGhProxy',
  ghfast: 'update.mirrorGhfast',
  GitHub: 'update.mirrorOfficial',
  local: 'update.local',
};

function UpdateSection() {
  const { t } = useTranslation();
  const isDemo = useApp((s) => s.isDemo);
  const [mirror, setMirror] = useState(() => localStorage.getItem(UPDATE_MIRROR_KEY) ?? 'auto');
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [busy, setBusy] = useState<'check' | 'install' | 'save' | 'saved-install' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedUpdate | null>(null);
  const [confirmInstall, setConfirmInstall] = useState(false);
  const [lastAction, setLastAction] = useState<'check' | 'install' | 'save' | null>(null);

  useEffect(() => {
    let off: (() => void) | undefined;
    void onUpdateProgress((next) => setProgress(next)).then((unlisten) => {
      off = unlisten;
    });
    return () => off?.();
  }, []);

  const describe = (err: unknown) => (err instanceof Error ? err.message : String(err));

  const chooseMirror = (value: string) => {
    setMirror(value);
    localStorage.setItem(UPDATE_MIRROR_KEY, value);
  };

  const runCheck = async () => {
    if (isDemo) {
      setError(t('update.demo'));
      return;
    }
    setBusy('check');
    setError(null);
    setProgress(null);
    setConfirmInstall(false);
    setLastAction('check');
    try {
      // 注意：已下载且校验通过的包不因「已是最新」而被清掉，安装按钮继续保留
      setInfo(await checkUpdate(mirror));
    } catch (err) {
      setInfo(null);
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const runDownload = async (mode: 'install' | 'save') => {
    if (isDemo) return;
    setBusy(mode);
    setError(null);
    setProgress(null);
    setConfirmInstall(false);
    setLastAction(mode);
    try {
      const result = await downloadUpdate(mode, mirror);
      setSaved(result);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const runSavedInstall = async () => {
    if (!saved) return;
    setBusy('saved-install');
    setError(null);
    try {
      await installSavedUpdate(saved.path, mirror);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const retry = () => {
    if (busy) return;
    if (lastAction === 'install' || lastAction === 'save') void runDownload(lastAction);
    else void runCheck();
  };

  const sourceText = (source: string) => {
    const key = UPDATE_SOURCE_KEY[source];
    return key ? t(key) : source;
  };
  const locked = busy !== null;
  const progressVisible = progress !== null && (progress.phase === 'download' || progress.phase === 'verify' || progress.phase === 'verified' || progress.phase === 'ready' || progress.phase === 'installing' || progress.phase === 'manual');
  /** 「检查更新」按钮显隐状态机：未检查 / 检查中 / 有新版本 / 已最新 / 失败 */
  const phase: 'idle' | 'checking' | 'available' | 'latest' | 'error' = busy === 'check'
    ? 'checking'
    : error
      ? 'error'
      : info
        ? (info.available ? 'available' : 'latest')
        : 'idle';

  return (
    <section className="settings-section" data-testid="update-settings" data-phase={phase}>
      <h4>{t('update.title')}</h4>
      <Row label={t('update.current')} hint={t('update.sub')}>
        <span className="mono" data-testid="update-current">{__APP_VERSION__}</span>
      </Row>
      <Row label={t('update.mirror')} hint={t('update.mirrorHint')}>
        <select
          className="select"
          style={{ width: 200 }}
          data-testid="update-mirror"
          value={mirror}
          disabled={locked}
          onChange={(e) => chooseMirror(e.target.value)}
        >
          {UPDATE_MIRRORS.map((option) => (
            <option key={option.value} value={option.value}>{t(option.key)}</option>
          ))}
        </select>
      </Row>

      {phase !== 'error' && (
        <div className="update-actions">
          <button
            className="btn btn-primary"
            type="button"
            data-testid="update-check"
            disabled={locked || isDemo}
            onClick={() => void runCheck()}
          >
            <Icon name="refresh" size={13} />
            {busy === 'check' ? t('update.checking') : t('update.check')}
          </button>
          {/* 「更新」「仅下载」只在发现新版本时出现 */}
          {info?.available && (
            <>
              <button
                className="btn btn-outline"
                type="button"
                data-testid="update-action"
                disabled={locked || isDemo}
                onClick={() => setConfirmInstall(true)}
              >
                {t('update.installNow')}
              </button>
              <button
                className="btn btn-outline"
                type="button"
                data-testid="update-save"
                disabled={locked || isDemo}
                onClick={() => void runDownload('save')}
              >
                {t('update.saveOnly')}
              </button>
            </>
          )}
          <button className="btn btn-outline" type="button" data-testid="update-home" onClick={() => void openHomepage()}>
            {t('update.homepage')}
          </button>
        </div>
      )}

      {isDemo && <div className="drawer-note">{t('update.demo')}</div>}

      {info && (
        <div className="drawer-note" data-testid="update-status">
          {info.available
            ? <>
                {t('update.available', { version: info.version, current: info.currentVersion })}
                {typeof info.assetSize === 'number' && info.assetSize > 0 && <span data-testid="update-size"> · {formatSize(info.assetSize)}</span>}
                {' · '}{t('update.sourceLabel', { source: sourceText(info.source) })}
              </>
            : <span data-testid="update-latest">{t('update.latestNow', { version: info.currentVersion })}</span>}
        </div>
      )}

      {info?.available && (
        <div className="update-notes" data-testid="update-notes">
          {info.notes || t('update.notesEmpty')}
        </div>
      )}

      {confirmInstall && info && (
        <div className="update-confirm" data-testid="update-confirm">
          <span>{t('update.installConfirm', { version: info.version })}</span>
          <button className="btn btn-primary" type="button" data-testid="update-confirm-yes" onClick={() => void runDownload('install')}>
            {t('update.confirmYes')}
          </button>
          <button className="btn btn-outline" type="button" data-testid="update-confirm-no" onClick={() => setConfirmInstall(false)}>
            {t('update.confirmNo')}
          </button>
        </div>
      )}

      {progressVisible && progress && (
        <div className="update-progress" data-testid="update-progress" data-phase={progress.phase}>
          <div className="update-progress-head">
            <span>{t(`update.phase.${progress.phase}`)}</span>
            {progress.phase !== 'manual' && <span className="mono">{Math.round(progress.percent)}%</span>}
          </div>
          {progress.phase !== 'manual' && (
            <div className="update-bar">
              <span style={{ '--bar': Math.min(100, Math.max(2, progress.percent)) / 100 } as CSSProperties} />
            </div>
          )}
          <div className="update-progress-meta">
            {progress.phase === 'manual'
              ? t('update.manualHint')
              : <>
                  {sourceText(progress.source)}
                  {progress.total > 0 ? ` · ${formatSize(progress.received)} / ${formatSize(progress.total)}` : ''}
                  {progress.attempt > 0 ? ` · ${t('update.attempt', { attempt: progress.attempt })}` : ''}
                </>}
          </div>
        </div>
      )}

      {saved && (
        <div className="update-saved" data-testid="update-saved">
          <span>{t('update.saved', { path: saved.path })}</span>
          <button
            className="btn btn-primary"
            type="button"
            data-testid="update-install"
            disabled={locked || isDemo}
            onClick={() => void runSavedInstall()}
          >
            <Icon name="check" size={13} />{t('update.installSaved')}
          </button>
        </div>
      )}

      {error && (
        <div className="update-error" data-testid="update-error">
          <span className="update-error-text" role="alert">{error.includes('DEMO') ? t('update.demo') : t('update.failed', { message: error })}</span>
          {lastAction && (
            <button className="btn btn-outline" type="button" data-testid="update-retry" disabled={locked || isDemo} onClick={retry}>
              {t('update.retry')}
            </button>
          )}
        </div>
      )}

      <div className="drawer-note">{t('update.integrity')}</div>
    </section>
  );
}

const UI_STYLES: Array<{ id: UiStyle; labelKey: string }> = [
  { id: 'hig', labelKey: 'uiStyle.hig' },
  { id: 'fluent', labelKey: 'uiStyle.fluent' },
  { id: 'material', labelKey: 'uiStyle.material' },
];

const PALETTES: PaletteId[] = ['graphite', 'paper', 'ocean', 'moss', 'violet', 'amber'];

type Swatch = { bg: string; panel: string; accent: string; accent2: string };
const PALETTE_SWATCH: Record<PaletteId, Record<'light' | 'dark', Swatch>> = {
  graphite: {
    light: { bg: '#eef1f6', panel: '#ffffff', accent: '#2f52e0', accent2: '#0f8ba0' },
    dark: { bg: '#0b0f16', panel: '#151a23', accent: '#829bff', accent2: '#4fc0d6' },
  },
  paper: {
    light: { bg: '#f3efe6', panel: '#fffdf8', accent: '#a13b2c', accent2: '#a85f2f' },
    dark: { bg: '#171310', panel: '#211c17', accent: '#e78a6a', accent2: '#d9a05b' },
  },
  ocean: {
    light: { bg: '#e8eff4', panel: '#fdfeff', accent: '#0a6c8c', accent2: '#0d7f99' },
    dark: { bg: '#071318', panel: '#0e1e25', accent: '#48c9dd', accent2: '#2fa7c7' },
  },
  moss: {
    light: { bg: '#eff2ea', panel: '#fbfdf7', accent: '#3f7537', accent2: '#6b9a3f' },
    dark: { bg: '#0e140f', panel: '#162017', accent: '#8fd47f', accent2: '#b7d468' },
  },
  violet: {
    light: { bg: '#f1eff7', panel: '#fffefe', accent: '#6d3bbf', accent2: '#a155c7' },
    dark: { bg: '#100b18', panel: '#181122', accent: '#c79bff', accent2: '#e0a6e8' },
  },
  amber: {
    light: { bg: '#f6f0e4', panel: '#fffdf7', accent: '#955600', accent2: '#c07d12' },
    dark: { bg: '#17110a', panel: '#211a10', accent: '#f0b35a', accent2: '#e2c06a' },
  },
};

const SETTINGS_TABS = [
  { id: 'appearance', labelKey: 'settings.navAppearance', icon: 'grid' },
  { id: 'names', labelKey: 'settings.navNames', icon: 'shield' },
  { id: 'vars', labelKey: 'settings.navVars', icon: 'tag' },
  { id: 'data', labelKey: 'settings.navData', icon: 'save' },
  { id: 'system', labelKey: 'settings.navSystem', icon: 'bolt' },
  { id: 'updates', labelKey: 'settings.navUpdates', icon: 'refresh' },
] as const;

type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];

function SettingsPanel() {
  const { t } = useTranslation();
  const closeDrawer = useApp((s) => s.closeDrawer);
  const [tab, setTab] = useState<SettingsTab>('appearance');
  useEffect(() => {
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('[data-testid="settings-dialog"]')?.focus();
    });
  }, []);
  /* 设置打开时只挡内容区，标题栏（拖动区）必须留着：挡板上沿 = .titlebar 实测高度。
     三皮肤标题栏高度不同（40 / 38 / …），切换皮肤时高度会变，所以用 ResizeObserver 跟测。 */
  useEffect(() => {
    const mask = document.querySelector<HTMLElement>('.settings-mask');
    const titlebar = document.querySelector<HTMLElement>('.titlebar');
    if (!mask) return;
    const apply = () => {
      const h = titlebar ? Math.round(titlebar.getBoundingClientRect().height) : 0;
      mask.style.setProperty('--settings-veil-top', `${h}px`);
    };
    apply();
    if (!titlebar) return;
    const observer = new ResizeObserver(apply);
    observer.observe(titlebar);
    return () => observer.disconnect();
  }, []);
  const settings = useApp((s) => s.settings);
  const previewTheme = resolveTheme(settings.theme);
  const uiStyle = settings.uiStyle ?? 'hig';
  const updateSettings = useApp((s) => s.updateSettings);
  const setTheme = useApp((s) => s.setTheme);
  const setPalette = useApp((s) => s.setPalette);
  const env = useApp((s) => s.env);
  const isDemo = useApp((s) => s.isDemo);
  const privilege = useApp((s) => s.privilege);
  const relaunchElevated = useApp((s) => s.relaunchElevated);
  const migration = useApp((s) => s.migration);
  const importLegacy = useApp((s) => s.importLegacy);
  const language = settings.language ?? 'system';
  const unreviewed = language === 'zh-TW' || language === 'ja-JP' || language === 'es-ES';
  const historyLimit = useApp((s) => s.ruleHistory.limit);
  const historyFields = useApp((s) => Object.keys(s.ruleHistory.fields).length);
  const setHistoryLimit = useApp((s) => s.setHistoryLimit);
  const clearRuleHistory = useApp((s) => s.clearRuleHistory);
  const [limitDraft, setLimitDraft] = useState(String(historyLimit));
  const [confirmClear, setConfirmClear] = useState(false);
  const [fileBusy, setFileBusy] = useState<'export' | 'import' | null>(null);
  /** 设置文件编解码在 Rust 侧，浏览器演示模式没有这条链路，按钮必须禁用而不是假装成功 */
  const canUseSettingsFile = isDesktop;
  const [repairBusy, setRepairBusy] = useState<'check' | 'fix' | null>(null);
  const [repairConfirm, setRepairConfirm] = useState(false);
  const [repairReport, setRepairReport] = useState<RepairReportDto | null>(null);
  const [menuState, setMenuState] = useState<ExplorerMenuStateDto | null>(null);
  const [menuBusy, setMenuBusy] = useState(false);
  const [shortcutBusy, setShortcutBusy] = useState(false);
  const showToast = useApp((s) => s.showToast);
  useEffect(() => setLimitDraft(String(historyLimit)), [historyLimit]);
  const commitLimit = () => {
    const parsed = Number(limitDraft);
    setHistoryLimit(Number.isFinite(parsed) ? parsed : historyLimit);
  };

  const doExportSettings = async () => {
    setFileBusy('export');
    const { exportSettingsFile } = await import('../lib/settingsFile');
    const res = await exportSettingsFile(settings);
    setFileBusy(null);
    if (res.canceled) return;
    if (!res.ok) {
      showToast('warn', t('toast.settingsExportFail', { error: res.error ?? '' }));
      return;
    }
    showToast('info', t('toast.settingsExportOk', { path: res.path ?? '' }));
  };

  const doImportSettings = async () => {
    setFileBusy('import');
    const { importSettingsFile } = await import('../lib/settingsFile');
    const res = await importSettingsFile();
    setFileBusy(null);
    if (res.canceled) return;
    if (res.error) {
      showToast('warn', t('toast.settingsImportFail', { error: res.error }));
      return;
    }
    const applied = res.appliedKeys ?? [];
    if (!res.patch || applied.length === 0) {
      showToast('warn', t('toast.settingsImportEmpty'));
      return;
    }
    updateSettings(res.patch);
    const ignored = res.ignoredKeys ?? [];
    if (ignored.length > 0) {
      showToast('warn', t('toast.settingsImportPartial', { applied: applied.length, ignored: ignored.join(', ') }));
    } else {
      showToast('info', t('toast.settingsImportOk', { applied: applied.length }));
    }
  };

  /** 打开设置页时读一次菜单状态（只读注册表，不改任何东西）。 */
  useEffect(() => {
    if (!isDesktop) return;
    void (async () => {
      try {
        const { getExplorerMenu } = await import('../lib/bridge');
        setMenuState(await getExplorerMenu());
      } catch {
        setMenuState(null);
      }
    })();
  }, []);

  const refreshMenu = async () => {
    setMenuBusy(true);
    try {
      const { getExplorerMenu } = await import('../lib/bridge');
      setMenuState(await getExplorerMenu());
    } catch (err) {
      showToast('warn', t('toast.menuFail', { error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setMenuBusy(false);
    }
  };

  const toggleMenu = async (install: boolean) => {
    setMenuBusy(true);
    try {
      const { installExplorerMenu, uninstallExplorerMenu } = await import('../lib/bridge');
      const next = install ? await installExplorerMenu() : await uninstallExplorerMenu();
      setMenuState(next);
      showToast('info', install ? t('toast.menuInstallOk') : t('toast.menuRemoveOk'));
    } catch (err) {
      showToast('warn', t('toast.menuFail', { error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setMenuBusy(false);
    }
  };

  const makeShortcut = async () => {
    setShortcutBusy(true);
    try {
      const { createDesktopShortcut } = await import('../lib/bridge');
      const path = await createDesktopShortcut();
      showToast('info', t('toast.shortcutOk', { path }));
    } catch (err) {
      showToast('warn', t('toast.shortcutFail', { error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setShortcutBusy(false);
    }
  };

  const runRepair = async (mode: 'check' | 'fix') => {
    setRepairBusy(mode);
    try {
      const { dataDirCheck, dataDirRepair } = await import('../lib/bridge');
      const report = mode === 'check' ? await dataDirCheck() : await dataDirRepair();
      setRepairReport(report);
      if (mode === 'fix') {
        const counts = countReport(report);
        showToast(
          counts.errors === 0 ? 'info' : 'warn',
          t('toast.repairDone', { fixed: counts.fixed, remaining: counts.errors }),
        );
      }
    } catch (err) {
      showToast('warn', t('toast.repairFail', { error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setRepairBusy(null);
    }
  };

  const selectTab = (id: SettingsTab, focus = false) => {
    setTab(id);
    if (focus && typeof document !== 'undefined') {
      requestAnimationFrame(() => {
        document.querySelector<HTMLButtonElement>(`[data-settings-tab="${id}"]`)?.focus();
      });
    }
  };

  const onNavKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const keys = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = SETTINGS_TABS.findIndex((item) => item.id === tab);
    let next = index;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = SETTINGS_TABS.length - 1;
    else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % SETTINGS_TABS.length;
    else next = (index - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    selectTab(SETTINGS_TABS[next].id, true);
  };

  return (
    <div
      className="drawer settings-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-dialog-title"
      data-testid="settings-dialog"
      data-ui-style={uiStyle}
      tabIndex={-1}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="settings-dialog-head">
        <div className="settings-dialog-heading">
          <h3 id="settings-dialog-title">{t('settings.title')}</h3>
          <p>{t('settings.sub')}</p>
        </div>
        <button
          className="btn-icon settings-dialog-close"
          type="button"
          title={t('drawer.close')}
          data-testid="settings-close"
          onClick={closeDrawer}
        >
          <Icon name="x" size={15} />
        </button>
      </div>

      <div className="settings-dialog-body">
        <nav className="settings-nav" aria-label={t('settings.navLabel')} data-testid="settings-nav">
          <div className="settings-nav-eyebrow">{t('settings.navLabel')}</div>
          <div className="settings-nav-list" role="tablist" aria-orientation="vertical">
            {SETTINGS_TABS.map((item) => {
              const selected = item.id === tab;
              return (
                <button
                  key={item.id}
                  className={`settings-nav-item${selected ? ' on' : ''}`}
                  id={`settings-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`settings-pane-${item.id}`}
                  tabIndex={selected ? 0 : -1}
                  data-settings-tab={item.id}
                  data-testid={`settings-nav-${item.id}`}
                  onClick={() => selectTab(item.id)}
                  onKeyDown={onNavKeyDown}
                >
                  <Icon name={item.icon} size={15} />
                  <span>{item.id === 'system' && env.os !== 'windows' ? t('settings.runtime') : t(item.labelKey)}</span>
                </button>
              );
            })}
          </div>
          <div className="settings-nav-size">{t('settings.fixedSize')}</div>
        </nav>

        <div className="settings-main" data-testid="settings-main">
          <div
            className="settings-pane"
            id="settings-pane-appearance"
            role="tabpanel"
            aria-labelledby="settings-tab-appearance"
            hidden={tab !== 'appearance'}
            data-pane="appearance"
          >
        <section className="settings-section">
          <h4>{t('settings.interface')}</h4>
          <Row label={t('settings.uiStyle')} hint={t('settings.uiStyleHint')}>
            <span className="seg-ctrl" {...radioGroup<UiStyle>(t('settings.uiStyle'), (next) => updateSettings({ uiStyle: next }))}>
              {UI_STYLES.map((style) => (
                <span
                  key={style.id}
                  className={uiStyle === style.id ? 'on' : ''}
                  data-testid={`ui-${style.id}`}
                  {...radioItem<UiStyle>(style.id, uiStyle === style.id, (next) => updateSettings({ uiStyle: next }))}
                >
                  {t(style.labelKey)}
                </span>
              ))}
            </span>
          </Row>
          <Row label={t('settings.theme')}>
            <span className="seg-ctrl" {...radioGroup<ThemeSetting>(t('settings.theme'), setTheme)}>
              <span className={settings.theme === 'light' ? 'on' : ''} data-testid="theme-light" {...radioItem('light', settings.theme === 'light', setTheme)}>{t('settings.light')}</span>
              <span className={settings.theme === 'dark' ? 'on' : ''} data-testid="theme-dark" {...radioItem('dark', settings.theme === 'dark', setTheme)}>{t('settings.dark')}</span>
              <span className={settings.theme === 'system' ? 'on' : ''} data-testid="theme-system" {...radioItem('system', settings.theme === 'system', setTheme)}>{t('settings.system')}</span>
            </span>
          </Row>
          <Row stacked label={t('settings.palette')} hint={t('settings.paletteHint')}>
            <div className="palette-grid" {...radioGroup(t('settings.palette'), setPalette)}>
              {PALETTES.map((palette) => {
                const sw = PALETTE_SWATCH[palette][previewTheme];
                return (
                  <button
                    key={palette}
                    type="button"
                    className={`palette-card${settings.palette === palette ? ' on' : ''}`}
                    data-testid={`palette-${palette}`}
                    data-palette-id={palette}
                    {...radioItem(palette, settings.palette === palette, setPalette)}
                    aria-label={`${t(`palette.${palette}`)} · ${previewTheme}`}
                  >
                    <span className="palette-preview" aria-hidden="true">
                      <span className="palette-swatch" style={{ background: sw.accent }} />
                      <span className="palette-swatch" style={{ background: sw.accent2 }} />
                      <span className="palette-swatch" style={{ background: sw.bg }} />
                      <span className="palette-swatch" style={{ background: sw.panel }} />
                    </span>
                    <span className="palette-label">{t(`palette.${palette}`)}</span>
                  </button>
                );
              })}
            </div>
          </Row>
          <Row label={t('settings.language')} hint={t('settings.languageHint')}>
            <select
              className="select"
              style={{ width: 170 }}
              data-testid="select-language"
              value={language}
              onChange={(e) => updateSettings({ language: e.target.value as LocaleSetting })}
            >
              {LANG_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label.startsWith('settings.') ? t(option.label) : option.label}
                </option>
              ))}
            </select>
          </Row>
          {unreviewed && <div className="drawer-note" data-testid="lang-unreviewed">{t('settings.unreviewed')}</div>}
        </section>

          </div>

          <div
            className="settings-pane"
            id="settings-pane-names"
            role="tabpanel"
            aria-labelledby="settings-tab-names"
            hidden={tab !== 'names'}
            data-pane="names"
          >
        <section className="settings-section">
          <h4>{t('settings.nameSafety')}</h4>
          <Row label={t('settings.strictNames')} hint={t('settings.strictNamesHint')}>
            <Switch on={settings.strictWindowsNames} onChange={(v) => updateSettings({ strictWindowsNames: v })} />
          </Row>
          <Row label={t('settings.readonlySkip')} hint={t('settings.readonlySkipHint')}>
            <Switch on={settings.readonlySkip} onChange={(v) => updateSettings({ readonlySkip: v })} />
          </Row>
          <Row label={t('settings.replaceInvalid')} hint={t('settings.replaceInvalidHint')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                className="input small mono"
                style={{ width: 54 }}
                maxLength={1}
                data-testid="input-invalid-replacement"
                value={settings.invalidReplacement}
                onChange={(e) => updateSettings({ invalidReplacement: e.target.value.slice(0, 1) || '_' })}
              />
              <Switch
                testId="switch-replace-invalid"
                on={settings.replaceInvalid}
                onChange={(v) => updateSettings({ replaceInvalid: v })}
              />
            </div>
          </Row>
          <Row label={t('settings.nameMaxLength')} hint={t('settings.nameMaxLengthHint')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                className="input small mono"
                style={{ width: 64 }}
                type="number"
                min={0}
                max={255}
                data-testid="input-name-max-length"
                value={settings.nameMaxLength ?? 255}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  updateSettings({
                    nameMaxLength: Number.isFinite(v) ? Math.max(0, Math.min(255, Math.trunc(v))) : 255,
                  });
                }}
              />
              <select
                className="select"
                style={{ width: 128 }}
                data-testid="select-long-name-action"
                value={settings.longNameAction ?? 'block'}
                onChange={(e) => updateSettings({ longNameAction: e.target.value as 'block' | 'truncate' })}
              >
                <option value="block">{t('settings.longBlock')}</option>
                <option value="truncate">{t('settings.longTruncate')}</option>
              </select>
            </div>
          </Row>
          <Row label={t('settings.emptyName')} hint={t('settings.emptyNameHint')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <select
                className="select"
                style={{ width: 128 }}
                data-testid="select-empty-name-action"
                value={settings.emptyNameAction ?? 'block'}
                onChange={(e) => updateSettings({ emptyNameAction: e.target.value as 'block' | 'fallback' })}
              >
                <option value="block">{t('settings.emptyBlock')}</option>
                <option value="fallback">{t('settings.emptyFallback')}</option>
              </select>
              <input
                className="input small"
                style={{ width: 96 }}
                maxLength={32}
                data-testid="input-empty-fallback"
                disabled={(settings.emptyNameAction ?? 'block') !== 'fallback'}
                value={settings.emptyNameFallback ?? ''}
                placeholder={t('settings.emptyFallbackPlaceholder')}
                onChange={(e) => updateSettings({ emptyNameFallback: e.target.value })}
              />
            </div>
          </Row>
          <Row label={t('settings.skipSystemHidden')} hint={t('settings.skipSystemHiddenHint')}>
            <Switch
              testId="switch-skip-system-hidden"
              on={settings.skipSystemHidden ?? false}
              onChange={(v) => updateSettings({ skipSystemHidden: v })}
            />
          </Row>
          <Row label={t('settings.defaultPolicy')} hint={t('settings.defaultPolicyHint')}>
            <select
              className="select"
              style={{ width: 170 }}
              value={settings.conflictPolicy}
              onChange={(e) => updateSettings({ conflictPolicy: e.target.value as ConflictPolicy })}
            >
              <option value="skip">{t('settings.policySkip')}</option>
              <option value="suffix">{t('settings.policySuffix')}</option>
              <option value="overwrite">{t('settings.policyOverwrite')}</option>
            </select>
          </Row>
        </section>

          </div>

          <div
            className="settings-pane"
            id="settings-pane-vars"
            role="tabpanel"
            aria-labelledby="settings-tab-vars"
            hidden={tab !== 'vars'}
            data-pane="vars"
          >
        <section className="settings-section" data-testid="user-vars-settings">
          <h4>{t('settings.userVars')}</h4>
          <div className="drawer-note">{t('settings.userVarsHint')}</div>
          <div className="user-vars-grid">
            <label className="user-var-cell">
              <span>USER0</span>
              <input
                className="input small"
                data-testid="input-user-var-0"
                value={settings.userVar0 ?? ''}
                maxLength={64}
                placeholder={t('settings.userVarEmpty')}
                onChange={(e) => updateSettings({ userVar0: e.target.value })}
              />
            </label>
            {(settings.userVars ?? []).concat(Array(9).fill('')).slice(0, 9).map((text, index) => (
              <label key={index} className="user-var-cell">
                <span>{`USER${index + 1}`}</span>
                <input
                  className="input small"
                  data-testid={`input-user-var-${index + 1}`}
                  value={text}
                  maxLength={64}
                  placeholder={t('settings.userVarEmpty')}
                  onChange={(e) => {
                    const next = (settings.userVars ?? []).concat(Array(9).fill('')).slice(0, 9);
                    next[index] = e.target.value;
                    updateSettings({ userVars: next });
                  }}
                />
              </label>
            ))}
          </div>
        </section>

          </div>

          <div
            className="settings-pane"
            id="settings-pane-data"
            role="tabpanel"
            aria-labelledby="settings-tab-data"
            hidden={tab !== 'data'}
            data-pane="data"
          >
        <section className="settings-section" data-testid="history-settings">
          <h4>{t('settings.historyGroup')}</h4>
          <Row label={t('settings.historyLimit')} hint={t('settings.historyLimitHint')}>
            <input
              className="input small mono"
              type="number"
              min={10}
              max={200}
              step={10}
              style={{ width: 76 }}
              data-testid="input-history-limit"
              value={limitDraft}
              onChange={(e) => setLimitDraft(e.target.value)}
              onBlur={commitLimit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitLimit();
              }}
            />
          </Row>
          <Row label={t('settings.historyClear')} hint={t('settings.historyClearHint', { count: historyFields })}>
            {confirmClear ? (
              <span style={{ display: 'flex', gap: 6 }}>
                <button
                  className="btn btn-danger-soft"
                  type="button"
                  data-testid="history-clear-confirm"
                  onClick={() => {
                    clearRuleHistory();
                    setConfirmClear(false);
                  }}
                >
                  {t('settings.historyClearConfirm')}
                </button>
                <button className="btn btn-outline" type="button" onClick={() => setConfirmClear(false)}>
                  {t('settings.historyCancel')}
                </button>
              </span>
            ) : (
              <button
                className="btn btn-outline"
                type="button"
                data-testid="history-clear"
                disabled={historyFields === 0}
                onClick={() => setConfirmClear(true)}
              >
                {t('settings.historyClearAction')}
              </button>
            )}
          </Row>
          <div className="drawer-note">
            {t('settings.historyPath')}
          </div>
        </section>

        <section className="settings-section" data-testid="settings-file">
          <h4>{t('settings.fileGroup')}</h4>
          <Row label={t('settings.fileExport')} hint={t('settings.fileExportHint')}>
            <button
              className="btn btn-outline"
              type="button"
              data-testid="settings-export"
              disabled={!canUseSettingsFile || fileBusy !== null}
              onClick={() => void doExportSettings()}
            >
              <Icon name="save" size={13} />{t('settings.fileExportAction')}
            </button>
          </Row>
          <Row label={t('settings.fileImport')} hint={t('settings.fileImportHint')}>
            <button
              className="btn btn-outline"
              type="button"
              data-testid="settings-import"
              disabled={!canUseSettingsFile || fileBusy !== null}
              onClick={() => void doImportSettings()}
            >
              <Icon name="folder" size={13} />{t('settings.fileImportAction')}
            </button>
          </Row>
          <div className="drawer-note">
            {canUseSettingsFile ? t('settings.fileNote') : t('settings.fileDemo')}
          </div>
        </section>

        <section className="settings-section" data-testid="integration-section">
          <h4>{t('settings.integrationGroup')}</h4>
          <Row label={t('settings.explorerMenu')} hint={t('settings.explorerMenuHint')}>
            <span
              className="drawer-note"
              data-testid="explorer-menu-status"
              data-supported={menuState ? (menuState.supported ? 'true' : 'false') : 'unknown'}
              data-installed={menuState ? (menuState.installed ? 'true' : 'false') : 'unknown'}
              data-partial={menuState ? (menuState.partial ? 'true' : 'false') : 'unknown'}
            >
              {!isDesktop
                ? '—'
                : !menuState
                  ? t('settings.explorerUnknown')
                  : !menuState.supported
                    ? t('settings.explorerUnsupported')
                    : menuState.installed
                      ? t('settings.explorerInstalled')
                      : menuState.partial
                        ? t('settings.explorerPartial')
                        : t('settings.explorerNotInstalled')}
            </span>
            <button
              className="btn btn-outline"
              type="button"
              data-testid="explorer-menu-toggle"
              disabled={!isDesktop || menuBusy || !menuState?.supported}
              onClick={() => void toggleMenu(!menuState?.installed)}
            >
              <Icon name="check" size={13} />
              {menuState?.installed ? t('settings.explorerRemove') : t('settings.explorerInstall')}
            </button>
            <button
              className="btn btn-ghost"
              type="button"
              data-testid="explorer-menu-refresh"
              disabled={!isDesktop || menuBusy}
              onClick={() => void refreshMenu()}
            >
              {t('settings.explorerRefresh')}
            </button>
          </Row>
          <Row label={t('settings.desktopShortcut')} hint={t('settings.desktopShortcutHint')}>
            <button
              className="btn btn-outline"
              type="button"
              data-testid="desktop-shortcut"
              disabled={!isDesktop || shortcutBusy}
              onClick={() => void makeShortcut()}
            >
              <Icon name="save" size={13} />{t('settings.desktopShortcutAction')}
            </button>
          </Row>
          <div className="drawer-note" data-testid="integration-note">
            {isDesktop ? t('settings.integrationNote') : t('settings.integrationDemo')}
          </div>
        </section>

        <section className="settings-section" data-testid="repair-section">
          <h4>{t('settings.repairGroup')}</h4>
          <Row label={t('settings.repairCheck')} hint={t('settings.repairCheckHint')}>
            <button
              className="btn btn-outline"
              type="button"
              data-testid="repair-check"
              disabled={!isDesktop || repairBusy !== null}
              onClick={() => void runRepair('check')}
            >
              <Icon name="search" size={13} />{t('settings.repairCheckAction')}
            </button>
          </Row>
          <Row label={t('settings.repairFix')} hint={t('settings.repairFixHint')}>
            <button
              className="btn btn-outline"
              type="button"
              data-testid="repair-fix"
              disabled={!isDesktop || repairBusy !== null}
              onClick={() => setRepairConfirm(true)}
            >
              <Icon name="check" size={13} />{t('settings.repairFixAction')}
            </button>
          </Row>
          {repairConfirm && (
            <div className="inline-confirm" data-testid="repair-fix-confirm" role="alertdialog" aria-modal="false" aria-label={t('settings.repairFixConfirm')}>
              <span>{t('settings.repairFixConfirm')}</span>
              <button className="mini" type="button" data-testid="repair-fix-cancel" onClick={() => setRepairConfirm(false)}>
                {t('common.cancel')}
              </button>
              <button
                className="mini danger"
                type="button"
                data-testid="repair-fix-apply"
                onClick={() => {
                  setRepairConfirm(false);
                  void runRepair('fix');
                }}
              >
                {t('settings.repairFixAction')}
              </button>
            </div>
          )}
          {repairReport && (
            <div
              className="repair-report"
              data-testid="repair-report"
              data-ok={repairReport.ok ? 'true' : 'false'}
              data-severity={worstSeverity(repairReport)}
            >
              <div className="repair-summary" data-testid="repair-summary">
                {isClean(repairReport)
                  ? t('settings.repairClean', { scanned: repairReport.scanned })
                  : t('settings.repairSummary', {
                      scanned: repairReport.scanned,
                      errors: countReport(repairReport).errors,
                      warnings: countReport(repairReport).warnings,
                      info: countReport(repairReport).info,
                    })}
              </div>
              {sortFindings(repairReport.findings).map((f) => (
                <div
                  className="repair-item"
                  data-testid="repair-finding"
                  data-code={f.code}
                  data-severity={f.severity}
                  key={`${f.code}:${f.path}`}
                >
                  <b>{t(findingTitleKey(f.code))}</b>
                  <span className="mono">{f.path}</span>
                  <span className="repair-detail">{f.detail}</span>
                </div>
              ))}
              {repairReport.fixed.length > 0 && (
                <div className="repair-fixed" data-testid="repair-fixed" data-count={repairReport.fixed.length}>
                  <div className="repair-subtitle">{t('settings.repairFixedSummary', { fixed: repairReport.fixed.length })}</div>
                  {repairReport.fixed.map((it) => (
                    <div className="repair-item" data-code={it.code} data-action={it.action} key={`${it.code}:${it.path}`}>
                      <b>{t(findingTitleKey(it.code))}</b>
                      <span className="mono">{it.path}</span>
                      <span className="repair-detail">{t(actionLabelKey(it.action))}</span>
                    </div>
                  ))}
                </div>
              )}
              {repairReport.skipped.length > 0 && (
                <div className="repair-skipped" data-testid="repair-skipped" data-count={repairReport.skipped.length}>
                  <div className="repair-subtitle">{t('settings.repairSkippedSummary', { skipped: repairReport.skipped.length })}</div>
                  {repairReport.skipped.map((f) => (
                    <div className="repair-item" data-code={f.code} key={`skip:${f.code}:${f.path}`}>
                      <b>{t(findingTitleKey(f.code))}</b>
                      <span className="mono">{f.path}</span>
                      <span className="repair-detail">{f.detail}</span>
                    </div>
                  ))}
                </div>
              )}
              {repairReport.quarantine && (
                <div className="drawer-note" data-testid="repair-quarantine">
                  {t('settings.repairQuarantine', { path: repairReport.quarantine })}
                </div>
              )}
              <div className="drawer-note mono" style={{ wordBreak: 'break-all' }}>
                {repairReport.root}
              </div>
            </div>
          )}
        </section>
          </div>

          <div
            className="settings-pane"
            id="settings-pane-updates"
            role="tabpanel"
            aria-labelledby="settings-tab-updates"
            hidden={tab !== 'updates'}
            data-pane="updates"
          >
        <UpdateSection />
          </div>

          <div
            className="settings-pane"
            id="settings-pane-system"
            role="tabpanel"
            aria-labelledby="settings-tab-system"
            hidden={tab !== 'system'}
            data-pane="system"
          >
        {env.os === 'windows' && (
        <section className="settings-section" data-testid="privilege-section">
          <h4>{t('settings.privilege')}</h4>
          <Row label={t('settings.alwaysAdmin')} hint={t('settings.alwaysAdminHint')}>
            <Switch
              testId="switch-always-admin"
              on={settings.alwaysAdmin}
              onChange={(v) => {
                updateSettings({ alwaysAdmin: v });
                if (v && !privilege?.elevated) void relaunchElevated();
              }}
            />
          </Row>
          <div className="kv kv-gap">
            <b>{t('settings.currentPrivilege')}</b>
            <span>{isDemo ? t('settings.demoPrivilege') : privilege?.elevated ? t('settings.adminPrivilege') : t('settings.normalPrivilege')}</span>
            {!isDemo && privilege && (
              <>
                <b>{t('settings.installDir')}</b>
                <span style={{ wordBreak: 'break-all' }}>{privilege.installDir}</span>
              </>
            )}
          </div>
          {!isDemo && privilege && !privilege.elevated && (
            <Row label={t('settings.elevateOnce')} hint={t('settings.elevateOnceHint')}>
              <button
                className="btn btn-outline"
                type="button"
                data-testid="relaunch-once"
                onClick={() => void relaunchElevated()}
              >
                <Icon name="shield" size={13} />{t('settings.elevateOnceAction')}
              </button>
            </Row>
          )}
          {!isDemo && privilege && !privilege.elevated && /program files/i.test(privilege.installDir) && (
            <div className="drawer-note">
              {t('settings.programFilesNote')}
            </div>
          )}
        </section>
        )}

        {migration?.oldDirExists && (
          <section className="settings-section" data-testid="legacy-section">
            <h4>{t('settings.migration')}</h4>
            <Row label={t('settings.legacyImport')} hint={t('settings.legacyImportHint', { dir: migration.oldDir })}>
              <button
                className="btn btn-outline"
                type="button"
                data-testid="import-legacy"
                onClick={() => void importLegacy()}
              >
                <Icon name="folder" size={13} />{t('settings.legacyImportAction')}
              </button>
            </Row>
            {migration.status === 'migrated' && (
              <div className="drawer-note">
                {t('settings.legacyMigrated', {
                  at: formatTime(migration.migratedAt ?? 0),
                  files: migration.files,
                })}
              </div>
            )}
          </section>
        )}

        <section className="settings-section">
          <h4>{t('settings.runtime')}</h4>
          <div className="kv">
            <b>{t('settings.platform')}</b>
            <span>{env.os} · {env.caseSensitive ? t('status.caseSensitive') : t('status.caseInsensitive')}</span>
            <b>{t('settings.separator')}</b><span>{env.separator}</span>
            <b>{t('settings.componentLimit')}</b><span>{t('settings.componentLimitUnit', { count: env.componentLimit })}</span>
            <b>{t('settings.pathWarn')}</b><span>{t('settings.pathWarnUnit', { count: env.pathWarnThreshold })}</span>
            <b>{t('settings.longPath')}</b><span>{env.longPathSupport ? t('settings.longPathEnabled') : t('settings.longPathDisabled')}</span>
            <b>{t('settings.dataDir')}</b><span style={{ fontFamily: 'var(--mono)', wordBreak: 'break-all' }}>{env.dataDir}</span>
            <b>{t('settings.dataRootSource')}</b>
            <span data-testid="data-root-source">
              {env.dataRootSource === 'portable-marker'
                ? t('settings.sourcePortable')
                : env.dataRootSource === 'cli-arg'
                  ? t('settings.sourceCli')
                  : env.dataRootSource === 'env-var'
                    ? t('settings.sourceEnv')
                    : t('settings.sourceDefault')}
            </span>
          </div>
          {env.portable && (
            <div className="drawer-note" data-testid="portable-note">
              {t('settings.portableNote')}
            </div>
          )}
          {env.dataRootNote && (
            <div className="drawer-note" data-testid="data-root-note">
              {env.dataRootNote}
            </div>
          )}
          {isDemo && <div className="drawer-note">{t('settings.demoEnv')}</div>}
        </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function AboutPane() {
  const { t } = useTranslation();
  return (
    <div className="drawer-body" data-testid="about-pane">
      <div className="about-brand">
        <BrandMark size={38} />
        <div>
          <h3>{PRODUCT_NAME}</h3>
          <p>{t('about.tagline')}</p>
        </div>
      </div>
      <div className="drawer-note">{t('about.note')}</div>
      <div className="drawer-note">{t('about.internalName', { name: 'renomio-core' })}</div>
    </div>
  );
}

/** 1.7.8：设置行的标题与说明过去是纯 div，控件与它们没有任何关联——读屏到开关只念「开关，关」，
 *  到下拉只念选项。这里把 id 交给控件，改名（标题）与解释（说明）都跟着控件一起被念出来。
 *  只注入「自己说不出名字」的控件：switch 是空 span、select/input 只有值；带可见文本的 radio/checkbox
 *  与自带 aria-label 的（盘面卡片）一律不动，否则三个选项会一起念成同一个标题。 */
const NAMELESS_ROLES = ['switch', 'slider', 'spinbutton', 'combobox'];

/** 自绘组件（Switch）不是原生元素，拿不到 Row 注入的属性，所以走 context 认领自己行的标题与说明。 */
const RowA11yContext = createContext<{ labelId: string; hintId?: string } | null>(null);

function injectRowIds(node: ReactNode, ids: { labelId: string; hintId?: string }): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement(child)) return child;
    const type = typeof child.type === 'string' ? child.type : '';
    const props = child.props as Record<string, unknown>;
    const role = typeof props.role === 'string' ? props.role : '';
    const isControl = type === 'select' || type === 'input' || type === 'textarea'
      || NAMELESS_ROLES.includes(role);
    let next: ReactElement = child;
    if (isControl && !props['aria-labelledby'] && !props['aria-label']) {
      const aria: Record<string, string> = { 'aria-labelledby': ids.labelId };
      if (ids.hintId && !props['aria-describedby']) aria['aria-describedby'] = ids.hintId;
      next = cloneElement(child, aria);
    }
    const kids = (next.props as { children?: ReactNode }).children;
    if (kids !== undefined && kids !== null && kids !== false) {
      next = cloneElement(next, {}, injectRowIds(kids, ids));
    }
    return next;
  });
}

function Row({ label, hint, children, stacked }: { label: string; hint?: string; children: ReactNode; stacked?: boolean }) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const hintId = hint ? `${uid}-hint` : undefined;
  return (
    <RowA11yContext.Provider value={{ labelId, hintId }}>
      <div className={`settings-row${stacked ? ' stacked' : ''}`}>
        <div>
          <div className="settings-label" id={labelId}>{label}</div>
          {hint && <div className="settings-hint" id={hintId}>{hint}</div>}
        </div>
        {injectRowIds(children, { labelId, hintId })}
      </div>
    </RowA11yContext.Provider>
  );
}

function Switch({ on, onChange, testId }: { on: boolean; onChange: (v: boolean) => void; testId?: string }) {
  const a11y = useContext(RowA11yContext);
  return (
    <span
      className={`switch ${on ? 'on' : ''}`}
      role="switch"
      aria-checked={on}
      aria-labelledby={a11y?.labelId}
      aria-describedby={a11y?.hintId}
      data-testid={testId}
      onClick={() => onChange(!on)}
      style={{ flex: '0 0 auto' }}
    />
  );
}
