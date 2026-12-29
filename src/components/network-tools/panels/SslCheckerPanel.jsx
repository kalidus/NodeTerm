/**
 * SslCheckerPanel.jsx — Auditoría de certificados SSL/TLS (orquestador).
 * La vista de resultado vive en panels/ssl/ (SslResultCard, SslChainView, SslBatchTable…).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Button from '../../ui/Button';
import { findToolMetadata } from '../toolRegistry';
import { sslReportService } from '../../../services/reports/SslReportService';
import { useNetworkToolHistory } from '../../../hooks/useNetworkToolHistory';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolInput,
  ToolNumber,
  ToolTextarea,
  ToolSelect,
  ToolSwitch,
  ToolSegmented,
  ToolAlert,
  ToolEmpty,
  CopyButton,
  copyText,
  useToolRun,
  useToolOptions
} from '../kit';
import SslResultCard from './ssl/SslResultCard';
import SslBatchTable from './ssl/SslBatchTable';
import {
  KNOWN_PLAIN_PORTS,
  MAX_BATCH_HOSTS,
  parseBatchHosts,
  rowFromResponse,
  splitHostPort,
  getStarttlsHint,
  STARTTLS_PORTS
} from './ssl/sslMeta';
import { exportPdfReport, safeName, todayStamp, useNotice } from './web/webUtils';
import '../../../styles/components/network-tools-web.css';

const DEFAULTS = {
  servername: '',
  timeout: null,
  verify: false,
  warnDays: 90,
  critDays: 30,
  starttls: 'none'
};

const isSslError = (r) => !r || (r.success === false && !r.certificate);

/** Construye el payload; solo incluye las opciones que difieren del comportamiento actual. */
const buildPayload = (host, port, o) => {
  const payload = { host, port };
  const sni = String(o.servername || '').trim();
  if (sni) payload.servername = sni;
  if (o.timeout) payload.timeout = Math.round(o.timeout * 1000);
  if (o.verify) payload.verify = true;
  if (o.starttls && o.starttls !== 'none') payload.starttls = o.starttls;
  return payload;
};

/** Opciones no-por-defecto relevantes para repetir una consulta desde el historial. */
const historyOptions = (o) => {
  const out = {};
  if (String(o.servername || '').trim()) out.servername = String(o.servername).trim();
  if (o.timeout) out.timeout = o.timeout;
  if (o.verify) out.verify = true;
  if (o.starttls && o.starttls !== 'none') out.starttls = o.starttls;
  return out;
};

const SslCheckerPanel = ({ isMobile = false }) => {
  const { t, locale } = useTranslation('tools');
  const tool = findToolMetadata('ssl-check');
  const history = useNetworkToolHistory('ssl-check');
  const run = useToolRun({ tool: 'ssl-check', channel: 'network-tools:ssl-check', history });
  const { options, set, reset, changed } = useToolOptions('ssl-check', DEFAULTS);
  const { notice, notify, clear: clearNotice } = useNotice();

  const [mode, setMode] = useState('single');
  const [host, setHost] = useState('');
  const [port, setPort] = useState(443);
  const [hostError, setHostError] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [batchRows, setBatchRows] = useState(null);
  const [batchState, setBatchState] = useState(null); // { done, total, current, cancelling }
  const [localError, setLocalError] = useState(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  const mountedRef = useRef(true);
  const cancelRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; cancelRef.current = true; };
  }, []);

  const MODES = useMemo(() => [
    { id: 'single', label: t('ssl.single') },
    { id: 'batch', label: t('ssl.batch') }
  ], [t, locale]);

  const result = run.result;
  const batching = !!batchState;

  // --- Un host --------------------------------------------------------------
  const executeSingle = async (overrides) => {
    const target = String(overrides?.host ?? host).trim();
    const effPort = overrides?.port ?? port ?? 443;
    if (overrides?.host != null) setHost(target);
    if (overrides?.port != null) setPort(effPort);
    if (!target) {
      setHostError(true);
      return;
    }
    setHostError(false);
    setLocalError(null);
    clearNotice();
    setBatchRows(null);
    const eff = overrides ? { ...options, ...overrides } : options;

    const response = await run.execute(buildPayload(target, effPort, eff), {
      target: `${target}:${effPort}`,
      historyParams: { host: target, port: effPort, ...historyOptions(eff) },
      summary: (r) => {
        const grade = r.security?.grade;
        const score = r.security?.score;
        return [grade, typeof score === 'number' ? `${score}/100` : null].filter(Boolean).join(' · ') || 'SSL';
      },
      isError: isSslError
    });
    if (response?.port && response.port !== effPort && mountedRef.current) setPort(response.port);
  };

  // --- Varios hosts (en serie, con progreso X/N) ---------------------------------
  const executeBatch = async (overrides) => {
    const source = overrides?.hosts != null ? overrides.hosts : batchText;
    const fallbackPort = overrides?.port ?? port ?? 443;
    if (overrides?.hosts != null) setBatchText(String(overrides.hosts));
    if (overrides?.port != null) setPort(fallbackPort);
    const unique = parseBatchHosts(source);
    if (!unique.length) {
      setLocalError(t('ssl.needHost'));
      return;
    }
    if (unique.length > MAX_BATCH_HOSTS) {
      setLocalError(t('ssl.maxHosts', { max: MAX_BATCH_HOSTS }));
      return;
    }

    const eff = overrides ? { ...options, ...overrides } : options;
    setLocalError(null);
    clearNotice();
    run.reset();
    cancelRef.current = false;
    setBatchRows([]);
    setBatchState({ done: 0, total: unique.length, current: '', cancelling: false });

    const rows = [];
    for (let i = 0; i < unique.length; i += 1) {
      if (cancelRef.current || !mountedRef.current) break;
      const target = splitHostPort(unique[i], fallbackPort);
      setBatchState((prev) => prev && ({ ...prev, current: `${target.host}:${target.port}` }));
      let failure = null;
      // eslint-disable-next-line no-await-in-loop
      const response = await run.execute(buildPayload(target.host, target.port, eff), {
        keepResult: true,
        skipHistory: true,
        isError: (r) => {
          const bad = isSslError(r);
          if (bad) failure = r?.error || t('common.noResponse');
          return bad;
        }
      });
      if (cancelRef.current || !mountedRef.current) break;
      rows.push(response
        ? rowFromResponse(target, response)
        : { host: target.host, port: target.port, subject: '', issuer: '', days: null, grade: null, trust: null, error: failure || t('ssl.verifyError') });
      setBatchRows([...rows]);
      setBatchState((prev) => prev && ({ ...prev, done: i + 1 }));
    }

    if (!mountedRef.current) return;
    const wasCancelled = cancelRef.current;
    run.reset();
    setBatchState(null);
    if (rows.length > 0) {
      history.record({
        target: t('ssl.hostCount', { count: unique.length }),
        params: { mode: 'batch', hosts: unique.join('\n'), port: fallbackPort, ...historyOptions(eff) },
        result: { rows },
        summary: `${t('ssl.batchOk', { ok: rows.filter((r) => !r.error).length, total: rows.length })}${wasCancelled ? t('ssl.cancelled') : ''}`
      });
    }
    if (wasCancelled) notify(true, t('ssl.batchCancelled', { done: rows.length, total: unique.length }));
  };

  const cancelBatch = () => {
    cancelRef.current = true;
    setBatchState((prev) => prev && ({ ...prev, cancelling: true }));
    run.cancel();
  };

  const clearResults = () => {
    run.reset();
    setBatchRows(null);
    setLocalError(null);
    clearNotice();
  };

  const changeMode = (next) => {
    if (batching) return;
    setMode(next);
    run.reset();
    setBatchRows(null);
    setLocalError(null);
    setHostError(false);
    clearNotice();
  };

  // --- Acciones de resultado ------------------------------------------------------
  const handleCopyPem = async () => {
    const ok = await copyText(result?.certificate?.pem);
    notify(ok, t('ssl.pemCopied'), t('ssl.pemMissing'));
  };

  const handleExportPdf = async () => {
    if (!result) return;
    setExportingPdf(true);
    const html = sslReportService.createHtml({ ...result, generatedAt: new Date().toISOString() });
    const res = await exportPdfReport({
      html,
      suggestedName: `ssl-check-${safeName(result.host)}-${todayStamp()}.pdf`,
      title: t('ssl.savePdf')
    });
    if (mountedRef.current) {
      setExportingPdf(false);
      if (res.ok) notify(true, t('common.pdfExported'));
      else if (!res.cancelled) notify(false, null, res.error);
    }
  };

  // --- Cambio de STARTTLS: el puerto sugerido cambia -------------------------------
  const changeStarttls = (value) => {
    set('starttls', value);
    if (value !== 'none') setPort(STARTTLS_PORTS[value]);
    else if (KNOWN_PLAIN_PORTS.includes(port)) setPort(443);
  };

  // --- Interfaz -----------------------------------------------------------------------
  const batchRun = batching ? {
    status: batchState.cancelling ? 'cancelling' : 'running',
    running: true,
    logs: [],
    percent: batchState.total ? (batchState.done / batchState.total) * 100 : 0,
    stage: t('ssl.verifying', { current: Math.min(batchState.done + 1, batchState.total), total: batchState.total, host: batchState.current }),
    elapsed: null,
    duration: null,
    cancel: cancelBatch
  } : null;

  const onRun = mode === 'batch' ? () => executeBatch() : () => executeSingle();
  const running = batching || run.running;
  const starttlsActive = options.starttls && options.starttls !== 'none';

  const query = (
    <ToolQueryBar
      onRun={onRun}
      running={running}
      runLabel={t('ssl.verify')}
      runningLabel={t('ssl.verifying')}
      runIcon="ShieldCheck"
    >
      <div className="nt-field">
        <span className="nt-field__label">{t('common.mode')}</span>
        <ToolSegmented items={MODES} value={mode} onChange={changeMode} />
      </div>
      {mode === 'batch' ? (
        <ToolField label={t('ssl.hosts')} hint={t('ssl.batchHint', { max: MAX_BATCH_HOSTS })} grow>
          <ToolTextarea
            mono
            rows={3}
            value={batchText}
            onChange={setBatchText}
            placeholder={t('ssl.batchPh')}
          />
        </ToolField>
      ) : (
        <ToolField label={t('common.hostOrIp')} grow>
          <ToolInput
            value={host}
            onChange={(v) => { setHost(v); setHostError(false); }}
            placeholder={t('common.exampleHostOrIp10')}
            error={hostError}
            autoFocus
          />
        </ToolField>
      )}
      <ToolField label={mode === 'batch' ? t('common.defaultPort') : t('common.port')} width="120px" hint={starttlsActive ? getStarttlsHint(options.starttls) : undefined}>
        <ToolNumber value={port} onChange={(v) => setPort(v)} min={1} max={65535} />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="ssl-check" changed={changed} onReset={reset}>
      <ToolField label={t('ssl.sni')} hint={t('ssl.sniHint')}>
        <ToolInput mono value={options.servername} onChange={(v) => set('servername', v)} placeholder={t('ssl.sniPh')} />
      </ToolField>
      <ToolField label={t('common.timeoutS')} hint={t('common.emptyDefault')}>
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v)} min={1} max={120} placeholder="auto" />
      </ToolField>
      <ToolField label={t('ssl.starttlsLabel')} hint={t('ssl.starttlsHint')}>
        <ToolSelect
          value={options.starttls}
          onChange={changeStarttls}
          options={[
            { label: t('ssl.starttlsNone'), value: 'none' },
            { label: 'SMTP', value: 'smtp' },
            { label: 'IMAP', value: 'imap' },
            { label: 'FTP', value: 'ftp' },
            { label: 'POP3', value: 'pop3' }
          ]}
        />
      </ToolField>
      <ToolField label={t('ssl.warnDays')} hint={t('ssl.warnDaysHint')}>
        <ToolNumber value={options.warnDays} onChange={(v) => set('warnDays', v ?? DEFAULTS.warnDays)} min={1} max={3650} />
      </ToolField>
      <ToolField label={t('ssl.critDays')} hint={t('ssl.critDaysHint')}>
        <ToolNumber value={options.critDays} onChange={(v) => set('critDays', v ?? DEFAULTS.critDays)} min={0} max={3650} />
      </ToolField>
      <ToolSwitch
        checked={options.verify}
        onChange={(v) => set('verify', v)}
        label={t('ssl.verifyCert')}
        hint={t('ssl.verifyCertHint')}
      />
    </ToolAdvanced>
  );

  const hasOutput = !!result || !!batchRows;
  const actions = hasOutput ? (
    <>
      {result && mode === 'single' ? (
        <>
          <CopyButton text={() => JSON.stringify(result, null, 2)} title={t('common.copyJsonReport')} />
          <Button variant="ghost" size="sm" iconOnly icon="KeyRound" title={t('ssl.copyPem')} onClick={handleCopyPem} disabled={!result?.certificate?.pem} />
          <Button variant="ghost" size="sm" iconOnly icon="FileDown" title={t('common.exportPdf')} onClick={handleExportPdf} loading={exportingPdf} />
        </>
      ) : null}
      <Button variant="ghost" size="sm" iconOnly icon="Trash2" title={t('kit.clearResults')} onClick={clearResults} disabled={batching} />
    </>
  ) : null;

  const showEmpty = !hasOutput && !running && run.status !== 'error' && !localError;

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setLocalError(null);
        clearNotice();
        run.reset();
        if (entry.params?.mode === 'batch') {
          setMode('batch');
          setBatchText(entry.params.hosts || '');
          if (entry.params.port) setPort(entry.params.port);
          setBatchRows(entry.result?.rows || null);
          return;
        }
        setMode('single');
        setBatchRows(null);
        setHost(entry.params?.host || entry.target);
        if (entry.params?.port) setPort(entry.params.port);
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => {
        if (entry.params?.mode === 'batch') {
          setMode('batch');
          executeBatch(entry.params);
        } else {
          setMode('single');
          executeSingle(entry.params);
        }
      }}
      actions={actions}
      query={query}
      advanced={advanced}
      run={batchRun || run}
      runLabel={mode === 'single' && host.trim() ? `${host.trim()}:${port ?? 443}` : undefined}
      error={localError}
    >
      {notice ? <ToolAlert tone={notice.tone} onClose={clearNotice}>{notice.text}</ToolAlert> : null}

      {showEmpty ? (
        <ToolEmpty
          icon="Lock"
          title={t('ssl.emptyTitle')}
          description={mode === 'batch' ? t('ssl.emptyBatch', { max: MAX_BATCH_HOSTS }) : t('ssl.emptySingle')}
        />
      ) : null}

      {mode === 'batch' && batchRows ? (
        <SslBatchTable rows={batchRows} warnDays={options.warnDays} critDays={options.critDays} />
      ) : null}

      {mode === 'single' && result ? (
        <SslResultCard result={result} warnDays={options.warnDays} critDays={options.critDays} />
      ) : null}
    </ToolPage>
  );
};

export default SslCheckerPanel;
