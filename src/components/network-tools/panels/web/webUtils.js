/**
 * Utilidades compartidas por los paneles web (SSL, cabeceras, redirecciones, auditoría).
 * Sin colores: todo se expresa como tonos semánticos success|warning|danger|info|accent|muted.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { translateOr } from '../../../../i18n/translate';

/** Añade https:// si falta el esquema. */
export const normalizeUrl = (value) => {
  const url = String(value || '').trim();
  if (!url) return '';
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
};

export const hostFromUrl = (url) => {
  try {
    return new URL(url).hostname || 'host';
  } catch {
    return String(url || 'host').replace(/[^a-z0-9.-]+/gi, '-');
  }
};

export const safeName = (value) => String(value || 'host').replace(/[^a-z0-9.-]+/gi, '-');

export const todayStamp = () => new Date().toISOString().slice(0, 10);

/** El componente Badge no define "info"/"muted": se mapean a variantes existentes. */
export const badgeVariant = (tone) => {
  if (tone === 'info') return 'accent';
  if (tone === 'muted' || !tone) return 'neutral';
  return tone;
};

/** Nota A–F → tono. A/B éxito, C aviso, D/E/F peligro. */
export const gradeTone = (grade) => {
  const letter = String(grade || '').trim().charAt(0).toUpperCase();
  if (letter === 'A' || letter === 'B') return 'success';
  if (letter === 'C') return 'warning';
  return 'danger';
};

/** Puntuación 0–100 → tono. */
export const scoreTone = (score) => {
  const n = Number(score) || 0;
  if (n >= 80) return 'success';
  if (n >= 60) return 'warning';
  return 'danger';
};

/** Ratio presentes/total → tono. */
export const ratioTone = (present, total) => {
  if (!total) return 'muted';
  const ratio = present / total;
  if (ratio >= 0.85) return 'success';
  if (ratio >= 0.6) return 'warning';
  return 'danger';
};

/** Código HTTP → tono. */
export const statusTone = (code) => {
  const n = Number(code);
  if (!n) return 'muted';
  if (n >= 500) return 'danger';
  if (n >= 400) return 'warning';
  if (n >= 300) return 'info';
  if (n >= 200) return 'success';
  return 'muted';
};

/** Aviso temporal (reemplaza al antiguo setTimeout + estado). */
export function useNotice(duration = 2400) {
  const [notice, setNotice] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const notify = useCallback((ok, okText, failText) => {
    if (timer.current) clearTimeout(timer.current);
    setNotice({
      tone: ok ? 'success' : 'danger',
      text: ok ? okText : (failText || translateOr('tools.kit.actionFailed', 'No se pudo completar la acción'))
    });
    timer.current = setTimeout(() => setNotice(null), duration);
  }, [duration]);
  const clear = useCallback(() => setNotice(null), []);
  return { notice, notify, clear };
}

const CANCELLED = /operaci[oó]n cancelada|operation cancell?ed/i;

/**
 * Exporta un informe HTML a PDF mediante el canal existente `network-tools:save-report-pdf`.
 * Devuelve { ok, cancelled, error }.
 */
export async function exportPdfReport({ html, suggestedName, title }) {
  const ipc = window?.electron?.ipcRenderer;
  if (!ipc) return { ok: false, error: translateOr('tools.kit.ipcShort', 'IPC no disponible') };
  try {
    const res = await ipc.invoke('network-tools:save-report-pdf', { html, suggestedName, title });
    if (res?.success) return { ok: true };
    if (res?.cancelled || (res?.error && CANCELLED.test(res.error))) return { ok: false, cancelled: true };
    return { ok: false, error: res?.error || translateOr('tools.kit.pdfFailed', 'No se pudo exportar PDF') };
  } catch (err) {
    return { ok: false, error: err?.message || translateOr('tools.kit.pdfFailed', 'No se pudo exportar PDF') };
  }
}
