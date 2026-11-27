import React from 'react';
import Icon from './Icon';
import '../../styles/components/ui/controls.css';

/**
 * Botón unificado de NodeTerm.
 * Variantes: primary | secondary | ghost | danger
 * Tamaños: sm | md
 */
const Button = ({
  children,
  variant = 'secondary',
  size = 'md',
  icon,
  iconRight,
  iconOnly = false,
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  title,
  ariaLabel,
  onClick,
  style,
  ...rest
}) => {
  const iconSize = size === 'sm' ? 14 : 15;
  const classes = [
    'nt-btn',
    `nt-btn--${variant}`,
    size === 'sm' ? 'nt-btn--sm' : '',
    iconOnly ? 'nt-btn--icon' : '',
    className
  ].filter(Boolean).join(' ');

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      onClick={onClick}
      title={title}
      aria-label={ariaLabel || title}
      style={style}
      {...rest}
    >
      {loading ? (
        <Icon name="LoaderCircle" size={iconSize} className="nt-btn__spinner" />
      ) : icon ? (
        <Icon name={icon} size={iconSize} />
      ) : null}
      {!iconOnly && children ? <span>{children}</span> : null}
      {!iconOnly && iconRight && !loading ? <Icon name={iconRight} size={iconSize} /> : null}
    </button>
  );
};

export default Button;
