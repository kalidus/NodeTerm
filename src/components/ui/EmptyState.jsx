import React from 'react';
import Icon from './Icon';
import '../../styles/components/ui/feedback.css';

/**
 * Estado vacío diseñado y consistente para paneles laterales y vistas principales.
 */
const EmptyState = ({
  icon = 'Inbox',
  title,
  description,
  actionLabel,
  actionIcon,
  onAction,
  secondaryLabel,
  onSecondaryAction,
  compact = false,
  surface = 'content',
  className = '',
  style
}) => {
  const classes = [
    'nt-empty-state',
    surface === 'sidebar' ? 'nt-empty-state--sidebar' : '',
    compact ? 'nt-empty-state--compact' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={style}>
      {icon && (
        <div className="nt-empty-state__icon-box" aria-hidden="true">
          <Icon name={icon} size={compact ? 17 : 20} />
        </div>
      )}
      {title && <h4 className="nt-empty-state__title">{title}</h4>}
      {description && <p className="nt-empty-state__desc">{description}</p>}
      {(actionLabel || secondaryLabel) && (
        <div className="nt-empty-state__actions">
          {actionLabel && onAction && (
            <button
              type="button"
              className="nt-empty-state__btn nt-empty-state__btn--primary"
              onClick={onAction}
            >
              {actionIcon && <Icon name={actionIcon} size={13} />}
              <span>{actionLabel}</span>
            </button>
          )}
          {secondaryLabel && onSecondaryAction && (
            <button
              type="button"
              className="nt-empty-state__btn nt-empty-state__btn--secondary"
              onClick={onSecondaryAction}
            >
              <span>{secondaryLabel}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default EmptyState;
