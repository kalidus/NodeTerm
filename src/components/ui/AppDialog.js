/**
 * AppDialog - shell unico de dialogos NodeTerm.
 *
 * Contrato:
 * - size: sm (380) | md (480) | lg (680) | xl (900)
 * - header: string | ReactNode; o headerIcon + headerTitle (+ headerSubtitle)
 * - footer: ReactNode; o cancelLabel/confirmLabel + onConfirm
 * - Siempre usa tokens --ui-dialog-* / --ui-button-* (clase app-dialog)
 */
import React from 'react';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { useTranslation } from '../../i18n/hooks/useTranslation';

export const APP_DIALOG_SIZES = {
  sm: { width: '380px', maxWidth: '95vw' },
  md: { width: '480px', maxWidth: '95vw' },
  lg: { width: '680px', maxWidth: '95vw', minWidth: '460px' },
  xl: { width: '900px', maxWidth: '96vw', minWidth: '560px' }
};

export function AppDialogHeader({ icon, title, subtitle, children }) {
  return (
    <div className="app-dialog-header">
      {icon ? (
        <span className="app-dialog-header-icon" aria-hidden="true">
          {typeof icon === 'string' ? <i className={icon} /> : icon}
        </span>
      ) : null}
      <div className="app-dialog-header-text">
        {title ? <span className="app-dialog-header-title">{title}</span> : null}
        {subtitle ? <span className="app-dialog-header-subtitle">{subtitle}</span> : null}
        {children}
      </div>
    </div>
  );
}

export function AppDialogFooter({
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  loading = false,
  confirmDisabled = false,
  cancelDisabled = false,
  confirmSeverity = 'primary',
  confirmIcon,
  cancelIcon = 'pi pi-times',
  extra
}) {
  const { t } = useTranslation('common');
  const resolvedCancelLabel = cancelLabel ?? t('buttons.cancel');
  const resolvedConfirmLabel = confirmLabel ?? t('buttons.accept');
  const confirmClass =
    confirmSeverity === 'danger' ? 'p-button-danger' : 'p-button-primary';

  return (
    <div className="app-dialog-footer">
      <div className="app-dialog-footer-extra">{extra}</div>
      <div className="app-dialog-footer-actions">
        {onConfirm ? (
          <Button
            type="button"
            label={resolvedConfirmLabel}
            icon={confirmIcon}
            className={`${confirmClass} app-dialog-btn-confirm`}
            onClick={onConfirm}
            loading={loading}
            disabled={confirmDisabled || loading}
          />
        ) : null}
        {onCancel ? (
          <Button
            type="button"
            label={resolvedCancelLabel}
            icon={cancelIcon}
            className="p-button-text app-dialog-btn-cancel"
            onClick={onCancel}
            disabled={cancelDisabled || loading}
          />
        ) : null}
      </div>
    </div>
  );
}

export default function AppDialog({
  visible,
  onHide,
  size = 'md',
  header,
  headerIcon,
  headerTitle,
  headerSubtitle,
  footer,
  cancelLabel,
  confirmLabel,
  onConfirm,
  loading = false,
  confirmDisabled = false,
  confirmSeverity = 'primary',
  confirmIcon,
  children,
  className = '',
  style,
  contentStyle,
  resizable = false,
  closable = true,
  modal = true,
  blockScroll = true,
  dismissableMask = false,
  ...rest
}) {
  const sizeStyle = APP_DIALOG_SIZES[size] || APP_DIALOG_SIZES.md;

  const resolvedHeader =
    header != null
      ? header
      : headerTitle || headerIcon
        ? (
          <AppDialogHeader
            icon={headerIcon}
            title={headerTitle}
            subtitle={headerSubtitle}
          />
        )
        : undefined;

  const showCancel = cancelLabel !== false && cancelLabel !== null;
  const resolvedFooter =
    footer !== undefined
      ? footer
      : onConfirm || showCancel
        ? (
          <AppDialogFooter
            cancelLabel={typeof cancelLabel === 'string' ? cancelLabel : undefined}
            confirmLabel={confirmLabel}
            onCancel={showCancel ? onHide : undefined}
            onConfirm={onConfirm}
            loading={loading}
            confirmDisabled={confirmDisabled}
            confirmSeverity={confirmSeverity}
            confirmIcon={confirmIcon}
          />
        )
        : undefined;

  const mergedClassName = ['app-dialog', `app-dialog--${size}`, className]
    .filter(Boolean)
    .join(' ');

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={resolvedHeader}
      footer={resolvedFooter}
      modal={modal}
      resizable={resizable}
      closable={closable}
      blockScroll={blockScroll}
      dismissableMask={dismissableMask}
      className={mergedClassName}
      style={{ ...sizeStyle, borderRadius: 'var(--layout-border-radius-lg, var(--ui-radius-lg))', ...style }}
      contentStyle={{
        padding: 'var(--ui-space-3)',
        background: 'var(--ui-dialog-bg)',
        color: 'var(--ui-dialog-text)',
        ...contentStyle
      }}
      {...rest}
    >
      <div className="app-dialog-body">{children}</div>
    </Dialog>
  );
}
