import React, { useMemo, useState } from 'react';
import { ToolViews } from '../kit';
import WhoisPanel from './WhoisPanel';
import WhoisIpPanel from './WhoisIpPanel';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import '../../../styles/components/network-tools-domain.css';

const VIEW_IDS = [
  { id: 'domain', labelKey: 'suite.whoisDomain', icon: 'FileSearch' },
  { id: 'ip', labelKey: 'suite.whoisIp', icon: 'MapPin' }
];

/**
 * Suite WHOIS. Cada vista es un ToolPage completo; la barra de vistas se inyecta
 * (prop `views`) dentro de su barra de consulta, así hay una única cabecera.
 */
const WhoisSuitePanel = ({ isMobile = false, initialView = 'domain' }) => {
  const { t, locale } = useTranslation('tools');
  const VIEWS = useMemo(() => VIEW_IDS.map((view) => ({ ...view, label: t(view.labelKey) })), [t, locale]);
  const [view, setView] = useState(initialView === 'ip' ? 'ip' : 'domain');
  const views = <ToolViews views={VIEWS} value={view} onChange={setView} />;

  return view === 'ip'
    ? <WhoisIpPanel isMobile={isMobile} views={views} />
    : <WhoisPanel isMobile={isMobile} views={views} />;
};

export default WhoisSuitePanel;
