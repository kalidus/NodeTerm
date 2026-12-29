import React, { useState } from 'react';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import SyncSettingsDialog from '../../SyncSettingsDialog';
import { SettingsPage, SettingsSection, SettingRow } from '../../ui/SettingsPage';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';

export const SyncSettingsTab = ({
  exportTreeToJson,
  importTreeFromJson,
  sessionManager
}) => {
  const { t } = useTranslation('settings');
  const [syncDialogVisible, setSyncDialogVisible] = useState(false);
  const syncFeatures = [
    {
      icon: 'ShieldCheck',
      title: t('sync.featureE2eTitle'),
      description: t('sync.featureE2eDescription')
    },
    {
      icon: 'RefreshCw',
      title: t('sync.featureAutoTitle'),
      description: t('sync.featureAutoDescription')
    },
    {
      icon: 'Smartphone',
      title: t('sync.featureMultiTitle'),
      description: t('sync.featureMultiDescription')
    }
  ];

  return (
    <SettingsPage
      title={t('sync.title')}
      description={t('sync.pageDescription')}
      showSavedIndicator={false}
    >
      <SettingsSection title={t('sync.cloudTitle')}>
        <SettingRow
          icon="Cloud"
          label={t('sync.nextcloudConnection')}
          description={t('sync.description')}
          control={
            <Button
              variant="primary"
              icon="Settings"
              onClick={() => setSyncDialogVisible(true)}
            >
              {t('sync.configure')}
            </Button>
          }
        />
      </SettingsSection>

      <div className="nt-settings-grid-3">
        {syncFeatures.map((feat) => (
          <SettingsSection key={feat.title} padded>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--nt-space-2)' }}>
              <Icon name={feat.icon} size={18} style={{ color: 'var(--nt-color-accent)' }} />
              <div style={{ fontSize: 'var(--nt-text-md)', fontWeight: 'var(--nt-weight-medium)', color: 'var(--nt-color-text)' }}>
                {feat.title}
              </div>
              <p style={{ margin: 0, fontSize: 'var(--nt-text-sm)', color: 'var(--nt-color-text-muted)', lineHeight: 'var(--nt-leading-normal)' }}>
                {feat.description}
              </p>
            </div>
          </SettingsSection>
        ))}
      </div>

      <SyncSettingsDialog
        visible={syncDialogVisible}
        onHide={() => setSyncDialogVisible(false)}
        exportTreeToJson={exportTreeToJson}
        importTreeFromJson={importTreeFromJson}
        sessionManager={sessionManager}
      />
    </SettingsPage>
  );
};

export default SyncSettingsTab;
