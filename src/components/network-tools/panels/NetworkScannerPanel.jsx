import React, { useEffect, useMemo, useState } from 'react';
import Button from '../../ui/Button';
import Badge from '../../ui/Badge';
import CyberTopologyMap from './CyberTopologyMap';
import { findToolMetadata } from '../toolRegistry';
import { useSyncedJsonArray } from '../../../hooks/useSyncedJsonArray';
import { useNetworkToolHistory } from '../../../hooks/useNetworkToolHistory';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolInput,
  ToolNumber,
  ToolSwitch,
  ToolSelect,
  ToolSegmented,
  ToolResultHead,
  ToolStatGrid,
  ToolSection,
  ToolCard,
  ToolAlert,
  ToolEmpty,
  ToolActions,
  ToolTable,
  ToolRunStatus,
  useToolRun,
  useToolOptions,
  usePersistedState,
  formatDuration
} from '../kit';
import '../../../styles/components/network-tools-connectivity.css';

const DEFAULT_ENRICH_PORTS = '22,80,135,139,443,445,3389,548,5357';

const DEFAULTS = {
  mode: 'quick',
  pingTimeout: 1000,
  concurrency: 50,
  portsToScan: DEFAULT_ENRICH_PORTS,
  nmapEnabled: true,
  netbiosEnabled: true,
  excludeIps: '',
  icmpOnly: false,
  discoveryPorts: '',
  resolveDns: true,
  resolveMac: true,
  osHeuristic: true,
  probePorts: true,
  nmapTimeout: 12
};

const ENRICH_PRESETS = [
  { id: 'default', labelKey: 'common.default', ports: DEFAULT_ENRICH_PORTS },
  { id: 'admin', labelKey: 'net.admin', ports: '22,23,3389,5900,5985,5986,8291' },
  { id: 'web', labelKey: 'common.web', ports: '80,443,8080,8443,8000,8888' }
];

const ipToInt = (ip) => String(ip || '').split('.').reduce((acc, part) => acc * 256 + (Number(part) || 0), 0);

const portsOf = (host) => (Array.isArray(host.openPorts)
  ? host.openPorts.map((p) => (p && typeof p === 'object' ? p.port : p)).filter((p) => p != null)
  : []);

/** Solo se envían los parámetros que cambian el comportamiento respecto al actual. */
const buildPayload = (subnet, o) => {
  const quick = o.mode === 'quick';
  const payload = {
    subnet,
    mode: quick ? 'quick' : 'full',
    timeout: quick ? 400 : (o.pingTimeout || DEFAULTS.pingTimeout)
  };
  if (quick) {
    // En modo rápido, los valores propios del backend solo se sustituyen si se modifican.
    if (o.pingTimeout && o.pingTimeout !== DEFAULTS.pingTimeout) {
      payload.pingTimeout = o.pingTimeout;
      payload.timeout = o.pingTimeout;
    }
    if (o.concurrency && o.concurrency !== DEFAULTS.concurrency) payload.concurrency = o.concurrency;
  } else {
    payload.pingTimeout = o.pingTimeout || DEFAULTS.pingTimeout;
    payload.concurrency = o.concurrency || DEFAULTS.concurrency;
    payload.portsToScan = o.portsToScan;
    payload.nmapEnabled = !!o.nmapEnabled;
    payload.netbiosEnabled = !!o.netbiosEnabled;
    payload.osHeuristic = o.osHeuristic !== false;
    payload.probePorts = o.probePorts !== false;
    payload.nmapTimeout = o.nmapTimeout || DEFAULTS.nmapTimeout;
  }
  payload.resolveDns = o.resolveDns !== false;
  payload.resolveMac = o.resolveMac !== false;
  const discovery = String(o.discoveryPorts || '').trim();
  if (discovery) payload.discoveryPorts = discovery;
  const exclude = String(o.excludeIps || '').trim();
  if (exclude) payload.excludeIps = exclude;
  if (o.icmpOnly) payload.icmpOnly = true;
  return payload;
};

const pickOptions = (o) => Object.keys(DEFAULTS).reduce((acc, key) => {
  acc[key] = o[key];
  return acc;
}, {});

const detectSubnet = async () => {
  const ipc = window?.electron?.ipcRenderer;
  if (!ipc) return null;
  const response = await ipc.invoke('network-tools:get-interfaces');
  const list = Array.isArray(response) ? response : (response?.interfaces || []);
  const active = list.find((i) => !i.internal && (i.family === 'IPv4' || i.family === 4) && i.address);
  if (!active) return null;
  const parts = active.address.split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.0/24` : null;
};

const NetworkScannerPanel = ({ isMobile = false }) => {
  const { t, locale } = useTranslation('tools');
  const tool = findToolMetadata('network-scan');
  const history = useNetworkToolHistory('network-scan');
  const run = useToolRun({ tool: 'network-scan', channel: 'network-tools:network-scan', history });
  const { options, set, reset, changed } = useToolOptions('network-scan', DEFAULTS);
  const [view, setView] = usePersistedState('network-scan:view', 'cyber');
  const [subnet, setSubnet] = useState('');
  const [formError, setFormError] = useState(null);

  // Escaneos guardados
  const [isSaving, setIsSaving] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [savedScans, setSavedScans] = useSyncedJsonArray('nodeterm_saved_network_scans');
  const [viewingSaved, setViewingSaved] = useState(null);

  const hostColumns = useMemo(() => [
    { field: 'ip', header: 'IP', width: '140px', sortable: true, mono: true },
    { field: 'hostname', header: t('net.hostname'), sortable: true, exportValue: (r) => r.hostname || r.netbiosName || '', body: (r) => r.hostname || r.netbiosName || '—' },
    { field: 'mac', header: 'MAC', width: '150px', mono: true, body: (r) => r.mac || '—' },
    { field: 'vendor', header: t('net.vendor'), body: (r) => r.vendor || '—' },
    { field: 'os', header: t('net.system'), body: (r) => r.os || '—' },
    { field: 'openPorts', header: t('net.ports'), exportValue: (r) => portsOf(r).join(' '), body: (r) => (portsOf(r).length ? portsOf(r).join(', ') : '—') },
    { field: 'responseTime', header: t('net.response'), width: '110px', sortable: true, exportValue: (r) => r.responseTime ?? '', body: (r) => (r.responseTime != null ? `${r.responseTime} ms` : '—') }
  ], [t, locale]);

  // Subred por defecto a partir de la interfaz activa.
  useEffect(() => {
    let cancelled = false;
    detectSubnet()
      .then((detected) => { if (detected && !cancelled) setSubnet((prev) => prev || detected); })
      .catch((err) => console.warn('Error detecting default subnet:', err));
    return () => { cancelled = true; };
  }, []);

  const execute = async (overrides) => {
    const target = String(overrides?.subnet ?? subnet).trim();
    if (overrides?.subnet != null) setSubnet(target);
    if (!target) {
      setFormError(t('net.needSubnet'));
      return;
    }
    setFormError(null);
    setViewingSaved(null);
    setIsSaving(false);
    const opts = overrides ? { ...options, ...overrides } : options;

    await run.execute(buildPayload(target, opts), {
      target,
      historyParams: { subnet: target, ...pickOptions(opts) },
      summary: (r) => t('net.summary', { count: r.hosts?.length || 0, mode: opts.mode === 'quick' ? t('net.quick') : t('net.full') }),
      isError: (r) => !r || r.success === false || !Array.isArray(r.hosts),
      errorMessage: (r) => r?.error || t('net.noData')
    });
  };

  const autoDetectAndScan = async () => {
    let detected = null;
    try { detected = await detectSubnet(); } catch (err) { console.error(err); }
    setView('cyber');
    await execute({ subnet: detected || subnet, mode: 'quick' });
  };

  const result = run.result;
  const showCyber = view === 'cyber' && (!!result || run.running);

  const hosts = useMemo(
    () => (result?.hosts ? [...result.hosts].sort((a, b) => ipToInt(a.ip) - ipToInt(b.ip)) : []),
    [result]
  );

  const liveOutput = useMemo(() => {
    const text = run.logs.join('\n');
    if (run.running && run.percent != null && !/\d+\.\d+%/.test(text)) return `${text}\n${run.percent.toFixed(1)}%`;
    return text;
  }, [run.logs, run.percent, run.running]);

  const liveHostCount = useMemo(
    () => (run.running ? run.logs.filter((line) => /ACTIVO/.test(line)).length : 0),
    [run.running, run.logs]
  );

  const handleSaveScan = () => {
    if (!saveName.trim() || !result) return;
    setSavedScans((prev) => [{
      id: Date.now().toString(),
      name: saveName.trim(),
      subnet: subnet.trim() || result.subnet,
      lastResult: result,
      createdAt: new Date().toISOString()
    }, ...prev]);
    setIsSaving(false);
    setSaveName('');
  };

  const handleDeleteSaved = (id) => {
    setSavedScans((prev) => prev.filter((s) => s.id !== id));
    if (viewingSaved?.id === id) {
      setViewingSaved(null);
      run.reset();
    }
  };

  const handleLoadScan = (scan) => {
    setViewingSaved(scan);
    setSubnet(scan.subnet || '');
    setFormError(null);
    run.reset();
    run.setResult(scan.lastResult);
  };

  const closeResult = () => {
    run.reset();
    setViewingSaved(null);
    setIsSaving(false);
    setFormError(null);
  };

  const quick = options.mode === 'quick';

  const query = (
    <ToolQueryBar
      onRun={() => execute()}
      running={run.running}
      runLabel={quick ? t('kit.scan') : t('net.fullScan')}
      runningLabel={t('port.scanning')}
      runIcon={quick ? 'Zap' : 'Search'}
      extra={(
        <Button
          variant="secondary"
          icon="Radar"
          onClick={autoDetectAndScan}
          disabled={run.running}
          title={t('net.cyberHint')}
        >
          Cyber
        </Button>
      )}
    >
      <ToolField label={t('net.subnet')} grow>
        <ToolInput
          mono
          value={subnet}
          onChange={(v) => { setSubnet(v); setFormError(null); }}
          placeholder="192.168.1.0/24"
          error={!!formError}
        />
      </ToolField>
      <div className="nt-conn-group">
        <span className="nt-field__label">{t('common.mode')}</span>
        <ToolSegmented
          items={[
            { id: 'quick', label: t('net.quickMode'), icon: 'Zap' },
            { id: 'full', label: t('net.fullMode'), icon: 'Search' }
          ]}
          value={options.mode}
          onChange={(v) => set('mode', v)}
        />
      </div>
      <div className="nt-conn-group">
        <span className="nt-field__label">{t('common.view')}</span>
        <ToolSegmented
          items={[
            { id: 'cyber', label: 'Cyber', icon: 'Radar' },
            { id: 'classic', label: t('net.classic'), icon: 'Table2' }
          ]}
          value={view}
          onChange={setView}
        />
      </div>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="network-scan" changed={changed} onReset={reset}>
      <ToolField label={t('net.pingTimeout')} hint={quick ? t('net.quickIfChanged') : t('net.waitHost')}>
        <ToolNumber value={options.pingTimeout} onChange={(v) => set('pingTimeout', v)} min={100} max={10000} step={100} />
      </ToolField>
      <ToolField label={t('net.concurrency')} hint={quick ? t('net.quickIfChanged') : t('net.parallelHosts')}>
        <ToolNumber value={options.concurrency} onChange={(v) => set('concurrency', v)} min={1} max={500} />
      </ToolField>
      <ToolField label={t('net.discoveryPorts')} wide hint={options.icmpOnly ? t('net.icmpOnlyOff') : t('net.discoveryHint')}>
        <ToolInput mono value={options.discoveryPorts || ''} onChange={(v) => set('discoveryPorts', v)} placeholder="80,443,22" disabled={options.icmpOnly} />
      </ToolField>
      <ToolField label={t('net.probePorts')} wide hint={t('net.probePortsHint')}>
        <ToolSelect
          value={ENRICH_PRESETS.find((p) => p.ports === String(options.portsToScan || '').trim())?.id || 'custom'}
          onChange={(id) => {
            const preset = ENRICH_PRESETS.find((p) => p.id === id);
            if (preset) set('portsToScan', preset.ports);
          }}
          disabled={quick}
          options={[...ENRICH_PRESETS.map((p) => ({ label: t(p.labelKey), value: p.id })), { label: t('common.custom'), value: 'custom' }]}
        />
      </ToolField>
      <ToolField label={t('net.enrichList')} wide hint={t('net.enrichHint')}>
        <ToolInput mono value={options.portsToScan} onChange={(v) => set('portsToScan', v)} disabled={quick || options.probePorts === false} />
      </ToolField>
      <ToolField label={t('net.exclude')} wide hint={t('net.excludeHint')}>
        <ToolInput mono value={options.excludeIps} onChange={(v) => set('excludeIps', v)} placeholder={t('net.none')} />
      </ToolField>
      <ToolField label={t('net.nmapTimeout')} hint={quick || !options.nmapEnabled ? t('net.nmapTimeoutHint') : t('net.nmapTimeoutRange')}>
        <ToolNumber value={options.nmapTimeout} onChange={(v) => set('nmapTimeout', v)} min={5} max={30} disabled={quick || !options.nmapEnabled} />
      </ToolField>
      <ToolSwitch
        checked={options.icmpOnly}
        onChange={(v) => set('icmpOnly', v)}
        label={t('net.icmpOnly')}
        hint={t('net.icmpOnlyHint')}
      />
      <ToolSwitch
        checked={options.resolveDns !== false}
        onChange={(v) => set('resolveDns', v)}
        label={t('net.reverseDns')}
        hint={t('net.reverseDnsHint')}
      />
      <ToolSwitch
        checked={options.resolveMac !== false}
        onChange={(v) => set('resolveMac', v)}
        label={t('net.neighbors')}
        hint={t('net.neighborsHint')}
      />
      <ToolSwitch
        checked={options.probePorts !== false}
        onChange={(v) => set('probePorts', v)}
        label={t('net.probeOpen')}
        hint={quick ? t('net.fullOnly') : t('net.enrichPorts')}
        disabled={quick}
      />
      <ToolSwitch
        checked={options.osHeuristic !== false}
        onChange={(v) => set('osHeuristic', v)}
        label={t('net.osHeuristic')}
        hint={quick ? t('net.fullOnly') : t('net.osHeuristicHint')}
        disabled={quick}
      />
      <ToolSwitch
        checked={options.nmapEnabled}
        onChange={(v) => set('nmapEnabled', v)}
        label={t('net.useNmap')}
        hint={quick ? t('net.fullOnly') : t('net.nmapHint')}
        disabled={quick}
      />
      <ToolSwitch
        checked={options.netbiosEnabled}
        onChange={(v) => set('netbiosEnabled', v)}
        label={t('net.netbios')}
        hint={quick ? t('net.fullOnly') : t('net.netbiosHint')}
        disabled={quick}
      />
    </ToolAdvanced>
  );

  const actions = (
    <>
      {result ? (
        <Button
          variant="ghost"
          size="sm"
          icon="Save"
          iconOnly={isMobile}
          title={t('net.saveScan')}
          disabled={run.running}
          onClick={() => { setSaveName(''); setIsSaving(true); }}
        >
          {t('kit.save')}
        </Button>
      ) : null}
      {result && savedScans.length > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          icon="FolderOpen"
          iconOnly={isMobile}
          title={t('net.savedScans')}
          onClick={closeResult}
        >
          {t('net.saved')}
        </Button>
      ) : null}
      {result ? <ToolActions data={result} onClear={closeResult} /> : null}
    </>
  );

  const savedDate = viewingSaved
    ? new Date(viewingSaved.lastResult?.timestamp || viewingSaved.createdAt).toLocaleString()
    : '';

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setSubnet(entry.params?.subnet || entry.target);
        setFormError(null);
        setViewingSaved(null);
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => execute(entry.params)}
      actions={actions}
      query={query}
      advanced={advanced}
      run={showCyber ? null : run}
      runLabel={subnet.trim()}
      error={formError || run.error}
    >
      {showCyber ? <ToolRunStatus run={run} label={subnet.trim()} showLog={false} /> : null}

      {viewingSaved && result ? (
        <ToolAlert tone="info" onClose={closeResult}>
          {t('net.savedResults', { name: viewingSaved.name, date: savedDate })}
        </ToolAlert>
      ) : null}

      {isSaving && result ? (
        <ToolCard>
          <div className="nt-conn-save">
            <ToolField label={t('net.scanName')}>
              <ToolInput
                value={saveName}
                onChange={setSaveName}
                onEnter={handleSaveScan}
                placeholder={t('net.scanNamePh')}
                autoFocus
              />
            </ToolField>
            <div className="nt-conn-save__actions">
              <Button variant="primary" icon="Check" onClick={handleSaveScan} disabled={!saveName.trim()}>{t('kit.save')}</Button>
              <Button variant="ghost" icon="X" onClick={() => setIsSaving(false)}>{t('kit.cancel')}</Button>
            </div>
          </div>
        </ToolCard>
      ) : null}

      {showCyber ? (
        <div className="nt-conn-bleed">
          <CyberTopologyMap
            result={result}
            liveOutput={liveOutput}
            isScanning={run.running}
            networkScanSubnet={subnet}
            isMobile={isMobile}
            viewingSavedScan={viewingSaved}
          />
        </div>
      ) : null}

      {!showCyber && run.running && liveHostCount > 0 ? (
        <ToolStatGrid items={[{ label: t('net.liveHosts'), value: liveHostCount, tone: 'success' }]} />
      ) : null}

      {!showCyber && result ? (
        <>
          <ToolResultHead
            icon="Radar"
            tone="accent"
            title={t('net.network', { subnet: result.subnet })}
            badges={[
              { label: result.scanMode === 'quick' ? t('net.quickScan') : t('net.fullScan'), tone: result.scanMode === 'quick' ? 'accent' : 'warning' },
              { label: t('net.hostsFound', { count: hosts.length }), tone: 'success' }
            ]}
            meta={result.scanTime !== undefined ? formatDuration(result.scanTime) : null}
          />
          {hosts.length > 0 ? (
            <>
              <ToolStatGrid
                items={[
                  { label: t('net.activeHosts'), value: hosts.length, tone: 'success' },
                  { label: t('net.withName'), value: hosts.filter((h) => h.hostname || h.netbiosName).length },
                  { label: t('net.withMac'), value: hosts.filter((h) => h.mac).length },
                  { label: t('net.withPorts'), value: hosts.filter((h) => portsOf(h).length > 0).length }
                ]}
              />
              <ToolSection title={t('ssl.hosts')}>
                <ToolTable
                  value={hosts}
                  columns={hostColumns}
                  dataKey="ip"
                  filter
                  exportName={`network-scan-${String(result.subnet || subnet).replace(/[^\w.-]+/g, '_')}`}
                  pageSize={50}
                />
              </ToolSection>
            </>
          ) : (
            <ToolAlert tone="info">{t('net.noHosts')}</ToolAlert>
          )}
        </>
      ) : null}

      {!result && !run.running ? (
        <>
          {savedScans.length > 0 ? (
            <ToolSection title={t('net.savedTitle')}>
              <div className="nt-item-grid">
                {savedScans.map((scan) => (
                  <div className="nt-item" key={scan.id}>
                    <div className="nt-conn-item-head">
                      <span className="nt-conn-item-title" title={scan.name}>{scan.name}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        icon="Trash2"
                        title={t('net.deleteSaved')}
                        onClick={() => handleDeleteSaved(scan.id)}
                      />
                    </div>
                    <div className="nt-conn-item-meta">
                      <span>{t('net.subnetLabel')} <code>{scan.subnet}</code></span>
                      <span>{t('net.hostsDetected', { count: scan.lastResult?.hosts?.length || 0 })}</span>
                      <span>{t('net.dateLabel', { date: new Date(scan.createdAt).toLocaleDateString() })}</span>
                    </div>
                    <div>
                      <Badge variant={scan.lastResult?.scanMode === 'quick' ? 'accent' : 'warning'}>
                        {scan.lastResult?.scanMode === 'quick' ? t('net.quickMode') : t('net.fullMode')}
                      </Badge>
                    </div>
                    <Button variant="secondary" size="sm" icon="ExternalLink" onClick={() => handleLoadScan(scan)}>
                      {t('net.viewResults')}
                    </Button>
                  </div>
                ))}
              </div>
            </ToolSection>
          ) : (
            <ToolEmpty
              icon="Radar"
              title={t('net.emptyTitle')}
              description={t('net.emptyDesc')}
            />
          )}
        </>
      ) : null}
    </ToolPage>
  );
};

export default NetworkScannerPanel;
