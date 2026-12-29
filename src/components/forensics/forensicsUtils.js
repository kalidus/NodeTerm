/**
 * Utilidades compartidas de la UI forense.
 */

import { translateOr } from '../../i18n/translate';

const tt = (key, fallback, params) => translateOr(`tools.${key}`, fallback, params);

export const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];

export const SEVERITY_LABEL = {
  get critical() { return tt('forensics.sev.critical', 'Crítica'); },
  get high() { return tt('forensics.sev.high', 'Alta'); },
  get medium() { return tt('forensics.sev.medium', 'Media'); },
  get low() { return tt('forensics.sev.low', 'Baja'); },
  get info() { return tt('forensics.sev.info', 'Info'); }
};

/** Colores de severidad como tokens del tema (admiten color-mix; válidos en `style`). */
export const SEVERITY_COLOR = {
  critical: 'var(--nt-color-danger)',
  high: 'color-mix(in srgb, var(--nt-color-danger) 55%, var(--nt-color-warning))',
  medium: 'var(--nt-color-warning)',
  low: 'var(--nt-color-info)',
  info: 'var(--nt-color-text-subtle)',
  none: 'var(--nt-color-success)'
};

/** Variante de <Badge> (ui/Badge) para cada severidad / riesgo. */
export const SEVERITY_VARIANT = {
  critical: 'danger',
  high: 'danger',
  medium: 'warning',
  low: 'accent',
  info: 'neutral',
  none: 'success'
};

export const RISK_LABEL = {
  get critical() { return tt('forensics.risk.critical', 'Crítico'); },
  get high() { return tt('forensics.risk.high', 'Alto'); },
  get medium() { return tt('forensics.risk.medium', 'Medio'); },
  get low() { return tt('forensics.risk.low', 'Bajo'); },
  get none() { return tt('forensics.risk.none', 'Sin hallazgos'); }
};

export const CATEGORY_LABEL = {
  get meta() { return tt('forensics.cat.meta', 'Sistema'); },
  get processes() { return tt('forensics.cat.processes', 'Procesos'); },
  get network() { return tt('forensics.cat.network', 'Red'); },
  get users() { return tt('forensics.cat.users', 'Usuarios'); },
  get logins() { return tt('forensics.cat.logins', 'Accesos'); },
  get persistence() { return tt('forensics.cat.persistence', 'Persistencia'); },
  get kernel() { return tt('forensics.cat.kernel', 'Kernel'); },
  get files() { return tt('forensics.cat.files', 'Ficheros'); },
  get logs() { return tt('forensics.cat.logs', 'Logs'); },
  get packages() { return tt('forensics.cat.packages', 'Paquetes'); },
  get containers() { return tt('forensics.cat.containers', 'Contenedores'); },
  get security() { return tt('forensics.cat.security', 'Seguridad'); },
  get config() { return tt('forensics.cat.config', 'Configuración'); },
  get system() { return tt('forensics.cat.system', 'Sistema'); },
  get 'upload-tool'() { return tt('forensics.cat.uploadTool', 'Herramienta subida'); }
};

/** Agrupación de categorías de artefactos por pestaña de resultados. */
export const ARTIFACT_TABS = [
  { key: 'processes', get label() { return tt('forensics.tab.processes', 'Procesos'); }, icon: 'Cpu', categories: ['processes'] },
  { key: 'network', get label() { return tt('forensics.tab.network', 'Red'); }, icon: 'Network', categories: ['network'] },
  { key: 'users', get label() { return tt('forensics.tab.users', 'Usuarios'); }, icon: 'Users', categories: ['users', 'logins'] },
  { key: 'persistence', get label() { return tt('forensics.tab.persistence', 'Persistencia'); }, icon: 'Lock', categories: ['persistence', 'kernel'] },
  { key: 'logs', get label() { return tt('forensics.tab.logs', 'Logs'); }, icon: 'BookOpen', categories: ['logs'] },
  { key: 'files', get label() { return tt('forensics.tab.files', 'Ficheros y sistema'); }, icon: 'Folder', categories: ['files', 'packages', 'containers', 'security', 'config', 'system', 'meta', 'upload-tool'] }
];

export function ipc() {
  return window?.electron?.ipcRenderer || null;
}

export async function invoke(channel, payload) {
  const api = ipc();
  if (!api) throw new Error(tt('forensics.ipcMissing', 'IPC de Electron no disponible'));
  const res = await api.invoke(channel, payload || {});
  if (res && res.success === false) throw new Error(res.error || tt('forensics.unknownError', 'Error desconocido'));
  return res;
}

export function notify(severity, summary, detail) {
  if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
    window.showToast(severity, summary, detail);
  }
}

export function formatDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString();
}

export function formatBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
  return `${(v / 1024 / 1024).toFixed(1)} MB`;
}

export function platformLabel(p) {
  return {
    linux: 'Linux',
    windows: 'Windows',
    network: tt('forensics.platformName.network', 'Equipo de red'),
    auto: tt('forensics.platformName.auto', 'Detectar')
  }[p] || p || '-';
}

/** Intenta interpretar el texto como JSON tabular (salida de PowerShell). */
export function tryParseJsonRows(text) {
  const s = String(text || '').trim();
  if (!s || (s[0] !== '[' && s[0] !== '{')) return null;
  try {
    const parsed = JSON.parse(s);
    if (Array.isArray(parsed)) {
      return parsed.every((r) => r && typeof r === 'object' && !Array.isArray(r)) ? parsed : null;
    }
    return parsed && typeof parsed === 'object' ? [parsed] : null;
  } catch (_) {
    return null;
  }
}

export function cellText(value) {
  if (value == null) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
