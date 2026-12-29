/**
 * toolRegistry.js - Categorías, metadatos y configuraciones de NetworkTools
 */

import React from 'react';
import { translateOr } from '../../i18n/translate';

function localizeTool(tool) {
  if (!tool?.id) return tool;
  return {
    ...tool,
    label: translateOr(`tools.items.${tool.id}.label`, tool.label),
    description: translateOr(`tools.items.${tool.id}.description`, tool.description)
  };
}

function localizeCategory(category) {
  return {
    ...category,
    label: translateOr(`tools.categories.${category.id}`, category.label),
    tools: (category.tools || []).map(localizeTool)
  };
}

export function getLocalizedToolCategories() {
  return TOOL_CATEGORIES.map(localizeCategory);
}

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
    lucideIcon: 'ArrowLeftRight',
    description: 'DNS inverso (IP a hostname)',
    categoryId: 'domain',
    categoryLabel: 'Dominio',
    categoryColor: '#3b82f6'
  },
  'dns-compare': {
    id: 'dns-compare',
    label: 'DNS comparado',
    icon: 'pi pi-clone',
    lucideIcon: 'Columns3',
    description: 'La misma consulta en varios resolvers',
    categoryId: 'domain',
    categoryLabel: 'Dominio',
    categoryColor: '#3b82f6'
  },
  'mail-dns': {
    id: 'mail-dns',
    label: 'Correo del dominio',
    icon: 'pi pi-envelope',
    lucideIcon: 'Mail',
    description: 'MX, SPF, DMARC y DKIM',
    categoryId: 'domain',
    categoryLabel: 'Dominio',
    categoryColor: '#3b82f6'
  },
  'whois-ip': {
    id: 'whois-ip',
    label: 'WHOIS de IP',
    icon: 'pi pi-map-marker',
    lucideIcon: 'MapPin',
    description: 'RDAP: rango, RIR y organización',
    categoryId: 'domain',
    categoryLabel: 'Dominio',
    categoryColor: '#3b82f6'
  },
  'http-headers': {
    id: 'http-headers',
    label: 'Cabeceras HTTP',
    icon: 'pi pi-file',
    lucideIcon: 'FileText',
    description: 'Análisis de cabeceras HTTP',
    categoryId: 'web',
    categoryLabel: 'Web',
    categoryColor: '#f59e0b'
  },
  'redirect-chain': {
    id: 'redirect-chain',
    label: 'Redirecciones',
    icon: 'pi pi-directions',
    lucideIcon: 'Route',
    description: 'Cadena de saltos HTTP',
    categoryId: 'web',
    categoryLabel: 'Web',
    categoryColor: '#f59e0b'
  },
  'neighbors': {
    id: 'neighbors',
    label: 'Vecinos',
    icon: 'pi pi-share-alt',
    lucideIcon: 'Share2',
    description: 'Tabla ARP de esta máquina',
    categoryId: 'local',
    categoryLabel: 'Red local',
    categoryColor: '#8b5cf6'
  },
  'routes': {
    id: 'routes',
    label: 'Rutas locales',
    icon: 'pi pi-directions-alt',
    lucideIcon: 'Route',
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
  { label: 'Todos', value: 'ALL', labelKey: 'tools.dns.all' }
];

export function getLocalizedDnsRecordTypes() {
  return DNS_RECORD_TYPES.map((item) => ({
    ...item,
    label: item.labelKey ? translateOr(item.labelKey, item.label) : item.label
  }));
}

export const findToolMetadata = (toolId) => {
  if (TOOL_ALIASES[toolId]) {
    const alias = TOOL_ALIASES[toolId];
    return {
      ...localizeTool(alias),
      categoryLabel: translateOr(`tools.categories.${alias.categoryId}`, alias.categoryLabel)
    };
  }
  for (const cat of TOOL_CATEGORIES) {
    const tool = cat.tools.find(t => t.id === toolId);
    if (tool) {
      return {
        ...localizeTool(tool),
        categoryId: cat.id,
        categoryLabel: translateOr(`tools.categories.${cat.id}`, cat.label),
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
