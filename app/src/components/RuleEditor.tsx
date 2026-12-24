import { Children, cloneElement, createContext, isValidElement, useContext, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from '../i18n';
import { useApp } from '../store';
import type {
  AddRule, CaseRule, CodepageRule, DeleteRule, EncodingRule, EncryptRule, ExtRule, MapRule, MetaRule, MoveRule,
  NumberRule, ReplaceRule, Rule, ScriptRule,
} from '../lib/types';
import { ruleError } from '../lib/rules';
import { edgeSpace } from '../lib/preview';
import { applyCodepage, CODEPAGE_MODES, isCodepageMode, type CodepageMode } from '../lib/codepage';
import { applyFilenameEncrypt, isEncryptMode } from '../lib/encrypt';
import { applyEncoding, ENCODING_MODES } from '../lib/encoding';
import { mapErrorKey, parseMapTable } from '../lib/mapTable';
import { csvMappingToTable, type CsvMapResult } from '../lib/csvMap';
import { META_FIELD_GROUPS, metaFieldLabelKey } from '../lib/metaFields';
import { runScript } from '../lib/script';
import { SAMPLE_VARS, expandTemplate } from '../lib/vars';
import { radioGroup, radioItem } from './RadioGroup';

type Patch = (patch: Record<string, unknown>) => void;

/**
 * 当前规则卡里那段错误文案的 id；规则合法时为 null。
 * 输入控件据此自报「这格有问题」，并把原因挂到 aria-describedby 上。
 */
const RuleErrorContext = createContext<string | null>(null);

/**
 * 规则编辑区里所有输入控件共用：非法时标 aria-invalid 并连到错误文案，
 * 合法时一个属性都不留（错误消失后不能残留 invalid，否则读屏一直报这格有问题）。
 */
function useRuleErrorAria() {
  const describedBy = useContext(RuleErrorContext);
  return describedBy
    ? ({ 'aria-invalid': true, 'aria-describedby': describedBy } as const)
    : {};
}

/**
 * 当前字段的标签文字。分段单选组（`Seg`）靠它给自己起名——
 * 一个「三选一」如果只有三个词、没有组名，读屏念出来就是三句孤立的话。
 */
const FieldLabelContext = createContext('');

/**
 * 当前字段标签的 id。1.8.3：`Field` 过去渲染的是裸 `<label>`，和控件没有任何关联——
 * 下拉框没有任何兜底（没有 placeholder、也不像输入框能靠示例值凑合），读屏只念「组合框，NFC」，
 * 用户无从知道这是「分组依据」还是「写回变量」。这里把标签 id 交给控件，念名字时一并带出。
 */
const FieldIdContext = createContext('');

/** 原生控件直接补 aria-labelledby；自绘控件（TextInput / NumberInput）走 context 认领。 */
function injectFieldIds(node: ReactNode, labelId: string): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement(child)) return child;
    const type = typeof child.type === 'string' ? child.type : '';
    let next: ReactElement<Record<string, unknown>> = child as ReactElement<Record<string, unknown>>;
    const props = next.props;
    if ((type === 'select' || type === 'input' || type === 'textarea')
      && !props['aria-labelledby'] && !props['aria-label']) {
      next = cloneElement(next, { 'aria-labelledby': labelId });
    }
    const kids = (next.props as { children?: ReactNode }).children;
    if (kids !== undefined && kids !== null && kids !== false) {
      next = cloneElement(next, {}, injectFieldIds(kids, labelId));
    }
    return next;
  });
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const raw = useId();
  const labelId = `field-${raw.replace(/[^a-zA-Z0-9-]/g, '')}`;
  return (
    <div className="field">
      <label id={labelId}>{label}</label>
      <FieldLabelContext.Provider value={label}>
        <FieldIdContext.Provider value={labelId}>
          {injectFieldIds(children, labelId)}
        </FieldIdContext.Provider>
      </FieldLabelContext.Provider>
    </div>
  );
}

function Toggle({ on, label, onChange, testId }: { on: boolean; label: string; onChange: (v: boolean) => void; testId?: string }) {
  return (
    <span className="switch-row" data-testid={testId} style={{ cursor: 'pointer' }} onClick={() => onChange(!on)}>
      <span className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} />
      <span className="lbl">{label}</span>
    </span>
  );
}

function Seg<T extends string>({
  value, options, onChange, testId, label,
}: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; testId?: string; label?: string }) {
  const fieldLabel = useContext(FieldLabelContext);
  const name = label ?? fieldLabel;
  return (
    <span className="seg-ctrl" data-testid={testId} {...(name ? radioGroup<T>(name, onChange) : {})}>
      {options.map(([key, optionLabel]) => (
        <span
          key={key}
          className={value === key ? 'on' : ''}
          data-mode={key}
          {...(name ? radioItem(key, value === key, onChange) : { onClick: () => onChange(key) })}
        >
          {optionLabel}
        </span>
      ))}
    </span>
  );
}

const EMPTY_HISTORY: string[] = [];

const VAR_TOKENS = ['<FILENAME>', '<NAME>', '<EXT>', '<DOTEXT>', '<SUBSTR>', '<DIFNSUBSTR>', '<DIR>', '<DATE>', '<TIME>', '<SIZE>', '<CRC32>', '<MD5>', '<SHA1>', '<USER0>', '<USER1>'];

/**
 * 规则链输入框：historyKey 不为空时，失焦后把填过的内容按字段记入历史，
 * 并在输入框下方提供历史列表（方向键/回车可选、单条删除、清空二次确认）。
 */
function TextInput({
  value, onChange, mono, placeholder, small, historyKey, testId, vars, counterVar,
}: {
  value: string;
  onChange: (v: string) => void;
  mono?: boolean;
  placeholder?: string;
  small?: boolean;
  historyKey?: string;
  testId?: string;
  /** 是否显示元变量插入面板 */
  vars?: boolean;
  /** 面板里是否提供 <#>（仅编号规则表达式） */
  counterVar?: boolean;
}) {
  const { t } = useTranslation();
  const ruleAria = useRuleErrorAria();
  const fieldLabelId = useContext(FieldIdContext);
  const history = useApp((s) => (historyKey ? s.ruleHistory.fields[historyKey] ?? EMPTY_HISTORY : EMPTY_HISTORY));
  const remember = useApp((s) => s.rememberRuleInput);
  const removeEntry = useApp((s) => s.deleteRuleHistoryEntry);
  const clearField = useApp((s) => s.clearRuleHistory);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [confirming, setConfirming] = useState(false);
  const [varsOpen, setVarsOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dirty = useRef(false);

  /**
   * 历史/变量面板打开时，任何“面板外”的按下都立即收起；窗口失焦也收起。
   * 只靠输入框 onBlur 不够：点击非聚焦区域、切到别的窗口，WebView 不一定触发 blur。
   */
  useEffect(() => {
    if (!open && !varsOpen) return;
    const close = () => {
      setOpen(false);
      setActive(-1);
      setConfirming(false);
      setVarsOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || wrapRef.current?.contains(target)) return;
      close();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', close);
    };
  }, [open, varsOpen]);

  const rememberCurrent = () => {
    if (!historyKey || !dirty.current) return;
    dirty.current = false;
    remember(historyKey, value);
  };

  const pick = (item: string) => {
    onChange(item);
    if (historyKey) remember(historyKey, item);
    dirty.current = false;
    setOpen(false);
    setActive(-1);
    inputRef.current?.focus();
  };

  /** 在光标处插入变量占位符，并把光标移到插入内容之后 */
  const insertVar = (token: string) => {
    const input = inputRef.current;
    const start = input?.selectionStart ?? value.length;
    const end = input?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + token + value.slice(end);
    dirty.current = true;
    onChange(next);
    setVarsOpen(false);
    requestAnimationFrame(() => {
      input?.focus();
      const at = start + token.length;
      input?.setSelectionRange(at, at);
    });
  };

  const ws = edgeSpace(value);
  const wsText = [
    ws.lead > 0 ? t('ws.leadOnly', { n: ws.lead }) : '',
    ws.trail > 0 ? t('ws.trailOnly', { n: ws.trail }) : '',
  ].filter(Boolean).join(' · ');

  return (
    <>
    <div className="input-hist" ref={wrapRef}>
      <input
        ref={inputRef}
        aria-labelledby={fieldLabelId || undefined}
        {...ruleAria}
        data-testid={testId}
        className={`input ${mono ? 'mono' : ''} ${small ? 'small' : ''} ${vars ? 'has-vars' : ''}`}
        value={value}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        onChange={(e) => {
          dirty.current = true;
          onChange(e.target.value);
        }}
        onBlur={(e) => {
          rememberCurrent();
          const next = e.relatedTarget as Node | null;
          if (!wrapRef.current?.contains(next)) {
            setOpen(false);
            setActive(-1);
            setConfirming(false);
          }
        }}
        onKeyDown={(e) => {
          if (!historyKey) return;
          if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
            setActive(-1);
            setConfirming(false);
            return;
          }
          if (e.key === 'ArrowDown' && history.length > 0) {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(history.length - 1, i + 1));
            return;
          }
          if (e.key === 'ArrowUp' && history.length > 0) {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.max(0, i - 1));
            return;
          }
          if (e.key === 'Enter' && open && active >= 0 && history[active]) {
            e.preventDefault();
            pick(history[active]);
          }
        }}
      />
      {vars && (
        <button
          type="button"
          className={`hist-toggle var-toggle ${historyKey ? 'with-hist' : ''}`}
          data-testid="var-toggle"
          title={t('vars.open')}
          aria-label={t('vars.open')}
          aria-expanded={varsOpen}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setVarsOpen((o) => !o)}
        >
          {'<>'}
        </button>
      )}
      {vars && varsOpen && (
        <div className="hist-panel var-panel" data-testid="var-panel">
          <div className="hist-head">
            <span>{t('vars.title')}</span>
            <span className="var-hint">{t('vars.hint')}</span>
          </div>
          <div className="var-grid">
            {[...VAR_TOKENS, ...(counterVar ? ['<#>'] : [])].map((token) => (
              <button
                key={token}
                type="button"
                className="var-chip"
                data-testid={`var-${token.slice(1, -1)}`}
                title={t(`vars.desc.${token === '<#>' ? 'counter' : token.slice(1, -1).toLowerCase()}`)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertVar(token)}
              >
                {token}
              </button>
            ))}
          </div>
          <div className="var-example">
            <span>{t('vars.example')}</span>
            <code>{expandTemplate(value || '<NAME>_<#><DOTEXT>', {
              ...SAMPLE_VARS,
              dirName: t('vars.sampleDir'),
              users: [t('vars.sampleUser'), ...SAMPLE_VARS.users.slice(1)],
              user0: t('vars.sampleUser0'),
              counter: '1',
              counterRaw: 1,
            })}</code>
          </div>
        </div>
      )}
      {historyKey && history.length > 0 && (
        <button
          type="button"
          className="hist-toggle"
          data-testid="hist-toggle"
          title={t('hist.open')}
          aria-label={t('hist.open')}
          aria-expanded={open}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setOpen((o) => !o);
            setActive(-1);
            setConfirming(false);
          }}
        >
          ▾
        </button>
      )}
      {open && historyKey && (
        <div className="hist-panel" role="listbox" data-testid="hist-panel" aria-label={t('hist.title')}>
          <div className="hist-head">
            <span>{t('hist.title')} · {history.length}</span>
            {confirming ? (
              <span className="hist-confirm">
                <button
                  type="button"
                  data-testid="hist-clear-confirm"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (historyKey) clearField(historyKey);
                    setConfirming(false);
                    setOpen(false);
                  }}
                >
                  {t('hist.confirmClear')}
                </button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setConfirming(false)}>
                  {t('hist.cancel')}
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="hist-clear"
                data-testid="hist-clear"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setConfirming(true)}
              >
                {t('hist.clear')}
              </button>
            )}
          </div>
          {history.map((item, index) => (
            <div
              key={item}
              role="option"
              aria-selected={index === active}
              className={`hist-item ${index === active ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(item)}
            >
              <span className="hist-value" title={item}>{item}</span>
              <button
                type="button"
                className="hist-del"
                title={t('hist.remove')}
                aria-label={t('hist.remove')}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (historyKey) removeEntry(historyKey, item);
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
    {wsText && (
      <div className="ws-hint" data-testid={testId ? `${testId}-ws` : undefined} title={t('ws.mark')}>
        <span className="ws-swatch" aria-hidden="true">{' '}</span>
        <span>{wsText}</span>
      </div>
    )}
    </>
  );
}

function NumberInput({
  value, onChange, min = 0, max = 255, testId,
}: { value: number; onChange: (v: number) => void; min?: number; max?: number; testId?: string }) {
  const ruleAria = useRuleErrorAria();
  const fieldLabelId = useContext(FieldIdContext);
  return (
    <input
      aria-labelledby={fieldLabelId || undefined}
      {...ruleAria}
      className="input mono small"
      type="number"
      data-testid={testId}
      value={Number.isFinite(value) ? value : 0}
      min={min}
      max={max}
      onChange={(e) => {
        const next = Number(e.target.value);
        onChange(Number.isFinite(next) ? next : 0);
      }}
    />
  );
}

export function RuleEditor({ rule, patch }: { rule: Rule; patch: Patch }) {
  const error = ruleError(rule);
  // React 的 useId 带「:」，当 querySelector 的目标会踩转义，去掉只留字母数字
  const errorDescId = `rule-error-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;

  return (
    <RuleErrorContext.Provider value={error ? errorDescId : null}>
      <div className="rule-body">
        {rule.type === 'add' && <AddEditor rule={rule} patch={patch} />}
        {rule.type === 'replace' && <ReplaceEditor rule={rule} patch={patch} />}
        {rule.type === 'delete' && <DeleteEditor rule={rule} patch={patch} />}
        {rule.type === 'number' && <NumberEditor rule={rule} patch={patch} />}
        {rule.type === 'move' && <MoveEditor rule={rule} patch={patch} />}
        {rule.type === 'case' && <CaseEditor rule={rule} patch={patch} />}
        {rule.type === 'ext' && <ExtEditor rule={rule} patch={patch} />}
        {rule.type === 'meta' && <MetaEditor rule={rule} patch={patch} />}
        {rule.type === 'map' && <MapEditor rule={rule} patch={patch} />}
        {rule.type === 'encoding' && <EncodingEditor rule={rule} patch={patch} />}
        {rule.type === 'script' && <ScriptEditor rule={rule} patch={patch} />}
        {rule.type === 'codepage' && <CodepageEditor rule={rule} patch={patch} />}
        {rule.type === 'encrypt' && <EncryptEditor rule={rule} patch={patch} />}
        {error && (
          <div className="rule-error" id={errorDescId} role="alert">
            {error}
          </div>
        )}
      </div>
    </RuleErrorContext.Provider>
  );
}

function AddEditor({ rule, patch }: { rule: AddRule; patch: Patch }) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t('f.mode')}>
        <Seg
          value={rule.mode}
          options={[['direct', t('o.direct')], ['pad', t('o.pad')]]}
          onChange={(mode) => patch({ mode })}
        />
      </Field>
      {rule.mode === 'direct' ? (
        <>
          <Field label={t('f.insertText')}>
            <TextInput value={rule.text} mono onChange={(text) => patch({ text })} placeholder={t('ph.insert')} historyKey="add.text" vars />
          </Field>
          <Field label={t('f.position')}>
            <div className="field-row">
              <Seg
                value={rule.anchor}
                options={[['start', t('o.start')], ['end', t('o.end')], ['at', t('o.at')]]}
                onChange={(anchor) => patch({ anchor })}
              />
            </div>
          </Field>
          {rule.anchor === 'at' && (
            <div className="field-row">
              <Field label={t('f.charIndex')}>
                <NumberInput value={rule.position} min={1} onChange={(position) => patch({ position })} />
              </Field>
              <div style={{ paddingTop: 16 }}>
                <Toggle on={rule.fromEnd} label={t('f.fromEnd')} onChange={(fromEnd) => patch({ fromEnd })} />
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="field-row">
          <Field label={t('f.padTo')}>
            <NumberInput value={rule.padTo} min={1} onChange={(padTo) => patch({ padTo })} />
          </Field>
          <Field label={t('f.padChar')}>
            <TextInput value={rule.padChar} mono small onChange={(padChar) => patch({ padChar: padChar.slice(0, 1) })} />
          </Field>
        </div>
      )}
    </>
  );
}

function ReplaceEditor({ rule, patch }: { rule: ReplaceRule; patch: Patch }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="field-row">
        <Field label={t('f.find')}>
          <TextInput value={rule.find} mono onChange={(find) => patch({ find })} placeholder={t('ph.find')} historyKey="replace.find" testId="replace-find" />
        </Field>
        <Field label={t('f.replaceWith')}>
          <TextInput value={rule.replace} mono onChange={(replace) => patch({ replace })} placeholder={t('ph.replace')} historyKey="replace.replace" testId="replace-with" vars />
        </Field>
      </div>
      <div className="field-row stack-field" style={{ justifyContent: 'space-between' }}>
        <Toggle on={rule.caseSensitive} label={t('f.caseSensitive')} onChange={(caseSensitive) => patch({ caseSensitive })} />
        <Toggle on={rule.regex} label={t('f.regex')} onChange={(regex) => patch({ regex })} />
      </div>
      {rule.regex && (
        <div className="hint-line stack-field" data-testid="replace-ref-hint">
          {t('ruleHint.backslashRefs')}
        </div>
      )}
      {!rule.regex && rule.find !== rule.find.trim() && (
        <div className="hint-line stack-field" data-testid="replace-space-hint">
          {t('ruleHint.findEdgeSpace')}
        </div>
      )}
      <Field label={t('f.replaceScope')}>
        <div className="field-row">
          <Seg
            testId="replace-scope"
            value={rule.nth === 0 ? 'all' : 'nth'}
            options={[['all', t('f.all')], ['nth', t('f.onlyNth')]]}
            onChange={(mode) => patch({ nth: mode === 'all' ? 0 : 1 })}
          />
          {rule.nth > 0 && (
            <NumberInput testId="replace-nth" value={rule.nth} min={1} onChange={(nth) => patch({ nth })} />
          )}
        </div>
      </Field>
    </>
  );
}

function DeleteEditor({ rule, patch }: { rule: DeleteRule; patch: Patch }) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t('f.mode')}>
        {/* 5 个方式在 306–320px 侧栏放不下一行，按语义分两行：
            上行「位置类」（按位置、首尾之间），下行「内容类」（字符串、字符集、修剪首尾）。 */}
        <div className="seg-stack" data-testid="delete-mode">
          <Seg
            testId="delete-mode-pos"
            label={t('f.modePos')}
            value={rule.mode}
            options={[['range', t('o.range')], ['between', t('o.between')]]}
            onChange={(mode) => patch({ mode })}
          />
          <Seg
            testId="delete-mode-content"
            label={t('f.modeContent')}
            value={rule.mode}
            options={[['text', t('o.text')], ['charset', t('o.charset')], ['trim', t('o.trim')]]}
            onChange={(mode) => patch({ mode })}
          />
        </div>
      </Field>
      {rule.mode === 'range' && (
        <div className="field-row">
          <Field label={t('f.startPos')}>
            <NumberInput testId="delete-from" value={rule.from} min={1} onChange={(from) => patch({ from })} />
          </Field>
          <Field label={t('f.deleteCount')}>
            <NumberInput testId="delete-count" value={rule.count} min={1} onChange={(count) => patch({ count })} />
          </Field>
          <div style={{ paddingTop: 16 }}>
            <Toggle testId="delete-from-end" on={rule.fromEnd} label={t('f.fromEnd')} onChange={(fromEnd) => patch({ fromEnd })} />
          </div>
        </div>
      )}
      {rule.mode === 'range' && rule.fromEnd && (
        <div className="hint-line" data-testid="delete-from-end-hint">{t('f.fromEndHint')}</div>
      )}
      {rule.mode === 'between' && (
        <>
          <div className="field-row">
            <Field label={t('f.startMarker')}>
              <TextInput testId="delete-left" value={rule.left} mono onChange={(left) => patch({ left })} placeholder={t('ph.left')} historyKey="delete.left" />
            </Field>
            <Field label={t('f.endMarker')}>
              <TextInput testId="delete-right" value={rule.right} mono onChange={(right) => patch({ right })} placeholder={t('ph.right')} historyKey="delete.right" />
            </Field>
          </div>
          <div className="field-row">
            <Toggle testId="delete-include-left" on={rule.includeLeft} label={t('f.includeStart')} onChange={(includeLeft) => patch({ includeLeft })} />
            <Toggle testId="delete-include-right" on={rule.includeRight} label={t('f.includeEnd')} onChange={(includeRight) => patch({ includeRight })} />
          </div>
        </>
      )}
      {rule.mode === 'text' && (
        <>
          <Field label={t('f.deleteText')}>
            <TextInput
              testId="delete-text"
              value={rule.text ?? ''}
              mono
              onChange={(text) => patch({ text })}
              placeholder={t('ph.deleteText')}
              historyKey="delete.text"
            />
          </Field>
          <div className="hint-line" data-testid="delete-text-hint">{t('f.deleteTextHint')}</div>
          <Toggle
            testId="delete-text-case"
            on={rule.caseSensitive ?? false}
            label={t('f.caseSensitive')}
            onChange={(caseSensitive) => patch({ caseSensitive })}
          />
        </>
      )}
      {rule.mode === 'charset' && (
        <>
          <Field label={t('f.charset')}>
            <TextInput testId="delete-chars" value={rule.chars} mono onChange={(chars) => patch({ chars })} placeholder={t('ph.charset')} historyKey="delete.chars" />
          </Field>
          <Toggle testId="delete-keep" on={rule.keep} label={t('f.keepOnly')} onChange={(keep) => patch({ keep })} />
        </>
      )}
      {rule.mode === 'trim' && (
        <>
          <Field label={t('f.trimChars')}>
            <TextInput
              testId="delete-trim-chars"
              value={rule.trimChars ?? ''}
              mono
              onChange={(trimChars) => patch({ trimChars })}
              placeholder={t('ph.trimChars')}
              historyKey="delete.trimChars"
            />
          </Field>
          <div className="hint-line" data-testid="delete-trim-hint">{t('f.trimHint')}</div>
        </>
      )}
    </>
  );
}

function NumberEditor({ rule, patch }: { rule: NumberRule; patch: Patch }) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t('f.numberExpr')}>
        <TextInput value={rule.expression} mono onChange={(expression) => patch({ expression })} placeholder={t('ph.number')} historyKey="number.expression" testId="number-expression" vars counterVar />
      </Field>
      <div className="field-row stack-field">
        <Field label={t('f.start')}>
          <NumberInput value={rule.start} min={0} max={999999} testId="number-start" onChange={(start) => patch({ start })} />
        </Field>
        <Field label={t('f.step')}>
          <NumberInput value={rule.step} min={1} max={999} onChange={(step) => patch({ step })} />
        </Field>
        <Field label={t('f.digits')}>
          <NumberInput value={rule.digits} min={1} max={12} onChange={(digits) => patch({ digits })} />
        </Field>
        <Field label={t('f.padChar')}>
          <TextInput value={rule.padChar} mono small onChange={(padChar) => patch({ padChar: padChar.slice(0, 1) })} />
        </Field>
      </div>
      <div className="field-row stack-field">
        <Field label={t('f.groupBy')}>
          <select
            className="input"
            data-testid="number-group"
            value={rule.groupBy}
            onChange={(e) => patch({ groupBy: e.target.value })}
          >
            <option value="none">{t('f.groupByNone')}</option>
            <option value="parent">{t('f.groupByParent')}</option>
            {META_FIELD_GROUPS.map((group) => (
              <optgroup key={group.titleKey} label={t(group.titleKey)}>
                {group.fields.map((field) => (
                  <option key={field} value={`field:${field}`}>
                    {t('f.groupByFieldOption', { label: t(metaFieldLabelKey(field)) })}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label={t('f.writeVar')}>
          <select
            className="input"
            data-testid="number-write-var"
            value={rule.writeVar}
            onChange={(e) => patch({ writeVar: e.target.value })}
          >
            <option value="">{t('f.writeVarNone')}</option>
            {Array.from({ length: 10 }, (_, i) => `USER${i}`).map((name) => (
              <option key={name} value={name}>{`<${name}>`}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={t('f.exclude')}>
        <TextInput
          value={rule.exclude}
          mono
          onChange={(exclude) => patch({ exclude })}
          placeholder={t('ph.exclude')}
          historyKey="number.exclude"
          testId="number-exclude"
        />
      </Field>
      <div className="hint-line">{t('f.excludeHint')}</div>
      <div className="field-row">
        <Toggle on={rule.byPath} label={t('f.byPath')} onChange={(byPath) => patch({ byPath })} />
        <Toggle on={rule.onlyChecked} label={t('f.onlyChecked')} onChange={(onlyChecked) => patch({ onlyChecked })} />
      </div>
    </>
  );
}

function MoveEditor({ rule, patch }: { rule: MoveRule; patch: Patch }) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t('f.moveBy')}>
        <Seg
          value={rule.by ?? 'index'}
          options={[['index', t('o.byIndex')], ['markers', t('o.byMarkers')]]}
          onChange={(by) => patch({ by })}
          testId="move-by"
        />
      </Field>
      {(rule.by ?? 'index') === 'index' ? (
        <div className="field-row stack-field">
          <Field label={t('f.moveFrom')}>
            <NumberInput value={rule.from} min={1} onChange={(from) => patch({ from })} testId="move-from" />
          </Field>
          <Field label={t('f.moveCount')}>
            <NumberInput value={rule.count} min={1} onChange={(count) => patch({ count })} testId="move-count" />
          </Field>
          <div style={{ paddingTop: 16 }}>
            <Toggle on={rule.fromEnd} label={t('f.fromEnd')} onChange={(fromEnd) => patch({ fromEnd })} />
          </div>
        </div>
      ) : (
        <>
          <div className="field-row">
            <Field label={t('f.startMarker')}>
              <TextInput value={rule.left} mono onChange={(left) => patch({ left })} placeholder={t('ph.left')} historyKey="move.left" testId="move-left" />
            </Field>
            <Field label={t('f.endMarker')}>
              <TextInput value={rule.right} mono onChange={(right) => patch({ right })} placeholder={t('ph.right')} historyKey="move.right" testId="move-right" />
            </Field>
          </div>
          <div className="field-row stack-field">
            <Toggle on={rule.includeLeft} label={t('f.includeStart')} onChange={(includeLeft) => patch({ includeLeft })} />
            <Toggle on={rule.includeRight} label={t('f.includeEnd')} onChange={(includeRight) => patch({ includeRight })} />
          </div>
        </>
      )}
      <div className="field-row">
        <Field label={t('f.moveTo')}>
          <NumberInput value={rule.to} min={1} onChange={(to) => patch({ to })} testId="move-to" />
        </Field>
        <div style={{ paddingTop: 16 }}>
          <Toggle on={rule.toEnd} label={t('f.fromEnd')} onChange={(toEnd) => patch({ toEnd })} />
        </div>
        <Field label={t('f.moveInsert')}>
          <Seg
            value={rule.insert ?? 'before'}
            options={[['before', t('o.insertBefore')], ['after', t('o.insertAfter')]]}
            onChange={(insert) => patch({ insert })}
            testId="move-insert"
          />
        </Field>
      </div>
      <div className="hint-line">{t('f.moveHint')}</div>
    </>
  );
}

function CaseEditor({ rule, patch }: { rule: CaseRule; patch: Patch }) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t('f.caseMode')}>
        <Seg
          value={rule.mode}
          options={[
            ['lower', t('o.lower')], ['upper', t('o.upper')], ['title', t('o.title')],
            ['sentence', t('o.sentence')], ['invert', t('o.invert')], ['random', t('o.random')],
          ]}
          onChange={(mode) => patch({ mode })}
        />
      </Field>
      {rule.mode === 'title' && (
        <Field label={t('f.separators')}>
          <TextInput value={rule.separators} mono onChange={(separators) => patch({ separators })} historyKey="case.separators" />
        </Field>
      )}
      {rule.mode === 'random' && (
        <div className="hint-line">{t('f.randomHint')}</div>
      )}
      {rule.mode !== 'random' && (
        <Field label={t('f.protect')}>
          <TextInput
            value={rule.protect ?? ''}
            mono
            onChange={(protect) => patch({ protect })}
            placeholder={t('ph.protect')}
            historyKey="case.protect"
            testId="case-protect"
          />
          <div className="hint-line" data-testid="case-protect-hint">{t('f.protectHint')}</div>
        </Field>
      )}
    </>
  );
}

function ExtEditor({ rule, patch }: { rule: ExtRule; patch: Patch }) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t('f.mode')}>
        <Seg
          testId="ext-mode"
          value={rule.mode}
          options={[['case', t('o.case')], ['replace', t('o.replace')], ['add', t('o.add')], ['number', t('o.number')], ['remove', t('o.remove')], ['analyze', t('o.analyze')]]}
          onChange={(mode) => patch({ mode })}
        />
      </Field>
      {rule.mode === 'case' && (
        <Seg
          label={t('f.caseMode')}
          value={rule.caseMode}
          options={[['lower', t('o.lower')], ['upper', t('o.upper')]]}
          onChange={(caseMode) => patch({ caseMode })}
        />
      )}
      {(rule.mode === 'replace' || rule.mode === 'add' || rule.mode === 'number') && (
        <Field label={rule.mode === 'number' ? t('f.extDigits') : t('f.extContent')}>
          <TextInput
            value={rule.value}
            mono
            onChange={(value) => patch({ value })}
            placeholder={rule.mode === 'number' ? '2' : t('ph.ext')}
            historyKey={rule.mode === 'number' ? 'ext.number' : `ext.${rule.mode}`}
            vars={rule.mode !== 'number'}
          />
        </Field>
      )}
      {rule.mode === 'add' && (
        <Field label={t('f.addPosition')}>
          <Seg
            value={rule.position}
            options={[['prefix', t('o.prefix')], ['suffix', t('o.suffix')]]}
            onChange={(position) => patch({ position })}
          />
        </Field>
      )}
      {rule.mode === 'remove' && <div className="hint-line">{t('f.removeHint')}</div>}
      {rule.mode === 'analyze' && (
        <div className="hint-line" data-testid="ext-analyze-hint">{t('f.extAnalyzeHint')}</div>
      )}
    </>
  );
}

function MetaEditor({ rule, patch }: { rule: MetaRule; patch: Patch }) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t('f.metaField')}>
        <select
          className="input"
          data-testid="meta-field"
          value={rule.field}
          onChange={(e) => patch({ field: e.target.value })}
        >
          {META_FIELD_GROUPS.map((group) => (
            <optgroup key={group.titleKey} label={t(group.titleKey)}>
              {group.fields.map((field) => (
                <option key={field} value={field}>{t(metaFieldLabelKey(field))}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
      <Field label={t('f.usage')}>
        <Seg
          value={rule.mode}
          options={[['prefix', t('o.prefix')], ['suffix', t('o.suffix')], ['replace', t('o.replaceName')]]}
          onChange={(mode) => patch({ mode })}
        />
      </Field>
      {rule.mode !== 'replace' && (
        <Field label={t('f.separator')}>
          <TextInput value={rule.separator} small onChange={(separator) => patch({ separator })} placeholder={t('ph.metaSep')} historyKey="meta.separator" />
        </Field>
      )}
      <div className="hint-line">{t('f.metaHint')}</div>
    </>
  );
}

function MapEditor({ rule, patch }: { rule: MapRule; patch: Patch }) {
  const { t } = useTranslation();
  const ruleAria = useRuleErrorAria();
  const parsed = parseMapTable(rule.table, rule.caseSensitive);
  const shown = parsed.errors.slice(0, 3);
  const fileRef = useRef<HTMLInputElement>(null);
  const [imported, setImported] = useState<CsvMapResult | null>(null);

  const takeFile = async (file: File | undefined) => {
    if (!file) return;
    const result = csvMappingToTable(await file.text());
    setImported(result);
    // 没有可用行时不动现有表格，避免「点了导入、表被清空」
    if (result.rows > 0) patch({ table: result.table });
  };

  const importText = () => {
    if (!imported) return '';
    if (imported.rows === 0) return t('f.mapImportEmpty');
    const parts = [t('f.mapImportDone', { n: imported.rows })];
    if (imported.headerSkipped) parts.push(t('f.mapImportHeader'));
    if (imported.errors.length > 0) parts.push(t('f.mapImportErrors', { n: imported.errors.length }));
    return parts.join(' · ');
  };

  return (
    <>
      <Field label={t('f.mapTable')}>
        <textarea
          {...ruleAria}
          className="input mono map-table"
          data-testid="map-table"
          rows={6}
          spellCheck={false}
          value={rule.table}
          placeholder={t('ph.mapTable')}
          onChange={(e) => patch({ table: e.target.value })}
        />
      </Field>
      <div>
        <button
          type="button"
          className="btn btn-ghost map-import-btn"
          data-testid="map-import"
          onClick={() => fileRef.current?.click()}
        >
          {t('f.mapImport')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
          hidden
          data-testid="map-import-input"
          onChange={(e) => {
            void takeFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      <div className="hint-line" data-testid="map-import-hint">{t('f.mapImportHint')}</div>
      {imported && (
        <div className="hint-line" data-testid="map-import-result">{importText()}</div>
      )}
      <div className="hint-line" data-testid="map-hint">{t('f.mapHint')}</div>
      <Toggle
        on={rule.caseSensitive}
        label={t('f.mapCaseSensitive')}
        onChange={(caseSensitive) => patch({ caseSensitive })}
        testId="map-case"
      />
      {shown.length > 0 && (
        <div className="hint-line map-error" data-testid="map-errors">
          {shown.map((err) => (
            <div key={`${err.line}-${err.code}`}>{t(mapErrorKey(err.code), { line: err.line, text: err.text, prev: err.prev ?? '' })}</div>
          ))}
          <div data-testid="map-entries-count">{t('f.mapCount', { n: parsed.entries.length })}</div>
        </div>
      )}
      {shown.length === 0 && parsed.entries.length > 0 && (
        <div className="hint-line" data-testid="map-entries-count">{t('f.mapCount', { n: parsed.entries.length })}</div>
      )}
    </>
  );
}

/** 编码转换：一个下拉选七种模式，下面给一段「同一句话进、转换后出」的实时示例。 */
const ENCODING_SAMPLE = 'Résumé ＡＢＣ１２３ cafÃ©';

function EncodingEditor({ rule, patch }: { rule: EncodingRule; patch: Patch }) {
  const { t } = useTranslation();
  const mode = ENCODING_MODES.includes(rule.mode) ? rule.mode : 'nfc';
  const before = ENCODING_SAMPLE;
  const after = applyEncoding(before, mode);
  return (
    <>
      <Field label={t('f.encodingMode')}>
        <select
          className="input"
          data-testid="encoding-mode"
          value={mode}
          onChange={(e) => patch({ mode: e.target.value })}
        >
          {ENCODING_MODES.map((item) => (
            <option key={item} value={item}>{t(`f.encoding.${item}`)}</option>
          ))}
        </select>
      </Field>
      <div className="hint-line" data-testid="encoding-hint">{t('f.encodingHint')}</div>
      <div className="hint-line mono" data-testid="encoding-sample">
        {t('f.encodingSample', { before, after })}
      </div>
    </>
  );
}

/** 脚本：受限表达式；编辑器里用固定样例实时求值，错误直接显示在下面。 */
const SCRIPT_SAMPLE = {
  name: 'Photo 2024',
  ext: 'jpg',
  original: 'Photo 2024',
  dir: 'Trip',
  modified: Date.UTC(2024, 0, 2, 3, 4, 5),
  size: 1024,
  users: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'],
};

function ScriptEditor({ rule, patch }: { rule: ScriptRule; patch: Patch }) {
  const { t } = useTranslation();
  const ruleAria = useRuleErrorAria();
  const result = runScript(rule.source, SCRIPT_SAMPLE);
  const error = ruleError(rule);
  return (
    <>
      <Field label={t('f.scriptSource')}>
        <textarea
          {...ruleAria}
          className="input mono map-table script-source"
          data-testid="script-source"
          rows={4}
          spellCheck={false}
          value={rule.source}
          placeholder={t('ph.scriptSource')}
          onChange={(e) => patch({ source: e.target.value })}
        />
      </Field>
      <div className="hint-line" data-testid="script-hint">{t('f.scriptHint')}</div>
      {error ? (
        <div className="hint-line map-error" data-testid="script-error">{error}</div>
      ) : (
        <div className="hint-line mono" data-testid="script-sample">
          {t('f.scriptSample', {
            before: SCRIPT_SAMPLE.name,
            after: result.ok ? result.value : SCRIPT_SAMPLE.name,
          })}
        </div>
      )}
    </>
  );
}

/** 内码：GBK 乱码还原 / 简→Big5 用字 / 繁→GBK 用字。 */
const CODEPAGE_SAMPLE: Record<CodepageMode, string> = {
  'gbk-fix': '娴嬭瘯',
  'to-big5': '简体中文测试',
  'to-gbk': '簡體中文測試',
};

function CodepageEditor({ rule, patch }: { rule: CodepageRule; patch: Patch }) {
  const { t } = useTranslation();
  const mode = isCodepageMode(rule.mode) ? rule.mode : 'gbk-fix';
  const before = CODEPAGE_SAMPLE[mode];
  const after = applyCodepage(before, mode);
  return (
    <>
      <Field label={t('f.codepageMode')}>
        <select
          className="input"
          data-testid="codepage-mode"
          value={mode}
          onChange={(e) => patch({ mode: e.target.value })}
        >
          {CODEPAGE_MODES.map((item) => (
            <option key={item} value={item}>{t(`f.codepage.${item}`)}</option>
          ))}
        </select>
      </Field>
      <div className="hint-line" data-testid="codepage-hint">{t('f.codepageHint')}</div>
      <div className="hint-line mono" data-testid="codepage-sample">
        {t('f.codepageSample', { before, after })}
      </div>
    </>
  );
}

/** 文件名加解密：只做主干，密文带 rnc1- 前缀；扩展名留给扩展名规则。 */
function EncryptEditor({ rule, patch }: { rule: EncryptRule; patch: Patch }) {
  const { t } = useTranslation();
  const mode = isEncryptMode(rule.mode) ? rule.mode : 'encrypt';
  let before = t('rule.encryptSample');
  let result = rule.passphrase
    ? applyFilenameEncrypt(before, rule.passphrase, 'encrypt')
    : null;
  if (result && result.ok && mode === 'decrypt') {
    before = result.value;
    result = applyFilenameEncrypt(before, rule.passphrase, 'decrypt');
  }
  const after = result && result.ok ? result.value : t('f.encryptSampleFail');
  return (
    <>
      <Field label={t('f.encryptMode')}>
        <Seg
          testId="encrypt-mode"
          value={mode}
          options={[['encrypt', t('f.encrypt.encrypt')], ['decrypt', t('f.encrypt.decrypt')]]}
          onChange={(next) => patch({ mode: next })}
        />
      </Field>
      <Field label={t('f.passphrase')}>
        <input
          className="input mono"
          data-testid="encrypt-passphrase"
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          value={rule.passphrase}
          placeholder={t('ph.passphrase')}
          onChange={(e) => patch({ passphrase: e.target.value })}
        />
      </Field>
      <div className="hint-line" data-testid="encrypt-hint">{t('f.encryptHint')}</div>
      <div className="hint-line mono" data-testid="encrypt-sample">
        {rule.passphrase
          ? t('f.encryptSample', { before, after })
          : t('f.encryptNeedPass')}
      </div>
    </>
  );
}
