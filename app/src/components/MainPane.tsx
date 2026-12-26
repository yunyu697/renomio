import { useEffect, useMemo, useRef, useState, useCallback, type CSSProperties, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { usePreview } from '../hooks/usePreview';
import { useVisibleRows } from '../hooks/useVisibleRows';
import { useListSelection } from '../hooks/useListSelection';
import { useRowDrag } from '../hooks/useRowDrag';
import { useMarquee } from '../hooks/useMarquee';
import { useListKeys } from '../hooks/useListKeys';
import { usePopoverDismiss } from '../hooks/usePopoverDismiss';
import { formatSize, formatTime, baseName } from '../lib/format';
import { edgeSpace } from '../lib/preview';
import { NameDiff } from './NameDiff';
import { fileKind, firstBrokenRule, ruleError } from '../lib/rules';
import { fitColumnWidth, type FitSpec } from '../lib/columnFit';
import { useTranslation } from '../i18n';
import type { ColumnKey, Entry, PreviewRow, RowStatus } from '../lib/types';
import { useApp } from '../store';
import { nextSort, type StatusFilter } from '../lib/order';
import { rangeIds } from '../lib/selection';
import { blankMenuItems, dispatchMenu, rowMenuItems, type MenuActions } from '../lib/menuModel';
import { Icon } from './Icon';
import { ExportItems } from './ExportItems';
import { Inspector } from './Inspector';
import { ContextMenu } from './ContextMenu';
import { revealRule } from './RulesPeek';

interface ColumnDef {
  key: ColumnKey;
  defaultCss: string;
}

/** 状态筛选：五项收成一个 24px 触发器 + 弹层，避免把五条 chip 摊在同一行（§1.16） */
const FILTER_OPTIONS: Array<{
  key: StatusFilter;
  labelKey: string;
  count: (counts: { total: number; conflict: number; warn: number; ready: number }, selected: number) => number;
}> = [
  { key: 'all', labelKey: 'main.all', count: (c) => c.total },
  { key: 'conflict', labelKey: 'main.conflict', count: (c) => c.conflict },
  { key: 'warn', labelKey: 'main.warn', count: (c) => c.warn },
  { key: 'changed', labelKey: 'main.changed', count: (c) => c.ready + c.warn + c.conflict },
  { key: 'checked', labelKey: 'main.checked', count: (_c, selected) => selected },
];

const COLUMN_DEFS: ColumnDef[] = [
  { key: 'name', defaultCss: 'minmax(168px, 1.15fr)' },
  { key: 'location', defaultCss: 'minmax(120px, .85fr)' },
  { key: 'size', defaultCss: '62px' },
  { key: 'modified', defaultCss: '92px' },
  { key: 'newName', defaultCss: 'minmax(168px, 1.15fr)' },
  { key: 'status', defaultCss: '96px' },
];

/** 窄窗时的列收敛：列顺序由用户决定，name 固定第一列；空间不足时从后往前收起。 */
/**
 * 默认列顺序按「判断一次改名要看什么」排：原名 → 新名 → 能不能执行。
 * 位置/大小/时间隔在中间会让眼睛横跨整屏对照，这三列放在判断链之后。
 * 已经自己拖过列序的用户不受影响（savedColumnOrder 优先）。
 */
const COLUMN_ORDER_DEFAULT: ColumnKey[] = ['name', 'newName', 'status', 'location', 'size', 'modified'];
/** 旧版的默认列序：与它完全一致说明用户从没拖过，直接按新默认排；动过的一律尊重原顺序。 */
const COLUMN_ORDER_LEGACY: ColumnKey[] = ['name', 'location', 'size', 'modified', 'newName', 'status'];
const COLUMN_MIN: Record<ColumnKey, number> = { name: 160, location: 120, size: 62, modified: 92, newName: 140, status: 90 };
/** 未设置自定义宽度时的弹性模板：文本列走 fr，数值/时间列定宽。 */
const COLUMN_FLEX: Record<ColumnKey, string> = {
  name: 'minmax(160px, 2fr)',
  location: 'minmax(346px, 1.2fr)',
  size: '62px',
  modified: '92px',
  newName: 'minmax(140px, 1.5fr)',
  status: '90px',
};

/** 自动列宽的上界与两侧非文本占位（勾选框 / 类型图标 / 状态点 / 内边距）。 */
const COLUMN_MAX: Record<ColumnKey, number> = {
  name: 440,
  location: 440,
  size: 96,
  modified: 132,
  newName: 440,
  status: 148,
};
const COLUMN_PAD: Record<ColumnKey, number> = {
  name: 56,
  location: 22,
  size: 26,
  modified: 22,
  newName: 28,
  status: 34,
};

const STATUS_CLASS: Record<RowStatus, string> = {
  ready: 's-pending',
  unchanged: 's-unchanged',
  conflict: 's-conflict',
  warn: 's-warn',
  invalid: 's-conflict',
  off: 's-skip',
};

const STATUS_KEY: Record<RowStatus, string> = {
  ready: 'row.ready',
  unchanged: 'row.unchanged',
  conflict: 'row.conflict',
  warn: 'row.warn',
  invalid: 'row.invalid',
  off: 'row.off',
};

/** 表头高度（与 app.css 的 .thead = row-h-md 32 一致），用于虚拟滚动定位。 */
const THEAD_H = 32;
/** 行高只取设计系统阶梯值：舒适 = touch(44)，紧凑 = md(32)；43/36 不在阶梯里（§1.15） */
const ROW_H_COMFORTABLE = 44;
const ROW_H_COMPACT = 32;
/** 超过该行数才启用虚拟滚动：小列表保持全量渲染，避免改变既有行为。 */
const VIRTUAL_THRESHOLD = 200;
/** 视窗外多渲染的行数，减少快速滚动时的空白。 */
const OVERSCAN = 8;

export function MainPane() {
  const { t } = useTranslation();
  const entries = useApp((s) => s.entries);
  const statusFilter = useApp((s) => s.statusFilter);
  const setStatusFilter = useApp((s) => s.setStatusFilter);
  const toggleSelect = useApp((s) => s.toggleSelect);
  const toggleSelectAll = useApp((s) => s.toggleSelectAll);
  const removeSelected = useApp((s) => s.removeSelected);
  const clearAll = useApp((s) => s.clearAll);
  const chooseFiles = useApp((s) => s.chooseFiles);
  const chooseFolder = useApp((s) => s.chooseFolder);
  const isDemo = useApp((s) => s.isDemo);
  const showToast = useApp((s) => s.showToast);
  const columns = useApp((s) => s.settings.columns);
  const savedColumnOrder = useApp((s) => s.settings.columnOrder);
  const columnWidths = useApp((s) => s.settings.columnWidths);
  const updateSettings = useApp((s) => s.updateSettings);
  const openMetadata = useApp((s) => s.openMetadata);
  const openMetaEditor = useApp((s) => s.openMetaEditor);
  const moveEntriesTo = useApp((s) => s.moveEntriesTo);
  const setSelected = useApp((s) => s.setSelected);
  const manualOrder = useApp((s) => s.manualOrder);
  const orderUndo = useApp((s) => s.orderUndo);
  const restoreAddedOrder = useApp((s) => s.restoreAddedOrder);
  const undoRestoreOrder = useApp((s) => s.undoRestoreOrder);
  // 「⋯」里的恢复顺序：与命令条旧实现同一判据——手动排过序、且条目还留着加入序号
  const undoing = !!orderUndo;
  const canRestore = !!manualOrder && entries.some((e) => e.addedSeq != null);
  const moveEntry = useApp((s) => s.moveEntry);
  const nameOverrides = useApp((s) => s.nameOverrides);
  const setNameOverride = useApp((s) => s.setNameOverride);
  const clearNameOverride = useApp((s) => s.clearNameOverride);
  const clipboard = useApp((s) => s.clipboard);
  const copyEntries = useApp((s) => s.copyEntries);
  const cutEntries = useApp((s) => s.cutEntries);
  const pasteEntries = useApp((s) => s.pasteEntries);
  const listSort = useApp((s) => s.listSort);
  const setSort = useApp((s) => s.setSort);
  const resetSort = useApp((s) => s.resetSort);
  const density = useApp((s) => s.settings.listDensity ?? 'comfortable');
  const onboardDismissed = useApp((s) => s.settings.onboardDismissed ?? false);
  const dismissOnboard = useApp((s) => s.dismissOnboard);
  const duplicates = useApp((s) => s.duplicates);
  const dupBusy = useApp((s) => s.dupBusy);
  const scanDuplicates = useApp((s) => s.scanDuplicates);
  const dedupeDuplicates = useApp((s) => s.dedupeDuplicates);
  const clearDuplicates = useApp((s) => s.clearDuplicates);
  const inspector = useApp((s) => s.inspector);
  const openInspector = useApp((s) => s.openInspector);
  const closeInspector = useApp((s) => s.closeInspector);
  const preview = usePreview();
  const rows = useVisibleRows();
  const rules = useApp((s) => s.rules);
  /**
   * 行内报错要能落到具体一条规则上：文案来自哪条规则，就点它跳到哪条。
   * 这里只认「第一条启用了但配置不合法的规则」，与预览里 badTemplate 的来源是同一个判断。
   */
  const brokenRule = useMemo(() => firstBrokenRule(rules), [rules]);
  const brokenRuleError = brokenRule ? ruleError(brokenRule) : null;
  const rowH = density === 'compact' ? ROW_H_COMPACT : ROW_H_COMFORTABLE;
  /** 列表行第二行：文件夹给类型，文件给大小 + 所在目录末级（设计稿的两行信息密度）。 */
  const rowSubline = (entry: Entry) => {
    if (entry.isDir) return t('type.folder');
    const folder = entry.parent.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '';
    return folder ? `${formatSize(entry.size)} · ${folder}` : formatSize(entry.size);
  };
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  /** 清空列表要二次确认：这是唯一会让人「列表空了」的动作 */
  const [clearOpen, setClearOpen] = useState(false);
  /**
   * 四处列表头浮层的收起：根节点包住触发器与面板（点外部收起、点触发器仍走自己的
   * toggle），触发器单独留引用，Esc 收起后把焦点还回去。
   */
  const filterRootRef = useRef<HTMLDivElement | null>(null);
  const filterTriggerRef = useRef<HTMLButtonElement | null>(null);
  const colRootRef = useRef<HTMLDivElement | null>(null);
  const colTriggerRef = useRef<HTMLButtonElement | null>(null);
  const moreRootRef = useRef<HTMLDivElement | null>(null);
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);
  const clearRootRef = useRef<HTMLDivElement | null>(null);
  const clearTriggerRef = useRef<HTMLButtonElement | null>(null);
  /** 检查器关闭后要把焦点还给这个开关：面板整块卸载时焦点会掉到 body，键盘用户就此丢掉位置 */
  const inspectorToggleRef = useRef<HTMLButtonElement | null>(null);
  const inspectorWasOpen = useRef(inspector.open);
  useEffect(() => {
    const wasOpen = inspectorWasOpen.current;
    inspectorWasOpen.current = inspector.open;
    // 只在焦点真的掉到 body 时才还位：同一下 Esc 可能先被列表头浮层用掉（它已经把焦点送回
    // 自己的触发器），这时候再抢过来，用户就会落到一个他没去过的地方
    if (!wasOpen || inspector.open || document.activeElement !== document.body) return;
    inspectorToggleRef.current?.focus({ preventScroll: true });
  }, [inspector.open]);
  const closeFilter = useCallback(() => setFilterOpen(false), []);
  const closeColMenu = useCallback(() => setColMenuOpen(false), []);
  const closeMore = useCallback(() => setMoreOpen(false), []);
  const closeClear = useCallback(() => setClearOpen(false), []);
  usePopoverDismiss(filterOpen, closeFilter, filterRootRef, filterTriggerRef);
  usePopoverDismiss(colMenuOpen, closeColMenu, colRootRef, colTriggerRef);
  usePopoverDismiss(moreOpen, closeMore, moreRootRef, moreTriggerRef);
  usePopoverDismiss(clearOpen, closeClear, clearRootRef, clearTriggerRef);
  const [dupExpanded, setDupExpanded] = useState(false);
  const [dragWidths, setDragWidths] = useState<Partial<Record<ColumnKey, number>>>({});
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; kind: 'row' | 'blank' } | null>(null);
  /** 列表可用宽度（随窗口/面板变化），用于窄窗收敛列。 */
  const [listWidth, setListWidth] = useState(0);
  const dragCol = useRef<ColumnKey | null>(null);
  /** 正在被拖走的列头：拖拽源列也要压暗，与规则卡同口径（1.6.9 只做了落点列） */
  const [draggingCol, setDraggingCol] = useState<ColumnKey | null>(null);
  const [dropCol, setDropCol] = useState<ColumnKey | null>(null);
  /** 正在被拖宽的那一列：拖动期间指针早就离开 7px 手柄，得靠这个状态把「还在拖」画出来 */
  const [resizingKey, setResizingKey] = useState<ColumnKey | null>(null);

  /** 补齐旧设置里没有列顺序的情况；name 永远第一列，列表才有可用语义。 */
  const columnOrder = useMemo(() => {
    const valid = new Set(COLUMN_DEFS.map((c) => c.key));
    // 与旧版默认完全一致 = 用户没动过列序，按新默认显示；变动过的一律保留用户自己的顺序
    const untouched = !savedColumnOrder
      || (savedColumnOrder.length === COLUMN_ORDER_LEGACY.length
        && savedColumnOrder.every((k, i) => k === COLUMN_ORDER_LEGACY[i]));
    const incoming = (untouched ? COLUMN_ORDER_DEFAULT : savedColumnOrder).filter((k) => valid.has(k));
    const rest = COLUMN_DEFS.map((c) => c.key).filter((k) => k !== 'name' && !incoming.includes(k));
    return ['name', ...incoming.filter((k) => k !== 'name'), ...rest] as ColumnKey[];
  }, [savedColumnOrder]);
  const orderedColumnDefs = columnOrder.map((key) => COLUMN_DEFS.find((c) => c.key === key)!).filter(Boolean);

  const visibleColumns = orderedColumnDefs.filter((c) => columns[c.key]);
  const widthOf = (key: ColumnKey) => dragWidths[key] ?? columnWidths[key];
  /** 表头/行两侧的内边距（`--ds-space-5` × 2）：算列宽预算时必须扣掉，否则会多算一列导致横向滚动条。 */
  const LIST_PAD = 24;

  /** 文本测量：借用行内单元格的计算字体算宽度，和列表里真正渲染的字号/字体保持一致。 */
  const measureCtx = useRef<CanvasRenderingContext2D | null>(null);
  const textWidth = (text: string): number => {
    if (!measureCtx.current) {
      measureCtx.current = document.createElement('canvas').getContext('2d');
    }
    const ctx = measureCtx.current;
    if (!ctx) return text.length * 9;
    const probe = document.querySelector('.trow .cell .txt, .trow .cell .dims, .trow .cell .new-name, .thead .th');
    const style = probe ? getComputedStyle(probe) : null;
    ctx.font = style
      ? `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      : '13px system-ui';
    return ctx.measureText(text).width;
  };

  /** 每列参与测量的样本：就是列表里真正显示的那串文本（含表头文案）。 */
  const columnSamples = (key: ColumnKey): string[] => {
    const header = t(`column.${key}`);
    switch (key) {
      case 'name':
        return [header, ...rows.map((r) => r.entry.name)];
      case 'location':
        return [header, ...rows.map((r) => r.entry.parent)];
      case 'size':
        return [header, ...rows.map((r) => (r.entry.isDir ? '—' : formatSize(r.entry.size)))];
      case 'modified':
        return [header, ...rows.map((r) => formatTime(r.entry.modified))];
      case 'newName':
        return [header, ...rows.map((r) => r.newName)];
      case 'status':
        return [header, ...rows.map((r) => t(STATUS_KEY[r.status]))];
      default:
        return [header];
    }
  };

  const fitSpec = (key: ColumnKey): FitSpec => ({
    min: COLUMN_MIN[key],
    max: COLUMN_MAX[key],
    pad: COLUMN_PAD[key],
  });

  /** 单列自适应（表头分隔线双击）。 */
  const fitColumn = (key: ColumnKey) => {
    if (!rows.length) {
      showToast('info', t('main.autoFitEmpty'));
      return;
    }
    setDragWidths((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    updateSettings({
      columnWidths: { ...columnWidths, [key]: fitColumnWidth(columnSamples(key), textWidth, fitSpec(key)) },
    });
  };

  /** 全部可见列一次自适应（列菜单「自动列宽」）。 */
  const fitAllColumns = () => {
    if (!rows.length) {
      showToast('info', t('main.autoFitEmpty'));
      return;
    }
    const next = { ...columnWidths };
    for (const key of shownKeys) next[key] = fitColumnWidth(columnSamples(key), textWidth, fitSpec(key));
    updateSettings({ columnWidths: next });
  };
  /** 先保证 name / newName / status 这三个判断改名结果必需的列，再按用户顺序补位置/大小/时间。 */
  const shownKeys = visibleColumns.map((c) => c.key);
  /** 行/表头的最小内容宽度：列放不下时由列表横向滚动，而不是把启用列直接藏掉。 */
  const contentWidth = 34 + LIST_PAD + shownKeys.reduce((sum, key) => {
    const width = widthOf(key);
    return sum + (width ? Math.max(60, width) : COLUMN_MIN[key]);
  }, 0);
  const cols = `34px ${shownKeys
    .map((key) => {
      const width = widthOf(key);
      const room = listWidth ? listWidth - 34 - LIST_PAD : 0;
      if (width && room >= Math.max(60, width)) return `minmax(0, ${Math.max(60, width)}px)`;
      if (key === 'name') return 'minmax(160px, 2fr)';
      if (key === 'location') return 'minmax(120px, .85fr)';
      if (key === 'newName') return 'minmax(140px, 1.5fr)';
      return COLUMN_FLEX[key];
    })
    .join(' ')}`;

  const toggleColumn = (key: ColumnKey) => {
    if (columns[key] && visibleColumns.length === 1) {
      showToast('info', t('main.keepOneColumn'));
      return;
    }
    updateSettings({ columns: { ...columns, [key]: !columns[key] } });
  };

  /** 调整列顺序（拖动表头或列菜单箭头都走这里）；name 固定第一列。 */
  const reorderColumn = (from: ColumnKey, to: ColumnKey) => {
    if (from === 'name' || to === 'name' || from === to) return;
    const current = columnOrder.filter((k) => k !== 'name');
    const fromIndex = current.indexOf(from);
    const toIndex = current.indexOf(to);
    if (fromIndex < 0 || toIndex < 0) return;
    current.splice(fromIndex, 1);
    current.splice(toIndex, 0, from);
    updateSettings({ columnOrder: ['name', ...current] });
  };

  const moveColumn = (key: ColumnKey, delta: -1 | 1) => {
    if (key === 'name') return;
    const current = columnOrder.filter((k) => k !== 'name');
    const idx = current.indexOf(key);
    const next = idx + delta;
    if (idx < 0 || next < 0 || next >= current.length) return;
    [current[idx], current[next]] = [current[next], current[idx]];
    updateSettings({ columnOrder: ['name', ...current] });
  };

  const beginResize = (key: ColumnKey, event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const header = event.currentTarget.parentElement as HTMLElement | null;
    if (!header) return;
    const startX = event.clientX;
    const startWidth = Math.max(60, Math.round(header.getBoundingClientRect().width));
    // 与行拖拽同口径：过程态落在 body 上（全窗光标 + 禁选），DOM 上给本列一个进行态标记
    setResizingKey(key);
    document.body.classList.add('col-resize-active');
    document.getSelection()?.removeAllRanges();
    const move = (ev: MouseEvent) => {
      const width = Math.max(60, Math.round(startWidth + ev.clientX - startX));
      setDragWidths((prev) => ({ ...prev, [key]: width }));
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      setResizingKey(null);
      document.body.classList.remove('col-resize-active');
      setDragWidths((prev) => {
        const width = prev[key];
        if (width) updateSettings({ columnWidths: { ...columnWidths, [key]: width } });
        return {};
      });
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const rowIds = useMemo(() => rows.map((row) => row.entry.id), [rows]);
  const selectedCount = entries.filter((e) => e.selected).length;
  const visibleSelectedCount = rows.filter((row) => row.entry.selected).length;
  const allOn = rows.length > 0 && visibleSelectedCount === rows.length;
  const selectedRows = rows.filter((row) => row.entry.selected);
  const selectedPaths = selectedRows.map((row) => row.entry.path);

  /** 同名（不同路径）标记：Windows 比较不区分大小写。 */
  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      if (entry.isDir) continue;
      const key = entry.name.toLocaleLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [entries]);

  const entryIndexOf = (id: string) => entries.findIndex((e) => e.id === id);

  const virtual = rows.length > VIRTUAL_THRESHOLD;
  const tableRef = useRef<HTMLDivElement>(null);
  const tableRoRef = useRef<ResizeObserver | null>(null);
  const [view, setView] = useState({ top: 0, height: 640 });

  /** 用回调 ref 观察列表宽度：列表在空态/页面切换时可能晚于挂载出现，effect 只跑一次会漏挂。 */
  const observeTable = useCallback((el: HTMLDivElement | null) => {
    tableRef.current = el;
    tableRoRef.current?.disconnect();
    tableRoRef.current = null;
    if (!el) return;
    const sync = () => setListWidth((prev) => (prev === el.clientWidth ? prev : el.clientWidth));
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    tableRoRef.current = observer;
  }, []);

  useEffect(() => {
    if (!virtual) return;
    const el = tableRef.current;
    if (!el) return;
    const sync = () => {
      const next = { top: el.scrollTop, height: el.clientHeight };
      setView((prev) => (prev.top === next.top && prev.height === next.height ? prev : next));
    };
    sync();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync);
    observer?.observe(el);
    window.addEventListener('resize', sync);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [virtual, entries.length]);

  /** 可见窗口 = 滚动位置换算的行号区间（表头 sticky，占位从表头下方算起）。 */
  const firstVisible = virtual
    ? Math.max(0, Math.floor((view.top - THEAD_H) / rowH) - OVERSCAN)
    : 0;
  const lastVisible = virtual
    ? Math.min(rows.length, Math.ceil((view.top - THEAD_H + view.height) / rowH) + OVERSCAN)
    : rows.length;
  const visibleRows = virtual ? rows.slice(firstVisible, lastVisible) : rows;
  const padTop = firstVisible * rowH;
  const padBottom = (rows.length - lastVisible) * rowH;

  const toggleSort = (key: 'name' | 'modified' | 'size') => setSort(nextSort(listSort, key));

  const selection = useListSelection(rowIds);
  const pressRef = useRef<string | null>(null);

  const reveal = useCallback(
    (path: string) => {
      if (isDemo) return;
      void import('../lib/bridge').then(({ revealPath }) => revealPath(path).catch(() => undefined));
    },
    [isDemo],
  );

  const startRename = useCallback(
    (row: PreviewRow) => {
      setRenaming({ id: row.entry.id, value: nameOverrides[row.entry.path] ?? row.entry.name });
    },
    [nameOverrides],
  );

  /** 行内快捷键：Space 勾选、F2 改名、Delete 移除选中；输入框 / 输入法组字期间一律放行。 */
  const onRowKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, row: PreviewRow) => {
    const target = event.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      toggleSelect(row.entry.id);
    } else if (event.key === 'F2') {
      event.preventDefault();
      event.stopPropagation();
      startRename(row);
    } else if (event.key === 'Delete') {
      event.preventDefault();
      event.stopPropagation();
      if (!row.entry.selected) toggleSelect(row.entry.id);
      removeSelected();
    }
  };

  /** 落下：先把可见落点换算成真实插入位，再清掉视图排序回到手动顺序。 */
  const handleDrop = (ids: string[], slot: number) => {
    const beforeId = rows[slot]?.entry.id ?? null;
    const wasSorted = listSort.key !== 'none';
    const moved = moveEntriesTo(ids, beforeId);
    // 排序只是视图：一旦拖动落下就先回到手动顺序，落点按真实插入位生效
    if (wasSorted) resetSort();
    if (!moved.length) {
      if (wasSorted) showToast('info', t('list.sortCleared'));
      return;
    }
    if (wasSorted) {
      showToast('info', t('list.sortCleared'));
      return;
    }
    if (moved.length > 1) {
      showToast('info', t('list.blockMoved', { count: moved.length }));
      return;
    }
    const row = rows.find((item) => item.entry.id === moved[0]);
    showToast('info', t('toast.orderMoved', { name: row?.entry.name ?? '', index: entryIndexOf(moved[0]) + 1 }));
  };

  const dragApi = useRowDrag({
    containerRef: tableRef,
    rowIds,
    rowHeight: rowH,
    headHeight: THEAD_H,
    onDrop: handleDrop,
    onPlainClick: (id) => {
      if (pressRef.current !== id) return;
      pressRef.current = null;
      selection.only(id);
    },
  });

  const marqueeBase = useRef<string[]>([]);
  const marquee = useMarquee({
    containerRef: tableRef,
    onSelect: (ids, additive) => {
      if (!additive) {
        setSelected(ids);
        return;
      }
      setSelected([...new Set([...marqueeBase.current, ...ids])]);
    },
  });

  const beginMarquee = (event: React.PointerEvent) => {
    marqueeBase.current = rows.filter((row) => row.entry.selected).map((row) => row.entry.id);
    marquee.begin(event);
  };

  /** 行上按下：可能是一次点选，也可能进入拖拽；绝不能变成框选。
   *  行体拖动只移动按下的这一行；要整块移动多选，必须从行首拖动手柄开始。 */
  const beginRowPress = (event: React.PointerEvent, row: PreviewRow, fromHandle = false) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    tableRef.current?.focus({ preventScroll: true });
    const id = row.entry.id;
    const selectedSet = new Set(selectedRows.map((item) => item.entry.id));
    let ids: string[];

    if (event.shiftKey) {
      const anchor = selection.anchorId;
      ids = anchor ? rangeIds(rowIds, anchor, id) : [id];
      selection.extendTo(id);
    } else if (event.ctrlKey || event.metaKey) {
      ids = row.entry.selected
        ? rowIds.filter((item) => item !== id && selectedSet.has(item))
        : rowIds.filter((item) => item === id || selectedSet.has(item));
      selection.toggle(id);
    } else if (!row.entry.selected) {
      selection.only(id);
      ids = [id];
      pressRef.current = id;
    } else if (fromHandle && selectedCount > 1) {
      // 只有从行首手柄起拖才整块移动，且保留多选直到落点
      selection.focus(id);
      ids = selectedRows.map((item) => item.entry.id);
      pressRef.current = id;
    } else {
      // 直接拖行体：立即收敛为单行，避免多选状态下把整块拖走、插入线只能落在块两端
      selection.only(id);
      ids = [id];
      pressRef.current = id;
    }
    dragApi.begin(event, id, ids.filter((item) => rowIds.includes(item)));
  };

  useEffect(() => {
    if (!selection.focusId) return;
    const table = tableRef.current;
    if (!table) return;
    const el = table.querySelector<HTMLElement>(`[data-id="${selection.focusId}"]`);
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
      return;
    }
    // 虚拟滚动下行可能还没渲染（Home/End、跨页跳转）：按索引直接算滚动位置
    const index = rowIds.indexOf(selection.focusId);
    if (index < 0) return;
    const top = THEAD_H + index * rowH;
    if (top < table.scrollTop + THEAD_H) table.scrollTop = Math.max(0, top - THEAD_H);
    else if (top + rowH > table.scrollTop + table.clientHeight) table.scrollTop = top + rowH - table.clientHeight;
  }, [selection.focusId, rowIds, rowH]);

  const focusedRow = rows.find((row) => row.entry.id === selection.focusId) ?? selectedRows[0] ?? null;

  const onListKeyDown = useListKeys({
    onMove: selection.move,
    // Alt+↑/↓ 换序：只调顺序不改选中位，焦点因此留在同一行（此前这条路被普通移动吃掉，顺序不动却把焦点挪走了）
    onMoveEntry: (delta) => {
      // 焦点行的来源有两处：选择模型里的 focusId，以及行 DOM 已拿到焦点但模型还没同步的情况（Tab/程序聚焦）
      const active = document.activeElement as HTMLElement | null;
      const fromDom = active?.closest?.('.trow')?.getAttribute('data-id') ?? null;
      const id = fromDom ?? selection.focusId;
      if (!id) return;
      moveEntry(id, delta);
      if (selection.focusId !== id) selection.focus(id);
      // 行被重排后 DOM 焦点会先丢再插，补一次，保证连按 Alt+↑/↓ 有承接
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`.trow[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      });
    },
    onEdge: selection.edge,
    onToggle: () => {
      if (selection.focusId) toggleSelect(selection.focusId);
    },
    onOpen: () => {
      if (focusedRow) reveal(focusedRow.entry.path);
    },
    onRename: () => {
      if (focusedRow) startRename(focusedRow);
    },
    onDelete: removeSelected,
    onSelectAll: selection.selectAll,
    onClear: selection.clear,
  });

  const menuActions: MenuActions = {
    open: () => {
      if (focusedRow) reveal(focusedRow.entry.path);
    },
    reveal: () => {
      if (focusedRow) reveal(focusedRow.entry.path);
    },
    rename: () => {
      const row = selectedRows[0] ?? focusedRow;
      if (row) startRename(row);
    },
    revertName: () => {
      for (const row of selectedRows) clearNameOverride(row.entry.path);
    },
    copy: () => copyEntries(selectedPaths),
    cut: () => cutEntries(selectedPaths),
    paste: pasteEntries,
    remove: removeSelected,
    details: () => {
      if (selectedRows.length === 1) {
        void openMetadata(selectedRows[0].entry);
        return;
      }
      const targets = selectedRows.filter((row) => !row.entry.isDir).map((row) => row.entry.path);
      if (!targets.length) {
        showToast('info', t('toast.needChecked'));
        return;
      }
      openMetaEditor(targets);
    },
    selectAll: selection.selectAll,
    deselect: selection.clear,
    refresh: () => window.dispatchEvent(new CustomEvent('rename:refresh')),
    clearList: () => setClearOpen(true),
    sortBy: (key) => setSort(nextSort(listSort, key)),
    sortManual: resetSort,
    setDensity: (value) => updateSettings({ listDensity: value }),
    moveUp: () => {
      const row = selectedRows[0] ?? focusedRow;
      if (row) moveEntry(row.entry.id, -1);
    },
    moveDown: () => {
      const row = selectedRows[0] ?? focusedRow;
      if (row) moveEntry(row.entry.id, 1);
    },
  };

  const menuState = {
    multi: selectedCount > 1,
    anyOverride: selectedRows.some((row) => row.entry.path in nameOverrides),
    canPaste: !!clipboard?.entries.length,
    hasEntries: entries.length > 0,
    density,
    sort: listSort,
  };
  const menuItems = menu
    ? menu.kind === 'row'
      ? rowMenuItems(menuState)
      : blankMenuItems(menuState)
    : [];

  const openRowMenu = (event: ReactMouseEvent, row: PreviewRow) => {
    event.preventDefault();
    event.stopPropagation();
    if (!row.entry.selected) selection.only(row.entry.id);
    else selection.focus(row.entry.id);
    setMenu({ x: event.clientX, y: event.clientY, kind: 'row' });
  };

  const commitRename = () => {
    if (!renaming) return;
    const row = rows.find((item) => item.entry.id === renaming.id);
    const value = renaming.value;
    setRenaming(null);
    if (row) setNameOverride(row.entry.path, value);
  };

  const selectedFiles = entries.filter((e) => e.selected && !e.isDir).length;

  /** 页头动作：清空列表、检查器开关。列表非空时与筛选、列设置合并到同一条 44px 面板头。 */
  const pageActions = (
    <div className="page-actions">
      <div className="clear-wrap" ref={clearRootRef}>
        <button
          className="btn btn-ghost clear-btn"
          type="button"
          data-testid="clear-all"
          ref={clearTriggerRef}
          disabled={!entries.length}
          aria-expanded={clearOpen}
          title={t('main.clearHint')}
          onClick={() => setClearOpen((open) => !open)}
        >
          <Icon name="trash" size={12} />{t('main.clear')}
        </button>
        {clearOpen && (
          <div className="popover clear-confirm" data-testid="clear-confirm">
            <p>{t('main.clearConfirm', { count: entries.length })}</p>
            <div className="clear-confirm-foot">
              <button className="btn btn-ghost clear-btn" type="button" data-testid="clear-cancel" onClick={() => setClearOpen(false)}>
                {t('common.cancel')}
              </button>
              <button
                className="btn btn-danger-soft clear-btn"
                type="button"
                data-testid="clear-ok"
                onClick={() => { setClearOpen(false); clearAll(); }}
              >
                {t('main.clear')}
              </button>
            </div>
          </div>
        )}
      </div>
      <button
        className={`mini${inspector.open ? ' on' : ''}`}
        type="button"
        data-testid="inspector-toggle"
        ref={inspectorToggleRef}
        aria-expanded={inspector.open}
        /* 检查器没开时 id="inspector-panel" 不在树上：此时不写 aria-controls，否则是指向空处的悬空引用 */
        aria-controls={inspector.open ? 'inspector-panel' : undefined}
        title={t('inspector.toggleHint')}
        onClick={() => (inspector.open ? closeInspector() : openInspector())}
      >
        <Icon name="grid" size={12} />
        {t('inspector.title')}
        <span className="num" data-testid="inspector-toggle-count">{selectedFiles}</span>
      </button>
    </div>
  );

  return (
    <section className="main">
      {/* 列表头合并页头：44px 一条，标题 13px；筛选与列设置都在同一行，不再额外占一条横带 */}
      <div className="list-head">
        <div className="page-head list-title">
          <h1>{t('tabFull.rename')}</h1>
          {/* 对象数 / 可执行数是一对数：窄窗只收掉「N 个对象」，可执行数必须一直可见——
              它是用户判断能不能动手的唯一计数。 */}
          <span className="list-stats" data-testid="list-stats">
            <span className="ls-total">{t('status.objects', { count: preview.counts.total })}<i>·</i></span>
            <span className="ls-ready">{preview.counts.ready} {t('row.ready')}</span>
          </span>
        </div>
        <div className="list-filters">
          <div className="filter-wrap" ref={filterRootRef}>
            <button
              className={`mini filter-trigger${statusFilter === 'all' ? '' : ' on'}`}
              type="button"
              data-testid="status-filter"
              ref={filterTriggerRef}
              aria-expanded={filterOpen}
              onClick={() => setFilterOpen((open) => !open)}
            >
              {t(FILTER_OPTIONS.find((o) => o.key === statusFilter)!.labelKey)}
              <Icon name="chevron-down" size={12} />
            </button>
            {filterOpen && (
              <div className="popover filter-menu" data-testid="status-filter-menu">
                {FILTER_OPTIONS.map((option) => (
                  <button
                    key={option.key}
                    className={`mini filter-item${statusFilter === option.key ? ' on' : ''}`}
                    type="button"
                    data-testid={`status-filter-${option.key}`}
                    onClick={() => { setStatusFilter(option.key); setFilterOpen(false); }}
                  >
                    {t(option.labelKey)}
                    <span className="num">{option.count(preview.counts, selectedCount)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {manualOrder && (
            <span className="mini on" data-testid="manual-order-chip" title={t('list.orderHint')}>
              <Icon name="drag" />{t('list.manualOrder')}
            </span>
          )}
          {listSort.key !== 'none' && (
            <>
              <span className="mini on" data-testid="sort-chip" title={t('list.sortOnlyView')}>
                <Icon name="sort" />{t('list.viewSorted')}
              </span>
              <button className="mini" type="button" data-testid="sort-reset" title={t('menu.sortManual')} onClick={resetSort}>
                <Icon name="undo" />
              </button>
            </>
          )}
        </div>
        <div className="list-actions">
          <button className="mini" type="button" data-testid="edit-meta" onClick={() => {
            const targets = entries.filter((e) => !e.isDir && e.selected).map((e) => e.path);
            if (!targets.length) {
              showToast('info', t('toast.needChecked'));
              return;
            }
            openMetaEditor(targets);
          }} title={t('meta.editSubtitle')}>
            <Icon name="tag" />{t('meta.editAction')}
          </button>
          <div className="col-wrap" ref={colRootRef}>
            <button
              type="button"
              className={`mini icon-mini ${colMenuOpen ? 'on' : ''}`}
              title={t('main.columnsHint')}
              aria-label={t('main.columnsHint')}
              aria-expanded={colMenuOpen}
              data-testid="col-settings"
              ref={colTriggerRef}
              onClick={() => setColMenuOpen((open) => !open)}
            >
              <Icon name="columns" />
            </button>
            {colMenuOpen && (
              <div className="popover col-menu" data-testid="col-menu">
                <div className="col-menu-head">{t('main.columnsHint')}</div>
                {orderedColumnDefs.map((def, index) => (
                  <div className="col-item" key={def.key}>
                    <label>
                      <input
                        type="checkbox"
                        checked={columns[def.key]}
                        data-testid={`col-toggle-${def.key}`}
                        onChange={() => toggleColumn(def.key)}
                      />
                      {t(`column.${def.key}`)}
                    </label>
                    {def.key !== 'name' && (
                      <span className="col-move">
                        <button
                          type="button"
                          className="btn-icon"
                          data-testid={`col-up-${def.key}`}
                          title={t('rules.up')}
                          disabled={index <= 1}
                          onClick={() => moveColumn(def.key, -1)}
                        >
                          <Icon name="arrow-up" size={11} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          data-testid={`col-down-${def.key}`}
                          title={t('rules.down')}
                          disabled={index >= orderedColumnDefs.length - 1}
                          onClick={() => moveColumn(def.key, 1)}
                        >
                          <Icon name="arrow-down" size={11} />
                        </button>
                      </span>
                    )}
                  </div>
                ))}
                <button
                  className="col-reset"
                  type="button"
                  data-testid="col-autofit"
                  onClick={fitAllColumns}
                >
                  {t('main.autoFitColumns')}
                </button>
                <button
                  className="col-reset"
                  type="button"
                  data-testid="col-reset"
                  onClick={() => updateSettings({ columnWidths: {} })}
                >
                  {t('main.resetWidths')}
                </button>
              </div>
            )}
          </div>
          <div className="more-wrap" ref={moreRootRef}>
            <button
              className={`mini icon-mini ${moreOpen ? 'on' : ''}`}
              type="button"
              data-testid="more-actions"
              ref={moreTriggerRef}
              title={t('main.more')}
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((open) => !open)}
            >
              <Icon name="more" />
            </button>
            {moreOpen && (
              <div className="popover more-menu" data-testid="more-menu">
                <button className="mini" type="button" data-testid="dup-scan" onClick={() => {
                  setMoreOpen(false);
                  if (dupBusy) return;
                  void scanDuplicates().then(() => {
                    const report = useApp.getState().duplicates;
                    if (!report?.groups.length) showToast('info', t('dup.none'));
                  }).catch(() => undefined);
                }}>
                  <Icon name="layers" />{dupBusy ? t('dup.busy') : t('dup.scan')}
                </button>
                <button className="mini" type="button" data-testid="remove-selected" onClick={() => { setMoreOpen(false); removeSelected(); }}>
                  <Icon name="minus" />{t('main.removeSelected')}
                </button>
                {/* 命令条上的批次组与 IO 组在三套皮肤里都是 display:none，这里补上它们真正
                    没有别处可替代的两项：恢复加入顺序、导出清单（CSV / Excel / HTML / TSV）。
                    撤销另有底栏「撤销上次」，刷新另有右键「刷新」，不在这里重复。 */}
                <div className="more-sep" />
                <button
                  className="mini"
                  type="button"
                  data-testid="restore-order"
                  disabled={!undoing && !canRestore}
                  title={undoing ? t('toolbar.undoRestoreHint') : t('toolbar.restoreOrderHint')}
                  onClick={() => {
                    setMoreOpen(false);
                    if (undoing) undoRestoreOrder();
                    else restoreAddedOrder();
                  }}
                >
                  <Icon name={undoing ? 'undo' : 'sort'} />
                  {undoing ? t('toolbar.undoRestore') : t('toolbar.restoreOrder')}
                </button>
                <div className="more-sep" />
                <ExportItems onDone={() => setMoreOpen(false)} />
              </div>
            )}
          </div>
          {pageActions}
        </div>
      </div>

      {duplicates && duplicates.groups.length > 0 && (
        <div className="dup-panel" data-testid="dup-panel" data-expanded={dupExpanded ? 'true' : 'false'}>
          <div className="dup-head">
            <button
              className="dup-toggle"
              type="button"
              data-testid="dup-toggle"
              aria-expanded={dupExpanded}
              title={t('dup.title')}
              onClick={() => setDupExpanded((value) => !value)}
            >
              <Icon name={dupExpanded ? 'chevron-down' : 'chevron-right'} size={13} />
            </button>
            <Icon name="layers" size={13} />
            <strong>{t('dup.title')}</strong>
            <span className="dup-sub">{t('dup.subtitle')}</span>
            {/* 去重只从列表移除、不动磁盘，图标沿用「移除选中」的减号，不用垃圾桶 */}
            <button className="mini" type="button" data-testid="dup-dedupe" onClick={dedupeDuplicates}>
              <Icon name="minus" size={12} />{t('dup.keepFirst')}
            </button>
            <button className="mini" type="button" data-testid="dup-close" onClick={clearDuplicates}>
              {t('dup.close')}
            </button>
          </div>
          {dupExpanded && duplicates.groups.map((group, index) => (
            <div className="dup-group" key={`${group.hash}-${index}`} data-testid={`dup-group-${index}`}>
              <span className="dup-group-title">
                {t('dup.group', { index: index + 1, size: formatSize(group.size), count: group.paths.length })}
              </span>
              <ul>
                {group.paths.map((path) => (
                  <li key={path} title={path}>{baseName(path)}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <div
        className={`table ${dragApi.drag ? 'dragging-rows' : ''}`}
        role="table"
        // 位置语义：role=table 下 aria-posinset 无效，行序用 aria-rowindex/aria-rowcount 表达。
        // 计数含表头行（ARIA 规定表头行也是行），所以数据行从 2 起；虚拟滚动裁掉的行仍是真实行号。
        aria-rowcount={visibleRows.length + 1}
        // 列同理：列可在列菜单里开关，列数必须从启用列派生，写死常量一开关就失真。
        aria-colcount={shownKeys.length + 1}
        data-testid="file-table"
        data-total={rows.length}
        data-virtual={virtual ? '1' : '0'}
        data-listw={listWidth}
        data-shown={shownKeys.length}
        data-sort={listSort.key}
        data-sort-dir={listSort.dir}
        data-density={density}
        tabIndex={0}
        ref={observeTable}
        onKeyDown={onListKeyDown}
        onPointerDown={beginMarquee}
        onContextMenu={(event) => {
          const target = event.target as HTMLElement;
          if (target.closest('.thead') || target.closest('.trow')) return;
          event.preventDefault();
          setMenu({ x: event.clientX, y: event.clientY, kind: 'blank' });
        }}
        onScroll={(event) => {
          if (!virtual) return;
          const el = event.currentTarget;
          setView((prev) =>
            prev.top === el.scrollTop && prev.height === el.clientHeight
              ? prev
              : { top: el.scrollTop, height: el.clientHeight },
          );
        }}
        style={{ ['--cols' as string]: cols, ['--row-h' as string]: `${rowH}px`, ['--table-min-w' as string]: `${contentWidth}px` } as CSSProperties}
      >
        <div className="thead" role="row" aria-rowindex={1}>
          <div className="th" role="columnheader" aria-colindex={1}>
            <span
              className={`checkbox ${allOn ? 'on' : visibleSelectedCount ? 'partial' : ''}`}
              role="checkbox"
              aria-checked={allOn ? 'true' : visibleSelectedCount ? 'mixed' : 'false'}
              aria-label={t('main.selectAll')}
              onClick={() => toggleSelectAll(rowIds)}
              title={t('main.selectAll')}
            >
              {allOn && <Icon name="check" size={10} />}
              {!allOn && visibleSelectedCount > 0 && <Icon name="minus" size={10} />}
            </span>
          </div>
          {shownKeys.map((key, keyIndex) => {
            const common = {
              role: 'columnheader' as const,
              // 1 是勾选/拖拽列，数据列从 2 起；同一份列序同时给表头与单元格用。
              'aria-colindex': keyIndex + 2,
              // 排序是纯视图变化，不写进 aria-sort 读屏就不知道按哪列、升还是降。
              'aria-sort': (key === 'name' || key === 'size' || key === 'modified'
                ? (listSort.key === key ? (listSort.dir === 1 ? 'ascending' : 'descending') : 'none')
                : undefined) as 'none' | 'ascending' | 'descending' | undefined,
              'data-col': key,
              draggable: key !== 'name',
              'data-dragging': draggingCol === key ? 'true' : undefined,
              onDragStart: () => { dragCol.current = key; setDraggingCol(key); },
              onDragEnd: () => { dragCol.current = null; setDraggingCol(null); setDropCol(null); },
              onDragOver: (event: ReactDragEvent<HTMLDivElement>) => {
                if (key === 'name') return;
                event.preventDefault();
                setDropCol(key);
              },
              onDragLeave: () => { if (dropCol === key) setDropCol(null); },
              onDrop: (event: ReactDragEvent<HTMLDivElement>) => {
                event.preventDefault();
                const from = dragCol.current;
                dragCol.current = null;
                setDraggingCol(null);
                setDropCol(null);
                if (from) reorderColumn(from, key);
              },
            };
            const cls = `th ${key === 'name' || key === 'modified' || key === 'size' ? 'sortable' : ''} resizable ${resizingKey === key ? 'resizing' : ''} ${dropCol === key ? 'col-drop' : ''}`;
            if (key === 'name') {
              return (
                <div key={key} className={cls} onClick={() => toggleSort('name')} {...common}>
                  {t('column.name')} <Icon name={listSort.key === 'name' ? (listSort.dir === -1 ? 'chevron-up' : 'chevron-down') : 'sort'} size={11} />
                  <span className="col-grip" data-testid="col-grip-name" onMouseDown={(e) => beginResize('name', e)} onDoubleClick={() => fitColumn('name')} />
                </div>
              );
            }
            if (key === 'location') {
              return (
                <div key={key} className={cls} {...common}>
                  {t('column.location')}<span className="col-grip" data-testid="col-grip-location" onMouseDown={(e) => beginResize('location', e)} onDoubleClick={() => fitColumn('location')} />
                </div>
              );
            }
            if (key === 'size') {
              return (
                <div key={key} className={cls} style={{ justifyContent: 'flex-end' }} onClick={() => toggleSort('size')} {...common}>
                  {t('column.size')}<span className="col-grip" data-testid="col-grip-size" onMouseDown={(e) => beginResize('size', e)} onDoubleClick={() => fitColumn('size')} />
                </div>
              );
            }
            if (key === 'modified') {
              return (
                <div key={key} className={cls} onClick={() => toggleSort('modified')} {...common}>
                  {t('column.modified')} <Icon name={listSort.key === 'modified' ? (listSort.dir === -1 ? 'chevron-up' : 'chevron-down') : 'sort'} size={11} />
                  <span className="col-grip" data-testid="col-grip-modified" onMouseDown={(e) => beginResize('modified', e)} onDoubleClick={() => fitColumn('modified')} />
                </div>
              );
            }
            if (key === 'newName') {
              return (
                <div key={key} className={cls} {...common}>
                  {t('column.newName')}<span className="col-grip" data-testid="col-grip-newName" onMouseDown={(e) => beginResize('newName', e)} onDoubleClick={() => fitColumn('newName')} />
                </div>
              );
            }
            return (
              <div key={key} className={cls} {...common}>
                {t('column.status')}<span className="col-grip" data-testid="col-grip-status" onMouseDown={(e) => beginResize('status', e)} onDoubleClick={() => fitColumn('status')} />
              </div>
            );
          })}
        </div>

        <div className="tbody" data-testid="file-tbody">
          {!entries.length && (
            <div className="empty-state table-empty" data-testid="table-empty">
              <div className="empty-mark"><Icon name="folder-plus" size={30} /></div>
              <h3>{t('main.emptyTitle')}</h3>
              {!onboardDismissed && (
                <ol className="onboard-steps" data-testid="onboard-steps">
                  <li>
                    <span className="step-n">1</span>
                    <span className="step-body">
                      <b>{t('onboard.step1')}</b>
                      <i>{t('onboard.step1Desc')}</i>
                    </span>
                  </li>
                  <li>
                    <span className="step-n">2</span>
                    <span className="step-body">
                      <b>{t('onboard.step2')}</b>
                      <i>{t('onboard.step2Desc')}</i>
                    </span>
                  </li>
                  <li>
                    <span className="step-n">3</span>
                    <span className="step-body">
                      <b>{t('onboard.step3')}</b>
                      <i>{t('onboard.step3Desc')}</i>
                    </span>
                  </li>
                </ol>
              )}
              <div className="empty-actions">
                <button className="btn btn-primary" type="button" onClick={() => void chooseFiles()}>
                  <Icon name="file-plus" />{t('toolbar.addFiles')}
                </button>
                <button className="btn btn-soft" type="button" onClick={() => void chooseFolder()}>
                  <Icon name="folder-plus" />{t('toolbar.addFolder')}
                </button>
                {isDemo && (
                  <button className="btn btn-ghost" type="button" onClick={() => showToast('info', t('main.demoLoaded'))}>
                    {t('main.demoSample')}
                  </button>
                )}
              </div>
              {!onboardDismissed && (
                <button className="empty-dismiss" type="button" data-testid="onboard-dismiss" onClick={dismissOnboard}>
                  {t('onboard.dismiss')}
                </button>
              )}
            </div>
          )}
          {padTop > 0 && <div className="row-pad" style={{ height: padTop }} aria-hidden="true" />}

          {visibleRows.map((row, rowIndex) => {
            const kind = fileKind(row.entry.name, row.entry.isDir);
            const changed = row.newName !== row.entry.name;
            const entryIdx = entryIndexOf(row.entry.id);
            const isDupName = !row.entry.isDir
              && (duplicateNames.get(row.entry.name.toLocaleLowerCase()) ?? 0) > 1;
            const override = nameOverrides[row.entry.path];
            const isDragged = !!dragApi.drag && dragApi.drag.ids.includes(row.entry.id);
            return (
              <div
                className={`trow ${row.entry.selected ? 'selected' : ''} ${selection.focusId === row.entry.id ? 'focused' : ''} ${row.status === 'unchanged' ? 'unchanged' : ''} ${isDragged ? 'dragging-row' : ''}`}
                key={row.entry.id}
                role="row"
                aria-rowindex={rowIndex + 2}
                tabIndex={selection.focusId === row.entry.id ? 0 : -1}
                aria-keyshortcuts="Space F2 Delete Alt+ArrowUp Alt+ArrowDown"
                data-id={row.entry.id}
                data-index={entryIdx}
                data-size={row.entry.size}
                onKeyDown={(event) => onRowKeyDown(event, row)}
                onPointerDown={(event) => {
                  // 键盘快捷键要有焦点落点：按下即把焦点收到行上（输入框 / 勾选框自己会拦下）
                  event.currentTarget.focus({ preventScroll: true });
                  beginRowPress(event, row);
                }}
                onDoubleClick={() => {
                  if (Date.now() - dragApi.droppedAt.current < 300) return;
                  reveal(row.entry.path);
                }}
                onContextMenu={(event) => openRowMenu(event, row)}
              >
                <div className="cell drag-cell" role="cell" aria-colindex={1}>
                  <span
                    className="drag-handle"
                    data-testid={`row-handle-${entryIdx}`}
                    title={t('list.dragHint')}
                    onPointerDown={(event) => beginRowPress(event, row, true)}
                  >
                    <Icon name="drag" size={10} />
                  </span>
                  <span
                    className={`checkbox ${row.entry.selected ? 'on' : ''}`}
                    role="checkbox"
                    aria-checked={row.entry.selected}
                    // A-85：行复选框过去只有 role + aria-checked，读屏念「复选框 未选中」不知道是哪一行，
                    // 一条列表十几行时按「复选框」跳转完全分不清。名字里带上该行的文件名。
                    aria-label={t('list.selectRow', { name: row.entry.name })}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => toggleSelect(row.entry.id)}
                  >
                    {row.entry.selected && <Icon name="check" size={10} />}
                  </span>
                </div>
                {shownKeys.map((key, keyIndex) => {
                  if (key === 'name') {
                    return (
                      <div className="cell name-cell" key={key} role="cell" aria-colindex={keyIndex + 2}>
                        <span className={`file-ico ${kind}`} aria-hidden="true">
                          {row.entry.isDir
                            ? <Icon name="folder" />
                            : <span className="file-ext">{(row.entry.name.split('.').pop() || 'FILE').toUpperCase().slice(0, 4)}</span>}
                        </span>
                        {renaming?.id === row.entry.id ? (
                          <span className="name-stack">
                            <input
                              className="rename-input"
                              data-testid={`rename-input-${entryIdx}`}
                              aria-label={t('list.renameAria', { name: row.entry.name })}
                              autoFocus
                              value={renaming.value}
                              onFocus={(event) => event.currentTarget.select()}
                              onChange={(event) => setRenaming({ id: row.entry.id, value: event.target.value })}
                              onPointerDown={(event) => event.stopPropagation()}
                              onBlur={commitRename}
                              onKeyDown={(event) => {
                                event.stopPropagation();
                                if (event.key === 'Enter') {
                                  event.preventDefault();
                                  commitRename();
                                } else if (event.key === 'Escape') {
                                  event.preventDefault();
                                  setRenaming(null);
                                }
                              }}
                            />
                            <span className="name-sub">{rowSubline(row.entry)}</span>
                          </span>
                        ) : (
                          <span className="name-stack">
                            <span className="txt">{row.entry.name}</span>
                            <span className="name-sub">{rowSubline(row.entry)}</span>
                          </span>
                        )}
                        {override && (
                          <span className="custom-badge" data-testid={`custom-name-${entryIdx}`} title={t('list.customNameHint')}>
                            {t('list.customName')}
                          </span>
                        )}
                        {isDupName && (
                          <span className="dup-name-badge" data-testid={`dup-name-${entryIdx}`} title={t('list.duplicateName')}>
                            {t('list.duplicateName')}
                          </span>
                        )}
                        {row.entry.readonly && <Icon name="lock" size={11} style={{ color: 'var(--ds-color-text-muted)' }} />}
                      </div>
                    );
                  }
                  if (key === 'location') {
                    /* 目录列只放得下半截路径，鼠标停一下给全文；行悬停时右侧浮出「在资源管理器中显示」，
                       不用再靠双击行去猜文件到底在哪。 */
                    return (
                      <div className="cell mono location-cell" key={key} role="cell" aria-colindex={keyIndex + 2} title={row.entry.path} data-full-path={row.entry.path}>
                        <span className="txt" style={{ color: 'var(--ds-color-text-2)' }}>{row.entry.parent}</span>
                        <button
                          className="loc-reveal"
                          type="button"
                          data-testid="reveal-path"
                          title={t('row.revealInExplorer')}
                          aria-label={t('row.revealInExplorer')}
                          onClick={(e) => {
                            e.stopPropagation();
                            void reveal(row.entry.path);
                          }}
                        >
                          <Icon name="folder" size={12} />
                        </button>
                      </div>
                    );
                  }
                  if (key === 'size') {
                    return (
                      <div className="cell right" key={key} role="cell" aria-colindex={keyIndex + 2}>
                        <span className="dims">{row.entry.isDir ? '—' : formatSize(row.entry.size)}</span>
                      </div>
                    );
                  }
                  if (key === 'modified') {
                    return (
                      <div className="cell" key={key} role="cell" aria-colindex={keyIndex + 2}><span className="dims">{formatTime(row.entry.modified)}</span></div>
                    );
                  }
                  if (key === 'newName') {
                    const wsParts: string[] = [];
                    const ws = edgeSpace(row.newName);
                    if (ws.lead > 0) wsParts.push(t('ws.leadOnly', { n: ws.lead }));
                    if (ws.trail > 0) wsParts.push(t('ws.trailOnly', { n: ws.trail }));
                    const wsNote = wsParts.length > 0 ? `${wsParts.join(' · ')} · ${t('ws.mark')}` : '';
                    return (
                      <div className="cell" key={key} role="cell" aria-colindex={keyIndex + 2} style={{ display: 'block', overflow: 'hidden' }}>
                        {changed ? (
                          <span
                            className="new-name"
                            data-ws={wsNote ? '1' : undefined}
                            title={[`${row.entry.name} → ${row.newName}`, wsNote].filter(Boolean).join('\n')}
                          >
                            <NameDiff diff={row.diff} name={row.newName} />
                          </span>
                        ) : (
                          <span
                            className="new-name"
                            data-ws={wsNote ? '1' : undefined}
                            style={{ color: 'var(--ds-color-text-2)' }}
                            title={wsNote || undefined}
                          >
                            <NameDiff diff={{ prefix: row.newName, added: '', removed: '', suffix: '' }} name={row.newName} />
                          </span>
                        )}
                        {row.reasons.length > 0 &&
                          (row.status === 'conflict' || row.status === 'warn' || row.status === 'invalid') && (
                          brokenRule && brokenRuleError === row.reasons[0] ? (
                            /* 规则写错了：光说「表达式必须包含 <#>」没用，直接把用户送到那条规则上 */
                            <button
                              className="row-sub row-sub-fix"
                              type="button"
                              data-testid="row-fix-rule"
                              title={t('row.fixRuleHint')}
                              onClick={(e) => {
                                e.stopPropagation();
                                revealRule(brokenRule.id);
                              }}
                            >
                              <span className="row-sub-text">{row.reasons[0]}</span>
                              <span className="row-sub-go">{t('row.fixRule')}</span>
                            </button>
                          ) : (
                            <span className={`row-sub ${row.status === 'warn' ? 'warn' : ''}`}>{row.reasons[0]}</span>
                          )
                        )}
                      </div>
                    );
                  }
                  return (
                    <div className="cell" key={key} role="cell" aria-colindex={keyIndex + 2}>
                      {row.status === 'off' ? (
                        <span className="status s-skip" title={t('row.off')} aria-label={t('row.off')}>
                          <i className="dot" />—
                        </span>
                      ) : (
                        <span className={`status ${STATUS_CLASS[row.status]}`}>
                          <i className="dot" />{t(STATUS_KEY[row.status])}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          {padBottom > 0 && <div className="row-pad" style={{ height: padBottom }} aria-hidden="true" />}

          {entries.length > 0 && !rows.length && (
            <div className="no-rows">{t('main.noRows')}</div>
          )}

          {dragApi.drag && (
            <div
              className="drop-line"
              data-testid="drop-line"
              style={{ ['--drop-top' as string]: `${dragApi.drag.slotTop}px` } as CSSProperties}
            />
          )}
        </div>
      </div>

      {dragApi.drag && (
        <div
          className="drag-ghost"
          data-testid="drag-ghost"
          style={{
            ['--ghost-x' as string]: `${dragApi.drag.ghost.x}px`,
            ['--ghost-y' as string]: `${dragApi.drag.ghost.y}px`,
          } as CSSProperties}
        >
          <Icon name="drag" size={11} />
          {dragApi.drag.ghost.count > 1
            ? t('list.dragCount', { count: dragApi.drag.ghost.count })
            : t('list.dragOne')}
        </div>
      )}

      {marquee.rect && (
        <div
          className="marquee"
          data-testid="marquee"
          style={{
            ['--m-left' as string]: `${marquee.rect.left}px`,
            ['--m-top' as string]: `${marquee.rect.top}px`,
            ['--m-width' as string]: `${marquee.rect.width}px`,
            ['--m-height' as string]: `${marquee.rect.height}px`,
          } as CSSProperties}
        />
      )}

      {/* 检查器：从右坞改为压在列表下方的底部抽屉，横向铺满内容列，纵向不挤压表格宽度 */}
      {inspector.open && <Inspector />}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItems}
          onPick={(id) => dispatchMenu(id, menuActions)}
          onClose={() => setMenu(null)}
        />
      )}
    </section>
  );
}

