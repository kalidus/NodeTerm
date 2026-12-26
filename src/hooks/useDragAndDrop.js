import { useState } from 'react';
import { requestTabDetach } from '../utils/tabDragDetach';
import {
  pointerLeftOrReachedEdge,
  pointerInsideViewport,
  lastPointerNearEdge,
  resolveTabDragExit,
  shouldDetachTab,
  shouldForceOutside
} from '../utils/tabDragExit';

function isLinuxDragHost() {
  return typeof window !== 'undefined' && window.electron?.platform === 'linux';
}

function currentViewport() {
  return {
    width: window.innerWidth,
    height: window.innerHeight
  };
}

let tabDragWatch = null;

function clearTabDragWatch() {
  if (typeof document !== 'undefined' && tabDragWatch) {
    document.removeEventListener('drop', tabDragWatch.onDrop, true);
    document.removeEventListener('dragover', tabDragWatch.onDragOver, true);
    document.removeEventListener('dragleave', tabDragWatch.onDragLeave, true);
  }
  tabDragWatch = null;
}

function rememberInsidePoint(event) {
  const viewport = currentViewport();
  const clientX = Number(event && event.clientX);
  const clientY = Number(event && event.clientY);
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
  if (clientX === 0 && clientY === 0) return;
  if (clientX < 0 || clientY < 0 || clientX > viewport.width || clientY > viewport.height) return;
  window._nodetermTabLastInside = { clientX, clientY };
}

function markPointerInside(event) {
  rememberInsidePoint(event);
  if (!pointerInsideViewport(event, currentViewport())) return false;
  window._nodetermTabSawInside = true;
  // En Linux el drag muere al salir: un dragover interior posterior suele ser
  // residual y no debe borrar una salida ya marcada.
  if (!isLinuxDragHost()) window._nodetermTabExit = null;
  return true;
}

function watchTabDrag() {
  clearTabDragWatch();
  if (typeof document === 'undefined') return;

  let ignoreInitialLeave = true;

  const onDrop = (event) => {
    if (!window._nodetermDraggedTabKey) return;
    rememberInsidePoint(event);
    // Solo un drop claramente interior deja la pestaña. Un drop en el borde
    // o sin coordenadas, al morir el drag fuera, no cancela el detach.
    if (!pointerInsideViewport(event, currentViewport())) return;
    window._nodetermTabDropHandled = true;
    window._nodetermTabExit = null;
  };

  const onDragOver = (event) => {
    markPointerInside(event);
  };

  const onDragLeave = (event) => {
    const viewport = currentViewport();
    let exit = pointerLeftOrReachedEdge(event, viewport);
    // Leave sin coordenadas útiles: solo cuenta si el último punto ya iba al borde.
    if (!exit && event && event.relatedTarget == null
      && lastPointerNearEdge(window._nodetermTabLastInside, viewport)) {
      exit = resolveTabDragExit({
        lastInside: window._nodetermTabLastInside,
        viewport,
        linux: true
      });
    }
    // El leave del origen al empezar, con el puntero aún dentro, no es una salida.
    if (ignoreInitialLeave) {
      ignoreInitialLeave = false;
      if (!exit) return;
    }
    if (!window._nodetermTabSawInside) return;
    if (!exit) return;
    window._nodetermTabExit = exit;
  };

  tabDragWatch = { onDrop, onDragOver, onDragLeave };
  document.addEventListener('drop', onDrop, true);
  document.addEventListener('dragover', onDragOver, true);
  document.addEventListener('dragleave', onDragLeave, true);
}

// Almacenamiento global para el nodo SSH que se está arrastrando desde la sidebar
// Esto es necesario porque PrimeReact Tree no expone correctamente el dataTransfer
const draggedSSHNodeRef = { current: null };

export const useDragAndDrop = (tabManagementProps = {}) => {
  const {
    getFilteredTabs,
    openTabOrder,
    setOpenTabOrder,
    setActiveTabIndex,
    openInSplit // Función para abrir conexión SSH en split
  } = tabManagementProps;

  // Estados para drag & drop de pestañas
  const [draggedTabIndex, setDraggedTabIndex] = useState(null);
  const [dragOverTabIndex, setDragOverTabIndex] = useState(null);
  const [dragStartTimer, setDragStartTimer] = useState(null);

  // Funciones para drag & drop de pestañas
  const handleTabDragStart = (e, tabIndex) => {
    clearTabDragWatch();
    window._nodetermTabExit = null;
    window._nodetermTabSawInside = false;
    window._nodetermTabLastInside = null;
    if (!getFilteredTabs) return;

    const filtered = getFilteredTabs();
    const tab = filtered[tabIndex];
    window._nodetermDraggedTabKey = null;
    if (!tab) return;

    // Verificar si el botón de inicio está bloqueado
    const isHomeButtonLocked = localStorage.getItem('lock_home_button') === 'true';

    // Solo bloquear el arrastre de la pestaña de Inicio si está configurada para bloquear
    if ((tab.type === 'home' || tab.label === 'Inicio') && isHomeButtonLocked) return;

    // Pequeño delay para distinguir entre click y drag
    const timer = setTimeout(() => {
      setDraggedTabIndex(tabIndex);
    }, 50);
    setDragStartTimer(timer);

    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', tabIndex.toString());
    if (tab.key) {
      e.dataTransfer.setData('application/x-nodeterm-tab-key', tab.key);
      window._nodetermDraggedTabKey = tab.key;
      window._nodetermTabDropHandled = false;
      window._nodetermTabExit = null;
      window._nodetermTabSawInside = false;
      window._nodetermTabLastInside = null;
      markPointerInside(e);
      // Escudo fullscreen en Windows/macOS: cursor "move" fuera de NodeTerm.
      // En Linux el drag muere al cruzar el borde; la salida se anota en dragleave.
      try { window.electron?.tabViews?.beginExternalDrag?.(); } catch (_) { /* noop */ }
      watchTabDrag();
    }
  };

  const handleTabDragOver = (e, tabIndex) => {
    e.preventDefault();

    if (!getFilteredTabs) {
      setDragOverTabIndex(null);
      return;
    }

    // Verificar si se está arrastrando un nodo SSH desde la sidebar
    // Primero verificar el ref global (más confiable)
    const hasSSHNode = draggedSSHNodeRef.current !== null ||
      (window.draggedConnectionNodeRef && window.draggedConnectionNodeRef.current !== null) ||
      (window.draggedSSHNodeRef && window.draggedSSHNodeRef.current !== null);

    // También verificar dataTransfer como fallback
    const hasSSHNodeType = !hasSSHNode && e.dataTransfer.types &&
      (e.dataTransfer.types.includes('application/nodeterm-ssh-node') ||
        e.dataTransfer.types.includes('application/nodeterm-connection'));

    // Si no hay draggedTabIndex y hay un nodo SSH, es un nodo SSH desde la sidebar
    // (las pestañas siempre tienen draggedTabIndex cuando se arrastran)
    const mightBeSSHNode = !draggedTabIndex && (hasSSHNode || hasSSHNodeType);

    if (mightBeSSHNode) {
      // Verificar que la pestaña de destino sea válida (terminal o split)
      const filtered = getFilteredTabs();
      const dropTab = filtered[tabIndex];

      if (dropTab && (dropTab.type === 'terminal' || dropTab.type === 'split')) {
        // Si es un nodo SSH y la pestaña es válida, permitir drop y cambiar el efecto visual
        e.dataTransfer.dropEffect = 'copy';
        setDragOverTabIndex(tabIndex);
        return;
      }
    }

    // Comportamiento normal para reordenar pestañas
    e.dataTransfer.dropEffect = 'move';
    setDragOverTabIndex(tabIndex);
  };

  const handleTabDragLeave = (e) => {
    // Solo limpiar si realmente salimos del área de pestañas
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDragOverTabIndex(null);
    }
  };

  const handleTabDrop = (e, dropIndex) => {
    e.preventDefault();

    if (!getFilteredTabs) return;

    // Verificar si el drop ocurrió sobre una pestaña válida y no en otro componente
    // Esto es crucial para evitar que drops en la sidebar (carpetas) sean procesados aquí
    const isTabElement = e.target.closest('.p-tabview-nav-link')
      || e.target.closest('[role="tab"]')
      || e.target.closest('li[role="presentation"]');
    if (!isTabElement) {
      return;
    }
    // Drop sobre la barra: no intentar detach en dragEnd.
    window._nodetermTabDropHandled = true;

    // Verificar si se está arrastrando un nodo SSH desde la sidebar
    let sshNodeData = draggedSSHNodeRef.current ||
      (window.draggedConnectionNodeRef && window.draggedConnectionNodeRef.current) ||
      (window.draggedSSHNodeRef && window.draggedSSHNodeRef.current);

    // Si no está en el ref, intentar desde dataTransfer (fallback)
    if (!sshNodeData) {
      try {
        if (e.dataTransfer.types && e.dataTransfer.types.includes('application/nodeterm-connection')) {
          sshNodeData = JSON.parse(e.dataTransfer.getData('application/nodeterm-connection'));
        } else if (e.dataTransfer.types && e.dataTransfer.types.includes('application/nodeterm-ssh-node')) {
          sshNodeData = JSON.parse(e.dataTransfer.getData('application/nodeterm-ssh-node'));
        } else if (e.dataTransfer.types && e.dataTransfer.types.includes('text/plain')) {
          const textData = e.dataTransfer.getData('text/plain');
          if (textData && textData.startsWith('ssh:')) {
            // Formato alternativo: ssh:key - no tenemos el nodo completo, necesitamos el ref
            // Si llegamos aquí, el ref debería tener el dato
            sshNodeData = draggedSSHNodeRef.current;
          }
        }
      } catch (err) {
        console.warn('Error parsing SSH node data:', err);
      }
    }

    // NO limpiar el ref aquí - se limpiará después de procesar el drop

    // Si es un nodo SSH (o conexión genérica SSH), intentar abrir en split
    if (sshNodeData && (sshNodeData.type === 'ssh-node' || (sshNodeData.type === 'connection-node' && sshNodeData.connectionType === 'ssh'))) {

      if (!openInSplit) {
        console.error('🟢 openInSplit is not available!');
        setDraggedTabIndex(null);
        setDragOverTabIndex(null);
        // Limpiar el ref después de procesar
        draggedSSHNodeRef.current = null;
        if (window.draggedConnectionNodeRef) window.draggedConnectionNodeRef.current = null;
        return;
      }

      const filtered = getFilteredTabs();
      const dropTab = filtered[dropIndex];

      if (!dropTab) {
        console.log('🟢 No drop tab found');
        setDraggedTabIndex(null);
        setDragOverTabIndex(null);
        // Limpiar el ref después de procesar
        draggedSSHNodeRef.current = null;
        if (window.draggedConnectionNodeRef) window.draggedConnectionNodeRef.current = null;
        return;
      }

      // Solo permitir drop sobre pestañas de terminal o split
      if (dropTab.type === 'terminal' || dropTab.type === 'split') {
        // Crear un objeto nodo compatible con openInSplit
        const sshNode = {
          key: sshNodeData.key,
          label: sshNodeData.label,
          data: sshNodeData.data
        };

        // Determinar orientación (vertical por defecto, pero podría detectarse según la posición del mouse)
        const orientation = 'vertical'; // Por defecto vertical, podría mejorarse detectando la posición

        // Llamar a openInSplit
        try {
          openInSplit(sshNode, dropTab, orientation);
        } catch (err) {
          console.error('🟢 Error calling openInSplit:', err);
        }

        setDraggedTabIndex(null);
        setDragOverTabIndex(null);
        // Limpiar el ref después de procesar exitosamente
        draggedSSHNodeRef.current = null;
        if (window.draggedConnectionNodeRef) window.draggedConnectionNodeRef.current = null;
        return;
      } else {
        console.log('🟢 Drop tab is not terminal or split:', dropTab.type);
        // Limpiar el ref si no es una pestaña válida
        draggedSSHNodeRef.current = null;
        if (window.draggedConnectionNodeRef) window.draggedConnectionNodeRef.current = null;
      }
    } else {
      // console.log('🟢 No SSH node data:', { sshNodeData, hasOpenInSplit: !!openInSplit });
    }

    // Comportamiento normal: reordenar pestañas
    if (!setOpenTabOrder || !setActiveTabIndex) return;

    const dragIndex = draggedTabIndex;
    if (dragIndex === null || dragIndex === dropIndex) {
      setDraggedTabIndex(null);
      setDragOverTabIndex(null);
      return;
    }

    const filtered = getFilteredTabs();
    const draggedTab = filtered[dragIndex];
    const dropTab = filtered[dropIndex];

    if (!draggedTab || !dropTab) {
      setDraggedTabIndex(null);
      setDragOverTabIndex(null);
      return;
    }

    const isHome = (t) => t && (t.type === 'home' || t.label === 'Inicio');

    // Verificar si el botón de inicio está bloqueado
    const isHomeButtonLocked = localStorage.getItem('lock_home_button') === 'true';

    // Si está bloqueado, no permitir mover la pestaña de inicio
    if (isHomeButtonLocked && isHome(draggedTab)) {
      setDraggedTabIndex(null);
      setDragOverTabIndex(null);
      return;
    }

    // Si está bloqueado, no permitir soltar sobre la pestaña de inicio
    if (isHomeButtonLocked && isHome(dropTab)) {
      setDraggedTabIndex(null);
      setDragOverTabIndex(null);
      return;
    }


    // Obtener todas las claves de pestañas en el orden actual
    const allTabKeys = filtered.map(t => t.key);

    // Encontrar los índices de origen y destino
    const fromIndex = allTabKeys.indexOf(draggedTab.key);
    const toIndex = dropIndex;

    if (fromIndex === -1 || fromIndex === toIndex) {
      setDraggedTabIndex(null);
      setDragOverTabIndex(null);
      return;
    }

    // Crear el nuevo orden de pestañas
    const newOrder = [...allTabKeys];
    const [movedKey] = newOrder.splice(fromIndex, 1);
    newOrder.splice(toIndex, 0, movedKey);

    // Actualizar el orden de pestañas
    setOpenTabOrder(newOrder);
    setActiveTabIndex(toIndex);

    setDraggedTabIndex(null);
    setDragOverTabIndex(null);
  };

  const handleTabDragEnd = (event) => {
    const tabKey = window._nodetermDraggedTabKey;
    const dropHandled = !!window._nodetermTabDropHandled;
    const lastInside = window._nodetermTabLastInside;
    const sawInside = !!window._nodetermTabSawInside;
    const viewport = typeof window !== 'undefined' ? currentViewport() : null;
    const linux = isLinuxDragHost();
    const exit = resolveTabDragExit({
      exit: window._nodetermTabExit,
      lastInside,
      dragEndEvent: event,
      viewport,
      linux
    });
    window._nodetermTabDropHandled = false;
    window._nodetermTabExit = null;
    window._nodetermTabSawInside = false;
    window._nodetermTabLastInside = null;
    clearTabDragWatch();
    if (dragStartTimer) {
      clearTimeout(dragStartTimer);
      setDragStartTimer(null);
    }
    setDraggedTabIndex(null);
    setDragOverTabIndex(null);
    draggedSSHNodeRef.current = null;
    window._nodetermDraggedTabKey = null;
    try { window.electron?.tabViews?.endExternalDrag?.(); } catch (_) { /* noop */ }
    if (tabKey && shouldDetachTab(dropHandled, exit, sawInside)) {
      const forceOutside = linux || shouldForceOutside(exit, event, viewport, false);
      requestTabDetach(tabKey, forceOutside ? {
        forceOutside: true,
        edge: exit.edge,
        clientX: exit.clientX,
        clientY: exit.clientY
      } : undefined);
    }
  };

  return {
    // Estados
    draggedTabIndex,
    dragOverTabIndex,
    dragStartTimer,

    // Funciones
    handleTabDragStart,
    handleTabDragOver,
    handleTabDragLeave,
    handleTabDrop,
    handleTabDragEnd,

    // Exportar el ref para que Sidebar pueda usarlo
    draggedSSHNodeRef
  };
};
