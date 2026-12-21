/**
 * HostVulnScanPanel.jsx - Escáner de vulnerabilidades y CVEs en hosts y servicios
 * Dashboard de riesgo, CVEs por puerto/servicio, base CVE online (NVD) o solo local.
 */

import React, { useMemo, useState } from 'react';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import { findToolMetadata } from '../toolRegistry';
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

const PORT_PRESETS = [
  { id: 'common', label: 'Comunes', ports: '21,22,23,25,53,80,110,143,443,445,3389' },
  { id: 'web', label: 'Web', ports: '80,443,8000,8008,8080,8081,8443,8888' },
  { id: 'db', label: 'Bases de datos', ports: '1433,1521,3306,5432,6379,9200,11211,27017' },
  { id: 'remote', label: 'Remoto / administración', ports: '22,23,135,139,445,3389,5900,5985,5986' },
  { id: 'all', label: 'Todos los comunes', ports: DEFAULT_VULN_PORTS },
  { id: 'custom', label: 'Personalizado', ports: null }
];

const normalizePorts = (value) => String(value || '').replace(/\s+/g, '');
const detectPreset = (ports) => {
  const clean = normalizePorts(ports);
  const match = PORT_PRESETS.find((p) => p.ports && p.ports === clean);
  return match ? match.id : 'custom';
};

const SEVERITY_RANK = { INFO: 0, LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
const SEVERITY_LABEL = { INFO: 'Info', LOW: 'Baja', MEDIUM: 'Media', HIGH: 'Alta', CRITICAL: 'Crítica' };
const MIN_SEVERITY_OPTIONS = [
  { label: 'Todas', value: 'ALL' },
  { label: 'Baja o superior', value: 'LOW' },
  { label: 'Media o superior', value: 'MEDIUM' },
  { label: 'Alta o superior', value: 'HIGH' },
  { label: 'Solo críticas', value: 'CRITICAL' }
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
const riskLevel = (score) => {
  const value = Number(score) || 0;
  if (value <= 0) return { cls: 'nt-vuln-sev--ok', label: 'Sin hallazgos', tone: 'success', tier: -1 };
  if (value <= 25) return { cls: 'nt-vuln-sev--ok', label: 'Bajo', tone: 'success', tier: 0 };
  if (value <= 50) return { cls: 'nt-vuln-sev--medium', label: 'Moderado', tone: 'warning', tier: 1 };
  if (value <= 75) return { cls: 'nt-vuln-sev--high', label: 'Alto', tone: 'danger', tier: 2 };
  return { cls: 'nt-vuln-sev--critical', label: 'Crítico', tone: 'danger', tier: 3 };
};

const RISK_SEGMENTS = [
  { cls: 'nt-vuln-sev--ok', label: 'Bajo' },
  { cls: 'nt-vuln-sev--medium', label: 'Moderado' },
  { cls: 'nt-vuln-sev--high', label: 'Alto' },
  { cls: 'nt-vuln-sev--critical', label: 'Crítico' }
];

const REC_VARIANT = { CRITICAL: 'danger', HIGH: 'warning', MEDIUM: 'accent' };
const REC_CLASS = { CRITICAL: 'nt-vuln-sev--critical', HIGH: 'nt-vuln-sev--high', MEDIUM: 'nt-vuln-sev--medium' };

const SeverityPill = ({ severity, large = false }) => (
  <span className={`nt-vuln-pill ${large ? 'nt-vuln-pill--lg' : ''} ${sevClass(severity)}`}>
    {SEVERITY_LABEL[sevKey(severity)] || severity}
  </span>
);

const HostVulnScanPanel = ({ isMobile = false }) => {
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
        opts.preset = detectPreset(opts.ports);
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
        return risk != null ? `Riesgo ${risk}` : 'Vuln scan';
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
    { field: 'port', header: 'Puerto', sortable: true, width: '90px', mono: true },
    { field: 'service', header: 'Servicio', sortable: true },
    { field: 'version', header: 'Versión', body: (r) => r.version || '—' },
    { field: 'cve', header: 'CVE', sortable: true, mono: true, body: (r) => <span className="nt-vuln-cve">{r.cve}</span> },
    {
      field: 'severity',
      header: 'Severidad',
      sortable: true,
      width: '110px',
      exportValue: (r) => sevKey(r.severity),
      body: (r) => <SeverityPill severity={r.severity} />
    },
    { field: 'score', header: 'Score', sortable: true, width: '80px', mono: true, body: (r) => (r.score != null ? r.score : '—') },
    { field: 'source', header: 'Origen', width: '90px' },
    { field: 'description', header: 'Descripción', body: (r) => <span className="nt-vuln-desc-cell">{r.description}</span> }
  ], []);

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
      { header: 'Host', field: 'host' },
      { header: 'Puerto', field: 'port' },
      { header: 'Servicio', field: 'service' },
      { header: 'Versión', field: 'version' },
      { header: 'CVE', field: 'cve' },
      { header: 'Severidad', field: 'severity' },
      { header: 'Score', field: 'score' },
      { header: 'Origen', field: 'source' },
      { header: 'Descripción', field: 'description' }
    ];
    downloadText(`${baseName()}.csv`, toCsv(rows, columns), 'text/csv;charset=utf-8');
  };

  const query = (
    <ToolQueryBar
      onRun={() => execute()}
      running={run.running}
      runLabel="Escanear CVEs"
      runningLabel="Analizando…"
      runIcon="ShieldAlert"
    >
      <ToolField label="Host o IP" grow>
        <ToolInput
          value={host}
          onChange={(v) => { setHost(v); setHostError(false); }}
          placeholder="ejemplo.com o 192.168.1.1"
          error={hostError}
          autoFocus
        />
      </ToolField>
      <ToolField label="Puertos" width={isMobile ? '100%' : '220px'}>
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
      <ToolField label="Puertos a auditar" wide hint="Lista separada por comas; admite rangos (8000-8100)">
        <ToolInput
          mono
          value={options.ports}
          onChange={(v) => setOptions((prev) => ({ ...prev, ports: v, preset: detectPreset(v) }))}
          placeholder={DEFAULT_VULN_PORTS}
        />
      </ToolField>
      <ToolField label="Timeout por puerto (s)">
        <ToolNumber value={options.timeoutSec} onChange={(v) => set('timeoutSec', v)} min={1} max={120} />
      </ToolField>
      <ToolField label="Concurrencia" hint="Puertos en paralelo (1-100)">
        <ToolNumber value={options.concurrency} onChange={(v) => set('concurrency', v)} min={1} max={100} />
      </ToolField>
      <ToolField label="Severidad mínima" hint="Filtra los CVEs mostrados y exportados">
        <ToolSelect value={options.minSeverity} onChange={(v) => set('minSeverity', v)} options={MIN_SEVERITY_OPTIONS} />
      </ToolField>
      <ToolSwitch
        checked={options.localOnly}
        onChange={(v) => set('localOnly', v)}
        label="Solo base local"
        hint="No consulta NVD online (más rápido y sin salida a Internet)"
      />
    </ToolAdvanced>
  );

  const renderResult = () => {
    const summary = result.summary || {};
    const counts = summary.vulnerabilities || {};
    const score = summary.riskScore || 0;
    const risk = riskLevel(score);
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
            { label: `Riesgo ${risk.label.toLowerCase()}`, tone: risk.tone === 'success' ? 'success' : risk.tier >= 2 ? 'danger' : 'warning' },
            scanInfo ? { label: scanInfo.useOnline ? 'NVD online' : 'Solo base local', tone: 'neutral', icon: scanInfo.useOnline ? 'Globe' : 'Database' } : null
          ]}
          meta={result.scanTime ? formatDuration(result.scanTime) : null}
        />

        <div className={`nt-vuln-risk ${risk.cls}`}>
          <div className="nt-vuln-risk__score">
            <span className="nt-vuln-risk__caption">Risk score</span>
            <span className="nt-vuln-risk__value">{score}</span>
            <span className="nt-vuln-risk__max">/ 100</span>
          </div>
          <div className="nt-vuln-risk__body">
            <div className="nt-vuln-risk__label">Nivel de riesgo: <strong>{risk.label}</strong></div>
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
            { key: 'critical', label: 'Críticas', cls: 'nt-vuln-sev--critical' },
            { key: 'high', label: 'Altas', cls: 'nt-vuln-sev--high' },
            { key: 'medium', label: 'Medias', cls: 'nt-vuln-sev--medium' },
            { key: 'low', label: 'Bajas', cls: 'nt-vuln-sev--low' }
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
            { label: 'Puertos abiertos', value: `${summary.openPorts || 0}${summary.totalPorts ? ` / ${summary.totalPorts}` : ''}`, tone: 'accent' },
            { label: 'Servicios con versión', value: summary.servicesDetected || 0 },
            { label: 'CVEs detectados', value: allVulns.length, tone: allVulns.length > 0 ? 'danger' : 'success' },
            { label: 'Duración', value: result.scanTime ? formatDuration(result.scanTime) : '—' }
          ]}
        />

        {recommendations.length > 0 ? (
          <ToolSection title="Recomendaciones prioritarias">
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
          title={`Servicios detectados (${ports.length})`}
          actions={(
            <>
              <ToolSegmented
                items={[{ id: 'ports', label: 'Por puerto' }, { id: 'table', label: 'Tabla de CVEs' }]}
                value={view}
                onChange={setView}
              />
              <Button size="sm" variant="ghost" icon="FileJson" title="Exportar CVEs (JSON)" onClick={exportJson}>JSON</Button>
              <Button size="sm" variant="ghost" icon="Download" title="Exportar CVEs (CSV)" onClick={exportCsv} disabled={filteredVulns.length === 0}>CSV</Button>
            </>
          )}
        >
          {options.minSeverity !== 'ALL' && hiddenCount > 0 ? (
            <ToolAlert tone="info">
              {hiddenCount} CVE{hiddenCount > 1 ? 's' : ''} oculto{hiddenCount > 1 ? 's' : ''} por el filtro de severidad mínima
              ({MIN_SEVERITY_OPTIONS.find((o) => o.value === options.minSeverity)?.label.toLowerCase()}).
            </ToolAlert>
          ) : null}

          {ports.length === 0 ? (
            <ToolEmpty icon="ShieldCheck" title="Sin puertos abiertos" description="No se detectaron servicios expuestos en los puertos auditados." />
          ) : view === 'table' ? (
            <ToolTable
              value={filteredVulns}
              columns={tableColumns}
              pageSize={25}
              filter
              emptyText="Sin CVEs que cumplan el filtro."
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
                          <strong>Banner: </strong>
                          {port.banner.length > 150 ? `${port.banner.substring(0, 150)}…` : port.banner}
                        </pre>
                      ) : null}
                      {vulns.length > 0 ? vulns.map((vuln, vidx) => (
                        <div key={`${vuln.cve}-${vidx}`} className={`nt-vuln-item ${sevClass(vuln.severity)}`}>
                          <div className="nt-vuln-item__head">
                            <SeverityPill severity={vuln.severity} />
                            <strong className="nt-vuln-cve">{vuln.cve}</strong>
                            {vuln.score ? <span className="nt-vuln-score">Score: {vuln.score}</span> : null}
                            <span className="nt-vuln-spacer"><ToolBadge>{vuln.source}</ToolBadge></span>
                          </div>
                          <div className="nt-vuln-item__desc">{vuln.description}</div>
                        </div>
                      )) : (
                        <div className="nt-vuln-ok">
                          <Icon name="CircleCheck" size={14} />
                          {(port.vulnerabilities || []).length > 0
                            ? 'Los CVEs de este servicio quedan por debajo de la severidad mínima.'
                            : 'Sin vulnerabilidades conocidas detectadas'}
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
          setOptions((prev) => ({ ...prev, ports, preset: detectPreset(ports) }));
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
          title="Audita servicios y CVEs conocidos"
          description="Introduce un host o IP: se escanean los puertos, se obtienen banners y versiones y se buscan vulnerabilidades conocidas. En opciones avanzadas puedes ajustar puertos, timeout, concurrencia y la severidad mínima."
        />
      ) : null}
      {result ? renderResult() : null}
    </ToolPage>
  );
};

export default HostVulnScanPanel;
