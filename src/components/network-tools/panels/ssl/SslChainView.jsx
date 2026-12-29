import React from 'react';
import { ToolDetails, ToolKeyValue } from '../../kit';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

/** Cadena de certificados (hoja → raíz) en un bloque plegable. */
const SslChainView = ({ chain }) => {
  const { t } = useTranslation('tools');
  if (!chain || chain.length === 0) return null;
  return (
    <ToolDetails summary={t('ssl.chain', { count: chain.length })}>
      <div className="nt-web-stack">
        {chain.map((cert, idx) => (
          <div key={idx}>
            <h6 className="nt-web-subhead nt-tone--accent">{cert.role || t('ssl.certN', { n: idx + 1 })}</h6>
            <ToolKeyValue
              rows={[
                { label: t('common.subject'), value: cert.subjectDn || cert.subject?.CN || cert.subject?.O || 'N/A', mono: true },
                { label: t('common.issuer'), value: cert.issuerDn || cert.issuer?.O || cert.issuer?.CN || 'N/A', mono: true },
                { label: t('common.validFrom'), value: cert.validFrom, hide: !cert.validFrom },
                { label: t('common.validTo'), value: cert.validTo, hide: !cert.validTo },
                { label: 'SHA-256', value: cert.fingerprint256, mono: true, copy: true, hide: !cert.fingerprint256 }
              ]}
            />
          </div>
        ))}
      </div>
    </ToolDetails>
  );
};

export default SslChainView;
