import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../i18n';
import type { LayoutView } from '../lib/types';
import { useApp } from '../store';
import { Icon } from './Icon';

export const VIEWS: LayoutView[] = ['files-left', 'rules-left', 'files-top', 'rules-top', 'compact'];

/** 视图 id 用连字符，i18n 键用 camelCase；两者不能直接拼接。 */
export const VIEW_LABEL: Record<LayoutView, string> = {
  'files-left': 'layout.filesLeft',
  'rules-left': 'layout.rulesLeft',
  'files-top': 'layout.filesTop',
  'rules-top': 'layout.rulesTop',
  compact: 'layout.compact',
};

/** 预设布局的缩略示意图（与菜单/设置面板共用）。 */
export function LayoutThumb({ view }: { view: LayoutView }) {
  return (
    <span className="layout-thumb" data-view={view} aria-hidden="true">
      <i /><i />
    </span>
  );
}

/**
 * 预设布局切换：文件在左 / 规则在左 / 上下两种 / 紧凑单列。
 * 这是布局的唯一入口（设置里不再重复放一份）；尺寸拖动是基本能力，不另设开关。
 */
export function LayoutSwitch() {
  const { t } = useTranslation();
  const layout = useApp((s) => s.settings.layout);
  const setLayout = useApp((s) => s.setLayout);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const close = () => setPos(null);

  const open = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.bottom + 6, left: Math.max(8, rect.left) });
  };

  /** 删除当前视图的自定义尺寸，回落到该视图的默认值。 */
  const resetCurrentSize = () => {
    const sizes = { ...(layout.sizes ?? {}) };
    delete sizes[layout.view];
    // 同时清掉旧版全局 side/stack=320，否则升级用户重置后仍回 320。
    setLayout({ sizes, side: 0, stack: 0 });
    close();
  };

  useLayoutEffect(() => {
    if (!pos) return;
    const el = menuRef.current;
    if (!el) return;
    const width = el.offsetWidth;
    const left = Math.max(8, Math.min(pos.left, window.innerWidth - width - 8));
    const below = window.innerHeight - pos.top - 8;
    const top = el.offsetHeight <= below ? pos.top : Math.max(8, pos.top - el.offsetHeight - 44);
    if (top !== pos.top || left !== pos.left) setPos({ top, left });
  }, [pos]);

  useEffect(() => {
    if (!pos) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const onResize = () => close();
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
    };
  }, [pos]);

  return (
    <div className="layout-switch">
      <button
        ref={triggerRef}
        type="button"
        className="mini layout-trigger"
        data-testid="layout-switch"
        aria-haspopup="menu"
        aria-expanded={!!pos}
        aria-label={`${t('layout.title')} · ${t(VIEW_LABEL[layout.view])}`}
        title={`${t('layout.title')} · ${t(VIEW_LABEL[layout.view])}`}
        onClick={() => (pos ? close() : open())}
      >
        <Icon name="grid" size={12} />
        <span>{t('layout.title')}</span>
        <Icon name="chevron-down" size={10} />
      </button>
      {pos && createPortal(
        <div
          ref={menuRef}
          className="layout-pop"
          role="menu"
          aria-label={t('layout.title')}
          data-testid="layout-menu"
          style={{ top: pos.top, left: pos.left }}
        >
          {VIEWS.map((view) => (
            <button
              key={view}
              type="button"
              role="menuitemradio"
              aria-checked={layout.view === view}
              className={`layout-item ${layout.view === view ? 'active' : ''}`}
              data-testid={`layout-option-${view}`}
              onClick={() => { setLayout({ view }); close(); }}
            >
              <LayoutThumb view={view} />
              <span>{t(VIEW_LABEL[view])}</span>
              {layout.view === view && <Icon name="check" size={12} />}
            </button>
          ))}
          <div className="layout-sep" />
          <button
            type="button"
            role="menuitem"
            className="layout-item"
            data-testid="layout-reset-size"
            onClick={resetCurrentSize}
          >
            <Icon name="refresh" size={12} />
            <span>{t('layout.resetSize')}</span>
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}
