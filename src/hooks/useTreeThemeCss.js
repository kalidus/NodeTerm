import { useEffect, useState } from 'react';
import { canonicalTreeThemeCssId, loadTreeThemeCss } from '../utils/deferredAppStyles';

/** Espera a que el CSS del tema de árbol esté aplicado antes de pintarlo. */
export function useTreeThemeCss(themeId) {
  const id = canonicalTreeThemeCssId(themeId);
  const [readyId, setReadyId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    loadTreeThemeCss(id).then(() => {
      if (!cancelled) setReadyId(id);
    }).catch((err) => {
      console.warn('[TreeTheme] No se pudo cargar el CSS de', id, err);
      if (!cancelled) setReadyId(id);
    });
    return () => { cancelled = true; };
  }, [id]);

  return readyId === id;
}
