import React, { useState } from 'react';
import { ToolViews } from '../kit';
import WhoisPanel from './WhoisPanel';
import WhoisIpPanel from './WhoisIpPanel';
import '../../../styles/components/network-tools-domain.css';

const VIEWS = [
  { id: 'domain', label: 'Dominio', icon: 'FileSearch' },
  { id: 'ip', label: 'IP', icon: 'MapPin' }
];

/**
 * Suite WHOIS. Cada vista es un ToolPage completo; la barra de vistas se inyecta
 * (prop `views`) dentro de su barra de consulta, así hay una única cabecera.
 */
const WhoisSuitePanel = ({ isMobile = false, initialView = 'domain' }) => {
  const [view, setView] = useState(initialView === 'ip' ? 'ip' : 'domain');
  const views = <ToolViews views={VIEWS} value={view} onChange={setView} />;

  return view === 'ip'
    ? <WhoisIpPanel isMobile={isMobile} views={views} />
    : <WhoisPanel isMobile={isMobile} views={views} />;
};

export default WhoisSuitePanel;
