/**
 * 列表头浮层（筛选 / 列设置 / ⋯ / 清空确认）的统一收起逻辑。
 *
 * 这四处此前只在「再点触发器」「选中某一项」「确认/取消」时收起：鼠标点到浮层
 * 外面——点到表格、点到别的按钮、点到规则链——浮层就一直挂在列表上，把下面的
 * 内容挡住，而且再点别的触发器还会叠出第二层。收起判据与 ContextMenu、规则菜单、
 * 规则编辑器保持一致，一处定义、四处复用：
 *
 * 1. 浮层根节点以外的位置按下指针即收起（捕获阶段监听，先于触发器的 click，
 *    于是「点另一颗按钮」＝收起旧的、再打开新的，不会叠层）；
 * 2. Esc 收起并把焦点还给触发器，键盘用户不会掉回文档开头；
 * 3. 窗口失焦或尺寸变化也收起，避免浮层按旧几何留在屏幕上。
 *
 * rootRef 必须包住触发器与浮层面板（如 `.col-wrap`），否则点触发器会被判成外部点击、
 * 收起后立刻又被 click 打开，形成闪烁。
 */
import { useEffect } from 'react';
import type { RefObject } from 'react';

/**
 * 当前展开的列表头浮层数量。
 *
 * 全局 Esc 处理器（App.tsx）按「从最上层往下关」排队，但它和浮层的监听器是两条互不知情的
 * 通路：浮层收起自己之后，全局那一支仍会看到「检查器还开着」而顺手把检查器也关掉——用户只
 * 按了一下 Esc，却连关两层。这个计数就是给全局那一支看的：浮层展开时 Esc 归浮层，别的层不动。
 * 计数在 effect 清理里回落，所以同一次按键派发期间（清理还没跑）判断恒为真。
 */
let openPopovers = 0;

export function anyPopoverOpen() {
  return openPopovers > 0;
}

export function usePopoverDismiss(
  open: boolean,
  close: () => void,
  rootRef: RefObject<HTMLElement | null>,
  triggerRef?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return;
    openPopovers += 1;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || rootRef.current?.contains(target)) return;
      close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      const trigger = triggerRef?.current;
      close();
      trigger?.focus({ preventScroll: true });
    };
    // 窗口换了焦点（切到别的应用）或改了尺寸：浮层的几何已经不作数，直接收起
    const onReset = () => close();
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onReset);
    window.addEventListener('resize', onReset);
    return () => {
      openPopovers -= 1;
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onReset);
      window.removeEventListener('resize', onReset);
    };
  }, [open, close, rootRef, triggerRef]);
}
