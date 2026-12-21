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
  ToolResultHead,
  ToolStatGrid,
  ToolSection,
  ToolAlert,
  ToolCode,
  ToolDetails,
  ToolEmpty,
  ToolActions,
  ToolTable,
  useToolRun,
  useToolOptions,
  formatDuration
} from '../kit';
import '../../../styles/components/network-tools-connectivity.css';
import { detectHostPlatform } from './hostPlatform';

const PLATFORM = detectHostPlatform();
const TRACE_CAPS = {
  win32: {
    queries: false, protocol: false, port: false, firstHop: false, size: false,
    dontFragment: false, resolveAs: false
  },
  darwin: {
    queries: true, protocol: true, port: true, tcp: false, firstHop: true, size: true,
    dontFragment: false, resolveAs: false
  },
  linux: {
    queries: true, protocol: true, port: true, tcp: true, firstHop: true, size: true,
    dontFragment: true, resolveAs: true
  }
}[PLATFORM];

const DEFAULTS = {
  maxHops: 30,
  hopTimeout: 3,
  noDns: false,
  protocol: 'udp',
  port: null,
  queries: 3,
  firstHop: null,
  size: null,
  ipVersion: 'auto',
  source: '',
  dontFragment: false,
  resolveAs: false
};

const IS_WINDOWS = PLATFORM === 'win32';

const PROTOCOLS = [
  { label: 'UDP (por defecto)', value: 'udp' },
  { label: 'ICMP', value: 'icmp' },
  { label: 'TCP', value: 'tcp' }
];

const fmtMs = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : `${Number(v).toFixed(2)} ms`);
const latencyVariant = (ms) => (ms < 30 ? 'success' : ms < 150 ? 'accent' : 'warning');

/** Solo se envían al backend las opciones que difieren del comportamiento actual. */
const buildPayload = (host, o) => {
  const payload = { host, maxHops: o.maxHops || DEFAULTS.maxHops };
  if (o.hopTimeout && o.hopTimeout !== DEFAULTS.hopTimeout) payload.hopTimeout = o.hopTimeout;
  if (o.noDns) payload.noDns = true;
  if (o.protocol && o.protocol !== DEFAULTS.protocol) payload.protocol = o.protocol;
  if (o.port) payload.port = o.port;
  if (o.queries && o.queries !== DEFAULTS.queries) payload.queries = o.queries;
  if (o.firstHop && o.firstHop > 1) payload.firstHop = o.firstHop;
  if (o.size) payload.size = o.size;
  if (o.ipVersion && o.ipVersion !== 'auto') payload.ipVersion = Number(o.ipVersion);
  if (o.source) payload.source = String(o.source).trim();
  if (o.dontFragment) payload.dontFragment = true;
  if (o.resolveAs) payload.resolveAs = true;
  return payload;
};

const pickOptions = (o) => Object.keys(DEFAULTS).reduce((acc, key) => {
  acc[key] = o[key];
  return acc;
}, {});

/** Intenta interpretar una línea de progreso como un salto (formatos tracert/traceroute). */
const parseHopLine = (line) => {
  const m = String(line).match(/^\s*(\d+)\s+(.+)$/);
  if (!m) return null;
  const rest = m[2];
  const times = [...rest.matchAll(/<?\s*([\d.]+)\s*ms/g)].map((t) => parseFloat(t[1])).filter((n) => Number.isFinite(n));
  const cleaned = rest
    .replace(/<?\s*[\d.]+\s*ms/g, ' ')
    .replace(/\*/g, ' ')
    .replace(/Tiempo de espera agotado\.?|Request timed out\.?/gi, ' ')
    .trim();
  const ipMatch = cleaned.match(/(\d{1,3}(?:\.\d{1,3}){3})/);
  const token = cleaned.replace(/[()[\]]/g, ' ').split(/\s+/).filter(Boolean)[0] || null;
  return {
    hop: Number(m[1]),
    host: token,
    ip: ipMatch ? ipMatch[1] : null,
    times,
    avgTime: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
    timeout: times.length === 0
  };
};

const hopColumns = [
  { field: 'hop', header: '#', width: '64px', sortable: true },
  {
    field: 'host',
    header: 'Host / IP',
    exportValue: (r) => r.host || r.ip || '*',
    body: (r) => (
      <>
        <span>{r.host || r.ip || '*'}</span>
        {r.ip && r.host && r.ip !== r.host ? <span className="nt-conn-cell-sub">{r.ip}</span> : null}
      </>
    )
  },
  {
    field: 'times',
    header: 'Tiempos',
    exportValue: (r) => (r.times || []).join(' / '),
    body: (r) => (
      r.timeout || !r.times?.length
        ? <span className="nt-tone--danger">* * *</span>
        : (
          <div className="nt-conn-times">
            {r.times.map((t, i) => (
              <Badge key={i} variant={latencyVariant(t)}>{Number(t).toFixed(2)} ms</Badge>
            ))}
          </div>
        )
    )
  },
  {
    field: 'avgTime',
    header: 'Promedio',
    width: '120px',
    sortable: true,
    exportValue: (r) => (r.avgTime != null ? Number(r.avgTime).toFixed(2) : ''),
    body: (r) => (
      r.avgTime != null
        ? <strong className="nt-tone--accent">{fmtMs(r.avgTime)}</strong>
        : <span className="nt-tone--danger">*</span>
    )
  }
];

const TraceroutePanel = ({ isMobile = false }) => {
  const tool = findToolMetadata('traceroute');
  const history = useNetworkToolHistory('traceroute');
  const run = useToolRun({ tool: 'traceroute', channel: 'network-tools:traceroute', history });
  const { options, set, reset, changed } = useToolOptions('traceroute', DEFAULTS);
  const [host, setHost] = useState('');
  const [formError, setFormError] = useState(null);

  const execute = async (overrides) => {
    const target = String(overrides?.host ?? host).trim();
    if (overrides?.host != null) setHost(target);
    if (!target) {
      setFormError('Por favor, introduce un host o dirección IP.');
      return;
    }
    setFormError(null);
    const opts = overrides ? { ...options, ...overrides } : options;

    await run.execute(buildPayload(target, opts), {
      target,
      historyParams: { host: target, ...pickOptions(opts) },
      summary: (r) => (r.hops?.length ? `${r.hops.length} saltos` : (r.success === false ? 'Error' : 'OK')),
      isError: (r) => !r || (r.success === false && !r.hops?.length && !r.rawOutput)
    });
  };

  const result = run.result;
  const hops = result?.hops || result?.results || [];

  // Tabla en vivo: se reconstruye a partir de las líneas de progreso mientras corre.
  const liveHops = useMemo(() => {
    if (!run.running) return [];
    const byHop = new Map();
    run.logs.forEach((line) => {
      const parsed = parseHopLine(line);
      if (parsed) byHop.set(parsed.hop, parsed);
    });
    return [...byHop.values()].sort((a, b) => a.hop - b.hop);
  }, [run.running, run.logs]);

  const stats = useMemo(() => {
    const withAvg = hops.filter((h) => h.avgTime != null);
    const last = [...withAvg].pop();
    return {
      timeouts: hops.filter((h) => h.timeout).length,
      final: last ? last.avgTime : null,
      avg: withAvg.length ? withAvg.reduce((a, h) => a + h.avgTime, 0) / withAvg.length : null
    };
  }, [hops]);

  const clear = () => { run.reset(); setFormError(null); };
  const nonUdp = options.protocol !== 'udp';

  const query = (
    <ToolQueryBar onRun={() => execute()} running={run.running} runLabel="Trazar" runningLabel="Trazando…" runIcon="Route">
      <ToolField label="Host o IP" grow>
        <ToolInput
          value={host}
          onChange={(v) => { setHost(v); setFormError(null); }}
          placeholder="ejemplo.com o 8.8.8.8"
          error={!!formError}
          autoFocus
        />
      </ToolField>
      <ToolField label="Saltos máx." width="104px">
        <ToolNumber value={options.maxHops} onChange={(v) => set('maxHops', v)} min={1} max={64} />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="traceroute" changed={changed} onReset={reset}>
      <ToolField label="Timeout por salto (s)" hint="Espera por respuesta de cada salto">
        <ToolNumber value={options.hopTimeout} onChange={(v) => set('hopTimeout', v)} min={1} max={30} />
      </ToolField>
      <ToolField label="Sondas por salto" hint={IS_WINDOWS ? 'No aplica en Windows' : 'Consultas por salto (por defecto 3)'}>
        <ToolNumber value={options.queries} onChange={(v) => set('queries', v)} min={1} max={10} disabled={IS_WINDOWS} />
      </ToolField>
      <ToolField
        label="Protocolo"
        hint={IS_WINDOWS ? 'No aplica en Windows (siempre ICMP)' : 'TCP e ICMP pueden requerir privilegios de administrador'}
      >
        <ToolSelect
          value={options.protocol}
          onChange={(v) => set('protocol', v)}
          options={PROTOCOLS}
          disabled={IS_WINDOWS}
        />
      </ToolField>
      <ToolField label="Puerto destino" hint="Solo TCP/UDP; vacío = por defecto">
        <ToolNumber
          value={options.port}
          onChange={(v) => set('port', v)}
          min={1}
          max={65535}
          placeholder={options.protocol === 'tcp' ? '80' : '33434'}
          disabled={!TRACE_CAPS.port || options.protocol === 'icmp'}
        />
      </ToolField>
      <ToolField label="Primer salto" hint={TRACE_CAPS.firstHop ? 'Vacío = empezar en 1' : 'No aplica en Windows'}>
        <ToolNumber value={options.firstHop} onChange={(v) => set('firstHop', v)} min={1} max={options.maxHops || 64} placeholder="1" disabled={!TRACE_CAPS.firstHop} />
      </ToolField>
      <ToolField label="Tamaño (bytes)" hint={TRACE_CAPS.size ? 'Vacío = por defecto' : 'No aplica en Windows'}>
        <ToolNumber value={options.size} onChange={(v) => set('size', v)} min={28} max={65000} placeholder="60" disabled={!TRACE_CAPS.size} />
      </ToolField>
      <ToolField label="Protocolo IP">
        <ToolSelect
          value={options.ipVersion}
          onChange={(v) => set('ipVersion', v)}
          options={[
            { label: 'Automático', value: 'auto' },
            { label: 'Solo IPv4', value: '4' },
            { label: 'Solo IPv6', value: '6' }
          ]}
        />
      </ToolField>
      <ToolField label="Origen" wide hint={IS_WINDOWS ? 'Solo una dirección IPv6 de este equipo' : 'Interfaz o dirección de este equipo'}>
        <ToolInput value={options.source || ''} onChange={(v) => set('source', v)} placeholder={PLATFORM === 'linux' ? 'eth0 o 192.168.1.10' : '192.168.1.10'} />
      </ToolField>
      <ToolSwitch
        checked={options.dontFragment}
        onChange={(v) => set('dontFragment', v)}
        label="No fragmentar (DF)"
        hint={TRACE_CAPS.dontFragment ? 'Bit DF en las sondas' : 'Solo disponible en Linux'}
        disabled={!TRACE_CAPS.dontFragment}
      />
      <ToolSwitch
        checked={options.resolveAs}
        onChange={(v) => set('resolveAs', v)}
        label="Resolver sistema autónomo"
        hint={TRACE_CAPS.resolveAs ? 'Alarga la prueba. No forma parte del modo por defecto.' : 'Solo disponible en Linux'}
        disabled={!TRACE_CAPS.resolveAs}
      />
      <ToolSwitch
        checked={options.noDns}
        onChange={(v) => set('noDns', v)}
        label="No resolver nombres (DNS)"
        hint="Más rápido: muestra solo IPs"
      />
    </ToolAdvanced>
  );

  const showEmpty = !result && !run.running && run.status !== 'error';

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setHost(entry.params?.host || entry.target);
        setFormError(null);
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
      {nonUdp && TRACE_CAPS.tcp !== false && !IS_WINDOWS && options.protocol !== 'udp' && !result && !run.running ? (
        <ToolAlert tone="warning">
          El modo {options.protocol.toUpperCase()} puede requerir permisos de administrador (root) en este sistema.
        </ToolAlert>
      ) : null}

      {showEmpty ? (
        <ToolEmpty
          icon="Route"
          title="Traza la ruta hasta un host"
          description='Introduce un host o IP y pulsa "Trazar" para ver cada salto intermedio. En opciones avanzadas puedes cambiar el protocolo, el timeout o desactivar la resolución DNS.'
        />
      ) : null}

      {run.running && liveHops.length > 0 ? (
        <ToolSection title="Saltos detectados (en vivo)">
          <ToolTable value={liveHops} columns={hopColumns} dataKey="hop" />
        </ToolSection>
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon={hops.length ? 'Route' : 'TriangleAlert'}
            tone={hops.length ? 'accent' : 'warning'}
            title={`Traceroute a ${result.host || host}`}
            badges={[
              { label: `${hops.length} saltos`, tone: result.success ? 'accent' : 'warning' },
              !result.success && result.error ? { label: 'Error', tone: 'danger' } : null
            ]}
            meta={result.duration ? formatDuration(result.duration) : null}
          />

          {result.ignored?.length ? (
            <ToolAlert tone="info">
              {`Opciones no aplicadas en este sistema: ${result.ignored.map((item) => `${item.option} (${item.reason})`).join('; ')}.`}
            </ToolAlert>
          ) : null}
          {result.commandLine ? (
            <ToolDetails summary="Comando ejecutado">
              <ToolCode>{result.commandLine}</ToolCode>
            </ToolDetails>
          ) : null}

          {hops.length > 0 ? (
            <>
              <ToolStatGrid
                items={[
                  { label: 'Saltos', value: hops.length },
                  { label: 'Sin respuesta', value: stats.timeouts, tone: stats.timeouts > 0 ? 'warning' : 'success' },
                  { label: 'Último salto', value: fmtMs(stats.final), tone: 'accent' },
                  { label: 'Latencia media', value: fmtMs(stats.avg) }
                ]}
              />
              <ToolSection title="Saltos">
                <ToolTable
                  value={hops}
                  columns={hopColumns}
                  dataKey="hop"
                  exportName={`traceroute-${result.host || host}`}
                />
              </ToolSection>
              {result.rawOutput && result.rawOutput.trim() ? (
                <ToolDetails summary="Ver salida completa">
                  <ToolCode>{result.rawOutput}</ToolCode>
                </ToolDetails>
              ) : null}
            </>
          ) : (
            <>
              <ToolAlert tone="warning">{result.error || 'No se pudieron obtener saltos'}</ToolAlert>
              {result.rawOutput && result.rawOutput.trim() ? (
                <ToolDetails summary="Ver salida del comando (útil para depuración)" open={!result.success}>
                  <ToolCode>{result.rawOutput}</ToolCode>
                </ToolDetails>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </ToolPage>
  );
};

export default TraceroutePanel;
