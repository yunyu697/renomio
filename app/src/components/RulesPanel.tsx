import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { analyzeConflicts, conflictsOfRule } from '../lib/conflicts';
import { RULE_TYPES } from '../lib/ruleDefaults';
import { ruleError, ruleSummary } from '../lib/rules';
import { useTranslation } from '../i18n';
import type { ConflictKind, Rule, RuleConflict, RuleType } from '../lib/types';
import { useApp } from '../store';
import { Icon } from './Icon';
import { RuleEditor } from './RuleEditor';

interface AddMenuItem {
  key: string;
  testId: string;
  label: string;
  desc: string;
  group: 'basic' | 'meta' | 'advanced';
  run: () => void;
}

type MenuGroupKey = AddMenuItem['group'];

type MenuPos = { top: number; left: number; width: number };

/**
 * 规则链模块：单栏纵向排列，每条规则可折叠展开（状态随设置持久化）；
 * 支持拖拽、上移/下移按钮与 Alt+方向键三种排序方式，顺序持久化；
 * 顶部汇总规则与路径筛选模式之间的冲突，点击可跳转到对应条目。
 * 面板本身只有「固定（钉住）」一个常驻控件：不固定时由外层浮层负责自动收起。
 */
export function RulesPanel() {
  const { t } = useTranslation();
  const rules = useApp((s) => s.rules);
  const openRuleId = useApp((s) => s.openRuleId);
  const ruleUi = useApp((s) => s.settings.ruleUi);
  const includePattern = useApp((s) => s.includePattern);
  const excludePattern = useApp((s) => s.excludePattern);
  const setOpenRule = useApp((s) => s.setOpenRule);
  const setRuleExpanded = useApp((s) => s.setRuleExpanded);
  const setRulesPinned = useApp((s) => s.setRulesPinned);
  const hashProgress = useApp((s) => s.hashProgress);
  const cancelLoadFileFacts = useApp((s) => s.cancelLoadFileFacts);
  const addRule = useApp((s) => s.addRule);
  const updateRule = useApp((s) => s.updateRule);
  const deleteRule = useApp((s) => s.deleteRule);
  const moveRule = useApp((s) => s.moveRule);
  const moveRuleTo = useApp((s) => s.moveRuleTo);
  const toggleRule = useApp((s) => s.toggleRule);
  const clearRules = useApp((s) => s.clearRules);
  const ruleMenuOpen = useApp((s) => s.ruleMenuOpen);
  const layoutView = useApp((s) => s.settings.layout.view);
  const layoutNarrow = useApp((s) => s.layoutNarrow);
  const pinned = !!ruleUi.pinned;
  /**
   * 「固定展开」只有侧栏并排时才有意义：窄窗与紧凑视图里规则链只能是右缘浮层 / 底部面板，
   * 点了也不会转常驻分栏。此时按钮必须消失（而不是灰着或可点无效），否则用户会以为坏了；
   * 同理 data-pinned 与勾选态也只表达「确实固定在分栏上」，不能把持久化的 pinned 直接抛出去。
   */
  const canPin = !layoutNarrow && layoutView !== 'compact';
  const dockedPin = pinned && canPin;
  const dragIndex = useRef<number | null>(null);
  const dragOver = useRef<number | null>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const panelRef = useRef<HTMLElement | null>(null);
  /** 规则卡片列数：侧栏拉到阈值宽度后改排两列，阅读顺序仍是「从上到下、先左后右」 */
  const [cols, setCols] = useState(1);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<MenuPos | null>(null);
  const [activeItem, setActiveItem] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const ruleFocus = useApp((s) => s.ruleFocus);
  /** 外部定位请求的落地效果：卡片闪一下，告诉眼睛「就是这条」 */
  const [flashId, setFlashId] = useState<string | null>(null);

  /**
   * 行内报错 / 检查器点了「去修规则」：滚到那条规则、把焦点送进它的输入框，并闪一下卡片。
   * 面板可能刚被叫出来（浮层还在播入场），先等两帧再量位置。
   */
  useEffect(() => {
    if (!ruleFocus) return undefined;
    const id = useApp.getState().openRuleId;
    if (!id) return undefined;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-rule-id="${id}"]`);
        if (!el) return;
        el.scrollIntoView({ block: 'nearest' });
        setFlashId(id);
        const field = el.querySelector<HTMLElement>('input:not([type="checkbox"]), textarea, select');
        field?.focus({ preventScroll: true });
      });
    });
    const timer = window.setTimeout(() => setFlashId(null), 1400);
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
    };
  }, [ruleFocus]);

  const conflicts = useMemo(
    () => analyzeConflicts(rules, includePattern, excludePattern),
    [rules, includePattern, excludePattern],
  );

  const tryKindLabel = useCallback((kind: ConflictKind): string => {
    switch (kind) {
      case 'include-exclude':
        return t('conflict.includeExclude');
      case 'path-overlap':
        return t('conflict.pathOverlap');
      case 'action-contradiction':
        return t('conflict.action');
      case 'shadowed':
        return t('conflict.shadowed');
      case 'regex-overlap':
        return t('conflict.regex');
      default:
        return kind;
    }
  }, [t]);

  const setMenu = useCallback((open: boolean) => {
    useApp.setState({ ruleMenuOpen: open });
    if (!open) setMenuPos(null);
  }, []);

  const selectedIndex = rules.findIndex((r) => r.id === openRuleId);
  /** 单栏下同时只展开一条：展开项记在设置里，重启后仍保留 */
  const expandedId = ruleUi.expanded[0] ?? null;

  useEffect(() => {
    if (!rules.length) return;
    if (selectedIndex < 0) setOpenRule(rules[0].id);
  }, [rules, selectedIndex, setOpenRule]);

  // 列数只看面板自身的真实宽度：阈值来自样式令牌 --rules-cols-min（数值源 design/rules-cols.tokens.json），
  // 组件里不写死像素。上下分栏/紧凑视图本来就是横向平铺（卡片自动换行），不参与两列判定。
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const sideDocked = layoutView === 'files-left' || layoutView === 'rules-left';
    const measure = () => {
      const min = parseFloat(getComputedStyle(el).getPropertyValue('--rules-cols-min')) || 560;
      const width = el.getBoundingClientRect().width;
      setCols(sideDocked && width >= min - 0.5 ? 2 : 1);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [layoutView]);

  const toggleOpen = (id: string) => {
    if (expandedId === id) {
      setRuleExpanded(id, false);
      return;
    }
    setOpenRule(id);
    setRuleExpanded(id, true);
  };

  const jumpToConflict = (conflict: RuleConflict) => {
    if (conflict.ruleIds.length > 0) {
      const id = conflict.ruleIds[0];
      setOpenRule(id);
      setRuleExpanded(id, true);
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-rule-id="${id}"]`);
        el?.scrollIntoView({ block: 'nearest' });
        el?.focus({ preventScroll: true });
      });
      return;
    }
    const input = document.querySelector<HTMLInputElement>('[data-testid="include-pattern"]');
    input?.focus();
    input?.select();
  };

  const addAdvanced = () => {
    addRule('replace');
    const newest = useApp.getState().rules.at(-1);
    if (newest?.type === 'replace') updateRule(newest.id, { regex: true });
  };

  const menuItems: AddMenuItem[] = RULE_TYPES.map((type: RuleType) => ({
    key: type,
    testId: `rule-type-${type}`,
    label: t(`ruleType.${type}`),
    desc: t(`ruleDesc.${type}`),
    group: (['meta', 'map'] as string[]).includes(type)
      ? 'meta'
      : (['encoding', 'script', 'codepage', 'encrypt'] as string[]).includes(type)
        ? 'advanced'
        : 'basic',
    run: () => addRule(type),
  }));
  menuItems.splice(1, 0, {
    key: 'advanced',
    testId: 'rule-type-advanced',
    label: t('nav.advanced'),
    desc: t('ruleDesc.replace'),
    group: 'advanced',
    run: addAdvanced,
  });

  const menuGroups: Array<{ key: MenuGroupKey; labelKey: string; items: AddMenuItem[] }> = [
    { key: 'basic', labelKey: 'rules.groupBasic', items: menuItems.filter((i) => i.group === 'basic') },
    { key: 'meta', labelKey: 'rules.groupMeta', items: menuItems.filter((i) => i.group === 'meta') },
    { key: 'advanced', labelKey: 'rules.groupAdvanced', items: menuItems.filter((i) => i.group === 'advanced') },
  ];

  const openMenu = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(600, window.innerWidth - 16);
    // 先给一个临时位置，挂载后按真实高度上下翻转并夹到窗口内
    setMenuPos({ top: rect.bottom + 6, left: Math.max(8, rect.left), width });
    setActiveItem(0);
    setMenu(true);
  };

  useLayoutEffect(() => {
    if (!ruleMenuOpen) return;
    const rect = triggerRef.current?.getBoundingClientRect();
    const el = menuRef.current;
    if (!rect || !el) return;
    const height = el.offsetHeight;
    const width = Math.min(600, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const top = below >= Math.min(height, 320) || below >= above
      ? rect.bottom + 6
      : Math.max(8, rect.top - height - 6);
    setMenuPos({ top, left, width });
    // 菜单自身获得焦点，方向键/回车即可选择，无需先点一下菜单
    el.focus({ preventScroll: true });
  }, [ruleMenuOpen]);

  const closeMenu = (refocus: boolean) => {
    setMenu(false);
    if (refocus) triggerRef.current?.focus();
  };

  /** 说明按需显示：默认只留字段本身，点「说明」才展开所有解释文字。 */
  const [hintRuleId, setHintRuleId] = useState<string | null>(null);

  /** 点外部关闭；portal 里的菜单与触发按钮不算外部。 */
  useEffect(() => {
    if (!ruleMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      closeMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
      }
    };
    const onResize = () => closeMenu(false);
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
    };
  }, [ruleMenuOpen]);

  const chooseItem = (item: AddMenuItem) => {
    item.run();
    closeMenu(true);
  };

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const count = menuItems.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveItem((i) => (e.key === 'ArrowDown' ? (i + 1) % count : (i - 1 + count) % count));
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const item = menuItems[activeItem];
      if (item) chooseItem(item);
      return;
    }
    if (e.key === 'Tab') closeMenu(false);
  };

  const focusRow = (index: number) => {
    rowRefs.current[index]?.focus();
  };

  const indexById = useMemo(() => new Map(rules.map((rule, i) => [rule.id, i])), [rules]);
  /**
   * 两列把同一条链按「先上后下、再左后右」切成两段（第一列放前一半），序号仍取全局下标，
   * 拖拽/Alt+方向键/方向键换焦点都还是数组下标语义，布局不参与排序。
   */
  const columnCount = cols === 2 && rules.length > 1 ? 2 : 1;
  const perColumn = columnCount === 2 ? Math.ceil(rules.length / 2) : rules.length;
  const columnLists = columnCount === 2
    ? [rules.slice(0, perColumn), rules.slice(perColumn)]
    : [rules];

  const renderCard = (rule: Rule, index: number) => {
    const active = openRuleId === rule.id;
    const open = expandedId === rule.id;
    const error = ruleError(rule);
    const hits = conflictsOfRule(conflicts, rule.id);
    const kinds = Array.from(new Set(hits.flatMap((hit) => hit.kinds)));
    return (
      <div
        key={rule.id}
        ref={(el) => { rowRefs.current[index] = el; }}
        className={`rule-card ${rule.enabled ? 'on' : ''} ${active ? 'active' : ''} ${open ? 'open' : ''}${flashId === rule.id ? ' flash' : ''}`}
        data-testid="rule-card"
        data-rule-id={rule.id}
        data-rule-type={rule.type}
        data-conflict={hits.length > 0 ? kinds.join(',') : undefined}
        data-drag-over={dragOver.current === index ? 'true' : undefined}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-pressed={active}
        onClick={() => toggleOpen(rule.id)}
        onKeyDown={(e) => {
          // 只有卡片本身获得焦点时才响应快捷键；规则编辑区里的 input 冒泡上来的空格/回车要正常输入
          if (e.target !== e.currentTarget) return;
          const next = Math.min(rules.length - 1, index + 1);
          const prev = Math.max(0, index - 1);
          if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            const target = e.key === 'ArrowDown' ? next : prev;
            moveRule(rule.id, e.key === 'ArrowDown' ? 1 : -1);
            requestAnimationFrame(() => focusRow(target));
            return;
          }
          if (e.key === 'ArrowDown') { e.preventDefault(); focusRow(next); setOpenRule(rules[next].id); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); focusRow(prev); setOpenRule(rules[prev].id); }
          else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleOpen(rule.id); }
        }}
        onDragStart={() => { dragIndex.current = index; }}
        onDragEnd={() => { dragIndex.current = null; dragOver.current = null; }}
        onDragOver={(e) => { e.preventDefault(); dragOver.current = index; }}
        onDragLeave={() => { if (dragOver.current === index) dragOver.current = null; }}
        onDrop={(e) => {
          e.preventDefault();
          const from = dragIndex.current;
          dragOver.current = null;
          if (from === null || from === index) return;
          const dragged = rules[from];
          if (!dragged) return;
          moveRuleTo(dragged.id, index);
          requestAnimationFrame(() => focusRow(index));
        }}
      >
        <div className="rule-row">
          <span
            className="drag"
            title={t('rules.drag')}
            draggable
            onDragStart={(e) => { e.dataTransfer?.setData('text/plain', rule.id); dragIndex.current = index; }}
            onDragEnd={() => { dragIndex.current = null; dragOver.current = null; }}
          >
            <i /><i /><i />
          </span>
          <span className="rule-num">{index + 1}</span>
          <span className="rule-name">
            <b>{t(`ruleType.${rule.type}`)}</b>
            {/* 折叠态也要能看出这条规则在干什么：以前只有类型名，必须逐张展开才对得上号 */}
            <span className="rule-sum" data-testid="rule-summary" title={ruleSummary(rule)}>{ruleSummary(rule)}</span>
          </span>
          {hits.length > 0 && (
            <span
              className="rule-badge-conflict"
              data-testid="rule-conflict-badge"
              title={kinds.map((kind) => tryKindLabel(kind)).join(' / ')}
            >
              <Icon name="alert" size={11} />
              <span>{hits.length}</span>
            </span>
          )}
          {error && <span className="rule-badge-err" title={error}>!</span>}
          <span
            className={`switch ${rule.enabled ? 'on' : ''}`}
            role="switch"
            aria-checked={rule.enabled}
            title={rule.enabled ? t('rules.disable') : t('rules.enable')}
            onClick={(e) => { e.stopPropagation(); toggleRule(rule.id); }}
          />
          <button
            className="btn-icon rule-chevron"
            type="button"
            data-testid="rule-toggle"
            title={open ? t('rules.collapseCard') : t('rules.expandCard')}
            aria-expanded={open}
            onClick={(e) => { e.stopPropagation(); toggleOpen(rule.id); }}
          >
            <Icon name="chevron-right" size={13} style={{ transform: open ? 'rotate(90deg)' : undefined }} />
          </button>
        </div>

        {open && (
          <div className={`rule-detail ${hintRuleId === rule.id ? 'hints-on' : ''}`} data-summary={ruleSummary(rule)} data-testid="rule-detail" onClick={(e) => e.stopPropagation()}>
            <div className="rule-detail-scroll">
              {hits.length > 0 && (
                <div className="rule-conflict-note" data-testid="rule-conflict-note">
                  <Icon name="alert" size={12} />
                  <span>{kinds.map((kind) => tryKindLabel(kind)).join(' / ')}</span>
                </div>
              )}
              {error && <div className="hint-line map-error">{error}</div>}
              <RuleEditor rule={rule} patch={(patch) => updateRule(rule.id, patch)} />
            </div>
            <div className="rule-foot">
              <button className="btn btn-danger-soft" type="button" data-testid="rule-delete" onClick={() => deleteRule(rule.id)}>
                <Icon name="trash" size={12} />{t('rules.delete')}
              </button>
              <button
                className={`btn btn-ghost rule-hint-toggle ${hintRuleId === rule.id ? 'on' : ''}`}
                type="button"
                data-testid="rule-hints-toggle"
                aria-pressed={hintRuleId === rule.id}
                onClick={() => setHintRuleId((id) => (id === rule.id ? null : rule.id))}
              >
                <Icon name="help" size={12} />
                {t(hintRuleId === rule.id ? 'rules.hideHints' : 'rules.showHints')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  // 面板只在「固定」或浮层打开时存在，0 条规则也给标题与添加入口
  return (
    <aside
      ref={panelRef}
      className={`rules${dockedPin ? ' pinned' : ''}`}
      data-testid="rules-module"
      data-pinned={dockedPin ? 'true' : 'false'}
      data-cols={String(columnCount)}
    >
      <div className="panel-head">
        <div className="panel-title">{t('rules.title')} <span className="n">{rules.length}</span></div>
        <div className="right">
          <button
            ref={triggerRef}
            className="btn btn-soft rules-add"
            type="button"
            data-testid="add-rule"
            aria-haspopup="menu"
            aria-expanded={ruleMenuOpen}
            onClick={() => (ruleMenuOpen ? closeMenu(true) : openMenu())}
          >
            <Icon name="plus" size={13} />
            {t('rules.add')}
          </button>
          {rules.length > 0 && (
            <button className="btn-icon" type="button" data-testid="clear-rules" title={t('rules.clear')} onClick={() => setConfirmClear(true)}>
              <Icon name="trash" size={14} />
            </button>
          )}
          {/* 只有真正能并排固定时才给这个按钮：窄窗/紧凑视图里它点了不会有任何变化 */}
          {canPin && (
            <button
              className={`btn-icon${dockedPin ? ' active' : ''}`}
              type="button"
              data-testid="pin-rules"
              aria-pressed={dockedPin}
              title={dockedPin ? t('rules.unpin') : t('rules.pin')}
              onClick={() => setRulesPinned(!dockedPin)}
            >
              <Icon name="lock" size={14} />
            </button>
          )}
        </div>
      </div>

      {confirmClear && (
        <div className="inline-confirm" data-testid="rules-clear-confirm" role="alertdialog" aria-modal="false" aria-label={t('rules.clearConfirm')}>
          <span>{t('rules.clearConfirm', { count: rules.length })}</span>
          <button className="mini" type="button" data-testid="rules-clear-cancel" onClick={() => setConfirmClear(false)}>
            {t('common.cancel')}
          </button>
          <button
            className="mini danger"
            type="button"
            data-testid="rules-clear-apply"
            onClick={() => {
              clearRules();
              setConfirmClear(false);
            }}
          >
            {t('rules.clearApply')}
          </button>
        </div>
      )}

      <div className="rules-body">
        {conflicts.length > 0 && (
          <div className="conflict-panel" data-testid="rule-conflicts" role="region" aria-label={t('conflict.title')}>
            <div className="conflict-head">
              <Icon name="alert" size={13} />
              <b>{t('conflict.summary', { count: conflicts.length })}</b>
              <span className="conflict-note">{t('conflict.hint')}</span>
            </div>
            <div className="conflict-list">
              {conflicts.slice(0, 4).map((conflict) => (
                <button
                  key={conflict.key}
                  type="button"
                  className="conflict-item"
                  data-testid="conflict-item"
                  data-conflict-kinds={conflict.kinds.join(',')}
                  onClick={() => jumpToConflict(conflict)}
                >
                  <span className="conflict-kinds">
                    {conflict.kinds.map((kind) => (
                      <span key={kind} className={`conflict-kind ${kind}`}>{tryKindLabel(kind)}</span>
                    ))}
                  </span>
                  <span className="conflict-detail" title={conflict.detail}>{conflict.detail}</span>
                </button>
              ))}
              {conflicts.length > 4 && (
                <span className="conflict-more" data-testid="conflict-more">
                  {t('conflict.more', { count: conflicts.length - 4 })}
                </span>
              )}
            </div>
          </div>
        )}

        {hashProgress && (
          <div className="hash-progress" data-testid="hash-progress">
            <span>
              {t('hash.progress', { done: hashProgress.done, total: hashProgress.total })}
            </span>
            <div className="hash-bar">
              <span style={{ width: `${Math.round((hashProgress.done / Math.max(1, hashProgress.total)) * 100)}%` }} />
            </div>
            <button type="button" onClick={() => void cancelLoadFileFacts()}>{t('hash.cancel')}</button>
          </div>
        )}

        <div className="rule-list" data-testid="rule-list" data-cols={String(columnCount)}>
          {rules.length === 0 && (
            <div className="rules-empty">
              <Icon name="bolt" size={22} />
              <p>{t('rules.empty')}</p>
            </div>
          )}

          {columnCount === 2
            ? columnLists.map((list, ci) => (
              <div className="rule-col" data-testid="rule-col" key={`rule-col-${ci}`}>
                {list.map((rule) => renderCard(rule, indexById.get(rule.id) ?? 0))}
              </div>
            ))
            : rules.map((rule) => renderCard(rule, indexById.get(rule.id) ?? 0))}
        </div>
      </div>

      {ruleMenuOpen && menuPos && createPortal(
        <div
          ref={menuRef}
          className="rule-menu-pop"
          role="menu"
          aria-label={t('rules.add')}
          tabIndex={-1}
          style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
          onKeyDown={onMenuKeyDown}
        >
          {menuGroups.map((group) => (
            <div className="rule-menu-group" key={group.key}>
              <div className="rule-menu-group-title">{t(group.labelKey)}</div>
              <div className="rule-menu-grid">
                {group.items.map((item) => {
                  const i = menuItems.indexOf(item);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="menuitem"
                      className={`rule-menu-item ${i === activeItem ? 'active' : ''}`}
                      data-testid={item.testId}
                      onMouseEnter={() => setActiveItem(i)}
                      onClick={() => chooseItem(item)}
                    >
                      <span className="rule-menu-label">{item.label}</span>
                      <span className="rule-menu-desc">{item.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </aside>
  );
}
