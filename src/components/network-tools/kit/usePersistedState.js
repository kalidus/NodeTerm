import { useCallback, useEffect, useRef, useState } from 'react';

const PREFIX = 'nodeterm_tool_opts:';

const read = (key, fallback) => {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw == null) return fallback;
    const parsed = JSON.parse(raw);
    if (fallback && typeof fallback === 'object' && !Array.isArray(fallback)) {
      return { ...fallback, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
    }
    return parsed;
  } catch {
    return fallback;
  }
};

/**
 * Estado persistido en localStorage (por herramienta).
 * Si el valor por defecto es un objeto, se fusiona con lo guardado para tolerar
 * opciones nuevas en futuras versiones.
 */
export function usePersistedState(key, defaults) {
  const defaultsRef = useRef(defaults);
  const [value, setValue] = useState(() => read(key, defaults));

  useEffect(() => {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch { /* noop */ }
  }, [key, value]);

  const reset = useCallback(() => setValue(defaultsRef.current), []);
  return [value, setValue, reset];
}

/**
 * Opciones avanzadas de una herramienta: objeto persistido con helper `set(name, value)`.
 */
export function useToolOptions(toolId, defaults) {
  const [options, setOptions, reset] = usePersistedState(`${toolId}:advanced`, defaults);
  const set = useCallback((name, val) => setOptions((prev) => ({ ...prev, [name]: val })), [setOptions]);
  const changed = Object.keys(defaults).filter((k) => JSON.stringify(options[k]) !== JSON.stringify(defaults[k])).length;
  return { options, set, setOptions, reset, changed };
}

export default usePersistedState;
