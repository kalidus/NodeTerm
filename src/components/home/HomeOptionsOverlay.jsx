import React, { useState } from 'react';
import { OverlayPanel } from 'primereact/overlaypanel';
import { Slider } from 'primereact/slider';
import { HomeWidgetPicker } from './connection-history';
import HomeWallpaperPicker from './HomeWallpaperPicker';
import { useHomeWallpaper } from '../../utils/homeWallpaper';
import { HOME_BACKDROP_BLUR_DEFAULT, HOME_BACKDROP_BLUR_MAX } from '../../utils/homeTabSync';
import { useTranslation } from '../../i18n/hooks/useTranslation';

const TABS = [
  { id: 'apariencia', labelKey: 'options.appearance' },
  { id: 'paneles', labelKey: 'options.panels' },
  { id: 'layout', labelKey: 'options.layout' }
];

function AppearanceSliderRow({ label, valueLabel, labelColor, valueColor, valueBg, ...sliderProps }) {
  return (
    <div className="home-options-slider-row">
      <span className="home-options-slider-label" style={{ color: labelColor }}>{label}</span>
      <Slider {...sliderProps} style={{ width: '100%', height: '4px' }} />
      <span className="home-options-slider-value" style={{ color: valueColor, background: valueBg }}>{valueLabel}</span>
    </div>
  );
}

function SwitchRow({ label, icon, iconStyle, checked, onToggle, themeColors }) {
  return (
    <div className="menu-item-row" onClick={onToggle}>
      <span style={{ color: themeColors.textPrimary || '#fff', fontSize: '0.86rem', fontWeight: 500 }}>
        {icon ? (
          <i className={icon} style={{ marginRight: '6px', fontSize: '0.8rem', opacity: 0.7, ...iconStyle }} />
        ) : null}
        {label}
      </span>
      <label className="premium-switch" onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" checked={checked} onChange={onToggle} />
        <span className="premium-slider"></span>
      </label>
    </div>
  );
}

function toggleMinimalMode() {
  try {
    window.dispatchEvent(new CustomEvent('toggle-minimal-mode'));
  } catch (e) {
    /* noop */
  }
}

function toggleTitleBar() {
  try {
    window.dispatchEvent(new CustomEvent('toggle-titlebar'));
  } catch (e) {
    /* noop */
  }
}

function toggleTabBar() {
  try {
    window.dispatchEvent(new CustomEvent('toggle-tabbar'));
  } catch (e) {
    /* noop */
  }
}

export default function HomeOptionsOverlay({
  overlayRef,
  themeColors = {},
  themes = {},
  localLinuxTerminalTheme,
  terminalFrameStyleLabel,
  terminalOpacity,
  onTerminalOpacityChange,
  homeBackdropBlur = HOME_BACKDROP_BLUR_DEFAULT,
  onHomeBackdropBlurChange,
  showLocalTerminalTabs,
  onToggleLocalTabs,
  statusBarVisible,
  onToggleStatusBar,
  hideNonTerminalHeaders,
  onToggleHideNonTerminalHeaders,
  onOpenLocalTheme,
  onOpenFrameStyle,
  panelsLayout,
  onTogglePanel,
  onToggleMinimizePanel,
  smartSnap,
  onToggleSmartSnap,
  onEqualizeBottomRow,
  onAutoOrganizePanels,
  onApplyBuiltinPreset,
  onApplySplitPreset,
  onApplyTerminalMaxPreset,
  newPresetName,
  onNewPresetNameChange,
  onSaveCustomPreset,
  userPresets,
  onApplyCustomPreset,
  onDeleteCustomPreset,
  onResetLayout,
  titleBarCollapsed = false,
  tabBarCollapsed = false,
  isMinimalMode
}) {
  const { t } = useTranslation('home');
  const [activeTab, setActiveTab] = useState('apariencia');
  const { state: wallpaperState, setWallpaperDim } = useHomeWallpaper({ loadThumbs: false });
  const primary = themeColors.primaryColor || '#2196f3';
  const text = themeColors.textPrimary || '#fff';
  const themePreview = themes[localLinuxTerminalTheme]?.theme || {};
  const themeAccent = themePreview.cursor || themePreview.green || themePreview.blue || themePreview.foreground || '#fff';
  const sliderValueBg = `${primary}22`;

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    requestAnimationFrame(() => {
      try {
        overlayRef?.current?.align?.();
      } catch (e) {
        /* noop */
      }
    });
  };

  return (
    <OverlayPanel
      ref={overlayRef}
      className="premium-overlay home-options-overlay"
    >
      <div
        className="home-options-shell"
        style={{ '--home-options-accent': primary }}
      >
        <div className="home-options-tabs">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`home-options-tab${activeTab === tab.id ? ' is-active' : ''}`}
              onClick={() => handleTabChange(tab.id)}
            >
              {t(tab.labelKey)}
            </button>
          ))}
        </div>

        <div className="home-options-body">
          {activeTab === 'apariencia' && (
            <>
              <div className="home-options-sliders">
                <AppearanceSliderRow
                  label={t('options.opacity')}
                  valueLabel={`${Math.round(terminalOpacity * 100)}%`}
                  labelColor={text}
                  valueColor={primary}
                  valueBg={sliderValueBg}
                  value={terminalOpacity * 100}
                  onChange={(e) => onTerminalOpacityChange?.(e.value / 100)}
                  min={5}
                  max={100}
                  step={1}
                />
                <AppearanceSliderRow
                  label={t('options.blur')}
                  valueLabel={`${Math.round(homeBackdropBlur)}px`}
                  labelColor={text}
                  valueColor={primary}
                  valueBg={sliderValueBg}
                  value={homeBackdropBlur}
                  onChange={(e) => onHomeBackdropBlurChange?.(e.value)}
                  min={0}
                  max={HOME_BACKDROP_BLUR_MAX}
                  step={1}
                />
                <AppearanceSliderRow
                  label={t('options.veil')}
                  valueLabel={`${Math.round(wallpaperState.dim || 0)}%`}
                  labelColor={text}
                  valueColor={primary}
                  valueBg={sliderValueBg}
                  value={wallpaperState.dim || 0}
                  onChange={(e) => setWallpaperDim(e.value)}
                  min={0}
                  max={80}
                  step={1}
                />
              </div>

              <div className="home-options-field">
                <div className="home-options-field-label">
                  <span style={{ color: text }}>{t('options.localTerminalTheme')}</span>
                  <i className="pi pi-palette" style={{ color: primary, fontSize: '0.8rem', opacity: 0.8 }} />
                </div>
                <button
                  type="button"
                  className="home-options-select"
                  onClick={onOpenLocalTheme}
                  style={{
                    borderColor: `${themeAccent}55`,
                    background: `linear-gradient(90deg, ${(themePreview.background || '#111')}cc 0%, rgba(255,255,255,0.08) 100%)`,
                    color: text
                  }}
                  title={t('options.themeLinuxWsl')}
                >
                  <span className="home-options-select-main">
                    <span
                      className="home-options-theme-swatch"
                      style={{
                        background: `linear-gradient(135deg, ${themePreview.background || '#111'} 0%, ${themePreview.background || '#111'} 50%, ${themeAccent} 100%)`,
                        borderColor: themePreview.cursor || themePreview.foreground || 'rgba(255,255,255,0.2)'
                      }}
                    />
                    <span className="home-options-select-text">{localLinuxTerminalTheme}</span>
                  </span>
                  <i className="pi pi-chevron-down" />
                </button>
              </div>

              <div className="home-options-field">
                <div className="home-options-field-label">
                  <span style={{ color: text }}>{t('options.frameStyle')}</span>
                  <i className="pi pi-desktop" style={{ color: primary, fontSize: '0.8rem', opacity: 0.8 }} />
                </div>
                <button
                  type="button"
                  className="home-options-select"
                  onClick={onOpenFrameStyle}
                  style={{
                    borderColor: themeColors.borderColor || 'rgba(255,255,255,0.12)',
                    background: 'rgba(255,255,255,0.04)',
                    color: text
                  }}
                  title={t('options.homePanelsOnly')}
                >
                  <span className="home-options-select-text">{terminalFrameStyleLabel}</span>
                  <i className="pi pi-chevron-down" />
                </button>
              </div>

              <SwitchRow
                label={t('options.tabs')}
                checked={!!showLocalTerminalTabs}
                onToggle={onToggleLocalTabs}
                themeColors={themeColors}
              />
              <SwitchRow
                label={t('options.localTerminalStatusBar')}
                checked={!!statusBarVisible}
                onToggle={onToggleStatusBar}
                themeColors={themeColors}
              />
              <SwitchRow
                label={t('options.hidePanelHeader')}
                checked={!!hideNonTerminalHeaders}
                onToggle={onToggleHideNonTerminalHeaders}
                themeColors={themeColors}
              />
              <SwitchRow
                label={t('options.titleBar')}
                checked={!titleBarCollapsed}
                onToggle={toggleTitleBar}
                themeColors={themeColors}
              />
              <SwitchRow
                label={t('options.tabBar')}
                checked={!tabBarCollapsed}
                onToggle={toggleTabBar}
                themeColors={themeColors}
              />
              <SwitchRow
                label={t('options.absoluteMinimal')}
                checked={!!isMinimalMode}
                onToggle={toggleMinimalMode}
                themeColors={themeColors}
              />
              <HomeWallpaperPicker compact hideDim themeColors={themeColors} />
            </>
          )}

          {activeTab === 'paneles' && (
            <>
              <SwitchRow
                label={t('options.searchAndActions')}
                icon="pi pi-search"
                checked={panelsLayout?.search?.visible !== false}
                onToggle={() => onTogglePanel?.('search')}
                themeColors={themeColors}
              />
              <SwitchRow
                label={t('options.integratedTerminal')}
                icon="pi pi-desktop"
                checked={!panelsLayout?.terminal?.isMinimized}
                onToggle={() => onToggleMinimizePanel?.('terminal')}
                themeColors={themeColors}
              />
              <HomeWidgetPicker
                panelsLayout={panelsLayout}
                onTogglePanel={onTogglePanel}
              />
            </>
          )}

          {activeTab === 'layout' && (
            <>
              <SwitchRow
                label={t('options.magneticSnap')}
                icon="pi pi-table"
                iconStyle={{ opacity: 1, color: '#00e5ff' }}
                checked={!!smartSnap}
                onToggle={onToggleSmartSnap}
                themeColors={themeColors}
              />

              <div className="home-options-actions">
                <button
                  type="button"
                  className="home-options-action-btn is-primary"
                  onClick={onEqualizeBottomRow}
                  title={t('options.levelRowTitle')}
                >
                  <i className="pi pi-align-justify" /> {t('options.levelRow')}
                </button>
                <button
                  type="button"
                  className="home-options-action-btn"
                  onClick={onAutoOrganizePanels}
                  title={t('options.autoFitTitle')}
                >
                  <i className="pi pi-sparkles" /> {t('options.autoFit')}
                </button>
              </div>

              <div className="home-options-section-label">{t('options.officialPresets')}</div>
              <div className="home-options-presets-grid">
                <button
                  type="button"
                  className="home-options-preset-btn accent-blue"
                  onClick={() => onApplyBuiltinPreset?.('launcher')}
                  title={t('options.launcherTitle')}
                >
                  <i className="pi pi-bolt" />
                  <span>Launcher</span>
                </button>
                <button
                  type="button"
                  className="home-options-preset-btn accent-cyan"
                  onClick={() => onApplyBuiltinPreset?.('dashboard-pro')}
                  title={t('options.dashboardTitle')}
                >
                  <i className="pi pi-th-large" />
                  <span>Dashboard</span>
                </button>
                <button
                  type="button"
                  className="home-options-preset-btn"
                  onClick={onApplySplitPreset}
                  style={{ color: text }}
                  title={t('options.twoColumnsTitle')}
                >
                  <i className="pi pi-pause" style={{ transform: 'rotate(90deg)' }} />
                  <span>{t('options.twoColumns')}</span>
                </button>
                <button
                  type="button"
                  className="home-options-preset-btn"
                  onClick={onApplyTerminalMaxPreset}
                  style={{ color: text }}
                  title={t('options.terminalMaxTitle')}
                >
                  <i className="pi pi-window-maximize" />
                  <span>{t('options.terminalMax')}</span>
                </button>
              </div>

              <div className="home-presets-section">
                <div className="home-options-section-label">{t('options.myPresets')}</div>
                <div className="home-presets-save-row">
                  <input
                    type="text"
                    className="home-presets-input"
                    placeholder={t('options.presetNamePlaceholder')}
                    value={newPresetName}
                    onChange={(e) => onNewPresetNameChange?.(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onSaveCustomPreset?.();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="home-presets-save-btn"
                    onClick={onSaveCustomPreset}
                    title={t('options.saveLayoutTitle')}
                  >
                    <i className="pi pi-bookmark" /> {t('options.save')}
                  </button>
                </div>

                {userPresets && userPresets.length > 0 && (
                  <div className="home-presets-list">
                    {userPresets.map((preset) => (
                      <div key={preset.id} className="home-preset-item">
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '170px' }}>
                          {preset.name}
                        </span>
                        <div className="home-preset-item-actions">
                          <button
                            type="button"
                            className="home-preset-apply-btn"
                            onClick={() => onApplyCustomPreset?.(preset)}
                            title={t('options.applyPreset')}
                          >
                            {t('options.load')}
                          </button>
                          <button
                            type="button"
                            className="home-preset-delete-btn"
                            onClick={() => onDeleteCustomPreset?.(preset.id)}
                            title={t('options.deletePreset')}
                          >
                            <i className="pi pi-trash" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="home-options-reset-btn"
                onClick={onResetLayout}
                style={{ color: text }}
                title={t('options.resetPositionsTitle')}
              >
                <i className="pi pi-refresh" /> {t('options.resetPositions')}
              </button>
            </>
          )}
        </div>
      </div>
    </OverlayPanel>
  );
}
