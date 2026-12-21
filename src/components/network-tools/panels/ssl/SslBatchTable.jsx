import React, { useMemo } from 'react';
import Badge from '../../../ui/Badge';
import { ToolTable } from '../../kit';
import { badgeVariant, gradeTone } from '../web/webUtils';
import { expiryTone, TRUST_META } from './sslMeta';

/** Tabla de resultados del modo "Varios hosts" (acumula filas a medida que llegan). */
const SslBatchTable = ({ rows, warnDays = 90, critDays = 30 }) => {
  const columns = useMemo(() => [
    {
      field: 'host',
      header: 'Host',
      sortable: true,
      mono: true,
      exportValue: (r) => `${r.host}:${r.port}`,
      body: (r) => `${r.host}:${r.port}`
    },
    {
      field: 'subject',
      header: 'Sujeto',
      sortable: true,
      exportValue: (r) => r.subject || r.error || '',
      body: (r) => (r.error
        ? <span className="nt-tone--danger">{r.error}</span>
        : (r.subject || 'Sin sujeto'))
    },
    { field: 'issuer', header: 'Emisor', sortable: true },
    {
      field: 'days',
      header: 'Caduca en',
      sortable: true,
      width: '120px',
      exportValue: (r) => (r.days == null ? '' : r.days),
      body: (r) => {
        if (r.error) return <Badge variant="danger">Error</Badge>;
        if (r.days == null) return '—';
        return <Badge variant={badgeVariant(expiryTone(r.days, warnDays, critDays))}>{r.days} días</Badge>;
      }
    },
    {
      field: 'grade',
      header: 'Nota',
      sortable: true,
      width: '80px',
      exportValue: (r) => r.grade || '',
      body: (r) => (r.grade
        ? <span className={`nt-tone--${gradeTone(r.grade)}`}><strong>{r.grade}</strong></span>
        : '—')
    },
    {
      field: 'trust',
      header: 'Confianza',
      width: '170px',
      exportValue: (r) => (r.error ? 'Error' : (TRUST_META[r.trust]?.badge || '')),
      body: (r) => {
        if (r.error) return <Badge variant="danger">ERROR</Badge>;
        const meta = r.trust ? TRUST_META[r.trust] : null;
        return meta ? <Badge variant={badgeVariant(meta.tone)}>{meta.badge}</Badge> : '—';
      }
    }
  ], [warnDays, critDays]);

  return (
    <ToolTable
      value={rows}
      columns={columns}
      filter
      exportName="nodeterm-ssl-lote"
      emptyText="Aún no hay resultados."
    />
  );
};

export default SslBatchTable;
