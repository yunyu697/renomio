import { useEffect, useState } from 'react';
import { useTranslation } from '../i18n';
import { useApp } from '../store';
import { Icon, type IconName } from './Icon';

const ICON: Record<string, IconName> = {
  info: 'info', success: 'check', warn: 'alert', error: 'ban',
};

/** 检查器是列表下方的底部抽屉：它展开时提示条要抬到它上面，不许压住抽屉右下角（§1.17） */
function useDockLift(active: boolean) {
  const [lift, setLift] = useState(0);
  useEffect(() => {
    if (!active) {
      setLift(0);
      return undefined;
    }
    const measure = () => {
      const dock = document.querySelector('[data-testid="inspector"]');
      if (!dock) {
        setLift(0);
        return;
      }
      const box = dock.getBoundingClientRect();
      // 检查器贴着窗口底部时，按「窗口高 − 检查器顶边 + 缝隙」抬升；收起成 36px 头部时自然落回原位
      setLift(Math.max(0, Math.round(window.innerHeight - box.top + 12)));
    };
    measure();
    const dock = document.querySelector('[data-testid="inspector"]');
    const ro = dock && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (dock) ro?.observe(dock);
    // 提示条存活期间检查器可能挂载 / 收起 / 切换分段，都重新量一次
    const mo = new MutationObserver(measure);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-collapsed', 'data-mode'] });
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [active]);
  return lift;
}

export function Toast() {
  const { t } = useTranslation();
  const toast = useApp((s) => s.toast);
  const dismissToast = useApp((s) => s.dismissToast);
  const drawer = useApp((s) => s.drawer);
  const lift = useDockLift(Boolean(toast));
  /**
   * 居中弹窗（预览、快照、历史…）打开时，右下角的提示条会正好压在弹窗内容上（设置里的「语言」、
   * 第 6 张配色卡都中过）。这里不再让提示条去抢位置，而是把「有居中弹窗」这件事报到
   * documentElement 上：提示条抬到窗口顶部一行，弹窗整体下移让出这一行，两者互不遮挡。
   * 右侧抽屉（.drawer-mask）本来就靠 data-drawer 往左让位，不走这条。
   *
   * 设置窗（`.settings-mask`）虽然也带 `drawer-mask` 类（那只是为历史 E2E 选择器兼容保留），
   * 但它是居中的固定尺寸窗、不是右侧抽屉，A-08 当年漏了它，提示条一直压在设置窗右下（A-19）。
   *
   * 设置窗不能跟着「弹窗下移」：它固定 980×600 居中，可用区上下本就有余量，顶栏提示条不会与它相交；
   * 下移只会破掉「整窗居中」，而把提示条放顶部又会压住标题栏拖动区（A-19 修正）。
   * 所以设置打开时提示条改走窗口底部居中的窄条——落在设置窗下沿之外，两者互不遮挡。
   */
  const [overModal, setOverModal] = useState(false);
  const [overSettings, setOverSettings] = useState(false);
  useEffect(() => {
    if (!toast) {
      setOverModal(false);
      setOverSettings(false);
      return undefined;
    }
    const sync = () => {
      setOverModal(
        Boolean(
          document.querySelector(
            '.modal-mask:not(.drawer-mask), .modal-mask[data-drawer="history"], .modal-mask.settings-mask',
          ),
        ),
      );
      setOverSettings(Boolean(document.querySelector('.modal-mask.settings-mask')));
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    return () => mo.disconnect();
  }, [toast]);
  useEffect(() => {
    if (overModal) document.documentElement.dataset.toastOverModal = '1';
    else delete document.documentElement.dataset.toastOverModal;
    return () => { delete document.documentElement.dataset.toastOverModal; };
  }, [overModal]);
  if (!toast) return null;
  return (
    <div
      className="toast-host"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-drawer={drawer === 'info' ? '1' : '0'}
      data-over-modal={overModal ? '1' : '0'}
      data-over-settings={overSettings ? '1' : '0'}
      style={lift && !overModal ? { bottom: `${lift}px` } : undefined}
    >
      <div className={`toast ${toast.kind}`} onClick={dismissToast} data-testid="toast">
        <Icon name={ICON[toast.kind] ?? 'info'} size={17} className="ic" />
        <div className="body" data-testid="toast-text">{toast.text}</div>
        <button className="toast-x" type="button" onClick={dismissToast} aria-label={t('common.close')}>
          <Icon name="x" size={12} />
        </button>
      </div>
    </div>
  );
}
