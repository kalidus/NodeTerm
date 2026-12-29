/**
 * HostVulnScanPanel.jsx - Escáner de vulnerabilidades y CVEs en hosts y servicios
 * Dashboard de riesgo, CVEs por puerto/servicio, base CVE online (NVD) o solo local.
 */

import React, { useMemo, useState } from 'react';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import { findToolMetadata } from '../toolRegistry';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import { useNetworkToolHistory } from '../../../hooks/useNetworkToolHistory';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolInput,
  ToolNumber,
  ToolSelect,
  ToolSwitch,
  ToolSegmented,
  ToolResultHead,
  ToolStatGrid,
  ToolSection,
  ToolAlert,
  ToolBadge,
  ToolEmpty,
  ToolActions,
  ToolTable,
  useToolRun,
  useToolOptions,
  downloadText,
  toCsv,
  formatDuration
} from '../kit';
import '../../../styles/components/network-tools-vulns.css';

const DEFAULT_VULN_PORTS = '21,22,23,25,53,80,110,143,443,445,993,995,1433,1521,3306,3389,5432,5900,6379,8080,8443,27017';

const portPresets = (t) => [
  { id: 'common', label: t('vuln.common'), ports: '21,22,23,25,53,80,110,143,443,445,3389' },
  { id: 'web', label: t('common.web'), ports: '80,443,8000,8008,8080,8081,8443,8888' },
  { id: 'db', label: t('common.databases'), ports: '1433,1521,3306,5432,6379,9200,11211,27017' },
  { id: 'remote', label: t('common.remoteAdmin'), ports: '22,23,135,139,445,3389,5900,5985,5986' },
  { id: 'all', label: t('vuln.allCommon'), ports: DEFAULT_VULN_PORTS },
  { id: 'custom', label: t('common.custom'), ports: null }
];

const normalizePorts = (value) => String(value || '').replace(/\s+/g, '');
const detectPreset = (ports, presets) => {
  const clean = normalizePorts(ports);
  const match = (presets || []).find((p) => p.ports && p.ports === clean);
  return match ? match.id : 'custom';
};

const SEVERITY_RANK = { INFO: 0, LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
const severityLabel = (t, severity) => ({
  INFO: t('common.info'),
  LOW: t('common.low'),
  MEDIUM: t('common.medium'),
  HIGH: t('common.high'),
  CRITICAL: t('common.critical')
}[String(severity || 'INFO').toUpperCase()] || severity);

const minSeverityOptions = (t) => [
  { label: t('common.all'), value: 'ALL' },
  { label: t('vuln.lowPlus'), value: 'LOW' },
  { label: t('vuln.mediumPlus'), value: 'MEDIUM' },
  { label: t('vuln.highPlus'), value: 'HIGH' },
  { label: t('vuln.criticalOnly'), value: 'CRITICAL' }
];

const sevKey = (severity) => String(severity || 'INFO').toUpperCase();
const sevClass = (severity) => `nt-vuln-sev--${sevKey(severity).toLowerCase()}`;
const sevRank = (severity) => (SEVERITY_RANK[sevKey(severity)] ?? 0);

const DEFAULTS = {
  preset: 'all',
  ports: DEFAULT_VULN_PORTS,
  timeoutSec: 5,
  concurrency: 20,
  localOnly: false,
  minSeverity: 'ALL'
};

/** Nivel de riesgo a partir del score 0-100 (misma escala que el servicio). */
const riskLevel = (score, t) => {
  const value = Number(score) || 0;
  if (value <= 0) return { cls: 'nt-vuln-sev--ok', label: t('common.noneFindings'), tone: 'success', tier: -1 };
  if (value <= 25) return { cls: 'nt-vuln-sev--ok', label: t('common.lowM'), tone: 'success', tier: 0 };
  if (value <= 50) return { cls: 'nt-vuln-sev--medium', label: t('vuln.moderate'), tone: 'warning', tier: 1 };
  if (value <= 75) return { cls: 'nt-vuln-sev--high', label: t('common.highM'), tone: 'danger', tier: 2 };
  return { cls: 'nt-vuln-sev--critical', label: t('common.criticalM'), tone: 'danger', tier: 3 };
};

const riskSegments = (t) => [
  { cls: 'nt-vuln-sev--ok', label: t('common.lowM') },
  { cls: 'nt-vuln-sev--medium', label: t('vuln.moderate') },
  { cls: 'nt-vuln-sev--high', label: t('common.highM') },
  { cls: 'nt-vuln-sev--critical', label: t('common.criticalM') }
];

const REC_VARIANT = { CRITICAL: 'danger', HIGH: 'warning', MEDIUM: 'accent' };
const REC_CLASS = { CRITICAL: 'nt-vuln-sev--critical', HIGH: 'nt-vuln-sev--high', MEDIUM: 'nt-vuln-sev--medium' };

const SeverityPill = ({ severity, large = false }) => {
  const { t } = useTranslation('tools');
  return (
    <span className={`nt-vuln-pill ${large ? 'nt-vuln-pill--lg' : ''} ${sevClass(severity)}`}>
      {severityLabel(t, severity)}
    </span>
  );
};

const HostVulnScanPanel = ({ isMobile = false }) => {
  const { t } = useTranslation('tools');
  const PORT_PRESETS = portPresets(t);
  const MIN_SEVERITY_OPTIONS = minSeverityOptions(t);
  const RISK_SEGMENTS = riskSegments(t);
  const tool = findToolMetadata('host-vuln-scan');
  const history = useNetworkToolHistory('host-vuln-scan');
  const run = useToolRun({ tool: 'host-vuln-scan', channel: 'network-tools:host-vuln-scan', history });
  const { options, set, setOptions, reset, changed } = useToolOptions('host-vuln-scan', DEFAULTS);
  const [host, setHost] = useState('');
  const [hostError, setHostError] = useState(false);
  const [view, setView] = useState('ports');
  const [scanInfo, setScanInfo] = useState(null);

  const buildPayload = (target, o) => {
    const ports = normalizePorts(o.ports) || DEFAULT_VULN_PORTS;
    return {
      host: target,
      ports,
      timeout: Math.round((o.timeoutSec || 5) * 1000),
      useOnline: !o.localOnly,
      concurrency: o.concurrency || 20
    };
  };

  const execute = async (overrides) => {
    const target = String(overrides?.host ?? host).trim();
    if (overrides?.host != null) setHost(target);

    // Un reintento desde el historial restaura los parámetros guardados.
    let opts = options;
    if (overrides) {
      opts = { ...options };
      if (overrides.ports != null) {
        opts.ports = normalizePorts(overrides.ports) || DEFAULT_VULN_PORTS;
        opts.preset = detectPreset(opts.ports, PORT_PRESETS);
      }
      if (overrides.useOnline != null) opts.localOnly = !overrides.useOnline;
      if (overrides.timeout != null) opts.timeoutSec = Math.max(1, Math.round(overrides.timeout / 1000));
      if (overrides.concurrency != null) opts.concurrency = overrides.concurrency;
      setOptions(opts);
    }

    if (!target) {
      setHostError(true);
      return;
    }
    setHostError(false);
    const payload = buildPayload(target, opts);
    setScanInfo({ useOnline: payload.useOnline, ports: payload.ports });

    await run.execute(payload, {
      target,
      historyParams: { host: target, ports: payload.ports, useOnline: payload.useOnline, timeout: payload.timeout, concurrency: payload.concurrency },
      summary: (r) => {
        const risk = r?.summary?.riskScore ?? r?.summary?.risk;
        return risk != null ? t('vuln.history', { risk }) : t('vuln.scanName');
      },
      isError: (r) => !r || r.success === false
    });
  };

  const result = run.result;
  const minRank = options.minSeverity === 'ALL' ? -1 : sevRank(options.minSeverity);

  const allVulns = useMemo(() => (Array.isArray(result?.vulnerabilities) ? result.vulnerabilities : []), [result]);
  const filteredVulns = useMemo(() => allVulns.filter((v) => sevRank(v.severity) >= minRank), [allVulns, minRank]);
  const hiddenCount = allVulns.length - filteredVulns.length;

  const tableColumns = useMemo(() => [
    { field: 'port', header: t('common.port'), sortable: true, width: '90px', mono: true },
    { field: 'service', header: t('common.service'), sortable: true },
    { field: 'version', header: t('common.version'), body: (r) => r.version || '—' },
    { field: 'cve', header: 'CVE', sortable: true, mono: true, body: (r) => <span className="nt-vuln-cve">{r.cve}</span> },
    {
      field: 'severity',
      header: t('common.severity'),
      sortable: true,
      width: '110px',
      exportValue: (r) => sevKey(r.severity),
      body: (r) => <SeverityPill severity={r.severity} />
    },
    { field: 'score', header: t('common.score'), sortable: true, width: '80px', mono: true, body: (r) => (r.score != null ? r.score : '—') },
    { field: 'source', header: t('ping.source'), width: '90px' },
    { field: 'description', header: t('common.description'), body: (r) => <span className="nt-vuln-desc-cell">{r.description}</span> }
  ], [t]);

  const baseName = () => `cves-${String(result?.host || host || 'host').replace(/[^a-z0-9.-]+/gi, '_')}-${new Date().toISOString().slice(0, 10)}`;

  const exportJson = () => {
    downloadText(`${baseName()}.json`, JSON.stringify({
      host: result.host,
      scanTime: result.scanTime,
      exportedAt: new Date().toISOString(),
      minSeverity: options.minSeverity,
      summary: result.summary,
      ports: (result.ports || []).map((p) => ({ port: p.port, service: p.service, version: p.version, banner: p.banner })),
      vulnerabilities: filteredVulns
    }, null, 2), 'application/json;charset=utf-8');
  };

  const exportCsv = () => {
    const rows = filteredVulns.map((v) => ({ host: result.host, ...v }));
    const columns = [
      { header: t('common.host'), field: 'host' },
      { header: t('common.port'), field: 'port' },
      { header: t('common.service'), field: 'service' },
      { header: t('common.version'), field: 'version' },
      { header: 'CVE', field: 'cve' },
      { header: t('common.severity'), field: 'severity' },
      { header: t('common.score'), field: 'score' },
      { header: t('ping.source'), field: 'source' },
      { header: t('common.description'), field: 'description' }
    ];
    downloadText(`${baseName()}.csv`, toCsv(rows, columns), 'text/csv;charset=utf-8');
  };

  const query = (
    <ToolQueryBar
      onRun={() => execute()}
      running={run.running}
      runLabel={t('vuln.scanCves')}
      runningLabel={t('vuln.analyzing')}
      runIcon="ShieldAlert"
    >
      <ToolField label={t('common.hostOrIp')} grow>
        <ToolInput
          value={host}
          onChange={(v) => { setHost(v); setHostError(false); }}
          placeholder={t('common.exampleHost')}
          error={hostError}
          autoFocus
        />
      </ToolField>
      <ToolField label={t('port.ports')} width={isMobile ? '100%' : '220px'}>
        <ToolSelect
          value={options.preset}
          onChange={(id) => {
            const preset = PORT_PRESETS.find((p) => p.id === id);
            setOptions((prev) => ({ ...prev, preset: id, ports: preset?.ports || prev.ports }));
          }}
          options={PORT_PRESETS.map((p) => ({ label: p.label, value: p.id }))}
        />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="host-vuln-scan" changed={changed} onReset={reset}>
      <ToolField label={t('vuln.portsAudit')} wide hint={t('vuln.portsAuditHint')}>
        <ToolInput
          mono
          value={options.ports}
          onChange={(v) => setOptions((prev) => ({ ...prev, ports: v, preset: detectPreset(v, PORT_PRESETS) }))}
          placeholder={DEFAULT_VULN_PORTS}
        />
      </ToolField>
      <ToolField label={t('vuln.timeoutPortS')}>
        <ToolNumber value={options.timeoutSec} onChange={(v) => set('timeoutSec', v)} min={1} max={120} />
      </ToolField>
      <ToolField label={t('net.concurrency')} hint={t('vuln.parallel')}>
        <ToolNumber value={options.concurrency} onChange={(v) => set('concurrency', v)} min={1} max={100} />
      </ToolField>
      <ToolField label={t('vuln.minSeverity')} hint={t('vuln.minSeverityHint')}>
        <ToolSelect value={options.minSeverity} onChange={(v) => set('minSeverity', v)} options={MIN_SEVERITY_OPTIONS} />
      </ToolField>
      <ToolSwitch
        checked={options.localOnly}
        onChange={(v) => set('localOnly', v)}
        label={t('vuln.localOnly')}
        hint={t('vuln.localOnlyHint')}
      />
    </ToolAdvanced>
  );

  const renderResult = () => {
    const summary = result.summary || {};
    const counts = summary.vulnerabilities || {};
    const score = summary.riskScore || 0;
    const risk = riskLevel(score, t);
    const ports = Array.isArray(result.ports) ? result.ports : [];
    const recommendations = Array.isArray(result.recommendations) ? result.recommendations : [];
    const markerPct = Math.min(100, Math.max(0, score));

    return (
      <>
        <ToolResultHead
          icon={risk.tier >= 2 ? 'ShieldAlert' : 'ShieldCheck'}
          tone={risk.tone}
          title={result.host}
          badges={[
            { label: t('vuln.risk', { level: risk.label.toLowerCase() }), tone: risk.tone === 'success' ? 'success' : risk.tier >= 2 ? 'danger' : 'warning' },
            scanInfo ? { label: scanInfo.useOnline ? t('vuln.nvdOnline') : t('vuln.localOnly'), tone: 'neutral', icon: scanInfo.useOnline ? 'Globe' : 'Database' } : null
          ]}
          meta={result.scanTime ? formatDuration(result.scanTime) : null}
        />

        <div className={`nt-vuln-risk ${risk.cls}`}>
          <div className="nt-vuln-risk__score">
            <span className="nt-vuln-risk__caption">{t('vuln.riskScore')}</span>
            <span className="nt-vuln-risk__value">{score}</span>
            <span className="nt-vuln-risk__max">/ 100</span>
          </div>
          <div className="nt-vuln-risk__body">
            <div className="nt-vuln-risk__label">{t('vuln.riskLevel')} <strong>{risk.label}</strong></div>
            <div className="nt-vuln-scale-wrap">
              <div className="nt-vuln-scale">
                {RISK_SEGMENTS.map((seg, i) => {
                  const fill = Math.min(1, Math.max(0, (score - i * 25) / 25)) * 100;
                  return (
                    <div key={seg.label} className={`nt-vuln-scale__seg ${seg.cls}`}>
                      <div className="nt-vuln-scale__fill" style={{ width: `${fill}%` }} />
                    </div>
                  );
                })}
              </div>
              <span className="nt-vuln-scale__marker" style={{ left: `${markerPct}%` }} />
            </div>
            <div className="nt-vuln-scale__labels">
              {RISK_SEGMENTS.map((seg) => <span key={seg.label} className={seg.cls}>{seg.label}</span>)}
            </div>
          </div>
        </div>

        <div className="nt-vuln-sevgrid">
          {[
            { key: 'critical', label: t('vuln.criticals'), cls: 'nt-vuln-sev--critical' },
            { key: 'high', label: t('web.highs'), cls: 'nt-vuln-sev--high' },
            { key: 'medium', label: t('web.mediums'), cls: 'nt-vuln-sev--medium' },
            { key: 'low', label: t('web.lows'), cls: 'nt-vuln-sev--low' }
          ].map((s) => {
            const n = counts[s.key] || 0;
            return (
              <div key={s.key} className={`nt-vuln-cell ${s.cls} ${n > 0 ? 'is-active' : ''}`}>
                <span className="nt-vuln-cell__label">{s.label}</span>
                <span className="nt-vuln-cell__value">{n}</span>
              </div>
            );
          })}
        </div>

        <ToolStatGrid
          items={[
            { label: t('vuln.openPorts'), value: `${summary.openPorts || 0}${summary.totalPorts ? ` / ${summary.totalPorts}` : ''}`, tone: 'accent' },
            { label: t('vuln.versioned'), value: summary.servicesDetected || 0 },
            { label: t('vuln.cvesFound'), value: allVulns.length, tone: allVulns.length > 0 ? 'danger' : 'success' },
            { label: t('common.duration'), value: result.scanTime ? formatDuration(result.scanTime) : '—' }
          ]}
        />

        {recommendations.length > 0 ? (
          <ToolSection title={t('vuln.priorityRecs')}>
            <div className="nt-vuln-recs">
              {recommendations.map((rec, idx) => (
                <div key={idx} className={`nt-vuln-rec ${REC_CLASS[rec.priority] || 'nt-vuln-sev--low'}`}>
                  <ToolBadge variant={REC_VARIANT[rec.priority] || 'neutral'}>{rec.priority}</ToolBadge>
                  <span>{rec.text}</span>
                </div>
              ))}
            </div>
          </ToolSection>
        ) : null}

        <ToolSection
          title={t('vuln.services', { count: ports.length })}
          actions={(
            <>
              <ToolSegmented
                items={[{ id: 'ports', label: t('vuln.byPort') }, { id: 'table', label: t('vuln.cveTable') }]}
                value={view}
                onChange={setView}
              />
              <Button size="sm" variant="ghost" icon="FileJson" title={t('vuln.exportJson')} onClick={exportJson}>JSON</Button>
              <Button size="sm" variant="ghost" icon="Download" title={t('vuln.exportCsv')} onClick={exportCsv} disabled={filteredVulns.length === 0}>CSV</Button>
            </>
          )}
        >
          {options.minSeverity !== 'ALL' && hiddenCount > 0 ? (
            <ToolAlert tone="info">
              {t('vuln.hidden', { count: hiddenCount, s: hiddenCount > 1 ? 's' : '', filter: MIN_SEVERITY_OPTIONS.find((o) => o.value === options.minSeverity)?.label.toLowerCase() })}
            </ToolAlert>
          ) : null}

          {ports.length === 0 ? (
            <ToolEmpty icon="ShieldCheck" title={t('vuln.noOpen')} description={t('vuln.noOpenDesc')} />
          ) : view === 'table' ? (
            <ToolTable
              value={filteredVulns}
              columns={tableColumns}
              pageSize={25}
              filter
              emptyText={t('vuln.noCvesFilter')}
            />
          ) : (
            <div>
              {ports.map((port) => {
                const vulns = (port.vulnerabilities || []).filter((v) => sevRank(v.severity) >= minRank);
                const worst = vulns.reduce((acc, v) => (sevRank(v.severity) > sevRank(acc) ? v.severity : acc), 'INFO');
                return (
                  <details key={port.port} className="nt-vuln-port" open={vulns.length > 0 && vulns.some((v) => sevRank(v.severity) >= SEVERITY_RANK.HIGH)}>
                    <summary>
                      <span className="nt-vuln-port__num">{port.port}</span>
                      <strong>{port.service}</strong>
                      {port.version ? <span className="nt-vuln-muted">v{port.version}</span> : null}
                      {vulns.length > 0 ? (
                        <span className={`nt-vuln-spacer nt-vuln-pill ${sevClass(worst)}`}>
                          {vulns.length} CVE{vulns.length > 1 ? 's' : ''}
                        </span>
                      ) : null}
                    </summary>
                    <div className="nt-vuln-port__body">
                      {port.banner ? (
                        <pre className="nt-vuln-banner">
                          <strong>{t('vuln.banner')} </strong>
                          {port.banner.length > 150 ? `${port.banner.substring(0, 150)}…` : port.banner}
                        </pre>
                      ) : null}
                      {vulns.length > 0 ? vulns.map((vuln, vidx) => (
                        <div key={`${vuln.cve}-${vidx}`} className={`nt-vuln-item ${sevClass(vuln.severity)}`}>
                          <div className="nt-vuln-item__head">
                            <SeverityPill severity={vuln.severity} />
                            <strong className="nt-vuln-cve">{vuln.cve}</strong>
                            {vuln.score ? <span className="nt-vuln-score">{t('common.score')}: {vuln.score}</span> : null}
                            <span className="nt-vuln-spacer"><ToolBadge>{vuln.source}</ToolBadge></span>
                          </div>
                          <div className="nt-vuln-item__desc">{vuln.description}</div>
                        </div>
                      )) : (
                        <div className="nt-vuln-ok">
                          <Icon name="CircleCheck" size={14} />
                          {(port.vulnerabilities || []).length > 0
                            ? t('vuln.belowMin')
                            : t('vuln.noKnown')}
                        </div>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </ToolSection>
      </>
    );
  };

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setHost(entry.params.host || entry.target);
        if (entry.params.ports) {
          const ports = normalizePorts(entry.params.ports);
          setOptions((prev) => ({ ...prev, ports, preset: detectPreset(ports, PORT_PRESETS) }));
        }
        if (entry.params.useOnline != null) set('localOnly', !entry.params.useOnline);
        setScanInfo({ useOnline: entry.params.useOnline !== false, ports: entry.params.ports });
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => execute(entry.params)}
      actions={result ? <ToolActions data={result} onClear={run.reset} /> : null}
      query={query}
      advanced={advanced}
      run={run}
      runLabel={host.trim()}
    >
      {!result && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon="ShieldAlert"
          title={t('vuln.emptyTitle')}
          description={t('vuln.emptyDesc')}
        />
      ) : null}
      {result ? renderResult() : null}
    </ToolPage>
  );
};

export default HostVulnScanPanel;
