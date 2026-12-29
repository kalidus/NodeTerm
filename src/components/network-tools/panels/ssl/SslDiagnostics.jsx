import React from 'react';
import Badge from '../../../ui/Badge';
import Icon from '../../../ui/Icon';
import { ToolChips, ToolDetails } from '../../kit';
import { badgeVariant } from '../web/webUtils';
import { ISSUE_TONE, protocolMeta, TRUST_META } from './sslMeta';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

/** Diagnóstico de confianza, protocolos y ciphers soportados. */
const SslDiagnostics = ({ result, trustMeta }) => {
  const { t } = useTranslation('tools');
  const issues = result.trust?.issues || [];
  const negotiatedCipher = result.protocols?.cipher || '';
  const meta = trustMeta || { ...TRUST_META.unknown, badge: t('ssl.trust.unknown') };

  return (
    <div className="nt-web-stack">
      <div className="nt-web-item__head">
        <h6 className="nt-web-subhead" style={{ margin: 0, flex: 1 }}>{t('ssl.diagnostics')}</h6>
        <Badge variant={badgeVariant(meta.tone)}>{meta.badge}</Badge>
      </div>

      {issues.length > 0 ? (
        <div className="nt-web-list">
          {issues.map((issue, idx) => {
            const tone = ISSUE_TONE[issue.severity] || ISSUE_TONE.high;
            return (
              <div key={idx} className={`nt-web-item nt-web-tone--${tone}`}>
                <div className={`nt-web-item__title nt-tone--${tone}`}>{issue.title}</div>
                <div className="nt-web-item__text">{issue.detail}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <span className="nt-web-muted">{t('ssl.noTrustIssues')}</span>
      )}

      {result.supportedProtocols?.length > 0 ? (
        <div>
          <div className="nt-web-sub-label">{t('ssl.supportedProtocols')}</div>
          <ToolChips
            items={result.supportedProtocols.map((proto) => {
              const pm = protocolMeta(proto.name);
              return {
                tone: pm.tone,
                label: (
                  <span className="nt-web-chip-label" title={proto.cipher?.name || proto.cipher || ''}>
                    <Icon name={pm.icon} size={12} />
                    {proto.name}
                    <small>{pm.status}</small>
                  </span>
                )
              };
            })}
          />
        </div>
      ) : null}

      {result.ciphers?.length > 0 ? (
        <div>
          <div className="nt-web-sub-label">{t('ssl.supportedCiphers')}</div>
          <div className="nt-web-list">
            {result.ciphers.map((cipher, idx) => {
              const isUsed = negotiatedCipher
                && String(cipher.name || '').toLowerCase() === String(negotiatedCipher).toLowerCase();
              return (
                <div key={idx} className={`nt-web-item ${isUsed ? 'nt-web-tone--success' : ''}`}>
                  <div className="nt-web-item__head">
                    <span className="nt-web-item__title nt-web-item__title--mono">{cipher.name}</span>
                    {isUsed ? <Badge variant="success">{t('ssl.inUse')}</Badge> : null}
                  </div>
                  <div className="nt-web-item__text">
                    {(cipher.protocols || []).join(', ') || cipher.version || ''}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
};

/** Todos los protocolos probados (soportado / obsoleto / no soportado / no disponible). */
export const SslTestedProtocols = ({ protocols }) => {
  const { t } = useTranslation('tools');
  if (!protocols || protocols.length === 0) return null;
  return (
    <ToolDetails summary={t('ssl.allTested', { count: protocols.length })}>
      <div className="nt-web-grid">
        {protocols.map((proto, idx) => {
          let tone = 'danger';
          let icon = 'CircleX';
          if (proto.supported) {
            tone = proto.deprecated ? 'warning' : 'success';
            icon = proto.deprecated ? 'CircleAlert' : 'CircleCheck';
          } else if (proto.protocolUnavailable) {
            tone = 'muted';
            icon = 'Minus';
          }
          return (
            <div key={idx} className={`nt-web-item nt-web-tone--${tone}`}>
              <div className="nt-web-item__head">
                <Icon name={icon} size={14} className={`nt-tone--${tone}`} />
                <strong className="nt-web-item__title">{proto.name}</strong>
              </div>
              {proto.supported && proto.cipher ? (
                <div className="nt-web-item__text">{proto.cipher.name}</div>
              ) : null}
              {!proto.supported && proto.error ? (
                <div className="nt-web-item__text">{proto.error}</div>
              ) : null}
            </div>
          );
        })}
      </div>
    </ToolDetails>
  );
};

export default SslDiagnostics;
