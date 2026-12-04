import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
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
    s.planDialog || s.plansOpen || s.snapshotOpen ||
    s.failureReport || s.drawer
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
  // 规则链侧栏只有两档宽度，数值全取样式令牌（--rules-w-narrow / --rules-w-wide / --rules-switch），
  // 组件里不写死像素；上下分栏改的是高度，仍是连续拖动。
  const [bands, setBands] = useState({ narrow: 312, wide: 560, switchPx: 24 });
  useLayoutEffect(() => {
    const el = panesRef.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const read = (name: string, fallback: number) => parseFloat(cs.getPropertyValue(name)) || fallback;
    const next = {
      narrow: read('--rules-w-narrow', 312),
      wide: read('--rules-w-wide', 560),
      switchPx: read('--rules-switch', 24),
    };
    setBands((prev) => (prev.narrow === next.narrow && prev.wide === next.wide && prev.switchPx === next.switchPx ? prev : next));
  }, [settings.uiStyle, ready]);

  // 分栏能给出的最大宽度决定宽档还成不成立：窗口 <1320 时只剩窄档，
  // 分隔条的 aria 上限与键盘切档都按这个值说话，不谎报一个拖不到的位置。
  const [panesW, setPanesW] = useState(0);
  useLayoutEffect(() => {
    const el = panesRef.current;
    if (!el) return;
    const sync = () => setPanesW(el.getBoundingClientRect().width);
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ready, narrow, compact]);
  const wideFits = compact || panesW <= 0 ? true : bands.wide <= panesW - MIN_MAIN_PANE + 0.5;

  const storedSize = layout.sizes?.[layout.view] ?? (sideView ? layout.side : layout.stack);
  // 旧版本存的是连续像素（312 / 320 / 600…），读的时候吸附到最近的一档，不迁移数据也不会出现中间宽度。
  const presetSize = sideView
    ? (storedSize ? snapBand(storedSize, bands) : bands.narrow)
    : clamp(storedSize || 320, 160, 720);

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

  /** 拖动分隔条在窄/宽两档之间切换；松手写进设置，重启后保留。上下分栏仍是连续调高度。 */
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
        // 两档：看指针位移的方向与距离，越过切换位移就整块换档，不存在中间宽度。
        // 按增量而不是绝对坐标：分隔槽宽度、外边距随皮肤变化，绝对坐标会把「抓住分隔条」本身算成一次换档。
        const delta = rulesFirst ? e.clientX - startX : startX - e.clientX;
        const wideFits = bands.wide <= rect.width - MIN_MAIN_PANE + 0.5;
        const fromWide = last >= bands.wide - 0.5;
        const towardWide = fromWide ? delta > -bands.switchPx : delta >= bands.switchPx;
        last = towardWide && wideFits ? bands.wide : bands.narrow;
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

  /** 双击分隔条回到窄档（当前视图的尺寸记录清掉，等价于「按皮肤默认宽度重新开始」）。 */
  const resetCurrentSize = () => {
    const sizes = { ...(layout.sizes ?? {}) };
    delete sizes[layout.view];
    setDragSize(null);
    // 旧版全局 side/stack 默认是 320；不清掉的话，升级用户点重置仍回连续像素，
    // 拿不到当前皮肤的窄档（HIG 312 / Fluent 320 / M3 306）。
    setLayout({ sizes, side: 0, stack: 0 });
  };

  /** 把某一档写进当前视图的尺寸记录：拖动松手、键盘切档都走这一条。 */
  const commitSize = (value: number) => {
    setDragSize(null);
    setLayout({ sizes: { ...layout.sizes, [layout.view]: Math.round(value) } });
  };

  /**
   * 键盘与拖动同权：左右分栏按方向键在窄/宽两档间切（Home 窄档、End 宽档），
   * 上下分栏按 ↑↓ 每次 8px 连续挪。方向键语义跟着分隔条走——
   * 文件列表在左时按 ← 才是「把分隔条往左推」，也就是规则链变宽。
   */
  const keyResize = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const panes = panesRef.current;
    if (!panes) return;
    const rect = panes.getBoundingClientRect();
    if (!sideView) {
      const dir = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
      if (!dir) return;
      event.preventDefault();
      const maxH = Math.max(180, Math.min(rect.height - 240, rect.height * 0.7));
      commitSize(clamp(Math.round(presetSize) + dir * 8, 180, maxH));
      return;
    }
    const canWide = bands.wide <= rect.width - MIN_MAIN_PANE + 0.5;
    const towardWide =
      event.key === 'End' ? true
        : event.key === 'Home' ? false
          : event.key === 'ArrowLeft' ? !rulesFirst
            : event.key === 'ArrowRight' ? rulesFirst
              : null;
    if (towardWide === null) return;
    event.preventDefault();
    commitSize(towardWide && canWide ? bands.wide : bands.narrow);
  };

  const splitter = (
    <div
      className="splitter"
      role="separator"
      tabIndex={0}
      aria-orientation={sideView ? 'vertical' : 'horizontal'}
      aria-label={sideView ? t('layout.resize') : t('layout.resizeHeight')}
      aria-valuenow={Math.round(presetSize)}
      aria-valuemin={sideView ? Math.round(bands.narrow) : 180}
      aria-valuemax={sideView ? Math.round(wideFits ? bands.wide : bands.narrow) : 720}
      title={sideView ? t('layout.resizeHint') : t('layout.resizeHeightHint')}
      data-testid="layout-splitter"
      data-band={sideView ? (presetSize >= bands.wide - 0.5 ? 'wide' : 'narrow') : undefined}
      onPointerDown={startResize}
      onKeyDown={keyResize}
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
      // 快捷键录制中：按键只由录制器接管（Esc 取消、组合键落值），全局快捷键一律让位
      if (state.shortcutRecording) return;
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
          else if (state.snapshotOpen) state.closeSnapshots();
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
          if (state.previewOpen) state.closePreview();
          else if (state.inspector.open) state.closeInspector();
          // 设置按用户要求只能由关闭按钮关闭：Esc 不再顺手把它关掉（本分支才是实际生效的 Esc 兜底，
          // 上面的 modalOpen 分支因 effect 依赖写死为 [] 而拿不到最新值，不能只改那里）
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * 主表在分栏时至少要留出的宽度：名称/位置/大小/时间/新名称/状态六列在 120px 位置列下约 706px，
 * 留出分隔条与滚动条余量后取 760px。规则链宽档（560）因此需要窗口 ≥1320 才放得下，
 * 放不下时两档退化成只有窄档，绝不让主表横向溢出（P1-17 的约束）。
 */
const MIN_MAIN_PANE = 760;

/** 把历史存下的连续像素宽度吸附到最近的一档（窄/宽），读旧数据也不用迁移。 */
function snapBand(value: number, bands: { narrow: number; wide: number }): number {
  const gapToNarrow = Math.abs(value - bands.narrow);
  const gapToWide = Math.abs(value - bands.wide);
  return gapToWide < gapToNarrow ? bands.wide : bands.narrow;
}
