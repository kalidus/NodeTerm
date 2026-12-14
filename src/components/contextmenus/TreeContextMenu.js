import React, { useRef, useState, useLayoutEffect, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { applyFixedMenuPosition } from '../ui/AppMenu';

const SubMenuItem = ({ item, onClose }) => {
  const [isOpen, setIsOpen] = useState(false);
  // Portal a body + position:fixed: el menú padre usa overflow-x:hidden y recortaba el flyout.
  const [flyoutStyle, setFlyoutStyle] = useState({ top: 0, left: 0 });
  const itemRef = useRef(null);
  const flyoutRef = useRef(null);
  const timeoutRef = useRef(null);

  const clearCloseTimeout = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  const handleMouseEnter = () => {
    clearCloseTimeout();
    setIsOpen(true);
  };

  const handleMouseLeave = () => {
    clearCloseTimeout();
    timeoutRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 180);
  };

  useLayoutEffect(() => {
    if (!isOpen || !flyoutRef.current || !itemRef.current) return;

    const flyout = flyoutRef.current;
    const parentRect = itemRef.current.getBoundingClientRect();
    const margin = 8;
    const gap = 2;
    const width = flyout.offsetWidth || 224;
    const height = flyout.offsetHeight || 0;
    const maxAvailable = Math.max(120, window.innerHeight - margin * 2);

    let left = parentRect.right + gap;
    if (left + width > window.innerWidth - margin) {
      left = parentRect.left - width - gap;
    }
    if (left < margin) left = margin;

    let top = parentRect.top - 5;
    let maxHeight;

    if (height > maxAvailable) {
      top = margin;
      maxHeight = maxAvailable;
    } else if (top + height > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - margin - height);
    }
    if (top < margin) {
      top = margin;
      const spaceBelow = window.innerHeight - margin - top;
      if (height > spaceBelow) maxHeight = Math.max(0, spaceBelow);
    }

    setFlyoutStyle({
      top: Math.round(top),
      left: Math.round(left),
      ...(maxHeight != null ? { maxHeight: Math.round(maxHeight), overflowY: 'auto' } : {})
    });
  }, [isOpen, item.items]);

  useEffect(() => () => clearCloseTimeout(), []);

  const flyout = isOpen && item.items && item.items.length > 0
    ? ReactDOM.createPortal(
      <div
        ref={flyoutRef}
        className="tree-context-menu tree-submenu-flyout"
        style={{
          position: 'fixed',
          top: flyoutStyle.top,
          left: flyoutStyle.left,
          maxHeight: flyoutStyle.maxHeight,
          overflowY: flyoutStyle.overflowY,
          zIndex: 1000002
        }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {item.items.map((subItem, idx) => {
          if (subItem.separator) {
            return (
              <div
                key={`sep-${idx}`}
                className="menu-separator"
              />
            );
          }
          if (subItem.items && subItem.items.length > 0) {
            return <SubMenuItem key={idx} item={subItem} onClose={onClose} />;
          }
          const isSubDanger = subItem.className && subItem.className.includes('p-menuitem-danger');
          return (
            <div
              key={idx}
              className={`tree-menu-item ${subItem.className || ''}`}
              style={{
                cursor: subItem.disabled ? 'not-allowed' : 'pointer',
                opacity: subItem.disabled ? 0.5 : 1,
                display: 'flex',
                alignItems: 'center',
                color: isSubDanger ? 'var(--red-400, #f87171)' : undefined,
                userSelect: 'none'
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (subItem.disabled) return;
                if (typeof onClose === 'function') onClose();
                if (subItem.command) {
                  try {
                    subItem.command({ originalEvent: e, item: subItem });
                  } catch (err) {
                    console.error('[TreeContextMenu] Submenu command error:', err);
                  }
                }
              }}
            >
              {subItem.icon && <i className={subItem.icon} />}
              <span>{subItem.label}</span>
              {subItem.shortcut && (
                <span className="context-kbd">{subItem.shortcut}</span>
              )}
            </div>
          );
        })}
      </div>,
      document.body
    )
    : null;

  return (
    <div
      ref={itemRef}
      className="tree-menu-item has-submenu"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen((prev) => !prev);
      }}
      style={{
        position: 'relative',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        userSelect: 'none'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
        {item.icon && <i className={item.icon} />}
        <span>{item.label}</span>
      </div>
      <i className="pi pi-angle-right" />
      {flyout}
    </div>
  );
};

const TreeContextMenu = ({
  treeContextMenu,
  onClose,
  items = []
}) => {
  const menuRef = useRef(null);
  const lastItemsRef = useRef(items);

  if (items && items.length > 0) {
    lastItemsRef.current = items;
  }
  const effectiveItems = (items && items.length > 0) ? items : lastItemsRef.current;

  const handleClose = useCallback(() => {
    if (typeof onClose === 'function') {
      onClose();
    }
  }, [onClose]);

  // Escuchadores globales seguros: activados tras 150ms para que el propio clic/evento que abre jamas cierre el menu
  useEffect(() => {
    if (!treeContextMenu) return;

    const openTimestamp = Date.now();
    const initialWidth = window.innerWidth;
    const initialHeight = window.innerHeight;

    const isInsideMenu = (target) => {
      if (!target) return false;
      if (menuRef.current && menuRef.current.contains(target)) return true;
      if (typeof target.closest === 'function') {
        if (target.closest('.tree-context-menu') || target.closest('.tree-submenu-flyout')) {
          return true;
        }
      }
      return false;
    };

    const handleOutsideEvent = (e) => {
      // Ignorar eventos durante los primeros 150ms tras la apertura para no atrapar la liberacion del boton
      if (Date.now() - openTimestamp < 150) return;
      if (isInsideMenu(e.target)) return;
      handleClose();
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
      }
    };

    const handleResize = () => {
      // Filtrar falsos positivos de reflow en Electron: solo cerrar si la ventana cambio realmente de tamano
      if (Math.abs(window.innerWidth - initialWidth) > 10 || Math.abs(window.innerHeight - initialHeight) > 10) {
        handleClose();
      }
    };

    // Escuchar Escape inmediatamente
    document.addEventListener('keydown', handleKeyDown, true);

    // Con retraso de 150ms, activar escuchadores para clics fuera, contextmenu fuera y scroll fuera
    let active = false;
    const timer = setTimeout(() => {
      active = true;
      document.addEventListener('pointerdown', handleOutsideEvent, true);
      document.addEventListener('contextmenu', handleOutsideEvent, true);
      document.addEventListener('wheel', handleOutsideEvent, { capture: true, passive: true });
      window.addEventListener('resize', handleResize);
    }, 150);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown, true);
      if (active) {
        document.removeEventListener('pointerdown', handleOutsideEvent, true);
        document.removeEventListener('contextmenu', handleOutsideEvent, true);
        document.removeEventListener('wheel', handleOutsideEvent, true);
        window.removeEventListener('resize', handleResize);
      }
    };
  }, [treeContextMenu, handleClose]);

  // Posicionamiento inteligente dentro del viewport sin causar re-render adicional
  useLayoutEffect(() => {
    if (treeContextMenu && menuRef.current) {
      applyFixedMenuPosition(menuRef.current, {
        x: treeContextMenu.x || 0,
        y: treeContextMenu.y || 0
      });
    }
  }, [treeContextMenu?.x, treeContextMenu?.y, effectiveItems]);

  if (!treeContextMenu || !effectiveItems || effectiveItems.length === 0) return null;

  const initialLeft = Math.round(treeContextMenu.x || 0);
  const initialTop = Math.round(treeContextMenu.y || 0);

  return ReactDOM.createPortal(
    <div
      ref={menuRef}
      className="tree-context-menu"
      style={{
        position: 'fixed',
        left: initialLeft,
        top: initialTop,
        zIndex: 1000000,
        userSelect: 'none'
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {effectiveItems.map((item, idx) => {
        if (item.separator) {
          return (
            <div
              key={`sep-${idx}`}
              className="menu-separator"
            />
          );
        }

        if (item.items && item.items.length > 0) {
          return <SubMenuItem key={idx} item={item} onClose={handleClose} />;
        }

        const isDanger = item.className && item.className.includes('p-menuitem-danger');

        return (
          <div
            key={idx}
            className={`tree-menu-item ${item.className || ''}`}
            style={{
              cursor: item.disabled ? 'not-allowed' : 'pointer',
              opacity: item.disabled ? 0.5 : 1,
              display: 'flex',
              alignItems: 'center',
              color: isDanger ? 'var(--red-400, #f87171)' : undefined,
              userSelect: 'none'
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (item.disabled) return;
              handleClose();
              if (item.command) {
                try {
                  item.command({ originalEvent: e, item });
                } catch (err) {
                  console.error('[TreeContextMenu] Command execution error:', err);
                }
              }
            }}
          >
            {item.icon && <i className={item.icon} />}
            <span>{item.label}</span>
            {item.shortcut && (
              <span className="context-kbd">{item.shortcut}</span>
            )}
          </div>
        );
      })}
    </div>,
    document.body
  );
};

export default TreeContextMenu;
