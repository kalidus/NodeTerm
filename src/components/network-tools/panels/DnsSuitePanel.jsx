import React, { useMemo, useState } from 'react';
import { ToolViews } from '../kit';
import DnsLookupPanel from './DnsLookupPanel';
import DnsComparePanel from './DnsComparePanel';
import MailDnsPanel from './MailDnsPanel';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import '../../../styles/components/network-tools-domain.css';

const VIEW_IDS = [
  { id: 'lookup', labelKey: 'suite.dnsLookup', icon: 'Earth' },
  { id: 'compare', labelKey: 'suite.dnsCompare', icon: 'Columns3' },
  { id: 'mail', labelKey: 'suite.dnsMail', icon: 'Mail' }
];

/**
 * Suite DNS. Cada vista es un ToolPage completo; la barra de vistas se inyecta
 * (prop `views`) dentro de su barra de consulta, así hay una única cabecera.
 */
const DnsSuitePanel = ({ isMobile = false, initialView = 'lookup', initialMode = 'forward' }) => {
  const { t, locale } = useTranslation('tools');
  const VIEWS = useMemo(() => VIEW_IDS.map((view) => ({ ...view, label: t(view.labelKey) })), [t, locale]);
  const start = VIEW_IDS.some((view) => view.id === initialView) ? initialView : 'lookup';
  const [view, setView] = useState(start);
  const views = <ToolViews views={VIEWS} value={view} onChange={setView} />;

  if (view === 'compare') return <DnsComparePanel isMobile={isMobile} views={views} />;
  if (view === 'mail') return <MailDnsPanel isMobile={isMobile} views={views} />;
  return <DnsLookupPanel isMobile={isMobile} initialMode={initialMode} views={views} />;
};

export default DnsSuitePanel;
