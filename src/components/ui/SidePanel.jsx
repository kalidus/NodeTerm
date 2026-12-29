import React, { useId } from 'react';
import Icon from './Icon';
import { buildSidebarFontStack } from '../../utils/sidebarFontStack';
import '../../styles/components/ui/side-panel.css';
import { useTranslation } from '../../i18n/hooks/useTranslation';

/**
 * SidePanel — primitiva común para las listas de navegación de la barra
 * lateral (Opciones, Herramientas y, progresivamente, el resto).
 *
 * Estructura:
 *   <SidePanel search={…}>
 *     <NavSection title="Personalización">
 *       <NavItem icon="Settings" label="General" active onClick={…} />
 *       <NavGroup icon="Palette" label="Apariencia" expanded onToggle={…}>
 *         <NavItem … />
 *       </NavGroup>
 *     </NavSection>
 *   </SidePanel>
 *
 * Tipografía y tamaño heredan de la fuente de interfaz elegida por el
 * usuario (fontFamily / fontSize); todo lo demás sale de los tokens --nt-*.
 */

export const SidePanel = ({
  children,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  fontSize,
  fontFamily,
  textColor,
  emptyText,
  isEmpty = false,
  className = '',
  ariaLabel
}) => {
  const { t } = useTranslation('home');
  const resolvedPlaceholder = searchPlaceholder || t('sidePanel.search');
  const style = {};
  if (fontSize) style['--nt-panel-font-size'] = `${fontSize}px`;
  if (fontFamily) style['--nt-panel-font-family'] = buildSidebarFontStack(fontFamily);
  if (textColor) style['--nt-color-text'] = textColor;

  return (
    <nav className={`nt-sidepanel ${className}`} style={style} aria-label={ariaLabel}>
      {typeof onSearchChange === 'function' && (
        <div className="nt-sidepanel__search">
          <Icon name="Search" className="nt-sidepanel__search-icon" />
          <input
            type="text"
            className="nt-sidepanel__search-input"
            value={searchValue || ''}
            placeholder={resolvedPlaceholder}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchValue) {
                e.stopPropagation();
                onSearchChange('');
              }
            }}
            spellCheck={false}
            aria-label={resolvedPlaceholder}
          />
          {searchValue ? (
            <button
              type="button"
              className="nt-sidepanel__search-clear"
              onClick={() => onSearchChange('')}
              aria-label={t('sidePanel.clearSearch')}
              title={t('sidePanel.clearSearch')}
            >
              <Icon name="X" size={14} />
            </button>
          ) : null}
        </div>
      )}
      <div className="nt-sidepanel__scroll">
        {isEmpty ? (
          <div className="nt-sidepanel__empty">
            <Icon name="Search" size={20} />
            <span>{emptyText || t('sidePanel.noResults')}</span>
          </div>
        ) : (
          children
        )}
      </div>
    </nav>
  );
};

export const NavSection = ({ title, children, collapsible = false, expanded = true, onToggle }) => {
  const id = useId();
  const isOpen = !collapsible || expanded;

  return (
    <section className="nt-navsection" aria-labelledby={title ? id : undefined}>
      {title ? (
        collapsible ? (
          <button
            type="button"
            id={id}
            className="nt-navsection__title nt-navsection__title--button"
            onClick={onToggle}
            aria-expanded={isOpen}
          >
            <Icon
              name="ChevronRight"
              size={12}
              className={`nt-navsection__chevron ${isOpen ? 'is-open' : ''}`}
            />
            <span>{title}</span>
          </button>
        ) : (
          <div id={id} className="nt-navsection__title">
            <span>{title}</span>
          </div>
        )
      ) : null}
      {isOpen ? <div className="nt-navsection__items">{children}</div> : null}
    </section>
  );
};

export const NavItem = ({
  icon,
  label,
  description,
  active = false,
  nested = false,
  onClick,
  onDoubleClick,
  title,
  trailing
}) => (
  <button
    type="button"
    className={[
      'nt-navitem',
      active ? 'is-active' : '',
      nested ? 'is-nested' : '',
      description ? 'has-description' : ''
    ].filter(Boolean).join(' ')}
    onClick={onClick}
    onDoubleClick={onDoubleClick}
    title={title ?? (description ? `${label} — ${description}` : label)}
    aria-current={active ? 'page' : undefined}
  >
    {icon ? <Icon name={icon} className="nt-navitem__icon" /> : <span className="nt-navitem__icon-spacer" />}
    <span className="nt-navitem__text">
      <span className="nt-navitem__label">{label}</span>
      {description ? <span className="nt-navitem__description">{description}</span> : null}
    </span>
    {trailing ? <span className="nt-navitem__trailing">{trailing}</span> : null}
  </button>
);

export const NavGroup = ({ icon, label, expanded = false, onToggle, active = false, children }) => (
  <div className={`nt-navgroup ${expanded ? 'is-open' : ''}`}>
    <button
      type="button"
      className={`nt-navitem nt-navgroup__header ${active && !expanded ? 'is-active-within' : ''}`}
      onClick={onToggle}
      aria-expanded={expanded}
      title={label}
    >
      {icon ? <Icon name={icon} className="nt-navitem__icon" /> : <span className="nt-navitem__icon-spacer" />}
      <span className="nt-navitem__text">
        <span className="nt-navitem__label">{label}</span>
      </span>
      <Icon name="ChevronRight" size={14} className={`nt-navgroup__chevron ${expanded ? 'is-open' : ''}`} />
    </button>
    {expanded ? <div className="nt-navgroup__children">{children}</div> : null}
  </div>
);

export default SidePanel;
