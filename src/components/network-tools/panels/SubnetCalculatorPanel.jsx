import React, { useMemo, useState } from 'react';
import Button from '../../ui/Button';
import { findToolMetadata } from '../toolRegistry';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import { useNetworkToolHistory } from '../../../hooks/useNetworkToolHistory';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolViews,
  ToolField,
  ToolInput,
  ToolNumber,
  ToolTextarea,
  ToolSegmented,
  ToolSwitch,
  ToolResultHead,
  ToolStatGrid,
  ToolKeyValue,
  ToolSection,
  ToolAlert,
  ToolEmpty,
  ToolActions,
  ToolTable,
  CopyButton,
  useToolRun,
  useToolOptions,
  usePersistedState,
  formatDuration
} from '../kit';
import {
  splitByPrefix,
  splitByCount,
  summarizeCidrs,
  ipRangeToCidrs,
  listHosts
} from './subnetMath';
import '../../../styles/components/network-tools-local.css';

const modeItems = (t) => [
  { id: 'calc', label: t('subnet.calc'), icon: 'Calculator' },
  { id: 'split', label: t('subnet.split'), icon: 'Split' },
  { id: 'summarize', label: t('subnet.summarize'), icon: 'Merge' },
  { id: 'range', label: t('subnet.range'), icon: 'Ruler' }
];

const DEFAULTS = {
  hostLimit: 1024,
  splitLimit: 1024,
  showBinary: true
};

const UI_DEFAULTS = {
  splitBy: 'prefix',
  splitPrefix: 26,
  splitCount: 4
};

const clampLimit = (value, fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(4096, Math.max(16, Math.trunc(n)));
};

/** Quita los campos internos (_network…) y deja datos serializables. */
const clean = (obj) => JSON.parse(JSON.stringify(obj, (key, value) => (key.startsWith('_') ? undefined : value)));

const CopyCell = ({ value }) => (
  value ? (
    <span className="nt-local-copycell">
      <span>{value}</span>
      <CopyButton text={String(value)} />
    </span>
  ) : '—'
);

const copyBody = (field) => (row) => <CopyCell value={row[field]} />;

const blockColumns = (t) => [
  { field: 'index', header: '#', width: '64px', sortable: true },
  { field: 'cidr', header: 'CIDR', mono: true, body: copyBody('cidr') },
  { field: 'network', header: t('subnet.network'), mono: true },
  { field: 'firstHost', header: t('subnet.firstHost'), mono: true, body: copyBody('firstHost') },
  { field: 'lastHost', header: t('subnet.lastHost'), mono: true, body: copyBody('lastHost') },
  { field: 'broadcast', header: 'Broadcast', mono: true, body: copyBody('broadcast') },
  { field: 'mask', header: t('common.mask'), mono: true },
  {
    field: 'usable',
    header: t('subnet.usable'),
    sortable: true,
    body: (row) => Number(row.usable).toLocaleString()
  }
];

const HOST_COLUMNS = [
  { field: 'index', header: '#', width: '80px', sortable: true },
  { field: 'ip', header: 'IP', mono: true, body: copyBody('ip') }
];

const cidrList = (blocks) => blocks.map((b) => b.cidr).join('\n');

const SubnetCalculatorPanel = ({ isMobile = false }) => {
  const { t } = useTranslation('tools');
  const tool = findToolMetadata('subnet-calc');
  const MODES = modeItems(t);
  const BLOCK_COLUMNS = blockColumns(t);
  const history = useNetworkToolHistory('subnet-calc');
  const run = useToolRun({ tool: 'subnet-calc', channel: 'network-tools:subnet-calc', history });
  const { options, set, reset, changed } = useToolOptions('subnet-calc', DEFAULTS);
  const [ui, setUi] = usePersistedState('subnet-calc:ui', UI_DEFAULTS);

  const [mode, setMode] = useState('calc');
  const [cidr, setCidr] = useState('');
  const [queryIp, setQueryIp] = useState('');
  const [summaryText, setSummaryText] = useState('');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const [local, setLocal] = useState(null);
  const [localError, setLocalError] = useState(null);
  const [showHosts, setShowHosts] = useState(false);

  const hostLimit = clampLimit(options.hostLimit, DEFAULTS.hostLimit);
  const splitLimit = clampLimit(options.splitLimit, DEFAULTS.splitLimit);
  const setUiValue = (name, value) => setUi((prev) => ({ ...prev, [name]: value }));

  const calcResult = run.result;

  const hosts = useMemo(() => {
    if (!showHosts || !calcResult?.input) return null;
    const res = listHosts(calcResult.input, hostLimit);
    if (!res.ok) return null;
    return { ...res, rows: res.hosts.map((ip, i) => ({ index: i + 1, ip })) };
  }, [showHosts, calcResult, hostLimit]);

  const changeMode = (next) => {
    setMode(next);
    setLocalError(null);
  };

  const executeCalc = async (overrides) => {
    const trimmed = String(overrides?.cidr ?? cidr).trim();
    const ipValue = String(overrides?.ip ?? queryIp).trim();
    if (overrides?.cidr != null) setCidr(String(overrides.cidr));
    if (overrides?.ip != null) setQueryIp(String(overrides.ip));
    if (!trimmed) {
      setLocalError(t('subnet.needCidr'));
      return;
    }
    setLocalError(null);
    setShowHosts(false);
    setLocal(null);
    await run.execute(
      { cidr: trimmed, ip: ipValue || undefined },
      {
        target: ipValue ? t('subnet.ipIn', { ip: ipValue, cidr: trimmed }) : trimmed,
        historyParams: { cidr: trimmed, ip: ipValue },
        summary: (r) => (ipValue
          ? (r.contains ? t('subnet.inside', { ip: ipValue }) : t('subnet.outside', { ip: ipValue }))
          : (r.networkAddress || 'CIDR')),
        isError: (r) => !r || r.success === false,
        errorMessage: (r) => r?.error || t('subnet.calcFailed')
      }
    );
  };

  const executeLocal = () => {
    setLocalError(null);
    run.reset();

    if (mode === 'split') {
      const trimmed = cidr.trim();
      if (!trimmed) {
        setLocalError(t('subnet.needSplit'));
        return;
      }
      const res = ui.splitBy === 'count'
        ? splitByCount(trimmed, ui.splitCount, splitLimit)
        : splitByPrefix(trimmed, ui.splitPrefix, splitLimit);
      if (!res.ok) {
        setLocal(null);
        setLocalError(res.error);
        return;
      }
      setLocal({ mode, ...clean(res), by: ui.splitBy });
      return;
    }

    if (mode === 'summarize') {
      const res = summarizeCidrs(summaryText);
      if (!res.ok) {
        setLocal(null);
        setLocalError(res.error);
        return;
      }
      setLocal({ mode, ...clean(res) });
      return;
    }

    if (mode === 'range') {
      const res = ipRangeToCidrs(rangeStart, rangeEnd);
      if (!res.ok) {
        setLocal(null);
        setLocalError(res.error);
        return;
      }
      setLocal({ mode, ...clean(res), start: rangeStart.trim(), end: rangeEnd.trim() });
    }
  };

  const onRun = () => (mode === 'calc' ? executeCalc() : executeLocal());

  const clearAll = () => {
    run.reset();
    setLocal(null);
    setLocalError(null);
    setShowHosts(false);
  };

  const localHere = local && local.mode === mode ? local : null;
  const hasResult = mode === 'calc' ? !!calcResult : !!localHere;

  const exportData = mode === 'calc' ? calcResult : localHere;

  // --- Barra de consulta por modo ---------------------------------------------------------
  const cidrField = (
    <ToolField label="CIDR" grow hint={t('subnet.ipv4Only')}>
      <ToolInput
        mono
        value={cidr}
        onChange={setCidr}
        placeholder={t('subnet.cidrPh')}
        autoFocus
      />
    </ToolField>
  );

  let queryFields = null;
  if (mode === 'calc') {
    queryFields = (
      <>
        {cidrField}
        <ToolField label={t('subnet.queryIp')} width="200px" hint={t('subnet.queryIpHint')}>
          <ToolInput mono value={queryIp} onChange={setQueryIp} placeholder="192.168.1.25" />
        </ToolField>
      </>
    );
  } else if (mode === 'split') {
    queryFields = (
      <>
        {cidrField}
        <ToolField label={t('subnet.split')}>
          <ToolSegmented
            items={[
              { id: 'prefix', label: t('subnet.byPrefix') },
              { id: 'count', label: t('subnet.byCount') }
            ]}
            value={ui.splitBy}
            onChange={(v) => setUiValue('splitBy', v)}
          />
        </ToolField>
        {ui.splitBy === 'prefix' ? (
          <ToolField label={t('subnet.newPrefix')} width="120px">
            <ToolNumber value={ui.splitPrefix} onChange={(v) => setUiValue('splitPrefix', v)} min={0} max={32} />
          </ToolField>
        ) : (
          <ToolField label={t('subnet.subnetCount')} width="130px">
            <ToolNumber value={ui.splitCount} onChange={(v) => setUiValue('splitCount', v)} min={1} max={65536} />
          </ToolField>
        )}
      </>
    );
  } else if (mode === 'summarize') {
    queryFields = (
      <ToolField label={t('subnet.cidrList')} grow wide hint={t('subnet.cidrListHint')}>
        <ToolTextarea
          mono
          rows={4}
          value={summaryText}
          onChange={setSummaryText}
          placeholder={'192.168.0.0/24\n192.168.1.0/24\n192.168.2.0/23'}
        />
      </ToolField>
    );
  } else {
    queryFields = (
      <>
        <ToolField label={t('subnet.startIp')} grow hint={t('subnet.ipv4Only')}>
          <ToolInput mono value={rangeStart} onChange={setRangeStart} placeholder="192.168.1.10" autoFocus />
        </ToolField>
        <ToolField label={t('subnet.endIp')} grow>
          <ToolInput mono value={rangeEnd} onChange={setRangeEnd} placeholder="192.168.3.200" />
        </ToolField>
      </>
    );
  }

  const runLabels = {
    calc: t('subnet.calc'),
    split: t('subnet.split'),
    summarize: t('subnet.summarize'),
    range: t('subnet.convert')
  };

  const query = (
    <>
      <ToolViews views={MODES} value={mode} onChange={changeMode} />
      <ToolQueryBar
        onRun={onRun}
        running={mode === 'calc' && run.running}
        runLabel={runLabels[mode]}
        runningLabel={t('subnet.calculating')}
        runIcon={MODES.find((m) => m.id === mode).icon}
      >
        {queryFields}
      </ToolQueryBar>
    </>
  );

  const advanced = (
    <ToolAdvanced toolId="subnet-calc" changed={changed} onReset={reset}>
      <ToolField label={t('subnet.hostLimit')} hint={t('subnet.limitHint')}>
        <ToolNumber value={options.hostLimit} onChange={(v) => set('hostLimit', v)} min={16} max={4096} step={16} />
      </ToolField>
      <ToolField label={t('subnet.splitLimit')} hint={t('subnet.limitHint')}>
        <ToolNumber value={options.splitLimit} onChange={(v) => set('splitLimit', v)} min={16} max={4096} step={16} />
      </ToolField>
      <ToolSwitch
        checked={options.showBinary}
        onChange={(v) => set('showBinary', v)}
        label={t('subnet.showBinary')}
        hint={t('subnet.showBinaryHint')}
      />
    </ToolAdvanced>
  );

  // --- Resultados --------------------------------------------------------------------------
  const renderCalc = () => {
    const r = calcResult;
    const badges = [
      r.ipClass ? { label: t('subnet.class', { cls: r.ipClass }), tone: 'accent' } : null,
      r.isPrivate ? { label: t('subnet.private'), tone: 'success' } : null,
      r.queryIp ? { label: r.contains ? t('subnet.inside', { ip: r.queryIp }) : t('subnet.outside', { ip: r.queryIp }), tone: r.contains ? 'success' : 'danger' } : null
    ];
    const total = r.totalHosts != null ? Number(r.totalHosts).toLocaleString() : null;
    const usable = r.usableHosts != null ? Number(r.usableHosts).toLocaleString() : null;
    return (
      <>
        <ToolResultHead
          icon="Calculator"
          tone="accent"
          title={t('subnet.subnetTitle', { input: r.input })}
          badges={badges}
          meta={run.duration ? formatDuration(run.duration) : null}
        />
        <ToolStatGrid
          items={[
            { label: t('subnet.usable'), value: usable, tone: 'success' },
            { label: t('subnet.totalIps'), value: total },
            { label: t('subnet.prefixShort'), value: `/${r.prefix}`, tone: 'accent' },
            { label: t('common.mask'), value: r.subnetMask }
          ]}
        />
        <ToolSection title={t('common.detail')}>
          <ToolKeyValue
            rows={[
              { label: t('subnet.networkAddr'), value: r.networkAddress, mono: true, tone: 'accent', copy: true },
              { label: t('subnet.broadcast'), value: r.broadcastAddress, mono: true, copy: true },
              { label: t('subnet.subnetMask'), value: r.subnetMask, mono: true, copy: true },
              { label: t('subnet.wildcard'), value: r.wildcardMask, mono: true, copy: true },
              { label: t('subnet.firstUsable'), value: r.firstHost, mono: true, tone: 'success', copy: true },
              { label: t('subnet.lastUsable'), value: r.lastHost, mono: true, tone: 'success', copy: true },
              { label: t('subnet.totalAddrs'), value: total, mono: true, copy: r.totalHosts != null ? String(r.totalHosts) : false },
              { label: t('subnet.assignable'), value: usable, mono: true, tone: 'success', copy: r.usableHosts != null ? String(r.usableHosts) : false },
              { label: t('subnet.prefix'), value: `/${r.prefix}`, mono: true, copy: true },
              { label: t('subnet.binaryMask'), value: r.binaryMask, mono: true, copy: true, hide: !options.showBinary || !r.binaryMask }
            ]}
          />
        </ToolSection>
        <ToolSection
          title={t('subnet.hosts')}
          actions={(
            <>
              <Button
                variant="ghost"
                size="sm"
                icon="Split"
                onClick={() => { setCidr(r.input); changeMode('split'); }}
              >
                {t('subnet.splitThis')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={showHosts ? 'X' : 'ListChecks'}
                onClick={() => setShowHosts((v) => !v)}
              >
                {showHosts ? t('subnet.hideHosts') : t('subnet.listHosts')}
              </Button>
            </>
          )}
        >
          {hosts ? (
            <>
              {hosts.truncated ? (
                <ToolAlert tone="warning">
                  {t('subnet.hostsShown', { shown: hosts.hosts.length.toLocaleString(), total: hosts.total.toLocaleString() })}
                </ToolAlert>
              ) : null}
              <ToolTable
                value={hosts.rows}
                columns={HOST_COLUMNS}
                filter
                exportName={`hosts-${String(r.networkAddress || 'red').replace(/\./g, '_')}-${r.prefix}`}
                pageSize={100}
                dataKey="ip"
                toolbar={<CopyButton text={hosts.hosts.join('\n')} title={t('subnet.copyAllIps')} />}
              />
            </>
          ) : null}
        </ToolSection>
      </>
    );
  };

  const renderSplit = () => {
    const r = localHere;
    const sample = r.subnets[0];
    return (
      <>
        <ToolResultHead
          icon="Split"
          tone="accent"
          title={`${r.parent.cidr} → /${r.newPrefix}`}
          badges={[
            { label: t('subnet.subnetCountLabel', { count: r.count.toLocaleString() }), tone: 'accent' },
            r.truncated ? { label: t('subnet.showing', { count: r.subnets.length.toLocaleString() }), tone: 'warning' } : null
          ]}
        />
        <ToolStatGrid
          items={[
            { label: t('subnet.subnets'), value: r.count.toLocaleString(), tone: 'accent' },
            { label: t('subnet.ipsPer'), value: sample.total.toLocaleString() },
            { label: t('subnet.usablePer'), value: sample.usable.toLocaleString(), tone: 'success' },
            r.by === 'count' && r.spare > 0
              ? { label: t('subnet.spare'), value: r.spare.toLocaleString(), hint: t('subnet.spareHint') }
              : null
          ]}
        />
        {r.truncated ? (
          <ToolAlert tone="warning">
            {t('subnet.subnetsShown', { shown: r.subnets.length.toLocaleString(), total: r.count.toLocaleString() })}
          </ToolAlert>
        ) : null}
        <ToolTable
          value={r.subnets}
          columns={BLOCK_COLUMNS}
          filter
          exportName={`subredes-${r.parent.network.replace(/\./g, '_')}-${r.parent.prefix}-a-${r.newPrefix}`}
          pageSize={50}
          dataKey="cidr"
          toolbar={<CopyButton text={cidrList(r.subnets)} title={t('subnet.copyCidrs')} />}
        />
      </>
    );
  };

  const renderSummarize = () => {
    const r = localHere;
    return (
      <>
        <ToolResultHead
          icon="Merge"
          tone="accent"
          title={t('subnet.summarizeResult', { inputs: r.inputs, blocks: r.blocks.length, noun: r.blocks.length === 1 ? t('subnet.block') : t('subnet.blocks') })}
          badges={[{ label: t('subnet.covered', { count: r.covered.toLocaleString() }), tone: 'accent' }]}
        />
        {r.invalid?.length ? (
          <ToolAlert tone="warning" title={t('subnet.ignored')}>
            {r.invalid.join(', ')}
          </ToolAlert>
        ) : null}
        <ToolSection title={t('subnet.supernet')}>
          <ToolKeyValue
            rows={[
              { label: t('subnet.supernetLabel'), value: r.supernet.cidr, mono: true, tone: 'accent', copy: true },
              { label: t('subnet.rangeLabel'), value: `${r.supernet.network} – ${r.supernet.broadcast}`, mono: true },
              { label: t('common.mask'), value: r.supernet.mask, mono: true, copy: true },
              { label: t('subnet.totalIps'), value: r.supernet.total.toLocaleString(), mono: true },
              {
                label: t('subnet.extraIps'),
                value: r.extra.toLocaleString(),
                mono: true,
                tone: r.extra > 0 ? 'warning' : 'success'
              }
            ]}
          />
        </ToolSection>
        <ToolSection title={t('subnet.exactList')}>
          <ToolTable
            value={r.blocks}
            columns={BLOCK_COLUMNS}
            exportName="resumen-cidr"
            pageSize={50}
            dataKey="cidr"
            toolbar={<CopyButton text={cidrList(r.blocks)} title={t('subnet.copyCidrs')} />}
          />
        </ToolSection>
      </>
    );
  };

  const renderRange = () => {
    const r = localHere;
    return (
      <>
        <ToolResultHead
          icon="Ruler"
          tone="accent"
          title={`${r.start} – ${r.end}`}
          badges={[
            { label: t('subnet.cidrCount', { count: r.blocks.length }), tone: 'accent' },
            { label: t('subnet.covered', { count: r.total.toLocaleString() }), tone: 'neutral' }
          ]}
        />
        <ToolTable
          value={r.blocks}
          columns={BLOCK_COLUMNS}
          exportName={`rango-${r.start.replace(/\./g, '_')}-${r.end.replace(/\./g, '_')}`}
          pageSize={50}
          dataKey="cidr"
          toolbar={<CopyButton text={cidrList(r.blocks)} title={t('subnet.copyCidrs')} />}
        />
      </>
    );
  };

  const EMPTY = {
    calc: {
      icon: 'Calculator',
      title: t('subnet.emptyCalcTitle'),
      description: t('subnet.emptyCalcDesc')
    },
    split: {
      icon: 'Split',
      title: t('subnet.emptySplitTitle'),
      description: t('subnet.emptySplitDesc')
    },
    summarize: {
      icon: 'Merge',
      title: t('subnet.emptySumTitle'),
      description: t('subnet.emptySumDesc')
    },
    range: {
      icon: 'Ruler',
      title: t('subnet.emptyRangeTitle'),
      description: t('subnet.emptyRangeDesc')
    }
  };

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        changeMode('calc');
        setCidr(entry.params?.cidr || entry.target);
        setQueryIp(entry.params?.ip || '');
        setLocal(null);
        setShowHosts(false);
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => { changeMode('calc'); executeCalc(entry.params); }}
      actions={hasResult ? <ToolActions data={exportData} onClear={clearAll} /> : null}
      query={query}
      advanced={advanced}
      run={mode === 'calc' ? run : undefined}
      runLabel={cidr.trim()}
      error={localError}
    >
      {!hasResult && !(mode === 'calc' && run.running) && !localError && !(mode === 'calc' && run.status === 'error') ? (
        <ToolEmpty {...EMPTY[mode]} />
      ) : null}
      {mode === 'calc' && calcResult ? renderCalc() : null}
      {mode === 'split' && localHere ? renderSplit() : null}
      {mode === 'summarize' && localHere ? renderSummarize() : null}
      {mode === 'range' && localHere ? renderRange() : null}
    </ToolPage>
  );
};

export default SubnetCalculatorPanel;
