import React from 'react';
import Icon from './Icon';
import '../../styles/components/ui/controls.css';

/**
 * Etiqueta de estado discreta.
 * Variantes: neutral | accent | success | warning | danger
 */
const Badge = ({
  children,
  variant = 'neutral',
  dot = false,
  icon,
  className = ''
}) => (
  <span className={`nt-badge ${variant !== 'neutral' ? `nt-badge--${variant}` : ''} ${className}`.trim()}>
    {dot ? <span className="nt-badge__dot" /> : null}
    {icon ? <Icon name={icon} size={12} /> : null}
    <span>{children}</span>
  </span>
);

export default Badge;
