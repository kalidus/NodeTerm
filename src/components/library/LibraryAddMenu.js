import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clampFixedMenuPosition } from '../ui/AppMenu';
import '../../styles/components/library-sidebar.css';

/**
 * Menú de «Añadir a la biblioteca». No usa el Menu de PrimeReact: ese overlay
 * lee un contexto que esta pantalla no monta y revienta al hacer scroll.
 */
const LibraryAddMenu = ({ open, anchorEl, items, onClose }) => {
  const panelRef = useRef(null);
  const [position, setPosition] = useState({ left: 0, top: 0, maxHeight: undefined, width: 268 });

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (panelRef.current?.contains(event.target)) return;
      if (anchorEl?.contains(event.target)) return;
      onClose();
    };
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, anchorEl, onClose]);

  useLayoutEffect(() => {
    if (!open || !anchorEl || !panelRef.current) return;

    const rect = anchorEl.getBoundingClientRect();
    const width = 268;
    const preferredLeft = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const preferredTop = rect.bottom + 6;
    const el = panelRef.current;

    const { left, top, maxHeight } = clampFixedMenuPosition({
      x: preferredLeft,
      y: preferredTop,
      width: el.offsetWidth || width,
      height: el.offsetHeight
    });

    // Si al clampear queda por encima del ancla y hay espacio arriba, preferir abrir hacia arriba
    if (top < rect.top && rect.top - 6 - (el.offsetHeight || 0) >= 8) {
      const aboveTop = rect.top - 6 - (el.offsetHeight || 0);
      const clamped = clampFixedMenuPosition({
        x: preferredLeft,
        y: Math.max(8, aboveTop),
        width: el.offsetWidth || width,
        height: el.offsetHeight
      });
      setPosition({ left: clamped.left, top: clamped.top, maxHeight: clamped.maxHeight, width });
      return;
    }

    setPosition({ left, top, maxHeight, width });
  }, [open, anchorEl, items]);

  if (!open || !anchorEl || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={panelRef}
      className="library-add-menu"
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        width: position.width,
        maxHeight: position.maxHeight,
        overflowY: position.maxHeight != null ? 'auto' : undefined,
        zIndex: 10000
      }}
      role="menu"
    >
      {(items || []).map((item, index) => {
        if (item.separator) return <hr key={`sep-${index}`} />;
        return (
          <button
            key={item.label || index}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              item.command?.();
            }}
          >
            {item.icon ? <i className={item.icon} /> : null}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>,
    document.body
  );
};

export default LibraryAddMenu;
