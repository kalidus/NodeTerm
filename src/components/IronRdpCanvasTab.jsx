import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react';
import { Button } from 'primereact/button';
import AppDialog from './ui/AppDialog';
import { InputTextarea } from 'primereact/inputtextarea';
import { ProgressBar } from 'primereact/progressbar';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Toast } from 'primereact/toast';
import * as IronRdpRdp from '@devolutions/iron-remote-desktop-rdp';
import { ensureIronRdpInitialized } from '../utils/ironRdpWarmup';
import '../styles/components/iron-rdp-toolbar.css';
import { resolveCredsspPolicy } from '../utils/rdpSecurityPolicy';
import { parseResolutionValue, mapPointerToInputSpace } from '../utils/rdpScreenConfig';
import { mapTerminationReason } from '../utils/rdpTerminationReasons';
import { planRdpKeepAlive, RDP_KEEP_ALIVE_INTERVAL_MS } from '../utils/rdpKeepAlive';
import { installCanvasDrawProbe } from '../utils/rdpCanvasProbe';
import {
  isWebCodecsH264Available,
  isWebCodecsH264Enabled,
  createRdpWebCodecsDecoder
} from '../utils/rdpWebCodecsH264';
import { createH264GpuPresenter } from '../utils/rdpH264GpuPresent';
import {
  normalizeIronRdpGraphics,
  isIronRdpEgfxEnabled
} from '../utils/ironRdpGraphics';
import { clipRdpClipboardText, RDP_CLIPBOARD_TEXT_MAX_CHARS } from '../utils/rdpClipboardLimit';
import { createRdpWebAudioPlayer } from '../utils/rdpWebAudio';
import { isSessionHandoff } from '../utils/sessionHandoff';
import { useTranslation } from '../i18n/hooks/useTranslation';
import { translate } from '../i18n/translate';

const {
  Backend,
  enableCredssp,
  displayControl,
  RdpFileTransferProvider,
  printerDeviceId,
  printerDriverName,
  printerName,
  printJobStreamCallbacks,
  PrinterDriverName,
  avc420Webcodecs = null,
  avc420Only = null,
  setAvc420WebcodecsCallback = null,
  setEgfxCapsCallback = null,
  setEgfxResetCallback = null,
  applyEgfxRgba = null,
  acknowledgeEgfxPresented = null,
  setEgfxAvcThinClient = null,
  setUdpOpenCallback = null,
  setUdpSendCallback = null,
  pushUdpPayload = null,
  beginEgfxResizeCapture = null,
  takeEgfxResizeCapture = null,
  egfx = null,
  gfxSession = null,
  releaseGfxSession = null,
  rdpsndAudio = null,
  setRdpsndWaveCallback = null
} = IronRdpRdp;

let nextGfxSessionId = 1;
const allocGfxSessionId = () => {
  const id = nextGfxSessionId;
  nextGfxSessionId = (nextGfxSessionId + 1) >>> 0;
  if (nextGfxSessionId === 0) nextGfxSessionId = 1;
  return id;
};
import {
  fileTransferNameOf,
  formatTransferSize,
  seedPendingDownloads,
  activatePendingDownload,
  applyDownloadProgress,
  removeTransfer,
  cancelTransferEntry,
  abortProviderDownload,
  installStreamingDownload,
  getTransferEntry,
  discardPendingDownloads,
  shouldAcceptCompletion,
  listPendingDownloadIds,
  hasFileTransferWork,
  getTransferOverlayHeader
} from '../utils/rdpFileTransferQueue';

// 64KB es el default de IronRDP. 256KB rompe el decode de FileContentsResponse
// (received N, expected 262148) y tumba toda la sesion CLIPRDR.
const CLIPRDR_DOWNLOAD_CHUNK = 64 * 1024;
const TEMP_FILE_WRITE_CHUNK = 4 * 1024 * 1024;

export { mapTerminationReason };

const isGraphicsSubsystemFailure = (text) => (
  /0x112f|graphics subsystem|unable to continue graphics encoding/i.test(String(text || ''))
);

const extractErrorMessage = (err) => {
  if (!err) return translate('session.rdp.unknownError');
  if (typeof err === 'string') return err;

  let msg = err.message || '';

  if (typeof err.kind === 'function') {
    try {
      const k = err.kind();
      const kinds = [
        translate('session.rdp.errorKindGeneral'),
        translate('session.rdp.errorKindCredentials'),
        translate('session.rdp.errorKindLogonFailure'),
        translate('session.rdp.errorKindAccessDenied'),
        translate('session.rdp.errorKindRdcleanPath'),
        translate('session.rdp.errorKindWebsocket'),
        translate('session.rdp.errorKindNegotiation')
      ];
      const kindStr = kinds[k] || translate('session.rdp.errorKindCode', { code: k });
      const backtrace = typeof err.backtrace === 'function' ? err.backtrace() : '';
      msg = `IronRDP: ${kindStr}${backtrace ? ` - ${backtrace}` : ''}`;
    } catch (e) {
      console.warn('Error leyendo detalles de IronError:', e);
    }
  }

  if (!msg && typeof err.toString === 'function' && err.toString() !== '[object Object]') {
    msg = err.toString();
  }

  if (!msg) {
    try {
      const props = Object.getOwnPropertyNames(err);
      msg = `Error (${props.map(p => `${p}:${err[p]}`).join(', ')})`;
    } catch (e) {
      msg = String(err);
    }
  }

  if (msg.includes('read RDCleanPath request') || (msg.includes('not enough bytes') && msg.includes('RDCleanPath'))) {
    return translate('session.rdp.handshakeClosed', { msg });
  }

  if (msg.includes('not enough bytes') || msg.includes('read frame by hint')) {
    return translate('session.rdp.frameReadCut', { msg });
  }

  return msg;
};

const TERMINATION_I18N = {
  INACTIVITY_TIMEOUT: 'rdp.termination.inactivity',
  LOGON_TIMEOUT: 'rdp.termination.logonTimeout',
  DISPLACED_SESSION: 'rdp.termination.displaced',
  SERVER_ORDERLY_DISCONNECT: 'rdp.termination.serverOrderly',
  USER_LOGOFF: 'rdp.termination.userLogoff',
  SERVER_SHUTDOWN: 'rdp.termination.serverShutdown',
  AUTH_FAILED: 'rdp.termination.authFailed',
  CLIPRDR_FILE_CONTENTS: 'rdp.termination.cliprdr',
  CONNECTION_LOST: 'rdp.termination.connectionLost',
  CONNECT_ERROR: 'rdp.termination.connectError',
  DISCONNECTED: 'rdp.termination.disconnected'
};

const CANNED_TERMINATION_DESCRIPTIONS = {
  CONNECT_ERROR: [
    'No se pudo establecer la conexión RDP con el servidor.',
    'Could not establish the RDP connection with the server.'
  ],
  DISCONNECTED: [
    'La conexión con el equipo remoto se ha cerrado.',
    'The connection to the remote computer has been closed.'
  ]
};

const localizeTerminationDetails = (details) => {
  if (!details?.category) return details;
  const base = TERMINATION_I18N[details.category];
  if (!base) return details;
  const next = { ...details };
  next.title = translate(`session.${base}.title`);
  next.suggestion = translate(`session.${base}.suggestion`);
  next.badge = translate(`session.${base}.badge`);
  const cannedFallback = CANNED_TERMINATION_DESCRIPTIONS[details.category];
  const cannedList = Array.isArray(cannedFallback) ? cannedFallback : (cannedFallback ? [cannedFallback] : []);
  if (!cannedList.length || cannedList.includes(details.description)) {
    next.description = translate(`session.${base}.description`);
  }
  return next;
};

const TRANSFER_HEADER_I18N = {
  'Pegando en el remoto': 'rdp.transferPasting',
  'Transferencias en curso': 'rdp.transferInProgress',
  'Archivos listos para descargar': 'rdp.transferPendingDownload',
  'Listo para pegar': 'rdp.transferReadyHeader',
  'Error de transferencia': 'rdp.transferError',
  Completado: 'rdp.transferComplete'
};

const TRANSFER_HINT_I18N = {
  'La copia no transfiere bytes hasta pulsar Descargar': 'rdp.transferPendingHint',
  'Pulsa Ctrl+V en el escritorio remoto': 'rdp.transferReadyHint'
};

const localizeTransferHeader = (header, tSession) => {
  if (!header) return header;
  const labelKey = TRANSFER_HEADER_I18N[header.headerLabel];
  const hintKey = header.hint ? TRANSFER_HINT_I18N[header.hint] : null;
  return {
    ...header,
    headerLabel: labelKey ? tSession(labelKey) : header.headerLabel,
    hint: hintKey ? tSession(hintKey) : header.hint
  };
};

// desynchronized presenta cada putImageData antes de cerrar el frame.
// Solo depuración: `localStorage.setItem('NODETERM_RDP_DESYNC', '1')`.
// No se usa contain:strict (iba junto a los recuadros negros).
const isRdpDesyncEnabled = () => {
  try {
    return window.localStorage?.getItem('NODETERM_RDP_DESYNC') === '1';
  } catch (_) {
    return false;
  }
};

/** Debug RDP: localStorage NODETERM_RDP_DEBUG=1 o window.__NODETERM_RDP_DEBUG__ */
const isRdpDebugEnabled = () => {
  try {
    if (typeof window !== 'undefined' && window.__NODETERM_RDP_DEBUG__ === true) return true;
    return typeof localStorage !== 'undefined' && localStorage.getItem('NODETERM_RDP_DEBUG') === '1';
  } catch (_) {
    return false;
  }
};

const getOptimized2dContext = (canvas) => {
  if (!canvas) return null;
  const options = {
    alpha: false,
    willReadFrequently: false
  };
  if (isRdpDesyncEnabled()) options.desynchronized = true;
  return canvas.getContext('2d', options);
};

const limitClipboardPayload = (text) => {
  const limited = clipRdpClipboardText(text);
  if (limited.dropped) {
    console.warn(
      `📋 [IronRDP Clipboard] Texto de ${limited.length} caracteres descartado: cerraría el WebSocket (1009).`
    );
  }
  return limited.text;
};

const readLocalClipboardText = async () => {
  try {
    if (window.electron?.clipboard?.readText) {
      const text = await window.electron.clipboard.readText({ maxChars: RDP_CLIPBOARD_TEXT_MAX_CHARS });
      if (typeof text === 'string') return text;
    }
  } catch (_) {}
  try {
    if (navigator.clipboard?.readText) {
      return limitClipboardPayload(await navigator.clipboard.readText());
    }
  } catch (_) {}
  return '';
};

const writeLocalClipboardText = async (text) => {
  if (typeof text !== 'string') return;
  try {
    if (window.electron?.clipboard?.writeText) {
      await window.electron.clipboard.writeText(text);
      return;
    }
  } catch (_) {}
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
  } catch (_) {}
};

// Origen de tiempos compartido para el log del primer CAPS/FORMAT_LIST (onClipboardPaste).
let rdpTimelineStartedAt = 0;
let loggedFirstClipboardPaste = false;

// Publica una Format List CLIPRDR en la sesión remota.
// Un texto vacío es legítimo y necesario: tras CB_MONITOR_READY el cliente debe anunciar
// formatos aunque no tenga nada que ofrecer (MS-RDPECLIP 1.3.2.1). Si no se llama a
// onClipboardPaste, IronRDP nunca emite CB_CLIP_CAPS ni CB_FORMAT_LIST y los bastiones
// estrictos (Wallix) cierran la conexión al recibir el CB_FORMAT_LIST_RESPONSE huérfano.
const sendClipboardToSession = async (session, text) => {
  if (!session) return;
  // Normalizar saltos de línea a CRLF para compatibilidad nativa con servidores Windows
  const normalizedText = String(text || '').replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');
  const clip = new Backend.ClipboardData();
  clip.addText('text/plain', normalizedText);
  await session.onClipboardPaste(clip);
  if (!loggedFirstClipboardPaste && rdpTimelineStartedAt && isRdpDebugEnabled()) {
    loggedFirstClipboardPaste = true;
    console.log(
      `⏱️ [RDP Timeline renderer +${Math.round(performance.now() - rdpTimelineStartedAt)}ms] ` +
      'primer onClipboardPaste (CAPS/FORMAT_LIST hacia el bridge)'
    );
  }
};

const RESOLUTION_OPTIONS = [
  { label: '3840x2160', tag: '4K UHD', width: 3840, height: 2160 },
  { label: '2560x1440', tag: '2K QHD', width: 2560, height: 1440 },
  { label: '1920x1080', tag: 'Full HD', width: 1920, height: 1080 },
  { label: '1600x1000', tag: '16:10', width: 1600, height: 1000 },
  { label: '1600x900', tag: 'HD+', width: 1600, height: 900 },
  { label: '1440x900', tag: '16:10', width: 1440, height: 900 },
  { label: '1366x768', tag: 'WXGA', width: 1366, height: 768 },
  { label: '1280x800', tag: '16:10', width: 1280, height: 800 },
  { label: '1280x720', tag: 'HD', width: 1280, height: 720 },
  { label: '1024x768', tag: 'XGA 4:3', width: 1024, height: 768 }
];

const IronRdpCanvasTab = forwardRef(({ tabId, rdpConfig = {}, isActive = true, onClose }, ref) => {
  const { t: tSession } = useTranslation('session');
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const updateCanvasRectRef = useRef(null);
  const sessionRef = useRef(null);
  const gfxSessionIdRef = useRef(0);
  const udpOwnedRef = useRef(false);
  const fileTransferProviderRef = useRef(null);
  const toastRef = useRef(null);
  const resolutionMenuRef = useRef(null);

  const [connectionState, setConnectionState] = useState('connecting'); // connecting, connected, error, disconnected
  const [errorMessage, setErrorMessage] = useState('');
  const [disconnectDetails, setDisconnectDetails] = useState(null);
  const [reconnectTrigger, setReconnectTrigger] = useState(0);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [isToolbarPinned, setIsToolbarPinned] = useState(false);
  const [isToolbarHovered, setIsToolbarHovered] = useState(false);
  const [showClipboardDialog, setShowClipboardDialog] = useState(false);
  const [clipboardText, setClipboardText] = useState('');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [activeTransfers, setActiveTransfers] = useState({});
  const [isAutoResize, setIsAutoResize] = useState(rdpConfig.autoResize !== false);
  const [scaleMode, setScaleMode] = useState(() => {
    try {
      return localStorage.getItem('nodeterm_rdp_scale_mode') || 'fill';
    } catch (_) {
      return 'fill';
    }
  });
  const [containerBox, setContainerBox] = useState({ width: 0, height: 0 });
  const [showResolutionMenu, setShowResolutionMenu] = useState(false);
  const [negotiatedCodec, setNegotiatedCodec] = useState(null);
  const [supportsDisplayControl, setSupportsDisplayControl] = useState(false);
  const egfxDiagRef = useRef({ active: false, codec: 'bitmap', wroteSession: false });
  const egfxResizeFlushRef = useRef(null);
  const webAudioPlayerRef = useRef(null);

  const lastCursorStyleRef = useRef('default');
  const lastCursorKindRef = useRef('');
  const lastCursorHotspotRef = useRef({ x: 0, y: 0 });
  const lastCursorDataUrlRef = useRef('');
  const cursorImageRef = useRef(null);
  const releaseSessionMediaRef = useRef(() => {});
  const lastReceivedClipboardTextRef = useRef('');
  const lastSentClipboardTextRef = useRef('');
  const isFileTransferArmedRef = useRef(false);
  const lastUserInputAtRef = useRef(Date.now());
  const lastKeepAlivePosRef = useRef(null);
  const pointerDownRef = useRef(false);
  const localClipboardCacheRef = useRef('');
  const clipboardChainRef = useRef(Promise.resolve());
  const pendingClipboardSendRef = useRef(null);
  const currentDesktopSizeRef = useRef({ width: 0, height: 0 });
  const lastRequestedDesktopRef = useRef({ width: 0, height: 0 });
  // Espacio en el que el servidor golpea. Empieza en el tamaño negociado y pasa
  // al framebuffer solo cuando el Monitor Layout de KRDP se ha encolado de verdad.
  const pointerSpaceRef = useRef({ width: 0, height: 0 });
  const krdpInputSyncRef = useRef(null);
  const krdpLayoutRetryRef = useRef(null);
  const krdpLayoutAnnounceRef = useRef({ width: 0, height: 0, count: 0 });
  const resizeAckTimerRef = useRef(null);
  const resizeInFlightRef = useRef(false);
  const pendingResizeRef = useRef(null);
  const resizeRecoveredRef = useRef(false);
  const supportsDisplayControlRef = useRef(false);
  const hasEverConnectedRef = useRef(false);
  const currentTokenIdRef = useRef(null);
  const lastBackendReasonRef = useRef(null);
  const uploadFailedIdsRef = useRef(new Set());
  const abortedTransferIdsRef = useRef(new Set());
  const activeTransfersRef = useRef({});
  const downloadedPathsRef = useRef([]);
  const transferDismissTimersRef = useRef(new Map());
  const TRANSFER_COMPLETE_OVERLAY_MS = 2500;

  activeTransfersRef.current = activeTransfers;

  // Búferes de diagnóstico en memoria para volcado automático ante incidencias
  const bridgeTraceBufferRef = useRef([]);
  const clipboardHistoryRef = useRef([]);
  const clipboardFailedRef = useRef(false);
  const clipboardUnhealthyToastShownRef = useRef(false);
  /** Host sin CB_STREAM_FILECLIP (p.ej. KRdp): solo texto por cliprdr. */
  const hostFileClipUnavailableRef = useRef(false);
  const filePathAsTextToastShownRef = useRef(false);
  const userClosingRef = useRef(false);
  /** full → avc420 tras 0x112f → off (Progressive) si AVC420 también cae.
   * Si la conexión pide progressive, se inicializa en off (sin AVC). */
  const gfxAvcModeRef = useRef('full');
  const gfxFallbackPendingRef = useRef(false);

  const notifyUserClose = () => {
    userClosingRef.current = true;
    const tokenId = currentTokenIdRef.current;
    if (!tokenId || !window.electron?.ipcRenderer?.invoke) return;
    void window.electron.ipcRenderer.invoke('rdp:mark-user-close', tokenId).catch(() => {});
  };

  const looksLikeRemoteFilePathAsText = (text) => {
    const t = String(text || '').trim();
    if (!t) return false;
    if (/^file:\/\//i.test(t)) return true;
    if (/^x-special\/(?:gnome|kde|mate)-copied-files/i.test(t)) return true;
    if (/^(?:copy|cut)\nfile:\/\//im.test(t)) return true;
    // Ruta Unix absoluta (KRdp a menudo pone solo el path como CF_UNICODETEXT).
    if (/^\/(?:home|Users|tmp|var|mnt|media)\//.test(t) && !/\s/.test(t) && t.length < 512) {
      return true;
    }
    return false;
  };

  const markClipboardUnhealthy = (reason = 'unknown') => {
    const reasonStr = String(reason || 'unknown');
    // FAIL local pre-Ready / watch pending_data: no es un canal roto.
    if (reasonStr === 'pending_data' || reasonStr === 'pending_request'
        || reasonStr.startsWith('pending_')) {
      if (isRdpDebugEnabled()) {
        console.warn(`📋 [IronRDP Clipboard] watch cliprdr ignorado (${reasonStr})`);
      }
      return;
    }
    clipboardFailedRef.current = true;
    console.warn(`📋 [IronRDP Clipboard] Portapapeles RDP no disponible (${reasonStr})`);
    dumpClipboardHistory('Historial de portapapeles al detectar fallo CLIPRDR:');
    dumpBridgeTraces('Trazas del bridge al detectar fallo CLIPRDR:');
    if (clipboardUnhealthyToastShownRef.current) return;
    clipboardUnhealthyToastShownRef.current = true;
    toastRef.current?.show({
      severity: 'warn',
      summary: translate('session.rdp.clipboardUnavailable'),
      detail: reasonStr,
      life: 4000
    });
  };

  const recordClipboardAction = (action, details = '') => {
    const ts = new Date().toISOString().slice(11, 19);
    const entry = `[${ts}] ${action}${details ? `: ${details}` : ''}`;
    clipboardHistoryRef.current.push(entry);
    if (clipboardHistoryRef.current.length > 30) {
      clipboardHistoryRef.current.shift();
    }
  };

  const dumpClipboardHistory = (title = 'Últimas operaciones del portapapeles:') => {
    if (!clipboardHistoryRef.current.length) return;
    console.warn(`📋 [IronRDP Clipboard Diagnostics] ${title}`);
    for (const line of clipboardHistoryRef.current) {
      console.warn(`   ${line}`);
    }
  };

  const dumpBridgeTraces = (title = 'Últimos eventos del bridge antes del corte:') => {
    if (!bridgeTraceBufferRef.current.length) return;
    console.warn(`🔍 [IronRDP Bridge Diagnostics] ${title}`);
    for (const line of bridgeTraceBufferRef.current) {
      console.warn(`   ${line}`);
    }
  };

  const clearTransferDismissTimers = () => {
    for (const timer of transferDismissTimersRef.current.values()) {
      clearTimeout(timer);
    }
    transferDismissTimersRef.current.clear();
  };

  const scheduleTransferDismiss = (transferId) => {
    if (transferId == null || transferDismissTimersRef.current.has(transferId)) return;
    const timer = setTimeout(() => {
      transferDismissTimersRef.current.delete(transferId);
      setActiveTransfers((prev) => {
        if (!prev[transferId]) return prev;
        const next = { ...prev };
        delete next[transferId];
        return next;
      });
    }, TRANSFER_COMPLETE_OVERLAY_MS);
    transferDismissTimersRef.current.set(transferId, timer);
  };

  const seedUploadTransfers = (transferIds, files) => {
    if (!transferIds || typeof transferIds.forEach !== 'function') return;
    setActiveTransfers((prev) => {
      const next = { ...prev };
      transferIds.forEach((transferId, fileIndex) => {
        const existing = next[transferId];
        if (existing?.status === 'complete' || existing?.status === 'error' || existing?.status === 'pasting') {
          return;
        }
        next[transferId] = {
          name: fileTransferNameOf(files?.[fileIndex]) || existing?.name || translate('session.rdp.defaultFileName'),
          type: 'upload',
          percentage: existing?.percentage || 0,
          status: 'ready'
        };
      });
      return next;
    });
  };

  const markTransferStatus = (transferId, status, extra = {}) => {
    if (transferId == null) return;
    setActiveTransfers((prev) => {
      const existing = prev[transferId];
      if (status === 'complete' && existing?.status === 'error') return prev;
      if (status === 'ready' && (existing?.status === 'complete' || existing?.status === 'error' || existing?.status === 'pasting')) {
        return prev;
      }
      return {
        ...prev,
        [transferId]: {
          name: extra.name || existing?.name || translate('session.rdp.defaultFileName'),
          type: extra.type || existing?.type || 'upload',
          percentage: status === 'complete' ? 100 : (extra.percentage ?? existing?.percentage ?? 0),
          status
        }
      };
    });
    if (status === 'complete' || status === 'error') {
      scheduleTransferDismiss(transferId);
    }
  };

  const showUploadReadyToast = (fileCount) => {
    toastRef.current?.show({
      severity: 'success',
      summary: translate('session.rdp.fileUploaded'),
      detail: fileCount > 1
        ? translate('session.rdp.filesReady', { count: fileCount })
        : translate('session.rdp.readyToPaste'),
      life: 6000
    });
  };

  const disarmFileTransfer = () => {
    isFileTransferArmedRef.current = false;
  };

  const hasActiveFileTransfer = (transfers) => hasFileTransferWork(transfers);

  const syncTransfersAndArm = (next) => {
    if (hasFileTransferWork(next)) {
      isFileTransferArmedRef.current = true;
    } else {
      disarmFileTransfer();
    }
    return next;
  };

  const finishDownloadedFiles = async (copiedPaths, fileNames) => {
    if (!copiedPaths.length || !window.electron?.clipboard?.writeFiles) return;
    downloadedPathsRef.current = copiedPaths;
    await window.electron.clipboard.writeFiles(copiedPaths);
    toastRef.current?.show({
      severity: 'success',
      summary: translate('session.rdp.fileReadyClipboard'),
      detail: translate('session.rdp.copiedLocal', { names: fileNames.join(', ') }),
      life: 5000
    });
  };

  const saveBlobToTempFile = async (fileName, blob, transferId) => {
    const clipboardApi = window.electron?.clipboard;
    if (!clipboardApi) return null;
    if (clipboardApi.beginTempFile && clipboardApi.appendTempFile && blob && typeof blob.slice === 'function') {
      const begin = await clipboardApi.beginTempFile(fileName);
      if (!begin?.success || !begin.filePath) return null;
      for (let offset = 0; offset < blob.size; offset += TEMP_FILE_WRITE_CHUNK) {
        if (!shouldAcceptCompletion(abortedTransferIdsRef.current, transferId)) return null;
        const slice = blob.slice(offset, offset + TEMP_FILE_WRITE_CHUNK);
        const uint8 = new Uint8Array(await slice.arrayBuffer());
        const appended = await clipboardApi.appendTempFile(begin.filePath, uint8);
        if (!appended?.success) return null;
      }
      return begin.filePath;
    }
    if (!clipboardApi.saveTempFile) return null;
    const arrayBuffer = await blob.arrayBuffer();
    const res = await clipboardApi.saveTempFile(fileName, new Uint8Array(arrayBuffer));
    return res?.success ? res.filePath : null;
  };

  const startDownloadById = async (pendingId) => {
    const entry = activeTransfersRef.current[pendingId];
    const provider = fileTransferProviderRef.current;
    if (!entry || entry.status !== 'pending' || !entry.fileInfo || !provider) return;
    let transferId = null;
    try {
      const handle = provider.downloadFile(entry.fileInfo, entry.fileIndex);
      transferId = handle?.transferId;
      if (transferId == null || !shouldAcceptCompletion(abortedTransferIdsRef.current, transferId)) return;
      isFileTransferArmedRef.current = true;
      setActiveTransfers((prev) => activatePendingDownload(prev, pendingId, transferId));
      if (window.electron?.clipboard?.beginTempFile && typeof provider.attachStreamTarget === 'function') {
        const begin = await window.electron.clipboard.beginTempFile(entry.fileInfo.name);
        if (!begin?.success || !begin.filePath) {
          abortProviderDownload(provider, transferId);
          throw new Error(begin?.error || translate('session.rdp.tempFileFailed'));
        }
        provider.attachStreamTarget(transferId, begin.filePath);
      }
      const result = await handle.completion;
      if (!shouldAcceptCompletion(abortedTransferIdsRef.current, transferId)) return;
      let filePath = result?.streamed ? result.filePath : null;
      if (!filePath && result && typeof result.arrayBuffer === 'function') {
        filePath = await saveBlobToTempFile(entry.fileInfo.name, result, transferId);
      }
      if (filePath) {
        downloadedPathsRef.current = [...downloadedPathsRef.current, filePath];
      }
      if (!shouldAcceptCompletion(abortedTransferIdsRef.current, transferId)) return;
      const copiedPaths = downloadedPathsRef.current;
      await finishDownloadedFiles(
        copiedPaths,
        copiedPaths.length > 1
          ? [translate('session.rdp.filesCount', { count: copiedPaths.length })]
          : [entry.name || entry.fileInfo.name]
      );
      setActiveTransfers((prev) => syncTransfersAndArm(removeTransfer(prev, transferId)));
    } catch (dlErr) {
      if (transferId != null && !shouldAcceptCompletion(abortedTransferIdsRef.current, transferId)) return;
      console.warn('[IronRDP FileTransfer] Error descargando archivo:', dlErr);
      if (transferId != null) {
        markTransferStatus(transferId, 'error', { name: entry.name, type: 'download' });
      }
    }
  };

  const startAllPendingDownloads = async () => {
    const ids = listPendingDownloadIds(activeTransfersRef.current);
    for (const id of ids) {
      await startDownloadById(id);
    }
  };

  const cancelTransferById = (id) => {
    if (id == null) return;
    const entry = getTransferEntry(activeTransfersRef.current, id);
    const wasStarted = !!(entry && (entry.status === 'active' || entry.status === 'pasting' || !entry.status));
    const provider = fileTransferProviderRef.current;
    const streamPath = provider?.__nodetermStreamTargets
      && (provider.__nodetermStreamTargets.get(id)
        || provider.__nodetermStreamTargets.get(Number(id))
        || provider.__nodetermStreamTargets.get(String(id)));
    abortProviderDownload(provider, id);
    if (streamPath && window.electron?.clipboard?.deleteTempFile) {
      void window.electron.clipboard.deleteTempFile(streamPath);
    }
    setActiveTransfers((prev) => {
      const next = cancelTransferEntry(prev, id, abortedTransferIdsRef.current);
      return syncTransfersAndArm(next);
    });
    if (wasStarted) {
      toastRef.current?.show({
        severity: 'info',
        summary: translate('session.rdp.transferCancelled'),
        detail: translate('session.rdp.transferCancelledDetail'),
        life: 2500
      });
    }
  };

  const discardAllPendingDownloads = () => {
    setActiveTransfers((prev) => syncTransfersAndArm(discardPendingDownloads(prev)));
  };

  const isDriveEnabled = rdpConfig.enableDrive !== false && (rdpConfig.guacEnableDrive !== false || rdpConfig.redirectFolders !== false || rdpConfig.enableDrive === true);
  const isPrinterEnabled = rdpConfig.redirectPrinters === true;
  const isFullscreen = rdpConfig.fullscreen === true || rdpConfig.resolution === 'fullscreen';

  const alignDesktop = (n) => {
    const base = Math.max(1, Math.floor(n));
    // Alinear a 16 px (múltiplo de macrobloque H.264 16x16 y múltiplo de 4 para RDP bitmap).
    // Evita padding asimétrico en el codificador remoto (ej: 2264 -> 2272 o 1080 -> 1088).
    return (base + 15) & ~15;
  };

  const readDisplayPixelRatio = () => Math.min(
    (typeof window !== 'undefined' && window.devicePixelRatio) || 1,
    2
  );

  // Opción común «Ajuste HiDPI» (bastionLogicalDesktop, default on).
  const isHiDpiAdjustEnabled = () => rdpConfig.bastionLogicalDesktop !== false;

  // MS-RDPEDISP DesktopScaleFactor. El framebuffer sigue en píxeles físicos;
  // este porcentaje hace que Windows agrande la interfaz (100 = 96 DPI).
  // Con HiDPI off → siempre 100 % (resolución nativa).
  const RDP_DESKTOP_SCALES = [100, 125, 150, 175, 200];
  const readDesktopScaleFactor = () => {
    if (!isHiDpiAdjustEnabled()) return 100;
    const raw = Math.round(readDisplayPixelRatio() * 100);
    return RDP_DESKTOP_SCALES.reduce((best, value) => (
      Math.abs(value - raw) < Math.abs(best - raw) ? value : best
    ));
  };

  // Bastión: sin DisplayControl no se anuncia DesktopScaleFactor. Pedir framebuffer
  // físico (×DPR) deja la UI de Windows a 96 DPI diminuta. Usar píxeles CSS.
  const isBastionConfig = () => {
    const user = String(
      (rdpConfig.useBastionWallix && rdpConfig.bastionUser)
        ? rdpConfig.bastionUser
        : (rdpConfig.username || rdpConfig.user || '')
    ).trim();
    const chain = user.split('@').length >= 3
      || user.includes('#')
      || (user.includes('@') && user.includes(':'));
    return !!(
      rdpConfig.useBastionWallix
      || rdpConfig.isBastion
      || rdpConfig.bastionUser
      || rdpConfig.bastionHost
      || rdpConfig.targetServer
      || rdpConfig.targetUser
      || rdpConfig.wallixService
      || chain
    );
  };

  // Directo: siempre × DPR. Bastión + HiDPI on: píxeles CSS (dpr=1). Bastión + HiDPI off: × DPR.
  const measureAutoDesktopSize = () => {
    const el = containerRef.current;
    const cssW = (el && el.clientWidth > 100) ? el.clientWidth : (window.innerWidth || 1600);
    const cssH = (el && el.clientHeight > 100) ? el.clientHeight : (window.innerHeight || 1000);
    const useLogical = isBastionConfig() && isHiDpiAdjustEnabled();
    const dpr = useLogical ? 1 : readDisplayPixelRatio();
    return {
      width: alignDesktop(Math.max(640, Math.floor(cssW * dpr))),
      height: alignDesktop(Math.max(480, Math.floor(cssH * dpr)))
    };
  };

  const clearResizeAckTimer = () => {
    if (resizeAckTimerRef.current) {
      clearTimeout(resizeAckTimerRef.current);
      resizeAckTimerRef.current = null;
    }
  };

  const writeEgfxLine = (entry, bytes) => {
    if (!egfxDiagRef.current.active) return;
    if (!window.electron?.ipcRenderer?.invoke) return;
    const payload = { line: JSON.stringify(entry) };
    if (bytes && bytes.length) payload.bytes = bytes;
    void window.electron.ipcRenderer.invoke('rdp:egfx-journal', payload).catch(() => {});
  };

  const finishEgfxJournal = (end) => {
    if (!egfxDiagRef.current.active || egfxDiagRef.current.wroteSession) return;
    egfxDiagRef.current.wroteSession = true;
    writeEgfxLine({ t: 'session', end });
  };

  const codecFromPduSummary = (pdus) => {
    const num = (name) => {
      const match = String(pdus || '').match(new RegExp(`(?:^|,)${name}:(\\d+)`));
      return match ? Number(match[1]) : 0;
    };
    const h264 = num('avc') + num('a420') + num('a444l') + num('a444c');
    if (h264 > 0) return 'h264';
    if (num('clear') + num('cache') + num('solid') > 0) return 'clear';
    return null;
  };

  const flushEgfxResize = (width, height) => {
    if (!egfxDiagRef.current.active) return;
    let stats = {};
    let bytes = null;
    if (typeof takeEgfxResizeCapture === 'function') {
      try {
        const taken = takeEgfxResizeCapture() || {};
        bytes = taken.bytes || null;
        stats = JSON.parse(taken.stats || '{}');
      } catch (_) { /* noop */ }
    }
    const errors = stats.errors ?? 0;
    const wireCodec = codecFromPduSummary(stats.pdus || '');
    if (wireCodec) {
      egfxDiagRef.current.codec = wireCodec;
      setNegotiatedCodec(wireCodec);
    }
    writeEgfxLine({
      t: 'resize',
      w: width,
      h: height,
      codec: egfxDiagRef.current.codec,
      painted: stats.painted ?? 0,
      anyCodec: stats.anyCodec ?? 0,
      unclean: stats.unclean ?? 0,
      altSign: stats.altSign ?? 0,
      held: stats.held ?? 0,
      errors,
      cacheMiss: stats.cacheMiss ?? 0,
      pdus: stats.pdus || ''
    }, bytes);

    // Soft-fail Progressive deja celdas en negro: un DisplayControl del mismo tamaño
    // fuerza otro ResetGraphics y un repintado completo (una sola vez por ventana).
    const w = Math.round(Number(width) || 0);
    const h = Math.round(Number(height) || 0);
    if (errors > 0 && w > 0 && h > 0 && !resizeRecoveredRef.current) {
      resizeRecoveredRef.current = true;
      requestSessionResize(w, h, { force: true });
    }
  };

  const readResizeSettingMs = (key, fallback, min) => {
    try {
      return Math.max(min, parseInt(localStorage.getItem(key) || String(fallback), 10));
    } catch (_) {
      return fallback;
    }
  };

  const completeResizeInFlight = () => {
    resizeInFlightRef.current = false;
    const pending = pendingResizeRef.current;
    pendingResizeRef.current = null;
    if (!pending) return;
    const last = lastRequestedDesktopRef.current;
    if (
      pending.width === currentDesktopSizeRef.current.width
      && pending.height === currentDesktopSizeRef.current.height
      && pending.scaleFactor === last.scaleFactor
    ) {
      return;
    }
    requestSessionResize(pending.width, pending.height, { scaleFactor: pending.scaleFactor });
  };

  const requestSessionResize = (width, height, opts = {}) => {
    if (!supportsDisplayControlRef.current) return false;
    if (!sessionRef.current?.resize) return false;
    const force = opts.force === true;
    const scaleFactor = Number.isFinite(opts.scaleFactor) ? opts.scaleFactor : readDesktopScaleFactor();
    const last = lastRequestedDesktopRef.current;
    // Sin escala anunciada el escritorio inicial queda al 100 % (96 DPI).
    const announcedScale = last.scaleFactor ?? 100;
    const sameSizeAndScale = width === last.width
      && height === last.height
      && scaleFactor === announcedScale;
    if (!force && sameSizeAndScale && last.width > 0) {
      return false;
    }
    if (resizeInFlightRef.current && !force) {
      pendingResizeRef.current = { width, height, scaleFactor };
      return true;
    }
    lastRequestedDesktopRef.current = { width, height, scaleFactor };
    resizeInFlightRef.current = true;
    if (!force) {
      resizeRecoveredRef.current = false;
    }
    try {
      if (egfxDiagRef.current.active && typeof beginEgfxResizeCapture === 'function') {
        beginEgfxResizeCapture();
      }
      sessionRef.current.resize(width, height, scaleFactor);
    } catch (resizeErr) {
      console.warn('[IronRDP] Error solicitando resize a la sesion:', resizeErr);
      resizeInFlightRef.current = false;
      if (
        lastRequestedDesktopRef.current.width === width
        && lastRequestedDesktopRef.current.height === height
        && lastRequestedDesktopRef.current.scaleFactor === scaleFactor
      ) {
        lastRequestedDesktopRef.current = { width: 0, height: 0 };
      }
      return false;
    }
    clearResizeAckTimer();
    const ackTimeoutMs = readResizeSettingMs('rdp_resize_ack_timeout_ms', 1500, 600);
    resizeAckTimerRef.current = setTimeout(() => {
      resizeAckTimerRef.current = null;
      completeResizeInFlight();
    }, ackTimeoutMs);
    return true;
  };

  // KRDP guarda el tamaño del Client Core Data antes de crear el stream de
  // PipeWire, así que ese tamaño no llega a size(). El puntero hace
  // x / size() * logicalSize y cae fuera hasta que un Monitor Layout
  // renegocia el stream. mstsc lo manda al mostrar o cambiar la ventana;
  // aquí se manda al conectar y se repite una vez, cuando el stream ya existe.
  const announceKrdpLayout = (width, height) => {
    const w = Math.round(Number(width) || 0);
    const h = Math.round(Number(height) || 0);
    if (w <= 0 || h <= 0 || !supportsDisplayControlRef.current) return false;
    if (!sessionRef.current?.resize) {
      krdpInputSyncRef.current = { width: w, height: h };
      return false;
    }
    const prev = krdpLayoutAnnounceRef.current;
    const same = prev.width === w && prev.height === h;
    if (same && prev.count >= 2) return false;
    const sent = requestSessionResize(w, h, { force: true, scaleFactor: 100 });
    if (!sent) {
      krdpInputSyncRef.current = { width: w, height: h };
      return false;
    }
    krdpInputSyncRef.current = null;
    const count = same ? prev.count + 1 : 1;
    krdpLayoutAnnounceRef.current = { width: w, height: h, count };
    if (count < 2) {
      if (krdpLayoutRetryRef.current) clearTimeout(krdpLayoutRetryRef.current);
      krdpLayoutRetryRef.current = setTimeout(() => {
        krdpLayoutRetryRef.current = null;
        const canvas = canvasRef.current;
        announceKrdpLayout(
          canvas?.width > 0 ? canvas.width : w,
          canvas?.height > 0 ? canvas.height : h
        );
      }, 500);
    }
    return true;
  };

  const flushKrdpInputSync = () => {
    const pending = krdpInputSyncRef.current;
    if (!pending) return false;
    return announceKrdpLayout(pending.width, pending.height);
  };

  const refreshLocalClipboardCache = async () => {
    const text = await readLocalClipboardText();
    localClipboardCacheRef.current = typeof text === 'string' ? text : '';
    return localClipboardCacheRef.current;
  };

  // Serializa los envíos CLIPRDR. Dos Format List solapadas (foco de ventana, pegado y
  // petición de IronRDP pueden coincidir) hacen que Wallix aborte la sesión por orden de PDUs.
  // Si la sesión aún no está asignada, el envío queda pendiente y se vacía al conectar.
  const enqueueClipboardSend = (text, reason) => {
    const payload = limitClipboardPayload(text);
    // Evitar reenvíos redundantes en foco de ventana si el texto no ha cambiado o está vacío
    const isRedundantFocus = reason === 'foco de ventana' && (
      payload === lastSentClipboardTextRef.current ||
      (!payload && !lastSentClipboardTextRef.current)
    );
    if (isRedundantFocus) {
      return clipboardChainRef.current;
    }

    const deliver = async () => {
      const session = sessionRef.current;
      if (!session) {
        pendingClipboardSendRef.current = { text: payload, reason };
        recordClipboardAction(`Format List pendiente (${reason})`, `${payload.length} chars`);
        return;
      }
      try {
        await sendClipboardToSession(session, payload);
        lastSentClipboardTextRef.current = payload;
        recordClipboardAction(`Format List enviada (${reason})`, `${payload.length} chars`);
        if (isRdpDebugEnabled()) {
          console.log(`📋 [IronRDP Clipboard] Format List enviada (${reason}, ${payload.length} chars)`);
        }
      } catch (err) {
        recordClipboardAction(`Error enviando Format List (${reason})`, err?.message || String(err));
        console.warn(`⚠️ [IronRDP Clipboard] Error enviando Format List (${reason}):`, err);
        markClipboardUnhealthy(err?.message || String(err) || 'format_list');
      }
    };
    clipboardChainRef.current = clipboardChainRef.current.then(deliver, deliver);
    return clipboardChainRef.current;
  };

  const flushPendingClipboardSend = () => {
    const pending = pendingClipboardSendRef.current;
    if (!pending) return;
    pendingClipboardSendRef.current = null;
    enqueueClipboardSend(pending.text, `${pending.reason}-diferido`);
  };

  const calculateInitialDimensions = () => {
    if (isFullscreen || (rdpConfig.autoResize !== false)) {
      return measureAutoDesktopSize();
    }

    const parsed = parseResolutionValue(rdpConfig.resolution);
    if (parsed) {
      return {
        width: alignDesktop(parsed.width),
        height: alignDesktop(parsed.height)
      };
    }
    if (rdpConfig.width && rdpConfig.height) {
      return {
        width: alignDesktop(parseInt(rdpConfig.width, 10)),
        height: alignDesktop(parseInt(rdpConfig.height, 10))
      };
    }
    return {
      width: 1600,
      height: 1000
    };
  };

  const [desktopDimensions, setDesktopDimensions] = useState(() => calculateInitialDimensions());

  // Métodos expuestos al componente padre
  useImperativeHandle(ref, () => ({
    fit: () => {
      setIsAutoResize(true);
      if (canvasRef.current) {
        canvasRef.current.focus();
      }
    },
    focus: () => {
      canvasRef.current?.focus();
    },
    disconnect: () => {
      notifyUserClose();
      releaseSessionMediaRef.current();
    },
    reconnect: () => {
      handleReconnect();
    }
  }));

  const handleReconnect = () => {
    if (sessionRef.current) {
      notifyUserClose();
      try { sessionRef.current.shutdown(); } catch (_) {}
      sessionRef.current = null;
    }
    if (fileTransferProviderRef.current) {
      try { fileTransferProviderRef.current.dispose(); } catch (_) {}
      fileTransferProviderRef.current = null;
    }
    if (canvasRef.current) {
      try {
        const ctx = getOptimized2dContext(canvasRef.current);
        if (ctx) {
          ctx.fillStyle = '#141821';
          ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        }
      } catch (_) {}
    }
    hasEverConnectedRef.current = false;
    gfxAvcModeRef.current = normalizeIronRdpGraphics(rdpConfig.ironRdpGraphics) === 'progressive'
      ? 'off'
      : 'full';
    lastBackendReasonRef.current = null;
    clipboardFailedRef.current = false;
    clipboardUnhealthyToastShownRef.current = false;
    hostFileClipUnavailableRef.current = false;
    filePathAsTextToastShownRef.current = false;
    userClosingRef.current = false;
    clearTransferDismissTimers();
    uploadFailedIdsRef.current.clear();
    abortedTransferIdsRef.current.clear();
    downloadedPathsRef.current = [];
    isFileTransferArmedRef.current = false;
    setActiveTransfers({});
    setDisconnectDetails(null);
    setErrorMessage('');
    setReconnectTrigger(prev => prev + 1);
  };

  const handleCloseTab = () => {
    if (sessionRef.current) {
      notifyUserClose();
      try { sessionRef.current.shutdown(); } catch (_) {}
      sessionRef.current = null;
    }
    if (fileTransferProviderRef.current) {
      try { fileTransferProviderRef.current.dispose(); } catch (_) {}
      fileTransferProviderRef.current = null;
    }
    if (typeof onClose === 'function') {
      onClose();
      return;
    }
    window.dispatchEvent(new CustomEvent('close-tab', {
      detail: { tabKey: tabId }
    }));
  };

  // Escuchar evento de desconexión y telemetría de canales enviados por el bridge de Node.js
  useEffect(() => {
    if (!window.electron?.ipcRenderer) return;

    const handleSessionClosed = (payload) => {
      const data = payload && typeof payload === 'object' ? payload : null;
      if (data && data.tokenId && data.tokenId === currentTokenIdRef.current) {
        lastBackendReasonRef.current = data.reason;
        const clipFailed = data.clipboardFailed === true || clipboardFailedRef.current;

        if (clipFailed) {
          console.warn('📡 [IronRDP Tab] Fallo de clipboard al cerrar:', data.reason);
          dumpBridgeTraces('Trazas del bridge previas al corte de conexion:');
          dumpClipboardHistory('Historial de portapapeles previo al corte:');
        } else if (isRdpDebugEnabled()) {
          console.log('📡 [IronRDP Tab] Recibido rdp:native-session-closed del bridge:', data.reason);
          dumpBridgeTraces('Trazas del bridge previas al corte de conexion:');
          dumpClipboardHistory('Historial de portapapeles previo al corte:');
        }

        // Si la sesión WASM aún no terminó de procesar el cierre del socket, ordenar shutdown
        if (sessionRef.current) {
          try { sessionRef.current.shutdown(); } catch (_) {}
        }
      }
    };

    const handleDiagnosticLog = (payload) => {
      const data = payload && typeof payload === 'object' ? payload : null;
      if (data && data.message) {
        const ts = new Date().toISOString().slice(11, 19);
        const entry = `[${ts}] [${data.category || 'general'}] ${data.message}`;
        bridgeTraceBufferRef.current.push(entry);
        if (bridgeTraceBufferRef.current.length > 40) {
          bridgeTraceBufferRef.current.shift();
        }
        if (isRdpDebugEnabled()) {
          console.log(`🔬 [RDP Bridge Trace] ${data.message}`);
        }
      }
    };

    const handleClipboardUnhealthy = (payload) => {
      const data = payload && typeof payload === 'object' ? payload : null;
      if (!data || data.tokenId !== currentTokenIdRef.current) return;
      markClipboardUnhealthy(data.reason || 'unknown');
    };

    const handleClipboardFileclipStatus = (payload) => {
      const data = payload && typeof payload === 'object' ? payload : null;
      if (!data || data.tokenId !== currentTokenIdRef.current) return;
      hostFileClipUnavailableRef.current = data.available === false;
      if (isRdpDebugEnabled()) {
        console.warn(
          `📋 [IronRDP Clipboard] file-clip host: available=${data.available !== false}` +
          ` flags=0x${((data.generalFlags || 0) >>> 0).toString(16)} (${data.reason || ''})`
        );
      }
    };

    let udpPayloadCount = 0;
    const handleUdpPayload = (payload) => {
      const gfxSessionId = gfxSessionIdRef.current;
      if (!gfxSessionId || typeof pushUdpPayload !== 'function' || !payload) return;
      let body = payload;
      if (payload && typeof payload === 'object' && !ArrayBuffer.isView(payload) && payload.tokenId) {
        if (payload.tokenId !== currentTokenIdRef.current) return;
        body = payload.bytes ?? payload.payload ?? payload.data;
      } else if (!udpOwnedRef.current) {
        return;
      }
      const bytes = body instanceof Uint8Array
        ? body
        : (body?.type === 'Buffer' && Array.isArray(body.data)
          ? new Uint8Array(body.data)
          : new Uint8Array(body || []));
      if (bytes.length === 0) return;
      udpPayloadCount += 1;
      if (udpPayloadCount === 1 || udpPayloadCount === 20) {
        writeEgfxLine({ t: 'udp-data', n: udpPayloadCount, bytes: bytes.length });
      }
      pushUdpPayload(gfxSessionId, bytes);
    };

    window.electron.ipcRenderer.on('rdp:native-session-closed', handleSessionClosed);
    window.electron.ipcRenderer.on('rdp:diagnostic-log', handleDiagnosticLog);
    window.electron.ipcRenderer.on('rdp:clipboard-unhealthy', handleClipboardUnhealthy);
    window.electron.ipcRenderer.on('rdp:clipboard-fileclip-status', handleClipboardFileclipStatus);
    window.electron.ipcRenderer.on('rdp:udp-payload', handleUdpPayload);
    return () => {
      window.electron.ipcRenderer.removeListener('rdp:native-session-closed', handleSessionClosed);
      window.electron.ipcRenderer.removeListener('rdp:diagnostic-log', handleDiagnosticLog);
      window.electron.ipcRenderer.removeListener('rdp:clipboard-unhealthy', handleClipboardUnhealthy);
      window.electron.ipcRenderer.removeListener('rdp:clipboard-fileclip-status', handleClipboardFileclipStatus);
      window.electron.ipcRenderer.removeListener('rdp:udp-payload', handleUdpPayload);
    };
  }, []);

  useEffect(() => {
    const gfxSessionId = allocGfxSessionId();
    gfxSessionIdRef.current = gfxSessionId;
    udpOwnedRef.current = false;
    let isMounted = true;
    let aborted = false;
    let currentSession = null;
    let currentFileTransferProvider = null;
    let disposeCanvasProbe = null;
    let webCodecsDecoder = null;
    let h264Presenter = null;
    let h264StatsTimer = null;
    const isAborted = () => aborted || !isMounted;

    const releaseSessionMedia = () => {
      if (h264StatsTimer) {
        clearInterval(h264StatsTimer);
        h264StatsTimer = null;
      }
      if (webCodecsDecoder) {
        try { webCodecsDecoder.close(); } catch (_) {}
        webCodecsDecoder = null;
      }
      if (h264Presenter) {
        try { h264Presenter.dispose(); } catch (_) {}
        h264Presenter = null;
      }
      const session = sessionRef.current;
      sessionRef.current = null;
      if (session) {
        try { session.shutdown(); } catch (_) {}
      }
      const canvas = canvasRef.current;
      if (canvas && (canvas.width > 1 || canvas.height > 1)) {
        try {
          canvas.width = 1;
          canvas.height = 1;
        } catch (_) {}
      }
      lastCursorDataUrlRef.current = '';
      if (cursorImageRef.current) {
        try { cursorImageRef.current.src = ''; } catch (_) {}
        cursorImageRef.current = null;
      }
    };
    releaseSessionMediaRef.current = releaseSessionMedia;

    const beginGfxAvcFallback = (reason) => {
      if (isAborted() || userClosingRef.current || gfxFallbackPendingRef.current) return;
      const next = gfxAvcModeRef.current === 'full'
        ? 'avc420'
        : gfxAvcModeRef.current === 'avc420'
          ? 'off'
          : null;
      if (!next) return;
      gfxAvcModeRef.current = next;
      gfxFallbackPendingRef.current = true;
      writeEgfxLine({ t: 'gfx-fallback', reason, mode: next });
      console.warn(`⚠️ [IronRDP EGFX] 0x112f → reintento ${next === 'avc420' ? 'solo AVC420' : 'sin H.264'}`);
      setConnectionState('connecting');
      setReconnectTrigger((n) => n + 1);
    };

    const abandonSession = (session) => {
      if (!session) return;
      try { session.shutdown(); } catch (_) {}
      if (sessionRef.current === session) {
        sessionRef.current = null;
      }
    };

    const handleSessionEnded = (rawReason, err) => {
      if (!isMounted) return;
      if (gfxFallbackPendingRef.current) return;
      const reasonText = rawReason || (err ? extractErrorMessage(err) : '');
      if (
        !userClosingRef.current
        && gfxAvcModeRef.current !== 'off'
        && isGraphicsSubsystemFailure(reasonText)
      ) {
        writeEgfxLine({ t: 'gfx-fail', reason: '0x112f' });
        abandonSession(sessionRef.current);
        beginGfxAvcFallback('0x112f');
        return;
      }
      releaseSessionMedia();

      const wasConnected = hasEverConnectedRef.current;
      const backendReason = lastBackendReasonRef.current;
      const details = mapTerminationReason(rawReason, backendReason, wasConnected, err);

      details.rawReason = rawReason || (err ? extractErrorMessage(err) : (backendReason || translate('session.rdp.normalDisconnect')));
      details.timestamp = new Date().toLocaleTimeString();

      abortedTransferIdsRef.current.clear();
      downloadedPathsRef.current = [];
      setActiveTransfers({});
      disarmFileTransfer();

      setDisconnectDetails(details);
      if (wasConnected || details.category !== 'CONNECT_ERROR') {
        setConnectionState('disconnected');
      } else {
        setConnectionState('error');
        setErrorMessage(details.description || details.rawReason);
      }
    };

    const startRdpSession = async () => {
      try {
        userClosingRef.current = false;
        setConnectionState('connecting');
        setErrorMessage('');
        setDisconnectDetails(null);

        if (!window.electron || !window.electron.ipcRenderer) {
          throw new Error(translate('session.rdp.ipcUnavailable'));
        }

        // Origen de tiempos del renderer (incluye WASM init si no se precargo en idle).
        const timelineStartedAt = performance.now();
        rdpTimelineStartedAt = timelineStartedAt;
        loggedFirstClipboardPaste = false;

        // 1. WASM IronRDP (no-op si preloadHeavyTabChunks ya lo compilo en idle)
        await ensureIronRdpInitialized('warn');
        if (isRdpDebugEnabled()) {
          console.log(`⏱️ [RDP Timeline renderer +${Math.round(performance.now() - timelineStartedAt)}ms] initIronRdp listo`);
        }
        if (isAborted()) return;
        if (typeof setEgfxAvcThinClient === 'function') {
          setEgfxAvcThinClient(gfxSessionId, false);
        }
        if (typeof setUdpOpenCallback === 'function') {
          setUdpOpenCallback(gfxSessionId, async (destination, requestId, cookie) => {
            const text = String(destination || '');
            const colon = text.lastIndexOf(':');
            const host = colon > 0 ? text.slice(0, colon) : text;
            const port = colon > 0 ? Number(text.slice(colon + 1)) || 3389 : 3389;
            const raw = cookie instanceof Uint8Array ? cookie : new Uint8Array(cookie || []);
            let binary = '';
            for (let i = 0; i < raw.length; i += 1) binary += String.fromCharCode(raw[i]);
            const result = await window.electron.ipcRenderer.invoke('rdp:udp-open', {
              host,
              port,
              serverName: host,
              requestId,
              cookie: btoa(binary)
            });
            writeEgfxLine({ t: 'udp', ok: !!result?.ok, error: result?.error || '' });
            if (isRdpDebugEnabled() || !result?.ok) {
              console.log(result?.ok
                ? `🛰️ [IronRDP UDP] Canal fiable abierto hacia ${host}:${port}`
                : `⚠️ [IronRDP UDP] Sin canal (${result?.error || 'rechazado'}); la sesion sigue por TCP`);
            }
            if (result?.ok) udpOwnedRef.current = true;
            return !!result?.ok;
          });
        }
        if (typeof setUdpSendCallback === 'function') {
          setUdpSendCallback(gfxSessionId, (payload) => {
            window.electron.ipcRenderer.send('rdp:udp-send', {
              tokenId: currentTokenIdRef.current,
              gfxSessionId,
              payload
            });
          });
        }
        gfxFallbackPendingRef.current = false;
        // Journal EGFX a disco solo con DEBUG (active se reafirma al elegir egfx/bitmap).
        egfxDiagRef.current = {
          active: isRdpDebugEnabled(),
          codec: egfxDiagRef.current.codec || 'bitmap',
          wroteSession: false
        };
        writeEgfxLine({ t: 'gfx-advertise', mode: 'v106-dwm' });

        // 2. Obtener dimensiones calculadas según configuración (autoResize vs resolución fija)
        const dims = calculateInitialDimensions();
        const width = dims.width;
        const height = dims.height;

        currentDesktopSizeRef.current = { width, height };
        lastRequestedDesktopRef.current = { width, height };
        pointerSpaceRef.current = { width, height };
        krdpInputSyncRef.current = null;
        krdpLayoutAnnounceRef.current = { width: 0, height: 0, count: 0 };
        if (krdpLayoutRetryRef.current) {
          clearTimeout(krdpLayoutRetryRef.current);
          krdpLayoutRetryRef.current = null;
        }
        setDesktopDimensions({ width, height });

        if (canvasRef.current) {
          canvasRef.current.width = width;
          canvasRef.current.height = height;
        }

        // rdp-flags.json = defaults de producto. Solo respetar localStorage/__NODETERM_*
        // si hay A/B activo (__NODETERM_RDP_AB_MODE__). Sin A/B, el fichero pisa residuos
        // del A/B (p.ej. WEBCODECS=0 pegado en LS → Progressive eterno).
        try {
          const diag = await window.electron.ipcRenderer.invoke('rdp:get-diag-flags');
          const flags = diag?.flags || {};
          const abMode = typeof window !== 'undefined' ? window.__NODETERM_RDP_AB_MODE__ : null;
          const lsGet = (k) => {
            try { return window.localStorage?.getItem(k); } catch (_) { return null; }
          };
          const lsSet = (k, v) => {
            try { localStorage.setItem(k, v); } catch (_) { /* noop */ }
          };
          if (abMode == null) {
            if (flags.NODETERM_RDP_DEBUG === '1') {
              window.__NODETERM_RDP_DEBUG__ = true;
              lsSet('NODETERM_RDP_DEBUG', '1');
            } else if (flags.NODETERM_RDP_DEBUG === '0') {
              window.__NODETERM_RDP_DEBUG__ = false;
              lsSet('NODETERM_RDP_DEBUG', '0');
            }
            if (flags.NODETERM_RDP_WEBCODECS === '0') {
              window.__NODETERM_RDP_WEBCODECS__ = false;
              lsSet('NODETERM_RDP_WEBCODECS', '0');
            } else if (flags.NODETERM_RDP_WEBCODECS === '1') {
              window.__NODETERM_RDP_WEBCODECS__ = true;
              lsSet('NODETERM_RDP_WEBCODECS', '1');
            }
            if (flags.NODETERM_RDP_EGFX === '0') {
              window.__NODETERM_RDP_EGFX__ = false;
              lsSet('NODETERM_RDP_EGFX', '0');
            } else if (flags.NODETERM_RDP_EGFX === '1') {
              window.__NODETERM_RDP_EGFX__ = true;
              lsSet('NODETERM_RDP_EGFX', '1');
            }
          }
          if (isRdpDebugEnabled()) {
            console.info(
              `[IronRDP] flags file wc=${flags.NODETERM_RDP_WEBCODECS} egfx=${flags.NODETERM_RDP_EGFX}` +
              ` ls.wc=${lsGet('NODETERM_RDP_WEBCODECS')} win.wc=${String(window.__NODETERM_RDP_WEBCODECS__)}` +
              (abMode ? ` ab=${abMode}` : '')
            );
          }
        } catch (_) { /* noop */ }

        const configPayload = {
          ...rdpConfig,
          width,
          height,
          // mstsc deja la composición encendida. El formulario la manda en false
          // y el puente borra el bit 0x100; sin ese bit el host pinta ClearCodec.
          enableDesktopComposition: true,
          guacEnableDesktopComposition: true,
          // Activa logs verbose del bridge si el usuario puso debug en DevTools.
          // Las métricas [Bridge Perf] en bastión salen siempre en la consola del proceso main.
          rdpDebug: isRdpDebugEnabled()
        };

        // 3. Crear token y endpoint para el proxy nativo TCP-a-WebSocket en Node.js (Sin guacd/WSL/Docker)
        const tokenResponse = await window.electron.ipcRenderer.invoke('rdp:create-native-bridge-token', configPayload);

        if (!tokenResponse || !tokenResponse.success || !tokenResponse.wsUrl) {
          throw new Error(tokenResponse?.error || translate('session.rdp.nativeBridgeFailed'));
        }

        currentTokenIdRef.current = tokenResponse.tokenId;

        if (isAborted()) return;

        // 4. Construir la sesión de IronRDP WebAssembly
        let rawUser = (rdpConfig.useBastionWallix && rdpConfig.bastionUser)
          ? rdpConfig.bastionUser
          : (rdpConfig.username || rdpConfig.user || '');
        let usernameStr = String(rawUser || '').trim();
        let domainStr = String(rdpConfig.domain || rdpConfig.serverDomain || '').trim();
        const destinationStr = `${rdpConfig.hostname || rdpConfig.server}:${rdpConfig.port || 3389}`;

        // Formato usuario Wallix / Bastión PAM:
        // - Modo 2 (Cadena Wallix/CyberArk): si ya viene con cadena (ej: rt01119@default@Fortigate_JC:APP:rt01119)
        //   o si tiene targetServer especificado para construirla.
        // - Modo 1 (Conexión a bastión / pasarela PAM): marcado con useBastionWallix o campos de bastión.
        const isBastionChain = usernameStr.split('@').length >= 3 || usernameStr.includes('#') || (usernameStr.includes('@') && usernameStr.includes(':'));
        const isBastionSession = !!(
          rdpConfig.useBastionWallix ||
          rdpConfig.isBastion ||
          rdpConfig.bastionUser ||
          rdpConfig.bastionHost ||
          rdpConfig.targetServer ||
          rdpConfig.targetUser ||
          rdpConfig.wallixService ||
          isBastionChain
        );
        if (isBastionSession) {
          // Si tiene targetServer y el usuario aún no está formateado como cadena, construir la cadena Wallix
          if (!usernameStr.includes('@') && !usernameStr.includes(':')) {
            const tServer = rdpConfig.targetServer || rdpConfig.targetHost || '';
            const tUser = rdpConfig.targetUser || usernameStr;
            const wDomain = rdpConfig.wallixDomain || 'default';
            const wService = rdpConfig.wallixService || 'APP';
            if (tServer) {
              usernameStr = `${usernameStr}@${wDomain}@${tServer}:${wService}:${tUser}`;
            }
          }
          // En modo directo (sin tServer) o si ya es cadena completa, mantener usernameStr intacto
        } else if (!domainStr && usernameStr.includes('\\')) {
          const parts = usernameStr.split('\\');
          domainStr = parts[0];
          usernameStr = parts[1];
        } else if (usernameStr.includes('@')) {
          const emailParts = usernameStr.split('@');
          const emailPrefix = emailParts[0];
          const emailDomain = emailParts[1].toLowerCase();

          const isPublicMicrosoftEmail = ['outlook.', 'hotmail.', 'live.', 'msn.'].some(d => emailDomain.includes(d));

          if (isPublicMicrosoftEmail && !domainStr) {
            usernameStr = emailPrefix.substring(0, Math.min(5, emailPrefix.length));
          } else if (!domainStr) {
            domainStr = emailParts[1];
            usernameStr = emailPrefix;
          }
        }

        // CredSSP: security explicita, o con "any" el selectedProtocol del preflight X.224 (sin mirar hostname)
        const selectedProtocol = (typeof tokenResponse.selectedProtocol === 'number')
          ? tokenResponse.selectedProtocol
          : null;
        const useCredssp = resolveCredsspPolicy(rdpConfig.security, selectedProtocol);

        const passwordStr = String(rdpConfig.password || '');
        const proxyAddressStr = String(tokenResponse.wsUrl || '');
        const authTokenStr = String(tokenResponse.tokenId || '');

        const isClipboardEnabled = rdpConfig.redirectClipboard !== false;
        const needsCliprdr = isClipboardEnabled || isDriveEnabled;

        const builder = new Backend.SessionBuilder()
          .username(usernameStr)
          .password(passwordStr)
          .destination(destinationStr)
          .proxyAddress(proxyAddressStr)
          .authToken(authTokenStr)
          .desktopSize(new Backend.DesktopSize(width, height))
          .setCursorStyleCallback((cursorKind, cursorData, hotspotX, hotspotY) => {
            // Alineado con @devolutions/iron-remote-desktop: kinds default|hidden|url.
            // Dedupe + cache Image: al arrastrar ventanas el servidor reenvía el mismo
            // bitmap; evitar new Image()/style writes reduce jank.
            const hX = cursorKind === 'url' ? Math.round(hotspotX ?? 0) : 0;
            const hY = cursorKind === 'url' ? Math.round(hotspotY ?? 0) : 0;
            if (
              cursorKind === lastCursorKindRef.current &&
              (cursorKind !== 'url' || (
                hX === lastCursorHotspotRef.current.x &&
                hY === lastCursorHotspotRef.current.y &&
                cursorData === lastCursorDataUrlRef.current
              ))
            ) {
              return;
            }

            let cssStyle;
            switch (cursorKind) {
              case 'hidden':
              case 'none':
                cssStyle = 'none';
                break;
              case 'default':
                cssStyle = 'default';
                break;
              case 'url': {
                if (cursorData == null || hotspotX == null || hotspotY == null) {
                  console.error('[IronRDP] Parámetros de cursor custom inválidos.');
                  return;
                }
                if (cursorData !== lastCursorDataUrlRef.current) {
                  const image = cursorImageRef.current || (cursorImageRef.current = new Image());
                  image.src = cursorData;
                  lastCursorDataUrlRef.current = cursorData;
                }
                cssStyle = `url(${cursorData}) ${hX} ${hY}, default`;
                break;
              }
              default:
                console.error(`[IronRDP] Estilo de cursor no soportado: ${cursorKind}.`);
                return;
            }
            lastCursorKindRef.current = cursorKind;
            lastCursorHotspotRef.current = { x: hX, y: hY };
            if (cursorKind !== 'url') {
              lastCursorDataUrlRef.current = '';
            }
            lastCursorStyleRef.current = cssStyle;
            if (canvasRef.current) {
              canvasRef.current.style.cursor = cssStyle;
            }
          })
          .setCursorStyleCallbackContext({})
          .canvasResizedCallback((w, h) => {
            if (w && h) {
              clearResizeAckTimer();
              if (canvasRef.current) {
                const canvas = canvasRef.current;
                if (canvas.width !== w || canvas.height !== h) {
                  const snap = document.createElement('canvas');
                  snap.width = canvas.width;
                  snap.height = canvas.height;
                  if (canvas.width > 0 && canvas.height > 0) {
                    snap.getContext('2d')?.drawImage(canvas, 0, 0);
                  }
                  canvas.width = w;
                  canvas.height = h;
                  if (snap.width > 0 && snap.height > 0) {
                    canvas.getContext('2d')?.drawImage(snap, 0, 0, w, h);
                  }
                }
                canvas.style.cursor = lastCursorStyleRef.current;
              }
              currentDesktopSizeRef.current = { width: w, height: h };
              pointerSpaceRef.current = { width: w, height: h };
              lastRequestedDesktopRef.current = {
                width: w,
                height: h,
                scaleFactor: lastRequestedDesktopRef.current.scaleFactor
              };
              setDesktopDimensions({ width: w, height: h });
              updateCanvasRectRef.current?.();
            }
          })
          .extension(enableCredssp(useCredssp));

        // DisplayControl en conexiones directas. KRDP negocia TLS (0x01) o NLA.
        // En bastiones y RDP clásico (0x00) el proxy no contesta el canal y cuelga el salto.
        const isRawRdp = selectedProtocol === 0x00;
        const supportsDisplayControl = !isBastionSession && !isRawRdp && (useCredssp || selectedProtocol === 0x01);
        supportsDisplayControlRef.current = supportsDisplayControl;
        setSupportsDisplayControl(supportsDisplayControl);

        if (supportsDisplayControl) {
          builder.extension(displayControl(true));
        }

        // EGFX: preferencia de conexión (ironRdpGraphics) manda.
        // progressive = EGFX sin AVC (KRDP tecleo); egfx = H.264; bitmap = clásico.
        // A/B/localStorage solo aplica si la conexión está en Moderno (egfx) y no hay
        // preferencia explícita progressive/bitmap.
        const graphicsMode = normalizeIronRdpGraphics(rdpConfig.ironRdpGraphics);
        let egfxEnabled = isIronRdpEgfxEnabled(graphicsMode);
        const preferProgressive = graphicsMode === 'progressive';
        try {
          if (typeof window !== 'undefined' && graphicsMode === 'egfx') {
            if (window.__NODETERM_RDP_EGFX__ === false
                || window.localStorage?.getItem('NODETERM_RDP_EGFX') === '0') {
              egfxEnabled = false;
            } else if (!egfxEnabled && (
              window.__NODETERM_RDP_EGFX__ === true
              || window.localStorage?.getItem('NODETERM_RDP_EGFX') === '1'
            )) {
              egfxEnabled = true;
            }
          }
        } catch (_) { /* noop */ }

        const avcMode = gfxAvcModeRef.current;
        const useWebCodecs = egfxEnabled
          && !preferProgressive
          && avcMode !== 'off'
          && isWebCodecsH264Enabled()
          && typeof avc420Webcodecs === 'function'
          && typeof setAvc420WebcodecsCallback === 'function'
          && typeof applyEgfxRgba === 'function'
          && isWebCodecsH264Available();

        if (egfxEnabled && typeof egfx === 'function') {
          builder.extension(egfx(true));
          egfxDiagRef.current = {
            active: isRdpDebugEnabled(),
            codec: useWebCodecs ? 'h264' : 'progressive',
            wroteSession: false
          };
          setNegotiatedCodec(useWebCodecs ? 'h264' : 'progressive');
          if (isRdpDebugEnabled()) {
            console.info(
              `[IronRDP] graphics=${useWebCodecs ? 'EGFX·H.264' : 'EGFX·Progressive'}` +
              (typeof window !== 'undefined' && window.__NODETERM_RDP_AB_MODE__
                ? ` ab=${window.__NODETERM_RDP_AB_MODE__}`
                : '')
            );
          }
          if (typeof setEgfxCapsCallback === 'function') {
            setEgfxCapsCallback(gfxSessionId, (version, avc420, avc444) => {
              writeEgfxLine({
                t: 'caps',
                v: String(version || ''),
                avc420: !!avc420,
                avc444: !!avc444,
                mode: 'v106-dwm'
              });
            });
          }
          if (typeof setEgfxResetCallback === 'function') {
            setEgfxResetCallback(gfxSessionId, (width, height) => {
              const w = Math.round(Number(width) || 0);
              const h = Math.round(Number(height) || 0);
              if (w > 0 && h > 0) {
                currentDesktopSizeRef.current = { width: w, height: h };
                pointerSpaceRef.current = { width: w, height: h };
                lastRequestedDesktopRef.current = {
                  width: w,
                  height: h,
                  scaleFactor: lastRequestedDesktopRef.current.scaleFactor
                };
                setDesktopDimensions({ width: w, height: h });
                queueMicrotask(() => updateCanvasRectRef.current?.());
                // Aunque coincida con lo negociado: el stream de KRDP aún no existía
                // cuando se aplicó el Client Core Data. El layout tiene que repetirse ya.
                announceKrdpLayout(w, h);
              }
              clearResizeAckTimer();
              completeResizeInFlight();
              if (egfxResizeFlushRef.current) clearTimeout(egfxResizeFlushRef.current);
              egfxResizeFlushRef.current = setTimeout(() => {
                egfxResizeFlushRef.current = null;
                flushEgfxResize(width, height);
              }, 800);
            });
          }
        } else {
          egfxDiagRef.current = {
            active: isRdpDebugEnabled(),
            codec: 'bitmap',
            wroteSession: false
          };
          setNegotiatedCodec('bitmap');
          if (isRdpDebugEnabled()) {
            console.info(
              `[IronRDP] graphics=Bitmap` +
              (typeof window !== 'undefined' && window.__NODETERM_RDP_AB_MODE__
                ? ` ab=${window.__NODETERM_RDP_AB_MODE__}`
                : '')
            );
          }
          writeEgfxLine({ t: 'codec', chosen: 'bitmap' });
        }

        if (egfxEnabled && avcMode !== 'full') {
          writeEgfxLine({ t: 'codec', chosen: avcMode === 'avc420' ? 'avc420-only' : 'no-avc-fallback' });
          if (isRdpDebugEnabled()) {
            console.log(`ℹ️ [IronRDP EGFX] Reintento gráfico: ${avcMode}`);
          }
        }
        if (useWebCodecs) {
          try {
            h264Presenter = createH264GpuPresenter({
              get2dContext: () => getOptimized2dContext(canvasRef.current)
            });
            webCodecsDecoder = createRdpWebCodecsDecoder({
              applyRgba: (epoch, surfaceId, left, top, right, bottom, rgba) => {
                applyEgfxRgba(gfxSessionId, epoch, surfaceId, left, top, right, bottom, rgba);
              },
              presentFrame: (frame, regions) => h264Presenter.present(frame, regions),
              presentChromaRgba: (left, top, width, height, rgba) => {
                const ctx = getOptimized2dContext(canvasRef.current);
                if (!ctx || !rgba || width <= 0 || height <= 0) return;
                const expected = width * height * 4;
                if (rgba.length < expected) return;
                const pixels = rgba instanceof Uint8ClampedArray && rgba.length === expected
                  ? rgba
                  : new Uint8ClampedArray(rgba.subarray(0, expected));
                ctx.putImageData(new ImageData(pixels, width, height), left, top);
              },
              // Sin esto, con AVC_THIN_CLIENT el ACK queda aplazado y Windows congela la sesion.
              onFrameSettled: (count) => {
                if (typeof acknowledgeEgfxPresented === 'function') {
                  acknowledgeEgfxPresented(gfxSessionId, count || 1);
                }
              },
              onError: (err) => {
                if (isRdpDebugEnabled()) {
                  console.warn('[IronRDP WebCodecs]', err?.message || err);
                }
              }
            });
            // Contadores en el borde WASM→JS (antes de push): si wireChroma=0,
            // el residual AVC444 no llega al decoder (servidor o trait Rust).
            let wireSamples = 0;
            setAvc420WebcodecsCallback(gfxSessionId, (data, surfaceId, left, top, right, bottom, rects, epoch, display) => {
              if (wireSamples < 6) {
                wireSamples += 1;
                writeEgfxLine({
                  t: 'h264wire',
                  n: wireSamples,
                  display,
                  len: data?.byteLength || data?.length || 0,
                  surfaceId: surfaceId | 0
                });
              }
              webCodecsDecoder.push(data, surfaceId, left, top, right, bottom, rects, epoch, display);
            });
            builder.extension(avc420Webcodecs(true));
            if (avcMode === 'avc420' && typeof avc420Only === 'function') {
              builder.extension(avc420Only(true));
            }
            // Diagnóstico lag teclado: cola/paint H.264 cada 2s con NODETERM_RDP_DEBUG=1.
            if (isRdpDebugEnabled() && !h264StatsTimer) {
              h264StatsTimer = setInterval(() => {
                if (!webCodecsDecoder || typeof webCodecsDecoder.getStats !== 'function') return;
                try {
                  const s = webCodecsDecoder.getStats();
                  if (!s.lumaPushed && !s.chromaPushed && !s.paint420 && !s.paint444) return;
                  console.log(
                    `[IronRDP H264] luma=${s.lumaPushed} chroma=${s.chromaPushed}` +
                    ` paint420=${s.paint420} paint444=${s.paint444}` +
                    ` dropChroma=${s.chromaDropped} q=${s.queueNow}/${s.maxQueueDepth}` +
                    ` mergeAvg=${(s.mergeMsAvg || 0).toFixed(1)}ms`
                  );
                } catch (_) { /* noop */ }
              }, 2000);
            }
          } catch (wcErr) {
            if (isRdpDebugEnabled()) {
              console.warn('[IronRDP] WebCodecs no disponible, fallback ClearCodec/RFX:', wcErr.message);
            }
            try { setAvc420WebcodecsCallback(gfxSessionId, null); } catch (_) { /* noop */ }
            webCodecsDecoder = null;
          }
        }

        // RDPSND audio (MS-RDPEA): PCM → Web Audio. Opt-in explícito (no abre DynVC solo).
        // Con EGFX/DisplayControl ya hay drdynvc → WASM también acepta AUDIO_PLAYBACK_DVC.
        const audioEnabled = rdpConfig.redirectAudio === true
          && typeof rdpsndAudio === 'function'
          && typeof setRdpsndWaveCallback === 'function';
        if (audioEnabled) {
          try {
            if (webAudioPlayerRef.current) {
              try { webAudioPlayerRef.current.close(); } catch (_) { /* noop */ }
            }
            // Soft rebase si la cola crece; hard drop solo en desfase extremo.
            const player = createRdpWebAudioPlayer(egfxEnabled
              ? { maxQueueSec: 0.55, hardDropSec: 0.9, playaheadSec: 0.05 }
              : { maxQueueSec: 0.6, hardDropSec: 1.2, playaheadSec: 0 });
            webAudioPlayerRef.current = player;
            let waveBlocks = 0;
            setRdpsndWaveCallback(gfxSessionId, (pcm, sampleRate, channels, bitsPerSample) => {
              waveBlocks += 1;
              if (isRdpDebugEnabled() && (waveBlocks === 1 || waveBlocks % 50 === 0)) {
                console.log(`[IronRDP Audio] wave #${waveBlocks} ${pcm?.byteLength || 0}B ${sampleRate}Hz ch=${channels}`);
              }
              void player.resume();
              player.playPcm(pcm, sampleRate, channels, bitsPerSample);
            });
            builder.extension(rdpsndAudio(true));
            const resumeAudio = () => { void player.resume(); };
            canvasRef.current?.addEventListener('pointerdown', resumeAudio, { once: true });
            window.addEventListener('pointerdown', resumeAudio, { once: true });
            void player.resume();
            if (isRdpDebugEnabled()) {
              console.log('[IronRDP Audio] RDPSND habilitado (redirectAudio)');
            }
          } catch (audioErr) {
            console.warn('[IronRDP] Audio RDPSND no disponible:', audioErr?.message || audioErr);
            try { setRdpsndWaveCallback(gfxSessionId, null); } catch (_) { /* noop */ }
            if (webAudioPlayerRef.current) {
              try { webAudioPlayerRef.current.close(); } catch (_) { /* noop */ }
              webAudioPlayerRef.current = null;
            }
          }
        }

        // Registrar extensiones para transferencia de archivos / carpeta compartida (RdpFileTransferProvider)
        if (isDriveEnabled) {
          try {
            // onUploadStarted silencia el sync de texto para que no pise la Format List del fichero.
            // No usar onUploadFinished: en iron-remote-desktop-rdp 0.7.0 se dispara al initiate, no al terminar.
            currentFileTransferProvider = new RdpFileTransferProvider({
              chunkSize: CLIPRDR_DOWNLOAD_CHUNK,
              onUploadStarted: () => { isFileTransferArmedRef.current = true; }
            });
            installStreamingDownload(currentFileTransferProvider, {
              abortedIds: abortedTransferIdsRef.current,
              appendFile: (filePath, buffer) => {
                if (!window.electron?.clipboard?.appendTempFile) {
                  return Promise.resolve({ success: false, error: 'appendTempFile no disponible' });
                }
                return window.electron.clipboard.appendTempFile(filePath, buffer);
              }
            });
            fileTransferProviderRef.current = currentFileTransferProvider;
            for (const ext of currentFileTransferProvider.getBuilderExtensions()) {
              builder.extension(ext);
            }
            if (isRdpDebugEnabled()) {
              console.log('📁 [IronRDP FileTransfer] Extensiones de transferencia de archivos registradas');
            }
          } catch (ftpErr) {
            console.warn('[IronRDP FileTransfer] Error creando FileTransferProvider:', ftpErr);
          }
        }

        // Registrar extensión de Impresora Virtual PDF (Microsoft Print to PDF / PostScript)
        if (isPrinterEnabled) {
          try {
            const activePrintJobs = new Map();
            builder.extension(printerName('NodeTerm PDF Printer'));
            builder.extension(printerDriverName(PrinterDriverName.MicrosoftPrintToPdf));
            builder.extension(printerDeviceId(1));
            builder.extension(printJobStreamCallbacks({
              onJobStart: (fileId) => {
                if (isRdpDebugEnabled()) {
                  console.log(`🖨️ [IronRDP Printer] Inicio de trabajo de impresión #${fileId}`);
                }
                activePrintJobs.set(fileId, []);
                toastRef.current?.show({
                  severity: 'info',
                  summary: translate('session.rdp.printInProgress'),
                  detail: translate('session.rdp.printReceiving'),
                  life: 3000
                });
              },
              onJobData: (fileId, chunk) => {
                const chunks = activePrintJobs.get(fileId) || [];
                chunks.push(chunk);
                activePrintJobs.set(fileId, chunks);
              },
              onJobComplete: async (fileId) => {
                if (isRdpDebugEnabled()) {
                  console.log(`🖨️ [IronRDP Printer] Trabajo de impresión completado #${fileId}`);
                }
                const chunks = activePrintJobs.get(fileId) || [];
                activePrintJobs.delete(fileId);

                if (!chunks.length) return;

                const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
                const combined = new Uint8Array(totalLength);
                let offset = 0;
                for (const chunk of chunks) {
                  combined.set(chunk, offset);
                  offset += chunk.length;
                }

                const dateStr = new Date().toISOString().replace(/[:.]/g, '-');
                const filename = `nodeterm-print-${dateStr}.pdf`;

                if (window.electron?.ipcRenderer) {
                  const res = await window.electron.ipcRenderer.invoke('rdp:save-print-pdf', {
                    filename,
                    data: combined
                  });

                  if (res?.success) {
                    toastRef.current?.show({
                      severity: 'success',
                      summary: translate('session.rdp.printReceived'),
                      detail: translate('session.rdp.printSaved', { filename: res.filename }),
                      life: 5000
                    });
                  }
                }
              },
              onJobError: (fileId) => {
                console.warn(`⚠️ [IronRDP Printer] Error en trabajo de impresión #${fileId}`);
                activePrintJobs.delete(fileId);
                toastRef.current?.show({
                  severity: 'warn',
                  summary: translate('session.rdp.printError'),
                  detail: translate('session.rdp.printFailed', { fileId }),
                  life: 4000
                });
              }
            }));
            if (isRdpDebugEnabled()) {
              console.log('🖨️ [IronRDP Printer] Extensiones de Impresora Virtual PDF registradas');
            }
          } catch (printerErr) {
            console.warn('[IronRDP Printer] Error registrando extensión de impresora:', printerErr);
          }
        }

        // CLIPRDR: texto y/o file-clip («Copia de archivos»). Sin onClipboardPaste
        // IronRDP no emite CAPS/FORMAT_LIST y Wallix cierra.
        if (needsCliprdr) {
          if (isClipboardEnabled) {
          // Remoto -> Local: cuando se copia o corta texto en el servidor RDP, escribir en portapapeles del cliente
          builder.remoteClipboardChangedCallback(async (clipboardData) => {
            if (!clipboardData) return;
            if (hasFileTransferWork(activeTransfersRef.current)) {
              recordClipboardAction('remoteClipboardChanged omitido: transferencia activa en curso');
              if (isRdpDebugEnabled()) {
                console.log('[IronRDP Clipboard] remoteClipboardChanged omitido: transferencia de archivos en curso');
              }
              return;
            }
            try {
              for (const item of clipboardData.items()) {
                const mime = typeof item.mimeType === 'function' ? item.mimeType() : (item.mimeType || '');
                if (mime.startsWith('text/') || mime === 'text/plain' || !mime) {
                  const val = typeof item.value === 'function' ? item.value() : item.value;
                  const text = typeof val === 'string'
                    ? val
                    : (val instanceof Uint8Array ? new TextDecoder('utf-8').decode(val) : String(val || ''));
                  if (text) {
                    const echoedLocal = text === lastSentClipboardTextRef.current;
                    lastReceivedClipboardTextRef.current = text;
                    lastSentClipboardTextRef.current = text;
                    localClipboardCacheRef.current = text;
                    // El portapapeles remoto ahora contiene texto: descartar descargas pendientes obsoletas
                    setActiveTransfers((prev) => discardPendingDownloads(prev));
                    disarmFileTransfer();
                    recordClipboardAction('Copiado remoto recibido', `${text.length} chars`);
                    if (isRdpDebugEnabled()) {
                      console.log(`📋 [IronRDP Clipboard] 📥 Copiado remoto recibido (${text.length} chars):`, text.slice(0, 80));
                    }
                    await writeLocalClipboardText(text);
                    // El eco del texto que acabamos de anunciar no es una copia nueva.
                    if (!echoedLocal) {
                      const preview = text.length > 50 ? `${text.slice(0, 50)}...` : text;
                      toastRef.current?.show({
                        severity: 'success',
                        summary: translate('session.rdp.remoteClipboard'),
                        detail: translate('session.rdp.clipboardCopied', { preview }),
                        life: 2500
                      });
                    }
                    // Ruta/file:// sin FileGroupDescriptorW: el texto sí se copió, el fichero no.
                    if (looksLikeRemoteFilePathAsText(text) && !filePathAsTextToastShownRef.current) {
                      filePathAsTextToastShownRef.current = true;
                      toastRef.current?.show({
                        severity: 'warn',
                        summary: translate('session.rdp.fileNotTransferred'),
                        detail: translate('session.rdp.fileNotTransferredDetail'),
                        life: 5000
                      });
                    }
                  }
                  break;
                }
              }
            } catch (e) {
              recordClipboardAction('Error en remoteClipboardChangedCallback', e?.message || String(e));
              if (isRdpDebugEnabled()) {
                console.warn('⚠️ [IronRDP Clipboard] Error en remoteClipboardChangedCallback:', e);
              }
            }
          });

          // Local -> Remoto: IronRDP reclama la Format List del cliente al recibir CB_MONITOR_READY.
          // Hay que contestar SIEMPRE y sin esperas asíncronas previas: la lectura del portapapeles
          // puede tardar decenas de ms y el CB_FORMAT_LIST del servidor llega inmediatamente después,
          // así que se responde desde la caché y el refresco se hace en segundo plano.
          }
          builder.forceClipboardUpdateCallback(() => {
            if (isFileTransferArmedRef.current) {
              recordClipboardAction('forceClipboardUpdate omitido: transferencia en curso');
              if (isRdpDebugEnabled()) {
                console.log('📋 [IronRDP Clipboard] forceClipboardUpdate omitido: transferencia de archivos en curso');
              }
              return;
            }
            if (!isClipboardEnabled) {
              enqueueClipboardSend('', 'handshake file-clip');
              return;
            }
            const cached = localClipboardCacheRef.current || '';
            recordClipboardAction('forceClipboardUpdate -> anunciando formatos', `${cached.length} chars`);
            if (isRdpDebugEnabled()) {
              console.log(`📋 [IronRDP Clipboard] 📤 forceClipboardUpdate -> anunciando formatos (${cached.length} chars)`);
            }
            enqueueClipboardSend(cached, 'handshake');
            refreshLocalClipboardCache().catch(() => {});
          });
        }

        if (typeof gfxSession === 'function') {
          builder.extension(gfxSession(gfxSessionId));
        }

        if (domainStr) {
          builder.serverDomain(domainStr);
        }

        if (canvasRef.current) {
          getOptimized2dContext(canvasRef.current);
          // Solo con debug: envolver putImageData. La sonda WS (sustituir
          // window.WebSocket) se retiro porque tumba la sesion de IronRDP.
          if (isRdpDebugEnabled()) {
            if (disposeCanvasProbe) disposeCanvasProbe();
            disposeCanvasProbe = installCanvasDrawProbe(canvasRef.current, console.log, {
              quiet: isBastionSession,
              startedAt: timelineStartedAt
            });
          }
          lastCursorStyleRef.current = 'default';
          lastCursorKindRef.current = '';
          lastCursorHotspotRef.current = { x: 0, y: 0 };
          lastCursorDataUrlRef.current = '';
          canvasRef.current.style.cursor = 'default';
          builder.renderCanvas(canvasRef.current);
        }

        // Precargar el portapapeles local antes de conectar: el saludo CLIPRDR debe responderse
        // sin latencia, antes de que el servidor envíe su propio CB_FORMAT_LIST.
        if (isClipboardEnabled) {
          await refreshLocalClipboardCache().catch(() => {});
        }
        if (isAborted()) return;

        if (isRdpDebugEnabled()) {
          console.log(`🚀 [IronRDP WASM] Conectando a ${destinationStr} (protocolo=${tokenResponse.protocolLabel || 'auto'}, credssp=${useCredssp}, clipboard=${isClipboardEnabled}, drive=${isDriveEnabled})...`);
        }

        currentSession = await builder.connect();
        if (isBastionSession && isRdpDebugEnabled()) {
          console.log(`⏱️ [RDP Timeline renderer +${Math.round(performance.now() - timelineStartedAt)}ms] builder.connect() resuelto`);
        }
        if (isAborted()) {
          abandonSession(currentSession);
          currentSession = null;
          try { releaseGfxSession?.(gfxSessionId); } catch (_) {}
          return;
        }
        sessionRef.current = currentSession;
        flushPendingClipboardSend();
        if (isRdpDebugEnabled()) {
          console.log('✅ [IronRDP WASM] Sesión RDP conectada');
        }

        // Inicializar FileTransferProvider con la sesión activa
        if (currentFileTransferProvider) {
          try {
            currentFileTransferProvider.setSession(currentSession);

            currentFileTransferProvider.on('upload-batch-started', (transferIds, droppedFiles) => {
              isFileTransferArmedRef.current = true;
              seedUploadTransfers(transferIds, droppedFiles);
            });

            currentFileTransferProvider.on('upload-progress', (progress) => {
              if (!shouldAcceptCompletion(abortedTransferIdsRef.current, progress.transferId)) return;
              const reachedEnd = (progress.percentage || 0) >= 100;
              setActiveTransfers(prev => {
                const existing = prev[progress.transferId];
                if (existing?.status === 'complete' || existing?.status === 'error') {
                  return prev;
                }
                return {
                  ...prev,
                  [progress.transferId]: {
                    name: progress.fileName || existing?.name || translate('session.rdp.defaultFileName'),
                    type: 'upload',
                    percentage: progress.percentage || 0,
                    status: reachedEnd ? 'complete' : 'pasting'
                  }
                };
              });
              if (reachedEnd) {
                scheduleTransferDismiss(progress.transferId);
              }
            });

            currentFileTransferProvider.on('upload-complete', (file, fileIndex, transferId) => {
              if (!shouldAcceptCompletion(abortedTransferIdsRef.current, transferId)) return;
              if (isRdpDebugEnabled()) {
                console.log('[IronRDP FileTransfer] Pegado en el remoto:', file?.name);
              }
              markTransferStatus(transferId, 'complete', {
                name: file?.name || translate('session.rdp.defaultFileName'),
                type: 'upload'
              });
            });

            currentFileTransferProvider.on('download-progress', (progress) => {
              setActiveTransfers(prev => applyDownloadProgress(prev, progress, abortedTransferIdsRef.current));
            });

            currentFileTransferProvider.on('download-complete', (fileInfo, blob, fileIndex, transferId) => {
              if (!shouldAcceptCompletion(abortedTransferIdsRef.current, transferId)) return;
              if (isRdpDebugEnabled()) {
                console.log('[IronRDP FileTransfer] Recepcion de buffer completada:', fileInfo?.name);
              }
              setActiveTransfers(prev => syncTransfersAndArm(removeTransfer(prev, transferId)));
            });

            currentFileTransferProvider.on('files-available', (files) => {
              if (!files || !files.length) return;
              if (isRdpDebugEnabled()) {
                console.log('[IronRDP FileTransfer] Archivos remotos disponibles:', files);
              }
              downloadedPathsRef.current = [];
              setActiveTransfers((prev) => {
                const next = seedPendingDownloads(prev, files);
                return syncTransfersAndArm(next);
              });
            });

            currentFileTransferProvider.on('error', (err) => {
              const transferId = err?.transferId;
              if (transferId != null && !shouldAcceptCompletion(abortedTransferIdsRef.current, transferId)) {
                return;
              }
              console.warn('[IronRDP FileTransfer] Error:', err);
              const fileName = err?.fileName || translate('session.rdp.defaultFileName');
              const direction = err?.direction === 'download' ? 'download' : 'upload';
              if (transferId != null) {
                uploadFailedIdsRef.current.add(transferId);
                markTransferStatus(transferId, 'error', { name: fileName, type: direction });
              }
              toastRef.current?.show({
                severity: 'warn',
                summary: translate('session.rdp.transferError'),
                detail: err?.fileName ? `${err.fileName}: ${err.message || translate('session.rdp.transferFailed')}` : (err?.message || String(err || 'Error')),
                life: 5000
              });
            });
          } catch (ftpInitErr) {
            console.warn('[IronRDP FileTransfer] Error asociando sesión:', ftpInitErr);
          }
        }

        if (isMounted) {
          hasEverConnectedRef.current = true;
          setConnectionState('connected');
          setTimeout(() => {
            canvasRef.current?.focus();
          }, 100);
        }

        // Ejecutar sesión RDP. El bucle tiene que estar en marcha antes del resize
        // para que DisplayControl procese la escala.
        const runPromise = currentSession.run();

        // El bucle ya lee DisplayControl. Si ResetGraphics llegó durante connect(),
        // la sesión aún no existía y el layout quedó pendiente: enviarlo ahora, sin debounce.
        flushKrdpInputSync();
        if (!krdpLayoutAnnounceRef.current.count) {
          announceKrdpLayout(
            currentDesktopSizeRef.current.width || width,
            currentDesktopSizeRef.current.height || height
          );
        }

        // El escritorio inicial ya coincide con el medido, así que un resize por
        // tamaño se descartaría. En HiDPI hay que anunciar la escala igual, salvo que
        // el servidor (p.ej. KRDP) ya haya impuesto una resolución física distinta via ResetGraphics.
        const usesPhysicalPixels = isFullscreen || rdpConfig.autoResize !== false;
        const serverAcceptedInitialSize =
          currentDesktopSizeRef.current.width === width
          && currentDesktopSizeRef.current.height === height;
        if (supportsDisplayControlRef.current && usesPhysicalPixels && serverAcceptedInitialSize && readDesktopScaleFactor() !== 100) {
          requestSessionResize(width, height, { force: true });
        }

        runPromise.then((terminationInfo) => {
          if (aborted) {
            if (isRdpDebugEnabled()) console.log('ℹ️ [IronRDP WASM] Sesion abortada');
            return;
          }
          const rawReason = typeof terminationInfo?.reason === 'function'
            ? terminationInfo.reason()
            : String(terminationInfo || '');
          const isNormalEnd = !rawReason || rawReason.includes('usuario') || rawReason.includes('user') || rawReason.includes('0');
          const clipFailed = clipboardFailedRef.current;
          finishEgfxJournal(isNormalEnd && !clipFailed ? 'ok' : 'gfx-fail');
          if (isNormalEnd && !clipFailed) {
            if (isRdpDebugEnabled()) console.log('ℹ️ [IronRDP WASM] Sesion terminada:', rawReason);
          } else if (clipFailed || isRdpDebugEnabled()) {
            console.warn('⚠️ [IronRDP WASM] Sesion terminada:', rawReason);
            dumpBridgeTraces('Trazas del bridge previas al fin de sesion:');
            dumpClipboardHistory('Historial de portapapeles previo al fin de sesion:');
          } else if (isRdpDebugEnabled()) {
            console.log('ℹ️ [IronRDP WASM] Sesion terminada:', rawReason);
          }
          handleSessionEnded(rawReason, null);
        }).catch((err) => {
          const detail = extractErrorMessage(err);
          if (aborted) {
            if (isRdpDebugEnabled()) console.log('ℹ️ [IronRDP WASM] Sesion abortada:', detail);
            return;
          }
          if (userClosingRef.current) {
            if (isRdpDebugEnabled()) {
              console.log('ℹ️ [IronRDP WASM] Sesion cerrada por el usuario:', detail);
            }
            handleSessionEnded('user initiated disconnect', null);
            return;
          }
          console.error('❌ [IronRDP WASM] Error en ejecucion de sesion:', detail, err);
          if (clipboardFailedRef.current || isRdpDebugEnabled()) {
            dumpBridgeTraces('Trazas del bridge previas al error de sesion:');
            dumpClipboardHistory('Historial de portapapeles previo al error de sesion:');
          }
          handleSessionEnded(null, err);
        });

      } catch (err) {
        if (aborted) {
          abandonSession(currentSession);
          currentSession = null;
          return;
        }
        const detail = extractErrorMessage(err);
        finishEgfxJournal('gfx-fail');
        console.error('❌ [IronRDP WASM] Error conectando:', detail, err);
        if (clipboardFailedRef.current || isRdpDebugEnabled()) {
          dumpBridgeTraces('Trazas del bridge previas al error de conexion:');
          dumpClipboardHistory('Historial de portapapeles previo al error de conexion:');
        }
        handleSessionEnded(null, err);
      }
    };

    startRdpSession();

    return () => {
      aborted = true;
      isMounted = false;
      releaseSessionMediaRef.current = () => {};
      // Handoff de pestaña: no tumbar la sesión (el WebContentsView se reparenta).
      if (isSessionHandoff()) {
        sessionRef.current = null;
        return;
      }
      if (disposeCanvasProbe) {
        try { disposeCanvasProbe(); } catch (_) {}
        disposeCanvasProbe = null;
      }
      if (webCodecsDecoder) {
        try { webCodecsDecoder.close(); } catch (_) {}
        webCodecsDecoder = null;
      }
      if (h264Presenter) {
        try { h264Presenter.dispose(); } catch (_) {}
        h264Presenter = null;
      }
      try {
        if (typeof setAvc420WebcodecsCallback === 'function') setAvc420WebcodecsCallback(gfxSessionId, null);
        if (typeof setEgfxCapsCallback === 'function') setEgfxCapsCallback(gfxSessionId, null);
        if (typeof setEgfxResetCallback === 'function') setEgfxResetCallback(gfxSessionId, null);
        if (typeof setRdpsndWaveCallback === 'function') setRdpsndWaveCallback(gfxSessionId, null);
        if (webAudioPlayerRef.current) {
          try { webAudioPlayerRef.current.close(); } catch (_) { /* noop */ }
          webAudioPlayerRef.current = null;
        }
        if (typeof setUdpOpenCallback === 'function') setUdpOpenCallback(gfxSessionId, null);
        if (typeof setUdpSendCallback === 'function') setUdpSendCallback(gfxSessionId, null);
        udpOwnedRef.current = false;
        if (gfxSessionIdRef.current === gfxSessionId) gfxSessionIdRef.current = 0;
        try {
          window.electron?.ipcRenderer?.send('rdp:udp-close', {
            tokenId: currentTokenIdRef.current,
            gfxSessionId
          });
        } catch (_) {}
        if (egfxResizeFlushRef.current) clearTimeout(egfxResizeFlushRef.current);
        if (krdpLayoutRetryRef.current) {
          clearTimeout(krdpLayoutRetryRef.current);
          krdpLayoutRetryRef.current = null;
        }
        finishEgfxJournal('ok');
      } catch (_) { /* noop */ }
      if (currentFileTransferProvider) {
        try { currentFileTransferProvider.dispose(); } catch (_) {}
      }
      fileTransferProviderRef.current = null;
      if (currentSession) {
        notifyUserClose();
        try { currentSession.shutdown(); } catch (e) {}
      } else if (typeof releaseGfxSession === 'function') {
        // run() no llegó a arrancar: no hay bucle que suelte el slot.
        try { releaseGfxSession(gfxSessionId); } catch (_) {}
      }
      sessionRef.current = null;
      clearTransferDismissTimers();
      uploadFailedIdsRef.current.clear();
      abortedTransferIdsRef.current.clear();
      downloadedPathsRef.current = [];
      isFileTransferArmedRef.current = false;
      pendingClipboardSendRef.current = null;
    };
    // tabId + reconnectTrigger: no reciclar WASM si el padre cambia la referencia de rdpConfig
  }, [tabId, reconnectTrigger]); // eslint-disable-line react-hooks/exhaustive-deps

  const markUserInput = (pos) => {
    lastUserInputAtRef.current = Date.now();
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
      lastKeepAlivePosRef.current = { x: pos.x, y: pos.y };
    }
  };

  // Manejo de enfoque dinámico del canvas al activar pestaña
  useEffect(() => {
    if (connectionState === 'connected' && isActive && canvasRef.current) {
      canvasRef.current.focus();
    }
  }, [connectionState, isActive]);

  // Input sintético si el escritorio está quieto. Mismo camino FastPath en directo y bastión.
  // No depende de isActive: la pestaña sigue montada en segundo plano.
  useEffect(() => {
    if (connectionState !== 'connected') {
      pointerDownRef.current = false;
      return;
    }
    lastUserInputAtRef.current = Date.now();
    const timer = setInterval(() => {
      const session = sessionRef.current;
      if (!session) return;
      const pos = lastKeepAlivePosRef.current;
      const plan = planRdpKeepAlive({
        idleMs: Date.now() - (lastUserInputAtRef.current || 0),
        x: pos?.x,
        y: pos?.y,
        pointerDown: pointerDownRef.current,
        fileTransferArmed: isFileTransferArmedRef.current
      });
      if (!plan) return;
      try {
        const transaction = new Backend.InputTransaction();
        for (const point of plan.points) {
          transaction.addEvent(Backend.DeviceEvent.mouseMove(point.x, point.y));
        }
        session.applyInputs(transaction);
      } catch (_) {}
    }, RDP_KEEP_ALIVE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [connectionState]);

  // Sincronización controlada por interacción del portapapeles Local -> Remoto
  useEffect(() => {
    if (connectionState !== 'connected' || !sessionRef.current || !isActive) return;
    const isClipboardEnabled = rdpConfig.redirectClipboard !== false;
    if (!isClipboardEnabled) return;

    let isDisposed = false;
    const connectedAt = Date.now();

    // Registrar portapapeles local inicial en lastReceivedClipboardTextRef sin marcar lastSentClipboardTextRef
    // para permitir que el foco posterior (tras el período de gracia) o el primer pegado sincronicen
    // limpiamente el portapapeles inicial hacia la máquina remota
    refreshLocalClipboardCache().then((text) => {
      if (!isDisposed && text) {
        lastReceivedClipboardTextRef.current = text;
      }
    }).catch(() => {});

    const syncLocalClipboardToRemote = async () => {
      if (isDisposed || !sessionRef.current || isFileTransferArmedRef.current) return;
      // Período de gracia mínimo de 3 segundos antes de permitir sincronizaciones reactivas por foco (protege Wallix handshake)
      if (Date.now() - connectedAt < 3000) return;
      try {
        const text = await refreshLocalClipboardCache();
        if (
          text &&
          text !== lastSentClipboardTextRef.current &&
          !isFileTransferArmedRef.current
        ) {
          enqueueClipboardSend(text, 'foco de ventana');
        }
      } catch (_) {}
    };

    const handleWindowFocus = () => {
      syncLocalClipboardToRemote();
    };

    window.addEventListener('focus', handleWindowFocus);

    return () => {
      isDisposed = true;
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [connectionState, isActive, rdpConfig.redirectClipboard]);

  // Manejo de eventos de entrada (Ratón y Teclado) para IronRDP WASM con soporte multiplataforma nativo
  useEffect(() => {
    if (connectionState !== 'connected' || !canvasRef.current) return;
    const canvas = canvasRef.current;

    // Detección de plataforma cliente (macOS vs Windows/Linux)
    const isMac = (window.electron?.platform === 'darwin') ||
      (typeof navigator !== 'undefined' && (/Mac|iPod|iPhone|iPad/.test(navigator.platform) || /Macintosh/.test(navigator.userAgent)));

    // Mapa exhaustivo de scancodes PS/2 Set 1 para RDP nativo
    const CODE_TO_SCANCODE = {
      KeyA: 0x1E, KeyB: 0x30, KeyC: 0x2E, KeyD: 0x20, KeyE: 0x12, KeyF: 0x21, KeyG: 0x22, KeyH: 0x23,
      KeyI: 0x17, KeyJ: 0x24, KeyK: 0x25, KeyL: 0x26, KeyM: 0x32, KeyN: 0x31, KeyO: 0x18, KeyP: 0x19,
      KeyQ: 0x10, KeyR: 0x13, KeyS: 0x1F, KeyT: 0x14, KeyU: 0x16, KeyV: 0x2F, KeyW: 0x11, KeyX: 0x2D,
      KeyY: 0x15, KeyZ: 0x2C, Digit1: 0x02, Digit2: 0x03, Digit3: 0x04, Digit4: 0x05, Digit5: 0x06,
      Digit6: 0x07, Digit7: 0x08, Digit8: 0x09, Digit9: 0x0A, Digit0: 0x0B, Enter: 0x1C, Escape: 0x01,
      Backspace: 0x0E, Tab: 0x0F, Space: 0x39, Minus: 0x0C, Equal: 0x0D, BracketLeft: 0x1A,
      BracketRight: 0x1B, Backslash: 0x2B, Semicolon: 0x27, Quote: 0x28, Backquote: 0x29, Comma: 0x33,
      Period: 0x34, Slash: 0x35, ControlLeft: 0x1D, ControlRight: 0xE01D, AltLeft: 0x38, AltRight: 0xE038,
      ShiftLeft: 0x2A, ShiftRight: 0x36, ArrowUp: 0xE048, ArrowDown: 0xE050, ArrowLeft: 0xE04B,
      ArrowRight: 0xE04D, Delete: 0xE053, Home: 0xE047, End: 0xE04F, PageUp: 0xE049, PageDown: 0xE051,
      Insert: 0xE052, CapsLock: 0x3A, F1: 0x3B, F2: 0x3C, F3: 0x3D, F4: 0x3E, F5: 0x3F, F6: 0x40,
      F7: 0x41, F8: 0x42, F9: 0x43, F10: 0x44, F11: 0x57, F12: 0x58,
      // Modificadores de sistema: en macOS, Cmd se traduce ergonómicamente a Ctrl para atajos remotos
      MetaLeft: isMac ? 0x1D : 0xE05B,
      MetaRight: isMac ? 0xE01D : 0xE05C,
      ContextMenu: 0xE05D,
      PrintScreen: 0xE037,
      ScrollLock: 0x46,
      NumLock: 0x45,
      Pause: 0xE11D,
      // Teclado numérico completo (Numpad)
      Numpad0: 0x52, Numpad1: 0x4F, Numpad2: 0x50, Numpad3: 0x51, Numpad4: 0x4B,
      Numpad5: 0x4C, Numpad6: 0x4D, Numpad7: 0x47, Numpad8: 0x48, Numpad9: 0x49,
      NumpadDecimal: 0x53, NumpadDivide: 0xE035, NumpadMultiply: 0x37, NumpadSubtract: 0x4A,
      NumpadAdd: 0x4E, NumpadEnter: 0xE01C, NumpadEqual: 0x59,
      // Teclados internacionales / ISO (Español, Europeo, ABNT, JIS)
      IntlBackslash: 0x56, IntlRo: 0x73, IntlYen: 0x7D
    };

    let cachedRect = null;
    let cachedScaleX = 1;
    let cachedScaleY = 1;

    let cachedBitmapW = 0;
    let cachedBitmapH = 0;
    let cachedClientW = 0;
    let cachedClientH = 0;

    const updateCanvasRect = () => {
      if (!canvas) return;
      cachedRect = canvas.getBoundingClientRect();
      cachedScaleX = cachedRect.width > 0 ? canvas.width / cachedRect.width : 1;
      cachedScaleY = cachedRect.height > 0 ? canvas.height / cachedRect.height : 1;
      cachedBitmapW = canvas.width;
      cachedBitmapH = canvas.height;
      cachedClientW = canvas.clientWidth;
      cachedClientH = canvas.clientHeight;
    };

    updateCanvasRectRef.current = updateCanvasRect;
    updateCanvasRect();

    const getCanvasPos = (e) => {
      // El bitmap (canvas.width) no dispara ResizeObserver. Si la caché se queda
      // con el tamaño de antes del primer frame, el clic cae fuera del marco.
      if (
        !cachedRect
        || canvas.width !== cachedBitmapW
        || canvas.height !== cachedBitmapH
        || canvas.clientWidth !== cachedClientW
        || canvas.clientHeight !== cachedClientH
      ) {
        updateCanvasRect();
      }
      const rawX = Math.floor((e.clientX - cachedRect.left) * cachedScaleX);
      const rawY = Math.floor((e.clientY - cachedRect.top) * cachedScaleY);
      const bitmapW = canvas.width || currentDesktopSizeRef.current.width || 1;
      const bitmapH = canvas.height || currentDesktopSizeRef.current.height || 1;
      return mapPointerToInputSpace(rawX, rawY, bitmapW, bitmapH, bitmapW, bitmapH);
    };

    let pendingMousePos = null;
    let mouseThrottleTimer = null;
    let lastSentMoveTime = 0;
    let lastKnownMousePos = null;
    let lastMouseWakeTime = 0;
    const MOUSE_THROTTLE_MS = 4; // ~250 Hz en movimiento libre
    // En drag: sin throttle. WASM cede tras cada blit; hay que empujar cada move.
    const DRAG_THROTTLE_MS = 0;

    let isMouseDown = false;
    let mouseDownPos = null;
    let hasDragged = false;
    const DRAG_THRESHOLD_PX = 4; // Umbral estándar de Windows (SM_CXDRAG) para proteger el click

    // KRDP/kpipewire H.264 retiene 1 frame en updates escasos (tecla). Sin bajar de 4K,
    // un RefreshRectangle tras el burst fuerza el flush del encoder (session.refresh).
    let h264SparseFlushTimer = null;
    let lastH264SparseFlushAt = 0;
    const H264_SPARSE_FLUSH_DEBOUNCE_MS = 28;
    const H264_SPARSE_FLUSH_MIN_INTERVAL_MS = 55;
    const scheduleH264SparseFlush = () => {
      if (gfxAvcModeRef.current === 'off') return;
      if (normalizeIronRdpGraphics(rdpConfig.ironRdpGraphics) === 'progressive') return;
      if (typeof window !== 'undefined' && window.__NODETERM_RDP_WEBCODECS__ === false) return;
      if (h264SparseFlushTimer != null) clearTimeout(h264SparseFlushTimer);
      h264SparseFlushTimer = setTimeout(() => {
        h264SparseFlushTimer = null;
        const session = sessionRef.current;
        if (!session || typeof session.refresh !== 'function') return;
        if (gfxAvcModeRef.current === 'off') return;
        const now = performance.now();
        if (now - lastH264SparseFlushAt < H264_SPARSE_FLUSH_MIN_INTERVAL_MS) return;
        lastH264SparseFlushAt = now;
        try { session.refresh(); } catch (_) {}
      }, H264_SPARSE_FLUSH_DEBOUNCE_MS);
    };

    const sendMouseMove = (x, y) => {
      if (!sessionRef.current) return;
      lastKnownMousePos = { x, y };
      lastSentMoveTime = performance.now();
      markUserInput({ x, y });
      try {
        const transaction = new Backend.InputTransaction();
        transaction.addEvent(Backend.DeviceEvent.mouseMove(x, y));
        sessionRef.current.applyInputs(transaction);
      } catch (_) {}
    };

    const handleMouseMove = (e) => {
      if (!sessionRef.current) return;
      const { x, y } = getCanvasPos(e);
      lastKnownMousePos = { x, y };

      // Si el botón está presionado pero no se ha iniciado un arrastre intencionado,
      // filtramos el micro-temblor de la mano (< 4px) para que Windows no cancele el click.
      if (isMouseDown && !hasDragged && mouseDownPos) {
        const dx = Math.abs(x - mouseDownPos.x);
        const dy = Math.abs(y - mouseDownPos.y);
        if (dx < DRAG_THRESHOLD_PX && dy < DRAG_THRESHOLD_PX) {
          return;
        }
        hasDragged = true;
      }

      const now = performance.now();
      const elapsed = now - lastSentMoveTime;
      const throttleLimit = isMouseDown ? DRAG_THROTTLE_MS : MOUSE_THROTTLE_MS;

      if (elapsed >= throttleLimit) {
        if (mouseThrottleTimer != null) {
          clearTimeout(mouseThrottleTimer);
          mouseThrottleTimer = null;
        }
        pendingMousePos = null;
        sendMouseMove(x, y);
      } else {
        pendingMousePos = { x, y };
        if (mouseThrottleTimer == null) {
          mouseThrottleTimer = setTimeout(() => {
            mouseThrottleTimer = null;
            if (pendingMousePos) {
              const pos = pendingMousePos;
              pendingMousePos = null;
              sendMouseMove(pos.x, pos.y);
            }
          }, throttleLimit - elapsed);
        }
      }
    };

    const handleMouseDown = (e) => {
      if (!sessionRef.current) return;
      canvas.focus();
      e.preventDefault();

      // Cancelar cualquier movimiento pendiente para que no se intercale
      if (mouseThrottleTimer != null) {
        clearTimeout(mouseThrottleTimer);
        mouseThrottleTimer = null;
      }
      pendingMousePos = null;

      const { x, y } = getCanvasPos(e);
      lastKnownMousePos = { x, y };
      const btn = e.button === 0 ? 0 : e.button === 2 ? 2 : 1;

      isMouseDown = true;
      pointerDownRef.current = true;
      mouseDownPos = { x, y };
      hasDragged = false;
      markUserInput({ x, y });

      // Click atómico: posicionar el cursor y pulsar el botón en la misma transacción de red
      try {
        const transaction = new Backend.InputTransaction();
        transaction.addEvent(Backend.DeviceEvent.mouseMove(x, y));
        transaction.addEvent(Backend.DeviceEvent.mouseButtonPressed(btn));
        sessionRef.current.applyInputs(transaction);
      } catch (err) {}
    };

    const handleMouseUp = (e) => {
      if (!isMouseDown) return;
      pointerDownRef.current = false;
      if (!sessionRef.current) {
        isMouseDown = false;
        mouseDownPos = null;
        hasDragged = false;
        return;
      }
      e.preventDefault();

      if (mouseThrottleTimer != null) {
        clearTimeout(mouseThrottleTimer);
        mouseThrottleTimer = null;
      }
      pendingMousePos = null;

      const { x, y } = getCanvasPos(e);
      lastKnownMousePos = { x, y };
      const btn = e.button === 0 ? 0 : e.button === 2 ? 2 : 1;

      // Si no hubo arrastre intencionado, soltar exactamente en la posición del mouseDown
      // para asegurar que el servidor remoto registre el click limpiamente.
      const releaseX = (!hasDragged && mouseDownPos) ? mouseDownPos.x : x;
      const releaseY = (!hasDragged && mouseDownPos) ? mouseDownPos.y : y;

      isMouseDown = false;
      mouseDownPos = null;
      hasDragged = false;
      markUserInput({ x: releaseX, y: releaseY });

      try {
        const transaction = new Backend.InputTransaction();
        transaction.addEvent(Backend.DeviceEvent.mouseMove(releaseX, releaseY));
        transaction.addEvent(Backend.DeviceEvent.mouseButtonReleased(btn));
        sessionRef.current.applyInputs(transaction);
      } catch (err) {}
    };

    const handleContextMenu = (e) => {
      e.preventDefault();
    };

    const handleWheel = (e) => {
      if (!sessionRef.current) return;
      e.preventDefault();
      const isVertical = e.deltaY !== 0;
      const delta = isVertical ? -e.deltaY : -e.deltaX;
      // 0 = Pixel (trackpads macOS / touchpads de precisión), 1 = Line (ruedas de ratón estándar), 2 = Page
      const unit = e.deltaMode === 1 ? 1 : (e.deltaMode === 2 ? 2 : 0);
      markUserInput();
      try {
        const transaction = new Backend.InputTransaction();
        transaction.addEvent(Backend.DeviceEvent.wheelRotations(isVertical, delta, unit));
        sessionRef.current.applyInputs(transaction);
      } catch (err) {}
    };

    const handleKeyDown = (e) => {
      if (!sessionRef.current) return;

      const target = e.target;
      if (
        target && (
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.closest?.('.p-dialog, .p-dialog-mask, .p-overlaypanel')
        )
      ) {
        return;
      }

      e.preventDefault();
      markUserInput();
      scheduleH264SparseFlush();

      // Sincronización proactiva de Ctrl+V / Cmd+V:
      // Como e.preventDefault() cancela el evento 'paste' nativo del navegador,
      // interceptamos la combinación aquí para actualizar el portapapeles local hacia la sesión.
      const isPasteCombo = (e.ctrlKey || (isMac && e.metaKey)) && (e.code === 'KeyV' || e.key === 'v' || e.key === 'V');
      if (isPasteCombo && rdpConfig.redirectClipboard !== false) {
        refreshLocalClipboardCache().then((text) => {
          if (text && sessionRef.current && !isFileTransferArmedRef.current) {
            lastReceivedClipboardTextRef.current = text;
            enqueueClipboardSend(text, 'atajo Ctrl+V');
          }
        }).catch(() => {});
      }

      const scancode = CODE_TO_SCANCODE[e.code];
      try {
        const transaction = new Backend.InputTransaction();
        if (scancode) {
          transaction.addEvent(Backend.DeviceEvent.keyPressed(scancode));
        } else if (e.key && e.key.length === 1) {
          transaction.addEvent(Backend.DeviceEvent.unicodePressed(e.key));
        }
        sessionRef.current.applyInputs(transaction);
      } catch (err) {
        console.warn('[IronRDP Keyboard] Error aplicando tecla:', err);
      }
    };

    const handleKeyUp = (e) => {
      if (!sessionRef.current) return;
      const target = e.target;
      if (
        target && (
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.closest?.('.p-dialog, .p-dialog-mask, .p-overlaypanel')
        )
      ) {
        return;
      }
      e.preventDefault();
      markUserInput();
      scheduleH264SparseFlush();
      const scancode = CODE_TO_SCANCODE[e.code];
      try {
        const transaction = new Backend.InputTransaction();
        if (scancode) {
          transaction.addEvent(Backend.DeviceEvent.keyReleased(scancode));
        } else if (e.key && e.key.length === 1) {
          transaction.addEvent(Backend.DeviceEvent.unicodeReleased(e.key));
        }
        sessionRef.current.applyInputs(transaction);
      } catch (err) {
        console.warn('[IronRDP Keyboard] Error soltando tecla:', err);
      }
    };

    const handlePaste = async (e) => {
      const isClipboardEnabled = rdpConfig.redirectClipboard !== false;
      if (!isClipboardEnabled || !sessionRef.current || isFileTransferArmedRef.current) return;

      let text = e.clipboardData?.getData('text/plain') || '';
      if (!text) {
        text = await refreshLocalClipboardCache();
      } else {
        text = limitClipboardPayload(text);
        localClipboardCacheRef.current = text;
      }

      if (text && !isFileTransferArmedRef.current) {
        markUserInput();
        lastReceivedClipboardTextRef.current = text;
        enqueueClipboardSend(text, 'evento paste');
      }
    };

    window.addEventListener('resize', updateCanvasRect);
    canvas.addEventListener('mouseenter', updateCanvasRect, { passive: true });
    const containerEl = containerRef.current;
    if (containerEl) {
      containerEl.addEventListener('scroll', updateCanvasRect, { passive: true });
    }
    const rectResizeObserver = new ResizeObserver(() => {
      updateCanvasRect();
    });
    rectResizeObserver.observe(canvas);
    if (containerEl) {
      rectResizeObserver.observe(containerEl);
    }
    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('mouseup', handleMouseUp);
    canvas.addEventListener('contextmenu', handleContextMenu);
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    canvas.addEventListener('keydown', handleKeyDown);
    canvas.addEventListener('keyup', handleKeyUp);
    canvas.addEventListener('paste', handlePaste);

    return () => {
      if (mouseThrottleTimer != null) {
        clearTimeout(mouseThrottleTimer);
        mouseThrottleTimer = null;
      }
      if (h264SparseFlushTimer != null) {
        clearTimeout(h264SparseFlushTimer);
        h264SparseFlushTimer = null;
      }
      if (updateCanvasRectRef.current === updateCanvasRect) {
        updateCanvasRectRef.current = null;
      }
      rectResizeObserver.disconnect();
      window.removeEventListener('resize', updateCanvasRect);
      canvas.removeEventListener('mouseenter', updateCanvasRect);
      if (containerEl) {
        containerEl.removeEventListener('scroll', updateCanvasRect);
      }
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('mouseup', handleMouseUp);
      canvas.removeEventListener('contextmenu', handleContextMenu);
      canvas.removeEventListener('wheel', handleWheel);
      canvas.removeEventListener('keydown', handleKeyDown);
      canvas.removeEventListener('keyup', handleKeyUp);
      canvas.removeEventListener('paste', handlePaste);
    };
  }, [connectionState, isActive, rdpConfig.redirectClipboard]);

  // Cerrar menú de resolución al hacer clic fuera o pulsar Escape
  useEffect(() => {
    if (!showResolutionMenu) return;

    const handleClickOutside = (e) => {
      if (resolutionMenuRef.current && !resolutionMenuRef.current.contains(e.target)) {
        setShowResolutionMenu(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowResolutionMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showResolutionMenu]);

  // Auto: DisplayControl via session.resize o Smart Sizing local instantáneo
  useEffect(() => {
    if (!containerRef.current || connectionState !== 'connected' || !isAutoResize) return;

    let resizeTimer = null;
    const debounceMs = readResizeSettingMs('rdp_resize_debounce_ms', 400, 200);
    const handleResize = () => {
      if (!containerRef.current || !isAutoResize) return;
      const el = containerRef.current;
      const curW = el.clientWidth || 0;
      const curH = el.clientHeight || 0;

      // Actualizar la caja del contenedor para el Smart Sizing visual al instante
      setContainerBox((prev) => {
        if (Math.abs(prev.width - curW) > 1 || Math.abs(prev.height - curH) > 1) {
          return { width: curW, height: curH };
        }
        return prev;
      });

      // Si el servidor soporta DisplayControl, enviar solicitud con debounce
      if (supportsDisplayControlRef.current) {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          if (!containerRef.current || !isAutoResize) return;
          const { width, height } = measureAutoDesktopSize();
          requestSessionResize(width, height);
        }, debounceMs);
      } else {
        const { width, height } = measureAutoDesktopSize();
        currentDesktopSizeRef.current = { width, height };
      }
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(containerRef.current);
    // Disparar sincronización inicial
    handleResize();

    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      clearResizeAckTimer();
      resizeObserver.disconnect();
    };
  }, [connectionState, isAutoResize]);

  // Selector interactivo de resolución instantánea
  const handleSelectResolution = (resKey) => {
    setShowResolutionMenu(false);

    if (resKey === 'auto') {
      setIsAutoResize(true);
      rdpConfig.resolution = 'auto';
      rdpConfig.autoResize = true;
      const nativeW = canvasRef.current?.width || currentDesktopSizeRef.current.width || 1600;
      const nativeH = canvasRef.current?.height || currentDesktopSizeRef.current.height || 1000;
      setDesktopDimensions({ width: nativeW, height: nativeH });

      if (supportsDisplayControlRef.current) {
        const { width, height } = measureAutoDesktopSize();
        requestSessionResize(width, height);
        if (isRdpDebugEnabled()) {
          console.log('[IronRDP] Cambiando a resolucion dinamica Auto (DisplayControl)');
        }
      } else if (isRdpDebugEnabled()) {
        console.log('📐 [IronRDP] Cambiando a resolución dinámica Auto (ajuste CSS)');
      }

      toastRef.current?.show({
        severity: 'info',
        summary: tSession('rdp.dynamicAdjust'),
        detail: supportsDisplayControlRef.current
          ? tSession('rdp.adaptiveDisplayControl')
          : tSession('rdp.adaptiveCss'),
        life: 2000
      });
    } else {
      setIsAutoResize(false);
      const parsed = parseResolutionValue(resKey);
      if (parsed) {
        const targetW = alignDesktop(parsed.width);
        const targetH = alignDesktop(parsed.height);
        if (isRdpDebugEnabled()) {
          console.log(`[IronRDP] Cambiando resolucion a ${targetW}x${targetH}`);
        }
        setDesktopDimensions({ width: targetW, height: targetH });
        rdpConfig.resolution = resKey;
        rdpConfig.autoResize = false;
        if (supportsDisplayControlRef.current) {
          // Resolución fija: el framebuffer va en píxeles CSS, no físicos.
          requestSessionResize(targetW, targetH, { scaleFactor: 100 });
        }

        toastRef.current?.show({
          severity: 'info',
          summary: tSession('rdp.resolutionChanged'),
          detail: tSession('rdp.resolutionSet', { width: targetW, height: targetH }),
          life: 2000
        });
      }
    }
  };

  const handleSendCtrlAltDel = () => {
    if (sessionRef.current) {
      try {
        const transaction = new Backend.InputTransaction();
        transaction.addEvent(Backend.DeviceEvent.keyPressed(0x1D)); // Ctrl
        transaction.addEvent(Backend.DeviceEvent.keyPressed(0x38)); // Alt
        transaction.addEvent(Backend.DeviceEvent.keyPressed(0xE053)); // Delete estándar
        transaction.addEvent(Backend.DeviceEvent.keyReleased(0xE053));
        transaction.addEvent(Backend.DeviceEvent.keyReleased(0x38));
        transaction.addEvent(Backend.DeviceEvent.keyReleased(0x1D));
        markUserInput();
        sessionRef.current.applyInputs(transaction);
        toastRef.current?.show({
          severity: 'info',
          summary: tSession('rdp.remoteKeyboard'),
          detail: tSession('rdp.ctrlAltDelSent'),
          life: 1500
        });
      } catch (e) {
        console.error('Error enviando Ctrl+Alt+Del:', e);
      }
    }
  };

  const handleSendWinKey = () => {
    if (sessionRef.current) {
      try {
        const transaction = new Backend.InputTransaction();
        transaction.addEvent(Backend.DeviceEvent.keyPressed(0xE05B)); // Tecla Windows izquierda extendida
        transaction.addEvent(Backend.DeviceEvent.keyReleased(0xE05B));
        markUserInput();
        sessionRef.current.applyInputs(transaction);
        toastRef.current?.show({
          severity: 'info',
          summary: tSession('rdp.remoteKeyboard'),
          detail: tSession('rdp.winKeySent'),
          life: 1500
        });
      } catch (e) {
        console.error('Error enviando Tecla Windows:', e);
      }
    }
  };

  const handleToggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Transferencia segura de archivos con reintento automatico si el canal CLIPRDR esta negociando
  const uploadFilesSafely = async (provider, files) => {
    if (!provider || !files || !files.length) return;
    if (hostFileClipUnavailableRef.current) {
      toastRef.current?.show({
        severity: 'warn',
        summary: translate('session.rdp.transferUnavailable'),
        detail: translate('session.rdp.transferTextOnly'),
        life: 5000
      });
      return null;
    }
    isFileTransferArmedRef.current = true;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const handle = provider.uploadFiles(files);
        if (handle?.transferIds) {
          seedUploadTransfers(handle.transferIds, files);
        }
        showUploadReadyToast(files.length);
        if (handle?.completion) {
          handle.completion.then(() => {
            if (handle.transferIds && typeof handle.transferIds.forEach === 'function') {
              handle.transferIds.forEach((transferId, fileIndex) => {
                if (uploadFailedIdsRef.current.has(transferId)) return;
                if (!shouldAcceptCompletion(abortedTransferIdsRef.current, transferId)) return;
                markTransferStatus(transferId, 'complete', {
                  name: fileTransferNameOf(files[fileIndex]),
                  type: 'upload'
                });
              });
            }
            disarmFileTransfer();
          }).catch((completionErr) => {
            const msg = completionErr?.message || String(completionErr || translate('session.rdp.transferError'));
            if (handle?.transferIds && typeof handle.transferIds.forEach === 'function') {
              handle.transferIds.forEach((transferId, fileIndex) => {
                markTransferStatus(transferId, 'error', {
                  name: fileTransferNameOf(files[fileIndex]),
                  type: 'upload'
                });
              });
            }
            toastRef.current?.show({
              severity: 'warn',
              summary: translate('session.rdp.transferError'),
              detail: msg,
              life: 5000
            });
            disarmFileTransfer();
          });
        }
        return handle;
      } catch (err) {
        const msg = err?.message || String(err || '');
        if ((msg.includes('Ready state') || msg.includes('not in Ready')) && attempt < 4) {
          console.warn(`[IronRDP FileTransfer] Canal CLIPRDR negociando... reintento ${attempt}/4 en 1000ms`);
          await new Promise((r) => setTimeout(r, 1000));
          continue;
        }
        const alreadyInProgress = msg.toLowerCase().includes('already in progress');
        if (!alreadyInProgress) {
          disarmFileTransfer();
        }
        toastRef.current?.show({
          severity: 'warn',
          summary: translate('session.rdp.transferUnavailable'),
          detail: alreadyInProgress
            ? translate('session.rdp.fileAlreadyReady')
            : (msg.includes('Ready state') || msg.includes('not in Ready')
              ? translate('session.rdp.clipboardNotReady')
              : msg),
          life: 5000
        });
        return null;
      }
    }
    disarmFileTransfer();
    return null;
  };

  const localizedDisconnect = disconnectDetails
    ? localizeTerminationDetails(disconnectDetails)
    : null;

  return (
    <div
      ref={containerRef}
      onDragEnter={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (isDriveEnabled) {
          setIsDraggingOver(true);
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (isDriveEnabled) {
          fileTransferProviderRef.current?.handleDragOver(e);
          setIsDraggingOver(true);
        }
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (containerRef.current && !containerRef.current.contains(e.relatedTarget)) {
          setIsDraggingOver(false);
        }
      }}
      onDrop={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingOver(false);
        if (!isDriveEnabled || !fileTransferProviderRef.current) return;
        try {
          const dropped = await fileTransferProviderRef.current.handleDrop(e);
          if (dropped && dropped.length) {
            if (isRdpDebugEnabled()) {
              console.log('📤 [IronRDP FileTransfer] Subiendo archivos arrastrados:', dropped.length);
            }
            await uploadFilesSafely(fileTransferProviderRef.current, dropped);
          }
        } catch (dropErr) {
          console.warn('[IronRDP FileTransfer] Error en drop:', dropErr);
        }
      }}
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        backgroundColor: '#141821',
        overflow: 'hidden'
      }}
    >
      <Toast ref={toastRef} position="bottom-left" />

      {/* Contenedor de visualización / scroll para el Canvas HTML5 */}
      <div
        onClick={() => canvasRef.current?.focus()}
        style={isAutoResize ? {
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#000000'
        } : {
          width: '100%',
          height: '100%',
          overflow: 'auto',
          display: 'flex',
          backgroundColor: '#141821'
        }}
      >
        <div
          onMouseDown={() => canvasRef.current?.focus()}
          style={isAutoResize ? {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            height: '100%',
            lineHeight: 0
          } : {
            margin: 'auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 'fit-content',
            minHeight: 'fit-content',
            padding: '16px'
          }}
        >
          {/* Elemento Canvas HTML5 para IronRDP WASM siempre presente en el DOM */}
          <canvas
            ref={canvasRef}
            tabIndex={0}
            onClick={() => canvasRef.current?.focus()}
            onMouseDown={() => canvasRef.current?.focus()}
            style={(() => {
              if (isAutoResize) {
                // Si el servidor soporta DisplayControl o el modo es 'proportional',
                // adaptamos con aspect-ratio (puede dejar bandas si las relaciones difieren).
                // Si está en 'fill' (por defecto), rellena el 100% disponible sin dejar bandas negras.
                const dpr = supportsDisplayControl ? readDisplayPixelRatio() : 1;
                let baseW = Math.max(1, Math.round(desktopDimensions.width / dpr));
                let baseH = Math.max(1, Math.round(desktopDimensions.height / dpr));
                const el = containerRef.current;
                const availW = containerBox.width || (el && el.clientWidth > 100 ? el.clientWidth : 0);
                const availH = containerBox.height || (el && el.clientHeight > 100 ? el.clientHeight : 0);

                let cssW = availW || baseW;
                let cssH = availH || baseH;

                if (scaleMode === 'proportional' && availW > 0 && availH > 0) {
                  const scale = Math.min(availW / baseW, availH / baseH);
                  cssW = Math.max(1, Math.round(baseW * scale));
                  cssH = Math.max(1, Math.round(baseH * scale));
                }

                return {
                  width: `${cssW}px`,
                  height: `${cssH}px`,
                  display: 'block',
                  backgroundColor: '#000000',
                  outline: 'none',
                  transform: 'translateZ(0)',
                  backfaceVisibility: 'hidden',
                  willChange: 'transform',
                  imageRendering: 'auto'
                };
              }
              return {
                width: `${desktopDimensions.width}px`,
                height: `${desktopDimensions.height}px`,
                minWidth: `${desktopDimensions.width}px`,
                minHeight: `${desktopDimensions.height}px`,
                display: 'block',
                backgroundColor: '#000000',
                outline: 'none',
                transform: 'translateZ(0)',
                backfaceVisibility: 'hidden',
                willChange: 'transform',
                imageRendering: 'auto'
              };
            })()}
          />
        </div>
      </div>

      {/* Overlay visual cuando se arrastra un archivo sobre la pantalla RDP */}
      {isDraggingOver && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.88)',
            backdropFilter: 'blur(6px)',
            border: '3px dashed #3b82f6',
            zIndex: 50,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#ffffff',
            pointerEvents: 'none'
          }}
        >
          <i className="pi pi-cloud-upload text-blue-400 mb-3" style={{ fontSize: '3.5rem' }}></i>
          <h3 className="m-0 font-medium text-white">{tSession('rdp.dropFiles')}</h3>
          <p className="m-0 mt-1 text-sm text-gray-300">{tSession('rdp.dropFilesHint')}</p>
        </div>
      )}

      {/* Indicador flotante de progreso de transferencias activas */}
      {Object.keys(activeTransfers).length > 0 && (() => {
        const transferEntries = Object.entries(activeTransfers);
        const pendingIds = listPendingDownloadIds(activeTransfers);
        const header = localizeTransferHeader(getTransferOverlayHeader(activeTransfers), tSession);
        const stopOverlayEvent = (e) => {
          e.stopPropagation();
        };
        return (
        <div
          onMouseDown={stopOverlayEvent}
          onMouseUp={stopOverlayEvent}
          onPointerDown={stopOverlayEvent}
          onClick={stopOverlayEvent}
          style={{
            position: 'absolute',
            bottom: '16px',
            right: '16px',
            backgroundColor: 'rgba(20, 24, 33, 0.94)',
            backdropFilter: 'blur(8px)',
            border: `1px solid ${header.borderColor}`,
            borderRadius: '8px',
            padding: '10px 14px',
            zIndex: 100,
            minWidth: '280px',
            maxWidth: '380px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)'
          }}
        >
          <div className="text-xs font-semibold mb-2 flex align-items-center justify-content-between" style={{ color: header.headerColor }}>
            <span>{header.headerLabel}</span>
            <i className={`${header.headerIcon} text-xs`}></i>
          </div>
          {header.hint && (
            <p className="m-0 mb-2 text-xs text-gray-400">{header.hint}</p>
          )}
          {pendingIds.length > 1 && (
            <div className="flex gap-2 mb-2">
              <button
                type="button"
                className="p-button p-button-text p-button-sm"
                onClick={(e) => {
                  stopOverlayEvent(e);
                  void startAllPendingDownloads();
                }}
              >
                {tSession('rdp.downloadAll')}
              </button>
              <button
                type="button"
                className="p-button p-button-text p-button-sm p-button-secondary"
                onClick={(e) => {
                  stopOverlayEvent(e);
                  discardAllPendingDownloads();
                }}
              >
                {tSession('rdp.discardAll')}
              </button>
            </div>
          )}
          {transferEntries.map(([id, t]) => {
            const isPending = t.status === 'pending';
            const isReady = t.status === 'ready';
            const isPasting = t.status === 'pasting';
            const isActive = t.status === 'active' || !t.status;
            const isComplete = t.status === 'complete';
            const isError = t.status === 'error';
            const sizeLabel = formatTransferSize(t.size);
            const itemColor = isComplete ? '#4ade80' : (isError ? '#f87171' : (isPending || isReady ? '#38bdf8' : '#93c5fd'));
            const itemLabel = isComplete
              ? (t.type === 'upload' ? tSession('rdp.pasted') : tSession('rdp.ready'))
              : (isError ? tSession('rdp.sessionTab.error') : (isReady ? 'Ctrl+V' : (isPending ? (sizeLabel || tSession('rdp.copied')) : `${Math.round(t.percentage || 0)}%`)));
            const actionLabel = isPending ? tSession('rdp.discard') : (isReady ? tSession('rdp.hide') : tSession('rdp.cancel'));
            const showCancel = isPending || isReady || isPasting || isActive;
            return (
            <div key={id} className="mb-2 last:mb-0">
              <div className="flex justify-content-between text-xs text-gray-300 mb-1 align-items-center gap-2">
                <span className="text-truncate" style={{ maxWidth: '160px' }} title={t.name}>{t.name}</span>
                <span className="font-medium white-space-nowrap" style={{ color: itemColor }}>{itemLabel}</span>
              </div>
              {isPending && (
                <div className="flex align-items-center gap-1 mb-1">
                  <button
                    type="button"
                    className="p-button p-button-text p-button-sm"
                    onClick={(e) => {
                      stopOverlayEvent(e);
                      void startDownloadById(id);
                    }}
                  >
                    {tSession('rdp.download')}
                  </button>
                  <button
                    type="button"
                    className="p-button p-button-text p-button-sm p-button-secondary"
                    onClick={(e) => {
                      stopOverlayEvent(e);
                      cancelTransferById(id);
                    }}
                  >
                    {tSession('rdp.discard')}
                  </button>
                </div>
              )}
              {!isPending && showCancel && (
                <div className="flex justify-content-end mb-1">
                  <button
                    type="button"
                    className="p-button p-button-text p-button-sm p-button-secondary"
                    onClick={(e) => {
                      stopOverlayEvent(e);
                      cancelTransferById(id);
                    }}
                  >
                    {actionLabel}
                  </button>
                </div>
              )}
              {!isReady && !isPending && (
                <ProgressBar
                  value={isComplete ? 100 : Math.round(t.percentage || 0)}
                  showValue={false}
                  style={{ height: '4px' }}
                  color={isComplete ? '#4ade80' : (isError ? '#f87171' : undefined)}
                />
              )}
            </div>
            );
          })}
        </div>
        );
      })()}

      {/* Overlays de estado (Cargando / Error / Desconectado) encima del canvas */}
      {connectionState === 'connecting' && (
        <div
          className="flex flex-column align-items-center justify-content-center text-white gap-3"
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: '#141821',
            zIndex: 10
          }}
        >
          <ProgressSpinner style={{ width: '50px', height: '50px' }} />
          <h4 className="m-0 font-medium text-blue-400">{tSession('rdp.connecting')}</h4>
          <p className="m-0 text-xs text-gray-400">{tSession('rdp.connectingHint')}</p>
        </div>
      )}

      {/* Overlays de estado: Desconectado o Error */}
      {(connectionState === 'disconnected' || connectionState === 'error') && (
        <div
          className="flex flex-column align-items-center justify-content-center text-white p-4"
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(20, 24, 33, 0.96)',
            backdropFilter: 'blur(8px)',
            zIndex: 30,
            overflowY: 'auto'
          }}
        >
          <div
            style={{
              backgroundColor: '#1a1f2c',
              border: `1px solid ${
                disconnectDetails?.severity === 'danger'
                  ? 'rgba(239, 68, 68, 0.4)'
                  : disconnectDetails?.severity === 'warn'
                  ? 'rgba(245, 158, 11, 0.4)'
                  : 'rgba(59, 130, 246, 0.4)'
              }`,
              borderRadius: '12px',
              padding: '28px 36px',
              maxWidth: '520px',
              width: '100%',
              boxShadow: '0 16px 36px rgba(0, 0, 0, 0.6)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '16px'
            }}
          >
            {/* Icono de estado con aura */}
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor:
                  disconnectDetails?.severity === 'danger'
                    ? 'rgba(239, 68, 68, 0.15)'
                    : disconnectDetails?.severity === 'warn'
                    ? 'rgba(245, 158, 11, 0.15)'
                    : 'rgba(59, 130, 246, 0.15)',
                boxShadow:
                  disconnectDetails?.severity === 'danger'
                    ? '0 0 20px rgba(239, 68, 68, 0.25)'
                    : disconnectDetails?.severity === 'warn'
                    ? '0 0 20px rgba(245, 158, 11, 0.25)'
                    : '0 0 20px rgba(59, 130, 246, 0.25)'
              }}
            >
              <i
                className={
                  disconnectDetails?.icon ||
                  (connectionState === 'error' ? 'pi pi-exclamation-triangle' : 'pi pi-desktop')
                }
                style={{
                  fontSize: '2rem',
                  color:
                    disconnectDetails?.severity === 'danger'
                      ? '#ef4444'
                      : disconnectDetails?.severity === 'warn'
                      ? '#f59e0b'
                      : '#38bdf8'
                }}
              />
            </div>

            {/* Badge de categoría */}
            {disconnectDetails?.badge && (
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  padding: '3px 10px',
                  borderRadius: '12px',
                  backgroundColor:
                    disconnectDetails?.severity === 'danger'
                      ? 'rgba(239, 68, 68, 0.2)'
                      : disconnectDetails?.severity === 'warn'
                      ? 'rgba(245, 158, 11, 0.2)'
                      : 'rgba(59, 130, 246, 0.2)',
                  color:
                    disconnectDetails?.severity === 'danger'
                      ? '#fca5a5'
                      : disconnectDetails?.severity === 'warn'
                      ? '#fde68a'
                      : '#93c5fd'
                }}
              >
                {localizedDisconnect?.badge || disconnectDetails.badge}
              </span>
            )}

            {/* Título principal */}
            <h3 className="m-0 text-xl font-semibold text-white">
              {localizedDisconnect?.title || (connectionState === 'error' ? tSession('rdp.connectionError') : tSession('rdp.sessionEnded'))}
            </h3>

            {/* Host Badge */}
            <div
              className="flex align-items-center gap-2 px-2 py-1"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.05)',
                borderRadius: '6px',
                fontSize: '12px',
                color: '#94a3b8'
              }}
            >
              <i className="pi pi-desktop text-xs"></i>
              <span>{rdpConfig?.hostname || rdpConfig?.server || tSession('rdp.serverFallback')}:{rdpConfig?.port || 3389}</span>
              {rdpConfig?.username && (
                <>
                  <span style={{ opacity: 0.4 }}>•</span>
                  <span>{rdpConfig.username}</span>
                </>
              )}
            </div>

            {/* Descripción en lenguaje natural */}
            <p className="m-0 text-sm text-gray-300 line-height-3">
              {localizedDisconnect?.description || errorMessage || tSession('rdp.sessionClosed')}
            </p>

            {/* Sugerencia o consejo de acción */}
            {(localizedDisconnect?.suggestion || disconnectDetails?.suggestion) && (
              <p className="m-0 text-xs text-blue-300 font-medium">
                {localizedDisconnect?.suggestion || disconnectDetails.suggestion}
              </p>
            )}

            {/* Botones de acción principales */}
            <div className="flex align-items-center gap-3 mt-2 w-full justify-content-center">
              <Button
                label={tSession('rdp.reconnect')}
                icon="pi pi-replay"
                className="p-button-sm font-semibold"
                style={{
                  backgroundColor: '#00f0ff',
                  borderColor: '#00f0ff',
                  color: '#0a0d14',
                  boxShadow: '0 0 12px rgba(0, 240, 255, 0.35)',
                  minWidth: '130px'
                }}
                onClick={handleReconnect}
              />
              <Button
                label={tSession('rdp.closeTab')}
                icon="pi pi-times"
                className="p-button-outlined p-button-secondary p-button-sm"
                style={{
                  borderColor: 'rgba(148, 163, 184, 0.4)',
                  color: '#cbd5e1',
                  minWidth: '130px'
                }}
                onClick={handleCloseTab}
              />
            </div>

            {/* Diagnóstico técnico desplegable */}
            {disconnectDetails?.rawReason && (
              <div className="w-full mt-2" style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowDiagnostics(prev => !prev)}
                  className="flex align-items-center justify-content-center gap-2 w-full p-1"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    fontSize: '11px',
                    cursor: 'pointer',
                    outline: 'none'
                  }}
                >
                  <i className={`pi ${showDiagnostics ? 'pi-chevron-up' : 'pi-chevron-down'}`} style={{ fontSize: '10px' }}></i>
                  <span>{showDiagnostics ? tSession('rdp.hideDiagnostics') : tSession('rdp.showDiagnostics')}</span>
                </button>

                {showDiagnostics && (
                  <div
                    className="mt-2 p-2 text-left text-xs font-mono"
                    style={{
                      backgroundColor: 'rgba(0, 0, 0, 0.35)',
                      borderRadius: '6px',
                      color: '#94a3b8',
                      maxHeight: '120px',
                      overflowY: 'auto',
                      wordBreak: 'break-all'
                    }}
                  >
                    <div><strong className="text-gray-400">{tSession('rdp.diagTime')}</strong> {disconnectDetails.timestamp || 'N/A'}</div>
                    <div><strong className="text-gray-400">{tSession('rdp.diagReason')}</strong> {disconnectDetails.rawReason}</div>
                    {disconnectDetails.category && (
                      <div><strong className="text-gray-400">{tSession('rdp.diagCategory')}</strong> {disconnectDetails.category}</div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Barra flotante de utilidades RDP Cyberpunk (HTML5 Canvas) */}
      {connectionState === 'connected' && (
        <div
          onMouseEnter={() => setIsToolbarHovered(true)}
          onMouseLeave={() => setIsToolbarHovered(false)}
          className={`ironrdp-toolbar-wrapper ${(isToolbarPinned || isToolbarHovered || showResolutionMenu) ? 'is-visible' : 'is-hidden'}`}
        >
          <div className="ironrdp-cyber-bar">
            {/* Host Badge */}
            <span className="ironrdp-badge-host">
              <i className="pi pi-globe"></i>
              <span>{rdpConfig?.hostname || rdpConfig?.server || tSession('rdp.webRdp')}</span>
            </span>

            <span className="ironrdp-cyber-divider" />

            <span
              className="ironrdp-badge-resolution is-fixed"
              title={tSession('rdp.codecTitle')}
            >
              <i className={`pi ${negotiatedCodec === 'h264' ? 'pi-video' : 'pi-bolt'}`} style={{ marginRight: '5px' }}></i>
              <span>{negotiatedCodec === 'h264' ? 'EGFX · H.264' : negotiatedCodec === 'clear' ? 'EGFX · ClearCodec' : negotiatedCodec === 'progressive' ? 'EGFX · Progressive' : negotiatedCodec === 'bitmap' ? 'Bitmap' : '—'}</span>
            </span>

            <span className="ironrdp-cyber-divider" />

            {/* Resolution Selector Popover */}
            <div ref={resolutionMenuRef} className="ironrdp-res-wrapper">
              <button
                type="button"
                className={`ironrdp-badge-resolution clickable ${isAutoResize ? 'is-auto' : 'is-fixed'} ${showResolutionMenu ? 'is-open' : ''}`}
                title={tSession('rdp.changeResolution')}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowResolutionMenu(prev => !prev);
                }}
              >
                <i className="pi pi-desktop"></i>
                <span>{desktopDimensions.width}x{desktopDimensions.height}{isAutoResize ? ' (Auto)' : ''}</span>
                <i className={`pi ${showResolutionMenu ? 'pi-chevron-up' : 'pi-chevron-down'}`} style={{ fontSize: '8px', opacity: 0.85, marginLeft: '2px' }}></i>
              </button>

              {showResolutionMenu && (
                <div
                  className="ironrdp-res-dropdown"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="ironrdp-res-header">
                    <span>⚡ {tSession('rdp.resolutionTitle')}</span>
                    <span className="cyber-dot"></span>
                  </div>

                  {/* Opción Ajuste Dinámico (Auto) */}
                  <div
                    className={`ironrdp-res-item ${isAutoResize ? 'is-selected' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectResolution('auto');
                    }}
                  >
                    <div className="ironrdp-res-item-left">
                      <i className="pi pi-sync text-xs"></i>
                      <span>{tSession('rdp.dynamicAdjust')}</span>
                    </div>
                    <span className="ironrdp-res-tag">AUTO</span>
                  </div>

                  {/* Selector de Modo de Escala: Rellenar vs Proporcional */}
                  {isAutoResize && (
                    <div style={{ padding: '6px 12px 8px 12px', display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setScaleMode('fill');
                          try { localStorage.setItem('nodeterm_rdp_scale_mode', 'fill'); } catch (_) {}
                        }}
                        style={{
                          flex: 1,
                          padding: '4px 6px',
                          fontSize: '11px',
                          borderRadius: '4px',
                          border: scaleMode === 'fill' ? '1px solid #00f0ff' : '1px solid rgba(255,255,255,0.1)',
                          backgroundColor: scaleMode === 'fill' ? 'rgba(0, 240, 255, 0.15)' : 'rgba(255,255,255,0.04)',
                          color: scaleMode === 'fill' ? '#00f0ff' : '#94a3b8',
                          cursor: 'pointer'
                        }}
                      >
                        {tSession('rdp.fillNoBars')}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setScaleMode('proportional');
                          try { localStorage.setItem('nodeterm_rdp_scale_mode', 'proportional'); } catch (_) {}
                        }}
                        style={{
                          flex: 1,
                          padding: '4px 6px',
                          fontSize: '11px',
                          borderRadius: '4px',
                          border: scaleMode === 'proportional' ? '1px solid #00f0ff' : '1px solid rgba(255,255,255,0.1)',
                          backgroundColor: scaleMode === 'proportional' ? 'rgba(0, 240, 255, 0.15)' : 'rgba(255,255,255,0.04)',
                          color: scaleMode === 'proportional' ? '#00f0ff' : '#94a3b8',
                          cursor: 'pointer'
                        }}
                      >
                        {tSession('rdp.proportional')}
                      </button>
                    </div>
                  )}

                  <div className="ironrdp-res-divider" />

                  {/* Lista de resoluciones predefinidas */}
                  <div className="ironrdp-res-list">
                    {RESOLUTION_OPTIONS.map((opt) => {
                      const isSelected = !isAutoResize && desktopDimensions.width === opt.width && desktopDimensions.height === opt.height;
                      return (
                        <div
                          key={opt.label}
                          className={`ironrdp-res-item ${isSelected ? 'is-selected' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectResolution(opt.label);
                          }}
                        >
                          <div className="ironrdp-res-item-left">
                            {isSelected ? (
                              <i className="pi pi-check text-xs" style={{ color: '#00f0ff' }}></i>
                            ) : (
                              <i className="pi pi-stop text-xs" style={{ opacity: 0.3, fontSize: '6px' }}></i>
                            )}
                            <span>{opt.label}</span>
                          </div>
                          <span className="ironrdp-res-tag">{opt.tag}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Footer con opción de reconectar con la resolución seleccionada */}
                  <div className="ironrdp-res-divider" />
                  <div
                    style={{
                      padding: '8px 10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '11px',
                      color: '#94a3b8',
                      backgroundColor: 'rgba(0, 0, 0, 0.25)',
                      borderBottomLeftRadius: '6px',
                      borderBottomRightRadius: '6px'
                    }}
                  >
                    <span style={{ fontSize: '10px', opacity: 0.85 }}>{tSession('rdp.nativeDesktopQuestion')}</span>
                    <button
                      type="button"
                      style={{
                        background: 'rgba(0, 240, 255, 0.12)',
                        border: '1px solid rgba(0, 240, 255, 0.4)',
                        color: '#00f0ff',
                        borderRadius: '4px',
                        padding: '3px 8px',
                        fontSize: '10px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        transition: 'all 0.15s ease'
                      }}
                      title={tSession('rdp.reconnectNativeTitle')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowResolutionMenu(false);
                        handleReconnect();
                      }}
                    >
                      <i className="pi pi-refresh" style={{ fontSize: '9px' }}></i>
                      <span>{tSession('rdp.reconnect')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <span className="ironrdp-cyber-divider" />

            <button
              type="button"
              className="ironrdp-cyber-btn ironrdp-cyber-btn-cad"
              title={tSession('rdp.sendCtrlAltDel')}
              onClick={handleSendCtrlAltDel}
            >
              <i className="pi pi-key"></i>
              <span>Ctrl+Alt+Del</span>
            </button>

            <button
              type="button"
              className="ironrdp-cyber-btn ironrdp-cyber-btn-win"
              title={tSession('rdp.sendWinKey')}
              onClick={handleSendWinKey}
            >
              <i className="pi pi-microsoft"></i>
              <span>Win</span>
            </button>

            <button
              type="button"
              className="ironrdp-cyber-btn ironrdp-cyber-btn-clip"
              title={tSession('rdp.sendClipboard')}
              onClick={() => setShowClipboardDialog(true)}
            >
              <i className="pi pi-send"></i>
            </button>

            {isPrinterEnabled && (
              <span
                className="ironrdp-cyber-badge-printer"
                title={tSession('rdp.printerTitle')}
              >
                <i className="pi pi-print"></i>
                <span>PDF</span>
              </span>
            )}

            {isDriveEnabled && (
              <button
                type="button"
                className="ironrdp-cyber-btn ironrdp-cyber-btn-upload"
                title={tSession('rdp.uploadFiles')}
                onClick={async () => {
                  if (fileTransferProviderRef.current) {
                    try {
                      const files = await fileTransferProviderRef.current.showFilePicker({ multiple: true });
                      if (files && files.length) {
                        await uploadFilesSafely(fileTransferProviderRef.current, files);
                      }
                    } catch (e) {
                      console.warn('Selector de archivos cancelado o error:', e);
                    }
                  }
                }}
              >
                <i className="pi pi-upload"></i>
              </button>
            )}

            <button
              type="button"
              className="ironrdp-cyber-btn ironrdp-cyber-btn-screen"
              title={tSession('rdp.fullscreen')}
              onClick={handleToggleFullscreen}
            >
              <i className="pi pi-window-maximize"></i>
            </button>

            <button
              type="button"
              className={`ironrdp-cyber-btn ironrdp-cyber-btn-pin ${isToolbarPinned ? 'active' : ''}`}
              title={isToolbarPinned ? tSession('rdp.unpinToolbar') : tSession('rdp.pinToolbar')}
              onClick={() => setIsToolbarPinned(!isToolbarPinned)}
            >
              <i className={isToolbarPinned ? "pi pi-bookmark-fill" : "pi pi-bookmark"}></i>
            </button>
          </div>
          {!(isToolbarPinned || isToolbarHovered) && (
            <div
              onClick={() => setIsToolbarPinned(true)}
              className="ironrdp-cyber-handle"
              title={tSession('rdp.showToolbar')}
            >
              <i className="pi pi-chevron-down"></i>
            </div>
          )}
        </div>
      )}

      {/* Diálogo para inyectar texto */}
      <AppDialog
        headerTitle={tSession('rdp.clipboardDialogTitle')}
        headerIcon="pi pi-clipboard"
        visible={showClipboardDialog}
        size="md"
        style={{ width: '420px' }}
        onHide={() => setShowClipboardDialog(false)}
        confirmLabel={tSession('rdp.send')}
        confirmIcon="pi pi-check"
        onConfirm={async () => {
          if (sessionRef.current && clipboardText) {
            try {
              const text = limitClipboardPayload(clipboardText);
              if (!text) {
                toastRef.current?.show({
                  severity: 'warn',
                  summary: tSession('rdp.textTooLarge'),
                  detail: tSession('rdp.textTooLargeDetail'),
                  life: 4000
                });
                return;
              }
              localClipboardCacheRef.current = text;
              await enqueueClipboardSend(text, 'diálogo manual');
              markUserInput();

              const transaction = new Backend.InputTransaction();
              for (const char of text) {
                transaction.addEvent(Backend.DeviceEvent.unicodePressed(char));
                transaction.addEvent(Backend.DeviceEvent.unicodeReleased(char));
              }
              sessionRef.current.applyInputs(transaction);
              setShowClipboardDialog(false);
              setClipboardText('');
              toastRef.current?.show({
                severity: 'success',
                summary: tSession('rdp.textSent'),
                detail: tSession('rdp.textSentDetail'),
                life: 2500
              });
            } catch (e) {
              console.error('Error enviando texto:', e);
            }
          }
        }}
      >
        <div className="flex flex-column gap-2">
          <label className="text-xs text-color-secondary">{tSession('rdp.clipboardDialogHint')}</label>
          <InputTextarea
            value={clipboardText}
            onChange={(e) => setClipboardText(e.target.value)}
            rows={4}
            autoFocus
            style={{ width: '100%', resize: 'none' }}
          />
        </div>
      </AppDialog>
    </div>
  );
});

IronRdpCanvasTab.displayName = 'IronRdpCanvasTab';

export default IronRdpCanvasTab;
