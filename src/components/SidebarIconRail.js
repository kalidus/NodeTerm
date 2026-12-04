import React, { useCallback, useEffect, useId, useState } from 'react';
import AIClientBrandIcon from './AIClientBrandIcon';
import {
  sessionActionIconThemes,
  ensureSessionActionIconTheme,
  onSessionActionIconThemeLoaded
} from '../themes/session-action-icons';
import { railIcons } from '../themes/rail-icons';
import { useTranslation } from '../i18n/hooks/useTranslation';
import { createAppMenu, createContextMenu } from '../utils/appMenuUtils';
import { isIntegratedBrowserEnabled } from '../utils/browserWebview';

const ICON_SIZE = 22;
const RAIL_WIDTH = 48;

const SECTIONS = [
  { id: 'connections', icon: 'pi pi-server', color: '#4fc3f7', labelKey: 'tooltips.connections' },
  { id: 'passwords',  icon: 'pi pi-shield',  color: '#ef9a9a', labelKey: 'tooltips.passwords' },
  { id: 'documents',  icon: 'pi pi-book',    color: '#64b5f6', labelKey: 'tooltips.library' },
  { id: 'favorites',  icon: 'pi pi-star-fill', color: '#ffc107', labelKey: 'tooltips.showFavorites' },
  { id: 'tools',      icon: 'pi pi-wrench',  color: '#06b6d4', labelKey: 'tooltips.tools' },
];

const LAUNCHER_SECTION_IDS = new Set(['connections', 'passwords', 'documents', 'favorites']);

const SidebarIconRail = React.memo(({
  activeSection,
  panelOpen,
  toolsHubActive = false,
  onSectionClick,
  onSettingsClick,
  onAppMenuClick,
  sessionActionIconTheme = 'modern',
  aiClientsEnabled = {},
  onOpenAIClient,
  viewMode,
  onShowImportDialog,
  onShowExportDialog,
  onShowImportExportDialog,
  onShowImportWizard,
  onIntegratedBrowserOpen,
  orientation = 'vertical',
}) => {
  const { t } = useTranslation('common');
  const browserGradId = `railBrowserGrad-${useId().replace(/:/g, '')}`;
  const [actionPackVersion, setActionPackVersion] = useState(0);

  useEffect(() => {
    ensureSessionActionIconTheme(sessionActionIconTheme);
  }, [sessionActionIconTheme]);
  useEffect(() => {
    return onSessionActionIconThemeLoaded((id) => {
      if ((sessionActionIconTheme || 'modern') !== id) return;
      setActionPackVersion((v) => v + 1);
    });
  }, [sessionActionIconTheme]);
  void actionPackVersion;

  // Fuente de verdad: evento + localStorage (la prop sola no bastaba para ocultar el icono)
  const [browserAppEnabled, setBrowserAppEnabled] = useState(() => isIntegratedBrowserEnabled());

  useEffect(() => {
    const syncBrowserFlag = (e) => {
      const cfg = e?.detail?.config;
      if (cfg && typeof cfg === 'object' && Object.prototype.hasOwnProperty.call(cfg, 'browser')) {
        setBrowserAppEnabled(cfg.browser !== false);
        return;
      }
      setBrowserAppEnabled(isIntegratedBrowserEnabled());
    };

    window.addEventListener('ai-clients-config-changed', syncBrowserFlag);
    return () => window.removeEventListener('ai-clients-config-changed', syncBrowserFlag);
  }, []);

  useEffect(() => {
    if (!Object.prototype.hasOwnProperty.call(aiClientsEnabled, 'browser')) return;
    setBrowserAppEnabled(aiClientsEnabled.browser !== false);
  }, [aiClientsEnabled.browser]);

  const handleAppMenuClick = useCallback((event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (typeof onAppMenuClick === 'function') {
      onAppMenuClick(event);
      return;
    }
    const importCallback = onShowImportDialog || (() => {});
    const exportCallback = onShowExportDialog || (() => {});
    const importExportCallback = onShowImportExportDialog || (() => {});
    const wizardCallback = onShowImportWizard || (() => {});
    const menuStructure = createAppMenu(importCallback, exportCallback, importExportCallback, t, wizardCallback);
    createContextMenu(event, menuStructure, 'app-context-menu-sidebar');
  }, [onAppMenuClick, onShowImportDialog, onShowExportDialog, onShowImportExportDialog, onShowImportWizard, t]);

  const cliClients = ['opencode', 'codexcli', 'antigravitycli', 'hermescli', 'claude'];
  const appClients = ['anythingllm', 'openwebui', 'librechat', 'agentzero', 'openclaw', 'opennotebook'];

  const hasAnyCli = cliClients.some(c => aiClientsEnabled[c]);
  const hasAnyApp = appClients.some(c => aiClientsEnabled[c]);
  const hasAnyAI = hasAnyCli || hasAnyApp;

  const aiClientTabTypes = {

    opencode: 'opencode',
    codexcli: 'codexcli',
    antigravitycli: 'antigravitycli',
    hermescli: 'hermescli',
    claude: 'claude',
    anythingllm: 'anything-llm',
    openwebui: 'openwebui',
    librechat: 'librechat',
    agentzero: 'agentzero',
    openclaw: 'openclaw',
    opennotebook: 'open-notebook',
  };

  const aiClientTooltips = {

    opencode: 'tooltips.openCode',
    codexcli: 'tooltips.codexCLI',
    antigravitycli: 'tooltips.antigravityCLI',
    hermescli: 'tooltips.hermesCLI',
    claude: 'tooltips.claudeCode',
    anythingllm: 'tooltips.anythingLLM',
    openwebui: 'tooltips.openWebUI',
    librechat: 'tooltips.libreChat',
    agentzero: null,
    openclaw: null,
    opennotebook: null,
  };

  const aiClientLabelsFallback = {
    opencode: 'OpenCode',
    codexcli: 'Codex CLI',
    antigravitycli: 'Antigravity CLI',
    hermescli: 'Hermes Agent',
    claude: 'Claude Code',
    anythingllm: 'AnythingLLM',
    openwebui: 'Open WebUI',
    librechat: 'LibreChat',
    agentzero: 'Agent Zero',
    openclaw: 'OpenClaw',
    opennotebook: 'Open Notebook',
  };

  const isHorizontal = orientation === 'horizontal';
  const visibleSections = isHorizontal
    ? SECTIONS.filter((section) => LAUNCHER_SECTION_IDS.has(section.id))
    : SECTIONS;

  return (
    <div
      className={`sidebar-icon-rail${isHorizontal ? ' sidebar-icon-rail--horizontal' : ''}`}
      role="navigation"
      aria-label="Secciones principales"
      style={isHorizontal ? undefined : { width: RAIL_WIDTH }}
    >
      {/* Main sections */}
      <div className="sidebar-icon-rail-sections">
        {visibleSections.map(section => {
          const isActive = section.id === 'tools'
            ? toolsHubActive || (panelOpen && activeSection === section.id)
            : panelOpen && activeSection === section.id;
          const tooltip = section.labelKey ? t(section.labelKey) : section.label;
          const customIcon = railIcons[sessionActionIconTheme]?.[section.id];
          return (
            <button
              key={section.id}
              type="button"
              className={`sidebar-icon-rail-item${isActive ? ' active' : ''}`}
              onClick={() => onSectionClick(section.id)}
              title={tooltip}
              aria-label={tooltip}
              aria-pressed={isActive || undefined}
              style={{ '--rail-item-color': section.color }}
            >
              {customIcon ? (
                <span className="sidebar-rail-svg-wrapper" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }} aria-hidden="true">
                  {customIcon}
                </span>
              ) : (
                <i className={section.icon} style={{ fontSize: `${Math.round(ICON_SIZE * 0.75)}px` }} aria-hidden="true" />
              )}
            </button>
          );
        })}

        {/* Navegador Web Integrado (Apps → browser; default ON) — no en launcher */}
        {!isHorizontal && browserAppEnabled && (
          <button
            type="button"
            className="sidebar-icon-rail-item"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('open-browser-tab', {
                detail: {
                  url: 'about:blank',
                  title: 'Navegador'
                }
              }));
              if (typeof onIntegratedBrowserOpen === 'function') onIntegratedBrowserOpen();
            }}
            title={t('tooltips.webBrowser', 'Navegador Web')}
            aria-label={t('tooltips.webBrowser', 'Navegador Web')}
            style={{ '--rail-item-color': '#38bdf8' }}
          >
            <span className="sidebar-rail-svg-wrapper" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id={browserGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#0284c7" />
                  </linearGradient>
                </defs>
                <circle cx="12" cy="12" r="9" stroke={`url(#${browserGradId})`} strokeWidth="1.8" />
                <path d="M3.6 9h16.8M3.6 15h16.8" stroke={`url(#${browserGradId})`} strokeWidth="1.5" strokeLinecap="round" />
                <path d="M12 3a15.3 15.3 0 0 1 4 9 15.3 15.3 0 0 1-4 9 15.3 15.3 0 0 1-4-9 15.3 15.3 0 0 1 4-9z" stroke={`url(#${browserGradId})`} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </button>
        )}
      </div>

      {!isHorizontal && (
        <>
          {/* Separator */}
          <div className="sidebar-icon-rail-separator" />

          {/* AI Clients */}
          {hasAnyAI && (
            <div className="sidebar-icon-rail-ai">
              {cliClients.map(clientId => {
                if (!aiClientsEnabled[clientId]) return null;
                const tooltipKey = aiClientTooltips[clientId];
                const tooltip = tooltipKey ? t(tooltipKey, aiClientLabelsFallback[clientId]) : (aiClientLabelsFallback[clientId] || clientId);
                return (
                  <button
                    key={clientId}
                    type="button"
                    className="sidebar-icon-rail-item"
                    onClick={() => onOpenAIClient(clientId)}
                    title={tooltip}
                    aria-label={tooltip}
                  >
                    <AIClientBrandIcon tabType={aiClientTabTypes[clientId]} size={Math.round(ICON_SIZE * 0.85)} />
                  </button>
                );
              })}

              {hasAnyCli && hasAnyApp && (
                <div className="sidebar-icon-rail-separator mini" aria-hidden="true" />
              )}

              {appClients.map(clientId => {
                if (!aiClientsEnabled[clientId]) return null;
                const tooltipKey = aiClientTooltips[clientId];
                const tooltip = tooltipKey ? t(tooltipKey, aiClientLabelsFallback[clientId]) : (aiClientLabelsFallback[clientId] || clientId);

                return (
                  <button
                    key={clientId}
                    type="button"
                    className="sidebar-icon-rail-item"
                    onClick={() => onOpenAIClient(clientId)}
                    title={tooltip}
                    aria-label={tooltip}
                  >
                    <AIClientBrandIcon tabType={aiClientTabTypes[clientId]} size={Math.round(ICON_SIZE * 0.85)} />
                  </button>
                );
              })}
            </div>
          )}

          {/* Spacer */}
          <div style={{ flex: 1 }} aria-hidden="true" />

          {/* Bottom actions */}
          <div className="sidebar-icon-rail-bottom">
            <button
              type="button"
              className={`sidebar-icon-rail-item${panelOpen && activeSection === 'settings' ? ' active' : ''}`}
              onClick={() => onSectionClick('settings')}
              title={t('tooltips.settings')}
              aria-label={t('tooltips.settings')}
              aria-pressed={(panelOpen && activeSection === 'settings') || undefined}
              style={{ '--rail-item-color': '#a78bfa' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: ICON_SIZE, height: ICON_SIZE }} aria-hidden="true">
                {sessionActionIconThemes[sessionActionIconTheme]?.icons.settings || sessionActionIconThemes.modern.icons.settings}
              </span>
            </button>
            <button
              type="button"
              className="sidebar-icon-rail-item"
              onClick={handleAppMenuClick}
              title={t('tooltips.appMenu')}
              aria-label={t('tooltips.appMenu')}
              style={{ '--rail-item-color': 'var(--ui-sidebar-text)' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: ICON_SIZE, height: ICON_SIZE }}>
                {sessionActionIconThemes[sessionActionIconTheme]?.icons.menu || sessionActionIconThemes.modern?.icons?.menu || (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="18" x2="21" y2="18" />
                  </svg>
                )}
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
});

export default SidebarIconRail;
