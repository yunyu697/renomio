/**
 * 行拖拽：pointer events + 4px 阈值 + 插入指示 + 边缘自动滚动。
 * 行上没有 HTML5 draggable，整行都是拖动手柄；拖拽期间锁文本选中并改光标。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { blockRange } from '../lib/selection';
import { clampSlotOutsideBlock, edgeScrollSpeed, slotForPoint } from '../lib/drag';

export interface RowDragState {
  ids: string[];
  /** 可见顺序里的插入槽位 0..n */
  slot: number;
  /** 插入线在 tbody 内容坐标里的 top（已包含虚拟占位与皮肤首行间距） */
  slotTop: number;
  ghost: { x: number; y: number; count: number };
}

interface Options {
  containerRef: React.RefObject<HTMLElement | null>;
  rowIds: string[];
  rowHeight: number;
  headHeight: number;
  onDrop: (ids: string[], slot: number) => void;
  /** 没有位移就松手：用于把多选收敛成点中的那一行 */
  onPlainClick?: (id: string) => void;
}

interface Session {
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  ids: string[];
  /** 实际按下的那一行：多选里点中某行松手时收敛到它，而不是选中集合的第一行 */
  pressId: string;
  active: boolean;
  slot: number;
  /** 指针已离开列表容器：插入线与拖影收起来，松手也不落位 */
  outside: boolean;
}

const THRESHOLD = 4;
const SCROLL_ZONE = 40;
const SCROLL_MAX = 18;

/** 指针是否还在列表容器里：容器外没有任何落点可言，不能拿最后算出的槽位凑一个。 */
function insideBox(el: HTMLElement, x: number, y: number): boolean {
  const r = el.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

/** 指针正下方真实命中的行：按行中线决定插到它前面还是后面。 */
function slotAtPoint(
  table: HTMLElement,
  rowIds: string[],
  x: number,
  y: number,
  fallbackRowHeight: number,
  fallbackHeadHeight: number,
): number {
  const hit = (document.elementFromPoint(x, y) as Element | null)?.closest<HTMLElement>('.trow');
  if (hit) {
    const index = rowIds.indexOf(hit.dataset.id ?? '');
    if (index >= 0) {
      const rect = hit.getBoundingClientRect();
      return y < rect.top + rect.height / 2 ? index : index + 1;
    }
  }
  // 指针落在行间空隙或列表上下沿时，用已渲染行的边界收口，避免又退回固定行高估算。
  const rendered = [...table.querySelectorAll<HTMLElement>('.tbody .trow')];
  if (rendered.length) {
    const firstIndex = rowIds.indexOf(rendered[0].dataset.id ?? '');
    const lastIndex = rowIds.indexOf(rendered[rendered.length - 1].dataset.id ?? '');
    if (firstIndex >= 0 && lastIndex >= 0) {
      const first = rendered[0].getBoundingClientRect();
      const last = rendered[rendered.length - 1].getBoundingClientRect();
      if (y < first.top) return firstIndex;
      if (y > last.bottom) return lastIndex + 1;
    }
  }
  const rect = table.getBoundingClientRect();
  const yInBody = y - rect.top + table.scrollTop - fallbackHeadHeight;
  return slotForPoint(rowIds.length, yInBody, fallbackRowHeight);
}

/** 槽位对应的实际 y：直接取目标行 offsetTop，兼容三套皮肤各自的真实行高和首行间距。 */
function slotTop(
  table: HTMLElement,
  rowIds: string[],
  slot: number,
  fallbackRowHeight: number,
): number {
  const rendered = [...table.querySelectorAll<HTMLElement>('.tbody .trow')];
  if (!rendered.length) return slot * fallbackRowHeight;
  const firstIndex = rowIds.indexOf(rendered[0].dataset.id ?? '');
  if (firstIndex < 0) return slot * fallbackRowHeight;
  const lastIndex = firstIndex + rendered.length - 1;
  const first = rendered[0];
  const last = rendered[rendered.length - 1];
  const rowHeight = first.offsetHeight || fallbackRowHeight;
  if (slot <= firstIndex) {
    return first.offsetTop - (firstIndex - slot) * rowHeight;
  }
  if (slot > lastIndex) {
    return last.offsetTop + last.offsetHeight + (slot - lastIndex - 1) * rowHeight;
  }
  return rendered[slot - firstIndex].offsetTop;
}

export function useRowDrag(options: Options) {
  const [drag, setDrag] = useState<RowDragState | null>(null);
  const optsRef = useRef(options);
  optsRef.current = options;
  const session = useRef<Session | null>(null);
  const raf = useRef(0);
  /** 上一次落下的时间戳：双击要忽略刚刚结束的拖拽 */
  const droppedAt = useRef(0);

  const compute = useCallback(() => {
    const s = session.current;
    const el = optsRef.current.containerRef.current;
    if (!s?.active || !el) return;
    // 拖到列表外（工具栏、右栏规则区、窗口边缘）：没有落点，插入线与拖影一起收掉，
    // 指针回到容器里再重新出现；否则会显示一个表格内的位置却在松手时改乱顺序。
    if (!insideBox(el, s.x, s.y)) {
      s.outside = true;
      setDrag(null);
      return;
    }
    s.outside = false;
    let slot = slotAtPoint(
      el,
      optsRef.current.rowIds,
      s.x,
      s.y,
      optsRef.current.rowHeight,
      optsRef.current.headHeight,
    );
    const range = blockRange(optsRef.current.rowIds, s.ids);
    if (range) slot = clampSlotOutsideBlock(slot, range.start, range.end);
    s.slot = slot;
    setDrag({
      ids: s.ids,
      slot,
      slotTop: slotTop(el, optsRef.current.rowIds, slot, optsRef.current.rowHeight),
      ghost: { x: s.x, y: s.y, count: s.ids.length },
    });
  }, []);

  const tick = useCallback(() => {
    const s = session.current;
    const el = optsRef.current.containerRef.current;
    if (!s?.active || !el) return;
    const rect = el.getBoundingClientRect();
    const fromTop = s.y - rect.top;
    const fromBottom = rect.bottom - s.y;
    let delta = 0;
    if (fromTop < SCROLL_ZONE) delta = -edgeScrollSpeed(fromTop, SCROLL_ZONE, SCROLL_MAX);
    else if (fromBottom < SCROLL_ZONE) delta = edgeScrollSpeed(fromBottom, SCROLL_ZONE, SCROLL_MAX);
    if (delta) {
      const before = el.scrollTop;
      el.scrollTop = before + delta;
      if (el.scrollTop !== before) compute();
    }
    raf.current = requestAnimationFrame(tick);
  }, [compute]);

  const cleanup = useCallback(() => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
    document.body.classList.remove('row-drag-active');
    session.current = null;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onMove = useCallback(
    (event: PointerEvent) => {
      const s = session.current;
      if (!s || event.pointerId !== s.pointerId) return;
      s.x = event.clientX;
      s.y = event.clientY;
      if (!s.active) {
        if (Math.hypot(s.x - s.startX, s.y - s.startY) < THRESHOLD) return;
        s.active = true;
        document.body.classList.add('row-drag-active');
        document.getSelection()?.removeAllRanges();
        raf.current = requestAnimationFrame(tick);
      }
      event.preventDefault();
      compute();
    },
    [compute, tick],
  );

  const onUp = useCallback(
    (event: PointerEvent) => {
      const s = session.current;
      if (!s || event.pointerId !== s.pointerId) return;
      const { ids, pressId, slot, active, outside } = s;
      cleanup();
      setDrag(null);
      if (active && !outside) {
        droppedAt.current = Date.now();
        optsRef.current.onDrop(ids, slot);
      } else if (!active) {
        optsRef.current.onPlainClick?.(pressId);
      }
    },
    [cleanup],
  );

  const onCancel = useCallback(() => {
    cleanup();
    setDrag(null);
  }, [cleanup]);

  const onKey = useCallback(
    (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !session.current) return;
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    },
    [onCancel],
  );

  const begin = useCallback(
    (event: React.PointerEvent, id: string, ids: string[]) => {
      if (event.button !== 0 || !ids.length) return;
      cleanup();
      session.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        ids,
        pressId: id,
        active: false,
        slot: optsRef.current.rowIds.findIndex((rowId) => rowId === id),
        outside: false,
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKey, true);
    },
    [cleanup, onMove, onUp, onCancel, onKey],
  );

  useEffect(() => cleanup, [cleanup]);

  return { drag, begin, droppedAt };
}
