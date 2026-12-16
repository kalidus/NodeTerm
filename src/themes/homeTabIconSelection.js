import React from 'react';

/** Clave sincronizada. El catálogo completo vive en home-tab-icons.js y se carga aparte. */
export const HOME_TAB_ICON_STORAGE_KEY = 'home_tab_icon';
export const DEFAULT_HOME_TAB_ICON_KEY = 'modernHouseWindowFilled';

export function getHomeTabIconKey() {
  return localStorage.getItem(HOME_TAB_ICON_STORAGE_KEY) || DEFAULT_HOME_TAB_ICON_KEY;
}

export function setHomeTabIcon(iconKey) {
  localStorage.setItem(HOME_TAB_ICON_STORAGE_KEY, iconKey);
  window.dispatchEvent(new Event('home-icon-changed'));
}

/** Icono por defecto, pequeño y eager. El resto del catálogo no entra en el bundle inicial. */
export function DefaultHomeTabIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color: 'inherit' }}>
      <path fillRule="evenodd" clipRule="evenodd" d="M40 18L60 34V62H20V34L40 18ZM46 50V38H34V50H46Z" fill="currentColor" fillOpacity="0.25" />
      <path d="M55 30V19H49V25.2L55 30Z" fill="currentColor" fillOpacity="0.25" />
      <path d="M40 18L60 34V62H20V34L40 18ZM40 18L12.5 40M40 18L67.5 40M46 38V50H34V38H46ZM55 19V30L49 25.2V19H55Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
    </svg>
  );
}

let catalogPromise = null;

export function loadHomeTabIconCatalog() {
  if (!catalogPromise) {
    catalogPromise = import(/* webpackChunkName: "home-tab-icons" */ './home-tab-icons');
  }
  return catalogPromise;
}
