import type { CodepageMode } from './codepage';
import type { EncryptMode } from './encrypt';
import type { EncodingMode } from './encoding';
import type { ShortcutId } from './shortcuts';

export type RuleType =
  | 'add' | 'replace' | 'delete' | 'number' | 'move' | 'case' | 'ext' | 'meta' | 'map' | 'encoding'
  | 'script' | 'codepage' | 'encrypt';

export interface Entry {
  id: string;
  path: string;
  name: string;
  parent: string;
  isDir: boolean;
  size: number;
  modified: number;
  readonly: boolean;
  /** 隐藏属性（Windows 属性或名称以 . 开头），来自扫描结果 */
  hidden?: boolean;
  /** 系统属性（仅 Windows 可判定），来自扫描结果 */
  system?: boolean;
  /** 加入列表时的原始序号（只用于「恢复添加顺序」，不参与改名与执行顺序之外的任何逻辑） */
  addedSeq?: number;
  selected: boolean;
}

/** 元变量需要的内容哈希（按需计算，缺失字段为空） */
export interface EntryFacts {
  crc32?: string;
  md5?: string;
  sha1?: string;
  /** 计算失败时的原因（失败文件不再自动重试） */
  error?: string;
}

export interface EnvInfo {
  os: 'windows' | 'macos' | 'linux';
  separator: string;
  caseSensitive: boolean;
  componentLimit: number;
  pathWarnThreshold: number;
  pathHardLimit: number;
  dataDir: string;
  /** 数据目录来源：命令行 --data-dir / 环境变量 / 便携标记 / 每用户默认 */
  dataRootSource: 'cli-arg' | 'env-var' | 'portable-marker' | 'os-default';
  /** 便携模式是否真的生效（标记存在但目录不可用时为 false） */
  portable: boolean;
  /** 回落或忽略的原因；没有异常时为 null */
  dataRootNote: string | null;
  creationTimeWritable: boolean;
  longPathSupport: boolean;
}

export type ConflictPolicy = 'skip' | 'suffix' | 'overwrite';

/** 界面语言设置：跟随系统，或五种受支持语言之一。 */
export type LocaleSetting = 'system' | 'zh-CN' | 'zh-TW' | 'en-US' | 'ja-JP' | 'es-ES';

export type ColumnKey = 'name' | 'location' | 'size' | 'modified' | 'newName' | 'status';

/** 界面只有一种布局：文件列表在左、规则链常驻在右。预设布局已整体取消。 */
export type LayoutView = 'files-left';

/** 规则链折叠/展开状态（随设置持久化，重启后保留）。 */
export interface RuleUiState {
  /** 已展开编辑器的规则 id（单栏下可同时展开多条） */
  expanded: string[];
  /** 当前选中（获得焦点）的规则 id */
  openId: string | null;
  /** 整块规则栏收成窄竖条 */
  collapsed: boolean;
  /** 宽窗下固定展开：折叠/展开不随窗口变化；窄窗忽略此状态 */
  pinned: boolean;
  /**
   * 用户是否亲手改过「固定展开」。
   *
   * 1.5.10 及以前 pinned 的默认值是 false，也照这个默认值把 false 写进了设置文件；
   * 只看 pinned 就无法区分「用户明确不要常驻」和「旧默认值留下的痕迹」。
   * 默认值改成常驻以后，迁移必须靠这个标记：没标记 = 从没表过态，走新默认。
   */
  pinnedTouched?: boolean;
}

/**
 * 布局设置。
 * 多方向预设已整体取消（两张表在四种分栏方向下各有各的错位，宽度/高度拖动又各记一份，没人用得上），
 * 只剩这一种排法：文件列表在左、规则链固定常驻在右。字段保留只为兼容旧存档，读入时一律归一到唯一值。
 */
export interface LayoutState {
  view: LayoutView;
}

/** 主题选择：显式浅/深，或跟随系统（运行时随系统切换）。 */
export type ThemeSetting = 'light' | 'dark' | 'system';

/** 配色方案：完整色板，与明暗基调独立组合。 */
export type PaletteId = 'graphite' | 'paper' | 'ocean' | 'moss' | 'violet' | 'amber';

/** 界面外观：同一套布局与功能，切换 HIG / Fluent 2 / Material 3 的视觉语言。 */
export type UiStyle = 'hig' | 'fluent' | 'material';

export interface AppSettings {
  theme: ThemeSetting;
  /** 配色方案（默认石墨），与 theme 独立持久化 */
  palette: PaletteId;
  /** 界面外观（默认 Apple HIG）；与 theme / palette 三维独立 */
  uiStyle: UiStyle;
  /** 界面语言：跟随系统或五种受支持语言之一（默认 system） */
  language: LocaleSetting;
  strictWindowsNames: boolean;
  readonlySkip: boolean;
  conflictPolicy: ConflictPolicy;
  /** 启动时若未提权，尝试以管理员身份重启（默认关闭；UAC 取消后继续以普通权限运行） */
  alwaysAdmin: boolean;
  /** 自动把 Windows 非法字符替换为指定字符（默认关闭） */
  replaceInvalid: boolean;
  invalidReplacement: string;
  /** 名称长度上限（0 = 平台上限），只能收紧（默认 255） */
  nameMaxLength: number;
  /** 超长名称处理：block 阻止（默认）/ truncate 截断主体保留扩展名 */
  longNameAction: 'block' | 'truncate';
  /** 空名处理：block 阻止（默认）/ fallback 使用备用名 */
  emptyNameAction: 'block' | 'fallback';
  /** 空名备用文本（仅在 fallback 时使用，默认「未命名」） */
  emptyNameFallback: string;
  /** 跳过带系统/隐藏属性的文件（默认 false，与旧行为一致） */
  skipSystemHidden: boolean;
  /** USER1–USER9：名称模板里 <USERn> 展开为对应文本（默认全空） */
  userVars: string[];
  /** USER0：名称模板里 <USER0> 展开的文本（默认空） */
  userVar0: string;
  /** 全局快捷键绑定（命令 id → `Ctrl+Shift+K` 形式），可自定义 */
  shortcuts: Record<ShortcutId, string>;
  columns: Record<ColumnKey, boolean>;
  /** 列顺序：用户可拖动表头调整；name 固定第一列 */
  columnOrder: ColumnKey[];
  columnWidths: Partial<Record<ColumnKey, number>>;
  /** 文件列表行高：舒适（默认）/ 紧凑 */
  listDensity: 'comfortable' | 'compact';
  /** 首次启动「已导入上一版本数据」提示已关闭（默认 false，只提示一次） */
  migrationNoticeDismissed: boolean;
  /** 规则链入口移到右缘后的一次性提示已读（默认 false，只提示一次） */
  rulesEdgeHintSeen: boolean;
  /** 空列表里的三步上手卡已关闭（默认 false；关掉后不再出现） */
  onboardDismissed: boolean;
  /** 当前规则链（含执行顺序；随设置持久化，重启后顺序不变） */
  rules: Rule[];
  /** 规则栏折叠/展开状态 */
  ruleUi: RuleUiState;
  /** 文件列表与规则链的布局 */
  layout: LayoutState;
}

/** 规则之间（含顶部路径筛选模式）的冲突类型。 */
export type ConflictKind =
  | 'include-exclude'
  | 'path-overlap'
  | 'action-contradiction'
  | 'shadowed'
  | 'regex-overlap';

/** 一条冲突：同一对对象多类型命中的合并为一条。 */
export interface RuleConflict {
  key: string;
  kinds: ConflictKind[];
  /** 涉及的规则 id（路径模式冲突时为空） */
  ruleIds: string[];
  /** 涉及的筛选模式（规则动作冲突时为空） */
  patterns: string[];
  /** 命中摘要（模式文本或规则类型名），用于就地展示 */
  detail: string;
}

/** 首次启动迁移结果（Rust `migration_info`）。 */
export interface MigrationInfo {
  /** no-legacy | skipped-both | migrated | failed */
  status: 'no-legacy' | 'skipped-both' | 'migrated' | 'failed' | string;
  oldDir: string;
  newDir: string;
  oldDirExists: boolean;
  files: number;
  bytes: number;
  migratedAt: number | null;
  error: string | null;
}

/** 设置里「从旧版导入数据」的结果（导入前已备份当前数据目录）。 */
export interface LegacyImportReport {
  imported: number;
  skipped: number;
  bytes: number;
  backupDir: string;
}

/** 权限/失败分类：由 Rust 侧 `classify_failure` 归一，界面据此给不同文案与动作。 */
export type FailureCode =
  | 'access-denied'
  | 'in-use'
  | 'not-found'
  | 'readonly'
  | 'conflict'
  | 'path-too-long'
  | 'invalid-name'
  | 'io-error';

export interface PrivilegeInfo {
  elevated: boolean;
  platform: string;
  exePath: string;
  installDir: string;
  appDataDir: string;
}

interface RuleBase {
  id: string;
  type: RuleType;
  enabled: boolean;
}

export interface AddRule extends RuleBase {
  type: 'add';
  mode: 'direct' | 'pad';
  text: string;
  anchor: 'start' | 'end' | 'at';
  position: number;
  fromEnd: boolean;
  padTo: number;
  padChar: string;
}

export interface ReplaceRule extends RuleBase {
  type: 'replace';
  find: string;
  replace: string;
  caseSensitive: boolean;
  regex: boolean;
  /** 0 = 全部 */
  nth: number;
}

export interface DeleteRule extends RuleBase {
  type: 'delete';
  mode: 'range' | 'between' | 'charset' | 'trim' | 'text';
  from: number;
  fromEnd: boolean;
  count: number;
  left: string;
  right: string;
  includeLeft: boolean;
  includeRight: boolean;
  chars: string;
  keep: boolean;
  /**
   * 修剪模式要剪掉的字符集合（留空 = 只剪空白，含全角空格/制表符/换行）。
   * 旧存档缺此字段时按空串处理，语义与「去首尾空格」一致。
   */
  trimChars?: string;
  /**
   * 字符串模式要整段剪掉的子串（整串精确匹配，等价于「替换成空」）。
   * 与 chars 的区别是语义：charset 把输入当字符集合，逐个字符删；text 只认这一整串。
   * 旧存档缺此字段时按空串处理，该模式直接报「请输入要删除的字符串」。
   */
  text?: string;
  /**
   * 字符串模式是否区分大小写（默认不区分，与「改写/替换」口径一致）。
   */
  caseSensitive?: boolean;
}

export interface NumberRule extends RuleBase {
  type: 'number';
  expression: string;
  start: number;
  step: number;
  digits: number;
  padChar: string;
  /**
   * 计数分组：`none` 全局连续 / `parent` 每个目录 / `field:<字段>` 按元数据字段
   * （taken / camera / title / artist / album / track）。
   */
  groupBy: string;
  /** 排除列表：通配符（`*` `?`），换行或逗号分隔；命中的条目不参与本规则编号 */
  exclude: string;
  /** 按完整路径升序取号（关闭时按列表顺序） */
  byPath: boolean;
  /** 把序号写入指定元变量（`''` 不写；`USER0`–`USER9`） */
  writeVar: string;
  onlyChecked: boolean;
  /** 兼容旧方案：perFolder=true 等价 groupBy='parent' */
  perFolder?: boolean;
}

export interface MoveRule extends RuleBase {
  type: 'move';
  /** 定位方式：按字符位置（index）或按左右标记（markers，取两标记之间的内容） */
  by: 'index' | 'markers';
  from: number;
  fromEnd: boolean;
  count: number;
  /** by=markers：左侧标记（空 = 从开头） */
  left: string;
  /** by=markers：右侧标记（空 = 到结尾） */
  right: string;
  includeLeft: boolean;
  includeRight: boolean;
  to: number;
  toEnd: boolean;
  /** 插到目标位置之前（默认，旧行为）还是之后 */
  insert: 'before' | 'after';
}

export interface CaseRule extends RuleBase {
  type: 'case';
  mode: 'upper' | 'lower' | 'title' | 'sentence' | 'invert' | 'random';
  separators: string;
  /**
   * 例外词表（不变换的词）：逗号 / 分号 / 换行分隔，支持 `*` `?` 通配，大小写不敏感；
   * 命中的片段保留原样大小写（如 `iPhone`、`PDF`）。
   */
  protect?: string;
}

export interface ExtRule extends RuleBase {
  type: 'ext';
  /** analyze：按文件头魔数把扩展名改成真实类型（识别不出时保持原名） */
  mode: 'add' | 'replace' | 'remove' | 'number' | 'case' | 'fixed' | 'analyze';
  value: string;
  position: 'prefix' | 'suffix';
  caseMode: 'upper' | 'lower';
}

export type MetaFieldKey =
  | 'taken' | 'camera'
  | 'iso' | 'aperture' | 'shutter' | 'focal' | 'lens' | 'width' | 'height' | 'resolution'
  | 'title' | 'artist' | 'album' | 'track' | 'year' | 'genre' | 'composer'
  | 'fontFamily' | 'fontStyle' | 'fontVersion'
  | 'fileVersion'
  | 'keywords' | 'caption' | 'copyright' | 'location'
  | 'company' | 'template';

/** 供「按元数据取名」使用的只读字段（Rust `rename_fields` 返回，缺失为空串，已做文件名安全化）。 */
export interface MetaFields {
  path: string;
  taken: string;
  camera: string;
  iso: string;
  aperture: string;
  shutter: string;
  focal: string;
  lens: string;
  width: string;
  height: string;
  resolution: string;
  title: string;
  artist: string;
  album: string;
  track: string;
  year: string;
  genre: string;
  composer: string;
  fontFamily: string;
  fontStyle: string;
  fontVersion: string;
  fileVersion: string;
  keywords: string;
  caption: string;
  copyright: string;
  location: string;
  company: string;
  template: string;
}

/** 可编辑元数据的字段 id（图片 / 音频 / 文档共用一套字符串键，按格式白名单过滤）。 */
export type MetaFieldId =
  | 'title'
  | 'description'
  | 'keywords'
  | 'author'
  | 'copyright'
  | 'software'
  | 'takenAt'
  | 'headline'
  | 'bylineTitle'
  | 'credit'
  | 'source'
  | 'model'
  | 'city'
  | 'location'
  | 'latitude'
  | 'longitude'
  | 'artist'
  | 'album'
  | 'year'
  | 'track'
  | 'genre'
  | 'comment'
  | 'albumArtist'
  | 'lyrics'
  | 'cover'
  | 'subject'
  | 'lastModifiedBy'
  | 'category'
  /** OOXML docProps/app.xml：公司 / 经理 / 模板（PDF 不适用） */
  | 'company'
  | 'manager'
  | 'template';

export interface CoverInfoDto {
  present: boolean;
  mime: string;
  bytes: number;
  width: number;
  height: number;
}

/** 某文件的元数据快照（编辑对话框预填；只读）。 */
export interface MetaSnapshotDto {
  path: string;
  kind: 'image' | 'audio' | 'document' | string;
  format: string;
  writable: boolean;
  supportedFields: string[];
  fields: Record<string, string>;
  cover: CoverInfoDto | null;
  warnings: string[];
  unsupportedReason: string | null;
}

/** 格式支持矩阵中的一行（含明确不支持的格式）。 */
export interface MetaCapabilityDto {
  kind: string;
  format: string;
  read: boolean;
  write: boolean;
  fields: string[];
  notes: string;
}

export interface MetaEditRequestDto {
  path: string;
  fields: Record<string, string>;
  coverPath?: string | null;
  clearCover?: boolean;
  backup?: boolean;
}

/** 逐文件写入结果：ok=false 时 error 必定说明具体文件与原因。 */
export interface MetaEditResultDto {
  path: string;
  kind: string;
  format: string;
  supported: boolean;
  ok: boolean;
  backup: string | null;
  written: string[];
  cleared: string[];
  ignored: string[];
  verified: boolean;
  error: string | null;
  warnings: string[];
  elapsedMs: number;
}

/** 内容完全相同的文件组（不同路径）。 */
export interface DuplicateGroupDto {
  size: number;
  hash: string;
  paths: string[];
}

/** 右侧检查器：属性 / 元数据 / 时间 / 归类 / EXIF / 编码共用一块面板，内容跟随列表勾选。 */
export type InspectorMode = 'attrs' | 'meta' | 'time' | 'organize' | 'exif' | 'encoding' | 'trace';

/** EXIF 清除前预览：按文件实际存在的条目。 */
export interface ExifGroupDto {
  id: string;
  label: string;
  items: string[];
}

export interface ExifInventoryDto {
  path: string;
  format: string;
  groups: ExifGroupDto[];
  orientation: number;
  orientationKept: boolean;
  hasIcc: boolean;
  hasExif: boolean;
  hasXmp: boolean;
  hasThumbnail: boolean;
  warnings: string[];
}

export interface ExifClearScopesDto {
  gps: boolean;
  camera: boolean;
  time: boolean;
  thumbnail: boolean;
  all: boolean;
}

export interface ExifClearRequestDto {
  path: string;
  scopes: ExifClearScopesDto;
  clearXmp?: boolean;
  backup?: boolean;
}

export interface ExifClearResultDto {
  path: string;
  format: string;
  ok: boolean;
  supported: boolean;
  backup: string | null;
  cleared: string[];
  orientationBefore: number;
  orientationAfter: number;
  iccBefore: boolean;
  iccAfter: boolean;
  xmpCleared: boolean;
  pixelsUnchanged: boolean | null;
  verified: boolean;
  warnings: string[];
  error: string | null;
  elapsedMs: number;
}

/** 文本编码转换支持的编码 id。 */
export type TextEncodingId = 'utf8' | 'utf8bom' | 'gb18030' | 'utf16le' | 'utf16be' | 'auto' | 'unknown';

export interface TextDetectDto {
  path: string;
  encoding: string;
  encodingLabel: string;
  confirmed: boolean;
  bytes: number;
  chars: number;
  lines: number;
  preview: string;
  warnings: string[];
}

export interface TextSaveRequestDto {
  path: string;
  targetEncoding: string;
  sourceEncoding?: string | null;
  saveAs?: string | null;
  backup: boolean;
}

export interface TextSaveResultDto {
  path: string;
  outputPath: string;
  sourceEncoding: string;
  sourceEncodingLabel: string;
  targetEncoding: string;
  targetEncodingLabel: string;
  backup: string | null;
  bytesBefore: number;
  bytesAfter: number;
  chars: number;
  verified: boolean;
  ok: boolean;
  error: string | null;
}

export interface TextBatchRequestDto {
  paths: string[];
  targetEncoding: string;
  sourceEncoding?: string | null;
  backup: boolean;
}

export interface TextBatchResultDto {
  results: TextSaveResultDto[];
  ok: number;
  failed: number;
}

/** 文本内容批量替换：不改编码，`dryRun` 只预演。 */
export interface TextReplaceRequestDto {
  paths: string[];
  find: string;
  replace: string;
  sourceEncoding?: string | null;
  replaceAll: boolean;
  dryRun: boolean;
  backup: boolean;
}

export interface TextReplaceRowDto {
  path: string;
  encoding: string;
  encodingLabel: string;
  matches: number;
  replaced: number;
  bytesBefore: number;
  bytesAfter: number;
  backup: string | null;
  changed: boolean;
  verified: boolean;
  ok: boolean;
  error: string | null;
}

export interface TextReplaceResultDto {
  results: TextReplaceRowDto[];
  ok: number;
  failed: number;
  changed: number;
  dryRun: boolean;
}

export interface DuplicateReportDto {
  groups: DuplicateGroupDto[];
  scanned: number;
  warnings: string[];
}

/** 文件列表顺序（随工作区持久化，重启后保留）。 */
export interface SessionEntryDto {
  path: string;
  name: string;
  parent: string;
  isDir: boolean;
  size: number;
  modified: number;
  readonly: boolean;
  /** 加入列表时的原始序号；旧会话没有该字段，此时「恢复添加顺序」保持不可用 */
  addedSeq?: number;
  selected: boolean;
}

export interface SessionDto {
  version: number;
  /** 是否经过用户手动拖动排序（用于界面提示「手动顺序」） */
  manualOrder?: boolean;
  /** 自定义显示名（路径 → 名称）：只影响列表/预览/导出，不写磁盘 */
  nameOverrides?: Record<string, string>;
  entries: SessionEntryDto[];
}

export interface MetaRule extends RuleBase {
  type: 'meta';
  field: MetaFieldKey;
  mode: 'prefix' | 'suffix' | 'replace';
  separator: string;
}

/** 对照表：整表原文（一行一条「旧=新」），按最长键单遍替换文件名主干 */
export interface MapRule extends RuleBase {
  type: 'map';
  table: string;
  caseSensitive: boolean;
}

/** 编码转换：把文件名主干的编码形态整形（Unicode 规范化 / 全半角 / UTF-8 乱码修复） */
export interface EncodingRule extends RuleBase {
  type: 'encoding';
  mode: EncodingMode;
}

/** 受限表达式脚本：纯函数求值，不执行任意 JS；结果直接作为新主干 */
export interface ScriptRule extends RuleBase {
  type: 'script';
  source: string;
}

/** 中文内码：GBK 乱码还原 / 简体→Big5 用字 / 繁体→GBK 用字 */
export interface CodepageRule extends RuleBase {
  type: 'codepage';
  mode: CodepageMode;
}

/** 文件名加解密：只改主干，扩展名保留；同名同口令得到同一密文 */
export interface EncryptRule extends RuleBase {
  type: 'encrypt';
  mode: EncryptMode;
  passphrase: string;
}

export type Rule =
  | AddRule | ReplaceRule | DeleteRule | NumberRule | MoveRule | CaseRule | ExtRule | MetaRule | MapRule
  | EncodingRule | ScriptRule | CodepageRule | EncryptRule;

export type RowStatus = 'ready' | 'unchanged' | 'conflict' | 'warn' | 'invalid' | 'off';

export interface PreviewRow {
  entry: Entry;
  newName: string;
  stem: string;
  ext: string;
  status: RowStatus;
  reasons: string[];
  /** 目标完整路径超过平台提示阈值（预览中标红，但仍可在 Windows 长路径前缀下执行） */
  pathTooLong?: boolean;
  diff: DiffSegments;
  /** 逐规则归因（仅 collectTrace 打开时存在；未勾选的行不做求值，因此为空） */
  trace?: ApplyTraceStep[];
}

/** 规则链单步快照：给「逐规则归因」用，只记录这一步把名字从什么改成了什么。 */
export interface ApplyTraceStep {
  ruleId: string;
  type: RuleType;
  beforeStem: string;
  afterStem: string;
  beforeExt: string;
  afterExt: string;
  /** 该步是否真的改变了名字（false = 模式未命中 / 被排除 / 目录不适用 / 规则求值失败保留原名） */
  changed: boolean;
}

export interface DiffSegments {
  prefix: string;
  added: string;
  removed: string;
  suffix: string;
}

export interface ScanEntryDto {
  id: string;
  path: string;
  name: string;
  parent: string;
  isDir: boolean;
  size: number;
  modified: number;
  readonly: boolean;
}

export interface ScanResultDto {
  entries: ScanEntryDto[];
  warnings: string[];
  truncated: boolean;
  visitedDirs: number;
}

/** 批次执行进度事件（Rust `apply-progress`）。 */
export interface ApplyProgress {
  phase: 'prepare' | 'stage' | 'apply' | 'done' | 'cancelled' | string;
  done: number;
  total: number;
  current: string;
}

export interface StartupMark {
  name: string;
  /** performance.timeOrigin + performance.now()，epoch 毫秒 */
  at: number;
  /** 页面内 performance.now() */
  ms: number;
}

export interface AppliedChange {
  id: string;
  from: string;
  to: string;
  backup?: string;
}

export interface SkippedChange {
  id: string;
  source: string;
  reason: string;
  /** 失败/跳过分类（desktop 由 Rust 补齐；演示模式为 mock 提供） */
  code?: FailureCode;
}

export interface BatchCounts {
  total: number;
  done: number;
  skipped: number;
  failed: number;
}

export interface BatchItem {
  id: string;
  from: string;
  to: string;
  temp: string;
  isDir: boolean;
  state: 'planned' | 'staged' | 'done' | 'skipped' | 'failed';
  reason?: string;
  backup?: string;
}

export interface Batch {
  id: string;
  createdAt: number;
  finishedAt?: number;
  state: 'pending' | 'completed' | 'partial' | 'cancelled' | 'undone' | 'undo-partial';
  /** rename / time / attrs / move；旧批次缺省视为 rename */
  kind?: 'rename' | 'time' | 'attrs' | 'move' | string;
  policy: ConflictPolicy;
  roots: string[];
  counts: BatchCounts;
  items: BatchItem[];
  /** 非改名操作记录 */
  ops?: BatchOp[];
  /** 本次执行新建的目录 */
  createdDirs?: string[];
}

export interface BatchOp {
  id: string;
  kind: 'time' | 'attrs' | 'move' | string;
  path: string;
  target?: string;
  before: string;
  after: string;
  state: 'planned' | 'done' | 'skipped' | 'failed';
  reason?: string;
}

export interface BatchSummary {
  id: string;
  createdAt: number;
  finishedAt?: number;
  state: Batch['state'];
  kind?: Batch['kind'];
  policy: ConflictPolicy;
  roots: string[];
  counts: BatchCounts;
  /** 核心按真实磁盘校验后的可撤销状态 */
  undoable?: boolean;
  /** 不可撤销的原因（可撤销时不返回） */
  undoReason?: string | null;
}

/** 时间 / 属性 / 移动批次的执行结果。 */
export interface OpsChange {
  id: string;
  path: string;
  target?: string;
  before: string;
  after: string;
}

export interface OpsOutcome {
  batch: Batch;
  applied: OpsChange[];
  skipped: SkippedChange[];
  failed: SkippedChange[];
}

export interface TimeInfo {
  path: string;
  name: string;
  atimeMs?: number | null;
  mtimeMs?: number | null;
  creationMs?: number | null;
  creationWritable: boolean;
  error?: string | null;
}

export interface AttrInfo {
  path: string;
  name: string;
  readonly: boolean;
  hidden: boolean;
  system: boolean;
  archive: boolean;
  hiddenSupported: boolean;
  error?: string | null;
}

export interface OpTargetDto {
  id: string;
  path: string;
  isDir: boolean;
}

export type TimeField = 'mtime' | 'atime' | 'creation';

export interface TimeSpecDto {
  mode: 'shift' | 'fixed' | 'random';
  shiftSeconds: number;
  fixedMs: number;
  randomMinMs: number;
  randomMaxMs: number;
  randomSeed: string;
  /** 同时把图片 EXIF 拍摄时间写成新的修改时间 */
  writeExif: boolean;
  fields: TimeField[];
}

/** 单个属性的处理方式；null 表示保持原状。 */
export type AttrAction = 'set' | 'clear' | 'invert';

export interface AttrSpecDto {
  readonly?: AttrAction | null;
  hidden?: AttrAction | null;
  system?: AttrAction | null;
  archive?: AttrAction | null;
}

/** 属性备份库的一条（每次写属性生成一份，独立于批次历史）。 */
export interface AttrBackupSummaryDto {
  batchId: string;
  createdAt: number;
  entries: number;
  firstPath: string;
}

export interface AttrRestoreFailureDto {
  path: string;
  reason: string;
}

export interface AttrRestoreReportDto {
  batchId: string;
  restored: string[];
  unchanged: string[];
  missing: string[];
  failed: AttrRestoreFailureDto[];
}

export interface MoveItemDto {
  id: string;
  source: string;
  target: string;
  isDir: boolean;
}

export interface MoveSpecDto {
  createDirs: boolean;
  roots: string[];
  forceCopy?: boolean;
}

export interface ApplyOutcome {
  batch: Batch;
  applied: AppliedChange[];
  skipped: SkippedChange[];
  failed: SkippedChange[];
}

export interface SkippedField {
  /** creation / mtime / atime */
  field: string;
  path: string;
  reason: string;
}

export interface UndoOutcome {
  batch: Batch;
  restored: AppliedChange[];
  failed: SkippedChange[];
  /** 平台能力缺失而主动跳过的字段（不计入 failed），例如 Linux 上的创建时间 */
  skippedFields: SkippedField[];
}

/** 快照条目：from 为原名（还原目标），to 为快照时的计划新名（还原起点）。 */
export interface SnapshotEntryDto {
  from: string;
  to: string;
  size: number;
  mtimeMs: number;
  isDir: boolean;
  sha256?: string | null;
}

export interface SnapshotDto {
  schema: string;
  id: string;
  createdAt: number;
  roots: string[];
  entryCount: number;
  hashed: number;
  skipped: number;
  entries: SnapshotEntryDto[];
}

export interface SnapshotSummaryDto {
  id: string;
  createdAt: number;
  entryCount: number;
  hashed: number;
  skipped: number;
  roots: string[];
}

/** 还原预览行；action=skip 时 reasonCode 供界面本地化。 */
export interface SnapshotPlanItemDto {
  id: string;
  from: string;
  to: string;
  isDir: boolean;
  action: 'restore' | 'skip';
  reasonCode?: string | null;
  reason?: string | null;
  hashCheck: boolean;
}

export interface SnapshotRestoreResult {
  batch?: Batch | null;
  restored: AppliedChange[];
  skipped: SkippedChange[];
  failed: SkippedChange[];
  hashChecked: number;
}

export interface SnapshotProgress {
  phase: string;
  done: number;
  total: number;
  current: string;
}

export interface ApplyItemDto {
  id: string;
  source: string;
  targetName: string;
  isDir: boolean;
}

export interface ApplyOptionsDto {
  policy: ConflictPolicy;
  skipReadonly: boolean;
  windowsSafe: boolean;
  roots: string[];
}

export interface MetadataField {
  label: string;
  value: string;
}

export interface MetadataInfo {
  kind: 'image' | 'audio' | 'document' | 'text' | 'font' | 'exe' | 'apk' | 'other';
  format: string;
  readOnly: boolean;
  fields: MetadataField[];
  warnings: string[];
}

/** 批量元数据读取结果：单条失败只影响该条。 */
export interface BatchMetadata {
  path: string;
  info?: MetadataInfo | null;
  error?: string | null;
}

/** 系统文件类型图标（Rust `file_type_icons`）：`ext` 为小写扩展名或 `folder`，`png` 为 base64 的 16×16 PNG。 */
export interface FileTypeIconDto {
  ext: string;
  png: string;
}

/** 方案文件（规则链快照）的磁盘格式。 */
export interface PlanFile {
  schema: string;
  version: number;
  name: string;
  createdAt: number;
  appVersion: string;
  rules: Rule[];
  checksum: string;
}

/** 更新清单摘要（来自滚动 release 的 latest.json）。 */
export interface UpdateInfo {
  available: boolean;
  currentVersion: string;
  version: string;
  notes: string;
  pubDate: string;
  source: string;
  installable: boolean;
  assetName: string;
  /** 安装包字节数（清单未提供时为 null） */
  assetSize?: number | null;
}

export type UpdatePhase = 'checking' | 'download' | 'verify' | 'verified' | 'ready' | 'installing' | 'restarting' | 'manual';

/** 更新进度事件（Rust `update-progress`）。 */
export interface UpdateProgress {
  phase: UpdatePhase;
  received: number;
  total: number;
  percent: number;
  source: string;
  attempt: number;
  message: string;
}

/** 「仅下载」结果：落盘路径与版本。 */
export interface SavedUpdate {
  path: string;
  version: string;
  source: string;
  size: number;
}

/** 数据目录自检中的一条发现；`code` 稳定，界面按 code 翻译。 */
export interface RepairFindingDto {
  code: string;
  /** error 阻断使用 / warn 有风险 / info 仅提示 */
  severity: 'error' | 'warn' | 'info' | string;
  /** 相对数据目录，统一 `/` 分隔；数据目录本身用绝对路径 */
  path: string;
  detail: string;
  fixable: boolean;
}

/** 一次修复动作：`create-dir` 建目录 / `quarantine` 隔离 / `delete-temp` 清理临时文件。 */
export interface RepairFixedDto {
  code: string;
  path: string;
  action: 'create-dir' | 'quarantine' | 'delete-temp' | string;
  target?: string | null;
}

/** 自检 / 修复报告。`fixed`、`skipped` 只在修复时非空。 */
export interface RepairReportDto {
  root: string;
  ok: boolean;
  scanned: number;
  findings: RepairFindingDto[];
  fixed: RepairFixedDto[];
  skipped: RepairFindingDto[];
  quarantine?: string | null;
}

/** 一条资源管理器右键菜单项（注册表键位 + 命令行 + 图标）。 */
export interface ExplorerMenuEntryDto {
  scope: 'file' | 'directory' | 'background' | string;
  key: string;
  label: string;
  icon: string;
  command: string;
}

/** 右键菜单状态：`supported=false` 表示当前平台没有这项能力（非 Windows）。 */
export interface ExplorerMenuStateDto {
  supported: boolean;
  installed: boolean;
  partial: boolean;
  entries: ExplorerMenuEntryDto[];
  detail: string;
}