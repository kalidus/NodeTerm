import React from 'react';
import Toggle from '../../ui/Toggle';
import Icon from '../../ui/Icon';

/** Campo con etiqueta. `grow` permite que ocupe el espacio libre de la barra. */
export const ToolField = ({ label, hint, grow = false, wide = false, width, children, className = '', style }) => (
  <label
    className={`nt-field ${grow ? 'nt-field--grow' : ''} ${wide ? 'nt-field--wide' : ''} ${className}`.trim()}
    style={{ ...(width ? { width, flex: '0 0 auto' } : null), ...style }}
  >
    {label ? <span className="nt-field__label">{label}</span> : null}
    {children}
    {hint ? <span className="nt-field__hint">{hint}</span> : null}
  </label>
);

export const ToolInput = React.forwardRef(({ value, onChange, mono = false, error = false, className = '', onEnter, onKeyDown, ...rest }, ref) => (
  <input
    ref={ref}
    className={`nt-input ${mono ? 'nt-input--mono' : ''} ${error ? 'nt-input--error' : ''} ${className}`.trim()}
    value={value ?? ''}
    onChange={(e) => onChange && onChange(e.target.value, e)}
    onKeyDown={(e) => {
      if (onKeyDown) onKeyDown(e);
      if (onEnter && e.key === 'Enter' && !e.shiftKey) onEnter(e);
    }}
    spellCheck={false}
    autoComplete="off"
    {...rest}
  />
));
ToolInput.displayName = 'ToolInput';

/** Número: entrega `number | null` a onChange. */
export const ToolNumber = ({ value, onChange, min, max, step = 1, className = '', ...rest }) => (
  <input
    type="number"
    className={`nt-input ${className}`.trim()}
    value={value ?? ''}
    min={min}
    max={max}
    step={step}
    onChange={(e) => {
      const raw = e.target.value;
      if (raw === '') return onChange && onChange(null);
      const num = Number(raw);
      onChange && onChange(Number.isFinite(num) ? num : null);
    }}
    {...rest}
  />
);

export const ToolTextarea = ({ value, onChange, mono = false, rows = 3, className = '', ...rest }) => (
  <textarea
    className={`nt-textarea ${mono ? 'nt-textarea--mono' : ''} ${className}`.trim()}
    value={value ?? ''}
    rows={rows}
    onChange={(e) => onChange && onChange(e.target.value, e)}
    spellCheck={false}
    {...rest}
  />
);

/** Select nativo: options = [{ label, value }]; conserva el tipo original del valor. */
export const ToolSelect = ({ value, onChange, options = [], className = '', ...rest }) => (
  <select
    className={`nt-select ${className}`.trim()}
    value={String(value ?? '')}
    onChange={(e) => {
      const match = options.find((opt) => String(opt.value) === e.target.value);
      onChange && onChange(match ? match.value : e.target.value);
    }}
    {...rest}
  >
    {options.map((opt) => (
      <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
    ))}
  </select>
);

/** Interruptor con etiqueta (sobre ui/Toggle). */
export const ToolSwitch = ({ checked, onChange, label, hint, disabled = false }) => (
  <div
    className="nt-switch-row"
    onClick={() => !disabled && onChange && onChange(!checked)}
    role="presentation"
  >
    <Toggle checked={!!checked} onChange={(next) => onChange && onChange(next)} disabled={disabled} ariaLabel={label} />
    <span className="nt-switch-row__text">
      <span className="nt-switch-row__label">{label}</span>
      {hint ? <span className="nt-switch-row__hint">{hint}</span> : null}
    </span>
  </div>
);
ToolSwitch.displayName = 'ToolSwitch';

/** Grupo de interruptores a ancho completo dentro de ToolAdvanced. */
export const ToolSwitchGroup = ({ children, className = '' }) => (
  <div className={`nt-adv__switches ${className}`.trim()}>{children}</div>
);
ToolSwitchGroup.displayName = 'ToolSwitchGroup';

/** Control segmentado: items = [{ id, label, icon? }]. */
export const ToolSegmented = ({ items, value, onChange, className = '' }) => (
  <div className={`nt-segmented ${className}`.trim()} role="tablist">
    {items.map((item) => (
      <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={item.id === value}
        className={`nt-segmented__btn ${item.id === value ? 'is-active' : ''}`}
        onClick={() => onChange(item.id)}
      >
        {item.icon ? <Icon name={item.icon} size={13} /> : null}
        {item.label}
      </button>
    ))}
  </div>
);

/** Barra de vistas de una suite (sustituye a ToolViewSwitch). */
export const ToolViews = ({ views, value, onChange }) => (
  <div className="nt-tool__views">
    <ToolSegmented items={views} value={value} onChange={onChange} />
  </div>
);
