import React, { useMemo } from 'react';
import Badge from '../../../ui/Badge';
import { ToolTable } from '../../kit';
import { badgeVariant, gradeTone } from '../web/webUtils';
import { expiryTone, TRUST_META } from './sslMeta';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

/** Tabla de resultados del modo "Varios hosts" (acumula filas a medida que llegan). */
const SslBatchTable = ({ rows, warnDays = 90, critDays = 30 }) => {
  const { t, locale } = useTranslation('tools');
  const columns = useMemo(() => [
    {
      field: 'host',
      header: t('common.host'),
      sortable: true,
      mono: true,
      exportValue: (r) => `${r.host}:${r.port}`,
      body: (r) => `${r.host}:${r.port}`
    },
    {
      field: 'subject',
      header: t('common.subject'),
      sortable: true,
      exportValue: (r) => r.subject || r.error || '',
      body: (r) => (r.error
        ? <span className="nt-tone--danger">{r.error}</span>
        : (r.subject || t('ssl.noSubject')))
    },
    { field: 'issuer', header: t('common.issuer'), sortable: true },
    {
      field: 'days',
      header: t('ssl.expiresIn'),
      sortable: true,
      width: '120px',
      exportValue: (r) => (r.days == null ? '' : r.days),
      body: (r) => {
        if (r.error) return <Badge variant="danger">{t('kit.error')}</Badge>;
        if (r.days == null) return '—';
        return <Badge variant={badgeVariant(expiryTone(r.days, warnDays, critDays))}>{t('common.days', { count: r.days })}</Badge>;
      }
    },
    {
      field: 'grade',
      header: t('ssl.grade'),
      sortable: true,
      width: '80px',
      exportValue: (r) => r.grade || '',
      body: (r) => (r.grade
        ? <span className={`nt-tone--${gradeTone(r.grade)}`}><strong>{r.grade}</strong></span>
        : '—')
    },
    {
      field: 'trust',
      header: t('ssl.trustCol'),
      width: '170px',
      exportValue: (r) => (r.error ? t('kit.error') : (TRUST_META[r.trust] ? t(TRUST_META[r.trust].badgeKey) : '')),
      body: (r) => {
        if (r.error) return <Badge variant="danger">{t('kit.error')}</Badge>;
        const meta = r.trust ? TRUST_META[r.trust] : null;
        return meta ? <Badge variant={badgeVariant(meta.tone)}>{t(meta.badgeKey)}</Badge> : '—';
      }
    }
  ], [warnDays, critDays, t, locale]);

  return (
    <ToolTable
      value={rows}
      columns={columns}
      filter
      exportName="nodeterm-ssl-lote"
      emptyText={t('ssl.noResultsYet')}
    />
  );
};

export default SslBatchTable;
