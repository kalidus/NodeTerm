import React from 'react';
import { ToolDetails, ToolKeyValue } from '../../kit';

/** Cadena de certificados (hoja → raíz) en un bloque plegable. */
const SslChainView = ({ chain }) => {
  if (!chain || chain.length === 0) return null;
  return (
    <ToolDetails summary={`Cadena de certificados (${chain.length})`}>
      <div className="nt-web-stack">
        {chain.map((cert, idx) => (
          <div key={idx}>
            <h6 className="nt-web-subhead nt-tone--accent">{cert.role || `Certificado ${idx + 1}`}</h6>
            <ToolKeyValue
              rows={[
                { label: 'Sujeto', value: cert.subjectDn || cert.subject?.CN || cert.subject?.O || 'N/A', mono: true },
                { label: 'Emisor', value: cert.issuerDn || cert.issuer?.O || cert.issuer?.CN || 'N/A', mono: true },
                { label: 'Válido desde', value: cert.validFrom, hide: !cert.validFrom },
                { label: 'Válido hasta', value: cert.validTo, hide: !cert.validTo },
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
