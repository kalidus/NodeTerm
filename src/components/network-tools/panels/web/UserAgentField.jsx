import React from 'react';
import { ToolField, ToolInput, ToolSelect } from '../../kit';

/**
 * Presets de User-Agent. "NodeTerm" no envía nada: el servicio usa su UA por defecto
 * (comportamiento actual).
 */
export const UA_PRESETS = [
  { id: 'nodeterm', label: 'NodeTerm (por defecto)', value: null },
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
  { id: 'custom', label: 'Personalizado…', value: null }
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
  const effective = resolveUserAgent(preset, custom);
  return (
    <div className="nt-adv__contents">
      <ToolField label="User-Agent">
        <ToolSelect
          value={preset}
          onChange={onPreset}
          options={UA_PRESETS.map((p) => ({ label: p.label, value: p.id }))}
        />
      </ToolField>
      {preset === 'custom' ? (
        <ToolField label="User-Agent personalizado" wide>
          <ToolInput
            mono
            value={custom}
            onChange={onCustom}
            placeholder="Mozilla/5.0 (compatible; MiCliente/1.0)"
          />
        </ToolField>
      ) : effective ? (
        <ToolField label="Valor enviado" wide>
          <span className="nt-web-ua-preview">{effective}</span>
        </ToolField>
      ) : null}
    </div>
  );
};

export default UserAgentField;
