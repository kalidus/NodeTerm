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
  ToolSegmented,
  ToolResultHead,
  ToolStatGrid,
  ToolKeyValue,
  ToolAlert,
  ToolTable,
  ToolEmpty,
  ToolActions,
  CopyButton,
  useToolRun,
  useToolOptions
} from '../kit';
import {
  DNS_TYPES,
  DEFAULT_RESOLVER_OPTIONS,
  ResolverFields,
  ViewsSlot,
  CopyCell,
  buildResolver,
  formatResolver
} from '../domain/shared';
import '../../../styles/components/network-tools-domain.css';

const DEFAULTS = {
  ...DEFAULT_RESOLVER_OPTIONS,
  doh: 'none',
  timeout: 4000,
  tries: 1
};

const MODES = [
  { id: 'forward', label: 'Directo' },
  { id: 'reverse', label: 'Inverso' }
];

const DOH_OPTIONS = [
  { label: 'Ninguno (DNS clásico)', value: 'none' },
  { label: 'Cloudflare (DoH)', value: 'cloudflare' },
  { label: 'Google (DoH)', value: 'google' }
];

/** Texto del valor de un registro (SOA, SRV, CAA y genéricos incluidos). */
const recordValue = (rec) => {
  if (rec == null) return '';
  if (rec.value != null && rec.value !== '') {
    if (rec.type === 'CAA' && rec.tag) return `${rec.flags ?? rec.critical ?? 0} ${rec.tag} "${rec.value}"`;
    return String(rec.value);
  }
  if (rec.type === 'SOA' || rec.nsname) {
    return [rec.nsname, rec.hostmaster, rec.serial, rec.refresh, rec.retry, rec.expire, rec.minttl]
      .filter((v) => v != null)
      .join(' ');
  }
  return Object.entries(rec)
    .filter(([key]) => key !== 'type' && key !== 'priority')
    .map(([key, val]) => `${key}=${typeof val === 'object' ? JSON.stringify(val) : val}`)
    .join(' ');
};

/** Detalle secundario (peso/puerto de SRV, campos del SOA…). */
const recordExtra = (rec) => {
  if (rec == null) return '';
  if (rec.type === 'SRV') {
    return [rec.weight != null ? `peso ${rec.weight}` : null, rec.port != null ? `puerto ${rec.port}` : null].filter(Boolean).join(' · ');
  }
  if (rec.type === 'SOA' || rec.nsname) {
    return [
      rec.serial != null ? `serie ${rec.serial}` : null,
      rec.refresh != null ? `refresh ${rec.refresh}s` : null,
      rec.retry != null ? `retry ${rec.retry}s` : null,
      rec.expire != null ? `expire ${rec.expire}s` : null,
      rec.minttl != null ? `min TTL ${rec.minttl}s` : null
    ].filter(Boolean).join(' · ');
  }
  if (rec.ttl != null) return `TTL ${rec.ttl}s`;
  return '';
};

const DnsLookupPanel = ({ isMobile = false, initialMode = 'forward', views }) => {
  const forwardTool = findToolMetadata('dns-lookup');
  const reverseTool = findToolMetadata('reverse-dns');
  const forwardHistory = useNetworkToolHistory('dns-lookup');
  const reverseHistory = useNetworkToolHistory('reverse-dns');
  const [mode, setMode] = useState(initialMode === 'reverse' ? 'reverse' : 'forward');
  const [domain, setDomain] = useState('');
  const [recordType, setRecordType] = useState('A');
  const [ip, setIp] = useState('');
  const [formError, setFormError] = useState(null);
  const { options, set, reset, changed } = useToolOptions('dns-lookup', DEFAULTS);

  const reverse = mode === 'reverse';
  const tool = reverse ? reverseTool : forwardTool;
  const history = reverse ? reverseHistory : forwardHistory;
  const run = useToolRun({ tool: 'dns-lookup', channel: 'network-tools:dns-lookup', history });
  const result = run.result;
  const resultIsReverse = !!result && Array.isArray(result.hostnames);

  const switchMode = (next) => {
    if (run.running || next === mode) return;
    setMode(next);
    setFormError(null);
    run.reset();
  };

  const executeForward = async (overrides) => {
    const target = String(overrides?.domain ?? domain).trim();
    const type = overrides?.type ?? recordType;
    if (overrides?.domain != null) setDomain(target);
    if (overrides?.type != null) setRecordType(type);
    if (!target) {
      setFormError('Por favor, introduce un nombre de dominio.');
      return;
    }
    setFormError(null);

    const fromHistory = overrides && 'resolver' in overrides;
    const resolver = fromHistory ? (overrides.resolver || undefined) : buildResolver(options);
    const doh = fromHistory ? (overrides.doh || undefined) : (options.doh !== 'none' ? options.doh : undefined);
    const payload = { domain: target, type, timeout: options.timeout || 4000, tries: options.tries || 1 };
    if (doh) payload.doh = doh;
    else if (resolver) payload.resolver = resolver;

    await run.execute(payload, {
      channel: 'network-tools:dns-lookup',
      target: `${target} ${type}`,
      historyParams: { domain: target, type, mode: 'forward', resolver: resolver || '', doh: doh || '' },
      summary: (r) => {
        const count = r.records?.length || 0;
        return count ? `${type} · ${count} registros` : type;
      },
      // Sin registros no es un fallo: se muestra como aviso dentro del resultado.
      isError: (r) => !r || (r.success === false && !Array.isArray(r.records))
    });
  };

  const executeReverse = async (overrides) => {
    const target = String(overrides?.ip ?? ip).trim();
    if (overrides?.ip != null) setIp(target);
    if (!target) {
      setFormError('Por favor, introduce una dirección IP.');
      return;
    }
    setFormError(null);

    const fromHistory = overrides && 'resolver' in overrides;
    const resolver = fromHistory ? (overrides.resolver || undefined) : buildResolver(options);
    const payload = { ip: target, timeout: options.timeout || 4000 };
    if (resolver) payload.resolver = resolver;

    await run.execute(payload, {
      channel: 'network-tools:reverse-dns',
      target,
      historyParams: { ip: target, mode: 'reverse', resolver: resolver || '' },
      summary: (r) => r.hostnames?.[0] || r.hostname || 'Sin PTR',
      isError: (r) => !r || (r.success === false && !Array.isArray(r.hostnames))
    });
  };

  const go = () => (reverse ? executeReverse() : executeForward());

  const query = (
    <ToolQueryBar onRun={go} running={run.running} runLabel="Buscar" runningLabel="Buscando…" runIcon="Search">
      <ViewsSlot views={views} />
      <div className="nt-field">
        <span className="nt-field__label">Modo</span>
        <ToolSegmented items={MODES} value={mode} onChange={switchMode} />
      </div>
      {reverse ? (
        <ToolField label="Dirección IP" grow>
          <ToolInput
            mono
            value={ip}
            onChange={(v) => { setIp(v); setFormError(null); }}
            placeholder="8.8.8.8"
            error={!!formError}
            autoFocus
          />
        </ToolField>
      ) : (
        <>
          <ToolField label="Dominio" grow>
            <ToolInput
              value={domain}
              onChange={(v) => { setDomain(v); setFormError(null); }}
              placeholder="ejemplo.com"
              error={!!formError}
              autoFocus
            />
          </ToolField>
          <ToolField label="Tipo" width="180px">
            <ToolSelect value={recordType} onChange={setRecordType} options={DNS_TYPES} />
          </ToolField>
        </>
      )}
    </ToolQueryBar>
  );

  const dohActive = !reverse && options.doh !== 'none';
  const advanced = (
    <ToolAdvanced toolId="dns-lookup" changed={changed} onReset={reset}>
      <ResolverFields
        options={options}
        set={set}
        disabled={dohActive}
        hint={dohActive ? 'Ignorado mientras DoH esté activo' : 'Vacío = resolver del sistema'}
      />
      {!reverse ? (
        <ToolField label="DNS sobre HTTPS (DoH)">
          <ToolSelect value={options.doh} onChange={(v) => set('doh', v)} options={DOH_OPTIONS} />
        </ToolField>
      ) : null}
      <ToolField label="Timeout (ms)">
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v)} min={200} max={60000} step={100} />
      </ToolField>
      {!reverse ? (
        <ToolField label="Reintentos" hint="Intentos por servidor">
          <ToolNumber value={options.tries} onChange={(v) => set('tries', v)} min={1} max={5} />
        </ToolField>
      ) : null}
    </ToolAdvanced>
  );

  const columns = useMemo(() => {
    const extraNeeded = Array.isArray(result?.records) && result.records.some((r) => recordExtra(r));
    const cols = [
      {
        field: 'type',
        header: 'Tipo',
        width: '90px',
        sortable: true,
        body: (r) => <Badge variant="accent">{r.type}</Badge>
      },
      {
        field: 'value',
        header: 'Valor',
        exportValue: recordValue,
        body: (r) => <CopyCell text={recordValue(r)} />
      },
      {
        field: 'priority',
        header: 'Prioridad',
        width: '100px',
        sortable: true,
        body: (r) => (r.priority !== undefined && r.priority !== null ? r.priority : '—')
      }
    ];
    if (extraNeeded) {
      cols.push({ field: 'extra', header: 'Detalle', exportValue: recordExtra, body: (r) => recordExtra(r) || '—' });
    }
    return cols;
  }, [result]);

  const hostnameColumns = useMemo(() => [
    { field: 'hostname', header: 'Hostname (PTR)', exportValue: (r) => r.hostname, body: (r) => <CopyCell text={r.hostname} /> }
  ], []);

  const renderForward = () => {
    const records = result.records || [];
    const hasRecords = records.length > 0;
    const dohUsed = result.doh || (result.resolver && String(result.resolver).startsWith('doh') ? result.resolver : null);
    return (
      <>
        <ToolResultHead
          icon={hasRecords ? 'CircleCheck' : 'CircleAlert'}
          tone={hasRecords ? 'success' : 'warning'}
          title={result.domain}
          badges={[
            { label: result.type || recordType },
            { label: `${records.length} registro${records.length === 1 ? '' : 's'}`, tone: hasRecords ? 'success' : 'warning' },
            dohUsed ? { label: 'DoH', tone: 'accent', icon: 'Lock' } : null
          ]}
          meta={result.queryTime != null ? `${result.queryTime} ms` : null}
        />
        <ToolStatGrid
          items={[
            { label: 'Tipo', value: result.type || recordType },
            { label: 'Registros', value: records.length, tone: hasRecords ? 'success' : 'warning' },
            { label: 'Resolver usado', value: formatResolver(result.resolver) },
            { label: 'Tiempo de consulta', value: result.queryTime != null ? `${result.queryTime} ms` : '—', tone: 'accent' },
            result.ttl != null ? { label: 'TTL', value: `${result.ttl} s` } : null
          ]}
        />
        {hasRecords ? (
          <ToolTable
            value={records}
            columns={columns}
            filter={records.length > 8}
            exportName={`dns-${result.domain}-${result.type || recordType}`}
            header="Registros"
            toolbar={<CopyButton title="Copiar todos los valores" text={() => records.map(recordValue).join('\n')} />}
          />
        ) : (
          <ToolAlert tone="warning">{result.error || 'No se encontraron registros para la consulta'}</ToolAlert>
        )}
      </>
    );
  };

  const renderReverse = () => {
    const hostnames = result.hostnames || [];
    const found = hostnames.length > 0;
    return (
      <>
        <ToolResultHead
          icon={found ? 'CircleCheck' : 'CircleAlert'}
          tone={found ? 'success' : 'warning'}
          title={result.ip}
          badges={[{ label: found ? `${hostnames.length} PTR` : 'Sin PTR', tone: found ? 'success' : 'warning' }]}
          meta={result.queryTime != null ? `${result.queryTime} ms` : null}
        />
        <ToolKeyValue
          rows={[
            { label: 'IP consultada', value: result.ip, mono: true, copy: true },
            { label: 'Resolver usado', value: formatResolver(result.resolver) },
            { label: 'Tiempo de consulta', value: result.queryTime != null ? `${result.queryTime} ms` : null, tone: 'accent' }
          ]}
        />
        {found ? (
          <ToolTable
            value={hostnames.map((hostname) => ({ hostname }))}
            columns={hostnameColumns}
            exportName={`ptr-${result.ip}`}
            header="Hostnames PTR"
          />
        ) : (
          <ToolAlert tone="warning">{result.error || 'No encontrado'}</ToolAlert>
        )}
      </>
    );
  };

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        const entryMode = entry.params?.mode || (entry.params?.ip ? 'reverse' : 'forward');
        setMode(entryMode);
        setFormError(null);
        run.reset();
        if (entryMode === 'reverse') {
          setIp(entry.params?.ip || entry.target);
        } else {
          setDomain(entry.params?.domain || entry.target);
          if (entry.params?.type) setRecordType(entry.params.type);
        }
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => {
        if (entry.params?.ip || entry.params?.mode === 'reverse') {
          setMode('reverse');
          executeReverse(entry.params);
        } else {
          setMode('forward');
          executeForward(entry.params);
        }
      }}
      actions={result ? <ToolActions data={result} onClear={run.reset} /> : null}
      query={query}
      advanced={advanced}
      run={run}
      runLabel={reverse ? ip.trim() : `${domain.trim()} ${recordType}`.trim()}
      error={formError}
    >
      {!result && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon={reverse ? 'ArrowLeftRight' : 'Earth'}
          title={reverse ? 'Consulta el puntero inverso (PTR)' : 'Resuelve registros DNS'}
          description={reverse
            ? 'Introduce una IP para obtener sus hostnames PTR.'
            : 'Introduce un dominio y el tipo de registro. En opciones avanzadas puedes elegir resolver, DoH, timeout y reintentos.'}
        />
      ) : null}
      {result ? (resultIsReverse ? renderReverse() : renderForward()) : null}
    </ToolPage>
  );
};

export default DnsLookupPanel;
