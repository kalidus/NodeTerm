import React from 'react';
import Badge from '../ui/Badge';
import { SEVERITY_LABEL, RISK_LABEL, SEVERITY_VARIANT } from './forensicsUtils';

/**
 * Pequeños controles de la herramienta forense que complementan al kit
 * (network-tools/kit) con el mismo aspecto (clases nt-*).
 */

/** Campo con etiqueta (div, para poder contener botones sin que el <label> los active). */
export const FxField = ({ label, hint, children, className = '', style }) => (
  <div className={`nt-field ${className}`.trim()} style={style}>
    {label ? <span className="nt-field__label">{label}</span> : null}
    {children}
    {hint ? <span className="nt-field__hint">{hint}</span> : null}
  </div>
);

/**
 * Select nativo (aspecto nt-select) con soporte de opciones deshabilitadas
 * y placeholder. options = [{ label, value, disabled? }]
 */
export const FxSelect = ({ value, options = [], onChange, placeholder, className = '', ...rest }) => (
  <select
    className={`nt-select ${className}`.trim()}
    value={value == null ? '' : String(value)}
    onChange={(e) => {
      const match = options.find((opt) => String(opt.value) === e.target.value);
      onChange && onChange(match ? match.value : e.target.value);
    }}
    {...rest}
  >
    {placeholder ? <option value="" disabled>{placeholder}</option> : null}
    {options.map((opt) => (
      <option key={String(opt.value)} value={String(opt.value)} disabled={!!opt.disabled}>{opt.label}</option>
    ))}
  </select>
);

/** Casilla con etiqueta (checkbox nativo con accent-color del tema). */
export const FxCheck = ({ checked, onChange, children, className = '', title, style, disabled = false }) => (
  <label className={`fx-check ${className}`.trim()} title={title} style={style}>
    <input
      type="checkbox"
      checked={!!checked}
      disabled={disabled}
      onChange={(e) => onChange && onChange(e.target.checked, e)}
    />
    {children != null ? <span>{children}</span> : null}
  </label>
);

/** Badge de severidad de un hallazgo (crítica, alta, media, baja, info). */
export const SeverityBadge = ({ severity }) => (
  <Badge
    variant={SEVERITY_VARIANT[severity] || 'neutral'}
    className={`fx-sev fx-sev--${SEVERITY_LABEL[severity] ? severity : 'info'}`}
  >
    {SEVERITY_LABEL[severity] || severity}
  </Badge>
);

/** Badge del riesgo global de un caso (crítico … sin hallazgos). */
export const RiskBadge = ({ risk }) => (
  <Badge
    variant={SEVERITY_VARIANT[risk] || 'neutral'}
    className={`fx-sev fx-sev--${RISK_LABEL[risk] ? risk : 'info'}`}
  >
    {RISK_LABEL[risk] || risk}
  </Badge>
);
