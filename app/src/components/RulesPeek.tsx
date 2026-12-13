import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../i18n';
import { useApp } from '../store';
import { RulesPanel } from './RulesPanel';

/**
 * 是否有模态/抽屉挡在上面。设置、信息抽屉、预览、方案、快照、元数据、失败清单、
 * 批量计划都算：模态期间背景层不接收指针、不该有任何东西再浮到它之上。
 */
function selectModalOpen(s: {
  drawer: unknown; previewOpen: boolean; plansOpen: boolean; snapshotOpen: boolean;
  planDialog: unknown; metadata: { open: boolean }; metaEditor: { open: boolean };
  failureReport: unknown;
}): boolean {
  return Boolean(
    s.drawer || s.previewOpen || s.plansOpen || s.snapshotOpen
    || s.planDialog || s.metadata.open || s.metaEditor.open || s.failureReport,
  );
}

/** 右缘热区宽度：提示线与展开判定共用这一个宽度，不允许出现「线亮了却不展开」 */
const ZONE_W = 32;
/** 展开延迟：贴边就弹会显得苍蝇一样，给一点点确认时间 */
const OPEN_DELAY_MS = 200;
/** 折叠延迟：指针从面板移向列表时不要立刻收，留够回摆余量 */
const CLOSE_DELAY_MS = 420;

/** 供外部（全局快捷键）驱动的浮层控制：浮层没挂载时是空操作。 */
export const rulesPeekControl: {
  toggle: (focus?: boolean) => void;
  open: (focus?: boolean) => void;
  close: () => void;
  isOpen: () => boolean;
} = {
  toggle: () => undefined,
  open: () => undefined,
  close: () => undefined,
  isOpen: () => false,
};

/**
 * 「规则链」的唯一开合语义：工具栏按钮与全局快捷键都走这里，两处行为不允许有任何差别。
 * 紧凑视图的规则链收在底部面板条里（宽窗）→ 开合它；固定分栏 → 先解除固定再浮出；
 * 其余（含窄窗下 pinned 但已经退成浮层）→ 直接开合浮层。
 */
export function toggleRulesEntry(): void {
  const s = useApp.getState();
  if (s.settings.layout.view === 'compact' && !s.layoutNarrow) {
    s.setLayout({ compactOpen: !s.settings.layout.compactOpen });
    return;
  }
  if (s.settings.ruleUi.pinned && !s.layoutNarrow) {
    s.setRulesPinned(false);
    // 解除固定后浮层才挂载，等一帧再让新挂载的浮层接管展开
    window.setTimeout(() => rulesPeekControl.toggle(true), 80);
    return;
  }
  rulesPeekControl.toggle(true);
}

/**
 * 从行内报错直接跳到出问题的那条规则：先把规则链叫出来，再交给面板滚过去、聚焦输入框。
 * 三种挂载形态（常驻分栏 / 紧凑底部面板 / 右缘浮层）各走各的入口，避免只改一处。
 */
export function revealRule(id: string): void {
  const s = useApp.getState();
  s.focusRule(id);
  if (s.settings.layout.view === 'compact' && !s.layoutNarrow) {
    if (!s.settings.layout.compactOpen) s.setLayout({ compactOpen: true });
    return;
  }
  // 钉住且不是窄窗时规则链是常驻分栏，本来就看得见
  if (s.settings.ruleUi.pinned && !s.layoutNarrow) return;
  rulesPeekControl.open();
}

/**
 * 未固定时的规则链浮层：贴右缘或键盘聚焦热区 → 延迟浮出；
 * 指针/焦点离开面板 → 延迟收回；面板获得焦点时显示 accent 焦点环。
 * 固定（钉住）由面板头部的锁按钮切换，固定后走常驻分栏，不再经过这里。
 */
export function RulesPeek() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  /** 面板已走到展开位。首次挂载先以收起位渲染一帧再切过来，过渡才有起点（否则直接出现） */
  const [entered, setEntered] = useState(false);
  /** 收起过渡进行中：面板还在场播退场，播完才卸载（此前是关 state 就被条件渲染删掉，所以「直接消失」） */
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const exitTimer = useRef(0);
  const enterRaf = useRef(0);
  const enterFallback = useRef(0);
  /** 模态/抽屉打开时为真：整层让位，热区与面板都不再响应 */
  const modalOpen = useApp(selectModalOpen);
  const modalRef = useRef(modalOpen);
  modalRef.current = modalOpen;
  /** 指针/焦点落在热区内但还没到展开时间：只亮提示线 */
  const [armed, setArmed] = useState(false);
  /** 本次展开是否由键盘触发：只有键盘进入才描焦点环，鼠标点击面板内部不画 */
  const [viaKeyboard, setViaKeyboard] = useState(false);
  const openRef = useRef(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const edgeRef = useRef<HTMLButtonElement | null>(null);
  const openTimer = useRef(0);
  const closeTimer = useRef(0);
  /** 指针是否还停在面板里：焦点丢到 body 时靠它区分「点面板空白」与「点到面板外面」 */
  const pointerInPanelRef = useRef(false);
  /**
   * 「指针还在这一层里」的判定不能只看面板矩形。
   * 一，面板里的子浮层（变量面板、历史列表、下拉）会溢出面板矩形；
   * 二，「添加规则」菜单是 createPortal 到 body 的，压根不在面板 DOM 里，而且比悬浮面板更宽。
   * 只按矩形判失焦，就会出现「点添加规则 → 菜单弹出 → 鼠标移到超出面板的那半边 → 面板动画收走、菜单一起卸载」的死结。
   * 所以一律按 DOM 命中判：命中的元素在面板内，或落在挂了 data-peek-hold 的子浮层里，就算仍在场内。
   */
  const pointerInsideRegion = useCallback((x: number, y: number) => {
    const hit = document.elementFromPoint(x, y) as Element | null;
    if (!hit) return false;
    if (panelRef.current?.contains(hit)) return true;
    return Boolean(hit.closest('[data-peek-hold]'));
  }, []);
  /** 最近一次指针位置：收起计时器触发时据此复核，避免子浮层还开着就被收走 */
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  /** Esc 收起后要把焦点送回热区，但热区获焦本身会触发展开——这一次获焦必须忽略 */
  const ignoreFocusRef = useRef(false);

  /**
   * 热区只覆盖文件列表那一段高度：把 .table（没有列表时退回列表头以下到主区底部）
   * 的实测矩形写进 --rules-zone-top / --rules-zone-h，顶部按钮行与底部操作条就不在热区内，
   * 点「更多」「布局」这些按钮不会被右缘热区抢走。
   *
   * 同一趟测量顺便把面板的让位写进 --peek-top / --peek-right / --peek-bottom / --peek-radius：
   * 浮层要和文件列表那张卡片四边对齐，而不是相对工作区写死 20/20/12（那样每套皮肤的
   * 内衬、描边、圆角都不一样，面板必然比卡片缩进去一截）。卡片矩形按皮肤结构取：
   * 卡片就是 .main 本身（HIG 有底有描边、Fluent 通栏平铺）时用 .main 的矩形；
   * M3 的 .main 是透明加内衬的容器，真正看得见的卡片是列表头 + 表格，取两者的并集。
   */
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;

    /** 文件列表那张「看得见的卡片」的矩形与圆角（缺元素时返回 null，保留样式里的兜底值） */
    const measureCard = () => {
      const main = document.querySelector<HTMLElement>('.main');
      if (!main) return null;
      const cs = getComputedStyle(main);
      const opaque = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
      const padded = parseFloat(cs.paddingTop) > 0 || parseFloat(cs.paddingRight) > 0;
      if (opaque && !padded) {
        const r = main.getBoundingClientRect();
        return { top: r.top, right: r.right, bottom: r.bottom, radius: cs.borderTopLeftRadius };
      }
      const head = document.querySelector<HTMLElement>('.main .list-head');
      const table = document.querySelector<HTMLElement>('.main .table');
      if (!head || !table) return null;
      const h = head.getBoundingClientRect();
      const t = table.getBoundingClientRect();
      if (h.height <= 0 || t.height <= 0) return null;
      return {
        top: h.top,
        right: Math.max(h.right, t.right),
        bottom: t.bottom,
        radius: getComputedStyle(head).borderTopLeftRadius,
      };
    };

    const apply = () => {
      const base = wrap.getBoundingClientRect();
      const table = document.querySelector('.main .table');
      const head = document.querySelector('.main .list-head');
      const main = document.querySelector('.main');
      let top = 0;
      let height = base.height;
      if (table) {
        const r = table.getBoundingClientRect();
        top = r.top - base.top;
        height = r.height;
      } else if (main) {
        const m = main.getBoundingClientRect();
        const h = head ? head.getBoundingClientRect() : null;
        top = (h ? h.bottom : m.top) - base.top;
        height = m.bottom - (h ? h.bottom : m.top);
      }
      if (height < 80) return;
      wrap.style.setProperty('--rules-zone-top', `${Math.round(top)}px`);
      wrap.style.setProperty('--rules-zone-h', `${Math.round(height)}px`);
      wrap.style.setProperty('--rules-zone-w', `${ZONE_W}px`);

      const card = measureCard();
      if (!card) return;
      const insetTop = card.top - base.top;
      const insetRight = base.right - card.right;
      const insetBottom = base.bottom - card.bottom;
      // 卡片被压得比面板最小可用高度还矮时不做对齐，退回样式里的兜底让位
      if (insetTop < 0 || insetRight < 0 || insetBottom < 0) return;
      if (base.height - insetTop - insetBottom < 160) return;
      wrap.style.setProperty('--peek-top', `${insetTop.toFixed(2)}px`);
      wrap.style.setProperty('--peek-right', `${insetRight.toFixed(2)}px`);
      wrap.style.setProperty('--peek-bottom', `${insetBottom.toFixed(2)}px`);
      wrap.style.setProperty('--peek-radius', card.radius);
    };

    apply();
    const ro = new ResizeObserver(apply);
    const targets = [
      wrap.parentElement,
      document.querySelector('.main'),
      document.querySelector('.main .list-head'),
      document.querySelector('.main .table'),
    ];
    targets.forEach((el) => el && ro.observe(el));
    window.addEventListener('resize', apply);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', apply);
    };
  }, [open]);

  const clearTimers = useCallback(() => {
    if (openTimer.current) {
      window.clearTimeout(openTimer.current);
      openTimer.current = 0;
    }
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = 0;
    }
  }, []);

  /**
   * 退场时长以 CSS 为准（--peek-exit-ms / --peek-exit-fade-ms，三套皮肤各自一套），
   * JS 里不再抄一份数字：令牌改了多少，卸载时机就跟着走。reduced-motion 下这两个变量是 0。
   */
  /**
   * 退场时长以 CSS 为准（--peek-exit-ms / --peek-exit-fade-ms，三套皮肤各自一套），
   * JS 里不再抄一份数字：令牌改了多少，卸载时机就跟着走。reduced-motion 下这两个变量是 0。
   * 注意：自定义属性里的时间会被浏览器规范化成秒（写 180ms 读出来是 ".18s"），
   * 所以必须按单位换算，直接 parseFloat 会得到 0.18（当成 0.18ms），面板刚退场就被卸掉。
   */
  const cssTimeMs = (raw: string) => {
    const v = parseFloat(raw);
    if (!Number.isFinite(v)) return 0;
    const text = raw.trim().toLowerCase();
    if (text.endsWith('ms')) return v;
    if (text.endsWith('s')) return v * 1000;
    return v;
  };

  const exitDuration = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) return 0;
    const cs = getComputedStyle(wrap);
    const ms = ['--peek-exit-ms', '--peek-exit-fade-ms']
      .map((name) => cssTimeMs(cs.getPropertyValue(name)))
      .filter((n) => n > 0);
    return ms.length ? Math.max(...ms) : 0;
  }, []);

  const expand = useCallback((focusPanel: boolean) => {
    clearTimers();
    if (openRef.current || modalRef.current) return;
    pointerInPanelRef.current = false;
    openRef.current = true;
    setViaKeyboard(focusPanel);
    if (closingRef.current) {
      /* 退场还没播完指针又回来了：元素不重挂，让同一段过渡原路退回（可打断，不闪） */
      if (exitTimer.current) {
        window.clearTimeout(exitTimer.current);
        exitTimer.current = 0;
      }
      closingRef.current = false;
      setClosing(false);
      setEntered(true);
    } else {
      setOpen(true);
      if (enterFallback.current) window.clearTimeout(enterFallback.current);
      if (enterRaf.current) window.cancelAnimationFrame(enterRaf.current);
      // 先把元素以收起位渲染一帧，下一帧再切到展开位，过渡才有起点（否则挂载即终态，直接出现）
      enterRaf.current = window.requestAnimationFrame(() => {
        enterRaf.current = window.requestAnimationFrame(() => {
          // 这两帧之间用户可能已经收起：不再把面板推回展开位
          if (openRef.current && !closingRef.current) setEntered(true);
        });
      });
      // 窗口不可见时 rAF 会被挂起，兜底计时器保证「展开」不会被动画状态卡住
      enterFallback.current = window.setTimeout(() => {
        if (openRef.current && !closingRef.current) setEntered(true);
      }, 120);
    }
    // 键盘触发的展开把焦点送进面板，焦点环才有东西可挂
    if (focusPanel) {
      requestAnimationFrame(() => {
        panelRef.current?.focus({ preventScroll: true });
      });
    }
  }, [clearTimers]);

  const scheduleExpand = useCallback((focusPanel: boolean) => {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = 0;
    }
    if (openTimer.current) window.clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(() => {
      openTimer.current = 0;
      expand(focusPanel);
    }, OPEN_DELAY_MS);
  }, [expand]);

  const collapse = useCallback(() => {
    clearTimers();
    setArmed(false);
    if (!openRef.current) return;
    pointerInPanelRef.current = false;
    openRef.current = false;
    setOpen(false);
    // 进场还没播完就收：撤掉入场回调，避免它们把面板又推回展开位
    if (enterRaf.current) {
      window.cancelAnimationFrame(enterRaf.current);
      enterRaf.current = 0;
    }
    if (enterFallback.current) {
      window.clearTimeout(enterFallback.current);
      enterFallback.current = 0;
    }
    // 先离场再卸载：状态翻成收起，元素留在 DOM 里沿展开路径退回右缘，播完由 transitionend／兜底计时器卸掉
    setEntered(false);
    closingRef.current = true;
    setClosing(true);
    if (exitTimer.current) window.clearTimeout(exitTimer.current);
    exitTimer.current = window.setTimeout(() => {
      exitTimer.current = 0;
      closingRef.current = false;
      setClosing(false);
    }, exitDuration() + 40);
  }, [clearTimers, exitDuration]);

  /**
   * 面板里的文本输入框还有焦点（正在填规则参数）时不能收：浮层一收，input 会被卸载/失焦，
   * 用户已经点进去却看着自己键入的字全部丢失。收起权交给焦点真正离开后的 blur。
   * 只认可编辑元素：面板里的按钮被点过也会留焦点，那不构成「正在编辑」。
   */
  const focusEditingInPanel = () => {
    const panel = panelRef.current;
    const active = document.activeElement as HTMLElement | null;
    if (!panel || !active || !panel.contains(active)) return false;
    return active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active.isContentEditable;
  };

  const scheduleCollapse = useCallback(() => {
    if (openTimer.current) {
      window.clearTimeout(openTimer.current);
      openTimer.current = 0;
    }
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = 0;
      if (focusEditingInPanel()) return;
      // 子浮层（如 createPortal 出去的「添加规则」菜单）还压着指针：母面板必须保持展开，
      // 否则菜单跟着母面板一起卸载，用户点不到任何一项
      const pos = lastPointer.current;
      if (pos && pointerInsideRegion(pos.x, pos.y)) return;
      collapse();
    }, CLOSE_DELAY_MS);
  }, [collapse, pointerInsideRegion]);

  /** 模态/抽屉一打开就立即收（不放退场动画：整层都让位了，动画没有观看价值） */
  const jumpClose = useCallback(() => {
    pointerInPanelRef.current = false;
    if (exitTimer.current) {
      window.clearTimeout(exitTimer.current);
      exitTimer.current = 0;
    }
    if (enterFallback.current) {
      window.clearTimeout(enterFallback.current);
      enterFallback.current = 0;
    }
    closingRef.current = false;
    setClosing(false);
    setEntered(false);
    setOpen(false);
  }, []);

  useEffect(() => () => {
    clearTimers();
    if (exitTimer.current) window.clearTimeout(exitTimer.current);
    if (enterFallback.current) window.clearTimeout(enterFallback.current);
    if (enterRaf.current) window.cancelAnimationFrame(enterRaf.current);
  }, [clearTimers]);

  /**
   * 模态一打开就收起浮层、清掉悬停计时：否则鼠标停在右缘时长出来的面板会压在弹窗之上
   * （.rules-peek 的层级高于 .modal-mask），把设置内容挡掉一半。
   */
  useEffect(() => {
    if (!modalOpen) return;
    clearTimers();
    setArmed(false);
    jumpClose();
    openRef.current = false;
  }, [modalOpen, clearTimers, jumpClose]);

  /** 全局快捷键的入口：浮层挂载期间接管 toggle，卸载后恢复为空操作。 */
  useEffect(() => {
    rulesPeekControl.toggle = (focus = true) => {
      if (openRef.current) collapse();
      else expand(focus);
    };
    rulesPeekControl.open = (focus = false) => {
      if (!openRef.current) expand(focus);
    };
    rulesPeekControl.close = collapse;
    rulesPeekControl.isOpen = () => openRef.current;
    return () => {
      rulesPeekControl.toggle = () => undefined;
      rulesPeekControl.open = () => undefined;
      rulesPeekControl.close = () => undefined;
      rulesPeekControl.isOpen = () => false;
    };
  }, [expand, collapse]);

  /** 键盘入口：Esc 先收浮层（捕获阶段拦下，避免连带关掉预览/检查器）。 */
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      // 先把「回焦不重开」立起来，再收面板、再把焦点送回热区，否则热区 onFocus 会立刻把浮层拉回来
      ignoreFocusRef.current = true;
      collapse();
      edgeRef.current?.focus({ preventScroll: true });
      window.setTimeout(() => {
        ignoreFocusRef.current = false;
      }, 0);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, collapse]);

  /**
   * 指针兜底：面板是浮层，指针快速划过或拖拽时可能收不到 leave，
   * 这里按真实命中判定一次，彻底离开才进入折叠倒计时。
   */
  useEffect(() => {
    if (!open) return undefined;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      if (e.buttons !== 0) return;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      if (!panelRef.current) return;
      if (pointerInsideRegion(e.clientX, e.clientY)) {
        if (closeTimer.current) {
          window.clearTimeout(closeTimer.current);
          closeTimer.current = 0;
        }
        return;
      }
      if (!closeTimer.current) scheduleCollapse();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [open, scheduleCollapse, pointerInsideRegion]);

  return (
    <div
      ref={wrapRef}
      className={`rules-peek${open ? ' open' : ''}${open && viaKeyboard ? ' kbd-open' : ''}${armed ? ' armed' : ''}`}
      data-testid="rules-peek"
      data-open={open ? 'true' : 'false'}
      data-armed={armed ? 'true' : 'false'}
      data-suppressed={modalOpen ? 'true' : 'false'}
      aria-hidden={modalOpen || undefined}
    >
      {/* 收起态提示：与展开后面板左缘同一条线，只是短一截；进区即亮，160→200ms 后展开 */}
      <span className="rules-cue" aria-hidden="true" data-testid="rules-cue">
        <i />
      </span>
      <button
        ref={edgeRef}
        className="rules-edge"
        type="button"
        tabIndex={modalOpen ? -1 : 0}
        title={t('rules.peekEdge')}
        aria-label={t('rules.peekEdge')}
        aria-expanded={open}
        data-testid="rules-edge"
        onPointerEnter={() => {
          setArmed(true);
          scheduleExpand(false);
        }}
        onPointerLeave={() => {
          setArmed(false);
          scheduleCollapse();
        }}
        onFocus={() => {
          if (ignoreFocusRef.current) return;
          setArmed(true);
          scheduleExpand(true);
        }}
        onBlur={(e) => {
          setArmed(false);
          const next = e.relatedTarget as Node | null;
          if (next && (next as Element).closest?.('[data-peek-hold]')) return;
          if (next && panelRef.current?.contains(next)) return;
          scheduleCollapse();
        }}
      />
      {(open || closing) && !modalOpen && (
        <div
          ref={panelRef}
          className={`rules-peek-panel${entered ? ' entered' : ''}${closing ? ' is-closing' : ''}`}
          data-testid="rules-peek-panel"
          data-phase={open ? 'open' : 'closing'}
          tabIndex={-1}
          aria-hidden={open ? undefined : true}
          onPointerEnter={() => {
            pointerInPanelRef.current = true;
            clearTimers();
          }}
          onPointerLeave={() => {
            pointerInPanelRef.current = false;
            scheduleCollapse();
          }}
          onTransitionEnd={(e) => {
            // 退场自然播完就卸载，不必等兜底计时器（reduced-motion 下没有过渡，走计时器）
            if (!closingRef.current || e.target !== e.currentTarget) return;
            if (e.propertyName === 'transform') {
              closingRef.current = false;
              setClosing(false);
              if (exitTimer.current) {
                window.clearTimeout(exitTimer.current);
                exitTimer.current = 0;
              }
            }
          }}
          onBlur={(e) => {
            const next = e.relatedTarget as Node | null;
            // 焦点移进 createPortal 出去的子浮层（「添加规则」菜单）也算还在场内
            if (next && (next as Element).closest?.('[data-peek-hold]')) return;
            if (panelRef.current?.contains(next) || edgeRef.current === next) return;
            if (!next && pointerInPanelRef.current) return;
            scheduleCollapse();
          }}
        >
          <RulesPanel />
        </div>
      )}
    </div>
  );
}
