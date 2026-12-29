import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collectVaultEntries } from '../../utils/homeWidgets';
import { writeTextWithAutoClear } from '../../utils/clipboard';
import { useTranslation } from '../../i18n/hooks/useTranslation';
import '../../styles/components/vault-cyber-terminal.css';

const TYPE_LABEL = {
  password: 'pwd',
  secret: 'pwd',
  api_key: 'api',
  crypto_wallet: 'wallet',
  secure_note: 'note'
};

const COPY_CLEAR_SECONDS = 30;

function entryHaystack(entry) {
  return [entry.folder, entry.name, entry.username, entry.url]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('es');
}

export default function VaultCyberTerminal({
  passwordNodes = [],
  vaultLocked = false,
  selectedKey = null,
  onOpenDetail
}) {
  const { t } = useTranslation('vault');
  const [query, setQuery] = useState('');
  const [revealedKey, setRevealedKey] = useState(null);
  const [status, setStatus] = useState('');
  const statusTimerRef = useRef(null);

  const entries = useMemo(
    () => (vaultLocked ? [] : collectVaultEntries(passwordNodes)),
    [passwordNodes, vaultLocked]
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('es');
    if (!needle) return entries;
    return entries.filter((entry) => entryHaystack(entry).includes(needle));
  }, [entries, query]);

  useEffect(() => {
    if (!revealedKey) return undefined;
    if (!filtered.some((entry) => entry.key === revealedKey)) {
      setRevealedKey(null);
    }
    return undefined;
  }, [filtered, revealedKey]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape' || !revealedKey) return;
      const target = event.target;
      if (target && typeof target.closest === 'function' && target.closest('.p-dialog, .p-confirmdialog, [role="dialog"]')) {
        return;
      }
      setRevealedKey(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revealedKey]);

  useEffect(() => () => {
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
  }, []);

  const showStatus = (message) => {
    setStatus(message);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => setStatus(''), 4000);
  };

  const toggleReveal = (key) => {
    setRevealedKey((current) => (current === key ? null : key));
  };

  const copySecret = async (entry) => {
    if (!entry.secret) return;
    try {
      const ok = await writeTextWithAutoClear(entry.secret, COPY_CLEAR_SECONDS);
      showStatus(ok
        ? t('cyber.copiedClear', { seconds: COPY_CLEAR_SECONDS })
        : t('cyber.copyFailed'));
    } catch {
      console.warn('[vault-cyber] copy failed');
      showStatus(t('cyber.copyFailed'));
    }
  };

  const copyUsername = async (entry) => {
    if (!entry.username) return;
    try {
      const ok = await writeTextWithAutoClear(entry.username, COPY_CLEAR_SECONDS);
      showStatus(ok ? t('cyber.userCopied') : t('cyber.copyFailed'));
    } catch {
      showStatus(t('cyber.copyFailed'));
    }
  };

  const openDetail = (entry) => {
    onOpenDetail?.(entry);
  };

  const countLabel = vaultLocked
    ? t('cyber.lockedCount')
    : (query.trim()
      ? t('cyber.secretsFiltered', { shown: filtered.length, total: entries.length })
      : t('cyber.secretsCount', { count: filtered.length }));

  return (
    <div className="vault-cyber" role="region" aria-label={t('cyber.region')}>
      <div className="vault-cyber-vignette" aria-hidden="true" />
      <div className="vault-cyber-scanlines" aria-hidden="true" />
      <div className="vault-cyber-beam" aria-hidden="true" />

      <header className="vault-cyber-header">
        <div className="vault-cyber-title">root@nodeterm:~/vault</div>
        <div className="vault-cyber-count">{countLabel}</div>
      </header>

      {vaultLocked ? (
        <p className="vault-cyber-lock">{t('cyber.locked')}</p>
      ) : (
        <>
          <label className="vault-cyber-prompt-line">
            <span className="vault-cyber-prompt">vault@nodeterm:~$</span>
            <input
              className="vault-cyber-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('cyber.filterPlaceholder')}
              spellCheck={false}
              autoComplete="off"
              aria-label={t('cyber.filterAria')}
            />
            <span className="vault-cyber-cursor" aria-hidden="true" />
          </label>

          <div className="vault-cyber-list">
            {filtered.length === 0 && (
              <p className="vault-cyber-empty">
                {entries.length === 0 ? t('cyber.empty') : t('cyber.noMatches')}
              </p>
            )}
            {filtered.map((entry, index) => {
              const revealed = revealedKey === entry.key;
              const meta = entry.username || entry.url || '—';
              const pathLabel = entry.folder ? `${entry.folder}/` : '';
              return (
                <div className={`vault-cyber-row${selectedKey === entry.key ? ' is-selected' : ''}`} key={entry.key}>
                  <span className="vault-cyber-idx">{String(index + 1).padStart(3, '0')}</span>
                  <button
                    type="button"
                    className="vault-cyber-name"
                    onClick={() => openDetail(entry)}
                  >
                    {pathLabel && <span className="vault-cyber-folder">{pathLabel}</span>}
                    {entry.name}
                  </button>
                  <span className="vault-cyber-meta">{meta}</span>
                  <span className={`vault-cyber-type vault-cyber-type-${entry.type}`}>
                    {TYPE_LABEL[entry.type] || entry.type}
                  </span>
                  {entry.secret ? (
                    <button
                      type="button"
                      className={`vault-cyber-secret${revealed ? ' is-revealed' : ''}`}
                      onClick={() => toggleReveal(entry.key)}
                      aria-label={revealed ? t('cyber.hideSecret') : t('cyber.showSecret')}
                    >
                      {revealed ? entry.secret : '••••••••'}
                    </button>
                  ) : (
                    <span className="vault-cyber-secret is-empty">—</span>
                  )}
                  <span style={{ display: 'inline-flex', gap: '4px', justifyContent: 'flex-end' }}>
                    {entry.username && (
                      <button
                        type="button"
                        className="vault-cyber-copy"
                        onClick={() => copyUsername(entry)}
                        title={t('cyber.copyUser')}
                      >
                        usr
                      </button>
                    )}
                    {entry.secret && (
                      <button
                        type="button"
                        className="vault-cyber-copy"
                        onClick={() => copySecret(entry)}
                        title={t('cyber.copySecret')}
                      >
                        {t('cyber.copyAction')}
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}

      <footer className="vault-cyber-footer">
        <span>{t('cyber.footerHint')}</span>
        <span className="vault-cyber-status" aria-live="polite">{status}</span>
      </footer>
    </div>
  );
}

export function VaultCyberDetail({ entry }) {
  const { t } = useTranslation('vault');
  const [revealed, setRevealed] = useState(false);
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const [status, setStatus] = useState('');
  const statusTimerRef = useRef(null);

  useEffect(() => {
    setRevealed(false);
    setCopiedJustNow(false);
    setStatus('');
  }, [entry?.key]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape' || !revealed) return;
      const target = event.target;
      if (target && typeof target.closest === 'function' && target.closest('.p-dialog, .p-confirmdialog, [role="dialog"]')) {
        return;
      }
      setRevealed(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revealed]);

  useEffect(() => () => {
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
  }, []);

  if (!entry) return null;

  const showStatus = (message) => {
    setStatus(message);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => setStatus(''), 4000);
  };

  const copySecret = async () => {
    if (!entry.secret) return;
    try {
      const ok = await writeTextWithAutoClear(entry.secret, COPY_CLEAR_SECONDS);
      if (ok) {
        setCopiedJustNow(true);
        setTimeout(() => setCopiedJustNow(false), 1800);
      }
      showStatus(ok
        ? t('cyber.copiedClearShort', { seconds: COPY_CLEAR_SECONDS })
        : t('cyber.copyFailed'));
    } catch {
      console.warn('[vault-cyber] copy failed');
      showStatus(t('cyber.copyFailed'));
    }
  };

  const copyField = async (value, label) => {
    if (!value) return;
    try {
      const ok = await writeTextWithAutoClear(value, COPY_CLEAR_SECONDS);
      showStatus(ok
        ? t('cyber.fieldCopied', { label, seconds: COPY_CLEAR_SECONDS })
        : t('cyber.copyFailed'));
    } catch {
      showStatus(t('cyber.copyFailed'));
    }
  };

  const openFullTab = () => {
    window.dispatchEvent(new CustomEvent('open-password-tab', {
      detail: {
        key: entry.key,
        label: entry.name,
        title: entry.name,
        type: entry.type || 'password',
        mode: 'permanent',
        username: entry.username,
        password: entry.secret,
        url: entry.url,
        group: entry.folder
      }
    }));
  };

  const typeLabel = (TYPE_LABEL[entry.type] || entry.type || 'pwd').toUpperCase();

  return (
    <div
      className="vault-cyber"
      role="region"
      aria-label={t('details.secretDetail')}
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '18px 20px',
        background: 'radial-gradient(120% 80% at 100% 0%, rgba(14, 165, 233, 0.12), transparent 55%), linear-gradient(180deg, rgba(15, 23, 42, 0.96) 0%, rgba(9, 13, 24, 0.98) 100%)',
        fontFamily: 'var(--font-sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif)',
        gap: '14px',
        height: '100%'
      }}
    >
      {/* Cabecera limpia */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', borderBottom: '1px solid rgba(148, 163, 184, 0.12)', paddingBottom: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div style={{
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            background: 'rgba(56, 189, 248, 0.12)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#38bdf8',
            flexShrink: 0
          }}>
            <i className="pi pi-lock" style={{ fontSize: '0.9rem' }} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.98rem', fontWeight: 600, color: '#f1f5f9', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {entry.name || t('cyber.unnamed')}
            </div>
            {entry.folder && (
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {entry.folder}
              </div>
            )}
          </div>
        </div>
        <span style={{
          fontSize: '0.68rem',
          fontWeight: 700,
          letterSpacing: '0.06em',
          padding: '3px 8px',
          borderRadius: '999px',
          background: 'rgba(148, 163, 184, 0.12)',
          border: '1px solid rgba(148, 163, 184, 0.2)',
          color: '#cbd5e1',
          flexShrink: 0
        }}>
          {typeLabel}
        </span>
      </div>

      {/* Hero Password Box */}
      <div>
        {entry.secret ? (
          <button
            type="button"
            onClick={() => setRevealed((current) => !current)}
            aria-label={revealed ? t('cyber.hideSecret') : t('cyber.showSecret')}
            title={revealed ? t('cyber.clickHide') : t('cyber.clickReveal')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              width: '100%',
              textAlign: 'center',
              fontSize: '1.2rem',
              letterSpacing: revealed ? '0.05em' : '0.22em',
              padding: '12px 14px',
              borderRadius: '10px',
              background: revealed ? 'rgba(56, 189, 248, 0.08)' : 'rgba(255, 255, 255, 0.035)',
              border: revealed ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid rgba(148, 163, 184, 0.16)',
              color: '#f8fafc',
              fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)',
              wordBreak: 'break-all',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.04)'
            }}
          >
            <span style={{ flex: 1 }}>{revealed ? entry.secret : '••••••••'}</span>
            <i className={`pi ${revealed ? 'pi-eye-slash' : 'pi-eye'}`} style={{ fontSize: '0.85rem', color: '#94a3b8', flexShrink: 0 }} />
          </button>
        ) : (
          <div style={{ textAlign: 'center', padding: '10px', color: '#64748b', fontSize: '0.85rem' }}>
            {t('cyber.noSecret')}
          </div>
        )}
      </div>

      {/* Campos de información */}
      {(entry.username || entry.url) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {entry.username && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 10px',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.025)',
              border: '1px solid rgba(148, 163, 184, 0.1)'
            }}>
              <span style={{ fontSize: '0.74rem', color: '#94a3b8', fontWeight: 500, background: 'transparent' }}>{t('cyber.username')}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <span style={{ fontSize: '0.84rem', color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.username}</span>
                <button
                  type="button"
                  onClick={() => copyField(entry.username, t('cyber.fieldUser'))}
                  title={t('cyber.copyUser')}
                  style={{
                    background: 'rgba(148, 163, 184, 0.12)',
                    border: 'none',
                    borderRadius: '5px',
                    color: '#cbd5e1',
                    padding: '3px 7px',
                    fontSize: '0.72rem',
                    cursor: 'pointer'
                  }}
                >
                  <i className="pi pi-copy" style={{ fontSize: '0.72rem' }} />
                </button>
              </span>
            </div>
          )}
          {entry.url && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 10px',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.025)',
              border: '1px solid rgba(148, 163, 184, 0.1)'
            }}>
              <span style={{ fontSize: '0.74rem', color: '#94a3b8', fontWeight: 500, background: 'transparent' }}>URL</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <span style={{ fontSize: '0.82rem', color: '#93c5fd', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '180px' }}>{entry.url}</span>
                <button
                  type="button"
                  onClick={() => copyField(entry.url, t('cyber.fieldUrl'))}
                  title={t('menu.copyUrl')}
                  style={{
                    background: 'rgba(148, 163, 184, 0.12)',
                    border: 'none',
                    borderRadius: '5px',
                    color: '#cbd5e1',
                    padding: '3px 7px',
                    fontSize: '0.72rem',
                    cursor: 'pointer'
                  }}
                >
                  <i className="pi pi-copy" style={{ fontSize: '0.72rem' }} />
                </button>
              </span>
            </div>
          )}
        </div>
      )}

      {/* Barra de acciones */}
      <div style={{ display: 'flex', gap: '8px' }}>
        {entry.secret && (
          <button
            type="button"
            onClick={copySecret}
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '9px 14px',
              borderRadius: '8px',
              border: copiedJustNow ? '1px solid rgba(34, 197, 94, 0.6)' : 'none',
              background: copiedJustNow
                ? 'linear-gradient(135deg, #16a34a, #15803d)'
                : 'linear-gradient(135deg, #0ea5e9, #2563eb)',
              color: '#ffffff',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              boxShadow: copiedJustNow
                ? '0 4px 14px rgba(34, 197, 94, 0.3)'
                : '0 4px 14px rgba(14, 165, 233, 0.28)'
            }}
          >
            <i className={`pi ${copiedJustNow ? 'pi-check' : 'pi-copy'}`} style={{ fontSize: '0.8rem' }} />
            {copiedJustNow ? t('cyber.copied') : t('cyber.copySecret')}
          </button>
        )}
        <button
          type="button"
          onClick={openFullTab}
          style={{
            flex: entry.secret ? 0.85 : 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            padding: '8px 12px',
            borderRadius: '8px',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            background: 'rgba(255, 255, 255, 0.04)',
            color: '#cbd5e1',
            fontSize: '0.82rem',
            fontWeight: 500,
            cursor: 'pointer'
          }}
        >
          <i className="pi pi-external-link" style={{ fontSize: '0.78rem' }} />
          {t('cyber.openTab')}
        </button>
      </div>

      {/* Footer sutil */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.7rem', color: '#64748b', minHeight: '16px' }}>
        <span>{revealed ? t('cyber.escHide') : t('cyber.clickToReveal')}</span>
        <span style={{ color: '#38bdf8' }} aria-live="polite">{status}</span>
      </div>
    </div>
  );
}
