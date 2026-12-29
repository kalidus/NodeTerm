import React, { useState, useEffect } from 'react';
import { Button } from 'primereact/button';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';
import UnlockDialog from '../../../UnlockDialog';
import UnlockStyleThumb from '../../../unlock/UnlockStyleThumb';
import {
  UNLOCK_STYLE_META,
  loadUnlockStyle,
  saveUnlockStyle
} from '../../../unlock/unlockStyles';
import {
  SettingsPage,
  SettingsSection,
  notifySettingSaved
} from '../../../ui/SettingsPage';

export const UnlockScreenSubTab = () => {
  const { t } = useTranslation('settings');
  const { t: tHome } = useTranslation('home');
  const [unlockStyle, setUnlockStyle] = useState(() => loadUnlockStyle());
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewStyleId, setPreviewStyleId] = useState(() => loadUnlockStyle());

  useEffect(() => {
    setUnlockStyle(loadUnlockStyle());
  }, []);

  const handleStyleChange = (style) => {
    const saved = saveUnlockStyle(style);
    setUnlockStyle(saved);
    notifySettingSaved();
  };

  const openPreview = (styleId, e) => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    setPreviewStyleId(styleId);
    setPreviewOpen(true);
  };

  const closePreview = () => setPreviewOpen(false);

  return (
    <SettingsPage
      wide
      title={t('sidebar.unlockScreen') || tHome('settingsHome.unlockTitle')}
      description={t(
        'unlockScreen.description',
        tHome('settingsHome.unlockDescription')
      )}
    >
      <SettingsSection title={t('unlockScreen.selectionTitle', tHome('settingsHome.styleVisual'))} padded>
        <div className="style-picker-grid">
          {UNLOCK_STYLE_META.map((opt) => {
            const isSelected = unlockStyle === opt.id;
            const name = t(opt.nameKey, opt.name);
            const desc = t(opt.descKey, opt.desc);
            return (
              <div
                key={opt.id}
                className={`style-picker-card${isSelected ? ' is-selected' : ''}`}
                onClick={() => handleStyleChange(opt.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleStyleChange(opt.id);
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
                  <UnlockStyleThumb styleId={opt.id} alt={name} />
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
                    label={t('unlockScreen.cardPreviewButton', tHome('settingsHome.preview'))}
                    icon="pi pi-eye"
                    className="p-button-sm p-button-outlined unlock-style-preview-btn"
                    onClick={(e) => openPreview(opt.id, e)}
                    aria-label={`${t('unlockScreen.cardPreviewButton', tHome('settingsHome.preview'))}: ${name}`}
                  />
                </div>
                <p className="style-picker-card-desc">{desc}</p>
              </div>
            );
          })}
        </div>
      </SettingsSection>

      <UnlockDialog
        visible={previewOpen}
        previewMode
        previewStyle={previewStyleId}
        onHide={closePreview}
        onSuccess={closePreview}
      />
    </SettingsPage>
  );
};

export default UnlockScreenSubTab;
