/**
 * toolRegistry.js - Categorías, metadatos y configuraciones de NetworkTools
 */

import React from 'react';

export const TOOL_CATEGORIES = [
  {
    id: 'connectivity',
    label: 'Conectividad',
    icon: 'pi pi-wifi',
    color: '#22c55e',
    tools: [
      { id: 'ping', label: 'Ping', icon: 'pi pi-clock', lucideIcon: 'Clock', description: 'Latencia y pérdida de paquetes' },
      { id: 'traceroute', label: 'Traceroute', icon: 'pi pi-sitemap', lucideIcon: 'Route', description: 'Saltos de red hasta un host' },
      { id: 'port-scan', label: 'Escáner de puertos', icon: 'pi pi-th-large', lucideIcon: 'ScanLine', description: 'Puertos TCP abiertos en un host' },
      { id: 'network-scan', label: 'Descubrimiento de red', icon: 'pi pi-globe', lucideIcon: 'Radar', description: 'Hosts activos en una red' },
      { id: 'ssh-fingerprint', label: 'Huella SSH', icon: 'pi pi-key', lucideIcon: 'Fingerprint', description: 'Banner y huella de la clave del host' }
    ]
  },
  {
    id: 'domain',
    label: 'Dominio',
    icon: 'pi pi-database',
    color: '#3b82f6',
    tools: [
      { id: 'dns-lookup', label: 'DNS', icon: 'pi pi-search-plus', lucideIcon: 'Earth', description: 'Registros, resolvers y correo' },
      { id: 'whois', label: 'WHOIS', icon: 'pi pi-id-card', lucideIcon: 'FileSearch', description: 'Datos de dominio y de IP' }
    ]
  },
  {
    id: 'web',
    label: 'Web',
    icon: 'pi pi-globe',
    color: '#f59e0b',
    tools: [
      { id: 'ssl-check', label: 'Certificados SSL', icon: 'pi pi-lock', lucideIcon: 'BadgeCheck', description: 'Certificados TLS y caducidad' },
      { id: 'web-security-scan', label: 'Seguridad web', icon: 'pi pi-shield', lucideIcon: 'ShieldCheck', description: 'Cabeceras, auditoría y redirecciones' }
    ]
  },
  {
    id: 'vulnerabilities',
    label: 'Vulnerabilidades',
    icon: 'pi pi-exclamation-triangle',
    color: '#ef4444',
    tools: [
      { id: 'host-vuln-scan', label: 'Escáner de vulnerabilidades', icon: 'pi pi-exclamation-triangle', lucideIcon: 'Bug', description: 'CVEs en servicios expuestos' },
      { id: 'cvss-calculator', label: 'Calculadora CVSS', icon: 'pi pi-chart-bar', lucideIcon: 'Gauge', description: 'CVSS 3.1 y 4.0, plantillas e informes' },
      { id: 'recent-vulns', label: 'Vulnerabilidades críticas', icon: 'pi pi-shield', lucideIcon: 'Siren', description: 'CVEs críticos de los últimos años' }
    ]
  },
  {
    id: 'forensics',
    label: 'Forense / DFIR',
    icon: 'pi pi-search',
    color: '#ef4444',
    tools: [
      { id: 'forensics-dfir', label: 'Análisis forense', icon: 'pi pi-search', lucideIcon: 'Microscope', description: 'Triage y respuesta en vivo' }
    ]
  },
  {
    id: 'local',
    label: 'Red local',
    icon: 'pi pi-server',
    color: '#8b5cf6',
    tools: [
      { id: 'subnet-calc', label: 'Calculadora de subredes', icon: 'pi pi-calculator', lucideIcon: 'Calculator', description: 'Subredes y rangos CIDR' },
      { id: 'wake-on-lan', label: 'Wake on LAN', icon: 'pi pi-power-off', lucideIcon: 'Power', description: 'Encender equipos por red' },
      { id: 'my-network', label: 'Este equipo', icon: 'pi pi-desktop', lucideIcon: 'Monitor', description: 'Interfaces, vecinos y rutas locales' }
    ]
  }
];

const TOOL_ALIASES = {
  'reverse-dns': {
    id: 'reverse-dns',
    label: 'Reverse DNS',
    icon: 'pi pi-replay',
    description: 'DNS inverso (IP a hostname)',
    categoryId: 'domain',
    categoryLabel: 'Dominio',
    categoryColor: '#3b82f6'
  },
  'dns-compare': {
    id: 'dns-compare',
    label: 'DNS comparado',
    icon: 'pi pi-clone',
    description: 'La misma consulta en varios resolvers',
    categoryId: 'domain',
    categoryLabel: 'Dominio',
    categoryColor: '#3b82f6'
  },
  'mail-dns': {
    id: 'mail-dns',
    label: 'Correo del dominio',
    icon: 'pi pi-envelope',
    description: 'MX, SPF, DMARC y DKIM',
    categoryId: 'domain',
    categoryLabel: 'Dominio',
    categoryColor: '#3b82f6'
  },
  'whois-ip': {
    id: 'whois-ip',
    label: 'WHOIS de IP',
    icon: 'pi pi-map-marker',
    description: 'RDAP: rango, RIR y organización',
    categoryId: 'domain',
    categoryLabel: 'Dominio',
    categoryColor: '#3b82f6'
  },
  'http-headers': {
    id: 'http-headers',
    label: 'Cabeceras HTTP',
    icon: 'pi pi-file',
    description: 'Análisis de cabeceras HTTP',
    categoryId: 'web',
    categoryLabel: 'Web',
    categoryColor: '#f59e0b'
  },
  'redirect-chain': {
    id: 'redirect-chain',
    label: 'Redirecciones',
    icon: 'pi pi-directions',
    description: 'Cadena de saltos HTTP',
    categoryId: 'web',
    categoryLabel: 'Web',
    categoryColor: '#f59e0b'
  },
  'neighbors': {
    id: 'neighbors',
    label: 'Vecinos',
    icon: 'pi pi-share-alt',
    description: 'Tabla ARP de esta máquina',
    categoryId: 'local',
    categoryLabel: 'Red local',
    categoryColor: '#8b5cf6'
  },
  'routes': {
    id: 'routes',
    label: 'Rutas locales',
    icon: 'pi pi-directions-alt',
    description: 'Tabla de rutas y puerta de enlace',
    categoryId: 'local',
    categoryLabel: 'Red local',
    categoryColor: '#8b5cf6'
  }
};

export const TOOL_COMPONENTS = {
  'ping': React.lazy(() => import('./panels/PingPanel')),
  'traceroute': React.lazy(() => import('./panels/TraceroutePanel')),
  'port-scan': React.lazy(() => import('./panels/PortScannerPanel')),
  'network-scan': React.lazy(() => import('./panels/NetworkScannerPanel')),
  'dns-lookup': React.lazy(() => import('./panels/DnsSuitePanel')),
  'reverse-dns': React.lazy(() => import('./panels/ReverseDnsPanel')),
  'ssh-fingerprint': React.lazy(() => import('./panels/SshFingerprintPanel')),
  'whois-ip': React.lazy(() => import('./panels/WhoisIpAlias')),
  'dns-compare': React.lazy(() => import('./panels/DnsCompareAlias')),
  'mail-dns': React.lazy(() => import('./panels/MailDnsAlias')),
  'ssl-check': React.lazy(() => import('./panels/SslCheckerPanel')),
  'http-headers': React.lazy(() => import('./panels/HttpHeadersAlias')),
  'web-security-scan': React.lazy(() => import('./panels/WebSecurityScanPanel')),
  'redirect-chain': React.lazy(() => import('./panels/RedirectChainAlias')),
  'host-vuln-scan': React.lazy(() => import('./panels/HostVulnScanPanel')),
  'cvss-calculator': React.lazy(() => import('./CvssCalculatorPanel')),
  'recent-vulns': React.lazy(() => import('./RecentVulnsPanel')),
  'whois': React.lazy(() => import('./panels/WhoisSuitePanel')),
  'subnet-calc': React.lazy(() => import('./panels/SubnetCalculatorPanel')),
  'wake-on-lan': React.lazy(() => import('./panels/WakeOnLanPanel')),
  'my-network': React.lazy(() => import('./panels/LocalHostPanel')),
  'neighbors': React.lazy(() => import('./panels/NeighborsAlias')),
  'routes': React.lazy(() => import('./panels/RoutesAlias')),
  'forensics-dfir': React.lazy(() => import('../forensics/ForensicsTab'))
};

export const DNS_RECORD_TYPES = [
  { label: 'A (IPv4)', value: 'A' },
  { label: 'AAAA (IPv6)', value: 'AAAA' },
  { label: 'MX (Mail)', value: 'MX' },
  { label: 'TXT', value: 'TXT' },
  { label: 'NS (Name Servers)', value: 'NS' },
  { label: 'SOA (Authority)', value: 'SOA' },
  { label: 'CNAME', value: 'CNAME' },
  { label: 'Todos', value: 'ALL' }
];

export const COMMON_INPUT_STYLE = {
  width: '100%',
  background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.15)',
  borderRadius: '8px',
  color: 'var(--text-color)'
};

export const COMMON_LABEL_STYLE = {
  display: 'block',
  marginBottom: '0.5rem',
  color: 'var(--text-color-secondary)',
  fontSize: '0.85rem',
  fontWeight: '500'
};

export const hexToRgba = (hex, alpha) => {
  if (!hex) return 'transparent';
  hex = hex.replace('#', '');
  if (hex.length === 3) {
    hex = hex.split('').map(char => char + char).join('');
  }
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export const getResultBoxStyle = (isMobile = false) => ({
  background: 'rgba(0,0,0,0.2)',
  borderRadius: '8px',
  padding: isMobile ? '0.75rem' : '1rem',
  fontFamily: 'monospace',
  fontSize: isMobile ? '0.75rem' : '0.85rem',
  lineHeight: '1.6',
  color: 'rgba(255,255,255,0.95)',
  overflow: 'visible',
  wordBreak: 'break-word',
  overflowWrap: 'break-word',
  width: '100%'
});

export const getStatItemStyle = (isMobile = false) => ({
  display: 'flex',
  flexDirection: isMobile ? 'column' : 'row',
  justifyContent: isMobile ? 'flex-start' : 'space-between',
  alignItems: isMobile ? 'flex-start' : 'center',
  padding: '0.5rem 0',
  borderBottom: '1px solid rgba(255,255,255,0.1)',
  gap: isMobile ? '0.25rem' : '0'
});

export const findToolMetadata = (toolId) => {
  if (TOOL_ALIASES[toolId]) return { ...TOOL_ALIASES[toolId] };
  for (const cat of TOOL_CATEGORIES) {
    const tool = cat.tools.find(t => t.id === toolId);
    if (tool) {
      return {
        ...tool,
        categoryId: cat.id,
        categoryLabel: cat.label,
        categoryColor: cat.color
      };
    }
  }
  return {
    id: toolId,
    label: toolId,
    icon: 'pi pi-cog',
    description: '',
    categoryColor: '#2196f3'
  };
};
