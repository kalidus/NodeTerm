import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Toast } from 'primereact/toast';
import { useTranslation } from '../i18n/hooks/useTranslation';
import '../styles/components/ai-webview-tabs.css';

const INITIAL_STATUS = {
  phase: 'init',
  message: '',
  isRunning: false
};

const TOKEN_FETCH_MS = 12_000;

const OpenClawTab = () => {
  const { t } = useTranslation('settings');

  const [status, setStatus] = useState(INITIAL_STATUS);
  const [error, setError] = useState(null);
  const [url, setUrl] = useState(null);
  const [isReady, setIsReady] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [webviewState, setWebviewState] = useState('idle');
  const [webviewError, setWebviewError] = useState(null);
  /** OpenClaw Control UI lee #token= del fragmento y lo guarda en sessionStorage (persist:openclaw). */
  const [tokenBootstrap, setTokenBootstrap] = useState({
    loading: false,
    token: '',
    error: null,
    timedOut: false
  });
  const webviewRef = useRef(null);
  const mountedRef = useRef(true);
  const toast = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const invokeOpenClaw = useCallback(async (method) => {
    if (!window.electron?.ipcRenderer) {
      throw new Error(t('aiWebUi.ipcUnavailable'));
    }
    const response = await window.electron.ipcRenderer.invoke(`openclaw:${method}`);
    if (!response || response.success === false) {
      throw new Error(response?.error || t('aiWebUi.communicateFailed', { name: 'OpenClaw' }));
    }
    return response;
  }, []);

  const startService = useCallback(async () => {
    setError(null);
    setIsReady(false);
    setWebviewState('idle');
    setTokenBootstrap({ loading: true, token: '', error: null, timedOut: false });
    setStatus((prev) => ({
      ...prev,
      phase: 'starting',
      message: t('aiWebUi.startingContainer', { name: 'OpenClaw' })
    }));
    try {
      const response = await invokeOpenClaw('start');
      if (!mountedRef.current) return;
      const nextStatus = response.status || INITIAL_STATUS;
      setStatus(nextStatus);
      setIsReady(Boolean(nextStatus.isRunning));

      if (nextStatus.url) {
        setUrl(nextStatus.url);
      } else {
        const urlResponse = await invokeOpenClaw('get-url');
        if (!mountedRef.current) return;
        setUrl(urlResponse.url);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setTokenBootstrap({ loading: false, token: '', error: null, timedOut: false });
      setError(err.message || t('aiWebUi.startFailed', { name: 'OpenClaw' }));
    }
  }, [invokeOpenClaw]);

  useEffect(() => {
    const checkAndStartIfEnabled = () => {
      try {
        const aiClientsConfig = localStorage.getItem('ai_clients_enabled');
        if (aiClientsConfig) {
          const config = JSON.parse(aiClientsConfig);
          if (config.openclaw === true) {
            console.log('[OpenClaw] Servicio activado en configuración, iniciando...');
            startService();
          } else {
            console.log('[OpenClaw] Servicio desactivado en configuración');
            setStatus({
              phase: 'disabled',
              message: t('aiWebUi.disabledMessage', { name: 'OpenClaw' }),
              isRunning: false
            });
          }
        } else {
          setStatus({
            phase: 'disabled',
            message: t('aiWebUi.disabledMessage', { name: 'OpenClaw' }),
            isRunning: false
          });
        }
      } catch (e) {
        console.error('[OpenClaw] Error:', e);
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
    if (!isReady || !url || !window.electron?.ipcRenderer) return undefined;

    setTokenBootstrap((prev) => ({ ...prev, loading: true, error: null, timedOut: false }));
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      setTokenBootstrap((prev) => {
        if (!prev.loading || prev.token) return prev;
        return { loading: false, token: '', error: t('aiWebUi.openclaw.tokenTimeout'), timedOut: true };
      });
    }, TOKEN_FETCH_MS);

    (async () => {
      try {
        const res = await window.electron.ipcRenderer.invoke('openclaw:get-gateway-token');
        if (cancelled) return;
        clearTimeout(timer);
        if (res?.success && res.token) {
          setTokenBootstrap({ loading: false, token: res.token, error: null, timedOut: false });
        } else {
          setTokenBootstrap({
            loading: false,
            token: '',
            error: res?.error || t('aiWebUi.openclaw.tokenMissing'),
            timedOut: false
          });
        }
      } catch (e) {
        if (cancelled) return;
        clearTimeout(timer);
        setTokenBootstrap({
          loading: false,
          token: '',
          error: e.message || t('aiWebUi.openclaw.tokenError'),
          timedOut: false
        });
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isReady, url]);

  const webviewSrc = useMemo(() => {
    if (!url) return null;
    const base = url.replace(/#.*$/, '');
    if (tokenBootstrap.token) {
      return `${base}#token=${encodeURIComponent(tokenBootstrap.token)}`;
    }
    return base;
  }, [url, tokenBootstrap.token]);

  const copyGatewayToken = useCallback(async () => {
    if (!tokenBootstrap.token) return;
    try {
      await navigator.clipboard.writeText(tokenBootstrap.token);
      toast.current?.show({
        severity: 'success',
        summary: t('aiWebUi.openclaw.copied'),
        detail: t('aiWebUi.openclaw.copiedDetail'),
        life: 2500
      });
    } catch {
      toast.current?.show({
        severity: 'warn',
        summary: t('aiWebUi.openclaw.clipboard'),
        detail: t('aiWebUi.openclaw.clipboardDetail'),
        life: 3500
      });
    }
  }, [tokenBootstrap.token]);

  useEffect(() => {
    const view = webviewRef.current;
    if (!view || !webviewSrc) return undefined;

    const handleLoadStart = () => {
      setWebviewState(prev => prev === 'ready' ? 'ready' : 'loading');
    };
    const handleFinishLoad = () => {
      setWebviewState('ready');
      setWebviewError(null);
    };
    const handleDomReady = () => {
      setWebviewState('ready');
      setWebviewError(null);
    };
    const handleFail = (e) => {
      if (e.errorCode === -3) return;
      console.error('[OpenClaw:WebView] Fail load:', e);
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
  }, [webviewSrc, reloadKey]);

  const handleReloadWebView = () => {
    setWebviewState('loading');
    setReloadKey((prev) => prev + 1);
  };

  const renderStatusCard = () => (
    <div className="agentzero-status-card">
      <ProgressSpinner style={{ width: '40px', height: '40px' }} />
      <h3>{t('aiWebUi.preparingNamed', { name: 'OpenClaw' })}</h3>
      <p>{status.message || t('aiWebUi.initializingDocker')}</p>
      <div className="agentzero-meta">
        <div>
          <span>{t('aiWebUi.image')}</span>
          <span>{status.imageName || 'ghcr.io/openclaw/openclaw:latest'}</span>
        </div>
      </div>
    </div>
  );

  const renderTokenBootstrapCard = () => (
    <div className="agentzero-status-card">
      <ProgressSpinner style={{ width: '40px', height: '40px' }} />
      <h3>{t('aiWebUi.openclaw.connecting')}</h3>
      <p>{t('aiWebUi.openclaw.connectingDetail')}</p>
    </div>
  );

  const renderError = () => (
    <div className="agentzero-error-card">
      <h3>{t('aiWebUi.startProblem', { name: 'OpenClaw' })}</h3>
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
      <h3>{t('aiWebUi.disabledNamed', { name: 'OpenClaw' })}</h3>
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
    if (!webviewSrc) return null;
    const overlayClass = webviewState === 'ready' ? 'agentzero-overlay fading' : 'agentzero-overlay';
    return (
      <div className="agentzero-webview-wrapper">
        {tokenBootstrap.error && !tokenBootstrap.token && (
          <div
            style={{
              flexShrink: 0,
              padding: '0.5rem 0.75rem',
              fontSize: '0.85rem',
              color: 'var(--orange-400, #ffb74d)',
              borderBottom: '1px solid var(--surface-border, rgba(255,255,255,0.12))'
            }}
          >
            {t('aiWebUi.openclaw.tokenInjectFailed', { error: tokenBootstrap.error })}
          </div>
        )}
        {webviewState !== 'ready' && (
          <div className={overlayClass}>
            <ProgressSpinner style={{ width: '36px', height: '36px' }} />
            <p>{webviewState === 'error' ? `Error: ${webviewError || t('aiWebUi.uiLoadError')}` : t('aiWebUi.loadingUi', { name: 'OpenClaw' })}</p>
          </div>
        )}
        <webview
          key={`${webviewSrc}-${reloadKey}`}
          ref={webviewRef}
          src={webviewSrc}
          partition="persist:openclaw"
          allowpopups="true"
          style={{ width: '100%', height: '100%', border: 'none', borderRadius: '12px', background: 'transparent' }}
          webpreferences="contextIsolation=yes, nodeIntegration=no, webSecurity=yes"
        />
      </div>
    );
  };

  const renderToolbar = () => (
    <div className="agentzero-toolbar agentzero-toolbar--floating" role="toolbar" aria-label="OpenClaw">
      <div className="agentzero-status-pill">
        <span className={`state ${isReady ? 'ready' : 'pending'}`}>
          {isReady ? t('aiWebUi.ready') : '…'}
        </span>
      </div>
      <div className="agentzero-actions">
        {tokenBootstrap.token ? (
          <Button
            icon="pi pi-copy"
            size="small"
            className="agentzero-action-btn"
            onClick={copyGatewayToken}
            tooltip={t('aiWebUi.openclaw.copyToken')}
            tooltipOptions={{ position: 'left' }}
          />
        ) : null}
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
          disabled={!isReady || !webviewSrc}
          onClick={handleReloadWebView}
          tooltip={t('aiWebUi.reloadUi')}
          tooltipOptions={{ position: 'left' }}
        />
      </div>
    </div>
  );

  const showWebview =
    status.phase !== 'disabled' &&
    !error &&
    isReady &&
    url &&
    webviewSrc &&
    !tokenBootstrap.loading;

  const showTokenWait =
    status.phase !== 'disabled' &&
    !error &&
    isReady &&
    url &&
    tokenBootstrap.loading;

  return (
    <div className="agentzero-tab">
      <Toast ref={toast} />

      <div className="agentzero-body">
        {status.phase === 'disabled' && renderDisabled()}
        {status.phase !== 'disabled' && error && renderError()}
        {status.phase !== 'disabled' && !error && (!isReady || !url) && renderStatusCard()}
        {showTokenWait && renderTokenBootstrapCard()}
        {showWebview && renderWebView()}
      </div>

      {status.phase !== 'disabled' && !error && renderToolbar()}
    </div>
  );
};

export default OpenClawTab;
