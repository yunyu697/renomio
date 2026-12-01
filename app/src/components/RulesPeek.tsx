import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../i18n';
import { useApp } from '../store';
import { RulesPanel } from './RulesPanel';

/**
 * 是否有模态/抽屉挡在上面。设置、预览、方案、命令、快照、快捷键、元数据、失败清单、
 * 批量计划都算：模态期间背景层不接收指针、不该有任何东西再浮到它之上。
 */
function selectModalOpen(s: {
  drawer: unknown; previewOpen: boolean; plansOpen: boolean; commandsOpen: boolean; snapshotOpen: boolean;
  shortcutOpen: boolean; planDialog: unknown; metadata: { open: boolean }; metaEditor: { open: boolean };
  failureReport: unknown;
}): boolean {
  return Boolean(
    s.drawer || s.previewOpen || s.plansOpen || s.commandsOpen || s.snapshotOpen || s.shortcutOpen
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
export const rulesPeekControl: { toggle: (focus?: boolean) => void; close: () => void; isOpen: () => boolean } = {
  toggle: () => undefined,
  close: () => undefined,
  isOpen: () => false,
};

/**
 * 未固定时的规则链浮层：贴右缘或键盘聚焦热区 → 延迟浮出；
 * 指针/焦点离开面板 → 延迟收回；面板获得焦点时显示 accent 焦点环。
 * 固定（钉住）由面板头部的锁按钮切换，固定后走常驻分栏，不再经过这里。
 */
export function RulesPeek() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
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

  const expand = useCallback((focusPanel: boolean) => {
    clearTimers();
    if (openRef.current || modalRef.current) return;
    openRef.current = true;
    setOpen(true);
    setViaKeyboard(focusPanel);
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
    openRef.current = false;
    setOpen(false);
  }, [clearTimers]);

  const scheduleCollapse = useCallback(() => {
    if (openTimer.current) {
      window.clearTimeout(openTimer.current);
      openTimer.current = 0;
    }
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = 0;
      if (!openRef.current) return;
      openRef.current = false;
      setOpen(false);
    }, CLOSE_DELAY_MS);
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  /**
   * 模态一打开就收起浮层、清掉悬停计时：否则鼠标停在右缘时长出来的面板会压在弹窗之上
   * （.rules-peek 的层级高于 .modal-mask），把设置内容挡掉一半。
   */
  useEffect(() => {
    if (!modalOpen) return;
    clearTimers();
    setArmed(false);
    if (!openRef.current) return;
    openRef.current = false;
    setOpen(false);
  }, [modalOpen, clearTimers]);

  /** 全局快捷键的入口：浮层挂载期间接管 toggle，卸载后恢复为空操作。 */
  useEffect(() => {
    rulesPeekControl.toggle = (focus = true) => {
      if (openRef.current) collapse();
      else expand(focus);
    };
    rulesPeekControl.close = collapse;
    rulesPeekControl.isOpen = () => openRef.current;
    return () => {
      rulesPeekControl.toggle = () => undefined;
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
   * 这里按真实矩形判定一次，离开就进入折叠倒计时。
   */
  useEffect(() => {
    if (!open) return undefined;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      if (e.buttons !== 0) return;
      const panel = panelRef.current;
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      const inside = e.clientX >= rect.left && e.clientX <= rect.right
        && e.clientY >= rect.top && e.clientY <= rect.bottom;
      if (inside) {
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
  }, [open, scheduleCollapse]);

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
          if (next && panelRef.current?.contains(next)) return;
          scheduleCollapse();
        }}
      />
      {open && !modalOpen && (
        <div
          ref={panelRef}
          className="rules-peek-panel"
          data-testid="rules-peek-panel"
          tabIndex={-1}
          onPointerEnter={() => clearTimers()}
          onPointerLeave={scheduleCollapse}
          onBlur={(e) => {
            const next = e.relatedTarget as Node | null;
            if (!next) return;
            if (panelRef.current?.contains(next) || edgeRef.current === next) return;
            scheduleCollapse();
          }}
        >
          <RulesPanel />
        </div>
      )}
    </div>
  );
}
