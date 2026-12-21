import React from 'react';
import Button from '../../../ui/Button';
import { ToolInput } from '../../kit';
import '../../../../styles/components/network-tools-web.css';

/** Convierte filas [{ key, value }] a objeto { clave: valor } (ignora filas sin clave). */
export const headersToObject = (rows) => {
  const out = {};
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const key = String(row?.key || '').trim();
    if (key) out[key] = String(row?.value ?? '');
  });
  return out;
};

export const hasHeaders = (rows) => Object.keys(headersToObject(rows)).length > 0;

/**
 * Editor de cabeceras personalizadas (clave / valor) con añadir y quitar.
 * `rows` y `onChange` son un array [{ key, value }].
 */
const HeadersEditor = ({ rows, onChange, label = 'Cabeceras personalizadas' }) => {
  const list = Array.isArray(rows) ? rows : [];
  const update = (index, patch) => onChange(list.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const remove = (index) => onChange(list.filter((_, i) => i !== index));
  const add = () => onChange([...list, { key: '', value: '' }]);

  return (
    <div className="nt-adv__full nt-field">
      <span className="nt-field__label">{label}</span>
      <div className="nt-web-kvedit">
        {list.map((row, index) => (
          <div className="nt-web-kvedit__row" key={index}>
            <ToolInput
              mono
              value={row.key}
              onChange={(v) => update(index, { key: v })}
              placeholder="X-Cabecera"
              aria-label="Nombre de la cabecera"
            />
            <ToolInput
              mono
              value={row.value}
              onChange={(v) => update(index, { value: v })}
              placeholder="valor"
              aria-label="Valor de la cabecera"
            />
            <Button variant="ghost" size="sm" iconOnly icon="X" title="Quitar cabecera" onClick={() => remove(index)} />
          </div>
        ))}
        <div className="nt-web-kvedit__foot">
          <Button variant="secondary" size="sm" icon="Plus" onClick={add}>Añadir cabecera</Button>
          {list.length === 0 ? <span className="nt-field__hint">Sin cabeceras adicionales.</span> : null}
        </div>
      </div>
    </div>
  );
};

export default HeadersEditor;
