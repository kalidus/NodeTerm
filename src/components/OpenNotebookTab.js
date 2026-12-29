import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import { useTranslation } from '../i18n/hooks/useTranslation';
import '../styles/components/ai-webview-tabs.css';

const INITIAL_STATUS = {
  phase: 'init',
  message: '',
  isRunning: false
};

const OpenNotebookTab = () => {
  const { t } = useTranslation('settings');

  const [status, setStatus] = useState(INITIAL_STATUS);
  const [error, setError] = useState(null);
  const [url, setUrl] = useState(null);
  const [isReady, setIsReady] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [webviewState, setWebviewState] = useState('idle');
  const [webviewError, setWebviewError] = useState(null);
  const webviewRef = useRef(null);
  const mountedRef = useRef(true);
  const retryCountRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const invokeOpenNotebook = useCallback(async (method) => {
    if (!window.electron?.ipcRenderer) {
      throw new Error(t('aiWebUi.ipcUnavailable'));
    }
    const response = await window.electron.ipcRenderer.invoke(`opennotebook:${method}`);
    if (!response || response.success === false) {
      throw new Error(response?.error || t('aiWebUi.communicateFailed', { name: 'Open Notebook' }));
    }
    return response;
  }, []);

  const startService = useCallback(async () => {
    setError(null);
    setIsReady(false);
    setWebviewState('idle');
    setStatus((prev) => ({
      ...prev,
      phase: 'starting',
      message: t('aiWebUi.startingContainer', { name: 'Open Notebook' })
    }));
    try {
      const response = await invokeOpenNotebook('start');
      if (!mountedRef.current) return;
      retryCountRef.current = 0;
      const nextStatus = response.status || INITIAL_STATUS;
      setStatus(nextStatus);
      setIsReady(Boolean(nextStatus.isRunning));

      if (nextStatus.url) {
        setUrl(nextStatus.url);
      } else {
        const urlResponse = await invokeOpenNotebook('get-url');
        if (!mountedRef.current) return;
        setUrl(urlResponse.url);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err.message || t('aiWebUi.startFailed', { name: 'Open Notebook' }));
    }
  }, [invokeOpenNotebook]);

  useEffect(() => {
    const checkAndStartIfEnabled = () => {
      try {
        const aiClientsConfig = localStorage.getItem('ai_clients_enabled');
        if (aiClientsConfig) {
          const config = JSON.parse(aiClientsConfig);
          if (config.opennotebook === true) {
            console.log('[OpenNotebook] Servicio activado en configuración, iniciando...');
            startService();
          } else {
            console.log('[OpenNotebook] Servicio desactivado en configuración');
            setStatus({
              phase: 'disabled',
              message: t('aiWebUi.disabledMessage', { name: 'Open Notebook' }),
              isRunning: false
            });
          }
        } else {
          setStatus({
            phase: 'disabled',
            message: t('aiWebUi.disabledMessage', { name: 'Open Notebook' }),
            isRunning: false
          });
        }
      } catch (e) {
        console.error('[OpenNotebook] Error:', e);
        setStatus({
          phase: 'error',
          message: t('aiWebUi.configCheckErrorShort'),
          isRunning: false
        });
      }
    };

    checkAndStartIfEnabled();
  }, [startService]);

  useEffect(() => {
    const view = webviewRef.current;
    if (!view || !url || !isReady) return undefined;

    const handleLoadStart = () => {
      setWebviewState(prev => prev === 'ready' ? 'ready' : 'loading');
    };
    const handleFinishLoad = () => {
      retryCountRef.current = 0;
      setWebviewState('ready');
      setWebviewError(null);
    };
    const handleDomReady = () => {
      retryCountRef.current = 0;
      setWebviewState('ready');
      setWebviewError(null);
    };
    const handleFail = (e) => {
      if (e.errorCode === -3) return;
      const transient = e.errorCode === -324 || e.errorCode === -102 || e.errorCode === -101 || e.errorCode === -118;
      if (transient && retryCountRef.current < 8) {
        retryCountRef.current += 1;
        console.warn(`[OpenNotebook:WebView] Reintento ${retryCountRef.current}/8: ${e.errorDescription || e.errorCode}`);
        setWebviewState('loading');
        setTimeout(() => {
          if (mountedRef.current) {
            setReloadKey((prev) => prev + 1);
          }
        }, 2000);
        return;
      }
      console.error('[OpenNotebook:WebView] Fail load:', e);
      setWebviewState('error');
      setWebviewError(`${e.errorDescription || t('aiWebUi.unknownError')} (${e.errorCode})`);
    };

    const safetyTimeout = setTimeout(() => {
      setWebviewState(prev => prev === 'loading' ? 'ready' : prev);
    }, 15000);

    view.addEventListener('did-start-loading', handleLoadStart);
    view.addEventListener('did-finish-load', handleFinishLoad);
    view.addEventListener('dom-ready', handleDomReady);
    view.addEventListener('did-fail-load', handleFail);

    return () => {
      clearTimeout(safetyTimeout);
      view.removeEventListener('did-start-loading', handleLoadStart);
      view.removeEventListener('did-finish-load', handleFinishLoad);
      view.removeEventListener('dom-ready', handleDomReady);
      view.removeEventListener('did-fail-load', handleFail);
    };
  }, [url, isReady, reloadKey]);

  const handleReloadWebView = () => {
    setWebviewState('loading');
    setReloadKey((prev) => prev + 1);
  };

  const renderStatusCard = () => (
    <div className="agentzero-status-card">
      <ProgressSpinner style={{ width: '40px', height: '40px' }} />
      <h3>{t('aiWebUi.preparingNamed', { name: 'Open Notebook' })}</h3>
      <p>{status.message || t('aiWebUi.initializingDocker')}</p>
      <div className="agentzero-meta">
        <div>
          <span>{t('aiWebUi.image')}</span>
          <span>{status.imageName || 'lfnovo/open_notebook:v1-latest-single'}</span>
        </div>
      </div>
    </div>
  );

  const renderError = () => (
    <div className="agentzero-error-card">
      <h3>{t('aiWebUi.startProblem', { name: 'Open Notebook' })}</h3>
      <p>{error}</p>
      <Button
        label={t('aiWebUi.retry')}
        icon="pi pi-sync"
        severity="warning"
        onClick={startService}
      />
    </div>
  );

  const renderDisabled = () => (
    <div className="agentzero-disabled-card">
      <i className="pi pi-power-off" style={{ fontSize: '4rem', color: '#9E9E9E', marginBottom: '1.5rem' }} />
      <h3>{t('aiWebUi.disabledNamed', { name: 'Open Notebook' })}</h3>
      <p>{t('aiWebUi.disabledShort')}</p>
      <Button
        label={t('aiWebUi.goToSettings')}
        icon="pi pi-cog"
        severity="info"
        onClick={() => {
          window.dispatchEvent(new CustomEvent('open-settings-dialog', {
            detail: { tab: 'ai-clients' }
          }));
        }}
      />
    </div>
  );

  const renderWebView = () => {
    if (!url) return null;
    const overlayClass = webviewState === 'ready' ? 'agentzero-overlay fading' : 'agentzero-overlay';
    return (
      <div className="agentzero-webview-wrapper">
        {webviewState !== 'ready' && (
          <div className={overlayClass}>
            <ProgressSpinner style={{ width: '36px', height: '36px' }} />
            <p>{webviewState === 'error' ? `Error: ${webviewError || t('aiWebUi.uiLoadError')}` : t('aiWebUi.loadingUi', { name: 'Open Notebook' })}</p>
          </div>
        )}
        <webview
          key={`${url}-${reloadKey}`}
          ref={webviewRef}
          src={url}
          partition="persist:opennotebook"
          allowpopups="true"
          style={{ width: '100%', height: '100%', border: 'none', borderRadius: '12px', background: 'transparent' }}
          webpreferences="contextIsolation=yes, nodeIntegration=no, webSecurity=yes"
        />
      </div>
    );
  };

  const renderToolbar = () => (
    <div className="agentzero-toolbar agentzero-toolbar--floating" role="toolbar" aria-label="Open Notebook">
      <div className="agentzero-status-pill">
        <span className={`state ${isReady ? 'ready' : 'pending'}`}>
          {isReady ? t('aiWebUi.ready') : '…'}
        </span>
      </div>
      <div className="agentzero-actions">
        <Button
          icon="pi pi-sync"
          size="small"
          className="agentzero-action-btn"
          onClick={startService}
          tooltip={t('aiWebUi.retry')}
          tooltipOptions={{ position: 'left' }}
        />
        <Button
          icon="pi pi-refresh"
          size="small"
          className="agentzero-action-btn"
          disabled={!isReady || !url}
          onClick={handleReloadWebView}
          tooltip={t('aiWebUi.reloadUi')}
          tooltipOptions={{ position: 'left' }}
        />
      </div>
    </div>
  );

  const showWebview = status.phase !== 'disabled' && !error && isReady && url;

  return (
    <div className="agentzero-tab">
      <div className="agentzero-body">
        {status.phase === 'disabled' && renderDisabled()}
        {status.phase !== 'disabled' && error && renderError()}
        {status.phase !== 'disabled' && !error && (!isReady || !url) && renderStatusCard()}
        {showWebview && renderWebView()}
      </div>

      {status.phase !== 'disabled' && !error && renderToolbar()}
    </div>
  );
};

export default OpenNotebookTab;
