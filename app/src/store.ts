import { create } from 'zustand';
import {
  cancelApply as cancelApplyRequest, cancelFileHashes, cancelSnapshot, createSnapshot, deleteSnapshot,
  demoEntries, demoEnv, demoExistingPaths, exportSnapshotToFile, fileHashes,
  findDuplicates, getEnvInfo,
  getMigrationInfo, getPrivilegeInfo, importLegacyData, importSnapshotFromFile, isDesktop, listBatches, listSnapshots, loadRuleHistory,
  onApplyProgress, onSnapshotProgress, pathsExist, pickFiles, pickFolders, previewSnapshot, renameFields,
  restoreSnapshot, saveRuleHistory, scanPaths, sniffExtensions, startupOpenPath, startupReport,
} from './lib/bridge';
import {
  applyHistoryLimit, clampHistoryLimit, emptyHistory, pushHistoryEntry,
  removeHistoryEntry, type RuleHistory,
} from './lib/history';
import { baseName, formatSize, parentPath } from './lib/format';
import { splitPatterns } from './lib/glob';
import { applyPatternFilter } from './lib/patternFilter';
import { isPermissionRelated } from './lib/permission';
import { computePreview, previewOptionsFrom } from './lib/preview';
import { pruneOverrides } from './lib/overrides';import { parsePlan, planFilter, serializePlan } from './lib/plan';
import { planParamsPatch, pushRecentDir, pushRecentPlan } from './lib/plans';
import {
  applyOptionsFor, emptyResult, firstBlockedNote, summarizeRows, toApplyItems, type PlanDirResult,
} from './lib/planRun';
import { NO_SORT, type SortState } from './lib/order';
import { detectLocale, setUiLocale, t as translate } from './i18n';
import { conflictOf, DEFAULT_SHORTCUTS, normalizeBinding, type ShortcutId } from './lib/shortcuts';
import { createRuleDefaults } from './lib/ruleDefaults';
import { splitName, joinName, normalizeRules } from './lib/rules';
import { blankStartupRuleInputs } from './lib/startupRules';
import { normalizePath, targetPath } from './lib/validate';
import { dropPathKeys } from './lib/pathCache';
import type {
  AppSettings, ApplyItemDto, ApplyOutcome, ApplyProgress, Batch, BatchSummary, ConflictPolicy,
  DuplicateReportDto, Entry, EntryFacts, EnvInfo, InspectorMode, MetadataInfo, MetaFields, MigrationInfo,
  OpsOutcome, PreviewRow, PrivilegeInfo, Rule, RuleType, ScanEntryDto, SessionDto, SkippedChange,
  SnapshotPlanItemDto, SnapshotProgress, SnapshotRestoreResult, SnapshotSummaryDto, StartupMark, ThemeSetting,
  PaletteId, UiStyle,
} from './lib/types';
import { logger, queue, settingsStore } from './runtime';

export type StatusFilter = 'all' | 'changed' | 'conflict' | 'warn' | 'checked';
export type { SortState };
/**
 * 右侧抽屉：记录（居中的历史窗由 'history' 承接，语义保持不变）、设置、信息。
 * 信息抽屉把「命令列表 / 键盘快捷键 / 关于」三件低频事收成三个页签，不再散成弹窗 + 菜单。
 */
export type Drawer = 'history' | 'settings' | 'info' | null;
export type InfoTab = 'commands' | 'shortcuts' | 'about';
export type OpsMode = 'time' | 'attrs' | 'move';

/** 执行后逐条失败清单：让用户看到「哪些文件因什么原因失败」，而不是整批一个「失败」。 */
export interface FailureReport {
  items: SkippedChange[];
  done: number;
  total: number;
  batchId: string;
}
export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'warn' | 'error';
  text: string;
}

export interface MetadataView {
  open: boolean;
  loading: boolean;
  path: string;
  name: string;
  info: MetadataInfo | null;
  error: string | null;
}

/** 元数据编辑对话框：paths 为本次编辑目标（单文件或批量同一字段） */
export interface MetaEditorState {
  open: boolean;
  paths: string[];
}

/**
 * 文件列表顺序持久化键。
 * 与设置分开保存，避免「规则链设置」被大量路径撑大；重启后按保存顺序恢复。
 */
const SESSION_KEY = 'rename-studio.session';
/** 提权重启前写入的一次性恢复标记：只有这一种桌面启动会恢复上次列表。 */
const ELEVATION_RESTORE_KEY = 'rename-studio.elevation-restore';

/** 读取上次会话：顺序、勾选状态与条目快照（桌面端会按路径重新扫描刷新 size/mtime）。 */
export function readSession(): SessionDto | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionDto;
    if (!parsed || !Array.isArray(parsed.entries)) return null;
    if (parsed.version !== 3) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** 会话快照 → 列表条目；桌面提权重启与浏览器演示共用同一映射。 */
function entriesFromSession(saved: SessionDto): Entry[] {
  return saved.entries.map((e) => ({
    id: e.path,
    path: e.path,
    name: e.name,
    parent: e.parent,
    isDir: e.isDir,
    size: e.size,
    modified: e.modified,
    readonly: e.readonly,
    addedSeq: e.addedSeq,
    selected: e.selected,
  }));
}

export type PlanDialogState =
  | { mode: 'export'; name: string; count: number }
  | {
      mode: 'import';
      fileName: string;
      name: string;
      rules: Rule[];
      warnings: string[];
      error: string | null;
      version?: number;
      checksumOk: boolean;
    };

let seq = 0;
const nextId = (prefix: string) => {
  seq += 1;
  return `${prefix}${Date.now().toString(36)}${seq}`;
};

let toastSeq = 0;

/** 哈希任务串行队列与取消令牌：取消后不再自动重跑，直到规则/勾选再次变化 */
let hashQueue: Promise<void> = Promise.resolve();
let hashAbortToken = 0;

/** 演示模式没有真实文件：按路径生成稳定的示例哈希，仅用于界面演示。 */
function demoFacts(path: string): EntryFacts {
  let seed = 2166136261;
  for (const ch of path) {
    seed ^= ch.codePointAt(0) ?? 0;
    seed = Math.imul(seed, 16777619);
  }
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0).toString(16).padStart(8, '0');
  };
  const crc32 = next();
  const md5 = next() + next() + next() + next();
  const sha1 = next() + next() + next() + next() + next();
  return { crc32, md5, sha1 };
}

interface AppState {
  ready: boolean;
  bootError: string | null;
  env: EnvInfo;
  isDemo: boolean;
  settings: AppSettings;
  entries: Entry[];
  rules: Rule[];
  openRuleId: string | null;
  /** 递增计数：外部要求把规则面板定位到某条规则时 +1，面板据此滚过去并聚焦 */
  ruleFocus: number;
  search: string;
  statusFilter: StatusFilter;
  includePattern: string;
  excludePattern: string;
  recursive: boolean;
  includeDirs: boolean;
  includeHidden: boolean;
  scanning: boolean;
  applying: boolean;
  /** 批次执行进度（来自 Rust `apply-progress` 事件）；非执行期为空 */
  applyProgress: ApplyProgress | null;
  undoBusy: boolean;
  diskExists: Record<string, boolean>;
  batches: BatchSummary[];
  demoBatches: Batch[];
  lastBatchId: string | null;
  previewOpen: boolean;
  applyPolicy: ConflictPolicy;
  drawer: Drawer;
  /** 右侧检查器：与列表勾选共享同一份目标，打开时不替换工作台 */
  inspector: { open: boolean; mode: InspectorMode };
  /** 信息抽屉当前页签；抽屉关闭后保留上次选择，下次打开回到同一页 */
  infoTab: InfoTab;
  /** 快捷键页签正在录制：此时全局快捷键与 Esc 都让给录制器 */
  shortcutRecording: boolean;
  /** 工作区是否处于窄窗（<1280 进、>1360 出）；浮层宽度与分栏据此收敛 */
  layoutNarrow: boolean;
  toast: Toast | null;
  ruleMenuOpen: boolean;
  dragging: boolean;
  /** 规则链输入历史：按字段分组，随应用升级保留（数据目录 rule-history.json） */
  ruleHistory: RuleHistory;
  metadata: MetadataView;
  planDialog: PlanDialogState | null;
  /** 方案库（已保存方案 + 最近 10 条）是否打开 */
  plansOpen: boolean;
  /** 「一套方案跑多目录」的进行上下文；null 表示弹层关闭 */
  planRun: { name: string; rules: Rule[]; params: string[] } | null;
  /** 多目录批量的进度与逐目录结果 */
  planRunBusy: boolean;
  planRunPhase: 'idle' | 'scan' | 'apply' | 'done';
  planRunCurrent: string;
  planRunDone: number;
  planRunResults: PlanDirResult[];
  snapshotOpen: boolean;
  snapshots: SnapshotSummaryDto[];
  snapshotBusy: boolean;
  /** 生成快照时是否算 SHA-256（默认关） */
  snapshotHash: boolean;
  snapshotProgress: SnapshotProgress | null;
  /** 还原预览结果；null 表示未进入预览 */
  snapshotPlan: SnapshotPlanItemDto[] | null;
  snapshotPlanFor: string | null;
  snapshotResult: SnapshotRestoreResult | null;
  /** 当前进程的权限信息（浏览器演示模式为 null） */
  privilege: PrivilegeInfo | null;
  /** 已提权：显示 UIPI 会拦截 Explorer 拖放的提示 */
  uipiNotice: boolean;
  /** 提权取消/失败的一次性说明 */
  elevationMessage: string | null;
  failureReport: FailureReport | null;
  /** 文件路径 → 只读元数据字段（「按元数据取名」规则预加载） */
  metaFields: Record<string, MetaFields>;
  /** 文件路径 → 文件头嗅探出的真实扩展名（「智能分析」规则按需预加载；空串=识别不出） */
  sniffTypes: Record<string, string>;
  /** 文件路径 → 内容哈希（元变量 <CRC32>/<MD5>/<SHA1> 按需计算） */
  fileFacts: Record<string, EntryFacts>;
  /** 哈希计算进度；非计算期为空 */
  hashProgress: { done: number; total: number; current: string } | null;
  hashBusy: boolean;
  /** 首次启动的旧版数据迁移结果（浏览器演示模式为 null） */
  migration: MigrationInfo | null;
  /** 用户是否手动调整过列表顺序（顺序随会话持久化；编号规则按列表顺序取号） */
  manualOrder: boolean;
  /** 「恢复添加顺序」的撤销记录：恢复前的 id 顺序与当时的手动顺序标志；为空表示不可撤销 */
  orderUndo: { ids: string[]; manualOrder: boolean } | null;
  /** 自定义显示名（路径 → 名称）：只影响列表/预览/导出取名，不写磁盘 */
  nameOverrides: Record<string, string>;
  /** 列表内复制/剪切的条目（粘贴只在列表里追加/恢复，不动磁盘） */
  clipboard: { entries: Entry[]; cut: boolean } | null;
  /** 视图排序（只改显示顺序；执行顺序始终按 entries） */
  listSort: SortState;
  /** 内容完全相同的「疑似重复」组（只读检测，不删除文件） */
  duplicates: DuplicateReportDto | null;
  dupBusy: boolean;
  /** 元数据编辑对话框状态 */
  metaEditor: MetaEditorState;

  init: () => Promise<void>;
  addPaths: (paths: string[]) => Promise<void>;
  chooseFiles: () => Promise<void>;
  chooseFolder: () => Promise<void>;
  toggleSelect: (id: string) => void;
  toggleSelectAll: (visibleIds?: string[]) => void;
  /** 按可见顺序 id 批量写选中标记；replace 覆盖 / add 追加 / toggle 取反 */
  setSelected: (ids: string[], mode?: 'replace' | 'add' | 'toggle') => void;
  /** 拖拽排序：整块移动到 beforeId 之前（null = 追加到末尾），返回实际移动的条目 id */
  moveEntriesTo: (ids: string[], beforeId: string | null) => string[];
  /** 自定义显示名（空名或与原文件同名时恢复按规则取名） */
  setNameOverride: (path: string, name: string) => void;
  clearNameOverride: (path: string) => void;
  setSort: (sort: SortState) => void;
  resetSort: () => void;
  /** 按加入列表时的原始顺序重排（只改列表顺序；恢复后可撤销） */
  restoreAddedOrder: () => void;
  /** 撤销上一次「恢复添加顺序」，回到恢复前的顺序 */
  undoRestoreOrder: () => void;
  copyEntries: (paths: string[]) => void;
  cutEntries: (paths: string[]) => void;
  pasteEntries: () => void;
  removeSelected: () => void;
  /** 按路径移除（用于一键去重；只从列表移除，不删除磁盘文件） */
  removePaths: (paths: string[]) => void;
  /** 列表内移动一项（delta=-1 上移，+1 下移）；顺序立即持久化 */
  moveEntry: (id: string, delta: number) => void;
  /** 拖拽排序：移动到指定下标 */
  moveEntryTo: (id: string, index: number) => void;
  /** 扫描「内容完全相同但路径不同」的疑似重复（只读） */
  scanDuplicates: () => Promise<void>;
  /** 一键去重：每组保留列表中的第一条，其余仅从列表移除 */
  dedupeDuplicates: () => void;
  clearDuplicates: () => void;
  openMetaEditor: (paths: string[]) => void;
  closeMetaEditor: () => void;
  /** 元数据写入后刷新列表里的 size/mtime（桌面端重新扫描） */
  refreshEntriesFromDisk: (paths: string[]) => Promise<void>;
  /** 让这些路径的嗅探/元数据/哈希缓存失效（文件内容或属性变了之后必须调用，否则预览会用旧值取名） */
  forgetPathCaches: (paths: string[]) => void;
  clearAll: () => void;
  applyCurrentFilter: () => void;
  setSearch: (value: string) => void;
  setStatusFilter: (value: StatusFilter) => void;
  setIncludePattern: (value: string) => void;
  setExcludePattern: (value: string) => void;
  setRecursive: (value: boolean) => void;
  setIncludeDirs: (value: boolean) => void;
  setIncludeHidden: (value: boolean) => void;
  setDragging: (value: boolean) => void;

  addRule: (type: RuleType) => void;
  updateRule: (id: string, patch: Record<string, unknown>) => void;
  deleteRule: (id: string) => void;
  moveRule: (id: string, delta: number) => void;
  /** 拖拽排序：把规则移动到指定下标（越界自动夹取），顺序随设置持久化 */
  moveRuleTo: (id: string, index: number) => void;
  toggleRule: (id: string) => void;
  clearRules: () => void;
  setOpenRule: (id: string | null) => void;
  /** 选中并展开某条规则，同时通知规则面板滚动过去、聚焦输入框 */
  focusRule: (id: string) => void;
  /** 展开/收起某条规则的编辑器，状态随设置持久化 */
  setRuleExpanded: (id: string, expanded: boolean) => void;
  /** 固定展开：钉住后规则链常驻分栏；取消固定则回到右缘浮层（离开后自动折叠） */
  setRulesPinned: (pinned: boolean) => void;
  /** 右缘入口的一次性提示已读 */
  dismissRulesEdgeHint: () => void;
  /** 空列表三步上手卡关闭（持久化，不再出现） */
  dismissOnboard: () => void;
  setLayoutNarrow: (narrow: boolean) => void;
  /** 记住某个输入框填过的内容（空值忽略，重复提到最前，超限淘汰最旧） */
  rememberRuleInput: (field: string, value: string) => void;
  deleteRuleHistoryEntry: (field: string, value: string) => void;
  /** 不传 field 时清空全部字段的历史 */
  clearRuleHistory: (field?: string) => void;
  setHistoryLimit: (limit: number) => void;

  openPreview: () => void;
  closePreview: () => void;
  setApplyPolicy: (policy: ConflictPolicy) => void;
  applyRows: (rows: PreviewRow[], policy: ConflictPolicy) => Promise<void>;
  cancelApply: () => Promise<void>;
  undoBatch: (id: string, quiet?: boolean) => Promise<void>;
  undoUntil: (id: string) => Promise<void>;
  undoLast: () => Promise<void>;
  refreshBatches: () => Promise<void>;
  refreshDisk: (rows: PreviewRow[]) => Promise<void>;

  openDrawer: (drawer: Drawer) => void;
  closeDrawer: () => void;
  /** 切到信息抽屉的某个页签（抽屉未打开时连抽屉一起打开） */
  setInfoTab: (tab: InfoTab) => void;
  /** 打开右侧检查器；不传 mode 时沿用上次选择 */
  openInspector: (mode?: InspectorMode) => void;
  closeInspector: () => void;
  setInspectorMode: (mode: InspectorMode) => void;
  openShortcuts: () => void;
  /** 录制态由快捷键页签自己维护，仅供全局键盘处理器判断是否让位 */
  setShortcutRecording: (recording: boolean) => void;
  /** 设置某条命令的绑定；与其他命令冲突时拒绝并提示，返回是否写入成功 */
  setShortcut: (id: ShortcutId, binding: string) => boolean;
  resetShortcuts: () => void;
  finishOps: (outcome: OpsOutcome, mode: OpsMode) => Promise<void>;
  showToast: (kind: Toast['kind'], text: string) => void;
  appendToast: (text: string) => void;
  dismissToast: () => void;
  setTheme: (theme: ThemeSetting) => void;
  setPalette: (palette: PaletteId) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  relaunchElevated: () => Promise<void>;
  dismissUipiNotice: () => void;
  dismissElevationMessage: () => void;
  dismissMigrationNotice: () => void;
  importLegacy: () => Promise<void>;
  closeFailureReport: () => void;
  acknowledgeFailure: (id: string) => void;
  loadMetaFields: (paths: string[]) => Promise<void>;
  /** 按文件头魔数读取真实扩展名（扩展名规则「智能分析」按需调用；失败过的路径不重试） */
  loadSniffTypes: (paths: string[]) => Promise<void>;
  /** 按需计算元变量内容哈希（分块调用，进度可取消） */
  loadFileFacts: (paths: string[], algos: string[]) => Promise<void>;
  cancelLoadFileFacts: () => Promise<void>;

  openMetadata: (entry: Entry) => Promise<void>;
  closeMetadata: () => void;
  openPlanExport: () => void;
  openPlanImport: () => Promise<void>;
  setPlanName: (name: string) => void;
  closePlanDialog: () => void;
  confirmPlanExport: () => Promise<void>;
  confirmPlanImport: () => void;
  openPlans: () => void;
  closePlans: () => void;
  /** 打开「跑多目录」：把方案规则套进规则链，再由弹层逐目录扫描与执行 */
  openPlanRun: (plan: { name: string; rules: Rule[]; params: string[] }) => void;
  closePlanRun: () => void;
  /** 逐目录扫描并（可选）执行当前规则链；不动当前文件列表 */
  runPlanDirs: (dirs: string[], mode: 'scan' | 'apply') => Promise<void>;
  /** 从方案库一键载入：替换规则链并触发预览。 */
  /** 载入方案；params 是方案自带的 USER0–USER9 取值，非空槽会写进全局设置 */
  loadSavedPlan: (name: string, rules: Rule[], params?: string[]) => void;
  /** 打开信息抽屉的「命令」页签 */
  openCommands: () => void;
  /** 命令「套用」：载入规则链与冲突策略，留在列表页继续检查。 */
  applyCommand: (name: string, rules: Rule[], policy: ConflictPolicy) => void;
  /** 命令「运行」：载入后直接进入预览确认；列表为空时提示先添加文件。 */
  runCommand: (name: string, rules: Rule[], policy: ConflictPolicy) => void;

  openSnapshots: () => Promise<void>;
  closeSnapshots: () => void;
  /** 生成快照时是否同时算 SHA-256（默认关） */
  setSnapshotHash: (on: boolean) => void;
  createSnapshotNow: () => Promise<void>;
  cancelSnapshotNow: () => Promise<void>;
  previewSnapshotRestore: (id: string) => Promise<void>;
  confirmSnapshotRestore: () => Promise<void>;
  cancelSnapshotPlan: () => void;
  deleteSnapshotItem: (id: string) => Promise<void>;
  exportSnapshotItem: (id: string) => Promise<void>;
  importSnapshotFile: () => Promise<void>;
}

export function resolveTheme(theme: ThemeSetting): 'light' | 'dark' {
  if (theme !== 'system') return theme;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyTheme(theme: ThemeSetting) {
  document.documentElement.dataset.theme = resolveTheme(theme);
}

function applyPalette(palette: PaletteId) {
  document.documentElement.dataset.palette = palette;
}

/** 外观只切视觉语言；布局、命令集合、持久化键都不变。 */
function applyUiStyle(uiStyle: UiStyle) {
  document.documentElement.dataset.ui = uiStyle;
}

/** 系统主题变化时，仅在「跟随系统」下生效。 */
function watchSystemTheme() {
  let media: MediaQueryList;
  try {
    media = window.matchMedia('(prefers-color-scheme: dark)');
  } catch {
    return;
  }
  const onChange = () => {
    if (settingsStore.value.theme === 'system') applyTheme('system');
  };
  media.addEventListener('change', onChange);
}

function demoRules(): Rule[] {
  return [
    {
      id: 'demo-replace',
      type: 'replace',
      enabled: true,
      find: '旧照片 ',
      replace: '旅行_',
      caseSensitive: false,
      regex: false,
      nth: 0,
    },
    {
      id: 'demo-number',
      type: 'ext',
      enabled: false,
      mode: 'case',
      value: '',
      position: 'suffix',
      caseMode: 'upper',
    },
  ];
}

function demoSummary(batch: Batch): BatchSummary {
  const doneCount =
    batch.items.filter((i) => i.state === 'done').length +
    (batch.ops ?? []).filter((op) => op.state === 'done').length;
  const undoable = batch.state !== 'undone' && batch.state !== 'undo-partial' && doneCount > 0;
  return {
    id: batch.id,
    createdAt: batch.createdAt,
    finishedAt: batch.finishedAt,
    state: batch.state,
    kind: batch.kind,
    policy: batch.policy,
    roots: batch.roots,
    counts: batch.counts,
    undoable,
    undoReason: undoable
      ? null
      : batch.state === 'undone'
        ? translate('store.batchAlreadyUndone')
        : translate('store.batchNothingDone'),
  };
}

interface DemoApplyResult {
  entries: Entry[];
  batch: Batch;
  applied: Array<{ id: string; from: string; to: string }>;
  skipped: Array<{ id: string; source: string; reason: string }>;
}

function demoApply(
  current: Entry[],
  rows: PreviewRow[],
  policy: ConflictPolicy,
  env: EnvInfo,
): DemoApplyResult {
  const norm = (p: string) => normalizePath(p, env);
  const existing = new Set<string>([
    ...current.map((e) => norm(e.path)),
    ...demoExistingPaths.map(norm),
  ]);
  const candidates = rows.filter(
    (r) => r.entry.selected && r.newName !== r.entry.name && r.status !== 'invalid' && r.status !== 'off',
  );
  for (const r of candidates) existing.delete(norm(r.entry.path));

  const applied: DemoApplyResult['applied'] = [];
  const skipped: DemoApplyResult['skipped'] = [];
  const items: Batch['items'] = [];
  const updates = new Map<string, string>();

  for (const row of candidates) {
    let target = targetPath(row.entry.parent, row.newName, env);
    if (existing.has(norm(target))) {
      if (policy === 'skip') {
        const reason = translate('store.skipExists');
        skipped.push({ id: row.entry.id, source: row.entry.path, reason });
        items.push({
          id: row.entry.id, from: row.entry.path, to: target, temp: '', isDir: row.entry.isDir,
          state: 'skipped', reason,
        });
        continue;
      }
      if (policy === 'suffix') {
        const { stem, ext } = splitName(row.entry.name, row.entry.isDir);
        let resolved = '';
        for (let n = 1; n <= 999; n += 1) {
          const candidate = joinName(`${stem} (${n})`, ext);
          const path = targetPath(row.entry.parent, candidate, env);
          if (!existing.has(norm(path))) {
            resolved = path;
            break;
          }
        }
        if (!resolved) {
          const reason = translate('store.skipNoName');
          skipped.push({ id: row.entry.id, source: row.entry.path, reason });
          items.push({
            id: row.entry.id, from: row.entry.path, to: target, temp: '', isDir: row.entry.isDir,
            state: 'skipped', reason,
          });
          continue;
        }
        target = resolved;
      }
    }
    existing.add(norm(target));
    const newName = baseName(target);
    updates.set(row.entry.id, target);
    applied.push({ id: row.entry.id, from: row.entry.path, to: target });
    items.push({
      id: row.entry.id, from: row.entry.path, to: target, temp: '', isDir: row.entry.isDir,
      state: 'done',
    });
    void newName;
  }

  const entries = current.map((e) => {
    const target = updates.get(e.id);
    if (!target) return e;
    const { name } = (() => {
      const idx = Math.max(target.lastIndexOf('\\'), target.lastIndexOf('/'));
      return { name: idx >= 0 ? target.slice(idx + 1) : target };
    })();
    return { ...e, path: target, name, parent: parentPath(target) };
  });

  const batch: Batch = {
    id: `demo-${nextId('b')}`,
    createdAt: Date.now(),
    finishedAt: Date.now(),
    state: skipped.length ? 'partial' : 'completed',
    policy,
    roots: candidates.length ? [candidates[0].entry.parent] : [],
    counts: {
      total: items.length,
      done: applied.length,
      skipped: skipped.length,
      failed: 0,
    },
    items,
  };
  return { entries, batch, applied, skipped };
}

/** StrictMode 会把 effect 跑两次：启动初始化与「可交互」标记只执行第一次。 */
let initStarted = false;
let startupReadyReported = false;
let envReadyReported = false;

/** 落盘输入历史；失败只在控制台留痕，不影响输入。 */
function persistHistory(history: RuleHistory): void {
  void saveRuleHistory(history).catch((err) => {
    logger.warn('history.persist.failed', String(err));
  });
}

/** 把执行结果整理成逐条失败清单；没有失败或没有权限相关跳过时不弹。 */function buildFailureReport(outcome: ApplyOutcome, total: number): FailureReport | null {
  if (outcome.batch.state === 'cancelled') return null;
  const permissionSkipped = outcome.skipped.filter((item) => isPermissionRelated(item.code));
  if (!outcome.failed.length && !permissionSkipped.length) return null;
  return {
    items: [...outcome.failed, ...permissionSkipped],
    done: outcome.applied.length,
    total,
    batchId: outcome.batch.id,
  };
}

/**
 * 设置是浅合并：升级用户的 localStorage 里只有「当时存在」的键，
 * 新增的快捷键与规则栏字段必须在这里补默认值，否则读到 undefined。
 */
function normalizeSettings(raw: AppSettings): AppSettings {
  return {
    ...raw,
    shortcuts: { ...DEFAULT_SHORTCUTS, ...(raw.shortcuts ?? {}) },
    ruleUi: {
      expanded: raw.ruleUi?.expanded ?? [],
      openId: raw.ruleUi?.openId ?? null,
      collapsed: false,
      // 规则链默认固定成右侧常驻分栏：引导（空态三步 / 底栏下一步 / 右缘提示）都写着
      // 「在右侧规则链里加规则」，默认不显示面板会让三处引导指向一个不存在的对象。
      // 1.5.10 及以前把 false 这个旧默认值写进了设置文件，所以不能只看 pinned——
      // 只有用户亲手改过（pinnedTouched）才尊重存下来的值，没表过态的一律走新默认。
      pinned: raw.ruleUi?.pinnedTouched === true ? !!raw.ruleUi?.pinned : true,
      // 「用户表过态」这个标记必须原样带下去：归一化会重建 ruleUi，
      // 漏掉它下次启动就把用户的显式选择当成旧默认值冲掉。
      ...(raw.ruleUi?.pinnedTouched === true ? { pinnedTouched: true } : {}),
    },
    rulesEdgeHintSeen: raw.rulesEdgeHintSeen ?? false,
    onboardDismissed: raw.onboardDismissed ?? false,
  };
}

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  bootError: null,
  env: demoEnv,
  isDemo: !isDesktop,
  settings: normalizeSettings(settingsStore.value),
  entries: [],
  rules: [],
  openRuleId: null,
  ruleFocus: 0,
  search: '',
  statusFilter: 'all',
  includePattern: '',
  excludePattern: '',
  recursive: true,
  includeDirs: false,
  includeHidden: true,
  scanning: false,
  applying: false,
  applyProgress: null,
  undoBusy: false,
  diskExists: {},
  batches: [],
  demoBatches: [],
  lastBatchId: null,
  previewOpen: false,
  applyPolicy: settingsStore.value.conflictPolicy,
  drawer: null,
  infoTab: 'commands',
  shortcutRecording: false,
  inspector: { open: false, mode: 'attrs' },
  layoutNarrow: false,
  toast: null,
  ruleMenuOpen: false,
  dragging: false,
  ruleHistory: emptyHistory(),
  metadata: { open: false, loading: false, path: '', name: '', info: null, error: null },
  planDialog: null,
  plansOpen: false,
  planRun: null,
  planRunBusy: false,
  planRunPhase: 'idle',
  planRunCurrent: '',
  planRunDone: 0,
  planRunResults: [],
  snapshotOpen: false,
  snapshots: [],
  snapshotBusy: false,
  snapshotHash: false,
  snapshotProgress: null,
  snapshotPlan: null,
  snapshotPlanFor: null,
  snapshotResult: null,
  privilege: null,
  uipiNotice: false,
  elevationMessage: null,
  failureReport: null,
  metaFields: {},
  sniffTypes: {},
  fileFacts: {},
  hashProgress: null,
  hashBusy: false,
  migration: null,
  manualOrder: false,
  orderUndo: null,
  nameOverrides: {},
  clipboard: null,
  listSort: NO_SORT,
  duplicates: null,
  dupBusy: false,
  metaEditor: { open: false, paths: [] },

  init: async () => {
    if (initStarted) return;
    initStarted = true;
    const forced = new URLSearchParams(window.location.search).get('theme');
    const themeOverride: 'light' | 'dark' | null = forced === 'dark' || forced === 'light' ? forced : null;
    const stored = settingsStore.value;
    // 布局预设已整体取消：旧存档里的分栏方向（rules-left / files-top / compact…）与各视图的
    // 尺寸记录一律丢弃，只留唯一一种排法。不迁移、不保留，免得旧宽度在窄窗下把列表挤到截断。
    // 必须走 normalizeSettings：直接吃 settingsStore.value 会带着旧存档的原始字段进来，
    // 把上面 normalizeSettings 补的默认值（尤其 ruleUi.pinned）整段覆盖掉，
    // 表现就是「改了默认值，启动后毫无变化」。
    const normalized = { ...normalizeSettings(stored), layout: { view: 'files-left' as const } };
    const settings = themeOverride ? { ...normalized, theme: themeOverride } : normalized;
    const ruleHistory = (await loadRuleHistory()) ?? emptyHistory();
    const persistedRules = normalizeRules(settings.rules);
    // 启动不带上一次会话的输入内容：规则链结构与开关照旧，文本输入框一律空白。
    // 整链复用走「方案」，单条复用走输入框历史记录——见 lib/startupRules.ts。
    const startupRules = blankStartupRuleInputs(persistedRules);
    const demoStartupRules = settings.rules.length ? startupRules : normalizeRules(demoRules());
    applyTheme(settings.theme);
    applyPalette(settings.palette);
    applyUiStyle(settings.uiStyle ?? 'hig');
    watchSystemTheme();
    if (settings.language && settings.language !== 'system') setUiLocale(settings.language);
    const reportMark = (name: string) => {
      const ms = performance.now();
      const mark: StartupMark = {
        name,
        at: Math.round(performance.timeOrigin + ms),
        ms: Math.round(ms * 10) / 10,
      };
      void startupReport([mark], resolveTheme(settings.theme), false);
    };
    const reportReady = (name = 'app_ready') => {
      if (startupReadyReported) return;
      startupReadyReported = true;
      reportMark(name);
    };
    try {
      if (!isDesktop) {
        const saved = readSession();
        const restored: Entry[] | null = saved?.entries.length ? entriesFromSession(saved) : null;
        set({
          ready: true,
          isDemo: true,
          env: demoEnv,
          settings,
          ruleHistory,
          entries: restored ?? demoEntries().map((e, i) => ({ ...e, addedSeq: i + 1 })),
          manualOrder: !!saved?.manualOrder,
          nameOverrides: saved?.nameOverrides ?? {},
          rules: demoStartupRules,
          applyPolicy: settings.conflictPolicy,
          diskExists: Object.fromEntries(
            demoExistingPaths.map((p) => [normalizePath(p, demoEnv), true]),
          ),
        });
        if (restored) void get().scanDuplicates();
        reportReady('app_ready_demo');
        logger.info('app.init', '浏览器演示模式启动');
        return;
      }
      const env = (await getEnvInfo()) ?? demoEnv;
      if (!envReadyReported) {
        envReadyReported = true;
        reportMark('env_ready');
      }
      const privilege = await getPrivilegeInfo();
      // 旧版数据迁移在 Rust 侧早于 Core::new 完成；这里只取结果用于一次性提示/手动导入入口
      const migration = await getMigrationInfo();
      // 提权重启前写过一次性恢复标记：只有这一种桌面启动带回上次列表。
      const elevateRestore = (() => {
        try {
          if (!localStorage.getItem(ELEVATION_RESTORE_KEY)) return null;
          return readSession();
        } catch {
          return null;
        }
      })();
      const restored = elevateRestore?.entries.length ? entriesFromSession(elevateRestore) : [];
      // 批次历史只在打开「操作记录」时读取，避免启动首屏等待磁盘扫描
      set({
        ready: true,
        isDemo: false,
        env,
        settings,
        ruleHistory,
        entries: restored,
        manualOrder: !!elevateRestore?.manualOrder,
        nameOverrides: elevateRestore?.nameOverrides ?? {},
        rules: startupRules,
        applyPolicy: settings.conflictPolicy,
        batches: [],
        lastBatchId: null,
        privilege,
        migration,
        uipiNotice: privilege?.elevated ?? false,
      });
      try {
        localStorage.removeItem(SESSION_KEY);
        localStorage.removeItem(ELEVATION_RESTORE_KEY);
      } catch {
        // 存储不可用时忽略
      }
      reportReady();
      logger.info('app.init', '桌面端启动', { env: env.os, caseSensitive: env.caseSensitive });
      // 正常桌面启动不恢复上次列表：避免误对上次文件执行批量操作；只有提权重启带一次性恢复标记。
      if (privilege?.elevated) {
        logger.info('app.elevated', '已以管理员身份运行；UIPI 将拦截普通权限资源管理器的拖放', {
          installDir: privilege.installDir,
        });
      } else if (settings.alwaysAdmin && env.os === 'windows') {
        // 每次启动最多尝试一次；取消后继续以普通权限运行，不重复弹 UAC
        // 非 Windows 不做提权：macOS / Linux 没有 UAC 与管理员重启，调用只会每次启动报一次错
        void get().relaunchElevated();
      }
      // 「用 Renomio 打开」：命令行带了路径就先加载它（A-85）。
      // 提权重启会把命令行原样带进新实例，所以刚触发提权时不在这里取，同一个目录才不会加两遍。
      const relaunching = !privilege?.elevated && settings.alwaysAdmin && env.os === 'windows';
      if (!relaunching) {
        const openRequest = await startupOpenPath();
        if (openRequest) {
          logger.info('app.startupOpen', openRequest);
          await get().addPaths([openRequest]);
        }
      }
    } catch (err) {
      initStarted = false; // 允许用户重试
      set({ ready: true, bootError: err instanceof Error ? err.message : String(err) });
      reportReady('app_ready_error');
      logger.error('app.init.failed', String(err));
    }
  },

  addPaths: async (paths) => {
    if (!paths.length) return;
    if (!isDesktop) {
      get().showToast('info', translate('toast.demoNoRead'));
      return;
    }
    const state = get();
    set({ scanning: true });
    try {
      await queue.enqueue(translate('store.scanning'), async (ctx) => {
        ctx.setProgress(0.15, translate('store.readDir'));
        const res = await scanPaths(paths, {
          recursive: state.recursive,
          includeFiles: true,
          includeDirs: state.includeDirs,
          includePatterns: splitPatterns(state.includePattern),
          excludePatterns: splitPatterns(state.excludePattern),
          includeHidden: state.includeHidden,
        });
        ctx.setProgress(0.85, translate('store.sortList'));
        const incoming: Entry[] = res.entries.map((e: ScanEntryDto) => ({ ...e, selected: true }));
        // 一次遍历完成：同路径去重（Set）、同批内重复（seen）、外部改动刷新（mtime/size）
        const merged = [...get().entries];
        const indexByKey = new Map<string, number>();
        merged.forEach((e, i) => indexByKey.set(normalizePath(e.path, state.env), i));
        const incomingSeen = new Set<string>();
        let added = 0;
        let existed = 0;
        let updated = 0;
        // 重新加入已有路径时文件可能已被外部改动：这些路径的嗅探/元数据/哈希缓存必须失效
        const touched: string[] = [];
        // 加入序号只增不减：删掉条目后不复用，保证「恢复添加顺序」的先后关系稳定
        let seq = merged.reduce((max, e) => Math.max(max, e.addedSeq ?? 0), 0);
        for (const entry of incoming) {
          const key = normalizePath(entry.path, state.env);
          const at = indexByKey.get(key);
          if (at !== undefined) {
            // 同一绝对路径已存在：不产生第二条；文件被外部修改则就地更新
            existed += 1;
            const prev = merged[at];
            if (prev.size !== entry.size || prev.modified !== entry.modified) {
              merged[at] = { ...entry, id: prev.id, selected: prev.selected };
              updated += 1;
              touched.push(entry.path);
            }
            continue;
          }
          if (incomingSeen.has(key)) continue;
          incomingSeen.add(key);
          indexByKey.set(key, merged.length);
          merged.push({ ...entry, addedSeq: ++seq });
          added += 1;
          // 同一路径以前被移除过：清掉旧缓存，避免新的嗅探/哈希沿用上次的结论
          touched.push(entry.path);
        }
        set({ entries: merged, scanning: false });
        if (touched.length) get().forgetPathCaches(touched);
        // 最近目录：输入路径是目录时记一条（子项 parent 等于该路径即可判定）
        for (const path of paths) {
          const key = normalizePath(path, state.env);
          const isDir = res.entries.some((e: ScanEntryDto) =>
            (e.isDir && normalizePath(e.path, state.env) === key) ||
            (!e.isDir && normalizePath(e.parent, state.env) === key),
          );
          if (isDir) void pushRecentDir(path);
        }
        // 一次加入可能同时产生「新增 / 已存在 / 截断 / 告警」四种结果，而提示条只有一个槽位：
        // 依次 showToast 会让后写的顶掉先写的（读屏最终只念到最后一句，新增数直接丢失），
        // 所以这里合成一句，严重级取最高的那个（A-78）。
        const parts: string[] = [];
        if (added && existed) {
          parts.push(translate('toast.addedWithExisting', { count: added, existed }));
        } else if (added) {
          parts.push(translate('toast.added', { count: added }));
        } else if (existed) {
          parts.push(translate('toast.duplicateIgnored', { count: existed, updated }));
        }
        let kind: 'success' | 'info' | 'warn' = added && !existed ? 'success' : 'info';
        if (res.truncated) {
          parts.push(translate('toast.scanTruncated', { count: res.entries.length }));
          kind = 'warn';
        }
        if (res.warnings.length) {
          parts.push(res.warnings[0]);
          kind = 'warn';
        }
        if (parts.length) get().showToast(kind, parts.join('；'));
        if (added) {
          void get().scanDuplicates();
        }
        logger.info('scan.done', `新增 ${added} 个对象，已存在 ${existed}（更新 ${updated}）`, {
          total: merged.length,
          warnings: res.warnings.length,
        });
      });
    } catch (err) {
      set({ scanning: false });
      get().showToast('error', translate('toast.scanFailed', { message: err instanceof Error ? err.message : String(err) }));
      logger.error('scan.failed', String(err));
    }
  },

  chooseFiles: async () => {
    if (!isDesktop) {
      get().showToast('info', translate('toast.demoSamples'));
      return;
    }
    const paths = await pickFiles();
    if (paths.length) await get().addPaths(paths);
  },

  chooseFolder: async () => {
    if (!isDesktop) {
      get().showToast('info', translate('toast.demoSamples'));
      return;
    }
    const paths = await pickFolders();
    if (paths.length) await get().addPaths(paths);
  },

  toggleSelect: (id) =>
    set((s) => ({ entries: s.entries.map((e) => (e.id === id ? { ...e, selected: !e.selected } : e)) })),

  toggleSelectAll: (visibleIds) =>
    set((s) => {
      // 全选只作用于当前筛选/搜索后可见的行；没有传范围时保持旧的“全部”语义。
      const scope = visibleIds ? new Set(visibleIds) : null;
      const target = scope ? s.entries.filter((e) => scope.has(e.id)) : s.entries;
      if (!target.length) return {};
      const allOn = target.every((e) => e.selected);
      return {
        entries: s.entries.map((e) => !scope || scope.has(e.id) ? { ...e, selected: !allOn } : e),
      };
    }),

  setSelected: (ids, mode = 'replace') =>
    set((s) => {
      const keys = new Set(ids);
      const entries = s.entries.map((e) => {
        if (mode === 'toggle') return keys.has(e.id) ? { ...e, selected: !e.selected } : e;
        if (keys.has(e.id)) return e.selected ? e : { ...e, selected: true };
        if (mode === 'add') return e;
        return e.selected ? { ...e, selected: false } : e;
      });
      return { entries };
    }),

  moveEntriesTo: (ids, beforeId) => {
    if (!ids.length) return [];
    const entries = [...get().entries];
    const moving = new Set(ids);
    const block = entries.filter((e) => moving.has(e.id));
    if (!block.length) return [];
    const rest = entries.filter((e) => !moving.has(e.id));
    let at = rest.length;
    if (beforeId) {
      // 落点指向被拖块自身（等于「插到自己原来的位置」）：空操作。
      // 若不拦住，rest 里找不到它 → at 落到末尾，行会被甩到列表最后。
      if (moving.has(beforeId)) return [];
      const index = rest.findIndex((e) => e.id === beforeId);
      if (index >= 0) at = index;
    }
    rest.splice(at, 0, ...block);
    if (rest.every((e, i) => e === entries[i])) return [];
    set({ entries: rest, manualOrder: true, orderUndo: null });
    return block.map((e) => e.id);
  },

  setNameOverride: (path, name) => {
    const entry = get().entries.find((e) => e.path === path);
    if (!entry) return;
    const value = name.trim();
    if (!value) {
      get().showToast('warn', translate('list.renameEmpty'));
      return;
    }
    if (/[\\/]/.test(value)) {
      get().showToast('warn', translate('list.renameSlash'));
      return;
    }
    // 改成与原文件同名等于是「恢复按规则命名」
    if (value === entry.name) {
      get().clearNameOverride(path);
      return;
    }
    set((s) => ({ nameOverrides: { ...s.nameOverrides, [path]: value } }));
  },

  clearNameOverride: (path) =>
    set((s) => {
      if (!(path in s.nameOverrides)) return {};
      const next = { ...s.nameOverrides };
      delete next[path];
      return { nameOverrides: next };
    }),

  setSort: (sort) => set({ listSort: sort }),
  resetSort: () => set({ listSort: NO_SORT }),

  restoreAddedOrder: () => {
    const s = get();
    if (!s.manualOrder) return;
    if (!s.entries.some((e) => e.addedSeq != null)) return;
    const before = s.entries.map((e) => e.id);
    // 稳定排序：没有加入序号的旧条目保持相对次序排在末尾
    const seqOf = (e: Entry) => e.addedSeq ?? Number.POSITIVE_INFINITY;
    const entries = s.entries
      .map((e, i) => ({ e, i }))
      .sort((a, b) => (seqOf(a.e) === seqOf(b.e) ? a.i - b.i : seqOf(a.e) - seqOf(b.e)))
      .map((x) => x.e);
    if (entries.every((e, i) => e === s.entries[i])) {
      get().showToast('info', translate('toast.orderAlreadyOriginal'));
      return;
    }
    set({ entries, manualOrder: false, orderUndo: { ids: before, manualOrder: true } });
    get().showToast('success', translate('toast.orderRestored'));
  },

  undoRestoreOrder: () => {
    const s = get();
    const undo = s.orderUndo;
    if (!undo) return;
    const at = new Map(undo.ids.map((id, i) => [id, i]));
    const entries = [...s.entries].sort(
      (a, b) => (at.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (at.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
    set({ entries, manualOrder: undo.manualOrder, orderUndo: null });
    get().showToast('info', translate('toast.orderRestoreUndone'));
  },

  copyEntries: (paths) => {
    const keys = new Set(paths);
    const picked = get().entries.filter((e) => keys.has(e.path));
    if (!picked.length) {
      get().showToast('info', translate('toast.noSelection'));
      return;
    }
    set({ clipboard: { entries: picked, cut: false } });
    get().showToast('info', translate('toast.copied', { count: picked.length }));
  },

  cutEntries: (paths) => {
    const keys = new Set(paths);
    const picked = get().entries.filter((e) => keys.has(e.path));
    if (!picked.length) {
      get().showToast('info', translate('toast.noSelection'));
      return;
    }
    set((s) => ({
      clipboard: { entries: picked, cut: true },
      entries: s.entries.filter((e) => !keys.has(e.path)),
      manualOrder: true,
    }));
    get().showToast('info', translate('toast.cut', { count: picked.length }));
  },

  pasteEntries: () => {
    const clip = get().clipboard;
    if (!clip?.entries.length) {
      get().showToast('info', translate('toast.clipboardEmpty'));
      return;
    }
    const env = get().env;
    const present = new Set(get().entries.map((e) => normalizePath(e.path, env)));
    let seq = get().entries.reduce((max, e) => Math.max(max, e.addedSeq ?? 0), 0);
    const incoming = clip.entries
      .filter((e) => !present.has(normalizePath(e.path, env)))
      .map((e) => ({ ...e, selected: true, addedSeq: e.addedSeq ?? ++seq }));
    if (!incoming.length) {
      get().showToast('info', translate('toast.pasteExists'));
      return;
    }
    set((s) => ({ entries: [...s.entries, ...incoming], manualOrder: true }));
    get().showToast('info', translate('toast.pasted', { count: incoming.length }));
  },

  removeSelected: () => {
    const removed = get().entries.filter((e) => e.selected).length;
    if (!removed) {
      get().showToast('info', translate('toast.noSelection'));
      return;
    }
    set((s) => {
      const entries = s.entries.filter((e) => !e.selected);
      return { entries, nameOverrides: pruneOverrides(s.nameOverrides, entries) };
    });
    get().showToast('info', translate('toast.removed', { count: removed }));
  },

  removePaths: (paths) => {
    if (!paths.length) return;
    const keys = new Set(paths.map((p) => normalizePath(p, get().env)));
    const before = get().entries.length;
    const s0 = get();
    const next = s0.entries.filter((e) => !keys.has(normalizePath(e.path, s0.env)));
    set({ entries: next, nameOverrides: pruneOverrides(s0.nameOverrides, next) });
    const removed = before - next.length;
    if (removed) get().showToast('info', translate('toast.removed', { count: removed }));
  },

  moveEntry: (id, delta) => {
    const entries = [...get().entries];
    const from = entries.findIndex((e) => e.id === id);
    if (from < 0) return;
    const to = from + delta;
    // 到边界不再是静默空操作：按了没反应与「按了但不该动」在界面上长得一样，必须说清楚
    if (to < 0 || to >= entries.length) {
      get().showToast('info', translate(delta < 0 ? 'toast.orderEdgeFirst' : 'toast.orderEdgeLast'));
      return;
    }
    const [item] = entries.splice(from, 1);
    entries.splice(to, 0, item);
    set({ entries, manualOrder: true, orderUndo: null });
    get().showToast('info', translate('toast.orderMoved', { name: item.name, index: to + 1 }));
  },

  moveEntryTo: (id, index) => {
    const entries = [...get().entries];
    const from = entries.findIndex((e) => e.id === id);
    if (from < 0) return;
    const to = Math.max(0, Math.min(entries.length - 1, index));
    if (to === from) return;
    const [item] = entries.splice(from, 1);
    entries.splice(to, 0, item);
    set({ entries, manualOrder: true, orderUndo: null });
    get().showToast('info', translate('toast.orderMoved', { name: item.name, index: to + 1 }));
  },

  scanDuplicates: async () => {
    const files = get().entries.filter((e) => !e.isDir).map((e) => e.path);
    if (files.length < 2) {
      set({ duplicates: null, dupBusy: false });
      return;
    }
    set({ dupBusy: true });
    try {
      let report: DuplicateReportDto;
      if (!isDesktop) {
        // 演示模式：按大小分组（真实桌面端会做 SHA-256 + 逐字节确认）
        const bySize = new Map<number, string[]>();
        get().entries.filter((e) => !e.isDir).forEach((e) => {
          const list = bySize.get(e.size) ?? [];
          list.push(e.path);
          bySize.set(e.size, list);
        });
        const groups = [...bySize.entries()]
          .filter(([, list]) => list.length > 1)
          .map(([size, paths]) => ({ size, hash: `demo-${size}`, paths: [...paths].sort() }));
        report = { groups, scanned: files.length, warnings: [] };
      } else {
        report = await findDuplicates(files);
      }
      set({ duplicates: report, dupBusy: false });
      if (report.groups.length) {
        // 重复扫描是加入之后的附带结论：接在现有提示条后面，不顶掉「已添加 N 个」
        get().appendToast(translate('toast.duplicatesFound', { groups: report.groups.length }));
      }
    } catch (err) {
      set({ dupBusy: false });
      get().showToast('error', translate('toast.dupScanFailed', { message: err instanceof Error ? err.message : String(err) }));
    }
  },

  dedupeDuplicates: () => {
    const groups = get().duplicates?.groups ?? [];
    if (!groups.length) {
      get().showToast('info', translate('toast.noDuplicates'));
      return;
    }
    const current = get().entries;
    const keep = new Map<string, string>();
    const drop = new Set<string>();
    for (const group of groups) {
      // 每组保留列表顺序中最靠前的一条
      let keeper: Entry | null = null;
      for (const e of current) {
        if (group.paths.includes(e.path)) {
          keeper = e;
          break;
        }
      }
      if (!keeper) continue;
      keep.set(group.hash, keeper.path);
      for (const p of group.paths) if (p !== keeper.path) drop.add(p);
    }
    if (!drop.size) return;
    const next = current.filter((e) => !drop.has(e.path));
    set({ entries: next, duplicates: null });
    get().showToast('success', translate('toast.deduped', { count: drop.size, groups: keep.size }));
  },

  clearDuplicates: () => set({ duplicates: null }),

  openMetaEditor: (paths) => {
    if (!paths.length) return;
    set({ metaEditor: { open: true, paths } });
  },

  closeMetaEditor: () => set({ metaEditor: { open: false, paths: [] } }),

  refreshEntriesFromDisk: async (paths) => {
    if (!isDesktop || !paths.length) return;
    try {
      const env = get().env;
      const res = await scanPaths(paths, {
        recursive: false,
        includeFiles: true,
        includeDirs: true,
        includePatterns: [],
        excludePatterns: [],
        includeHidden: true,
      });
      const byKey = new Map<string, ScanEntryDto>();
      for (const item of res.entries) byKey.set(normalizePath(item.path, env), item);
      let touched: string[] = [];
      set((s) => ({
        entries: s.entries.map((e) => {
          const hit = byKey.get(normalizePath(e.path, env));
          if (!hit) return e;
          // 元数据写回改了文件内容/时间：旧的嗅探扩展名、字段快照、内容哈希都不能再用
          if (hit.size !== e.size || hit.modified !== e.modified) touched = [...touched, e.path];
          return { ...e, size: hit.size, modified: hit.modified, readonly: hit.readonly };
        }),
      }));
      if (touched.length) get().forgetPathCaches(touched);
    } catch {
      // 刷新失败不影响已完成的写入结果
    }
  },

  forgetPathCaches: (paths) => {
    if (!paths.length) return;
    set((s) => {
      const metaFields = dropPathKeys(s.metaFields, paths, s.env);
      const sniffTypes = dropPathKeys(s.sniffTypes, paths, s.env);
      const fileFacts = dropPathKeys(s.fileFacts, paths, s.env);
      if (metaFields === s.metaFields && sniffTypes === s.sniffTypes && fileFacts === s.fileFacts) return {};
      return { metaFields, sniffTypes, fileFacts };
    });
  },

  clearAll: () => {
    // 列表清空后手填名必须一起清：否则重新拖入同路径文件会凭空带回旧名字；
    // 以路径为键的嗅探/元数据/哈希缓存与磁盘存在性检查也一并归零，避免下次加入同路径时读到旧值
    set({
      entries: [],
      nameOverrides: {},
      metaFields: {},
      sniffTypes: {},
      fileFacts: {},
      diskExists: {},
      rules: get().rules,
      openRuleId: null,
    });
  },

  applyCurrentFilter: () => {
    const s = get();
    const outcome = applyPatternFilter(
      s.entries,
      s.includePattern,
      s.excludePattern,
      !s.env.caseSensitive,
      (e) => e.path,
    );
    if (outcome.status === 'no-pattern') {
      get().showToast('warn', translate('toast.needPattern'));
      return;
    }
    if (outcome.status === 'no-match') {
      // 一组都没匹配上就不动列表：宁可没反应，也不能一次点击把列表清空
      get().showToast('warn', translate('toast.filterNoMatch', { total: outcome.total }));
      return;
    }
    set((s) => ({
      entries: outcome.kept,
      nameOverrides: pruneOverrides(s.nameOverrides, outcome.kept),
    }));
    get().showToast('info', translate('toast.filtered', { filtered: outcome.kept.length, before: outcome.total }));
  },

  setSearch: (value) => set({ search: value }),
  setStatusFilter: (value) => set({ statusFilter: value }),
  setIncludePattern: (value) => set({ includePattern: value }),
  setExcludePattern: (value) => set({ excludePattern: value }),
  setRecursive: (value) => set({ recursive: value }),
  setIncludeDirs: (value) => set({ includeDirs: value }),
  setIncludeHidden: (value) => set({ includeHidden: value }),
  setDragging: (value) => set({ dragging: value }),

  addRule: (type) => {
    const rule = createRuleDefaults(type, nextId('r'), translate('rule.defaultPrefix'));
    set((s) => ({
      rules: [...s.rules, rule],
      openRuleId: rule.id,
      ruleMenuOpen: false,
      settings: {
        ...s.settings,
        ruleUi: { ...s.settings.ruleUi, expanded: [rule.id], openId: rule.id },
      },
    }));
    get().updateSettings({ rules: get().rules, ruleUi: get().settings.ruleUi });
    logger.info('rule.add', type);
  },

  updateRule: (id, patch) => {
    set((s) => ({
      rules: s.rules.map((r) => (r.id === id ? ({ ...r, ...patch } as Rule) : r)),
    }));
    get().updateSettings({ rules: get().rules });
  },

  deleteRule: (id) => {
    set((s) => {
      const expanded = s.settings.ruleUi.expanded.filter((x) => x !== id);
      return {
        rules: s.rules.filter((r) => r.id !== id),
        openRuleId: s.openRuleId === id ? null : s.openRuleId,
        settings: { ...s.settings, ruleUi: { ...s.settings.ruleUi, expanded, openId: s.openRuleId === id ? null : s.settings.ruleUi.openId } },
      };
    });
    get().updateSettings({ rules: get().rules, ruleUi: get().settings.ruleUi });
  },

  moveRule: (id, delta) => {
    const rules = get().rules;
    const index = rules.findIndex((r) => r.id === id);
    if (index < 0) return;
    const target = index + delta;
    // 规则卡此前换序全静默：读完屏不知道挪到第几位、到边界也分不清「到底了」还是「没生效」
    if (target < 0 || target >= rules.length) {
      get().showToast('info', translate(delta < 0 ? 'toast.orderEdgeFirst' : 'toast.orderEdgeLast'));
      return;
    }
    const next = [...rules];
    const [rule] = next.splice(index, 1);
    next.splice(target, 0, rule);
    set({ rules: next });
    get().updateSettings({ rules: get().rules });
    get().showToast('info', translate('toast.orderMoved', { name: translate(`ruleType.${rule.type}`), index: target + 1 }));
  },

  moveRuleTo: (id, targetIndex) => {
    set((s) => {
      const index = s.rules.findIndex((r) => r.id === id);
      if (index < 0) return {};
      const target = Math.max(0, Math.min(s.rules.length - 1, targetIndex));
      if (target === index) return {};
      const rules = [...s.rules];
      const [rule] = rules.splice(index, 1);
      rules.splice(target, 0, rule);
      return { rules };
    });
    get().updateSettings({ rules: get().rules });
  },

  toggleRule: (id) => {
    set((s) => ({ rules: s.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)) }));
    get().updateSettings({ rules: get().rules });
  },

  clearRules: () => {
    set((s) => ({
      rules: [],
      openRuleId: null,
      settings: { ...s.settings, ruleUi: { ...s.settings.ruleUi, expanded: [], openId: null } },
    }));
    get().updateSettings({ rules: [], ruleUi: get().settings.ruleUi });
  },

  setOpenRule: (id) => {
    if (get().openRuleId === id && get().settings.ruleUi.openId === id) {
      set({ openRuleId: id });
      return;
    }
    set((s) => ({
      openRuleId: id,
      settings: { ...s.settings, ruleUi: { ...s.settings.ruleUi, openId: id } },
    }));
    get().updateSettings({ ruleUi: get().settings.ruleUi });
  },

  /**
   * 从外部（行内报错、检查器）直接定位到某条规则：选中、展开，并递增 ruleFocus 通知
   * 规则面板滚过去、把焦点送进这条规则的输入框。面板是否已挂载由调用方负责唤起。
   */
  focusRule: (id) => {
    set((s) => ({
      openRuleId: id,
      ruleFocus: s.ruleFocus + 1,
      settings: { ...s.settings, ruleUi: { ...s.settings.ruleUi, expanded: [id], openId: id } },
    }));
    get().updateSettings({ ruleUi: get().settings.ruleUi });
  },

  setRuleExpanded: (id, expanded) => {
    set((s) => {
      const current = s.settings.ruleUi.expanded;
      if (expanded && current.length === 1 && current[0] === id) return {};
      if (!expanded && current.length === 0) return {};
      // 单栏同一时间只展开一条，展开项随设置持久化
      const next = expanded ? [id] : [];
      return { settings: { ...s.settings, ruleUi: { ...s.settings.ruleUi, expanded: next } } };
    });
    get().updateSettings({ ruleUi: get().settings.ruleUi });
  },

  setRulesPinned: (pinned) => {
    set((s) => ({
      settings: {
        ...s.settings,
        // 记下「这是用户自己的选择」：否则下次启动会被当成旧默认值，迁不回用户要的形态
        ruleUi: { ...s.settings.ruleUi, pinned, pinnedTouched: true, collapsed: false },
      },
    }));
    get().updateSettings({ ruleUi: get().settings.ruleUi });
  },

  dismissRulesEdgeHint: () => get().updateSettings({ rulesEdgeHintSeen: true }),
  dismissOnboard: () => get().updateSettings({ onboardDismissed: true }),

  setLayoutNarrow: (narrow) => {
    set({ layoutNarrow: narrow });
  },

  rememberRuleInput: (field, value) => {
    const { ruleHistory } = get();
    const current = ruleHistory.fields[field] ?? [];
    const next = pushHistoryEntry(current, value, ruleHistory.limit);
    if (next === current) return;
    const history: RuleHistory = { ...ruleHistory, fields: { ...ruleHistory.fields, [field]: next } };
    set({ ruleHistory: history });
    persistHistory(history);
  },

  deleteRuleHistoryEntry: (field, value) => {
    const { ruleHistory } = get();
    const current = ruleHistory.fields[field];
    if (!current) return;
    const next = removeHistoryEntry(current, value);
    const fields = { ...ruleHistory.fields };
    if (next.length > 0) fields[field] = next;
    else delete fields[field];
    const history: RuleHistory = { ...ruleHistory, fields };
    set({ ruleHistory: history });
    persistHistory(history);
  },

  clearRuleHistory: (field) => {
    const { ruleHistory } = get();
    const fields = { ...ruleHistory.fields };
    if (field) {
      if (!(field in fields)) return;
      delete fields[field];
    } else {
      if (Object.keys(fields).length === 0) return;
      for (const key of Object.keys(fields)) delete fields[key];
    }
    const history: RuleHistory = { ...ruleHistory, fields };
    set({ ruleHistory: history });
    persistHistory(history);
  },

  setHistoryLimit: (limit) => {
    const history = applyHistoryLimit(get().ruleHistory, clampHistoryLimit(limit));
    set({ ruleHistory: history });
    persistHistory(history);
  },

  openPreview: () => {
    if (!get().entries.length) {
      get().showToast('info', translate('toast.needFiles'));
      return;
    }
    set({ previewOpen: true });
  },
  closePreview: () => set({ previewOpen: false }),
  setApplyPolicy: (policy) => {
    set({ applyPolicy: policy });
    get().updateSettings({ conflictPolicy: policy });
  },

  applyRows: async (rows, policy) => {
    const s = get();
    if (s.applying) return;
    const candidates = rows.filter(
      (r) => r.entry.selected && r.newName !== r.entry.name && r.status !== 'invalid' && r.status !== 'off',
    );
    if (!candidates.length) {
      get().showToast('warn', translate('toast.noExecutable'));
      return;
    }
    const items: ApplyItemDto[] = candidates.map((r) => ({
      id: r.entry.id,
      source: r.entry.path,
      targetName: r.newName,
      isDir: r.entry.isDir,
    }));
    const options = {
      policy,
      skipReadonly: s.settings.readonlySkip,
      windowsSafe: s.settings.strictWindowsNames,
      roots: Array.from(new Set(candidates.map((r) => r.entry.parent))),
    };

    set({ applying: true });
    try {
      if (s.isDemo) {
        const result = demoApply(s.entries, rows, policy, s.env);
        const batches = [result.batch, ...s.demoBatches];
        const demoEntries = result.entries.map((e) => {
          const prev = s.entries.find((x) => x.id === e.id);
          return prev?.addedSeq != null ? { ...e, addedSeq: prev.addedSeq } : e;
        });
        set({
          entries: demoEntries,
          // 手填名挂在旧路径上：改名成功后旧键已无对应条目，顺手清理
          nameOverrides: pruneOverrides(s.nameOverrides, demoEntries),
          demoBatches: batches,
          batches: batches.map(demoSummary),
          lastBatchId: result.batch.id,
          applying: false,
          previewOpen: false,
        });
        get().showToast(
          'success',
          translate('toast.demoApplied', { applied: result.applied.length, skipped: result.skipped.length }),
        );
        const s2 = get();
        void get().refreshDisk(computePreview(demoEntries, s2.rules, previewOptionsFrom({
          env: s2.env,
          settings: s2.settings,
          diskExists: s2.diskExists,
          meta: s2.metaFields,
          sniff: s2.sniffTypes,
          facts: s2.fileFacts,
          nameOverrides: s2.nameOverrides,
          emptyNameFallbackDefault: translate('settings.emptyFallbackPlaceholder'),
        })).rows);
        logger.info('apply.demo', '演示改名', { applied: result.applied.length });
        return;
      }

      const { applyPlan } = await import('./lib/bridge');
      set({ applyProgress: { phase: 'prepare', done: 0, total: items.length, current: '' } });
      const unlisten = await onApplyProgress((progress) => set({ applyProgress: progress }));
      let outcome: ApplyOutcome;
      try {
        outcome = await queue.enqueue(translate('store.applyBatch'), async (ctx) => {
          ctx.setProgress(0.1, translate('store.writeJournal'));
          const res = await applyPlan(items, options);
          ctx.setProgress(1, translate('store.done'));
          return res;
        });
      } finally {
        unlisten();
        set({ applyProgress: null });
      }
      const cancelled = outcome.batch.state === 'cancelled';
      const map = new Map(outcome.applied.map((a) => [a.id, a.to]));
      const entries = get().entries.map((e) => {
        const to = map.get(e.id);
        if (!to) return e;
        return { ...e, path: to, name: baseName(to), parent: parentPath(to) };
      });
      set((s1) => ({
        entries, applying: false, previewOpen: false, lastBatchId: outcome.batch.id,
        // 已应用的行换了路径：旧路径上的手填名随之失效
        nameOverrides: pruneOverrides(s1.nameOverrides, entries),
        failureReport: buildFailureReport(outcome, items.length),
      }));
      await get().refreshBatches();
      const permissionFailed = outcome.failed.filter((f) => isPermissionRelated(f.code)).length
        + outcome.skipped.filter((s2) => isPermissionRelated(s2.code)).length;
      get().showToast(
        cancelled ? 'warn' : outcome.failed.length ? 'warn' : 'success',
        cancelled
          ? translate('toast.cancelled', { applied: outcome.applied.length, skipped: outcome.skipped.length })
          : translate(permissionFailed ? 'toast.appliedPerm' : 'toast.applied', {
              applied: outcome.applied.length,
              skipped: outcome.skipped.length,
              failed: outcome.failed.length,
              perm: permissionFailed,
            }),
      );
      logger.info('apply.done', '执行改名', {
        done: outcome.applied.length,
        skipped: outcome.skipped.length,
        failed: outcome.failed.length,
        batch: outcome.batch.id,
        cancelled,
      });
    } catch (err) {
      set({ applying: false });
      const message = err instanceof Error ? err.message : String(err);
      get().showToast('error', translate('toast.applyFailed', { message }));
      logger.error('apply.failed', message);
    }
  },

  cancelApply: async () => {
    const requested = await cancelApplyRequest();
    get().showToast('info', requested ? translate('toast.cancelRequested') : translate('toast.noRunning'));
  },

  undoBatch: async (id, quiet = false) => {
    const s = get();
    if (s.undoBusy || s.applying) return;
    set({ undoBusy: true });
    try {
      if (s.isDemo) {
        const batch = s.demoBatches.find((b) => b.id === id);
        if (!batch) throw new Error(translate('toast.demoBatchMissing'));
        if (batch.state === 'undone') throw new Error(translate('toast.alreadyUndone'));
        const restored = new Map<string, string>();
        for (const item of batch.items) {
          if (item.state !== 'done') continue;
          restored.set(normalizePath(item.to, s.env), item.from);
        }
        const entries = s.entries.map((e) => {
          const from = restored.get(normalizePath(e.path, s.env));
          if (!from) return e;
          return { ...e, path: from, name: baseName(from), parent: parentPath(from) };
        });
        const demoBatches = s.demoBatches.map((b) => (b.id === id ? { ...b, state: 'undone' as const } : b));
        set({ entries, demoBatches, batches: demoBatches.map(demoSummary), undoBusy: false });
        if (!quiet) get().showToast('success', translate('toast.demoUndone', { count: restored.size }));
        logger.info('undo.demo', '演示撤销', { count: restored.size });
        return;
      }
      const { undoBatch } = await import('./lib/bridge');
      const outcome = await queue.enqueue(translate('store.undoBatch'), async (ctx) => {
        ctx.setProgress(0.2, translate('store.readJournal'));
        return undoBatch(id);
      });
      const restored = new Map(outcome.restored.map((r) => [normalizePath(r.from, s.env), r.to]));
      let entries = get().entries.map((e) => {
        const to = restored.get(normalizePath(e.path, s.env));
        if (!to) return e;
        return { ...e, path: to, name: baseName(to), parent: parentPath(to) };
      });
      // 时间 / 属性撤销：按批次 before 值回填列表显示
      const opPatches = new Map<string, Record<string, unknown>>();
      for (const op of outcome.batch.ops ?? []) {
        try {
          const before = JSON.parse(op.before || '{}') as Record<string, unknown>;
          const patch =
            op.kind === 'time' && typeof before.mtime === 'number'
              ? { modified: before.mtime }
              : op.kind === 'attrs' && typeof before.readonly === 'boolean'
                ? { readonly: before.readonly }
                : null;
          if (patch) opPatches.set(normalizePath(op.path, s.env), patch);
        } catch {
          // 旧批次 before 可能为空，忽略
        }
      }
      if (opPatches.size) {
        entries = entries.map((e) => {
          const patch = opPatches.get(normalizePath(e.path, s.env));
          return patch ? { ...e, ...patch } : e;
        });
      }
      set({ entries, undoBusy: false });
      if (!quiet) await get().refreshBatches();
      logger.info('undo.done', '撤销批次', { batch: id, restored: outcome.restored.length, failed: outcome.failed.length });
      if (quiet) return;
      const skippedFields = outcome.skippedFields ?? [];
      const skippedCreation = skippedFields.some((f) => f.field === 'creation');
      get().showToast(
        outcome.failed.length ? 'warn' : 'success',
        skippedCreation
          ? translate('toast.undoDoneSkippedBtime', {
              restored: outcome.restored.length,
              failed: outcome.failed.length,
              platform: get().env?.os === 'macos' ? 'macOS' : 'Linux',
            })
          : translate('toast.undoDone', { restored: outcome.restored.length, failed: outcome.failed.length }),
      );
    } catch (err) {
      set({ undoBusy: false });
      const message = err instanceof Error ? err.message : String(err);
      get().showToast('error', translate('toast.undoFailed', { message }));
      logger.error('undo.failed', message);
    }
  },

  /** 多级撤销：从最新批次依次回退到指定批次（含）。较新的批次必须都可撤销。 */
  undoUntil: async (id) => {
    const s = get();
    if (s.undoBusy || s.applying) return;
    const index = s.batches.findIndex((b) => b.id === id);
    if (index < 0) {
      get().showToast('info', translate('toast.batchMissing'));
      return;
    }
    const chain = s.batches.slice(0, index + 1).filter((b) => b.undoable);
    const blocked = s.batches.slice(0, index + 1).length - chain.length;
    if (blocked > 0) {
      get().showToast('warn', translate('toast.undoBlocked', { count: blocked }));
      return;
    }
    for (const batch of chain) {
      await get().undoBatch(batch.id, true);
    }
    await get().refreshBatches();
    const undone = get().batches.slice(0, index + 1).filter((b) => b.state === 'undone').length;
    get().showToast('success', translate('toast.undoUntil', { undone, total: index + 1 }));
    logger.info('undo.until', '多级撤销', { target: id, batches: index + 1, undone });
  },

  undoLast: async () => {
    const s = get();
    const candidate = s.batches.find((b) => b.undoable);
    if (!candidate) {
      get().showToast('info', translate('toast.noUndoable'));
      return;
    }
    await get().undoBatch(candidate.id);
  },

  refreshBatches: async () => {
    const s = get();
    if (s.isDemo) {
      set({ batches: s.demoBatches.map(demoSummary) });
      return;
    }
    const batches = await listBatches();
    set({ batches, lastBatchId: batches[0]?.id ?? null });
  },

  refreshDisk: async (rows) => {
    const s = get();
    if (s.isDemo) return;
    const targets = Array.from(
      new Set(
        rows
          .filter((r) => r.entry.selected && r.newName !== r.entry.name && r.status !== 'invalid' && r.status !== 'off')
          .map((r) => targetPath(r.entry.parent, r.newName, s.env)),
      ),
    );
    if (!targets.length) {
      if (Object.keys(s.diskExists).length) set({ diskExists: {} });
      return;
    }
    try {
      const flags = await pathsExist(targets);
      const map: Record<string, boolean> = {};
      targets.forEach((t, i) => {
        if (flags[i]) map[normalizePath(t, s.env)] = true;
      });
      if (JSON.stringify(map) !== JSON.stringify(get().diskExists)) set({ diskExists: map });
    } catch (err) {
      logger.warn('diskcheck.failed', String(err));
    }
  },

  openDrawer: (drawer) => set({ drawer }),
  closeDrawer: () => set({ drawer: null }),
  setInfoTab: (tab) => set({ drawer: 'info', infoTab: tab }),

  openInspector: (mode) => {
    set((s) => ({ inspector: { open: true, mode: mode ?? s.inspector.mode } }));
  },
  closeInspector: () => {
    set((s) => ({ inspector: { ...s.inspector, open: false } }));
  },
  setInspectorMode: (mode) => {
    set({ inspector: { open: true, mode } });
  },

  openShortcuts: () => set({ drawer: 'info', infoTab: 'shortcuts' }),
  setShortcutRecording: (recording) => set({ shortcutRecording: recording }),

  setShortcut: (id, binding) => {
    // 空串 = 主动解绑：规则链这类可选命令允许「不使用快捷键」
    if (!binding.trim()) {
      get().updateSettings({ shortcuts: { ...get().settings.shortcuts, [id]: '' } });
      return true;
    }
    const normalized = normalizeBinding(binding);
    if (!normalized) return false;
    const shortcuts = { ...get().settings.shortcuts, [id]: normalized };
    const conflict = conflictOf(id, normalized, shortcuts);
    if (conflict) {
      get().showToast('warn', translate('shortcuts.conflict', { name: translate(`shortcuts.${conflict}`) }));
      return false;
    }
    get().updateSettings({ shortcuts });
    return true;
  },

  resetShortcuts: () => get().updateSettings({ shortcuts: { ...DEFAULT_SHORTCUTS } }),

  finishOps: async (outcome, mode) => {
    const s = get();
    let entries = s.entries;
    if (mode === 'move') {
      const map = new Map(outcome.applied.map((a) => [a.id, a.target ?? a.path]));
      entries = entries.map((e) => {
        const to = map.get(e.id);
        if (!to) return e;
        return { ...e, path: to, name: baseName(to), parent: parentPath(to) };
      });
    } else {
      const changes = new Map(outcome.applied.map((a) => [a.id, a.after]));
      entries = entries.map((e) => {
        const raw = changes.get(e.id);
        if (!raw) return e;
        const patch: Record<string, unknown> = {};
        try {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          if (mode === 'time' && typeof parsed.mtime === 'number') patch.modified = parsed.mtime;
          if (mode === 'attrs' && typeof parsed.readonly === 'boolean') patch.readonly = parsed.readonly;
        } catch {
          return e;
        }
        return Object.keys(patch).length ? { ...e, ...patch } : e;
      });
    }
    set({ entries, lastBatchId: outcome.batch.id });
    await get().refreshBatches();
    const labelKey = mode === 'time' ? 'toast.opsTime' : mode === 'attrs' ? 'toast.opsAttrs' : 'toast.opsMove';
    const label = translate(labelKey);
    get().showToast(
      outcome.failed.length ? 'warn' : 'success',
      translate('toast.opsDone', {
        label,
        applied: outcome.applied.length,
        skipped: outcome.skipped.length,
        failed: outcome.failed.length,
      }),
    );
    logger.info(`ops.${mode}.done`, label, {
      done: outcome.applied.length,
      skipped: outcome.skipped.length,
      failed: outcome.failed.length,
      batch: outcome.batch.id,
    });
  },

  showToast: (kind, text) => {
    toastSeq += 1;
    const id = toastSeq;
    set({ toast: { id, kind, text } });
    window.setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 4500);
  },
  /**
   * 把一条附带结论接到当前提示条后面：同一轮操作的主结果（例如「已添加 3 个对象」）
   * 不能被后台顺带得出的结论（重复扫描、体积统计…）顶掉，否则读屏用户只听到最后一句。
   * 没有在用提示条时退化成普通提示。
   */
  appendToast: (text) => {
    const current = get().toast;
    if (!current) {
      get().showToast('info', text);
      return;
    }
    if (current.text.includes(text)) return;
    get().showToast(current.kind, `${current.text}；${text}`);
  },
  dismissToast: () => set({ toast: null }),

  setTheme: (theme) => {
    applyTheme(theme);
    get().updateSettings({ theme });
  },

  setPalette: (palette) => {
    applyPalette(palette);
    get().updateSettings({ palette });
  },

  updateSettings: (patch) => {
    // 同 init：归一化只做一次，任何写入路径进来的设置都补齐默认值，
    // 免得某条路径用原始对象覆盖掉规则栏等新字段。
    const settings = normalizeSettings(settingsStore.save(patch));
    set({ settings, applyPolicy: settings.conflictPolicy });
    if (patch.theme) applyTheme(patch.theme);
    if (patch.palette) applyPalette(patch.palette);
    if (patch.uiStyle) applyUiStyle(patch.uiStyle);
    if (patch.language) {
      setUiLocale(patch.language === 'system' ? detectLocale(navigator.language) : patch.language);
    }
  },

  relaunchElevated: async () => {
    if (!isDesktop) {
      get().showToast('info', translate('toast.demoNoElevate'));
      return;
    }
    if (get().env?.os !== 'windows') {
      // 兜底：非 Windows 没有 UAC 也不支持管理员重启，不调用命令、不弹失败提示
      logger.info('elevation.unsupported', '当前平台不支持以管理员身份重启，已忽略');
      return;
    }
    try {
      const { relaunchAsAdmin } = await import('./lib/bridge');
      // UAC 确认前先落盘列表；重启后由一次性标记消费，普通冷启动仍保持空列表。
      const state = get();
      try {
        persistSession(state.entries, state.manualOrder, state.nameOverrides);
        localStorage.setItem(ELEVATION_RESTORE_KEY, '1');
      } catch {
        // 存储不可用时仍允许提权，只是无法带回列表
      }
      const started = await relaunchAsAdmin();
      if (!started) {
        try { localStorage.removeItem(ELEVATION_RESTORE_KEY); } catch { /* 忽略 */ }
        set({ elevationMessage: translate('store.elevCancelDetail') });
        get().showToast('warn', translate('toast.elevationCancelled'));
        logger.info('elevation.cancelled', '用户取消 UAC');
        return;
      }
      set({ elevationMessage: translate('store.elevRestarting') });
      get().showToast('info', translate('toast.elevationStarting'));
      logger.info('elevation.started', '已请求 runas 重启');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ elevationMessage: translate('store.elevFailedDetail', { message }) });
      get().showToast('error', translate('toast.elevationFailed', { message }));
      logger.error('elevation.failed', message);
    }
  },

  dismissUipiNotice: () => set({ uipiNotice: false }),
  dismissElevationMessage: () => set({ elevationMessage: null }),
  dismissMigrationNotice: () => get().updateSettings({ migrationNoticeDismissed: true }),
  importLegacy: async () => {
    try {
      const report = await importLegacyData();
      get().showToast(
        'success',
        translate('migration.importDone', { imported: report.imported, skipped: report.skipped }),
      );
      logger.info('migration.import', '已从旧版导入数据', {
        imported: report.imported,
        skipped: report.skipped,
        backup: report.backupDir,
      });
      void get().refreshBatches();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      get().showToast('error', translate('migration.importFailed', { message }));
      logger.error('migration.import.failed', message);
    }
  },
  closeFailureReport: () => set({ failureReport: null }),
  acknowledgeFailure: (id) =>
    set((s) => {
      if (!s.failureReport) return {};
      const items = s.failureReport.items.filter((item) => item.id !== id);
      return { failureReport: items.length ? { ...s.failureReport, items } : null };
    }),
  loadMetaFields: async (paths) => {
    if (!isDesktop || !paths.length) return;
    const missing = paths.filter((p) => !get().metaFields[p]);
    if (!missing.length) return;
    try {
      const fields = await renameFields(missing);
      set((s) => ({
        metaFields: {
          ...s.metaFields,
          ...Object.fromEntries(fields.map((f) => [f.path, f])),
        },
      }));
    } catch (err) {
      logger.warn('meta.fields', err instanceof Error ? err.message : String(err));
    }
  },

  loadSniffTypes: async (paths) => {
    // 浏览器演示模式下没有真实文件，嗅探结果为「识别不出」，保持原名
    if (!isDesktop || !paths.length) return;
    const known = get().sniffTypes;
    const missing = paths.filter((p) => !(p in known));
    if (!missing.length) return;
    try {
      const items = await sniffExtensions(missing);
      set((s) => ({
        sniffTypes: {
          ...s.sniffTypes,
          ...Object.fromEntries(items.map((f) => [f.path, f.ext])),
        },
      }));
    } catch (err) {
      logger.warn('ext.sniff', err instanceof Error ? err.message : String(err));
    }
  },

  loadFileFacts: async (paths, algos) => {
    if (!paths.length || !algos.length) return;
    const token = hashAbortToken;
    const job = async () => {
      if (token !== hashAbortToken) return;
      const missing = paths.filter((p) => {
        const fact = get().fileFacts[p];
        // 失败过的文件不再自动重试，避免每次预览都重复 I/O
        if (fact?.error) return false;
        return !fact || algos.some((algo) => !fact[algo as keyof EntryFacts]);
      });
      if (!missing.length) return;
      if (!isDesktop) {
        // 演示模式没有真实文件：给出一组稳定示例值，保证变量面板与预览可演示
        set((s) => ({
          fileFacts: {
            ...s.fileFacts,
            ...Object.fromEntries(missing.map((p) => [p, demoFacts(p)])),
          },
        }));
        return;
      }
      const chunk = 24;
      set({ hashBusy: true, hashProgress: { done: 0, total: missing.length, current: '' } });
      try {
        for (let i = 0; i < missing.length; i += chunk) {
          if (token !== hashAbortToken) break;
          const slice = missing.slice(i, i + chunk);
          const result = await fileHashes(slice, algos);
          const facts: Record<string, EntryFacts> = {};
          for (const item of result) {
            facts[item.path] = item.error
              ? { error: item.error }
              : {
                  ...(item.crc32 ? { crc32: item.crc32 } : {}),
                  ...(item.md5 ? { md5: item.md5 } : {}),
                  ...(item.sha1 ? { sha1: item.sha1 } : {}),
                };
          }
          set((s) => ({
            fileFacts: { ...s.fileFacts, ...facts },
            hashProgress: {
              done: Math.min(i + slice.length, missing.length),
              total: missing.length,
              current: slice[slice.length - 1] ?? '',
            },
          }));
        }
      } catch (err) {
        logger.warn('hash.failed', err instanceof Error ? err.message : String(err));
        get().showToast('warn', translate('toast.hashFailed', {
          message: err instanceof Error ? err.message : String(err),
        }));
      } finally {
        if (token === hashAbortToken) set({ hashBusy: false, hashProgress: null });
      }
    };
    // 串行排队：规则/勾选变化可能连续触发，避免重复读取同一批文件
    hashQueue = hashQueue.then(job, job);
    await hashQueue;
  },

  cancelLoadFileFacts: async () => {
    if (!get().hashBusy) return;
    hashAbortToken += 1;
    set({ hashBusy: false, hashProgress: null });
    try {
      await cancelFileHashes();
    } catch {
      /* 取消失败不影响已完成的文件 */
    }
  },

  openMetadata: async (entry) => {
    set({
      metadata: { open: true, loading: true, path: entry.path, name: entry.name, info: null, error: null },
    });
    try {
      const { readMetadata } = await import('./lib/bridge');
      const info = await readMetadata(entry.path);
      set((s) => (s.metadata.path === entry.path ? { metadata: { ...s.metadata, loading: false, info } } : {}));
      logger.info('metadata.read', '读取只读元数据', { path: entry.path, kind: info.kind });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set((s) => (s.metadata.path === entry.path ? { metadata: { ...s.metadata, loading: false, error: message } } : {}));
      logger.warn('metadata.failed', message, { path: entry.path });
    }
  },

  closeMetadata: () =>
    set({ metadata: { open: false, loading: false, path: '', name: '', info: null, error: null } }),

  openPlanExport: () => {
    const rules = get().rules;
    if (!rules.length) {
      get().showToast('info', translate('toast.planEmpty'));
      return;
    }
    set({ planDialog: { mode: 'export', name: translate('plan.defaultName'), count: rules.length } });
  },

  openPlanImport: async () => {
    try {
      const { openTextFile } = await import('./lib/bridge');
      const res = await openTextFile(planFilter());
      if (res.canceled) return;
      if (res.error) {
        set({
          planDialog: {
            mode: 'import',
            fileName: res.path ?? translate('plan.unknownFile'),
            name: '',
            rules: [],
            warnings: [],
            error: res.error,
            checksumOk: false,
          },
        });
        return;
      }
      const validation = parsePlan(res.text ?? '', res.path);
      set({
        planDialog: {
          mode: 'import',
          fileName: res.path ?? translate('plan.defaultFile'),
          name: validation.name,
          rules: validation.rules,
          warnings: validation.warnings,
          error: validation.error ?? null,
          version: validation.version,
          checksumOk: validation.checksumOk,
        },
      });
      logger.info('plan.import.read', '读取方案文件', {
        file: res.path,
        rules: validation.rules.length,
        ok: validation.ok,
      });
    } catch (err) {
      get().showToast('error', translate('toast.planImportFailed', { message: err instanceof Error ? err.message : String(err) }));
    }
  },

  setPlanName: (name) =>
    set((s) => (s.planDialog && s.planDialog.mode === 'export' ? { planDialog: { ...s.planDialog, name } } : {})),

  closePlanDialog: () => set({ planDialog: null }),

  confirmPlanExport: async () => {
    const dialog = get().planDialog;
    if (!dialog || dialog.mode !== 'export') return;
    const safe = dialog.name.trim().replace(/[\\/:*?"<>|]/g, '_') || translate('plan.defaultName');
    const text = serializePlan(dialog.name, get().rules);
    try {
      const { saveTextFile } = await import('./lib/bridge');
      const res = await saveTextFile(`${safe}.json`, text, planFilter());
      if (res.canceled) return;
      if (!res.ok) {
        get().showToast('error', translate('toast.planFailed', { message: res.error ?? '' }));
        return;
      }
      set({ planDialog: null });
      get().showToast(
        'success',
        res.backup
          ? translate('toast.planSavedBackup', { path: res.backup })
          : translate('toast.planSaved', { path: res.path ?? '' }),
      );
      logger.info('plan.export.done', '保存方案', { path: res.path, backup: res.backup ?? null });
    } catch (err) {
      get().showToast('error', translate('toast.planFailed', { message: err instanceof Error ? err.message : String(err) }));
    }
  },

  confirmPlanImport: () => {
    const dialog = get().planDialog;
    if (!dialog || dialog.mode !== 'import' || dialog.error) return;
    const replaced = get().rules.length;
    set({ rules: normalizeRules(dialog.rules), openRuleId: null, planDialog: null });
    get().showToast(
      dialog.warnings.length ? 'warn' : 'success',
      translate('plan.toastImported', {
        name: dialog.name || translate('plan.defaultName'),
        count: dialog.rules.length,
        replaced: replaced ? translate('plan.toastReplaced', { count: replaced }) : '',
        warning: dialog.warnings.length ? translate('plan.toastWarning', { warning: dialog.warnings[0] }) : '',
      }),
    );
    logger.info('plan.import.done', '导入方案', { rules: dialog.rules.length, replaced });
    void pushRecentPlan(dialog.name || translate('plan.defaultName'), dialog.rules);
  },

  openPlans: () => set({ plansOpen: true }),

  closePlans: () => set({ plansOpen: false }),

  loadSavedPlan: (name, rules, params) => {
    const normalized = normalizeRules(rules);
    if (!normalized.length) {
      get().showToast('warn', translate('plans.empty'));
      return;
    }
    const replaced = get().rules.length;
    // 方案参数：只写非空槽，空槽保持设置里的全局值不动
    const patch = planParamsPatch(params);
    const applied = Object.keys(patch).length;
    if (applied) get().updateSettings(patch as Partial<AppSettings>);
    set({ rules: normalized, openRuleId: null, plansOpen: false });
    void pushRecentPlan(name, normalized, params);
    get().showToast(
      'success',
      applied
        ? translate('plans.loadedWithParams', { name, count: normalized.length, replaced, params: applied })
        : translate('plans.loaded', { name, count: normalized.length, replaced }),
    );
    logger.info('plans.loaded', '从方案库载入', { name, rules: normalized.length, replaced, params: applied });
  },

  openPlanRun: (plan) => {
    const normalized = normalizeRules(plan.rules);
    if (!normalized.length) {
      get().showToast('warn', translate('plans.empty'));
      return;
    }
    // 参数先落进全局设置：后续逐目录预览与执行都读同一份取值
    const patch = planParamsPatch(plan.params);
    if (Object.keys(patch).length) get().updateSettings(patch as Partial<AppSettings>);
    set({
      rules: normalized,
      openRuleId: null,
      plansOpen: false,
      planRun: { name: plan.name, rules: normalized, params: plan.params },
    });
  },

  closePlanRun: () => set({
    planRun: null, planRunBusy: false, planRunPhase: 'idle', planRunCurrent: '', planRunDone: 0, planRunResults: [],
  }),

  runPlanDirs: async (dirs, mode) => {
    const s0 = get();
    if (!dirs.length || s0.planRunBusy || s0.applying || s0.scanning) return;
    const total = dirs.length;
    const results: PlanDirResult[] = [];
    set({ planRunBusy: true, planRunPhase: mode === 'scan' ? 'scan' : 'apply', planRunCurrent: dirs[0] ?? '', planRunDone: 0, planRunResults: [] });
    try {
      for (const dir of dirs) {
        set({ planRunCurrent: dir });
        const st = get();
        let entries: Entry[] = [];
        try {
          const res = await scanPaths([dir], {
            recursive: st.recursive,
            includeFiles: true,
            includeDirs: st.includeDirs,
            includePatterns: splitPatterns(st.includePattern),
            excludePatterns: splitPatterns(st.excludePattern),
            includeHidden: st.includeHidden,
          });
          entries = res.entries.map((e: ScanEntryDto) => ({ ...e, selected: true }));
        } catch (err) {
          const stat = { total: 0, selected: 0, ready: 0, unchanged: 0, conflict: 0, blocked: 0 };
          results.push({ ...emptyResult(dir, stat), error: err instanceof Error ? err.message : String(err) });
          set({ planRunResults: [...results], planRunDone: results.length });
          continue;
        }
        // 批量预览完全不读当前列表：本目录的条目与设置现算一份，避免污染主界面状态
        const preview = computePreview(entries, st.rules, previewOptionsFrom({
          env: st.env,
          settings: st.settings,
          diskExists: st.diskExists,
          meta: st.metaFields,
          sniff: st.sniffTypes,
          facts: st.fileFacts,
          nameOverrides: st.nameOverrides,
          emptyNameFallbackDefault: translate('settings.emptyFallbackPlaceholder'),
        }));
        const stat = summarizeRows(preview.rows, st.settings.readonlySkip);
        const item = emptyResult(dir, stat);
        item.note = firstBlockedNote(preview.rows);
        if (mode === 'apply' && stat.ready > 0) {
          try {
            const { applyPlan } = await import('./lib/bridge');
            const outcome = await applyPlan(
              toApplyItems(preview.rows),
              applyOptionsFor(preview.rows, get().applyPolicy, st.settings.readonlySkip, st.settings.strictWindowsNames),
            );
            item.batch = outcome.batch.id;
            item.applied = outcome.applied.length;
            item.skipped = outcome.skipped.length;
            item.failed = outcome.failed.length;
          } catch (err) {
            item.error = err instanceof Error ? err.message : String(err);
          }
        }
        results.push(item);
        set({ planRunResults: [...results], planRunDone: results.length });
      }
      if (mode === 'apply') await get().refreshBatches();
      logger.info('planRun.done', '方案跑多目录', { dirs: total, mode, applied: results.reduce((n, r) => n + r.applied, 0) });
    } finally {
      set({ planRunBusy: false, planRunPhase: 'done', planRunCurrent: '', planRunResults: [...results], planRunDone: results.length });
    }
  },

  openCommands: () => set({ drawer: 'info', infoTab: 'commands' }),

  applyCommand: (name, rules, policy) => {
    const normalized = normalizeRules(rules);
    if (!normalized.length) {
      get().showToast('warn', translate('plans.empty'));
      return;
    }
    const replaced = get().rules.length;
    get().setApplyPolicy(policy);
    // 套用后规则链已进规则面板，信息抽屉不再是当前任务，直接收起（对齐旧弹窗行为）
    set((s) => ({ rules: normalized, openRuleId: null, drawer: s.drawer === 'info' ? null : s.drawer }));
    void pushRecentPlan(name, normalized);
    get().showToast('success', translate('commands.applied', { name, count: normalized.length, replaced }));
    logger.info('commands.apply', '套用命令', { name, rules: normalized.length, policy, replaced });
  },

  runCommand: (name, rules, policy) => {
    if (!get().entries.length) {
      get().showToast('info', translate('commands.needFiles'));
      return;
    }
    const normalized = normalizeRules(rules);
    if (!normalized.length) {
      get().showToast('warn', translate('plans.empty'));
      return;
    }
    const replaced = get().rules.length;
    get().setApplyPolicy(policy);
    set((s) => ({ rules: normalized, openRuleId: null, drawer: s.drawer === 'info' ? null : s.drawer, previewOpen: true }));
    void pushRecentPlan(name, normalized);
    get().showToast('success', translate('commands.running', { name, count: normalized.length, replaced }));
    logger.info('commands.run', '运行命令', { name, rules: normalized.length, policy, replaced });
  },

  openSnapshots: async () => {    set({ snapshotOpen: true, snapshotPlan: null, snapshotPlanFor: null, snapshotResult: null });
    const snapshots = await listSnapshots();
    set({ snapshots });
  },

  closeSnapshots: () =>
    set({ snapshotOpen: false, snapshotPlan: null, snapshotPlanFor: null, snapshotResult: null, snapshotProgress: null }),

  setSnapshotHash: (on) => set({ snapshotHash: on }),

  createSnapshotNow: async () => {
    const s = get();
    if (s.isDemo) {
      get().showToast('info', translate('snapshot.demoOnly'));
      return;
    }
    if (s.snapshotBusy) return;
    // 快照记录的 from→to 必须与界面看到的一致：选项一律走 previewOptionsFrom，
    // 少传「非法字符替换/长度上限/手填名」等字段会让回滚目标名与真实写盘名分叉
    const rows = computePreview(s.entries, s.rules, previewOptionsFrom({
      env: s.env,
      settings: s.settings,
      diskExists: s.diskExists,
      meta: s.metaFields,
      sniff: s.sniffTypes,
      facts: s.fileFacts,
      nameOverrides: s.nameOverrides,
      emptyNameFallbackDefault: translate('settings.emptyFallbackPlaceholder'),
    })).rows;
    const entries = rows
      .filter((r) => r.entry.selected && r.newName !== r.entry.name && r.status !== 'invalid' && r.status !== 'off')
      .map((r) => ({ from: r.entry.path, to: targetPath(r.entry.parent, r.newName, s.env) }));
    if (!entries.length) {
      get().showToast('info', translate('snapshot.nothing'));
      return;
    }
    const roots = Array.from(new Set(rows.map((r) => r.entry.parent)));
    set({ snapshotBusy: true, snapshotProgress: { phase: 'hash', done: 0, total: entries.length, current: '' }, snapshotResult: null, snapshotPlan: null, snapshotPlanFor: null });
    const unlisten = await onSnapshotProgress((progress) => set({ snapshotProgress: progress }));
    try {
      const snap = await queue.enqueue(translate('snapshot.creating'), () =>
        createSnapshot(entries, s.snapshotHash, roots),
      );
      set({ snapshots: await listSnapshots(), snapshotProgress: null, snapshotResult: null });
      get().showToast(
        'success',
        translate('snapshot.created', {
          count: snap.entryCount,
          hashed: snap.hashed,
          skipped: snap.skipped ? translate('snapshot.skippedCount', { count: snap.skipped }) : '',
        }),
      );
      logger.info('snapshot.create.done', '生成快照', {
        id: snap.id,
        entries: snap.entryCount,
        hashed: snap.hashed,
        skipped: snap.skipped,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes('已取消')) {
        get().showToast('info', translate('snapshot.cancelled'));
      } else {
        get().showToast('error', translate('snapshot.createFailed', { message }));
      }
    } finally {
      unlisten();
      set({ snapshotBusy: false, snapshotProgress: null });
    }
  },

  cancelSnapshotNow: async () => {
    await cancelSnapshot();
  },

  previewSnapshotRestore: async (id) => {
    try {
      const plan = await previewSnapshot(id);
      set({ snapshotPlan: plan, snapshotPlanFor: id, snapshotResult: null });
    } catch (err) {
      get().showToast('error', translate('snapshot.previewFailed', { message: err instanceof Error ? err.message : String(err) }));
    }
  },

  cancelSnapshotPlan: () => set({ snapshotPlan: null, snapshotPlanFor: null }),

  confirmSnapshotRestore: async () => {
    const s = get();
    const id = s.snapshotPlanFor;
    if (!id || s.snapshotBusy) return;
    set({ snapshotBusy: true, snapshotProgress: { phase: 'verify', done: 0, total: 0, current: '' } });
    const unlisten = await onSnapshotProgress((progress) => set({ snapshotProgress: progress }));
    try {
      const result = await queue.enqueue(translate('snapshot.restoring'), () => restoreSnapshot(id));
      const moved = new Map(result.restored.map((c) => [c.from, c.to]));
      const entries = get().entries.map((e) => {
        const to = moved.get(e.path);
        if (!to) return e;
        return { ...e, path: to, name: baseName(to), parent: parentPath(to) };
      });
      set({ entries, snapshotResult: result, snapshotPlan: null, snapshotPlanFor: null });
      await get().refreshBatches();
      const movedCount = result.restored.length;
      get().showToast(
        result.skipped.length || result.failed.length ? 'warn' : 'success',
        translate('snapshot.restored', {
          count: movedCount,
          skipped: result.skipped.length,
          failed: result.failed.length,
        }),
      );
      logger.info('snapshot.restore.done', '还原快照', {
        snapshot: id,
        restored: movedCount,
        skipped: result.skipped.length,
        failed: result.failed.length,
        batch: result.batch?.id ?? null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes('已取消')) {
        get().showToast('info', translate('snapshot.cancelled'));
      } else {
        get().showToast('error', translate('snapshot.restoreFailed', { message }));
      }
    } finally {
      unlisten();
      set({ snapshotBusy: false, snapshotProgress: null });
    }
  },

  deleteSnapshotItem: async (id) => {
    try {
      await deleteSnapshot(id);
      set({
        snapshots: get().snapshots.filter((s) => s.id !== id),
        snapshotPlan: get().snapshotPlanFor === id ? null : get().snapshotPlan,
        snapshotPlanFor: get().snapshotPlanFor === id ? null : get().snapshotPlanFor,
      });
      get().showToast('success', translate('snapshot.deleted'));
    } catch (err) {
      get().showToast('error', translate('snapshot.deleteFailed', { message: err instanceof Error ? err.message : String(err) }));
    }
  },

  exportSnapshotItem: async (id) => {
    const s = get();
    if (s.isDemo) {
      get().showToast('info', translate('snapshot.demoOnly'));
      return;
    }
    const summary = s.snapshots.find((item) => item.id === id);
    const d = new Date(summary?.createdAt ?? Date.now());
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
    const defaultName = `renomio-snapshot-${stamp}-${summary?.entryCount ?? 0}.json`;
    const result = await exportSnapshotToFile(id, defaultName);
    if (result.canceled) return;
    if (!result.ok) {
      get().showToast('error', translate('snapshot.exportFailed', { message: result.error ?? '' }));
      return;
    }
    const fileName = (result.path ?? '').split(/[\\/]/).pop() ?? '';
    get().showToast('success', translate('snapshot.exported', {
      name: fileName,
      size: formatSize(result.bytes ?? 0),
    }));
    logger.info('snapshot.export.done', '导出快照', { id, path: result.path, bytes: result.bytes });
  },

  importSnapshotFile: async () => {
    const s = get();
    if (s.isDemo) {
      get().showToast('info', translate('snapshot.demoOnly'));
      return;
    }
    if (s.snapshotBusy) return;
    const picked = await importSnapshotFromFile();
    if (picked.canceled) return;
    if (!picked.ok || !picked.result) {
      get().showToast('error', translate('snapshot.importFailed', { message: picked.error ?? '' }));
      return;
    }
    const { snapshot, duplicate, remappedId } = picked.result;
    set({ snapshots: await listSnapshots() });
    if (duplicate) {
      get().showToast('info', translate('snapshot.importDuplicate', { count: snapshot.entryCount }));
    } else {
      get().showToast('success', translate('snapshot.imported', {
        count: snapshot.entryCount,
        remapped: remappedId ? translate('snapshot.importRemapped') : '',
      }));
    }
    logger.info('snapshot.import.done', '导入快照', {
      id: snapshot.id,
      entries: snapshot.entryCount,
      duplicate,
      remappedId,
    });
  },
}));

// 列表顺序持久化：entries 变化即写回（防抖 150ms），重启后按保存顺序恢复。
let sessionTimer: ReturnType<typeof setTimeout> | null = null;
function persistSession(entries: Entry[], manualOrder: boolean, nameOverrides: Record<string, string>) {
  try {
    const payload: SessionDto = {
      version: 3,
      manualOrder,
      nameOverrides,
      entries: entries.slice(0, 20000).map((e) => ({
        path: e.path,
        name: e.name,
        parent: e.parent,
        isDir: e.isDir,
        size: e.size,
        modified: e.modified,
        readonly: e.readonly,
        addedSeq: e.addedSeq,
        selected: e.selected,
      })),
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  } catch {
    // 隐私模式/配额不足时忽略：顺序持久化失败不影响主流程
  }
}
useApp.subscribe((state, prev) => {
  if (!state.ready || isDesktop) return;
  if (state.entries === prev.entries && state.nameOverrides === prev.nameOverrides) return;
  if (sessionTimer) clearTimeout(sessionTimer);
  sessionTimer = setTimeout(
    () => persistSession(state.entries, state.manualOrder, state.nameOverrides),
    150,
  );
});
