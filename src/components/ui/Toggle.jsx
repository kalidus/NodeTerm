import React from 'react';
import '../../styles/components/ui/controls.css';

/**
 * Interruptor accesible estándar (role="switch").
 * Sustituye la mezcla de Checkbox, InputSwitch y switches manuales.
 */
const Toggle = ({
  id,
  checked = false,
  onChange,
  disabled = false,
  ariaLabel,
  className = ''
}) => {
  const handleClick = (e) => {
    e.stopPropagation();
    if (!disabled && onChange) {
      onChange(!checked, e);
    }
  };

  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={handleClick}
      className={`nt-toggle ${checked ? 'is-checked' : ''} ${className}`.trim()}
    >
      <span className="nt-toggle__thumb" />
    </button>
  );
};

export default Toggle;
