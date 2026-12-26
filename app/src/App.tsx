import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDiskSync, usePreview } from './hooks/usePreview';
import { anyPopoverOpen } from './hooks/usePopoverDismiss';
import { rulesRequireHashes } from './lib/vars';
import { matchesShortcut, shortcutOf } from './lib/shortcuts';
import { installDropHandler } from './lib/bridge';
import {
  LEAVE_GRACE_MS, domDepthAfter, dropReduce, dropVisible,
  type DropSignal, type DropState,
} from './lib/dropGate';
import { useTranslation } from './i18n';
import { PRODUCT_NAME } from './lib/branding';
import { useApp } from './store';
import { ActionBar } from './components/ActionBar';
import { BrandMark } from './components/BrandMark';
import { Drawer } from './components/Drawer';
import { ElevationNotice } from './components/ElevationNotice';
import { FailureDialog } from './components/FailureDialog';
import { MainPane } from './components/MainPane';
import { MetadataDialog } from './components/MetadataDialog';
import { MetaEditDialog } from './components/MetaEditDialog';
import { PlanDialog } from './components/PlanDialog';
import { PlansDialog } from './components/PlansDialog';
import { PlanRunDialog } from './components/PlanRunDialog';
import { PathBar } from './components/PathBar';
import { PreviewDialog } from './components/PreviewDialog';
import { SnapshotDialog } from './components/SnapshotDialog';
import { RulesPanel } from './components/RulesPanel';
import { RulesPeek, rulesPeekControl, toggleRulesEntry } from './components/RulesPeek';
import { Toast } from './components/Toast';
import { Toolbar } from './components/Toolbar';
import { Titlebar } from './components/Titlebar';
import { Icon } from './components/Icon';

export function App() {
  const { t } = useTranslation();
  const ready = useApp((s) => s.ready);
  const bootError = useApp((s) => s.bootError);
  const isDemo = useApp((s) => s.isDemo);
  const init = useApp((s) => s.init);
  const addPaths = useApp((s) => s.addPaths);
  const dragging = useApp((s) => s.dragging);
  const setDragging = useApp((s) => s.setDragging);
  const preview = usePreview();
  const migration = useApp((s) => s.migration);
  const settings = useApp((s) => s.settings);
  const setLayoutNarrow = useApp((s) => s.setLayoutNarrow);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  // 检查器已改为列表下方的底部抽屉，由 MainPane 自行渲染，App 不再在右栏挂载
  const rules = useApp((s) => s.rules);
  const modalOpen = useApp((s) => !!(
    s.previewOpen || s.metadata.open || s.metaEditor.open ||
    s.planDialog || s.plansOpen || s.planRun || s.snapshotOpen ||
    s.failureReport || s.drawer
  ));

  /** 弹层打开前焦点所在的控件：关闭后把焦点还回去，键盘用户不用重新摸回入口。 */
  const returnFocusRef = useRef<HTMLElement | null>(null);
  /** 模态打开后把焦点送进最上层弹窗，关闭后送回触发它的控件；Tab 由下面的全局 keydown 限制在层内。 */
  useEffect(() => {
    if (!modalOpen) {
      const back = returnFocusRef.current;
      returnFocusRef.current = null;
      if (back && back.isConnected) back.focus();
      return;
    }
    const active = document.activeElement;
    returnFocusRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    const id = requestAnimationFrame(() => {
      const masks = document.querySelectorAll<HTMLElement>('.modal-mask');
      const root = masks[masks.length - 1];
      if (!root || root.contains(document.activeElement)) return;
      const first = root.querySelector<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      (first ?? root).focus();
    });
    return () => cancelAnimationFrame(id);
  }, [modalOpen]);

  /**
   * 弹层打开时，把弹层之外的兄弟子树设为 inert：
   * Tab 已由全局 keydown 限制在层内，但屏幕阅读器仍能读到背后内容（标题栏按钮、列表、底栏），
   * inert 一并挡掉。弹层自身的祖先链必须留着，否则连弹层一起失效；提示条不进 inert，它要能压在弹层上方。
   */
  useEffect(() => {
    const win = document.querySelector<HTMLElement>('.win');
    if (!win || !modalOpen) return;
    const keep = new Set<Element>();
    win.querySelectorAll('.modal-mask, .drawer-mask').forEach((mask) => {
      let node: Element | null = mask;
      while (node && node !== win) {
        keep.add(node);
        node = node.parentElement;
      }
    });
    const changed: (HTMLElement & { inert?: boolean })[] = [];
    for (const child of Array.from(win.children)) {
      if (keep.has(child) || child.classList.contains('toast-host')) continue;
      // 标题栏保持可交互：弹层打开时主窗口仍要能拖动（用户明确保留的行为），而遮罩从标题栏下沿开始、
      // 本来就挡不住它。inert 会连拖动与窗口按钮一起禁掉，所以这一支必须排除。
      if (child.classList.contains('titlebar')) continue;
      const el = child as HTMLElement & { inert?: boolean };
      if (!el.inert) {
        el.inert = true;
        changed.push(el);
      }
    }
    return () => {
      for (const el of changed) el.inert = false;
    };
  }, [modalOpen]);

  /** 窄窗自动收敛为单列（按工作区真实宽度判断，宽窗恢复）。 */
  useEffect(() => {
    const el = workspaceRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      setNarrow((prev) => {
        // 回滞：收窄 <1150、放宽 ≥1230 才切回，避免在阈值附近抖动。
        // 侧栏宽度固定成皮肤默认宽度（306～320）后，并排所需的最小窗口比两档时代小了 230px。
        if (prev) return width < NARROW_EXIT;
        return width < NARROW_ENTER;
      });
    });
    observer.observe(el);
    setNarrow(el.getBoundingClientRect().width < NARROW_ENTER);
    return () => observer.disconnect();
  }, [ready]);

  /** 窄窗判定同步给 store：规则栏据此自动折叠；宽度切换时关闭临时覆盖层。 */
  useEffect(() => {
    setLayoutNarrow(narrow);
  }, [narrow, setLayoutNarrow]);

  // 规则链只有两态：固定（钉住）→ 常驻右栏、宽度固定；不固定 → 右缘浮层，
  // 指针贴边或键盘快捷键展开，离开面板后延迟自动折叠。列表头不再提供入口按钮。
  const pinnedRules = !!settings.ruleUi.pinned;
  // 窄窗（<1150）不并排：即使钉住也退成右缘浮层，避免把列表挤到截断
  const dockedRules = pinnedRules && !narrow;

  // 布局固定为「列表在左、规则链在右」：多种分栏方向换来的是成片错位，已整体取消，
  // 没有预设、没有分隔条、没有可拖尺寸；两块面板之间只留一段间隔槽，不画线。
  const panes = (
    <>
      <MainPane />
      {dockedRules && <div className="pane-gutter" aria-hidden="true" />}
      {dockedRules && <RulesPanel />}
    </>
  );
  const dismissMigrationNotice = useApp((s) => s.dismissMigrationNotice);
  /** Esc 时强制复位拖放提示（窗口内按 Esc 取消拖拽时未必收到 leave）。 */
  const dropResetRef = useRef<() => void>(() => undefined);
  useDiskSync(preview);

  // React 首次提交（commit）时间，供启动分段统计；并通知入口显窗（保证内容已提交再显示）
  useLayoutEffect(() => {
    const w = window as unknown as { __FIRST_COMMIT_MS__?: number };
    if (w.__FIRST_COMMIT_MS__ === undefined) {
      w.__FIRST_COMMIT_MS__ = performance.now();
      window.dispatchEvent(new Event('app-first-commit'));
    }
  }, []);

  useEffect(() => {
    void init();
  }, [init]);

  // 「按元数据取名」与「按字段分组编号」需要先把 EXIF / ID3 字段读进来；只在规则启用时读，避免无谓 I/O
  const entries = useApp((s) => s.entries);
  const loadMetaFields = useApp((s) => s.loadMetaFields);
  useEffect(() => {
    const needMeta = rules.some(
      (r) => r.enabled && (r.type === 'meta' || (r.type === 'number' && r.groupBy.startsWith('field:'))),
    );
    if (!needMeta) return;
    const paths = entries.map((e) => e.path);
    if (paths.length) void loadMetaFields(paths);
  }, [rules, entries, loadMetaFields]);

  // 扩展名规则选了「智能分析」时才读文件头（只读 64 字节），识别不出即保持原名
  const loadSniffTypes = useApp((s) => s.loadSniffTypes);
  useEffect(() => {
    const needSniff = rules.some((r) => r.enabled && r.type === 'ext' && r.mode === 'analyze');
    if (!needSniff) return;
    const paths = entries.filter((e) => !e.isDir).map((e) => e.path);
    if (paths.length) void loadSniffTypes(paths);
  }, [rules, entries, loadSniffTypes]);

  // 名称模板引用了 <CRC32>/<MD5>/<SHA1> 时按需流式计算；进度与取消由 store 统一维护
  const loadFileFacts = useApp((s) => s.loadFileFacts);
  useEffect(() => {
    const algos = rulesRequireHashes(rules);
    if (!algos.length) return;
    // 只计算会参与执行的行；取消勾选/重新勾选会因 entries 变化重新触发
    const paths = entries.filter((e) => e.selected).map((e) => e.path);
    if (paths.length) void loadFileFacts(paths, algos);
  }, [rules, entries, loadFileFacts]);

  useEffect(() => {
    let dispose: () => void = () => undefined;
    let alive = true;
    let state: DropState = { status: 'idle' };
    let leaveTimer: number | null = null;
    let domDepth = 0;

    const clearLeaveTimer = () => {
      if (leaveTimer !== null) {
        window.clearTimeout(leaveTimer);
        leaveTimer = null;
      }
    };
    const apply = (signal: DropSignal) => {
      clearLeaveTimer();
      state = dropReduce(state, signal, performance.now());
      if (state.status === 'leaving') {
        leaveTimer = window.setTimeout(() => {
          leaveTimer = null;
          state = { status: 'idle' };
          setDragging(false);
        }, LEAVE_GRACE_MS);
      }
      setDragging(dropVisible(state, performance.now()));
    };
    const reset = () => {
      domDepth = 0;
      apply({ kind: 'cancel' });
    };
    dropResetRef.current = reset;

    void installDropHandler(
      (paths) => {
        apply({ kind: 'drop', files: paths.length });
        if (!paths.length) return;
        useApp.getState().showToast('info', t('app.dropReceived', { count: paths.length }));
        void addPaths(paths);
      },
      (phase, files) => {
        if (phase === 'enter') apply({ kind: 'enter', files });
        else if (phase === 'over') apply({ kind: 'over' });
        else if (phase === 'leave') apply({ kind: 'leave' });
      },
    ).then((fn) => {
      if (alive) dispose = fn;
      else fn();
    });

    /** 只有真正携带文件的外部拖拽才显示文件拖放遮罩；规则卡片的内部拖拽不误触发。 */
    const isFileDrag = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).some((type) => type.toLowerCase() === 'files');
    const onDragEnter = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      domDepth = domDepthAfter(domDepth, 1);
      apply({ kind: 'enter', files: e.dataTransfer?.files?.length || 1 });
    };
    const onDragOver = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      if (domDepth > 0) apply({ kind: 'over' });
    };
    const onDragLeave = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      domDepth = domDepthAfter(domDepth, -1);
      if (domDepth === 0) apply({ kind: 'leave' });
    };
    const onDrop = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      domDepth = 0;
      apply({ kind: 'drop', files: e.dataTransfer?.files?.length || 1 });
      if (isDemo) {
        useApp.getState().showToast('info', t('app.demoDrop'));
      }
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('dragend', reset);
    window.addEventListener('drop', onDrop);
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      alive = false;
      dispose();
      clearLeaveTimer();
      dropResetRef.current = () => undefined;
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('dragend', reset);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [addPaths, isDemo, setDragging, t]);

  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
    };
    const onKey = (e: KeyboardEvent) => {
      // 中文输入法组字期间（含 macOS 输入法拦截的 ⌘ 组合）不当作快捷键，避免抢字
      if (e.isComposing || e.keyCode === 229) return;
      const state = useApp.getState();
      // 快捷键录制中：按键只由录制器接管（Esc 取消、组合键落值），全局快捷键一律让位
      if (state.shortcutRecording) return;
      // 任何模态层打开时，全局快捷键都让位；Esc 只负责从最上层往下关，Tab 留在层内。
      // 这里必须用实时 store 判模态：本 effect 依赖是 []，闭包里的 modalOpen 永远是首渲染值，
      // 用它判断会让整段模态分支永不执行（弹层内 Tab 逃到背后界面、Esc 关不掉多数弹层，都是这么来的）。
      const modalNow = !!(
        state.previewOpen || state.metadata.open || state.metaEditor.open ||
        state.planDialog || state.plansOpen || state.planRun || state.snapshotOpen ||
        state.failureReport || state.drawer
      );
      if (modalNow) {
        const masks = document.querySelectorAll<HTMLElement>('.modal-mask');
        const root = masks[masks.length - 1];
        if (root && e.key === 'Tab') {
          const focusable = Array.from(root.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
          )).filter((el) => el.offsetParent !== null);
          if (!focusable.length) {
            e.preventDefault();
            root.focus();
            return;
          }
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          const active = document.activeElement;
          if (e.shiftKey && (active === first || !root.contains(active))) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && (active === last || !root.contains(active))) {
            e.preventDefault();
            first.focus();
          }
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          if (state.previewOpen) state.closePreview();
          else if (state.metadata.open) state.closeMetadata();
          else if (state.metaEditor.open) state.closeMetaEditor();
          else if (state.planDialog) state.closePlanDialog();
          else if (state.plansOpen) state.closePlans();
          else if (state.snapshotOpen) state.closeSnapshots();
          // 跑多目录正在执行时不给关：和层内关闭按钮一样按住（中途打断会留下半批结果）
          else if (state.planRun && !state.planRunBusy) state.closePlanRun();
          else if (state.failureReport) state.closeFailureReport();
          // 设置按用户要求只能由关闭按钮关闭：Esc 不再顺手把它关掉
          else if (state.drawer && state.drawer !== 'settings') state.closeDrawer();
        }
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const maps = state.settings.shortcuts;
      if (!mod && !e.altKey) {
        if (e.key === 'Escape') {
          dropResetRef.current();
          // 浮层展开时 Esc 归浮层：它自己收起并停掉事件，不能连带关掉检查器/抽屉/预览
          if (rulesPeekControl.isOpen()) return;
          if (anyPopoverOpen()) return;
          if (state.previewOpen) state.closePreview();
          else if (state.inspector.open) state.closeInspector();
          // 设置按用户要求只能由关闭按钮关闭：Esc 不再顺手把它关掉（模态层的 Esc 现在由上面的
          // modalNow 分支处理，这里只兜非模态的检查器/抽屉/规则浮层）
          else if (state.drawer && state.drawer !== 'settings') state.closeDrawer();
          else if (state.ruleMenuOpen) useApp.setState({ ruleMenuOpen: false });
        } else if (e.key === '/' && !isTyping(e.target)) {
          // `/` 聚焦搜索；输入框内不拦，保证能正常打字
          e.preventDefault();
          document.getElementById('global-search')?.focus();
        }
        return;
      }
      if (matchesShortcut(e, maps.search)) {
        e.preventDefault();
        document.getElementById('global-search')?.focus();
        return;
      }
      if (matchesShortcut(e, maps.addFiles)) {
        e.preventDefault();
        void state.chooseFiles();
        return;
      }
      if (matchesShortcut(e, maps.addFolder)) {
        e.preventDefault();
        void state.chooseFolder();
        return;
      }
      if (matchesShortcut(e, maps.preview)) {
        e.preventDefault();
        state.openPreview();
        return;
      }
      if (matchesShortcut(e, maps.undo) && !isTyping(e.target)) {
        e.preventDefault();
        void state.undoLast();
        return;
      }
      // 规则链默认不占键位；用户设了组合才生效。按键后的动作与工具栏「规则链」按钮共用同一函数，
      // 避免快捷键与按钮在同一个窗口宽度下给出两种结果。
      if (matchesShortcut(e, shortcutOf(maps, 'toggleRules')) && !isTyping(e.target)) {
        e.preventDefault();
        toggleRulesEntry();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!ready) {
    return (
      <div className="boot">
        <BrandMark size={34} />
        <div>{t('app.booting', { product: PRODUCT_NAME })}</div>
      </div>
    );
  }

  return (
    <div className={`win ${dragging ? 'dragging' : ''}`}>
      <Titlebar />
      <Toolbar />
      {isDemo && (
        <div className="demo-strip">
          <Icon name="info" size={13} />
          {t('app.demoStrip')}
          <code>npm run tauri dev</code>
        </div>
      )}
      <PathBar />
      <ElevationNotice />
      {!settings.migrationNoticeDismissed && migration?.status === 'migrated' && (
        <div className="demo-strip" data-testid="migration-notice">
          <Icon name="info" size={13} />
          {t('migration.notice', { files: migration.files })}
          <button className="btn btn-ghost" type="button" data-testid="migration-dismiss" onClick={dismissMigrationNotice}>
            {t('common.close')}
          </button>
        </div>
      )}
      {!settings.migrationNoticeDismissed && migration?.status === 'failed' && (
        <div className="demo-strip" data-testid="migration-failed">
          <Icon name="alert" size={13} />
          {t('migration.failed', { error: migration.error ?? '' })}
          <button className="btn btn-ghost" type="button" onClick={dismissMigrationNotice}>
            {t('common.close')}
          </button>
        </div>
      )}
      <div
        className="workspace"
        ref={workspaceRef}
        data-narrow={narrow ? 'true' : 'false'}
      >
        <div className="workbench">
          <div className="panes">{panes}</div>
          {!dockedRules && <RulesPeek />}
        </div>
      </div>
      <ActionBar />

      {bootError && (
        <div className="boot-error">
          <Icon name="alert" size={16} />
          <span>{t('app.bootError', { message: bootError })}</span>
          <button className="btn btn-ghost" type="button" onClick={() => void init()}>{t('common.retry')}</button>
        </div>
      )}

      <PreviewDialog />
      <FailureDialog />
      <MetadataDialog />
      <MetaEditDialog />
      <PlanDialog />
      <PlansDialog />
            <PlanRunDialog />
      <SnapshotDialog />
      <Drawer />
      <Toast />

      {dragging && (
        <div className="drop-overlay" data-testid="drop-overlay">
          <div className="drop-card">
            <Icon name="folder-plus" size={28} />
            <div>{t('app.dropTitle')}</div>
            <small>{t('app.dropHint')}</small>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 主表在分栏时至少要留出的宽度：名称/位置/大小/时间/新名称/状态六列在 120px 位置列下约 706px，
 * 留出滚动条余量后取 760px。规则链宽度固定为皮肤默认值（306～320），加上最宽的皮肤外框（M3 70）
 * 与这条 760，并排所需窗口约 1136px；阈值取 1150 进入、1230 恢复，留出回滞余量。
 */
const NARROW_ENTER = 1150;
const NARROW_EXIT = 1230;
