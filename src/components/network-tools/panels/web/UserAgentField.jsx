import React, { useMemo } from 'react';
import { ToolField, ToolInput, ToolSelect } from '../../kit';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

/**
 * Presets de User-Agent. "NodeTerm" no envía nada: el servicio usa su UA por defecto
 * (comportamiento actual).
 */
export const UA_PRESETS = [
  { id: 'nodeterm', label: 'NodeTerm (por defecto)', labelKey: 'web.uaDefault', value: null },
  {
    id: 'chrome',
    label: 'Chrome (Windows)',
    value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  },
  {
    id: 'firefox',
    label: 'Firefox (Windows)',
    value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0'
  },
  { id: 'curl', label: 'curl', value: 'curl/8.7.1' },
  {
    id: 'googlebot',
    label: 'Googlebot',
    value: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
  },
  { id: 'custom', label: 'Personalizado…', labelKey: 'common.customEllipsis', value: null }
];

/** User-Agent efectivo a enviar (o undefined para usar el del servicio). */
export const resolveUserAgent = (preset, custom) => {
  if (preset === 'custom') {
    const text = String(custom || '').trim();
    return text || undefined;
  }
  const found = UA_PRESETS.find((p) => p.id === preset);
  return found?.value || undefined;
};

/**
 * Campos de User-Agent para la rejilla de opciones avanzadas
 * (renderiza 1 o 2 celdas: el selector y, si es "personalizado", el texto).
 */
const UserAgentField = ({ preset, custom, onPreset, onCustom }) => {
  const { t, locale } = useTranslation('tools');
  const effective = resolveUserAgent(preset, custom);
  const options = useMemo(
    () => UA_PRESETS.map((p) => ({ label: p.labelKey ? t(p.labelKey) : p.label, value: p.id })),
    [t, locale]
  );
  return (
    <div className="nt-adv__contents">
      <ToolField label={t('common.userAgent')}>
        <ToolSelect
          value={preset}
          onChange={onPreset}
          options={options}
        />
      </ToolField>
      {preset === 'custom' ? (
        <ToolField label={t('web.uaCustom')} wide>
          <ToolInput
            mono
            value={custom}
            onChange={onCustom}
            placeholder={t('web.uaPh')}
          />
        </ToolField>
      ) : effective ? (
        <ToolField label={t('web.uaSent')} wide>
          <span className="nt-web-ua-preview">{effective}</span>
        </ToolField>
      ) : null}
    </div>
  );
};

export default UserAgentField;
