import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import AIClientBrandIcon from './AIClientBrandIcon';
import { railIcons } from '../themes/rail-icons';
import { applyGeneratedRailTint } from './sidebar/tintIconSvg';
import { resolveRemovedIconThemeId } from '../utils/iconThemeColor';
import { useIconColorTick } from '../hooks/useIconColorTick';
import { useTranslation } from '../i18n/hooks/useTranslation';
import { createAppMenu, createContextMenu } from '../utils/appMenuUtils';
import { isIntegratedBrowserEnabled } from '../utils/browserWebview';

const RAIL_WIDTH = 48;
const TIP_DELAY_MS = 300;

function GearIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function BrowserIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3.8 9.5h16.4M3.8 14.5h16.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M12 3.75a14.5 14.5 0 0 1 3.6 8.25 14.5 14.5 0 0 1-3.6 8.25 14.5 14.5 0 0 1-3.6-8.25A14.5 14.5 0 0 1 12 3.75z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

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
  toolsHubActive = false,
  onSectionClick,
  onDropFavorite,
  onAppMenuClick,
  sessionActionIconTheme = 'modern',
  aiClientsEnabled = {},
  onOpenAIClient,
  onShowImportDialog,
  onShowExportDialog,
  onShowImportExportDialog,
  onShowImportWizard,
  onIntegratedBrowserOpen,
  orientation = 'vertical',
  panelOpen = true,
}) => {
  const { t } = useTranslation('common');
  const { t: tHome } = useTranslation('home');
  const iconColorTick = useIconColorTick();
  void iconColorTick;
  const [tip, setTip] = useState(null);
  const [favDragOver, setFavDragOver] = useState(false);
  const tipTimer = useRef(null);

  const hideTip = useCallback(() => {
    if (tipTimer.current) {
      clearTimeout(tipTimer.current);
      tipTimer.current = null;
    }
    setTip(null);
  }, []);

  const showTip = useCallback((event, label, delay = TIP_DELAY_MS) => {
    if (!label) return;
    const target = event.currentTarget;
    if (tipTimer.current) clearTimeout(tipTimer.current);
    const place = () => {
      if (!target.isConnected) return;
      const rect = target.getBoundingClientRect();
      if (orientation === 'horizontal') {
        setTip({ label, placement: 'bottom', top: rect.bottom + 8, left: rect.left + rect.width / 2 });
        return;
      }
      setTip({ label, placement: 'right', top: rect.top + rect.height / 2, left: rect.right + 8 });
    };
    if (delay <= 0) {
      place();
      return;
    }
    tipTimer.current = setTimeout(place, delay);
  }, [orientation]);

  useEffect(() => () => {
    if (tipTimer.current) clearTimeout(tipTimer.current);
  }, []);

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
    hideTip();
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
  }, [onAppMenuClick, onShowImportDialog, onShowExportDialog, onShowImportExportDialog, onShowImportWizard, t, hideTip]);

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

  const tipProps = (label) => ({
    'aria-label': label,
    onMouseEnter: (event) => showTip(event, label),
    onMouseLeave: hideTip,
    onFocus: (event) => {
      const target = event.currentTarget;
      requestAnimationFrame(() => {
        if (!target.isConnected || !target.matches(':focus-visible')) return;
        showTip({ currentTarget: target }, label, 0);
      });
    },
    onBlur: hideTip,
    onMouseDown: hideTip,
  });

  return (
    <div
      className={`sidebar-icon-rail${isHorizontal ? ' sidebar-icon-rail--horizontal' : ''}`}
      role="navigation"
      aria-label={tHome('sidebar.mainSections')}
      style={isHorizontal ? undefined : (panelOpen ? { width: RAIL_WIDTH } : { width: '100%', minWidth: 0, maxWidth: 'none' })}
      onScroll={hideTip}
    >
      <div className="sidebar-icon-rail-sections">
        {visibleSections.map(section => {
          const isActive = section.id === 'tools'
            ? Boolean(toolsHubActive)
            : activeSection === section.id;
          const label = section.labelKey ? t(section.labelKey) : section.label;
          const actionThemeId = resolveRemovedIconThemeId(sessionActionIconTheme, 'action');
          const rawRailIcon = railIcons[actionThemeId]?.[section.id];
          const customIcon = rawRailIcon
            ? applyGeneratedRailTint(rawRailIcon, actionThemeId, section.id)
            : rawRailIcon;
          const isFavDropTarget = section.id === 'favorites' && typeof onDropFavorite === 'function';
          return (
            <button
              key={section.id}
              type="button"
              className={`sidebar-icon-rail-item${isActive ? ' active' : ''}${isFavDropTarget && favDragOver ? ' is-fav-drop-over' : ''}`}
              onClick={() => onSectionClick(section.id)}
              onDragOver={isFavDropTarget ? (e) => {
                if (e.dataTransfer?.types?.includes('application/nodeterm-connection') || window.draggedConnectionNodeRef?.current) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                  if (!favDragOver) setFavDragOver(true);
                }
              } : undefined}
              onDragLeave={isFavDropTarget ? () => setFavDragOver(false) : undefined}
              onDrop={isFavDropTarget ? (e) => {
                e.preventDefault();
                setFavDragOver(false);
                onDropFavorite(e);
              } : undefined}
              aria-pressed={isActive || undefined}
              {...tipProps(label)}
            >
              {customIcon ? (
                <span className="sidebar-rail-svg-wrapper" aria-hidden="true">
                  {customIcon}
                </span>
              ) : (
                <i className={section.icon} style={{ fontSize: '18px' }} aria-hidden="true" />
              )}
            </button>
          );
        })}

        {!isHorizontal && browserAppEnabled && (
          <button
            type="button"
            className="sidebar-icon-rail-item"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('open-browser-tab', {
                detail: { url: 'about:blank', title: 'Navegador' }
              }));
              if (typeof onIntegratedBrowserOpen === 'function') onIntegratedBrowserOpen();
            }}
            {...tipProps(t('tooltips.webBrowser', 'Navegador Web'))}
          >
            <span className="sidebar-rail-svg-wrapper">
              <BrowserIcon />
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
                    className="sidebar-icon-rail-item sidebar-icon-rail-item--brand"
                    onClick={() => onOpenAIClient(clientId)}
                    {...tipProps(tooltip)}
                  >
                    <AIClientBrandIcon tabType={aiClientTabTypes[clientId]} size={18} />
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
                    className="sidebar-icon-rail-item sidebar-icon-rail-item--brand"
                    onClick={() => onOpenAIClient(clientId)}
                    {...tipProps(tooltip)}
                  >
                    <AIClientBrandIcon tabType={aiClientTabTypes[clientId]} size={18} />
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
              className={`sidebar-icon-rail-item${activeSection === 'settings' ? ' active' : ''}`}
              onClick={() => onSectionClick('settings')}
              aria-pressed={activeSection === 'settings' || undefined}
              {...tipProps(t('tooltips.settings'))}
            >
              <span className="sidebar-rail-svg-wrapper" aria-hidden="true">
                <GearIcon />
              </span>
            </button>
            <button
              type="button"
              className="sidebar-icon-rail-item"
              onClick={handleAppMenuClick}
              {...tipProps(t('tooltips.appMenu'))}
            >
              <span className="sidebar-rail-svg-wrapper" aria-hidden="true">
                <MenuIcon />
              </span>
            </button>
          </div>
        </>
      )}

      {tip && typeof document !== 'undefined' && createPortal(
        <div
          className={`sidebar-rail-tooltip sidebar-rail-tooltip--${tip.placement}`}
          style={{ top: tip.top, left: tip.left }}
          role="tooltip"
        >
          {tip.label}
        </div>,
        document.body
      )}
    </div>
  );
});

export default SidebarIconRail;
