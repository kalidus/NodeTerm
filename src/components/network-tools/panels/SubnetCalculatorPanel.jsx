import React, { useMemo, useState } from 'react';
import Button from '../../ui/Button';
import { findToolMetadata } from '../toolRegistry';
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

const MODES = [
  { id: 'calc', label: 'Calcular', icon: 'Calculator' },
  { id: 'split', label: 'Dividir', icon: 'Split' },
  { id: 'summarize', label: 'Resumir', icon: 'Merge' },
  { id: 'range', label: 'Rango → CIDR', icon: 'Ruler' }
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

const BLOCK_COLUMNS = [
  { field: 'index', header: '#', width: '64px', sortable: true },
  { field: 'cidr', header: 'CIDR', mono: true, body: copyBody('cidr') },
  { field: 'network', header: 'Red', mono: true },
  { field: 'firstHost', header: 'Primer host', mono: true, body: copyBody('firstHost') },
  { field: 'lastHost', header: 'Último host', mono: true, body: copyBody('lastHost') },
  { field: 'broadcast', header: 'Broadcast', mono: true, body: copyBody('broadcast') },
  { field: 'mask', header: 'Máscara', mono: true },
  {
    field: 'usable',
    header: 'Hosts útiles',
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
  const tool = findToolMetadata('subnet-calc');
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
      setLocalError('Por favor, introduce una dirección IP con máscara CIDR (ej: 192.168.1.0/24).');
      return;
    }
    setLocalError(null);
    setShowHosts(false);
    setLocal(null);
    await run.execute(
      { cidr: trimmed, ip: ipValue || undefined },
      {
        target: ipValue ? `${ipValue} en ${trimmed}` : trimmed,
        historyParams: { cidr: trimmed, ip: ipValue },
        summary: (r) => (ipValue
          ? (r.contains ? `${ipValue} dentro` : `${ipValue} fuera`)
          : (r.networkAddress || 'CIDR')),
        isError: (r) => !r || r.success === false,
        errorMessage: (r) => r?.error || 'No se pudieron calcular los parámetros de la subred'
      }
    );
  };

  const executeLocal = () => {
    setLocalError(null);
    run.reset();

    if (mode === 'split') {
      const trimmed = cidr.trim();
      if (!trimmed) {
        setLocalError('Introduce el CIDR que quieres dividir (ej: 10.0.0.0/16).');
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
    <ToolField label="CIDR" grow hint="Solo IPv4">
      <ToolInput
        mono
        value={cidr}
        onChange={setCidr}
        placeholder="192.168.1.0/24 o 10.0.0.0/16"
        autoFocus
      />
    </ToolField>
  );

  let queryFields = null;
  if (mode === 'calc') {
    queryFields = (
      <>
        {cidrField}
        <ToolField label="IP (opcional)" width="200px" hint="¿Está dentro de la red?">
          <ToolInput mono value={queryIp} onChange={setQueryIp} placeholder="192.168.1.25" />
        </ToolField>
      </>
    );
  } else if (mode === 'split') {
    queryFields = (
      <>
        {cidrField}
        <ToolField label="Dividir">
          <ToolSegmented
            items={[
              { id: 'prefix', label: 'Por prefijo' },
              { id: 'count', label: 'Por nº de subredes' }
            ]}
            value={ui.splitBy}
            onChange={(v) => setUiValue('splitBy', v)}
          />
        </ToolField>
        {ui.splitBy === 'prefix' ? (
          <ToolField label="Nuevo prefijo" width="120px">
            <ToolNumber value={ui.splitPrefix} onChange={(v) => setUiValue('splitPrefix', v)} min={0} max={32} />
          </ToolField>
        ) : (
          <ToolField label="Nº de subredes" width="130px">
            <ToolNumber value={ui.splitCount} onChange={(v) => setUiValue('splitCount', v)} min={1} max={65536} />
          </ToolField>
        )}
      </>
    );
  } else if (mode === 'summarize') {
    queryFields = (
      <ToolField label="CIDR o IPs (uno por línea)" grow wide hint="Solo IPv4. Se admiten IPs sueltas (/32).">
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
        <ToolField label="IP inicial" grow hint="Solo IPv4">
          <ToolInput mono value={rangeStart} onChange={setRangeStart} placeholder="192.168.1.10" autoFocus />
        </ToolField>
        <ToolField label="IP final" grow>
          <ToolInput mono value={rangeEnd} onChange={setRangeEnd} placeholder="192.168.3.200" />
        </ToolField>
      </>
    );
  }

  const runLabels = {
    calc: 'Calcular',
    split: 'Dividir',
    summarize: 'Resumir',
    range: 'Convertir'
  };

  const query = (
    <>
      <ToolViews views={MODES} value={mode} onChange={changeMode} />
      <ToolQueryBar
        onRun={onRun}
        running={mode === 'calc' && run.running}
        runLabel={runLabels[mode]}
        runningLabel="Calculando…"
        runIcon={MODES.find((m) => m.id === mode).icon}
      >
        {queryFields}
      </ToolQueryBar>
    </>
  );

  const advanced = (
    <ToolAdvanced toolId="subnet-calc" changed={changed} onReset={reset}>
      <ToolField label="Límite de hosts a listar" hint="Máx. 4096 (por defecto 1024)">
        <ToolNumber value={options.hostLimit} onChange={(v) => set('hostLimit', v)} min={16} max={4096} step={16} />
      </ToolField>
      <ToolField label="Límite de subredes al dividir" hint="Máx. 4096 (por defecto 1024)">
        <ToolNumber value={options.splitLimit} onChange={(v) => set('splitLimit', v)} min={16} max={4096} step={16} />
      </ToolField>
      <ToolSwitch
        checked={options.showBinary}
        onChange={(v) => set('showBinary', v)}
        label="Mostrar máscara en binario"
        hint="En el modo Calcular"
      />
    </ToolAdvanced>
  );

  // --- Resultados --------------------------------------------------------------------------
  const renderCalc = () => {
    const r = calcResult;
    const badges = [
      r.ipClass ? { label: `Clase ${r.ipClass}`, tone: 'accent' } : null,
      r.isPrivate ? { label: 'Red privada', tone: 'success' } : null,
      r.queryIp ? { label: r.contains ? `${r.queryIp} dentro` : `${r.queryIp} fuera`, tone: r.contains ? 'success' : 'danger' } : null
    ];
    const total = r.totalHosts != null ? Number(r.totalHosts).toLocaleString() : null;
    const usable = r.usableHosts != null ? Number(r.usableHosts).toLocaleString() : null;
    return (
      <>
        <ToolResultHead
          icon="Calculator"
          tone="accent"
          title={`Subred: ${r.input}`}
          badges={badges}
          meta={run.duration ? formatDuration(run.duration) : null}
        />
        <ToolStatGrid
          items={[
            { label: 'Hosts útiles', value: usable, tone: 'success' },
            { label: 'Total de IPs', value: total },
            { label: 'Prefijo', value: `/${r.prefix}`, tone: 'accent' },
            { label: 'Máscara', value: r.subnetMask }
          ]}
        />
        <ToolSection title="Detalle">
          <ToolKeyValue
            rows={[
              { label: 'Dirección de red', value: r.networkAddress, mono: true, tone: 'accent', copy: true },
              { label: 'Dirección de broadcast', value: r.broadcastAddress, mono: true, copy: true },
              { label: 'Máscara de subred', value: r.subnetMask, mono: true, copy: true },
              { label: 'Máscara wildcard', value: r.wildcardMask, mono: true, copy: true },
              { label: 'Primer host utilizable', value: r.firstHost, mono: true, tone: 'success', copy: true },
              { label: 'Último host utilizable', value: r.lastHost, mono: true, tone: 'success', copy: true },
              { label: 'Total de direcciones IP', value: total, mono: true, copy: r.totalHosts != null ? String(r.totalHosts) : false },
              { label: 'Hosts útiles asignables', value: usable, mono: true, tone: 'success', copy: r.usableHosts != null ? String(r.usableHosts) : false },
              { label: 'Prefijo CIDR', value: `/${r.prefix}`, mono: true, copy: true },
              { label: 'Máscara en binario', value: r.binaryMask, mono: true, copy: true, hide: !options.showBinary || !r.binaryMask }
            ]}
          />
        </ToolSection>
        <ToolSection
          title="Hosts"
          actions={(
            <>
              <Button
                variant="ghost"
                size="sm"
                icon="Split"
                onClick={() => { setCidr(r.input); changeMode('split'); }}
              >
                Dividir esta red
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={showHosts ? 'X' : 'ListChecks'}
                onClick={() => setShowHosts((v) => !v)}
              >
                {showHosts ? 'Ocultar hosts' : 'Listar hosts'}
              </Button>
            </>
          )}
        >
          {hosts ? (
            <>
              {hosts.truncated ? (
                <ToolAlert tone="warning">
                  Se muestran los primeros {hosts.hosts.length.toLocaleString()} de {hosts.total.toLocaleString()} hosts (límite en opciones avanzadas).
                </ToolAlert>
              ) : null}
              <ToolTable
                value={hosts.rows}
                columns={HOST_COLUMNS}
                filter
                exportName={`hosts-${String(r.networkAddress || 'red').replace(/\./g, '_')}-${r.prefix}`}
                pageSize={100}
                dataKey="ip"
                toolbar={<CopyButton text={hosts.hosts.join('\n')} title="Copiar todas las IPs" />}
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
            { label: `${r.count.toLocaleString()} subredes`, tone: 'accent' },
            r.truncated ? { label: `Mostrando ${r.subnets.length.toLocaleString()}`, tone: 'warning' } : null
          ]}
        />
        <ToolStatGrid
          items={[
            { label: 'Subredes', value: r.count.toLocaleString(), tone: 'accent' },
            { label: 'IPs por subred', value: sample.total.toLocaleString() },
            { label: 'Hosts útiles por subred', value: sample.usable.toLocaleString(), tone: 'success' },
            r.by === 'count' && r.spare > 0
              ? { label: 'Subredes libres', value: r.spare.toLocaleString(), hint: 'Espacio sin asignar del bloque' }
              : null
          ]}
        />
        {r.truncated ? (
          <ToolAlert tone="warning">
            Se muestran las primeras {r.subnets.length.toLocaleString()} de {r.count.toLocaleString()} subredes (límite en opciones avanzadas).
          </ToolAlert>
        ) : null}
        <ToolTable
          value={r.subnets}
          columns={BLOCK_COLUMNS}
          filter
          exportName={`subredes-${r.parent.network.replace(/\./g, '_')}-${r.parent.prefix}-a-${r.newPrefix}`}
          pageSize={50}
          dataKey="cidr"
          toolbar={<CopyButton text={cidrList(r.subnets)} title="Copiar todos los CIDR" />}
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
          title={`${r.inputs} entradas → ${r.blocks.length} ${r.blocks.length === 1 ? 'bloque' : 'bloques'}`}
          badges={[{ label: `${r.covered.toLocaleString()} IPs`, tone: 'accent' }]}
        />
        {r.invalid?.length ? (
          <ToolAlert tone="warning" title="Entradas ignoradas:">
            {r.invalid.join(', ')}
          </ToolAlert>
        ) : null}
        <ToolSection title="Supernet mínimo (un único CIDR que lo cubre todo)">
          <ToolKeyValue
            rows={[
              { label: 'Supernet', value: r.supernet.cidr, mono: true, tone: 'accent', copy: true },
              { label: 'Rango', value: `${r.supernet.network} – ${r.supernet.broadcast}`, mono: true },
              { label: 'Máscara', value: r.supernet.mask, mono: true, copy: true },
              { label: 'Total de IPs', value: r.supernet.total.toLocaleString(), mono: true },
              {
                label: 'IPs de más (no incluidas en la entrada)',
                value: r.extra.toLocaleString(),
                mono: true,
                tone: r.extra > 0 ? 'warning' : 'success'
              }
            ]}
          />
        </ToolSection>
        <ToolSection title="Lista mínima exacta (sin direcciones de más)">
          <ToolTable
            value={r.blocks}
            columns={BLOCK_COLUMNS}
            exportName="resumen-cidr"
            pageSize={50}
            dataKey="cidr"
            toolbar={<CopyButton text={cidrList(r.blocks)} title="Copiar todos los CIDR" />}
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
            { label: `${r.blocks.length} CIDR`, tone: 'accent' },
            { label: `${r.total.toLocaleString()} IPs`, tone: 'neutral' }
          ]}
        />
        <ToolTable
          value={r.blocks}
          columns={BLOCK_COLUMNS}
          exportName={`rango-${r.start.replace(/\./g, '_')}-${r.end.replace(/\./g, '_')}`}
          pageSize={50}
          dataKey="cidr"
          toolbar={<CopyButton text={cidrList(r.blocks)} title="Copiar todos los CIDR" />}
        />
      </>
    );
  };

  const EMPTY = {
    calc: {
      icon: 'Calculator',
      title: 'Calcula red, broadcast y rango utilizable',
      description: 'Introduce una notación CIDR (ej: 192.168.1.0/24) para obtener red, broadcast, máscara, rango utilizable y binario. Opcionalmente indica una IP para saber si pertenece a la red.'
    },
    split: {
      icon: 'Split',
      title: 'Divide una red en subredes',
      description: 'Elige un CIDR y divídelo por nuevo prefijo (p. ej. /24 → /26) o por número de subredes. Solo IPv4.'
    },
    summarize: {
      icon: 'Merge',
      title: 'Resume varios CIDR',
      description: 'Pega una lista de redes (una por línea). Obtendrás la lista mínima exacta y el supernet que las agrupa. Solo IPv4.'
    },
    range: {
      icon: 'Ruler',
      title: 'Convierte un rango de IPs en CIDR',
      description: 'Indica la IP inicial y final para obtener la lista mínima de bloques CIDR que lo cubren. Solo IPv4.'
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
