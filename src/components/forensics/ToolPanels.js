import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../../i18n/hooks/useTranslation';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import { ToolInput, ToolTextarea, ToolAlert, ToolSwitch } from '../network-tools/kit';
import { invoke, notify, formatDate, formatBytes, ipc } from './forensicsUtils';
import { SeverityBadge } from './CasePanels';
import { FxField, FxSelect } from './FxControls';

// ---------------------------------------------------------------------------
// IA: resumen asistido (siempre con datos redactados y confirmación)
// ---------------------------------------------------------------------------

export const AiPanel = ({ caseId, aiSummary, onSummary }) => {
  const { t } = useTranslation('tools');
  const [settings, setSettings] = useState(null);
  const [apiKey, setApiKey] = useState('');
  const [prompt, setPrompt] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    invoke('forensics:ai-get-settings').then((r) => setSettings(r.settings)).catch((e) => setError(e.message));
  }, []);

  const save = async () => {
    setError(null);
    try {
      const payload = { ...settings };
      if (apiKey) payload.apiKey = apiKey;
      const res = await invoke('forensics:ai-save-settings', { settings: payload });
      setSettings(res.settings);
      setApiKey('');
      notify('success', t('forensics.aiNotify'), t('forensics.aiSaved'));
    } catch (e) { setError(e.message); }
  };

  const clearKey = async () => {
    try {
      const res = await invoke('forensics:ai-save-settings', { settings: { ...settings, apiKey: '' } });
      setSettings(res.settings);
    } catch (e) { setError(e.message); }
  };

  const loadPrompt = async () => {
    setError(null);
    try {
      const res = await invoke('forensics:ai-prompt', { caseId });
      setPrompt(res.prompt);
      setConfirm(false);
    } catch (e) { setError(e.message); }
  };

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await invoke('forensics:ai-summary', { caseId, confirmed: true });
      onSummary(res.summary);
      setConfirm(false);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      notify('success', t('forensics.aiNotify'), t('forensics.promptCopied'));
    } catch (_) { notify('warn', t('forensics.aiNotify'), t('forensics.copyFailed')); }
  };

  if (!settings) return <div className="fx-muted">{t('forensics.loading')}</div>;
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }));

  return (
    <div>
      <div className="nt-card fx-card">
        <h4 className="fx-card-title">{t('forensics.aiEndpoint')}</h4>
        <p className="fx-muted" style={{ marginTop: 0 }}>
          {t('forensics.aiHint')}
        </p>
        <div className="fx-grid">
          <FxField label={t('forensics.baseUrl')}>
            <ToolInput value={settings.baseUrl || ''} onChange={(v) => set('baseUrl', v)} placeholder="http://localhost:11434/v1" />
          </FxField>
          <FxField label={t('forensics.model')}>
            <ToolInput value={settings.model || ''} onChange={(v) => set('model', v)} placeholder="llama3.1, gpt-4o-mini..." />
          </FxField>
          <FxField label={settings.hasApiKey ? t('forensics.apiKeySaved') : t('forensics.apiKeyOptional')}>
            <ToolInput type="password" value={apiKey} onChange={setApiKey} placeholder={settings.hasApiKey ? '••••••••' : ''} autoComplete="off" />
          </FxField>
          <FxField label={t('forensics.maxPrompt')}>
            <ToolInput type="number" value={settings.maxPromptChars || 24000} onChange={(v) => set('maxPromptChars', Number(v))} />
          </FxField>
        </div>
        <div className="fx-row" style={{ marginTop: 8 }}>
          <Button variant="primary" size="sm" icon="Save" onClick={save}>{t('forensics.saveSettings')}</Button>
          {settings.hasApiKey && <Button variant="danger" size="sm" icon="Trash2" onClick={clearKey}>{t('forensics.clearKey')}</Button>}
        </div>
      </div>

      {error && <ToolAlert tone="danger">{error}</ToolAlert>}

      <div className="nt-card fx-card">
        <h4 className="fx-card-title">{t('forensics.caseSummary')}</h4>
        <div className="fx-row">
          <Button size="sm" icon="Eye" onClick={loadPrompt}>{t('forensics.previewSend')}</Button>
          {prompt && <Button size="sm" icon="Copy" onClick={copyPrompt}>{t('forensics.copyPrompt')}</Button>}
        </div>
        {prompt && (
          <>
            <pre className="nt-code fx-pre" style={{ maxHeight: 280, marginTop: 8 }}>{prompt}</pre>
            <p className="fx-muted" style={{ margin: '4px 0' }}>
              {t('forensics.promptHint', { count: prompt.length })}
            </p>
            <div style={{ margin: '6px 0' }}>
              <ToolSwitch
                checked={confirm}
                onChange={setConfirm}
                label={t('forensics.authorizeSend', { url: settings.baseUrl })}
              />
            </div>
            <Button variant="primary" size="sm" icon="Sparkles" disabled={!confirm || !settings.model} loading={busy} onClick={send}>{t('forensics.generateAi')}</Button>
            {!settings.model && <span className="fx-muted" style={{ marginLeft: 8 }}>{t('forensics.needModel')}</span>}
          </>
        )}
      </div>

      {aiSummary && (
        <div className="nt-card fx-card">
          <h4 className="fx-card-title">{t('forensics.generated')}</h4>
          <div className="fx-muted" style={{ marginBottom: 6 }}>
            {t('forensics.aiMeta', { date: formatDate(aiSummary.generatedAt), model: aiSummary.model, endpoint: aiSummary.endpoint })}
          </div>
          <ToolAlert tone="warning">{t('forensics.aiWarning')}</ToolAlert>
          <div className="fx-ai-text">{aiSummary.text}</div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// IOCs
// ---------------------------------------------------------------------------

export const IocsPanel = ({ onChanged }) => {
  const { t } = useTranslation('tools');
  const [iocs, setIocs] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const IOC_FIELDS = [
    { key: 'ips', label: t('forensics.iocIps'), placeholder: '203.0.113.7' },
    { key: 'domains', label: t('forensics.iocDomains'), placeholder: 'evil.example.com' },
    { key: 'hashes', label: t('forensics.iocHashes'), placeholder: 'e3b0c442...' },
    { key: 'strings', label: t('forensics.iocStrings'), placeholder: '/tmp/.x/miner' }
  ];

  useEffect(() => {
    invoke('forensics:get-iocs').then((r) => setIocs(r.iocs)).catch((e) => setError(e.message));
  }, []);

  const toText = (arr) => (arr || []).join('\n');
  const setField = (key, text) => setIocs((s) => ({ ...s, [key]: text.split('\n') }));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await invoke('forensics:save-iocs', { iocs });
      setIocs(res.iocs);
      notify('success', t('forensics.tab.iocs'), t('forensics.iocSaved'));
      onChanged && onChanged();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const importFile = async () => {
    setError(null);
    try {
      const res = await invoke('forensics:import-iocs');
      if (res.canceled) return;
      setIocs(res.iocs);
      notify('success', t('forensics.tab.iocs'), t('forensics.iocImported', { count: res.imported }));
    } catch (e) { setError(e.message); }
  };

  if (!iocs) return <div className="fx-muted">{t('forensics.loading')}</div>;
  return (
    <div>
      <p className="fx-muted" style={{ marginTop: 0 }}>
        {t('forensics.iocHint')}
      </p>
      {error && <ToolAlert tone="danger">{error}</ToolAlert>}
      <div className="fx-grid">
        {IOC_FIELDS.map((f) => (
          <FxField key={f.key} label={`${f.label} (${(iocs[f.key] || []).filter((x) => String(x).trim()).length})`}>
            <ToolTextarea mono rows={6} value={toText(iocs[f.key])} placeholder={f.placeholder} onChange={(v) => setField(f.key, v)} />
          </FxField>
        ))}
      </div>
      <div className="fx-row" style={{ marginTop: 10 }}>
        <Button variant="primary" size="sm" icon="Save" loading={busy} onClick={save}>{t('kit.save')}</Button>
        <Button size="sm" icon="Upload" onClick={importFile}>{t('forensics.importFile')}</Button>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Modo "subir herramientas de confianza"
// ---------------------------------------------------------------------------

export const UploadToolsPanel = ({ target, platform, caseId, onFinished, running, setRunning }) => {
  const { t } = useTranslation('tools');
  const [tools, setTools] = useState([]);
  const [toolId, setToolId] = useState(null);
  const [file, setFile] = useState(null);
  const [expected, setExpected] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState(null);
  const [progress, setProgress] = useState('');

  useEffect(() => {
    invoke('forensics:upload-tools-list').then((r) => setTools(r.tools || [])).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    const api = ipc();
    if (!api) return undefined;
    const off = api.on('forensics:progress', (p) => {
      if (p?.upload && p.title) setProgress(p.title);
    });
    return () => { if (typeof off === 'function') off(); };
  }, []);

  const effPlatform = platform === 'windows' ? 'windows' : 'linux';
  const available = tools.filter((item) => item.platforms.includes(effPlatform));
  const tool = tools.find((item) => item.id === toolId);
  const sshOk = target && (target.kind === 'ssh-session' || target.kind === 'ssh-direct');
  const hashMatches = file && expected.trim().toLowerCase() === file.sha256;

  const pick = async () => {
    setError(null);
    try {
      const res = await invoke('forensics:upload-tools-pick');
      if (res.canceled) return;
      setFile(res);
    } catch (e) { setError(e.message); }
  };

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await invoke('forensics:upload-tools-run', {
        toolId,
        target,
        platform: effPlatform,
        caseId: caseId || null,
        localPath: file.path,
        expectedSha256: expected.trim().toLowerCase(),
        confirmModify: true
      });
      notify('success', t('forensics.toolNotify'), t('forensics.uploadDone'));
      setFile(null);
      setExpected('');
      setConfirm(false);
      onFinished && onFinished(res.caseId);
    } catch (e) { setError(e.message); } finally { setRunning(false); setProgress(''); }
  };

  return (
    <div>
      <ToolAlert tone="warning" title={t('forensics.uploadWarn')}>
        {t('forensics.uploadWarnBody')}
      </ToolAlert>
      {!sshOk && <ToolAlert tone="danger">{t('forensics.uploadNeedSsh')}</ToolAlert>}
      {error && <ToolAlert tone="danger">{error}</ToolAlert>}
      <div className="fx-grid" style={{ marginTop: 10 }}>
        <FxField label={t('forensics.toolFor', { platform: effPlatform === 'windows' ? 'Windows' : 'Linux' })}>
          <FxSelect value={toolId} options={available.map((item) => ({ label: item.label, value: item.id }))} onChange={setToolId} placeholder={t('forensics.pickTool')} />
        </FxField>
        <FxField label={t('forensics.localFile')}>
          <div className="fx-row">
            <Button size="sm" icon="FolderOpen" onClick={pick}>{t('forensics.selectFile')}</Button>
            {file && <span className="fx-mono">{file.path.split(/[\\/]/).pop()} · {formatBytes(file.size)}</span>}
          </div>
        </FxField>
      </div>
      {tool && (
        <p className="fx-muted">
          {tool.description} · {t('forensics.expectedFile')} <span className="fx-mono">{tool.fileHint}</span> ·{' '}
          <a href={tool.homepage} target="_blank" rel="noreferrer">{t('forensics.officialSite')}</a>
        </p>
      )}
      {file && (
        <div className="fx-hash-block">
          <FxField label={t('forensics.shaComputed')}>
            <div className="fx-mono nt-code fx-hash">{file.sha256}</div>
          </FxField>
          <FxField label={t('forensics.shaExpected')}>
            <ToolInput mono value={expected} onChange={setExpected} placeholder={t('forensics.shaPh')} />
            {expected.trim() && (
              <span className={hashMatches ? 'nt-tone--success' : 'nt-tone--danger'}>
                {hashMatches ? t('forensics.hashMatch') : t('forensics.hashMismatch')}
              </span>
            )}
          </FxField>
        </div>
      )}
      <div style={{ margin: '10px 0' }}>
        <ToolSwitch
          checked={confirm}
          onChange={setConfirm}
          label={t('forensics.uploadConfirm')}
        />
      </div>
      <Button variant="danger" size="sm" icon="Play" loading={running}
        disabled={!sshOk || !tool || !hashMatches || !confirm} onClick={run}>{t('forensics.uploadRun')}</Button>
      {running && progress && <span className="fx-muted" style={{ marginLeft: 8 }}>{progress}...</span>}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Comparación entre dos casos
// ---------------------------------------------------------------------------

export const ComparePanel = ({ baseId, currentId }) => {
  const { t } = useTranslation('tools');
  const [diff, setDiff] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    setDiff(null);
    try {
      const res = await invoke('forensics:compare', { baseId, currentId });
      setDiff(res.diff);
    } catch (e) { setError(e.message); }
  }, [baseId, currentId]);

  useEffect(() => { load(); }, [load]);

  if (error) return <ToolAlert tone="danger">{error}</ToolAlert>;
  if (!diff) return <div className="fx-muted">{t('forensics.comparing')}</div>;
  return (
    <div>
      {!diff.sameHost && <ToolAlert tone="warning">{t('forensics.diffHosts', { a: diff.base.host, b: diff.current.host })}</ToolAlert>}
      <div className="fx-muted" style={{ marginBottom: 8 }}>
        {t('forensics.diffMeta', {
          base: diff.base.host,
          baseDate: formatDate(diff.base.createdAt),
          current: diff.current.host,
          currentDate: formatDate(diff.current.createdAt)
        })}
      </div>
      <div className="nt-card fx-card">
        <h4 className="fx-card-title">{t('forensics.findings')}</h4>
        <div>{t('forensics.unchanged', { count: diff.findings.unchanged })}</div>
        {diff.findings.new.map((f, i) => (
          <div key={`n${i}`}><span className="fx-diff-add nt-tone--success">{t('forensics.diffNew')}</span> <SeverityBadge severity={f.severity} /> {f.title}</div>
        ))}
        {diff.findings.resolved.map((f, i) => (
          <div key={`r${i}`}><span className="fx-diff-del nt-tone--danger">{t('forensics.diffGone')}</span> <SeverityBadge severity={f.severity} /> {f.title}</div>
        ))}
      </div>
      {diff.sections.length === 0 && (
        <EmptyState compact icon="CircleCheck" title={t('forensics.noDiff')} description={t('forensics.noDiffDesc')} />
      )}
      {diff.sections.map((s) => (
        <div className="nt-card fx-card" key={s.collectorId}>
          <h4 className="fx-card-title">{s.title} <span className="fx-diff-add">+{s.addedCount}</span> <span className="fx-diff-del">−{s.removedCount}</span></h4>
          <div className="fx-mono" style={{ maxHeight: 220, overflow: 'auto' }}>
            {s.added.map((k, i) => <div key={`a${i}`} className="fx-diff-add">+ {k}</div>)}
            {s.removed.map((k, i) => <div key={`d${i}`} className="fx-diff-del">− {k}</div>)}
          </div>
        </div>
      ))}
    </div>
  );
};
