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

const TraceroutePanel = ({ isMobile = false }) => {
  const { t, locale } = useTranslation('tools');
  const tool = findToolMetadata('traceroute');
  const history = useNetworkToolHistory('traceroute');
  const run = useToolRun({ tool: 'traceroute', channel: 'network-tools:traceroute', history });
  const { options, set, reset, changed } = useToolOptions('traceroute', DEFAULTS);
  const [host, setHost] = useState('');
  const [formError, setFormError] = useState(null);

  const PROTOCOLS = useMemo(() => [
    { label: t('trace.udpDefault'), value: 'udp' },
    { label: 'ICMP', value: 'icmp' },
    { label: 'TCP', value: 'tcp' }
  ], [t, locale]);

  const hopColumns = useMemo(() => [
    { field: 'hop', header: '#', width: '64px', sortable: true },
    {
      field: 'host',
      header: t('common.hostIp'),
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
      header: t('trace.times'),
      exportValue: (r) => (r.times || []).join(' / '),
      body: (r) => (
        r.timeout || !r.times?.length
          ? <span className="nt-tone--danger">* * *</span>
          : (
            <div className="nt-conn-times">
              {r.times.map((time, i) => (
                <Badge key={i} variant={latencyVariant(time)}>{Number(time).toFixed(2)} ms</Badge>
              ))}
            </div>
          )
      )
    },
    {
      field: 'avgTime',
      header: t('trace.avg'),
      width: '120px',
      sortable: true,
      exportValue: (r) => (r.avgTime != null ? Number(r.avgTime).toFixed(2) : ''),
      body: (r) => (
        r.avgTime != null
          ? <strong className="nt-tone--accent">{fmtMs(r.avgTime)}</strong>
          : <span className="nt-tone--danger">*</span>
      )
    }
  ], [t, locale]);

  const execute = async (overrides) => {
    const target = String(overrides?.host ?? host).trim();
    if (overrides?.host != null) setHost(target);
    if (!target) {
      setFormError(t('trace.needHost'));
      return;
    }
    setFormError(null);
    const opts = overrides ? { ...options, ...overrides } : options;

    await run.execute(buildPayload(target, opts), {
      target,
      historyParams: { host: target, ...pickOptions(opts) },
      summary: (r) => (r.hops?.length ? t('trace.hops', { count: r.hops.length }) : (r.success === false ? t('kit.error') : t('common.ok'))),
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
    <ToolQueryBar onRun={() => execute()} running={run.running} runLabel={t('trace.run')} runningLabel={t('trace.running')} runIcon="Route">
      <ToolField label={t('common.hostOrIp')} grow>
        <ToolInput
          value={host}
          onChange={(v) => { setHost(v); setFormError(null); }}
          placeholder={t('common.exampleHostIp')}
          error={!!formError}
          autoFocus
        />
      </ToolField>
      <ToolField label={t('trace.maxHops')} width="104px">
        <ToolNumber value={options.maxHops} onChange={(v) => set('maxHops', v)} min={1} max={64} />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="traceroute" changed={changed} onReset={reset}>
      <ToolField label={t('trace.timeoutHop')} hint={t('trace.timeoutHopHint')}>
        <ToolNumber value={options.hopTimeout} onChange={(v) => set('hopTimeout', v)} min={1} max={30} />
      </ToolField>
      <ToolField label={t('trace.probesHop')} hint={IS_WINDOWS ? t('common.windowsNa') : t('trace.probesHopHint')}>
        <ToolNumber value={options.queries} onChange={(v) => set('queries', v)} min={1} max={10} disabled={IS_WINDOWS} />
      </ToolField>
      <ToolField
        label={t('common.protocol')}
        hint={IS_WINDOWS ? t('trace.protoHintWin') : t('trace.protoHintPriv')}
      >
        <ToolSelect
          value={options.protocol}
          onChange={(v) => set('protocol', v)}
          options={PROTOCOLS}
          disabled={IS_WINDOWS}
        />
      </ToolField>
      <ToolField label={t('trace.destPort')} hint={t('trace.destPortHint')}>
        <ToolNumber
          value={options.port}
          onChange={(v) => set('port', v)}
          min={1}
          max={65535}
          placeholder={options.protocol === 'tcp' ? '80' : '33434'}
          disabled={!TRACE_CAPS.port || options.protocol === 'icmp'}
        />
      </ToolField>
      <ToolField label={t('trace.firstHop')} hint={TRACE_CAPS.firstHop ? t('trace.firstHopHint') : t('common.windowsNa')}>
        <ToolNumber value={options.firstHop} onChange={(v) => set('firstHop', v)} min={1} max={options.maxHops || 64} placeholder="1" disabled={!TRACE_CAPS.firstHop} />
      </ToolField>
      <ToolField label={t('ping.size')} hint={TRACE_CAPS.size ? t('common.emptyDefault') : t('common.windowsNa')}>
        <ToolNumber value={options.size} onChange={(v) => set('size', v)} min={28} max={65000} placeholder="60" disabled={!TRACE_CAPS.size} />
      </ToolField>
      <ToolField label={t('ping.protocol')}>
        <ToolSelect
          value={options.ipVersion}
          onChange={(v) => set('ipVersion', v)}
          options={[
            { label: t('common.auto'), value: 'auto' },
            { label: t('common.ipv4Only'), value: '4' },
            { label: t('common.ipv6Only'), value: '6' }
          ]}
        />
      </ToolField>
      <ToolField label={t('ping.source')} wide hint={IS_WINDOWS ? t('trace.sourceV6') : t('common.localAddressHint')}>
        <ToolInput value={options.source || ''} onChange={(v) => set('source', v)} placeholder={PLATFORM === 'linux' ? t('common.sourcePh') : '192.168.1.10'} />
      </ToolField>
      <ToolSwitch
        checked={options.dontFragment}
        onChange={(v) => set('dontFragment', v)}
        label={t('ping.df')}
        hint={TRACE_CAPS.dontFragment ? t('trace.dfHint') : t('common.linuxOnly')}
        disabled={!TRACE_CAPS.dontFragment}
      />
      <ToolSwitch
        checked={options.resolveAs}
        onChange={(v) => set('resolveAs', v)}
        label={t('trace.asn')}
        hint={TRACE_CAPS.resolveAs ? t('trace.asnHint') : t('common.linuxOnly')}
        disabled={!TRACE_CAPS.resolveAs}
      />
      <ToolSwitch
        checked={options.noDns}
        onChange={(v) => set('noDns', v)}
        label={t('trace.noDns')}
        hint={t('trace.noDnsHint')}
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
          {t('trace.protoWarn', { proto: options.protocol.toUpperCase() })}
        </ToolAlert>
      ) : null}

      {showEmpty ? (
        <ToolEmpty
          icon="Route"
          title={t('trace.emptyTitle')}
          description={t('trace.emptyDesc')}
        />
      ) : null}

      {run.running && liveHops.length > 0 ? (
        <ToolSection title={t('trace.liveHops')}>
          <ToolTable value={liveHops} columns={hopColumns} dataKey="hop" />
        </ToolSection>
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon={hops.length ? 'Route' : 'TriangleAlert'}
            tone={hops.length ? 'accent' : 'warning'}
            title={t('trace.title', { host: result.host || host })}
            badges={[
              { label: t('trace.hops', { count: hops.length }), tone: result.success ? 'accent' : 'warning' },
              !result.success && result.error ? { label: t('kit.error'), tone: 'danger' } : null
            ]}
            meta={result.duration ? formatDuration(result.duration) : null}
          />

          {result.ignored?.length ? (
            <ToolAlert tone="info">
              {t('common.ignored', { list: result.ignored.map((item) => `${item.option} (${item.reason})`).join('; ') })}
            </ToolAlert>
          ) : null}
          {result.commandLine ? (
            <ToolDetails summary={t('common.command')}>
              <ToolCode>{result.commandLine}</ToolCode>
            </ToolDetails>
          ) : null}

          {hops.length > 0 ? (
            <>
              <ToolStatGrid
                items={[
                  { label: t('trace.hopsLabel'), value: hops.length },
                  { label: t('common.noResponse'), value: stats.timeouts, tone: stats.timeouts > 0 ? 'warning' : 'success' },
                  { label: t('trace.lastHop'), value: fmtMs(stats.final), tone: 'accent' },
                  { label: t('trace.avgLatency'), value: fmtMs(stats.avg) }
                ]}
              />
              <ToolSection title={t('trace.hopsLabel')}>
                <ToolTable
                  value={hops}
                  columns={hopColumns}
                  dataKey="hop"
                  exportName={`traceroute-${result.host || host}`}
                />
              </ToolSection>
              {result.rawOutput && result.rawOutput.trim() ? (
                <ToolDetails summary={t('common.fullOutput')}>
                  <ToolCode>{result.rawOutput}</ToolCode>
                </ToolDetails>
              ) : null}
            </>
          ) : (
            <>
              <ToolAlert tone="warning">{result.error || t('trace.noHops')}</ToolAlert>
              {result.rawOutput && result.rawOutput.trim() ? (
                <ToolDetails summary={t('trace.debugOutput')} open={!result.success}>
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
