import React, { useMemo, useState } from 'react';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import { downloadText, toCsv } from './ToolResults';
import { useTranslation } from '../../../i18n/hooks/useTranslation';

/**
 * Tabla unificada (DataTable con overrides .nt-tool).
 * columns = [{ field, header, body?, sortable?, mono?, width?, exportValue? }]
 * Props opcionales: filter (buscador), exportName (botón CSV), pageSize, scrollHeight, onRowClick.
 */
const ToolTable = ({
  value = [],
  columns,
  filter = false,
  exportName,
  pageSize = 0,
  scrollHeight,
  emptyText,
  dataKey,
  rowClassName,
  onRowClick,
  toolbar,
  header
}) => {
  const { t } = useTranslation('tools');
  const resolvedEmpty = emptyText ?? t('kit.empty');
  const [query, setQuery] = useState('');
  const rows = useMemo(() => (Array.isArray(value) ? value : []), [value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => columns.some((c) => {
      const raw = c.exportValue ? c.exportValue(row) : row[c.field];
      return raw != null && String(raw).toLowerCase().includes(q);
    }));
  }, [rows, query, columns]);

  const showBar = filter || exportName || toolbar || header;

  return (
    <div className="nt-card nt-card--flush">
      {showBar ? (
        <div className="nt-table-bar">
          {header ? <strong style={{ fontSize: 'var(--nt-text-sm)' }}>{header}</strong> : null}
          {filter ? (
            <input
              className="nt-input"
              placeholder={t('kit.filter')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t('kit.filterTable')}
            />
          ) : null}
          {toolbar}
          <span className="nt-table-bar__count">
            {filtered.length === rows.length ? t('kit.rows', { count: rows.length }) : t('kit.rowsOf', { shown: filtered.length, total: rows.length })}
          </span>
          {exportName ? (
            <Button
              variant="ghost"
              size="sm"
              icon="Download"
              title={t('kit.exportCsv')}
              onClick={() => downloadText(`${exportName}.csv`, toCsv(filtered, columns), 'text/csv;charset=utf-8')}
            >
              CSV
            </Button>
          ) : null}
        </div>
      ) : null}
      <DataTable
        value={filtered}
        size="small"
        stripedRows
        scrollable={!!scrollHeight}
        scrollHeight={scrollHeight}
        paginator={pageSize > 0 && filtered.length > pageSize}
        rows={pageSize || undefined}
        dataKey={dataKey}
        rowClassName={rowClassName}
        onRowClick={onRowClick ? (e) => onRowClick(e.data) : undefined}
        emptyMessage={resolvedEmpty}
        removableSort
      >
        {columns.map((c) => (
          <Column
            key={c.field || c.header}
            field={c.field}
            header={c.header}
            body={c.body}
            sortable={c.sortable}
            style={{
              ...(c.width ? { width: c.width } : null),
              ...(c.mono ? { fontFamily: 'var(--nt-font-mono)' } : null),
              ...c.style
            }}
          />
        ))}
      </DataTable>
    </div>
  );
};

export const TableLoading = ({ text }) => {
  const { t } = useTranslation('tools');
  return (
  <div className="nt-card" style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)', color: 'var(--nt-color-text-muted)' }}>
    <Icon name="LoaderCircle" size={16} className="nt-spin" />
    {text ?? t('kit.loading')}
  </div>
  );
};

export default ToolTable;
