import React from 'react';
import {
  ToolAlert,
  ToolCard,
  ToolCode,
  ToolDetails,
  ToolResultHead,
  ToolSection,
  ToolStatGrid
} from '../../kit';
import { badgeVariant } from '../web/webUtils';
import SslCertificateInfo from './SslCertificateInfo';
import SslChainView from './SslChainView';
import SslDiagnostics, { SslTestedProtocols } from './SslDiagnostics';
import SslScoreCard from './SslScoreCard';
import {
  expiryTone,
  getTrustMeta,
  getTrustStatus,
  gradeCapReason,
  keyLabelOf
} from './sslMeta';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

/**
 * Resultado completo de un host: cabecera + nota + sesión + certificado + diagnóstico
 * + protocolos probados + cadena + PEM + recomendaciones.
 */
const SslResultCard = ({ result, warnDays = 90, critDays = 30 }) => {
  const { t } = useTranslation('tools');
  if (!result) return null;

  const cert = result.certificate;
  const trustMeta = getTrustMeta(result);
  const days = cert?.daysUntilExpiry;
  const hasDays = typeof days === 'number';
  const expired = hasDays && days < 0;
  const dayTone = expiryTone(days, warnDays, critDays);
  const score = typeof result.security?.score === 'number' ? result.security.score : 0;
  const recommendations = result.security?.recommendations || [];
  const negotiatedCipher = result.protocols?.cipher || '';

  return (
    <>
      {hasDays && dayTone !== 'success' && dayTone !== 'muted' ? (
        <ToolAlert tone={dayTone === 'danger' ? 'danger' : 'warning'}>
          {expired
            ? t('ssl.expiredAgo', { days: Math.abs(days) })
            : t('ssl.expiresWarn', { days, threshold: dayTone === 'danger' ? critDays : warnDays })}
        </ToolAlert>
      ) : null}

      <ToolResultHead
        icon={trustMeta.icon}
        tone={trustMeta.tone}
        title={result.host}
        badges={[
          { label: `:${result.port}`, tone: 'accent' },
          { label: trustMeta.badge, tone: badgeVariant(trustMeta.tone) }
        ]}
        meta={t('ssl.certTitle')}
      />

      <div className="nt-web-split">
        <ToolCard className={`nt-web-card--tone nt-web-tone--${trustMeta.tone}`}>
          <SslScoreCard
            score={score}
            grade={result.security?.grade || null}
            breakdown={result.security?.breakdown || null}
            gradeReason={gradeCapReason(getTrustStatus(result))}
          />
        </ToolCard>
        <ToolCard className={`nt-web-card--tone nt-web-tone--${trustMeta.tone}`}>
          <h6 className="nt-web-subhead">{t('ssl.session')}</h6>
          <ToolStatGrid
            items={[
              {
                label: expired ? t('ssl.expiredFor') : t('ssl.validity'),
                value: hasDays ? t('common.days', { count: Math.abs(days) }) : 'N/A',
                tone: hasDays ? dayTone : undefined,
                hint: cert?.validTo ? (expired ? t('ssl.onDate', { date: cert.validTo }) : t('ssl.untilDate', { date: cert.validTo })) : ''
              },
              {
                label: t('ssl.negotiated'),
                value: result.protocols?.version || 'N/A',
                tone: 'info',
                hint: negotiatedCipher
              },
              {
                label: t('ssl.certKey'),
                value: keyLabelOf(cert),
                tone: 'accent',
                hint: cert?.signatureAlgorithm || ''
              }
            ]}
          />
        </ToolCard>
      </div>

      <div className="nt-web-split">
        <ToolCard>
          <h6 className="nt-web-subhead">{t('ssl.certificate')}</h6>
          <SslCertificateInfo result={result} />
        </ToolCard>
        <ToolCard>
          <SslDiagnostics result={result} trustMeta={trustMeta} />
        </ToolCard>
      </div>

      <SslTestedProtocols protocols={result.testedProtocols} />
      <SslChainView chain={result.chain} />

      {cert?.pem ? (
        <ToolDetails summary={t('ssl.pem')}>
          <ToolCode>{cert.pem}</ToolCode>
        </ToolDetails>
      ) : null}

      {recommendations.length > 0 ? (
        <ToolSection title={t('common.recommendations')}>
          <div className="nt-web-list">
            {recommendations.map((rec, idx) => (
              <div key={idx} className="nt-web-item nt-web-tone--warning">
                <div className="nt-web-item__text" style={{ marginTop: 0 }}>{rec}</div>
              </div>
            ))}
          </div>
        </ToolSection>
      ) : null}

      {result.error ? <ToolAlert tone="danger" title={t('kit.errorColon')}>{result.error}</ToolAlert> : null}
    </>
  );
};

export default SslResultCard;
