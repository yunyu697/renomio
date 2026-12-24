import type { KeyboardEvent } from 'react';

/**
 * 分段单选组（seg-ctrl / palette-grid）的无障碍语义。
 *
 * 这些控件过去是一排 `<span onClick>`：选中态只写在 `.on` 这个类上，读屏读到的是
 * 三个没有角色的文本节点——听不出「这是三选一」，也不知道「当前选的是哪个」；
 * 键盘用户连 Tab 都进不来。两类缺陷都在本模块收口：
 *
 * 1. 语义：容器 `role="radiogroup"` + `aria-label`，子项 `role="radio"` + `aria-checked`；
 * 2. 键盘：组内穿梭 tabIndex（选中的那项 `0`、其余 `-1`，整组只占一个 Tab 位），
 *    方向键 / Home / End 移动并即时选中（WAI-ARIA radio group 惯例）。
 *
 * 子项必须带 `data-radio-key`：组内按键靠它按 DOM 顺序取值，别在组里塞非单选项。
 * 焦点环不用另写样式——`app.css` 的全局 `:where(... , [tabindex]):focus-visible` 已覆盖。
 */

const NAV_KEYS = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];

/** 组容器属性：给 `role="radiogroup"` 与组名，并把方向键分发给组内单选项。 */
export function radioGroup<T extends string>(label: string, onSelect: (key: T) => void) {
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!NAV_KEYS.includes(event.key)) return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
    if (items.length === 0) return;
    const current = items.findIndex((node) => node === document.activeElement);
    const from = current === -1 ? items.findIndex((node) => node.getAttribute('aria-checked') === 'true') : current;
    let next = from < 0 ? 0 : from;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (Math.max(from, 0) + 1) % items.length;
    else next = (Math.max(from, 0) - 1 + items.length) % items.length;
    const target = items[next];
    const key = target?.dataset.radioKey;
    if (!target || !key) return;
    event.preventDefault();
    target.focus();
    onSelect(key as T);
  };
  return { role: 'radiogroup' as const, 'aria-label': label, onKeyDown };
}

/** 单选项属性：角色、选中态、穿梭 tabIndex（选中的那项留在 Tab 序里）。 */
export function radioItem<T extends string>(key: T, checked: boolean, onSelect: (key: T) => void) {
  return {
    role: 'radio' as const,
    'aria-checked': checked,
    tabIndex: checked ? 0 : -1,
    'data-radio-key': key,
    onClick: () => onSelect(key),
  };
}
