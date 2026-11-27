import React, { useState } from 'react';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import SyncSettingsDialog from '../../SyncSettingsDialog';
import { SettingsPage, SettingsSection, SettingRow } from '../../ui/SettingsPage';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';

const SYNC_FEATURES = [
  {
    icon: 'ShieldCheck',
    title: 'Cifrado extremo a extremo',
    description: 'Tus conexiones, contraseñas y notas se cifran localmente antes de enviarse a tu servidor.'
  },
  {
    icon: 'RefreshCw',
    title: 'Automático o bajo demanda',
    description: 'Sincronización periódica en segundo plano cada pocos minutos o manual cuando lo necesites.'
  },
  {
    icon: 'Smartphone',
    title: 'Multiplataforma',
    description: 'Mantén el mismo espacio de trabajo en Windows, Linux y macOS usando tu propio Nextcloud.'
  }
];

export const SyncSettingsTab = ({
  exportTreeToJson,
  importTreeFromJson,
  sessionManager
}) => {
  const { t } = useTranslation('settings');
  const [syncDialogVisible, setSyncDialogVisible] = useState(false);

  return (
    <SettingsPage
      title={t('sync.title')}
      description="Sincroniza tu configuración y bóvedas cifradas entre todos tus dispositivos mediante Nextcloud."
      showSavedIndicator={false}
    >
      <SettingsSection title={t('sync.cloudTitle')}>
        <SettingRow
          icon="Cloud"
          label="Conexión con Nextcloud"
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
        {SYNC_FEATURES.map((feat) => (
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
