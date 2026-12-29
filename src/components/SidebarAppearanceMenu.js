import React, { useEffect, useMemo, useRef, useState } from 'react';
import { OverlayPanel } from 'primereact/overlaypanel';
import { treeThemes, treeThemeOptions } from '../themes/tree-themes';
import {
  iconThemes,
  iconThemeMeta,
  visibleIconThemeMeta,
  ensureIconTheme,
  preloadIconThemes,
  onIconThemeLoaded
} from '../themes/icon-themes';
import {
  sessionActionIconThemes,
  sessionActionIconThemeMeta,
  visibleSessionActionIconThemeMeta,
  ensureSessionActionIconTheme,
  preloadSessionActionIconThemes,
  onSessionActionIconThemeLoaded
} from '../themes/session-action-icons';
import IconColorControls from './settings/tabs/appearance/IconColorControls';
import { canonicalVisibleIconThemeId, visibleIconThemeLabel } from '../utils/iconThemeColor';
import { applySurfaceTint, getTintedSessionActionIcons } from './sidebar/tintIconSvg';
import { useIconColorTick } from '../hooks/useIconColorTick';
import SidebarLayoutMiniPreview from './sidebar/SidebarLayoutMiniPreview';
import SidebarTreeLivePreview from './sidebar/SidebarTreeLivePreview';
import { useTranslation } from '../i18n/hooks/useTranslation';
import '../styles/components/tree-themes.css';
import '../styles/components/sidebar-appearance-panel.css';

const TB_ICON = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '16px',
  height: '16px'
};

const TREE_THEME_ICON = {
  default: 'pi pi-folder',
  minimal: 'pi pi-minus',
  connected: 'pi pi-share-alt',
  compact: 'pi pi-align-justify',
  neon: 'pi pi-bolt',
  cyber: 'pi pi-code',
  circuit: 'pi pi-share-alt',
  terminal: 'pi pi-desktop',
  modern: 'pi pi-objects-column',
  dotted: 'pi pi-ellipsis-v',
  matrix: 'pi pi-microsoft',
  cursor: 'pi pi-folder',
  cursorCompact: 'pi pi-folder'
};

function uniqueGroups(meta) {
  const seen = new Set();
  const groups = [];
  meta.forEach((item) => {
    if (!item.group || seen.has(item.group)) return;
    seen.add(item.group);
    groups.push(item.group);
  });
  return groups;
}

function matchesQuery(text, query) {
  if (!query) return true;
  return String(text || '').toLowerCase().includes(query);
}

const SidebarAppearanceMenu = ({
  treeTheme,
  setTreeTheme,
  iconTheme = 'nord',
  setIconTheme,
  sectionLabel,
  hasSectionOverride = false,
  onResetSection,
  sessionActionIconTheme = 'modern',
  setSessionActionIconTheme,
  explorerFontColor,
  setExplorerFontColor,
  layouts = null,
  layout = null,
  onSelectLayout,
  tooltip,
  panelId = 'sidebar_appearance_panel',
  overlayZIndex = 10001,
}) => {
  const { t } = useTranslation('home');
  const resolvedTooltip = tooltip || t('appearance.treeAppearance');
  const panelRef = useRef(null);
  const hasLayouts = Array.isArray(layouts) && layouts.length > 0;
  const [mainTab, setMainTab] = useState(() => (hasLayouts ? 'vista' : 'estilo'));
  const [picker, setPicker] = useState(null); // 'tree' | 'treeIcons' | 'actionIcons' | null
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [iconPackTick, setIconPackTick] = useState(0);
  const [actionPackTick, setActionPackTick] = useState(0);
  const iconColorTick = useIconColorTick();
  void iconColorTick;
  const themeIcons = getTintedSessionActionIcons(sessionActionIconThemes, sessionActionIconTheme || 'modern');

  useEffect(() => {
    ensureSessionActionIconTheme(sessionActionIconTheme);
  }, [sessionActionIconTheme]);

  useEffect(() => {
    ensureIconTheme(iconTheme);
  }, [iconTheme]);

  useEffect(() => {
    if (picker !== 'treeIcons') return undefined;
    preloadIconThemes();
    return onIconThemeLoaded(() => setIconPackTick((v) => v + 1));
  }, [picker]);
  void iconPackTick;

  useEffect(() => {
    if (picker !== 'actionIcons') return undefined;
    preloadSessionActionIconThemes();
    return onSessionActionIconThemeLoaded(() => setActionPackTick((v) => v + 1));
  }, [picker]);
  void actionPackTick;

  useEffect(() => {
    if (!hasLayouts && mainTab === 'vista') setMainTab('estilo');
  }, [hasLayouts, mainTab]);

  const openPicker = (id) => {
    setSearch('');
    setGroupFilter('all');
    setPicker(id);
  };

  const closePicker = () => {
    setPicker(null);
    setSearch('');
    setGroupFilter('all');
  };

  const treeThemeLabel = treeThemes[treeTheme]?.name || treeTheme || '—';
  const visibleIconTheme = canonicalVisibleIconThemeId(iconTheme, { surface: 'sidebar' });
  const visibleActionTheme = canonicalVisibleIconThemeId(sessionActionIconTheme, { surface: 'action' });
  const iconThemeLabel = visibleIconThemeLabel(iconTheme, iconThemeMeta, 'sidebar');
  const actionThemeLabel = visibleIconThemeLabel(sessionActionIconTheme, sessionActionIconThemeMeta, 'action');
  const folderThumb = applySurfaceTint(iconThemes[iconTheme]?.icons?.folder, 'sidebar', iconTheme);
  const actionThumb = themeIcons?.newConnection;

  const iconGroups = useMemo(() => uniqueGroups(visibleIconThemeMeta), []);
  const actionGroups = useMemo(() => uniqueGroups(visibleSessionActionIconThemeMeta), []);

  const filteredTreeThemes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return treeThemeOptions.filter((opt) => {
      const theme = treeThemes[opt.value] || {};
      return matchesQuery(opt.label, q) || matchesQuery(theme.description, q);
    });
  }, [search]);

  const filteredIconThemes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleIconThemeMeta.filter((item) => {
      if (groupFilter !== 'all' && item.group !== groupFilter) return false;
      return matchesQuery(item.name, q) || matchesQuery(item.group, q);
    });
  }, [search, groupFilter]);

  const filteredActionThemes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleSessionActionIconThemeMeta.filter((item) => {
      if (groupFilter !== 'all' && item.group !== groupFilter) return false;
      return matchesQuery(item.name, q) || matchesQuery(item.description, q) || matchesQuery(item.group, q);
    });
  }, [search, groupFilter]);

  const pickerTitle = picker === 'tree'
    ? t('appearance.treeTheme')
    : picker === 'treeIcons'
      ? t('appearance.treeIcons')
      : picker === 'actionIcons'
        ? t('appearance.barIcons')
        : '';

  const pickerGroups = picker === 'treeIcons' ? iconGroups : picker === 'actionIcons' ? actionGroups : [];

  const renderPickerList = () => {
    if (picker === 'tree') {
      return filteredTreeThemes.map((opt) => {
        const theme = treeThemes[opt.value] || {};
        const isActive = treeTheme === opt.value;
        const iconClass = TREE_THEME_ICON[opt.value]
          || (String(opt.value).includes('Compact') ? 'pi pi-compress' : 'pi pi-folder');
        return (
          <button
            key={opt.value}
            type="button"
            className={`sap-picker-row${isActive ? ' is-active' : ''}`}
            title={theme.description || opt.label}
            onClick={() => setTreeTheme?.(opt.value)}
          >
            <span className="sap-picker-thumb">
              <i className={iconClass} />
            </span>
            <span className="sap-picker-name">{opt.label}</span>
            {isActive && <i className="pi pi-check sap-picker-check" aria-hidden="true" />}
          </button>
        );
      });
    }

    if (picker === 'treeIcons') {
      return filteredIconThemes.map(({ id, name }) => {
        const theme = iconThemes[id];
        const isActive = String(visibleIconTheme || 'nord').toLowerCase() === id.toLowerCase();
        const previewIcon = applySurfaceTint(theme?.icons?.folder, 'sidebar', id);
        return (
          <button
            key={id}
            type="button"
            className={`sap-picker-row${isActive ? ' is-active' : ''}`}
            title={name}
            onClick={() => {
              ensureIconTheme(id);
              setIconTheme?.(id);
            }}
          >
            <span className="sap-picker-thumb">
              {previewIcon || <i className="pi pi-folder" />}
            </span>
            <span className="sap-picker-name">{name}</span>
            {isActive && <i className="pi pi-check sap-picker-check" aria-hidden="true" />}
          </button>
        );
      });
    }

    if (picker === 'actionIcons') {
      return filteredActionThemes.map(({ id, name, description }) => {
        const themeIconsForRow = getTintedSessionActionIcons(sessionActionIconThemes, id);
        const isActive = visibleActionTheme === id;
        return (
          <button
            key={id}
            type="button"
            className={`sap-picker-row${isActive ? ' is-active' : ''}`}
            title={description || name}
            onClick={() => {
              ensureSessionActionIconTheme(id);
              setSessionActionIconTheme?.(id);
            }}
          >
            <span className="sap-picker-thumb">
              {themeIconsForRow?.newConnection || <i className="pi pi-plus-circle" />}
            </span>
            <span className="sap-picker-name">{name}</span>
            {isActive && <i className="pi pi-check sap-picker-check" aria-hidden="true" />}
          </button>
        );
      });
    }

    return null;
  };

  return (
    <>
      <button
        type="button"
        className="sidebar-panel-toolbar-btn sidebar-panel-toolbar-btn--appearance"
        onClick={(e) => panelRef.current?.toggle(e)}
        title={resolvedTooltip}
        aria-label={resolvedTooltip}
      >
        <span style={TB_ICON}>
          {themeIcons?.settings ?? <i className="pi pi-cog" style={{ fontSize: '1rem' }} />}
        </span>
      </button>

      <OverlayPanel
        ref={panelRef}
        id={panelId}
        style={{
          width: '320px',
          zIndex: overlayZIndex,
          marginTop: '5px'
        }}
        className="app-surface app-surface-lg glass-panel tree-theme-overlay-fix sap-overlay"
        appendTo={document.body}
        onHide={() => {
          // Mantener tab Vista/Estilo; solo salir del picker
          closePicker();
        }}
      >
        <div className="sap-panel">
          {picker ? (
            <div className="sap-picker">
              <div className="sap-picker-head">
                <button
                  type="button"
                  className="sap-icon-btn"
                  onClick={closePicker}
                  title={t('appearance.back')}
                  aria-label={t('appearance.back')}
                >
                  <i className="pi pi-arrow-left" />
                </button>
                <span className="sap-picker-title">{pickerTitle}</span>
              </div>
              <div className="sap-search-wrap">
                <i className="pi pi-search" aria-hidden="true" />
                <input
                  type="search"
                  className="sap-search"
                  placeholder={t('appearance.search')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  autoFocus
                />
                {search && (
                  <button
                    type="button"
                    className="sap-icon-btn sap-icon-btn--tiny"
                    onClick={() => setSearch('')}
                    aria-label={t('appearance.clearSearch')}
                  >
                    <i className="pi pi-times" />
                  </button>
                )}
              </div>
              {pickerGroups.length > 0 && (
                <div className="sap-chips" role="tablist" aria-label={t('appearance.group')}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={groupFilter === 'all'}
                    className={`sap-chip${groupFilter === 'all' ? ' is-active' : ''}`}
                    onClick={() => setGroupFilter('all')}
                  >
                    {t('appearance.all')}
                  </button>
                  {pickerGroups.map((group) => (
                    <button
                      key={group}
                      type="button"
                      role="tab"
                      aria-selected={groupFilter === group}
                      className={`sap-chip${groupFilter === group ? ' is-active' : ''}`}
                      onClick={() => setGroupFilter(group)}
                    >
                      {group}
                    </button>
                  ))}
                </div>
              )}
              {picker === 'tree' && (
                <SidebarTreeLivePreview
                  treeTheme={treeTheme}
                  iconTheme={iconTheme}
                  fontColor={explorerFontColor}
                />
              )}
              <div className="sap-picker-list">
                {renderPickerList()}
                {(picker === 'tree' ? filteredTreeThemes
                  : picker === 'treeIcons' ? filteredIconThemes
                    : filteredActionThemes).length === 0 && (
                  <div className="sap-empty">{t('appearance.noResults')}</div>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="sap-head">
                <div className="sap-head-left">
                  <i className="pi pi-palette" aria-hidden="true" />
                  <span className="sap-title">{sectionLabel || t('appearance.sidebar')}</span>
                </div>
                {hasSectionOverride && onResetSection && (
                  <button
                    type="button"
                    className="sap-reset"
                    onClick={onResetSection}
                    title={t('appearance.useGeneralTheme')}
                  >
                    <i className="pi pi-refresh" aria-hidden="true" />
                    {t('appearance.general')}
                  </button>
                )}
              </div>

              {hasLayouts && (
                <div className="sap-tabs" role="tablist" aria-label={t('appearance.section')}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mainTab === 'vista'}
                    className={`sap-tab${mainTab === 'vista' ? ' is-active' : ''}`}
                    onClick={() => setMainTab('vista')}
                  >
                    {t('appearance.view')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mainTab === 'estilo'}
                    className={`sap-tab${mainTab === 'estilo' ? ' is-active' : ''}`}
                    onClick={() => setMainTab('estilo')}
                  >
                    {t('appearance.style')}
                  </button>
                </div>
              )}

              {(!hasLayouts || mainTab === 'vista') && hasLayouts && (
                <div className="sap-vista" role="radiogroup" aria-label={t('appearance.view')}>
                  <div className="sap-layout-grid">
                    {layouts.map((item) => {
                      const active = layout === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`sap-layout-cell${active ? ' is-active' : ''}`}
                          title={item.description || item.name}
                          onClick={() => onSelectLayout?.(item.id)}
                        >
                          <SidebarLayoutMiniPreview variant={item.preview || item.id} />
                          <span className="sap-layout-name">{item.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {(!hasLayouts || mainTab === 'estilo') && (
                <div className="sap-estilo">
                  <SidebarTreeLivePreview
                    treeTheme={treeTheme}
                    iconTheme={iconTheme}
                    fontColor={explorerFontColor}
                  />

                  <div className="sap-value-group">
                    <button type="button" className="sap-value-row" onClick={() => openPicker('tree')}>
                      <span className="sap-value-label">{t('appearance.treeTheme')}</span>
                      <span className="sap-value-current">{treeThemeLabel}</span>
                      <i className="pi pi-chevron-right sap-value-chevron" aria-hidden="true" />
                    </button>
                    <button type="button" className="sap-value-row" onClick={() => openPicker('treeIcons')}>
                      <span className="sap-value-label">{t('appearance.treeIcons')}</span>
                      <span className="sap-value-current">
                        <span className="sap-value-thumb">{folderThumb || <i className="pi pi-folder" />}</span>
                        {iconThemeLabel}
                      </span>
                      <i className="pi pi-chevron-right sap-value-chevron" aria-hidden="true" />
                    </button>
                    <IconColorControls surface="sidebar" compact />
                    <button type="button" className="sap-value-row" onClick={() => openPicker('actionIcons')}>
                      <span className="sap-value-label">{t('appearance.barGlobal')}</span>
                      <span className="sap-value-current">
                        <span className="sap-value-thumb">{actionThumb || <i className="pi pi-plus-circle" />}</span>
                        {actionThemeLabel}
                      </span>
                      <i className="pi pi-chevron-right sap-value-chevron" aria-hidden="true" />
                    </button>
                    <IconColorControls surface="action" compact />
                    <div className="sap-value-row sap-value-row--static">
                      <span className="sap-value-label">{t('appearance.color')}</span>
                      <span className="sap-color-controls">
                        <label
                          className="sap-swatch"
                          title={t('appearance.textColor')}
                          style={{ background: explorerFontColor || '#a9b1d6' }}
                        >
                          <input
                            type="color"
                            value={explorerFontColor || '#a9b1d6'}
                            onChange={(e) => setExplorerFontColor?.(e.target.value)}
                          />
                        </label>
                        <input
                          type="text"
                          className="sap-hex"
                          value={explorerFontColor || ''}
                          placeholder={t('appearance.auto')}
                          onChange={(e) => setExplorerFontColor?.(e.target.value)}
                        />
                        {explorerFontColor && (
                          <button
                            type="button"
                            className="sap-icon-btn sap-icon-btn--tiny"
                            onClick={() => setExplorerFontColor?.('')}
                            title={t('appearance.resetColor')}
                            aria-label={t('appearance.resetColor')}
                          >
                            <i className="pi pi-times" />
                          </button>
                        )}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="sap-link-btn"
                    onClick={(event) => {
                      window.dispatchEvent(new CustomEvent('open-appearance-quick-panel', {
                        detail: { anchor: event.currentTarget, section: 'ui', chip: 'typography' }
                      }));
                    }}
                  >
                    <i className="pi pi-pencil" aria-hidden="true" />
                    {t('appearance.typography')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </OverlayPanel>
    </>
  );
};

export default SidebarAppearanceMenu;
