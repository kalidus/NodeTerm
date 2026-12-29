import React, { useEffect, useMemo, useState } from 'react';
import Icon from '../ui/Icon';
import AppDialog from '../ui/AppDialog';
import { findToolMetadata } from './toolRegistry';
import { useTranslation } from '../../i18n/hooks/useTranslation';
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

const rangeOptions = (t) => [
  { label: t('recent.m1'), value: '1M', days: 30 },
  { label: t('recent.m3'), value: '3M', days: 90 },
  { label: t('recent.m6'), value: '6M', days: 180 },
  { label: t('recent.y1'), value: '1Y', days: 365 },
  { label: t('recent.y2'), value: '2Y', days: 730 },
  { label: t('recent.y3'), value: '3Y', days: 1095 },
  { label: t('recent.y5'), value: '5Y', days: 1825 }
];

const QUERY_DEFAULTS = { range: '1M', minScore: 9.0 };
const ADV_DEFAULTS = { showCritical: true, showHigh: true };

const severityOf = (score, t) => {
  const value = Number(score) || 0;
  if (value >= 9.0) return { key: 'critical', label: t('common.critical') };
  if (value >= 7.0) return { key: 'high', label: t('common.high') };
  if (value >= 4.0) return { key: 'medium', label: t('common.medium') };
  return { key: 'low', label: t('common.low') };
};

const formatDate = (value, unknown) => {
  if (!value) return unknown;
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
  const { t } = useTranslation('tools');
  const RANGE_OPTIONS = rangeOptions(t);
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
      { skipHistory: true, isError: (r) => !r || r.success === false, errorMessage: (r) => r?.error || t('recent.fetchError') }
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
        severityLabel: severityOf(v.score, t).label,
        publishedDate: v.published ? String(v.published).slice(0, 10) : ''
      }));
  }, [vulnerabilities, keyword, options.showCritical, options.showHigh, t]);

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
      header: t('recent.cveId'),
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
      body: (r) => <span className={`nt-vuln-score nt-vuln-sev--${severityOf(r.score, t).key}`}>{Number(r.score).toFixed(1)}</span>
    },
    {
      field: 'severityLabel',
      header: t('common.severity'),
      width: '110px',
      body: (r) => {
        const sev = severityOf(r.score, t);
        return <span className={`nt-vuln-pill nt-vuln-sev--${sev.key}`}>{sev.label}</span>;
      }
    },
    {
      field: 'publishedDate',
      header: t('recent.published'),
      sortable: true,
      width: '120px',
      body: (r) => formatDate(r.published, t('recent.unknownDate'))
    },
    {
      field: 'description',
      header: t('common.description'),
      body: (r) => <span className="nt-vuln-desc-cell">{r.description}</span>
    }
  ], [t]);

  const queryBar = (
    <ToolQueryBar
      onRun={search}
      running={run.running}
      runLabel={t('kit.search')}
      runningLabel={t('kit.searching')}
      runIcon="Search"
    >
      <ToolField label={t('recent.period')} width={isMobile ? '100%' : '160px'}>
        <ToolSelect
          value={query.range}
          onChange={(v) => setQuery((prev) => ({ ...prev, range: v }))}
          options={RANGE_OPTIONS.map(({ label, value }) => ({ label, value }))}
        />
      </ToolField>
      <ToolField label={t('recent.minCvss')} width="120px">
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
      <ToolField label={t('recent.keyword')} hint={t('recent.keywordHint')} wide>
        <ToolInput value={keyword} onChange={setKeyword} placeholder="cisco, apache, rce…" />
      </ToolField>
      <ToolField label={t('common.severity')} wide>
        <div className="nt-vuln-filters">
          {chip('showCritical', t('common.critical'), 'nt-vuln-sev--critical', counts.critical)}
          {chip('showHigh', t('common.high'), 'nt-vuln-sev--high', counts.high)}
        </div>
      </ToolField>
    </ToolAdvanced>
  );

  const detailSeverity = selectedVuln ? severityOf(selectedVuln.score, t) : null;

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      query={queryBar}
      advanced={advanced}
      run={run}
      runLabel={t('recent.runLabel', { range: rangeObj.label, score: Number(query.minScore ?? 9).toFixed(1) })}
    >
      {response?.fromCache && !run.running ? (
        <ToolAlert tone="success">{t('recent.fromCache')}</ToolAlert>
      ) : null}

      {response ? (
        <>
          <ToolStatGrid
            items={[
              {
                label: t('recent.vulns'),
                value: stats.total,
                hint: stats.total !== vulnerabilities.length ? t('recent.ofReceived', { count: vulnerabilities.length }) : undefined,
                tone: 'accent'
              },
              { label: t('recent.avgScore'), value: stats.avg },
              { label: t('recent.criticals'), value: counts.critical, tone: counts.critical > 0 ? 'danger' : undefined },
              { label: t('recent.highs'), value: counts.high, tone: counts.high > 0 ? 'warning' : undefined }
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
            emptyText={t('recent.emptyFilter')}
          />
        </>
      ) : null}

      {!response && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon="Siren"
          title={t('recent.emptyTitle')}
          description={t('recent.emptyDesc')}
        />
      ) : null}

      <AppDialog
        headerTitle={selectedVuln ? t('recent.detailTitle', { cve: selectedVuln.cve }) : t('recent.details')}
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
                <span className="nt-vuln-dialog__label">{t('recent.publishedOn')}</span>
                <strong>{formatDate(selectedVuln.published, t('recent.unknownDate'))}</strong>
              </div>
            </div>

            <div>
              <h3 className="nt-vuln-dialog__title">{t('recent.vulnDesc')}</h3>
              <p className="nt-vuln-dialog__text">{selectedVuln.description}</p>
            </div>

            <div>
              <h3 className="nt-vuln-dialog__title">{t('recent.refs')}</h3>
              <ul className="nt-vuln-dialog__links">
                <li>
                  <a
                    href={`https://nvd.nist.gov/vuln/detail/${selectedVuln.cve}`}
                    onClick={(e) => { e.preventDefault(); openExternal(`https://nvd.nist.gov/vuln/detail/${selectedVuln.cve}`); }}
                  >
                    {t('recent.nvdPage')}
                  </a>
                  <CopyButton text={selectedVuln.cve} title={t('recent.copyCve')} />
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
