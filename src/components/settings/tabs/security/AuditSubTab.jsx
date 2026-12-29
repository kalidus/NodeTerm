import React, { useState, useEffect, useRef } from 'react';
import { Slider } from 'primereact/slider';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';
import { appConfirm } from '../../../ui/AppConfirm';
import {
  SettingsPage,
  SettingsSection,
  SettingRow,
  notifySettingSaved
} from '../../../ui/SettingsPage';
import Toggle from '../../../ui/Toggle';
import Button from '../../../ui/Button';

const formatBytes = (bytes) => {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
};

const formatDate = (dateVal, fallback = 'N/A', locale = 'en') => {
  if (!dateVal) return fallback;
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return fallback;
    return d.toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-US', { day: '2-digit', month: 'short' });
  } catch {
    return fallback;
  }
};

const AuditSubTab = ({ onHide, showToast, isVisible = true }) => {
  const { t, locale } = useTranslation('settings');
  const mountedRef = useRef(false);

  const [autoRecordingEnabled, setAutoRecordingEnabled] = useState(
    () => localStorage.getItem('audit_auto_recording') === 'true'
  );
  const [recordingQuality, setRecordingQuality] = useState(
    () => localStorage.getItem('audit_recording_quality') || 'medium'
  );
  const [encryptRecordings, setEncryptRecordings] = useState(
    () => localStorage.getItem('audit_encrypt_recordings') !== 'false'
  );
  const [autoCleanupEnabled, setAutoCleanupEnabled] = useState(
    () => localStorage.getItem('audit_auto_cleanup') === 'true'
  );
  const [retentionDays, setRetentionDays] = useState(() => {
    const val = parseInt(localStorage.getItem('audit_retention_days') || '30', 10);
    return Number.isFinite(val) ? val : 30;
  });
  const [maxStorageSize, setMaxStorageSize] = useState(() => {
    const val = parseFloat(localStorage.getItem('audit_max_storage_size') || '5.0');
    return Number.isFinite(val) ? val : 5.0;
  });
  const [cleanupOnStartup, setCleanupOnStartup] = useState(
    () => localStorage.getItem('audit_cleanup_on_startup') !== 'false'
  );
  const [cleanupFrequency, setCleanupFrequency] = useState(
    () => localStorage.getItem('audit_cleanup_frequency') || 'weekly'
  );

  const [recordingPath, setRecordingPath] = useState('');
  const [isDefaultPath, setIsDefaultPath] = useState(true);
  const [loadingPath, setLoadingPath] = useState(false);
  const [auditStats, setAuditStats] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
  }, []);

  const apply = (setter, val) => {
    setter(val);
    if (mountedRef.current) notifySettingSaved();
  };

  useEffect(() => {
    localStorage.setItem('audit_auto_recording', String(autoRecordingEnabled));
  }, [autoRecordingEnabled]);

  useEffect(() => {
    localStorage.setItem('audit_recording_quality', recordingQuality);
  }, [recordingQuality]);

  useEffect(() => {
    localStorage.setItem('audit_encrypt_recordings', String(encryptRecordings));
  }, [encryptRecordings]);

  useEffect(() => {
    localStorage.setItem('audit_auto_cleanup', String(autoCleanupEnabled));
  }, [autoCleanupEnabled]);

  useEffect(() => {
    localStorage.setItem('audit_retention_days', String(retentionDays));
  }, [retentionDays]);

  useEffect(() => {
    localStorage.setItem('audit_max_storage_size', String(maxStorageSize));
  }, [maxStorageSize]);

  useEffect(() => {
    localStorage.setItem('audit_cleanup_on_startup', String(cleanupOnStartup));
  }, [cleanupOnStartup]);

  useEffect(() => {
    localStorage.setItem('audit_cleanup_frequency', cleanupFrequency);
  }, [cleanupFrequency]);

  useEffect(() => {
    let isMounted = true;
    const loadRecordingPath = async () => {
      try {
        if (window?.electron?.ipcRenderer) {
          setLoadingPath(true);
          const result = await window.electron.ipcRenderer.invoke('recording:get-path');
          if (isMounted && result?.success) {
            setRecordingPath(result.currentPath);
            setIsDefaultPath(result.isDefault);
          }
          if (isMounted) setLoadingPath(false);
        }
      } catch (error) {
        console.error('Error cargando ruta de grabaciones:', error);
        if (isMounted) setLoadingPath(false);
      }
    };
    if (isVisible) loadRecordingPath();
    return () => { isMounted = false; };
  }, [isVisible]);

  useEffect(() => {
    let isMounted = true;
    const loadAuditStats = async () => {
      try {
        if (window?.electron?.ipcRenderer) {
          const result = await window.electron.ipcRenderer.invoke('recording:stats');
          if (isMounted && result?.success) {
            setAuditStats({
              fileCount: result.stats?.total || 0,
              totalSize: result.stats?.totalSize || 0,
              oldestFile: null,
              lastCleanup: null
            });
          } else if (isMounted) {
            setAuditStats({ fileCount: 0, totalSize: 0, oldestFile: null, lastCleanup: null });
          }
        }
      } catch {
        if (isMounted) setAuditStats({ fileCount: 0, totalSize: 0, oldestFile: null, lastCleanup: null });
      }
    };
    loadAuditStats();
    return () => { isMounted = false; };
  }, []);

  const handleSelectFolder = async () => {
    try {
      if (!window?.electron?.dialog?.showOpenDialog) {
        showToast?.('warn', t('security.audit.autoRecording.notAvailable'), t('security.audit.autoRecording.notAvailableDetail'));
        return;
      }
      const result = await window.electron.dialog.showOpenDialog({
        properties: ['openDirectory'],
        title: t('security.audit.autoRecording.selectFolder')
      });
      if (result && !result.canceled && result.filePaths?.length > 0) {
        setLoadingPath(true);
        const setResult = await window.electron.ipcRenderer.invoke('recording:set-path', {
          customPath: result.filePaths[0]
        });
        if (setResult?.success) {
          setRecordingPath(setResult.currentPath);
          setIsDefaultPath(false);
          notifySettingSaved();
        } else {
          showToast?.('error', t('security.audit.autoRecording.error'), setResult?.error || t('security.audit.autoRecording.errorDetail'));
        }
        setLoadingPath(false);
      }
    } catch {
      showToast?.('error', t('security.audit.autoRecording.error'), t('security.audit.autoRecording.errorFolder'));
      setLoadingPath(false);
    }
  };

  const handleRestoreFolder = async () => {
    try {
      setLoadingPath(true);
      const result = await window.electron.ipcRenderer.invoke('recording:set-path', { customPath: null });
      if (result?.success) {
        setRecordingPath(result.currentPath);
        setIsDefaultPath(true);
        notifySettingSaved();
      }
    } finally {
      setLoadingPath(false);
    }
  };

  const handleManualCleanup = async () => {
    const ok = await appConfirm({
      message: t('auditUi.confirmCleanup'),
      header: t('auditUi.confirmCleanupHeader'),
      severity: 'warn',
      acceptLabel: t('auditUi.cleanupAccept'),
      rejectLabel: t('auditUi.cleanupReject')
    });
    if (!ok) return;

    try {
      setIsLoading(true);
      if (window?.electron?.ipcRenderer) {
        const result = await window.electron.ipcRenderer.invoke('audit:cleanup', {
          retentionDays,
          maxStorageSize: maxStorageSize * 1024 * 1024 * 1024,
          force: true
        });
        if (result?.success) {
          showToast?.(
            'success',
            t('auditUi.cleanupDone'),
            t('auditUi.cleanupDoneDetail', { count: result.deletedFiles || 0, size: formatBytes(result.freedSpace || 0) })
          );
          const statsResult = await window.electron.ipcRenderer.invoke('audit:get-stats');
          if (statsResult?.success) setAuditStats(statsResult.stats);
        } else {
          showToast?.('error', t('auditUi.cleanupError'), result?.error || t('auditUi.unknownError'));
        }
      }
    } catch {
      showToast?.('error', t('security.audit.autoRecording.error'), t('auditUi.cleanupManualError'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleViewAuditFiles = async () => {
    try {
      if (window?.electron?.ipcRenderer) {
        const result = await window.electron.ipcRenderer.invoke('recording:list', {});
        if (result?.success && result.recordings?.length > 0) {
          onHide?.();
          window.dispatchEvent(new CustomEvent('create-audit-tab', {
            detail: {
              tabId: `audit_global_${Date.now()}`,
              title: t('auditUi.globalAuditTitle'),
              recordings: result.recordings
            }
          }));
        } else {
          showToast?.('info', t('auditUi.noRecordings'), t('auditUi.noRecordingsDetail'));
        }
      }
    } catch {
      showToast?.('error', t('security.audit.autoRecording.error'), t('auditUi.loadRecordingsError'));
    }
  };

  return (
    <SettingsPage
      title={t('security.audit.title')}
      description={t('security.audit.description')}
      headerRight={
        <Button variant="secondary" size="sm" icon="Video" onClick={handleViewAuditFiles}>
          {t('security.audit.cleanup.viewFiles')}
        </Button>
      }
    >
      <SettingsSection title={t('auditUi.storageTitle')}>
        <div className="nt-kv-grid">
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('security.audit.stats.files')}</span>
            <span className="nt-kv-item__value">{auditStats?.fileCount || 0}</span>
          </div>
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('security.audit.stats.totalSize')}</span>
            <span className="nt-kv-item__value">{formatBytes(auditStats?.totalSize || 0)}</span>
          </div>
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('security.audit.stats.oldest')}</span>
            <span className="nt-kv-item__value">{formatDate(auditStats?.oldestFile, 'N/A', locale)}</span>
          </div>
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('security.audit.stats.lastCleanup')}</span>
            <span className="nt-kv-item__value">
              {formatDate(auditStats?.lastCleanup, t('security.audit.stats.never'), locale)}
            </span>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title={t('security.audit.autoRecording.title')}>
        <SettingRow
          icon="Video"
          label={t('security.audit.autoRecording.enable')}
          htmlFor="autoRecording"
          description={t('security.audit.autoRecording.enableDescription')}
          modified={autoRecordingEnabled !== false}
          onReset={() => apply(setAutoRecordingEnabled, false)}
          onRowClick={() => apply(setAutoRecordingEnabled, !autoRecordingEnabled)}
          control={
            <Toggle
              id="autoRecording"
              checked={autoRecordingEnabled}
              onChange={(val) => apply(setAutoRecordingEnabled, val)}
            />
          }
        />

        {autoRecordingEnabled && (
          <>
            <SettingRow
              icon="SlidersHorizontal"
              label={t('security.audit.autoRecording.quality')}
              description={t('security.audit.autoRecording.qualityDescription')}
              modified={recordingQuality !== 'medium'}
              onReset={() => apply(setRecordingQuality, 'medium')}
              control={
                <Dropdown
                  id="recordingQuality"
                  value={recordingQuality}
                  options={[
                    { label: t('security.audit.autoRecording.qualityOptions.high'), value: 'high' },
                    { label: t('security.audit.autoRecording.qualityOptions.medium'), value: 'medium' },
                    { label: t('security.audit.autoRecording.qualityOptions.low'), value: 'low' }
                  ]}
                  onChange={(e) => apply(setRecordingQuality, e.value)}
                  style={{ minWidth: '210px' }}
                />
              }
            />

            <SettingRow
              icon="Lock"
              label={t('security.audit.autoRecording.encrypt')}
              htmlFor="encryptRecordings"
              description={t('security.audit.autoRecording.encryptDescription')}
              modified={encryptRecordings !== true}
              onReset={() => apply(setEncryptRecordings, true)}
              onRowClick={() => apply(setEncryptRecordings, !encryptRecordings)}
              control={
                <Toggle
                  id="encryptRecordings"
                  checked={encryptRecordings}
                  onChange={(val) => apply(setEncryptRecordings, val)}
                />
              }
            />

            <SettingRow
              icon="FolderOpen"
              align="start"
              label={t('security.audit.autoRecording.location')}
              description={
                isDefaultPath
                  ? t('security.audit.autoRecording.locationDefault')
                  : t('auditUi.locationCustom')
              }
              modified={!isDefaultPath}
              onReset={!isDefaultPath ? handleRestoreFolder : undefined}
            >
              <div style={{ display: 'flex', gap: 'var(--nt-space-2)', alignItems: 'center' }}>
                <InputText
                  value={recordingPath || ''}
                  readOnly
                  placeholder={loadingPath ? t('security.audit.autoRecording.locationLoading') : t('security.audit.autoRecording.locationPlaceholder')}
                  style={{ flex: 1, fontFamily: 'var(--nt-font-mono)', fontSize: 'var(--nt-text-xs)' }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  icon="FolderOpen"
                  disabled={loadingPath}
                  onClick={handleSelectFolder}
                >
                  {t('security.audit.autoRecording.changeLocation')}
                </Button>
              </div>
            </SettingRow>
          </>
        )}
      </SettingsSection>

      <SettingsSection
        title={t('security.audit.cleanup.title')}
        action={
          <Button
            variant="secondary"
            size="sm"
            icon="Trash2"
            loading={isLoading}
            disabled={!autoCleanupEnabled}
            onClick={handleManualCleanup}
          >
            {t('security.audit.cleanup.runNow')}
          </Button>
        }
      >
        <SettingRow
          icon="RefreshCw"
          label={t('security.audit.cleanup.enable')}
          htmlFor="autoCleanup"
          description={t('security.audit.cleanup.enableDescription')}
          modified={autoCleanupEnabled !== false}
          onReset={() => apply(setAutoCleanupEnabled, false)}
          onRowClick={() => apply(setAutoCleanupEnabled, !autoCleanupEnabled)}
          control={
            <Toggle
              id="autoCleanup"
              checked={autoCleanupEnabled}
              onChange={(val) => apply(setAutoCleanupEnabled, val)}
            />
          }
        />

        {autoCleanupEnabled && (
          <>
            <SettingRow
              icon="Calendar"
              label={t('security.audit.cleanup.retentionDays', { days: retentionDays })}
              description={t('security.audit.cleanup.retentionDescription')}
              modified={retentionDays !== 30}
              onReset={() => apply(setRetentionDays, 30)}
            >
              <Slider
                value={retentionDays}
                onChange={(e) => setRetentionDays(e.value)}
                onSlideEnd={() => notifySettingSaved()}
                min={1}
                max={365}
                step={1}
                style={{ width: '100%' }}
              />
            </SettingRow>

            <SettingRow
              icon="HardDrive"
              label={t('security.audit.cleanup.maxStorage', { size: maxStorageSize })}
              description={t('security.audit.cleanup.maxStorageDescription')}
              modified={maxStorageSize !== 5}
              onReset={() => apply(setMaxStorageSize, 5)}
            >
              <Slider
                value={maxStorageSize}
                onChange={(e) => setMaxStorageSize(e.value)}
                onSlideEnd={() => notifySettingSaved()}
                min={0.1}
                max={100}
                step={0.1}
                style={{ width: '100%' }}
              />
            </SettingRow>

            <SettingRow
              icon="Power"
              label={t('security.audit.cleanup.onStartup')}
              htmlFor="cleanupOnStartup"
              description={t('security.audit.cleanup.onStartupDescription')}
              modified={cleanupOnStartup !== true}
              onReset={() => apply(setCleanupOnStartup, true)}
              onRowClick={() => apply(setCleanupOnStartup, !cleanupOnStartup)}
              control={
                <Toggle
                  id="cleanupOnStartup"
                  checked={cleanupOnStartup}
                  onChange={(val) => apply(setCleanupOnStartup, val)}
                />
              }
            />

            <SettingRow
              icon="Clock"
              label={t('security.audit.cleanup.frequency')}
              description={t('security.audit.cleanup.frequencyDescription')}
              modified={cleanupFrequency !== 'weekly'}
              onReset={() => apply(setCleanupFrequency, 'weekly')}
              control={
                <Dropdown
                  id="cleanupFrequency"
                  value={cleanupFrequency}
                  options={[
                    { label: t('security.audit.cleanup.frequencyOptions.daily'), value: 'daily' },
                    { label: t('security.audit.cleanup.frequencyOptions.weekly'), value: 'weekly' },
                    { label: t('security.audit.cleanup.frequencyOptions.monthly'), value: 'monthly' },
                    { label: t('security.audit.cleanup.frequencyOptions.manual'), value: 'manual' }
                  ]}
                  onChange={(e) => apply(setCleanupFrequency, e.value)}
                  style={{ minWidth: '180px' }}
                />
              }
            />
          </>
        )}
      </SettingsSection>
    </SettingsPage>
  );
};

export default React.memo(AuditSubTab);
