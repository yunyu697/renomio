import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../i18n';
import { RulesPanel } from './RulesPanel';

/** 右侧边缘热区宽度：指针进入窗口最右侧这么多像素就准备浮出规则链 */
/** 展开延迟：贴边就弹会显得苍蝇一样，给一点点确认时间 */
const OPEN_DELAY_MS = 160;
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
  /** 本次展开是否由键盘触发：只有键盘进入才描焦点环，鼠标点击面板内部不画 */
  const [viaKeyboard, setViaKeyboard] = useState(false);
  const openRef = useRef(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const edgeRef = useRef<HTMLButtonElement | null>(null);
  const openTimer = useRef(0);
  const closeTimer = useRef(0);
  /** Esc 收起后要把焦点送回热区，但热区获焦本身会触发展开——这一次获焦必须忽略 */
  const ignoreFocusRef = useRef(false);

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
    if (openRef.current) return;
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
    <div className={`rules-peek${open ? ' open' : ''}${open && viaKeyboard ? ' kbd' : ''}`} data-testid="rules-peek" data-open={open ? 'true' : 'false'}>
      <button
        ref={edgeRef}
        className="rules-edge"
        type="button"
        tabIndex={0}
        title={t('rules.peekEdge')}
        aria-label={t('rules.peekEdge')}
        aria-expanded={open}
        data-testid="rules-edge"
        onPointerEnter={() => scheduleExpand(false)}
        onPointerLeave={scheduleCollapse}
        onFocus={() => {
          if (ignoreFocusRef.current) return;
          scheduleExpand(true);
        }}
        onBlur={(e) => {
          const next = e.relatedTarget as Node | null;
          if (next && panelRef.current?.contains(next)) return;
          scheduleCollapse();
        }}
      />
      {open && (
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
