import { Fragment, useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { useTranslation } from '../i18n';
import { baseName } from '../lib/format';
import {
  deletePlan, loadRecentItems, loadSavedPlans, normalizeParams, PARAM_SLOTS, planUserSlots,
  pushRecentDir, pushRecentPlan, removeRecentItem, savePlan, savePlanParams,
  type RecentItem, type SavedPlan,
} from '../lib/plans';
import { Icon } from './Icon';

/**
 * 方案库：命名保存多套规则链；最近 10 条（方案与目录）持久化在一份本地记录里。
 * 载入方案会替换当前规则链并立即触发预览；载入目录等价于重新添加该文件夹。
 * 方案可带 USER0–USER9 取值（参数），载入时一并写进设置——同一套规则换个项目名就能复用。
 */
export function PlansDialog() {
  const { t } = useTranslation();
  const open = useApp((s) => s.plansOpen);
  const rules = useApp((s) => s.rules);
  const settings = useApp((s) => s.settings);
  const close = useApp((s) => s.closePlans);
  const loadSavedPlan = useApp((s) => s.loadSavedPlan);
  const addPaths = useApp((s) => s.addPaths);
  const showToast = useApp((s) => s.showToast);
  const openPlanImport = useApp((s) => s.openPlanImport);
  const openPlanExport = useApp((s) => s.openPlanExport);
  const openPlanRun = useApp((s) => s.openPlanRun);

  const [plans, setPlans] = useState<SavedPlan[]>([]);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [name, setName] = useState('');
  const [paramEdit, setParamEdit] = useState<{ id: string; slots: number[]; values: string[] } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ kind: 'plan' | 'recent'; id: string; name: string } | null>(null);
  const [pendingLoad, setPendingLoad] = useState<{ name: string; rules: SavedPlan['rules']; params: string[] } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setPlans(loadSavedPlans());
    setRecent(loadRecentItems());
    setName('');
    setParamEdit(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  if (!open) return null;

  /** 把设置里当前的 USER0–USER9 取成方案参数（槽序与设置页一致）。 */
  const currentParams = () => {
    const list = Array.from({ length: PARAM_SLOTS }, () => '');
    list[0] = settings.userVar0 ?? '';
    const rest = settings.userVars ?? [];
    for (let slot = 1; slot < PARAM_SLOTS; slot += 1) list[slot] = rest[slot - 1] ?? '';
    return list;
  };

  const saveCurrent = () => {
    if (!rules.length) {
      showToast('info', t('plans.noRules'));
      return;
    }
    const trimmed = name.trim() || t('plan.defaultName');
    setPlans(savePlan(trimmed, rules, currentParams()));
    setRecent(pushRecentPlan(trimmed, rules, currentParams()));
    setName('');
    showToast('success', t('plans.saved', { name: trimmed, count: rules.length }));
  };

  const removePlan = (plan: SavedPlan) => {
    setPendingDelete({ kind: 'plan', id: plan.id, name: plan.name });
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === 'plan') setPlans(deletePlan(pendingDelete.id));
    else setRecent(removeRecentItem(pendingDelete.id));
    showToast('info', t('plans.deleted', { name: pendingDelete.name }));
    setPendingDelete(null);
  };

  const requestLoad = (planName: string, planRules: SavedPlan['rules'], params: string[]) => {
    if (rules.length > 0) {
      setPendingLoad({ name: planName, rules: planRules, params });
      return;
    }
    loadSavedPlan(planName, planRules, params);
  };

  const confirmLoad = () => {
    if (!pendingLoad) return;
    loadSavedPlan(pendingLoad.name, pendingLoad.rules, pendingLoad.params);
    setPendingLoad(null);
  };

  const openParams = (plan: SavedPlan) => {
    const slots = planUserSlots(plan.rules);
    if (!slots.length) {
      showToast('info', t('plans.paramsEmpty'));
      return;
    }
    setParamEdit({ id: plan.id, slots, values: normalizeParams(plan.params) });
  };

  const commitParams = () => {
    if (!paramEdit) return;
    const plan = plans.find((item) => item.id === paramEdit.id);
    setPlans(savePlanParams(paramEdit.id, paramEdit.values));
    setParamEdit(null);
    if (plan) showToast('success', t('plans.paramsSaved', { name: plan.name }));
  };

  const openRecent = (item: RecentItem) => {
    if (item.kind === 'plan') {
      requestLoad(item.name, item.rules, item.params);
      return;
    }
    setRecent(pushRecentDir(item.path));
    close();
    void addPaths([item.path]);
  };

  const removeRecent = (item: RecentItem) => {
    setPendingDelete({
      kind: 'recent',
      id: item.id,
      name: item.kind === 'plan' ? item.name : baseName(item.path),
    });
  };

  return (
    <div className="modal-mask" onClick={close}>
      <div className="dialog dialog-plan" role="dialog" aria-modal="true" aria-label={t('plans.title')} data-testid="plans-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <h4>
            <Icon name="save" size={16} style={{ color: 'var(--ds-color-accent)' }} />
            {t('plans.title')}
          </h4>
          <p>{t('plans.sub')}</p>
        </div>

        <div className="dialog-body">
          {pendingLoad && (
            <div className="inline-confirm" data-testid="plans-load-confirm" role="alertdialog" aria-modal="false" aria-label={t('plans.loadConfirm')}>
              <span>{t('plans.loadConfirm', { name: pendingLoad.name, count: rules.length })}</span>
              <button className="mini" type="button" data-testid="plans-load-cancel" onClick={() => setPendingLoad(null)}>
                {t('common.cancel')}
              </button>
              <button className="mini" type="button" data-testid="plans-load-apply" onClick={confirmLoad}>
                {t('plans.load')}
              </button>
            </div>
          )}
          {pendingDelete && (
            <div className="inline-confirm" data-testid="plans-delete-confirm" role="alertdialog" aria-modal="false" aria-label={t('plans.deleteConfirm')}>
              <span>{t('plans.deleteConfirm', { name: pendingDelete.name })}</span>
              <button className="mini" type="button" data-testid="plans-delete-cancel" onClick={() => setPendingDelete(null)}>
                {t('common.cancel')}
              </button>
              <button className="mini danger" type="button" data-testid="plans-delete-apply" onClick={confirmDelete}>
                {t('plans.delete')}
              </button>
            </div>
          )}
          <label className="field-label" htmlFor="plans-name">{t('plans.name')}</label>
          <div className="plans-save">
            <input
              id="plans-name"
              ref={inputRef}
              className="input"
              data-testid="plans-name"
              value={name}
              maxLength={60}
              placeholder={t('plans.namePlaceholder')}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveCurrent();
              }}
            />
            <button className="btn btn-primary" type="button" data-testid="plans-save" onClick={saveCurrent}>
              <Icon name="save" size={13} />{t('plans.save')}
            </button>
          </div>

          <div className="plans-section-title">{t('plans.savedList')}</div>
          <div className="plans-list" data-testid="plans-list">
            {plans.length === 0 && <div className="foot-note">{t('plans.emptySaved')}</div>}
            {plans.map((plan) => (
              <Fragment key={plan.id}>
                <div className="plans-item" data-testid="plans-item">
                  <span className="plans-item-name" title={plan.name}>{plan.name}</span>
                  <span className="plans-item-meta">{t('plans.ruleCount', { count: plan.rules.length })}</span>
                  {planUserSlots(plan.rules).length > 0 && (
                    <button
                      className={`mini${paramEdit?.id === plan.id ? ' on' : ''}`}
                      type="button"
                      data-testid="plans-params"
                      aria-expanded={paramEdit?.id === plan.id}
                      onClick={() => (paramEdit?.id === plan.id ? setParamEdit(null) : openParams(plan))}
                    >
                      {t('plans.params')}
                    </button>
                  )}
                  <button className="mini" type="button" data-testid="plans-load" onClick={() => requestLoad(plan.name, plan.rules, plan.params)}>
                    {t('plans.load')}
                  </button>
                  <button
                    className="mini"
                    type="button"
                    data-testid="plans-run-dirs"
                    onClick={() => openPlanRun({ name: plan.name, rules: plan.rules, params: plan.params })}
                  >
                    {t('plans.runDirs')}
                  </button>
                  <button className="mini" type="button" data-testid="plans-delete" onClick={() => removePlan(plan)}>
                    {t('plans.delete')}
                  </button>
                </div>
                {paramEdit?.id === plan.id && (
                  <div className="plans-params" data-testid="plans-params-editor">
                    <div className="plans-params-hint">{t('plans.paramsHint')}</div>
                    {paramEdit.slots.map((slot) => (
                      <label className="plans-params-row" key={slot}>
                        <span className="plans-params-label">{`USER${slot}`}</span>
                        <input
                          className="input"
                          data-testid={`plans-param-${slot}`}
                          value={paramEdit.values[slot] ?? ''}
                          maxLength={120}
                          placeholder={t('plans.paramEmpty')}
                          onChange={(e) => {
                            const next = [...paramEdit.values];
                            next[slot] = e.target.value;
                            setParamEdit({ ...paramEdit, values: next });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitParams();
                          }}
                        />
                      </label>
                    ))}
                    <div className="plans-params-foot">
                      <button className="mini" type="button" data-testid="plans-params-cancel" onClick={() => setParamEdit(null)}>
                        {t('common.cancel')}
                      </button>
                      <button className="mini" type="button" data-testid="plans-params-save" onClick={commitParams}>
                        {t('plans.paramsSave')}
                      </button>
                    </div>
                  </div>
                )}
              </Fragment>
            ))}
          </div>

          <div className="plans-section-title">{t('plans.recentList')}</div>
          <div className="plans-list" data-testid="recent-list">
            {recent.length === 0 && <div className="foot-note">{t('plans.emptyRecent')}</div>}
            {recent.map((item) => (
              <div className="plans-item" key={item.id} data-testid="recent-item" data-recent-kind={item.kind}>
                <Icon name={item.kind === 'plan' ? 'save' : 'folder'} size={12} />
                <span className="plans-item-name" title={item.kind === 'plan' ? item.name : item.path}>
                  {item.kind === 'plan' ? item.name : baseName(item.path)}
                </span>
                <span className="plans-item-meta">
                  {item.kind === 'plan'
                    ? t('plans.ruleCount', { count: item.rules.length })
                    : t('plans.recentDir')}
                </span>
                <button className="mini" type="button" data-testid="recent-load" onClick={() => openRecent(item)}>
                  {t('plans.load')}
                </button>
                <button className="mini" type="button" data-testid="recent-delete" onClick={() => removeRecent(item)}>
                  {t('plans.delete')}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="dialog-foot">
          <span className="foot-note">{t('plans.footer')}</span>
          <div className="right">
            {/* 方案文件的进出也归这里：先关方案库，再开各自的确认弹窗，避免两层模态叠在一起 */}
            <button
              className="btn btn-ghost"
              type="button"
              title={t('toolbar.planImportHint')}
              data-testid="plan-import"
              onClick={() => {
                close();
                void openPlanImport();
              }}
            >
              <Icon name="import" size={13} />{t('toolbar.planImport')}
            </button>
            <button
              className="btn btn-ghost"
              type="button"
              title={t('toolbar.planExportHint')}
              data-testid="plan-export"
              onClick={() => {
                close();
                openPlanExport();
              }}
            >
              <Icon name="save" size={13} />{t('toolbar.planExport')}
            </button>
            <button className="btn btn-ghost" type="button" onClick={close}>{t('common.close')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
