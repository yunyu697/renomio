import { useTranslation } from '../i18n';
import { useApp } from '../store';
import { Icon } from './Icon';

/**
 * 工具栏末尾的信息按钮（1.4.8 起取代「更多」下拉菜单）。
 *
 * 为什么不再用菜单：命令列表、键盘快捷键、关于这三件事都是低频，但菜单一次只露一条标题，
 * 用户还得先猜「更多」里有什么。改成一个 ☐i 按钮直接开右侧信息抽屉，三件事以页签并列摆出来，
 * 点一下就换页，少一层展开也少一次误点空白关闭。
 */
export function ToolbarInfo() {
  const { t } = useTranslation();
  const openDrawer = useApp((s) => s.openDrawer);
  return (
    <button
      type="button"
      className="btn btn-icon tb-info"
      data-testid="toolbar-info"
      aria-haspopup="dialog"
      title={t('toolbar.info')}
      aria-label={t('toolbar.info')}
      onClick={() => openDrawer('info')}
    >
      <Icon name="info" />
    </button>
  );
}
