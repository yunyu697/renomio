import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { useDiskSync, usePreview } from './hooks/usePreview';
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
import { Nav } from './components/Nav';
import { PlanDialog } from './components/PlanDialog';
import { PlansDialog } from './components/PlansDialog';
import { CommandsDialog } from './components/CommandsDialog';
import { PathBar } from './components/PathBar';
import { PreviewDialog } from './components/PreviewDialog';
import { ShortcutDialog } from './components/ShortcutDialog';
import { SnapshotDialog } from './components/SnapshotDialog';
import { RulesPanel } from './components/RulesPanel';
import { RulesPeek, rulesPeekControl } from './components/RulesPeek';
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
  const setLayout = useApp((s) => s.setLayout);
  const setLayoutNarrow = useApp((s) => s.setLayoutNarrow);
  const panesRef = useRef<HTMLDivElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [dragSize, setDragSize] = useState<number | null>(null);
  const [narrow, setNarrow] = useState(false);
  // 窄窗下侧栏默认收成一列图标；expanded 只是「在原位展开成完整侧栏」，回到宽窗即复位
  const [navExpanded, setNavExpanded] = useState(false);
  // 检查器已改为列表下方的底部抽屉，由 MainPane 自行渲染，App 不再在右栏挂载
  const rules = useApp((s) => s.rules);
  const modalOpen = useApp((s) => !!(
    s.previewOpen || s.metadata.open || s.metaEditor.open ||
    s.planDialog || s.plansOpen || s.commandsOpen || s.snapshotOpen ||
    s.failureReport || s.drawer || s.shortcutOpen
  ));

  /** 模态打开后把焦点送进最上层弹窗；Tab 由下面的全局 keydown 限制在层内。 */
  useEffect(() => {
    if (!modalOpen) return;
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
  const layout = settings.layout;
  const sideView = layout.view === 'files-left' || layout.view === 'rules-left';
  const rulesFirst = layout.view === 'rules-left' || layout.view === 'rules-top';
  const compact = layout.view === 'compact';
  // 每个视图各自记住尺寸；首次使用按皮肤规范取默认宽度，拖动后才写入 sizes。
  const defaultRulesWidth = settings.uiStyle === 'material' ? 306 : settings.uiStyle === 'fluent' ? 320 : 312;
  const storedSize = layout.sizes?.[layout.view] ?? (sideView ? layout.side : layout.stack);
  const presetSize = clamp(
    storedSize || (sideView ? defaultRulesWidth : 320),
    sideView ? 300 : 160,
    sideView ? 900 : 720,
  );

  /** 窄窗自动收敛为单列（按工作区真实宽度判断，宽窗恢复后回落到用户选择的视图）。 */
  useEffect(() => {
    const el = workspaceRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      setNarrow((prev) => {
        // 回滞：收窄 <1280、放宽 >1360 才切回，避免在阈值附近抖动
        if (prev) return width < 1360;
        return width < 1280;
      });
    });
    observer.observe(el);
    setNarrow(el.getBoundingClientRect().width < 1280);
    return () => observer.disconnect();
  }, [ready]);

  /** 回到宽窗时把侧栏恢复成完整形态，避免下次收窄时带着上次的展开态。 */
  useEffect(() => {
    if (!narrow) setNavExpanded(false);
  }, [narrow]);

  /** 窄窗判定同步给 store：规则栏据此自动折叠；宽度切换时关闭临时覆盖层。 */
  useEffect(() => {
    setLayoutNarrow(narrow);
  }, [narrow, setLayoutNarrow]);

  /** 拖动分隔条调整当前视图的规则栏尺寸；松手写进设置，重启后保留。 */
  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const panes = panesRef.current;
    if (!panes) return;
    const handle = event.currentTarget;
    const pointerId = event.pointerId;
    const rect = panes.getBoundingClientRect();
    const horizontal = sideView;
    const startX = event.clientX;
    const startY = event.clientY;
    let last = presetSize;
    const move = (e: PointerEvent) => {
      if (horizontal) {
        // 按指针位移增量调整，而不是拿指针绝对坐标重算宽度：
        // 分隔槽宽度、外边距随皮肤变化，绝对坐标会把「抓住分隔条」本身算成一次尺寸跳变。
        const delta = rulesFirst ? e.clientX - startX : startX - e.clientX;
        // 主表最小可用宽度：名称/位置/大小/时间/新名称/状态六列在 120px 位置列下约 706px，
        // 留出分隔与滚动条余量后给 760px；规则链因此仍可拉到 612px 做两列，而主表不横向溢出。
        const MIN_MAIN_PANE = 760;
        last = clamp(presetSize + delta, 300, Math.max(300, Math.min(rect.width - MIN_MAIN_PANE, rect.width * 0.45)));
      } else {
        const delta = rulesFirst ? e.clientY - startY : startY - e.clientY;
        last = clamp(presetSize + delta, 180, Math.max(180, Math.min(rect.height - 240, rect.height * 0.7)));
      }
      setDragSize(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      try { handle.releasePointerCapture(pointerId); } catch { /* 窗口失焦时已自动释放 */ }
      setDragSize(null);
      setLayout({ sizes: { ...layout.sizes, [layout.view]: Math.round(last) } });
    };
    event.preventDefault();
    try { handle.setPointerCapture(pointerId); } catch { /* 合成事件或非活动指针 */ }
    setDragSize(presetSize);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  /** 双击分隔条恢复当前视图的默认尺寸。 */
  const resetCurrentSize = () => {
    const sizes = { ...(layout.sizes ?? {}) };
    delete sizes[layout.view];
    setDragSize(null);
    // 旧版全局 side/stack 默认是 320；不清掉的话，升级用户点重置仍回 320，
    // 拿不到当前皮肤规范里的默认宽度（HIG 312 / Fluent 320 / M3 306）。
    setLayout({ sizes, side: 0, stack: 0 });
  };

  const splitter = (
    <div
      className="splitter"
      role="separator"
      aria-orientation={sideView ? 'vertical' : 'horizontal'}
      aria-label={t('layout.resize')}
      title={t('layout.resizeHint')}
      data-testid="layout-splitter"
      onPointerDown={startResize}
      onDoubleClick={resetCurrentSize}
    />
  );

  const compactBar = (
    <div className="compact-bar">
      <button
        className={`compact-toggle${layout.compactOpen ? ' open' : ''}`}
        type="button"
        data-testid="compact-toggle"
        aria-expanded={layout.compactOpen}
        onClick={() => setLayout({ compactOpen: !layout.compactOpen })}
      >
        <Icon name="rules" size={13} />
        {t('layout.compactToggle', { count: rules.length })}
        <span className={`chev${layout.compactOpen ? '' : ' down'}`}>▾</span>
      </button>
    </div>
  );

  // 规则链只有两态：固定（钉住）→ 常驻分栏、可拖宽；不固定 → 右缘浮层，
  // 指针贴边或键盘快捷键展开，离开面板后延迟自动折叠。列表头不再提供入口按钮。
  const pinnedRules = !!settings.ruleUi.pinned;
  // 窄窗（<1280）不并排：即使钉住也退成右缘浮层，避免把列表挤到截断
  const dockedRules = pinnedRules && !compact && !narrow;

  const rulesLayer = dockedRules ? <RulesPanel /> : null;

  const panes = compact ? (
    narrow ? (
      <MainPane />
    ) : (
      <>
        <MainPane />
        {compactBar}
        {layout.compactOpen && <RulesPanel />}
      </>
    )
  ) : rulesFirst ? (
    <>
      {rulesLayer}
      {dockedRules && splitter}
      <MainPane />
    </>
  ) : (
    <>
      <MainPane />
      {dockedRules && splitter}
      {rulesLayer}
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
      // 键位窗打开时由其自行处理 Esc 与录制；Tab 仍要留在窗内，避免焦点跑到背后的工作台
      if (state.shortcutOpen) {
        if (e.key === 'Tab') {
          const masks = document.querySelectorAll<HTMLElement>('.modal-mask');
          const root = masks[masks.length - 1];
          if (root) {
            const focusable = Array.from(root.querySelectorAll<HTMLElement>(
              'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
            )).filter((el) => el.offsetParent !== null);
            if (!focusable.length) {
              e.preventDefault();
              root.focus();
            } else {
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
          }
        }
        return;
      }
      // 任何模态层打开时，全局快捷键都让位；Esc 只负责从最上层往下关，Tab 留在层内。
      if (modalOpen) {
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
          else if (state.commandsOpen) state.closeCommands();
          else if (state.snapshotOpen) state.closeSnapshots();
          else if (state.failureReport) state.closeFailureReport();
          else if (state.drawer) state.closeDrawer();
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
          if (state.previewOpen) state.closePreview();
          else if (state.inspector.open) state.closeInspector();
          else if (state.drawer) state.closeDrawer();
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
      // 规则链默认不占键位；用户设了组合才生效。按键后的动作必须与「规则链此刻在哪」一致：
      // 紧凑视图的规则链收在底部面板条里（宽窗）→ 展开/收起它；固定分栏 → 先解除固定再浮出；
      // 其余（含窄窗下 pinned 但已经退成浮层）→ 直接开合浮层。
      if (matchesShortcut(e, shortcutOf(maps, 'toggleRules')) && !isTyping(e.target)) {
        e.preventDefault();
        const compactNow = state.settings.layout.view === 'compact';
        if (compactNow && !state.layoutNarrow) {
          state.setLayout({ compactOpen: !state.settings.layout.compactOpen });
          return;
        }
        if (state.settings.ruleUi.pinned && !state.layoutNarrow) {
          state.setRulesPinned(false);
          // 解除固定后浮层才挂载，等一帧再让新挂载的浮层接管展开
          window.setTimeout(() => rulesPeekControl.toggle(true), 80);
        } else {
          rulesPeekControl.toggle(true);
        }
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
        data-view={settings.layout.view}
        data-narrow={narrow ? 'true' : 'false'}
        data-nav={narrow ? (navExpanded ? 'expanded' : 'rail') : 'full'}
      >
        <Nav
          narrow={narrow}
          expanded={navExpanded}
          onToggle={() => setNavExpanded((v) => !v)}
          onNavigate={() => setNavExpanded(false)}
        />
        <div className="workbench">
          <div
            className="panes"
            ref={panesRef}
            data-view={settings.layout.view}
            data-dragging={dragSize !== null ? 'true' : 'false'}
            style={{
              '--rules-side': `${dragSize ?? presetSize}px`,
              '--rules-stack': `${dragSize ?? presetSize}px`,
            } as CSSProperties}
          >
            {panes}
          </div>
          {!dockedRules && (!compact || narrow) && <RulesPeek />}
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
      <CommandsDialog />
      <SnapshotDialog />
      <ShortcutDialog />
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
