import React, { useCallback, useEffect, useState } from 'react';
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
      notify('success', 'IA', 'Configuración guardada');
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
      notify('success', 'IA', 'Prompt copiado al portapapeles');
    } catch (_) { notify('warn', 'IA', 'No se pudo copiar'); }
  };

  if (!settings) return <div className="fx-muted">Cargando...</div>;
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }));

  return (
    <div>
      <div className="nt-card fx-card">
        <h4 className="fx-card-title">Endpoint compatible con la API de OpenAI</h4>
        <p className="fx-muted" style={{ marginTop: 0 }}>
          Ollama, LM Studio, AnythingLLM, LiteLLM u OpenAI. Los datos se envían <b>siempre redactados</b> (sin contraseñas, tokens ni claves) y solo tras tu confirmación.
        </p>
        <div className="fx-grid">
          <FxField label="URL base">
            <ToolInput value={settings.baseUrl || ''} onChange={(v) => set('baseUrl', v)} placeholder="http://localhost:11434/v1" />
          </FxField>
          <FxField label="Modelo">
            <ToolInput value={settings.model || ''} onChange={(v) => set('model', v)} placeholder="llama3.1, gpt-4o-mini..." />
          </FxField>
          <FxField label={`API key ${settings.hasApiKey ? '(guardada, cifrada)' : '(opcional)'}`}>
            <ToolInput type="password" value={apiKey} onChange={setApiKey} placeholder={settings.hasApiKey ? '••••••••' : ''} autoComplete="off" />
          </FxField>
          <FxField label="Máx. caracteres del prompt">
            <ToolInput type="number" value={settings.maxPromptChars || 24000} onChange={(v) => set('maxPromptChars', Number(v))} />
          </FxField>
        </div>
        <div className="fx-row" style={{ marginTop: 8 }}>
          <Button variant="primary" size="sm" icon="Save" onClick={save}>Guardar configuración</Button>
          {settings.hasApiKey && <Button variant="danger" size="sm" icon="Trash2" onClick={clearKey}>Borrar API key</Button>}
        </div>
      </div>

      {error && <ToolAlert tone="danger">{error}</ToolAlert>}

      <div className="nt-card fx-card">
        <h4 className="fx-card-title">Resumen del caso</h4>
        <div className="fx-row">
          <Button size="sm" icon="Eye" onClick={loadPrompt}>Previsualizar datos a enviar</Button>
          {prompt && <Button size="sm" icon="Copy" onClick={copyPrompt}>Copiar prompt</Button>}
        </div>
        {prompt && (
          <>
            <pre className="nt-code fx-pre" style={{ maxHeight: 280, marginTop: 8 }}>{prompt}</pre>
            <p className="fx-muted" style={{ margin: '4px 0' }}>
              Puedes copiar este prompt y usarlo con cualquier asistente (chat, MCP). {prompt.length} caracteres.
            </p>
            <div style={{ margin: '6px 0' }}>
              <ToolSwitch
                checked={confirm}
                onChange={setConfirm}
                label={`He revisado los datos y autorizo enviarlos a ${settings.baseUrl}`}
              />
            </div>
            <Button variant="primary" size="sm" icon="Sparkles" disabled={!confirm || !settings.model} loading={busy} onClick={send}>Generar resumen con IA</Button>
            {!settings.model && <span className="fx-muted" style={{ marginLeft: 8 }}>Indica un modelo.</span>}
          </>
        )}
      </div>

      {aiSummary && (
        <div className="nt-card fx-card">
          <h4 className="fx-card-title">Resumen generado</h4>
          <div className="fx-muted" style={{ marginBottom: 6 }}>
            {formatDate(aiSummary.generatedAt)} · modelo {aiSummary.model} · {aiSummary.endpoint}
          </div>
          <ToolAlert tone="warning">Contenido generado por IA: verifícalo antes de actuar. No sustituye al análisis forense.</ToolAlert>
          <div className="fx-ai-text">{aiSummary.text}</div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// IOCs
// ---------------------------------------------------------------------------

const IOC_FIELDS = [
  { key: 'ips', label: 'IPs / CIDR', placeholder: '203.0.113.7' },
  { key: 'domains', label: 'Dominios', placeholder: 'evil.example.com' },
  { key: 'hashes', label: 'Hashes (MD5/SHA1/SHA256)', placeholder: 'e3b0c442...' },
  { key: 'strings', label: 'Cadenas / rutas', placeholder: '/tmp/.x/miner' }
];

export const IocsPanel = ({ onChanged }) => {
  const [iocs, setIocs] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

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
      notify('success', 'IOCs', 'Lista guardada. Usa "Re-analizar" para aplicarla al caso actual.');
      onChanged && onChanged();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const importFile = async () => {
    setError(null);
    try {
      const res = await invoke('forensics:import-iocs');
      if (res.canceled) return;
      setIocs(res.iocs);
      notify('success', 'IOCs', `${res.imported} indicadores importados`);
    } catch (e) { setError(e.message); }
  };

  if (!iocs) return <div className="fx-muted">Cargando...</div>;
  return (
    <div>
      <p className="fx-muted" style={{ marginTop: 0 }}>
        Un indicador por línea. Se buscan en todos los artefactos recolectados. Puedes importar ficheros JSON, CSV o TXT.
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
        <Button variant="primary" size="sm" icon="Save" loading={busy} onClick={save}>Guardar</Button>
        <Button size="sm" icon="Upload" onClick={importFile}>Importar fichero...</Button>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Modo "subir herramientas de confianza"
// ---------------------------------------------------------------------------

export const UploadToolsPanel = ({ target, platform, caseId, onFinished, running, setRunning }) => {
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
  const available = tools.filter((t) => t.platforms.includes(effPlatform));
  const tool = tools.find((t) => t.id === toolId);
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
      notify('success', 'Herramienta', 'Ejecución completada');
      setFile(null);
      setExpected('');
      setConfirm(false);
      onFinished && onFinished(res.caseId);
    } catch (e) { setError(e.message); } finally { setRunning(false); setProgress(''); }
  };

  return (
    <div>
      <ToolAlert tone="warning" title="Este modo modifica el host objetivo.">
        Copia un binario a un directorio temporal, lo ejecuta y lo elimina al terminar.
        Usa únicamente herramientas descargadas de su fuente oficial y verifica su hash. Quedará registrado en la cadena de custodia.
      </ToolAlert>
      {!sshOk && <ToolAlert tone="danger">Selecciona un objetivo SSH (sesión abierta o conexión manual) en "Nuevo análisis" para usar este modo.</ToolAlert>}
      {error && <ToolAlert tone="danger">{error}</ToolAlert>}
      <div className="fx-grid" style={{ marginTop: 10 }}>
        <FxField label={`Herramienta (${effPlatform === 'windows' ? 'Windows' : 'Linux'})`}>
          <FxSelect value={toolId} options={available.map((t) => ({ label: t.label, value: t.id }))} onChange={setToolId} placeholder="Elige una herramienta" />
        </FxField>
        <FxField label="Fichero local">
          <div className="fx-row">
            <Button size="sm" icon="FolderOpen" onClick={pick}>Seleccionar...</Button>
            {file && <span className="fx-mono">{file.path.split(/[\\/]/).pop()} · {formatBytes(file.size)}</span>}
          </div>
        </FxField>
      </div>
      {tool && (
        <p className="fx-muted">
          {tool.description} · Fichero esperado: <span className="fx-mono">{tool.fileHint}</span> ·{' '}
          <a href={tool.homepage} target="_blank" rel="noreferrer">sitio oficial</a>
        </p>
      )}
      {file && (
        <div className="fx-hash-block">
          <FxField label="SHA-256 calculado del fichero">
            <div className="fx-mono nt-code fx-hash">{file.sha256}</div>
          </FxField>
          <FxField label="SHA-256 esperado (cópialo de la página oficial)">
            <ToolInput mono value={expected} onChange={setExpected} placeholder="64 caracteres hexadecimales" />
            {expected.trim() && (
              <span className={hashMatches ? 'nt-tone--success' : 'nt-tone--danger'}>
                {hashMatches ? 'Coincide' : 'No coincide'}
              </span>
            )}
          </FxField>
        </div>
      )}
      <div style={{ margin: '10px 0' }}>
        <ToolSwitch
          checked={confirm}
          onChange={setConfirm}
          label="Entiendo que se modificará el host y acepto ejecutar esta herramienta"
        />
      </div>
      <Button variant="danger" size="sm" icon="Play" loading={running}
        disabled={!sshOk || !tool || !hashMatches || !confirm} onClick={run}>Subir y ejecutar</Button>
      {running && progress && <span className="fx-muted" style={{ marginLeft: 8 }}>{progress}...</span>}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Comparación entre dos casos
// ---------------------------------------------------------------------------

export const ComparePanel = ({ baseId, currentId }) => {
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
  if (!diff) return <div className="fx-muted">Comparando...</div>;
  return (
    <div>
      {!diff.sameHost && <ToolAlert tone="warning">Los casos pertenecen a hosts distintos ({diff.base.host} / {diff.current.host}).</ToolAlert>}
      <div className="fx-muted" style={{ marginBottom: 8 }}>
        Base: {diff.base.host} ({formatDate(diff.base.createdAt)}) → Actual: {diff.current.host} ({formatDate(diff.current.createdAt)})
      </div>
      <div className="nt-card fx-card">
        <h4 className="fx-card-title">Hallazgos</h4>
        <div>{diff.findings.unchanged} sin cambios</div>
        {diff.findings.new.map((f, i) => (
          <div key={`n${i}`}><span className="fx-diff-add nt-tone--success">+ nuevo</span> <SeverityBadge severity={f.severity} /> {f.title}</div>
        ))}
        {diff.findings.resolved.map((f, i) => (
          <div key={`r${i}`}><span className="fx-diff-del nt-tone--danger">− desaparecido</span> <SeverityBadge severity={f.severity} /> {f.title}</div>
        ))}
      </div>
      {diff.sections.length === 0 && (
        <EmptyState compact icon="CircleCheck" title="Sin diferencias" description="Sin diferencias en las secciones comparables." />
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
