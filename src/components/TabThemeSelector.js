import React, { useState, useEffect, useMemo } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { themeManager } from '../utils/themeManager';
import { applyTabTheme, applyTabLayout, getTabLayoutList, tabThemes, getTabThemePreview, getLocalizedTabTheme } from '../utils/tabThemeLoader';
import { useTranslation } from '../i18n/hooks/useTranslation';
import {
  SettingsPage,
  SettingsSection,
  SettingRow,
  notifySettingSaved
} from './ui/SettingsPage';
import Toggle from './ui/Toggle';
import Badge from './ui/Badge';
import Icon from './ui/Icon';
import '../styles/components/ui/theme-pickers.css';

const TAB_THEME_STORAGE_KEY = 'nodeterm_tab_theme';
const TAB_LAYOUT_STORAGE_KEY = 'nodeterm_tab_layout';
const REDUCED_MOTION_KEY = 'nodeterm_tab_reduced_motion';
const ANIM_SPEED_KEY = 'nodeterm_tab_anim_speed'; // 'slow' | 'normal' | 'fast' | 'turbo'

// Categorías propuestas y claves de nuevos temas
const NEW_FUTURISTIC_KEYS = [
  'scanlineBlue', 'tronBlue', 'ionStorm',
  'terminalStatic', 'terminalBlueStatic', 'terminalOrangeStatic',
  'neonAurora', 'quantumFlux', 'laserWave', 'prismTrail', 'hyperdrive',
  'neonOrbit', 'cyberGrid', 'pulseMagenta', 'neonLime',
  'steam', 'steamBlue', 'steamGreen',
  'futuristic', 'hologram', 'particleSystem', 'soundWave', 'dnaHelix',
  'cyberpunkPro', 'holoCyan', 'holoAmber', 'holoEmerald', 'holoCrimson', 'holoViolet', 'plasmaCore', 'synthwave80s', 'auroraGlass', 'stealthOps'
];

const NEW_PRO_KEYS = [
  'proSlate', 'proOcean', 'proForest', 'proIndigo', 'graphite', 'obsidianGlass',
  'azureGlass', 'slateGlass', 'sandstone', 'midnightBlue', 'elegantTaupe', 'mutedTeal'
];

const NEW_MINIMAL_KEYS = [
  'borderless', 'softTouch', 'roundedPill', 'macTabs', 'pastelCandy',
  'material', 'paperStack', 'fabric', 'watercolor',
  'vintageFilm', 'mechanical', 'minimalist', 'vintage',
  'origami', 'flatPills'
];

const NEW_ANIMATED_KEYS = [
  'auroraFlow', 'circuitFlow', 'meteorShower', 'parallaxGrid', 'rippleInk',
  'synthwave', 'cyberpunk', 'matrix', 'neonCity', 'galaxy',
  'cyberpunk2077', 'space', 'holographic',
  'terminal', 'terminalBlue', 'terminalOrange',
  'ocean', 'rainbow', 'plasma', 'hueShift'
];

const NEW_OTHERS_KEYS = [
  'fire',
  'retro80s', 'vhs', 'lavaLamp', 'neonPink',
  'magnetic', 'liquidMetal'
];

// Storage key para columnas
const COLS_PER_ROW_KEY = 'nodeterm_tab_themes_cols';

const FEATURED_TAB_KEYS = ['default', 'termius', 'vscode', 'minimalist', 'nord', 'dracula', 'proSlate', 'uiLight'];

const CATEGORIES = [
  { id: 'destacados', getKeys: () => FEATURED_TAB_KEYS.filter(k => tabThemes[k]) },
  { id: 'clasicos', getKeys: () => Object.keys(tabThemes).filter(k => ![...NEW_FUTURISTIC_KEYS, ...NEW_PRO_KEYS, ...NEW_MINIMAL_KEYS, ...NEW_ANIMATED_KEYS, ...NEW_OTHERS_KEYS].includes(k)) },
  { id: 'modernos', getKeys: () => NEW_PRO_KEYS.filter(k => tabThemes[k]) },
  { id: 'minimal', getKeys: () => NEW_MINIMAL_KEYS.filter(k => tabThemes[k]) },
  { id: 'futuristas', getKeys: () => NEW_FUTURISTIC_KEYS.filter(k => tabThemes[k]) },
  { id: 'animados', getKeys: () => NEW_ANIMATED_KEYS.filter(k => tabThemes[k]) },
  { id: 'otros', getKeys: () => NEW_OTHERS_KEYS.filter(k => tabThemes[k]) }
];

const TabThemeSelector = () => {
  const { t, locale } = useTranslation('settings');
  const [selectedTheme, setSelectedTheme] = useState('default');
  const [selectedLayout, setSelectedLayout] = useState(() => localStorage.getItem(TAB_LAYOUT_STORAGE_KEY) || 'default');
  const [, setCurrentUITheme] = useState('Light');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [animSpeed, setAnimSpeed] = useState('normal');
  const [selectedCategory, setSelectedCategory] = useState('destacados');
  const [searchQuery, setSearchQuery] = useState('');
  const [colsPerRow, setColsPerRow] = useState(() => {
    const saved = parseInt(localStorage.getItem(COLS_PER_ROW_KEY) || '3', 10);
    return [2, 3, 4].includes(saved) ? saved : 3;
  });
  const tabLayoutsList = useMemo(() => getTabLayoutList(), [locale]);
  const speedOptions = useMemo(() => ([
    { label: t('appearance.tabThemeUi.speed.slow'), value: 'slow' },
    { label: t('appearance.tabThemeUi.speed.normal'), value: 'normal' },
    { label: t('appearance.tabThemeUi.speed.fast'), value: 'fast' },
    { label: t('appearance.tabThemeUi.speed.turbo'), value: 'turbo' }
  ]), [t]);

  useEffect(() => {
    const savedTheme = localStorage.getItem(TAB_THEME_STORAGE_KEY) || 'default';
    setSelectedTheme(savedTheme);
    setSelectedLayout(localStorage.getItem(TAB_LAYOUT_STORAGE_KEY) || 'default');
    applyTabTheme(savedTheme);

    const currentTheme = themeManager.getCurrentTheme();
    if (currentTheme) setCurrentUITheme(currentTheme.name);

    const savedReduced = localStorage.getItem(REDUCED_MOTION_KEY);
    const initialReduced = savedReduced === 'true' || savedReduced === 'false'
      ? savedReduced === 'true'
      : Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    setReducedMotion(initialReduced);
    document.documentElement.setAttribute('data-tab-reduced-motion', initialReduced ? 'true' : 'false');

    const savedSpeed = localStorage.getItem(ANIM_SPEED_KEY) || 'normal';
    setAnimSpeed(savedSpeed);
    if (!document.documentElement.hasAttribute('data-tab-anim-speed')) {
      document.documentElement.setAttribute('data-tab-anim-speed', savedSpeed);
    }

    const onLayoutChanged = (ev) => {
      if (ev?.detail) setSelectedLayout(ev.detail);
    };
    window.addEventListener('tab-layout-changed', onLayoutChanged);
    return () => window.removeEventListener('tab-layout-changed', onLayoutChanged);
  }, []);

  useEffect(() => {
    const handleThemeChange = (event) => {
      const currentTheme = themeManager.getCurrentTheme();
      if (!currentTheme) return;

      setCurrentUITheme(currentTheme.name);

      const source = event?.detail?.source;
      // Preset/sync ya definen nodeterm_tab_theme: respetarlo y reaplicar.
      // Solo al cambiar el tema UI a mano (source=user / sin source) se vuelve a default.
      if (source === 'preset' || source === 'sync') {
        const savedTheme = localStorage.getItem(TAB_THEME_STORAGE_KEY) || 'default';
        setSelectedTheme(savedTheme);
        applyTabTheme(savedTheme);
        return;
      }

      if (selectedTheme !== 'default') {
        setSelectedTheme('default');
        localStorage.setItem(TAB_THEME_STORAGE_KEY, 'default');
      }
      applyTabTheme('default');
    };
    window.addEventListener('theme-changed', handleThemeChange);
    return () => window.removeEventListener('theme-changed', handleThemeChange);
  }, [selectedTheme]);

  useEffect(() => {
    const handleTabThemeChanged = (event) => {
      const themeName = typeof event?.detail === 'string' ? event.detail : event?.detail?.theme;
      if (!themeName) return;
      setSelectedTheme(themeName);
      applyTabTheme(themeName);
    };
    window.addEventListener('tab-theme-changed', handleTabThemeChanged);
    return () => window.removeEventListener('tab-theme-changed', handleTabThemeChanged);
  }, []);

  const handleThemeSelect = (themeName) => {
    setSelectedTheme(themeName);
    localStorage.setItem(TAB_THEME_STORAGE_KEY, themeName);
    applyTabTheme(themeName);
    if (themeName === 'termius') {
      setSelectedLayout('termius');
      localStorage.setItem(TAB_LAYOUT_STORAGE_KEY, 'termius');
      applyTabLayout('termius');
    }
    notifySettingSaved();
  };

  const handleLayoutSelect = (layoutId) => {
    setSelectedLayout(layoutId);
    localStorage.setItem(TAB_LAYOUT_STORAGE_KEY, layoutId);
    applyTabLayout(layoutId);
    notifySettingSaved();
  };

  const handleReducedMotionToggle = (enableAnim) => {
    const newValue = !enableAnim;
    setReducedMotion(newValue);
    localStorage.setItem(REDUCED_MOTION_KEY, newValue ? 'true' : 'false');
    document.documentElement.setAttribute('data-tab-reduced-motion', newValue ? 'true' : 'false');
    notifySettingSaved();
  };

  const handleAnimSpeedChange = (value) => {
    setAnimSpeed(value);
    localStorage.setItem(ANIM_SPEED_KEY, value);
    document.documentElement.setAttribute('data-tab-anim-speed', value);
    notifySettingSaved();
  };

  const activeTheme = getLocalizedTabTheme(selectedTheme);
  const previewStyle = {
    ...getTabThemePreview(selectedTheme),
    display: 'inline-flex',
    alignItems: 'center',
    gap: 'var(--nt-space-2)',
    padding: '7px 14px',
    fontSize: 'var(--nt-text-sm)'
  };
  const inactivePreviewStyle = {
    ...previewStyle,
    background: activeTheme.styles['--ui-tab-bg'] || 'var(--ui-tab-bg, transparent)',
    color: activeTheme.styles['--ui-tab-text'] || 'var(--ui-tab-text, var(--nt-color-text))',
    boxShadow: 'none'
  };

  const filteredThemes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return Object.keys(tabThemes)
        .map((key) => ({ key, theme: getLocalizedTabTheme(key) }))
        .filter(({ theme }) => theme && (theme.name.toLowerCase().includes(q) || (theme.description || '').toLowerCase().includes(q)));
    }
    const category = CATEGORIES.find(c => c.id === selectedCategory) || CATEGORIES[0];
    const keys = category.getKeys();
    const effectiveKeys = keys.length > 0 ? keys : CATEGORIES[1].getKeys();
    return effectiveKeys.map(key => ({ key, theme: getLocalizedTabTheme(key) })).filter(item => item.theme);
  }, [selectedCategory, searchQuery, locale]);


  return (
    <SettingsPage
      wide
      title={t('appearance.tabThemeUi.title')}
      description={t('appearance.tabThemeUi.description')}
      headerRight={
        <Badge variant="accent" icon="Check">
          {activeTheme.name}
        </Badge>
      }
    >
      <SettingsSection title={t('appearance.tabThemeUi.layoutSection')}>
        <div className="nt-settings-preview">
          <div className="nt-settings-preview__label">
            <Icon name="Eye" size={12} />
            <span>{t('appearance.tabThemeUi.preview', { name: activeTheme.name })}</span>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              gap: '6px',
              padding: '12px 14px 0',
              borderRadius: 'var(--nt-radius-md)',
              border: '1px solid var(--nt-color-border)',
              background: activeTheme.styles?.['--ui-tab-bar-bg'] || 'var(--ui-content-bg)'
            }}
          >
            <div style={{ ...previewStyle, fontWeight: 500 }}>
              <Icon name="SquareTerminal" size={13} />
              <span>Terminal</span>
              <Icon name="X" size={12} style={{ opacity: 0.65 }} />
            </div>
            <div style={inactivePreviewStyle}>
              <Icon name="FolderOpen" size={13} />
              <span>SFTP</span>
            </div>
            <div style={inactivePreviewStyle}>
              <Icon name="Server" size={13} />
              <span>{t('appearance.tabThemeUi.production')}</span>
            </div>
          </div>
        </div>

        <SettingRow
          icon="LayoutTemplate"
          label={t('appearance.tabThemeUi.layoutLabel')}
          description={t('appearance.tabThemeUi.layoutDesc')}
          modified={selectedLayout !== 'default'}
          onReset={() => handleLayoutSelect('default')}
          control={
            <div className="nt-segmented">
              {tabLayoutsList.map((layout) => (
                <button
                  key={layout.id}
                  type="button"
                  className={`nt-segmented__btn ${selectedLayout === layout.id ? 'is-active' : ''}`}
                  onClick={() => handleLayoutSelect(layout.id)}
                  title={layout.description}
                >
                  {layout.name}
                </button>
              ))}
            </div>
          }
        />

        <SettingRow
          icon="Activity"
          label={t('appearance.tabThemeUi.animations')}
          description={t('appearance.tabThemeUi.animationsDesc')}
          onRowClick={() => handleReducedMotionToggle(reducedMotion)}
          control={
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)' }}>
              {!reducedMotion && (
                <Dropdown
                  value={animSpeed}
                  options={speedOptions}
                  onChange={(e) => handleAnimSpeedChange(e.value)}
                  style={{ width: '132px' }}
                />
              )}
              <Toggle checked={!reducedMotion} onChange={handleReducedMotionToggle} />
            </div>
          }
        />
      </SettingsSection>

      <SettingsSection title={t('appearance.tabThemeUi.stylesSection')}>
        <div className="nt-catalog-toolbar">
          <div className="nt-segmented" role="tablist">
            {CATEGORIES.map((category) => {
              const count = category.getKeys().length;
              if (count === 0) return null;
              return (
                <button
                  key={category.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === category.id}
                  className={`nt-segmented__btn ${selectedCategory === category.id ? 'is-active' : ''}`}
                  onClick={() => setSelectedCategory(category.id)}
                >
                  {category.id === 'destacados' && <Icon name="Sparkles" size={13} />}
                  <span>{t(`appearance.tabThemeUi.categories.${category.id}`)}</span>
                  <span className="nt-segmented__count">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="nt-catalog-toolbar__right">
            <div className="nt-inline-search">
              <Icon name="Search" size={14} className="nt-inline-search__icon" />
              <input
                type="text"
                className="nt-inline-search__input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('appearance.tabThemeUi.searchPlaceholder')}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="nt-inline-search__clear"
                  onClick={() => setSearchQuery('')}
                  title={t('appearance.tabThemeUi.clear')}
                >
                  <Icon name="X" size={13} />
                </button>
              )}
            </div>

            <div className="nt-segmented" title={t('appearance.tabThemeUi.columnsPerRow')}>
              {[2, 3, 4].map((cols) => (
                <button
                  key={cols}
                  type="button"
                  className={`nt-segmented__btn ${colsPerRow === cols ? 'is-active' : ''}`}
                  style={{ padding: '0 8px' }}
                  onClick={() => {
                    setColsPerRow(cols);
                    localStorage.setItem(COLS_PER_ROW_KEY, String(cols));
                  }}
                >
                  {cols}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="nt-picker-grid" style={{ '--nt-picker-cols': colsPerRow }}>
          {filteredThemes.map(({ key, theme }) => {
            const isActive = selectedTheme === key;
            return (
              <button
                key={key}
                type="button"
                className={`nt-picker-card ${isActive ? 'is-active' : ''}`}
                onClick={() => handleThemeSelect(key)}
              >
                <div
                  className="nt-picker-card__thumb"
                  style={{
                    height: '72px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: theme.styles?.['--ui-tab-bar-bg'] || 'var(--ui-content-bg)'
                  }}
                >
                  {isActive && (
                    <span className="nt-picker-card__check">
                      <Icon name="Check" size={12} />
                    </span>
                  )}
                  <div
                    style={{
                      ...getTabThemePreview(key),
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                      padding: '6px 14px',
                      fontSize: 'var(--nt-text-xs)',
                      fontWeight: 500
                    }}
                  >
                    <Icon name="SquareTerminal" size={12} />
                    <span>Terminal</span>
                    <Icon name="X" size={11} style={{ opacity: 0.65 }} />
                  </div>
                </div>
                <div className="nt-picker-card__foot">
                  <span className="nt-picker-card__title">{theme.name}</span>
                  <p className="nt-picker-card__subtitle">{theme.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </SettingsSection>
    </SettingsPage>
  );
};

export default TabThemeSelector;
