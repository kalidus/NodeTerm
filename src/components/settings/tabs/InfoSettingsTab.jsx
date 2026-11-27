import React, { useState, useEffect } from 'react';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import { getVersionInfo, getFullVersionInfo } from '../../../version-info';
import { SettingsPage, SettingsSection, SettingRow } from '../../ui/SettingsPage';
import Badge from '../../ui/Badge';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';

const FEATURES = [
  'Sesiones SSH, RDP y VNC integradas',
  'Explorador de archivos SFTP remoto y local',
  'Bóvedas cifradas AES-256 para credenciales y notas',
  'Suite de herramientas de red, auditoría y DFIR',
  'Sincronización cifrada en la nube con Nextcloud',
  'Integración MCP para agentes de IA'
];

export const InfoSettingsTab = () => {
  const { t } = useTranslation('settings');
  const [versionInfo, setVersionInfo] = useState(() => getVersionInfo());

  useEffect(() => {
    let active = true;
    getFullVersionInfo()
      .then((info) => {
        if (active && info) setVersionInfo(info);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const appVersion = versionInfo?.appVersion || getVersionInfo().appVersion;

  const openSponsor = () => {
    const sponsorUrl = 'https://github.com/sponsors/kalidus';
    if (window.electronAPI?.openExternal) {
      window.electronAPI.openExternal(sponsorUrl);
    } else if (window.electron?.import?.openExternal) {
      window.electron.import.openExternal(sponsorUrl);
    }
  };

  return (
    <SettingsPage
      title={t('sidebar.info') || t('info.title')}
      description={t('info.description')}
      showSavedIndicator={false}
    >
      <SettingsSection title={t('info.appVersion')}>
        <SettingRow
          icon="Tag"
          label={t('info.appName')}
          description={t('info.appDescription')}
          control={<Badge variant="accent">v{appVersion}</Badge>}
        />
        <div className="nt-kv-grid" style={{ borderTop: '1px solid var(--nt-color-border)' }}>
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('info.electron')}</span>
            <span className="nt-kv-item__value">{versionInfo.electronVersion || 'N/A'}</span>
          </div>
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('info.node')}</span>
            <span className="nt-kv-item__value">{versionInfo.nodeVersion || 'N/A'}</span>
          </div>
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('info.chrome')}</span>
            <span className="nt-kv-item__value">{versionInfo.chromeVersion || 'N/A'}</span>
          </div>
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('info.build')}</span>
            <span className="nt-kv-item__value">
              {versionInfo.buildDate || new Date().toLocaleDateString()}
            </span>
          </div>
        </div>
      </SettingsSection>

      <div className="nt-settings-grid-2">
        <SettingsSection title="Capacidades principales" padded>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--nt-space-2)' }}>
            {FEATURES.map((item) => (
              <li key={item} style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)', fontSize: 'var(--nt-text-base)', color: 'var(--nt-color-text-muted)' }}>
                <Icon name="Check" size={14} style={{ color: 'var(--nt-color-success)', flexShrink: 0 }} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </SettingsSection>

        <SettingsSection title="Apoyar el proyecto">
          <SettingRow
            icon="Heart"
            align="start"
            label="NodeTerm es código abierto"
            description="Tu apoyo en GitHub Sponsors ayuda a mantener el proyecto activo, financiar mejoras de seguridad y desarrollar nuevas herramientas."
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--nt-space-3)', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 'var(--nt-text-xs)', color: 'var(--nt-color-text-subtle)' }}>
                © 2024–2026 kalidus
              </span>
              <Button variant="secondary" size="sm" icon="Heart" iconRight="ExternalLink" onClick={openSponsor}>
                Patrocinar en GitHub
              </Button>
            </div>
          </SettingRow>
        </SettingsSection>
      </div>
    </SettingsPage>
  );
};

export default InfoSettingsTab;
