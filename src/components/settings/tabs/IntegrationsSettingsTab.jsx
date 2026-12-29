import React, { useState, useEffect } from 'react';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import { appConfirm } from '../../ui/AppConfirm';
import {
  SettingsPage,
  SettingsSection,
  SettingRow,
  notifySettingSaved
} from '../../ui/SettingsPage';
import Toggle from '../../ui/Toggle';
import Button from '../../ui/Button';
import Badge from '../../ui/Badge';
import Icon from '../../ui/Icon';

export const IntegrationsSettingsTab = ({ toastRef }) => {
  const { t } = useTranslation('settings');

  const [mcpConfig, setMcpConfig] = useState({
    enabled: false,
    apiKey: '',
    port: 19800,
    allowRemoteExec: false
  });
  const [mcpStatus, setMcpStatus] = useState({
    running: false,
    port: 19800,
    uptime: 0,
    requestCount: 0
  });

  useEffect(() => {
    if (window.electron?.mcpApi) {
      window.electron.mcpApi.getConfig().then(setMcpConfig).catch(console.error);
      window.electron.mcpApi.getStatus().then(setMcpStatus).catch(console.error);

      const interval = setInterval(() => {
        if (mcpStatus.running || mcpConfig.enabled) {
          window.electron.mcpApi.getStatus().then(setMcpStatus).catch(() => {});
        }
      }, 2000);
      return () => clearInterval(interval);
    }
  }, [mcpConfig.enabled, mcpStatus.running]);

  const saveMcpConfig = async (newConfig) => {
    if (!window.electron?.mcpApi) return;
    setMcpConfig(newConfig);
    const res = await window.electron.mcpApi.saveConfig(newConfig);
    if (res?.success) {
      notifySettingSaved();
      window.electron.mcpApi.getStatus().then(setMcpStatus).catch(() => {});
    } else if (toastRef?.current) {
      toastRef.current.show({
        severity: 'error',
        summary: t('integrationsUi.error'),
        detail: res?.error || t('integrationsUi.saveError'),
        life: 3000
      });
    }
  };

  const generateMcpApiKey = async () => {
    if (!window.electron?.mcpApi) return;
    const res = await window.electron.mcpApi.generateApiKey();
    if (res?.success) {
      saveMcpConfig({ ...mcpConfig, apiKey: res.apiKey });
    }
  };

  const snippet = `"mcpServers": {
  "nodeterm": {
    "command": "npx",
    "args": ["-y", "@kalidus/nodeterm-mcp"],
    "env": {
      "NODETERM_API_KEY": "${mcpConfig.apiKey || t('integrationsUi.generateFirst')}",
      "NODETERM_PORT": "${mcpConfig.port}"
    }
  }
}`;

  const copyText = (text, detail) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    toastRef?.current?.show({ severity: 'success', summary: t('integrationsUi.copied'), detail, life: 2000 });
  };

  const requirements = [
    t('mcp.req1'),
    t('mcp.req2'),
    t('mcp.req3'),
    t('mcp.req4')
  ];

  return (
    <SettingsPage
      title={t('mcp.title')}
      description={t('mcp.description')}
      headerRight={
        <Badge variant={mcpStatus.running ? 'success' : 'neutral'} dot>
          {mcpStatus.running ? t('mcp.running') : t('mcp.stopped')}
        </Badge>
      }
    >
      <SettingsSection title={t('integrationsUi.localServer')}>
        <SettingRow
          icon="Server"
          label={t('mcp.enabled')}
          description={t('integrationsUi.enabledDesc')}
          onRowClick={() => {
            const next = !mcpConfig.enabled;
            saveMcpConfig({ ...mcpConfig, enabled: next }).then(() => {
              if (next && !mcpConfig.apiKey) generateMcpApiKey();
            });
          }}
          control={
            <Toggle
              checked={mcpConfig.enabled}
              onChange={(next) => {
                saveMcpConfig({ ...mcpConfig, enabled: next }).then(() => {
                  if (next && !mcpConfig.apiKey) generateMcpApiKey();
                });
              }}
            />
          }
        />

        <SettingRow
          icon="ShieldAlert"
          label={t('integrationsUi.allowRemoteExec')}
          description={t('integrationsUi.allowRemoteExecDesc')}
          control={
            <Toggle
              checked={Boolean(mcpConfig.allowRemoteExec)}
              onChange={(enable) => {
                if (enable) {
                  appConfirm({
                    message: t('integrationsUi.confirmRisk'),
                    header: t('integrationsUi.confirmRiskHeader'),
                    severity: 'warn',
                    acceptLabel: t('integrationsUi.enable'),
                    rejectLabel: t('integrationsUi.cancel')
                  }).then((ok) => {
                    if (ok) saveMcpConfig({ ...mcpConfig, allowRemoteExec: true });
                  });
                } else {
                  saveMcpConfig({ ...mcpConfig, allowRemoteExec: false });
                }
              }}
            />
          }
        />

        <SettingRow
          icon="Network"
          label={t('mcp.port')}
          description={t('integrationsUi.portDesc')}
          modified={mcpConfig.port !== 19800}
          onReset={() => saveMcpConfig({ ...mcpConfig, port: 19800 })}
          control={
            <InputNumber
              value={mcpConfig.port}
              onValueChange={(e) => setMcpConfig({ ...mcpConfig, port: e.value })}
              onBlur={() => saveMcpConfig(mcpConfig)}
              useGrouping={false}
              min={1024}
              max={65535}
              style={{ width: '120px' }}
            />
          }
        />

        <SettingRow
          icon="KeyRound"
          align="start"
          label={t('mcp.apiKey')}
          description={t('integrationsUi.apiKeyDesc')}
        >
          <div style={{ display: 'flex', gap: 'var(--nt-space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
            <InputText
              value={mcpConfig.apiKey}
              readOnly
              type="password"
              placeholder={t('integrationsUi.noKey')}
              style={{ flex: 1, minWidth: '200px', fontFamily: 'var(--nt-font-mono)' }}
            />
            <Button
              variant="secondary"
              size="sm"
              icon="Copy"
              disabled={!mcpConfig.apiKey}
              onClick={() => copyText(mcpConfig.apiKey, t('integrationsUi.apiKeyCopied'))}
            >
              {t('integrationsUi.copy')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="RefreshCw"
              onClick={() => {
                if (mcpConfig.apiKey) {
                  appConfirm({
                    message: t('integrationsUi.regenConfirm'),
                    header: t('integrationsUi.regenHeader'),
                    severity: 'warn',
                    acceptLabel: t('integrationsUi.regenerate'),
                    rejectLabel: t('integrationsUi.cancel')
                  }).then((ok) => {
                    if (ok) generateMcpApiKey();
                  });
                } else {
                  generateMcpApiKey();
                }
              }}
            >
              {t('mcp.generateKey')}
            </Button>
          </div>
        </SettingRow>
      </SettingsSection>

      <SettingsSection
        title={t('mcp.configSnippets')}
        description={t('integrationsUi.snippetDesc')}
        disabled={!mcpConfig.enabled}
        action={
          <Button
            variant="ghost"
            size="sm"
            icon="Copy"
            onClick={() => copyText(snippet, t('integrationsUi.snippetCopied'))}
          >
            {t('integrationsUi.copyJson')}
          </Button>
        }
        padded
      >
        <pre className="nt-code-block">{snippet}</pre>
      </SettingsSection>

      <div className="nt-settings-grid-2">
        <SettingsSection title={t('mcp.requirements')} padded>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--nt-space-2)' }}>
            {requirements.map((req) => (
              <li key={req} style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)', fontSize: 'var(--nt-text-sm)', color: 'var(--nt-color-text-muted)' }}>
                <Icon name="Check" size={14} style={{ color: 'var(--nt-color-success)', flexShrink: 0 }} />
                <span>{req}</span>
              </li>
            ))}
          </ul>
        </SettingsSection>

        <SettingsSection title={t('integrationsUi.liveActivity')}>
          <div className="nt-kv-grid">
            <div className="nt-kv-item">
              <span className="nt-kv-item__label">{t('integrationsUi.uptime')}</span>
              <span className="nt-kv-item__value">
                {mcpStatus.uptime > 0
                  ? `${Math.floor(mcpStatus.uptime / 60)}m ${mcpStatus.uptime % 60}s`
                  : '0s'}
              </span>
            </div>
            <div className="nt-kv-item">
              <span className="nt-kv-item__label">{t('integrationsUi.requests')}</span>
              <span className="nt-kv-item__value">{mcpStatus.requestCount || 0}</span>
            </div>
            <div className="nt-kv-item">
              <span className="nt-kv-item__label">{t('integrationsUi.sshSessions')}</span>
              <span className="nt-kv-item__value">{mcpStatus.activeConnections || 0}</span>
            </div>
          </div>
        </SettingsSection>
      </div>
    </SettingsPage>
  );
};

export default IntegrationsSettingsTab;
