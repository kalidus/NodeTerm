import React, { useEffect, useMemo, useRef, useState } from 'react';
import Badge from '../../ui/Badge';
import { findToolMetadata } from '../toolRegistry';
import { useNetworkToolHistory } from '../../../hooks/useNetworkToolHistory';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolNumber,
  ToolSwitch,
  ToolTextarea,
  ToolSection,
  ToolResultHead,
  ToolKeyValue,
  ToolDetails,
  ToolAlert,
  ToolTable,
  ToolEmpty,
  ToolActions,
  CopyButton,
  useToolRun,
  useToolOptions
} from '../kit';
import { ViewsSlot, CopyCell } from '../domain/shared';
import '../../../styles/components/network-tools-domain.css';

const MAX_IPS = 50;

const DEFAULTS = {
  stopOnError: false,
  pauseMs: 0
};

const STATUS_BADGE = {
  pending: { label: 'En cola', variant: 'neutral' },
  running: { label: 'Consultando', variant: 'accent' },
  ok: { label: 'OK', variant: 'success' },
  error: { label: 'Error', variant: 'danger' },
  cancelled: { label: 'Cancelada', variant: 'warning' }
};

/** Una IP por línea (también admite comas/espacios), sin vacíos, comentarios (#) ni duplicados. */
const parseIps = (text) => {
  const seen = new Set();
  return String(text || '')
    .split('\n')
    .map((line) => line.replace(/#.*$/, ''))
    .flatMap((line) => line.split(/[\s,;]+/))
    .map((v) => v.trim())
    .filter((v) => v && !seen.has(v) && seen.add(v));
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const rangeText = (r) => (r.startAddress && r.endAddress ? `${r.startAddress} – ${r.endAddress}` : '');

const detailRows = (r) => [
  { label: 'IP', value: r.ip, mono: true, copy: true },
  { label: 'Nombre', value: r.name, copy: true },
  { label: 'Handle', value: r.handle, mono: true, copy: true },
  { label: 'País', value: r.country },
  { label: 'Tipo', value: r.type },
  { label: 'Rango', value: rangeText(r), mono: true, copy: true },
  { label: 'CIDR', value: r.cidrs?.length ? r.cidrs.join(', ') : '', mono: true, copy: true },
  { label: 'Organización', value: r.organizations?.length ? r.organizations.join(', ') : '', copy: true },
  { label: 'WHOIS', value: r.port43, mono: true, copy: true }
];

const WhoisIpPanel = ({ isMobile = false, views }) => {
  const tool = findToolMetadata('whois-ip');
  const history = useNetworkToolHistory('whois-ip');
  const run = useToolRun({ tool: 'whois-ip', channel: 'network-tools:whois-ip', history });
  const { options, set, reset, changed } = useToolOptions('whois-ip', DEFAULTS);
  const [ipsText, setIpsText] = useState('');
  const [batch, setBatch] = useState(null);
  const [batchRunning, setBatchRunning] = useState(false);
  const [formError, setFormError] = useState(null);
  const stopRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopRef.current = true;
    };
  }, []);

  const execute = async (overrides) => {
    const ips = parseIps(overrides?.ip != null ? overrides.ip : ipsText);
    if (overrides?.ip != null) setIpsText(ips.join('\n'));
    if (!ips.length) {
      setFormError('Introduce al menos una dirección IP.');
      return;
    }
    if (ips.length > MAX_IPS) {
      setFormError(`Máximo ${MAX_IPS} IPs por consulta (hay ${ips.length}).`);
      return;
    }
    setFormError(null);
    run.reset();
    stopRef.current = false;

    let items = ips.map((ip) => ({ ip, status: 'pending' }));
    const update = (index, patch) => {
      items = items.map((item, i) => (i === index ? { ...item, ...patch } : item));
      if (mountedRef.current) setBatch({ items });
    };
    const cancelFrom = (from) => {
      items = items.map((item, i) => (i >= from && item.status === 'pending' ? { ...item, status: 'cancelled' } : item));
      if (mountedRef.current) setBatch({ items });
    };

    setBatch({ items });
    setBatchRunning(true);

    for (let i = 0; i < ips.length; i += 1) {
      if (stopRef.current) {
        cancelFrom(i);
        break;
      }
      update(i, { status: 'running' });
      let message = null;
      // eslint-disable-next-line no-await-in-loop
      const response = await run.execute({ ip: ips[i] }, {
        target: ips[i],
        historyParams: { ip: ips[i] },
        summary: (r) => r.name || r.handle || 'RDAP',
        keepResult: true,
        errorMessage: (r) => {
          message = r?.error || 'No hubo respuesta RDAP';
          return message;
        }
      });
      if (!mountedRef.current) return;
      if (response) {
        update(i, { status: 'ok', result: response });
      } else if (stopRef.current) {
        update(i, { status: 'cancelled' });
        cancelFrom(i + 1);
        break;
      } else {
        update(i, { status: 'error', error: message || 'Error en WHOIS de IP' });
        if (options.stopOnError) {
          cancelFrom(i + 1);
          break;
        }
      }
      if (options.pauseMs > 0 && i < ips.length - 1 && !stopRef.current) {
        // eslint-disable-next-line no-await-in-loop
        await sleep(options.pauseMs);
      }
    }
    if (mountedRef.current) setBatchRunning(false);
  };

  const clear = () => {
    run.reset();
    setBatch(null);
  };

  const items = batch?.items || [];
  const multi = items.length > 1;
  const okItems = items.filter((i) => i.status === 'ok');
  const errorItems = items.filter((i) => i.status === 'error');
  const doneCount = items.filter((i) => ['ok', 'error', 'cancelled'].includes(i.status)).length;
  const current = items.find((i) => i.status === 'running');

  // Vista de ejecución para ToolPage: cubre todo el lote y cancela la serie completa.
  const runView = useMemo(() => {
    let view = run;
    if (batchRunning && !run.running) view = { ...run, status: 'running', running: true };
    else if (multi && run.status === 'error') view = { ...run, status: 'idle', error: null };
    return {
      ...view,
      cancel: () => {
        stopRef.current = true;
        run.cancel();
      }
    };
  }, [run, batchRunning, multi]);

  const rows = useMemo(() => items.map((item) => {
    const r = item.result || {};
    return {
      ip: item.ip,
      status: item.status,
      statusLabel: (STATUS_BADGE[item.status] || STATUS_BADGE.pending).label,
      name: r.name || '',
      country: r.country || '',
      range: rangeText(r),
      cidr: r.cidrs?.length ? r.cidrs.join(', ') : '',
      organization: r.organizations?.length ? r.organizations.join(', ') : '',
      error: item.error || ''
    };
  }), [items]);

  const columns = useMemo(() => [
    { field: 'ip', header: 'IP', sortable: true, body: (r) => <CopyCell text={r.ip} /> },
    {
      field: 'statusLabel',
      header: 'Estado',
      width: '120px',
      sortable: true,
      body: (r) => {
        const meta = STATUS_BADGE[r.status] || STATUS_BADGE.pending;
        return <Badge variant={meta.variant}>{meta.label}</Badge>;
      }
    },
    { field: 'name', header: 'Nombre', sortable: true, body: (r) => r.name || '—' },
    { field: 'country', header: 'País', width: '80px', sortable: true, body: (r) => r.country || '—' },
    { field: 'range', header: 'Rango', mono: true, body: (r) => r.range || '—' },
    { field: 'cidr', header: 'CIDR', mono: true, body: (r) => r.cidr || '—' },
    { field: 'organization', header: 'Organización', body: (r) => r.organization || '—' },
    { field: 'error', header: 'Detalle', body: (r) => (r.error ? <span className="nt-tone--danger">{r.error}</span> : '—') }
  ], []);

  const summaryText = () => okItems
    .map(({ result: r }) => [r.ip, r.name || '', r.country || '', r.cidrs?.join(' ') || rangeText(r), r.organizations?.join('; ') || ''].join('\t'))
    .join('\n');

  const go = () => execute();

  const query = (
    <ToolQueryBar
      onRun={go}
      running={batchRunning || run.running}
      runLabel={parseIps(ipsText).length > 1 ? `Consultar ${parseIps(ipsText).length} IPs` : 'Consultar'}
      runningLabel="Consultando…"
      runIcon="Search"
    >
      <ViewsSlot views={views} />
      <ToolField label="Direcciones IP" hint="Una por línea · Ctrl+Enter para consultar" grow>
        <ToolTextarea
          mono
          rows={isMobile ? 3 : 2}
          value={ipsText}
          onChange={(v) => { setIpsText(v); setFormError(null); }}
          placeholder={'8.8.8.8\n1.1.1.1'}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              if (!batchRunning && !run.running) go();
            }
          }}
          autoFocus
        />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="whois-ip" changed={changed} onReset={reset}>
      <ToolField label="Pausa entre consultas (ms)" hint="Útil ante límites de RDAP">
        <ToolNumber value={options.pauseMs} onChange={(v) => set('pauseMs', v || 0)} min={0} max={5000} step={100} />
      </ToolField>
      <ToolSwitch
        checked={options.stopOnError}
        onChange={(v) => set('stopOnError', v)}
        label="Detener al primer error"
        hint="Si no, continúa con las demás IPs"
      />
    </ToolAdvanced>
  );

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        const ip = entry.params?.ip || entry.target;
        setIpsText(ip);
        setFormError(null);
        run.reset();
        setBatch(entry.result ? { items: [{ ip, status: 'ok', result: entry.result }] } : null);
      }}
      onRerunHistory={(entry) => execute({ ip: entry.params?.ip || entry.target })}
      actions={okItems.length ? (
        <ToolActions
          data={multi ? okItems.map((i) => i.result) : okItems[0].result}
          onClear={clear}
          extra={multi ? <CopyButton title="Copiar resumen (TSV)" text={summaryText} /> : null}
        />
      ) : null}
      query={query}
      advanced={advanced}
      run={runView}
      runLabel={multi ? `${Math.min(doneCount + 1, items.length)}/${items.length}${current ? ` · ${current.ip}` : ''}` : (current?.ip || '')}
      error={formError}
    >
      {!batch && !batchRunning && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon="MapPin"
          title="Consulta RDAP de una o varias IPs"
          description="Rango anunciado, país y organización. Pega varias IPs (una por línea) para consultarlas en serie."
        />
      ) : null}

      {!multi && okItems.length === 1 ? (
        <>
          <ToolResultHead
            icon="CircleCheck"
            tone="success"
            title={okItems[0].result.ip || okItems[0].ip}
            badges={[
              okItems[0].result.country ? { label: okItems[0].result.country, tone: 'accent' } : null,
              okItems[0].result.type ? { label: okItems[0].result.type } : null
            ]}
          />
          <ToolKeyValue rows={detailRows(okItems[0].result)} />
        </>
      ) : null}

      {multi ? (
        <div className="nt-domain-stack">
          <ToolResultHead
            icon={errorItems.length ? 'CircleAlert' : 'CircleCheck'}
            tone={errorItems.length ? 'warning' : 'success'}
            title={`${items.length} direcciones IP`}
            badges={[
              okItems.length ? { label: `${okItems.length} correcta${okItems.length === 1 ? '' : 's'}`, tone: 'success' } : null,
              errorItems.length ? { label: `${errorItems.length} con error`, tone: 'danger' } : null
            ]}
          />
          <ToolTable
            value={rows}
            columns={columns}
            dataKey="ip"
            filter={rows.length > 8}
            exportName="whois-ip"
            header="Resumen"
            toolbar={okItems.length ? <CopyButton title="Copiar resumen (TSV)" text={summaryText} /> : null}
          />
          {okItems.length ? (
            <ToolSection title="Detalle por IP">
              {okItems.map((item) => (
                <ToolDetails key={item.ip} summary={`${item.ip}${item.result.name ? ` — ${item.result.name}` : ''}`}>
                  <ToolKeyValue rows={detailRows(item.result)} />
                </ToolDetails>
              ))}
            </ToolSection>
          ) : null}
          {!batchRunning && okItems.length === 0 && errorItems.length === items.length ? (
            <ToolAlert tone="danger" title="Error:">Ninguna consulta devolvió datos RDAP.</ToolAlert>
          ) : null}
        </div>
      ) : null}
    </ToolPage>
  );
};

export default WhoisIpPanel;
