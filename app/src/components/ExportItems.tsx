import { useState } from 'react';
import { usePreview } from '../hooks/usePreview';
import { buildCsv, csvFileName } from '../lib/csv';
import { buildHtml, buildTsv, buildXlsx, exportFileName } from '../lib/export';
import { useTranslation } from '../i18n';
import { useApp } from '../store';
import { Icon } from './Icon';

type Format = 'csv' | 'xlsx' | 'html' | 'tsv';

const FORMATS: Format[] = ['csv', 'xlsx', 'html', 'tsv'];

const LABELS: Record<Format, string> = {
  csv: 'toolbar.exportCsv',
  xlsx: 'toolbar.exportXlsx',
  html: 'toolbar.exportHtml',
  tsv: 'toolbar.exportTsv',
};

/**
 * 导出组：CSV / Excel(.xlsx) / HTML / TSV，内容都是当前预览列表的四个列。
 *
 * 直接渲染成四个菜单项（不再自带触发器与弹层）——命令条的 `.tb-io` 在三套皮肤里
 * 都是 `display:none`，导出若继续挂在那里就只剩一个「脚本点得到、用户点不到」的入口。
 * 现在唯一入口是列表头的「⋯」菜单，与「恢复加入顺序」同处一层。
 */
export function ExportItems({ onDone }: { onDone?: () => void }) {
  const { t } = useTranslation();
  const preview = usePreview();
  const showToast = useApp((s) => s.showToast);
  const [busy, setBusy] = useState(false);

  const run = async (format: Format) => {
    onDone?.();
    const rows = preview.rows;
    if (!rows.length) {
      showToast('info', t('toolbar.emptyCsv'));
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const { saveBinaryFile, saveTextFile } = await import('../lib/bridge');
      let res;
      if (format === 'csv') {
        res = await saveTextFile(csvFileName(), buildCsv(rows, t), [
          { name: t('toolbar.csvFilter'), extensions: ['csv'] },
        ]);
      } else if (format === 'tsv') {
        res = await saveTextFile(exportFileName('tsv'), buildTsv(rows, t), [
          { name: t('toolbar.tsvFilter'), extensions: ['tsv'] },
        ]);
      } else if (format === 'html') {
        res = await saveTextFile(exportFileName('html'), buildHtml(rows, t), [
          { name: t('toolbar.htmlFilter'), extensions: ['html'] },
        ]);
      } else {
        res = await saveBinaryFile(
          exportFileName('xlsx'),
          buildXlsx(rows, t),
          [{ name: t('toolbar.xlsxFilter'), extensions: ['xlsx'] }],
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
      }
      if (res.canceled) return;
      if (!res.ok) {
        showToast('error', t('toolbar.exportFailed', { message: res.error ?? '' }));
        return;
      }
      showToast(
        'success',
        res.backup
          ? t('toolbar.exportDoneBackup', { count: rows.length, path: res.path ?? '', backup: res.backup })
          : t('toolbar.exportDone', { count: rows.length, path: res.path ?? '' }),
      );
    } catch (err) {
      showToast('error', t('toolbar.exportFailed', { message: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="more-label">{t('toolbar.export')}</div>
      {FORMATS.map((format) => (
        <button
          key={format}
          type="button"
          role="menuitem"
          className="export-item"
          data-testid={`export-${format}`}
          disabled={busy}
          onClick={() => void run(format)}
        >
          <Icon name="save" size={12} />
          <span>{t(LABELS[format])}</span>
        </button>
      ))}
    </>
  );
}