import React, { useState } from 'react';
import { ToolViews } from '../kit';
import DnsLookupPanel from './DnsLookupPanel';
import DnsComparePanel from './DnsComparePanel';
import MailDnsPanel from './MailDnsPanel';
import '../../../styles/components/network-tools-domain.css';

const VIEWS = [
  { id: 'lookup', label: 'Resolución', icon: 'Earth' },
  { id: 'compare', label: 'Comparar', icon: 'Columns3' },
  { id: 'mail', label: 'Correo', icon: 'Mail' }
];

/**
 * Suite DNS. Cada vista es un ToolPage completo; la barra de vistas se inyecta
 * (prop `views`) dentro de su barra de consulta, así hay una única cabecera.
 */
const DnsSuitePanel = ({ isMobile = false, initialView = 'lookup', initialMode = 'forward' }) => {
  const start = VIEWS.some((view) => view.id === initialView) ? initialView : 'lookup';
  const [view, setView] = useState(start);
  const views = <ToolViews views={VIEWS} value={view} onChange={setView} />;

  if (view === 'compare') return <DnsComparePanel isMobile={isMobile} views={views} />;
  if (view === 'mail') return <MailDnsPanel isMobile={isMobile} views={views} />;
  return <DnsLookupPanel isMobile={isMobile} initialMode={initialMode} views={views} />;
};

export default DnsSuitePanel;
