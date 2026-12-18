import { useEffect, useRef, useState } from 'react';
import { displayBinding } from '../lib/shortcuts';
import { useTranslation } from '../i18n';
import { useApp } from '../store';
import { Icon } from './Icon';
import { ToolbarInfo } from './ToolbarInfo';
import { toggleRulesEntry } from './RulesPeek';

export function Toolbar() {
  const { t } = useTranslation();
  const barRef = useRef<HTMLDivElement | null>(null);
  const [fold, setFold] = useState(false);
  const chooseFiles = useApp((s) => s.chooseFiles);
  const chooseFolder = useApp((s) => s.chooseFolder);
  const search = useApp((s) => s.search);
  const setSearch = useApp((s) => s.setSearch);
  const shortcuts = useApp((s) => s.settings.shortcuts);
  const pinnedRules = useApp((s) => !!s.settings.ruleUi.pinned);
  const layoutNarrow = useApp((s) => s.layoutNarrow);
  /**
   * 按钮的按下态只表达「规则链此刻真的并排常驻在右侧」。
   * 窄窗里即使持久化的 pinned 为真，面板也只能退成右缘浮层，此时按下去态就是撒谎
   * （与 RulesPanel 的 canPin 同一口径）。
   */
  const rulesDocked = pinnedRules && !layoutNarrow;
  const os = useApp((s) => s.env.os);
  const openDrawer = useApp((s) => s.openDrawer);
  const openPlans = useApp((s) => s.openPlans);
  const openSnapshots = useApp((s) => s.openSnapshots);
  const batches = useApp((s) => s.batches);
  const rules = useApp((s) => s.rules);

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
      {/* 组 2：记录类面板——从左栏搬过来的三个入口，顺序固定：快照 / 方案库 / 操作历史。
          左栏已整体删除，这三项在每套皮肤里都只在这里出现一次。 */}
      <div className="tb-group tb-records">
        <button
          className="btn btn-ghost"
          type="button"
          title={t('nav.snapshotHint')}
          data-testid="nav-snapshot"
          onClick={() => void openSnapshots()}
        >
          <Icon name="layers" /><span className="btn-label">{t('nav.snapshot')}</span>
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          title={t('nav.planHint')}
          data-testid="nav-plan"
          onClick={openPlans}
        >
          <Icon name="save" /><span className="btn-label">{t('nav.plan')}</span>
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          title={t('nav.historyHint')}
          data-testid="nav-history"
          onClick={() => openDrawer('history')}
        >
          <Icon name="history" /><span className="btn-label">{t('nav.history')}</span>
          {batches.length > 0 && <span className="count">{batches.length}</span>}
        </button>
      </div>
      {/* 组 3、4（批次历史 / 读取与导出）已整体删除：三套皮肤本来就用 display:none
          把它们藏掉了，藏掉的四项里「撤销」另有底栏、「刷新」另有右键菜单，
          「恢复加入顺序」与「导出清单」迁到列表头「⋯」菜单（MainPane 的 more-menu）。
          留在这里只会让「低频命令收进更多」这句注释继续与实现不符。 */}
      <div className="toolbar-spacer" />
      {/* 右簇第一项：规则链开关。面板常驻在窗口右侧，开关也放在右半区，方向一致；
          点它 = 与全局快捷键完全相同的开合（固定时先解除固定再浮出），
          aria-pressed 表达「当前是否固定成并排分栏」，用户不必去数面板在不在。
          默认就是固定态，所以首次启动这个按钮是「按下」的——按下可见（accent 软底 + 主色文字），
          不用悬停去找。 */}
      <div className="tb-group tb-rules">
        <button
          className="btn btn-ghost"
          type="button"
          title={t('toolbar.rulesHint')}
          data-testid="open-rules"
          aria-pressed={rulesDocked}
          onClick={() => toggleRulesEntry()}
        >
          <Icon name="rules" /><span className="btn-label">{t('toolbar.rules')}</span>
          {rules.length > 0 && <span className="count">{rules.length}</span>}
          {shortcuts.toggleRules && <span className="kbd">{displayBinding(shortcuts.toggleRules)}</span>}
        </button>
      </div>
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
