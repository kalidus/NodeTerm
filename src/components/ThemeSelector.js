import React, { useState, useEffect, useMemo, useCallback, useRef, memo } from 'react';
import { Dropdown } from 'primereact/dropdown';
import {
  themeManager,
  getThemeTitlebarPalette,
  migrateTitlebarStorage,
  isUserCustomTitlebar,
  TITLEBAR_COLOR_MODE_KEY,
  adjustColorBrightness,
  isColorLight
} from '../utils/themeManager';
import {
  uiThemes,
  CLASSIC_UI_KEYS,
  FUTURISTIC_UI_KEYS,
  MODERN_UI_KEYS,
  ANIMATED_UI_KEYS,
  NATURE_UI_KEYS
} from '../themes/ui-themes';
import { formatUiFontSize, UI_FONT_SIZE_DEFAULT } from '../utils/sidebarFontStack';
import {
  resolveLiteEffectsEnabled,
  persistLiteEffectsEnabled
} from '../utils/uiLiteEffects';
import {
  SettingsPage,
  SettingsSection,
  SettingRow,
  notifySettingSaved
} from './ui/SettingsPage';
import Toggle from './ui/Toggle';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Icon from './ui/Icon';
import '../styles/components/ui/theme-pickers.css';

const ANIM_SPEED_KEY = 'nodeterm_ui_anim_speed';
const REDUCED_MOTION_KEY = 'nodeterm_ui_reduced_motion';
const THEMES_PER_ROW_KEY = 'nodeterm_themes_per_row';
const FAVORITE_THEMES_KEY = 'nodeterm_favorite_themes';
const TITLEBAR_COLOR_KEY = 'custom_titlebar_color';
const LEGACY_TITLEBAR_KEY = 'use_primary_colors_titlebar';

// Selección curada de temas sobrios y equilibrados (Decisión #3 del plan)
const FEATURED_THEME_NAMES = [
  'Dark',
  'Nord',
  'One Dark',
  'Dracula',
  'Pro Moonlight',
  'Pro Catppuccin',
  'Pro Cobalt',
  'Pro Everforest',
  'Solarized Dark',
  'Light'
];

const ALL_KEYS = [
  ...CLASSIC_UI_KEYS,
  ...MODERN_UI_KEYS,
  ...NATURE_UI_KEYS,
  ...FUTURISTIC_UI_KEYS,
  ...ANIMATED_UI_KEYS
];

const FEATURED_KEYS = FEATURED_THEME_NAMES
  .map((name) => ALL_KEYS.find((k) => uiThemes[k]?.name === name || k === name))
  .filter(Boolean);

const CATEGORIES = [
  { id: 'featured', name: 'Destacados', keys: FEATURED_KEYS },
  { id: 'favorites', name: 'Favoritos', keys: [] },
  { id: 'all', name: 'Todos', keys: ALL_KEYS },
  { id: 'classic', name: 'Clásicos', keys: CLASSIC_UI_KEYS },
  { id: 'modern', name: 'Modernos', keys: MODERN_UI_KEYS },
  { id: 'nature', name: 'Naturaleza', keys: NATURE_UI_KEYS },
  { id: 'futuristic', name: 'Futuristas', keys: FUTURISTIC_UI_KEYS },
  { id: 'animated', name: 'Animados', keys: ANIMATED_UI_KEYS }
];

const THEME_DESCRIPTIONS = {
  Light: 'Superficies claras y limpias para entornos muy iluminados.',
  Dark: 'Contraste oscuro equilibrado para sesiones prolongadas.',
  'Solarized Light': 'Paleta cálida de bajo contraste sobre fondo marfil.',
  'Solarized Dark': 'Tonos azul petróleo diseñados para reducir la fatiga ocular.',
  Dracula: 'Acentos violeta y cian sobre pizarra oscura.',
  Monokai: 'Clásico de editores de código sobre carbón cálido.',
  'Gruvbox Dark': 'Tonos tierra retro con excelente legibilidad.',
  Nord: 'Paleta ártica sobria en azules grisáceos.',
  'One Dark': 'Gris neutro técnico inspirado en Atom y VS Code.',
  'Pro Moonlight': 'Azul pizarra sereno con acentos índigo.',
  'Pro Catppuccin': 'Tonos pastel suaves sobre fondo mocha.',
  'Pro Cobalt': 'Azul marino profundo de inspiración profesional.',
  'Pro Everforest': 'Tonos bosque suaves para concentración continua.',
  default: 'Esquema cromático completo para paneles, pestañas y diálogos.'
};

const SPEED_OPTIONS = [
  { label: 'Lenta', value: 'slow' },
  { label: 'Normal', value: 'normal' },
  { label: 'Rápida', value: 'fast' },
  { label: 'Instantánea', value: 'turbo' }
];

const HeroPreview = memo(({ theme }) => {
  const c = theme.colors;
  return (
    <div className="nt-theme-mockup">
      <div
        className="nt-theme-mockup__titlebar"
        style={{ background: c.menuBarBackground, color: c.menuBarText }}
      >
        <span className="nt-theme-mockup__dots">
          <span style={{ background: '#ef4444' }} />
          <span style={{ background: '#f59e0b' }} />
          <span style={{ background: '#22c55e' }} />
        </span>
        <span>NodeTerm</span>
        <span style={{ width: 24 }} />
      </div>
      <div className="nt-theme-mockup__body">
        <div
          className="nt-theme-mockup__sidebar"
          style={{
            background: c.sidebarBackground,
            color: c.sidebarText,
            borderRight: `1px solid ${c.sidebarBorder}`
          }}
        >
          <div
            className="nt-theme-mockup__nav-row"
            style={{ background: c.sidebarSelected, color: c.sidebarSelectedText || '#fff', fontWeight: 500 }}
          >
            Producción
          </div>
          <div className="nt-theme-mockup__nav-row" style={{ opacity: 0.78 }}>SSH · Kepler</div>
          <div className="nt-theme-mockup__nav-row" style={{ opacity: 0.78 }}>PostgreSQL</div>
          <div className="nt-theme-mockup__nav-row" style={{ opacity: 0.6 }}>Bóvedas</div>
        </div>
        <div className="nt-theme-mockup__main">
          <div
            className="nt-theme-mockup__tabs"
            style={{ background: c.tabBackground, borderBottom: `1px solid ${c.tabBorder}` }}
          >
            <div
              className="nt-theme-mockup__tab"
              style={{
                background: c.tabActiveBackground,
                color: c.tabActiveText,
                borderBottom: `2px solid ${c.buttonPrimary}`
              }}
            >
              Terminal
            </div>
            <div className="nt-theme-mockup__tab" style={{ color: c.tabText, opacity: 0.65 }}>
              SFTP
            </div>
          </div>
          <div
            className="nt-theme-mockup__term"
            style={{ background: c.contentBackground, color: c.dialogText }}
          >
            <div style={{ color: c.buttonPrimary }}>kalidus@node:~$</div>
            <div style={{ opacity: 0.85 }}>Theme: {theme.name}</div>
            <div style={{ opacity: 0.6 }}>Ready · AES-256</div>
          </div>
        </div>
      </div>
      <div
        className="nt-theme-mockup__statusbar"
        style={{
          background: c.statusBarBackground,
          color: c.statusBarText,
          borderTop: `1px solid ${c.statusBarBorder}`
        }}
      >
        <span>SSH · Conectado</span>
        <span>UTF-8</span>
      </div>
    </div>
  );
});

const MiniThemePreview = memo(({ theme }) => {
  const c = theme.colors;
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', fontSize: '9px' }}>
      <div style={{ height: '14px', background: c.menuBarBackground, color: c.menuBarText, padding: '0 6px', display: 'flex', alignItems: 'center', fontWeight: 600 }}>
        NodeTerm
      </div>
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <div style={{ width: '32%', background: c.sidebarBackground, color: c.sidebarText, padding: '4px', display: 'flex', flexDirection: 'column', gap: '3px', borderRight: `1px solid ${c.sidebarBorder}` }}>
          <div style={{ height: '8px', borderRadius: '2px', background: c.sidebarSelected }} />
          <div style={{ height: '5px', width: '75%', borderRadius: '2px', background: c.sidebarText, opacity: 0.22 }} />
          <div style={{ height: '5px', width: '60%', borderRadius: '2px', background: c.sidebarText, opacity: 0.22 }} />
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div style={{ height: '13px', background: c.tabBackground, display: 'flex', alignItems: 'stretch' }}>
            <div style={{ padding: '0 6px', background: c.tabActiveBackground, color: c.tabActiveText, display: 'flex', alignItems: 'center', borderBottom: `2px solid ${c.buttonPrimary}`, fontSize: '8px' }}>
              SSH
            </div>
          </div>
          <div style={{ flex: 1, background: c.contentBackground, color: c.dialogText, padding: '5px 6px', fontFamily: 'var(--nt-font-mono)', fontSize: '9px' }}>
            <span style={{ color: c.buttonPrimary }}>$</span> status
          </div>
        </div>
      </div>
      <div style={{ height: '11px', background: c.statusBarBackground, color: c.statusBarText, padding: '0 6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '8px' }}>
        <span>OK</span>
        <span>24ms</span>
      </div>
    </div>
  );
});

const ThemeCard = memo(({ theme, isActive, isFavorite, onSelect, onToggleFavorite }) => (
  <div
    role="button"
    tabIndex={0}
    className={`nt-picker-card ${isActive ? 'is-active' : ''}`}
    onClick={onSelect}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect();
      }
    }}
  >
    <div className="nt-picker-card__thumb">
      <button
        type="button"
        className={`nt-picker-card__fav ${isFavorite ? 'is-fav' : ''}`}
        title={isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
        aria-label={isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(theme.name);
        }}
      >
        <Icon name="Star" size={12} />
      </button>
      {isActive && (
        <span className="nt-picker-card__check">
          <Icon name="Check" size={12} />
        </span>
      )}
      <MiniThemePreview theme={theme} />
    </div>
    <div className="nt-picker-card__foot">
      <div className="nt-picker-card__foot-row">
        <span className="nt-picker-card__title">{theme.name}</span>
        <span className="nt-picker-card__dots">
          <span style={{ background: theme.colors.sidebarBackground }} />
          <span style={{ background: theme.colors.buttonPrimary }} />
          <span style={{ background: theme.colors.contentBackground }} />
        </span>
      </div>
    </div>
  </div>
));

const ThemeSelector = ({
  uiFont: uiFontProp,
  uiFontSize: uiFontSizeProp
}) => {
  const [currentTheme, setCurrentTheme] = useState('Light');
  const [usePrimaryColorsForTitlebar, setUsePrimaryColorsForTitlebar] = useState(false);
  const [customTitlebarColor, setCustomTitlebarColor] = useState(null);
  const rafRef = useRef(null);
  const saveTimeoutRef = useRef(null);

  const [animSpeed, setAnimSpeed] = useState('normal');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [liteEffects, setLiteEffects] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('featured');
  const [searchQuery, setSearchQuery] = useState('');
  const [themesPerRow, setThemesPerRow] = useState(4);
  const [favorites, setFavorites] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(FAVORITE_THEMES_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  });

  const [localUiFont, setLocalUiFont] = useState(() => {
    try {
      return uiFontProp || localStorage.getItem('uiFont') || localStorage.getItem('sidebarFont') || 'Segoe UI';
    } catch {
      return 'Segoe UI';
    }
  });

  const [localUiFontSize, setLocalUiFontSize] = useState(() => {
    try {
      const saved = uiFontSizeProp ?? localStorage.getItem('uiFontSize') ?? localStorage.getItem('sidebarFontSize');
      return saved != null && saved !== '' ? parseFloat(saved) : UI_FONT_SIZE_DEFAULT;
    } catch {
      return UI_FONT_SIZE_DEFAULT;
    }
  });

  const uiFont = uiFontProp || localUiFont;
  const uiFontSize = uiFontSizeProp != null ? uiFontSizeProp : localUiFontSize;

  useEffect(() => {
    const syncFont = (event) => {
      const font = event?.detail?.font || localStorage.getItem('uiFont');
      if (font) setLocalUiFont(font);
    };
    const syncSize = (event) => {
      const size = event?.detail?.size ?? localStorage.getItem('uiFontSize');
      if (size != null && size !== '') setLocalUiFontSize(parseFloat(size));
    };
    window.addEventListener('ui-font-changed', syncFont);
    window.addEventListener('ui-font-size-changed', syncSize);
    return () => {
      window.removeEventListener('ui-font-changed', syncFont);
      window.removeEventListener('ui-font-size-changed', syncSize);
    };
  }, []);

  const openUiTypography = useCallback((event) => {
    window.dispatchEvent(new CustomEvent('open-appearance-quick-panel', {
      detail: { anchor: event.currentTarget, section: 'ui', chip: 'typography' }
    }));
  }, []);

  useEffect(() => {
    setCurrentTheme(localStorage.getItem('ui_theme') || 'Light');
    migrateTitlebarStorage();
    setUsePrimaryColorsForTitlebar(localStorage.getItem(LEGACY_TITLEBAR_KEY) === 'true');
    const storedColor = isUserCustomTitlebar() ? localStorage.getItem(TITLEBAR_COLOR_KEY) : null;
    setCustomTitlebarColor(storedColor);

    const savedSpeed = localStorage.getItem(ANIM_SPEED_KEY) || 'normal';
    setAnimSpeed(savedSpeed);
    if (!document.documentElement.hasAttribute('data-ui-anim-speed')) {
      document.documentElement.setAttribute('data-ui-anim-speed', savedSpeed);
    }

    const savedReduced = localStorage.getItem(REDUCED_MOTION_KEY);
    const initialReduced = savedReduced === 'true' || savedReduced === 'false'
      ? savedReduced === 'true'
      : Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    setReducedMotion(initialReduced);
    document.documentElement.setAttribute('data-ui-reduced-motion', initialReduced ? 'true' : 'false');

    const initialLite = resolveLiteEffectsEnabled();
    setLiteEffects(initialLite);
    document.documentElement.setAttribute('data-ui-lite-effects', initialLite ? 'true' : 'false');

    const savedCols = parseInt(localStorage.getItem(THEMES_PER_ROW_KEY) || '4', 10);
    setThemesPerRow([2, 3, 4, 6].includes(savedCols) ? savedCols : 4);
  }, []);

  useEffect(() => {
    const syncTitlebar = () => {
      setUsePrimaryColorsForTitlebar(localStorage.getItem(LEGACY_TITLEBAR_KEY) === 'true');
      setCustomTitlebarColor(isUserCustomTitlebar() ? localStorage.getItem(TITLEBAR_COLOR_KEY) : null);
    };
    window.addEventListener('theme-changed', syncTitlebar);
    return () => window.removeEventListener('theme-changed', syncTitlebar);
  }, []);

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
  }, []);

  const applyColorDirect = useCallback((color) => {
    if (!color) return;
    const root = document.documentElement;
    root.style.setProperty('--ui-titlebar-accent', color);
    root.style.setProperty('--ui-titlebar-text', isColorLight(color) ? '#222' : '#fff');
    root.setAttribute('data-custom-titlebar', 'true');

    document.querySelectorAll('.title-bar').forEach((bar) => {
      bar.setAttribute('data-custom-titlebar', 'true');
      const isModernCustom = document.body?.classList.contains('layout-modern-custom');
      const bgVal = isModernCustom ? `color-mix(in srgb, ${color} 55%, transparent)` : color;
      bar.style.setProperty('background', bgVal, 'important');
      bar.style.setProperty('color', isColorLight(color) ? '#222' : '#fff', 'important');
    });

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      localStorage.setItem(TITLEBAR_COLOR_MODE_KEY, 'custom');
      localStorage.setItem(TITLEBAR_COLOR_KEY, color);
    }, 120);
  }, []);

  const handleThemeChange = useCallback((themeName) => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    setCurrentTheme(themeName);
    setCustomTitlebarColor(null);
    localStorage.removeItem(TITLEBAR_COLOR_KEY);
    localStorage.setItem(TITLEBAR_COLOR_MODE_KEY, 'theme');
    themeManager.applyTheme(themeName);
    notifySettingSaved();
  }, []);

  const handleToggleFavorite = useCallback((themeName) => {
    setFavorites((prev) => {
      const next = prev.includes(themeName)
        ? prev.filter((n) => n !== themeName)
        : [...prev, themeName];
      try { localStorage.setItem(FAVORITE_THEMES_KEY, JSON.stringify(next)); } catch { /* noop */ }
      return next;
    });
  }, []);

  const handleSelectSidebarMode = useCallback(() => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    setUsePrimaryColorsForTitlebar(false);
    localStorage.setItem(LEGACY_TITLEBAR_KEY, 'false');
    setCustomTitlebarColor(null);
    localStorage.removeItem(TITLEBAR_COLOR_KEY);
    localStorage.setItem(TITLEBAR_COLOR_MODE_KEY, 'theme');
    themeManager.applyTheme(localStorage.getItem('ui_theme') || currentTheme);
    notifySettingSaved();
  }, [currentTheme]);

  const handleSelectAccentMode = useCallback(() => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    setUsePrimaryColorsForTitlebar(true);
    localStorage.setItem(LEGACY_TITLEBAR_KEY, 'true');
    setCustomTitlebarColor(null);
    localStorage.removeItem(TITLEBAR_COLOR_KEY);
    localStorage.setItem(TITLEBAR_COLOR_MODE_KEY, 'theme');
    themeManager.applyTheme(localStorage.getItem('ui_theme') || currentTheme);
    notifySettingSaved();
  }, [currentTheme]);

  const handleSwatchSelect = useCallback((color) => {
    applyColorDirect(color);
    setCustomTitlebarColor(color);
    localStorage.setItem(TITLEBAR_COLOR_MODE_KEY, 'custom');
    localStorage.setItem(TITLEBAR_COLOR_KEY, color);
    notifySettingSaved();
  }, [applyColorDirect]);

  const handleCustomColorChange = useCallback((e) => {
    const color = e.target.value;
    applyColorDirect(color);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => setCustomTitlebarColor(color));
  }, [applyColorDirect]);

  const handleAnimSpeedChange = useCallback((speed) => {
    setAnimSpeed(speed);
    localStorage.setItem(ANIM_SPEED_KEY, speed);
    document.documentElement.setAttribute('data-ui-anim-speed', speed);
    notifySettingSaved();
  }, []);

  const handleReducedMotionToggle = useCallback((enabledAnimations) => {
    const nextReduced = !enabledAnimations;
    setReducedMotion(nextReduced);
    localStorage.setItem(REDUCED_MOTION_KEY, nextReduced.toString());
    document.documentElement.setAttribute('data-ui-reduced-motion', nextReduced ? 'true' : 'false');
    notifySettingSaved();
  }, []);

  const handleLiteEffectsToggle = useCallback((enableGlass) => {
    const nextLite = !enableGlass;
    setLiteEffects(nextLite);
    persistLiteEffectsEnabled(nextLite);
    notifySettingSaved();
  }, []);

  const activeTheme = useMemo(() => {
    for (const key of ALL_KEYS) {
      if (uiThemes[key]?.name === currentTheme) return uiThemes[key];
    }
    return uiThemes[CLASSIC_UI_KEYS[0]];
  }, [currentTheme]);

  const titlebarPalette = useMemo(
    () => getThemeTitlebarPalette(activeTheme.colors),
    [activeTheme]
  );

  const sidebarAutoColor = useMemo(
    () => adjustColorBrightness(activeTheme.colors.sidebarBackground, 8) || activeTheme.colors.buttonPrimary || '#1976d2',
    [activeTheme]
  );

  const visibleThemes = useMemo(() => {
    let baseList = [];
    if (selectedCategory === 'favorites') {
      baseList = ALL_KEYS
        .map((k) => uiThemes[k])
        .filter((th) => th && favorites.includes(th.name));
    } else {
      const cat = CATEGORIES.find((c) => c.id === selectedCategory) || CATEGORIES[0];
      const keys = searchQuery.trim() ? ALL_KEYS : cat.keys;
      baseList = keys.map((k) => uiThemes[k]).filter(Boolean);
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return baseList;
    return baseList.filter((th) => th.name.toLowerCase().includes(q));
  }, [selectedCategory, favorites, searchQuery]);

  const isAnimatedActive = useMemo(
    () => ANIMATED_UI_KEYS.some((k) => uiThemes[k]?.name === currentTheme),
    [currentTheme]
  );

  return (
    <SettingsPage
      wide
      title="Tema e interfaz"
      description="Elige la paleta de colores de NodeTerm, la fuente de la interfaz y el nivel de efectos visuales."
      headerRight={
        <Badge variant="accent" icon="Check">
          {activeTheme.name}
        </Badge>
      }
    >
      <SettingsSection title="Tema activo y preferencias de interfaz">
        <div className="nt-theme-hero">
          <HeroPreview theme={activeTheme} />
          <div className="nt-theme-hero__meta">
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)' }}>
              <h3 className="nt-theme-hero__name">{activeTheme.name}</h3>
              {isAnimatedActive && <Badge variant="warning">Animado</Badge>}
            </div>
            <p className="nt-theme-hero__desc">
              {THEME_DESCRIPTIONS[activeTheme.name] || THEME_DESCRIPTIONS.default}
            </p>
            <div className="nt-swatch-row" style={{ marginTop: 'var(--nt-space-1)' }}>
              {[
                activeTheme.colors.sidebarBackground,
                activeTheme.colors.contentBackground,
                activeTheme.colors.buttonPrimary,
                activeTheme.colors.tabActiveBackground,
                activeTheme.colors.statusBarBackground
              ].map((color, idx) => (
                <span
                  key={idx}
                  className="nt-swatch-dot"
                  style={{ backgroundColor: color, cursor: 'default' }}
                  title={color}
                />
              ))}
            </div>
          </div>
        </div>

        <SettingRow
          icon="Code"
          label="Tipografía de la interfaz"
          description={`Actual: ${uiFont} · ${formatUiFontSize(uiFontSize)}px. Recomendamos una fuente sans (Inter o del sistema) para menús, árbol y paneles.`}
          control={
            <Button variant="secondary" size="sm" icon="Pencil" onClick={openUiTypography}>
              Cambiar tipografía…
            </Button>
          }
        />

        <SettingRow
          icon="PanelTop"
          label="Color de la barra superior"
          description="Usa el color automático del tema, su color de acento o elige un tono personalizado."
          modified={Boolean(customTitlebarColor || usePrimaryColorsForTitlebar)}
          onReset={handleSelectSidebarMode}
          control={
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)', flexWrap: 'wrap' }}>
              <div className="nt-segmented">
                <button
                  type="button"
                  className={`nt-segmented__btn ${!customTitlebarColor && !usePrimaryColorsForTitlebar ? 'is-active' : ''}`}
                  onClick={handleSelectSidebarMode}
                >
                  Tema
                </button>
                <button
                  type="button"
                  className={`nt-segmented__btn ${!customTitlebarColor && usePrimaryColorsForTitlebar ? 'is-active' : ''}`}
                  onClick={handleSelectAccentMode}
                >
                  Acento
                </button>
              </div>
              <div className="nt-swatch-row">
                {titlebarPalette.slice(0, 5).map((sw) => {
                  const isSel = customTitlebarColor?.toLowerCase() === sw.color.toLowerCase();
                  return (
                    <button
                      key={sw.id}
                      type="button"
                      className={`nt-swatch-dot ${isSel ? 'is-selected' : ''}`}
                      style={{ backgroundColor: sw.color }}
                      title={`${sw.label} (${sw.color})`}
                      onClick={() => handleSwatchSelect(sw.color)}
                    />
                  );
                })}
                <input
                  type="color"
                  value={customTitlebarColor || sidebarAutoColor}
                  onChange={handleCustomColorChange}
                  onBlur={() => notifySettingSaved()}
                  title="Color personalizado"
                  style={{
                    width: 24,
                    height: 22,
                    padding: 0,
                    border: '1px solid var(--nt-color-border-strong)',
                    borderRadius: 'var(--nt-radius-sm)',
                    background: 'transparent',
                    cursor: 'pointer'
                  }}
                />
              </div>
            </div>
          }
        />

        <SettingRow
          icon="Sparkles"
          label="Efectos translúcidos (Glass / Blur)"
          description="Aplica desenfoque de fondo en paneles compatibles. Desactivado por defecto en Linux para máxima nitidez y fluidez."
          onRowClick={() => handleLiteEffectsToggle(liteEffects)}
          control={<Toggle checked={!liteEffects} onChange={handleLiteEffectsToggle} />}
        />

        <SettingRow
          icon="Activity"
          label="Animaciones de interfaz y temas animados"
          description="Habilita transiciones suaves y efectos en temas animados (opcional)."
          onRowClick={() => handleReducedMotionToggle(reducedMotion)}
          control={
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)' }}>
              {!reducedMotion && (
                <Dropdown
                  value={animSpeed}
                  options={SPEED_OPTIONS}
                  onChange={(e) => handleAnimSpeedChange(e.value)}
                  style={{ width: '132px' }}
                />
              )}
              <Toggle checked={!reducedMotion} onChange={handleReducedMotionToggle} />
            </div>
          }
        />
      </SettingsSection>

      <SettingsSection title="Catálogo de temas">
        <div className="nt-catalog-toolbar">
          <div className="nt-segmented" role="tablist" aria-label="Categorías de temas">
            {CATEGORIES.map((cat) => {
              const count = cat.id === 'favorites'
                ? favorites.length
                : cat.keys.filter((k) => uiThemes[k]).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === cat.id}
                  className={`nt-segmented__btn ${selectedCategory === cat.id ? 'is-active' : ''}`}
                  onClick={() => setSelectedCategory(cat.id)}
                >
                  {cat.id === 'featured' && <Icon name="Sparkles" size={13} />}
                  {cat.id === 'favorites' && <Icon name="Star" size={13} />}
                  <span>{cat.name}</span>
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
                placeholder="Buscar tema…"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="nt-inline-search__clear"
                  onClick={() => setSearchQuery('')}
                  title="Limpiar búsqueda"
                >
                  <Icon name="X" size={13} />
                </button>
              )}
            </div>

            <div className="nt-segmented" title="Columnas por fila">
              {[2, 3, 4, 6].map((cols) => (
                <button
                  key={cols}
                  type="button"
                  className={`nt-segmented__btn ${themesPerRow === cols ? 'is-active' : ''}`}
                  style={{ padding: '0 8px' }}
                  onClick={() => {
                    setThemesPerRow(cols);
                    localStorage.setItem(THEMES_PER_ROW_KEY, String(cols));
                  }}
                >
                  {cols}
                </button>
              ))}
            </div>
          </div>
        </div>

        {visibleThemes.length === 0 ? (
          <div className="nt-empty-inline">
            <Icon name={selectedCategory === 'favorites' ? 'Star' : 'Search'} size={20} />
            <p className="nt-empty-inline__title">
              {selectedCategory === 'favorites' && !searchQuery
                ? 'Aún no tienes temas favoritos'
                : 'Ningún tema coincide con la búsqueda'}
            </p>
            <p className="nt-empty-inline__desc">
              {selectedCategory === 'favorites' && !searchQuery
                ? 'Pulsa la estrella en cualquier tarjeta de tema para guardarlo aquí.'
                : 'Prueba con otro término o cambia de categoría.'}
            </p>
          </div>
        ) : (
          <div className="nt-picker-grid" style={{ '--nt-picker-cols': themesPerRow }}>
            {visibleThemes.map((theme) => (
              <ThemeCard
                key={theme.name}
                theme={theme}
                isActive={currentTheme === theme.name}
                isFavorite={favorites.includes(theme.name)}
                onSelect={() => handleThemeChange(theme.name)}
                onToggleFavorite={handleToggleFavorite}
              />
            ))}
          </div>
        )}
      </SettingsSection>
    </SettingsPage>
  );
};

export default ThemeSelector;
