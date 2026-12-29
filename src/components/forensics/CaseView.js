import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu } from 'primereact/menu';
import { confirmDialog, ConfirmDialog } from 'primereact/confirmdialog';
import { useTranslation } from '../../i18n/hooks/useTranslation';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import Badge from '../ui/Badge';
import { ToolSegmented, ToolAlert } from '../network-tools/kit';
import {
  ARTIFACT_TABS, invoke, notify, formatDate, platformLabel
} from './forensicsUtils';
import { RiskBadge, FxCheck } from './FxControls';
import { SummaryPanel, ArtifactViewer, TimelinePanel, ArtifactsPanel } from './CasePanels';
import { AiPanel, IocsPanel, UploadToolsPanel } from './ToolPanels';

const STATUS_VARIANT = {
  running: 'accent', completed: 'success', failed: 'danger', cancelled: 'warning'
};

export const CaseView = ({ caseId, refreshKey, onDeleted, onChanged, uploadTarget }) => {
  const { t } = useTranslation('tools');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [focusArtifact, setFocusArtifact] = useState(null);
  const [redactReport, setRedactReport] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadRunning, setUploadRunning] = useState(false);
  const exportMenu = useRef(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await invoke('forensics:get-case', { caseId });
      setData(res);
    } catch (e) { setError(e.message); setData(null); }
  }, [caseId]);

  useEffect(() => { setData(null); setActiveIndex(0); setFocusArtifact(null); load(); }, [load, refreshKey]);

  const artifacts = useMemo(() => (data?.artifacts || []).filter((a) => !a.binary), [data]);
  const binaryArtifacts = useMemo(() => (data?.artifacts || []).filter((a) => a.binary), [data]);

  const tabs = useMemo(() => {
    if (!data) return [];
    const list = [{ key: 'summary', label: t('forensics.tab.summary'), icon: 'Shield' }];
    ARTIFACT_TABS.forEach((tab) => {
      if (artifacts.some((a) => tab.categories.includes(a.category))) list.push(tab);
    });
    list.push({ key: 'timeline', label: t('forensics.tab.timeline'), icon: 'Clock' });
    list.push({ key: 'artifacts', label: t('forensics.tab.artifacts'), icon: 'BadgeCheck' });
    list.push({ key: 'ai', label: t('forensics.tab.ai'), icon: 'Zap' });
    list.push({ key: 'iocs', label: t('forensics.tab.iocs'), icon: 'Crosshair' });
    list.push({ key: 'tools', label: t('forensics.tab.tools'), icon: 'Wrench' });
    return list;
  }, [data, artifacts, t]);

  const openArtifact = (collectorId) => {
    const art = artifacts.find((a) => a.collectorId === collectorId);
    if (!art) return;
    const tab = ARTIFACT_TABS.find((item) => item.categories.includes(art.category));
    const idx = tabs.findIndex((item) => item.key === (tab ? tab.key : 'artifacts'));
    setFocusArtifact(collectorId);
    if (idx >= 0) setActiveIndex(idx);
  };

  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      const res = await fn();
      if (okMsg && !res?.canceled) notify('success', t('forensics.notify'), typeof okMsg === 'function' ? okMsg(res) : okMsg);
      return res;
    } catch (e) {
      notify('error', t('forensics.notify'), e.message);
      return null;
    } finally { setBusy(false); }
  };

  const reanalyze = async () => {
    await run(() => invoke('forensics:reanalyze', { caseId }), t('forensics.reanalyzed'));
    load();
    onChanged && onChanged();
  };

  const exportReport = (format) => run(
    () => invoke('forensics:export-report', { caseId, format, redact: redactReport }),
    (r) => t('forensics.reportSaved', { path: r.path })
  ).then(() => load());

  const exportEvidence = () => run(
    () => invoke('forensics:export-evidence', { caseId, redactReport }),
    (r) => t('forensics.evidenceSaved', { path: r.path })
  ).then(() => load());

  const remove = () => confirmDialog({
    message: t('forensics.deleteConfirm'),
    header: t('forensics.deleteCase'),
    icon: 'pi pi-exclamation-triangle',
    acceptLabel: t('common.delete'),
    rejectLabel: t('kit.cancel'),
    acceptClassName: 'p-button-danger',
    accept: async () => {
      const res = await run(() => invoke('forensics:delete-case', { caseId }), t('forensics.caseDeleted'));
      if (res) onDeleted && onDeleted(caseId);
    }
  });

  const exportItems = [
    { label: t('forensics.reportPdf'), icon: 'pi pi-file-pdf', command: () => exportReport('pdf') },
    { label: t('forensics.reportHtml'), icon: 'pi pi-globe', command: () => exportReport('html') },
    { label: t('forensics.reportMd'), icon: 'pi pi-file', command: () => exportReport('markdown') },
    { label: t('forensics.reportJson'), icon: 'pi pi-code', command: () => exportReport('json') },
    { separator: true },
    { label: t('forensics.evidenceZip'), icon: 'pi pi-box', command: exportEvidence }
  ];

  if (error) return <div className="fx-scroll"><ToolAlert tone="danger">{error}</ToolAlert></div>;
  if (!data) return <div className="fx-scroll fx-muted">{t('forensics.loadingCase')}</div>;

  const c = data.case;
  const summary = data.findings?.summary;
  const risk = summary?.risk || 'none';
  const platform = c.target?.platform;
  const statusLabel = t(`forensics.status.${c.status}`, c.status);

  const renderTab = (tab) => {
    if (tab.key === 'summary') return <SummaryPanel caseData={data} findings={data.findings} onOpenArtifact={openArtifact} />;
    if (tab.key === 'timeline') return <TimelinePanel timeline={data.timeline} />;
    if (tab.key === 'artifacts') {
      return (
        <>
          <ArtifactsPanel caseId={caseId} artifacts={data.artifacts} onOpenArtifact={openArtifact} />
          {binaryArtifacts.length > 0 && (
            <div className="fx-muted" style={{ marginTop: 8 }}>
              {t('forensics.binaryArts', { count: binaryArtifacts.length })}
            </div>
          )}
        </>
      );
    }
    if (tab.key === 'ai') return <AiPanel caseId={caseId} aiSummary={data.aiSummary} onSummary={(s) => { setData((d) => ({ ...d, aiSummary: s })); }} />;
    if (tab.key === 'iocs') return <IocsPanel />;
    if (tab.key === 'tools') {
      return (
        <UploadToolsPanel
          target={uploadTarget}
          platform={platform}
          caseId={caseId}
          running={uploadRunning}
          setRunning={setUploadRunning}
          onFinished={() => { load(); onChanged && onChanged(); }}
        />
      );
    }
    const def = ARTIFACT_TABS.find((item) => item.key === tab.key);
    const list = artifacts.filter((a) => def.categories.includes(a.category));
    return (
      <ArtifactViewer
        caseId={caseId}
        artifacts={list}
        initialId={list.some((a) => a.collectorId === focusArtifact) ? focusArtifact : undefined}
      />
    );
  };

  const currentIndex = Math.max(0, Math.min(activeIndex, tabs.length - 1));
  const currentTab = tabs[currentIndex];
  const profileLabel = c.profile === 'full'
    ? t('forensics.profile.full')
    : c.profile === 'upload-tool'
      ? t('forensics.profile.tool')
      : t('forensics.profile.quick');

  return (
    <div className="fx-case">
      <ConfirmDialog />
      <div className="fx-case-head">
        <div className="fx-row">
          <h3 className="fx-title" style={{ margin: 0 }}>
            <Icon name="Search" size={16} /> {c.target?.label || c.target?.host}
          </h3>
          <RiskBadge risk={risk} />
          <Badge variant={STATUS_VARIANT[c.status] || 'neutral'}>{statusLabel}</Badge>
          <Badge>{platformLabel(platform)}</Badge>
          <Badge>{profileLabel}</Badge>
          <div className="fx-spacer" />
          <FxCheck
            checked={redactReport}
            onChange={setRedactReport}
            title={t('forensics.redactHint')}
          >
            {t('forensics.redact')}
          </FxCheck>
          <Button size="sm" iconOnly icon="RefreshCw" title={t('forensics.reanalyze')} onClick={reanalyze} disabled={busy} />
          <Menu model={exportItems} popup ref={exportMenu} />
          <Button variant="primary" size="sm" icon="Download" onClick={(e) => exportMenu.current.toggle(e)} disabled={busy}>{t('forensics.export')}</Button>
          <Button size="sm" iconOnly icon="FolderOpen" title={t('forensics.openFolder')} onClick={() => run(() => invoke('forensics:open-case-folder', { caseId }))} />
          <Button variant="danger" size="sm" iconOnly icon="Trash2" title={t('forensics.deleteCase')} onClick={remove} disabled={busy} />
        </div>
        <div className="fx-muted" style={{ marginTop: 4 }}>
          {c.caseId} · {formatDate(c.createdAt)} · {t('forensics.operator', { name: c.operator || '-' })}
          {c.error ? <span className="nt-tone--danger"> · {c.error}</span> : null}
        </div>
        {c.notes ? <div className="fx-muted">{t('forensics.notes', { notes: c.notes })}</div> : null}
      </div>

      <div className="fx-scroll">
        <div className="fx-tabs">
          <ToolSegmented
            items={tabs.map((tab) => ({ id: tab.key, label: tab.label, icon: tab.icon }))}
            value={currentTab?.key}
            onChange={(key) => setActiveIndex(Math.max(0, tabs.findIndex((tab) => tab.key === key)))}
          />
        </div>
        <div className="fx-tab-panel">
          {currentTab ? renderTab(currentTab) : null}
        </div>
      </div>
    </div>
  );
};

export default CaseView;
