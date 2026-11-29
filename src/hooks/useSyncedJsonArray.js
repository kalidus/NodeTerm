import { useEffect, useRef, useState } from 'react';
import localStorageSyncService from '../services/LocalStorageSyncService';

export function readJsonArray(key) {
  try {
    const saved = localStorage.getItem(key);
    const parsed = saved ? JSON.parse(saved) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Lista JSON en localStorage que se recarga al restaurar un backup o la sync.
 * El primer render no persiste: evita que un [] inicial borre datos que todavía
 * no se han hidratado desde app-data.json o Nextcloud.
 */
export function useSyncedJsonArray(key) {
  const [items, setItems] = useState(() => readJsonArray(key));
  const skipPersist = useRef(true);

  useEffect(() => {
    if (skipPersist.current) {
      skipPersist.current = false;
      return;
    }
    try {
      const serialized = JSON.stringify(items);
      localStorage.setItem(key, serialized);
      localStorageSyncService.debouncedSync({ [key]: serialized });
    } catch (error) {
      console.error(`Error saving ${key}:`, error);
    }
  }, [key, items]);

  useEffect(() => {
    const reload = () => {
      skipPersist.current = true;
      setItems(readJsonArray(key));
    };
    window.addEventListener('tools-storage-updated', reload);
    window.addEventListener('localstorage-sync-ready', reload);
    window.addEventListener('settings-updated', reload);
    return () => {
      window.removeEventListener('tools-storage-updated', reload);
      window.removeEventListener('localstorage-sync-ready', reload);
      window.removeEventListener('settings-updated', reload);
    };
  }, [key]);

  return [items, setItems];
}
