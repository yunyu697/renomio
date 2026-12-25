import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react';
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

type MenuPos = { top: number; left: number; width: number; maxHeight: number };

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
  const layoutNarrow = useApp((s) => s.layoutNarrow);
  const pinned = !!ruleUi.pinned;
  /**
   * 「固定展开」只有侧栏并排时才有意义：窄窗里规则链只能是右缘浮层，
   * 点了也不会转常驻分栏。此时按钮必须消失（而不是灰着或可点无效），否则用户会以为坏了；
   * 同理 data-pinned 与勾选态也只表达「确实固定在分栏上」，不能把持久化的 pinned 直接抛出去。
   */
  const canPin = !layoutNarrow;
  const dockedPin = pinned && canPin;
  const dragIndex = useRef<number | null>(null);
  /** 拖拽换序的过程态必须进 state：ref 改了不触发渲染，落点行就永远收不到高亮 */
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dragFromIndex, setDragFromIndex] = useState<number | null>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const panelRef = useRef<HTMLElement | null>(null);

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
    if (!ruleFocus) return;
    /* 一次性定位请求：读到即消费。计数一直挂着的话，面板每重挂一次（右缘浮层收起再浮出、
       固定与浮层互换、窄窗重排）都会拿旧计数把焦点重新抢进上次那条规则的输入框——用户早已
       不在填它，浮层里的文本输入框却因此判成「正在编辑」而再也不自动收起。
       这里有意不返回清理函数：消费动作本身会改 ruleFocus 触发本 effect 重跑，若在清理里
       取消那两帧 rAF，定位就永远等不到执行。卸载后残留的帧查不到目标元素会自行返回。 */
    useApp.setState({ ruleFocus: 0 });
    const id = useApp.getState().openRuleId;
    if (!id) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-rule-id="${id}"]`);
        if (!el) return;
        el.scrollIntoView({ block: 'nearest' });
        setFlashId(id);
        const field = el.querySelector<HTMLElement>('input:not([type="checkbox"]), textarea, select');
        field?.focus({ preventScroll: true });
      });
    });
    window.setTimeout(() => setFlashId(null), 1400);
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

  // 规则链侧栏的宽度固定（皮肤默认 306～320），卡片就是一条纵向流；
  // 上下分栏 / 紧凑视图里由 CSS 让卡片横向平铺换行，组件不再判断列数。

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
    setMenuPos({ top: rect.bottom + 6, left: Math.max(8, rect.left), width, maxHeight: 520 });
    setActiveItem(0);
    setMenu(true);
  };

  useLayoutEffect(() => {
    if (!ruleMenuOpen) return;
    const rect = triggerRef.current?.getBoundingClientRect();
    const el = menuRef.current;
    if (!rect || !el) return;
    const pad = 8;
    const gap = 6;
    const cap = 520;
    const width = Math.min(600, window.innerWidth - 16);
    const left = Math.max(pad, Math.min(rect.left, window.innerWidth - width - pad));
    // 先量这份自然高度（临时摘掉可能残留的 max-height），再决定放上方还是下方
    const prevMax = el.style.maxHeight;
    el.style.maxHeight = 'none';
    const natural = el.offsetHeight;
    el.style.maxHeight = prevMax;
    const want = Math.min(natural, cap);
    const spaceBelow = window.innerHeight - rect.bottom - pad - gap;
    const spaceAbove = rect.top - pad - gap;
    let top: number;
    let maxHeight: number;
    if (spaceBelow >= want || spaceBelow >= spaceAbove) {
      maxHeight = Math.max(160, Math.min(cap, spaceBelow));
      top = rect.bottom + gap;
    } else {
      maxHeight = Math.max(160, Math.min(cap, spaceAbove));
      top = Math.max(pad, rect.top - gap - Math.min(want, maxHeight));
    }
    setMenuPos({ top, left, width, maxHeight });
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
   * 落点标记的唯一入口：落点等于被拖的那张卡本身时不是「移动」，松手是空操作，
   * 所以不给它画落点高亮（画了等于承诺一次不会发生的移动）。
   */
  const markOver = (index: number | null) => {
    const next = index !== null && index === dragFromIndex ? null : index;
    setDragOverIndex((cur) => (cur === next ? cur : next));
  };

  /**
   * 卡与卡之间有缝，指针落在缝里时 target 是 .rule-list 而不是任何一张卡；
   * 只认「命中的卡」会让落点在每次经过缝隙时消失。取第一张中线不低于指针的卡，
   * 也就是「插入到它前面」；都到末尾了就落在最后一张（与卡上 hover 的语义一致）。
   */
  const nearestIndexByY = (y: number) => {
    for (let i = 0; i < rules.length; i += 1) {
      const el = rowRefs.current[i];
      if (!el) continue;
      const b = el.getBoundingClientRect();
      if (y <= b.top + b.height / 2) return i;
    }
    return Math.max(0, rules.length - 1);
  };

  const renderCard = (rule: Rule, index: number) => {
    const active = openRuleId === rule.id;
    const open = expandedId === rule.id;
    const error = ruleError(rule);
    const hits = conflictsOfRule(conflicts, rule.id);
    const kinds = Array.from(new Set(hits.flatMap((hit) => hit.kinds)));
    // 卡片与卡内开关共用同一套名字：类型 · 摘要 · 第几项。开关单独念摘要时，两条空规则
    // 或同类型同参数的规则会念成一模一样的名字，读屏按「开关」跳转就分不清是哪一条（1.8.1）。
    const cardLabel = [
      t(`ruleType.${rule.type}`),
      ruleSummary(rule),
      t('rules.posLabel', { index: index + 1, total: rules.length }),
    ].filter(Boolean).join(' · ');
    return (
      <div
        key={rule.id}
        ref={(el) => { rowRefs.current[index] = el; }}
        className={`rule-card ${rule.enabled ? 'on' : ''} ${active ? 'active' : ''} ${open ? 'open' : ''}${flashId === rule.id ? ' flash' : ''}`}
        data-testid="rule-card"
        data-rule-id={rule.id}
        data-rule-type={rule.type}
        data-conflict={hits.length > 0 ? kinds.join(',') : undefined}
        data-drag-over={dragOverIndex === index ? 'true' : undefined}
        data-dragging={dragFromIndex === index ? 'true' : undefined}
        role="button"
        // 位置语义：role=button 上 aria-posinset/setsize 不生效，读屏不会念「第几项」。
        // 位置拼进 aria-label，并随重排重算；label 会盖掉内部文本，所以类型、摘要都要自己带上。
        aria-label={cardLabel}
        tabIndex={0}
        aria-expanded={open}
        aria-pressed={active}
        aria-keyshortcuts="Enter Space Alt+ArrowUp Alt+ArrowDown"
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
        onDragStart={() => { dragIndex.current = index; setDragFromIndex(index); }}
        onDragEnd={() => { dragIndex.current = null; setDragFromIndex(null); setDragOverIndex(null); }}
        onDragOver={(e) => { e.preventDefault(); markOver(index); }}
        onDragLeave={(e) => {
          // 指针移进卡内的子元素时浏览器也会在卡上派发 dragleave（relatedTarget 是子元素），
          // 直接清掉会让「手在卡上抖一下」就看不到落点；只有真正离开这张卡才收。
          const next = e.relatedTarget as Node | null;
          if (next && e.currentTarget.contains(next)) return;
          setDragOverIndex((cur) => (cur === index ? null : cur));
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const from = dragIndex.current;
          setDragFromIndex(null);
          setDragOverIndex(null);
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
            onDragStart={(e) => { e.dataTransfer?.setData('text/plain', rule.id); dragIndex.current = index; setDragFromIndex(index); }}
            onDragEnd={() => { dragIndex.current = null; setDragFromIndex(null); setDragOverIndex(null); }}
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
            aria-label={cardLabel}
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
              {/* 规则错误只由 RuleEditor 在自己的输入区下方渲染一次（.rule-error），
                  这里不再重复一条，避免同一句红字上下各出现一遍 */}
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
              <span style={{ '--bar': hashProgress.done / Math.max(1, hashProgress.total) } as CSSProperties} />
            </div>
            <button type="button" onClick={() => void cancelLoadFileFacts()}>{t('hash.cancel')}</button>
          </div>
        )}

        <div
          className="rule-list"
          data-testid="rule-list"
          onDragOver={(e) => {
            if (dragIndex.current === null) return;
            e.preventDefault();
            // 命中卡本身的交给卡的处理器（冒泡到这里时它已经设好了落点）
            if ((e.target as Element).closest('[data-testid="rule-card"]')) return;
            markOver(nearestIndexByY(e.clientY));
          }}
          onDragLeave={(e) => {
            const next = e.relatedTarget as Node | null;
            // 离开窗口时 relatedTarget 为 null，收尾交给 dragend
            if (!next || e.currentTarget.contains(next)) return;
            setDragOverIndex(null);
          }}
          onDrop={(e) => {
            if ((e.target as Element).closest('[data-testid="rule-card"]')) return;
            e.preventDefault();
            const from = dragIndex.current;
            const to = dragOverIndex;
            dragIndex.current = null;
            setDragFromIndex(null);
            setDragOverIndex(null);
            if (from === null || to === null || from === to) return;
            const dragged = rules[from];
            if (!dragged) return;
            moveRuleTo(dragged.id, to);
            requestAnimationFrame(() => focusRow(to));
          }}
        >
          {rules.length === 0 && (
            <div className="rules-empty">
              <Icon name="bolt" size={22} />
              <p>{t('rules.empty')}</p>
            </div>
          )}

          {rules.map((rule) => renderCard(rule, indexById.get(rule.id) ?? 0))}
        </div>
      </div>

      {ruleMenuOpen && menuPos && createPortal(
        <div
          ref={menuRef}
          className="rule-menu-pop"
          role="menu"
          aria-label={t('rules.add')}
          tabIndex={-1}
          /* 菜单比悬浮面板宽，且传送到 body：挂上 data-peek-hold 告诉 RulesPeek「这是子浮层，母面板别收」 */
          data-peek-hold="true"
          style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width, maxHeight: menuPos.maxHeight }}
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
