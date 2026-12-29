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
import { useTranslation } from '../../i18n/hooks/useTranslation';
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

const impactMeta = (t) => ({
  N: { label: t('cvss.impactNone'), width: '12%', cls: 'nt-vuln-sev--none' },
  L: { label: t('cvss.impactLimited'), width: '48%', cls: 'nt-vuln-sev--medium' },
  H: { label: t('cvss.impactHigh'), width: '100%', cls: 'nt-vuln-sev--critical' }
});

function impactIndicators(version, metrics, t) {
  const keys = version === '4.0'
    ? [[t('cvss.conf'), 'VC'], [t('cvss.integ'), 'VI'], [t('cvss.avail'), 'VA']]
    : [[t('cvss.conf'), 'C'], [t('cvss.integ'), 'I'], [t('cvss.avail'), 'A']];
  const metaMap = impactMeta(t);
  return keys.map(([name, key]) => {
    const value = metrics?.[key] || 'N';
    const meta = metaMap[value] || { label: value, width: '28%', cls: 'nt-vuln-sev--none' };
    return { name, level: meta.label, width: meta.width, cls: meta.cls };
  });
}

function FieldLabel({ children }) {
  return <span className="nt-vuln-label">{children}</span>;
}

function NumberedPoints({ items }) {
  const { t } = useTranslation('tools');
  if (!items?.length) {
    return <div className="nt-vuln-muted">{t('cvss.noVectorData')}</div>;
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
  const { t } = useTranslation('tools');
  return (
    <div className="nt-vuln-grid-2">
      <div className="nt-vuln-card">
        <FieldLabel>{t('cvss.searchCve')}</FieldLabel>
        <div className="nt-vuln-inline">
          <ToolInput
            mono
            value={cveInput}
            onChange={(v) => onCveChange(v.toUpperCase())}
            onEnter={(e) => { e.preventDefault(); onCveLookup(); }}
            placeholder="CVE-2021-44228"
            aria-label={t('cvss.cveAria')}
          />
          <Button variant="primary" icon="Search" onClick={onCveLookup} loading={loadingCve}>
            {t('cvss.lookupNvd')}
          </Button>
        </div>
        <div className={`nt-vuln-hint ${cveError ? 'is-error' : ''}`}>
          {cveError || t('cvss.cveHint')}
        </div>
      </div>
      <div className="nt-vuln-card">
        <FieldLabel>{t('cvss.importVector')}</FieldLabel>
        <div className="nt-vuln-inline">
          <ToolInput
            mono
            value={vectorInput}
            onChange={onVectorChange}
            onEnter={(e) => { e.preventDefault(); onImportVector(); }}
            placeholder="CVSS:3.1/AV:N/AC:L/…"
            aria-label={t('cvss.vectorAria')}
          />
          <Button variant="secondary" icon="Check" onClick={onImportVector} disabled={!vectorInput.trim()}>
            {t('cvss.applyVector')}
          </Button>
        </div>
        <div className={`nt-vuln-hint ${vectorError ? 'is-error' : ''}`}>
          {vectorError || t('cvss.vectorHint')}
        </div>
      </div>
    </div>
  );
}

function CveCard({ cveData }) {
  const { t } = useTranslation('tools');
  const [expanded, setExpanded] = useState(false);
  if (!cveData) return null;
  const severity = normalizeSeverityLabel(cveData.cvss?.baseSeverity);
  const description = cveData.description || t('cvss.noOfficialDesc');
  const longDescription = description.length > 180;
  const platforms = cveData.affectedPlatforms || [];
  const references = cveData.references || [];

  return (
    <div className="nt-vuln-card nt-vuln-cvecard">
      <div className="nt-vuln-cvecard__head">
        <div>
          <div className="nt-vuln-card__title" style={{ marginBottom: 0 }}>{t('cvss.nvdCard')}</div>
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
            {expanded ? t('cvss.showLess') : t('cvss.showMore')}
          </button>
        )}
      </div>
      {platforms.length > 0 && (
        <div>
          <div className="nt-vuln-sub">{t('cvss.platforms')}</div>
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
          <div className="nt-vuln-sub">{t('cvss.references')}</div>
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

const insightScreens = (t) => [
  { id: 'resumen', label: t('cvss.summary'), icon: 'ChartColumn' },
  { id: 'tecnico', label: t('cvss.technical'), icon: 'Settings' },
  { id: 'verificacion', label: t('cvss.verification'), icon: 'Code' }
];

function InsightScreens({
  screen, onScreenChange, version, metrics, insights, cveData,
  cveReady, onPocSearch, loadingPocs, pocSearchResults
}) {
  const { t } = useTranslation('tools');
  const indicators = impactIndicators(version, metrics, t);
  const INSIGHT_SCREENS = insightScreens(t);
  const layers = splitTags(insights?.technicalDetails?.affectedLayers, /\s+y\s+/);
  const cwes = splitTags(insights?.technicalDetails?.cwe, /,\s*/);
  const platforms = cveData?.affectedPlatforms || [];
  const references = cveData?.references || [];
  const steps = insights?.technicalDetails?.verificationSteps || [];

  return (
    <div className="nt-vuln-card">
      <div className="nt-vuln-insight__bar">
        <h5 className="nt-vuln-card__title" style={{ margin: 0 }}>{t('cvss.vectorRead')}</h5>
        <ToolSegmented items={INSIGHT_SCREENS} value={screen} onChange={onScreenChange} />
      </div>

      {screen === 'resumen' && (
        <div className="nt-vuln-cvss-stack">
          <div className="nt-vuln-insight__profile">
            {insights?.profile || t('cvss.vectorAnalysis')}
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
              <div className="nt-vuln-panel__title">{t('cvss.howAffects')}</div>
              <NumberedPoints items={insights?.exposure} />
            </div>
            <div className="nt-vuln-panel nt-vuln-sev--ok">
              <div className="nt-vuln-panel__title">{t('cvss.whatToDo')}</div>
              <NumberedPoints items={insights?.remediation} />
            </div>
          </div>
        </div>
      )}

      {screen === 'tecnico' && (
        <div className="nt-vuln-cvss-stack">
          <div>
            <div className="nt-vuln-sub">{t('cvss.layers')}</div>
            <div className="nt-vuln-tags">
              {(layers.length ? layers : [t('cvss.noLayer')]).map((layer) => (
                <span key={layer} className="nt-vuln-tag nt-vuln-tag--accent">{layer}</span>
              ))}
            </div>
          </div>
          <div>
            <div className="nt-vuln-sub">{t('cvss.cwes')}</div>
            <div className="nt-vuln-tags">
              {(cwes.length ? cwes : ['N/A']).map((cwe) => (
                <span key={cwe} className="nt-vuln-tag">{cwe}</span>
              ))}
            </div>
          </div>
          <div>
            <div className="nt-vuln-sub">{t('cvss.platformsEnv')}</div>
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
              <div className="nt-vuln-sub">{t('cvss.mitigation')}</div>
              <div className="nt-vuln-text">{insights?.technicalDetails?.possibleMitigations}</div>
            </div>
            <div className="nt-vuln-panel nt-vuln-panel--plain">
              <div className="nt-vuln-sub">{t('cvss.techImpact')}</div>
              <div className="nt-vuln-text">{insights?.technicalDetails?.technicalImpact}</div>
            </div>
          </div>
          {references.length > 0 && (
            <div>
              <div className="nt-vuln-sub">{t('cvss.officialRefs')}</div>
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
            <div className="nt-vuln-muted">{t('cvss.needBase')}</div>
          )}
          <div>
            <div className="nt-vuln-insight__bar" style={{ marginBottom: 'var(--nt-space-2)' }}>
              <div>
                <div className="nt-vuln-step__title">{t('cvss.guides')}</div>
                <div className="nt-vuln-muted">
                  {cveReady
                    ? t('cvss.guidesReady')
                    : t('cvss.guidesNeedCve')}
                </div>
              </div>
              <Button
                variant="secondary"
                icon="Search"
                onClick={onPocSearch}
                loading={loadingPocs}
                disabled={!cveReady || loadingPocs}
              >
                {loadingPocs ? t('kit.searching') : t('cvss.searchWeb')}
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
  const { t, locale } = useTranslation('tools');
  const desc = service.METRIC_DESCRIPTIONS?.[metricKey];
  if (!desc) return null;
  const valueDesc = currentValue ? desc.values?.[currentValue] : null;
  const metricName = locale === 'es' ? (desc.labelEs || desc.label) : (desc.label || desc.labelEs);
  return (
    <div>
      <div className="nt-vuln-tip__title">
        {metricName} <span>({metricKey})</span>
      </div>
      <div className="nt-vuln-tip__desc">{desc.description}</div>
      {valueDesc && (
        <div className="nt-vuln-tip__value">
          <strong>{t('cvss.currentValue')}</strong> {valueDesc}
        </div>
      )}
    </div>
  );
}

const FEEDBACK_TONE = { success: 'success', error: 'danger', warn: 'warning', info: 'info' };

// ─── Componente principal ─────────────────────────────────────────────────────
const CvssCalculatorPanel = ({ isMobile = false }) => {
  const { t, locale } = useTranslation('tools');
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
    if (ok) showFeedback('success', okMessage || t('cvss.copied'));
    else showFeedback('error', t('cvss.copyFailed'));
  }, [showFeedback, t]);

  const applyVector = useCallback((raw, { quiet = false } = {}) => {
    const text = String(raw || '').trim();
    if (!text) {
      setVectorError(t('cvss.pasteVector'));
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
      if (!quiet) showFeedback('success', t('cvss.vectorApplied', { ver }));
      return true;
    } catch (error) {
      setVectorError(error.message || t('cvss.vectorInvalid'));
      return false;
    }
  }, [showFeedback, version, t]);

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
      setCveError(t('cvss.cveFormat'));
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
            ? t('cvss.nvdApplied', { cve: cveId })
            : t('cvss.nvdFetched', { cve: cveId }));
        } else {
          showFeedback('success', t('cvss.nvdFetched', { cve: cveId }));
        }
      } else {
        setCveError(res?.error || t('cvss.nvdFailed'));
      }
    } catch (error) {
      setCveError(t('cvss.nvdError', { error: error.message }));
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
        showFeedback('success', t('cvss.searchDone', { count: res.results.length }));
      } else {
        showFeedback('error', res?.error || t('cvss.noGuides'));
      }
    } catch (error) {
      showFeedback('error', t('cvss.webSearchError', { error: error.message }));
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
      title: title.trim() || t('cvss.untitled'),
      notes,
      affectedVersions,
      version,
      ...computed
    });

    setHistory(cvssStore.getHistory());
    setSelectedHistoryId(entry.id);
    showFeedback('success', t('cvss.savedHistory'));
    setActiveTab(2);
  };

  const handleSaveTemplate = () => {
    if (!templateName.trim()) {
      showFeedback('warn', t('cvss.needTemplateName'));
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
    showFeedback('success', t('cvss.templateSaved'));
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
    showFeedback('info', t('cvss.templateApplied', { name: template.name }));
    setActiveTab(0);
  };

  const handleDeleteTemplate = (id) => {
    appConfirm({
      message: t('cvss.deleteTemplateQ'),
      header: t('common.confirmDelete'),
      severity: 'danger',
      acceptLabel: t('common.delete'),
      rejectLabel: t('kit.cancel'),
      accept: () => {
        cvssStore.deleteTemplate(id);
        setTemplates(cvssStore.getTemplates());
        if (selectedTemplateId === id) setSelectedTemplateId(null);
        showFeedback('success', t('cvss.templateDeleted'));
      }
    });
  };

  const handleDeleteHistory = (id) => {
    appConfirm({
      message: t('cvss.deleteHistoryQ'),
      header: t('common.confirmDelete'),
      severity: 'danger',
      acceptLabel: t('common.delete'),
      rejectLabel: t('kit.cancel'),
      accept: () => {
        cvssStore.removeHistoryEntry(id);
        setHistory(cvssStore.getHistory());
        if (selectedHistoryId === id) setSelectedHistoryId(null);
        showFeedback('success', t('cvss.historyDeleted'));
      }
    });
  };

  const handleClearHistory = () => {
    appConfirm({
      message: t('cvss.clearHistoryQ'),
      header: t('common.confirm'),
      severity: 'danger',
      acceptLabel: t('cvss.clearAll'),
      rejectLabel: t('kit.cancel'),
      accept: () => {
        cvssStore.clearHistory();
        setHistory([]);
        setSelectedHistoryId(null);
        showFeedback('success', t('cvss.historyCleared'));
      }
    });
  };

  const handleExportHtml = async () => {
    const report = selectedHistory || (computed.score !== undefined && !computed.error ? {
      title: title || t('cvss.untitled'),
      notes,
      affectedVersions,
      version,
      ...computed,
      createdAt: new Date().toISOString()
    } : null);
    if (!report) {
      showFeedback('warn', t('cvss.needReport'));
      return;
    }
    const html = cvssReportService.createHtml(report);
    const name = `cvss-${(report.title || 'report').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.html`;
    const res = await window?.electron?.ipcRenderer?.invoke('network-tools:save-cvss-report-html', { html, suggestedName: name });
    if (res?.success) showFeedback('success', t('cvss.htmlExported'));
    else showFeedback('error', res?.error || t('cvss.htmlFailed'));
  };

  const handleExportPdf = async () => {
    const report = selectedHistory || (computed.score !== undefined && !computed.error ? {
      title: title || t('cvss.untitled'),
      notes,
      affectedVersions,
      version,
      ...computed,
      createdAt: new Date().toISOString()
    } : null);
    if (!report) {
      showFeedback('warn', t('cvss.needReport'));
      return;
    }
    const html = cvssReportService.createHtml(report);
    const name = `cvss-${(report.title || 'report').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.pdf`;
    const res = await window?.electron?.ipcRenderer?.invoke('network-tools:save-cvss-report-pdf', { html, suggestedName: name });
    if (res?.success) showFeedback('success', t('cvss.pdfExported'));
    else showFeedback('error', res?.error || t('cvss.pdfFailed'));
  };

  const metricSections = useMemo(() => {
    if (version === '3.1') {
      return [
        { key: 'base', title: t('cvss.baseRequired'), metrics: service.BASE_METRICS || [] },
        { key: 'temporal', title: t('cvss.temporalOptional'), metrics: service.TEMPORAL_METRICS || [] },
        { key: 'environmental', title: t('cvss.envOptional'), metrics: service.ENVIRONMENTAL_METRICS || [] }
      ];
    }
    return [
      { key: 'base', title: t('cvss.baseRequired'), metrics: service.BASE_METRICS || [] },
      { key: 'threat', title: t('cvss.threatOptional'), metrics: service.THREAT_METRICS || [] },
      { key: 'environmental', title: t('cvss.envOptional'), metrics: service.ENVIRONMENTAL_METRICS || [] },
      { key: 'supplemental', title: t('cvss.suppOptional'), metrics: service.SUPPLEMENTAL_METRICS || [] }
    ];
  }, [version, service, t]);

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
                      {(locale === 'es' ? (desc?.labelEs || desc?.label) : (desc?.label || desc?.labelEs)) || metricKey} <em>({metricKey})</em>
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
                title={t('cvss.copyVector')}
                onClick={() => copyText(computed.vector, t('cvss.vectorCopied'))}
              />
            )}
          </div>
        </div>
      </div>

      <div className="nt-vuln-card">
        <h5 className="nt-vuln-card__title">{t('cvss.findingData')}</h5>
        <div className="nt-vuln-grid-3">
          <ToolField label={t('cvss.title')}>
            <ToolInput value={title} onChange={setTitle} placeholder={t('cvss.titlePh')} />
          </ToolField>
          <ToolField label={t('cvss.techVersions')}>
            <ToolInput value={affectedVersions} onChange={setAffectedVersions} placeholder={t('cvss.apachePh')} />
          </ToolField>
          <ToolField label={t('common.notes')}>
            <ToolInput value={notes} onChange={setNotes} placeholder={t('cvss.notesPh')} />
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
          {t('cvss.metricsTitle')} <span className="nt-tone--accent">CVSS {version}</span>
          <span className="nt-vuln-muted" style={{ marginLeft: 'var(--nt-space-2)', textTransform: 'none', letterSpacing: 0, fontWeight: 'var(--nt-weight-regular)' }}>
            {t('cvss.metricsHint')} <strong className="nt-tone--accent">?</strong> {t('cvss.metricsHint2')}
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
            {t('cvss.zeroHint')} <strong>None</strong>{t('cvss.zeroHint2')}
          </div>
        )}
      </div>

      {/* Acciones */}
      <div className="nt-vuln-actions">
        <Button variant="primary" icon="Save" onClick={handleSaveToHistory} disabled={!!computed.error}>{t('cvss.saveHistory')}</Button>
        <Button variant="secondary" icon="Star" onClick={() => setShowTemplateDialog(true)} disabled={!!computed.error}>{t('cvss.saveTemplate')}</Button>
        <Button variant="secondary" icon="RotateCcw" onClick={handleReset}>{t('cvss.reset')}</Button>
        <Button variant="secondary" icon="FileCode" onClick={handleExportHtml}>{t('cvss.exportHtml')}</Button>
        <Button variant="secondary" icon="FileDown" onClick={handleExportPdf}>{t('common.exportPdf')}</Button>
      </div>
    </div>
  );

  // ─── Tab: Templates ───────────────────────────────────────────────────────
  const renderTemplatesTab = () => (
    <div className="nt-vuln-cvss-stack">
      {templates.length === 0 ? (
        <div className="nt-vuln-empty">
          <Icon name="Star" size={32} />
          {t('cvss.noTemplates')} <strong>"{t('cvss.saveTemplate')}"</strong> {t('cvss.noTemplates2')}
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
                  {new Date(tpl.createdAt || tpl.updatedAt).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-US')}
                </div>
                <div className="nt-vuln-tpl__foot">
                  <Button size="sm" variant="primary" icon="Check" onClick={(e) => { e.stopPropagation(); handleApplyTemplate(tpl); }}>{t('cvss.apply')}</Button>
                  <Button size="sm" variant="danger" iconOnly icon="Trash2" title={t('cvss.deleteTemplate')} onClick={(e) => { e.stopPropagation(); handleDeleteTemplate(tpl.id); }} />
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
          <Button size="sm" variant="secondary" icon="FileCode" onClick={handleExportHtml} disabled={!selectedHistoryId}>{t('cvss.exportHtml')}</Button>
          <Button size="sm" variant="secondary" icon="FileDown" onClick={handleExportPdf} disabled={!selectedHistoryId}>{t('common.exportPdf')}</Button>
          <Button size="sm" variant="danger" icon="Trash2" onClick={handleClearHistory}>{t('cvss.clearHistory')}</Button>
        </div>
      )}
      {history.length === 0 ? (
        <div className="nt-vuln-empty">
          <Icon name="History" size={32} />
          {t('cvss.noHistory')}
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
            emptyMessage={t('cvss.noRecords')}
          >
            <Column
              field="title"
              header={t('cvss.finding')}
              body={(row) => <div className="nt-vuln-histrow-title">{row.title}</div>}
            />
            <Column
              field="version"
              header={t('cvss.versionCol')}
              style={{ width: '80px' }}
              body={(row) => <span className="nt-vuln-tag nt-vuln-tag--accent">{row.version || '4.0'}</span>}
            />
            <Column
              field="score"
              header={t('common.score')}
              style={{ width: '80px' }}
              body={(row) => (
                <span className={`nt-vuln-score ${sevCls(row.severity)}`}>{Number(row.score).toFixed(1)}</span>
              )}
            />
            <Column
              field="severity"
              header={t('common.severity')}
              style={{ width: '110px' }}
              body={(row) => <span className={`nt-vuln-pill ${sevCls(row.severity)}`}>{row.severity}</span>}
            />
            <Column
              field="createdAt"
              header={t('common.date')}
              style={{ width: '150px' }}
              body={(row) => new Date(row.createdAt).toLocaleString(locale === 'es' ? 'es-ES' : 'en-US', { dateStyle: 'short', timeStyle: 'short' })}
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
                  title={t('cvss.deleteEntry')}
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
            {new Date(selectedHistory.createdAt).toLocaleString(locale === 'es' ? 'es-ES' : 'en-US')} · CVSS {selectedHistory.version || '4.0'}
          </div>
          <div className="nt-vuln-vector" style={{ marginBottom: 'var(--nt-space-2)' }}>
            <span className="nt-vuln-vector__text">{selectedHistory.vector}</span>
            <CopyButton text={selectedHistory.vector} title={t('cvss.copyVector')} />
          </div>
          {selectedHistory.affectedVersions && (
            <div className="nt-vuln-text" style={{ borderTop: '1px solid var(--nt-color-border)', paddingTop: 'var(--nt-space-2)', marginBottom: 'var(--nt-space-2)' }}>
              <strong>{t('cvss.affectedVersions')}</strong> {selectedHistory.affectedVersions}
            </div>
          )}
          {selectedHistory.notes && (
            <div className="nt-vuln-text" style={{ borderTop: '1px solid var(--nt-color-border)', paddingTop: 'var(--nt-space-2)' }}>
              <strong>{t('cvss.notesLabel')}</strong> {selectedHistory.notes}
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
        <TabPanel header={tabHeader('Calculator', t('cvss.calculator'))}>
          {renderMetricsTab()}
        </TabPanel>
        <TabPanel header={tabHeader('Star', t('cvss.templates'), templates.length)}>
          {renderTemplatesTab()}
        </TabPanel>
        <TabPanel header={tabHeader('History', t('cvss.historyReports'), history.length)}>
          {renderHistoryTab()}
        </TabPanel>
      </TabView>

      <AppDialog
        headerTitle={t('cvss.saveTemplateTitle')}
        headerIcon={<Icon name="Star" size={16} />}
        visible={showTemplateDialog}
        onHide={() => setShowTemplateDialog(false)}
        size="sm"
        confirmLabel={t('kit.save')}
        confirmIcon="pi pi-bookmark"
        onConfirm={handleSaveTemplate}
      >
        <div className="nt-vuln-dialog">
          <ToolField label={t('cvss.templateName')}>
            <ToolInput value={templateName} onChange={setTemplateName} placeholder={t('cvss.templateNamePh')} autoFocus />
          </ToolField>
          <ToolField label={t('cvss.templateDesc')}>
            <ToolInput value={templateDesc} onChange={setTemplateDesc} placeholder={t('cvss.templateDescPh')} />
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
