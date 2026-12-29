import { useCallback, useEffect, useRef, useState } from 'react';
import { translateOr } from '../../../i18n/translate';

const MAX_LOG_LINES = 600;

let opCounter = 0;
const newOpId = (tool) => `${tool}-${Date.now().toString(36)}-${(opCounter += 1)}`;

const defaultIsError = (response) => {
  if (!response || typeof response !== 'object') return true;
  return response.success === false;
};

const extractMessage = (data) => {
  if (data == null) return { text: '' };
  if (typeof data === 'string') return { text: data };
  if (typeof data === 'object') {
    return {
      text: data.message ?? data.output ?? '',
      percent: typeof data.percent === 'number' ? data.percent : undefined,
      stage: data.stage
    };
  }
  return { text: String(data) };
};

/**
 * Hook de ejecución común de herramientas de red.
 *
 *  const run = useToolRun({ tool: 'ping', channel: 'network-tools:ping', history });
 *  const response = await run.execute(payload, { target, summary, isError });
 *
 * Gestiona: opId, estado (idle/running/cancelling/success/error/cancelled), cronómetro,
 * progreso en vivo (log + porcentaje), cancelación real (network-tools:abort),
 * normalización de errores y registro en el historial.
 */
export function useToolRun({ tool, channel, history = null, maxLogLines = MAX_LOG_LINES }) {
  const [status, setStatus] = useState('idle');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [logs, setLogs] = useState([]);
  const [percent, setPercent] = useState(null);
  const [stage, setStage] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [lastDuration, setLastDuration] = useState(null);

  const opIdRef = useRef(null);
  const startRef = useRef(0);
  const mountedRef = useRef(true);
  const historyRef = useRef(history);
  historyRef.current = history;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const ipc = window?.electron?.ipcRenderer;
      // Si el panel se desmonta con una operación en curso, se aborta en segundo plano.
      if (opIdRef.current && ipc) {
        ipc.invoke('network-tools:abort', { opId: opIdRef.current }).catch(() => {});
      }
    };
  }, []);

  // Suscripción al progreso (un único listener por hook).
  useEffect(() => {
    const ipc = window?.electron?.ipcRenderer;
    if (!ipc?.on) return undefined;
    const handler = (payload) => {
      if (!payload || !opIdRef.current) return;
      if (payload.opId ? payload.opId !== opIdRef.current : payload.tool !== tool) return;
      const { text, percent: pct, stage: stg } = extractMessage(payload.data);
      if (pct != null) setPercent(Math.max(0, Math.min(100, pct)));
      if (stg) setStage(stg);
      if (text) {
        setLogs((prev) => {
          const next = prev.concat(String(text).replace(/\r/g, '').split('\n').filter((line) => line.length));
          return next.length > maxLogLines ? next.slice(next.length - maxLogLines) : next;
        });
      }
    };
    ipc.on('network-tools:progress', handler);
    return () => {
      if (ipc.off) ipc.off('network-tools:progress', handler);
    };
  }, [tool, maxLogLines]);

  // Cronómetro mientras se ejecuta.
  const running = status === 'running' || status === 'cancelling';
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => setElapsed(Date.now() - startRef.current), 200);
    return () => clearInterval(timer);
  }, [running]);

  const reset = useCallback(() => {
    setStatus('idle');
    setResult(null);
    setError(null);
    setLogs([]);
    setPercent(null);
    setStage('');
    setElapsed(0);
    setLastDuration(null);
  }, []);

  const cancel = useCallback(async () => {
    const ipc = window?.electron?.ipcRenderer;
    if (!opIdRef.current || !ipc) return;
    setStatus('cancelling');
    try {
      await ipc.invoke('network-tools:abort', { opId: opIdRef.current });
    } catch { /* la respuesta del invoke original cerrará el estado */ }
  }, []);

  /**
   * @param {object} payload  Parámetros que recibe el handler IPC.
   * @param {object} [opts]
   * @param {string} [opts.channel] Sobrescribe el canal (p. ej. suites con varios canales).
   * @param {string} [opts.target]  Texto para el historial.
   * @param {(r:any)=>string|string} [opts.summary] Resumen para el historial.
   * @param {(r:any)=>boolean} [opts.isError] Decide si la respuesta es un error.
   * @param {(r:any)=>string} [opts.errorMessage] Mensaje de error personalizado.
   * @param {boolean} [opts.keepResult] No limpia el resultado anterior al iniciar.
   * @param {boolean} [opts.skipHistory]
   * @param {object} [opts.historyParams] Parámetros guardados en el historial (por defecto, payload).
   * @returns {Promise<any|null>} Respuesta o null si falló/canceló.
   */
  const execute = useCallback(async (payload = {}, opts = {}) => {
    const ipc = window?.electron?.ipcRenderer;
    const opId = newOpId(tool);
    opIdRef.current = opId;
    startRef.current = Date.now();
    setStatus('running');
    setError(null);
    setLogs([]);
    setPercent(null);
    setStage('');
    setElapsed(0);
    setLastDuration(null);
    if (!opts.keepResult) setResult(null);

    const finish = (nextStatus) => {
      if (opIdRef.current === opId) opIdRef.current = null;
      if (!mountedRef.current) return;
      setLastDuration(Date.now() - startRef.current);
      setStatus(nextStatus);
    };

    try {
      if (!ipc) throw new Error(translateOr('tools.kit.ipcUnavailable', 'IPC de Electron no disponible'));
      const response = await ipc.invoke(opts.channel || channel, { ...payload, opId });

      if (response && response.cancelled) {
        finish('cancelled');
        return null;
      }
      const isError = opts.isError || defaultIsError;
      if (isError(response)) {
        const message = opts.errorMessage
          ? opts.errorMessage(response)
          : (response?.error || translateOr('tools.kit.noResults', 'La herramienta no devolvió resultados.'));
        if (mountedRef.current) setError(message);
        finish('error');
        return null;
      }
      if (mountedRef.current) {
        setResult(response);
        if (!opts.skipHistory && historyRef.current?.record && opts.target) {
          const summary = typeof opts.summary === 'function' ? opts.summary(response) : opts.summary;
          historyRef.current.record({
            target: opts.target,
            params: opts.historyParams || payload,
            result: response,
            summary
          });
        }
      }
      setPercent(100);
      finish('success');
      return response;
    } catch (err) {
      if (mountedRef.current) setError(err?.message || translateOr('tools.kit.execError', 'Error al ejecutar la herramienta'));
      finish('error');
      return null;
    }
  }, [tool, channel]);

  return {
    status,
    running,
    result,
    setResult,
    error,
    setError,
    logs,
    percent,
    stage,
    elapsed,
    duration: lastDuration,
    execute,
    cancel,
    reset
  };
}

export default useToolRun;
