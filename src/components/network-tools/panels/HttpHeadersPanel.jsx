import React, { useEffect, useMemo, useRef, useState } from 'react';
import Button from '../../ui/Button';
import Badge from '../../ui/Badge';
import { findToolMetadata } from '../toolRegistry';
import { httpHeadersReportService } from '../../../services/reports/HttpHeadersReportService';
import { useNetworkToolHistory } from '../../../hooks/useNetworkToolHistory';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolInput,
  ToolNumber,
  ToolSelect,
  ToolSwitch,
  ToolResultHead,
  ToolSection,
  ToolKeyValue,
  ToolTable,
  ToolAlert,
  ToolEmpty,
  CopyButton,
  useToolRun,
  useToolOptions
} from '../kit';
import UserAgentField, { resolveUserAgent } from './web/UserAgentField';
import HeadersEditor, { hasHeaders, headersToObject } from './web/HeadersEditor';
import {
  badgeVariant,
  exportPdfReport,
  hostFromUrl,
  normalizeUrl,
  ratioTone,
  safeName,
  statusTone,
  todayStamp,
  useNotice
} from './web/webUtils';
import '../../../styles/components/network-tools-web.css';

const DEFAULTS = {
  method: 'HEAD',
  followRedirects: true,
  maxRedirects: 6,
  timeout: 10,
  verifyTls: false,
  uaPreset: 'nodeterm',
  uaCustom: '',
  headers: []
};

/** Solo se envían las opciones que difieren del comportamiento actual. */
const buildPayload = (url, o) => {
  const payload = { url };
  if (o.method && o.method !== DEFAULTS.method) payload.method = o.method;
  if (o.followRedirects === false) payload.followRedirects = false;
  if (o.followRedirects !== false && o.maxRedirects != null && o.maxRedirects !== DEFAULTS.maxRedirects) {
    payload.maxRedirects = o.maxRedirects;
  }
  if (o.timeout && o.timeout !== DEFAULTS.timeout) payload.timeout = Math.round(o.timeout * 1000);
  if (o.verifyTls) payload.verifyTls = true;
  const ua = resolveUserAgent(o.uaPreset, o.uaCustom);
  if (ua) payload.userAgent = ua;
  if (hasHeaders(o.headers)) payload.headers = headersToObject(o.headers);
  return payload;
};

const isHeadersError = (r) => !r || (r.success === false && !r.statusCode);

const HttpHeadersPanel = ({ isMobile = false, views = null }) => {
  const { t, locale } = useTranslation('tools');
  const tool = findToolMetadata('http-headers');
  const history = useNetworkToolHistory('http-headers');
  const run = useToolRun({ tool: 'http-headers', channel: 'network-tools:http-headers', history });
  const { options, set, reset, changed } = useToolOptions('http-headers', DEFAULTS);
  const { notice, notify, clear: clearNotice } = useNotice();
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const execute = async (overrides) => {
    const target = normalizeUrl(overrides?.url ?? url);
    if (!target) {
      setUrlError(true);
      return;
    }
    setUrl(target);
    setUrlError(false);
    clearNotice();
    const eff = overrides ? { ...options, ...overrides } : options;
    await run.execute(buildPayload(target, eff), {
      target,
      historyParams: { url: target },
      summary: (r) => (r.statusCode ? `HTTP ${r.statusCode}` : 'Headers'),
      isError: isHeadersError
    });
  };

  const result = run.result;

  const handleExportPdf = async () => {
    if (!result) return;
    setExportingPdf(true);
    const html = httpHeadersReportService.createHtml({ ...result, generatedAt: new Date().toISOString() });
    const res = await exportPdfReport({
      html,
      suggestedName: `http-headers-${safeName(hostFromUrl(result.finalUrl || result.url))}-${todayStamp()}.pdf`,
      title: t('http.savePdf')
    });
    if (mountedRef.current) {
      setExportingPdf(false);
      if (res.ok) notify(true, t('common.pdfExported'));
      else if (!res.cancelled) notify(false, null, res.error);
    }
  };

  const securityEntries = useMemo(() => Object.entries(result?.securityHeaders || {}), [result]);
  const headerRows = useMemo(
    () => Object.entries(result?.headers || {}).map(([name, value]) => ({ name, value: String(value) })),
    [result]
  );
  const presentCount = securityEntries.filter(([, value]) => Boolean(value)).length;
  const totalCount = securityEntries.length;

  const headerColumns = useMemo(() => [
    {
      field: 'name',
      header: t('http.header'),
      sortable: true,
      width: '220px',
      body: (r) => <span className="nt-tone--accent" style={{ wordBreak: 'break-all' }}>{r.name}</span>
    },
    {
      field: 'value',
      header: t('common.value'),
      mono: true,
      style: { wordBreak: 'break-word', overflowWrap: 'anywhere' }
    }
  ], [t, locale]);

  const query = (
    <>
      {views}
      <ToolQueryBar
        onRun={() => execute()}
        running={run.running}
        runLabel={t('http.analyze')}
        runningLabel={t('http.analyzing')}
        runIcon="FileSearch"
      >
        <ToolField label={t('common.url')} grow>
          <ToolInput
            value={url}
            onChange={(v) => { setUrl(v); setUrlError(false); }}
            placeholder={t('http.exampleUrl')}
            error={urlError}
            autoFocus
          />
        </ToolField>
        <ToolField label={t('common.method')} width="120px">
          <ToolSelect
            value={options.method}
            onChange={(v) => set('method', v)}
            options={[
              { label: 'HEAD', value: 'HEAD' },
              { label: 'GET', value: 'GET' }
            ]}
          />
        </ToolField>
      </ToolQueryBar>
    </>
  );

  const advanced = (
    <ToolAdvanced toolId="http-headers" changed={changed} onReset={reset}>
      <ToolField label={t('common.timeoutS')}>
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v ?? DEFAULTS.timeout)} min={1} max={120} />
      </ToolField>
      <ToolField label={t('common.maxRedirects')} hint={t('http.maxRedirectsHint')}>
        <ToolNumber
          value={options.maxRedirects}
          onChange={(v) => set('maxRedirects', v ?? DEFAULTS.maxRedirects)}
          min={0}
          max={20}
          disabled={!options.followRedirects}
        />
      </ToolField>
      <UserAgentField
        preset={options.uaPreset}
        custom={options.uaCustom}
        onPreset={(v) => set('uaPreset', v)}
        onCustom={(v) => set('uaCustom', v)}
      />
      <ToolSwitch
        checked={options.followRedirects}
        onChange={(v) => set('followRedirects', v)}
        label={t('common.followRedirects')}
        hint={t('http.followHint')}
      />
      <ToolSwitch
        checked={options.verifyTls}
        onChange={(v) => set('verifyTls', v)}
        label={t('common.verifyTls')}
        hint={t('common.verifyTlsFail')}
      />
      <HeadersEditor rows={options.headers} onChange={(rows) => set('headers', rows)} />
    </ToolAdvanced>
  );

  const actions = result ? (
    <>
      <CopyButton text={() => JSON.stringify(result, null, 2)} title={t('common.copyJsonReport')} />
      <Button variant="ghost" size="sm" iconOnly icon="FileDown" title={t('common.exportPdf')} onClick={handleExportPdf} loading={exportingPdf} />
      <Button variant="ghost" size="sm" iconOnly icon="Trash2" title={t('kit.clearResults')} onClick={() => { run.reset(); clearNotice(); }} />
    </>
  ) : null;

  const statusOk = result?.statusCode != null && result.statusCode < 400;

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setUrl(entry.params?.url || entry.target);
        clearNotice();
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => execute(entry.params)}
      actions={actions}
      query={query}
      advanced={advanced}
      run={run}
      runLabel={url.trim()}
    >
      {notice ? <ToolAlert tone={notice.tone} onClose={clearNotice}>{notice.text}</ToolAlert> : null}

      {!result && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon="FileText"
          title={t('http.emptyTitle')}
          description={t('http.emptyDesc')}
        />
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon={statusOk ? 'CircleCheck' : 'CircleX'}
            tone={statusOk ? 'success' : 'danger'}
            title={result.statusCode != null ? `HTTP ${result.statusCode}` : 'HTTP'}
            badges={[
              result.statusCode != null
                ? { label: result.statusMessage || (statusOk ? t('common.ok') : t('kit.error')), tone: badgeVariant(statusTone(result.statusCode)) }
                : null,
              result.method ? { label: result.method, tone: 'neutral' } : null,
              totalCount > 0
                ? { label: t('http.securityCount', { present: presentCount, total: totalCount }), tone: badgeVariant(ratioTone(presentCount, totalCount)) }
                : null
            ]}
            meta={result.timing?.responseTime != null ? `${result.timing.responseTime} ms` : null}
          />

          {result.error ? <ToolAlert tone="danger" title={t('kit.errorColon')}>{result.error}</ToolAlert> : null}

          {result.finalUrl && result.finalUrl !== result.url ? (
            <ToolKeyValue
              rows={[
                { label: t('http.requestedUrl'), value: result.url, mono: true, copy: true },
                { label: t('http.finalUrl'), value: result.finalUrl, mono: true, copy: true }
              ]}
            />
          ) : null}

          <ToolSection title={t('http.securityHeaders')}>
            {securityEntries.length === 0 ? (
              <span className="nt-web-muted">{t('http.noSecurity')}</span>
            ) : (
              <div className="nt-web-grid">
                {securityEntries.map(([key, value]) => {
                  const present = Boolean(value);
                  return (
                    <div
                      key={key}
                      className={`nt-web-item nt-web-tone--${present ? 'success' : 'warning'}`}
                      title={present ? String(value) : t('http.absent', { name: key })}
                    >
                      <div className="nt-web-item__head">
                        <span className="nt-web-item__title">{key}</span>
                        <Badge variant={present ? 'success' : 'warning'}>{present ? t('http.present') : t('http.missing')}</Badge>
                      </div>
                      {present ? <div className="nt-web-value">{String(value)}</div> : null}
                    </div>
                  );
                })}
              </div>
            )}
          </ToolSection>

          <ToolSection title={t('http.allHeaders')}>
            <ToolTable
              value={headerRows}
              columns={headerColumns}
              filter
              exportName="nodeterm-http-headers"
              emptyText={t('http.noneReceived')}
            />
          </ToolSection>
        </>
      ) : null}
    </ToolPage>
  );
};

export default HttpHeadersPanel;
