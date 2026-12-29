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
  getDnsTypes,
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
const recordExtra = (rec, t) => {
  if (rec == null) return '';
  if (rec.type === 'SRV') {
    return [rec.weight != null ? t('dns.weight', { value: rec.weight }) : null, rec.port != null ? t('dns.port', { value: rec.port }) : null].filter(Boolean).join(' · ');
  }
  if (rec.type === 'SOA' || rec.nsname) {
    return [
      rec.serial != null ? t('dns.serial', { value: rec.serial }) : null,
      rec.refresh != null ? t('dns.refresh', { value: rec.refresh }) : null,
      rec.retry != null ? t('dns.retry', { value: rec.retry }) : null,
      rec.expire != null ? t('dns.expire', { value: rec.expire }) : null,
      rec.minttl != null ? t('dns.minTtl', { value: rec.minttl }) : null
    ].filter(Boolean).join(' · ');
  }
  if (rec.ttl != null) return `TTL ${rec.ttl}s`;
  return '';
};

const DnsLookupPanel = ({ isMobile = false, initialMode = 'forward', views }) => {
  const { t, locale } = useTranslation('tools');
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

  const MODES = useMemo(() => [
    { id: 'forward', label: t('dns.forward') },
    { id: 'reverse', label: t('dns.reverse') }
  ], [t, locale]);

  const DOH_OPTIONS = useMemo(() => [
    { label: t('dns.dohNone'), value: 'none' },
    { label: 'Cloudflare (DoH)', value: 'cloudflare' },
    { label: 'Google (DoH)', value: 'google' }
  ], [t, locale]);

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
      setFormError(t('dns.needDomain'));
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
        return count ? t('dns.summaryRecords', { type, count }) : type;
      },
      // Sin registros no es un fallo: se muestra como aviso dentro del resultado.
      isError: (r) => !r || (r.success === false && !Array.isArray(r.records))
    });
  };

  const executeReverse = async (overrides) => {
    const target = String(overrides?.ip ?? ip).trim();
    if (overrides?.ip != null) setIp(target);
    if (!target) {
      setFormError(t('dns.needIp'));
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
      summary: (r) => r.hostnames?.[0] || r.hostname || t('dns.noPtr'),
      isError: (r) => !r || (r.success === false && !Array.isArray(r.hostnames))
    });
  };

  const go = () => (reverse ? executeReverse() : executeForward());

  const query = (
    <ToolQueryBar onRun={go} running={run.running} runLabel={t('kit.search')} runningLabel={t('kit.searching')} runIcon="Search">
      <ViewsSlot views={views} />
      <div className="nt-field">
        <span className="nt-field__label">{t('common.mode')}</span>
        <ToolSegmented items={MODES} value={mode} onChange={switchMode} />
      </div>
      {reverse ? (
        <ToolField label={t('dns.ipAddress')} grow>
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
          <ToolField label={t('common.domain')} grow>
            <ToolInput
              value={domain}
              onChange={(v) => { setDomain(v); setFormError(null); }}
              placeholder={t('common.exampleDomain')}
              error={!!formError}
              autoFocus
            />
          </ToolField>
          <ToolField label={t('common.type')} width="180px">
            <ToolSelect value={recordType} onChange={setRecordType} options={getDnsTypes()} />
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
        hint={dohActive ? t('dns.dohIgnored') : t('common.emptyResolver')}
      />
      {!reverse ? (
        <ToolField label={t('dns.doh')}>
          <ToolSelect value={options.doh} onChange={(v) => set('doh', v)} options={DOH_OPTIONS} />
        </ToolField>
      ) : null}
      <ToolField label={t('common.timeoutMs')}>
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v)} min={200} max={60000} step={100} />
      </ToolField>
      {!reverse ? (
        <ToolField label={t('common.retries')} hint={t('common.tries')}>
          <ToolNumber value={options.tries} onChange={(v) => set('tries', v)} min={1} max={5} />
        </ToolField>
      ) : null}
    </ToolAdvanced>
  );

  const columns = useMemo(() => {
    const extraNeeded = Array.isArray(result?.records) && result.records.some((r) => recordExtra(r, t));
    const cols = [
      {
        field: 'type',
        header: t('common.type'),
        width: '90px',
        sortable: true,
        body: (r) => <Badge variant="accent">{r.type}</Badge>
      },
      {
        field: 'value',
        header: t('common.value'),
        exportValue: recordValue,
        body: (r) => <CopyCell text={recordValue(r)} />
      },
      {
        field: 'priority',
        header: t('common.priority'),
        width: '100px',
        sortable: true,
        body: (r) => (r.priority !== undefined && r.priority !== null ? r.priority : '—')
      }
    ];
    if (extraNeeded) {
      cols.push({ field: 'extra', header: t('common.detail'), exportValue: (r) => recordExtra(r, t), body: (r) => recordExtra(r, t) || '—' });
    }
    return cols;
  }, [result, t, locale]);

  const hostnameColumns = useMemo(() => [
    { field: 'hostname', header: t('dns.hostnamePtr'), exportValue: (r) => r.hostname, body: (r) => <CopyCell text={r.hostname} /> }
  ], [t, locale]);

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
            { label: records.length === 1 ? t('dns.recordCount', { count: records.length }) : t('dns.recordCountPlural', { count: records.length }), tone: hasRecords ? 'success' : 'warning' },
            dohUsed ? { label: 'DoH', tone: 'accent', icon: 'Lock' } : null
          ]}
          meta={result.queryTime != null ? `${result.queryTime} ms` : null}
        />
        <ToolStatGrid
          items={[
            { label: t('common.type'), value: result.type || recordType },
            { label: t('common.records'), value: records.length, tone: hasRecords ? 'success' : 'warning' },
            { label: t('common.resolverUsed'), value: formatResolver(result.resolver) },
            { label: t('common.queryTime'), value: result.queryTime != null ? `${result.queryTime} ms` : '—', tone: 'accent' },
            result.ttl != null ? { label: 'TTL', value: `${result.ttl} s` } : null
          ]}
        />
        {hasRecords ? (
          <ToolTable
            value={records}
            columns={columns}
            filter={records.length > 8}
            exportName={`dns-${result.domain}-${result.type || recordType}`}
            header={t('common.records')}
            toolbar={<CopyButton title={t('common.copyAllValues')} text={() => records.map(recordValue).join('\n')} />}
          />
        ) : (
          <ToolAlert tone="warning">{result.error || t('dns.noRecords')}</ToolAlert>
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
          badges={[{ label: found ? `${hostnames.length} PTR` : t('dns.noPtr'), tone: found ? 'success' : 'warning' }]}
          meta={result.queryTime != null ? `${result.queryTime} ms` : null}
        />
        <ToolKeyValue
          rows={[
            { label: t('dns.queriedIp'), value: result.ip, mono: true, copy: true },
            { label: t('common.resolverUsed'), value: formatResolver(result.resolver) },
            { label: t('common.queryTime'), value: result.queryTime != null ? `${result.queryTime} ms` : null, tone: 'accent' }
          ]}
        />
        {found ? (
          <ToolTable
            value={hostnames.map((hostname) => ({ hostname }))}
            columns={hostnameColumns}
            exportName={`ptr-${result.ip}`}
            header={t('dns.hostnamesPtr')}
          />
        ) : (
          <ToolAlert tone="warning">{result.error || t('dns.notFound')}</ToolAlert>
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
          title={reverse ? t('dns.emptyReverseTitle') : t('dns.emptyForwardTitle')}
          description={reverse ? t('dns.emptyReverseDesc') : t('dns.emptyForwardDesc')}
        />
      ) : null}
      {result ? (resultIsReverse ? renderReverse() : renderForward()) : null}
    </ToolPage>
  );
};

export default DnsLookupPanel;
