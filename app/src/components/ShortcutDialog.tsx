import { useEffect, useState } from 'react';
import { useTranslation } from '../i18n';
import {
  bindingFromEvent,
  displayBinding,
  SHORTCUT_IDS,
  SHORTCUT_PRESETS,
  shortcutOf,
  type ShortcutId,
} from '../lib/shortcuts';
import { useApp } from '../store';
import { Icon } from './Icon';

/**
 * 列表 / 规则卡上的上下文快捷键：固定不可改键，只在对应元素获得焦点时生效。
 * 1.7.2 起一并列出——此前功能存在但界面上查不到，等于只有写代码的人知道。
 */
const CONTEXT_KEYS: { id: string; keys: string; labelKey: string }[] = [
  { id: 'Space', keys: 'Space', labelKey: 'shortcuts.ctxSelect' },
  { id: 'F2', keys: 'F2', labelKey: 'shortcuts.ctxRename' },
  { id: 'Delete', keys: 'Delete', labelKey: 'shortcuts.ctxRemove' },
  { id: 'Alt+ArrowUp', keys: 'Alt+↑', labelKey: 'shortcuts.ctxMoveUp' },
  { id: 'Alt+ArrowDown', keys: 'Alt+↓', labelKey: 'shortcuts.ctxMoveDown' },
  { id: 'Enter', keys: 'Enter', labelKey: 'shortcuts.ctxOpen' },
];

/**
 * 快捷键页签：列出全部全局快捷键，点「更改」后按下新组合即可录制。
 * 1.4.8 起挂在信息抽屉里，不再单独弹窗；录制期间通过 store 告知全局键盘处理器让位。
 */
export function ShortcutsPane() {
  const { t } = useTranslation();
  const shortcuts = useApp((s) => s.settings.shortcuts);
  const setShortcut = useApp((s) => s.setShortcut);
  const resetShortcuts = useApp((s) => s.resetShortcuts);
  const showToast = useApp((s) => s.showToast);
  const setRecordingFlag = useApp((s) => s.setShortcutRecording);
  const [recording, setRecording] = useState<ShortcutId | null>(null);

  // 录制态同步给全局：录制时 Esc / 组合键全部归本页签，不能顺带关掉抽屉或触发命令
  useEffect(() => {
    setRecordingFlag(recording !== null);
    return () => setRecordingFlag(false);
  }, [recording, setRecordingFlag]);

  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecording(null);
        return;
      }
      const binding = bindingFromEvent(e);
      if (!binding) return;
      if (!binding.includes('+')) {
        showToast('warn', t('shortcuts.needModifier'));
        return;
      }
      // 冲突时不退出录制，便于直接重按
      if (setShortcut(recording, binding)) setRecording(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, setShortcut, showToast, t]);

  return (
    <>
      <div className="drawer-body" data-testid="shortcuts-pane">
        <div className="shortcut-list">
          {SHORTCUT_IDS.map((id) => {
            const value = shortcutOf(shortcuts, id);
            const presets = SHORTCUT_PRESETS[id];
            return (
              <div className="shortcut-row" key={id} data-testid={`shortcut-${id}`}>
                <span className="shortcut-name">{t(`shortcuts.${id}`)}</span>
                <kbd className={`kbd${recording === id ? ' recording' : ''}`} data-testid={`shortcut-value-${id}`}>
                  {recording === id
                    ? t('shortcuts.press')
                    : value ? displayBinding(value) : t('shortcuts.none')}
                </kbd>
                <button
                  className="btn btn-outline"
                  type="button"
                  data-testid={`shortcut-record-${id}`}
                  onClick={() => setRecording(recording === id ? null : id)}
                >
                  {recording === id ? t('shortcuts.cancel') : t('shortcuts.change')}
                </button>
                {presets && (
                  <div className="shortcut-presets" data-testid={`shortcut-presets-${id}`}>
                    <span className="presets-label">{t('shortcuts.presets')}</span>
                    {presets.map((preset) => (
                      <button
                        key={preset || 'none'}
                        className={`preset-chip${value === preset ? ' on' : ''}`}
                        type="button"
                        data-testid={`shortcut-preset-${id}-${preset || 'none'}`}
                        aria-pressed={value === preset}
                        onClick={() => {
                          setRecording(null);
                          setShortcut(id, preset);
                        }}
                      >
                        {preset ? displayBinding(preset) : t('shortcuts.none')}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="shortcut-context" data-testid="shortcut-context">
          <div className="ctx-title">{t('shortcuts.contextTitle')}</div>
          <div className="ctx-note">{t('shortcuts.contextNote')}</div>
          <div className="ctx-list">
            {CONTEXT_KEYS.map((item) => (
              <div className="ctx-row" key={item.id} data-testid={`ctx-key-${item.id}`}>
                <kbd className="kbd ctx-key">{item.keys}</kbd>
                <span className="ctx-desc">{t(item.labelKey)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="drawer-note">
          {recording ? t('shortcuts.pressEsc') : t('shortcuts.note')}
        </div>
      </div>

      <div className="drawer-foot">
        <span className="foot-note">{t('shortcuts.subtitle')}</span>
        <div className="right">
          <button className="btn btn-ghost" type="button" data-testid="shortcut-reset" onClick={resetShortcuts}>
            <Icon name="refresh" size={13} />{t('shortcuts.reset')}
          </button>
        </div>
      </div>
    </>
  );
}
