import React, { useEffect, useRef, useImperativeHandle, forwardRef, useState } from 'react';
import { loadXtermModules, getCachedXtermModules } from './xtermLoader';
import { shouldBlockHumanInput } from '../services/terminalAgentState';
import { createXtermWriteBuffer } from './xtermWriteBuffer';
import { createSshTuiCursorGuard } from './aiCliCursorGuard';
import { attachTerminalSearch } from './terminalSearch';
import {
  attachUnicode11,
  attachVisibleTerminalRenderer,
  createAiCliTerminalOptions,
  createDebouncedFn,
  createStableTerminalFit,
  createTimerBag,
  getTerminalCursorOptions,
  getTerminalScrollback,
  getWindowsConptyOptions,
  healTerminalViewport,
  registerScrollbackSync,
  scheduleTerminalActivatePaint,
  useTerminalMemoryGuards
} from './xtermRenderer';
import { setupTerminalClipboard, pasteToTerminal } from './terminalClipboard';
import TerminalSearchBar from '../components/TerminalSearchBar';
import {
  resolveTerminalFontFamily,
  ensureTerminalFontsLoaded,
  readyTerminalFontFamily,
  applyReadyTerminalFont,
  registerTerminalFontTarget
} from './resolveTerminalFontFamily';

/**
 * Factory de terminales AI CLI (Claude, OpenCode, Codex, Antigravity, Hermes).
 * Un solo montaje de xterm/IPC; sin reintento de start a los 2s.
 *
 * @param {{
 *   displayName: string,
 *   ipcPrefix: string,
 *   errorLabel: string,
 *   defaultBackground: string,
 *   cursor: string,
 *   selection: string,
 *   shellClass: string,
 *   windowsConpty?: boolean,
 *   validateConfig?: () => Promise<{ valid?: boolean, error?: string } | null | undefined>
 * }} config
 */
export function createAiCliTerminalComponent(config) {
  const {
    displayName,
    ipcPrefix,
    errorLabel,
    defaultBackground,
    cursor,
    selection,
    shellClass,
    windowsConpty = false,
    validateConfig
  } = config;

  const AiCliTerminal = forwardRef(({
    fontFamily = 'Consolas, "Courier New", monospace',
    fontSize = 14,
    theme = {},
    tabId = 'default',
    isIntegrated = false,
    active = true,
    onContextMenu
  }, ref) => {
    const terminalRef = useRef(null);
    const term = useRef(null);
    const fitAddon = useRef(null);
    const stableFitRef = useRef(null);
    const hasStartedRef = useRef(false);
    const writeBufferRef = useRef(null);
    const onContextMenuRef = useRef(onContextMenu);
    onContextMenuRef.current = onContextMenu;
    const activeRef = useRef(active);
    activeRef.current = active;
    const [xtermLib, setXtermLib] = useState(() => getCachedXtermModules());
    const [terminalEpoch, setTerminalEpoch] = useState(0);
    const fontTargetCleanupRef = useRef(null);
    const rendererRef = useTerminalMemoryGuards(term, xtermLib, active, writeBufferRef);
    const terminalBg = theme?.background || defaultBackground;

    const fitAndSyncSize = () => {
      const stable = stableFitRef.current;
      if (stable) {
        stable.fit(term.current, fitAddon.current, terminalRef.current);
      }
    };

    useEffect(() => {
      if (xtermLib) return undefined;
      let cancelled = false;
      loadXtermModules().then((lib) => {
        if (!cancelled) setXtermLib(lib);
      }).catch((err) => console.error(`[${displayName}] Error cargando xterm:`, err));
      return () => { cancelled = true; };
    }, [xtermLib]);

    useImperativeHandle(ref, () => ({
      fit: () => {
        fitAndSyncSize();
      },
      focus: () => term.current?.focus(),
      clear: () => term.current?.clear(),
      getSelection: () => term.current?.getSelection() || '',
      selectAll: () => {
        term.current?.selectAll();
      },
      paste: (text) => {
        pasteToTerminal(term, text, (data) => {
          window.electron?.ipcRenderer.send(`${ipcPrefix}:data:${tabId}`, data);
        });
      }
    }), [tabId]);

    useEffect(() => {
      if (!xtermLib) return undefined;
      const { Terminal, FitAddon, WebLinksAddon, Unicode11Addon, WebglAddon, CanvasAddon, SearchAddon } = xtermLib;
      hasStartedRef.current = false;
      ensureTerminalFontsLoaded();

      term.current = new Terminal(createAiCliTerminalOptions({
        fontFamily: resolveTerminalFontFamily(fontFamily),
        fontSize,
        theme,
        background: terminalBg,
        scrollback: getTerminalScrollback(),
        allowTransparency: isIntegrated,
        cursor,
        selection,
        windowsPty: windowsConpty ? getWindowsConptyOptions() : undefined
      }));

      fitAddon.current = new FitAddon();
      const stableFit = createStableTerminalFit();
      stableFitRef.current = stableFit;
      term.current.loadAddon(fitAddon.current);
      term.current.loadAddon(new WebLinksAddon());
      attachUnicode11(term.current, Unicode11Addon);
      const detachSearch = attachTerminalSearch(term.current, tabId, SearchAddon);
      term.current.open(terminalRef.current);
      fontTargetCleanupRef.current?.();
      fontTargetCleanupRef.current = registerTerminalFontTarget(term.current);
      setTerminalEpoch((value) => value + 1);
      readyTerminalFontFamily(fontFamily, fontSize).then((resolved) => {
        if (!term.current) return;
        applyReadyTerminalFont(term.current, resolved);
      });
      fitAndSyncSize();
      // Heal solo al recuperar viewport (pestaña/visibility/scroll catch-up).
      // No en cada paint: Antigravity redibuja el spinner a alta frecuencia y
      // clearTextureAtlas+refresh reinicia el blink del cursor → estrobo.
      let healRaf = null;
      const scheduleHeal = () => {
        if (healRaf != null) return;
        healRaf = requestAnimationFrame(() => {
          healRaf = null;
          healTerminalViewport(term.current, rendererRef.current);
        });
      };
      writeBufferRef.current = createXtermWriteBuffer(term, {
        active: !!activeRef.current,
        dropWithMark: true
      });
      rendererRef.current = attachVisibleTerminalRenderer(term.current, { WebglAddon, CanvasAddon }, !!activeRef.current);
      const timers = createTimerBag();
      const debouncedFit = createDebouncedFn(() => {
        if (stableFit.isFitting()) return;
        fitAndSyncSize();
      }, 50);
      term.current.focus();

      if (typeof validateConfig === 'function') {
        Promise.resolve(validateConfig()).then((result) => {
          if (result && result.valid === false && result.error) {
            term.current?.writeln(`\x1b[31m${result.error}\x1b[0m`);
          }
        }).catch(() => {});
      }

      if (!hasStartedRef.current) {
        hasStartedRef.current = true;
        window.electron?.ipcRenderer.send('register-tab-events', tabId);
        timers.later(() => {
          window.electron?.ipcRenderer.send(`${ipcPrefix}:start:${tabId}`, {
            cols: term.current?.cols || 120,
            rows: term.current?.rows || 30
          });
        }, 25);
      }

      const cleanupClipboard = setupTerminalClipboard({
        term: term.current,
        container: terminalRef.current,
        tabId,
        onContextMenu: (e, id) => {
          if (typeof onContextMenuRef.current === 'function') {
            onContextMenuRef.current(e, id);
          }
        },
        onSendData: (data) => {
          window.electron?.ipcRenderer.send(`${ipcPrefix}:data:${tabId}`, data);
        }
      });

      // Igual que SSH: suppress solo con ráfaga ?25 (pensar). Tipar en calma → caret visible.
      const cursorOpts = getTerminalCursorOptions();
      const cursorGuard = createSshTuiCursorGuard({
        idleMs: 700,
        preferredBlink: cursorOpts.cursorBlink,
        writeLocal: (chunk) => writeBufferRef.current?.write(chunk),
        setCursorBlink: (value) => {
          try {
            if (!term.current) return;
            term.current.options.cursorBlink = !!value;
          } catch (_) { /* noop */ }
        }
      });

      const dataHandler = term.current.onData((data) => {
        if (shouldBlockHumanInput(tabId)) return;
        try {
          if (data === '\r' || data === '\n') cursorGuard.noteSubmit();
          else cursorGuard.noteUserInput();
        } catch (_) { /* noop */ }
        window.electron?.ipcRenderer.send(`${ipcPrefix}:data:${tabId}`, data);
      });

      const resizeHandler = term.current.onResize(({ cols, rows }) => {
        window.electron?.ipcRenderer.send(`${ipcPrefix}:resize:${tabId}`, { cols, rows });
      });

      const onDataUnsubscribe = window.electron?.ipcRenderer.on(`${ipcPrefix}:data:${tabId}`, (data) => {
        writeBufferRef.current?.write(cursorGuard.prepare(data));
      });

      const scrollDisposable = term.current.onScroll(() => {
        const buffer = term.current?.buffer?.active;
        if (!buffer) return;
        const atBottom = buffer.viewportY >= buffer.baseY;
        const wasHeld = writeBufferRef.current?.isHeld?.() === true;
        writeBufferRef.current?.setHold(!atBottom);
        // Solo al volver al final tras retener salida (no en cada scroll).
        if (wasHeld && atBottom) scheduleHeal();
      });

      const onReadyUnsubscribe = window.electron?.ipcRenderer.on(`${ipcPrefix}:ready:${tabId}`, () => {
        fitAndSyncSize();
      });

      const onErrorUnsubscribe = window.electron?.ipcRenderer.on(`${ipcPrefix}:error:${tabId}`, (error) => {
        term.current?.writeln(`\x1b[31m${errorLabel} Error: ${error}\x1b[0m`);
      });

      const resizeObserver = new ResizeObserver(() => {
        if (stableFit.isFitting()) return;
        debouncedFit();
      });
      if (terminalRef.current) resizeObserver.observe(terminalRef.current);

      const handleWindowResize = () => {
        if (stableFit.isFitting()) return;
        debouncedFit();
      };
      const handleVisibilityChange = () => {
        if (!document.hidden && activeRef.current) {
          debouncedFit();
          scheduleHeal();
        }
      };
      window.addEventListener('resize', handleWindowResize);
      document.addEventListener('visibilitychange', handleVisibilityChange);

      return () => {
        if (cleanupClipboard) cleanupClipboard();
        try { detachSearch?.(); } catch (_) { /* noop */ }
        if (healRaf != null) cancelAnimationFrame(healRaf);
        cursorGuard.dispose();
        scrollDisposable.dispose();
        writeBufferRef.current?.clear();
        resizeObserver.disconnect();
        debouncedFit.cancel();
        stableFit.reset();
        stableFitRef.current = null;
        window.removeEventListener('resize', handleWindowResize);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        timers.clear();
        window.electron?.ipcRenderer.send(`${ipcPrefix}:stop:${tabId}`);
        if (onDataUnsubscribe) onDataUnsubscribe();
        if (onReadyUnsubscribe) onReadyUnsubscribe();
        if (onErrorUnsubscribe) onErrorUnsubscribe();
        dataHandler.dispose();
        resizeHandler.dispose();
        fontTargetCleanupRef.current?.();
        fontTargetCleanupRef.current = null;
        term.current?.dispose();
      };
    }, [tabId, xtermLib]);

    useEffect(() => {
      return registerScrollbackSync(term);
    }, []);

    useEffect(() => {
      if (!term.current || !fontFamily) return undefined;
      let cancelled = false;
      readyTerminalFontFamily(fontFamily, fontSize).then((resolved) => {
        if (cancelled || !term.current) return;
        applyReadyTerminalFont(term.current, resolved);
      });
      return () => { cancelled = true; };
    }, [fontFamily, fontSize, xtermLib, terminalEpoch]);

    useEffect(() => {
      if (!active) return undefined;
      return scheduleTerminalActivatePaint(
        () => {
          const el = terminalRef.current;
          const sizeMissing = !el || el.offsetWidth <= 0 || el.offsetHeight <= 0;
          fitAndSyncSize();
          healTerminalViewport(term.current, rendererRef.current);
          try { term.current?.focus(); } catch (_) { /* noop */ }
          return {
            needsRetry: sizeMissing,
            cols: term.current?.cols,
            rows: term.current?.rows
          };
        },
        {
          getSize: () => (
            term.current ? { cols: term.current.cols, rows: term.current.rows } : null
          )
        }
      );
    }, [active, tabId]);

    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        minWidth: 0,
        minHeight: 0,
        overflow: 'hidden',
        position: 'relative',
        background: terminalBg,
        padding: '8px 10px 2px 10px',
        marginBottom: '-1px'
      }}>
        <style>
          {`
            .${shellClass},
            .${shellClass} .xterm,
            .${shellClass} .xterm-viewport,
            .${shellClass} .xterm-screen,
            .${shellClass} .xterm-helpers {
              background: ${terminalBg} !important;
              background-color: ${terminalBg} !important;
            }
          `}
        </style>
        <div
          className={shellClass}
          ref={terminalRef}
          style={{
            flex: 1,
            width: '100%',
            height: '100%',
            minWidth: 0,
            minHeight: 0,
            overflow: 'hidden',
            background: terminalBg
          }}
        />
        <TerminalSearchBar tabId={tabId} />
      </div>
    );
  });

  AiCliTerminal.displayName = displayName;
  return AiCliTerminal;
}
