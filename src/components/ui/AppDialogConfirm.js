/**
 * Confirmación imperativa con shell AppDialog o panel cyber (Salir).
 *
 * AppDialogConfirmHost debe estar montado (AppModals).
 */
import React, { useCallback, useEffect, useState } from 'react';
import AppDialog from './AppDialog';
import { useTranslation } from '../../i18n/hooks/useTranslation';

const SEVERITY_ICONS = {
  info: 'pi pi-info-circle',
  warn: 'pi pi-exclamation-triangle',
  danger: 'pi pi-exclamation-triangle'
};

/** @type {null | ((options: object, resolve: (ok: boolean) => void) => void)} */
let openConfirm = null;

export function registerAppDialogConfirmOpener(fn) {
  openConfirm = fn;
  return () => {
    if (openConfirm === fn) openConfirm = null;
  };
}

function CyberExitConfirm({
  title,
  message,
  acceptLabel,
  rejectLabel,
  onAccept,
  onReject
}) {
  const { t } = useTranslation('common');
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onReject();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onAccept();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onAccept, onReject]);

  return (
    <div
      className="app-exit-confirm-mask"
      onClick={(e) => {
        if (e.target === e.currentTarget) onReject();
      }}
      role="presentation"
    >
      <div
        className="app-exit-confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-exit-confirm-title"
      >
        <div className="app-exit-confirm-scan" aria-hidden="true" />
        <div className="app-exit-confirm-corners" aria-hidden="true" />

        <div className="app-exit-confirm-chrome">
          <div className="app-exit-confirm-chrome-id">
            <span className="app-exit-confirm-pulse" aria-hidden="true" />
            <i className="pi pi-shield" aria-hidden="true" />
            <span>SYS // SESSION_TERMINATE</span>
          </div>
          <button
            type="button"
            className="app-exit-confirm-close"
            onClick={onReject}
            aria-label={rejectLabel || t('buttons.cancel')}
          >
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        </div>

        <div className="app-exit-confirm-body">
          <p className="app-exit-confirm-kicker">{t('buttons.confirm')}</p>
          <h2 id="app-exit-confirm-title" className="app-exit-confirm-title">
            {title}
          </h2>
          {message ? <p className="app-exit-confirm-message">{message}</p> : null}
          <div className="app-exit-confirm-meta">
            <span>
              status: <strong>awaiting_input</strong>
            </span>
            <span>esc abort · enter ok</span>
          </div>
        </div>

        <div className="app-exit-confirm-actions">
          <button
            type="button"
            className="app-exit-confirm-btn app-exit-confirm-btn-accept"
            onClick={onAccept}
            autoFocus
          >
            <i className="pi pi-check" aria-hidden="true" />
            {acceptLabel}
          </button>
          <button
            type="button"
            className="app-exit-confirm-btn app-exit-confirm-btn-reject"
            onClick={onReject}
          >
            <i className="pi pi-times" aria-hidden="true" />
            {rejectLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Host React del confirm. Montar una sola vez en AppModals.
 */
export function AppDialogConfirmHost() {
  const { t } = useTranslation('common');
  const [state, setState] = useState(null);

  useEffect(() => {
    return registerAppDialogConfirmOpener((options, resolve) => {
      setState({ options, resolve, settled: false });
    });
  }, []);

  const finish = useCallback((accepted) => {
    setState((current) => {
      if (!current || current.settled) return null;
      current.settled = true;
      current.resolve(accepted);
      return null;
    });
  }, []);

  const onAccept = useCallback(() => finish(true), [finish]);
  const onReject = useCallback(() => finish(false), [finish]);

  if (!state) return null;

  const {
    title,
    header,
    message = '',
    icon,
    severity = 'info',
    acceptLabel,
    rejectLabel,
    confirmSeverity,
    confirmIcon,
    variant
  } = state.options || {};

  const resolvedTitle = title || header || t('buttons.confirm');
  const resolvedAcceptLabel = acceptLabel || t('buttons.accept');
  const resolvedRejectLabel = rejectLabel || t('buttons.cancel');

  if (variant === 'cyber' || variant === 'exit') {
    return (
      <CyberExitConfirm
        title={resolvedTitle}
        message={message}
        acceptLabel={resolvedAcceptLabel}
        rejectLabel={resolvedRejectLabel}
        onAccept={onAccept}
        onReject={onReject}
      />
    );
  }

  const resolvedIcon = icon || SEVERITY_ICONS[severity] || SEVERITY_ICONS.info;
  const resolvedConfirmSeverity =
    confirmSeverity || (severity === 'danger' ? 'danger' : 'primary');

  return (
    <AppDialog
      visible
      headerTitle={resolvedTitle}
      headerIcon={resolvedIcon}
      onHide={onReject}
      size="sm"
      dismissableMask
      cancelLabel={resolvedRejectLabel}
      confirmLabel={resolvedAcceptLabel}
      confirmIcon={confirmIcon || (resolvedConfirmSeverity === 'danger' ? 'pi pi-trash' : 'pi pi-check')}
      confirmSeverity={resolvedConfirmSeverity}
      onConfirm={onAccept}
    >
      {message ? <p className="app-dialog-confirm-message">{message}</p> : null}
    </AppDialog>
  );
}

/**
 * @param {object} options
 * @param {string} [options.title]
 * @param {string} [options.header]
 * @param {string} [options.message]
 * @param {string} [options.icon]
 * @param {'info'|'warn'|'danger'} [options.severity]
 * @param {'default'|'cyber'|'exit'} [options.variant]
 * @param {string} [options.acceptLabel]
 * @param {string} [options.rejectLabel]
 * @param {'primary'|'danger'} [options.confirmSeverity]
 * @param {string} [options.confirmIcon]
 * @returns {Promise<boolean>}
 */
export function appDialogConfirm(options = {}) {
  const title = options.title || options.header;
  const message = options.message || '';

  if (typeof openConfirm !== 'function') {
    console.warn('[AppDialogConfirm] Host no montado; usando window.confirm');
    return Promise.resolve(window.confirm(message || title));
  }

  return new Promise((resolve) => {
    openConfirm(options, resolve);
  });
}

export default appDialogConfirm;
