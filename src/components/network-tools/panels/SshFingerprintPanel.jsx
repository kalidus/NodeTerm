import React, { useRef, useState } from 'react';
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
  ToolTextarea,
  ToolSelect,
  ToolSwitch,
  ToolResultHead,
  ToolKeyValue,
  ToolSection,
  ToolAlert,
  ToolEmpty,
  ToolActions,
  ToolTable,
  useToolRun,
  useToolOptions
} from '../kit';
import '../../../styles/components/network-tools-connectivity.css';

const DEFAULTS = {
  timeout: 8000,
  hostKeyAlgorithm: '',
  compareKnownHosts: false,
  multi: false
};

const MAX_HOSTS = 50;

const ALGORITHMS = [
  { label: 'Automático', value: '' },
  { label: 'ssh-ed25519', value: 'ssh-ed25519' },
  { label: 'ecdsa-sha2-nistp256', value: 'ecdsa-sha2-nistp256' },
  { label: 'ecdsa-sha2-nistp384', value: 'ecdsa-sha2-nistp384' },
  { label: 'ecdsa-sha2-nistp521', value: 'ecdsa-sha2-nistp521' },
  { label: 'rsa-sha2-512', value: 'rsa-sha2-512' },
  { label: 'rsa-sha2-256', value: 'rsa-sha2-256' },
  { label: 'ssh-rsa (heredado)', value: 'ssh-rsa' }
];

const KNOWN_HOSTS = {
  match: { tone: 'success', icon: 'ShieldCheck', label: 'Coincide', long: 'Coincide con known_hosts' },
  mismatch: { tone: 'danger', icon: 'ShieldAlert', label: 'No coincide', long: 'No coincide con known_hosts' },
  unknown: { tone: 'warning', icon: 'CircleAlert', label: 'Desconocido', long: 'Host desconocido en known_hosts' },
  unavailable: { tone: 'neutral', icon: 'Info', label: 'No disponible', long: 'known_hosts no disponible' }
};

const buildPayload = (host, port, o) => {
  const payload = { host, port: port || 22 };
  if (o.timeout && o.timeout !== DEFAULTS.timeout) payload.timeout = o.timeout;
  if (o.hostKeyAlgorithm) payload.hostKeyAlgorithm = o.hostKeyAlgorithm;
  if (o.compareKnownHosts) payload.compareKnownHosts = true;
  return payload;
};

const pickOptions = (o) => ['timeout', 'hostKeyAlgorithm', 'compareKnownHosts'].reduce((acc, key) => {
  acc[key] = o[key];
  return acc;
}, {});

/** Una entrada por línea: host, host:puerto o [ipv6]:puerto. Admite comentarios con #. */
const parseHostLines = (text, defaultPort) => String(text || '')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => {
    let host = line;
    let port = defaultPort || 22;
    const bracket = line.match(/^\[([^\]]+)\](?::(\d{1,5}))?$/);
    if (bracket) {
      host = bracket[1];
      if (bracket[2]) port = Number(bracket[2]);
    } else {
      const withPort = line.match(/^([^:\s]+):(\d{1,5})$/);
      if (withPort) {
        host = withPort[1];
        port = Number(withPort[2]);
      }
    }
    return { host, port };
  })
  .slice(0, MAX_HOSTS);

const KnownHostsBadge = ({ status, short = false }) => {
  const meta = KNOWN_HOSTS[status];
  if (!meta) return <span className="nt-tone--muted">—</span>;
  return <Badge variant={meta.tone} icon={meta.icon}>{short ? meta.label : meta.long}</Badge>;
};

const multiColumns = [
  {
    field: 'host',
    header: 'Host',
    exportValue: (r) => `${r.host}:${r.port}`,
    body: (r) => `${r.host}:${r.port}`,
    mono: true
  },
  { field: 'keyType', header: 'Tipo', exportValue: (r) => r.response?.keyType || '', body: (r) => r.response?.keyType || '—' },
  {
    field: 'sha256',
    header: 'SHA256',
    exportValue: (r) => r.response?.fingerprintSha256 || '',
    body: (r) => (r.response?.fingerprintSha256 ? <span className="nt-conn-hash">{r.response.fingerprintSha256}</span> : '—')
  },
  {
    field: 'known',
    header: 'known_hosts',
    width: '150px',
    exportValue: (r) => r.response?.knownHosts?.status || '',
    body: (r) => <KnownHostsBadge status={r.response?.knownHosts?.status} short />
  },
  {
    field: 'status',
    header: 'Estado',
    exportValue: (r) => (r.ok ? 'OK' : r.error),
    body: (r) => (r.ok ? <span className="nt-tone--success">OK</span> : <span className="nt-tone--danger">{r.error}</span>)
  }
];

const SshFingerprintPanel = ({ isMobile = false }) => {
  const tool = findToolMetadata('ssh-fingerprint');
  const history = useNetworkToolHistory('ssh-fingerprint');
  const run = useToolRun({ tool: 'ssh-fingerprint', channel: 'network-tools:ssh-fingerprint', history });
  const { options, set, reset, changed } = useToolOptions('ssh-fingerprint', DEFAULTS);
  const [host, setHost] = useState('');
  const [hostsText, setHostsText] = useState('');
  const [port, setPort] = useState(22);
  const [formError, setFormError] = useState(null);
  const [multi, setMulti] = useState(null); // { rows } del último lote
  const [progress, setProgress] = useState(null); // { done, total, current }
  const stopRef = useRef(false);

  const executeSingle = async (overrides) => {
    const target = String(overrides?.host ?? host).trim();
    const nextPort = overrides?.port ?? port ?? 22;
    if (overrides?.host != null) setHost(target);
    if (overrides?.port != null) setPort(nextPort);
    if (!target) {
      setFormError('Introduce un host.');
      return;
    }
    setFormError(null);
    setMulti(null);
    const opts = overrides ? { ...options, ...overrides } : options;

    await run.execute(buildPayload(target, nextPort, opts), {
      target: `${target}:${nextPort}`,
      historyParams: { host: target, port: nextPort, ...pickOptions(opts) },
      summary: (r) => r.fingerprintSha256 || r.keyType || 'SSH',
      isError: (r) => !r?.success,
      errorMessage: (r) => r?.error || 'No se pudo leer la clave del host'
    });
  };

  const executeMulti = async () => {
    const entries = parseHostLines(hostsText, port);
    if (!entries.length) {
      setFormError('Introduce al menos un host (uno por línea, host[:puerto]).');
      return;
    }
    setFormError(null);
    stopRef.current = false;
    run.reset();
    const rows = [];
    setMulti({ rows: [] });

    for (let i = 0; i < entries.length; i += 1) {
      if (stopRef.current) break;
      const { host: target, port: targetPort } = entries[i];
      setProgress({ done: i, total: entries.length, current: `${target}:${targetPort}` });
      let failMessage = 'No se pudo leer la clave del host';
      // eslint-disable-next-line no-await-in-loop
      const response = await run.execute(buildPayload(target, targetPort, options), {
        target: `${target}:${targetPort}`,
        historyParams: { host: target, port: targetPort, ...pickOptions(options) },
        summary: (r) => r.fingerprintSha256 || r.keyType || 'SSH',
        keepResult: true,
        isError: (r) => !r?.success,
        errorMessage: (r) => { failMessage = r?.error || failMessage; return failMessage; }
      });
      if (response) {
        rows.push({ host: target, port: targetPort, ok: true, response });
      } else if (!stopRef.current) {
        rows.push({ host: target, port: targetPort, ok: false, error: failMessage });
      }
      setMulti({ rows: [...rows] });
    }
    setProgress(null);
  };

  const cancelAll = () => {
    stopRef.current = true;
    run.cancel();
  };

  const clear = () => {
    run.reset();
    setMulti(null);
    setFormError(null);
  };

  const result = multi ? null : run.result;
  const known = result?.knownHosts;
  const knownMeta = known?.checked ? KNOWN_HOSTS[known.status] : null;

  // En modo lote se muestra el avance global en lugar del de cada host.
  const uiRun = progress
    ? {
      ...run,
      cancel: cancelAll,
      stage: '',
      percent: ((progress.done + (run.percent ?? 0) / 100) / progress.total) * 100
    }
    : run;
  const runLabel = progress ? `Host ${progress.done + 1}/${progress.total}: ${progress.current}` : host.trim();

  const batchRunning = !!progress;
  const busy = run.running || batchRunning;

  const query = (
    <ToolQueryBar
      onRun={options.multi ? executeMulti : () => executeSingle()}
      running={busy}
      runLabel={options.multi ? 'Leer huellas' : 'Leer huella'}
      runningLabel="Leyendo…"
      runIcon="Fingerprint"
    >
      {options.multi ? (
        <ToolField label={`Hosts (uno por línea, host[:puerto], máx. ${MAX_HOSTS})`} grow wide>
          <ToolTextarea
            mono
            rows={4}
            value={hostsText}
            onChange={(v) => { setHostsText(v); setFormError(null); }}
            placeholder={'servidor1.example.com\n192.168.1.10:2222\n[2001:db8::1]:22'}
          />
        </ToolField>
      ) : (
        <ToolField label="Host o IP" grow>
          <ToolInput
            value={host}
            onChange={(v) => { setHost(v); setFormError(null); }}
            placeholder="host o IP"
            error={!!formError}
            autoFocus
          />
        </ToolField>
      )}
      <ToolField label={options.multi ? 'Puerto por defecto' : 'Puerto'} width="120px">
        <ToolNumber value={port} onChange={(v) => setPort(v)} min={1} max={65535} />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="ssh-fingerprint" changed={changed} onReset={reset}>
      <ToolField label="Timeout (ms)" hint="Tiempo máximo de conexión (1000-120000)">
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v)} min={1000} max={120000} step={500} />
      </ToolField>
      <ToolField label="Algoritmo de clave de host" hint="Fuerza qué tipo de clave se negocia">
        <ToolSelect value={options.hostKeyAlgorithm} onChange={(v) => set('hostKeyAlgorithm', v)} options={ALGORITHMS} />
      </ToolField>
      <ToolSwitch
        checked={options.compareKnownHosts}
        onChange={(v) => set('compareKnownHosts', v)}
        label="Comparar con known_hosts"
        hint="Busca el host en ~/.ssh/known_hosts"
      />
      <ToolSwitch
        checked={options.multi}
        onChange={(v) => { set('multi', v); setFormError(null); }}
        label="Varios hosts"
        hint="Un host[:puerto] por línea"
      />
    </ToolAdvanced>
  );

  const hasOutput = !!result || (!!multi && multi.rows.length > 0);
  const showEmpty = !hasOutput && !busy && run.status !== 'error';

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setHost(entry.params?.host || '');
        if (entry.params?.port) setPort(entry.params.port);
        setFormError(null);
        setMulti(null);
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => executeSingle(entry.params)}
      actions={hasOutput ? <ToolActions data={multi ? multi.rows : result} onClear={clear} /> : null}
      query={query}
      advanced={advanced}
      run={multi ? (batchRunning ? uiRun : null) : run}
      runLabel={runLabel}
      error={formError || (multi ? null : run.error)}
    >
      {showEmpty ? (
        <ToolEmpty
          icon="Fingerprint"
          title="Lee la huella de un servidor SSH"
          description="Obtiene el banner y la huella de la clave del servidor, y opcionalmente la compara con tu known_hosts. No inicia sesión ni prueba contraseñas."
        />
      ) : null}

      {multi && multi.rows.length > 0 ? (
        <ToolSection title="Resultados">
          <ToolTable
            value={multi.rows}
            columns={multiColumns}
            filter
            exportName="ssh-fingerprints"
          />
        </ToolSection>
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon="Fingerprint"
            tone="accent"
            title={`${result.host}:${result.port}`}
            badges={[
              result.keyType ? { label: result.keyType, tone: 'accent' } : null,
              knownMeta ? { label: knownMeta.long, tone: knownMeta.tone, icon: knownMeta.icon } : null
            ]}
          />

          {known?.status === 'mismatch' ? (
            <ToolAlert tone="danger" title="Atención:">
              La clave del servidor no coincide con la guardada en known_hosts. Puede haber cambiado legítimamente
              o tratarse de un ataque de intermediario (MITM).
            </ToolAlert>
          ) : null}
          {known?.status === 'unknown' ? (
            <ToolAlert tone="warning">Este host no aparece en known_hosts: es la primera vez que se conecta o no está registrado.</ToolAlert>
          ) : null}
          {known?.status === 'unavailable' ? (
            <ToolAlert tone="info">No se pudo leer known_hosts (el fichero no existe o no es accesible).</ToolAlert>
          ) : null}

          <ToolKeyValue
            rows={[
              { label: 'Host', value: `${result.host}:${result.port}`, mono: true },
              { label: 'Banner', value: result.banner, mono: true },
              { label: 'Tipo de clave', value: result.keyType, mono: true },
              { label: 'SHA256', value: result.fingerprintSha256, mono: true, copy: true },
              { label: 'MD5', value: result.fingerprintMd5, mono: true, copy: true }
            ]}
          />

          {known?.checked ? (
            <ToolSection title="known_hosts">
              <ToolKeyValue
                rows={[
                  { label: 'Estado', value: <KnownHostsBadge status={known.status} /> },
                  ...((known.entries || []).map((entry, i) => ({
                    label: entry.keyType || `Entrada ${i + 1}`,
                    value: entry.fingerprintSha256,
                    mono: true,
                    copy: true
                  })))
                ]}
              />
            </ToolSection>
          ) : null}
        </>
      ) : null}
    </ToolPage>
  );
};

export default SshFingerprintPanel;
