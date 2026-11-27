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
  const tr = (key, fallback) => {
    const val = t(key);
    return !val || val === key || val.startsWith('settings.') ? fallback : val;
  };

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
        summary: 'Error',
        detail: res?.error || 'Error guardando configuración MCP',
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
      "NODETERM_API_KEY": "${mcpConfig.apiKey || 'GENERAR_CLAVE_PRIMERO'}",
      "NODETERM_PORT": "${mcpConfig.port}"
    }
  }
}`;

  const copyText = (text, detail) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    toastRef?.current?.show({ severity: 'success', summary: 'Copiado', detail, life: 2000 });
  };

  const requirements = [
    tr('mcp.req1', 'NodeTerm debe permanecer abierto'),
    tr('mcp.req2', 'La bóveda de contraseñas debe estar desbloqueada'),
    tr('mcp.req3', 'El servidor MCP debe estar habilitado arriba'),
    tr('mcp.req4', 'La clave API configurada en el cliente debe coincidir')
  ];

  return (
    <SettingsPage
      title={tr('mcp.title', 'Integración MCP')}
      description={tr('mcp.description', 'Permite que herramientas de IA externas interactúen con NodeTerm de forma controlada.')}
      headerRight={
        <Badge variant={mcpStatus.running ? 'success' : 'neutral'} dot>
          {mcpStatus.running ? tr('mcp.running', 'Activo') : tr('mcp.stopped', 'Inactivo')}
        </Badge>
      }
    >
      <SettingsSection title="Servidor MCP local">
        <SettingRow
          icon="Server"
          label={tr('mcp.enabled', 'Habilitar servidor MCP')}
          description="Expone un endpoint local autenticado para agentes compatibles con Model Context Protocol."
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
          label={tr('mcp.allowRemoteExec', 'Permitir ejecución remota (SSH / terminal)')}
          description="Desactivado por defecto. Permite a los clientes MCP ejecutar comandos en sesiones abiertas."
          control={
            <Toggle
              checked={Boolean(mcpConfig.allowRemoteExec)}
              onChange={(enable) => {
                if (enable) {
                  appConfirm({
                    message: 'Los agentes MCP podrán ejecutar comandos SSH y en terminales abiertas. ¿Continuar?',
                    header: 'Confirmar riesgo',
                    severity: 'warn',
                    acceptLabel: 'Activar',
                    rejectLabel: 'Cancelar'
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
          label={tr('mcp.port', 'Puerto local')}
          description="Puerto TCP de loopback donde escucha el servidor MCP."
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
          label={tr('mcp.apiKey', 'Clave API')}
          description="Credencial secreta requerida por cualquier cliente MCP para autenticarse."
        >
          <div style={{ display: 'flex', gap: 'var(--nt-space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
            <InputText
              value={mcpConfig.apiKey}
              readOnly
              type="password"
              placeholder="Sin clave generada"
              style={{ flex: 1, minWidth: '200px', fontFamily: 'var(--nt-font-mono)' }}
            />
            <Button
              variant="secondary"
              size="sm"
              icon="Copy"
              disabled={!mcpConfig.apiKey}
              onClick={() => copyText(mcpConfig.apiKey, 'API Key copiada al portapapeles')}
            >
              Copiar
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="RefreshCw"
              onClick={() => {
                if (mcpConfig.apiKey) {
                  appConfirm({
                    message: '¿Generar una nueva clave? Tendrás que actualizarla en tus clientes MCP.',
                    header: 'Regenerar clave API',
                    severity: 'warn',
                    acceptLabel: 'Regenerar',
                    rejectLabel: 'Cancelar'
                  }).then((ok) => {
                    if (ok) generateMcpApiKey();
                  });
                } else {
                  generateMcpApiKey();
                }
              }}
            >
              {tr('mcp.generateKey', 'Generar')}
            </Button>
          </div>
        </SettingRow>
      </SettingsSection>

      <SettingsSection
        title={tr('mcp.configSnippets', 'Configuración del cliente MCP')}
        description="Pega este bloque en la configuración MCP de tu editor o agente (Cursor, Claude Desktop, Antigravity)."
        disabled={!mcpConfig.enabled}
        action={
          <Button
            variant="ghost"
            size="sm"
            icon="Copy"
            onClick={() => copyText(snippet, 'Configuración copiada al portapapeles')}
          >
            Copiar JSON
          </Button>
        }
        padded
      >
        <pre className="nt-code-block">{snippet}</pre>
      </SettingsSection>

      <div className="nt-settings-grid-2">
        <SettingsSection title={tr('mcp.requirements', 'Requisitos')} padded>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--nt-space-2)' }}>
            {requirements.map((req) => (
              <li key={req} style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)', fontSize: 'var(--nt-text-sm)', color: 'var(--nt-color-text-muted)' }}>
                <Icon name="Check" size={14} style={{ color: 'var(--nt-color-success)', flexShrink: 0 }} />
                <span>{req}</span>
              </li>
            ))}
          </ul>
        </SettingsSection>

        <SettingsSection title="Actividad en vivo">
          <div className="nt-kv-grid">
            <div className="nt-kv-item">
              <span className="nt-kv-item__label">Tiempo activo</span>
              <span className="nt-kv-item__value">
                {mcpStatus.uptime > 0
                  ? `${Math.floor(mcpStatus.uptime / 60)}m ${mcpStatus.uptime % 60}s`
                  : '0s'}
              </span>
            </div>
            <div className="nt-kv-item">
              <span className="nt-kv-item__label">Peticiones</span>
              <span className="nt-kv-item__value">{mcpStatus.requestCount || 0}</span>
            </div>
            <div className="nt-kv-item">
              <span className="nt-kv-item__label">Sesiones SSH</span>
              <span className="nt-kv-item__value">{mcpStatus.activeConnections || 0}</span>
            </div>
          </div>
        </SettingsSection>
      </div>
    </SettingsPage>
  );
};

export default IntegrationsSettingsTab;
