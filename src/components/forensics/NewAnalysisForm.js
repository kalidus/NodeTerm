import React, { useEffect, useMemo, useState } from 'react';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { ToolInput, ToolTextarea, ToolSegmented, ToolSwitch, ToolAlert } from '../network-tools/kit';
import { invoke, CATEGORY_LABEL } from './forensicsUtils';
import { FxField, FxSelect, FxCheck } from './FxControls';

export const DEFAULT_FORM = {
  targetKind: 'ssh-session',
  tabId: null,
  host: '',
  port: 22,
  username: '',
  authMode: 'password',
  password: '',
  privateKey: '',
  passphrase: '',
  platform: 'auto',
  vendor: 'generic',
  profile: 'quick',
  sudo: false,
  notes: '',
  excluded: []
};

/** Construye el objeto `target` que se envía al proceso principal. */
export function buildTarget(form) {
  if (form.targetKind === 'local') return { kind: 'local' };
  if (form.targetKind === 'ssh-session') return { kind: 'ssh-session', tabId: form.tabId };
  return {
    kind: 'ssh-direct',
    host: form.host,
    port: Number(form.port) || 22,
    username: form.username,
    password: form.authMode === 'password' ? form.password : undefined,
    privateKey: form.authMode === 'key' ? form.privateKey : undefined,
    passphrase: form.authMode === 'key' && form.passphrase ? form.passphrase : undefined
  };
}

const PLATFORMS = [
  { label: 'Detectar automáticamente', value: 'auto' },
  { label: 'Linux / Unix', value: 'linux' },
  { label: 'Windows (PowerShell)', value: 'windows' },
  { label: 'Equipo de red', value: 'network' }
];

const PROFILES = [
  { label: 'Rápido (triage, pocos minutos)', value: 'quick' },
  { label: 'Completo (más artefactos, más lento)', value: 'full' }
];

export const NewAnalysisForm = ({ form, setForm, sessions, networkProfiles, localPlatform, starting, onStart, error }) => {
  const [collectors, setCollectors] = useState([]);
  const [showCollectors, setShowCollectors] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  // Catálogo de colectores (para plataformas explícitas)
  useEffect(() => {
    let cancelled = false;
    const platform = form.targetKind === 'local' && form.platform === 'auto'
      ? (localPlatform === 'win32' ? 'windows' : 'linux')
      : form.platform;
    if (platform === 'auto') { setCollectors([]); return undefined; }
    invoke('forensics:catalog', { platform, profile: form.profile, vendor: form.vendor })
      .then((r) => { if (!cancelled) setCollectors(r.collectors || []); })
      .catch(() => { if (!cancelled) setCollectors([]); });
    return () => { cancelled = true; };
  }, [form.platform, form.profile, form.vendor, form.targetKind, localPlatform]);

  const usableSessions = useMemo(() => sessions.filter((s) => s.usable), [sessions]);
  const sessionOptions = sessions.map((s) => ({
    label: `${s.label} (${s.username || '?'}@${s.host}:${s.port})${s.viaBastion ? ' · bastión no soportado' : ''}`,
    value: s.tabId,
    disabled: !s.usable
  }));

  const canStart = useMemo(() => {
    if (form.targetKind === 'local') return form.platform !== 'network';
    if (form.targetKind === 'ssh-session') return !!form.tabId && usableSessions.some((s) => s.tabId === form.tabId);
    const authOk = form.authMode === 'password' ? !!form.password : !!form.privateKey.trim();
    return !!form.host.trim() && !!form.username.trim() && authOk;
  }, [form, usableSessions]);

  const groupedCollectors = useMemo(() => {
    const groups = {};
    collectors.forEach((c) => { (groups[c.category] = groups[c.category] || []).push(c); });
    return groups;
  }, [collectors]);

  const toggleCollector = (id) => set({
    excluded: form.excluded.includes(id) ? form.excluded.filter((x) => x !== id) : [...form.excluded, id]
  });

  const selectedCount = collectors.length - collectors.filter((c) => form.excluded.includes(c.id)).length;

  const TARGET_KINDS = [
    { id: 'ssh-session', label: 'Sesión SSH abierta' },
    { id: 'ssh-direct', label: 'Conexión SSH manual' },
    { id: 'local', label: 'Este equipo (local)' }
  ];

  return (
    <div>
      <h3 className="fx-title"><Icon name="Search" size={16} /> Nuevo análisis forense</h3>
      <p className="fx-sub">
        Triage de solo lectura (live response). No se instala nada ni se modifica el host: cada comando se valida contra una política de solo lectura y queda registrado.
      </p>

      <div className="nt-card fx-card">
        <h4 className="fx-card-title">1. Objetivo</h4>
        <div style={{ marginBottom: 10 }}>
          <ToolSegmented items={TARGET_KINDS} value={form.targetKind} onChange={(id) => set({ targetKind: id })} />
        </div>

        {form.targetKind === 'ssh-session' && (
          sessions.length === 0
            ? <ToolAlert tone="warning">No hay sesiones SSH abiertas. Abre una conexión desde el árbol o usa "Conexión SSH manual".</ToolAlert>
            : (
              <FxField label="Sesión">
                <FxSelect value={form.tabId} options={sessionOptions} onChange={(v) => set({ tabId: v })} placeholder="Elige una sesión abierta" />
              </FxField>
            )
        )}

        {form.targetKind === 'ssh-direct' && (
          <div className="fx-grid">
            <FxField label="Host / IP"><ToolInput value={form.host} onChange={(v) => set({ host: v })} /></FxField>
            <FxField label="Puerto"><ToolInput type="number" value={form.port} onChange={(v) => set({ port: v })} /></FxField>
            <FxField label="Usuario"><ToolInput value={form.username} onChange={(v) => set({ username: v })} autoComplete="off" /></FxField>
            <FxField label="Autenticación">
              <FxSelect value={form.authMode} options={[{ label: 'Contraseña', value: 'password' }, { label: 'Clave privada (contenido PEM)', value: 'key' }]} onChange={(v) => set({ authMode: v })} />
            </FxField>
            {form.authMode === 'password' ? (
              <FxField label="Contraseña"><ToolInput type="password" value={form.password} onChange={(v) => set({ password: v })} autoComplete="new-password" /></FxField>
            ) : (
              <>
                <FxField label="Clave privada" style={{ gridColumn: '1 / -1' }}>
                  <ToolTextarea mono rows={4} value={form.privateKey} onChange={(v) => set({ privateKey: v })} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" />
                </FxField>
                <FxField label="Passphrase (opcional)"><ToolInput type="password" value={form.passphrase} onChange={(v) => set({ passphrase: v })} autoComplete="new-password" /></FxField>
              </>
            )}
          </div>
        )}

        {form.targetKind === 'local' && (
          <div className="fx-muted">Se analizará el equipo donde se ejecuta NodeTerm ({localPlatform === 'win32' ? 'Windows' : localPlatform}).</div>
        )}
        <div className="fx-muted" style={{ marginTop: 6, fontSize: 'var(--nt-text-sm)' }}>
          Las credenciales manuales solo se usan en memoria para esta recolección y no se guardan.
        </div>
      </div>

      <div className="nt-card fx-card">
        <h4 className="fx-card-title">2. Tipo de sistema y perfil</h4>
        <div className="fx-grid">
          <FxField label="Sistema">
            <FxSelect value={form.platform} options={PLATFORMS} onChange={(v) => set({ platform: v, excluded: [] })} />
          </FxField>
          {form.platform === 'network' && (
            <FxField label="Fabricante / perfil">
              <FxSelect value={form.vendor} options={networkProfiles.map((p) => ({ label: p.label, value: p.id }))} onChange={(v) => set({ vendor: v, excluded: [] })} />
            </FxField>
          )}
          <FxField label="Perfil de recolección">
            <FxSelect value={form.profile} options={PROFILES} onChange={(v) => set({ profile: v, excluded: [] })} />
          </FxField>
        </div>
        {form.platform !== 'network' && form.targetKind !== 'local' && (
          <div style={{ marginTop: 10 }}>
            <ToolSwitch
              checked={form.sudo}
              onChange={(v) => set({ sudo: v })}
              label="Usar sudo sin contraseña si no soy root (Linux; solo para colectores que lo necesitan)"
            />
          </div>
        )}
        {form.platform === 'network' && form.targetKind === 'local' && (
          <ToolAlert tone="danger">El equipo local no puede analizarse como equipo de red.</ToolAlert>
        )}

        {collectors.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <button type="button" className="fx-link-toggle" onClick={() => setShowCollectors((v) => !v)} aria-expanded={showCollectors}>
              <Icon name={showCollectors ? 'ChevronDown' : 'ChevronRight'} size={13} />
              {selectedCount} de {collectors.length} colectores seleccionados
            </button>
            {showCollectors && (
              <div className="fx-collectors">
                {Object.entries(groupedCollectors).map(([cat, list]) => (
                  <div key={cat} className="fx-collector-group">
                    <div className="fx-collector-cat">{CATEGORY_LABEL[cat] || cat}</div>
                    {list.map((c) => (
                      <FxCheck key={c.id} checked={!form.excluded.includes(c.id)} onChange={() => toggleCollector(c.id)}>
                        {c.title}{c.needsRoot ? <span className="fx-muted"> (requiere root)</span> : null}
                      </FxCheck>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="nt-card fx-card">
        <h4 className="fx-card-title">3. Notas del caso (opcional)</h4>
        <ToolTextarea rows={2} value={form.notes} onChange={(v) => set({ notes: v })} placeholder="Ticket, motivo del análisis, observaciones..." />
      </div>

      {error && <ToolAlert tone="danger">{error}</ToolAlert>}
      <Button variant="primary" icon="Play" loading={starting} disabled={!canStart || selectedCount === 0 && collectors.length > 0} onClick={onStart}>Iniciar análisis</Button>
    </div>
  );
};
