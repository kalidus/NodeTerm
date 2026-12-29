/**
 * WebSecurityAudit — Auditoría de seguridad web (SSL/TLS, cabeceras, cookies, CORS).
 * Subpanel de WebSecurityScanPanel; recibe `views` (barra ToolViews) que pinta bajo la cabecera.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Badge from '../../../ui/Badge';
import Button from '../../../ui/Button';
import Icon from '../../../ui/Icon';
import { findToolMetadata } from '../../toolRegistry';
import { webSecurityReportService } from '../../../../services/reports/WebSecurityReportService';
import { useNetworkToolHistory } from '../../../../hooks/useNetworkToolHistory';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolInput,
  ToolNumber,
  ToolSwitch,
  ToolResultHead,
  ToolStatGrid,
  ToolSection,
  ToolDetails,
  ToolKeyValue,
  ToolAlert,
  ToolEmpty,
  CopyButton,
  downloadText,
  useToolRun,
  useToolOptions,
  formatDuration
} from '../../kit';
import UserAgentField, { resolveUserAgent } from './UserAgentField';
import {
  badgeVariant,
  exportPdfReport,
  gradeTone,
  hostFromUrl,
  normalizeUrl,
  safeName,
  scoreTone,
  todayStamp,
  useNotice
} from './webUtils';
import '../../../../styles/components/network-tools-web.css';

const DEFAULTS = {
  timeout: 15,
  uaPreset: 'nodeterm',
  uaCustom: '',
  verifyTls: false,
  followRedirects: false,
  checkSsl: true,
  checkHeaders: true,
  checkCookies: true,
  checkCors: true
};

const CATEGORIES = ['SSL/TLS', 'Headers', 'Cookies', 'CORS', 'Information Disclosure'];
const OPEN_CATEGORIES = ['SSL/TLS', 'Headers'];

const SEVERITIES = [
  { id: 'critical', labelKey: 'web.criticals', tone: 'danger' },
  { id: 'high', labelKey: 'web.highs', tone: 'warning' },
  { id: 'medium', labelKey: 'web.mediums', tone: 'info' },
  { id: 'low', labelKey: 'web.lows', tone: 'muted' }
];

const CHECK_STATUS = {
  PASS: { tone: 'success', icon: 'CircleCheck' },
  FAIL: { tone: 'danger', icon: 'CircleX' },
  WARN: { tone: 'warning', icon: 'TriangleAlert' }
};

const severityBadge = (severity) => {
  if (severity === 'critical') return 'danger';
  if (severity === 'high') return 'warning';
  if (severity === 'medium') return 'accent';
  return 'neutral';
};

/** Solo se envían las opciones que difieren del comportamiento actual. */
const buildPayload = (url, o) => {
  const payload = { url, timeout: Math.round((o.timeout || DEFAULTS.timeout) * 1000) };
  const ua = resolveUserAgent(o.uaPreset, o.uaCustom);
  if (ua) payload.userAgent = ua;
  if (o.verifyTls) payload.verifyTls = true;
  if (o.followRedirects) payload.followRedirects = true;
  const checks = { ssl: o.checkSsl, headers: o.checkHeaders, cookies: o.checkCookies, cors: o.checkCors };
  if (Object.values(checks).some((v) => v === false)) payload.checks = checks;
  return payload;
};

const isAuditError = (r) => !r || (r.success === false && !(r.checks && r.checks.length));

const WebSecurityAudit = ({ isMobile = false, views = null }) => {
  const { t } = useTranslation('tools');
  const tool = findToolMetadata('web-security-scan');
  const history = useNetworkToolHistory('web-security-scan');
  const run = useToolRun({ tool: 'web-security-scan', channel: 'network-tools:web-security-scan', history });
  const { options, set, reset, changed } = useToolOptions('web-security-scan', DEFAULTS);
  const { notice, notify, clear: clearNotice } = useNotice();
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState(false);
  const [localError, setLocalError] = useState(null);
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
    const eff = overrides ? { ...options, ...overrides } : options;
    if (!eff.checkSsl && !eff.checkHeaders && !eff.checkCookies && !eff.checkCors) {
      setLocalError(t('web.needChecks'));
      return;
    }
    setUrl(target);
    setUrlError(false);
    setLocalError(null);
    clearNotice();
    await run.execute(buildPayload(target, eff), {
      target,
      historyParams: { url: target },
      summary: (r) => [r.summary?.grade, typeof r.summary?.score === 'number' ? `${r.summary.score}/100` : null]
        .filter(Boolean).join(' · ') || 'Web',
      isError: isAuditError
    });
  };

  const result = run.result;
  const summary = result?.summary || {};

  const categories = useMemo(() => {
    const checks = result?.checks || [];
    const extra = checks.map((c) => c.category).filter((c) => c && !CATEGORIES.includes(c));
    return [...CATEGORIES, ...extra].filter((c, i, arr) => arr.indexOf(c) === i)
      .map((category) => ({ category, items: checks.filter((c) => c.category === category) }))
      .filter((group) => group.items.length > 0);
  }, [result]);

  const exportBase = () => `web-security-${safeName(hostFromUrl(result?.url))}-${todayStamp()}`;

  const handleExportJson = () => {
    if (!result) return;
    downloadText(`${exportBase()}.json`, JSON.stringify(result, null, 2), 'application/json;charset=utf-8');
    notify(true, t('common.jsonExported'));
  };

  const handleExportPdf = async () => {
    if (!result) return;
    setExportingPdf(true);
    const html = webSecurityReportService.createHtml({ ...result, generatedAt: new Date().toISOString() });
    const res = await exportPdfReport({
      html,
      suggestedName: `${exportBase()}.pdf`,
      title: t('web.savePdf')
    });
    if (mountedRef.current) {
      setExportingPdf(false);
      if (res.ok) notify(true, t('common.pdfExported'));
      else if (!res.cancelled) notify(false, null, res.error);
    }
  };

  const clear = () => { run.reset(); setLocalError(null); clearNotice(); };

  const query = (
    <>
      {views}
      <ToolQueryBar
        onRun={() => execute()}
        running={run.running}
        runLabel={t('web.audit')}
        runningLabel={t('web.auditing')}
        runIcon="ShieldCheck"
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
      </ToolQueryBar>
    </>
  );

  const advanced = (
    <ToolAdvanced toolId="web-security-scan" changed={changed} onReset={reset}>
      <ToolField label={t('common.timeoutS')}>
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v ?? DEFAULTS.timeout)} min={1} max={120} />
      </ToolField>
      <UserAgentField
        preset={options.uaPreset}
        custom={options.uaCustom}
        onPreset={(v) => set('uaPreset', v)}
        onCustom={(v) => set('uaCustom', v)}
      />
      <ToolSwitch
        checked={options.verifyTls}
        onChange={(v) => set('verifyTls', v)}
        label={t('common.verifyTls')}
        hint={t('common.verifyTlsFail')}
      />
      <ToolSwitch
        checked={options.followRedirects}
        onChange={(v) => set('followRedirects', v)}
        label={t('common.followRedirects')}
        hint={t('web.followHint')}
      />
      <div className="nt-adv__full nt-field">
        <span className="nt-field__label">{t('web.checkGroups')}</span>
        <div className="nt-adv__switches" style={{ paddingTop: 0, marginTop: 0, borderTop: 0 }}>
          <ToolSwitch checked={options.checkSsl} onChange={(v) => set('checkSsl', v)} label="SSL/TLS" hint={t('web.certExpiry')} />
          <ToolSwitch checked={options.checkHeaders} onChange={(v) => set('checkHeaders', v)} label={t('suite.webHeaders')} hint={t('web.headersHint')} />
          <ToolSwitch checked={options.checkCookies} onChange={(v) => set('checkCookies', v)} label="Cookies" hint={t('web.cookiesHint')} />
          <ToolSwitch checked={options.checkCors} onChange={(v) => set('checkCors', v)} label="CORS" hint={t('web.corsHint')} />
        </div>
      </div>
    </ToolAdvanced>
  );

  const actions = result ? (
    <>
      <CopyButton text={() => JSON.stringify(result, null, 2)} title={t('common.copyJsonReport')} />
      <Button variant="ghost" size="sm" iconOnly icon="FileJson" title={t('common.exportJson')} onClick={handleExportJson} />
      <Button variant="ghost" size="sm" iconOnly icon="FileDown" title={t('common.exportPdf')} onClick={handleExportPdf} loading={exportingPdf} />
      <Button variant="ghost" size="sm" iconOnly icon="Trash2" title={t('kit.clearResults')} onClick={clear} />
    </>
  ) : null;

  const gTone = gradeTone(summary.grade || 'F');

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setUrl(entry.params?.url || entry.target);
        setLocalError(null);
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
      error={localError}
    >
      {notice ? <ToolAlert tone={notice.tone} onClose={clearNotice}>{notice.text}</ToolAlert> : null}

      {!result && !run.running && run.status !== 'error' && !localError ? (
        <ToolEmpty
          icon="ShieldCheck"
          title={t('web.emptyTitle')}
          description={t('web.emptyDesc')}
        />
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon="ShieldCheck"
            tone={gTone}
            title={result.url}
            badges={[
              { label: t('web.grade', { grade: summary.grade || 'F' }), tone: badgeVariant(gTone) },
              { label: `${summary.score || 0}/100`, tone: badgeVariant(scoreTone(summary.score)) }
            ]}
            meta={result.scanTime ? formatDuration(result.scanTime) : null}
          />

          {result.error ? <ToolAlert tone="warning" title={t('web.warningColon')}>{result.error}</ToolAlert> : null}

          <ToolStatGrid
            items={[
              { label: t('web.gradeLabel'), value: summary.grade || 'F', tone: gTone },
              { label: t('common.score'), value: `${summary.score || 0}/100`, tone: scoreTone(summary.score) },
              { label: t('web.passed'), value: summary.passed || 0, tone: 'success' },
              { label: t('web.failed'), value: summary.failed || 0, tone: (summary.failed || 0) > 0 ? 'danger' : undefined },
              ...SEVERITIES.map((sev) => ({
                label: t(sev.labelKey),
                value: summary.issues?.[sev.id] || 0,
                tone: (summary.issues?.[sev.id] || 0) > 0 ? sev.tone : undefined
              }))
            ]}
          />

          {result.recommendations?.length > 0 ? (
            <ToolSection title={t('common.recommendations')}>
              <div className="nt-web-list">
                {result.recommendations.map((rec, idx) => {
                  const tone = rec.priority === 'CRITICAL' ? 'danger' : 'warning';
                  return (
                    <div key={idx} className={`nt-web-item nt-web-tone--${tone}`}>
                      <div className="nt-web-item__head">
                        <Badge variant={tone}>{rec.priority}</Badge>
                        <span className="nt-web-item__title">{rec.check}</span>
                      </div>
                      <div className="nt-web-item__text">{rec.text}</div>
                    </div>
                  );
                })}
              </div>
            </ToolSection>
          ) : null}

          {categories.length > 0 ? (
            <ToolSection title={t('web.checks')}>
              {categories.map(({ category, items }) => (
                <ToolDetails
                  key={category}
                  open={OPEN_CATEGORIES.includes(category)}
                  summary={t('web.categoryPass', { category, pass: items.filter((c) => c.status === 'PASS').length, total: items.length })}
                >
                  <div className="nt-web-list">
                    {items.map((check, idx) => {
                      const meta = CHECK_STATUS[check.status] || CHECK_STATUS.WARN;
                      return (
                        <div key={idx} className={`nt-web-item nt-web-tone--${meta.tone}`}>
                          <div className="nt-web-item__head">
                            <Icon name={meta.icon} size={14} className={`nt-tone--${meta.tone}`} />
                            <strong className="nt-web-item__title">{check.check}</strong>
                            <Badge variant={severityBadge(check.severity)}>{String(check.severity || '').toUpperCase()}</Badge>
                          </div>
                          <div className="nt-web-item__text">{check.details}</div>
                          {check.recommendation && check.status !== 'PASS' ? (
                            <div className="nt-web-item__hint nt-tone--warning">
                              <Icon name="Zap" size={12} />
                              <span>{check.recommendation}</span>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </ToolDetails>
              ))}
            </ToolSection>
          ) : null}

          {result.technologies?.length > 0 ? (
            <ToolSection title={t('web.tech')}>
              <div className="nt-web-flags" style={{ marginTop: 0 }}>
                {result.technologies.map((tech, idx) => (
                  <Badge key={idx} variant="accent" icon="Wrench">{`${tech.type}: ${tech.value}`}</Badge>
                ))}
              </div>
            </ToolSection>
          ) : null}

          {result.cookies?.length > 0 ? (
            <ToolDetails summary={t('web.cookies', { count: result.cookies.length })}>
              <div className="nt-web-list">
                {result.cookies.map((cookie, idx) => {
                  const tone = cookie.issues?.length > 0 ? 'danger' : 'success';
                  return (
                    <div key={idx} className={`nt-web-item nt-web-tone--${tone}`}>
                      <strong className="nt-web-item__title nt-web-item__title--mono">{cookie.name}</strong>
                      <div className="nt-web-flags">
                        <Badge variant={cookie.flags?.httpOnly ? 'success' : 'danger'}>
                          {cookie.flags?.httpOnly ? 'HttpOnly ✓' : 'HttpOnly ✗'}
                        </Badge>
                        <Badge variant={cookie.flags?.secure ? 'success' : 'danger'}>
                          {cookie.flags?.secure ? 'Secure ✓' : 'Secure ✗'}
                        </Badge>
                        <Badge variant={cookie.flags?.sameSite ? 'accent' : 'warning'}>
                          {cookie.flags?.sameSite ? `SameSite=${cookie.flags.sameSite}` : 'SameSite ✗'}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            </ToolDetails>
          ) : null}

          <ToolKeyValue
            rows={[
              { label: 'URL', value: result.url, mono: true, copy: true },
              { label: t('web.scanTime'), value: `${((result.scanTime || 0) / 1000).toFixed(2)} s` },
              { label: t('web.checksRun'), value: Array.isArray(result.checksRun) ? result.checksRun.join(', ') : null }
            ]}
          />
        </>
      ) : null}
    </ToolPage>
  );
};

export default WebSecurityAudit;
