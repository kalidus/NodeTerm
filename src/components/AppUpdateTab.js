import React from 'react';
import { Dropdown } from 'primereact/dropdown';
import { useTranslation } from '../i18n/hooks/useTranslation';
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

const AppUpdateTab = ({
  currentAppVersion,
  updateStatus,
  isCheckingUpdates,
  checkForUpdates,
  downloadProgress,
  updateInfo,
  isDownloading,
  downloadUpdate,
  installUpdate,
  isInstalling,
  autoCheckEnabled,
  handleAutoCheckChange,
  autoInstallEnabled,
  handleAutoInstallChange,
  autoDownloadEnabled,
  handleAutoDownloadChange,
  updateChannel,
  handleChannelChange
}) => {
  const { t } = useTranslation('settings');

  const statusBadge = () => {
    if (updateStatus === 'downloaded') {
      return <Badge variant="success" dot>{t('updatesUi.readyToInstall')}</Badge>;
    }
    if (updateStatus === 'available') {
      return <Badge variant="accent" dot>{t('updatesUi.newVersion', { version: updateInfo?.version || '' })}</Badge>;
    }
    if (updateStatus === 'error') {
      return <Badge variant="danger" dot>{t('updatesUi.connectionError')}</Badge>;
    }
    return <Badge variant="neutral">v{currentAppVersion}</Badge>;
  };

  const statusDescription = () => {
    if (updateStatus === 'downloaded') {
      return t('updateChannels.downloadCompleteDetail');
    }
    if (updateStatus === 'available') {
      return t('updatesUi.availableDetail', { version: updateInfo?.version ? `v${updateInfo.version}` : '' });
    }
    if (updateStatus === 'error') {
      return t('updatesUi.checkFailedDetail');
    }
    return t('updateChannels.upToDateDetail');
  };

  const channelOptions = [
    { label: t('updateChannels.stableRecommended'), value: 'latest' },
    { label: t('updateChannels.beta'), value: 'beta' }
  ];

  return (
    <SettingsPage
      title={t('updateChannels.updatesTitle')}
      description={t('updateChannels.updatesDescription')}
      headerRight={statusBadge()}
    >
      <SettingsSection title={t('updateChannels.checkUpdates')}>
        <SettingRow
          icon={updateStatus === 'error' ? 'CircleX' : updateStatus === 'downloaded' || updateStatus === 'available' ? 'CircleCheck' : 'RefreshCw'}
          label={t('updatesUi.installedVersion', { version: currentAppVersion })}
          description={statusDescription()}
          control={
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)' }}>
              {updateStatus === 'available' && !autoDownloadEnabled && !isDownloading && (
                <Button variant="primary" icon="Download" onClick={downloadUpdate}>
                  {t('updateChannels.download')}
                </Button>
              )}
              {updateStatus === 'downloaded' && (
                <Button variant="primary" icon="Check" loading={isInstalling} onClick={installUpdate}>
                  {t('updateChannels.install')}
                </Button>
              )}
              <Button
                variant={updateStatus === 'available' || updateStatus === 'downloaded' ? 'secondary' : 'primary'}
                icon="RefreshCw"
                loading={isCheckingUpdates}
                onClick={checkForUpdates}
              >
                {isCheckingUpdates ? t('updateChannels.checking') : t('updateChannels.checkNow')}
              </Button>
            </div>
          }
        >
          {updateStatus === 'downloading' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--nt-space-1-5)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--nt-text-xs)', color: 'var(--nt-color-text-muted)' }}>
                <span>{t('updatesUi.downloading')}</span>
                <span>{(downloadProgress || 0).toFixed(0)}%</span>
              </div>
              <div style={{ height: '6px', borderRadius: 'var(--nt-radius-full)', background: 'var(--nt-color-field-bg)', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${Math.min(100, Math.max(0, downloadProgress || 0))}%`,
                    background: 'var(--nt-color-accent)',
                    transition: 'width var(--nt-duration-base) var(--nt-ease-standard)'
                  }}
                />
              </div>
            </div>
          )}
        </SettingRow>
      </SettingsSection>

      <SettingsSection title={t('updatesUi.prefsTitle')}>
        <SettingRow
          icon="Rocket"
          label={t('updatesUi.channel')}
          description={
            updateChannel === 'beta'
              ? t('updateChannels.betaDescription')
              : t('updateChannels.stableDescription')
          }
          modified={updateChannel !== 'latest'}
          onReset={() => {
            handleChannelChange('latest');
            notifySettingSaved();
          }}
          control={
            <Dropdown
              value={updateChannel}
              options={channelOptions}
              onChange={(e) => {
                handleChannelChange(e.value);
                notifySettingSaved();
              }}
              style={{ minWidth: '210px' }}
            />
          }
        />

        <SettingRow
          icon="Clock"
          label={t('updatesUi.autoCheck')}
          description={t('updatesUi.autoCheckDesc')}
          modified={autoCheckEnabled !== true}
          onReset={() => {
            handleAutoCheckChange(true);
            notifySettingSaved();
          }}
          onRowClick={() => {
            handleAutoCheckChange(!autoCheckEnabled);
            notifySettingSaved();
          }}
          control={
            <Toggle
              checked={autoCheckEnabled}
              onChange={(val) => {
                handleAutoCheckChange(val);
                notifySettingSaved();
              }}
            />
          }
        />

        <SettingRow
          icon="Download"
          label={t('updatesUi.autoDownload')}
          description={t('updatesUi.autoDownloadDesc')}
          modified={autoDownloadEnabled !== true}
          onReset={() => {
            handleAutoDownloadChange(true);
            notifySettingSaved();
          }}
          onRowClick={() => {
            handleAutoDownloadChange(!autoDownloadEnabled);
            notifySettingSaved();
          }}
          control={
            <Toggle
              checked={autoDownloadEnabled}
              onChange={(val) => {
                handleAutoDownloadChange(val);
                notifySettingSaved();
              }}
            />
          }
        />

        <SettingRow
          icon="Sparkles"
          label={t('updatesUi.autoInstall')}
          description={t('updatesUi.autoInstallDesc')}
          modified={autoInstallEnabled !== false}
          onReset={() => {
            handleAutoInstallChange(false);
            notifySettingSaved();
          }}
          onRowClick={() => {
            handleAutoInstallChange(!autoInstallEnabled);
            notifySettingSaved();
          }}
          control={
            <Toggle
              checked={autoInstallEnabled}
              onChange={(val) => {
                handleAutoInstallChange(val);
                notifySettingSaved();
              }}
            />
          }
        />
      </SettingsSection>

      <SettingsSection padded>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)', fontSize: 'var(--nt-text-xs)', color: 'var(--nt-color-text-subtle)' }}>
          <Icon name="ShieldCheck" size={14} style={{ color: 'var(--nt-color-success)', flexShrink: 0 }} />
          <span>{t('updatesUi.verifiedNote')}</span>
        </div>
      </SettingsSection>
    </SettingsPage>
  );
};

export default AppUpdateTab;
