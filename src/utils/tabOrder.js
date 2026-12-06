/**
 * Orden visual de pestañas (estilo navegador / mRemoteNG):
 * la pestaña nueva se inserta justo después de la activa.
 */

/**
 * Inserta `tabKey` inmediatamente después de la pestaña activa en `order`.
 * - Si la activa es home y no está en order (home bloqueada): al inicio de order
 *   (queda visualmente a la derecha de Inicio).
 * - Si no hay activa o su key no está en order: al final.
 */
export function insertKeyAfterActive(order, tabKey, activeTab) {
  const without = (Array.isArray(order) ? order : []).filter((k) => k !== tabKey);
  if (!activeTab || !activeTab.key || activeTab.key === tabKey) {
    return [...without, tabKey];
  }

  const activeKey = activeTab.key;
  const idx = without.indexOf(activeKey);

  if (idx === -1) {
    // Home bloqueada: Inicio no vive en openTabOrder → primera no-home
    if (activeTab.type === 'home') {
      return [tabKey, ...without];
    }
    return [...without, tabKey];
  }

  return [...without.slice(0, idx + 1), tabKey, ...without.slice(idx + 1)];
}

/**
 * Añade una pestaña al final del array de estado (el orden visual lo marca openTabOrder).
 */
export function appendTab(prevTabs, newTab) {
  const list = Array.isArray(prevTabs) ? prevTabs : [];
  if (!newTab?.key) return [...list, newTab];
  if (list.some((t) => t.key === newTab.key)) {
    return list.map((t) => (t.key === newTab.key ? { ...t, ...newTab } : t));
  }
  return [...list, newTab];
}

/**
 * Actualiza openTabOrder + flags de activación tras crear una pestaña.
 * No hardcodea activeTabIndex (App.js resuelve el índice con onCreateActivateTabKey).
 */
export function placeNewTabInOrder({
  tabId,
  activeTab,
  setOpenTabOrder,
  setLastOpenedTabKey,
  setOnCreateActivateTabKey
}) {
  if (!tabId) return;
  if (typeof setOpenTabOrder === 'function') {
    setOpenTabOrder((prev) => insertKeyAfterActive(prev, tabId, activeTab));
  }
  if (typeof setLastOpenedTabKey === 'function') {
    setLastOpenedTabKey(tabId);
  }
  if (typeof setOnCreateActivateTabKey === 'function') {
    setOnCreateActivateTabKey(tabId);
  }
}
