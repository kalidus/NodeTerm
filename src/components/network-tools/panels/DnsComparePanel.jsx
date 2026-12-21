import React, { useMemo, useState } from 'react';
import Badge from '../../ui/Badge';
import Button from '../../ui/Button';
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
  ToolSection,
  ToolCard,
  ToolResultHead,
  ToolStatGrid,
  ToolEmpty,
  ToolActions,
  useToolRun,
  useToolOptions
} from '../kit';
import {
  COMPARE_TYPES,
  DEFAULT_COMPARE_RESOLVERS,
  ViewsSlot,
  ValueLines
} from '../domain/shared';
import '../../../styles/components/network-tools-domain.css';

const MAX_RESOLVERS = 12;

const DEFAULTS = {
  resolvers: DEFAULT_COMPARE_RESOLVERS,
  timeout: 4000,
  tries: 1
};

const recordText = (rec) => `${rec.priority != null ? `${rec.priority} ` : ''}${rec.value}`;

/** Filas válidas (con IP o 'system') en el formato que espera el backend. */
const cleanRows = (rows) => (Array.isArray(rows) ? rows : [])
  .map((r) => ({ label: String(r?.label || '').trim(), ip: String(r?.ip || '').trim() }))
  .filter((r) => r.ip);

/**
 * Compara las respuestas: la "mayoritaria" (entre los que devolvieron registros) es la referencia;
 * el resto se marca como divergente.
 */
const analyze = (resolvers) => {
  const lists = resolvers.map((r) => (r.records || []).map(recordText).sort());
  const keys = lists.map((l) => l.join('\n'));
  const counts = new Map();
  keys.forEach((key, i) => {
    if (lists[i].length) counts.set(key, (counts.get(key) || 0) + 1);
  });
  let consensusKey = '';
  let best = 0;
  counts.forEach((n, key) => {
    if (n > best) { best = n; consensusKey = key; }
  });
  return {
    distinct: new Set(keys).size,
    consensusKey,
    consensus: new Set(consensusKey ? consensusKey.split('\n') : []),
    lists,
    keys
  };
};

const DnsComparePanel = ({ isMobile = false, views }) => {
  const tool = findToolMetadata('dns-compare');
  const history = useNetworkToolHistory('dns-compare');
  const run = useToolRun({ tool: 'dns-compare', channel: 'network-tools:dns-compare', history });
  const { options, set, reset, changed } = useToolOptions('dns-compare', DEFAULTS);
  const [domain, setDomain] = useState('');
  const [recordType, setRecordType] = useState('A');
  const [formError, setFormError] = useState(null);

  const rows = Array.isArray(options.resolvers) && options.resolvers.length ? options.resolvers : DEFAULT_COMPARE_RESOLVERS;

  const updateRow = (index, key, value) => set('resolvers', rows.map((r, i) => (i === index ? { ...r, [key]: value } : r)));
  const addRow = () => rows.length < MAX_RESOLVERS && set('resolvers', [...rows, { label: '', ip: '' }]);
  const removeRow = (index) => rows.length > 1 && set('resolvers', rows.filter((_, i) => i !== index));

  const execute = async (overrides) => {
    const target = String(overrides?.domain ?? domain).trim();
    const type = overrides?.type ?? recordType;
    if (overrides?.domain != null) setDomain(target);
    if (overrides?.type != null) setRecordType(type);
    if (!target) {
      setFormError('Introduce un dominio.');
      return;
    }
    setFormError(null);

    const resolvers = cleanRows(overrides?.resolvers || rows);
    const payload = { domain: target, type, timeout: options.timeout || 4000, tries: options.tries || 1 };
    if (resolvers.length) payload.resolvers = resolvers;

    await run.execute(payload, {
      target: `${target} ${type}`,
      historyParams: { domain: target, type, resolvers },
      summary: (r) => {
        const { distinct } = analyze(r.resolvers || []);
        return distinct <= 1 ? 'Coinciden' : `${distinct} respuestas distintas`;
      }
    });
  };

  const result = run.result;
  const analysis = useMemo(() => (result ? analyze(result.resolvers || []) : null), [result]);

  const query = (
    <ToolQueryBar onRun={() => execute()} running={run.running} runLabel="Comparar" runningLabel="Comparando…" runIcon="Columns3">
      <ViewsSlot views={views} />
      <ToolField label="Dominio" grow>
        <ToolInput
          value={domain}
          onChange={(v) => { setDomain(v); setFormError(null); }}
          placeholder="ejemplo.com"
          error={!!formError}
          autoFocus
        />
      </ToolField>
      <ToolField label="Tipo" width="160px">
        <ToolSelect value={recordType} onChange={setRecordType} options={COMPARE_TYPES} />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="dns-compare" changed={changed} onReset={reset}>
      <ToolField label="Timeout (ms)">
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v)} min={200} max={60000} step={100} />
      </ToolField>
      <ToolField label="Reintentos" hint="Intentos por servidor">
        <ToolNumber value={options.tries} onChange={(v) => set('tries', v)} min={1} max={5} />
      </ToolField>
      <div className="nt-adv__full nt-domain-resolvers">
        <span className="nt-field__label">Resolvers a comparar</span>
        {rows.map((row, index) => (
          <div className="nt-domain-resolver-row" key={index}>
            <ToolInput
              value={row.label}
              onChange={(v) => updateRow(index, 'label', v)}
              placeholder="Nombre"
              aria-label={`Nombre del resolver ${index + 1}`}
            />
            <ToolInput
              mono
              value={row.ip}
              onChange={(v) => updateRow(index, 'ip', v)}
              placeholder="IP (o «system»)"
              aria-label={`IP del resolver ${index + 1}`}
            />
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              icon="Trash2"
              title="Quitar resolver"
              disabled={rows.length <= 1}
              onClick={() => removeRow(index)}
            />
          </div>
        ))}
        <div className="nt-domain-row-actions">
          <Button variant="secondary" size="sm" icon="Plus" onClick={addRow} disabled={rows.length >= MAX_RESOLVERS}>
            Añadir resolver
          </Button>
          <Button variant="ghost" size="sm" icon="RotateCcw" onClick={() => set('resolvers', DEFAULT_COMPARE_RESOLVERS)}>
            Restaurar por defecto
          </Button>
          <span className="nt-domain-note">Las filas sin IP se ignoran. Máximo {MAX_RESOLVERS}.</span>
        </div>
      </div>
    </ToolAdvanced>
  );

  const renderResult = () => {
    const list = result.resolvers || [];
    const same = analysis.distinct <= 1;
    const timed = list.filter((r) => typeof r.queryTime === 'number');
    const fastest = timed.length ? timed.reduce((a, b) => (b.queryTime < a.queryTime ? b : a)) : null;
    const slowest = timed.length ? timed.reduce((a, b) => (b.queryTime > a.queryTime ? b : a)) : null;

    return (
      <>
        <ToolResultHead
          icon="Columns3"
          tone={same ? 'success' : 'warning'}
          title={result.domain}
          badges={[
            { label: result.type },
            { label: same ? 'Coinciden' : 'Difieren', tone: same ? 'success' : 'warning', icon: same ? 'CircleCheck' : 'TriangleAlert' }
          ]}
          meta={`${list.length} resolvers`}
        />
        <ToolStatGrid
          items={[
            { label: 'Resolvers', value: list.length },
            { label: 'Respuestas distintas', value: analysis.distinct, tone: same ? 'success' : 'warning' },
            fastest ? { label: 'Más rápido', value: `${fastest.queryTime} ms`, hint: fastest.label, tone: 'accent' } : null,
            slowest ? { label: 'Más lento', value: `${slowest.queryTime} ms`, hint: slowest.label } : null
          ]}
        />
        <ToolSection title="Respuestas por resolver">
          <div className="nt-domain-grid">
            {list.map((resolver, i) => {
              const records = resolver.records || [];
              const hasRecords = records.length > 0;
              const matches = hasRecords && analysis.keys[i] === analysis.consensusKey;
              const diverges = hasRecords && !matches;
              const own = new Set(analysis.lists[i]);
              const missing = diverges ? [...analysis.consensus].filter((v) => !own.has(v)) : [];
              const lines = [
                ...records.map((rec) => {
                  const text = recordText(rec);
                  return { text, tone: diverges && !analysis.consensus.has(text) ? 'warning' : null };
                }),
                ...missing.map((text) => ({ text, missing: true }))
              ];
              return (
                <ToolCard key={resolver.id || i} className={`nt-domain-item ${diverges ? 'nt-domain-item--diff' : ''}`}>
                  <div className="nt-domain-card__head">
                    <span className="nt-domain-card__title">{resolver.label}</span>
                    {!hasRecords ? <Badge variant="danger">Sin respuesta</Badge> : null}
                    {matches ? <Badge variant={same ? 'success' : 'neutral'}>{same ? 'Coincide' : 'Mayoría'}</Badge> : null}
                    {diverges ? <Badge variant="warning" icon="TriangleAlert">Difiere</Badge> : null}
                  </div>
                  <div className="nt-domain-note">
                    {(resolver.servers && resolver.servers.length) ? resolver.servers.join(', ') : 'Resolver del sistema'}
                    {resolver.queryTime != null ? ` · ${resolver.queryTime} ms` : ''}
                  </div>
                  {hasRecords ? (
                    <ValueLines lines={lines} />
                  ) : (
                    <div className="nt-tone--warning">{resolver.error || 'Sin registros'}</div>
                  )}
                  {diverges && missing.length ? (
                    <div className="nt-domain-note">Tachado: valores de la mayoría que este resolver no devuelve.</div>
                  ) : null}
                </ToolCard>
              );
            })}
          </div>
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
        setDomain(entry.params?.domain || '');
        if (entry.params?.type) setRecordType(entry.params.type);
        setFormError(null);
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => execute(entry.params)}
      actions={result ? <ToolActions data={result} onClear={run.reset} /> : null}
      query={query}
      advanced={advanced}
      run={run}
      runLabel={`${domain.trim()} ${recordType}`.trim()}
      error={formError}
    >
      {!result && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon="Columns3"
          title="Compara resolvers"
          description="Lanza la misma consulta en el resolver del sistema, Cloudflare, Google y Quad9 (editable en opciones avanzadas) y detecta divergencias."
        />
      ) : null}
      {result ? renderResult() : null}
    </ToolPage>
  );
};

export default DnsComparePanel;
