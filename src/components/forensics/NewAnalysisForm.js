import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../i18n/hooks/useTranslation';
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

export const NewAnalysisForm = ({ form, setForm, sessions, networkProfiles, localPlatform, starting, onStart, error }) => {
  const { t } = useTranslation('tools');
  const [collectors, setCollectors] = useState([]);
  const [showCollectors, setShowCollectors] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const PLATFORMS = [
    { label: t('forensics.autoDetect'), value: 'auto' },
    { label: 'Linux / Unix', value: 'linux' },
    { label: t('forensics.windowsPs'), value: 'windows' },
    { label: t('forensics.platformName.network'), value: 'network' }
  ];

  const PROFILES = [
    { label: t('forensics.quickProfile'), value: 'quick' },
    { label: t('forensics.fullProfile'), value: 'full' }
  ];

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
    label: `${s.label} (${s.username || '?'}@${s.host}:${s.port})${s.viaBastion ? t('forensics.bastion') : ''}`,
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
    { id: 'ssh-session', label: t('forensics.sshSession') },
    { id: 'ssh-direct', label: t('forensics.sshDirect') },
    { id: 'local', label: t('forensics.localTarget') }
  ];

  return (
    <div>
      <h3 className="fx-title"><Icon name="Search" size={16} /> {t('forensics.newTitle')}</h3>
      <p className="fx-sub">
        {t('forensics.newDesc')}
      </p>

      <div className="nt-card fx-card">
        <h4 className="fx-card-title">{t('forensics.stepTarget')}</h4>
        <div style={{ marginBottom: 10 }}>
          <ToolSegmented items={TARGET_KINDS} value={form.targetKind} onChange={(id) => set({ targetKind: id })} />
        </div>

        {form.targetKind === 'ssh-session' && (
          sessions.length === 0
            ? <ToolAlert tone="warning">{t('forensics.noSessions')}</ToolAlert>
            : (
              <FxField label={t('forensics.session')}>
                <FxSelect value={form.tabId} options={sessionOptions} onChange={(v) => set({ tabId: v })} placeholder={t('forensics.pickSession')} />
              </FxField>
            )
        )}

        {form.targetKind === 'ssh-direct' && (
          <div className="fx-grid">
            <FxField label={t('common.hostIp')}><ToolInput value={form.host} onChange={(v) => set({ host: v })} /></FxField>
            <FxField label={t('common.port')}><ToolInput type="number" value={form.port} onChange={(v) => set({ port: v })} /></FxField>
            <FxField label={t('forensics.user')}><ToolInput value={form.username} onChange={(v) => set({ username: v })} autoComplete="off" /></FxField>
            <FxField label={t('forensics.auth')}>
              <FxSelect value={form.authMode} options={[{ label: t('forensics.password'), value: 'password' }, { label: t('forensics.privateKey'), value: 'key' }]} onChange={(v) => set({ authMode: v })} />
            </FxField>
            {form.authMode === 'password' ? (
              <FxField label={t('forensics.password')}><ToolInput type="password" value={form.password} onChange={(v) => set({ password: v })} autoComplete="new-password" /></FxField>
            ) : (
              <>
                <FxField label={t('forensics.privateKeyLabel')} style={{ gridColumn: '1 / -1' }}>
                  <ToolTextarea mono rows={4} value={form.privateKey} onChange={(v) => set({ privateKey: v })} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" />
                </FxField>
                <FxField label={t('forensics.passphrase')}><ToolInput type="password" value={form.passphrase} onChange={(v) => set({ passphrase: v })} autoComplete="new-password" /></FxField>
              </>
            )}
          </div>
        )}

        {form.targetKind === 'local' && (
          <div className="fx-muted">{t('forensics.localAnalyze', { platform: localPlatform === 'win32' ? 'Windows' : localPlatform })}</div>
        )}
        <div className="fx-muted" style={{ marginTop: 6, fontSize: 'var(--nt-text-sm)' }}>
          {t('forensics.credsMemory')}
        </div>
      </div>

      <div className="nt-card fx-card">
        <h4 className="fx-card-title">{t('forensics.stepProfile')}</h4>
        <div className="fx-grid">
          <FxField label={t('forensics.system')}>
            <FxSelect value={form.platform} options={PLATFORMS} onChange={(v) => set({ platform: v, excluded: [] })} />
          </FxField>
          {form.platform === 'network' && (
            <FxField label={t('forensics.vendor')}>
              <FxSelect value={form.vendor} options={networkProfiles.map((p) => ({ label: p.label, value: p.id }))} onChange={(v) => set({ vendor: v, excluded: [] })} />
            </FxField>
          )}
          <FxField label={t('forensics.collectProfile')}>
            <FxSelect value={form.profile} options={PROFILES} onChange={(v) => set({ profile: v, excluded: [] })} />
          </FxField>
        </div>
        {form.platform !== 'network' && form.targetKind !== 'local' && (
          <div style={{ marginTop: 10 }}>
            <ToolSwitch
              checked={form.sudo}
              onChange={(v) => set({ sudo: v })}
              label={t('forensics.sudo')}
            />
          </div>
        )}
        {form.platform === 'network' && form.targetKind === 'local' && (
          <ToolAlert tone="danger">{t('forensics.localNotNetwork')}</ToolAlert>
        )}

        {collectors.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <button type="button" className="fx-link-toggle" onClick={() => setShowCollectors((v) => !v)} aria-expanded={showCollectors}>
              <Icon name={showCollectors ? 'ChevronDown' : 'ChevronRight'} size={13} />
              {t('forensics.collectorsSelected', { selected: selectedCount, total: collectors.length })}
            </button>
            {showCollectors && (
              <div className="fx-collectors">
                {Object.entries(groupedCollectors).map(([cat, list]) => (
                  <div key={cat} className="fx-collector-group">
                    <div className="fx-collector-cat">{CATEGORY_LABEL[cat] || cat}</div>
                    {list.map((c) => (
                      <FxCheck key={c.id} checked={!form.excluded.includes(c.id)} onChange={() => toggleCollector(c.id)}>
                        {c.title}{c.needsRoot ? <span className="fx-muted">{t('forensics.needsRoot')}</span> : null}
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
        <h4 className="fx-card-title">{t('forensics.stepNotes')}</h4>
        <ToolTextarea rows={2} value={form.notes} onChange={(v) => set({ notes: v })} placeholder={t('forensics.notesPh')} />
      </div>

      {error && <ToolAlert tone="danger">{error}</ToolAlert>}
      <Button variant="primary" icon="Play" loading={starting} disabled={!canStart || selectedCount === 0 && collectors.length > 0} onClick={onStart}>{t('forensics.start')}</Button>
    </div>
  );
};
