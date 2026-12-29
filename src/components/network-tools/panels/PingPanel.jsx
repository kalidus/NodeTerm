import React, { useCallback, useEffect, useRef, useState } from 'react';
import Button from '../../ui/Button';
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
  ToolKeyValue,
  ToolSection,
  ToolCard,
  ToolSparkline,
  ToolCode,
  ToolDetails,
  ToolEmpty,
  ToolActions,
  ToolAlert,
  useToolRun,
  useToolOptions,
  formatDuration
} from '../kit';
import { detectHostPlatform } from './hostPlatform';

const PLATFORM = detectHostPlatform();
const PING_CAPS = {
  win32: { interval: false, noDns: false, timestamp: false },
  darwin: { interval: true, noDns: true, timestamp: false },
  linux: { interval: true, noDns: true, timestamp: true }
}[PLATFORM];

const DEFAULTS = {
  count: 4,
  timeout: 5,
  size: null,
  interval: null,
  ttl: null,
  ipVersion: 'auto',
  continuous: false,
  source: '',
  dontFragment: false,
  noDns: false,
  dscp: null,
  timestamp: false
};

const fmt = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : `${Number(v).toFixed(2)} ms`);

/** Quita opciones vacías del payload para que el backend use sus valores por defecto. */
const buildPayload = (host, o) => {
  const payload = { host, count: o.count || 4, timeout: o.timeout || 5 };
  if (o.size) payload.size = o.size;
  if (o.interval) payload.interval = o.interval;
  if (o.ttl) payload.ttl = o.ttl;
  if (o.ipVersion && o.ipVersion !== 'auto') payload.ipVersion = Number(o.ipVersion);
  if (o.source) payload.source = String(o.source).trim();
  if (o.dontFragment) payload.dontFragment = true;
  if (o.noDns) payload.noDns = true;
  if (o.dscp != null && o.dscp !== '') payload.dscp = o.dscp;
  if (o.timestamp) payload.timestamp = true;
  return payload;
};

const PingPanel = ({ isMobile = false }) => {
  const { t } = useTranslation('tools');
  const tool = findToolMetadata('ping');
  const history = useNetworkToolHistory('ping');
  const run = useToolRun({ tool: 'ping', channel: 'network-tools:ping', history });
  const { options, set, reset, changed } = useToolOptions('ping', DEFAULTS);
  const [host, setHost] = useState('');
  const [hostError, setHostError] = useState(false);

  // Modo continuo: una sonda cada intervalo hasta pulsar Detener.
  const [live, setLive] = useState(null);
  const liveRef = useRef(false);
  const stopLive = useCallback(() => {
    liveRef.current = false;
    setLive((prev) => (prev ? { ...prev, active: false } : prev));
  }, []);
  useEffect(() => () => { liveRef.current = false; }, []);

  const execute = async (overrides) => {
    const target = String(overrides?.host ?? host).trim();
    if (overrides?.host != null) setHost(target);
    if (!target) {
      setHostError(true);
      return;
    }
    setHostError(false);
    setLive(null);
    const opts = overrides ? { ...options, ...overrides } : options;

    await run.execute(buildPayload(target, opts), {
      target,
      historyParams: { host: target, count: opts.count, timeout: opts.timeout },
      summary: (r) => (r.success ? t('ping.summaryUp', { recv: r.received || 0, sent: r.sent || 0 }) : t('common.inactive')),
      isError: (r) => !r || (r.success === false && r.sent == null)
    });
  };

  const startContinuous = async () => {
    const target = host.trim();
    if (!target) {
      setHostError(true);
      return;
    }
    setHostError(false);
    run.reset();
    liveRef.current = true;
    setLive({ active: true, host: target, samples: [], sent: 0, received: 0 });
    const ipc = window.electron.ipcRenderer;
    const pause = Math.max(0.2, options.interval || 1) * 1000;
    while (liveRef.current) {
      let sample = null;
      try {
        const r = await ipc.invoke('network-tools:ping', { ...buildPayload(target, options), count: 1 });
        sample = r?.success ? (r.avg ?? r.times?.[0] ?? null) : null;
      } catch { /* sonda perdida */ }
      if (!liveRef.current) break;
      setLive((prev) => prev && ({
        ...prev,
        samples: [...prev.samples, sample].slice(-120),
        sent: prev.sent + 1,
        received: prev.received + (sample != null ? 1 : 0)
      }));
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  };

  const result = run.result;
  const clear = () => { run.reset(); setLive(null); };

  const liveStats = (() => {
    if (!live) return null;
    const nums = live.samples.filter((v) => typeof v === 'number');
    const avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
    // Jitter: media de la diferencia absoluta entre sondas consecutivas
    let jitter = null;
    if (nums.length > 1) {
      let acc = 0;
      for (let i = 1; i < nums.length; i += 1) acc += Math.abs(nums[i] - nums[i - 1]);
      jitter = acc / (nums.length - 1);
    }
    const lossPct = live.sent ? ((live.sent - live.received) / live.sent) * 100 : 0;
    return { avg, jitter, lossPct, min: nums.length ? Math.min(...nums) : null, max: nums.length ? Math.max(...nums) : null };
  })();

  const query = (
    <ToolQueryBar
      onRun={options.continuous ? startContinuous : () => execute()}
      running={run.running || !!live?.active}
      runLabel={options.continuous ? t('kit.start') : t('kit.run')}
      runningLabel={live?.active ? t('common.inProgress') : t('kit.running')}
      extra={live?.active ? (
        <Button variant="danger" icon="Square" onClick={stopLive}>{t('kit.stop')}</Button>
      ) : null}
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
      {!options.continuous ? (
        <ToolField label={t('ping.packets')} width="96px">
          <ToolNumber value={options.count} onChange={(v) => set('count', v)} min={1} max={100} />
        </ToolField>
      ) : null}
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="ping" changed={changed} onReset={reset}>
      <ToolField label={t('ping.timeoutPacket')}>
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v)} min={1} max={60} />
      </ToolField>
      <ToolField label={t('ping.size')} hint={t('common.emptySystem')}>
        <ToolNumber value={options.size} onChange={(v) => set('size', v)} min={1} max={65500} placeholder="56" />
      </ToolField>
      <ToolField label={t('ping.interval')} hint={PING_CAPS.interval ? t('ping.intervalHint') : t('common.windowsNa')}>
        <ToolNumber value={options.interval} onChange={(v) => set('interval', v)} min={0.2} max={60} step={0.1} placeholder="1" disabled={!PING_CAPS.interval} />
      </ToolField>
      <ToolField label="TTL">
        <ToolNumber value={options.ttl} onChange={(v) => set('ttl', v)} min={1} max={255} placeholder="64" />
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
      <ToolField label="DSCP" hint={t('ping.dscpHint')}>
        <ToolNumber value={options.dscp} onChange={(v) => set('dscp', v)} min={0} max={63} placeholder="0" />
      </ToolField>
      <ToolField label={t('ping.source')} wide hint={t('ping.sourceHint')}>
        <ToolInput value={options.source || ''} onChange={(v) => set('source', v)} placeholder={PLATFORM === 'linux' ? t('common.sourcePh') : '192.168.1.10'} />
      </ToolField>
      <ToolSwitch
        checked={options.dontFragment}
        onChange={(v) => set('dontFragment', v)}
        label={t('ping.df')}
        hint={t('ping.dfHint')}
      />
      <ToolSwitch
        checked={options.noDns}
        onChange={(v) => set('noDns', v)}
        label={t('ping.noDns')}
        hint={PING_CAPS.noDns ? t('ping.noDnsHint') : t('common.windowsNa')}
        disabled={!PING_CAPS.noDns}
      />
      <ToolSwitch
        checked={options.timestamp}
        onChange={(v) => set('timestamp', v)}
        label={t('ping.timestamp')}
        hint={PING_CAPS.timestamp ? t('ping.timestampHint') : t('common.linuxOnly')}
        disabled={!PING_CAPS.timestamp}
      />
      <ToolSwitch
        checked={options.continuous}
        onChange={(v) => { stopLive(); set('continuous', v); }}
        label={t('ping.continuous')}
        hint={t('ping.continuousHint')}
      />
    </ToolAdvanced>
  );

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setHost(entry.params.host || entry.target);
        setLive(null);
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => execute(entry.params)}
      actions={(result || live) ? <ToolActions data={result} onClear={clear} /> : null}
      query={query}
      advanced={advanced}
      run={run}
      runLabel={host.trim()}
    >
      {!result && !live && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon="Clock"
          title={t('ping.emptyTitle')}
          description={t('ping.emptyDesc')}
        />
      ) : null}

      {live ? (
        <>
          <ToolResultHead
            icon="Activity"
            tone={live.active ? 'accent' : undefined}
            title={live.host}
            badges={[{ label: live.active ? t('common.live') : t('common.stopped'), tone: live.active ? 'accent' : 'neutral', dot: live.active }]}
            meta={t('ping.probes', { count: live.sent })}
          />
          <ToolStatGrid
            items={[
              { label: t('common.sent'), value: live.sent },
              { label: t('common.received'), value: live.received, tone: 'success' },
              { label: t('common.loss'), value: `${liveStats.lossPct.toFixed(1)}%`, tone: liveStats.lossPct > 0 ? 'danger' : 'success' },
              { label: t('common.avg'), value: fmt(liveStats.avg), tone: 'accent' },
              { label: t('ping.jitter'), value: fmt(liveStats.jitter) },
              { label: t('common.minMax'), value: `${liveStats.min != null ? liveStats.min.toFixed(1) : '—'} / ${liveStats.max != null ? liveStats.max.toFixed(1) : '—'}` }
            ]}
          />
          <ToolSection title={t('ping.latencyRecent')}>
            <ToolCard><ToolSparkline values={live.samples} height={80} /></ToolCard>
          </ToolSection>
        </>
      ) : null}

      {result && !live ? (
        <>
          <ToolResultHead
            icon={result.success ? 'CircleCheck' : 'CircleX'}
            tone={result.success ? 'success' : 'danger'}
            title={result.host}
            badges={[{ label: result.success ? t('common.active') : t('common.inactive'), tone: result.success ? 'success' : 'danger' }]}
            meta={result.duration ? formatDuration(result.duration) : null}
          />
          <ToolStatGrid
            items={[
              { label: t('common.sent'), value: result.sent || 0 },
              { label: t('common.received'), value: result.received || 0, tone: 'success' },
              { label: t('ping.lost'), value: `${result.lost || 0} (${result.lossPercent || 0}%)`, tone: (result.lost || 0) > 0 ? 'danger' : 'success' },
              { label: t('common.avg'), value: fmt(result.avg), tone: 'accent' }
            ]}
          />
          {result.times?.length > 1 ? (
            <ToolSection title={t('ping.responseTimes')}>
              <ToolCard><ToolSparkline values={result.times} height={64} /></ToolCard>
            </ToolSection>
          ) : null}
          {result.min != null ? (
            <ToolSection title={t('common.stats')}>
              <ToolKeyValue
                rows={[
                  { label: t('ping.minTime'), value: fmt(result.min) },
                  { label: t('ping.avgTime'), value: fmt(result.avg), tone: 'accent' },
                  { label: t('ping.maxTime'), value: fmt(result.max) }
                ]}
              />
            </ToolSection>
          ) : null}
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
          {result.rawOutput ? (
            <ToolDetails summary={t('common.fullOutput')}>
              <ToolCode>{result.rawOutput}</ToolCode>
            </ToolDetails>
          ) : null}
        </>
      ) : null}
    </ToolPage>
  );
};

export default PingPanel;
