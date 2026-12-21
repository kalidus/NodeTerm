import React, { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { TabView, TabPanel } from 'primereact/tabview';
import { Accordion, AccordionTab } from 'primereact/accordion';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tooltip } from 'primereact/tooltip';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import AppDialog from '../ui/AppDialog';
import { appConfirm } from '../ui/AppConfirm';
import { cvssV4Service } from '../../services/cvss/CvssV4Service';
import { cvssV31Service } from '../../services/cvss/CvssV31Service';
import { cvssStore } from '../../stores/cvssStore';
import { cvssReportService } from '../../services/reports/CvssReportService';
import { CvssAuditorService } from '../../services/cvss/CvssAuditorService';
import { findToolMetadata } from './toolRegistry';
import {
  ToolPage,
  ToolField,
  ToolInput,
  ToolSegmented,
  ToolBadge,
  ToolAlert,
  ToolCode,
  CopyButton,
  copyText as copyToClipboard
} from './kit';
import '../../styles/components/network-tools-vulns.css';

// ─── Severidad (tono semántico vía clases .nt-vuln-sev--*) ────────────────────
const SEVERITY_CLASS = {
  None: 'nt-vuln-sev--none',
  Low: 'nt-vuln-sev--low',
  Medium: 'nt-vuln-sev--medium',
  High: 'nt-vuln-sev--high',
  Critical: 'nt-vuln-sev--critical'
};

function sevCls(severity) {
  return SEVERITY_CLASS[severity] || SEVERITY_CLASS.None;
}

// ─── Gauge SVG circular ───────────────────────────────────────────────────────
function ScoreGauge({ score, severity }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.min(Math.max(Number(score) / 10, 0), 1);
  const dashOffset = circumference * (1 - pct);

  return (
    <div className={`nt-vuln-gauge ${sevCls(severity)}`}>
      <svg width="130" height="130" viewBox="0 0 130 130">
        <circle className="nt-vuln-gauge__track" cx="65" cy="65" r={radius} />
        <circle
          className="nt-vuln-gauge__arc"
          cx="65" cy="65" r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 65 65)"
        />
        <text className="nt-vuln-gauge__score" x="65" y="60" textAnchor="middle">
          {Number(score).toFixed(1)}
        </text>
        <text className="nt-vuln-gauge__label" x="65" y="79" textAnchor="middle">
          {severity}
        </text>
      </svg>
    </div>
  );
}

// ─── Barra de escala 0-10 (tramos con su propio tono) ─────────────────────────
const SCALE_SEGMENTS = [
  { label: 'Low', from: 0.0, to: 4.0, cls: 'nt-vuln-sev--low' },
  { label: 'Med', from: 4.0, to: 7.0, cls: 'nt-vuln-sev--medium' },
  { label: 'High', from: 7.0, to: 9.0, cls: 'nt-vuln-sev--high' },
  { label: 'Crit', from: 9.0, to: 10.0, cls: 'nt-vuln-sev--critical' }
];
const SCALE_COLUMNS = SCALE_SEGMENTS.map((s) => `${s.to - s.from}fr`).join(' ');

function ScoreBar({ score }) {
  const value = Number(score) || 0;
  const pct = Math.min(Math.max(value / 10, 0), 1) * 100;

  return (
    <div>
      <div className="nt-vuln-scale-wrap">
        <div className="nt-vuln-scale" style={{ gridTemplateColumns: SCALE_COLUMNS }}>
          {SCALE_SEGMENTS.map((seg) => {
            const fill = Math.min(1, Math.max(0, (value - seg.from) / (seg.to - seg.from))) * 100;
            return (
              <div key={seg.label} className={`nt-vuln-scale__seg ${seg.cls}`}>
                <div className="nt-vuln-scale__fill" style={{ width: `${fill}%` }} />
              </div>
            );
          })}
        </div>
        <span className="nt-vuln-scale__marker" style={{ left: `${pct}%` }} />
      </div>
      <div className="nt-vuln-scale__labels" style={{ gridTemplateColumns: SCALE_COLUMNS, marginTop: 'var(--nt-space-1)' }}>
        {SCALE_SEGMENTS.map((seg) => (
          <span key={seg.label} className={seg.cls}>{seg.label}</span>
        ))}
      </div>
    </div>
  );
}

const CVE_PATTERN = /^CVE-\d{4}-\d{4,7}$/;

function detectVectorVersion(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (/^CVSS:3\.[01]\//i.test(text)) return '3.1';
  if (/^CVSS:4\.0\//i.test(text)) return '4.0';
  if (/(^|\/)(VC|VI|VA|AT|SC|SI|SA):/i.test(text)) return '4.0';
  if (/(^|\/)(AV|AC|PR|UI|C|I|A):/i.test(text)) return '3.1';
  return null;
}

function hostFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function normalizeSeverityLabel(value) {
  const key = String(value || '').trim().toLowerCase();
  const map = { none: 'None', low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };
  return map[key] || 'None';
}

function splitLead(text) {
  const value = String(text || '');
  const idx = value.indexOf(': ');
  if (idx > 0 && idx < 72) {
    return { lead: value.slice(0, idx), rest: value.slice(idx + 2) };
  }
  return { lead: '', rest: value };
}

function splitTags(value, separator) {
  return String(value || '')
    .split(separator)
    .map((part) => part.trim())
    .filter((part) => part && part !== 'N/A' && part !== 'Desconocido');
}

const IMPACT_META = {
  N: { label: 'Ninguno', width: '12%', cls: 'nt-vuln-sev--none' },
  L: { label: 'Limitado', width: '48%', cls: 'nt-vuln-sev--medium' },
  H: { label: 'Alto', width: '100%', cls: 'nt-vuln-sev--critical' }
};

function impactIndicators(version, metrics) {
  const keys = version === '4.0'
    ? [['Confidencialidad', 'VC'], ['Integridad', 'VI'], ['Disponibilidad', 'VA']]
    : [['Confidencialidad', 'C'], ['Integridad', 'I'], ['Disponibilidad', 'A']];
  return keys.map(([name, key]) => {
    const value = metrics?.[key] || 'N';
    const meta = IMPACT_META[value] || { label: value, width: '28%', cls: 'nt-vuln-sev--none' };
    return { name, level: meta.label, width: meta.width, cls: meta.cls };
  });
}

function FieldLabel({ children }) {
  return <span className="nt-vuln-label">{children}</span>;
}

function NumberedPoints({ items }) {
  if (!items?.length) {
    return <div className="nt-vuln-muted">Sin datos para este vector.</div>;
  }
  return (
    <div className="nt-vuln-points">
      {items.map((text, index) => {
        const { lead, rest } = splitLead(text);
        return (
          <div key={`${index}-${lead}`} className="nt-vuln-point">
            <span className="nt-vuln-point__n">{index + 1}</span>
            <div>
              {lead ? <strong>{lead}. </strong> : null}
              <span className="nt-vuln-point__rest">{rest}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LookupBar({
  cveInput, cveError, loadingCve, onCveChange, onCveLookup,
  vectorInput, vectorError, onVectorChange, onImportVector
}) {
  return (
    <div className="nt-vuln-grid-2">
      <div className="nt-vuln-card">
        <FieldLabel>Buscar por CVE</FieldLabel>
        <div className="nt-vuln-inline">
          <ToolInput
            mono
            value={cveInput}
            onChange={(v) => onCveChange(v.toUpperCase())}
            onEnter={(e) => { e.preventDefault(); onCveLookup(); }}
            placeholder="CVE-2021-44228"
            aria-label="Identificador CVE"
          />
          <Button variant="primary" icon="Search" onClick={onCveLookup} loading={loadingCve}>
            Consultar NVD
          </Button>
        </div>
        <div className={`nt-vuln-hint ${cveError ? 'is-error' : ''}`}>
          {cveError || 'Formato CVE-AAAA-NNNN. Pulsa Enter o Consultar NVD.'}
        </div>
      </div>
      <div className="nt-vuln-card">
        <FieldLabel>Importar vector</FieldLabel>
        <div className="nt-vuln-inline">
          <ToolInput
            mono
            value={vectorInput}
            onChange={onVectorChange}
            onEnter={(e) => { e.preventDefault(); onImportVector(); }}
            placeholder="CVSS:3.1/AV:N/AC:L/…"
            aria-label="Vector CVSS"
          />
          <Button variant="secondary" icon="Check" onClick={onImportVector} disabled={!vectorInput.trim()}>
            Aplicar vector
          </Button>
        </div>
        <div className={`nt-vuln-hint ${vectorError ? 'is-error' : ''}`}>
          {vectorError || 'Si el texto incluye CVSS:3.1 o CVSS:4.0, la versión cambia sola. El vector se queda visible.'}
        </div>
      </div>
    </div>
  );
}

function CveCard({ cveData }) {
  const [expanded, setExpanded] = useState(false);
  if (!cveData) return null;
  const severity = normalizeSeverityLabel(cveData.cvss?.baseSeverity);
  const description = cveData.description || 'Sin descripción oficial.';
  const longDescription = description.length > 180;
  const platforms = cveData.affectedPlatforms || [];
  const references = cveData.references || [];

  return (
    <div className="nt-vuln-card nt-vuln-cvecard">
      <div className="nt-vuln-cvecard__head">
        <div>
          <div className="nt-vuln-card__title" style={{ marginBottom: 0 }}>Ficha NVD</div>
          <div className="nt-vuln-cvecard__id">{cveData.cveId}</div>
        </div>
        <div className="nt-vuln-tags">
          {cveData.cvss?.version && (
            <span className="nt-vuln-tag nt-vuln-tag--accent">CVSS {cveData.cvss.version}</span>
          )}
          {cveData.cvss?.baseScore != null && (
            <span className={`nt-vuln-pill nt-vuln-pill--lg ${sevCls(severity)}`}>
              {Number(cveData.cvss.baseScore).toFixed(1)} {severity}
            </span>
          )}
        </div>
      </div>
      <div className="nt-vuln-text">
        <div className={expanded || !longDescription ? undefined : 'nt-vuln-clamp'}>
          {description}
        </div>
        {longDescription && (
          <button type="button" className="nt-vuln-linkbtn" onClick={() => setExpanded((value) => !value)}>
            {expanded ? 'Ver menos' : 'Ver descripción completa'}
          </button>
        )}
      </div>
      {platforms.length > 0 && (
        <div>
          <div className="nt-vuln-sub">Plataformas</div>
          <div className="nt-vuln-tags">
            {platforms.slice(0, 12).map((platform, index) => (
              <span key={`${platform.part}-${platform.name}-${index}`} className="nt-vuln-tag">
                {platform.part ? `${platform.part}: ` : ''}{platform.name}
              </span>
            ))}
            {platforms.length > 12 && (
              <span className="nt-vuln-muted">+{platforms.length - 12}</span>
            )}
          </div>
        </div>
      )}
      {references.length > 0 && (
        <div>
          <div className="nt-vuln-sub">Referencias</div>
          <div className="nt-vuln-tags">
            {references.slice(0, 8).map((url) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                title={url}
                className="nt-vuln-ref"
              >
                {hostFromUrl(url)}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const INSIGHT_SCREENS = [
  { id: 'resumen', label: 'Resumen', icon: 'ChartColumn' },
  { id: 'tecnico', label: 'Detalle técnico', icon: 'Settings' },
  { id: 'verificacion', label: 'Verificación', icon: 'Code' }
];

function InsightScreens({
  screen, onScreenChange, version, metrics, insights, cveData,
  cveReady, onPocSearch, loadingPocs, pocSearchResults
}) {
  const indicators = impactIndicators(version, metrics);
  const layers = splitTags(insights?.technicalDetails?.affectedLayers, /\s+y\s+/);
  const cwes = splitTags(insights?.technicalDetails?.cwe, /,\s*/);
  const platforms = cveData?.affectedPlatforms || [];
  const references = cveData?.references || [];
  const steps = insights?.technicalDetails?.verificationSteps || [];

  return (
    <div className="nt-vuln-card">
      <div className="nt-vuln-insight__bar">
        <h5 className="nt-vuln-card__title" style={{ margin: 0 }}>Lectura del vector</h5>
        <ToolSegmented items={INSIGHT_SCREENS} value={screen} onChange={onScreenChange} />
      </div>

      {screen === 'resumen' && (
        <div className="nt-vuln-cvss-stack">
          <div className="nt-vuln-insight__profile">
            {insights?.profile || 'Análisis del vector'}
          </div>
          <div className="nt-vuln-impacts">
            {indicators.map((item) => (
              <div key={item.name} className={`nt-vuln-impact ${item.cls}`}>
                <div className="nt-vuln-impact__name">{item.name}</div>
                <div className="nt-vuln-impact__level">{item.level}</div>
                <div className="nt-vuln-impact__bar"><span style={{ width: item.width }} /></div>
              </div>
            ))}
          </div>
          <div className="nt-vuln-panels">
            <div className="nt-vuln-panel nt-vuln-sev--medium">
              <div className="nt-vuln-panel__title">Cómo afecta</div>
              <NumberedPoints items={insights?.exposure} />
            </div>
            <div className="nt-vuln-panel nt-vuln-sev--ok">
              <div className="nt-vuln-panel__title">Qué hacer</div>
              <NumberedPoints items={insights?.remediation} />
            </div>
          </div>
        </div>
      )}

      {screen === 'tecnico' && (
        <div className="nt-vuln-cvss-stack">
          <div>
            <div className="nt-vuln-sub">Capas</div>
            <div className="nt-vuln-tags">
              {(layers.length ? layers : ['Sin capa determinada']).map((layer) => (
                <span key={layer} className="nt-vuln-tag nt-vuln-tag--accent">{layer}</span>
              ))}
            </div>
          </div>
          <div>
            <div className="nt-vuln-sub">CWE relacionados</div>
            <div className="nt-vuln-tags">
              {(cwes.length ? cwes : ['N/A']).map((cwe) => (
                <span key={cwe} className="nt-vuln-tag">{cwe}</span>
              ))}
            </div>
          </div>
          <div>
            <div className="nt-vuln-sub">Plataformas y entornos</div>
            {platforms.length > 0 ? (
              <div className="nt-vuln-tags">
                {platforms.slice(0, 12).map((platform, index) => (
                  <span key={`${platform.part}-${platform.name}-${index}`} className="nt-vuln-tag">
                    {platform.name}
                  </span>
                ))}
                {platforms.length > 12 && (
                  <span className="nt-vuln-muted">+{platforms.length - 12}</span>
                )}
              </div>
            ) : (
              <div className="nt-vuln-text">{insights?.technicalDetails?.affectedOS}</div>
            )}
          </div>
          <div className="nt-vuln-panels">
            <div className="nt-vuln-panel nt-vuln-panel--plain">
              <div className="nt-vuln-sub">Mitigación</div>
              <div className="nt-vuln-text">{insights?.technicalDetails?.possibleMitigations}</div>
            </div>
            <div className="nt-vuln-panel nt-vuln-panel--plain">
              <div className="nt-vuln-sub">Impacto técnico</div>
              <div className="nt-vuln-text">{insights?.technicalDetails?.technicalImpact}</div>
            </div>
          </div>
          {references.length > 0 && (
            <div>
              <div className="nt-vuln-sub">Referencias oficiales</div>
              <div className="nt-vuln-tags">
                {references.slice(0, 6).map((url) => (
                  <a key={url} href={url} target="_blank" rel="noopener noreferrer" title={url} className="nt-vuln-ref">
                    {hostFromUrl(url)}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {screen === 'verificacion' && (
        <div className="nt-vuln-cvss-stack">
          {steps.length > 0 ? (
            steps.map((step) => (
              <div key={step.title} className="nt-vuln-step">
                <div className="nt-vuln-step__title">{step.title}</div>
                <div className="nt-vuln-step__desc">{step.desc}</div>
                <ToolCode maxHeight="200px">{step.cmd}</ToolCode>
              </div>
            ))
          ) : (
            <div className="nt-vuln-muted">Ajusta las métricas base para obtener comandos de comprobación.</div>
          )}
          <div>
            <div className="nt-vuln-insight__bar" style={{ marginBottom: 'var(--nt-space-2)' }}>
              <div>
                <div className="nt-vuln-step__title">Guías y asesorías</div>
                <div className="nt-vuln-muted">
                  {cveReady
                    ? 'Busca comprobaciones y avisos públicos para el CVE de la barra superior.'
                    : 'Escribe un CVE válido arriba, por ejemplo CVE-2021-44228, para buscar guías.'}
                </div>
              </div>
              <Button
                variant="secondary"
                icon="Search"
                onClick={onPocSearch}
                loading={loadingPocs}
                disabled={!cveReady || loadingPocs}
              >
                {loadingPocs ? 'Buscando…' : 'Buscar en la web'}
              </Button>
            </div>
            {pocSearchResults?.length > 0 && (
              <div className="nt-vuln-cvss-stack" style={{ gap: 'var(--nt-space-2)' }}>
                {pocSearchResults.map((result) => (
                  <a
                    key={result.url}
                    href={result.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nt-vuln-guide"
                  >
                    <div className="nt-vuln-guide__title">{result.title}</div>
                    {result.snippet && <div className="nt-vuln-guide__snippet">{result.snippet}</div>}
                    <div className="nt-vuln-guide__host">{hostFromUrl(result.url)}</div>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tooltip de métrica ───────────────────────────────────────────────────────
function MetricTooltipContent({ metricKey, currentValue, service }) {
  const desc = service.METRIC_DESCRIPTIONS?.[metricKey];
  if (!desc) return null;
  const valueDesc = currentValue ? desc.values?.[currentValue] : null;
  return (
    <div>
      <div className="nt-vuln-tip__title">
        {desc.label} <span>({desc.labelEs})</span>
      </div>
      <div className="nt-vuln-tip__desc">{desc.description}</div>
      {valueDesc && (
        <div className="nt-vuln-tip__value">
          <strong>Valor actual:</strong> {valueDesc}
        </div>
      )}
    </div>
  );
}

const FEEDBACK_TONE = { success: 'success', error: 'danger', warn: 'warning', info: 'info' };

// ─── Componente principal ─────────────────────────────────────────────────────
const CvssCalculatorPanel = ({ isMobile = false }) => {
  const tool = findToolMetadata('cvss-calculator');
  const [version, setVersion] = useState('4.0');
  const [activeTab, setActiveTab] = useState(0);

  const service = version === '3.1' ? cvssV31Service : cvssV4Service;

  const [metrics31, setMetrics31] = useState({ ...cvssV31Service.DEFAULT_METRICS });
  const [metrics40, setMetrics40] = useState({ ...cvssV4Service.DEFAULT_METRICS });
  const metrics = version === '3.1' ? metrics31 : metrics40;
  const setMetrics = version === '3.1' ? setMetrics31 : setMetrics40;

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [affectedVersions, setAffectedVersions] = useState('');
  const [insightScreen, setInsightScreen] = useState('resumen');
  const [cveInput, setCveInput] = useState('');
  const [cveError, setCveError] = useState('');
  const [vectorError, setVectorError] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [templateDesc, setTemplateDesc] = useState('');
  const [templates, setTemplates] = useState(() => cvssStore.getTemplates());
  const [history, setHistory] = useState(() => cvssStore.getHistory());

  useEffect(() => {
    const reload = () => {
      setTemplates(cvssStore.getTemplates());
      setHistory(cvssStore.getHistory());
    };
    window.addEventListener('tools-storage-updated', reload);
    window.addEventListener('localstorage-sync-ready', reload);
    window.addEventListener('settings-updated', reload);
    return () => {
      window.removeEventListener('tools-storage-updated', reload);
      window.removeEventListener('localstorage-sync-ready', reload);
      window.removeEventListener('settings-updated', reload);
    };
  }, []);
  const [selectedTemplateId, setSelectedTemplateId] = useState(null);
  const [selectedHistoryId, setSelectedHistoryId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [showTemplateDialog, setShowTemplateDialog] = useState(false);
  const [vectorInput, setVectorInput] = useState('');
  const [expandedMetricGroups, setExpandedMetricGroups] = useState([0]);
  const [loadingCve, setLoadingCve] = useState(false);
  const [cveData, setCveData] = useState(null);

  const [pocSearchResults, setPocSearchResults] = useState([]);
  const [loadingPocs, setLoadingPocs] = useState(false);

  const feedbackTimer = useRef(null);

  const showFeedback = useCallback((severity, text) => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedback({ severity, text });
    feedbackTimer.current = setTimeout(() => setFeedback(null), 4000);
  }, []);

  useEffect(() => () => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
  }, []);

  const computed = useMemo(() => {
    try {
      return service.calculate(metrics);
    } catch (error) {
      return { error: error.message, score: 0, severity: 'None', vector: '' };
    }
  }, [metrics, service]);

  const auditorInsights = useMemo(() => {
    return CvssAuditorService.getAuditorInsights(version, metrics);
  }, [version, metrics]);

  const selectedHistory = useMemo(
    () => history.find((item) => item.id === selectedHistoryId) || null,
    [history, selectedHistoryId]
  );

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) || null,
    [templates, selectedTemplateId]
  );

  const handleMetricChange = useCallback((key, val) => {
    setMetrics(prev => ({ ...prev, [key]: val }));
  }, [setMetrics]);

  const copyText = useCallback(async (text, okMessage) => {
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (ok) showFeedback('success', okMessage || 'Copiado.');
    else showFeedback('error', 'No se pudo copiar.');
  }, [showFeedback]);

  const applyVector = useCallback((raw, { quiet = false } = {}) => {
    const text = String(raw || '').trim();
    if (!text) {
      setVectorError('Pega un vector CVSS para aplicarlo.');
      return false;
    }
    const detected = detectVectorVersion(text);
    const ver = detected || version;
    const svc = ver === '3.1' ? cvssV31Service : cvssV4Service;
    try {
      const parsed = svc.parseVector(text);
      const result = svc.calculate(parsed);
      if (ver === '3.1') setMetrics31({ ...cvssV31Service.DEFAULT_METRICS, ...result.metrics });
      else setMetrics40({ ...cvssV4Service.DEFAULT_METRICS, ...result.metrics });
      if (detected && detected !== version) setVersion(detected);
      setVectorInput(text);
      setVectorError('');
      if (!quiet) showFeedback('success', `Vector CVSS ${ver} aplicado.`);
      return true;
    } catch (error) {
      setVectorError(error.message || 'Vector inválido.');
      return false;
    }
  }, [showFeedback, version]);

  const handleCveChange = (value) => {
    setCveInput(value);
    setCveError('');
    const next = value.trim();
    if (cveData && cveData.cveId !== next) setCveData(null);
    setPocSearchResults([]);
  };

  const handleCveLookup = async () => {
    const cveId = cveInput.trim().toUpperCase();
    if (!CVE_PATTERN.test(cveId)) {
      setCveError('El formato debe ser CVE-AAAA-NNNN, por ejemplo CVE-2021-44228.');
      return;
    }
    setCveError('');
    setCveInput(cveId);
    setLoadingCve(true);
    try {
      const res = await window?.electron?.ipcRenderer?.invoke('network-tools:get-cve-details', { cveId });
      if (res?.success) {
        setCveData(res);
        if (!title.trim()) setTitle(cveId);
        if (!notes.trim() && res.description) setNotes(res.description);
        if (!affectedVersions.trim() && res.affectedPlatforms?.length) {
          setAffectedVersions(res.affectedPlatforms.map((p) => p.name).slice(0, 5).join(', '));
        }
        if (res.cvss?.vectorString) {
          const applied = applyVector(res.cvss.vectorString, { quiet: true });
          showFeedback('success', applied
            ? `Datos de ${cveId} obtenidos de NVD. Vector aplicado.`
            : `Datos de ${cveId} obtenidos de NVD.`);
        } else {
          showFeedback('success', `Datos de ${cveId} obtenidos de NVD.`);
        }
      } else {
        setCveError(res?.error || 'No se pudieron obtener datos del CVE.');
      }
    } catch (error) {
      setCveError('Error al consultar NVD: ' + error.message);
    } finally {
      setLoadingCve(false);
    }
  };

  const handleReset = () => {
    setMetrics({ ...service.DEFAULT_METRICS });
    setTitle('');
    setNotes('');
    setAffectedVersions('');
    setVectorInput('');
    setVectorError('');
    setCveInput('');
    setCveError('');
    setCveData(null);
    setPocSearchResults([]);
    setInsightScreen('resumen');
  };

  const handlePocSearch = async () => {
    const cveId = cveInput.trim().toUpperCase();
    if (!CVE_PATTERN.test(cveId)) return;
    setInsightScreen('verificacion');
    setLoadingPocs(true);
    try {
      const res = await window?.electron?.ipcRenderer?.invoke('network-tools:search-cve-verification', { cveId });
      if (res?.success && res.results) {
        setPocSearchResults(res.results);
        showFeedback('success', `Búsqueda completada. Se encontraron ${res.results.length} resultados.`);
      } else {
        showFeedback('error', res?.error || 'No se pudieron encontrar guías o PoCs para este CVE.');
      }
    } catch (error) {
      showFeedback('error', 'Error al buscar en la web: ' + error.message);
    } finally {
      setLoadingPocs(false);
    }
  };

  const handleImportVector = () => {
    applyVector(vectorInput);
  };

  const handleSaveToHistory = () => {
    if (computed.error) {
      showFeedback('error', computed.error);
      return;
    }
    const entry = cvssStore.addHistoryEntry({
      title: title.trim() || 'Vulnerabilidad sin título',
      notes,
      affectedVersions,
      version,
      ...computed
    });

    setHistory(cvssStore.getHistory());
    setSelectedHistoryId(entry.id);
    showFeedback('success', 'Evaluación guardada en historial.');
    setActiveTab(2);
  };

  const handleSaveTemplate = () => {
    if (!templateName.trim()) {
      showFeedback('warn', 'Escribe un nombre para el template.');
      return;
    }
    const saved = cvssStore.saveTemplate({
      name: templateName,
      description: templateDesc,
      metrics,
      tags: [version === '3.1' ? 'CVSS 3.1' : 'CVSS 4.0']
    });
    setTemplates(cvssStore.getTemplates());
    setSelectedTemplateId(saved.id);
    setTemplateName('');
    setTemplateDesc('');
    setShowTemplateDialog(false);
    showFeedback('success', 'Template guardado correctamente.');
  };

  const handleApplyTemplate = (tpl) => {
    const template = tpl || selectedTemplate;
    if (!template) return;
    const ver = template.tags?.includes('CVSS 3.1') ? '3.1' : '4.0';
    setVersion(ver);
    if (ver === '3.1') {
      setMetrics31({ ...cvssV31Service.DEFAULT_METRICS, ...template.metrics });
    } else {
      setMetrics40({ ...cvssV4Service.DEFAULT_METRICS, ...template.metrics });
    }
    showFeedback('info', `Template aplicado: ${template.name}`);
    setActiveTab(0);
  };

  const handleDeleteTemplate = (id) => {
    appConfirm({
      message: '¿Eliminar este template?',
      header: 'Confirmar eliminación',
      severity: 'danger',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      accept: () => {
        cvssStore.deleteTemplate(id);
        setTemplates(cvssStore.getTemplates());
        if (selectedTemplateId === id) setSelectedTemplateId(null);
        showFeedback('success', 'Template eliminado.');
      }
    });
  };

  const handleDeleteHistory = (id) => {
    appConfirm({
      message: '¿Eliminar este registro del historial?',
      header: 'Confirmar eliminación',
      severity: 'danger',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      accept: () => {
        cvssStore.removeHistoryEntry(id);
        setHistory(cvssStore.getHistory());
        if (selectedHistoryId === id) setSelectedHistoryId(null);
        showFeedback('success', 'Registro eliminado.');
      }
    });
  };

  const handleClearHistory = () => {
    appConfirm({
      message: '¿Limpiar todo el historial?',
      header: 'Confirmar',
      severity: 'danger',
      acceptLabel: 'Limpiar todo',
      rejectLabel: 'Cancelar',
      accept: () => {
        cvssStore.clearHistory();
        setHistory([]);
        setSelectedHistoryId(null);
        showFeedback('success', 'Historial limpiado.');
      }
    });
  };

  const handleExportHtml = async () => {
    const report = selectedHistory || (computed.score !== undefined && !computed.error ? {
      title: title || 'Vulnerabilidad sin título',
      notes,
      affectedVersions,
      version,
      ...computed,
      createdAt: new Date().toISOString()
    } : null);
    if (!report) {
      showFeedback('warn', 'Configura las métricas o selecciona un reporte del historial.');
      return;
    }
    const html = cvssReportService.createHtml(report);
    const name = `cvss-${(report.title || 'report').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.html`;
    const res = await window?.electron?.ipcRenderer?.invoke('network-tools:save-cvss-report-html', { html, suggestedName: name });
    if (res?.success) showFeedback('success', 'Reporte HTML exportado.');
    else showFeedback('error', res?.error || 'No se pudo exportar HTML.');
  };

  const handleExportPdf = async () => {
    const report = selectedHistory || (computed.score !== undefined && !computed.error ? {
      title: title || 'Vulnerabilidad sin título',
      notes,
      affectedVersions,
      version,
      ...computed,
      createdAt: new Date().toISOString()
    } : null);
    if (!report) {
      showFeedback('warn', 'Configura las métricas o selecciona un reporte del historial.');
      return;
    }
    const html = cvssReportService.createHtml(report);
    const name = `cvss-${(report.title || 'report').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.pdf`;
    const res = await window?.electron?.ipcRenderer?.invoke('network-tools:save-cvss-report-pdf', { html, suggestedName: name });
    if (res?.success) showFeedback('success', 'Reporte PDF exportado.');
    else showFeedback('error', res?.error || 'No se pudo exportar PDF.');
  };

  const metricSections = useMemo(() => {
    if (version === '3.1') {
      return [
        { key: 'base', title: 'Base (obligatorias)', metrics: service.BASE_METRICS || [] },
        { key: 'temporal', title: 'Temporal (opcionales)', metrics: service.TEMPORAL_METRICS || [] },
        { key: 'environmental', title: 'Environmental (opcionales)', metrics: service.ENVIRONMENTAL_METRICS || [] }
      ];
    }
    return [
      { key: 'base', title: 'Base (obligatorias)', metrics: service.BASE_METRICS || [] },
      { key: 'threat', title: 'Threat (opcionales)', metrics: service.THREAT_METRICS || [] },
      { key: 'environmental', title: 'Environmental (opcionales)', metrics: service.ENVIRONMENTAL_METRICS || [] },
      { key: 'supplemental', title: 'Supplemental (opcionales)', metrics: service.SUPPLEMENTAL_METRICS || [] }
    ];
  }, [version, service]);

  // ─── Render métricas ──────────────────────────────────────────────────────
  const renderMetricsGrid = (metricList = []) => {
    const half = Math.ceil(metricList.length / 2);
    const cols = [metricList.slice(0, half), metricList.slice(half)];

    return (
      <div className="nt-vuln-metrics">
        {cols.map((col, ci) => (
          <div key={ci} className="nt-vuln-metrics__col">
            {col.map((metricKey) => {
              const desc = service.METRIC_DESCRIPTIONS?.[metricKey];
              const tooltipId = `cvss-tip-${metricKey}`;
              return (
                <div key={metricKey} className="nt-vuln-metric">
                  <div>
                    <span id={tooltipId} className="nt-vuln-metric__help">?</span>
                    <Tooltip target={`#${tooltipId}`} position="right" showDelay={200} className="nt-vuln-tooltip">
                      <MetricTooltipContent metricKey={metricKey} currentValue={metrics[metricKey]} service={service} />
                    </Tooltip>
                  </div>
                  <div>
                    <div className="nt-vuln-metric__name">
                      {desc?.labelEs || metricKey} <em>({metricKey})</em>
                    </div>
                    <Dropdown
                      value={metrics[metricKey]}
                      options={service.METRIC_OPTIONS[metricKey]}
                      optionLabel="label"
                      optionValue="value"
                      onChange={(e) => handleMetricChange(metricKey, e.value)}
                      panelClassName="nt-vuln-dd-panel"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  };

  // ─── Tab: Métricas ────────────────────────────────────────────────────────
  const renderMetricsTab = () => (
    <div className="nt-vuln-cvss-stack">
      <LookupBar
        cveInput={cveInput}
        cveError={cveError}
        loadingCve={loadingCve}
        onCveChange={handleCveChange}
        onCveLookup={handleCveLookup}
        vectorInput={vectorInput}
        vectorError={vectorError}
        onVectorChange={(value) => {
          setVectorInput(value);
          if (vectorError) setVectorError('');
        }}
        onImportVector={handleImportVector}
      />
      {/* Cabecera de score */}
      <div className={`nt-vuln-scorehead ${sevCls(computed.severity || 'None')}`}>
        <ScoreGauge score={computed.score || 0} severity={computed.severity || 'None'} />
        <div className="nt-vuln-scorehead__main">
          <div className="nt-vuln-scorehead__top">
            <div className="nt-vuln-scorehead__title">
              CVSS {version} · {computed.scoringMode || 'Base'} Score
            </div>
            <div className="nt-vuln-inline">
              <ToolSegmented
                items={[{ id: '3.1', label: 'CVSS 3.1' }, { id: '4.0', label: 'CVSS 4.0' }]}
                value={version}
                onChange={setVersion}
              />
              <span className="nt-vuln-muted">
                {version === '3.1' ? 'Base + Temp + Env' : 'Base + Threat + Env + Supp'}
              </span>
            </div>
          </div>
          <ScoreBar score={computed.score || 0} />
          <div className="nt-vuln-vector">
            <div className="nt-vuln-vector__text">
              {computed.error ? <span className="nt-tone--danger">{computed.error}</span> : computed.vector}
            </div>
            {!computed.error && computed.vector && (
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                icon="Copy"
                title="Copiar vector"
                onClick={() => copyText(computed.vector, 'Vector copiado.')}
              />
            )}
          </div>
        </div>
      </div>

      <div className="nt-vuln-card">
        <h5 className="nt-vuln-card__title">Datos del hallazgo</h5>
        <div className="nt-vuln-grid-3">
          <ToolField label="Título">
            <ToolInput value={title} onChange={setTitle} placeholder="Ej: Inyección SQL en el login" />
          </ToolField>
          <ToolField label="Tecnologías y versiones">
            <ToolInput value={affectedVersions} onChange={setAffectedVersions} placeholder="Ej: Apache HTTP Server <= 2.4.49" />
          </ToolField>
          <ToolField label="Notas">
            <ToolInput value={notes} onChange={setNotes} placeholder="Contexto y sistemas afectados" />
          </ToolField>
        </div>
      </div>

      <CveCard key={cveData?.cveId || 'empty'} cveData={cveData} />
      <InsightScreens
        screen={insightScreen}
        onScreenChange={setInsightScreen}
        version={version}
        metrics={metrics}
        insights={auditorInsights}
        cveData={cveData}
        cveReady={CVE_PATTERN.test(cveInput.trim())}
        onPocSearch={handlePocSearch}
        loadingPocs={loadingPocs}
        pocSearchResults={pocSearchResults}
      />

      {/* Métricas */}
      <div className="nt-vuln-card">
        <h5 className="nt-vuln-card__title">
          Métricas CVSS completas — <span className="nt-tone--accent">CVSS {version}</span>
          <span className="nt-vuln-muted" style={{ marginLeft: 'var(--nt-space-2)', textTransform: 'none', letterSpacing: 0, fontWeight: 'var(--nt-weight-regular)' }}>
            Pasa el ratón por <strong className="nt-tone--accent">?</strong> para ver la descripción de cada métrica
          </span>
        </h5>
        <Accordion
          className="nt-vuln-accordion"
          multiple
          activeIndex={expandedMetricGroups}
          onTabChange={(e) => setExpandedMetricGroups(Array.isArray(e.index) ? e.index : [e.index])}
        >
          {metricSections.map((section) => (
            <AccordionTab
              key={section.key}
              header={
                <span>
                  {section.title} <span className="nt-vuln-muted">({section.metrics.length})</span>
                </span>
              }
            >
              {renderMetricsGrid(section.metrics)}
            </AccordionTab>
          ))}
        </Accordion>
        {computed.score === 0 && (
          <div className="nt-vuln-hint">
            Nota: el score puede ser 0.0 si en Base dejas impactos en <strong>None</strong>. Ajusta métricas Base para obtener una puntuación representativa.
          </div>
        )}
      </div>

      {/* Acciones */}
      <div className="nt-vuln-actions">
        <Button variant="primary" icon="Save" onClick={handleSaveToHistory} disabled={!!computed.error}>Guardar en historial</Button>
        <Button variant="secondary" icon="Star" onClick={() => setShowTemplateDialog(true)} disabled={!!computed.error}>Guardar template</Button>
        <Button variant="secondary" icon="RotateCcw" onClick={handleReset}>Reset</Button>
        <Button variant="secondary" icon="FileCode" onClick={handleExportHtml}>Exportar HTML</Button>
        <Button variant="secondary" icon="FileDown" onClick={handleExportPdf}>Exportar PDF</Button>
      </div>
    </div>
  );

  // ─── Tab: Templates ───────────────────────────────────────────────────────
  const renderTemplatesTab = () => (
    <div className="nt-vuln-cvss-stack">
      {templates.length === 0 ? (
        <div className="nt-vuln-empty">
          <Icon name="Star" size={32} />
          No hay templates guardados. Configura métricas y haz clic en <strong>"Guardar template"</strong> en la pestaña Calculadora.
        </div>
      ) : (
        <div className="nt-vuln-tpls">
          {templates.map(tpl => {
            const tplVersion = tpl.tags?.find(t => t.startsWith('CVSS')) || 'CVSS 4.0';
            const tplResult = (() => {
              try {
                const svc = tplVersion === 'CVSS 3.1' ? cvssV31Service : cvssV4Service;
                return svc.calculate({ ...svc.DEFAULT_METRICS, ...tpl.metrics });
              } catch { return null; }
            })();
            const tplSev = tplResult?.severity || 'None';
            return (
              <div
                key={tpl.id}
                className={`nt-item nt-vuln-tpl ${sevCls(tplSev)} ${selectedTemplateId === tpl.id ? 'is-selected' : ''}`}
                onClick={() => setSelectedTemplateId(tpl.id)}
              >
                <div className="nt-vuln-tpl__head">
                  <div className="nt-vuln-tpl__name">{tpl.name}</div>
                  <div className="nt-vuln-tags">
                    <span className="nt-vuln-tag nt-vuln-tag--accent">{tplVersion}</span>
                    <span className={`nt-vuln-pill ${sevCls(tplSev)}`}>{tplSev}</span>
                  </div>
                </div>
                {tpl.description && (
                  <div className="nt-vuln-text">{tpl.description}</div>
                )}
                {tplResult && (
                  <div className="nt-vuln-tpl__vec">
                    Score: {Number(tplResult.score).toFixed(1)} · {tplResult.vector}
                  </div>
                )}
                <div className="nt-vuln-muted">
                  {new Date(tpl.createdAt || tpl.updatedAt).toLocaleDateString('es-ES')}
                </div>
                <div className="nt-vuln-tpl__foot">
                  <Button size="sm" variant="primary" icon="Check" onClick={(e) => { e.stopPropagation(); handleApplyTemplate(tpl); }}>Aplicar</Button>
                  <Button size="sm" variant="danger" iconOnly icon="Trash2" title="Eliminar template" onClick={(e) => { e.stopPropagation(); handleDeleteTemplate(tpl.id); }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  // ─── Tab: Historial ───────────────────────────────────────────────────────
  const renderHistoryTab = () => (
    <div className="nt-vuln-cvss-stack">
      {history.length > 0 && (
        <div className="nt-vuln-actions" style={{ justifyContent: 'flex-end' }}>
          <Button size="sm" variant="secondary" icon="FileCode" onClick={handleExportHtml} disabled={!selectedHistoryId}>Exportar HTML</Button>
          <Button size="sm" variant="secondary" icon="FileDown" onClick={handleExportPdf} disabled={!selectedHistoryId}>Exportar PDF</Button>
          <Button size="sm" variant="danger" icon="Trash2" onClick={handleClearHistory}>Limpiar historial</Button>
        </div>
      )}
      {history.length === 0 ? (
        <div className="nt-vuln-empty">
          <Icon name="History" size={32} />
          No hay registros en el historial. Guarda evaluaciones desde la pestaña Calculadora.
        </div>
      ) : (
        <div className="nt-card nt-card--flush">
          <DataTable
            value={history}
            selection={selectedHistory}
            onSelectionChange={(e) => setSelectedHistoryId(e.value?.id || null)}
            selectionMode="single"
            dataKey="id"
            paginator
            rows={10}
            size="small"
            emptyMessage="Sin registros"
          >
            <Column
              field="title"
              header="Hallazgo"
              body={(row) => <div className="nt-vuln-histrow-title">{row.title}</div>}
            />
            <Column
              field="version"
              header="Ver."
              style={{ width: '80px' }}
              body={(row) => <span className="nt-vuln-tag nt-vuln-tag--accent">{row.version || '4.0'}</span>}
            />
            <Column
              field="score"
              header="Score"
              style={{ width: '80px' }}
              body={(row) => (
                <span className={`nt-vuln-score ${sevCls(row.severity)}`}>{Number(row.score).toFixed(1)}</span>
              )}
            />
            <Column
              field="severity"
              header="Severidad"
              style={{ width: '110px' }}
              body={(row) => <span className={`nt-vuln-pill ${sevCls(row.severity)}`}>{row.severity}</span>}
            />
            <Column
              field="createdAt"
              header="Fecha"
              style={{ width: '150px' }}
              body={(row) => new Date(row.createdAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}
            />
            <Column
              header=""
              style={{ width: '56px' }}
              body={(row) => (
                <Button
                  variant="ghost"
                  size="sm"
                  iconOnly
                  icon="Trash2"
                  title="Eliminar registro"
                  onClick={(e) => { e.stopPropagation(); handleDeleteHistory(row.id); }}
                />
              )}
            />
          </DataTable>
        </div>
      )}
      {selectedHistory && (
        <div className="nt-vuln-card">
          <div className="nt-vuln-tpl__name">{selectedHistory.title}</div>
          <div className="nt-vuln-muted" style={{ margin: 'var(--nt-space-1) 0 var(--nt-space-2)' }}>
            {new Date(selectedHistory.createdAt).toLocaleString('es-ES')} · CVSS {selectedHistory.version || '4.0'}
          </div>
          <div className="nt-vuln-vector" style={{ marginBottom: 'var(--nt-space-2)' }}>
            <span className="nt-vuln-vector__text">{selectedHistory.vector}</span>
            <CopyButton text={selectedHistory.vector} title="Copiar vector" />
          </div>
          {selectedHistory.affectedVersions && (
            <div className="nt-vuln-text" style={{ borderTop: '1px solid var(--nt-color-border)', paddingTop: 'var(--nt-space-2)', marginBottom: 'var(--nt-space-2)' }}>
              <strong>Versiones afectadas:</strong> {selectedHistory.affectedVersions}
            </div>
          )}
          {selectedHistory.notes && (
            <div className="nt-vuln-text" style={{ borderTop: '1px solid var(--nt-color-border)', paddingTop: 'var(--nt-space-2)' }}>
              <strong>Notas:</strong> {selectedHistory.notes}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const tabHeader = (icon, label, count) => (
    <span className="nt-vuln-tabs__label">
      <Icon name={icon} size={14} />
      {label}
      {count > 0 ? <ToolBadge variant="accent">{count}</ToolBadge> : null}
    </span>
  );

  return (
    <ToolPage tool={tool} isMobile={isMobile}>
      {feedback && (
        <ToolAlert tone={FEEDBACK_TONE[feedback.severity] || 'info'} onClose={() => setFeedback(null)}>
          {feedback.text}
        </ToolAlert>
      )}

      {/* Tabs principales */}
      <TabView className="nt-vuln-tabs" activeIndex={activeTab} onTabChange={(e) => setActiveTab(e.index)}>
        <TabPanel header={tabHeader('Calculator', 'Calculadora')}>
          {renderMetricsTab()}
        </TabPanel>
        <TabPanel header={tabHeader('Star', 'Templates', templates.length)}>
          {renderTemplatesTab()}
        </TabPanel>
        <TabPanel header={tabHeader('History', 'Historial y reportes', history.length)}>
          {renderHistoryTab()}
        </TabPanel>
      </TabView>

      <AppDialog
        headerTitle="Guardar template CVSS"
        headerIcon={<Icon name="Star" size={16} />}
        visible={showTemplateDialog}
        onHide={() => setShowTemplateDialog(false)}
        size="sm"
        confirmLabel="Guardar"
        confirmIcon="pi pi-bookmark"
        onConfirm={handleSaveTemplate}
      >
        <div className="nt-vuln-dialog">
          <ToolField label="Nombre del template *">
            <ToolInput value={templateName} onChange={setTemplateName} placeholder="Ej: RCE remoto crítico" autoFocus />
          </ToolField>
          <ToolField label="Descripción (opcional)">
            <ToolInput value={templateDesc} onChange={setTemplateDesc} placeholder="Para qué tipo de vulnerabilidad…" />
          </ToolField>
          <div className="nt-vuln-inline">
            <ToolBadge variant="accent">CVSS {version}</ToolBadge>
            <span className={`nt-vuln-pill ${sevCls(computed.severity || 'None')}`}>
              Score: {Number(computed.score || 0).toFixed(1)}
            </span>
          </div>
        </div>
      </AppDialog>
    </ToolPage>
  );
};

export default CvssCalculatorPanel;
