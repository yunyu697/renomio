import { useRef, useState } from 'react';
import { useApp } from '../store';
import { useTranslation } from '../i18n';
import {
  deleteCommand, loadCommands, saveCommand, touchCommand, type SavedCommand,
} from '../lib/commands';
import { Icon } from './Icon';

/**
 * 命令页签：把「规则链 + 冲突策略」存成一条批量作业。
 * 「套用」只载入规则链与策略；「运行」载入后直接进入预览确认，避免未经确认就动文件。
 *
 * 1.4.8 起不再是独立弹窗：内容挂进信息抽屉（页签由 Drawer 渲染），
 * 所以这里只出 body + foot，关闭交给抽屉头部。
 * 数据在挂载时读一次即可——页签按需渲染，切走再切回会重新挂载。
 */
export function CommandsPane() {
  const { t, locale } = useTranslation();
  const rules = useApp((s) => s.rules);
  const applyPolicy = useApp((s) => s.applyPolicy);
  const applyCommand = useApp((s) => s.applyCommand);
  const runCommand = useApp((s) => s.runCommand);
  const showToast = useApp((s) => s.showToast);

  const [commands, setCommands] = useState<SavedCommand[]>(() => loadCommands());
  const [name, setName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<SavedCommand | null>(null);
  const [pendingApply, setPendingApply] = useState<{ cmd: SavedCommand; run: boolean } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const stamp = (value: number) =>
    value > 0
      ? new Date(value).toLocaleString(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : t('commands.neverRun');

  const save = () => {
    if (!rules.length) {
      showToast('info', t('commands.noRules'));
      return;
    }
    const trimmed = name.trim() || t('plan.defaultName');
    setCommands(saveCommand(trimmed, rules, applyPolicy));
    setName('');
    showToast('success', t('commands.saved', { name: trimmed, count: rules.length }));
  };

  const run = (cmd: SavedCommand) => {
    if (rules.length > 0) {
      setPendingApply({ cmd, run: true });
      return;
    }
    runCommand(cmd.name, cmd.rules, cmd.policy);
    setCommands(touchCommand(cmd.id));
  };

  const requestApply = (cmd: SavedCommand) => {
    if (rules.length > 0) {
      setPendingApply({ cmd, run: false });
      return;
    }
    applyCommand(cmd.name, cmd.rules, cmd.policy);
  };

  const confirmApply = () => {
    if (!pendingApply) return;
    const { cmd, run: shouldRun } = pendingApply;
    if (shouldRun) {
      runCommand(cmd.name, cmd.rules, cmd.policy);
      setCommands(touchCommand(cmd.id));
    } else {
      applyCommand(cmd.name, cmd.rules, cmd.policy);
    }
    setPendingApply(null);
  };

  const remove = (cmd: SavedCommand) => {
    setPendingDelete(cmd);
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    setCommands(deleteCommand(pendingDelete.id));
    showToast('info', t('commands.deleted', { name: pendingDelete.name }));
    setPendingDelete(null);
  };

  return (
    <>
      <div className="drawer-body" data-testid="commands-pane">
        {pendingApply && (
          <div className="inline-confirm" data-testid="commands-apply-confirm" role="alertdialog" aria-modal="false" aria-label={t('commands.overwriteConfirm')}>
            <span>{t('commands.overwriteConfirm', { name: pendingApply.cmd.name, count: rules.length })}</span>
            <button className="mini" type="button" data-testid="commands-apply-cancel" onClick={() => setPendingApply(null)}>
              {t('common.cancel')}
            </button>
            <button className="mini" type="button" data-testid="commands-apply-apply" onClick={confirmApply}>
              {pendingApply.run ? t('commands.run') : t('commands.apply')}
            </button>
          </div>
        )}
        {pendingDelete && (
          <div className="inline-confirm" data-testid="commands-delete-confirm" role="alertdialog" aria-modal="false" aria-label={t('commands.deleteConfirm')}>
            <span>{t('commands.deleteConfirm', { name: pendingDelete.name })}</span>
            <button className="mini" type="button" data-testid="commands-delete-cancel" onClick={() => setPendingDelete(null)}>
              {t('common.cancel')}
            </button>
            <button className="mini danger" type="button" data-testid="commands-delete-apply" onClick={confirmDelete}>
              {t('commands.delete')}
            </button>
          </div>
        )}
        <label className="field-label" htmlFor="commands-name">{t('commands.name')}</label>
        <div className="plans-save">
          <input
            id="commands-name"
            ref={inputRef}
            className="input"
            data-testid="commands-name"
            value={name}
            maxLength={60}
            placeholder={t('commands.namePlaceholder')}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save();
            }}
          />
          <button className="btn btn-primary" type="button" data-testid="commands-save" onClick={save}>
            <Icon name="save" size={13} />{t('commands.save')}
          </button>
        </div>
        <div className="foot-note" data-testid="commands-policy-hint">
          {t('commands.saveHint', { policy: t(`policy.${applyPolicy}`), count: rules.length })}
        </div>

        <div className="plans-section-title">{t('commands.list')}</div>
        <div className="plans-list" data-testid="commands-list">
          {commands.length === 0 && (
            <div className="foot-note" data-testid="commands-empty">{t('commands.empty')}</div>
          )}
          {commands.map((cmd) => {
            /* 一条规则也要说「1 rule」，不能靠 {count} rules 硬拼（A-22，en-US 单复数） */
            const meta = t(cmd.rules.length === 1 ? 'commands.metaOne' : 'commands.meta', {
              count: cmd.rules.length,
              policy: t(`policy.${cmd.policy}`),
              runs: cmd.runs,
              at: stamp(cmd.lastRunAt),
            });
            return (
            <div className="plans-item" key={cmd.id} data-testid="commands-item" data-command-name={cmd.name}
              data-command-runs={cmd.runs} data-command-policy={cmd.policy}>
              {/* 名称与 meta 竖排占一栏：横排时两栏各 flex:1，长名被截成「我的批量重命名…」、meta 又被挤断行（A-22） */}
              <div className="plans-item-main">
                <span className="plans-item-name" title={cmd.name}>{cmd.name}</span>
                <span className="plans-item-meta" data-testid="commands-meta" title={meta}>
                  {meta}
                </span>
              </div>
              <button className="mini" type="button" data-testid="commands-apply" onClick={() => requestApply(cmd)}>
                {t('commands.apply')}
              </button>
              <button className="mini" type="button" data-testid="commands-run" onClick={() => run(cmd)}>
                {t('commands.run')}
              </button>
              <button className="mini" type="button" data-testid="commands-delete" onClick={() => remove(cmd)}>
                {t('commands.delete')}
              </button>
            </div>
            );
          })}
        </div>
      </div>

      <div className="drawer-foot">
        <span className="foot-note">{t('commands.footer')}</span>
      </div>
    </>
  );
}
