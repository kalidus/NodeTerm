import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Badge } from 'primereact/badge';
import Toggle from './ui/Toggle';
import { Button } from 'primereact/button';
import { Password } from 'primereact/password';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { Dropdown } from 'primereact/dropdown';
import { Accordion, AccordionTab } from 'primereact/accordion';
import { Toast } from 'primereact/toast';
import { ProgressBar } from 'primereact/progressbar';
import AIClientBrandIcon from './AIClientBrandIcon';
import NodeTermAppIcon from './NodeTermAppIcon';
import { useTranslation } from '../i18n/hooks/useTranslation';
import '../styles/components/apps-tab.css';

const AI_CLIENTS_STORAGE_KEY = 'ai_clients_enabled';

const isWindowsPlatform = () =>
  (typeof window !== 'undefined' && window.electron?.platform === 'win32') ||
  (typeof navigator !== 'undefined' && /windows/i.test(navigator.userAgent || ''));

const APP_CATEGORY_META = {
  services: { label: 'Servicio', mod: 'servicio' },
  connectivity: { label: 'Servicio', mod: 'servicio' },
  cli: { label: 'IA CLI', mod: 'ia-cli' },
  webapps: { label: 'IA WEB', mod: 'ia-web' }
};

const CategoryTypeBadge = ({ category, size = 'md', t }) => {
  const meta = APP_CATEGORY_META[category];
  if (!meta) return null;
  const label = category === 'cli' ? t('appsUi.pillCli') : category === 'webapps' ? t('appsUi.pillWeb') : t('appsUi.service');
  return (
    <span
      className={`apps-type-badge apps-type-badge--${meta.mod} apps-type-badge--${size}`}
      title={label}
    >
      {label}
    </span>
  );
};

/**
 * AppsTab — configuración unificada de aplicaciones (Guacamole, CLI, Web Docker).
 * Layout hero + galería (estilo tienda) integrado en el diálogo de ajustes.
 */
const SUBTAB_DEFAULT_APP = {
  guacamole: 'guacamole',
  rdp: 'guacamole',
  ai: 'claude',
  cygwin: 'cygwin'
};

const AppsTab = ({
  themeColors,
  activeSubTab,
  isActive = true
}) => {
  const { t } = useTranslation('settings');
  const toast = useRef(null);
  const isWindows = isWindowsPlatform();

  // Estado para cada cliente/servicio (Guacamole off; browser ON; cygwin ON en Windows)
  const [clients, setClients] = useState({
    guacamole: false,
    cygwin: isWindows,
    browser: true,
    claude: false,
    opencode: false,
    codexcli: false,
    antigravitycli: false,
    hermescli: false,
    anythingllm: false,
    openwebui: false,
    librechat: false,
    agentzero: false,
    openclaw: false,
    opennotebook: false
  });

  // Estado autónomo para el backend Guacamole (guacd) y parámetros
  const [guacdStatus, setGuacdStatus] = useState({ isRunning: false, host: '127.0.0.1', port: 4822, method: 'docker' });
  const [guacdPreferredMethod, setGuacdPreferredMethod] = useState('docker');
  const [guacdRestarting, setGuacdRestarting] = useState(false);
  const [rdpSessionActivityMinutes, setRdpSessionActivityMinutes] = useState(120);
  const [rdpIdleMinutes, setRdpIdleMinutes] = useState(1);
  const [rdpResizeDebounceMs, setRdpResizeDebounceMs] = useState(300);
  const [rdpResizeAckTimeoutMs, setRdpResizeAckTimeoutMs] = useState(1500);
  const [rdpGuacdInactivityMs, setRdpGuacdInactivityMs] = useState(0);

  const methodOptions = useMemo(() => isWindows
    ? [
        { label: t('appsUi.methodDockerWin'), value: 'docker' },
        { label: t('appsUi.methodWsl'), value: 'wsl' }
      ]
    : [
        { label: t('appsUi.methodDocker'), value: 'docker' },
        { label: t('appsUi.methodNative'), value: 'native' }
      ], [isWindows, t]);

  // Estado de carga para verificar servicios Docker
  const [dockerStatus, setDockerStatus] = useState({
    anythingllm: { loading: false, running: false, updateAvailable: false, error: null },
    openwebui: { loading: false, running: false, updateAvailable: false, error: null },
    librechat: { loading: false, running: false, updateAvailable: false, error: null },
    agentzero: { loading: false, running: false, updateAvailable: false, error: null },
    openclaw: { loading: false, running: false, updateAvailable: false, error: null },
    opennotebook: { loading: false, running: false, updateAvailable: false, error: null }
  });

  const [claudeCliStatus, setClaudeCliStatus] = useState({
    loading: false, installed: false, installing: false, version: null, binaryPath: null, error: null
  });
  const [openCodeCliStatus, setOpenCodeCliStatus] = useState({
    loading: false, installed: false, installing: false, version: null, binaryPath: null, error: null
  });
  const [codexCliStatus, setCodexCliStatus] = useState({
    loading: false, installed: false, installing: false, version: null, binaryPath: null, error: null
  });
  const [codexApiKeyInput, setCodexApiKeyInput] = useState('');
  const [codexApiKeySaved, setCodexApiKeySaved] = useState(false);
  const [antigravityCliStatus, setAntigravityCliStatus] = useState({
    loading: false, installed: false, installing: false, version: null, binaryPath: null, error: null
  });
  const [hermesCliStatus, setHermesCliStatus] = useState({
    loading: false, installed: false, installing: false, version: null, binaryPath: null, error: null
  });
  const [cygwinStatus, setCygwinStatus] = useState({
    loading: false,
    installed: false,
    installing: false,
    uninstalling: false,
    root: null,
    path: null,
    tier: null,
    packageVersion: null,
    source: null,
    bundled: false,
    upgraded: false,
    progressPhase: null,
    progressPercent: 0,
    error: null
  });
  const [cygwinTier, setCygwinTier] = useState('medium');
  const cygwinTierOptions = [
    { label: t('appsUi.cygwinMedium'), value: 'medium' },
    { label: t('appsUi.cygwinFull'), value: 'full' }
  ];

  // Estados para configuración detallada de los CLIs
  const [claudeConfig, setClaudeConfig] = useState({ binaryPath: '', defaultModel: '', extraArgs: '', authToken: '' });
  const [openCodeConfig, setOpenCodeConfig] = useState({ binaryPath: '', extraArgs: '' });
  const [codexCliConfig, setCodexCliConfig] = useState({ binaryPath: '', extraArgs: '', apiKey: '' });
  const [antigravityCliConfig, setAntigravityCliConfig] = useState({ binaryPath: '', extraArgs: '' });
  const [hermesCliConfig, setHermesCliConfig] = useState({ binaryPath: '', extraArgs: '' });

  // UI state — master-detail
  const [selectedAppKey, setSelectedAppKey] = useState('guacamole');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [advancedAccordionIndex, setAdvancedAccordionIndex] = useState(null);

  // Cargar configuración desde localStorage y backend al montar
  useEffect(() => {
    const saved = localStorage.getItem(AI_CLIENTS_STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const { geminicli: _removedGeminiCli, ...rest } = parsed;
        // browser: clave ausente → ON; cygwin ausente en Windows → ON (LITE embebido)
        const next = {
          ...rest,
          browser: rest.browser !== false,
          cygwin: Object.prototype.hasOwnProperty.call(rest, 'cygwin')
            ? rest.cygwin === true
            : isWindows
        };
        setClients(prev => ({ ...prev, ...next }));
        if (!Object.prototype.hasOwnProperty.call(parsed, 'cygwin') && isWindows) {
          try {
            localStorage.setItem(AI_CLIENTS_STORAGE_KEY, JSON.stringify({ ...parsed, cygwin: true }));
            window.dispatchEvent(new CustomEvent('ai-clients-config-changed', {
              detail: { config: { ...parsed, cygwin: true } }
            }));
          } catch { /* ignore */ }
        }
      } catch (error) {
        console.warn('[AppsTab] Error al cargar configuración:', error);
      }
    } else if (isWindows) {
      setClients(prev => {
        const updated = { ...prev, cygwin: true };
        try {
          localStorage.setItem(AI_CLIENTS_STORAGE_KEY, JSON.stringify(updated));
          window.dispatchEvent(new CustomEvent('ai-clients-config-changed', {
            detail: { config: updated }
          }));
        } catch { /* ignore */ }
        return updated;
      });
    }

    const syncGuacamoleEnabled = async () => {
      try {
        const res = await window.electron?.ipcRenderer?.invoke('guacamole:get-enabled');
        if (typeof res?.enabled === 'boolean') {
          setClients(prev => {
            if (prev.guacamole !== res.enabled) {
              const updated = { ...prev, guacamole: res.enabled, rdp: res.enabled };
              try {
                localStorage.setItem(AI_CLIENTS_STORAGE_KEY, JSON.stringify(updated));
              } catch {}
              return updated;
            }
            return prev;
          });
        }
      } catch (err) {
        console.warn('[AppsTab] Error sincronizando estado de Guacamole:', err);
      }
    };
    syncGuacamoleEnabled();
    checkClaudeCliStatus();
    checkOpenCodeCliStatus();
    checkCodexCliStatus();
    checkAntigravityCliStatus();
    checkHermesCliStatus();
    if (isWindows) {
      checkCygwinStatus();
    }
  }, [isActive]);

  useEffect(() => {
    if (!isActive || !clients.guacamole) return undefined;

    const syncGuacamoleStatus = async () => {
      try {
        const status = await window.electron?.ipcRenderer?.invoke('guacamole:get-status');
        if (status?.guacd) {
          setGuacdStatus(status.guacd);
          if (status.guacd.method && status.guacd.method !== 'unknown') {
            setGuacdPreferredMethod(status.guacd.method);
          }
        }
      } catch (err) {
        console.warn('[AppsTab] Error sincronizando estado de Guacamole:', err);
      }
    };

    syncGuacamoleStatus();
    const guacInterval = setInterval(syncGuacamoleStatus, 10000);
    return () => {
      clearInterval(guacInterval);
    };
  }, [isActive, clients.guacamole]);

  useEffect(() => {
    if (!isWindows || !window.electron?.ipcRenderer?.on) return undefined;

    const onProgress = (data) => {
      const percent = typeof data?.percent === 'number' ? data.percent : 0;
      setCygwinStatus((prev) => ({
        ...prev,
        installing: true,
        progressPhase: data?.phase || prev.progressPhase,
        progressPercent: percent,
        error: null
      }));
    };

    const unsubscribe = window.electron.ipcRenderer.on('cygwin:install-progress', onProgress);
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  // Cargar configuraciones detalladas desde el proceso principal
  useEffect(() => {
    const loadConfigs = async () => {
      try {
        const [claude, opencode, codex, antigravity, hermes] = await Promise.all([
          window.electron?.claude?.getConfig?.(),
          window.electron?.opencode?.getConfig?.(),
          window.electron?.codexcli?.getConfig?.(),
          window.electron?.antigravitycli?.getConfig?.(),
          window.electron?.hermescli?.getConfig?.()
        ]);

        if (claude) setClaudeConfig({ ...claude, authToken: '' });
        if (opencode) setOpenCodeConfig(opencode);
        if (codex) setCodexCliConfig({ ...codex, apiKey: '' });
        if (antigravity) setAntigravityCliConfig(antigravity);
        if (hermes) setHermesCliConfig(hermes);
      } catch (error) {
        console.error('[AppsTab] Error al cargar configuraciones detalladas:', error);
      }
    };
    loadConfigs();
  }, []);

  // Verificar estado de servicios Docker al montar y cuando cambian los toggles
  useEffect(() => {
    const dockerKeys = ['anythingllm', 'openwebui', 'librechat', 'agentzero', 'openclaw', 'opennotebook'];
    dockerKeys.forEach(key => {
      if (clients[key]) {
        checkDockerServiceStatus(key);
      }
    });
  }, [
    clients.anythingllm,
    clients.openwebui,
    clients.librechat,
    clients.agentzero,
    clients.openclaw,
    clients.opennotebook
  ]);

  // Deep link desde SettingsDialog (rdp / clientes-ia / cygwin → apps)
  useEffect(() => {
    if (!activeSubTab) return;
    const key = SUBTAB_DEFAULT_APP[activeSubTab];
    if (key) {
      setSelectedAppKey(key);
      if (activeSubTab === 'rdp' || activeSubTab === 'cygwin') setCategoryFilter('connectivity');
      else if (activeSubTab === 'ai') setCategoryFilter('cli');
    }
  }, [activeSubTab]);

  // Guardar configuración en localStorage cuando cambia
  const saveClientsConfig = (newClients) => {
    const { geminicli: _removedGeminiCli, ...cleanClients } = newClients;
    setClients(cleanClients);
    localStorage.setItem(AI_CLIENTS_STORAGE_KEY, JSON.stringify(cleanClients));
    
    // Emitir evento para que otros componentes se actualicen inmediatamente
    window.dispatchEvent(new CustomEvent('ai-clients-config-changed', {
      detail: { config: cleanClients }
    }));
  };

  const checkClaudeCliStatus = async () => {
    setClaudeCliStatus(prev => ({ ...prev, loading: true, error: null }));
    try {
      const result = await window.electron?.claude?.getCliStatus?.();
      if (result?.success) {
        setClaudeCliStatus({
          loading: false,
          installed: !!result.installed,
          installing: false,
          version: result.version || null,
          binaryPath: result.binaryPath || null,
          error: null
        });
      } else {
        setClaudeCliStatus(prev => ({
          ...prev,
          loading: false,
          installing: false,
          error: result?.error || t('appsUi.verifyClaude')
        }));
      }
    } catch (error) {
      setClaudeCliStatus(prev => ({
        ...prev,
        loading: false,
        installing: false,
        error: error.message || t('appsUi.verifyClaude')
      }));
    }
  };

  const installClaudeCli = async () => {
    setClaudeCliStatus(prev => ({ ...prev, installing: true, error: null }));
    try {
      const result = await window.electron?.claude?.installCli?.();
      if (!result?.success) {
        throw new Error(result?.error || t('appsUi.installClaude'));
      }
      await checkClaudeCliStatus();
      return true;
    } catch (error) {
      setClaudeCliStatus(prev => ({
        ...prev,
        installing: false,
        error: error.message || t('appsUi.installClaude')
      }));
      return false;
    }
  };

  const checkOpenCodeCliStatus = async () => {
    setOpenCodeCliStatus(prev => ({ ...prev, loading: true, error: null }));
    try {
      const result = await window.electron?.opencode?.getCliStatus?.();
      if (result?.success) {
        setOpenCodeCliStatus({
          loading: false,
          installed: !!result.installed,
          installing: false,
          version: result.version || null,
          binaryPath: result.binaryPath || null,
          error: null
        });
      } else {
        setOpenCodeCliStatus(prev => ({
          ...prev,
          loading: false,
          installing: false,
          error: result?.error || t('appsUi.verifyOpenCode')
        }));
      }
    } catch (error) {
      setOpenCodeCliStatus(prev => ({
        ...prev,
        loading: false,
        installing: false,
        error: error.message || t('appsUi.verifyOpenCode')
      }));
    }
  };

  const installOpenCodeCli = async () => {
    setOpenCodeCliStatus(prev => ({ ...prev, installing: true, error: null }));
    try {
      const result = await window.electron?.opencode?.installCli?.();
      if (!result?.success) {
        throw new Error(result?.error || t('appsUi.installOpenCode'));
      }
      await checkOpenCodeCliStatus();
      return true;
    } catch (error) {
      setOpenCodeCliStatus(prev => ({
        ...prev,
        installing: false,
        error: error.message || t('appsUi.installOpenCode')
      }));
      return false;
    }
  };

  const checkCodexCliStatus = async () => {
    setCodexCliStatus(prev => ({ ...prev, loading: true, error: null }));
    try {
      const [result, cfg] = await Promise.all([
        window.electron?.codexcli?.getCliStatus?.(),
        window.electron?.codexcli?.getConfig?.()
      ]);
      if (result?.success) {
        setCodexCliStatus({
          loading: false,
          installed: !!result.installed,
          installing: false,
          version: result.version || null,
          binaryPath: result.binaryPath || null,
          error: null
        });
        setCodexApiKeySaved(cfg?.apiKey === '********');
      } else {
        setCodexCliStatus(prev => ({
          ...prev,
          loading: false,
          installing: false,
          error: result?.error || t('appsUi.verifyCodex')
        }));
      }
    } catch (error) {
      setCodexCliStatus(prev => ({
        ...prev,
        loading: false,
        installing: false,
        error: error.message || t('appsUi.verifyCodex')
      }));
    }
  };

  const installCodexCli = async () => {
    setCodexCliStatus(prev => ({ ...prev, installing: true, error: null }));
    try {
      const result = await window.electron?.codexcli?.installCli?.();
      if (!result?.success) {
        throw new Error(result?.error || t('appsUi.installCodex'));
      }
      await checkCodexCliStatus();
      return true;
    } catch (error) {
      setCodexCliStatus(prev => ({
        ...prev,
        installing: false,
        error: error.message || t('appsUi.installCodex')
      }));
      return false;
    }
  };

  const saveCodexApiKey = async () => {
    try {
      const current = await window.electron?.codexcli?.getConfig?.();
      const result = await window.electron?.codexcli?.setConfig?.({
        binaryPath: current?.binaryPath || '',
        extraArgs: current?.extraArgs || '',
        apiKey: codexApiKeyInput || ''
      });

      if (result?.success) {
        setCodexApiKeySaved(!!codexApiKeyInput.trim());
        setCodexApiKeyInput('');
      } else {
        setCodexCliStatus(prev => ({
          ...prev,
          error: result?.error || t('appsUi.saveApiKey')
        }));
      }
    } catch (error) {
      setCodexCliStatus(prev => ({
        ...prev,
        error: error.message || t('appsUi.saveApiKey')
      }));
    }
  };

  const checkAntigravityCliStatus = async () => {
    setAntigravityCliStatus(prev => ({ ...prev, loading: true, error: null }));
    try {
      const result = await window.electron?.antigravitycli?.getCliStatus?.();
      if (result?.success) {
        setAntigravityCliStatus({
          loading: false,
          installed: !!result.installed,
          installing: false,
          version: result.version || null,
          binaryPath: result.binaryPath || null,
          error: null
        });
      } else {
        setAntigravityCliStatus(prev => ({
          ...prev,
          loading: false,
          installing: false,
          error: result?.error || t('appsUi.verifyAntigravity')
        }));
      }
    } catch (error) {
      setAntigravityCliStatus(prev => ({
        ...prev,
        loading: false,
        installing: false,
        error: error.message || t('appsUi.verifyAntigravity')
      }));
    }
  };

  const installAntigravityCli = async () => {
    setAntigravityCliStatus(prev => ({ ...prev, installing: true, error: null }));
    try {
      const result = await window.electron?.antigravitycli?.installCli?.();
      if (!result?.success) {
        throw new Error(result?.error || t('appsUi.installAntigravity'));
      }
      await checkAntigravityCliStatus();
      return true;
    } catch (error) {
      setAntigravityCliStatus(prev => ({
        ...prev,
        installing: false,
        error: error.message || t('appsUi.installAntigravity')
      }));
      return false;
    }
  };

  const checkHermesCliStatus = async () => {
    setHermesCliStatus(prev => ({ ...prev, loading: true, error: null }));
    try {
      const result = await window.electron?.hermescli?.getCliStatus?.();
      if (result?.success) {
        setHermesCliStatus({
          loading: false,
          installed: !!result.installed,
          installing: false,
          version: result.version || null,
          binaryPath: result.binaryPath || null,
          error: null
        });
      } else {
        setHermesCliStatus(prev => ({
          ...prev,
          loading: false,
          installing: false,
          error: result?.error || t('appsUi.verifyHermes')
        }));
      }
    } catch (error) {
      setHermesCliStatus(prev => ({
        ...prev,
        loading: false,
        installing: false,
        error: error.message || t('appsUi.verifyHermes')
      }));
    }
  };

  const installHermesCli = async () => {
    setHermesCliStatus(prev => ({ ...prev, installing: true, error: null }));
    try {
      const result = await window.electron?.hermescli?.installCli?.();
      if (!result?.success) {
        throw new Error(result?.error || t('appsUi.installHermes'));
      }
      await checkHermesCliStatus();
      return true;
    } catch (error) {
      setHermesCliStatus(prev => ({
        ...prev,
        installing: false,
        error: error.message || t('appsUi.installHermes')
      }));
      return false;
    }
  };

  const checkCygwinStatus = async () => {
    if (!isWindows) return;
    setCygwinStatus((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const invoke = window.electronAPI?.invoke || window.electron?.ipcRenderer?.invoke;
      const result = await invoke?.('cygwin:install-status');
      const installed = !!(result?.installed || result?.available);
      if (result?.tier) {
        setCygwinTier(result.tier);
      }
      setCygwinStatus((prev) => ({
        ...prev,
        loading: false,
        installing: !!result?.installing,
        installed,
        root: result?.root || null,
        path: result?.path || null,
        tier: result?.tier || null,
        packageVersion: result?.tier || result?.packageVersion || null,
        source: result?.source || null,
        bundled: !!result?.bundled,
        upgraded: !!result?.upgraded,
        progressPhase: result?.installing ? prev.progressPhase : null,
        progressPercent: result?.installing ? prev.progressPercent : 0,
        error: result?.success === false ? (result?.error || t('appsUi.verifyCygwin')) : null
      }));
      if (result?.tier === 'lite' || result?.source === 'bundled') {
        setCygwinTier('medium');
      }
    } catch (error) {
      setCygwinStatus((prev) => ({
        ...prev,
        loading: false,
        installing: false,
        error: error.message || t('appsUi.verifyCygwin')
      }));
    }
  };

  const installCygwinApp = async () => {
    if (!isWindows) return false;
    setCygwinStatus((prev) => ({
      ...prev,
      installing: true,
      progressPhase: 'downloading',
      progressPercent: 0,
      error: null
    }));
    try {
      const invoke = window.electronAPI?.invoke || window.electron?.ipcRenderer?.invoke;
      const result = await invoke?.('cygwin:install', { tier: cygwinTier || 'medium' });
      if (!result?.success) {
        throw new Error(result?.error || t('appsUi.expandCygwin'));
      }
      await checkCygwinStatus();
      toast.current?.show({
        severity: 'success',
        summary: t('appsUi.cygwinExpanded'),
        detail: t('appsUi.cygwinExpandedDetail', { tier: result.tier || cygwinTier, root: result.root || 'AppData' }),
        life: 4000
      });
      window.dispatchEvent(new CustomEvent('cygwin-install-changed', { detail: { installed: true } }));
      return true;
    } catch (error) {
      setCygwinStatus((prev) => ({
        ...prev,
        installing: false,
        progressPhase: null,
        progressPercent: 0,
        error: error.message || t('appsUi.expandCygwin')
      }));
      toast.current?.show({
        severity: 'error',
        summary: t('appsUi.expandError'),
        detail: error.message || t('appsUi.unknownError'),
        life: 7000
      });
      return false;
    }
  };

  const uninstallCygwinApp = async () => {
    if (!isWindows) return false;
    setCygwinStatus((prev) => ({ ...prev, uninstalling: true, error: null }));
    try {
      const invoke = window.electronAPI?.invoke || window.electron?.ipcRenderer?.invoke;
      const result = await invoke?.('cygwin:uninstall');
      if (!result?.success) {
        throw new Error(result?.error || t('appsUi.removeUpgrade'));
      }
      await checkCygwinStatus();
      toast.current?.show({
        severity: 'success',
        summary: t('appsUi.upgradeRemoved'),
        detail: t('appsUi.upgradeRemovedDetail'),
        life: 4000
      });
      window.dispatchEvent(new CustomEvent('cygwin-install-changed', { detail: { installed: true } }));
      return true;
    } catch (error) {
      setCygwinStatus((prev) => ({
        ...prev,
        uninstalling: false,
        error: error.message || t('appsUi.removeUpgrade')
      }));
      return false;
    } finally {
      setCygwinStatus((prev) => ({ ...prev, uninstalling: false }));
    }
  };

  const handleSaveClaudeConfig = async () => {
    try {
      const validation = await window.electron?.claude?.validateConfig?.(claudeConfig);
      if (validation && validation.valid === false) {
        setClaudeCliStatus(prev => ({ ...prev, error: validation.error || t('appsUi.invalidConfig') }));
        return;
      }
      const result = await window.electron?.claude?.setConfig?.(claudeConfig);
      if (result?.success) {
        setClaudeConfig(prev => ({ ...prev, authToken: '' }));
        setClaudeCliStatus(prev => ({ ...prev, error: null }));
        await checkClaudeCliStatus();
      } else {
        setClaudeCliStatus(prev => ({ ...prev, error: result?.error || t('appsUi.saveError') }));
      }
    } catch (error) {
      setClaudeCliStatus(prev => ({ ...prev, error: error.message }));
    }
  };

  const handleSaveOpenCodeConfig = async () => {
    try {
      const validation = await window.electron?.opencode?.validateConfig?.(openCodeConfig);
      if (validation && validation.valid === false) {
        setOpenCodeCliStatus(prev => ({ ...prev, error: validation.error || t('appsUi.invalidConfig') }));
        return;
      }
      const result = await window.electron?.opencode?.setConfig?.(openCodeConfig);
      if (result?.success) {
        setOpenCodeCliStatus(prev => ({ ...prev, error: null }));
        await checkOpenCodeCliStatus();
      } else {
        setOpenCodeCliStatus(prev => ({ ...prev, error: result?.error || t('appsUi.saveError') }));
      }
    } catch (error) {
      setOpenCodeCliStatus(prev => ({ ...prev, error: error.message }));
    }
  };

  const handleSaveAntigravityCliConfig = async () => {
    try {
      const validation = await window.electron?.antigravitycli?.validateConfig?.(antigravityCliConfig);
      if (validation && validation.valid === false) {
        setAntigravityCliStatus(prev => ({ ...prev, error: validation.error || t('appsUi.invalidConfig') }));
        return;
      }
      const result = await window.electron?.antigravitycli?.setConfig?.(antigravityCliConfig);
      if (result?.success) {
        setAntigravityCliStatus(prev => ({ ...prev, error: null }));
        await checkAntigravityCliStatus();
      } else {
        setAntigravityCliStatus(prev => ({ ...prev, error: result?.error || t('appsUi.saveError') }));
      }
    } catch (error) {
      setAntigravityCliStatus(prev => ({ ...prev, error: error.message }));
    }
  };

  const handleSaveHermesCliConfig = async () => {
    try {
      const validation = await window.electron?.hermescli?.validateConfig?.(hermesCliConfig);
      if (validation && validation.valid === false) {
        setHermesCliStatus(prev => ({ ...prev, error: validation.error || t('appsUi.invalidConfig') }));
        return;
      }
      const result = await window.electron?.hermescli?.setConfig?.(hermesCliConfig);
      if (result?.success) {
        setHermesCliStatus(prev => ({ ...prev, error: null }));
        await checkHermesCliStatus();
      } else {
        setHermesCliStatus(prev => ({ ...prev, error: result?.error || t('appsUi.saveError') }));
      }
    } catch (error) {
      setHermesCliStatus(prev => ({ ...prev, error: error.message }));
    }
  };

  const handleSaveCodexCliConfig = async () => {
    try {
      const validation = await window.electron?.codexcli?.validateConfig?.(codexCliConfig);
      if (validation && validation.valid === false) {
        setCodexCliStatus(prev => ({ ...prev, error: validation.error || t('appsUi.invalidConfig') }));
        return;
      }
      const result = await window.electron?.codexcli?.setConfig?.(codexCliConfig);
      if (result?.success) {
        setCodexCliConfig(prev => ({ ...prev, apiKey: '' }));
        setCodexCliStatus(prev => ({ ...prev, error: null }));
        await checkCodexCliStatus();
      } else {
        setCodexCliStatus(prev => ({ ...prev, error: result?.error || t('appsUi.saveError') }));
      }
    } catch (error) {
      setCodexCliStatus(prev => ({ ...prev, error: error.message }));
    }
  };

  const handleChangeGuacdMethod = async (newMethod) => {
    setGuacdPreferredMethod(newMethod);
    try {
      setGuacdRestarting(true);
      const res = await window.electron?.ipcRenderer?.invoke('guacamole:set-preferred-method', newMethod);
      const statusRes = await window.electron?.ipcRenderer?.invoke('guacamole:get-status');
      if (statusRes?.guacd) {
        setGuacdStatus(statusRes.guacd);
      }
      toast.current?.show({
        severity: res?.success ? 'success' : 'warn',
        summary: 'Guacamole',
        detail: res?.success ? t('appsUi.methodChanged', { method: newMethod.toUpperCase() }) : (res?.error || t('appsUi.methodChangeFailed')),
        life: 3000
      });
    } catch (err) {
      toast.current?.show({
        severity: 'error',
        summary: 'Guacamole',
        detail: err?.message || t('appsUi.methodChangeError'),
        life: 4000
      });
    } finally {
      setGuacdRestarting(false);
    }
  };

  const handleRestartGuacd = async () => {
    try {
      setGuacdRestarting(true);
      const res = await window.electron?.ipcRenderer?.invoke('guacamole:restart-guacd');
      const statusRes = await window.electron?.ipcRenderer?.invoke('guacamole:get-status');
      if (statusRes?.guacd) {
        setGuacdStatus(statusRes.guacd);
      }
      toast.current?.show({
        severity: res?.success ? 'success' : 'warn',
        summary: 'Guacamole',
        detail: res?.success ? t('appsUi.guacRestarted') : (res?.error || t('appsUi.restartFailed')),
        life: 3000
      });
    } catch (err) {
      toast.current?.show({
        severity: 'error',
        summary: 'Guacamole',
        detail: err?.message || t('appsUi.restartGuacError'),
        life: 4000
      });
    } finally {
      setGuacdRestarting(false);
    }
  };

  const handleResetRdpDefaults = () => {
    setRdpSessionActivityMinutes(120);
    setRdpIdleMinutes(1);
    setRdpResizeDebounceMs(300);
    setRdpResizeAckTimeoutMs(1500);
    setRdpGuacdInactivityMs(0);
    toast.current?.show({
      severity: 'info',
      summary: t('appsUi.valuesRestored'),
      detail: t('appsUi.valuesRestoredDetail'),
      life: 2500
    });
  };

  const handleToggleClient = async (clientKey) => {
    if (clientKey === 'guacamole' || clientKey === 'rdp') {
      const willEnable = !clients.guacamole;
      try {
        setGuacdRestarting(true);
        if (willEnable) {
          const res = await window.electron?.ipcRenderer?.invoke('guacamole:start');
          if (res?.guacd) {
            setGuacdStatus(res.guacd);
          }
          const statusRes = await window.electron?.ipcRenderer?.invoke('guacamole:get-status');
          if (statusRes?.guacd) {
            setGuacdStatus(statusRes.guacd);
          }
          toast.current?.show({
            severity: res?.success ? 'success' : 'warn',
            summary: 'Guacamole',
            detail: res?.success ? t('appsUi.guacStarted') : (res?.error || t('appsUi.guacStartFailed')),
            life: 3000
          });
        } else {
          await window.electron?.ipcRenderer?.invoke('guacamole:stop');
          setGuacdStatus(prev => ({ ...prev, isRunning: false }));
          toast.current?.show({
            severity: 'info',
            summary: 'Guacamole',
            detail: t('appsUi.guacStopped'),
            life: 3000
          });
        }
        setClients(prev => ({ ...prev, guacamole: willEnable, rdp: willEnable }));
        saveClientsConfig({ ...clients, guacamole: willEnable, rdp: willEnable });
      } catch (err) {
        toast.current?.show({
          severity: 'error',
          summary: 'Guacamole',
          detail: err?.message || t('appsUi.guacToggleError'),
          life: 4000
        });
      } finally {
        setGuacdRestarting(false);
      }
      return;
    }

    if (clientKey === 'cygwin') {
      if (!isWindows) {
        toast.current?.show({
          severity: 'warn',
          summary: 'NodeTerm (cygwin)',
          detail: t('appsUi.windowsOnly'),
          life: 4000
        });
        return;
      }
      const willEnable = !clients.cygwin;
      // LITE embebido ya cuenta como instalado; no forzar descarga al activar
      if (willEnable && !cygwinStatus.installed && !cygwinStatus.bundled) {
        const ok = await installCygwinApp();
        if (!ok) return;
      }
      saveClientsConfig({ ...clients, cygwin: willEnable });
      return;
    }

    if (clientKey === 'browser') {
      const willEnable = clients.browser !== false ? false : true;
      saveClientsConfig({ ...clients, browser: willEnable });
      return;
    }

    if (clientKey === 'claude') {
      const willEnable = !clients.claude;
      if (willEnable && !claudeCliStatus.installed) {
        const ok = await installClaudeCli();
        if (!ok) return;
      }
      saveClientsConfig({ ...clients, claude: willEnable });
      return;
    }

    if (clientKey === 'opencode') {
      const willEnable = !clients.opencode;
      if (willEnable && !openCodeCliStatus.installed) {
        const ok = await installOpenCodeCli();
        if (!ok) return;
      }
      saveClientsConfig({ ...clients, opencode: willEnable });
      return;
    }

    if (clientKey === 'codexcli') {
      const willEnable = !clients.codexcli;
      if (willEnable && !codexCliStatus.installed) {
        const ok = await installCodexCli();
        if (!ok) return;
      }
      saveClientsConfig({ ...clients, codexcli: willEnable });
      return;
    }

    if (clientKey === 'antigravitycli') {
      const willEnable = !clients.antigravitycli;
      saveClientsConfig({ ...clients, antigravitycli: willEnable });

      if (willEnable && !antigravityCliStatus.installed) {
        const ok = await installAntigravityCli();
        if (!ok) {
          toast.current?.show({
            severity: 'warn',
            summary: t('appsUi.antigravityEnabled'),
            detail: t('appsUi.autoInstallFailed'),
            life: 6000
          });
        }
      }
      return;
    }

    if (clientKey === 'hermescli') {
      const willEnable = !clients.hermescli;
      saveClientsConfig({ ...clients, hermescli: willEnable });

      if (willEnable && !hermesCliStatus.installed) {
        const ok = await installHermesCli();
        if (!ok) {
          toast.current?.show({
            severity: 'warn',
            summary: t('appsUi.hermesEnabled'),
            detail: t('appsUi.autoInstallFailed'),
            life: 6000
          });
        }
      }
      return;
    }

    const newClients = { ...clients, [clientKey]: !clients[clientKey] };
    saveClientsConfig(newClients);

    if (newClients[clientKey] && ['anythingllm', 'openwebui', 'librechat', 'openclaw', 'opennotebook'].includes(clientKey)) {
      await checkDockerServiceStatus(clientKey);
    }
  };

  const checkDockerServiceStatus = async (serviceKey) => {
    setDockerStatus(prev => ({
      ...prev,
      [serviceKey]: { ...prev[serviceKey], loading: true, error: null }
    }));

    try {
      const ipcMap = {
        anythingllm: 'anythingllm:get-status',
        openwebui: 'openwebui:get-status',
        librechat: 'librechat:get-status',
        agentzero: 'agentzero:get-status',
        openclaw: 'openclaw:get-status',
        opennotebook: 'opennotebook:get-status'
      };
      
      const ipcKey = ipcMap[serviceKey];
      if (!ipcKey) return;

      const result = await window.electron.ipcRenderer.invoke(ipcKey);
      
      if (result.success) {
        setDockerStatus(prev => ({
          ...prev,
          [serviceKey]: {
            loading: false,
            running: result.status?.isRunning || false,
            updateAvailable: result.status?.updateAvailable || false,
            error: null
          }
        }));
      } else {
        setDockerStatus(prev => ({
          ...prev,
          [serviceKey]: {
            loading: false,
            running: false,
            updateAvailable: false,
            error: result.error || t('appsUi.statusCheckError')
          }
        }));
      }
    } catch (error) {
      setDockerStatus(prev => ({
        ...prev,
        [serviceKey]: {
          loading: false,
          running: false,
          updateAvailable: false,
          error: error.message || t('appsUi.connectionError')
        }
      }));
    }
  };

  const checkDockerUpdate = async (serviceId) => {
    setDockerStatus(prev => ({
      ...prev,
      [serviceId]: { ...prev[serviceId], loading: true, error: null }
    }));

    try {
      const result = await window.electron.ipcRenderer.invoke(`${serviceId}:check-update`);
      if (result.success) {
        const statusResult = await window.electron.ipcRenderer.invoke(`${serviceId}:get-status`);
        setDockerStatus(prev => ({
          ...prev,
          [serviceId]: { 
            ...prev[serviceId], 
            loading: false, 
            running: statusResult.status?.isRunning || false, 
            updateAvailable: statusResult.status?.updateAvailable || false,
            error: null 
          }
        }));
        
        if (statusResult.status?.updateAvailable) {
          toast.current?.show({ severity: 'info', summary: t('appsUi.updateDetected'), detail: t('appsUi.updateDetectedDetail', { service: serviceId }), life: 3000 });
        } else {
          toast.current?.show({ severity: 'success', summary: t('appsUi.updated'), detail: t('appsUi.alreadyLatest', { service: serviceId }), life: 2000 });
        }
      } else {
        throw new Error(result.error || t('appsUi.unknownError'));
      }
    } catch (error) {
      toast.current?.show({ severity: 'error', summary: t('appsUi.error'), detail: t('appsUi.verifyFailed', { service: serviceId, error: error.message }), life: 3000 });
      setDockerStatus(prev => ({
        ...prev,
        [serviceId]: { ...prev[serviceId], loading: false, error: error.message }
      }));
    }
  };

  const applyDockerUpdate = async (serviceId) => {
    setDockerStatus(prev => ({
      ...prev,
      [serviceId]: { ...prev[serviceId], loading: true, error: null }
    }));

    try {
      const result = await window.electron.ipcRenderer.invoke(`${serviceId}:apply-update`);
      if (result.success) {
        toast.current?.show({ severity: 'success', summary: t('appsUi.completed'), detail: t('appsUi.updatedRestarted', { service: serviceId }), life: 5000 });
        await checkDockerServiceStatus(serviceId);
      } else {
        throw new Error(result.error || t('appsUi.updateError'));
      }
    } catch (error) {
      toast.current?.show({ severity: 'error', summary: t('appsUi.updateError'), detail: error.message, life: 5000 });
      setDockerStatus(prev => ({
        ...prev,
        [serviceId]: { ...prev[serviceId], loading: false, error: error.message }
      }));
    }
  };

  const handleStartDockerService = async (serviceKey) => {
    setDockerStatus(prev => ({
      ...prev,
      [serviceKey]: { ...prev[serviceKey], loading: true, error: null }
    }));

    try {
      const ipcKey = `${serviceKey}:start`;
      const result = await window.electron.ipcRenderer.invoke(ipcKey);
      
      if (result.success) {
        setDockerStatus(prev => ({
          ...prev,
          [serviceKey]: {
            loading: false,
            running: true,
            error: null
          }
        }));
      } else {
        setDockerStatus(prev => ({
          ...prev,
          [serviceKey]: {
            loading: false,
            running: false,
            error: result.error || t('appsUi.startServiceError')
          }
        }));
      }
    } catch (error) {
      setDockerStatus(prev => ({
        ...prev,
        [serviceKey]: {
          loading: false,
          running: false,
          error: error.message || t('appsUi.startError')
        }
      }));
    }
  };

  const BRAND_TYPE_MAP = {
    claude: 'claude',
    opencode: 'opencode',
    codexcli: 'codexcli',
    antigravitycli: 'antigravitycli',
    hermescli: 'hermescli',
    anythingllm: 'anything-llm',
    openwebui: 'openwebui',
    librechat: 'librechat',
    agentzero: 'agentzero',
    openclaw: 'openclaw',
    opennotebook: 'open-notebook'
  };

  // Mapeo dinámico de requisitos de Guacamole
  const getGuacamoleReqBadges = () => {
    if (guacdPreferredMethod === 'docker') {
      return [{ label: 'DOCKER', severity: 'info' }];
    } else if (guacdPreferredMethod === 'wsl') {
      return [{ label: 'WSL', severity: 'danger' }];
    }
    return [{ label: 'LOCAL / DAEMON', severity: 'success' }];
  };

  // Definición de los clientes de IA + Guacamole + Cygwin
  const clientsDefinition = [
    {
      key: 'guacamole', category: 'services',
      name: 'Guacamole', shortName: 'Guacamole',
      color: '#059669',
      description: t('appsUi.clients.guacamole.description'),
      features: t('appsUi.clients.guacamole.features'),
      get badges() { return getGuacamoleReqBadges(); },
      requiresDocker: false,
      isGuacamole: true
    },
    {
      key: 'cygwin', category: 'services',
      name: 'NodeTerm (cygwin)', shortName: 'NodeTerm (cygwin)',
      color: '#00AA00',
      description: isWindows ? t('appsUi.clients.cygwinWin.description') : t('appsUi.clients.cygwinOther.description'),
      features: t('appsUi.clients.cygwinWin.features'),
      badges: [
        { label: 'WINDOWS', severity: 'info' },
        { label: 'CYGWIN', severity: 'success' }
      ],
      requiresDocker: false,
      isCygwin: true
    },
    {
      key: 'browser', category: 'services',
      name: t('appsUi.browserName'), shortName: t('appsUi.browserShort'),
      color: '#38bdf8',
      description: t('appsUi.clients.browser.description'),
      features: t('appsUi.clients.browser.features'),
      badges: [
        { label: t('appsUi.badgeIntegrated'), severity: 'info' },
        { label: 'STANDALONE', severity: 'success' }
      ],
      requiresDocker: false,
      isBrowser: true
    },
    {
      key: 'claude', category: 'cli',
      name: 'Claude Code', shortName: 'Claude Code',
      color: '#f59e0b',
      description: t('appsUi.clients.claude.description'),
      features: t('appsUi.clients.claude.features'),
      badges: [{ label: 'LOCAL CLI', severity: 'warning' }, { label: 'STANDALONE', severity: 'success' }],
      requiresDocker: false, isLocalCli: true
    },
    {
      key: 'opencode', category: 'cli',
      name: 'OpenCode', shortName: 'OpenCode',
      color: '#6366f1',
      description: t('appsUi.clients.opencode.description'),
      features: t('appsUi.clients.opencode.features'),
      badges: [{ label: 'LOCAL CLI', severity: 'warning' }, { label: 'STANDALONE', severity: 'success' }],
      requiresDocker: false, isLocalCli: true
    },
    {
      key: 'codexcli', category: 'cli',
      name: 'Codex CLI', shortName: 'Codex CLI',
      color: '#10b981',
      description: t('appsUi.clients.codexcli.description'),
      features: t('appsUi.clients.codexcli.features'),
      badges: [{ label: 'LOCAL CLI', severity: 'warning' }, { label: 'STANDALONE', severity: 'success' }],
      requiresDocker: false, isLocalCli: true
    },
    {
      key: 'antigravitycli', category: 'cli',
      name: 'Antigravity CLI', shortName: 'Antigravity CLI',
      color: '#4285f4',
      description: t('appsUi.clients.antigravitycli.description'),
      features: t('appsUi.clients.antigravitycli.features'),
      badges: [{ label: 'LOCAL CLI', severity: 'warning' }, { label: 'STANDALONE', severity: 'success' }],
      requiresDocker: false, isLocalCli: true
    },
    {
      key: 'hermescli', category: 'cli',
      name: 'Hermes Agent', shortName: 'Hermes',
      color: '#14b8a6',
      description: t('appsUi.clients.hermescli.description'),
      features: t('appsUi.clients.hermescli.features'),
      badges: [{ label: 'LOCAL CLI', severity: 'warning' }, { label: 'BETA WIN', severity: 'info' }],
      requiresDocker: false, isLocalCli: true
    },
    {
      key: 'anythingllm', category: 'webapps',
      name: 'AnythingLLM', shortName: 'AnythingLLM',
      color: '#4CAF50',
      description: t('appsUi.clients.anythingllm.description'),
      features: t('appsUi.clients.anythingllm.features'),
      badges: [{ label: 'DOCKER REQUIRED', severity: 'info' }],
      requiresDocker: true, port: 3001, url: 'http://127.0.0.1:3001'
    },
    {
      key: 'openwebui', category: 'webapps',
      name: 'Open WebUI', shortName: 'Open WebUI',
      color: '#2196F3',
      description: t('appsUi.clients.openwebui.description'),
      features: t('appsUi.clients.openwebui.features'),
      badges: [{ label: 'DOCKER REQUIRED', severity: 'info' }],
      requiresDocker: true, port: 3000, url: 'http://127.0.0.1:3000'
    },
    {
      key: 'librechat', category: 'webapps',
      name: 'LibreChat', shortName: 'LibreChat',
      color: '#9C27B0',
      description: t('appsUi.clients.librechat.description'),
      features: t('appsUi.clients.librechat.features'),
      badges: [{ label: 'DOCKER REQUIRED', severity: 'info' }],
      requiresDocker: true, port: 3080, url: 'http://127.0.0.1:3080'
    },
    {
      key: 'agentzero', category: 'webapps',
      name: 'Agent Zero', shortName: 'Agent Zero',
      color: '#E91E63',
      description: t('appsUi.clients.agentzero.description'),
      features: t('appsUi.clients.agentzero.features'),
      badges: [{ label: 'DOCKER REQUIRED', severity: 'info' }],
      requiresDocker: true, port: 3081, url: 'http://127.0.0.1:3081'
    },
    {
      key: 'openclaw', category: 'webapps',
      name: 'OpenClaw', shortName: 'OpenClaw',
      color: '#FF6B35',
      description: t('appsUi.clients.openclaw.description'),
      features: t('appsUi.clients.openclaw.features'),
      badges: [{ label: 'DOCKER REQUIRED', severity: 'info' }],
      requiresDocker: true, port: 18789, url: 'http://127.0.0.1:18789'
    },
    {
      key: 'opennotebook', category: 'webapps',
      name: 'Open Notebook', shortName: 'Open Notebook',
      color: '#10B981',
      description: t('appsUi.clients.opennotebook.description'),
      features: t('appsUi.clients.opennotebook.features'),
      badges: [{ label: 'DOCKER REQUIRED', severity: 'info' }],
      requiresDocker: true, port: 8502, url: 'http://127.0.0.1:8502'
    }
  ];

  const visibleClients = useMemo(() => {
    return clientsDefinition.filter((c) => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      return true;
    });
  }, [clientsDefinition, categoryFilter]);

  useEffect(() => {
    if (visibleClients.length === 0) return;
    if (!visibleClients.some((c) => c.key === selectedAppKey)) {
      setSelectedAppKey(visibleClients[0].key);
    }
  }, [visibleClients, selectedAppKey]);

  const getCliStatus = (key) => {
    if (key === 'claude') return claudeCliStatus;
    if (key === 'opencode') return openCodeCliStatus;
    if (key === 'codexcli') return codexCliStatus;
    if (key === 'antigravitycli') return antigravityCliStatus;
    if (key === 'hermescli') return hermesCliStatus;
    return null;
  };

  const StatusDot = ({ client }) => {
    if (client.isGuacamole || client.isRdp) {
      if (!clients.guacamole) return <span className="ai-status-dot stopped" title={t('appsUi.guacamoleOff')} />;
      if (guacdRestarting) return <span className="ai-status-dot loading" title={t('appsUi.restarting')} />;
      if (guacdStatus?.isRunning) return <span className="ai-status-dot running" title={t('appsUi.guacamoleOn')} />;
      return <span className="ai-status-dot stopped" title={t('appsUi.guacdOff')} />;
    }
    if (client.isCygwin) {
      if (cygwinStatus.loading || cygwinStatus.installing) {
        return <span className="ai-status-dot loading" title={cygwinStatus.installing ? t('appsUi.installing') : t('appsUi.verifying')} />;
      }
      if (cygwinStatus.installed) return <span className="ai-status-dot installed" title={t('appsUi.installed')} />;
      return <span className="ai-status-dot not-installed" title={t('appsUi.notInstalled')} />;
    }
    if (client.isBrowser) {
      if (clients.browser) return <span className="ai-status-dot running" title={t('appsUi.enabledF')} />;
      return <span className="ai-status-dot stopped" title={t('appsUi.disabledF')} />;
    }
    if (client.isLocalCli) {
      const s = getCliStatus(client.key);
      if (!s) return null;
      if (s.loading) return <span className="ai-status-dot loading" title={t('appsUi.verifying')} />;
      if (s.installed) return <span className="ai-status-dot installed" title={`${t('appsUi.installed')}${s.version ? ` (${s.version})` : ''}`} />;
      return <span className="ai-status-dot not-installed" title={t('appsUi.notInstalled')} />;
    }
    if (client.requiresDocker) {
      const s = dockerStatus[client.key];
      if (!clients[client.key]) return null;
      if (!s) return null;
      if (s.loading) return <span className="ai-status-dot loading" title={t('appsUi.verifying')} />;
      if (s.running) return <span className="ai-status-dot running" title={t('appsUi.running')} />;
      if (s.error) return <span className="ai-status-dot error" title={s.error} />;
      return <span className="ai-status-dot stopped" title={t('appsUi.stopped')} />;
    }
    return null;
  };

  const StatusLabel = ({ client }) => {
    if (client.isGuacamole || client.isRdp) {
      if (!clients.guacamole) return <span className="ai-status-label not-installed">{t('appsUi.disabledF')}</span>;
      if (guacdRestarting) return <span className="ai-status-label stopped">{t('appsUi.restarting')}</span>;
      if (guacdStatus?.isRunning) return <span className="ai-status-label running">{t('appsUi.active')}</span>;
      return <span className="ai-status-label stopped">{t('appsUi.stopped')}</span>;
    }
    if (client.isCygwin) {
      if (cygwinStatus.installing) {
        return <span className="ai-status-label stopped">{t('appsUi.installingPct', { pct: cygwinStatus.progressPercent || 0 })}</span>;
      }
      if (cygwinStatus.loading) return null;
      if (cygwinStatus.installed) {
        const tier = cygwinStatus.bundled && !cygwinStatus.upgraded
          ? ' lite'
          : (cygwinStatus.tier ? ` ${cygwinStatus.tier}` : '');
        return <span className="ai-status-label installed">{t('appsUi.installedTier', { tier })}</span>;
      }
      return <span className="ai-status-label not-installed">{t('appsUi.notInstalled')}</span>;
    }
    if (client.isBrowser) {
      if (clients.browser) return <span className="ai-status-label running">{t('appsUi.enabledF')}</span>;
      return <span className="ai-status-label not-installed">{t('appsUi.disabledF')}</span>;
    }
    if (client.isLocalCli) {
      const s = getCliStatus(client.key);
      if (!s || s.loading) return null;
      if (s.installed) return <span className="ai-status-label installed">{s.version && s.version !== 'unknown' ? `v${s.version}` : t('appsUi.installed')}</span>;
      return <span className="ai-status-label not-installed">{t('appsUi.notInstalled')}</span>;
    }
    if (client.requiresDocker && clients[client.key]) {
      const s = dockerStatus[client.key];
      if (!s || s.loading) return null;
      if (s.running) return <span className="ai-status-label running">{t('appsUi.running')}</span>;
      if (s.error) return <span className="ai-status-label error">{t('appsUi.connectionError')}</span>;
      return <span className="ai-status-label stopped">{t('appsUi.stopped')}</span>;
    }
    return null;
  };

  // Render para config avanzada de Guacamole (guacd)
  const renderGuacamoleAdvancedConfig = () => {
    const isEnabled = clients.guacamole;
    const isRunning = guacdStatus?.isRunning && isEnabled;
    const statusClass = isRunning ? 'apps-status-active' : 'apps-status-inactive';
    const statusText = isRunning
      ? t('appsUi.statusActiveRunning')
      : isEnabled
        ? t('appsUi.statusStartingStopped')
        : t('appsUi.statusDisabled');
    const activeMethodLabel = methodOptions.find(o => o.value === guacdPreferredMethod)?.label || guacdPreferredMethod;

    return (
      <div className="apps-config-container">
        {/* Tarjeta 1: Estado del Servidor Backend (Guacd) */}
        <div className="apps-config-card apps-backend-card">
          <div className="apps-card-header">
            <div className="apps-card-icon-wrapper" style={{ background: 'rgba(5, 150, 105, 0.12)', borderColor: 'rgba(5, 150, 105, 0.25)', color: '#059669' }}>
              <i className="pi pi-server apps-card-icon" />
            </div>
            <div className="apps-card-header-text">
              <h3>{t('appsUi.backendTitle')}</h3>
              <p className="apps-card-subtitle">{t('appsUi.backendSubtitle')}</p>
            </div>
          </div>

          <div className="apps-card-content">
            <div className="apps-status-display">
              <div className="apps-status-main">
                <span className={`apps-status-indicator ${statusClass}`}></span>
                <span className="apps-status-text">
                  {t('appsUi.statusLabel')} <strong>{statusText}</strong>
                </span>
              </div>
              <div className="apps-status-technical">
                <span className="apps-tech-label">{t('appsUi.address')}</span>
                <code className="apps-tech-code">
                  guacd://{guacdStatus?.host || '127.0.0.1'}:{guacdStatus?.port || 4822}
                </code>
              </div>
              <div className="apps-status-technical">
                <span className="apps-tech-label">{t('appsUi.preferredMethod')}</span>
                <span className="apps-tech-value">{activeMethodLabel}</span>
              </div>
            </div>

            <div className="config-field">
              <label htmlFor="guacd-preferred-method" style={{ fontWeight: 'bold' }}>{t('rdp.guacdMethod')}</label>
              <Dropdown
                id="guacd-preferred-method"
                value={guacdPreferredMethod}
                options={methodOptions}
                onChange={(e) => handleChangeGuacdMethod(e.value)}
                style={{ width: '100%' }}
                className="rdp-dropdown-premium"
              />
              <small className="apps-field-hint">
                {t('rdp.guacdMethodHint')}
              </small>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
              {!isEnabled ? (
                <Button
                  label={t('appsUi.startService')}
                  icon="pi pi-play"
                  className="p-button-success p-button-sm"
                  onClick={() => handleToggleClient('guacamole')}
                />
              ) : (
                <Button
                  label={t('appsUi.stopService')}
                  icon="pi pi-power-off"
                  className="p-button-danger p-button-sm"
                  onClick={() => handleToggleClient('guacamole')}
                />
              )}
              <Button
                label={guacdRestarting ? t('appsUi.restarting') : t('rdp.restartGuacd')}
                icon={guacdRestarting ? "pi pi-spin pi-spinner" : "pi pi-refresh"}
                className="p-button-secondary p-button-sm"
                onClick={handleRestartGuacd}
                disabled={guacdRestarting || !isEnabled}
              />
            </div>
          </div>
        </div>

        {/* Tarjeta 2: Parámetros de Sesión y Rendimiento */}
        <div className="apps-config-card apps-params-card">
          <div className="apps-card-header">
            <div className="apps-card-icon-wrapper params-icon">
              <i className="pi pi-sliders-h apps-card-icon" />
            </div>
            <div className="apps-card-header-text">
              <h3>{t('appsUi.paramsTitle')}</h3>
              <p className="apps-card-subtitle">{t('appsUi.paramsSubtitle')}</p>
            </div>
            <Button
              icon="pi pi-undo"
              title={t('rdp.resetDefaults')}
              aria-label={t('appsUi.restoreDefaultsAria')}
              className="p-button-rounded p-button-text p-button-sm rdp-reset-btn"
              onClick={handleResetRdpDefaults}
            />
          </div>

          <div className="apps-card-content">
            <div className="apps-params-grid">
              {/* Field 1: Inactividad de sesión */}
              <div className="apps-param-field">
                <label htmlFor="rdp-session-activity-min">
                  {t('rdp.sessionActivity')}
                </label>
                <InputNumber
                  id="rdp-session-activity-min"
                  value={rdpSessionActivityMinutes}
                  onValueChange={e => setRdpSessionActivityMinutes(Math.max(1, Math.min(1440, e.value || 1)))}
                  min={1} max={1440} showButtons buttonLayout="horizontal"
                  style={{ width: '100%' }} inputStyle={{ padding: '0.35rem 0.5rem' }}
                  className="rdp-inputnumber-premium"
                />
                <span className="apps-param-desc">
                  {t('rdp.sessionActivityHint')}
                </span>
              </div>

              {/* Field 2: Umbral de inactividad */}
              <div className="apps-param-field">
                <label htmlFor="rdp-idle-min">
                  {t('rdp.idleMinutes')}
                </label>
                <InputNumber
                  id="rdp-idle-min"
                  value={rdpIdleMinutes}
                  onValueChange={e => setRdpIdleMinutes(Math.max(1, Math.min(1440, e.value || 1)))}
                  min={1} max={1440} showButtons buttonLayout="horizontal"
                  style={{ width: '100%' }} inputStyle={{ padding: '0.35rem 0.5rem' }}
                  className="rdp-inputnumber-premium"
                />
                <span className="apps-param-desc">
                  {t('rdp.idleMinutesHint')}
                </span>
              </div>

              {/* Field 3: Debounce de redimensión */}
              <div className="apps-param-field">
                <label htmlFor="rdp-resize-debounce">
                  {t('rdp.resizeDebounce')}
                </label>
                <InputNumber
                  id="rdp-resize-debounce"
                  value={rdpResizeDebounceMs}
                  onValueChange={e => setRdpResizeDebounceMs(Math.max(100, Math.min(2000, e.value || 300)))}
                  min={100} max={2000} showButtons buttonLayout="horizontal"
                  style={{ width: '100%' }} inputStyle={{ padding: '0.35rem 0.5rem' }}
                  className="rdp-inputnumber-premium"
                />
                <span className="apps-param-desc">
                  {t('rdp.resizeDebounceHint')}
                </span>
              </div>

              {/* Field 4: Timeout ACK */}
              <div className="apps-param-field">
                <label htmlFor="rdp-resize-ack-timeout">
                  {t('rdp.resizeAckTimeout')}
                </label>
                <InputNumber
                  id="rdp-resize-ack-timeout"
                  value={rdpResizeAckTimeoutMs}
                  onValueChange={e => setRdpResizeAckTimeoutMs(Math.max(600, Math.min(5000, e.value || 1500)))}
                  min={600} max={5000} showButtons buttonLayout="horizontal"
                  style={{ width: '100%' }} inputStyle={{ padding: '0.35rem 0.5rem' }}
                  className="rdp-inputnumber-premium"
                />
                <span className="apps-param-desc">
                  {t('rdp.resizeAckTimeoutHint')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const cygwinPhaseLabel = (phase) => {
    switch (phase) {
      case 'downloading':
        return t('appsUi.cygwinDownloading');
      case 'installing':
        return t('appsUi.cygwinInstalling');
      case 'finalizing':
        return t('appsUi.cygwinFinalizing');
      case 'completed':
        return t('appsUi.completed');
      default:
        return t('appsUi.cygwinPreparing');
    }
  };

  const renderCygwinAdvancedConfig = () => {
    const isInstalled = cygwinStatus.installed;
    const busy = cygwinStatus.installing || cygwinStatus.uninstalling;
    const brandColor = '#00AA00';
    const isBundledOnly = !!cygwinStatus.bundled && !cygwinStatus.upgraded;
    const statusLabel = cygwinStatus.installing
      ? t('appsUi.expandingPct', { pct: cygwinStatus.progressPercent || 0 })
      : isInstalled
        ? (isBundledOnly
          ? t('appsUi.liteEmbedded')
          : t('appsUi.appDataUpgrade', { tier: cygwinStatus.tier || 'upgrade' }))
        : t('appsUi.notAvailable');

    return (
      <div className="apps-config-container">
        <div className="apps-config-card apps-cli-status-card" style={{ borderColor: `${brandColor}25` }}>
          <div className="apps-card-header">
            <div className="apps-card-icon-wrapper" style={{ background: `${brandColor}12`, borderColor: `${brandColor}25`, color: brandColor }}>
              <i className="pi pi-info-circle apps-card-icon" />
            </div>
            <div className="apps-card-header-text">
              <h3>{t('appsUi.cygwinStatusTitle')}</h3>
              <p className="apps-card-subtitle">
                {t('appsUi.cygwinStatusSubtitle')}
              </p>
            </div>
          </div>

          <div className="apps-card-content">
            <div className="apps-status-display">
              <div className="apps-status-main">
                <span className={`apps-status-indicator ${isInstalled ? 'apps-status-active' : 'apps-status-inactive'}`} />
                <span className="apps-status-text">
                  Estado: <strong>{statusLabel}</strong>
                </span>
              </div>
              {cygwinStatus.root && (
                <div className="apps-status-technical">
                  <span className="apps-tech-label">{t('appsUi.path')}</span>
                  <code className="apps-tech-code">{cygwinStatus.root}</code>
                </div>
              )}
            </div>

            <div className="apps-param-field" style={{ marginTop: '0.75rem' }}>
              <label htmlFor="cygwin-tier">{t('appsUi.expandPackages')}</label>
              <Dropdown
                id="cygwin-tier"
                value={cygwinTier === 'minimal' || cygwinTier === 'lite' ? 'medium' : cygwinTier}
                options={cygwinTierOptions}
                onChange={(e) => setCygwinTier(e.value)}
                disabled={busy}
                className="p-inputtext-sm"
                style={{ width: '100%' }}
              />
            </div>

            {cygwinStatus.installing && (
              <div style={{ marginTop: '0.75rem' }}>
                <div style={{ fontSize: '0.75rem', marginBottom: '0.35rem', opacity: 0.85 }}>
                  {cygwinPhaseLabel(cygwinStatus.progressPhase)}
                </div>
                <ProgressBar value={cygwinStatus.progressPercent || 0} style={{ height: 8 }} />
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}>
              <Button
                label={cygwinStatus.upgraded ? t('appsUi.reinstallChangeTier') : t('appsUi.expandMediumFull')}
                icon="pi pi-download"
                className="apps-restart-btn p-button-sm"
                onClick={installCygwinApp}
                loading={cygwinStatus.installing}
                disabled={busy}
              />
              {cygwinStatus.upgraded && (
                <Button
                  label={t('appsUi.removeUpgradeLite')}
                  icon="pi pi-trash"
                  className="apps-restart-btn p-button-danger p-button-sm"
                  onClick={uninstallCygwinApp}
                  loading={cygwinStatus.uninstalling}
                  disabled={busy}
                />
              )}
              <Button
                label={t('appsUi.checkStatus')}
                icon="pi pi-search"
                className="apps-restart-btn p-button-secondary p-button-sm"
                onClick={checkCygwinStatus}
                loading={cygwinStatus.loading}
                disabled={busy}
              />
            </div>

            <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.66rem', opacity: 0.8, color: 'var(--text-color-secondary)', lineHeight: 1.35 }}>
              {t('appsUi.cygwinHint')}
            </p>

            {cygwinStatus.error && (
              <div className="apps-detail-docker-error" style={{ marginTop: '0.5rem' }}>
                <i className="pi pi-times-circle" />
                <span>{cygwinStatus.error}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Render para config avanzada de cada cliente de IA
  const renderAdvancedConfig = (client) => {
    const key = client.key;
    if (client.isGuacamole || client.isRdp) {
      return renderGuacamoleAdvancedConfig();
    }
    if (client.isCygwin) {
      return renderCygwinAdvancedConfig();
    }

    if (client.isLocalCli) {
      const status = getCliStatus(key);
      const isInstalled = status?.installed;
      const cliStatusClass = isInstalled ? 'apps-status-active' : 'apps-status-inactive';
      const cliStatusText = status?.loading 
        ? t('appsUi.verifyingLower') 
        : isInstalled 
          ? (status.version && status.version !== 'unknown' ? t('appsUi.readyVersion', { version: status.version }) : t('appsUi.ready')) 
          : t('appsUi.notInstalled');
      
      // Determine dynamic functions, configs and save handlers based on key
      let config, setConfig, installFn, checkFn, saveFn, brandClass, brandColor;
      if (key === 'claude') {
        config = claudeConfig; setConfig = setClaudeConfig;
        installFn = installClaudeCli; checkFn = checkClaudeCliStatus; saveFn = handleSaveClaudeConfig;
        brandClass = 'btn-brand-claude'; brandColor = '#f59e0b';
      } else if (key === 'opencode') {
        config = openCodeConfig; setConfig = setOpenCodeConfig;
        installFn = installOpenCodeCli; checkFn = checkOpenCodeCliStatus; saveFn = handleSaveOpenCodeConfig;
        brandClass = 'btn-brand-opencode'; brandColor = '#6366f1';
      } else if (key === 'antigravitycli') {
        config = antigravityCliConfig; setConfig = setAntigravityCliConfig;
        installFn = installAntigravityCli; checkFn = checkAntigravityCliStatus; saveFn = handleSaveAntigravityCliConfig;
        brandClass = 'btn-brand-antigravity'; brandColor = '#4285f4';
      } else if (key === 'hermescli') {
        config = hermesCliConfig; setConfig = setHermesCliConfig;
        installFn = installHermesCli; checkFn = checkHermesCliStatus; saveFn = handleSaveHermesCliConfig;
        brandClass = 'btn-brand-hermes'; brandColor = '#14b8a6';
      } else if (key === 'codexcli') {
        config = codexCliConfig; setConfig = setCodexCliConfig;
        installFn = installCodexCli; checkFn = checkCodexCliStatus; saveFn = handleSaveCodexCliConfig;
        brandClass = 'btn-brand-codex'; brandColor = '#10b981';
      }

      return (
        <div className="apps-config-container">
          {/* Tarjeta 1: Estado del CLI y Acciones */}
          <div className="apps-config-card apps-cli-status-card" style={{ borderColor: `${brandColor}25` }}>
            <div className="apps-card-header">
              <div className="apps-card-icon-wrapper" style={{ background: `${brandColor}12`, borderColor: `${brandColor}25`, color: brandColor }}>
                <i className="pi pi-info-circle apps-card-icon" />
              </div>
              <div className="apps-card-header-text">
                <h3>{t('appsUi.cliStatusTitle')}</h3>
                <p className="apps-card-subtitle">{t('appsUi.cliStatusSubtitle')}</p>
              </div>
            </div>

            <div className="apps-card-content">
              <div className="apps-status-display">
                <div className="apps-status-main">
                  <span className={`apps-status-indicator ${cliStatusClass}`}></span>
                  <span className="apps-status-text">
                    Estado: <strong>{cliStatusText}</strong>
                  </span>
                </div>
                {status?.binaryPath && (
                  <div className="apps-status-technical">
                    <span className="apps-tech-label">{t('appsUi.binary')}</span>
                    <code className="apps-tech-code">{status.binaryPath}</code>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.25rem' }}>
                {!isInstalled && (
                  <Button 
                    label={t('appsUi.installCli')} 
                    icon="pi pi-download" 
                    className={`apps-restart-btn p-button-sm ${brandClass}`} 
                    onClick={installFn} 
                    loading={status?.installing} 
                  />
                )}
                {isInstalled && (
                  <Button 
                    label={t('appsUi.reinstall')} 
                    icon="pi pi-refresh" 
                    className="apps-restart-btn p-button-secondary p-button-sm" 
                    onClick={installFn} 
                    loading={status?.installing} 
                  />
                )}
                <Button 
                  label={t('appsUi.checkStatus')} 
                  icon="pi pi-search" 
                  className="apps-restart-btn p-button-secondary p-button-sm" 
                  onClick={checkFn} 
                  loading={status?.loading} 
                />
              </div>
              
              {key === 'antigravitycli' && (
                <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.66rem', opacity: 0.8, color: 'var(--text-color-secondary)', lineHeight: 1.35 }}>
                  {t('appsUi.antigravityHint')}
                </p>
              )}
              {key === 'hermescli' && (
                <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.66rem', opacity: 0.8, color: 'var(--text-color-secondary)', lineHeight: 1.35 }}>
                  {t('appsUi.hermesHint')}
                </p>
              )}
              {status?.error && (
                <div className="apps-detail-docker-error" style={{ marginTop: '0.5rem' }}>
                  <i className="pi pi-times-circle" />
                  <span>{status.error}</span>
                </div>
              )}
            </div>
          </div>

          {/* Tarjeta 2: Configuración de Ejecución */}
          <div className="apps-config-card apps-cli-params-card" style={{ borderColor: `${brandColor}25` }}>
            <div className="apps-card-header">
              <div className="apps-card-icon-wrapper" style={{ background: `${brandColor}12`, borderColor: `${brandColor}25`, color: brandColor }}>
                <i className="pi pi-cog apps-card-icon" />
              </div>
              <div className="apps-card-header-text">
                <h3>{t('appsUi.configTitle')}</h3>
                <p className="apps-card-subtitle">{t('appsUi.configSubtitle')}</p>
              </div>
            </div>

            <div className="apps-card-content">
              <div className="apps-params-grid">
                <div className="apps-param-field" style={{ gridColumn: 'span 2' }}>
                  <label htmlFor={`${key}-binary-path`}>{t('appsUi.binaryPath')}</label>
                  <InputText 
                    id={`${key}-binary-path`}
                    value={config.binaryPath} 
                    onChange={(e) => setConfig(p => ({ ...p, binaryPath: e.target.value }))} 
                    placeholder={key === 'claude' ? 'npx @anthropic-ai/claude-code' : key === 'antigravitycli' ? '%LOCALAPPDATA%\\agy\\bin\\agy.exe' : key === 'hermescli' ? '%LOCALAPPDATA%\\hermes\\bin\\hermes.exe' : key} 
                    className="p-inputtext-sm" 
                    style={{ width: '100%' }} 
                  />
                </div>

                {key === 'claude' && (
                  <div className="apps-param-field">
                    <label htmlFor="claude-model">{t('appsUi.defaultModel')}</label>
                    <InputText 
                      id="claude-model"
                      value={claudeConfig.defaultModel} 
                      onChange={(e) => setConfig(p => ({ ...p, defaultModel: e.target.value }))} 
                      placeholder="claude-3-7-sonnet-latest" 
                      className="p-inputtext-sm" 
                      style={{ width: '100%' }} 
                    />
                  </div>
                )}

                <div className="apps-param-field" style={{ gridColumn: key !== 'claude' ? 'span 2' : 'span 1' }}>
                  <label htmlFor={`${key}-extra-args`}>{t('appsUi.extraArgs')}</label>
                  <InputText 
                    id={`${key}-extra-args`}
                    value={config.extraArgs} 
                    onChange={(e) => setConfig(p => ({ ...p, extraArgs: e.target.value }))} 
                    placeholder={key === 'claude' ? '--no-interactive' : ''} 
                    className="p-inputtext-sm" 
                    style={{ width: '100%' }} 
                  />
                </div>

                {key === 'claude' && (
                  <div className="apps-param-field" style={{ gridColumn: 'span 2' }}>
                    <label htmlFor="claude-auth-token">Auth Token</label>
                    <Password 
                      id="claude-auth-token"
                      value={claudeConfig.authToken} 
                      onChange={(e) => setConfig(p => ({ ...p, authToken: e.target.value }))} 
                      feedback={false} 
                      toggleMask 
                      placeholder={t('appsUi.optionalToken')} 
                      className="p-inputtext-sm" 
                      style={{ width: '100%' }} 
                      inputStyle={{ width: '100%' }} 
                    />
                  </div>
                )}
              </div>

              {key === 'codexcli' && (
                <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '0.85rem', marginTop: '0.25rem' }}>
                  <div className="apps-param-field">
                    <label htmlFor={`${key}-api-key`}>{t('appsUi.openaiApiKey')}</label>
                    <Password 
                      id={`${key}-api-key`}
                      value={codexApiKeyInput} 
                      onChange={(e) => setCodexApiKeyInput(e.target.value)} 
                      feedback={false} 
                      toggleMask 
                      placeholder={codexApiKeySaved ? t('appsUi.apiKeySavedReplace') : t('appsUi.pasteOpenaiKey')} 
                      style={{ width: '100%' }} 
                      inputStyle={{ width: '100%' }} 
                    />
                  </div>
                  <div style={{ marginTop: '0.65rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <Button 
                      label={codexApiKeyInput.trim() ? t('appsUi.saveApiKeyBtn') : t('appsUi.deleteApiKey')} 
                      icon="pi pi-key" 
                      className="p-button-secondary p-button-sm" 
                      onClick={saveCodexApiKey} 
                    />
                    {codexApiKeySaved && (
                      <span style={{ color: '#22c55e', fontSize: '0.75rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <i className="pi pi-check" /> {t('appsUi.saved')}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <Button 
                label={t('appsUi.saveConfig')} 
                icon="pi pi-save" 
                className={`p-button-sm p-button-text ${brandClass}`}
                style={{ marginTop: '0.5rem', color: brandColor, alignSelf: 'flex-start' }} 
                onClick={saveFn} 
              />
            </div>
          </div>
        </div>
      );
    }
    
    if (client.requiresDocker) {
      const status = dockerStatus[client.key];
      const isBusy = status?.loading;
      const dockerStatusClass = status?.running ? 'apps-status-active' : 'apps-status-inactive';
      
      return (
        <div className="apps-config-container" style={{ gridTemplateColumns: '1fr' }}>
          <div className="apps-config-card apps-docker-card" style={{ borderColor: `${client.color}25` }}>
            <div className="apps-card-header">
              <div className="apps-card-icon-wrapper" style={{ background: `${client.color}12`, borderColor: `${client.color}25`, color: client.color }}>
                <i className="pi pi-docker apps-card-icon" />
              </div>
              <div className="apps-card-header-text">
                <h3>{t('appsUi.dockerServer')}</h3>
                <p className="apps-card-subtitle">{t('appsUi.dockerSubtitle')}</p>
              </div>
            </div>

            <div className="apps-card-content">
              <div className="apps-status-display">
                <div className="apps-status-main">
                  <span className={`apps-status-indicator ${dockerStatusClass}`}></span>
                  <span className="apps-status-text">
                    {t('appsUi.containerStatus')} <strong>{status?.running ? t('appsUi.running') : t('appsUi.stopped')}</strong>
                  </span>
                </div>
                <div className="apps-status-technical">
                  <span className="apps-tech-label">{t('appsUi.image')}</span>
                  <span className="apps-tech-value" style={{ color: status?.updateAvailable ? '#eab308' : '#22c55e', fontWeight: 600 }}>
                    {status?.updateAvailable ? t('appsUi.updateAvailable') : t('appsUi.upToDateImage')}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                <Button 
                  label={t('appsUi.checkUpdate')} 
                  icon="pi pi-search" 
                  className="p-button-secondary p-button-sm" 
                  onClick={() => checkDockerUpdate(client.key)} 
                  loading={isBusy} 
                />
                {status?.updateAvailable && (
                  <Button 
                    label={t('appsUi.updateNow')} 
                    icon="pi pi-download" 
                    className="p-button-success p-button-sm" 
                    onClick={() => applyDockerUpdate(client.key)} 
                    loading={isBusy} 
                  />
                )}
              </div>
              <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.68rem', color: 'var(--text-color-secondary)', lineHeight: 1.35 }}>
                {t('appsUi.dockerUpdateHint')}
              </p>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  const isClientEnabled = (client) => {
    // Navegador: ausente = ON (misma semántica que la rail / isIntegratedBrowserEnabled)
    if (client.isBrowser || client.key === 'browser') {
      return clients.browser !== false;
    }
    return !!clients[client.key];
  };

  const openWebAppUrl = (url) => {
    if (!url) return;
    window.electron?.import?.openExternal?.(url);
  };

  const totalActive = clientsDefinition.filter(c => isClientEnabled(c)).length;
  const totalCount = clientsDefinition.length;

  const dockerWebKeys = ['anythingllm', 'openwebui', 'librechat', 'agentzero', 'openclaw', 'opennotebook'];
  const dockerRunningCount = dockerWebKeys.filter(
    (k) => clients[k] && dockerStatus[k]?.running
  ).length;
  const dockerEnabledCount = dockerWebKeys.filter((k) => clients[k]).length;
  const cliInstalledCount = ['claude', 'opencode', 'codexcli', 'antigravitycli', 'hermescli'].filter(
    (k) => getCliStatus(k)?.installed
  ).length;

  const selectedClient =
    clientsDefinition.find((c) => c.key === selectedAppKey) ||
    visibleClients[0] ||
    clientsDefinition[0];

  const renderAppIcon = (client, size = 26) => {
    const brandType = BRAND_TYPE_MAP[client.key];
    if (client.isGuacamole || client.isRdp) {
      return <i className="pi pi-server" style={{ fontSize: size, color: client.color }} />;
    }
    if (client.isCygwin) {
      return <NodeTermAppIcon size={size} />;
    }
    if (client.isBrowser) {
      return <i className="pi pi-globe" style={{ fontSize: size, color: client.color }} />;
    }
    return <AIClientBrandIcon tabType={brandType} size={size} />;
  };

  const renderExtraBadges = (client) => {
    const status = dockerStatus[client.key];
    const extras = [];
    if (client.requiresDocker && status?.updateAvailable) {
      extras.push(<Badge key="upd" value={t('appsUi.newVersion')} severity="warning" style={{ fontSize: '0.6rem' }} />);
    }
    if (client.requiresDocker && status && !status.updateAvailable && !status.loading && !status.error) {
      extras.push(<Badge key="ok" value={t('appsUi.updatedBadge')} severity="success" style={{ fontSize: '0.6rem' }} />);
    }
    if (client.isLocalCli && getCliStatus(client.key)?.installed) {
      extras.push(<Badge key="cli" value={t('appsUi.cliReady')} severity="success" style={{ fontSize: '0.6rem' }} />);
    }
    if (client.isCygwin && cygwinStatus.installed) {
      extras.push(
        <Badge
          key="cyg"
          value={cygwinStatus.bundled && !cygwinStatus.upgraded ? t('appsUi.liteEmbedded') : t('appsUi.runtimeReady')}
          severity="success"
          style={{ fontSize: '0.6rem' }}
        />
      );
    }
    return extras;
  };

  const getThumbnailStatus = (client) => {
    if (client.isGuacamole || client.isRdp) {
      if (!clients.guacamole) return { text: t('appsUi.disabledF'), className: 'stopped' };
      if (guacdRestarting) return { text: t('appsUi.restartingEllipsis'), className: 'stopped' };
      if (guacdStatus?.isRunning) return { text: t('appsUi.active'), className: 'running' };
      return { text: t('appsUi.inactive'), className: 'stopped' };
    }
    if (client.isCygwin) {
      if (cygwinStatus.installing) {
        return { text: t('appsUi.installingPct', { pct: cygwinStatus.progressPercent || 0 }), className: 'stopped' };
      }
      if (cygwinStatus.loading) return { text: '…', className: 'stopped' };
      if (cygwinStatus.installed) {
        return {
          text: cygwinStatus.bundled && !cygwinStatus.upgraded ? 'LITE' : t('appsUi.installed'),
          className: 'installed'
        };
      }
      return { text: t('appsUi.notInstalled'), className: 'not-installed' };
    }
    if (client.isBrowser) {
      if (clients.browser) return { text: t('appsUi.enabledF'), className: 'running' };
      return { text: t('appsUi.disabledF'), className: 'stopped' };
    }
    if (client.isLocalCli) {
      const s = getCliStatus(client.key);
      if (!s || s.loading) return { text: '…', className: 'stopped' };
      if (s.installed) {
        const ver = s.version && s.version !== 'unknown' ? ` v${s.version}` : '';
        return { text: `${t('appsUi.installed')}${ver}`, className: 'installed' };
      }
      return { text: t('appsUi.notInstalled'), className: 'not-installed' };
    }
    if (client.requiresDocker && clients[client.key]) {
      const s = dockerStatus[client.key];
      if (!s || s.loading) return { text: '…', className: 'stopped' };
      if (s.running) return { text: t('appsUi.running'), className: 'running' };
      if (s.error) return { text: t('appsUi.connectionError'), className: 'error' };
      return { text: t('appsUi.stopped'), className: 'stopped' };
    }
    if (!clients[client.key] && client.requiresDocker) {
      return { text: t('appsUi.disabledF'), className: 'stopped' };
    }
    return null;
  };

  const getCliInstallHandler = (key) => {
    const handlers = {
      claude: { installFn: installClaudeCli, brandClass: 'btn-brand-claude' },
      opencode: { installFn: installOpenCodeCli, brandClass: 'btn-brand-opencode' },
      codexcli: { installFn: installCodexCli, brandClass: 'btn-brand-codex' },
      antigravitycli: { installFn: installAntigravityCli, brandClass: 'btn-brand-antigravity' },
      hermescli: { installFn: installHermesCli, brandClass: 'btn-brand-hermes' }
    };
    return handlers[key] || null;
  };

  const renderHeroCtas = (client) => {
    const isEnabled = isClientEnabled(client);
    if (!isEnabled && !client.isCygwin && !client.isGuacamole && !client.isRdp && !client.isBrowser) return null;

    const ctas = [];

    if (client.isBrowser && isEnabled) {
      ctas.push(
        <Button
          key="open-browser"
          label={t('appsUi.open')}
          icon="pi pi-external-link"
          className="p-button-sm"
          onClick={() => {
            window.dispatchEvent(new CustomEvent('open-browser-tab', {
              detail: { url: 'about:blank', title: t('appsUi.browserTab') }
            }));
          }}
        />
      );
    }

    if (client.isCygwin) {
      ctas.push(
        <Dropdown
          key="tier"
          value={cygwinTier}
          options={cygwinTierOptions}
          onChange={(e) => setCygwinTier(e.value)}
          disabled={cygwinStatus.installing || cygwinStatus.uninstalling}
          className="p-inputtext-sm"
          style={{ minWidth: '14rem' }}
        />
      );
      if (!cygwinStatus.installed) {
        ctas.push(
          <Button
            key="install"
            label={t('appsUi.install')}
            icon="pi pi-download"
            className="p-button-sm"
            onClick={installCygwinApp}
            loading={cygwinStatus.installing}
            disabled={cygwinStatus.uninstalling}
          />
        );
      } else if (isEnabled) {
        ctas.push(
          <Button
            key="reinstall"
            label={t('appsUi.reinstall')}
            icon="pi pi-refresh"
            className="p-button-secondary p-button-sm"
            onClick={installCygwinApp}
            loading={cygwinStatus.installing}
            disabled={cygwinStatus.uninstalling}
          />
        );
      }
    }

    if (client.isLocalCli && isEnabled) {
      const s = getCliStatus(client.key);
      const h = getCliInstallHandler(client.key);
      if (h && !s?.installed) {
        ctas.push(
          <Button
            key="install"
            label={t('appsUi.install')}
            icon="pi pi-download"
            className={`p-button-sm ${h.brandClass}`}
            onClick={h.installFn}
            loading={s?.installing}
          />
        );
      }
    }

    if (client.requiresDocker && isEnabled) {
      const status = dockerStatus[client.key];
      if (status?.running) {
        ctas.push(
          <Button
            key="open"
            label={t('appsUi.open')}
            icon="pi pi-external-link"
            className="p-button-sm"
            onClick={() => openWebAppUrl(client.url)}
          />
        );
      } else if (!status?.loading) {
        ctas.push(
          <Button
            key="start"
            label={t('appsUi.start')}
            icon="pi pi-play"
            className="p-button-success p-button-sm"
            onClick={() => handleStartDockerService(client.key)}
          />
        );
      }
    }

    if (client.isGuacamole || client.isRdp) {
      if (!isEnabled) {
        ctas.push(
          <Button
            key="start-guac"
            label={t('appsUi.start')}
            icon="pi pi-play"
            className="p-button-success p-button-sm"
            onClick={() => handleToggleClient('guacamole')}
          />
        );
      } else {
        ctas.push(
          <Button
            key="stop-guac"
            label={t('appsUi.stop')}
            icon="pi pi-power-off"
            className="p-button-danger p-button-sm"
            onClick={() => handleToggleClient('guacamole')}
          />
        );
        ctas.push(
          <Button
            key="guacd"
            label={guacdRestarting ? t('appsUi.restartingEllipsis') : t('rdp.restartGuacd')}
            icon={guacdRestarting ? 'pi pi-spin pi-spinner' : 'pi pi-refresh'}
            className="p-button-secondary p-button-sm"
            onClick={handleRestartGuacd}
            disabled={guacdRestarting}
          />
        );
      }
    }

    return ctas.length > 0 ? <div className="apps-hero-cta-row">{ctas}</div> : null;
  };

  const renderAdvancedAccordionContent = (client) => {
    const status = dockerStatus[client.key];
    const showDockerUrl = client.requiresDocker && isClientEnabled(client);

    return (
      <>
        {showDockerUrl && (
          <div className="apps-detail-actions">
            <div className="apps-detail-url">
              <i className="pi pi-link" style={{ color: client.color }} />
              <code>{client.url}</code>
              <span
                className="apps-detail-port"
                style={{ background: `${client.color}22`, color: client.color }}
              >
                :{client.port}
              </span>
            </div>
            <Button
              label={t('appsUi.verify')}
              icon="pi pi-refresh"
              className="p-button-secondary p-button-sm"
              onClick={() => checkDockerServiceStatus(client.key)}
              loading={status?.loading}
            />
            {status?.error && (
              <div className="apps-detail-docker-error">
                <i className="pi pi-exclamation-triangle" />
                <span>{status.error}</span>
              </div>
            )}
          </div>
        )}
        {renderAdvancedConfig(client)}
      </>
    );
  };

  const renderAppThumbnail = (client) => {
    const isEnabled = isClientEnabled(client);
    const isSelected = selectedAppKey === client.key;
    const thumbStatus = getThumbnailStatus(client);

    return (
      <div
        key={client.key}
        id={`app-thumb-${client.key}`}
        role="button"
        tabIndex={0}
        className={`apps-thumbnail ${isSelected ? 'selected' : ''} ${!isEnabled ? 'disabled-app' : ''}`}
        style={isSelected ? { borderColor: client.color } : undefined}
        onClick={() => {
          setSelectedAppKey(client.key);
          setAdvancedAccordionIndex(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSelectedAppKey(client.key);
            setAdvancedAccordionIndex(null);
          }
        }}
      >
        <span className="apps-thumbnail-type">
          <CategoryTypeBadge category={client.category} size="xs" t={t} />
        </span>
        <div
          className="apps-thumbnail-toggle"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Toggle
            checked={isEnabled}
            onChange={() => handleToggleClient(client.key)}
            disabled={
              ((client.isGuacamole || client.isRdp) && guacdRestarting) ||
              (client.isCygwin && (!isWindows || cygwinStatus.installing || cygwinStatus.uninstalling))
            }
          />
        </div>
        <div
          className="apps-thumbnail-icon"
          style={{ background: `${client.color}18`, border: `1px solid ${client.color}35` }}
        >
          {renderAppIcon(client, 36)}
        </div>
        <span className="apps-thumbnail-name">{client.shortName}</span>
        {thumbStatus && (
          <span className={`apps-thumbnail-status ${thumbStatus.className}`}>
            <StatusDot client={client} />
            {thumbStatus.text}
          </span>
        )}
      </div>
    );
  };

  const renderHeroSection = (client) => {
    if (!client) return null;
    const isEnabled = isClientEnabled(client);
    const hasAdvanced = client.isLocalCli || client.requiresDocker || client.isGuacamole || client.isRdp || client.isCygwin;
    const advancedTitle = (client.isGuacamole || client.isRdp)
      ? t('appsUi.advancedGuac')
      : client.isCygwin
        ? t('appsUi.advancedCygwin')
        : client.requiresDocker
          ? t('appsUi.advancedDocker')
          : t('appsUi.advancedOptions');

    return (
      <section key={client.key} className="apps-hero-section" aria-label={client.name}>
        <div className="apps-hero-content">
          <div
            className="apps-hero-preview"
            style={{
              background: `linear-gradient(135deg, ${client.color}28, ${client.color}08)`,
              border: `1.5px solid ${client.color}45`
            }}
          >
            {renderAppIcon(client, 44)}
          </div>

          <div className="apps-hero-info">
            <div className="apps-hero-title-row">
              <CategoryTypeBadge category={client.category} size="md" t={t} />
              <h2 className="apps-hero-title">{client.name}</h2>
              <StatusDot client={client} />
            </div>
            <div className="apps-hero-status-line">
              <StatusLabel client={client} />
            </div>
            <div className="apps-hero-badges">
              {client.badges.map((badge, idx) => (
                <Badge key={idx} value={badge.label} severity={badge.severity} style={{ fontSize: '0.62rem' }} />
              ))}
              {renderExtraBadges(client)}
            </div>
            <p className="apps-hero-desc">{client.description}</p>
            <div className="apps-hero-features">
              {(Array.isArray(client.features) ? client.features : []).slice(0, 3).map((f, idx) => (
                <span
                  key={idx}
                  className="apps-hero-feature"
                  style={{ borderColor: `${client.color}45` }}
                >
                  <i className="pi pi-check" style={{ color: client.color }} />
                  {f}
                </span>
              ))}
            </div>
          </div>

          <div className="apps-hero-actions">
            <div className="apps-hero-enable">
              <span className="apps-hero-enable-label">{isEnabled ? t('appsUi.enabledF') : t('appsUi.disabledF')}</span>
              <Toggle
                checked={isEnabled}
                onChange={() => handleToggleClient(client.key)}
                disabled={
                  ((client.isGuacamole || client.isRdp) && guacdRestarting) ||
                  (client.isCygwin && (!isWindows || cygwinStatus.installing || cygwinStatus.uninstalling))
                }
              />
            </div>
            {renderHeroCtas(client)}
          </div>
        </div>

        {hasAdvanced && (
          <div className="apps-hero-advanced">
            <Accordion
              activeIndex={advancedAccordionIndex}
              onTabChange={(e) => setAdvancedAccordionIndex(e.index)}
            >
              <AccordionTab header={advancedTitle}>
                {renderAdvancedAccordionContent(client)}
              </AccordionTab>
            </Accordion>
          </div>
        )}
      </section>
    );
  };

  const CATEGORY_PILLS = [
    { key: 'all', label: t('appsUi.pillAll') },
    { key: 'services', label: t('appsUi.pillServices') },
    { key: 'cli', label: t('appsUi.pillCli') },
    { key: 'webapps', label: t('appsUi.pillWeb') }
  ];

  const categoryCounts = {
    all: clientsDefinition.length,
    services: clientsDefinition.filter((c) => c.category === 'services' || c.category === 'connectivity').length,
    cli: clientsDefinition.filter((c) => c.category === 'cli').length,
    webapps: clientsDefinition.filter((c) => c.category === 'webapps').length
  };

  return (
    <div className="apps-tab ai-clients-tab">
      <Toast ref={toast} />

      {selectedClient && renderHeroSection(selectedClient)}

      <section className="apps-explore-section" aria-label={t('appsUi.explore')}>
        <div className="apps-explore-header">
          <div className="apps-explore-header-left">
            <div className="apps-explore-title">
              <i className="pi pi-th-large" />
              {t('appsUi.explore')}
            </div>
            <div className="apps-explore-stats">
              <span className="apps-explore-stat">
                <span className="apps-stat-dot ok" />
                {t('appsUi.activeCount', { active: totalActive, total: totalCount })}
              </span>
              <span className="apps-explore-stat">
                <span className={`apps-stat-dot ${guacdStatus?.isRunning && clients.guacamole ? 'ok' : 'warn'}`} />
                {guacdStatus?.isRunning && clients.guacamole ? t('appsUi.guacamoleActive') : t('appsUi.guacamoleInactive')}
              </span>
              {dockerEnabledCount > 0 && (
                <span className="apps-explore-stat">
                  <span className={`apps-stat-dot ${dockerRunningCount > 0 ? 'ok' : 'muted'}`} />
                  Docker {dockerRunningCount}/{dockerEnabledCount}
                </span>
              )}
            </div>
          </div>
          <div className="apps-category-filters">
            {CATEGORY_PILLS.map((pill) => (
              <button
                key={pill.key}
                type="button"
                className={`apps-category-pill ${categoryFilter === pill.key ? 'active' : ''}`}
                onClick={() => setCategoryFilter(pill.key)}
              >
                {pill.label}
                <span className="apps-category-pill-count">{categoryCounts[pill.key]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="apps-thumbnails-container">
          <div className="apps-thumbnails-grid">
            {visibleClients.length === 0 ? (
              <div className="apps-explore-empty">
                <i className="pi pi-inbox" style={{ display: 'block', marginBottom: '0.5rem', opacity: 0.4 }} />
                {t('appsUi.emptyCategory')}
              </div>
            ) : (
              visibleClients.map((c) => renderAppThumbnail(c))
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export default AppsTab;
