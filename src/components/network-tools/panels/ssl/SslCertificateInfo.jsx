import React from 'react';
import { ToolChips, ToolKeyValue } from '../../kit';
import { keyLabelOf, listSans } from './sslMeta';

/** Identidad del certificado: sujeto, emisor, firma, clave, huellas y SAN. */
const SslCertificateInfo = ({ result }) => {
  const cert = result?.certificate;
  if (!cert) return <span className="nt-web-muted">Sin datos del certificado.</span>;

  const hostnameMatch = result.trust?.hostnameMatch;
  const matchedSan = hostnameMatch?.matchedSan;
  const sans = listSans(cert);
  const sanTitle = hostnameMatch
    ? `SAN ${hostnameMatch.matches ? '(coincide con el host)' : '(ninguno coincide con el host)'}`
    : 'SAN';

  return (
    <div className="nt-web-stack">
      <ToolKeyValue
        rows={[
          { label: 'Sujeto', value: cert.subjectDn || cert.subject?.CN, mono: true },
          { label: 'Emisor', value: cert.issuerDn || cert.issuer?.O || cert.issuer?.CN, mono: true },
          { label: 'Firma', value: cert.signatureAlgorithm },
          { label: 'Clave', value: keyLabelOf(cert) },
          { label: 'Válido desde', value: cert.validFrom },
          { label: 'Válido hasta', value: cert.validTo },
          { label: 'SHA-256', value: cert.fingerprint256, mono: true, copy: true },
          { label: 'SHA-1', value: cert.fingerprint, mono: true, copy: true }
        ]}
      />
      <div>
        <h6 className="nt-web-subhead">{sanTitle}</h6>
        {sans.length === 0 ? (
          <span className="nt-web-muted">Sin SAN</span>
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
