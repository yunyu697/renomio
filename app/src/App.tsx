import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { useDiskSync, usePreview } from './hooks/usePreview';
import { rulesRequireHashes } from './lib/vars';
import { matchesShortcut } from './lib/shortcuts';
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
import { Toast } from './components/Toast';
import { Toolbar } from './components/Toolbar';
import { Titlebar } from './components/Titlebar';
import { Icon } from './components/Icon';

/** 右侧边缘热区宽度：鼠标进入窗口最右侧这么多像素就动态展开规则链 */
const HOVER_EDGE_PX = 8;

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
  const rulesOverlayOpen = useApp((s) => s.rulesOverlayOpen);
  const closeRules = useApp((s) => s.closeRules);
  const panesRef = useRef<HTMLDivElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [dragSize, setDragSize] = useState<number | null>(null);
  const [narrow, setNarrow] = useState(false);
  // 窄窗下侧栏默认收成一列图标；expanded 只是「在原位展开成完整侧栏」，回到宽窗即复位
  const [navExpanded, setNavExpanded] = useState(false);
  // 检查器已改为列表下方的底部抽屉，由 MainPane 自行渲染，App 不再在右栏挂载
  const rules = useApp((s) => s.rules);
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
        last = clamp(presetSize + delta, 300, Math.max(300, Math.min(rect.width - 320, rect.width * 0.62)));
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

  // 宽窗：固定展开或手动展开时把规则栏放进布局；手动折叠后从布局移除，靠列表头按钮恢复。
  // 窄窗：规则栏不进布局，完全靠临时覆盖层（点击列表头按钮展开），因此不会被固定展开。
  const pinnedRules = !!settings.ruleUi.pinned;
  const wideRulesOpen = pinnedRules || !settings.ruleUi.collapsed;
  const showRules = !narrow && wideRulesOpen;
  const rulesLayer = showRules ? <RulesPanel /> : null;
  const narrowRulesLayer = narrow && rulesOverlayOpen ? (
    <div
      className="rules-overlay"
      data-testid="rules-overlay"
      onPointerDown={closeRules}
    >
      <div className="rules-overlay-panel" onPointerDown={(e) => e.stopPropagation()}>
        <RulesPanel allowPin={false} onCollapse={closeRules} />
      </div>
    </div>
  ) : null;
  // 右侧边缘悬停动态展开：鼠标贴到窗口右缘就把规则链临时拉出来，离开面板自动收回。
  // 不改变布局、不写设置；面板本身在右侧浮层里，指针进入后保持，移开约 0.3s 才收。
  const rulesPaneVisible = narrow
    ? rulesOverlayOpen
    : compact ? !!settings.layout.compactOpen : wideRulesOpen;
  const hoverRulesRef = useRef(false);
  const [hoverRules, setHoverRules] = useState(false);
  useEffect(() => {
    if (rulesPaneVisible) {
      hoverRulesRef.current = false;
      setHoverRules(false);
      return undefined;
    }
    let openTimer = 0;
    let closeTimer = 0;
    const openHover = () => {
      openTimer = 0;
      if (hoverRulesRef.current) return;
      hoverRulesRef.current = true;
      setHoverRules(true);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      // 正在拖拽（滚动条、分隔条、行拖动）时不做悬停展开，避免和拖动抢焦点
      if (event.buttons !== 0) return;
      if (event.clientX >= window.innerWidth - HOVER_EDGE_PX) {
        window.clearTimeout(closeTimer);
        closeTimer = 0;
        if (!hoverRulesRef.current && !openTimer) openTimer = window.setTimeout(openHover, 120);
        return;
      }
      if (openTimer) {
        window.clearTimeout(openTimer);
        openTimer = 0;
      }
      if (!hoverRulesRef.current) return;
      const panel = document.querySelector('[data-testid="rules-hover-drawer"]');
      if (panel) {
        const rect = panel.getBoundingClientRect();
        if (event.clientX >= rect.left && event.clientX <= rect.right
          && event.clientY >= rect.top && event.clientY <= rect.bottom) {
          window.clearTimeout(closeTimer);
          closeTimer = 0;
          return;
        }
      }
      if (!closeTimer) {
        closeTimer = window.setTimeout(() => {
          closeTimer = 0;
          hoverRulesRef.current = false;
          setHoverRules(false);
        }, 320);
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.clearTimeout(openTimer);
      window.clearTimeout(closeTimer);
    };
  }, [rulesPaneVisible]);
  const hoverRulesLayer = hoverRules && !rulesPaneVisible ? (
    <div className="rules-hover">
      <div
        className="rules-hover-panel"
        data-testid="rules-hover-drawer"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <RulesPanel
          allowPin={false}
          onCollapse={() => {
            hoverRulesRef.current = false;
            setHoverRules(false);
          }}
        />
      </div>
    </div>
  ) : null;
  // 窄窗统一走规则覆盖层：紧凑视图的底部面板在窄窗里既容易挤掉列表，也和「窄窗只能临时展开」冲突，
  // 因此窄窗下不再渲染紧凑条与底部面板，入口统一由列表头的规则按钮打开覆盖层。
  const panes = compact ? (
    narrow ? (
      <MainPane />
    ) : (
      <>
        <MainPane />
        {compactBar}
        {layout.compactOpen && <RulesPanel onCollapse={() => setLayout({ compactOpen: false })} />}
      </>
    )
  ) : rulesFirst ? (
    <>
      {rulesLayer}
      {showRules && splitter}
      <MainPane />
    </>
  ) : (
    <>
      <MainPane />
      {showRules && splitter}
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
      // 键位窗打开时由其自行处理 Esc 与录制，避免误触全局命令
      if (state.shortcutOpen) return;
      const mod = e.ctrlKey || e.metaKey;
      const maps = state.settings.shortcuts;
      if (!mod && !e.altKey) {
        if (e.key === 'Escape') {
          dropResetRef.current();
          // 窄窗规则覆盖层在最上层：Esc 先收起它，不误关底部检查器/设置抽屉
          if (state.layoutNarrow && state.rulesOverlayOpen) state.closeRules();
          else if (hoverRulesRef.current) {
            hoverRulesRef.current = false;
            setHoverRules(false);
          }
          else if (state.previewOpen) state.closePreview();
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
            {narrowRulesLayer}
          </div>
          {hoverRulesLayer}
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
