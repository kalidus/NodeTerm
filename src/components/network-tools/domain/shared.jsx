import React from 'react';
import { DNS_RECORD_TYPES, getLocalizedDnsRecordTypes } from '../toolRegistry';
import { translateOr } from '../../../i18n/translate';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import { ToolField, ToolInput, ToolSelect, CopyButton } from '../kit';
import '../../../styles/components/network-tools-domain.css';

/* --------------------------------------------------------------------------
   Piezas comunes de las suites DNS y WHOIS
   -------------------------------------------------------------------------- */

/** Tipos de registro para la consulta directa (incluye SRV, CAA y PTR). */
export function getDnsTypes() {
  const localized = getLocalizedDnsRecordTypes();
  return [
    ...localized.filter((t) => t.value !== 'ALL'),
    { label: translateOr('tools.dns.srv', 'SRV (Servicio)'), value: 'SRV' },
    { label: translateOr('tools.dns.caa', 'CAA (Autoridad de certificación)'), value: 'CAA' },
    { label: translateOr('tools.dns.ptr', 'PTR (Puntero)'), value: 'PTR' },
    ...localized.filter((t) => t.value === 'ALL')
  ];
}

export const DNS_TYPES = [
  ...DNS_RECORD_TYPES.filter((t) => t.value !== 'ALL'),
  { label: 'SRV (Servicio)', value: 'SRV' },
  { label: 'CAA (Autoridad de certificación)', value: 'CAA' },
  { label: 'PTR (Puntero)', value: 'PTR' },
  ...DNS_RECORD_TYPES.filter((t) => t.value === 'ALL')
];

/** Tipos que soporta la comparación entre resolvers. */
const COMPARE_VALUES = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME'];
export function getCompareTypes() {
  return getLocalizedDnsRecordTypes().filter((t) => COMPARE_VALUES.includes(t.value));
}
export const COMPARE_TYPES = DNS_RECORD_TYPES.filter((t) => COMPARE_VALUES.includes(t.value));

export const RESOLVER_PRESETS = [
  { label: 'Sistema', value: 'system', ip: '', labelKey: 'tools.dns.system' },
  { label: 'Cloudflare (1.1.1.1)', value: 'cloudflare', ip: '1.1.1.1' },
  { label: 'Google (8.8.8.8)', value: 'google', ip: '8.8.8.8' },
  { label: 'Quad9 (9.9.9.9)', value: 'quad9', ip: '9.9.9.9' },
  { label: 'Personalizado…', value: 'custom', ip: '', labelKey: 'tools.dns.custom' }
];

export function getResolverPresets() {
  return RESOLVER_PRESETS.map((item) => ({
    ...item,
    label: item.labelKey ? translateOr(item.labelKey, item.label) : item.label
  }));
}

export const DEFAULT_COMPARE_RESOLVERS = [
  { label: 'Sistema', ip: 'system' },
  { label: 'Cloudflare', ip: '1.1.1.1' },
  { label: 'Google', ip: '8.8.8.8' },
  { label: 'Quad9', ip: '9.9.9.9' }
];

export const DEFAULT_RESOLVER_OPTIONS = { resolverPreset: 'system', resolverCustom: '' };

/** Convierte preset/custom de las opciones en el string `resolver` del backend (o undefined = sistema). */
export const buildResolver = (options) => {
  const preset = RESOLVER_PRESETS.find((p) => p.value === options.resolverPreset);
  if (!preset || preset.value === 'system') return undefined;
  if (preset.value === 'custom') return String(options.resolverCustom || '').trim() || undefined;
  return preset.ip;
};

/** Texto legible del resolver devuelto por el backend (string, array, objeto o vacío). */
export const formatResolver = (value, fallback = translateOr('tools.dns.system', 'Sistema')) => {
  if (value == null || value === '' || value === 'system') return fallback;
  if (Array.isArray(value)) return value.length ? value.join(', ') : fallback;
  if (typeof value === 'object') return value.label || value.ip || value.url || fallback;
  const text = String(value);
  if (text.toLowerCase().startsWith('doh:')) {
    const provider = text.slice(4);
    return `DoH · ${provider.charAt(0).toUpperCase()}${provider.slice(1)}`;
  }
  return text;
};

/** Separa una lista por comas/espacios/punto y coma, sin vacíos ni duplicados. */
export const splitList = (value) => {
  const seen = new Set();
  return String(value || '')
    .split(/[\s,;]+/)
    .map((v) => v.trim())
    .filter((v) => v && !seen.has(v) && seen.add(v));
};

/** Slot de la barra de vistas de una suite, dentro de la barra de consulta. */
export const ViewsSlot = ({ views }) => (views ? <div className="nt-domain-views">{views}</div> : null);

/** Valor monoespaciado con botón copiar (para celdas de tabla). */
export const CopyCell = ({ text, tone }) => {
  if (text == null || text === '') return <span className="nt-domain-muted">—</span>;
  return (
    <span className="nt-domain-cell">
      <span className={`nt-domain-cell__text ${tone ? `nt-tone--${tone}` : ''}`}>{text}</span>
      <CopyButton text={String(text)} />
    </span>
  );
};

/** Lista de valores copiables: lines = [{ text, tone?, missing? }]. */
export const ValueLines = ({ lines }) => (
  <div className="nt-domain-lines">
    {lines.map((line, i) => (
      <div className={`nt-domain-line ${line.missing ? 'nt-domain-line--missing' : ''}`} key={`${i}-${line.text}`}>
        <span className={`nt-domain-line__text ${line.tone ? `nt-tone--${line.tone}` : ''}`}>{line.text}</span>
        {line.missing ? null : <CopyButton text={line.text} />}
      </div>
    ))}
  </div>
);

/** Campos de resolver (preset + IPs personalizadas) para el panel de opciones avanzadas. */
export const ResolverFields = ({ options, set, disabled = false, hint }) => {
  const { t } = useTranslation('tools');
  return (
  <div className="nt-adv__contents">
    <ToolField label={t('dns.resolver')} hint={hint}>
      <ToolSelect
        value={options.resolverPreset}
        onChange={(v) => set('resolverPreset', v)}
        options={getResolverPresets().map(({ label, value }) => ({ label, value }))}
        disabled={disabled}
      />
    </ToolField>
    {options.resolverPreset === 'custom' ? (
      <ToolField label={t('dns.resolverIps')} hint={t('dns.resolverIpsHint')}>
        <ToolInput
          mono
          value={options.resolverCustom}
          onChange={(v) => set('resolverCustom', v)}
          placeholder="9.9.9.9, 149.112.112.112"
          disabled={disabled}
        />
      </ToolField>
    ) : null}
  </div>
  );
};
