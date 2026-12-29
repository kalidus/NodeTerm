/**
 * Utilidades para el menú de aplicación unificado
 * Se usa en la barra vertical de iconos (SidebarIconRail)
 */

import { getVersionInfo } from '../version-info';
import { appDialogConfirm } from '../components/ui/AppDialogConfirm';
import { clampFixedMenuPosition } from '../components/ui/AppMenu';
import { translate, translateOr } from '../i18n/translate';

const EXIT_CONFIRM_FALLBACK = '¿Estás seguro de que quieres salir de NodeTerm?';

/**
 * Muestra la confirmación cyber de salida y, si se acepta, cierra la app.
 * Usado por Salir del menú y por Cerrar del marco cuando hay sesiones abiertas.
 */
export function requestAppExit(t) {
  const message = (() => {
    if (t) {
      const val = t('appMenu.exitConfirm');
      if (val && !val.includes('appMenu.') && !val.includes('common.')) return val;
    }
    return translateOr('common.appMenu.exitConfirm', EXIT_CONFIRM_FALLBACK);
  })();

  const doQuit = () => {
    if (window.electronAPI?.quitApp) {
      window.electronAPI.quitApp();
    } else if (window.electron?.app?.quit) {
      window.electron.app.quit();
    } else if (window.electron?.ipcRenderer?.send) {
      window.electron.ipcRenderer.send('app-quit');
    } else {
      window.close();
    }
  };

  return appDialogConfirm({
    variant: 'cyber',
    title: translateOr('common.appMenu.exitTitle', 'Salir de NodeTerm'),
    message,
    acceptLabel: translateOr('common.appMenu.accept', 'Aceptar'),
    rejectLabel: translateOr('common.appMenu.abort', 'Abortar')
  }).then(ok => {
    if (ok) {
      doQuit();
    }
    return ok;
  }).catch(err => {
    console.warn('[appMenu] Error en confirmación de salida, usando fallback nativo:', err);
    if (window.confirm(message)) {
      doQuit();
      return true;
    }
    return false;
  });
}

export const createAppMenu = (onShowImportDialog, onShowExportDialog, onShowImportExportDialog, t, onShowImportWizard) => {
  // Si no se pasa t o la clave no está traducida, usar valores por defecto en español (fallback)
  const getText = (key) => {
    if (t) {
      const val = t(key);
      if (val && !val.includes('appMenu.') && !val.includes('common.')) return val;
    }
    // Fallback en español si no hay traducción
    const fallbacks = {
      'appMenu.file': 'Archivo',
      'appMenu.import': 'Importar...',
      'appMenu.importMremote': 'Importar mRemoteNG/KeePass',
      'appMenu.importNodeterm': 'Importar NodeTerm (.nodeterm)',
      'appMenu.export': 'Exportar',
      'appMenu.importExport': 'Importar / Exportar',
      'appMenu.view': 'Ver',
      'appMenu.reload': 'Recargar',
      'appMenu.forceReload': 'Forzar recarga',
      'appMenu.devTools': 'Herramientas de desarrollo',
      'appMenu.zoomIn': 'Acercar',
      'appMenu.zoomOut': 'Alejar',
      'appMenu.actualSize': 'Tamaño real',
      'appMenu.fullscreen': 'Pantalla completa',
      'appMenu.unblockForms': '🔧 Desbloquear Formularios',
      'appMenu.sponsor': '💖 Patrocinar NodeTerm',
      'appMenu.about': 'Acerca de NodeTerm',
      'appMenu.version': 'Versión',
      'appMenu.close': 'Cerrar',
      'appMenu.exit': 'Salir',
      'appMenu.exitConfirm': EXIT_CONFIRM_FALLBACK,
      'appMenu.likeNodeTerm': '¿Te gusta NodeTerm?',
      'appMenu.supportSponsors': 'Apoya su desarrollo en GitHub Sponsors.',
      'appMenu.sponsorGithub': 'Patrocinar en GitHub',
      'appMenu.exitTitle': 'Salir de NodeTerm',
      'appMenu.accept': 'Aceptar',
      'appMenu.abort': 'Abortar'
    };
    return fallbacks[key] || key;
  };

  const menuStructure = [
    {
      label: getText('appMenu.file'),
      icon: 'pi pi-file',
      submenu: [
        {
          label: getText('appMenu.importExport'),
          icon: 'pi pi-arrow-right-arrow-left',
          command: () => {
            window.dispatchEvent(new CustomEvent('open-settings-tab', {
              detail: { mainTab: 'importar-exportar' }
            }));
          }
        }
      ]
    },
    { separator: true },
    {
      label: getText('appMenu.view'),
      icon: 'pi pi-eye',
      submenu: [
        {
          label: getText('appMenu.reload'),
          icon: 'pi pi-refresh',
          shortcut: 'Ctrl+R',
          command: () => {
            if (window.electronAPI?.reload) {
              window.electronAPI.reload();
            } else if (window.electron?.ipcRenderer?.invoke) {
              window.electron.ipcRenderer.invoke('app:reload');
            } else {
              window.location.reload();
            }
          }
        },
        {
          label: getText('appMenu.forceReload'),
          icon: 'pi pi-replay',
          shortcut: 'Ctrl+Shift+R',
          command: () => {
            if (window.electronAPI?.forceReload) {
              window.electronAPI.forceReload();
            } else if (window.electron?.ipcRenderer?.invoke) {
              window.electron.ipcRenderer.invoke('app:force-reload');
            } else {
              window.location.reload(true);
            }
          }
        },
        { separator: true },
        {
          label: getText('appMenu.devTools'),
          icon: 'pi pi-wrench',
          shortcut: 'F12',
          command: () => {
            if (window.electronAPI?.toggleDevTools) {
              window.electronAPI.toggleDevTools();
            } else if (window.electron?.ipcRenderer?.invoke) {
              window.electron.ipcRenderer.invoke('app:toggle-dev-tools');
            }
          }
        },
        { separator: true },
        {
          label: getText('appMenu.zoomIn'),
          icon: 'pi pi-search-plus',
          shortcut: 'Ctrl++',
          command: () => {
            if (window.electronAPI?.zoomIn) {
              window.electronAPI.zoomIn();
            } else if (window.electron?.ipcRenderer?.invoke) {
              window.electron.ipcRenderer.invoke('app:zoom-in');
            }
          }
        },
        {
          label: getText('appMenu.zoomOut'),
          icon: 'pi pi-search-minus',
          shortcut: 'Ctrl+-',
          command: () => {
            if (window.electronAPI?.zoomOut) {
              window.electronAPI.zoomOut();
            } else if (window.electron?.ipcRenderer?.invoke) {
              window.electron.ipcRenderer.invoke('app:zoom-out');
            }
          }
        },
        {
          label: getText('appMenu.actualSize'),
          icon: 'pi pi-expand',
          shortcut: 'Ctrl+0',
          command: () => {
            if (window.electronAPI?.actualSize) {
              window.electronAPI.actualSize();
            } else if (window.electron?.ipcRenderer?.invoke) {
              window.electron.ipcRenderer.invoke('app:actual-size');
            }
          }
        },
        { separator: true },
        {
          label: getText('appMenu.fullscreen'),
          icon: 'pi pi-window-maximize',
          shortcut: 'F11',
          command: () => {
            if (window.electronAPI?.toggleFullscreen) {
              window.electronAPI.toggleFullscreen();
            } else if (window.electron?.ipcRenderer?.invoke) {
              window.electron.ipcRenderer.invoke('app:toggle-fullscreen');
            }
          }
        },
        { separator: true },
        {
          label: getText('appMenu.unblockForms'),
          icon: 'pi pi-wrench',
          command: () => {
            if (window.handleUnblockForms) {
              window.handleUnblockForms();
            } else {
              document.querySelectorAll('.p-component-overlay, .p-dialog-mask').forEach(el => {
                if (!el.querySelector('.p-dialog')) el.remove();
              });
              document.querySelectorAll('input, select, textarea').forEach(el => {
                el.removeAttribute('disabled');
                el.style.pointerEvents = 'auto';
              });
            }
          }
        }
      ]
    },
    { separator: true },
    {
      label: getText('appMenu.sponsor'),
      icon: 'pi pi-heart-fill',
      command: () => {
        const sponsorUrl = 'https://github.com/sponsors/kalidus';
        if (window.electronAPI?.openExternal) {
          window.electronAPI.openExternal(sponsorUrl);
        } else if (window.electron?.import?.openExternal) {
          window.electron.import.openExternal(sponsorUrl);
        }
      }
    },
    { separator: true },
    {
      label: getText('appMenu.about'),
      icon: 'pi pi-info-circle',
      command: () => {
        const showDialog = (versionInfo = {}) => {
          document.getElementById('nodeterm-about-dialog-overlay')?.remove();

          const overlay = document.createElement('div');
          overlay.id = 'nodeterm-about-dialog-overlay';
          overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            background: rgba(0, 0, 0, 0.65);
            z-index: 1000005;
            display: flex;
            align-items: center;
            justify-content: center;
          `;

          const localInfo = getVersionInfo();
          const info = {
            appName: versionInfo.appName || localInfo.appName || 'NodeTerm',
            appVersion: versionInfo.appVersion || localInfo.appVersion || '1.7.5',
            electronVersion: versionInfo.electronVersion || (typeof process !== 'undefined' && process.versions?.electron) || 'N/A',
            nodeVersion: versionInfo.nodeVersion || (typeof process !== 'undefined' && process.versions?.node) || 'N/A',
            chromeVersion: versionInfo.chromeVersion || (typeof process !== 'undefined' && process.versions?.chrome) || 'N/A'
          };

          const aboutDialog = document.createElement('div');
          aboutDialog.style.cssText = `
            background: var(--ui-dialog-bg, var(--ui-sidebar-bg, #1e293b));
            border: 1px solid var(--ui-dialog-border, var(--ui-sidebar-border, rgba(255, 255, 255, 0.15)));
            border-radius: 8px;
            padding: 24px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
            min-width: 350px;
            max-width: 500px;
            color: var(--ui-dialog-text, var(--ui-text-primary, #fff));
            font-family: var(--ui-font-family, inherit) !important;
            font-size: var(--ui-font-size, 14px);
          `;

          aboutDialog.innerHTML = `
            <h3 style="margin: 0 0 16px 0; font-size: calc(var(--ui-font-size, 14px) + 4px); font-weight: 600; text-align: center;">${info.appName}</h3>
            <div style="margin: 16px 0;">
              <p style="margin: 8px 0; font-size: var(--ui-font-size, 14px);"><strong>${getText('appMenu.version')}:</strong> ${info.appVersion}</p>
              <p style="margin: 8px 0; font-size: var(--ui-font-size, 14px);"><strong>Electron:</strong> ${info.electronVersion}</p>
              <p style="margin: 8px 0; font-size: var(--ui-font-size, 14px);"><strong>Node.js:</strong> ${info.nodeVersion}</p>
              <p style="margin: 8px 0; font-size: var(--ui-font-size, 14px);"><strong>Chrome:</strong> ${info.chromeVersion}</p>
            </div>
            <div style="margin-top: 16px; padding: 12px; background: rgba(234, 74, 170, 0.1); border: 1px solid rgba(234, 74, 170, 0.3); border-radius: 8px; text-align: center;">
              <p style="margin: 0 0 8px 0; font-size: calc(var(--ui-font-size, 14px) - 1px); color: var(--ui-dialog-text, var(--ui-text-primary, #fff));">
                💖 <strong>${getText('appMenu.likeNodeTerm')}</strong> ${getText('appMenu.supportSponsors')}
              </p>
              <button id="sponsorAboutBtn" style="
                background: #ea4aaa;
                color: white;
                border: none;
                padding: 6px 14px;
                border-radius: 6px;
                cursor: pointer;
                font-size: calc(var(--ui-font-size, 14px) - 1px);
                font-weight: 600;
              ">💖 ${getText('appMenu.sponsorGithub')}</button>
            </div>
            <div style="margin-top: 20px; text-align: center;">
              <button id="closeAboutDialog" style="
                background: var(--primary-color, var(--ui-button-primary, #007ad9));
                color: var(--primary-color-text, var(--ui-button-primary-text, white));
                border: none;
                padding: 8px 18px;
                border-radius: 4px;
                cursor: pointer;
                font-size: var(--ui-font-size, 14px);
                min-width: 80px;
              ">${getText('appMenu.close')}</button>
            </div>
          `;

          overlay.appendChild(aboutDialog);
          document.body.appendChild(overlay);

          const closeDialog = () => {
            if (document.body.contains(overlay)) {
              document.body.removeChild(overlay);
            }
            document.removeEventListener('keydown', handleEsc);
          };

          const handleEsc = (e) => {
            if (e.key === 'Escape') {
              closeDialog();
            }
          };

          overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closeDialog();
          });
          document.getElementById('closeAboutDialog')?.addEventListener('click', closeDialog);
          document.getElementById('sponsorAboutBtn')?.addEventListener('click', () => {
            const sponsorUrl = 'https://github.com/sponsors/kalidus';
            if (window.electronAPI?.openExternal) {
              window.electronAPI.openExternal(sponsorUrl);
            } else if (window.electron?.import?.openExternal) {
              window.electron.import.openExternal(sponsorUrl);
            }
          });
          document.addEventListener('keydown', handleEsc);
        };

        const getInfoPromise = window.electronAPI?.getVersionInfo
          ? window.electronAPI.getVersionInfo().catch(() => getVersionInfo())
          : (window.electron?.app?.getVersionInfo
            ? window.electron.app.getVersionInfo().catch(() => getVersionInfo())
            : Promise.resolve(getVersionInfo()));

        getInfoPromise.then(info => showDialog(info || {})).catch(() => showDialog(getVersionInfo()));
      }
    },
    { separator: true },
    {
      label: getText('appMenu.exit'),
      icon: 'pi pi-sign-out',
      shortcut: 'Ctrl+Q',
      command: () => {
        requestAppExit(t);
      }
    }
  ];

  return menuStructure;
};

export const createContextMenu = (event, menuStructure, menuClass = 'app-context-menu-unified') => {
  event?.preventDefault?.();
  event?.stopPropagation?.();

  const baseClass = String(menuClass).trim().split(/\s+/).pop();
  const menuSelector = `.${baseClass}`;

  // Limpiar cualquier backdrop residual si existiera de versiones anteriores
  document.querySelectorAll('.app-context-menu-backdrop').forEach(el => el.remove());

  // Si ya existe un menú abierto con este selector, cerrarlo y salir (comportamiento toggle)
  const existingMenu = document.querySelector(menuSelector);
  if (existingMenu) {
    existingMenu.remove();
    document.querySelectorAll(`.${baseClass}-submenu`).forEach(el => el.remove());
    return;
  }

  // Capturar el elemento disparador y sus coordenadas de forma síncrona
  const triggerEl = (event?.currentTarget && typeof event.currentTarget.getBoundingClientRect === 'function')
    ? event.currentTarget
    : ((event?.target?.closest ? event.target.closest('button') : null) || event?.target);

  const rect = (triggerEl && typeof triggerEl.getBoundingClientRect === 'function')
    ? triggerEl.getBoundingClientRect()
    : {
        left: event?.clientX || 16,
        top: event?.clientY || 16,
        right: (event?.clientX || 16) + 36,
        bottom: (event?.clientY || 16) + 36,
        width: 36,
        height: 36
      };

  // Variables de estado del menú
  let activeSubmenu = null;
  let submenuTimer = null;
  let isCleanedUp = false;

  // Función de limpieza completa
  const cleanupMenus = () => {
    if (isCleanedUp) return;
    isCleanedUp = true;

    if (submenuTimer) {
      clearTimeout(submenuTimer);
      submenuTimer = null;
    }
    if (activeSubmenu && document.body.contains(activeSubmenu)) {
      document.body.removeChild(activeSubmenu);
    }
    const allMenus = document.querySelectorAll(menuSelector);
    allMenus.forEach(menu => {
      const menuItems = menu.querySelectorAll('.menu-item-unified');
      menuItems.forEach(item => {
        item.style.backgroundColor = 'transparent';
      });
      if (document.body.contains(menu)) {
        document.body.removeChild(menu);
      }
    });
    document.querySelectorAll(`.${baseClass}-submenu`).forEach(el => {
      if (document.body.contains(el)) {
        document.body.removeChild(el);
      }
    });

    document.removeEventListener('pointerdown', handleOutsidePointer, true);
    document.removeEventListener('contextmenu', handleOutsidePointer, true);
    document.removeEventListener('keydown', handleKeyDown, true);
    window.removeEventListener('resize', handleResize);
    activeSubmenu = null;
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cleanupMenus();
    }
  };

  const handleOutsidePointer = (e) => {
    // No cerrar si el clic ocurre dentro del menú principal, un submenú o el botón disparador
    if (contextMenu && contextMenu.contains(e.target)) return;
    if (activeSubmenu && activeSubmenu.contains(e.target)) return;
    if (e.target?.closest?.('.app-menu-surface') || e.target?.closest?.(`.${baseClass}`) || e.target?.closest?.(`.${baseClass}-submenu`)) return;
    if (triggerEl && typeof triggerEl.contains === 'function' && triggerEl.contains(e.target)) return;

    cleanupMenus();
  };

  const initialWidth = window.innerWidth;
  const initialHeight = window.innerHeight;
  const handleResize = () => {
    // Cerrar solo si las dimensiones de la ventana cambiaron realmente (evitar falsos positivos de reflow)
    if (Math.abs(window.innerWidth - initialWidth) > 5 || Math.abs(window.innerHeight - initialHeight) > 5) {
      cleanupMenus();
    }
  };

  // Temporizador para cerrar submenú
  const scheduleSubmenuClose = () => {
    if (submenuTimer) clearTimeout(submenuTimer);
    submenuTimer = setTimeout(() => {
      if (activeSubmenu && document.body.contains(activeSubmenu)) {
        document.body.removeChild(activeSubmenu);
        activeSubmenu = null;
      }
    }, 300);
  };

  const cancelSubmenuClose = () => {
    if (submenuTimer) {
      clearTimeout(submenuTimer);
      submenuTimer = null;
    }
  };

  // Crear el menú contextual principal
  const contextMenu = document.createElement('div');
  contextMenu.className = menuClass.includes('app-menu-surface') ? menuClass : `app-menu-surface ${menuClass}`;
  contextMenu.style.cssText = `
    position: fixed;
    background: var(--ui-context-bg, #1e293b) !important;
    border: 1px solid var(--ui-context-border, rgba(255, 255, 255, 0.15));
    border-radius: var(--layout-border-radius-main, var(--ui-radius-md, 8px));
    box-shadow: 0 8px 24px var(--ui-context-shadow, rgba(0, 0, 0, 0.45));
    z-index: 1000000;
    min-width: 220px;
    padding: var(--ui-space-1, 4px) 0;
    font-family: var(--ui-font-family, inherit) !important;
    font-size: var(--ui-font-size, 14px) !important;
    left: -9999px;
    top: -9999px;
    opacity: 0;
  `;

  const createMenuItem = (item, isSubmenu = false) => {
    if (item.separator) {
      const separator = document.createElement('div');
      separator.className = 'menu-separator';
      separator.style.cssText = `
        height: 1px;
        background: var(--ui-context-border, rgba(255, 255, 255, 0.15));
        margin: 4px 8px;
        opacity: 0.5;
      `;
      return separator;
    }

    const menuItem = document.createElement('div');
    menuItem.className = 'menu-item-unified';
    menuItem.style.cssText = `
      padding: ${isSubmenu ? '6px 16px' : '8px 14px'};
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      color: var(--ui-context-text, #fff);
      font-size: var(--ui-font-size, 14px);
      transition: background-color 0.15s ease;
      position: relative;
    `;

    const leftContent = document.createElement('div');
    leftContent.style.cssText = `
      display: flex;
      align-items: center;
      gap: 10px;
      flex: 1;
    `;

    leftContent.innerHTML = `
      <i class="${item.icon}" style="width: 1.25em; font-size: 1em; display: inline-flex; justify-content: center; align-items: center;"></i>
      <span style="font-size: var(--ui-font-size, 14px);">${item.label}</span>
    `;

    menuItem.appendChild(leftContent);

    // Agregar shortcut si existe
    if (item.shortcut) {
      const shortcut = document.createElement('span');
      shortcut.className = 'context-kbd';
      shortcut.textContent = item.shortcut;
      menuItem.appendChild(shortcut);
    }

    // Agregar flecha para submenús
    if (item.submenu) {
      const arrow = document.createElement('i');
      arrow.className = 'pi pi-angle-right';
      arrow.style.cssText = `
        font-size: calc(var(--ui-font-size, 14px) - 2px);
        margin-left: 10px;
      `;
      menuItem.appendChild(arrow);
    }

    // Eventos para elementos con submenú
    if (item.submenu) {
      menuItem.addEventListener('mouseenter', () => {
        cancelSubmenuClose();

        // Limpiar hover de otros elementos
        const allMenuItems = contextMenu.querySelectorAll('.menu-item-unified');
        allMenuItems.forEach(it => {
          if (it !== menuItem) {
            it.style.backgroundColor = 'transparent';
          }
        });
        menuItem.style.backgroundColor = 'var(--ui-context-hover, rgba(255, 255, 255, 0.1))';

        // Limpiar submenú anterior
        if (activeSubmenu && document.body.contains(activeSubmenu)) {
          document.body.removeChild(activeSubmenu);
        }

        // Crear nuevo submenú
        activeSubmenu = document.createElement('div');
        activeSubmenu.className = `app-menu-surface ${baseClass}-submenu`;
        activeSubmenu.style.cssText = `
          position: fixed;
          background: var(--ui-context-bg, #1e293b) !important;
          border: 1px solid var(--ui-context-border, rgba(255, 255, 255, 0.15));
          border-radius: var(--layout-border-radius-main, var(--ui-radius-md, 8px));
          box-shadow: 0 8px 24px var(--ui-context-shadow, rgba(0, 0, 0, 0.45));
          z-index: 1000002;
          min-width: 200px;
          padding: var(--ui-space-1, 4px) 0;
          font-family: var(--ui-font-family, inherit) !important;
          font-size: var(--ui-font-size, 14px) !important;
          left: -9999px;
          top: -9999px;
          opacity: 0;
        `;

        activeSubmenu.addEventListener('mouseenter', cancelSubmenuClose);
        activeSubmenu.addEventListener('mouseleave', scheduleSubmenuClose);

        item.submenu.forEach(subItem => {
          const subMenuItem = createMenuItem(subItem, true);
          activeSubmenu.appendChild(subMenuItem);
        });

        document.body.appendChild(activeSubmenu);

        // Posicionar submenú de manera segura con solapamiento de 2px
        setTimeout(() => {
          if (isCleanedUp || !activeSubmenu || !document.body.contains(activeSubmenu)) return;
          const parentItemRect = menuItem.getBoundingClientRect();
          const margin = 8;
          const width = activeSubmenu.offsetWidth || 0;
          const height = activeSubmenu.offsetHeight || 0;

          let subLeft = parentItemRect.right - 2;
          if (subLeft + width > window.innerWidth - margin) {
            subLeft = parentItemRect.left - width + 2;
          }

          const { left, top, maxHeight } = clampFixedMenuPosition({
            x: subLeft,
            y: parentItemRect.top,
            width,
            height,
            margin
          });

          activeSubmenu.style.left = `${left}px`;
          activeSubmenu.style.top = `${top}px`;
          if (maxHeight != null) {
            activeSubmenu.style.maxHeight = `${maxHeight}px`;
            activeSubmenu.style.overflowY = 'auto';
          }
          activeSubmenu.style.opacity = '1';
        }, 10);
      });

      menuItem.addEventListener('mouseleave', scheduleSubmenuClose);
    } else {
      // Elementos normales
      menuItem.addEventListener('mouseenter', () => {
        // Si hay submenú abierto y nos movemos a otro elemento en el menú principal, cerrarlo
        if (!isSubmenu && activeSubmenu && document.body.contains(activeSubmenu)) {
          document.body.removeChild(activeSubmenu);
          activeSubmenu = null;
        }

        const container = menuItem.closest('.app-menu-surface') || contextMenu;
        const allMenuItems = container.querySelectorAll('.menu-item-unified');
        allMenuItems.forEach(it => {
          if (it !== menuItem) {
            it.style.backgroundColor = 'transparent';
          }
        });
        menuItem.style.backgroundColor = 'var(--ui-context-hover, rgba(255, 255, 255, 0.1))';
      });

      menuItem.addEventListener('mouseleave', () => {
        menuItem.style.backgroundColor = 'transparent';
      });
    }

    if (item.command) {
      menuItem.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        cleanupMenus();
        try {
          item.command();
        } catch (err) {
          console.error('[createContextMenu] Command error:', err);
        }
      });
    }

    return menuItem;
  };

  menuStructure.forEach(item => {
    const menuItem = createMenuItem(item);
    contextMenu.appendChild(menuItem);
  });

  // Posicionar el menú principal de forma inteligente
  const positionMainMenu = () => {
    if (isCleanedUp || !document.body.contains(contextMenu)) return;
    const margin = 8;
    const width = contextMenu.offsetWidth || 0;
    const height = contextMenu.offsetHeight || 0;

    let preferredLeft = rect.left;
    let preferredTop;

    // Si el botón está en el riel lateral de iconos (lado izquierdo, no en titlebar)
    const isSidebarRail = (rect.left < 80 && rect.right < 120 && rect.top > 40);
    if (isSidebarRail) {
      preferredLeft = rect.right + 6;
    }

    // Posición vertical preferida:
    if (rect.top >= window.innerHeight / 2) {
      // Mitad inferior de la pantalla (ej. botón inferior de la barra lateral): abrir hacia arriba
      preferredTop = rect.top - height - 4;
      if (preferredTop < margin) {
        preferredTop = Math.max(margin, rect.bottom + 4);
      }
    } else {
      // Mitad superior de la pantalla (ej. TitleBar): abrir hacia abajo
      preferredTop = rect.bottom + 4;
      if (preferredTop + height > window.innerHeight - margin) {
        preferredTop = Math.max(margin, rect.top - height - 4);
      }
    }

    const { left, top, maxHeight } = clampFixedMenuPosition({
      x: preferredLeft,
      y: preferredTop,
      width,
      height,
      margin
    });

    contextMenu.style.left = `${left}px`;
    contextMenu.style.top = `${top}px`;
    if (maxHeight != null) {
      contextMenu.style.maxHeight = `${maxHeight}px`;
      contextMenu.style.overflowY = 'auto';
    }
    contextMenu.style.opacity = '1';
  };

  document.body.appendChild(contextMenu);
  positionMainMenu();

  // Activar escuchadores con un breve retraso para que el propio clic que abre no lo cierre
  setTimeout(() => {
    if (isCleanedUp || !document.body.contains(contextMenu)) return;
    document.addEventListener('pointerdown', handleOutsidePointer, true);
    document.addEventListener('contextmenu', handleOutsidePointer, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleResize);
  }, 100);
};
