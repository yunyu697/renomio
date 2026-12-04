import { useEffect, useRef, useState } from 'react';
import { displayBinding } from '../lib/shortcuts';
import { useTranslation } from '../i18n';
import { useApp } from '../store';
import { ExportMenu } from './ExportMenu';
import { Icon } from './Icon';
import { ToolbarInfo } from './ToolbarInfo';
import { toggleRulesEntry } from './RulesPeek';

export function Toolbar() {
  const { t } = useTranslation();
  const barRef = useRef<HTMLDivElement | null>(null);
  const [fold, setFold] = useState(false);
  const chooseFiles = useApp((s) => s.chooseFiles);
  const chooseFolder = useApp((s) => s.chooseFolder);
  const undoLast = useApp((s) => s.undoLast);
  const undoBusy = useApp((s) => s.undoBusy);
  const applying = useApp((s) => s.applying);
  const search = useApp((s) => s.search);
  const setSearch = useApp((s) => s.setSearch);
  const openPlanExport = useApp((s) => s.openPlanExport);
  const openPlanImport = useApp((s) => s.openPlanImport);
  const shortcuts = useApp((s) => s.settings.shortcuts);
  const uiStyle = useApp((s) => s.settings.uiStyle);
  const os = useApp((s) => s.env.os);
  const openDrawer = useApp((s) => s.openDrawer);
  const openPlans = useApp((s) => s.openPlans);
  const openSnapshots = useApp((s) => s.openSnapshots);
  const batches = useApp((s) => s.batches);
  const entries = useApp((s) => s.entries);
  const rules = useApp((s) => s.rules);
  const manualOrder = useApp((s) => s.manualOrder);
  const orderUndo = useApp((s) => s.orderUndo);
  const restoreAddedOrder = useApp((s) => s.restoreAddedOrder);
  const undoRestoreOrder = useApp((s) => s.undoRestoreOrder);
  // 恢复依赖加入时留下的序号：旧会话没有序号，或没手动排过序时保持置灰
  const canRestore = manualOrder && entries.some((e) => e.addedSeq != null);
  const undoing = !!orderUndo;

  /**
   * 图标折叠（SPEC §1.19）：工具栏只保留一行，宽度不足时把按钮标签降级成图标，
   * 不靠折行、不靠压缩按钮高度与内边距腾空间。
   *
   * 用法：先临时切回「标签版」，量这一次的自然宽度（nowrap 下 scrollWidth 即内容宽度），
   * 再按 clientWidth 判定。按分组容器宽度累加会漏掉组内间距，宽度一紧就会晚折一档。
   */
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const measure = () => {
      const folded = el.dataset.fold === 'icons';
      if (folded) el.dataset.fold = 'full';
      const natural = el.scrollWidth;
      if (folded) el.dataset.fold = 'icons';
      setFold(natural > el.clientWidth + 0.5);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [t]);

  return (
    <div className="toolbar" ref={barRef} data-fold={fold ? 'icons' : 'full'}>
      {/* 组 1：加入内容——工具栏里唯一的高频主操作 */}
      <div className="tb-group tb-primary">
        <button className="btn btn-primary" type="button" data-testid="add-files" onClick={() => void chooseFiles()}>
          <Icon name="file-plus" /><span className="btn-label">{t('toolbar.addFiles')}</span>
        </button>
        <button className="btn btn-soft" type="button" data-testid="add-folder" onClick={() => void chooseFolder()}>
          <Icon name="folder-plus" /><span className="btn-label">{t('toolbar.addFolder')}</span>
        </button>
      </div>
      {/* 组 2：规则链——「改名怎么做」的唯一常驻入口。空列表时它在，规则链没展开时它也在；
          点它 = 与全局快捷键完全相同的开合（紧凑视图展开底部面板条，否则开合右缘浮层） */}
      <div className="tb-group tb-rules">
        <button
          className="btn btn-ghost"
          type="button"
          title={t('toolbar.rulesHint')}
          data-testid="open-rules"
          onClick={() => toggleRulesEntry()}
        >
          <Icon name="rules" /><span className="btn-label">{t('toolbar.rules')}</span>
          {rules.length > 0 && <span className="count">{rules.length}</span>}
          {shortcuts.toggleRules && <span className="kbd">{displayBinding(shortcuts.toggleRules)}</span>}
        </button>
      </div>
      {uiStyle === 'hig' && (
        <div className="tb-group tb-hig-quick">
          <button className="btn btn-ghost" type="button" data-testid="hig-plans" onClick={openPlans}>
            <Icon name="save" /><span className="btn-label">{t('nav.plan')}</span>
          </button>
          <button className="btn btn-ghost" type="button" data-testid="hig-history" onClick={() => openDrawer('history')}>
            <Icon name="history" /><span className="btn-label">{t('nav.history')}</span>
            {batches.length > 0 && <span className="count">{batches.length}</span>}
          </button>
          <button className="btn btn-ghost" type="button" data-testid="hig-snapshot" onClick={() => void openSnapshots()}>
            <Icon name="layers" /><span className="btn-label">{t('nav.snapshot')}</span>
          </button>
        </div>
      )}
      {/* 组 2：方案（成对进出，低频但明确） */}
      <div className="tb-group tb-plans">
        <button
          className="btn btn-ghost"
          type="button"
          title={t('toolbar.planImportHint')}
          data-testid="plan-import"
          onClick={() => void openPlanImport()}
        >
          <Icon name="import" /><span className="btn-label">{t('toolbar.planImport')}</span>
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          title={t('toolbar.planExportHint')}
          data-testid="plan-export"
          onClick={openPlanExport}
        >
          <Icon name="save" /><span className="btn-label">{t('toolbar.planExport')}</span>
        </button>
      </div>
      {/* 组 3：批次历史 */}
      <div className="tb-group tb-history">
        <button
          className="btn btn-ghost"
          type="button"
          title={t('toolbar.undoHint')}
          data-testid="toolbar-undo"
          disabled={undoBusy || applying}
          onClick={() => void undoLast()}
        >
          <Icon name="undo" /><span className="btn-label">{t('toolbar.undo')}</span>
          <span className="kbd">{displayBinding(shortcuts.undo)}</span>
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          title={undoing ? t('toolbar.undoRestoreHint') : t('toolbar.restoreOrderHint')}
          data-testid="restore-order"
          disabled={!undoing && !canRestore}
          onClick={() => (undoing ? undoRestoreOrder() : restoreAddedOrder())}
        >
          <Icon name={undoing ? 'undo' : 'sort'} /><span className="btn-label">{undoing ? t('toolbar.undoRestore') : t('toolbar.restoreOrder')}</span>
        </button>
      </div>
      {/* 组 4：读取与导出 */}
      <div className="tb-group tb-io">
        <button
          className="btn btn-icon"
          type="button"
          title={t('toolbar.refreshHint')}
          onClick={() => window.dispatchEvent(new CustomEvent('rename:refresh'))}
        >
          <Icon name="refresh" />
        </button>
        <ExportMenu />
      </div>
      <div className="toolbar-spacer" />
      <label className="search">
        <Icon name="search" size={14} />
        <input
          id="global-search"
          type="text"
          placeholder={t('toolbar.search')}
          aria-label={t('toolbar.searchAria')}
          value={search}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setSearch(e.target.value)}
        />
        <span className="kbd">{displayBinding(shortcuts.search)}</span>
      </label>
      {/* macOS 走系统原生标题栏，自绘 Titlebar 不渲染；设置入口落到命令条最右侧，避免只能进更多菜单 */}
      {os === 'macos' && (
        <button
          className="btn btn-icon toolbar-settings"
          type="button"
          data-testid="titlebar-settings"
          title={t('toolbar.settings')}
          aria-label={t('toolbar.settings')}
          onClick={() => openDrawer('settings')}
        >
          <Icon name="settings" />
        </button>
      )}
      <ToolbarInfo />
    </div>
  );
}
