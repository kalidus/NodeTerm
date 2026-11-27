import React, { useState, useEffect, useCallback, useRef } from 'react';
import Icon from './Icon';
import '../../styles/components/ui/settings-page.css';

const SAVED_EVENT = 'nodeterm-setting-saved';

/**
 * Dispara el indicador discreto "✓ Guardado" en la cabecera de SettingsPage.
 */
export function notifySettingSaved() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SAVED_EVENT));
  }
}

/**
 * Hook para gestionar el estado temporal de confirmación "✓ Guardado".
 */
export function useSavedFeedback(duration = 1800) {
  const [saved, setSaved] = useState(false);
  const timerRef = useRef(null);

  const triggerSaved = useCallback(() => {
    setSaved(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setSaved(false);
      timerRef.current = null;
    }, duration);
  }, [duration]);

  useEffect(() => {
    const onSaved = () => triggerSaved();
    window.addEventListener(SAVED_EVENT, onSaved);
    return () => {
      window.removeEventListener(SAVED_EVENT, onSaved);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [triggerSaved]);

  return [saved, triggerSaved];
}

/**
 * Página estándar de Ajustes (cabecera + secciones apiladas).
 */
export const SettingsPage = ({
  title,
  description,
  headerRight,
  savedLabel = 'Guardado',
  showSavedIndicator = true,
  wide = false,
  className = '',
  children
}) => {
  const [saved] = useSavedFeedback();

  return (
    <div className={`nt-settings-page ${wide ? 'nt-settings-page--wide' : ''} ${className}`.trim()}>
      <div className="nt-settings-page__inner">
        {(title || description || headerRight) && (
          <header className="nt-settings-page__header">
            <div className="nt-settings-page__heading">
              {title ? <h2 className="nt-settings-page__title">{title}</h2> : null}
              {description ? <p className="nt-settings-page__description">{description}</p> : null}
            </div>
            <div className="nt-settings-page__header-actions">
              {showSavedIndicator && (
                <span className={`nt-saved-pill ${saved ? 'is-visible' : ''}`} aria-live="polite">
                  <Icon name="Check" size={13} />
                  <span>{savedLabel}</span>
                </span>
              )}
              {headerRight}
            </div>
          </header>
        )}
        {children}
      </div>
    </div>
  );
};

/**
 * Sección agrupada de ajustes con tarjeta limpia de borde 1px.
 */
export const SettingsSection = ({
  title,
  description,
  action,
  disabled = false,
  padded = false,
  className = '',
  children
}) => (
  <section
    className={`nt-settings-section ${disabled ? 'nt-settings-section--disabled' : ''} ${className}`.trim()}
    aria-disabled={disabled || undefined}
  >
    {(title || description || action) && (
      <div className="nt-settings-section__head">
        <div className="nt-settings-section__head-text">
          {title ? <h3 className="nt-settings-section__title">{title}</h3> : null}
          {description ? <p className="nt-settings-section__description">{description}</p> : null}
        </div>
        {action ? <div>{action}</div> : null}
      </div>
    )}
    <div className="nt-settings-section__card">
      {padded ? <div className="nt-settings-section__body">{children}</div> : children}
    </div>
  </section>
);

/**
 * Fila estándar de ajuste: etiqueta + descripción a la izquierda,
 * indicador opcional de "modificado" + botón "Restablecer", y control a la derecha.
 */
export const SettingRow = ({
  icon,
  label,
  htmlFor,
  badge,
  description,
  hint,
  control,
  modified = false,
  onReset,
  resetTitle = 'Restablecer valor por defecto',
  onRowClick,
  align = 'center',
  children,
  className = ''
}) => {
  const classes = [
    'nt-setting-row',
    !icon ? 'nt-setting-row--no-icon' : '',
    onRowClick ? 'nt-setting-row--clickable' : '',
    align === 'start' ? 'nt-setting-row--align-start' : '',
    modified ? 'is-modified' : '',
    className
  ].filter(Boolean).join(' ');

  return (
    <div className={classes} onClick={onRowClick}>
      <div className="nt-setting-row__main">
        <div className="nt-setting-row__info">
          {icon ? <Icon name={icon} size={16} className="nt-setting-row__icon" /> : null}
          <div className="nt-setting-row__text">
            <div className="nt-setting-row__label-line">
              {htmlFor ? (
                <label htmlFor={htmlFor} className="nt-setting-row__label">{label}</label>
              ) : (
                <span className="nt-setting-row__label">{label}</span>
              )}
              {badge}
            </div>
            {description ? <p className="nt-setting-row__description">{description}</p> : null}
            {hint ? <p className="nt-setting-row__hint">{hint}</p> : null}
          </div>
        </div>
        {(control || (modified && onReset)) && (
          <div className="nt-setting-row__control" onClick={(e) => e.stopPropagation()}>
            {modified && onReset ? (
              <button
                type="button"
                className="nt-setting-row__reset"
                onClick={onReset}
                title={resetTitle}
                aria-label={resetTitle}
              >
                <Icon name="RotateCcw" size={14} />
              </button>
            ) : null}
            {control}
          </div>
        )}
      </div>
      {children ? (
        <div className="nt-setting-row__body" onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      ) : null}
    </div>
  );
};

export default SettingsPage;
