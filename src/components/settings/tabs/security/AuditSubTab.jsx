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

const formatDate = (dateVal, fallback = 'N/A') => {
  if (!dateVal) return fallback;
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return fallback;
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
  } catch {
    return fallback;
  }
};

const AuditSubTab = ({ onHide, showToast, isVisible = true }) => {
  const { t } = useTranslation('settings');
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
        showToast?.('warn', 'No disponible', 'El selector de directorios requiere la app de escritorio');
        return;
      }
      const result = await window.electron.dialog.showOpenDialog({
        properties: ['openDirectory'],
        title: t('security.audit.autoRecording.selectFolder') || 'Seleccionar carpeta para grabaciones'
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
          showToast?.('error', 'Error', setResult?.error || 'No se pudo cambiar la ubicación');
        }
        setLoadingPath(false);
      }
    } catch {
      showToast?.('error', 'Error', 'No se pudo abrir el selector de carpeta');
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
      message: '¿Ejecutar ahora la limpieza manual de grabaciones antiguas?',
      header: 'Confirmar limpieza',
      severity: 'warn',
      acceptLabel: 'Limpiar',
      rejectLabel: 'Cancelar'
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
            'Limpieza completada',
            `Se eliminaron ${result.deletedFiles || 0} archivos (${formatBytes(result.freedSpace || 0)} liberados)`
          );
          const statsResult = await window.electron.ipcRenderer.invoke('audit:get-stats');
          if (statsResult?.success) setAuditStats(statsResult.stats);
        } else {
          showToast?.('error', 'Error en limpieza', result?.error || 'Error desconocido');
        }
      }
    } catch {
      showToast?.('error', 'Error', 'Error ejecutando limpieza manual');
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
              title: 'Auditoría Global',
              recordings: result.recordings
            }
          }));
        } else {
          showToast?.('info', 'Sin grabaciones', 'No hay grabaciones disponibles todavía.');
        }
      }
    } catch {
      showToast?.('error', 'Error', 'Error al cargar grabaciones');
    }
  };

  return (
    <SettingsPage
      title={t('security.audit.title') || 'Auditoría y grabación'}
      description={
        t('security.audit.description') ||
        'Configura la grabación automática de sesiones SSH y las políticas de retención en disco.'
      }
      headerRight={
        <Button variant="secondary" size="sm" icon="Video" onClick={handleViewAuditFiles}>
          {t('security.audit.cleanup.viewFiles') || 'Ver grabaciones'}
        </Button>
      }
    >
      <SettingsSection title="Almacenamiento actual">
        <div className="nt-kv-grid">
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('security.audit.stats.files') || 'Archivos'}</span>
            <span className="nt-kv-item__value">{auditStats?.fileCount || 0}</span>
          </div>
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('security.audit.stats.totalSize') || 'Espacio ocupado'}</span>
            <span className="nt-kv-item__value">{formatBytes(auditStats?.totalSize || 0)}</span>
          </div>
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('security.audit.stats.oldest') || 'Más antiguo'}</span>
            <span className="nt-kv-item__value">{formatDate(auditStats?.oldestFile)}</span>
          </div>
          <div className="nt-kv-item">
            <span className="nt-kv-item__label">{t('security.audit.stats.lastCleanup') || 'Última limpieza'}</span>
            <span className="nt-kv-item__value">
              {formatDate(auditStats?.lastCleanup, t('security.audit.stats.never') || 'Nunca')}
            </span>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title={t('security.audit.autoRecording.title') || 'Grabación automática de sesiones SSH'}>
        <SettingRow
          icon="Video"
          label={t('security.audit.autoRecording.enable') || 'Activar grabación automática'}
          htmlFor="autoRecording"
          description={t('security.audit.autoRecording.enableDescription') || 'Registra automáticamente todas las sesiones SSH iniciadas.'}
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
              label={t('security.audit.autoRecording.quality') || 'Calidad de grabación'}
              description={t('security.audit.autoRecording.qualityDescription') || 'Nivel de detalle capturado durante la sesión.'}
              modified={recordingQuality !== 'medium'}
              onReset={() => apply(setRecordingQuality, 'medium')}
              control={
                <Dropdown
                  id="recordingQuality"
                  value={recordingQuality}
                  options={[
                    { label: t('security.audit.autoRecording.qualityOptions.high') || 'Alta (todos los eventos)', value: 'high' },
                    { label: t('security.audit.autoRecording.qualityOptions.medium') || 'Media (eventos relevantes)', value: 'medium' },
                    { label: t('security.audit.autoRecording.qualityOptions.low') || 'Baja (solo comandos)', value: 'low' }
                  ]}
                  onChange={(e) => apply(setRecordingQuality, e.value)}
                  style={{ minWidth: '210px' }}
                />
              }
            />

            <SettingRow
              icon="Lock"
              label={t('security.audit.autoRecording.encrypt') || 'Cifrar grabaciones con clave maestra'}
              htmlFor="encryptRecordings"
              description={t('security.audit.autoRecording.encryptDescription') || 'Cifra los archivos en disco si tienes una clave maestra configurada.'}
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
              label={t('security.audit.autoRecording.location') || 'Carpeta de grabaciones'}
              description={
                isDefaultPath
                  ? (t('security.audit.autoRecording.locationDefault') || 'Ubicación predeterminada del perfil de usuario.')
                  : 'Ubicación personalizada.'
              }
              modified={!isDefaultPath}
              onReset={!isDefaultPath ? handleRestoreFolder : undefined}
            >
              <div style={{ display: 'flex', gap: 'var(--nt-space-2)', alignItems: 'center' }}>
                <InputText
                  value={recordingPath || ''}
                  readOnly
                  placeholder={loadingPath ? 'Cargando…' : 'Ruta de grabaciones'}
                  style={{ flex: 1, fontFamily: 'var(--nt-font-mono)', fontSize: 'var(--nt-text-xs)' }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  icon="FolderOpen"
                  disabled={loadingPath}
                  onClick={handleSelectFolder}
                >
                  {t('security.audit.autoRecording.changeLocation') || 'Cambiar'}
                </Button>
              </div>
            </SettingRow>
          </>
        )}
      </SettingsSection>

      <SettingsSection
        title={t('security.audit.cleanup.title') || 'Retención y limpieza automática'}
        action={
          <Button
            variant="secondary"
            size="sm"
            icon="Trash2"
            loading={isLoading}
            disabled={!autoCleanupEnabled}
            onClick={handleManualCleanup}
          >
            {t('security.audit.cleanup.runNow') || 'Limpiar ahora'}
          </Button>
        }
      >
        <SettingRow
          icon="RefreshCw"
          label={t('security.audit.cleanup.enable') || 'Activar limpieza automática'}
          htmlFor="autoCleanup"
          description={t('security.audit.cleanup.enableDescription') || 'Elimina grabaciones antiguas cuando superan el tiempo o espacio configurados.'}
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
              label={(t('security.audit.cleanup.retentionDays') || 'Días de retención: {days}').replace('{days}', String(retentionDays))}
              description={t('security.audit.cleanup.retentionDescription') || 'Las grabaciones más antiguas se eliminarán automáticamente.'}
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
              label={(t('security.audit.cleanup.maxStorage') || 'Espacio máximo: {size} GB').replace('{size}', String(maxStorageSize))}
              description={t('security.audit.cleanup.maxStorageDescription') || 'Límite total de almacenamiento reservado para auditoría.'}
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
              label={t('security.audit.cleanup.onStartup') || 'Revisar al iniciar la aplicación'}
              htmlFor="cleanupOnStartup"
              description={t('security.audit.cleanup.onStartupDescription') || 'Ejecuta la política de retención al arrancar NodeTerm.'}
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
              label={t('security.audit.cleanup.frequency') || 'Frecuencia de revisión'}
              description={t('security.audit.cleanup.frequencyDescription') || 'Periodicidad de la limpieza en segundo plano.'}
              modified={cleanupFrequency !== 'weekly'}
              onReset={() => apply(setCleanupFrequency, 'weekly')}
              control={
                <Dropdown
                  id="cleanupFrequency"
                  value={cleanupFrequency}
                  options={[
                    { label: t('security.audit.cleanup.frequencyOptions.daily') || 'Diaria', value: 'daily' },
                    { label: t('security.audit.cleanup.frequencyOptions.weekly') || 'Semanal', value: 'weekly' },
                    { label: t('security.audit.cleanup.frequencyOptions.monthly') || 'Mensual', value: 'monthly' },
                    { label: t('security.audit.cleanup.frequencyOptions.manual') || 'Solo manual', value: 'manual' }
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
