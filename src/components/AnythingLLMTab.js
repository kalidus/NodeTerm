import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Dialog } from 'primereact/dialog';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';
import { Message } from 'primereact/message';
import { Toast } from 'primereact/toast';
import { TabView, TabPanel } from 'primereact/tabview';
import { Card } from 'primereact/card';
import { useTranslation } from '../i18n/hooks/useTranslation';
import AppDialog from './ui/AppDialog';
import '../styles/components/ai-webview-tabs.css';

const INITIAL_STATUS = {
  phase: 'init',
  message: '',
  isRunning: false
};

const AnythingLLMTab = () => {
  const { t } = useTranslation('settings');
  
  const [status, setStatus] = useState(INITIAL_STATUS);
  const [error, setError] = useState(null);
  const [url, setUrl] = useState(null);
  const [isReady, setIsReady] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [webviewState, setWebviewState] = useState('idle');
  const webviewRef = useRef(null);
  const mountedRef = useRef(true);
  const [showMCPDialog, setShowMCPDialog] = useState(false);
  const [mcpConfig, setMcpConfig] = useState('');
  const [mcpConfigError, setMcpConfigError] = useState(null);
  const [loadingMCP, setLoadingMCP] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [mcpServersList, setMcpServersList] = useState([]);
  const [customServerForm, setCustomServerForm] = useState({
    name: '',
    command: '',
    args: '',
    env: ''
  });
  const [showPathDialog, setShowPathDialog] = useState(false);
  const [mcpDiagReport, setMcpDiagReport] = useState(null);
  const [showEnvDialog, setShowEnvDialog] = useState(false);
  const [pendingServer, setPendingServer] = useState(null);
  const [pathInput, setPathInput] = useState('');
  const [envInput, setEnvInput] = useState('');
  const [envLabel, setEnvLabel] = useState('');
  const [dataDir, setDataDir] = useState(null);
  const toast = useRef(null);

  // Lista de servidores MCP populares
  const popularServers = [
    {
      id: 'filesystem',
      name: 'Filesystem',
      descriptionKey: 'aiWebUi.anythingllm.servers.filesystem.description',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem'],
      requiresPath: true,
      pathLabelKey: 'aiWebUi.anythingllm.servers.filesystem.pathLabel',
      icon: 'pi pi-folder'
    },
    {
      id: 'memory',
      name: 'Memory',
      descriptionKey: 'aiWebUi.anythingllm.servers.memory.description',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-memory'],
      icon: 'pi pi-database'
    },
    {
      id: 'git',
      name: 'Git',
      descriptionKey: 'aiWebUi.anythingllm.servers.git.description',
      command: 'uvx',
      args: ['mcp-server-git'],
      requiresPath: true,
      pathLabelKey: 'aiWebUi.anythingllm.servers.git.pathLabel',
      icon: 'pi pi-github'
    },
    {
      id: 'github',
      name: 'GitHub',
      descriptionKey: 'aiWebUi.anythingllm.servers.github.description',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-github'],
      requiresEnv: true,
      envLabel: 'GITHUB_PERSONAL_ACCESS_TOKEN',
      icon: 'pi pi-github'
    },
    {
      id: 'postgres',
      name: 'PostgreSQL',
      descriptionKey: 'aiWebUi.anythingllm.servers.postgres.description',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-postgres'],
      requiresPath: true,
      pathLabelKey: 'aiWebUi.anythingllm.servers.postgres.pathLabel',
      icon: 'pi pi-database'
    },
    {
      id: 'brave-search',
      name: 'Brave Search',
      descriptionKey: 'aiWebUi.anythingllm.servers.brave-search.description',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-brave-search'],
      requiresEnv: true,
      envLabel: 'BRAVE_API_KEY',
      icon: 'pi pi-search'
    }
  ];

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const invokeAnythingLLM = useCallback(async (method) => {
    if (!window.electron?.anythingLLM || typeof window.electron.anythingLLM[method] !== 'function') {
      throw new Error(t('aiWebUi.apiUnavailable', { name: 'AnythingLLM' }));
    }
    const response = await window.electron.anythingLLM[method]();
    if (!response || response.success === false) {
      throw new Error(response?.error || t('aiWebUi.communicateFailed', { name: 'AnythingLLM' }));
    }
    return response;
  }, [t]);

  const startService = useCallback(async () => {
    setError(null);
    setIsReady(false);
    setWebviewState('idle');
    setStatus((prev) => ({
      ...prev,
      phase: 'starting',
      message: t('aiWebUi.startingContainer', { name: 'AnythingLLM' })
    }));
    try {
      const response = await invokeAnythingLLM('start');
      if (!mountedRef.current) return;
      const nextStatus = response.status || INITIAL_STATUS;
      setStatus(nextStatus);
      setIsReady(Boolean(nextStatus.isRunning));

      if (nextStatus.url) {
        setUrl(nextStatus.url);
      } else {
        const urlResponse = await invokeAnythingLLM('get-url');
        if (!mountedRef.current) return;
        setUrl(urlResponse.url);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err.message || t('aiWebUi.startFailed', { name: 'AnythingLLM' }));
    }
  }, [invokeAnythingLLM]);

  useEffect(() => {
    // Verificar si el servicio está activado en la configuración
    const checkAndStartIfEnabled = () => {
      try {
        const aiClientsConfig = localStorage.getItem('ai_clients_enabled');
        if (aiClientsConfig) {
          const config = JSON.parse(aiClientsConfig);
          if (config.anythingllm === true) {
            console.log('[AnythingLLM] Servicio activado en configuración, iniciando...');
            startService();
          } else {
            console.log('[AnythingLLM] Servicio desactivado en configuración, no se iniciará automáticamente');
            setStatus({
              phase: 'disabled',
              message: t('aiWebUi.disabledMessage', { name: 'AnythingLLM' }),
              isRunning: false
            });
          }
        } else {
          // Si no hay configuración, asumir que está desactivado por defecto
          console.log('[AnythingLLM] Sin configuración, servicio desactivado por defecto');
          setStatus({
            phase: 'disabled',
            message: t('aiWebUi.disabledMessage', { name: 'AnythingLLM' }),
            isRunning: false
          });
        }
      } catch (error) {
        console.error('[AnythingLLM] Error al verificar configuración:', error);
        // En caso de error, no iniciar el servicio
        setStatus({
          phase: 'error',
          message: t('aiWebUi.configCheckError'),
          isRunning: false
        });
      }
    };
    
    checkAndStartIfEnabled();
  }, [startService]);

  useEffect(() => {
    const view = webviewRef.current;
    if (!view || !url) return undefined;
    
    const handleLoadStart = () => {
      console.log('[AnythingLLM] Webview iniciando carga...');
      setWebviewState('loading');
    };
    
    const handleFinishLoad = () => {
      console.log('[AnythingLLM] Webview cargado completamente (did-finish-load)');
      setWebviewState('ready');
    };
    
    const handleDomReady = () => {
      console.log('[AnythingLLM] Webview DOM listo');
      // Si aún está en loading, marcarlo como ready
      setWebviewState(prev => prev === 'loading' ? 'ready' : prev);
    };
    
    const handleStopLoading = () => {
      console.log('[AnythingLLM] Webview dejó de cargar');
      // Verificar si realmente terminó de cargar
      setTimeout(() => {
        if (view && !view.isLoading()) {
          console.log('[AnythingLLM] Webview verificado como listo (isLoading=false)');
          setWebviewState('ready');
        }
      }, 500);
    };
    
    const handleFail = (event) => {
      console.error('[AnythingLLM] Error cargando webview:', event);
      setWebviewState('error');
    };

    // Timeout de seguridad: ocultar overlay después de 5 segundos
    const safetyTimeout = setTimeout(() => {
      console.log('[AnythingLLM] Timeout de seguridad: ocultando overlay');
      setWebviewState(prev => prev === 'loading' ? 'ready' : prev);
    }, 5000);

    view.addEventListener('did-start-loading', handleLoadStart);
    view.addEventListener('did-finish-load', handleFinishLoad);
    view.addEventListener('dom-ready', handleDomReady);
    view.addEventListener('did-stop-loading', handleStopLoading);
    view.addEventListener('did-fail-load', handleFail);

    return () => {
      clearTimeout(safetyTimeout);
      view.removeEventListener('did-start-loading', handleLoadStart);
      view.removeEventListener('did-finish-load', handleFinishLoad);
      view.removeEventListener('dom-ready', handleDomReady);
      view.removeEventListener('did-stop-loading', handleStopLoading);
      view.removeEventListener('did-fail-load', handleFail);
    };
  }, [url, reloadKey]);

  const handleReloadWebView = () => {
    setWebviewState('loading');
    setReloadKey((prev) => prev + 1);
  };

  const handleOpenMCPDialog = useCallback(async () => {
    setShowMCPDialog(true);
    setMcpConfigError(null);
    setLoadingMCP(true);
    setActiveTab(0);
    
    try {
      // Obtener directorio de datos
      const dirResponse = await window.electron.anythingLLM.getDataDir();
      if (dirResponse.success) {
        setDataDir(dirResponse.dataDir);
      }

      const response = await window.electron.anythingLLM.readMCPConfig();
      if (response.success) {
        setMcpConfig(JSON.stringify(response.config, null, 2));
        // Actualizar lista de servidores instalados
        const servers = response.config?.mcpServers || {};
        setMcpServersList(Object.keys(servers).map(name => ({
          name,
          ...servers[name]
        })));
      } else {
        setMcpConfigError(response.error || t('aiWebUi.anythingllm.mcpReadError'));
        setMcpConfig('{\n  "mcpServers": {}\n}');
        setMcpServersList([]);
      }
    } catch (error) {
      setMcpConfigError(error.message || t('aiWebUi.anythingllm.configReadError'));
      setMcpConfig('{\n  "mcpServers": {}\n}');
      setMcpServersList([]);
    } finally {
      setLoadingMCP(false);
    }
  }, [t]);

  const handleAddPopularServer = useCallback(async (server, customPath = null, customEnv = null) => {
    // Si requiere ruta o env, mostrar diálogo primero
    if (server.requiresPath && !customPath) {
      setPendingServer(server);
      setPathInput('');
      setShowPathDialog(true);
      return;
    }

    if (server.requiresEnv && !customEnv) {
      setPendingServer(server);
      setEnvInput('');
      setEnvLabel(server.envLabel);
      setShowEnvDialog(true);
      return;
    }

    // Proceder con la instalación
    await installServer(server, customPath, customEnv);
  }, []);

  const installServer = useCallback(async (server, customPath = null, customEnv = null) => {
    setLoadingMCP(true);
    setMcpConfigError(null);

    try {
      // Obtener directorio de datos si no está disponible
      let currentDataDir = dataDir;
      if (!currentDataDir) {
        const dirResponse = await window.electron.anythingLLM.getDataDir();
        if (dirResponse.success) {
          currentDataDir = dirResponse.dataDir;
        }
      }

      const response = await window.electron.anythingLLM.readMCPConfig();
      if (!response.success) {
        throw new Error(response.error || t('aiWebUi.anythingllm.configReadFailed'));
      }

      const config = response.config || { mcpServers: {} };
      if (!config.mcpServers) {
        config.mcpServers = {};
      }

      // Construir configuración del servidor
      const serverConfig = {
        command: server.command,
        args: [...server.args]
      };

      // Añadir ruta si es necesaria
      if (server.requiresPath && customPath) {
        let containerPath = null;
        
        // Verificar si la ruta ya está mapeada como volumen
        const containerPathResponse = await window.electron.anythingLLM.getContainerPath(customPath);
        if (containerPathResponse.success && containerPathResponse.containerPath) {
          containerPath = containerPathResponse.containerPath;
        } else {
          // Si no está mapeada y es una ruta externa, mapearla como volumen (como Guacamole)
          if (currentDataDir && !customPath.toLowerCase().startsWith(currentDataDir.toLowerCase())) {
            // Es una ruta externa, necesitamos mapearla como volumen
            // Extraer nombre de la carpeta (equivalente a path.basename)
            const pathParts = customPath.replace(/\\/g, '/').split('/').filter(p => p);
            const folderName = pathParts[pathParts.length - 1] || 'host';
            const volumeName = folderName.toLowerCase().replace(/[^a-z0-9]/g, '_');
            const volumeContainerPath = `/mnt/host/${volumeName}`;
            
            // Añadir mapeo de volumen
            const volumeResponse = await window.electron.anythingLLM.addVolumeMapping(customPath, volumeContainerPath);
            if (volumeResponse.success) {
              containerPath = volumeContainerPath;
              
              // El contenedor necesita reiniciarse para aplicar el nuevo volumen
              toast.current?.show({
                severity: 'info',
                summary: t('aiWebUi.anythingllm.volumeAdded'),
                detail: t('aiWebUi.anythingllm.volumeAddedDetail'),
                life: 5000
              });
              
              // Reiniciar contenedor para aplicar el nuevo volumen
              const restartResponse = await window.electron.anythingLLM.restartContainer();
              if (!restartResponse.success) {
                console.warn('[AnythingLLM] No se pudo reiniciar el contenedor automáticamente:', restartResponse.error);
                toast.current?.show({
                  severity: 'warn',
                  summary: t('aiWebUi.anythingllm.restartNeeded'),
                  detail: t('aiWebUi.anythingllm.restartNeededDetail'),
                  life: 7000
                });
              }
            } else {
              throw new Error(volumeResponse.error || t('aiWebUi.anythingllm.volumeMapFailed'));
            }
          } else if (currentDataDir) {
            // Ruta dentro del directorio de datos
            const normalizedPath = customPath.replace(/\\/g, '/');
            const normalizedDataDir = currentDataDir.replace(/\\/g, '/');
            
            if (normalizedPath.toLowerCase().startsWith(normalizedDataDir.toLowerCase())) {
              const relativePath = normalizedPath.substring(normalizedDataDir.length).replace(/^\/+/, '');
              containerPath = `/app/server/storage/${relativePath}`;
            }
          }
        }
        
        if (!containerPath) {
          throw new Error(t('aiWebUi.anythingllm.containerPathFailed'));
        }
        
        serverConfig.args.push(containerPath);
      }

      // Añadir variables de entorno si son necesarias
      if (server.requiresEnv && customEnv) {
        serverConfig.env = {};
        serverConfig.env[server.envLabel] = customEnv;
      }

      // Añadir servidor a la configuración
      config.mcpServers[server.id] = serverConfig;

      // Guardar configuración
      const saveResponse = await window.electron.anythingLLM.writeMCPConfig(config);
      
      if (saveResponse.success) {
        toast.current?.show({
          severity: 'success',
          summary: t('aiWebUi.anythingllm.serverAdded'),
          detail: t('aiWebUi.anythingllm.serverAddedDetail', { name: server.name }),
          life: 7000
        });
        
        // Actualizar estado
        setMcpConfig(JSON.stringify(config, null, 2));
        setMcpServersList(Object.keys(config.mcpServers).map(name => ({
          name,
          ...config.mcpServers[name]
        })));
      } else {
        throw new Error(saveResponse.error || t('aiWebUi.anythingllm.saveFailed'));
      }
    } catch (error) {
      setMcpConfigError(error.message || t('aiWebUi.anythingllm.addServerError'));
      toast.current?.show({
        severity: 'error',
        summary: t('aiWebUi.anythingllm.error'),
        detail: error.message || t('aiWebUi.anythingllm.addServerFailed'),
        life: 5000
      });
    } finally {
      setLoadingMCP(false);
    }
  }, [dataDir, t]);

  const handleConfirmPath = useCallback(() => {
    if (!pathInput.trim()) {
      setMcpConfigError(t('aiWebUi.anythingllm.pathRequired'));
      return;
    }
    setShowPathDialog(false);
    const server = pendingServer;
    setPendingServer(null);
    
    // Si también requiere env, pedir env después
    if (server.requiresEnv) {
      setPendingServer(server);
      setEnvInput('');
      setEnvLabel(server.envLabel);
      setShowEnvDialog(true);
    } else {
      installServer(server, pathInput.trim());
    }
    setPathInput('');
  }, [pathInput, pendingServer, installServer, t]);

  const handleConfirmEnv = useCallback(() => {
    if (!envInput.trim()) {
      setMcpConfigError(t('aiWebUi.anythingllm.valueRequired'));
      return;
    }
    setShowEnvDialog(false);
    const server = pendingServer;
    setPendingServer(null);
    installServer(server, pathInput.trim() || null, envInput.trim());
    setEnvInput('');
    setPathInput('');
  }, [envInput, pendingServer, pathInput, installServer, t]);

  const handleAddCustomServer = useCallback(async () => {
    if (!customServerForm.name || !customServerForm.command) {
      setMcpConfigError(t('aiWebUi.anythingllm.nameCommandRequired'));
      return;
    }

    setLoadingMCP(true);
    setMcpConfigError(null);

    try {
      const response = await window.electron.anythingLLM.readMCPConfig();
      if (!response.success) {
        throw new Error(response.error || t('aiWebUi.anythingllm.configReadFailed'));
      }

      const config = response.config || { mcpServers: {} };
      if (!config.mcpServers) {
        config.mcpServers = {};
      }

      // Parsear args (separados por comas o espacios)
      const args = customServerForm.args
        ? customServerForm.args.split(',').map(a => a.trim()).filter(a => a)
        : [];

      // Parsear env (formato: KEY1=value1,KEY2=value2)
      const env = {};
      if (customServerForm.env) {
        customServerForm.env.split(',').forEach(pair => {
          const [key, value] = pair.split('=').map(s => s.trim());
          if (key && value) {
            env[key] = value;
          }
        });
      }

      // Añadir servidor
      config.mcpServers[customServerForm.name] = {
        command: customServerForm.command,
        args: args,
        env: env
      };

      // Guardar
      const saveResponse = await window.electron.anythingLLM.writeMCPConfig(config);
      
      if (saveResponse.success) {
        toast.current?.show({
          severity: 'success',
          summary: t('aiWebUi.anythingllm.serverAdded'),
          detail: t('aiWebUi.anythingllm.serverAddedDetail', { name: customServerForm.name }),
          life: 7000
        });
        
        setMcpConfig(JSON.stringify(config, null, 2));
        setCustomServerForm({ name: '', command: '', args: '', env: '' });
        setMcpServersList(Object.keys(config.mcpServers).map(name => ({
          name,
          ...config.mcpServers[name]
        })));
      } else {
        throw new Error(saveResponse.error || t('aiWebUi.anythingllm.saveFailed'));
      }
    } catch (error) {
      setMcpConfigError(error.message || t('aiWebUi.anythingllm.addServerError'));
    } finally {
      setLoadingMCP(false);
    }
  }, [customServerForm, t]);

  const handleSaveMCPConfig = useCallback(async () => {
    setMcpConfigError(null);
    setLoadingMCP(true);

    try {
      // Validar JSON
      const parsed = JSON.parse(mcpConfig);
      
      // Validar estructura básica
      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error(t('aiWebUi.anythingllm.jsonMustBeObject'));
      }

      // Guardar configuración
      const response = await window.electron.anythingLLM.writeMCPConfig(parsed);
      
      if (response.success) {
        toast.current?.show({
          severity: 'success',
          summary: t('aiWebUi.anythingllm.configSaved'),
          detail: t('aiWebUi.anythingllm.configSavedDetail'),
          life: 7000
        });
        setShowMCPDialog(false);
      } else {
        setMcpConfigError(response.error || t('aiWebUi.anythingllm.saveFailed'));
      }
    } catch (error) {
      if (error instanceof SyntaxError) {
        setMcpConfigError(t('aiWebUi.anythingllm.jsonSyntax', { error: error.message }));
      } else {
        setMcpConfigError(error.message || t('aiWebUi.anythingllm.saveConfigError'));
      }
    } finally {
      setLoadingMCP(false);
    }
  }, [mcpConfig, t]);

  const handleFormatJSON = useCallback(() => {
    try {
      const parsed = JSON.parse(mcpConfig);
      setMcpConfig(JSON.stringify(parsed, null, 2));
      setMcpConfigError(null);
      toast.current?.show({
        severity: 'success',
        summary: t('aiWebUi.anythingllm.jsonFormatted'),
        detail: t('aiWebUi.anythingllm.jsonFormattedDetail'),
        life: 2000
      });
    } catch (error) {
      setMcpConfigError(t('aiWebUi.anythingllm.jsonSyntax', { error: error.message }));
    }
  }, [mcpConfig, t]);

  const renderStatusCard = () => (
    <div className="anythingllm-status-card">
      <ProgressSpinner style={{ width: '40px', height: '40px' }} />
      <h3>{t('aiWebUi.preparingNamed', { name: 'AnythingLLM' })}</h3>
      <p>{status.message || t('aiWebUi.initializing')}</p>
      <div className="anythingllm-meta">
        <div>
          <span>{t('aiWebUi.image')}</span>
          <span>{status.imageName || 'mintplexlabs/anythingllm:latest'}</span>
        </div>
        <div>
          <span>{t('aiWebUi.data')}</span>
          <span>{status.dataDir || '---'}</span>
        </div>
      </div>
    </div>
  );

  const renderError = () => (
    <div className="anythingllm-error-card">
      <h3>{t('aiWebUi.startProblem', { name: 'AnythingLLM' })}</h3>
      <p>{error}</p>
      <ul>
        <li>{t('aiWebUi.dockerHint')}</li>
        <li>{t('aiWebUi.internetHint')}</li>
        <li>{t('aiWebUi.retryHint')}</li>
      </ul>
      <Button
        label={t('aiWebUi.retry')}
        icon="pi pi-sync"
        severity="warning"
        onClick={startService}
      />
    </div>
  );

  const renderDisabled = () => (
    <div className="anythingllm-disabled-card" style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      height: '100%',
      padding: '2rem',
      textAlign: 'center'
    }}>
      <i className="pi pi-power-off" style={{ fontSize: '4rem', color: '#9E9E9E', marginBottom: '1.5rem' }} />
      <h3 style={{ marginBottom: '1rem', color: 'var(--text-color)' }}>{t('aiWebUi.disabledNamed', { name: 'AnythingLLM' })}</h3>
      <p style={{ marginBottom: '2rem', color: 'var(--text-color-secondary)', maxWidth: '500px' }}>
        {t('aiWebUi.disabledDetail')}
      </p>
      <Button
        label={t('aiWebUi.goToSettings')}
        icon="pi pi-cog"
        severity="info"
        onClick={() => {
          // Emitir evento para abrir el diálogo de configuración
          window.dispatchEvent(new CustomEvent('open-settings-dialog', { 
            detail: { tab: 'ai-clients' } 
          }));
        }}
      />
    </div>
  );

  const renderWebView = () => {
    if (!url) return null;
    
    const overlayClass = webviewState === 'ready' ? 'anythingllm-overlay fading' : 'anythingllm-overlay';
    
    return (
      <div className="anythingllm-webview-wrapper">
        {webviewState !== 'ready' && (
          <div className={overlayClass}>
            <ProgressSpinner style={{ width: '36px', height: '36px' }} />
            <p>{webviewState === 'error' ? t('aiWebUi.uiLoadError') : t('aiWebUi.loadingUi', { name: 'AnythingLLM' })}</p>
          </div>
        )}
        <webview
          key={`${url}-${reloadKey}`}
          ref={webviewRef}
          src={url}
          allowpopups="true"
          style={{ width: '100%', height: '100%', border: 'none', borderRadius: '12px', background: 'transparent' }}
          webpreferences="contextIsolation=yes, nodeIntegration=no, webSecurity=yes"
        />
      </div>
    );
  };

  return (
    <div className="anythingllm-tab">
      <Toast ref={toast} />
      
      {status.phase === 'disabled' && renderDisabled()}
      {status.phase !== 'disabled' && error && renderError()}
      {status.phase !== 'disabled' && !error && (!isReady || !url) && renderStatusCard()}
      {status.phase !== 'disabled' && !error && isReady && url && renderWebView()}
      
      <div className="anythingllm-toolbar">
        <div className="anythingllm-status-pill">
          <span className={`state ${isReady ? 'ready' : 'pending'}`}>
            {isReady ? t('aiWebUi.ready') : t('aiWebUi.preparing')}
          </span>
        </div>
        <div className="anythingllm-actions">
          <Button
            icon="pi pi-sync"
            size="small"
            className="anythingllm-action-btn"
            onClick={startService}
            tooltip={t('aiWebUi.retry')}
            tooltipOptions={{ position: 'top' }}
          />
          <Button
            icon="pi pi-refresh"
            size="small"
            className="anythingllm-action-btn"
            disabled={!isReady}
            onClick={handleReloadWebView}
            tooltip={t('aiWebUi.reloadUi')}
            tooltipOptions={{ position: 'top' }}
          />
          <Button
            icon="pi pi-cog"
            size="small"
            className="anythingllm-action-btn"
            onClick={handleOpenMCPDialog}
            tooltip={t('aiWebUi.editMcpConfig')}
            tooltipOptions={{ position: 'top' }}
          />
        </div>
      </div>

      {/* Dialogo de configuracion MCP */}
      <Dialog
        header={t('aiWebUi.anythingllm.mcpTitle')}
        visible={showMCPDialog}
        style={{ width: '85vw', maxWidth: '1000px' }}
        contentStyle={{
          height: '75vh',
          display: 'flex',
          flexDirection: 'column',
          padding: '0'
        }}
        modal
        onHide={() => setShowMCPDialog(false)}
        className="app-dialog"
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '0.5rem', padding: '0.5rem' }}>
            <div style={{ flex: 1, minWidth: '200px' }}>
              {mcpConfigError && (
                <Message severity="error" text={mcpConfigError} style={{ marginRight: '1rem' }} />
              )}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <Button
                label={t('aiWebUi.anythingllm.close')}
                icon="pi pi-times"
                onClick={() => setShowMCPDialog(false)}
                className="p-button-text"
              />
            </div>
          </div>
        }
      >
        {loadingMCP && !mcpConfig ? (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
            <ProgressSpinner />
          </div>
        ) : (
          <TabView activeIndex={activeTab} onTabChange={(e) => setActiveTab(e.index)} style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            {/* Pestaña: Servidores Populares */}
            <TabPanel header={t('aiWebUi.anythingllm.popularTab')}>
              <div style={{ padding: '1rem', height: '100%', overflow: 'auto' }}>
                <p style={{ marginBottom: '1rem', opacity: 0.8 }}>
                  {t('aiWebUi.anythingllm.popularHint')}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
                  {popularServers.map(server => {
                    const isInstalled = mcpServersList.some(s => s.name === server.id);
                    return (
                      <Card key={server.id} style={{ position: 'relative' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <i className={`pi ${server.icon}`} style={{ fontSize: '1.2rem' }}></i>
                            <h3 style={{ margin: 0, fontSize: '1rem' }}>{server.name}</h3>
                            {isInstalled && (
                              <span style={{ 
                                fontSize: '0.7rem', 
                                padding: '2px 6px', 
                                backgroundColor: 'var(--green-500)', 
                                color: 'white',
                                borderRadius: '10px',
                                marginLeft: 'auto'
                              }}>
                                {t('aiWebUi.anythingllm.installed')}
                              </span>
                            )}
                          </div>
                          <p style={{ margin: 0, fontSize: '0.85rem', opacity: 0.8 }}>
                            {t(server.descriptionKey)}
                          </p>
                          <Button
                            label={isInstalled ? t('aiWebUi.anythingllm.reinstall') : t('aiWebUi.anythingllm.add')}
                            icon={isInstalled ? "pi pi-refresh" : "pi pi-plus"}
                            size="small"
                            onClick={() => handleAddPopularServer(server)}
                            disabled={loadingMCP}
                            style={{ marginTop: '0.5rem' }}
                            className={isInstalled ? "p-button-secondary" : ""}
                          />
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </div>
            </TabPanel>

            {/* Pestaña: Añadir Personalizado */}
            <TabPanel header={t('aiWebUi.anythingllm.customTab')}>
              <div style={{ padding: '1rem', height: '100%', overflow: 'auto' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: '600px' }}>
                  <div className="p-field">
                    <label htmlFor="server-name">{t('aiWebUi.anythingllm.serverName')}</label>
                    <InputText
                      id="server-name"
                      value={customServerForm.name}
                      onChange={(e) => setCustomServerForm({ ...customServerForm, name: e.target.value })}
                      placeholder={t('aiWebUi.anythingllm.serverNamePh')}
                    />
                  </div>
                  
                  <div className="p-field">
                    <label htmlFor="server-command">{t('aiWebUi.anythingllm.command')}</label>
                    <InputText
                      id="server-command"
                      value={customServerForm.command}
                      onChange={(e) => setCustomServerForm({ ...customServerForm, command: e.target.value })}
                      placeholder={t('aiWebUi.anythingllm.commandPh')}
                    />
                  </div>
                  
                  <div className="p-field">
                    <label htmlFor="server-args">{t('aiWebUi.anythingllm.args')}</label>
                    <InputText
                      id="server-args"
                      value={customServerForm.args}
                      onChange={(e) => setCustomServerForm({ ...customServerForm, args: e.target.value })}
                      placeholder={t('aiWebUi.anythingllm.argsPh')}
                    />
                    <small style={{ opacity: 0.7 }}>{t('aiWebUi.anythingllm.argsHint')}</small>
                  </div>
                  
                  <div className="p-field">
                    <label htmlFor="server-env">{t('aiWebUi.anythingllm.env')}</label>
                    <InputText
                      id="server-env"
                      value={customServerForm.env}
                      onChange={(e) => setCustomServerForm({ ...customServerForm, env: e.target.value })}
                      placeholder={t('aiWebUi.anythingllm.envPh')}
                    />
                    <small style={{ opacity: 0.7 }}>{t('aiWebUi.anythingllm.envHint')}</small>
                  </div>
                  
                  <Button
                    label={t('aiWebUi.anythingllm.addServer')}
                    icon="pi pi-plus"
                    onClick={handleAddCustomServer}
                    disabled={loadingMCP || !customServerForm.name || !customServerForm.command}
                    loading={loadingMCP}
                  />
                </div>
              </div>
            </TabPanel>

            {/* Pestaña: Diagnóstico */}
            <TabPanel header={t('aiWebUi.anythingllm.diagTab')}>
              <div style={{ padding: '1rem', height: '100%', overflow: 'auto' }}>
                <Button
                  label={t('aiWebUi.anythingllm.runDiag')}
                  icon="pi pi-search"
                  onClick={async () => {
                    setLoadingMCP(true);
                    try {
                      const response = await window.electron.anythingLLM.diagnoseMCPConfig();
                      if (response.success) {
                        const diag = response.diagnostics;
                        const yn = (ok) => ok ? t('aiWebUi.anythingllm.diag.yes') : t('aiWebUi.anythingllm.diag.no');
                        const info = [
                          t('aiWebUi.anythingllm.diag.dataDir', { path: diag.dataDir }),
                          t('aiWebUi.anythingllm.diag.plugins', { yes: yn(diag.pluginsDirExists) }),
                          t('aiWebUi.anythingllm.diag.mcpFile', { yes: yn(diag.mcpConfigExists) }),
                          t('aiWebUi.anythingllm.diag.mcpPath', { path: diag.mcpConfigPath || 'N/A' }),
                          t('aiWebUi.anythingllm.diag.container', { yes: yn(diag.containerRunning) }),
                          '',
                          t('aiWebUi.anythingllm.diag.files'),
                          diag.files?.map(f => `  - ${f}`).join('\n') || t('aiWebUi.anythingllm.diag.none'),
                          '',
                          diag.mcpConfigContent ? t('aiWebUi.anythingllm.diag.mcpContent', { content: JSON.stringify(diag.mcpConfigContent, null, 2) }) : t('aiWebUi.anythingllm.diag.mcpEmpty'),
                          '',
                          diag.mcpJsonContent ? t('aiWebUi.anythingllm.diag.mcpJson', { content: JSON.stringify(diag.mcpJsonContent, null, 2) }) : t('aiWebUi.anythingllm.diag.mcpJsonEmpty'),
                          '',
                          diag.alternativeFiles?.length > 0 ? t('aiWebUi.anythingllm.diag.altFiles', { content: diag.alternativeFiles.map(f => `  - ${f.path}\n${t('aiWebUi.anythingllm.altContent', { content: JSON.stringify(f.content, null, 2) })}`).join('\n\n') }) : ''
                        ].join('\n').trim();
                        
                        setMcpDiagReport(info);
                        console.log('Diagnóstico MCP:', diag);
                      } else {
                        window.toast?.current?.show?.({
                          severity: 'error',
                          summary: t('aiWebUi.anythingllm.diagTitle'),
                          detail: response.error || t('aiWebUi.anythingllm.diagFailed'),
                          life: 3500
                        });
                      }
                    } catch (error) {
                      window.toast?.current?.show?.({
                        severity: 'error',
                        summary: t('aiWebUi.anythingllm.diagTitle'),
                        detail: error.message || t('aiWebUi.anythingllm.diagError'),
                        life: 3500
                      });
                    } finally {
                      setLoadingMCP(false);
                    }
                  }}
                  disabled={loadingMCP}
                  style={{ marginBottom: '1rem' }}
                />
                <p style={{ fontSize: '0.9rem', opacity: 0.8 }}>
                  {t('aiWebUi.anythingllm.diagHint')}
                </p>
              </div>
            </TabPanel>

            {/* Pestaña: Editor Avanzado */}
            <TabPanel header={t('aiWebUi.anythingllm.editorTab')}>
              <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '1rem', padding: '1rem', overflow: 'hidden' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="mcp-config" style={{ fontWeight: 'bold' }}>
                    {t('aiWebUi.anythingllm.jsonLabel')}
                  </label>
                  <Button
                    label={t('aiWebUi.anythingllm.formatJson')}
                    icon="pi pi-code"
                    size="small"
                    onClick={handleFormatJSON}
                    className="p-button-text"
                  />
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                  <InputTextarea
                    id="mcp-config"
                    value={mcpConfig}
                    onChange={(e) => {
                      setMcpConfig(e.target.value);
                      setMcpConfigError(null);
                    }}
                    style={{ 
                      fontFamily: 'monospace', 
                      fontSize: '13px',
                      width: '100%',
                      height: '100%',
                      flex: 1,
                      resize: 'none',
                      overflow: 'auto'
                    }}
                    placeholder={t('aiWebUi.anythingllm.jsonPlaceholder')}
                  />
                </div>
                
                <div style={{ 
                  padding: '1rem', 
                  backgroundColor: 'var(--surface-ground)', 
                  borderRadius: '4px',
                  fontSize: '0.9rem',
                  flexShrink: 0
                }}>
                  <strong>{t('aiWebUi.anythingllm.expectedFormat')}</strong>
                  <pre style={{ 
                    marginTop: '0.5rem', 
                    padding: '0.5rem',
                    backgroundColor: 'var(--surface-card)',
                    borderRadius: '4px',
                    overflow: 'auto',
                    fontSize: '0.85rem',
                    maxHeight: '150px'
                  }}>
{`{
  "mcpServers": {
    "nombre-servidor": {
      "command": "comando",
      "args": ["arg1", "arg2"],
      "env": {
        "VARIABLE": "valor"
      }
    }
  }
}`}
                  </pre>
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                    <Button
                      label={t('aiWebUi.anythingllm.saveChanges')}
                      icon="pi pi-check"
                      onClick={handleSaveMCPConfig}
                      loading={loadingMCP}
                      disabled={loadingMCP}
                      size="small"
                    />
                  </div>
                  <p style={{ marginTop: '0.5rem', marginBottom: 0, fontSize: '0.85rem' }}>
                    <strong>{t('aiWebUi.anythingllm.note')}</strong> {t('aiWebUi.anythingllm.saveNote')}
                  </p>
                </div>
              </div>
            </TabPanel>
          </TabView>
        )}
      </Dialog>

      <AppDialog
        headerTitle={t('aiWebUi.anythingllm.pathTitle')}
        headerIcon="pi pi-folder"
        visible={showPathDialog}
        size="lg"
        onHide={() => {
          setShowPathDialog(false);
          setPendingServer(null);
          setPathInput('');
        }}
        confirmLabel={t('aiWebUi.anythingllm.continue')}
        confirmIcon="pi pi-check"
        confirmDisabled={!pathInput.trim()}
        onConfirm={handleConfirmPath}
      >
        <div>
          <label htmlFor="path-input" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 'bold' }}>
            {pendingServer?.pathLabelKey ? t(pendingServer.pathLabelKey) : t('aiWebUi.anythingllm.enterPath')}
          </label>
          <InputText
            id="path-input"
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
            placeholder={pendingServer?.pathLabelKey ? t(pendingServer.pathLabelKey) : t('aiWebUi.anythingllm.pathPlaceholder')}
            style={{ width: '100%' }}
            onKeyPress={(e) => {
              if (e.key === 'Enter' && pathInput.trim()) {
                handleConfirmPath();
              }
            }}
            autoFocus
          />

          {dataDir && (
            <div style={{
              marginTop: '1rem',
              padding: '0.75rem',
              backgroundColor: 'var(--surface-ground)',
              borderRadius: '4px',
              fontSize: '0.85rem'
            }}>
              <strong>{t('aiWebUi.anythingllm.recommendation')}</strong>
              <p style={{ margin: '0.5rem 0', opacity: 0.9 }}>
                {t('aiWebUi.anythingllm.recBody')}
              </p>
              <code style={{
                display: 'block',
                padding: '0.5rem',
                backgroundColor: 'var(--surface-card)',
                borderRadius: '3px',
                marginTop: '0.5rem',
                wordBreak: 'break-all'
              }}>
                {dataDir}\\documents
              </code>
              <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.8rem', opacity: 0.8 }}>
                {t('aiWebUi.anythingllm.recMounted')}
              </p>
            </div>
          )}

          {pendingServer?.requiresPath && (
            <div style={{ marginTop: '1rem', fontSize: '0.85rem', opacity: 0.8 }}>
              <strong>{t('aiWebUi.anythingllm.volumeMap')}</strong>
              <p style={{ margin: '0.25rem 0' }}>
                {t('aiWebUi.anythingllm.volumeMapBody')}
              </p>
              <p style={{ margin: '0.25rem 0', fontSize: '0.85rem', opacity: 0.9 }}>
                {t('aiWebUi.anythingllm.volumeMount')}
              </p>
              <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', opacity: 0.7 }}>
                {t('aiWebUi.anythingllm.volumeRestart')}
              </p>
            </div>
          )}

          {pendingServer?.requiresEnv && (
            <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', opacity: 0.8 }}>
              {t('aiWebUi.anythingllm.afterPathEnv')}
            </p>
          )}
        </div>
      </AppDialog>

      <AppDialog
        headerTitle={t('aiWebUi.anythingllm.envTitle')}
        headerIcon="pi pi-key"
        visible={showEnvDialog}
        size="md"
        onHide={() => {
          setShowEnvDialog(false);
          setPendingServer(null);
          setEnvInput('');
        }}
        confirmLabel={t('aiWebUi.anythingllm.continue')}
        confirmIcon="pi pi-check"
        confirmDisabled={!envInput.trim()}
        onConfirm={handleConfirmEnv}
      >
        <div>
          <label htmlFor="env-input" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 'bold' }}>
            {envLabel || t('aiWebUi.anythingllm.envVar')}
          </label>
          <Password
            id="env-input"
            value={envInput}
            onChange={(e) => setEnvInput(e.target.value)}
            placeholder={t('aiWebUi.anythingllm.envValuePh', { label: envLabel })}
            style={{ width: '100%' }}
            feedback={false}
            toggleMask
            onKeyPress={(e) => {
              if (e.key === 'Enter' && envInput.trim()) {
                handleConfirmEnv();
              }
            }}
            inputStyle={{ width: '100%' }}
            autoFocus
          />
          <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', opacity: 0.8 }}>
            {t('aiWebUi.anythingllm.envStored')}
          </p>
        </div>
      </AppDialog>

      <AppDialog
        headerTitle={t('aiWebUi.anythingllm.diagTitle')}
        headerIcon="pi pi-info-circle"
        visible={Boolean(mcpDiagReport)}
        size="lg"
        onHide={() => setMcpDiagReport(null)}
        cancelLabel={t('aiWebUi.anythingllm.close')}
        confirmLabel={t('aiWebUi.anythingllm.copyReport')}
        confirmIcon="pi pi-copy"
        onConfirm={() => {
          if (mcpDiagReport && navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(mcpDiagReport);
            window.toast?.current?.show?.({
              severity: 'success',
              summary: t('aiWebUi.anythingllm.copied'),
              detail: t('aiWebUi.anythingllm.reportCopied'),
              life: 2200
            });
          }
        }}
      >
        <pre
          style={{
            margin: 0,
            padding: '12px',
            maxHeight: '55vh',
            overflow: 'auto',
            borderRadius: '8px',
            background: 'color-mix(in srgb, var(--ui-dialog-text) 6%, transparent)',
            border: '1px solid var(--ui-dialog-border)',
            fontFamily: 'var(--nt-font-mono, monospace)',
            fontSize: '12px',
            lineHeight: 1.5,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word'
          }}
        >
          {mcpDiagReport}
        </pre>
      </AppDialog>
    </div>
  );
};

export default AnythingLLMTab;

