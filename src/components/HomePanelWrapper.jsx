import React, { useRef, useCallback, useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { Rnd } from 'react-rnd';
import { useTranslation } from '../i18n/hooks/useTranslation';
import {
  allocHomePanelZ,
  beginHomePanelGesture,
  endHomePanelGesture,
  isHomePanelGesturing,
  noteHomePanelZ
} from '../utils/homePanelStack';

function stackZ(value, fallback = 10) {
  const n = Number(value);
  if (!Number.isFinite(n) || n >= 900000) return fallback;
  return n;
}

function panelStateEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x
    && a.y === b.y
    && a.width === b.width
    && a.height === b.height
    && a.zIndex === b.zIndex
    && a.isMaximized === b.isMaximized
    && a.isMinimized === b.isMinimized
    && a.visible === b.visible;
}

function rndElement(rnd) {
  return rnd?.current?.resizableElement?.current || rnd?.current?.getSelfElement?.() || null;
}

function setDraggingClasses(el, active) {
  if (!el) return;
  el.classList.toggle('is-panel-dragging', active);
  const canvas = el.closest?.('.home-panels-canvas');
  if (canvas) canvas.classList.toggle('is-panel-dragging', active);
}

function areWrapperPropsEqual(prev, next) {
  // Mientras hay gesto, no re-renderizar por props del padre (callbacks/children nuevas).
  // Eso evita que react-draggable resetee el transform controlado a mitad del arrastre.
  if (isHomePanelGesturing()) return true;
  return prev.id === next.id
    && prev.title === next.title
    && prev.path === next.path
    && prev.titleIcon === next.titleIcon
    && prev.closable === next.closable
    && prev.terminalFrameStyle === next.terminalFrameStyle
    && prev.snapToGrid === next.snapToGrid
    && prev.smartSnap === next.smartSnap
    && prev.minWidth === next.minWidth
    && prev.minHeight === next.minHeight
    && prev.disableDragging === next.disableDragging
    && prev.disableResizing === next.disableResizing
    && prev.hideHeader === next.hideHeader
    && prev.frameBackground === next.frameBackground
    && prev.className === next.className
    && prev.children === next.children
    && prev.headerRight === next.headerRight
    && prev.headerLeft === next.headerLeft
    && prev.onLayoutChange === next.onLayoutChange
    && prev.onBringToFront === next.onBringToFront
    && prev.onClose === next.onClose
    && prev.onToggleMaximize === next.onToggleMaximize
    && prev.onToggleMinimize === next.onToggleMinimize
    && prev.onMinimize === next.onMinimize
    && prev.onDragging === next.onDragging
    && prev.onDragEnd === next.onDragEnd
    && prev.onResizing === next.onResizing
    && prev.onResizeEnd === next.onResizeEnd
    && panelStateEqual(prev.panelState, next.panelState);
}

/**
 * Componente envoltorio para paneles móviles y redimensionables del Dashboard de Home.
 * Integra react-rnd, gestión de zIndex, estilos de marco (macOS, Gnome, Windows, etc.)
 * y soporte para maximizar/restaurar y minimizar/colapsar.
 */
const HomePanelWrapper = ({
  id,
  title = '',
  titleIcon = null,
  path = '',
  panelState = {},
  onLayoutChange,
  onBringToFront,
  onClose,
  onToggleMaximize,
  onToggleMinimize,
  onMinimize,
  closable = true,
  terminalFrameStyle = 'default',
  snapToGrid = true,
  smartSnap = true,
  onDragging = null,
  onDragEnd = null,
  onResizing = null,
  onResizeEnd = null,
  minWidth = 260,
  minHeight = 90,
  bounds = 'parent',
  headerRight = null,
  headerLeft = null,
  frameBackground = null,
  className = '',
  style = {},
  bodyStyle = {},
  disableDragging = false,
  disableResizing = false,
  hideHeader = false,
  children
}) => {
  const { t } = useTranslation('home');
  const rndRef = useRef(null);
  const interactingRef = useRef(false);
  const lastGestureEndAtRef = useRef(0);
  const liveBoxRef = useRef({ x: 0, y: 0, width: 400, height: 300 });
  const [internalMinimized, setInternalMinimized] = useState(false);
  // Cuando es true, no pasamos position/size a Rnd: el gesto lo lleva la librería sin pelear con React.
  const [gesturing, setGesturing] = useState(false);
  // Clase visual del gesto; independiente de `gesturing` para poder redimensionar con size controlado.
  const [gestureChrome, setGestureChrome] = useState(false);

  const {
    x = 0,
    y = 0,
    width = 400,
    height = 300,
    zIndex = 10,
    isMaximized = false,
    isMinimized: stateMinimized
  } = panelState;

  const isMinimized = typeof stateMinimized === 'boolean' ? stateMinimized : internalMinimized;
  const fillParent = isMaximized;
  const minimizedHeight = 30;
  const maximizeTitle = isMaximized ? t('titleBar.restore') : t('titleBar.maximize');
  const isFilterPanel = id === 'filters';
  const persistedZ = stackZ(zIndex, 10);
  noteHomePanelZ(persistedZ);
  const displayZ = persistedZ;
  const activeShadow = isMaximized
    ? 'none'
    : (isFilterPanel
      ? '0 16px 48px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.08)'
      : `0 10px 28px rgba(0, 0, 0, ${Math.min(0.48, 0.18 + Math.max(0, displayZ - 10) * 0.012)})`);

  const rememberBox = useCallback((next) => {
    liveBoxRef.current = {
      x: Number.isFinite(next.x) ? next.x : 0,
      y: Number.isFinite(next.y) ? next.y : 0,
      width: Number.isFinite(next.width) ? next.width : width,
      height: Number.isFinite(next.height) ? next.height : (isMinimized ? minimizedHeight : height)
    };
    return liveBoxRef.current;
  }, [width, height, isMinimized]);

  const beginInteract = useCallback((uncontrolled = true) => {
    if (interactingRef.current) return;
    interactingRef.current = true;
    beginHomePanelGesture();
    rememberBox({
      x,
      y,
      width,
      height: isMinimized ? minimizedHeight : height
    });
    setDraggingClasses(rndElement(rndRef), true);
    setGestureChrome(true);
    // El arrastre necesita Rnd no controlado para que React no pise el transform.
    // En resize mantenemos size/position: pasarlos a undefined hace parpadear el panel.
    if (uncontrolled) setGesturing(true);
  }, [rememberBox, x, y, width, height, isMinimized]);

  const endInteract = useCallback(() => {
    const fromUser = interactingRef.current;
    if (!fromUser) return false;
    interactingRef.current = false;
    lastGestureEndAtRef.current = Date.now();
    // Liberar el memo antes del commit: si no, el wrapper no acepta el size nuevo.
    endHomePanelGesture();
    setDraggingClasses(rndElement(rndRef), false);
    return true;
  }, []);

  const persistZIndex = useCallback(() => {
    onBringToFront?.(id);
  }, [id, onBringToFront]);

  const raiseLocal = useCallback((event) => {
    const el = event?.currentTarget;
    if (!el?.style) return;
    el.style.zIndex = String(allocHomePanelZ());
  }, []);

  useEffect(() => () => {
    if (!interactingRef.current) return;
    interactingRef.current = false;
    endHomePanelGesture();
    setDraggingClasses(rndElement(rndRef), false);
  }, []);

  const handlePointerUp = useCallback(() => {
    if (interactingRef.current) return;
    // drag/resize stop ya persistio el z-index; un segundo bring-to-front recoloca el panel.
    if (Date.now() - lastGestureEndAtRef.current < 80) return;
    persistZIndex();
  }, [persistZIndex]);

  const handleDragStart = useCallback(() => {
    beginInteract(true);
  }, [beginInteract]);

  const handleDrag = useCallback((_e, d) => {
    if (isMaximized) return;
    rememberBox({
      x: d.x,
      y: d.y,
      width: liveBoxRef.current.width,
      height: liveBoxRef.current.height
    });
  }, [isMaximized, rememberBox]);

  const handleDragStop = useCallback((e, d) => {
    if (isMaximized) {
      endInteract();
      setGesturing(false);
      setGestureChrome(false);
      return;
    }
    const fromUser = endInteract();
    if (!fromUser) {
      setGesturing(false);
      setGestureChrome(false);
      return;
    }
    const next = rememberBox({
      x: d.x,
      y: d.y,
      width: liveBoxRef.current.width || width,
      height: liveBoxRef.current.height || (isMinimized ? minimizedHeight : height)
    });
    flushSync(() => {
      persistZIndex();
      if (onDragEnd) {
        onDragEnd(id, next);
      } else if (onLayoutChange) {
        onLayoutChange(id, {
          ...panelState,
          x: next.x,
          y: next.y
        });
      }
      setGesturing(false);
      setGestureChrome(false);
    });
  }, [id, isMaximized, isMinimized, onDragEnd, onLayoutChange, panelState, persistZIndex, rememberBox, endInteract, width, height]);

  const handleResizeStart = useCallback(() => {
    beginInteract(false);
  }, [beginInteract]);

  const handleResize = useCallback((_e, _direction, ref, _delta, position) => {
    if (isMaximized || isMinimized) return;
    rememberBox({
      x: position.x,
      y: position.y,
      width: ref.offsetWidth,
      height: ref.offsetHeight
    });
  }, [isMaximized, isMinimized, rememberBox]);

  const handleResizeStop = useCallback((e, direction, ref, delta, position) => {
    const fromUser = endInteract();
    if (isMaximized || isMinimized || !fromUser) {
      setGesturing(false);
      setGestureChrome(false);
      return;
    }
    const next = rememberBox({
      x: position.x,
      y: position.y,
      width: ref.offsetWidth,
      height: ref.offsetHeight
    });
    flushSync(() => {
      persistZIndex();
      if (onResizeEnd) {
        onResizeEnd(id, next, direction);
      } else if (onLayoutChange) {
        onLayoutChange(id, {
          ...panelState,
          ...next
        });
      }
      setGesturing(false);
      setGestureChrome(false);
    });
  }, [id, isMaximized, isMinimized, onResizeEnd, onLayoutChange, panelState, persistZIndex, rememberBox, endInteract]);

  const handleMin = useCallback((e) => {
    e?.stopPropagation();
    if (onToggleMinimize) {
      onToggleMinimize(id);
    } else if (onMinimize) {
      onMinimize(id);
    } else {
      setInternalMinimized(prev => !prev);
    }
  }, [id, onToggleMinimize, onMinimize]);

  const handleClose = useCallback((e) => {
    e?.stopPropagation();
    if (!closable) {
      handleMin(e);
      return;
    }
    onClose?.(id);
  }, [id, onClose, closable, handleMin]);

  const handleMax = useCallback((e) => {
    e?.stopPropagation();
    if (isMinimized) {
      handleMin(e);
    }
    onToggleMaximize?.(id);
  }, [id, isMinimized, handleMin, onToggleMaximize]);

  const handleHeaderDoubleClick = useCallback((e) => {
    // Si se hace doble clic sobre un elemento con .no-drag, no maximizar ni minimizar
    if (e.target.closest('.no-drag')) return;
    if (isMinimized) {
      handleMin(e);
      return;
    }
    if (onToggleMaximize) {
      onToggleMaximize(id);
    }
  }, [id, isMinimized, handleMin, onToggleMaximize]);

  // Si smartSnap está activo, el grid fino 1x1 permite que la imantación magnética sea fluida y exacta
  const gridStep = smartSnap ? [1, 1] : (snapToGrid ? [10, 10] : [1, 1]);

  const renderFrameControls = () => {
    if (hideHeader) return null;

    switch (terminalFrameStyle) {
      case 'default':
        return (
          <div className="terminal-frame-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
            <div
              className="terminal-frame-window-btn minimize"
              title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')}
              onClick={handleMin}
            >
              <span className="window-icon window-icon-min" />
            </div>
            <div
              className="terminal-frame-window-btn maximize"
              title={maximizeTitle}
              onClick={handleMax}
            >
              <span className={`window-icon ${isMaximized ? 'window-icon-restore' : 'window-icon-max'}`} />
            </div>
            {closable && (
              <div
                className="terminal-frame-window-btn close"
                title={t('titleBar.close')}
                onClick={handleClose}
              >
                <span className="window-icon window-icon-close" />
              </div>
            )}
          </div>
        );

      case 'macos':
        return (
          <div className="traffic-lights no-drag" onMouseDown={(e) => e.stopPropagation()}>
            {closable && (
              <div
                className="traffic-dot red"
                onClick={handleClose}
                title={t('panel.closeHide')}
              />
            )}
            <div
              className="traffic-dot yellow"
              onClick={handleMin}
              title={isMinimized ? t('panel.restoreSize') : t('panel.minimizePanel')}
            />
            <div
              className="traffic-dot green"
              onClick={handleMax}
              title={maximizeTitle}
            />
          </div>
        );

      case 'gnome':
        return (
          <div className="gnome-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
            <div
              className="gnome-dot minimize"
              title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')}
              onClick={handleMin}
            >
              <i className="pi pi-minus" style={{ fontSize: '8px' }} />
            </div>
            <div
              className="gnome-dot maximize"
              title={maximizeTitle}
              onClick={handleMax}
            >
              <i className={isMaximized ? "pi pi-window-minimize" : "pi pi-stop"} style={{ fontSize: '8px' }} />
            </div>
            {closable && (
              <div
                className="gnome-dot close"
                title={t('titleBar.close')}
                onClick={handleClose}
              >
                <i className="pi pi-times" style={{ fontSize: '9px' }} />
              </div>
            )}
          </div>
        );

      case 'kde':
        return (
          <div className="kde-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '3px', alignItems: 'center' }}>
            <div
              className="kde-dot minimize"
              title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')}
              onClick={handleMin}
            >
              <div className="custom-icon icon-min" />
            </div>
            <div
              className="kde-dot maximize"
              title={maximizeTitle}
              onClick={handleMax}
            >
              <div className={`custom-icon ${isMaximized ? 'icon-restore' : 'icon-max'}`} />
            </div>
            {closable && (
              <div
                className="kde-dot close"
                title={t('titleBar.close')}
                onClick={handleClose}
              >
                <div className="custom-icon icon-close" />
              </div>
            )}
          </div>
        );

      case 'windows':
        return (
          <div className="windows-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center' }}>
            <div
              className="win-dot minimize"
              title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')}
              onClick={handleMin}
            >
              <div className="custom-icon icon-min" />
            </div>
            <div
              className="win-dot maximize"
              title={maximizeTitle}
              onClick={handleMax}
            >
              <div className={`custom-icon ${isMaximized ? 'icon-restore' : 'icon-max'}`} />
            </div>
            {closable && (
              <div
                className="win-dot close"
                title={t('titleBar.close')}
                onClick={handleClose}
              >
                <div className="custom-icon icon-close" />
              </div>
            )}
          </div>
        );

      case 'matcha':
        return (
          <div className="matcha-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
            <div
              className="matcha-dot minimize"
              title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')}
              onClick={handleMin}
            >
              <i className="pi pi-minus" style={{ fontSize: '9px' }} />
            </div>
            <div
              className="matcha-dot maximize"
              title={maximizeTitle}
              onClick={handleMax}
            >
              <i className={isMaximized ? "pi pi-window-minimize" : "pi pi-stop"} style={{ fontSize: '9px' }} />
            </div>
            {closable && (
              <div className="matcha-dot close" onClick={handleClose} title={t('titleBar.close')}>
                <i className="pi pi-times" style={{ fontSize: '9px' }} />
              </div>
            )}
          </div>
        );

      case 'futuristic':
        return (
          <div className="futuristic-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <div
              className="cyber-dot minimize"
              title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')}
              onClick={handleMin}
            >
              MIN
            </div>
            <div
              className="cyber-dot maximize"
              title={maximizeTitle}
              onClick={handleMax}
            >
              {isMaximized ? "RST" : "MAX"}
            </div>
            {closable && (
              <div className="cyber-dot close" title={t('titleBar.close')} onClick={handleClose}>
                EXE
              </div>
            )}
          </div>
        );

      case 'modern':
        return (
          <div className="modern-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
            <div
              className="glass-dot minimize"
              title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')}
              onClick={handleMin}
            >
              <i className="pi pi-minus" style={{ fontSize: '9px' }} />
            </div>
            <div
              className="glass-dot maximize"
              title={maximizeTitle}
              onClick={handleMax}
            >
              <i className={isMaximized ? "pi pi-window-minimize" : "pi pi-stop"} style={{ fontSize: '9px' }} />
            </div>
            {closable && (
              <div className="glass-dot close" title={t('titleBar.close')} onClick={handleClose}>
                <i className="pi pi-times" style={{ fontSize: '9px' }} />
              </div>
            )}
          </div>
        );

      case 'minimal':
        return null;

      case 'retro':
        return (
          <div className="retro-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <div
              className="retro-switch minimize"
              title={isMinimized ? "REST" : "MIN"}
              onClick={handleMin}
              style={{ border: '2px solid #0f0' }}
            />
            <div
              className={`retro-switch ${isMaximized ? 'on' : ''}`}
              title={maximizeTitle}
              onClick={handleMax}
              style={{ border: '2px solid #0f0' }}
            />
            <span style={{ fontSize: '9px', color: '#0f0', fontFamily: 'monospace' }}>
              {isMinimized ? "MIN" : (isMaximized ? "MAX" : "NORM")}
            </span>
            {closable && (
              <div
                className="retro-switch on"
                title={t('panel.offClose')}
                onClick={handleClose}
              />
            )}
          </div>
        );

      case 'cyberpunk-pro':
        return (
          <div className="cyberpunk-pro-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span className="cyber-pro-tag">SYS</span>
            <div
              className="cyber-pro-btn minimize"
              title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')}
              onClick={handleMin}
            >
              _
            </div>
            <div
              className="cyber-pro-btn maximize"
              title={maximizeTitle}
              onClick={handleMax}
            >
              {isMaximized ? "⬡" : "◈"}
            </div>
            {closable && (
              <div className="cyber-pro-btn close" title={t('titleBar.close')} onClick={handleClose}>
                ✕
              </div>
            )}
          </div>
        );

      case 'hologram':
      case 'holo-amber':
      case 'holo-emerald':
      case 'holo-crimson':
      case 'holo-violet':
      case 'plasma-cyan': {
        const ctrlClass = terminalFrameStyle === 'hologram' ? 'hologram-controls' : `${terminalFrameStyle}-controls`;
        return (
          <div className={`${ctrlClass} no-drag`} onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <div
              className="holo-btn minimize"
              title={isMinimized ? t('titleBar.restore') : t('panel.minimizeHud')}
              onClick={handleMin}
            >
              ─
            </div>
            <div
              className="holo-btn maximize"
              title={maximizeTitle}
              onClick={handleMax}
            >
              {isMaximized ? "◈" : "⬡"}
            </div>
            {closable && (
              <div className="holo-btn close" title={t('panel.closeHud')} onClick={handleClose}>
                ✕
              </div>
            )}
          </div>
        );
      }

      case 'synthwave':
      case 'synthwave-sunset':
      case 'synthwave-ocean':
      case 'synthwave-emerald':
      case 'synthwave-crimson':
      case 'synthwave-arctic':
      case 'synthwave-violet':
      case 'synthwave-toxic':
      case 'synthwave-copper':
      case 'synthwave-sakura':
      case 'synthwave-lemon':
      case 'synthwave-lagoon':
        return (
          <div className="synthwave-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
            <div className="synth-dot min" onClick={handleMin} title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')} />
            <div className="synth-dot max" onClick={handleMax} title={maximizeTitle} />
            {closable && (
              <div className="synth-dot close" onClick={handleClose} title={t('titleBar.close')} />
            )}
          </div>
        );

      case 'matrix':
        return (
          <div className="matrix-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <div
              className="matrix-btn minimize"
              title={isMinimized ? "RESTORE [00]" : "MIN [01]"}
              onClick={handleMin}
            >
              {isMinimized ? "[00]" : "[01]"}
            </div>
            <div
              className="matrix-btn maximize"
              title={isMaximized ? "RESTORE [10]" : "MAX [10]"}
              onClick={handleMax}
            >
              {isMaximized ? "[10]" : "[02]"}
            </div>
            {closable && (
              <div className="matrix-btn close" title="EXIT [11]" onClick={handleClose}>
                [11]
              </div>
            )}
          </div>
        );

      case 'aurora-glass':
        return (
          <div className="aurora-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <div
              className="aurora-pill minimize"
              title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')}
              onClick={handleMin}
            >
              <i className="pi pi-minus" style={{ fontSize: '9px' }} />
            </div>
            <div
              className="aurora-pill maximize"
              title={maximizeTitle}
              onClick={handleMax}
            >
              <i className={isMaximized ? "pi pi-window-minimize" : "pi pi-stop"} style={{ fontSize: '9px' }} />
            </div>
            {closable && (
              <div className="aurora-pill close" title={t('titleBar.close')} onClick={handleClose}>
                <i className="pi pi-times" style={{ fontSize: '9px' }} />
              </div>
            )}
          </div>
        );

      case 'stealth':
        return (
          <div className="stealth-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <div
              className="stealth-btn minimize"
              title={isMinimized ? "RESTORE" : "MIN"}
              onClick={handleMin}
            >
              —
            </div>
            <div
              className="stealth-btn maximize"
              title={isMaximized ? "RESTORE" : "MAX"}
              onClick={handleMax}
            >
              {isMaximized ? "—" : "□"}
            </div>
            {closable && (
              <div className="stealth-btn close" title="ABORT" onClick={handleClose}>
                ✕
              </div>
            )}
          </div>
        );

      case 'frameless':
        return (
          <div className="traffic-lights no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '6px' }}>
            {closable && (
              <div className="traffic-dot red" onClick={handleClose} title={t('titleBar.close')} />
            )}
            <div className="traffic-dot yellow" onClick={handleMin} title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')} />
            <div className="traffic-dot green" onClick={handleMax} title={maximizeTitle} />
          </div>
        );

      default:
        return (
          <div className="traffic-lights no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '6px' }}>
            {closable && (
              <div className="traffic-dot red" onClick={handleClose} title={t('titleBar.close')} />
            )}
            <div className="traffic-dot yellow" onClick={handleMin} title={isMinimized ? t('titleBar.restore') : t('titleBar.minimize')} />
            <div className="traffic-dot green" onClick={handleMax} title={maximizeTitle} />
          </div>
        );
    }
  };

  const isFramelessNonTerminal = terminalFrameStyle === 'frameless' && id !== 'terminal';
  const posX = x;
  const posY = y;
  const posW = width;
  const posH = isMinimized ? minimizedHeight : height;
  // Durante el gesto: sin position/size controlados → react-draggable no resetea el transform.
  const controlledSize = fillParent
    ? { width: '100%', height: '100%' }
    : (gesturing ? undefined : { width: posW, height: posH });
  const controlledPosition = fillParent
    ? { x: 0, y: 0 }
    : (gesturing ? undefined : { x: posX, y: posY });

  return (
    <Rnd
      ref={rndRef}
      size={controlledSize}
      position={controlledPosition}
      onDragStart={handleDragStart}
      onDrag={handleDrag}
      onDragStop={handleDragStop}
      onResizeStart={handleResizeStart}
      onResize={handleResize}
      onResizeStop={handleResizeStop}
      minWidth={fillParent ? undefined : minWidth}
      minHeight={fillParent ? undefined : (isMinimized ? minimizedHeight : minHeight)}
      bounds={bounds}
      dragGrid={gridStep}
      resizeGrid={gridStep}
      dragHandleClassName="home-panel-header"
      cancel=".no-drag, input, textarea, button, .p-inputtext, select"
      disableDragging={disableDragging || isMaximized}
      enableUserSelectHack
      enableResizing={
        disableResizing || isMaximized || isMinimized
          ? false
          : {
              top: true,
              right: true,
              bottom: true,
              left: true,
              topRight: true,
              bottomRight: true,
              bottomLeft: true,
              topLeft: true
            }
      }
      resizeHandleStyles={{
        right: { width: '12px', right: '-6px', zIndex: 30, cursor: 'ew-resize' },
        left: { width: '12px', left: '-6px', zIndex: 30, cursor: 'ew-resize' },
        bottom: { height: '12px', bottom: '-6px', zIndex: 30, cursor: 'ns-resize' },
        top: { height: '12px', top: '-6px', zIndex: 30, cursor: 'ns-resize' },
        bottomRight: { width: '14px', height: '14px', right: '-6px', bottom: '-6px', zIndex: 31, cursor: 'nwse-resize' },
        bottomLeft: { width: '14px', height: '14px', left: '-6px', bottom: '-6px', zIndex: 31, cursor: 'nesw-resize' },
        topRight: { width: '14px', height: '14px', right: '-6px', top: '-6px', zIndex: 31, cursor: 'nesw-resize' },
        topLeft: { width: '14px', height: '14px', left: '-6px', top: '-6px', zIndex: 31, cursor: 'nwse-resize' }
      }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        position: 'absolute',
        overflow: isMinimized ? 'hidden' : undefined,
        background: 'transparent',
        boxShadow: activeShadow,
        transition: 'none',
        ...style,
        zIndex: displayZ,
        isolation: 'isolate'
      }}
      onPointerDownCapture={raiseLocal}
      onPointerUp={handlePointerUp}
      className={`home-panel home-panel-${id}${(gesturing || gestureChrome) ? ' is-panel-dragging' : ''}`}
    >
      <div
        className={`home-panel-frame ${terminalFrameStyle} ${isFramelessNonTerminal ? 'is-frameless-panel' : ''} ${isMaximized ? 'is-maximized' : ''} ${isMinimized ? 'is-minimized' : ''} ${className}`}
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          minHeight: isMinimized ? minimizedHeight : undefined,
          flex: isMinimized ? 'none' : undefined,
          borderRadius: isMaximized ? 0 : (isMinimized ? 12 : undefined),
          borderBottom: isMinimized ? 'none' : undefined,
          ['--home-panel-frame-bg']: isFramelessNonTerminal ? 'transparent' : (frameBackground || undefined),
          ...(frameBackground ? { background: isFramelessNonTerminal ? 'transparent' : frameBackground } : {})
        }}
        data-home-panel={id}
      >
        {!hideHeader && (
          <div
            className="home-panel-header"
            onDoubleClick={handleHeaderDoubleClick}
            style={{
              cursor: isMaximized ? 'default' : 'grab',
              userSelect: 'none',
              position: 'relative',
              zIndex: 6,
              borderRadius: isMaximized ? 0 : (isMinimized ? 12 : undefined),
              flexShrink: 0,
              height: isMinimized ? minimizedHeight : undefined
            }}
          >
            {terminalFrameStyle === 'macos' ? (
              // macOS: botones de tráfico a la izquierda
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {renderFrameControls()}
                  {headerLeft}
                </div>

                <div className="header-path" style={{ pointerEvents: 'none' }}>
                  {titleIcon && <span style={{ marginRight: '6px' }}>{titleIcon}</span>}
                  {path ? (
                    <>
                      <span className="path-tilde">~</span>
                      {path}
                    </>
                  ) : (
                    title
                  )}
                </div>

                <div
                  className="recents-header-right no-drag"
                  onMouseDown={(e) => e.stopPropagation()}
                  style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  {headerRight}
                </div>
              </>
            ) : (
              // Todos los demás estilos: botones de acción a la derecha
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {headerLeft}
                </div>

                <div className="header-path" style={{ pointerEvents: 'none' }}>
                  {titleIcon && <span style={{ marginRight: '6px' }}>{titleIcon}</span>}
                  {path ? (
                    <>
                      <span className="path-tilde">~</span>
                      {path}
                    </>
                  ) : (
                    title
                  )}
                </div>

                <div
                  className="recents-header-right no-drag"
                  onMouseDown={(e) => e.stopPropagation()}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  {headerRight}
                  {renderFrameControls()}
                </div>
              </>
            )}
          </div>
        )}

        <div
          className="home-panel-body"
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
            display: isMinimized ? 'none' : 'flex',
            flexDirection: 'column',
            position: 'relative',
            ...bodyStyle
          }}
        >
          <StablePanelBody>{children}</StablePanelBody>
        </div>
      </div>
    </Rnd>
  );
};

const StablePanelBody = React.memo(function StablePanelBody({ children }) {
  return children;
});

export default React.memo(HomePanelWrapper, areWrapperPropsEqual);
