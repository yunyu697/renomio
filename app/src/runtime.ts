import { createLogger, createSettings, createUpdater, TaskQueue } from '@foundation';
import type { AppSettings } from './lib/types';
import { DEFAULT_SHORTCUTS } from './lib/shortcuts';
import { logToDisk } from './lib/bridge';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  palette: 'graphite',
  uiStyle: 'hig',
  language: 'system',
  strictWindowsNames: true,
  readonlySkip: false,
  conflictPolicy: 'skip',
  alwaysAdmin: false,
  replaceInvalid: false,
  invalidReplacement: '_',
  /** 名称长度上限（0 = 用平台上限）；只收紧不放宽 */
  nameMaxLength: 255,
  /** 超长名称处理：block 阻止 / truncate 截断主体保留扩展名 */
  longNameAction: 'block',
  /** 空名处理：block 阻止 / fallback 用备用名 */
  emptyNameAction: 'block',
  emptyNameFallback: '',
  /** 是否跳过带系统/隐藏属性的文件 */
  skipSystemHidden: false,
  /** USER1–USER9：供名称模板 <USERn> 使用；默认全空 */
  userVars: ['', '', '', '', '', '', '', '', ''],
  /** USER0：供名称模板 <USER0> 使用；默认空 */
  userVar0: '',
  /** 全局快捷键：默认与旧版硬编码行为一致，可在键位窗里改 */
  shortcuts: { ...DEFAULT_SHORTCUTS },
  columns: {
    name: true,
    location: true,
    size: true,
    modified: true,
    newName: true,
    status: true,
  },
  /** 默认按「判断一次改名要看什么」排：原名 → 新名 → 能否执行，位置/大小/时间排在后面 */
  columnOrder: ['name', 'newName', 'status', 'location', 'size', 'modified'],
  columnWidths: {},
  listDensity: 'comfortable',
  migrationNoticeDismissed: false,
  rulesEdgeHintSeen: false,
  onboardDismissed: false,
  rules: [],
  // 规则链默认固定成右侧常驻分栏（引导文案都指向「右侧规则链」）
  ruleUi: { expanded: [], openId: null, collapsed: false, pinned: true },
  layout: {
    // 布局只有一种：列表在左、规则链常驻在右。旧存档里的 view/sizes 在读取时被丢弃。
    view: 'files-left',
  },
};

export const settingsStore = createSettings<AppSettings>({
  key: 'rename-studio.settings',
  version: 1,
  defaults: DEFAULT_SETTINGS,
  migrate: () => null,
});

export const logger = createLogger({
  maxEntries: 400,
  persistKey: 'rename-studio.logs',
  sink: (entry) => {
    void logToDisk(entry.level, entry.event, entry.message);
  },
});

export const loggerUninstall = logger.installCrashHandlers();

export const queue = new TaskQueue(24);

export const updater = createUpdater();
