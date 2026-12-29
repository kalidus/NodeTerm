import React from 'react';
import { ToolChips, ToolKeyValue } from '../../kit';
import { keyLabelOf, listSans } from './sslMeta';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

/** Identidad del certificado: sujeto, emisor, firma, clave, huellas y SAN. */
const SslCertificateInfo = ({ result }) => {
  const { t } = useTranslation('tools');
  const cert = result?.certificate;
  if (!cert) return <span className="nt-web-muted">{t('ssl.noCertData')}</span>;

  const hostnameMatch = result.trust?.hostnameMatch;
  const matchedSan = hostnameMatch?.matchedSan;
  const sans = listSans(cert);
  const sanTitle = hostnameMatch
    ? (hostnameMatch.matches ? t('ssl.sanMatch') : t('ssl.sanMismatch'))
    : 'SAN';

  return (
    <div className="nt-web-stack">
      <ToolKeyValue
        rows={[
          { label: t('common.subject'), value: cert.subjectDn || cert.subject?.CN, mono: true },
          { label: t('common.issuer'), value: cert.issuerDn || cert.issuer?.O || cert.issuer?.CN, mono: true },
          { label: t('ssl.signature'), value: cert.signatureAlgorithm },
          { label: t('ssl.key'), value: keyLabelOf(cert) },
          { label: t('common.validFrom'), value: cert.validFrom },
          { label: t('common.validTo'), value: cert.validTo },
          { label: 'SHA-256', value: cert.fingerprint256, mono: true, copy: true },
          { label: 'SHA-1', value: cert.fingerprint, mono: true, copy: true }
        ]}
      />
      <div>
        <h6 className="nt-web-subhead">{sanTitle}</h6>
        {sans.length === 0 ? (
          <span className="nt-web-muted">{t('ssl.noSan')}</span>
        ) : (
          <ToolChips
            items={sans.map((san) => ({
              label: san,
              tone: matchedSan && String(san).toLowerCase().includes(String(matchedSan).toLowerCase()) ? 'success' : undefined
            }))}
          />
        )}
      </div>
    </div>
  );
};

export default SslCertificateInfo;
