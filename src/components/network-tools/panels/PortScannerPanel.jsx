import React, { useMemo, useState } from 'react';
import Badge from '../../ui/Badge';
import { findToolMetadata } from '../toolRegistry';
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
  ToolSegmented,
  ToolResultHead,
  ToolStatGrid,
  ToolSection,
  ToolAlert,
  ToolEmpty,
  ToolActions,
  ToolTable,
  useToolRun,
  useToolOptions,
  formatDuration
} from '../kit';
import '../../../styles/components/network-tools-connectivity.css';

const DEFAULT_PORTS = '21,22,23,25,53,80,110,143,443,993,995,3306,3389,5432,8080';

const TOP_100 = '7,9,13,21,22,23,25,26,37,53,79,80,81,88,106,110,111,113,119,135,139,143,144,179,199,389,427,443,444,445,465,513,514,515,543,544,548,554,587,631,646,873,990,993,995,1025,1026,1027,1028,1029,1110,1433,1720,1723,1755,1900,2000,2001,2049,2121,2717,3000,3128,3306,3389,3986,4899,5000,5009,5051,5060,5101,5190,5357,5432,5631,5666,5800,5900,6000,6001,6646,7070,8000,8008,8009,8080,8081,8443,8888,9100,9999,10000,32768,49152,49153,49154,49155,49156,49157';
const TOP_1000 = '1-1024,1433,1521,1723,2049,2375,3000,3306,3389,5000,5432,5601,5900,5985,6379,8000,8080,8443,8888,9000,9090,9200,27017';

const PRESETS = [
  { id: 'default', labelKey: 'port.commonDefault', ports: DEFAULT_PORTS },
  { id: 'top100', label: 'Top 100', ports: TOP_100 },
  { id: 'top1000', label: 'Top 1000', ports: TOP_1000 },
  { id: 'web', labelKey: 'common.web', ports: '80,81,443,591,2082,2083,2086,2087,3000,3128,4443,5000,7001,8000,8008,8080,8081,8088,8443,8888,9000,9090' },
  { id: 'db', labelKey: 'common.databases', ports: '1433,1434,1521,2483,3306,5432,5984,6379,7000,7474,8086,9042,9200,9300,11211,27017,27018,28015,50000' },
  { id: 'remote', labelKey: 'common.remoteAdmin', ports: '22,23,992,2222,3389,4899,5900,5901,5938,5985,5986,8291,10000' },
  { id: 'all', labelKey: 'port.allPorts', ports: '1-65535' }
];

const DEFAULTS = {
  timeout: 2000,
  concurrency: 100,
  grabBanner: false,
  includeClosed: false,
  delayMs: 0,
  bannerTimeout: 2000,
  tlsProbe: false,
  ipVersion: 'auto',
  localAddress: ''
};

const STATE_META = {
  open: { variant: 'success', labelKey: 'port.open' },
  closed: { variant: 'neutral', labelKey: 'port.closed' },
  filtered: { variant: 'warning', labelKey: 'port.filtered' }
};

/** Cuenta los puertos únicos de una especificación "22,80,1-1024". */
const countPorts = (spec) => {
  const seen = new Set();
  String(spec || '').split(',').forEach((raw) => {
    const token = raw.trim();
    if (!token) return;
    const range = token.match(/^(\d{1,5})\s*-\s*(\d{1,5})$/);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      if (a >= 1 && b <= 65535 && a <= b) for (let p = a; p <= b; p += 1) seen.add(p);
    } else if (/^\d{1,5}$/.test(token)) {
      const p = Number(token);
      if (p >= 1 && p <= 65535) seen.add(p);
    }
  });
  return seen.size;
};

const buildPayload = (host, ports, o) => {
  const payload = { host, ports, timeout: o.timeout || DEFAULTS.timeout };
  if (o.concurrency && o.concurrency !== DEFAULTS.concurrency) payload.concurrency = o.concurrency;
  if (o.grabBanner) payload.grabBanner = true;
  if (o.includeClosed) payload.includeClosed = true;
  if (o.delayMs) payload.delayMs = o.delayMs;
  if (o.bannerTimeout && o.bannerTimeout !== DEFAULTS.bannerTimeout) payload.bannerTimeout = o.bannerTimeout;
  if (o.tlsProbe) payload.tlsProbe = true;
  if (o.ipVersion && o.ipVersion !== 'auto') payload.ipVersion = Number(o.ipVersion);
  if (o.localAddress) payload.localAddress = String(o.localAddress).trim();
  return payload;
};

const pickOptions = (o) => Object.keys(DEFAULTS).reduce((acc, key) => {
  acc[key] = o[key];
  return acc;
}, {});

/** Normaliza la respuesta (nueva `allPorts` o la antigua `openPorts`) a filas de tabla. */
const buildRows = (r) => {
  if (!r) return { rows: [], hasAll: false };
  const banners = {};
  const tlsByPort = {};
  (r.openPorts || []).forEach((p) => {
    if (p.banner) banners[p.port] = p.banner;
    if (p.tls) tlsByPort[p.port] = p.tls;
  });
  if (Array.isArray(r.allPorts)) {
    const rows = r.allPorts
      .map((p) => ({
        port: p.port,
        service: p.service || '',
        state: p.state || 'open',
        banner: p.banner ?? banners[p.port] ?? '',
        tls: p.tls || tlsByPort[p.port] || null
      }))
      .sort((a, b) => a.port - b.port);
    return { rows, hasAll: true };
  }
  const rows = (r.openPorts || [])
    .map((p) => ({ port: p.port, service: p.service || '', state: 'open', banner: p.banner || '', tls: p.tls || null }))
    .sort((a, b) => a.port - b.port);
  return { rows, hasAll: false };
};

const PortScannerPanel = ({ isMobile = false }) => {
  const { t, locale } = useTranslation('tools');
  const tool = findToolMetadata('port-scan');
  const history = useNetworkToolHistory('port-scan');
  const run = useToolRun({ tool: 'port-scan', channel: 'network-tools:port-scan', history });
  const { options, set, reset, changed } = useToolOptions('port-scan', DEFAULTS);
  const [host, setHost] = useState('');
  const [ports, setPorts] = useState(DEFAULT_PORTS);
  const [formError, setFormError] = useState(null);
  const [hostError, setHostError] = useState(false);
  const [stateFilter, setStateFilter] = useState('open');

  const stateLabel = (state) => (STATE_META[state] ? t(STATE_META[state].labelKey) : state);

  const execute = async (overrides) => {
    const target = String(overrides?.host ?? host).trim();
    const portSpec = String(overrides?.ports ?? ports).trim() || DEFAULT_PORTS;
    if (overrides?.host != null) setHost(target);
    if (overrides?.ports != null) setPorts(portSpec);
    if (!target) {
      setHostError(true);
      setFormError(t('common.needHost'));
      return;
    }
    if (countPorts(portSpec) === 0) {
      setFormError(t('port.invalidList'));
      return;
    }
    setHostError(false);
    setFormError(null);
    setStateFilter('open');
    const opts = overrides ? { ...options, ...overrides } : options;

    await run.execute(buildPayload(target, portSpec, opts), {
      target,
      historyParams: { host: target, ports: portSpec, ...pickOptions(opts) },
      summary: (r) => t('port.openCount', { count: r.openPorts?.length || 0 }),
      isError: (r) => !r || r.success === false
    });
  };

  const result = run.result;
  const { rows, hasAll } = useMemo(() => buildRows(result), [result]);
  const counts = useMemo(() => ({
    open: result?.openPorts?.length || 0,
    closed: result?.closedCount ?? result?.closedPorts?.length ?? null,
    filtered: result?.filteredCount ?? result?.filteredPorts?.length ?? null,
    total: result?.totalScanned ?? result?.totalPorts ?? null
  }), [result]);

  const shown = stateFilter === 'all' ? rows : rows.filter((r) => r.state === stateFilter);
  const hasBanner = rows.some((r) => r.banner);
  const hasTls = rows.some((r) => r.tls);

  const columns = useMemo(() => {
    const cols = [
      { field: 'port', header: t('common.port'), width: '110px', sortable: true, mono: true }
    ];
    if (hasAll) {
      cols.push({
        field: 'state',
        header: t('common.status'),
        width: '120px',
        sortable: true,
        exportValue: (r) => stateLabel(r.state),
        body: (r) => <Badge variant={STATE_META[r.state]?.variant || 'neutral'}>{stateLabel(r.state)}</Badge>
      });
    }
    cols.push({ field: 'service', header: t('common.service'), sortable: true, body: (r) => r.service || '—' });
    if (hasBanner) {
      cols.push({
        field: 'banner',
        header: t('common.banner'),
        body: (r) => (r.banner ? <span className="nt-conn-banner" title={r.banner}>{r.banner}</span> : '—')
      });
    }
    if (hasTls) {
      cols.push({
        field: 'tls',
        header: 'TLS',
        exportValue: (r) => (r.tls ? `${r.tls.protocol || ''} ${r.tls.issuer || ''}`.trim() : ''),
        body: (r) => (r.tls ? `${r.tls.protocol || 'TLS'}${r.tls.issuer ? ` · ${r.tls.issuer}` : ''}` : '—')
      });
    }
    return cols;
  }, [hasAll, hasBanner, hasTls, t, locale]);

  const presetValue = PRESETS.find((p) => p.ports === ports.trim())?.id || 'custom';
  const portCount = countPorts(ports);
  const portHint = portCount === 0
    ? t('port.formatHint')
    : `${portCount === 1 ? t('port.countHint', { count: portCount }) : t('port.countHintPlural', { count: portCount })}${portCount > 5000 ? t('port.mayTake') : ''}`;

  const clear = () => { run.reset(); setFormError(null); };

  const query = (
    <ToolQueryBar onRun={() => execute()} running={run.running} runLabel={t('kit.scan')} runningLabel={t('port.scanning')} runIcon="Search">
      <ToolField label={t('common.hostOrIp')} grow>
        <ToolInput
          value={host}
          onChange={(v) => { setHost(v); setHostError(false); setFormError(null); }}
          placeholder={t('common.exampleHost')}
          error={hostError}
          autoFocus
        />
      </ToolField>
      <ToolField label={t('port.preset')} width="200px">
        <ToolSelect
          value={presetValue}
          onChange={(id) => {
            const preset = PRESETS.find((p) => p.id === id);
            if (preset) { setPorts(preset.ports); setFormError(null); }
          }}
          options={[...PRESETS.map((p) => ({ label: p.labelKey ? t(p.labelKey) : p.label, value: p.id })), { label: t('common.custom'), value: 'custom' }]}
        />
      </ToolField>
      <ToolField label={t('port.ports')} grow hint={portHint}>
        <ToolInput
          mono
          value={ports}
          onChange={(v) => { setPorts(v); setFormError(null); }}
          placeholder={t('port.portsPh')}
          error={portCount === 0}
        />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="port-scan" changed={changed} onReset={reset}>
      <ToolField label={t('port.timeoutPort')} hint={t('port.timeoutHint')}>
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v)} min={100} max={30000} step={100} />
      </ToolField>
      <ToolField label={t('net.concurrency')} hint={t('port.concurrency')}>
        <ToolNumber value={options.concurrency} onChange={(v) => set('concurrency', v)} min={1} max={500} />
      </ToolField>
      <ToolField label={t('port.delay')} hint={t('port.delayHint')}>
        <ToolNumber value={options.delayMs} onChange={(v) => set('delayMs', v)} min={0} max={1000} step={50} />
      </ToolField>
      <ToolField label={t('port.bannerTimeout')} hint={t('port.bannerTimeoutHint')}>
        <ToolNumber value={options.bannerTimeout} onChange={(v) => set('bannerTimeout', v)} min={200} max={10000} step={100} />
      </ToolField>
      <ToolField label={t('common.ipFamily')}>
        <ToolSelect
          value={options.ipVersion}
          onChange={(v) => set('ipVersion', v)}
          options={[
            { label: t('common.autoF'), value: 'auto' },
            { label: t('common.ipv4Only'), value: '4' },
            { label: t('common.ipv6Only'), value: '6' }
          ]}
        />
      </ToolField>
      <ToolField label={t('common.localAddress')} wide hint={t('port.localHint')}>
        <ToolInput value={options.localAddress || ''} onChange={(v) => set('localAddress', v)} placeholder="192.168.1.10" />
      </ToolField>
      <ToolSwitch
        checked={options.grabBanner}
        onChange={(v) => set('grabBanner', v)}
        label={t('port.grabBanner')}
        hint={t('port.grabBannerHint')}
      />
      <ToolSwitch
        checked={options.tlsProbe}
        onChange={(v) => set('tlsProbe', v)}
        label={t('port.tlsProbe')}
        hint={t('port.tlsProbeHint')}
      />
      <ToolSwitch
        checked={options.includeClosed}
        onChange={(v) => set('includeClosed', v)}
        label={t('port.includeClosed')}
        hint={t('port.includeClosedHint')}
      />
    </ToolAdvanced>
  );

  const filterItems = [
    { id: 'open', label: t('port.openTab', { count: counts.open }) },
    ...(hasAll ? [
      { id: 'closed', label: t('port.closedTab', { count: rows.filter((r) => r.state === 'closed').length }) },
      { id: 'filtered', label: t('port.filteredTab', { count: rows.filter((r) => r.state === 'filtered').length }) },
      { id: 'all', label: t('port.allTab', { count: rows.length }) }
    ] : [])
  ];

  const showEmpty = !result && !run.running && run.status !== 'error';

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setHost(entry.params?.host || entry.target);
        if (entry.params?.ports) setPorts(entry.params.ports);
        setFormError(null);
        setHostError(false);
        setStateFilter('open');
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => execute(entry.params)}
      actions={result ? <ToolActions data={result} onClear={clear} /> : null}
      query={query}
      advanced={advanced}
      run={run}
      runLabel={host.trim()}
      error={formError}
    >
      {showEmpty ? (
        <ToolEmpty
          icon="LayoutGrid"
          title={t('port.emptyTitle')}
          description={t('port.emptyDesc')}
        />
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon="LayoutGrid"
            tone="accent"
            title={t('port.resultTitle', { host: result.host || host })}
            badges={[{ label: t('port.openCount', { count: counts.open }), tone: counts.open > 0 ? 'success' : 'neutral' }]}
            meta={result.scanTime !== undefined ? formatDuration(result.scanTime) : null}
          />
          <ToolStatGrid
            items={[
              { label: t('port.scanned'), value: counts.total },
              { label: t('port.opened'), value: counts.open, tone: counts.open > 0 ? 'success' : undefined },
              { label: t('port.closedPlural'), value: counts.closed },
              { label: t('port.filteredPlural'), value: counts.filtered, tone: counts.filtered ? 'warning' : undefined }
            ]}
          />

          <ToolSection
            title={t('port.ports')}
            actions={filterItems.length > 1 ? (
              <ToolSegmented items={filterItems} value={stateFilter} onChange={setStateFilter} />
            ) : null}
          >
            {shown.length > 0 ? (
              <ToolTable
                value={shown}
                columns={columns}
                dataKey="port"
                filter
                exportName={`port-scan-${result.host || host}`}
                pageSize={100}
              />
            ) : (
              <ToolAlert tone="info">
                {stateFilter === 'open' ? t('port.noneOpen') : t('port.noneState')}
              </ToolAlert>
            )}
          </ToolSection>
        </>
      ) : null}
    </ToolPage>
  );
};

export default PortScannerPanel;
