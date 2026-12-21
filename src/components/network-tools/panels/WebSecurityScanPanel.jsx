/**
 * WebSecurityScanPanel.jsx — Suite de seguridad web: Auditoría / Cabeceras / Redirecciones.
 *
 * Cada vista es un ToolPage completo (cabecera, consulta, avanzadas, resultado). La suite solo
 * crea la barra de vistas (ToolViews) y se la entrega a la vista activa mediante la prop `views`,
 * que la renderiza justo bajo su cabecera: una única cabecera y una única barra de vistas.
 */
import React, { useState } from 'react';
import { ToolViews } from '../kit';
import WebSecurityAudit from './web/WebSecurityAudit';
import HttpHeadersPanel from './HttpHeadersPanel';
import RedirectChainPanel from './RedirectChainPanel';
import '../../../styles/components/network-tools-web.css';

const WEB_VIEWS = [
  { id: 'audit', label: 'Auditoría', icon: 'ShieldCheck' },
  { id: 'headers', label: 'Cabeceras', icon: 'FileText' },
  { id: 'redirects', label: 'Redirecciones', icon: 'Route' }
];

const WebSecurityScanPanel = ({ isMobile = false, initialView = 'audit' }) => {
  const start = WEB_VIEWS.some((item) => item.id === initialView) ? initialView : 'audit';
  const [view, setView] = useState(start);
  const views = <ToolViews views={WEB_VIEWS} value={view} onChange={setView} />;

  if (view === 'headers') return <HttpHeadersPanel isMobile={isMobile} views={views} />;
  if (view === 'redirects') return <RedirectChainPanel isMobile={isMobile} views={views} />;
  return <WebSecurityAudit isMobile={isMobile} views={views} />;
};

export default WebSecurityScanPanel;
