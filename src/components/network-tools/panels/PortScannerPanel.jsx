import React, { useMemo, useState } from 'react';
import Badge from '../../ui/Badge';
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
  { id: 'default', label: 'Comunes (por defecto)', ports: DEFAULT_PORTS },
  { id: 'top100', label: 'Top 100', ports: TOP_100 },
  { id: 'top1000', label: 'Top 1000', ports: TOP_1000 },
  { id: 'web', label: 'Web', ports: '80,81,443,591,2082,2083,2086,2087,3000,3128,4443,5000,7001,8000,8008,8080,8081,8088,8443,8888,9000,9090' },
  { id: 'db', label: 'Bases de datos', ports: '1433,1434,1521,2483,3306,5432,5984,6379,7000,7474,8086,9042,9200,9300,11211,27017,27018,28015,50000' },
  { id: 'remote', label: 'Remoto / administración', ports: '22,23,992,2222,3389,4899,5900,5901,5938,5985,5986,8291,10000' },
  { id: 'all', label: 'Todos (1-65535)', ports: '1-65535' }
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
  open: { variant: 'success', label: 'Abierto' },
  closed: { variant: 'neutral', label: 'Cerrado' },
  filtered: { variant: 'warning', label: 'Filtrado' }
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
  const tool = findToolMetadata('port-scan');
  const history = useNetworkToolHistory('port-scan');
  const run = useToolRun({ tool: 'port-scan', channel: 'network-tools:port-scan', history });
  const { options, set, reset, changed } = useToolOptions('port-scan', DEFAULTS);
  const [host, setHost] = useState('');
  const [ports, setPorts] = useState(DEFAULT_PORTS);
  const [formError, setFormError] = useState(null);
  const [hostError, setHostError] = useState(false);
  const [stateFilter, setStateFilter] = useState('open');

  const execute = async (overrides) => {
    const target = String(overrides?.host ?? host).trim();
    const portSpec = String(overrides?.ports ?? ports).trim() || DEFAULT_PORTS;
    if (overrides?.host != null) setHost(target);
    if (overrides?.ports != null) setPorts(portSpec);
    if (!target) {
      setHostError(true);
      setFormError('Por favor, introduce un host o dirección IP.');
      return;
    }
    if (countPorts(portSpec) === 0) {
      setFormError('La lista de puertos no es válida. Ejemplo: 22,80,443 o 1-1024.');
      return;
    }
    setHostError(false);
    setFormError(null);
    setStateFilter('open');
    const opts = overrides ? { ...options, ...overrides } : options;

    await run.execute(buildPayload(target, portSpec, opts), {
      target,
      historyParams: { host: target, ports: portSpec, ...pickOptions(opts) },
      summary: (r) => `${r.openPorts?.length || 0} abiertos`,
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
      { field: 'port', header: 'Puerto', width: '110px', sortable: true, mono: true }
    ];
    if (hasAll) {
      cols.push({
        field: 'state',
        header: 'Estado',
        width: '120px',
        sortable: true,
        exportValue: (r) => STATE_META[r.state]?.label || r.state,
        body: (r) => <Badge variant={STATE_META[r.state]?.variant || 'neutral'}>{STATE_META[r.state]?.label || r.state}</Badge>
      });
    }
    cols.push({ field: 'service', header: 'Servicio', sortable: true, body: (r) => r.service || '—' });
    if (hasBanner) {
      cols.push({
        field: 'banner',
        header: 'Banner',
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
  }, [hasAll, hasBanner, hasTls]);

  const presetValue = PRESETS.find((p) => p.ports === ports.trim())?.id || 'custom';
  const portCount = countPorts(ports);
  const portHint = portCount === 0
    ? 'Formato: 22,80,443 o 1-1024'
    : `${portCount} puerto${portCount === 1 ? '' : 's'}${portCount > 5000 ? ' · puede tardar' : ''}`;

  const clear = () => { run.reset(); setFormError(null); };

  const query = (
    <ToolQueryBar onRun={() => execute()} running={run.running} runLabel="Escanear" runningLabel="Escaneando…" runIcon="Search">
      <ToolField label="Host o IP" grow>
        <ToolInput
          value={host}
          onChange={(v) => { setHost(v); setHostError(false); setFormError(null); }}
          placeholder="ejemplo.com o 192.168.1.1"
          error={hostError}
          autoFocus
        />
      </ToolField>
      <ToolField label="Preset" width="200px">
        <ToolSelect
          value={presetValue}
          onChange={(id) => {
            const preset = PRESETS.find((p) => p.id === id);
            if (preset) { setPorts(preset.ports); setFormError(null); }
          }}
          options={[...PRESETS.map((p) => ({ label: p.label, value: p.id })), { label: 'Personalizado', value: 'custom' }]}
        />
      </ToolField>
      <ToolField label="Puertos" grow hint={portHint}>
        <ToolInput
          mono
          value={ports}
          onChange={(v) => { setPorts(v); setFormError(null); }}
          placeholder="22,80,443,8080 o 1-1024"
          error={portCount === 0}
        />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="port-scan" changed={changed} onReset={reset}>
      <ToolField label="Timeout por puerto (ms)" hint="Más bajo = más rápido, pero puede perder puertos lentos">
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v)} min={100} max={30000} step={100} />
      </ToolField>
      <ToolField label="Concurrencia" hint="Puertos sondeados en paralelo (1-500)">
        <ToolNumber value={options.concurrency} onChange={(v) => set('concurrency', v)} min={1} max={500} />
      </ToolField>
      <ToolField label="Pausa entre intentos (ms)" hint="0–1000. Cada sonda espera este tiempo antes de la siguiente.">
        <ToolNumber value={options.delayMs} onChange={(v) => set('delayMs', v)} min={0} max={1000} step={50} />
      </ToolField>
      <ToolField label="Timeout de banner (ms)" hint="Distinto del timeout de conexión">
        <ToolNumber value={options.bannerTimeout} onChange={(v) => set('bannerTimeout', v)} min={200} max={10000} step={100} />
      </ToolField>
      <ToolField label="Familia IP">
        <ToolSelect
          value={options.ipVersion}
          onChange={(v) => set('ipVersion', v)}
          options={[
            { label: 'Automática', value: 'auto' },
            { label: 'Solo IPv4', value: '4' },
            { label: 'Solo IPv6', value: '6' }
          ]}
        />
      </ToolField>
      <ToolField label="Dirección local" wide hint="Interfaz o dirección de este equipo para salir">
        <ToolInput value={options.localAddress || ''} onChange={(v) => set('localAddress', v)} placeholder="192.168.1.10" />
      </ToolField>
      <ToolSwitch
        checked={options.grabBanner}
        onChange={(v) => set('grabBanner', v)}
        label="Capturar banner"
        hint="Lee los primeros bytes de los puertos abiertos"
      />
      <ToolSwitch
        checked={options.tlsProbe}
        onChange={(v) => set('tlsProbe', v)}
        label="Sonda TLS"
        hint="En 443, 465, 636, 993, 995 y 8443 lee el protocolo y el emisor"
      />
      <ToolSwitch
        checked={options.includeClosed}
        onChange={(v) => set('includeClosed', v)}
        label="Incluir cerrados y filtrados"
        hint="Muestra todos los puertos con su estado"
      />
    </ToolAdvanced>
  );

  const filterItems = [
    { id: 'open', label: `Abiertos (${counts.open})` },
    ...(hasAll ? [
      { id: 'closed', label: `Cerrados (${rows.filter((r) => r.state === 'closed').length})` },
      { id: 'filtered', label: `Filtrados (${rows.filter((r) => r.state === 'filtered').length})` },
      { id: 'all', label: `Todos (${rows.length})` }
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
          title="Descubre puertos TCP abiertos"
          description="Introduce un host o IP, elige un preset de puertos (web, bases de datos, administración…) y pulsa «Escanear». Con las opciones avanzadas puedes capturar banners y ver los puertos cerrados o filtrados."
        />
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon="LayoutGrid"
            tone="accent"
            title={`Escaneo de ${result.host || host}`}
            badges={[{ label: `${counts.open} abiertos`, tone: counts.open > 0 ? 'success' : 'neutral' }]}
            meta={result.scanTime !== undefined ? formatDuration(result.scanTime) : null}
          />
          <ToolStatGrid
            items={[
              { label: 'Escaneados', value: counts.total },
              { label: 'Abiertos', value: counts.open, tone: counts.open > 0 ? 'success' : undefined },
              { label: 'Cerrados', value: counts.closed },
              { label: 'Filtrados', value: counts.filtered, tone: counts.filtered ? 'warning' : undefined }
            ]}
          />

          <ToolSection
            title="Puertos"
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
                {stateFilter === 'open'
                  ? 'No se encontraron puertos abiertos en el rango seleccionado.'
                  : 'No hay puertos con este estado.'}
              </ToolAlert>
            )}
          </ToolSection>
        </>
      ) : null}
    </ToolPage>
  );
};

export default PortScannerPanel;
