import React, { useRef, useLayoutEffect } from 'react';
import {
  APP_MENU_SURFACE_CLASS,
  APP_MENU_ITEM_CLASS,
  APP_MENU_EMPTY_CLASS,
  getAppMenuSurfaceStyle,
  applyFixedMenuPosition
} from '../ui/AppMenu';

const OverflowMenu = ({
  showOverflowMenu,
  setShowOverflowMenu,
  overflowMenuPosition,
  overflowMenuItems = []
}) => {
  const menuRef = useRef(null);

  useLayoutEffect(() => {
    if (showOverflowMenu && menuRef.current && overflowMenuPosition) {
      applyFixedMenuPosition(menuRef.current, {
        x: overflowMenuPosition.x,
        y: overflowMenuPosition.y
      });
    }
  }, [showOverflowMenu, overflowMenuPosition]);

  if (!showOverflowMenu) return null;

  return (
    <>
      <div
        ref={menuRef}
        className={APP_MENU_SURFACE_CLASS}
        style={getAppMenuSurfaceStyle({
          x: overflowMenuPosition.x,
          y: overflowMenuPosition.y
        })}
        onMouseLeave={() => setShowOverflowMenu(false)}
      >
        {overflowMenuItems.map((item, index) => (
          <div
            key={index}
            className={APP_MENU_ITEM_CLASS}
            onClick={() => {
              item.command();
              setShowOverflowMenu(false);
            }}
          >
            <i className={`${item.icon || 'pi pi-circle'} app-menu-item-icon`} />
            <span className="app-menu-item-label">{item.label}</span>
          </div>
        ))}
        {overflowMenuItems.length === 0 && (
          <div className={APP_MENU_EMPTY_CLASS}>
            No hay pestanas ocultas
          </div>
        )}
      </div>

      <div
        className="app-menu-backdrop"
        onClick={() => setShowOverflowMenu(false)}
        onContextMenu={(e) => {
          e.preventDefault();
          setShowOverflowMenu(false);
        }}
      />
    </>
  );
};

export default OverflowMenu;
