import React, { useState, useEffect } from 'react';
import { Button } from 'primereact/button';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';
import SplashStyleThumb from '../../../splash/SplashStyleThumb';
import SplashPreviewOverlay from '../../../splash/SplashPreviewOverlay';
import {
  SPLASH_STYLE_META,
  normalizeSplashStyle
} from '../../../splash/splashStyles';
import {
  SettingsPage,
  SettingsSection,
  notifySettingSaved
} from '../../../ui/SettingsPage';

export const SplashScreenSubTab = () => {
  const { t } = useTranslation('settings');
  const { t: tHome } = useTranslation('home');
  const [splashStyle, setSplashStyle] = useState('classic');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewStyleId, setPreviewStyleId] = useState('classic');

  useEffect(() => {
    if (window.electron?.theme?.getSplashStyle) {
      window.electron.theme
        .getSplashStyle()
        .then((style) => {
          if (style) {
            const id = normalizeSplashStyle(style);
            setSplashStyle(id);
            setPreviewStyleId(id);
          }
        })
        .catch((err) => console.warn('Error al cargar splash style:', err));
    }
  }, []);

  const handleSplashStyleChange = async (style) => {
    const id = normalizeSplashStyle(style);
    setSplashStyle(id);
    if (window.electron?.theme?.saveSplashStyle) {
      const res = await window.electron.theme.saveSplashStyle(id);
      if (res?.success) notifySettingSaved();
    }
  };

  const openPreview = (styleId, e) => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    setPreviewStyleId(normalizeSplashStyle(styleId));
    setPreviewOpen(true);
  };

  return (
    <SettingsPage
      wide
      title={t('sidebar.splashScreen') || tHome('settingsHome.splashTitle')}
      description={t(
        'splashScreen.description',
        tHome('settingsHome.splashDescription')
      )}
    >
      <SettingsSection title={t('splashScreen.selectionTitle', tHome('settingsHome.styleVisual'))} padded>
        <div className="style-picker-grid">
          {SPLASH_STYLE_META.map((opt) => {
            const isSelected = splashStyle === opt.id;
            const name = t(opt.nameKey, opt.name);
            const desc = t(opt.descKey, opt.desc);
            return (
              <div
                key={opt.id}
                className={`style-picker-card${isSelected ? ' is-selected' : ''}`}
                onClick={() => handleSplashStyleChange(opt.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSplashStyleChange(opt.id);
                  }
                }}
                role="button"
                tabIndex={0}
                style={{
                  '--style-accent': opt.accentColor,
                  borderColor: isSelected ? opt.accentColor : undefined,
                  boxShadow: isSelected ? `0 0 0 1px ${opt.accentColor}` : undefined
                }}
              >
                <div className="style-picker-thumb-wrap">
                  <SplashStyleThumb styleId={opt.id} alt={name} />
                  <div className="style-picker-thumb-fade">
                    <span
                      className="style-picker-card-title"
                      style={{ color: isSelected ? opt.accentColor : '#fff' }}
                    >
                      {name}
                    </span>
                    {isSelected ? (
                      <i className="pi pi-check-circle" style={{ color: opt.accentColor }} />
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    label={t('splashScreen.cardPreviewButton', tHome('settingsHome.preview'))}
                    icon="pi pi-eye"
                    className="p-button-sm p-button-outlined unlock-style-preview-btn"
                    onClick={(e) => openPreview(opt.id, e)}
                    aria-label={`${t('splashScreen.cardPreviewButton', tHome('settingsHome.preview'))}: ${name}`}
                  />
                </div>
                <p className="style-picker-card-desc">{desc}</p>
              </div>
            );
          })}
        </div>
      </SettingsSection>

      <SplashPreviewOverlay
        visible={previewOpen}
        styleId={previewStyleId}
        onHide={() => setPreviewOpen(false)}
      />
    </SettingsPage>
  );
};

export default SplashScreenSubTab;
