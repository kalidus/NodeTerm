import React, { useEffect, useMemo, useState } from 'react';
import Icon from '../ui/Icon';
import AppDialog from '../ui/AppDialog';
import { findToolMetadata } from './toolRegistry';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolInput,
  ToolNumber,
  ToolSelect,
  ToolStatGrid,
  ToolTable,
  ToolAlert,
  ToolEmpty,
  CopyButton,
  usePersistedState,
  useToolOptions,
  useToolRun
} from './kit';
import '../../styles/components/network-tools-vulns.css';

const RANGE_OPTIONS = [
  { label: '1 mes', value: '1M', days: 30 },
  { label: '3 meses', value: '3M', days: 90 },
  { label: '6 meses', value: '6M', days: 180 },
  { label: '1 año', value: '1Y', days: 365 },
  { label: '2 años', value: '2Y', days: 730 },
  { label: '3 años', value: '3Y', days: 1095 },
  { label: '5 años', value: '5Y', days: 1825 }
];

const QUERY_DEFAULTS = { range: '1M', minScore: 9.0 };
const ADV_DEFAULTS = { showCritical: true, showHigh: true };

const severityOf = (score) => {
  const value = Number(score) || 0;
  if (value >= 9.0) return { key: 'critical', label: 'Crítica' };
  if (value >= 7.0) return { key: 'high', label: 'Alta' };
  if (value >= 4.0) return { key: 'medium', label: 'Media' };
  return { key: 'low', label: 'Baja' };
};

const formatDate = (value) => {
  if (!value) return 'Desconocida';
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return String(value);
  }
};

const openExternal = (url) => {
  if (window.electron?.import?.openExternal) {
    window.electron.import.openExternal(url);
  } else if (window.electronAPI?.openExternal) {
    window.electronAPI.openExternal(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
};

const RecentVulnsPanel = ({ isMobile = false }) => {
  const tool = findToolMetadata('recent-vulns');
  const run = useToolRun({ tool: 'recent-vulns', channel: 'network-tools:get-recent-vulns' });
  const [query, setQuery] = usePersistedState('recent-vulns:query', QUERY_DEFAULTS);
  const { options, set, reset, changed } = useToolOptions('recent-vulns', ADV_DEFAULTS);
  const [keyword, setKeyword] = useState('');
  const [selectedVuln, setSelectedVuln] = useState(null);
  const [detailsVisible, setDetailsVisible] = useState(false);

  const rangeObj = RANGE_OPTIONS.find((o) => o.value === query.range) || RANGE_OPTIONS[0];

  const search = () => {
    const minScore = Math.max(7.0, Math.min(10.0, query.minScore ?? 9.0));
    return run.execute(
      { minScore, days: rangeObj.days },
      { skipHistory: true, isError: (r) => !r || r.success === false, errorMessage: (r) => r?.error || 'Error al obtener la lista de vulnerabilidades de NVD.' }
    );
  };

  // Carga inicial y al cambiar el periodo.
  useEffect(() => {
    search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.range]);

  const response = run.result;
  const vulnerabilities = useMemo(
    () => (Array.isArray(response?.vulnerabilities) ? response.vulnerabilities : []),
    [response]
  );

  const counts = useMemo(() => ({
    critical: vulnerabilities.filter((v) => v.score >= 9.0).length,
    high: vulnerabilities.filter((v) => v.score >= 7.0 && v.score < 9.0).length
  }), [vulnerabilities]);

  // Filtros del renderer: palabra clave/vendor y chips de severidad.
  const rows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return vulnerabilities
      .filter((v) => {
        if (v.score >= 9.0) return options.showCritical;
        if (v.score >= 7.0) return options.showHigh;
        return true;
      })
      .filter((v) => !q || `${v.cve} ${v.description}`.toLowerCase().includes(q))
      .map((v) => ({
        ...v,
        severityLabel: severityOf(v.score).label,
        publishedDate: v.published ? String(v.published).slice(0, 10) : ''
      }));
  }, [vulnerabilities, keyword, options.showCritical, options.showHigh]);

  const stats = useMemo(() => {
    const total = rows.length;
    const avg = total > 0 ? (rows.reduce((acc, curr) => acc + (Number(curr.score) || 0), 0) / total).toFixed(2) : '0.00';
    return { total, avg };
  }, [rows]);

  const openDetail = (vuln) => {
    setSelectedVuln(vuln);
    setDetailsVisible(true);
  };

  const columns = useMemo(() => [
    {
      field: 'cve',
      header: 'Identificador CVE',
      sortable: true,
      width: '160px',
      body: (r) => (
        <button type="button" className="nt-vuln-cve nt-vuln-cve--link" onClick={() => openDetail(r)}>
          {r.cve}
        </button>
      )
    },
    {
      field: 'score',
      header: 'CVSS',
      sortable: true,
      width: '80px',
      body: (r) => <span className={`nt-vuln-score nt-vuln-sev--${severityOf(r.score).key}`}>{Number(r.score).toFixed(1)}</span>
    },
    {
      field: 'severityLabel',
      header: 'Severidad',
      width: '110px',
      body: (r) => {
        const sev = severityOf(r.score);
        return <span className={`nt-vuln-pill nt-vuln-sev--${sev.key}`}>{sev.label}</span>;
      }
    },
    {
      field: 'publishedDate',
      header: 'Publicado',
      sortable: true,
      width: '120px',
      body: (r) => formatDate(r.published)
    },
    {
      field: 'description',
      header: 'Descripción',
      body: (r) => <span className="nt-vuln-desc-cell">{r.description}</span>
    }
  ], []);

  const queryBar = (
    <ToolQueryBar
      onRun={search}
      running={run.running}
      runLabel="Buscar"
      runningLabel="Buscando…"
      runIcon="Search"
    >
      <ToolField label="Periodo" width={isMobile ? '100%' : '160px'}>
        <ToolSelect
          value={query.range}
          onChange={(v) => setQuery((prev) => ({ ...prev, range: v }))}
          options={RANGE_OPTIONS.map(({ label, value }) => ({ label, value }))}
        />
      </ToolField>
      <ToolField label="CVSS mínimo" width="120px">
        <ToolNumber
          value={query.minScore}
          onChange={(v) => setQuery((prev) => ({ ...prev, minScore: v == null ? v : Math.max(7.0, Math.min(10.0, v)) }))}
          min={7}
          max={10}
          step={0.1}
        />
      </ToolField>
    </ToolQueryBar>
  );

  const chip = (key, label, cls, count) => (
    <button
      type="button"
      className={`nt-vuln-chip ${cls} ${options[key] ? 'is-active' : ''}`}
      aria-pressed={options[key]}
      onClick={() => set(key, !options[key])}
    >
      {label}
      <span className="nt-vuln-chip__count">{count}</span>
    </button>
  );

  const advanced = (
    <ToolAdvanced toolId="recent-vulns" changed={changed} onReset={() => { reset(); setKeyword(''); }}>
      <ToolField label="Palabra clave / vendor" hint="Filtra por CVE o descripción (p. ej. cisco, apache, RCE)" wide>
        <ToolInput value={keyword} onChange={setKeyword} placeholder="cisco, apache, rce…" />
      </ToolField>
      <ToolField label="Severidad" wide>
        <div className="nt-vuln-filters">
          {chip('showCritical', 'Crítica', 'nt-vuln-sev--critical', counts.critical)}
          {chip('showHigh', 'Alta', 'nt-vuln-sev--high', counts.high)}
        </div>
      </ToolField>
    </ToolAdvanced>
  );

  const detailSeverity = selectedVuln ? severityOf(selectedVuln.score) : null;

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      query={queryBar}
      advanced={advanced}
      run={run}
      runLabel={`Consultando NVD · ${rangeObj.label} · CVSS ≥ ${Number(query.minScore ?? 9).toFixed(1)} (puede tardar unos segundos por el límite de la API)`}
    >
      {response?.fromCache && !run.running ? (
        <ToolAlert tone="success">Resultados cargados desde caché local.</ToolAlert>
      ) : null}

      {response ? (
        <>
          <ToolStatGrid
            items={[
              {
                label: 'Vulnerabilidades',
                value: stats.total,
                hint: stats.total !== vulnerabilities.length ? `de ${vulnerabilities.length} recibidas` : undefined,
                tone: 'accent'
              },
              { label: 'Score promedio', value: stats.avg },
              { label: 'Críticas ≥ 9.0', value: counts.critical, tone: counts.critical > 0 ? 'danger' : undefined },
              { label: 'Altas 7.0 – 8.9', value: counts.high, tone: counts.high > 0 ? 'warning' : undefined }
            ]}
          />
          <ToolTable
            value={rows}
            columns={columns}
            dataKey="cve"
            filter
            exportName={`cves-criticos-${query.range}`}
            pageSize={15}
            onRowClick={openDetail}
            emptyText="No se encontraron vulnerabilidades para este rango y filtros."
          />
        </>
      ) : null}

      {!response && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon="Siren"
          title="Base global de vulnerabilidades críticas"
          description="Consulta la National Vulnerability Database (NVD) para el periodo y la puntuación CVSS elegidos."
        />
      ) : null}

      <AppDialog
        headerTitle={selectedVuln ? `Detalle de vulnerabilidad - ${selectedVuln.cve}` : 'Detalles'}
        headerIcon={<Icon name="ShieldAlert" size={16} />}
        visible={detailsVisible}
        onHide={() => setDetailsVisible(false)}
        size="md"
        style={{ width: '550px' }}
        cancelLabel={false}
        draggable={false}
        resizable={false}
      >
        {selectedVuln ? (
          <div className="nt-vuln-dialog">
            <div className={`nt-vuln-dialog__score nt-vuln-sev--${detailSeverity.key}`}>
              <div>
                <span className="nt-vuln-dialog__label">CVSS score</span>
                <div className="nt-vuln-dialog__big">{Number(selectedVuln.score).toFixed(1)} / 10</div>
                <span className="nt-vuln-pill">{detailSeverity.label}</span>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className="nt-vuln-dialog__label">Fecha de publicación</span>
                <strong>{formatDate(selectedVuln.published)}</strong>
              </div>
            </div>

            <div>
              <h3 className="nt-vuln-dialog__title">Descripción de la vulnerabilidad</h3>
              <p className="nt-vuln-dialog__text">{selectedVuln.description}</p>
            </div>

            <div>
              <h3 className="nt-vuln-dialog__title">Enlaces de referencia / advisory</h3>
              <ul className="nt-vuln-dialog__links">
                <li>
                  <a
                    href={`https://nvd.nist.gov/vuln/detail/${selectedVuln.cve}`}
                    onClick={(e) => { e.preventDefault(); openExternal(`https://nvd.nist.gov/vuln/detail/${selectedVuln.cve}`); }}
                  >
                    Ficha oficial en NVD
                  </a>
                  <CopyButton text={selectedVuln.cve} title="Copiar CVE" />
                </li>
                {(selectedVuln.references || []).map((url, i) => (
                  <li key={i}>
                    <a href={url} onClick={(e) => { e.preventDefault(); openExternal(url); }}>{url}</a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
      </AppDialog>
    </ToolPage>
  );
};

export default RecentVulnsPanel;
