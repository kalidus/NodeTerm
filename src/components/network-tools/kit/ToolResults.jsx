import React, { useCallback, useState } from 'react';
import Icon from '../../ui/Icon';
import Badge from '../../ui/Badge';
import Button from '../../ui/Button';
import EmptyState from '../../ui/EmptyState';
import { useTranslation } from '../../../i18n/hooks/useTranslation';

/** Copia texto al portapapeles (con fallback). */
export async function copyText(text) {
  const value = String(text ?? '');
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch { /* fallback */ }
  try {
    const area = document.createElement('textarea');
    area.value = value;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Descarga un fichero de texto generado en el renderer. */
export function downloadText(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCsv(rows, columns) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = columns.map((c) => esc(c.header)).join(',');
  const body = rows.map((row) => columns.map((c) => esc(c.exportValue ? c.exportValue(row) : row[c.field])).join(','));
  return [head, ...body].join('\n');
}

export const useCopy = () => {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async (text) => {
    const ok = await copyText(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    }
    return ok;
  }, []);
  return [copied, copy];
};

/** Botón "copiar" icono con confirmación visual. */
export const CopyButton = ({ text, title, size = 'sm', className = '' }) => {
  const { t } = useTranslation('tools');
  const [copied, copy] = useCopy();
  const resolvedTitle = title ?? t('kit.copy');
  return (
    <Button
      variant="ghost"
      size={size}
      iconOnly
      icon={copied ? 'Check' : 'Copy'}
      title={copied ? t('kit.copied') : resolvedTitle}
      className={className}
      onClick={() => copy(typeof text === 'function' ? text() : text)}
    />
  );
};

/** Sección con título en mayúsculas y acciones a la derecha. */
export const ToolSection = ({ title, actions, children, className = '' }) => (
  <section className={`nt-section ${className}`.trim()}>
    {(title || actions) ? (
      <div className="nt-section__head">
        {title ? <h5 className="nt-section__title">{title}</h5> : <span />}
        {actions ? <div className="nt-section__actions">{actions}</div> : null}
      </div>
    ) : null}
    {children}
  </section>
);

export const ToolCard = ({ children, flush = false, className = '', style }) => (
  <div className={`nt-card ${flush ? 'nt-card--flush' : ''} ${className}`.trim()} style={style}>{children}</div>
);

/** Cabecera de resultado: título + badges + meta. */
export const ToolResultHead = ({ icon, tone, title, badges = [], meta }) => (
  <div className="nt-result-head">
    {icon ? <Icon name={icon} size={18} className={tone ? `nt-tone--${tone}` : ''} /> : null}
    <span className="nt-result-head__title">{title}</span>
    {badges.filter(Boolean).map((b, i) => (
      <Badge key={i} variant={b.tone || 'neutral'} dot={b.dot} icon={b.icon}>{b.label}</Badge>
    ))}
    {meta ? <span className="nt-result-head__meta">{meta}</span> : null}
  </div>
);

/** Rejilla de métricas: items = [{ label, value, tone, hint }]. */
export const ToolStatGrid = ({ items, className = '' }) => (
  <div className={`nt-stat-grid ${className}`.trim()}>
    {items.filter(Boolean).map((item, i) => (
      <div className="nt-stat" key={`${item.label}-${i}`}>
        <span className="nt-stat__label">{item.label}</span>
        <span className={`nt-stat__value ${item.tone ? `nt-tone--${item.tone}` : ''}`}>{item.value ?? '—'}</span>
        {item.hint ? <span className="nt-stat__hint">{item.hint}</span> : null}
      </div>
    ))}
  </div>
);

/** Lista clave/valor: rows = [{ label, value, mono, tone, copy }]. */
export const ToolKeyValue = ({ rows }) => (
  <div className="nt-kv">
    {rows.filter((r) => r && r.hide !== true).map((row, i) => {
      const empty = row.value == null || row.value === '';
      return (
        <div className="nt-kv__row" key={`${row.label}-${i}`}>
          <span className="nt-kv__label">{row.label}</span>
          <span className={`nt-kv__value ${row.mono ? 'nt-kv__value--mono' : ''} ${row.tone ? `nt-tone--${row.tone}` : ''}`}>
            <span style={{ minWidth: 0 }}>{empty ? '—' : row.value}</span>
            {row.copy && !empty ? <CopyButton text={typeof row.copy === 'string' ? row.copy : String(row.value)} className="nt-kv__copy" size="sm" /> : null}
          </span>
        </div>
      );
    })}
  </div>
);

const ALERT_ICON = { danger: 'CircleX', warning: 'TriangleAlert', success: 'CircleCheck', info: 'Info' };

export const ToolAlert = ({ tone = 'info', title, children, onClose }) => {
  const { t } = useTranslation('tools');
  return (
  <div className={`nt-alert nt-alert--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
    <Icon name={ALERT_ICON[tone] || 'Info'} size={16} />
    <div className="nt-alert__body">
      {title ? <strong>{title} </strong> : null}
      {children}
    </div>
    {onClose ? <Button variant="ghost" size="sm" iconOnly icon="X" title={t('kit.close')} onClick={onClose} /> : null}
  </div>
  );
};

/** Bloque de salida cruda con botón copiar. */
export const ToolCode = ({ children, maxHeight, copy = true }) => {
  const text = typeof children === 'string' ? children : '';
  return (
    <pre className="nt-code" style={maxHeight ? { maxHeight } : undefined}>
      {copy && text ? <CopyButton text={text} className="nt-code__copy" /> : null}
      {children}
    </pre>
  );
};

/** <details> estilizado. */
export const ToolDetails = ({ summary, children, open = false }) => (
  <details className="nt-details" open={open}>
    <summary>{summary}</summary>
    <div className="nt-details__body">{children}</div>
  </details>
);

export const ToolChips = ({ items }) => (
  <div className="nt-chips">
    {items.map((item, i) => (
      <span className={`nt-chip ${item.tone ? `nt-tone--${item.tone}` : ''}`} key={i}>{item.label ?? item}</span>
    ))}
  </div>
);

export const ToolBadge = Badge;

/** Estado vacío de la herramienta (invitación a ejecutar). */
export const ToolEmpty = ({ icon = 'Inbox', title, description, ...rest }) => (
  <EmptyState icon={icon} title={title} description={description} {...rest} />
);

/** Acciones estándar de resultado: copiar JSON, exportar. */
export const ToolActions = ({ data, onClear, extra }) => {
  const { t } = useTranslation('tools');
  return (
  <>
    {extra}
    {data ? (
      <CopyButton
        text={() => JSON.stringify(data, null, 2)}
        title={t('kit.copyJson')}
      />
    ) : null}
    {onClear ? <Button variant="ghost" size="sm" iconOnly icon="Trash2" title={t('kit.clearResults')} onClick={onClear} /> : null}
  </>
  );
};

/** Formatea milisegundos como 1.23s / 120ms. */
export const formatDuration = (ms) => {
  if (ms == null) return '';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)}s`;
  const m = Math.floor(ms / 60000);
  const s = Math.round((ms % 60000) / 1000);
  return `${m}m ${s}s`;
};
