import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'primereact/button';
import { Tree } from 'primereact/tree';
import { ContextMenu } from 'primereact/contextmenu';
import { ProgressSpinner } from 'primereact/progressspinner';
import { ProgressBar } from 'primereact/progressbar';
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';
import { SSHIconRenderer, SSHIconPresets } from './SSHIconSelector';
import { uiThemes } from '../themes/ui-themes';
import { appConfirm } from './ui/AppConfirm';
import AppDialog from './ui/AppDialog';
import { useTranslation } from '../i18n/hooks/useTranslation';
import '../styles/ssh-monitor.css';

// Helper para obtener colores del tema
const getThemeColors = (themeName) => {
    const theme = uiThemes[themeName] || uiThemes['Light'];
    return theme?.colors || {};
};

const hexToRgba = (color, alpha = 1) => {
    if (!color || typeof color !== 'string') return `rgba(13, 17, 23, ${alpha})`;
    if (color.startsWith('rgba') || color.startsWith('hsla')) return color;
    let clean = color.replace('#', '').trim();
    if (clean.length === 3) clean = clean.split('').map(c => c + c).join('');
    if (clean.length === 6) {
        const num = parseInt(clean, 16);
        return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
    }
    return color;
};

const getSyncPath = (fromSide, currentPathA, newPathA, currentPathB) => {
    if (!currentPathA || !newPathA || !currentPathB) return null;
    const sepA = fromSide === 'remote' ? '/' : (currentPathA.includes('\\') ? '\\' : '/');
    const sepB = fromSide === 'remote' ? (currentPathB.includes('\\') ? '\\' : '/') : '/';

    const normA_curr = currentPathA.endsWith(sepA) && currentPathA.length > 1 && !currentPathA.endsWith(':\\') ? currentPathA.slice(0, -1) : currentPathA;
    const normA_new = newPathA.endsWith(sepA) && newPathA.length > 1 && !newPathA.endsWith(':\\') ? newPathA.slice(0, -1) : newPathA;
    const normB_curr = currentPathB.endsWith(sepB) && currentPathB.length > 1 && !currentPathB.endsWith(':\\') ? currentPathB.slice(0, -1) : currentPathB;

    const getParentPath = (p, sep) => {
        let temp = p;
        if (temp.endsWith(sep) && temp.length > 1) temp = temp.slice(0, -1);
        const idx = temp.lastIndexOf(sep);
        if (idx < 0) return null;
        const res = temp.substring(0, idx === 2 && temp.includes(':') ? 3 : (idx === 0 ? 1 : idx));
        return res;
    };

    // 1. Check if going UP
    const parentA = getParentPath(normA_curr, sepA);
    if (parentA && normA_new === parentA) {
        return getParentPath(normB_curr, sepB);
    }

    // 2. Check if going DOWN (entering a subfolder)
    if (normA_new.startsWith(normA_curr)) {
        let rel = normA_new.substring(normA_curr.length);
        if (rel.startsWith(sepA)) rel = rel.substring(1);
        
        const relB = rel.split(sepA).join(sepB);
        return normB_curr.endsWith(sepB) ? `${normB_curr}${relB}` : `${normB_curr}${sepB}${relB}`;
    }

    return null;
};

const FileExplorer = ({ tabId, tab, sshConfig, onClose, iconTheme = 'material', explorerFont = 'Segoe UI', explorerColorTheme = 'Light', setExplorerColorTheme, explorerFontSize = 15, isStandaloneTab = false }) => {
    const { t, locale } = useTranslation('common');
    // Password Prompt States
    const [passwordPromptVisible, setPasswordPromptVisible] = useState(false);
    const [promptPassword, setPromptPassword] = useState('');
    const [customPassword, setCustomPassword] = useState(null);
    const customPasswordRef = useRef(null);

    const handlePasswordSubmit = useCallback((password) => {
        customPasswordRef.current = password;
        setCustomPassword(password);
    }, []);

    // Wrapper to intercept and route to correct preload wrapper (sftp vs ssh)
    const invokeRemote = useCallback(async (channel, args) => {
        const fileExplorer = window.electron?.fileExplorer;
        const rawInvoke = window.electron?.ipcRenderer?.invoke;
        if (!rawInvoke) return null;
        if (!fileExplorer) return rawInvoke(channel, args);

        const { path, sshConfig: argSshConfig, remotePath, localPath, isDirectory, oldPath, newPath, transferId } = args || {};
        const activePassword = customPasswordRef.current;
        const finalConfig = {
            ...(argSshConfig || sshConfig),
            password: activePassword !== null ? activePassword : (argSshConfig?.password || sshConfig?.password)
        };

        switch (channel) {
            case 'ssh:get-home-directory':
                return fileExplorer.getHomeDirectory(tabId, finalConfig);
            case 'ssh:list-files':
                return fileExplorer.listFiles(tabId, path, finalConfig);
            case 'ssh:create-directory':
                return fileExplorer.createDirectory(tabId, remotePath, finalConfig);
            case 'ssh:rename-file':
                return fileExplorer.renameFile(tabId, oldPath, newPath, finalConfig);
            case 'ssh:delete-file':
                return fileExplorer.deleteFile(tabId, remotePath, isDirectory, finalConfig);
            case 'ssh:download-file':
                return fileExplorer.downloadFile(tabId, remotePath, localPath, finalConfig);
            case 'ssh:upload-file':
                return fileExplorer.uploadFile(tabId, localPath, remotePath, finalConfig);
            default:
                return rawInvoke(channel, args);
        }
    }, [tabId, sshConfig]);

    // ---- Remote State ----
    const [remoteNodes, setRemoteNodes] = useState([]);
    const [remoteExpandedKeys, setRemoteExpandedKeys] = useState({});
    const [remoteSelectedKey, setRemoteSelectedKey] = useState(null);
    const [remoteSelectedKeys, setRemoteSelectedKeys] = useState(new Set()); // multi-select
    const [remoteLoadingPaths, setRemoteLoadingPaths] = useState({});
    const remoteLastClickedKey = useRef(null);

    // ---- Local State ----
    const [localNodes, setLocalNodes] = useState([]);
    const [localExpandedKeys, setLocalExpandedKeys] = useState({});
    const [localSelectedKey, setLocalSelectedKey] = useState(null);
    const [localSelectedKeys, setLocalSelectedKeys] = useState(new Set()); // multi-select
    const [localLoadingPaths, setLocalLoadingPaths] = useState({});
    const localLastClickedKey = useRef(null);

    // ---- Current Path Tracking ----
    const [remoteCurrentPath, setRemoteCurrentPath] = useState(null);
    const [localCurrentPath, setLocalCurrentPath] = useState(null);

    const [tempRemotePath, setTempRemotePath] = useState('');
    const [tempLocalPath, setTempLocalPath] = useState('');

    useEffect(() => {
        setTempRemotePath(remoteCurrentPath || '');
    }, [remoteCurrentPath]);

    useEffect(() => {
        setTempLocalPath(localCurrentPath || '');
    }, [localCurrentPath]);

    const [syncNavigation, setSyncNavigation] = useState(() => {
        return localStorage.getItem('ssh_file_explorer_sync_navigation') === 'true';
    });

    // ---- Shared State ----
    const [globalLoading, setGlobalLoading] = useState(false);
    const [remoteInitialLoading, setRemoteInitialLoading] = useState(true);
    const [localInitialLoading, setLocalInitialLoading] = useState(true);
    const [contextItems, setContextItems] = useState([]);
    const contextMenuRef = useRef(null);
    const [createDialogVisible, setCreateDialogVisible] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');
    const [pendingBaseDir, setPendingBaseDir] = useState(null);
    const [pendingCreateSide, setPendingCreateSide] = useState(null); // 'local' | 'remote'
    const [dragOverKey, setDragOverKey] = useState(null); // key of node being dragged over

    // Resizing state
    const [panelLeft, setPanelLeft] = useState(() => {
        const saved = localStorage.getItem('ssh_file_explorer_panel_left');
        const parsed = saved ? parseFloat(saved) : 25; // Default wider for dual pane
        return isNaN(parsed) ? 25 : parsed;
    });
    const [isResizing, setIsResizing] = useState(false);
    // Split pane resizing state
    const [splitPercent, setSplitPercent] = useState(() => {
        const saved = localStorage.getItem('ssh_file_explorer_split_percent');
        const parsed = saved ? parseFloat(saved) : 50;
        return isNaN(parsed) ? 50 : Math.max(10, Math.min(parsed, 90));
    });
    const [isResizingSplit, setIsResizingSplit] = useState(false);
    const splitPercentRef = useRef(splitPercent);
    useEffect(() => {
        splitPercentRef.current = splitPercent;
    }, [splitPercent]);
    const resizeSplitStateRef = useRef({ isResizing: false, startX: 0, startSplitPercent: 50, containerWidth: 0 });
    const [hasMounted, setHasMounted] = useState(false);
    const [opacity, setOpacity] = useState(() => {
        const saved = localStorage.getItem('ssh_file_explorer_opacity');
        return saved ? parseFloat(saved) : 0.95;
    });
    const [isOpacityMenuOpen, setIsOpacityMenuOpen] = useState(false);
    const opacityMenuRef = useRef(null);
    const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);
    const themeMenuRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (opacityMenuRef.current && !opacityMenuRef.current.contains(event.target)) {
                setIsOpacityMenuOpen(false);
            }
            if (themeMenuRef.current && !themeMenuRef.current.contains(event.target)) {
                setIsThemeMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const [showHidden, setShowHidden] = useState(() => {
        const saved = localStorage.getItem('ssh_file_explorer_show_hidden');
        return saved === 'true';
    });

    // ---- Transfer Progress State ----
    const [activeTransfer, setActiveTransfer] = useState(null);
    // { type, fileName, transferred, total, speed, eta, startTime, active }

    // Use a stable key based on the host/user to persist history across sessions
    const storageKey = useMemo(() => {
        if (sshConfig && sshConfig.host) {
            return `ssh_transfer_log_${sshConfig.host}_${sshConfig.username || 'root'}`;
        }
        return `ssh_transfer_log_${tabId}`;
    }, [sshConfig, tabId]);

    const [transferLog, setTransferLog] = useState(() => {
        const saved = localStorage.getItem(storageKey);
        if (!saved) return [];
        try {
            const parsed = JSON.parse(saved);
            return (Array.isArray(parsed) ? parsed : []).map(entry => ({
                ...entry,
                timestamp: entry.timestamp ? new Date(entry.timestamp) : null
            }));
        } catch (e) {
            return [];
        }
    });
    // [{ id, type, fileName, size, speed, duration, success, error, timestamp }]
    const [showTransferLog, setShowTransferLog] = useState(false);
    const [transferStationHeight, setTransferStationHeight] = useState(() => {
        const saved = localStorage.getItem('ssh_file_explorer_transfer_station_height');
        if (!saved) return null;
        const parsed = parseInt(saved, 10);
        return Number.isFinite(parsed) ? Math.max(96, Math.min(parsed, 620)) : null;
    });
    const [transferLogHeight, setTransferLogHeight] = useState(() => {
        const saved = localStorage.getItem('ssh_file_explorer_log_height');
        const parsed = saved ? parseInt(saved, 10) : 160;
        return Number.isFinite(parsed) ? Math.max(72, Math.min(parsed, 520)) : 160;
    });
    const [showTransferStationManual, setShowTransferStationManual] = useState(() => {
        const saved = localStorage.getItem('ssh_file_explorer_show_transfer_station');
        return saved !== 'false';
    });
    const [operationStatus, setOperationStatus] = useState(null);
    const [pausedTransfer, setPausedTransfer] = useState(null);
    // { message: string, loading: boolean }

    // Breadcrumb editing states
    const [isEditingRemotePath, setIsEditingRemotePath] = useState(false);
    const [isEditingLocalPath, setIsEditingLocalPath] = useState(false);


    // Refs for speed/timing (avoid stale closures)
    const activeTransferMetaRef = useRef(null);
    const transferStartTimeRef = useRef(null);
    const lastProgressTimeRef = useRef(null);
    const lastProgressBytesRef = useRef(0);
    const logResizeStateRef = useRef({ active: false, startY: 0, startHeight: 160 });
    const transferStationResizeStateRef = useRef({ active: false, startY: 0, startHeight: 190 });

    const panelLeftRef = useRef(panelLeft);
    const resizeStateRef = useRef({ isResizing: false, startX: 0, startLeftPx: 0, parentWidth: 0 });

    const notify = useCallback((severity, summary, detailMessage) => {
        if (window.toast && window.toast.current) {
            window.toast.current.show({ severity, summary, detail: detailMessage, life: 4000 });
        } else {
            console[severity === 'error' ? 'error' : 'log']('[SSHFileExplorer]', summary, detailMessage);
        }
    }, []);

    // ---- Transfer helpers ----
    const formatSpeed = useCallback((bytesPerSec) => {
        if (!bytesPerSec || bytesPerSec <= 0) return '';
        if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
        if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
        return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
    }, []);

    const formatETA = useCallback((seconds) => {
        if (!seconds || seconds <= 0) return '';
        if (seconds < 60) return `${Math.round(seconds)}s`;
        if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
        return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
    }, []);

    const formatDuration = useCallback((seconds) => {
        if (!seconds || seconds <= 0) return '<1s';
        if (seconds < 60) return `${seconds.toFixed(1)}s`;
        return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
    }, []);

    const startTransfer = useCallback((type, fileName, totalSize = 0, transferMeta = {}) => {
        const now = Date.now();
        const generatedId = transferMeta.transferId || `${tabId || 'tab'}-${type}-${now}-${Math.floor(Math.random() * 10000)}`;
        transferStartTimeRef.current = now;
        lastProgressTimeRef.current = now;
        lastProgressBytesRef.current = 0;
        activeTransferMetaRef.current = { type, fileName, total: totalSize, startTime: now, ...transferMeta, transferId: generatedId };
        setActiveTransfer({
            type, fileName, transferred: 0, total: totalSize,
            speed: 0, eta: 0, startTime: now, active: true,
            status: 'running',
            transferId: generatedId,
            localPath: transferMeta.localPath || null,
            remotePath: transferMeta.remotePath || null
        });
        // Auto-show when transfer starts
        setShowTransferStationManual(true);
        return generatedId;
    }, [tabId]);

    const completeTransfer = useCallback((success, errorMsg = null, status = 'finished') => {
        const meta = activeTransferMetaRef.current;
        if (meta) {
            const duration = (Date.now() - meta.startTime) / 1000;
            const avgSpeed = duration > 0 && meta.total > 0 ? meta.total / duration : 0;
            setTransferLog(log => [{
                id: Date.now(),
                type: meta.type,
                fileName: meta.fileName,
                size: meta.total,
                speed: avgSpeed,
                duration,
                success,
                status,
                error: errorMsg,
                timestamp: new Date()
            }, ...log].slice(0, 50));
        }
        activeTransferMetaRef.current = null;
        transferStartTimeRef.current = null;
        lastProgressTimeRef.current = null;
        lastProgressBytesRef.current = 0;
        setActiveTransfer(null);
    }, []);

    const cancelTransferById = useCallback(async (transferId) => {
        if (!transferId) return;
        const invoke = invokeRemote;
        if (!invoke) return;
        try {
            await invoke('ssh:cancel-transfer', { transferId });
        } catch (_) {
            // Si falla, igualmente liberamos estado local
        }
    }, []);

    const handleCancelActiveTransfer = useCallback(async () => {
        if (!activeTransfer) return;
        await cancelTransferById(activeTransfer.transferId);
        completeTransfer(false, t('fileExplorer.cancelledByUser'), 'cancelled');
        notify('warn', t('fileExplorer.transferCancelled'), t('fileExplorer.transferCancelledDetail'));
    }, [activeTransfer, cancelTransferById, completeTransfer, notify]);

    const handlePauseActiveTransfer = useCallback(async () => {
        if (!activeTransfer) return;
        setPausedTransfer({ ...activeTransfer });
        await cancelTransferById(activeTransfer.transferId);
        completeTransfer(false, t('fileExplorer.pausedByUser'), 'paused');
        notify('info', t('fileExplorer.transferPaused'), t('fileExplorer.transferPausedDetail'));
    }, [activeTransfer, cancelTransferById, completeTransfer, notify]);

    const handleResumePausedTransfer = useCallback(async () => {
        if (!pausedTransfer) return;
        const invoke = invokeRemote;
        if (!invoke) return;
        const nextId = startTransfer(
            pausedTransfer.type,
            pausedTransfer.fileName,
            pausedTransfer.total || 0,
            { localPath: pausedTransfer.localPath, remotePath: pausedTransfer.remotePath }
        );
        try {
            let result;
            if (pausedTransfer.type === 'upload') {
                result = await invoke('ssh:upload-file', {
                    tabId,
                    localPath: pausedTransfer.localPath,
                    remotePath: pausedTransfer.remotePath,
                    sshConfig,
                    transferId: nextId
                });
            } else {
                result = await invoke('ssh:download-file', {
                    tabId,
                    remotePath: pausedTransfer.remotePath,
                    localPath: pausedTransfer.localPath,
                    sshConfig,
                    transferId: nextId
                });
            }
            if (result?.success) {
                completeTransfer(true);
                notify('success', t('fileExplorer.transferResumed'), t('fileExplorer.transferResumedDetail'));
            } else {
                completeTransfer(false, result?.error || t('fileExplorer.resumeFailed'));
                notify('error', t('fileExplorer.resumeError'), result?.error || t('fileExplorer.resumeRelaunchFailed'));
            }
        } catch (error) {
            completeTransfer(false, error?.message || t('fileExplorer.resumeFailed'));
            notify('error', t('fileExplorer.resumeError'), error?.message || t('fileExplorer.resumeRelaunchFailed'));
        } finally {
            setPausedTransfer(null);
        }
    }, [pausedTransfer, startTransfer, tabId, sshConfig, completeTransfer, notify]);
    
    // Persistence: Save log to localStorage whenever it changes
    useEffect(() => {
        if (storageKey && Array.isArray(transferLog)) {
            localStorage.setItem(storageKey, JSON.stringify(transferLog));
        }
    }, [transferLog, storageKey]);

    // ---- IPC Progress Listener ----
    useEffect(() => {
        const ipc = window.electron?.ipcRenderer;
        if (!ipc?.on) return;

        const handleProgress = (data) => {
            if (!data) return;
            // Filtrar por tabId solo si ambos existen y son distintos
            if (data.tabId != null && tabId != null && String(data.tabId) !== String(tabId)) return;

            const rcvTotal = Number(data.total) || 0;
            const rcvTransferred = Number(data.transferred) || 0;
            const rcvSpeed = Number(data.speed) || 0;

            // Actualizar ref de meta con total si mejora
            if (activeTransferMetaRef.current && rcvTotal > (activeTransferMetaRef.current.total || 0)) {
                activeTransferMetaRef.current.total = rcvTotal;
            }

            // Calcular velocidad instantánea en frontend si el backend no la reporta
            const now = Date.now();
            let speed = rcvSpeed;
            if (!speed && lastProgressTimeRef.current) {
                const dt = (now - lastProgressTimeRef.current) / 1000;
                const db = rcvTransferred - lastProgressBytesRef.current;
                if (dt > 0 && db > 0) speed = db / dt;
            }
            lastProgressTimeRef.current = now;
            lastProgressBytesRef.current = rcvTransferred;

            const eta = speed > 0 && rcvTotal > rcvTransferred
                ? (rcvTotal - rcvTransferred) / speed : 0;

            setActiveTransfer(prev => ({
                type: data.type || prev?.type || 'upload',
                fileName: data.fileName || prev?.fileName || '',
                transferred: rcvTransferred,
                total: rcvTotal > 0 ? rcvTotal : (prev?.total || 0),
                speed,
                eta,
                startTime: prev?.startTime || now,
                active: true,
                status: prev?.status || 'running',
                transferId: data.transferId || prev?.transferId || null,
                localPath: prev?.localPath || null,
                remotePath: prev?.remotePath || null
            }));
        };

        const unsubscribe = ipc.on('ssh:transfer-progress', handleProgress);
        return typeof unsubscribe === 'function' ? unsubscribe : undefined;
    }, [tabId]);

    const FILE_ICON_MAP = useMemo(() => ({
        pdf: { icon: 'pi pi-file-pdf', color: '#ff6b6b' },
        doc: { icon: 'pi pi-file-word', color: '#4e8ef7' },
        docx: { icon: 'pi pi-file-word', color: '#4e8ef7' },
        xls: { icon: 'pi pi-file-excel', color: '#43a047' },
        xlsx: { icon: 'pi pi-file-excel', color: '#43a047' },
        csv: { icon: 'pi pi-file-excel', color: '#43a047' },
        ppt: { icon: 'pi pi-file', color: '#ff9800' },
        pptx: { icon: 'pi pi-file', color: '#ff9800' },
        txt: { icon: 'pi pi-file', color: '#bdbdbd' },
        md: { icon: 'pi pi-file', color: '#bdbdbd' },
        json: { icon: 'pi pi-code', color: '#81d4fa' },
        js: { icon: 'pi pi-code', color: '#ffd54f' },
        ts: { icon: 'pi pi-code', color: '#29b6f6' },
        jsx: { icon: 'pi pi-code', color: '#29b6f6' },
        tsx: { icon: 'pi pi-code', color: '#29b6f6' },
        html: { icon: 'pi pi-html5', color: '#ff7043' },
        css: { icon: 'pi pi-palette', color: '#7e57c2' },
        exe: { icon: 'pi pi-microsoft', color: '#90caf9' },
        dmg: { icon: 'pi pi-apple', color: '#9fa8da' },
        gz: { icon: 'pi pi-file-zip', color: '#ffd54f' },
        zip: { icon: 'pi pi-file-zip', color: '#ffd54f' },
        rar: { icon: 'pi pi-file-zip', color: '#ffd54f' },
        tar: { icon: 'pi pi-file-zip', color: '#ffd54f' },
        png: { icon: 'pi pi-image', color: '#ffb74d' },
        jpg: { icon: 'pi pi-image', color: '#ffb74d' },
        jpeg: { icon: 'pi pi-image', color: '#ffb74d' },
        gif: { icon: 'pi pi-image', color: '#ffb74d' }
    }), []);

    const makeKey = useCallback((path) => `fs|${path || 'root'}`, []);

    const joinPath = useCallback((basePath, name) => {
        if (!basePath) return name;
        if (basePath === '/') {
            return `/${name}`;
        }
        return basePath.endsWith('/') ? `${basePath}${name}` : `${basePath}/${name}`;
    }, []);

    const basename = useCallback((fullPath) => {
        if (!fullPath) return '';
        if (fullPath === '/') return fullPath;
        const trimmed = fullPath.endsWith('/') ? fullPath.slice(0, -1) : fullPath;
        const parts = trimmed.split('/');
        return parts[parts.length - 1] || trimmed;
    }, []);

    const sortEntries = useCallback((entries) => {
        return [...entries].sort((a, b) => {
            if (a.type === b.type) {
                return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
            }
            return a.type === 'directory' ? -1 : 1;
        });
    }, []);

    const toTreeNode = useCallback((entry, parentPath) => {
        const fullPath = joinPath(parentPath, entry.name);
        const isDir = (entry.type || '').toLowerCase() === 'directory';
        const extension = !isDir && entry.name.includes('.')
            ? entry.name.split('.').pop().toLowerCase()
            : null;
        const iconInfo = !isDir && extension ? FILE_ICON_MAP[extension] : null;
        return {
            key: makeKey(fullPath),
            label: entry.name,
            data: {
                path: fullPath,
                type: isDir ? 'directory' : 'file',
                parentPath,
                raw: entry,
                iconInfo // keep iconInfo here so template can use it
            },
            // NO icon field — we render it ourselves in the nodeTemplate
            style: iconInfo?.color ? { '--fs-node-color': iconInfo.color } : undefined,
            leaf: !isDir,
            droppable: isDir,
            children: isDir ? undefined : undefined // Lazy load children
        };
    }, [FILE_ICON_MAP, joinPath, makeKey]);

    const updateNodeChildren = useCallback((tree, targetPath, childrenNodes) => {
        let found = false;
        // Structural sharing: solo clona nodos en el camino hacia targetPath
        const updateRecursive = (nodesToUpdate) => {
            let hasChanged = false;
            const nextNodes = nodesToUpdate.map(node => {
                if (node?.data?.path === targetPath) {
                    found = true;
                    hasChanged = true;
                    return {
                        ...node,
                        children: childrenNodes,
                        leaf: childrenNodes.length === 0
                    };
                }
                if (Array.isArray(node.children) && node.children.length > 0) {
                    const nextChildren = updateRecursive(node.children);
                    if (found && nextChildren !== node.children) {
                        hasChanged = true;
                        return {
                            ...node,
                            children: nextChildren
                        };
                    }
                }
                return node;
            });
            return hasChanged ? nextNodes : nodesToUpdate;
        };
        const updated = updateRecursive(tree);
        if (!found) {
            // If the folder we just loaded wasn't in our tree, add it as a new root node
            // This is essential for navigating "Up" beyond the initial root set.
            return [
                ...updated,
                {
                    key: makeKey(targetPath),
                    label: targetPath,
                    data: { path: targetPath, type: 'directory', parentPath: null, isRoot: true },
                    icon: 'pi pi-folder',
                    children: childrenNodes,
                    leaf: childrenNodes.length === 0
                }
            ];
        }
        return updated;
    }, [makeKey]);

    const findNodeByKey = useCallback((tree, key) => {
        for (const node of tree) {
            if (node.key === key) return node;
            if (node.children && node.children.length > 0) {
                const found = findNodeByKey(node.children, key);
                if (found) return found;
            }
        }
        return null;
    }, []);

    const setLoadingForRemotePath = useCallback((path, value) => {
        setRemoteLoadingPaths(prev => {
            if (prev[path] === value) return prev;
            return { ...prev, [path]: value };
        });
    }, []);

    const setLoadingForLocalPath = useCallback((path, value) => {
        setLocalLoadingPaths(prev => {
            if (prev[path] === value) return prev;
            return { ...prev, [path]: value };
        });
    }, []);

    // ---- Remote Methods ----
    const loadRemoteDirectory = useCallback(async (path, { keepExpanded = false } = {}) => {
        if (!path) return;
        try {
            setLoadingForRemotePath(path, true);
            const invoke = invokeRemote;
            if (!invoke) return;

            const result = await invoke('ssh:list-files', { tabId, path, sshConfig });
            if (result && result.success) {
                const validFiles = (result.files || []).filter(f => f.name !== '.' && f.name !== '..');
                const entries = sortEntries(validFiles);
                const children = entries.map(entry => toTreeNode(entry, path));

                setRemoteNodes(prev => updateNodeChildren(prev, path, children));
                setRemoteExpandedKeys(prev => ({ ...prev, [makeKey(path)]: true }));
            } else {
                notify('error', t('fileExplorer.remoteError'), result?.error || t('fileExplorer.listRemoteFailed'));
            }
        } catch (error) {
            notify('error', t('fileExplorer.remoteError'), error?.message || t('fileExplorer.listRemoteError'));
        } finally {
            setLoadingForRemotePath(path, false);
        }
    }, [makeKey, notify, setLoadingForRemotePath, sortEntries, toTreeNode, updateNodeChildren, tabId, sshConfig]);

    const localToTreeNode = useCallback((entry, parentPath) => {
        // Helper to mimic Windows path joining
        const localJoinPath = (base, name) => {
            const sep = base.includes('\\') ? '\\' : '/';
            if (base.endsWith(sep)) return `${base}${name}`;
            return `${base}${sep}${name}`;
        };

        const fullPath = localJoinPath(parentPath, entry.name);
        const isDir = entry.type === 'directory';
        const extension = !isDir && entry.name.includes('.') ? entry.name.split('.').pop().toLowerCase() : null;
        const iconInfo = !isDir && extension ? FILE_ICON_MAP[extension] : null;

        return {
            key: makeKey(fullPath),
            label: entry.name,
            data: {
                path: fullPath,
                type: isDir ? 'directory' : 'file',
                parentPath,
                raw: entry,
                iconInfo
            },
            style: iconInfo?.color ? { '--fs-node-color': iconInfo.color } : undefined,
            leaf: !isDir,
            droppable: isDir,
            children: isDir ? undefined : undefined
        };
    }, [FILE_ICON_MAP, makeKey]);

    const loadLocalDirectory = useCallback(async (path, { keepExpanded = false } = {}) => {
        if (!path) return;
        try {
            setLoadingForLocalPath(path, true);
            const invoke = window.electron?.localFs?.listFiles;
            if (!invoke) return;

            const result = await invoke(path);
            if (result && result.success) {
                const validFiles = (result.files || []).filter(f => f.name !== '.' && f.name !== '..');
                const entries = sortEntries(validFiles);
                const children = entries.map(entry => localToTreeNode(entry, path));

                setLocalNodes(prev => updateNodeChildren(prev, path, children));
                setLocalExpandedKeys(prev => ({ ...prev, [makeKey(path)]: true }));
            } else {
                notify('error', t('fileExplorer.localError'), result?.error || t('fileExplorer.listLocalFailed'));
            }
        } catch (error) {
            notify('error', t('fileExplorer.localError'), error?.message || t('fileExplorer.listLocalError'));
        } finally {
            setLoadingForLocalPath(path, false);
        }
    }, [localToTreeNode, makeKey, notify, setLoadingForLocalPath, sortEntries, updateNodeChildren]);

    const handleRemoteToggle = useCallback((event) => {
        const newExpanded = event.value || {};
        const prevExpanded = remoteExpandedKeys || {};
        Object.keys(newExpanded).forEach(key => {
            if (newExpanded[key] && !prevExpanded[key]) {
                const node = findNodeByKey(remoteNodes, key);
                if (node?.data?.type === 'directory') {
                    loadRemoteDirectory(node.data.path, { keepExpanded: true });
                }
            }
        });
        setRemoteExpandedKeys(newExpanded);
    }, [remoteExpandedKeys, findNodeByKey, loadRemoteDirectory, remoteNodes]);

    const handleLocalToggle = useCallback((event) => {
        const newExpanded = event.value || {};
        const prevExpanded = localExpandedKeys || {};
        Object.keys(newExpanded).forEach(key => {
            if (newExpanded[key] && !prevExpanded[key]) {
                const node = findNodeByKey(localNodes, key);
                if (node?.data?.type === 'directory') {
                    loadLocalDirectory(node.data.path, { keepExpanded: true });
                }
            }
        });
        setLocalExpandedKeys(newExpanded);
    }, [localExpandedKeys, findNodeByKey, loadLocalDirectory, localNodes]);

    const handleNavigate = useCallback((path, side, isSync = false) => {
        if (!path) return;
        if (side === 'local') {
            setLocalCurrentPath(path);
            setLocalSelectedKey(null);
            const node = findNodeByKey(localNodes, makeKey(path));
            if (!node || !node.children || node.children.length === 0) {
                loadLocalDirectory(path);
            }

            if (syncNavigation && !isSync && remoteCurrentPath) {
                const syncPath = getSyncPath('local', localCurrentPath, path, remoteCurrentPath);
                if (syncPath) {
                    handleNavigate(syncPath, 'remote', true);
                }
            }
        } else {
            setRemoteCurrentPath(path);
            setRemoteSelectedKey(null);
            const node = findNodeByKey(remoteNodes, makeKey(path));
            if (!node || !node.children || node.children.length === 0) {
                loadRemoteDirectory(path);
            }

            if (syncNavigation && !isSync && localCurrentPath) {
                const syncPath = getSyncPath('remote', remoteCurrentPath, path, localCurrentPath);
                if (syncPath) {
                    handleNavigate(syncPath, 'local', true);
                }
            }
        }
    }, [localNodes, remoteNodes, findNodeByKey, loadLocalDirectory, loadRemoteDirectory, makeKey, syncNavigation, localCurrentPath, remoteCurrentPath]);

    // Initial load: get HOME directory (remote and local in parallel)
    const initSystems = useCallback(async () => {
        try {
            setGlobalLoading(true);
            setLocalInitialLoading(true);
            setRemoteInitialLoading(true);
            const invoke = invokeRemote;
            const localFs = window.electron?.localFs;
            if (!invoke || !localFs) return;

            // Load saved default paths if any
            const pathsKey = sshConfig && sshConfig.host 
                ? `ssh_explorer_default_paths_${sshConfig.host}_${sshConfig.username || 'root'}` 
                : `ssh_explorer_default_paths_${tabId}`;
            
            let savedPaths = null;
            try {
                const saved = localStorage.getItem(pathsKey);
                if (saved) {
                    savedPaths = JSON.parse(saved);
                }
            } catch (e) {
                console.error('Error loading default paths', e);
            }

            // 1. Initialize Local (Runs immediately and concurrently without waiting for SSH!)
            const initLocal = async () => {
                try {
                    const [localResult, localDrivesResult] = await Promise.all([
                        localFs.getHomeDirectory(),
                        localFs.getDrives()
                    ]);

                    const lNodes = [];
                    let homeDir = null;

                    if (localResult && localResult.success && localResult.home) {
                        homeDir = localResult.home;
                        lNodes.push({
                            key: makeKey(homeDir),
                            label: `HOME (${homeDir})`,
                            data: { path: homeDir, type: 'directory', parentPath: null, isRoot: true },
                            icon: 'pi pi-home', droppable: true, leaf: false, children: []
                        });
                    }

                    if (localDrivesResult && localDrivesResult.success && localDrivesResult.drives) {
                        localDrivesResult.drives.forEach(drive => {
                            lNodes.push({
                                key: makeKey(drive),
                                label: drive,
                                data: { path: drive, type: 'directory', parentPath: null, isRoot: true },
                                icon: 'pi pi-server', droppable: true, leaf: false, children: []
                            });
                        });
                    }

                    let initialLocalPath = homeDir || (lNodes.length > 0 ? lNodes[0].data.path : null);
                    if (savedPaths?.localPath) {
                        initialLocalPath = savedPaths.localPath;
                        const exists = lNodes.some(n => n.data.path.toLowerCase() === initialLocalPath.toLowerCase());
                        if (!exists) {
                            lNodes.push({
                                key: makeKey(initialLocalPath),
                                label: initialLocalPath,
                                data: { path: initialLocalPath, type: 'directory', parentPath: null, isRoot: true },
                                icon: 'pi pi-star-fill', droppable: true, leaf: false, children: []
                            });
                        }
                    }

                    setLocalNodes(lNodes);

                    if (initialLocalPath) {
                        setLocalCurrentPath(initialLocalPath);
                        await loadLocalDirectory(initialLocalPath, { keepExpanded: true });
                    }
                } catch (error) {
                    console.error('Error local filesystem init:', error);
                } finally {
                    setLocalInitialLoading(false);
                }
            };

            // 2. Initialize Remote (Runs concurrently with local)
            const initRemote = async () => {
                try {
                    const remoteResult = await invoke('ssh:get-home-directory', { tabId });
                    if (remoteResult && remoteResult.success && remoteResult.home) {
                        const homePath = remoteResult.home;
                        const rNodes = [{
                            key: makeKey(homePath),
                            label: homePath,
                            data: { path: homePath, type: 'directory', parentPath: null, isRoot: true },
                            icon: 'pi pi-home', droppable: true, leaf: false, children: []
                        }];
                        if (homePath !== '/') {
                            rNodes.push({
                                key: makeKey('/'), label: '/',
                                data: { path: '/', type: 'directory', parentPath: null, isRoot: true },
                                icon: 'pi pi-hdd', droppable: true, leaf: false, children: []
                            });
                        }

                        let initialRemotePath = homePath;
                        if (savedPaths?.remotePath) {
                            initialRemotePath = savedPaths.remotePath;
                            if (initialRemotePath !== homePath && initialRemotePath !== '/') {
                                rNodes.push({
                                    key: makeKey(initialRemotePath),
                                    label: initialRemotePath,
                                    data: { path: initialRemotePath, type: 'directory', parentPath: null, isRoot: true },
                                    icon: 'pi pi-star-fill', droppable: true, leaf: false, children: []
                                });
                            }
                        }

                        setRemoteNodes(rNodes);
                        setRemoteCurrentPath(initialRemotePath);
                        await loadRemoteDirectory(initialRemotePath, { keepExpanded: true });

                        // Si conectó con éxito usando un password ingresado manualmente, guardarlo!
                        if (customPassword && sshConfig?.originalKey) {
                            window.dispatchEvent(new CustomEvent('ssh:password-correct', {
                                detail: {
                                    originalKey: sshConfig.originalKey,
                                    password: customPassword
                                }
                            }));
                        }
                    } else {
                        notify('error', t('fileExplorer.remoteConnectError'), remoteResult?.error || t('fileExplorer.remoteConnectFailed'));
                        const errStr = remoteResult?.error || '';
                        const activePassword = customPasswordRef.current !== null ? customPasswordRef.current : sshConfig?.password;
                        const isAuthError = errStr.includes('authentication') || errStr.includes('methods failed') || errStr.includes('All configured') || !activePassword;
                        if (isAuthError) {
                            setPasswordPromptVisible(true);
                        }
                    }
                } catch (error) {
                    console.error('Error remote filesystem init:', error);
                } finally {
                    setRemoteInitialLoading(false);
                }
            };

            await Promise.allSettled([initLocal(), initRemote()]);
        } catch (error) {
            notify('error', t('fileExplorer.initError'), error?.message || t('fileExplorer.connectDrivesFailed'));
        } finally {
            setGlobalLoading(false);
            setLocalInitialLoading(false);
            setRemoteInitialLoading(false);
        }
    }, [tabId, sshConfig, customPassword, loadRemoteDirectory, loadLocalDirectory, makeKey, notify, invokeRemote]);

    useEffect(() => {
        initSystems();
    }, [initSystems]);

    const handleSaveDefaultPathForSide = useCallback((side, path) => {
        if (!path) {
            notify('warn', t('fileExplorer.pathUnavailable'), t('fileExplorer.noPathToSave'));
            return;
        }

        const pathsKey = sshConfig && sshConfig.host 
            ? `ssh_explorer_default_paths_${sshConfig.host}_${sshConfig.username || 'root'}` 
            : `ssh_explorer_default_paths_${tabId}`;
            
        let existing = {};
        try {
            const saved = localStorage.getItem(pathsKey);
            if (saved) {
                existing = JSON.parse(saved);
            }
        } catch (e) {
            console.error('Error parsing default paths', e);
        }

        if (side === 'remote') {
            existing.remotePath = path;
        } else {
            existing.localPath = path;
        }

        localStorage.setItem(pathsKey, JSON.stringify(existing));
        notify('success', t('fileExplorer.pathSaved'), t('fileExplorer.pathSavedDetail', { side: side === 'remote' ? t('fileExplorer.sideRemote') : t('fileExplorer.sideLocal') }));
    }, [sshConfig, tabId, notify]);

    // Close on Escape key
    useEffect(() => {
        const handler = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [onClose]);

    // Resizing logic
    useEffect(() => {
        panelLeftRef.current = panelLeft;
    }, [panelLeft]);

    useEffect(() => {
        const timer = setTimeout(() => setHasMounted(true), 300);
        return () => clearTimeout(timer);
    }, []);

    const handleMouseMoveResizer = useCallback((e) => {
        if (!resizeStateRef.current.isResizing) return;
        const { startX, startLeftPx, parentWidth } = resizeStateRef.current;
        const deltaX = e.clientX - startX;
        // Allow resizing from 2% to 98% of the screen width
        const newLeftPx = Math.max(parentWidth * 0.02, Math.min(parentWidth * 0.98, startLeftPx + deltaX));
        const newLeftPct = (newLeftPx / parentWidth) * 100;
        setPanelLeft(newLeftPct);
    }, []);

    const handleMouseUpResizer = useCallback((e) => {
        if (resizeStateRef.current.isResizing) {
            localStorage.setItem('ssh_file_explorer_panel_left', panelLeftRef.current.toString());
            if (e) {
                e.preventDefault();
                e.stopPropagation();
            }
        }
        resizeStateRef.current.isResizing = false;
        setIsResizing(false);
        document.removeEventListener('mousemove', handleMouseMoveResizer);
        document.removeEventListener('mouseup', handleMouseUpResizer);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
    }, [handleMouseMoveResizer]);

    const handleMouseDownResizer = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const overlay = e.currentTarget.closest('.ssh-monitor-overlay');
        if (!overlay) return;
        const parentRect = overlay.parentElement.getBoundingClientRect();
        const currentLeftPx = (panelLeftRef.current / 100) * parentRect.width;

        resizeStateRef.current = {
            isResizing: true,
            startX: e.clientX,
            startLeftPx: currentLeftPx,
            parentWidth: parentRect.width
        };

        setIsResizing(true);
        document.addEventListener('mousemove', handleMouseMoveResizer);
        document.addEventListener('mouseup', handleMouseUpResizer);
        document.body.style.cursor = 'ew-resize';
        document.body.style.userSelect = 'none';
    };

    const handleMouseMoveSplit = useCallback((e) => {
        if (!resizeSplitStateRef.current.isResizing) return;
        const { startX, startSplitPercent, containerWidth } = resizeSplitStateRef.current;
        const deltaX = e.clientX - startX;
        const deltaPct = (deltaX / containerWidth) * 100;
        const newPct = Math.max(10, Math.min(90, startSplitPercent + deltaPct));
        setSplitPercent(newPct);
    }, []);

    const handleMouseUpSplit = useCallback((e) => {
        if (resizeSplitStateRef.current.isResizing) {
            localStorage.setItem('ssh_file_explorer_split_percent', splitPercentRef.current.toString());
            if (e) {
                e.preventDefault();
                e.stopPropagation();
            }
        }
        resizeSplitStateRef.current.isResizing = false;
        setIsResizingSplit(false);
        document.removeEventListener('mousemove', handleMouseMoveSplit);
        document.removeEventListener('mouseup', handleMouseUpSplit);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
    }, [handleMouseMoveSplit]);

    const handleMouseDownSplit = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const container = e.currentTarget.parentElement;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        
        resizeSplitStateRef.current = {
            isResizing: true,
            startX: e.clientX,
            startSplitPercent: splitPercentRef.current,
            containerWidth: rect.width
        };
        
        setIsResizingSplit(true);
        document.addEventListener('mousemove', handleMouseMoveSplit);
        document.addEventListener('mouseup', handleMouseUpSplit);
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
    };

    useEffect(() => {
        return () => {
            document.removeEventListener('mousemove', handleMouseMoveResizer);
            document.removeEventListener('mouseup', handleMouseUpResizer);
            document.removeEventListener('mousemove', handleTransferLogResizeMove);
            document.removeEventListener('mouseup', handleTransferLogResizeUp);
            document.removeEventListener('mousemove', handleTransferStationResizeMove);
            document.removeEventListener('mouseup', handleTransferStationResizeUp);
            document.removeEventListener('mousemove', handleMouseMoveSplit);
            document.removeEventListener('mouseup', handleMouseUpSplit);
        };
    }, [handleMouseMoveResizer, handleMouseUpResizer, handleTransferLogResizeMove, handleTransferLogResizeUp, handleTransferStationResizeMove, handleTransferStationResizeUp, handleMouseMoveSplit, handleMouseUpSplit]);

    const handleOpacityChange = (e) => {
        const val = parseFloat(e.target.value);
        setOpacity(val);
        localStorage.setItem('ssh_file_explorer_opacity', val.toString());
    };

    const handleTransferLogResizeMove = useCallback((event) => {
        if (!logResizeStateRef.current.active) return;
        const delta = logResizeStateRef.current.startY - event.clientY;
        const nextHeight = Math.max(72, Math.min(520, logResizeStateRef.current.startHeight + delta));
        setTransferLogHeight(nextHeight);
    }, []);

    const handleTransferLogResizeUp = useCallback(() => {
        if (!logResizeStateRef.current.active) return;
        logResizeStateRef.current.active = false;
        localStorage.setItem('ssh_file_explorer_log_height', String(transferLogHeight));
        document.removeEventListener('mousemove', handleTransferLogResizeMove);
        document.removeEventListener('mouseup', handleTransferLogResizeUp);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
    }, [handleTransferLogResizeMove, transferLogHeight]);

    const handleTransferLogResizeDown = useCallback((event) => {
        event.preventDefault();
        logResizeStateRef.current = {
            active: true,
            startY: event.clientY,
            startHeight: transferLogHeight
        };
        document.addEventListener('mousemove', handleTransferLogResizeMove);
        document.addEventListener('mouseup', handleTransferLogResizeUp);
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'ns-resize';
    }, [handleTransferLogResizeMove, handleTransferLogResizeUp, transferLogHeight]);

    const handleTransferStationResizeMove = useCallback((event) => {
        if (!transferStationResizeStateRef.current.active) return;
        const delta = transferStationResizeStateRef.current.startY - event.clientY;
        const nextHeight = Math.max(96, Math.min(620, transferStationResizeStateRef.current.startHeight + delta));
        setTransferStationHeight(nextHeight);
    }, []);

    const handleTransferStationResizeUp = useCallback(() => {
        if (!transferStationResizeStateRef.current.active) return;
        transferStationResizeStateRef.current.active = false;
        localStorage.setItem('ssh_file_explorer_transfer_station_height', String(transferStationHeight));
        document.removeEventListener('mousemove', handleTransferStationResizeMove);
        document.removeEventListener('mouseup', handleTransferStationResizeUp);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
    }, [handleTransferStationResizeMove, transferStationHeight]);

    const handleTransferStationResizeDown = useCallback((event) => {
        event.preventDefault();
        const station = event.currentTarget.closest('.transfer-station');
        const currentHeight = transferStationHeight ?? station?.getBoundingClientRect()?.height ?? 190;
        transferStationResizeStateRef.current = {
            active: true,
            startY: event.clientY,
            startHeight: currentHeight
        };
        document.addEventListener('mousemove', handleTransferStationResizeMove);
        document.addEventListener('mouseup', handleTransferStationResizeUp);
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'ns-resize';
    }, [handleTransferStationResizeMove, handleTransferStationResizeUp, transferStationHeight]);

    // Auto-close menus on click outside
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (opacityMenuRef.current && !opacityMenuRef.current.contains(e.target)) {
                setIsOpacityMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // File Operations Shared Helper
    const getActiveContext = useCallback((node, selectedLocal, selectedRemote, sideHint) => {
        // If node is provided directly from context menu click
        if (node) {
            // we determine side by checking if the node is in localNodes or remoteNodes
            const isLocal = !!findNodeByKey(localNodes, node.key);
            return {
                node,
                side: isLocal ? 'local' : 'remote',
                nodes: isLocal ? localNodes : remoteNodes,
                selectedKey: isLocal ? selectedLocal : selectedRemote,
                loadDir: isLocal ? loadLocalDirectory : loadRemoteDirectory
            };
        }

        // If no node provided (button click etc), use the sideHint to decide
        const side = sideHint || 'remote';
        return {
            node: side === 'local'
                ? (selectedLocal ? findNodeByKey(localNodes, selectedLocal) : null)
                : (selectedRemote ? findNodeByKey(remoteNodes, selectedRemote) : null),
            side,
            nodes: side === 'local' ? localNodes : remoteNodes,
            selectedKey: side === 'local' ? selectedLocal : selectedRemote,
            loadDir: side === 'local' ? loadLocalDirectory : loadRemoteDirectory
        };
    }, [findNodeByKey, localNodes, remoteNodes, loadLocalDirectory, loadRemoteDirectory]);

    const handleRefreshNode = useCallback((node, sideHint = 'remote') => {
        const { node: targetNode, loadDir } = getActiveContext(node, localSelectedKey, remoteSelectedKey, sideHint);
        if (!targetNode || targetNode.data?.type !== 'directory') return;
        loadDir(targetNode.data.path, { keepExpanded: true });
    }, [getActiveContext, localSelectedKey, remoteSelectedKey]);

    const openCreateFolderDialog = useCallback((node, sideHint = 'remote') => {
        const { node: targetNode, side } = getActiveContext(node, localSelectedKey, remoteSelectedKey, sideHint);
        let baseDir = null;
        if (targetNode) {
            baseDir = targetNode.data?.type === 'directory'
                ? targetNode.data.path
                : targetNode.data?.parentPath;
        }
        if (!baseDir) {
            notify('warn', t('fileExplorer.selectFolder'), t('fileExplorer.chooseFolderCreate'));
            return;
        }
        setPendingBaseDir(baseDir);
        setPendingCreateSide(side);
        setNewFolderName('');
        setCreateDialogVisible(true);
    }, [getActiveContext, localSelectedKey, remoteSelectedKey, notify]);

    const handleCreateFolder = useCallback(async () => {
        const baseDir = pendingBaseDir;
        const side = pendingCreateSide;
        if (!baseDir || !side) {
            setCreateDialogVisible(false);
            return;
        }
        if (!newFolderName.trim()) {
            notify('warn', t('fileExplorer.nameRequired'), t('fileExplorer.enterFolderName'));
            return;
        }
        const newPath = joinPath(baseDir, newFolderName.trim());
        setGlobalLoading(true);
        setCreateDialogVisible(false);
        try {
            const invoke = invokeRemote;
            const rpc = side === 'local' ? window.electron?.localFs?.createDirectory : undefined;

            let result;
            if (side === 'local') {
                result = await rpc(newPath);
            } else {
                result = await invoke('ssh:create-directory', { tabId, remotePath: newPath, sshConfig });
            }

            if (result && result.success) {
                notify('success', t('fileExplorer.folderCreated'), t('fileExplorer.folderCreatedDetail', { name: newFolderName.trim() }));
                const loadDir = side === 'local' ? loadLocalDirectory : loadRemoteDirectory;
                await loadDir(baseDir, { keepExpanded: true });
            } else {
                notify('error', t('fileExplorer.createFolderError'), result?.error || t('fileExplorer.createFolderFailed'));
            }
        } catch (error) {
            notify('error', t('fileExplorer.createFolderError'), error?.message || t('fileExplorer.createFolderFailed'));
        } finally {
            setNewFolderName('');
            setPendingBaseDir(null);
            setPendingCreateSide(null);
            setGlobalLoading(false);
        }
    }, [joinPath, loadLocalDirectory, loadRemoteDirectory, newFolderName, notify, pendingBaseDir, pendingCreateSide, sshConfig, tabId]);

    const handleCopyPath = useCallback(async (node, sideHint = 'remote') => {
        const { node: targetNode } = getActiveContext(node, localSelectedKey, remoteSelectedKey, sideHint);
        if (!targetNode?.data?.path) return;
        try {
            await navigator.clipboard.writeText(targetNode.data.path);
            notify('success', t('fileExplorer.pathCopied'), targetNode.data.path);
        } catch {
            notify('warn', t('fileExplorer.copyFailed'), t('fileExplorer.copyManual'));
        }
    }, [getActiveContext, localSelectedKey, remoteSelectedKey, notify]);

    const handleRename = useCallback(async (node, sideHint = 'remote') => {
        const { node: targetNode, side, loadDir } = getActiveContext(node, localSelectedKey, remoteSelectedKey, sideHint);
        if (!targetNode) return;

        const currentName = basename(targetNode.data.path);
        const parentPath = targetNode.data.parentPath;
        if (!parentPath) {
            notify('warn', t('fileExplorer.cannotRename'), t('fileExplorer.rootCannotRename'));
            return;
        }
        const newName = window.prompt(t('fileExplorer.newNamePrompt'), currentName);
        if (!newName || !newName.trim() || newName.trim() === currentName) return;
        const destinationPath = joinPath(parentPath, newName.trim());

        setGlobalLoading(true);
        try {
            const invoke = invokeRemote;
            const rpc = side === 'local' ? window.electron?.localFs?.renameFile : undefined;

            let result;
            if (side === 'local') {
                result = await rpc(targetNode.data.path, destinationPath);
            } else {
                result = await invoke('ssh:rename-file', { tabId, oldPath: targetNode.data.path, newPath: destinationPath, sshConfig });
            }

            if (result && result.success) {
                notify('success', t('fileExplorer.renamed'), destinationPath);
                await loadDir(parentPath, { keepExpanded: true });
            } else {
                notify('error', t('fileExplorer.renameError'), result?.error || t('fileExplorer.renameFailed'));
            }
        } catch (error) {
            notify('error', t('fileExplorer.renameError'), error?.message || t('fileExplorer.renameFailed'));
        } finally {
            setGlobalLoading(false);
        }
    }, [basename, getActiveContext, joinPath, localSelectedKey, notify, remoteSelectedKey, sshConfig, tabId]);

    const handleDelete = useCallback(async (node, sideHint = 'remote') => {
        const { node: targetNode, side, loadDir } = getActiveContext(node, localSelectedKey, remoteSelectedKey, sideHint);
        if (!targetNode) return;

        const isDir = targetNode.data?.type === 'directory';
        const msg = t('fileExplorer.confirmDeleteItem', { kind: isDir ? t('fileExplorer.kindFolder') : t('fileExplorer.kindFile'), name: targetNode.label });

        const ok = await appConfirm({
            message: msg,
            header: t('fileExplorer.confirm'),
            severity: 'danger',
            acceptLabel: t('fileExplorer.accept'),
            rejectLabel: t('fileExplorer.cancel')
        });
        if (!ok) return;

        setGlobalLoading(true);
        try {
            const invoke = invokeRemote;
            const rpc = side === 'local' ? window.electron?.localFs?.deleteFile : undefined;

            let result;
            if (side === 'local') {
                result = await rpc(targetNode.data.path, isDir);
            } else {
                result = await invoke('ssh:delete-file', {
                    tabId,
                    remotePath: targetNode.data.path,
                    isDirectory: isDir,
                    sshConfig
                });
            }

            if (result && result.success) {
                notify('success', t('fileExplorer.itemDeleted'), targetNode.data.path);
                if (targetNode.data.parentPath) {
                    await loadDir(targetNode.data.parentPath, { keepExpanded: true });
                }
            } else {
                notify('error', t('fileExplorer.deleteError'), result?.error || t('fileExplorer.deleteFailed'));
            }
        } catch (error) {
            notify('error', t('fileExplorer.deleteError'), error?.message || t('fileExplorer.deleteFailed'));
        } finally {
            setGlobalLoading(false);
        }
    }, [getActiveContext, localSelectedKey, remoteSelectedKey, notify, sshConfig, tabId]);

    const handleDownload = useCallback(async (node, sideHint = 'remote') => {
        const { node: targetNode, side } = getActiveContext(node, localSelectedKey, remoteSelectedKey, sideHint);

        // solo descargar de remoto a local cuando clickean el boton
        if (side === 'local') {
            notify('info', t('fileExplorer.unsupported'), t('fileExplorer.localDragHint'));
            return;
        }

        if (!targetNode || targetNode.data?.type === 'directory') return;

        const invoke = invokeRemote;
        if (!invoke) return;

        try {
            const result = await invoke('dialog:show-save-dialog', {
                defaultPath: targetNode.label
            });
            if (result.canceled || !result.filePath) return;

            const transferId = startTransfer('download', targetNode.label, 0, {
                remotePath: targetNode.data.path,
                localPath: result.filePath
            });
            const downloadResult = await invoke('ssh:download-file', {
                tabId,
                remotePath: targetNode.data.path,
                localPath: result.filePath,
                sshConfig,
                transferId
            });

            if (downloadResult && downloadResult.success) {
                completeTransfer(true);
                notify('success', t('fileExplorer.downloadDone'), t('fileExplorer.savedTo', { path: result.filePath }));
            } else {
                const errMsg = downloadResult?.error || t('fileExplorer.downloadFailed');
                completeTransfer(false, errMsg);
                notify('error', t('fileExplorer.downloadError'), errMsg);
            }
        } catch (error) {
            const errMsg = error?.message || t('fileExplorer.downloadFailed');
            completeTransfer(false, errMsg);
            notify('error', t('fileExplorer.downloadError'), errMsg);
        }
    }, [getActiveContext, localSelectedKey, remoteSelectedKey, notify, sshConfig, tabId, startTransfer, completeTransfer]);

    const handleUpload = useCallback(async (node, sideHint = 'remote') => {
        const { node: targetNode, side } = getActiveContext(node, localSelectedKey, remoteSelectedKey, sideHint);

        if (side === 'local') {
            notify('info', t('fileExplorer.unsupported'), t('fileExplorer.localUploadHint'));
            return;
        }

        let baseDir = null;
        if (targetNode) {
            baseDir = targetNode.data?.type === 'directory'
                ? targetNode.data.path
                : targetNode.data?.parentPath;
        }
        if (!baseDir) {
            notify('warn', t('fileExplorer.selectFolder'), t('fileExplorer.chooseUploadDest'));
            return;
        }

        const invoke = invokeRemote;
        if (!invoke) return;

        try {
            const result = await invoke('dialog:show-open-dialog', {
                properties: ['openFile', 'multiSelections']
            });
            if (result.canceled || !result.filePaths || result.filePaths.length === 0) return;

            let successCount = 0;
            let failCount = 0;

            for (const localPath of result.filePaths) {
                const fileName = localPath.split(/[/\\]/).pop();
                const remotePath = joinPath(baseDir, fileName);

                const transferId = startTransfer('upload', fileName, 0, { localPath, remotePath });
                const uploadResult = await invoke('ssh:upload-file', {
                    tabId, localPath, remotePath, sshConfig, transferId
                });

                if (uploadResult && uploadResult.success) {
                    completeTransfer(true);
                    successCount++;
                } else {
                    const errMsg = uploadResult?.error || t('fileExplorer.unknownError');
                    completeTransfer(false, errMsg);
                    failCount++;
                }
            }

            if (successCount > 0) {
                notify('success', t('fileExplorer.uploadDone'), t('fileExplorer.uploadedCount', { count: successCount }));
                await loadRemoteDirectory(baseDir, { keepExpanded: true });
            }
            if (failCount > 0) {
                notify('error', t('fileExplorer.uploadErrors'), t('fileExplorer.uploadFailedCount', { count: failCount }));
            }
        } catch (error) {
            completeTransfer(false, error?.message);
            notify('error', t('fileExplorer.uploadError'), error?.message || t('fileExplorer.uploadFailed'));
        }
    }, [getActiveContext, joinPath, loadRemoteDirectory, localSelectedKey, notify, remoteSelectedKey, sshConfig, tabId, startTransfer, completeTransfer]);

    const handleDragOver = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
    }, []);

    // ────────────────────────────────────────────────────────────────
    // Multi-selection click handler (Ctrl+Click toggle, Shift+Click range, plain click single)
    // ────────────────────────────────────────────────────────────────
    const handleNodeClick = useCallback((e, node, side, activeNodes) => {
        const setKeys = side === 'local' ? setLocalSelectedKeys : setRemoteSelectedKeys;
        const setSingle = side === 'local' ? setLocalSelectedKey : setRemoteSelectedKey;
        const lastRef = side === 'local' ? localLastClickedKey : remoteLastClickedKey;
        const currentKeys = side === 'local' ? localSelectedKeys : remoteSelectedKeys;

        if (e.ctrlKey || e.metaKey) {
            const next = new Set(currentKeys);
            if (next.has(node.key)) { next.delete(node.key); } else { next.add(node.key); }
            setKeys(next);
            setSingle(node.key);
            lastRef.current = node.key;
        } else if (e.shiftKey && lastRef.current && activeNodes?.length) {
            const keys = activeNodes.map(n => n.key);
            const fromIdx = keys.indexOf(lastRef.current);
            const toIdx = keys.indexOf(node.key);
            if (fromIdx !== -1 && toIdx !== -1) {
                const [s, end] = fromIdx < toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx];
                setKeys(new Set(keys.slice(s, end + 1)));
                setSingle(node.key);
            }
        } else {
            setKeys(new Set([node.key]));
            setSingle(node.key);
            lastRef.current = node.key;
        }
    }, [localSelectedKeys, remoteSelectedKeys]);

    // ────────────────────────────────────────────────────────────────
    // Bulk copy cross-panel (local→remote or remote→local)
    // ────────────────────────────────────────────────────────────────
    const handleCopySelectedCrossSide = useCallback(async (fromSide) => {
        const invoke = invokeRemote;
        if (!invoke) return;

        const fromKeys = fromSide === 'local' ? localSelectedKeys : remoteSelectedKeys;
        const fromNodes = fromSide === 'local' ? localNodes : remoteNodes;
        const toPath = fromSide === 'local' ? remoteCurrentPath : localCurrentPath;
        const toSide = fromSide === 'local' ? 'remote' : 'local';

        if (fromKeys.size === 0) {
            notify('warn', t('fileExplorer.noSelection'), t('fileExplorer.selectInPanel', { side: fromSide === 'local' ? t('fileExplorer.local') : t('fileExplorer.remote') }));
            return;
        }
        if (!toPath) { notify('warn', t('fileExplorer.noDest'), t('fileExplorer.navigateDest')); return; }

        let ok = 0; let fail = 0;
        for (const key of fromKeys) {
            const node = findNodeByKey(fromNodes, key);
            if (!node?.data?.path) continue;
            try {
                if (fromSide === 'local') {
                    const rPath = joinPath(toPath, node.label);
                    const transferId = startTransfer('upload', node.label, 0, { localPath: node.data.path, remotePath: rPath });
                    const res = await invoke('ssh:upload-file', { tabId, localPath: node.data.path, remotePath: rPath, sshConfig, transferId });
                    if (res?.success) { completeTransfer(true); ok++; }
                    else { completeTransfer(false, res?.error); fail++; }
                } else {
                    const sep = toPath.includes('\\') ? '\\' : '/';
                    const lPath = toPath.endsWith(sep) ? `${toPath}${node.label}` : `${toPath}${sep}${node.label}`;
                    const transferId = startTransfer('download', node.label, 0, { remotePath: node.data.path, localPath: lPath });
                    const res = await invoke('ssh:download-file', { tabId, remotePath: node.data.path, localPath: lPath, sshConfig, transferId });
                    if (res?.success) { completeTransfer(true); ok++; }
                    else { completeTransfer(false, res?.error); fail++; }
                }
            } catch (err) { completeTransfer(false, err?.message); fail++; }
        }
        if (ok > 0) {
            notify('success', t('fileExplorer.copyDone'), t('fileExplorer.copiedCount', { count: ok }));
            if (toSide === 'remote') await loadRemoteDirectory(toPath, { keepExpanded: true });
            else await loadLocalDirectory(toPath, { keepExpanded: true });
        }
        if (fail > 0) notify('error', t('fileExplorer.copyErrors'), t('fileExplorer.failedCount', { count: fail }));
    }, [localSelectedKeys, remoteSelectedKeys, localNodes, remoteNodes, localCurrentPath, remoteCurrentPath,
        findNodeByKey, joinPath, loadLocalDirectory, loadRemoteDirectory, notify, sshConfig, tabId,
        startTransfer, completeTransfer]);

    // ────────────────────────────────────────────────────────────────
    // Bulk delete
    // ────────────────────────────────────────────────────────────────
    const handleDeleteSelected = useCallback(async (side) => {
        const invoke = invokeRemote;
        const fromKeys = side === 'local' ? localSelectedKeys : remoteSelectedKeys;
        const fromNodes = side === 'local' ? localNodes : remoteNodes;
        const currentPath = side === 'local' ? localCurrentPath : remoteCurrentPath;
        const loadDir = side === 'local' ? loadLocalDirectory : loadRemoteDirectory;

        if (fromKeys.size === 0) { notify('warn', t('fileExplorer.noSelection'), t('fileExplorer.selectFirst')); return; }

        const okConfirm = await appConfirm({
            message: t('fileExplorer.confirmDeleteCount', { count: fromKeys.size }),
            header: t('fileExplorer.confirm'),
            severity: 'danger',
            acceptLabel: t('fileExplorer.accept'),
            rejectLabel: t('fileExplorer.cancel')
        });
        if (!okConfirm) return;

        setGlobalLoading(true);
        let ok = 0; let fail = 0;
        for (const key of fromKeys) {
            const node = findNodeByKey(fromNodes, key);
            if (!node?.data?.path) continue;
            const isDir = node.data.type === 'directory';
            try {
                let res;
                if (side === 'local') {
                    res = await window.electron?.localFs?.deleteFile(node.data.path, isDir);
                } else {
                    res = await invoke('ssh:delete-file', { tabId, remotePath: node.data.path, isDirectory: isDir, sshConfig });
                }
                res?.success ? ok++ : fail++;
            } catch { fail++; }
        }
        if (ok > 0) {
            notify('success', t('fileExplorer.deleted'), t('fileExplorer.deletedCount', { count: ok }));
            (side === 'local' ? setLocalSelectedKeys : setRemoteSelectedKeys)(new Set());
            if (currentPath) await loadDir(currentPath, { keepExpanded: true });
        }
        if (fail > 0) notify('error', t('fileExplorer.deleteError'), t('fileExplorer.failedCount', { count: fail }));
        setGlobalLoading(false);
    }, [localSelectedKeys, remoteSelectedKeys, localNodes, remoteNodes, localCurrentPath, remoteCurrentPath,
        findNodeByKey, loadLocalDirectory, loadRemoteDirectory, notify, sshConfig, tabId]);

    const handleDrop = useCallback(async (e, targetSide) => {
        e.preventDefault();
        e.stopPropagation();

        const invoke = invokeRemote;
        if (!invoke) return;

        const dt = e.dataTransfer;
        const sourcePath = dt.getData('text/plain');
        const sourceSide = dt.getData('application/vnd.nodeterm.side');

        // Internal App Drag logic
        if (sourcePath && sourceSide) {
            if (sourceSide === targetSide) {
                // Same side drag (e.g. move/copy within local or within remote) isn't fully implemented yet
                return;
            }

            // Resolve Drop Target
            let targetNodeKey = null;
            const nodeElement = e.target.closest('.filesystem-node');
            if (nodeElement) {
                targetNodeKey = nodeElement.getAttribute('data-id') || null;
            }

            const activeNodes = targetSide === 'local' ? localNodes : remoteNodes;
            const activeSelectedKey = targetSide === 'local' ? localSelectedKey : remoteSelectedKey;

            const targetNode = targetNodeKey
                ? findNodeByKey(activeNodes, targetNodeKey)
                : (activeSelectedKey ? findNodeByKey(activeNodes, activeSelectedKey) : null);

            let destBaseDir = null;
            if (targetNode) {
                destBaseDir = targetNode.data?.type === 'directory'
                    ? targetNode.data.path
                    : targetNode.data?.parentPath;
            } else if (activeNodes.length > 0) {
                destBaseDir = pendingBaseDir || activeNodes[0]?.data?.path || '/';
            }

            if (!destBaseDir) {
                notify('warn', t('fileExplorer.destFolderMissing'), t('fileExplorer.dropOnFolder'));
                return;
            }

            const fileName = sourcePath.split(/[/\\]/).pop();

            // Local -> Remote (Upload)
            if (sourceSide === 'local' && targetSide === 'remote') {
                const remotePath = joinPath(destBaseDir, fileName);
                const transferId = startTransfer('upload', fileName, 0, { localPath: sourcePath, remotePath });
                try {
                    const res = await invoke('ssh:upload-file', {
                        tabId, localPath: sourcePath, remotePath, sshConfig, transferId
                    });
                    if (res?.success) {
                        completeTransfer(true);
                        notify('success', t('fileExplorer.transferDone'), t('fileExplorer.uploadedFile', { name: fileName }));
                        await loadRemoteDirectory(destBaseDir, { keepExpanded: true });
                    } else {
                        const errMsg = res?.error || t('fileExplorer.uploadOneFailed');
                        completeTransfer(false, errMsg);
                        notify('error', t('fileExplorer.transferError'), errMsg);
                    }
                } catch (err) {
                    completeTransfer(false, err?.message);
                    notify('error', t('fileExplorer.transferError'), err?.message || t('fileExplorer.uploadOneFailed'));
                }
                return;
            }

            // Remote -> Local (Download)
            if (sourceSide === 'remote' && targetSide === 'local') {
                const localFs = window.electron?.localFs;
                if (!localFs) return;

                const localJoinPath = (base, name) => {
                    const sep = base.includes('\\') ? '\\' : '/';
                    if (base.endsWith(sep)) return `${base}${name}`;
                    return `${base}${sep}${name}`;
                };

                const localPath = localJoinPath(destBaseDir, fileName);
                const transferId = startTransfer('download', fileName, 0, { remotePath: sourcePath, localPath });
                try {
                    const res = await invoke('ssh:download-file', {
                        tabId, remotePath: sourcePath, localPath, sshConfig, transferId
                    });
                    if (res?.success) {
                        completeTransfer(true);
                        notify('success', t('fileExplorer.transferDone'), t('fileExplorer.downloadedFile', { name: fileName }));
                        await loadLocalDirectory(destBaseDir, { keepExpanded: true });
                    } else {
                        const errMsg = res?.error || t('fileExplorer.downloadOneFailed');
                        completeTransfer(false, errMsg);
                        notify('error', t('fileExplorer.transferError'), errMsg);
                    }
                } catch (err) {
                    completeTransfer(false, err?.message);
                    notify('error', t('fileExplorer.transferError'), err?.message || t('fileExplorer.downloadOneFailed'));
                }
                return;
            }
            return;
        }

        // External OS Drag & Drop Logic (assuming OS array of files)
        const files = Array.from(dt.files);
        if (!files || files.length === 0) return;

        // Determine destination based on where it was dropped
        let targetNodeKey = null;
        const nodeElement = e.target.closest('.filesystem-node');
        if (nodeElement) {
            targetNodeKey = nodeElement.getAttribute('data-id') || null;
        }

        const activeNodes = targetSide === 'local' ? localNodes : remoteNodes;
        const activeSelectedKey = targetSide === 'local' ? localSelectedKey : remoteSelectedKey;

        const targetNode = targetNodeKey
            ? findNodeByKey(activeNodes, targetNodeKey)
            : (activeSelectedKey ? findNodeByKey(activeNodes, activeSelectedKey) : null);

        let baseDir = null;
        if (targetNode) {
            baseDir = targetNode.data?.type === 'directory'
                ? targetNode.data.path
                : targetNode.data?.parentPath;
        } else if (activeNodes.length > 0) {
            baseDir = pendingBaseDir || activeNodes[0]?.data?.path || '/';
        }

        if (!baseDir) {
            notify('warn', t('fileExplorer.destFolderMissing'), t('fileExplorer.dropOnFolder'));
            return;
        }

        // Only upload to Remote makes sense for external drag right now,
        // we could do a local file copy if targetSide === 'local' but let's focus on remote for now.
        if (targetSide === 'local') {
            notify('info', t('fileExplorer.noActionNeeded'), t('fileExplorer.localDropHint'));
            return;
        }

        let successCount = 0;
        let failCount = 0;

        try {
            for (const file of files) {
                // Electron 32+ eliminó File.path; webUtils es la vía soportada.
                let localPath = '';
                try {
                    localPath = window.electron?.webUtils?.getPathForFile?.(file) || '';
                } catch (_) { /* noop */ }
                if (!localPath) localPath = file.path || '';
                if (!localPath) continue;

                const fileName = localPath.split(/[/\\]/).pop();
                const remotePath = joinPath(baseDir, fileName);

                const transferId = startTransfer('upload', fileName, 0, { localPath, remotePath });
                const uploadResult = await invoke('ssh:upload-file', {
                    tabId, localPath, remotePath, sshConfig, transferId
                });

                if (uploadResult && uploadResult.success) {
                    completeTransfer(true);
                    successCount++;
                } else {
                    const errMsg = uploadResult?.error || t('fileExplorer.unknownError');
                    completeTransfer(false, errMsg);
                    failCount++;
                }
            }

            if (successCount > 0) {
                notify('success', t('fileExplorer.uploadDone'), t('fileExplorer.uploadedCount', { count: successCount }));
                await loadRemoteDirectory(baseDir, { keepExpanded: true });
            }
            if (failCount > 0) {
                notify('error', t('fileExplorer.uploadErrors'), t('fileExplorer.uploadFailedCount', { count: failCount }));
            }
        } catch (error) {
            completeTransfer(false, error?.message);
            notify('error', t('fileExplorer.uploadError'), error?.message || t('fileExplorer.dropUploadFailed'));
        }
    }, [findNodeByKey, joinPath, loadLocalDirectory, loadRemoteDirectory, localNodes, localSelectedKey, notify,
        remoteNodes, remoteSelectedKey, sshConfig, tabId, pendingBaseDir, startTransfer, completeTransfer]);

    const buildContextMenuItems = useCallback((node, sideHint = 'remote') => {
        if (!node) return [];
        const items = [];
        const setSelection = sideHint === 'local' ? setLocalSelectedKey : setRemoteSelectedKey;

        if (node.data?.type === 'directory') {
            items.push({
                label: t('fileExplorer.refresh'),
                icon: 'pi pi-refresh',
                command: () => handleRefreshNode(node, sideHint)
            });
            items.push({
                label: t('fileExplorer.newFolder'),
                icon: 'pi pi-folder-plus',
                command: () => {
                    setSelection(node.key);
                    openCreateFolderDialog(node, sideHint);
                }
            });
        }
        items.push({
            label: t('fileExplorer.rename'),
            icon: 'pi pi-pencil',
            command: () => {
                setSelection(node.key);
                handleRename(node, sideHint);
            }
        });
        items.push({
            label: t('fileExplorer.delete'),
            icon: 'pi pi-trash',
            command: () => {
                setSelection(node.key);
                handleDelete(node, sideHint);
            }
        });
        if (node.data?.type !== 'directory') {
            items.push({
                label: t('fileExplorer.download'),
                icon: 'pi pi-download',
                command: () => handleDownload(node, sideHint)
            });
        }
        if (node.data?.type === 'directory' && sideHint === 'remote') {
            items.push({
                label: t('fileExplorer.uploadHere'),
                icon: 'pi pi-upload',
                command: () => handleUpload(node, sideHint)
            });
        }
        items.push({
            label: t('fileExplorer.copyPath'),
            icon: 'pi pi-link',
            command: () => handleCopyPath(node, sideHint)
        });
        return items;
    }, [handleCopyPath, openCreateFolderDialog, handleRefreshNode, handleRename, handleDelete, handleDownload, handleUpload, setLocalSelectedKey, setRemoteSelectedKey]);

    const handleContextMenu = useCallback((event, node, sideHint) => {
        event.preventDefault();
        event.stopPropagation();
        if (!node) return;

        if (sideHint === 'local') {
            setLocalSelectedKey(node.key);
        } else {
            setRemoteSelectedKey(node.key);
        }

        const items = buildContextMenuItems(node, sideHint);
        if (items.length === 0) return;
        setContextItems(items);
        if (contextMenuRef.current) {
            const nativeEvent = event.originalEvent || event.nativeEvent || event;
            requestAnimationFrame(() => {
                contextMenuRef.current?.show(nativeEvent);
            });
        }
    }, [buildContextMenuItems]);

    // Reusable template for both generic trees
    const formatFileSize = useCallback((bytes) => {
        if (!bytes || bytes === 0) return null;
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
        return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }, []);

    const createNodeTemplate = useCallback((side, activeNodes) => (node) => {
        const loadingPathsMap = side === 'local' ? localLoadingPaths : remoteLoadingPaths;
        const keysMap = side === 'local' ? localExpandedKeys : remoteExpandedKeys;
        const selectedKeysSet = side === 'local' ? localSelectedKeys : remoteSelectedKeys;
        const isCyber = explorerColorTheme === 'Cyberpunk';
        const accentColor = isCyber
            ? (side === 'remote' ? '#00e5ff' : '#00ff88')
            : (side === 'remote' ? '#58a6ff' : '#3fb950');
        const accentRgb = isCyber
            ? (side === 'remote' ? '0,229,255' : '0,255,136')
            : (side === 'remote' ? '88,166,255' : '63,185,80');

        const isLoading = node?.data?.path ? loadingPathsMap[node.data.path] : false;
        const entry = node?.data?.raw || {};
        const isDirectory = node?.data?.type === 'directory';
        const isExpanded = isDirectory && keysMap?.[node.key];
        const isDragTarget = dragOverKey === node.key && isDirectory;
        const isHidden = node.isHidden || entry.isHidden || node.label.startsWith('.');
        const isSelected = selectedKeysSet.has(node.key);

        // Icon: try from data.iconInfo first, then fall back
        const iconInfo = node?.data?.iconInfo;
        const iconColor = iconInfo?.color || node?.style?.['--fs-node-color'] || (isDirectory ? accentColor : '#6e7681');
        const iconClass = isDirectory
            ? isExpanded ? 'pi pi-folder-open' : 'pi pi-folder'
            : (iconInfo?.icon || 'pi pi-file');

        // Format size: raw bytes from remote may come as number, local may also provide size
        const rawSize = typeof entry.size === 'number' ? entry.size : (typeof entry.size === 'string' ? parseInt(entry.size, 10) : null);
        const formattedSize = !isDirectory && rawSize ? formatFileSize(rawSize) : null;

        let bgColor = 'transparent';
        let bsVal = 'none';
        if (isSelected) { bgColor = `rgba(${accentRgb},0.15)`; bsVal = `inset 0 0 0 1px rgba(${accentRgb},0.4)`; }
        if (isDragTarget) { bgColor = `rgba(${accentRgb},0.22)`; bsVal = `inset 0 0 0 1px ${accentColor}`; }

        return (
            <div
                data-id={node.key}
                draggable
                onClick={(e) => handleNodeClick(e, node, side, activeNodes)}
                onDragStart={(e) => {
                    e.stopPropagation();
                    e.dataTransfer.setData('application/vnd.nodeterm.side', side);
                    e.dataTransfer.setData('text/plain', node.data.path || '');
                    e.dataTransfer.setData('DownloadURL', `application/octet-stream:${node.label}:nodedrop://${node.data.path}`);
                }}
                onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (isDirectory) { handleNavigate(node.data.path, side); }
                }}
                onDragEnd={() => setDragOverKey(null)}
                onDragEnter={(e) => {
                    if (isDirectory) { e.preventDefault(); e.stopPropagation(); setDragOverKey(node.key); }
                }}
                onDragLeave={(e) => {
                    if (isDirectory && !e.currentTarget.contains(e.relatedTarget)) {
                        setDragOverKey(prev => prev === node.key ? null : prev);
                    }
                }}
                onContextMenu={(e) => handleContextMenu(e, node, side)}
                style={{
                    display: 'flex', flexDirection: 'row', alignItems: 'center',
                    gap: '7px', width: '100%', padding: '4px 8px 4px 10px',
                    borderRadius: '5px', transition: 'background 0.1s ease, box-shadow 0.1s ease',
                    cursor: 'pointer', minHeight: '32px', opacity: isHidden ? 0.4 : 1,
                    background: bgColor, boxShadow: bsVal,
                }}
                className={`filesystem-node fs-node-${side} ${isDirectory ? 'fs-node-folder' : 'fs-node-file'} ${isHidden ? 'is-hidden-node' : ''} ${isSelected ? 'fs-node-selected' : ''}`}
            >
                {/* Icon badge */}
                <span
                    className={`fs-icon-badge ${isDirectory ? 'directory' : 'file'} ${isDirectory && side === 'local' ? 'green' : ''}`}
                    style={isDirectory ? { background: `rgba(${accentRgb},0.1)` } : (iconInfo?.color ? { background: `${iconInfo.color}12` } : undefined)}
                >
                    <i
                        className={iconClass}
                        style={{ color: iconColor, fontSize: '0.78rem' }}
                    />
                </span>

                {/* Label */}
                <span
                    className="fs-node-label"
                    style={{
                        color: isSelected ? accentColor : isHidden ? '#8b949e' : 'var(--explorer-text, #e6edf3)',
                        fontWeight: isSelected ? 600 : (isDirectory ? 500 : 400),
                    }}
                >
                    {node.label}
                </span>

                {/* Meta: size + loading */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0, marginLeft: 'auto' }}>
                    {formattedSize && (
                        <span className="fs-size-badge">{formattedSize}</span>
                    )}
                    {isLoading && (
                        <ProgressSpinner style={{ width: '10px', height: '10px' }} strokeWidth="3" fill="transparent" animationDuration=".6s" />
                    )}
                </div>
            </div>
        );
    }, [dragOverKey, explorerColorTheme, formatFileSize, handleContextMenu, handleNavigate, handleNodeClick,
        localLoadingPaths, remoteLoadingPaths, localExpandedKeys, remoteExpandedKeys,
        localSelectedKeys, remoteSelectedKeys]);

    const localNodeRenderer = useMemo(() => createNodeTemplate('local', activeLocalNodes), [createNodeTemplate, activeLocalNodes]);
    const remoteNodeRenderer = useMemo(() => createNodeTemplate('remote', activeRemoteNodes), [createNodeTemplate, activeRemoteNodes]);

    const filterHiddenNodes = useCallback((nodesList, isHiddenShown) => {
        if (!nodesList) return [];

        const applyIsHidden = (nodes) => {
            return nodes.map(node => {
                const entry = node.data?.raw || {};
                const nodeIsHidden = !!(node.isHidden || entry.isHidden || (node.label && node.label.startsWith('.')));

                let children = node.children;
                if (children && children.length > 0) {
                    children = applyIsHidden(children);
                }

                return { ...node, isHidden: nodeIsHidden, children };
            });
        };

        const processed = applyIsHidden(nodesList);

        if (isHiddenShown) {
            return processed;
        }

        return processed.filter(node => node.data?.isRoot || !node.isHidden);
    }, []);

    // Extract strictly the flat children array for the current path
    const getPaneViewNodes = useCallback((nodesList, currentPathStr) => {
        if (!currentPathStr) return [];
        const parentNode = findNodeByKey(nodesList, makeKey(currentPathStr));
        if (!parentNode || !parentNode.children) return [];

        // Return children but modify 'leaf' forcing false to be true so PrimeReact Tree acts as a plain list without expand toggles
        const rawChildren = filterHiddenNodes(parentNode.children, showHidden);
        return rawChildren.map(child => ({
            ...child,
            leaf: true,
            children: undefined // Prevent any rogue expansion
        }));
    }, [findNodeByKey, makeKey, filterHiddenNodes, showHidden]);

    const activeLocalNodes = useMemo(() => getPaneViewNodes(localNodes, localCurrentPath), [localNodes, localCurrentPath, getPaneViewNodes]);
    const activeRemoteNodes = useMemo(() => getPaneViewNodes(remoteNodes, remoteCurrentPath), [remoteNodes, remoteCurrentPath, getPaneViewNodes]);


    const renderPaneToolbar = (side) => {
        const isRemote = side === 'remote';
        const currentPath = isRemote ? remoteCurrentPath : localCurrentPath;
        const tempPath = isRemote ? tempRemotePath : tempLocalPath;
        const setTempPath = isRemote ? setTempRemotePath : setTempLocalPath;
        const isEditingPath = isRemote ? isEditingRemotePath : isEditingLocalPath;
        const setIsEditingPath = isRemote ? setIsEditingRemotePath : setIsEditingLocalPath;
        const nodes = isRemote ? remoteNodes : localNodes;
        const defaultRoot = isRemote ? '/' : 'C:\\';
        const separator = isRemote ? '/' : '\\';
        const isCyber = explorerColorTheme === 'Cyberpunk';
        const accentColor = isCyber
            ? (isRemote ? '#00e5ff' : '#00ff88')
            : (isRemote ? '#58a6ff' : '#3fb950');
        const accentRgb = isCyber
            ? (isRemote ? '0,229,255' : '0,255,136')
            : (isRemote ? '88,166,255' : '63,185,80');

        const handleUpLevel = () => {
            if (!currentPath || currentPath === defaultRoot || currentPath === '/') return;
            let temp = currentPath;
            if (temp.length > 1 && temp.endsWith(separator)) {
                temp = temp.slice(0, -1);
            }
            const lastIndex = temp.lastIndexOf(separator);

            if (isRemote) {
                if (lastIndex <= 0) {
                    handleNavigate('/', 'remote');
                } else {
                    handleNavigate(temp.substring(0, lastIndex), 'remote');
                }
            } else {
                if (lastIndex < 0) return;
                if (temp.toLowerCase().endsWith(':\\')) {
                    if (temp.length <= 3) return;
                }
                const parent = temp.substring(0, lastIndex === 2 ? 3 : lastIndex);
                handleNavigate(parent, 'local');
            }
        };

        const handleHome = () => {
            const homePath = nodes.length > 0 ? nodes[0].data.path : defaultRoot;
            handleNavigate(homePath, side);
        };

        const handleRefresh = () => {
            if (!currentPath) return;
            const node = findNodeByKey(nodes, makeKey(currentPath));
            if (node) {
                handleRefreshNode(node, side);
            } else {
                if (isRemote) loadRemoteDirectory(currentPath); else loadLocalDirectory(currentPath);
            }
        };

        const handleToggleHidden = () => {
            const next = !showHidden;
            setShowHidden(next);
            localStorage.setItem('ssh_file_explorer_show_hidden', next ? 'true' : 'false');
        };

        const handleNewFolder = () => {
            if (!currentPath) return;
            openCreateFolderDialog({ data: { path: currentPath, type: 'directory' } }, side);
        };

        const handleSaveDefaultPath = () => {
            handleSaveDefaultPathForSide(side, currentPath);
        };

        // Parse path into breadcrumb segments
        const parseBreadcrumbs = (path) => {
            if (!path) return [];
            if (isRemote) {
                // Unix path: /home/user/docs => ['/', 'home', 'user', 'docs']
                const parts = path.split('/').filter(p => p !== '');
                return [{ label: '/', fullPath: '/' }, ...parts.map((part, i) => ({
                    label: part,
                    fullPath: '/' + parts.slice(0, i + 1).join('/')
                }))];
            } else {
                // Windows path: C:\Users\foo => ['C:\\', 'Users', 'foo']
                const sep = '\\';
                const normalized = path.endsWith(sep) && path.length > 3 ? path.slice(0, -1) : path;
                const parts = normalized.split(sep).filter(p => p !== '');
                return parts.map((part, i) => ({
                    label: i === 0 ? part + '\\' : part,
                    fullPath: i === 0 ? part + '\\' : parts.slice(0, i + 1).join(sep)
                }));
            }
        };

        const segments = parseBreadcrumbs(currentPath);
        // Show at most last 3 segments, collapse with ellipsis if more
        const maxVisible = 3;
        const hasEllipsis = segments.length > maxVisible;
        const visibleSegments = hasEllipsis ? segments.slice(segments.length - maxVisible) : segments;
        const hiddenSegments = hasEllipsis ? segments.slice(0, segments.length - maxVisible) : [];

        const selectedKeys = isRemote ? remoteSelectedKeys : localSelectedKeys;

        return (
            <>
                {/* Main toolbar */}
                <div className="explorer-pane-toolbar">
                    <div className="explorer-pane-toolbar-top">
                        {/* Panel label */}
                        <div className="explorer-panel-label">
                            <span className="explorer-panel-label-dot" style={{ background: accentColor }} />
                            <i className={isRemote ? 'pi pi-server explorer-panel-label-icon' : 'pi pi-desktop explorer-panel-label-icon'} style={{ color: accentColor }} />
                            <span className="explorer-panel-label-text" style={{ color: accentColor }}>
                                {explorerColorTheme === 'Cyberpunk' ? (isRemote ? 'REMOTE' : 'LOCAL') : (isRemote ? t('fileExplorer.remote') : t('fileExplorer.local'))}
                            </span>
                            {explorerColorTheme === 'Cyberpunk' && (
                                <span className="cyber-dial-indicator" style={{ color: accentColor, borderColor: accentColor }}>
                                    <span className="cyber-dial-dot" style={{ backgroundColor: accentColor }} />
                                </span>
                            )}
                        </div>

                        <div className="explorer-toolbar-divider" />

                        {/* Nav button group */}
                        <div className="explorer-toolbar-group">
                            <button
                                className="pane-toolbar-btn"
                                onClick={handleToggleHidden}
                                title={showHidden ? t('fileExplorer.hideHidden') : t('fileExplorer.showHidden')}
                                aria-label={showHidden ? t('fileExplorer.hideHidden') : t('fileExplorer.showHidden')}
                            >
                                <i className={`pi ${showHidden ? 'pi-eye' : 'pi-eye-slash'}`} />
                            </button>
                            <button
                                className="pane-toolbar-btn"
                                onClick={handleUpLevel}
                                title={t('fileExplorer.upLevel')}
                                aria-label={t('fileExplorer.upLevel')}
                            >
                                <i className="pi pi-arrow-up" />
                            </button>
                            <button
                                className="pane-toolbar-btn"
                                onClick={handleHome}
                                title={t('fileExplorer.home')}
                                aria-label={t('fileExplorer.home')}
                            >
                                <i className="pi pi-home" />
                            </button>
                            <button
                                className="pane-toolbar-btn"
                                onClick={handleNewFolder}
                                title={t('fileExplorer.newFolder')}
                                aria-label={t('fileExplorer.newFolder')}
                            >
                                <span style={{ position: 'relative', display: 'inline-flex', width: '14px', height: '14px', alignItems: 'center', justifyContent: 'center' }}>
                                    <i className="pi pi-folder" style={{ fontSize: '13px' }} />
                                    <i className="pi pi-plus" style={{ position: 'absolute', fontSize: '7px', right: '-4px', bottom: '-4px', background: '#161b22', border: '1px solid #30363d', borderRadius: '50%', width: '10px', height: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: accentColor }} />
                                </span>
                            </button>
                            <button
                                className="pane-toolbar-btn"
                                onClick={handleSaveDefaultPath}
                                title={t('fileExplorer.saveDefaultPath')}
                                aria-label={t('fileExplorer.saveDefaultPath')}
                            >
                                <i className="pi pi-bookmark" />
                            </button>
                        </div>

                        <div className="explorer-toolbar-divider" />

                        {/* Breadcrumb / path bar */}
                        <div
                            className={`explorer-breadcrumb-row ${isEditingPath ? 'editing' : ''}`}
                            onClick={() => { if (!isEditingPath) { setIsEditingPath(true); setTempPath(currentPath || ''); } }}
                        >
                            {isEditingPath ? (
                                <>
                                    <i className="pi pi-folder-open explorer-breadcrumb-icon" />
                                    <input
                                        className="explorer-breadcrumb-input"
                                        autoFocus
                                        type="text"
                                        value={tempPath}
                                        onChange={(e) => setTempPath(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                setIsEditingPath(false);
                                                handleNavigate(tempPath, side);
                                            } else if (e.key === 'Escape') {
                                                setIsEditingPath(false);
                                                setTempPath(currentPath || '');
                                            }
                                        }}
                                        onBlur={() => {
                                            setIsEditingPath(false);
                                            setTempPath(currentPath || '');
                                        }}
                                        onClick={(e) => e.stopPropagation()}
                                    />
                                </>
                            ) : (
                                <div className="explorer-breadcrumb-scroll">
                                    <i className="pi pi-folder-open explorer-breadcrumb-icon" />
                                    {hasEllipsis && (
                                        <span
                                            className="explorer-breadcrumb-ellipsis"
                                            title={hiddenSegments.map(s => s.label).join(isRemote ? '/' : '\\')}
                                        >…</span>
                                    )}
                                    {hasEllipsis && (
                                        <i className="pi pi-angle-right explorer-breadcrumb-chevron" />
                                    )}
                                    {visibleSegments.map((seg, i) => (
                                        <span key={seg.fullPath} className="explorer-breadcrumb-part">
                                            {i > 0 && <i className="pi pi-angle-right explorer-breadcrumb-chevron" />}
                                            <span
                                                className={`explorer-breadcrumb-seg ${i === visibleSegments.length - 1 ? 'last-seg' : ''}`}
                                                title={seg.fullPath}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    if (i !== visibleSegments.length - 1) {
                                                        handleNavigate(seg.fullPath, side);
                                                    }
                                                }}
                                            >
                                                {seg.label}
                                            </span>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="explorer-toolbar-divider" />

                        <button
                            className="pane-toolbar-btn"
                            onClick={handleRefresh}
                            title={t('fileExplorer.refresh')}
                            aria-label={t('fileExplorer.refresh')}
                        >
                            <i className="pi pi-refresh" />
                        </button>
                    </div>
                </div>

                {/* Selection action bar — only shown when items are selected */}
                {selectedKeys.size > 0 && (
                    <div
                        className="explorer-selection-bar"
                        style={{ background: `rgba(${accentRgb},0.05)`, borderBottom: `1px solid rgba(${accentRgb},0.15)` }}
                    >
                        <span
                            className="explorer-sel-count"
                            style={{ background: `rgba(${accentRgb},0.15)`, color: accentColor }}
                        >
                            {selectedKeys.size} sel.
                        </span>
                        <div style={{ flex: 1 }} />
                        <button
                            className={`explorer-sel-action-btn transfer ${isRemote ? '' : 'green'}`}
                            onClick={() => handleCopySelectedCrossSide(side)}
                            title={isRemote ? t('fileExplorer.copyToLocal') : t('fileExplorer.copyToRemote')}
                            aria-label={isRemote ? t('fileExplorer.copyToLocal') : t('fileExplorer.copyToRemote')}
                        >
                            <i className={`pi ${isRemote ? 'pi-arrow-right' : 'pi-arrow-left'}`} style={{ fontSize: '11px' }} />
                        </button>
                        <button
                            className="explorer-sel-action-btn danger"
                            onClick={() => handleDeleteSelected(side)}
                            title={t('fileExplorer.deleteSelected', { count: selectedKeys.size })}
                            aria-label={t('fileExplorer.deleteSelected', { count: selectedKeys.size })}
                        >
                            <i className="pi pi-trash" style={{ fontSize: '10px' }} />
                        </button>
                        <button
                            className="explorer-sel-action-btn clear"
                            onClick={() => (isRemote ? setRemoteSelectedKeys : setLocalSelectedKeys)(new Set())}
                            title={t('fileExplorer.clearSelection')}
                            aria-label={t('fileExplorer.clearSelection')}
                        >
                            <i className="pi pi-times" style={{ fontSize: '9px' }} />
                        </button>
                    </div>
                )}
            </>
        );
    };


    const themeColors = getThemeColors(explorerColorTheme);
    const bgWithOpacity = hexToRgba(themeColors.contentBackground || '#0d1117', isStandaloneTab ? 1 : opacity);

    return (
        <div
            className={isStandaloneTab ? "ssh-monitor-panel-standalone" : "ssh-monitor-overlay"}
            style={isStandaloneTab ? {
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative'
            } : {
                '--ssh-monitor-left': `${panelLeft}%`,
                '--ssh-monitor-opacity': opacity
            }}
            onClick={(e) => {
                if (!isStandaloneTab && e.target === e.currentTarget && !isResizing) onClose?.();
            }}
        >
            <ContextMenu
                model={contextItems}
                ref={contextMenuRef}
                autoZIndex={true}
                appendTo={typeof document !== 'undefined' ? document.body : undefined}
            />

            {!isStandaloneTab && (
                <div
                    className={`ssh-monitor-resize-handle ${isResizing ? 'is-resizing' : ''}`}
                    onMouseDown={handleMouseDownResizer}
                />
            )}

            <div 
                className={isStandaloneTab ? `ssh-monitor-panel standalone-tab ${explorerColorTheme === 'Cyberpunk' ? 'cyberpunk-style' : ''}` : `ssh-monitor-panel ${hasMounted || isResizing ? 'no-animation' : ''} ${explorerColorTheme === 'Cyberpunk' ? 'cyberpunk-style' : ''}`} 
                style={{ 
                    display: 'flex', 
                    flexDirection: 'column',
                    fontFamily: explorerFont,
                    fontSize: `${explorerFontSize}px`,
                    '--explorer-bg': bgWithOpacity,
                    '--explorer-text': themeColors.dialogText || '#e6edf3',
                    '--explorer-border': themeColors.contentBorder || '#30363d',
                    '--explorer-hover': themeColors.sidebarHover || 'rgba(139, 148, 158, 0.1)',
                    '--explorer-selected': themeColors.sidebarSelected || 'rgba(88, 166, 255, 0.12)',
                    '--explorer-accent': themeColors.buttonPrimary || '#58a6ff',
                    '--ssh-monitor-opacity': opacity,
                    ...(isStandaloneTab ? {
                        width: '100%',
                        height: '100%',
                        border: 'none',
                        boxShadow: 'none',
                        animation: 'none'
                    } : {})
                }}
            >

                {/* ── Header ────────────────────────────────────────────────── */}
                <div className="ssh-monitor-header">
                    <div className="ssh-monitor-header-main">
                        <div className="ssh-monitor-server-title">
                            {tab?.iconId || tab?.nodeData?.iconId ? (
                                <SSHIconRenderer
                                    preset={SSHIconPresets[Object.keys(SSHIconPresets).find(k => SSHIconPresets[k].id === (tab?.iconId || tab?.nodeData?.iconId))] || SSHIconPresets.DEFAULT}
                                    pixelSize={20}
                                />
                            ) : (
                                <i className="pi pi-folder-open ssh-monitor-title-icon" style={{ color: '#58a6ff' }} />
                            )}
                            <div className="ssh-monitor-title-text">
                                <h2>{t('fileExplorer.sshTitle')}</h2>
                                {sshConfig?.host && (
                                    <span className="ssh-monitor-server-badge">
                                        <i className="pi pi-circle-fill" />
                                        {sshConfig.username ? `${sshConfig.username}@` : ''}{sshConfig.host}{sshConfig.port && sshConfig.port !== 22 ? `:${sshConfig.port}` : ''}
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="ssh-monitor-header-actions">

                            {/* Sync navigation pill */}
                            <button
                                className={`ssh-explorer-sync-pill ${syncNavigation ? 'active' : ''}`}
                                onClick={() => {
                                    const next = !syncNavigation;
                                    setSyncNavigation(next);
                                    localStorage.setItem('ssh_file_explorer_sync_navigation', String(next));
                                    notify('info', next ? t('fileExplorer.syncOn') : t('fileExplorer.syncOff'), next ? t('fileExplorer.syncOnDetail') : t('fileExplorer.syncOffDetail'));
                                }}
                                title={t('fileExplorer.syncToggle')}
                                aria-label={t('fileExplorer.syncToggle')}
                                aria-pressed={syncNavigation}
                            >
                                <i className="pi pi-sync" />
                                <span>{t('fileExplorer.sync')}</span>
                            </button>

                            <div className="ssh-monitor-header-sep" />

                            {/* Transfer station toggle */}
                            <button
                                className={`ssh-explorer-icon-btn ${showTransferStationManual ? 'active' : ''} ${activeTransfer ? 'has-active-transfer' : ''}`}
                                onClick={() => {
                                    const next = !showTransferStationManual;
                                    setShowTransferStationManual(next);
                                    localStorage.setItem('ssh_file_explorer_show_transfer_station', String(next));
                                }}
                                title={showTransferStationManual ? t('fileExplorer.hideTransfers') : t('fileExplorer.showTransfers')}
                                aria-label={showTransferStationManual ? t('fileExplorer.hideTransfers') : t('fileExplorer.showTransfers')}
                                aria-expanded={showTransferStationManual}
                            >
                                <i className={`pi ${activeTransfer ? 'pi-spin pi-spinner' : (showTransferStationManual ? 'pi-chevron-down' : 'pi-history')}`} style={{ fontSize: '12px' }} />
                                {activeTransfer && <span style={{ fontSize: '9px', marginLeft: '4px', fontWeight: 700 }}>{Math.min(99, Math.round((activeTransfer.transferred / (activeTransfer.total || 1)) * 100))}%</span>}
                            </button>

                            {/* Opacity control */}
                            <div className="ssh-monitor-opacity-container" ref={opacityMenuRef}>
                                <button
                                    className={`ssh-explorer-icon-btn ${isOpacityMenuOpen ? 'active' : ''}`}
                                    onClick={() => setIsOpacityMenuOpen(!isOpacityMenuOpen)}
                                    title={t('fileExplorer.adjustOpacity')}
                                    aria-label={t('fileExplorer.adjustOpacity')}
                                    aria-expanded={isOpacityMenuOpen}
                                >
                                    <i className="pi pi-clone" style={{ fontSize: '12px', transform: 'rotate(45deg)' }} />
                                </button>

                                {isOpacityMenuOpen && (
                                    <div className="ssh-monitor-opacity-popover" onMouseDown={(e) => e.stopPropagation()}>
                                        <span className="ssh-monitor-opacity-label">{t('fileExplorer.opacity', { percent: Math.round(opacity * 100) })}</span>
                                        <input
                                            type="range"
                                            className="ssh-monitor-opacity-slider"
                                            min="0.1"
                                            max="1"
                                            step="0.05"
                                            value={opacity}
                                            onChange={handleOpacityChange}
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Theme selector */}
                            <div className="ssh-monitor-theme-container" ref={themeMenuRef}>
                                <button
                                    className={`ssh-explorer-icon-btn ${isThemeMenuOpen ? 'active' : ''}`}
                                    onClick={() => setIsThemeMenuOpen(!isThemeMenuOpen)}
                                    title={t('fileExplorer.selectTheme')}
                                    aria-label={t('fileExplorer.selectTheme')}
                                    aria-expanded={isThemeMenuOpen}
                                >
                                    <i className="pi pi-palette" style={{ fontSize: '12px' }} />
                                </button>

                                {isThemeMenuOpen && (
                                    <div className="ssh-monitor-theme-popover" onMouseDown={(e) => e.stopPropagation()}>
                                        <div className="ssh-monitor-theme-title">{t('fileExplorer.visualTheme')}</div>
                                        {['Light', 'Dark', 'Cyberpunk', 'Dracula', 'Nord', 'Matrix', 'Glass', 'OLED'].map(name => (
                                            <button
                                                key={name}
                                                className={`ssh-monitor-theme-option ${explorerColorTheme === name ? 'active' : ''}`}
                                                onClick={() => {
                                                    setExplorerColorTheme?.(name);
                                                    setIsThemeMenuOpen(false);
                                                }}
                                            >
                                                {name}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {onClose && (
                                <button
                                    className="ssh-monitor-close"
                                    onClick={onClose}
                                    title={t('fileExplorer.close')}
                                    aria-label={t('fileExplorer.close')}
                                >
                                    ✕
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {/* ── Dual Pane Content ─────────────────────────────────────── */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'row', overflow: 'hidden' }}>

                    {/* Remote Pane - LEFT */}
                    <div
                        style={{ width: `${splitPercent}%`, flexGrow: 0, flexShrink: 0, overflowY: 'auto', padding: '0', position: 'relative', display: 'flex', flexDirection: 'column' }}
                        className="ssh-file-explorer-content remote-pane"
                        onDragOver={handleDragOver}
                        onDrop={(e) => handleDrop(e, 'remote')}
                    >
                        {renderPaneToolbar('remote')}
                        <div style={{ flex: 1, overflowY: 'auto', padding: '6px 8px' }}>
                            {(remoteLoadingPaths[remoteCurrentPath] || remoteInitialLoading) && (!activeRemoteNodes || activeRemoteNodes.length === 0) ? (
                                <div className="explorer-skeleton-list">
                                    {[0.9, 0.7, 0.85, 0.6, 0.75, 0.8, 0.5].map((w, i) => (
                                        <div key={i} className="explorer-skeleton-row">
                                            <div className="explorer-skeleton-icon" style={{ '--delay': `${i * 80}ms` }} />
                                            <div className="explorer-skeleton-label" style={{ width: `${w * 100}%`, '--delay': `${i * 80}ms` }} />
                                            {i % 2 === 0 && <div className="explorer-skeleton-size" style={{ '--delay': `${i * 80}ms` }} />}
                                        </div>
                                    ))}
                                </div>
                            ) : activeRemoteNodes && activeRemoteNodes.length === 0 && !remoteCurrentPath ? (
                                <div className="explorer-empty-state">
                                    <div className="explorer-empty-state-icon">
                                        <i className="pi pi-server" />
                                    </div>
                                    <span className="explorer-empty-state-title">{t('fileExplorer.noRemote')}</span>
                                    <span className="explorer-empty-state-sub">{t('fileExplorer.noRemoteHint')}</span>
                                </div>
                            ) : activeRemoteNodes && activeRemoteNodes.length === 0 ? (
                                <div className="explorer-empty-state">
                                    <div className="explorer-empty-state-icon">
                                        <i className="pi pi-folder-open" />
                                    </div>
                                    <span className="explorer-empty-state-title">{t('fileExplorer.emptyFolder')}</span>
                                    <span className="explorer-empty-state-sub">{t('fileExplorer.emptyRemote')}</span>
                                </div>
                            ) : (
                                (() => {
                                    // Inject folder/file separator
                                    const folderCount = activeRemoteNodes.filter(n => n.data?.type === 'directory').length;
                                    const fileCount = activeRemoteNodes.length - folderCount;
                                    const showSep = folderCount > 0 && fileCount > 0;
                                    return (
                                        <>
                                            <Tree
                                                value={showSep ? activeRemoteNodes.slice(0, folderCount) : activeRemoteNodes}
                                                expandedKeys={{}}
                                                selectionMode="single"
                                                selectionKeys={remoteSelectedKey}
                                                onSelectionChange={(e) => setRemoteSelectedKey(e.value)}
                                                className="ssh-monitor-tree list-view-tree"
                                                loading={remoteLoadingPaths[remoteCurrentPath]}
                                                nodeTemplate={remoteNodeRenderer}
                                                emptyMessage=""
                                                style={{ background: 'transparent', border: 'none', color: '#e6edf3' }}
                                            />
                                            {showSep && (
                                                <div className="fs-section-separator">
                                                    <div className="fs-section-separator-line" />
                                                    <span className="fs-section-separator-label">
                                                        {explorerColorTheme === 'Cyberpunk' ? 'FOLDER' : t('fileExplorer.fileCount', { count: fileCount, plural: fileCount !== 1 ? 's' : '' })}
                                                    </span>
                                                    <div className="fs-section-separator-line" />
                                                    {explorerColorTheme === 'Cyberpunk' && (
                                                        <span className="fs-section-separator-badge">
                                                            {fileCount} FILES
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                            {showSep && (
                                                <Tree
                                                    value={activeRemoteNodes.slice(folderCount)}
                                                    expandedKeys={{}}
                                                    selectionMode="single"
                                                    selectionKeys={remoteSelectedKey}
                                                    onSelectionChange={(e) => setRemoteSelectedKey(e.value)}
                                                    className="ssh-monitor-tree list-view-tree"
                                                    nodeTemplate={remoteNodeRenderer}
                                                    emptyMessage=""
                                                    style={{ background: 'transparent', border: 'none', color: '#e6edf3' }}
                                                />
                                            )}
                                        </>
                                    );
                                })()
                            )}
                        </div>
                    </div>

                    {/* Split Pane Resizer */}
                    <div
                        className={`ssh-explorer-split-resizer ${isResizingSplit ? 'is-resizing' : ''}`}
                        onMouseDown={handleMouseDownSplit}
                        style={{
                            width: '4px',
                            cursor: 'col-resize',
                            background: isResizingSplit ? 'rgba(88, 166, 255, 0.3)' : 'transparent',
                            borderLeft: '1px solid var(--explorer-border, #30363d)',
                            zIndex: 10,
                            transition: 'background-color 0.2s',
                            flexGrow: 0,
                            flexShrink: 0
                        }}
                        onMouseOver={(e) => { e.currentTarget.style.backgroundColor = 'rgba(88, 166, 255, 0.15)'; }}
                        onMouseOut={(e) => { if (!isResizingSplit) e.currentTarget.style.backgroundColor = 'transparent'; }}
                    />

                    {/* Local Pane - RIGHT */}
                    <div
                        style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '0', position: 'relative', display: 'flex', flexDirection: 'column' }}
                        className="ssh-file-explorer-content local-pane"
                        onDragOver={handleDragOver}
                        onDrop={(e) => handleDrop(e, 'local')}
                    >
                        {renderPaneToolbar('local')}
                        <div style={{ flex: 1, overflowY: 'auto', padding: '6px 8px' }}>
                            {(localLoadingPaths[localCurrentPath] || localInitialLoading) && (!activeLocalNodes || activeLocalNodes.length === 0) ? (
                                <div className="explorer-skeleton-list">
                                    {[0.8, 0.6, 0.9, 0.7, 0.55, 0.85, 0.65].map((w, i) => (
                                        <div key={i} className="explorer-skeleton-row">
                                            <div className="explorer-skeleton-icon" style={{ '--delay': `${i * 80}ms` }} />
                                            <div className="explorer-skeleton-label" style={{ width: `${w * 100}%`, '--delay': `${i * 80}ms` }} />
                                            {i % 2 !== 0 && <div className="explorer-skeleton-size" style={{ '--delay': `${i * 80}ms` }} />}
                                        </div>
                                    ))}
                                </div>
                            ) : activeLocalNodes && activeLocalNodes.length === 0 ? (
                                <div className="explorer-empty-state">
                                    <div className="explorer-empty-state-icon" style={{ background: 'rgba(63,185,80,0.08)', border: '1px solid rgba(63,185,80,0.2)', color: '#3fb950' }}>
                                        <i className="pi pi-folder-open" />
                                    </div>
                                    <span className="explorer-empty-state-title">{t('fileExplorer.emptyFolder')}</span>
                                    <span className="explorer-empty-state-sub">{t('fileExplorer.emptyLocal')}</span>
                                </div>
                            ) : (
                                (() => {
                                    const folderCount = activeLocalNodes.filter(n => n.data?.type === 'directory').length;
                                    const fileCount = activeLocalNodes.length - folderCount;
                                    const showSep = folderCount > 0 && fileCount > 0;
                                    return (
                                        <>
                                            <Tree
                                                value={showSep ? activeLocalNodes.slice(0, folderCount) : activeLocalNodes}
                                                expandedKeys={{}}
                                                selectionMode="single"
                                                selectionKeys={localSelectedKey}
                                                onSelectionChange={(e) => setLocalSelectedKey(e.value)}
                                                className="ssh-monitor-tree list-view-tree"
                                                loading={localLoadingPaths[localCurrentPath]}
                                                nodeTemplate={localNodeRenderer}
                                                emptyMessage=""
                                                style={{ background: 'transparent', border: 'none', color: '#e6edf3' }}
                                            />
                                            {showSep && (
                                                <div className="fs-section-separator">
                                                    <div className="fs-section-separator-line" />
                                                    <span className="fs-section-separator-label">
                                                        {explorerColorTheme === 'Cyberpunk' ? 'FILES' : t('fileExplorer.fileCount', { count: fileCount, plural: fileCount !== 1 ? 's' : '' })}
                                                    </span>
                                                    <div className="fs-section-separator-line" />
                                                    {explorerColorTheme === 'Cyberpunk' && (
                                                        <span className="fs-section-separator-badge">
                                                            {fileCount} FILES
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                            {showSep && (
                                                <Tree
                                                    value={activeLocalNodes.slice(folderCount)}
                                                    expandedKeys={{}}
                                                    selectionMode="single"
                                                    selectionKeys={localSelectedKey}
                                                    onSelectionChange={(e) => setLocalSelectedKey(e.value)}
                                                    className="ssh-monitor-tree list-view-tree"
                                                    nodeTemplate={localNodeRenderer}
                                                    emptyMessage=""
                                                    style={{ background: 'transparent', border: 'none', color: '#e6edf3' }}
                                                />
                                            )}
                                        </>
                                    );
                                })()
                            )}
                        </div>
                    </div>
                </div>

                {/* ── Transfer Station ─────────────────────────────────────── */}
                {showTransferStationManual && (
                    <div
                        className="transfer-station"
                        style={transferStationHeight ? { height: `${transferStationHeight}px` } : undefined}
                    >
                    <div
                        className="transfer-station-resizer"
                        onMouseDown={handleTransferStationResizeDown}
                        title={t('fileExplorer.resizeTransfers')}
                    />

                    {/* Transfer station header */}
                    <div className="transfer-station-header">
                        <span className={`transfer-station-title-dot ${activeTransfer ? 'active' : ''}`} />
                        <span className="transfer-station-title">{t('fileExplorer.transferCenter')}</span>
                        {transferLog.length > 0 && (
                            <span style={{ fontSize: '0.6rem', color: '#484f58', fontVariantNumeric: 'tabular-nums' }}>
                                {t('fileExplorer.completedCount', { ok: transferLog.filter(e => e.success).length, total: transferLog.length })}
                            </span>
                        )}
                    </div>

                    {/* Empty state if nothing is active and no log exists */}
                    {!activeTransfer && transferLog.length === 0 && (
                        <div className="transfer-empty-state">
                            <div className="transfer-empty-icon">
                                <i className="pi pi-arrow-right-arrow-left" />
                            </div>
                            <span style={{ fontSize: '0.78rem', opacity: 0.7, fontWeight: 600 }}>{t('fileExplorer.noRecentTransfers')}</span>
                            <span style={{ fontSize: '0.7rem', opacity: 0.4, marginTop: '2px' }}>{t('fileExplorer.transfersHint')}</span>
                        </div>
                    )}

                    {/* Active transfer progress */}
                    {activeTransfer && (
                        <div className="transfer-active-block">
                            <div className="transfer-active-header">
                                <span className={`transfer-direction-badge ${activeTransfer.type}`}>
                                    <i className={`pi ${activeTransfer.type === 'upload' ? 'pi-upload' : 'pi-download'}`} />
                                    {activeTransfer.type === 'upload' ? t('fileExplorer.uploading') : t('fileExplorer.downloading')}
                                </span>
                                <span className="transfer-filename" title={activeTransfer.fileName}>
                                    {activeTransfer.fileName}
                                </span>
                                <span className="transfer-speed">{formatSpeed(activeTransfer.speed) || '0 B/s'}</span>
                                <div className="transfer-actions">
                                    <button
                                        className="transfer-action-btn"
                                        onClick={handlePauseActiveTransfer}
                                        title={t('fileExplorer.pauseTransfer')}
                                    >
                                        <i className="pi pi-pause" />
                                    </button>
                                    <button
                                        className="transfer-action-btn danger"
                                        onClick={handleCancelActiveTransfer}
                                        title={t('fileExplorer.cancelTransfer')}
                                    >
                                        <i className="pi pi-stop" />
                                    </button>
                                </div>
                            </div>

                            {activeTransfer.total > 0 ? (
                                <>
                                    <ProgressBar
                                        value={Math.min(100, Math.round((activeTransfer.transferred / activeTransfer.total) * 100))}
                                        className={`transfer-progress-bar ${activeTransfer.type}`}
                                        showValue={false}
                                        style={{ height: '7px', borderRadius: '4px' }}
                                    />
                                    <div className="transfer-stats-row">
                                        <span>{formatFileSize(activeTransfer.transferred)} / {formatFileSize(activeTransfer.total)}</span>
                                        <span className="transfer-stat-chip">
                                            <i className="pi pi-percentage" />
                                            {Math.min(100, Math.round((activeTransfer.transferred / activeTransfer.total) * 100))}%
                                        </span>
                                        {activeTransfer.eta > 1 && (
                                            <span className="transfer-stat-chip">
                                                <i className="pi pi-clock" />
                                                {formatETA(activeTransfer.eta)}
                                            </span>
                                        )}
                                    </div>
                                </>
                            ) : (
                                <>
                                    <ProgressBar mode="indeterminate" className={`transfer-progress-bar ${activeTransfer.type}`} style={{ height: '7px', borderRadius: '4px' }} />
                                    <div className="transfer-stats-row">
                                        {activeTransfer.transferred > 0
                                            ? <span>{t('fileExplorer.transferred', { size: formatFileSize(activeTransfer.transferred) })}</span>
                                            : <span>{t('fileExplorer.connecting')}</span>
                                        }
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {/* Log toggle */}
                    {transferLog.length > 0 && (
                        <button
                            className="transfer-log-toggle"
                            onClick={() => setShowTransferLog(p => !p)}
                        >
                            <i className={`pi ${showTransferLog ? 'pi-chevron-down' : 'pi-chevron-right'}`} />
                            <span>{t('fileExplorer.transferHistory')}</span>
                            <span className="transfer-log-count">{transferLog.length}</span>
                            <span style={{ flex: 1 }} />
                            {pausedTransfer && (
                                <span
                                    role="button"
                                    tabIndex={0}
                                    className="transfer-log-clear-btn"
                                    onClick={(e) => { e.stopPropagation(); handleResumePausedTransfer(); }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            handleResumePausedTransfer();
                                        }
                                    }}
                                    title={t('fileExplorer.resumePaused')}
                                >
                                    <i className="pi pi-play" style={{ fontSize: '9px' }} />
                                </span>
                            )}
                            <span
                                role="button"
                                tabIndex={0}
                                className="transfer-log-clear-btn"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setTransferLog(log => log.filter(item => item.success));
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setTransferLog(log => log.filter(item => item.success));
                                    }
                                }}
                                title={t('fileExplorer.removeFailed')}
                            >
                                <i className="pi pi-filter-slash" style={{ fontSize: '9px' }} />
                            </span>
                            <span
                                role="button"
                                tabIndex={0}
                                className="transfer-log-clear-btn"
                                onClick={(e) => { e.stopPropagation(); setTransferLog([]); setShowTransferLog(false); }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setTransferLog([]);
                                        setShowTransferLog(false);
                                    }
                                }}
                                title={t('fileExplorer.clearHistory')}
                            >
                                <i className="pi pi-trash" style={{ fontSize: '9px' }} />
                            </span>
                        </button>
                    )}

                    {/* Transfer log entries */}
                    {showTransferLog && transferLog.length > 0 && (
                        <>
                        <div
                            className="transfer-log-resizer"
                            onMouseDown={handleTransferLogResizeDown}
                            title={t('fileExplorer.resizeHistory')}
                        />
                        <div className="transfer-log-list" style={{ height: `${transferLogHeight}px` }}>
                            {/* Log Header for better alignment labels */}
                            <div className="transfer-log-header-row">
                                <div /> <div />
                                <span>{t('fileExplorer.colFile')}</span>
                                <span style={{ textAlign: 'right' }}>{t('fileExplorer.colSize')}</span>
                                <span style={{ textAlign: 'right' }}>{t('fileExplorer.colSpeed')}</span>
                                <span style={{ textAlign: 'right' }}>{t('fileExplorer.colDuration')}</span>
                                <span style={{ textAlign: 'right' }}>{t('fileExplorer.colTime')}</span>
                            </div>
                            {transferLog.map(entry => (
                                <div key={entry.id} className={`transfer-log-entry ${entry.success ? 'success' : 'error'}`}>
                                    <div className="transfer-log-status-icon">
                                        <i className={`pi ${entry.success ? 'pi-check-circle' : 'pi-times-circle'}`} />
                                    </div>
                                    <div className="transfer-log-dir-icon">
                                        <i className={`pi ${entry.type === 'upload' ? 'pi-upload' : 'pi-download'}`} />
                                    </div>
                                    <span className="transfer-log-name" title={entry.fileName}>{entry.fileName}</span>
                                    {entry.success ? (
                                        <>
                                            <span className="transfer-log-meta-item">{entry.size > 0 ? formatFileSize(entry.size) : '--'}</span>
                                            <span className="transfer-log-meta-item">{entry.speed > 0 ? formatSpeed(entry.speed) : '--'}</span>
                                            <span className="transfer-log-meta-item">{entry.duration > 0 ? formatDuration(entry.duration) : '--'}</span>
                                        </>
                                    ) : (
                                        <span className="transfer-log-error" title={entry.error}>
                                            {entry.error || 'Error'}
                                        </span>
                                    )}
                                    <span className="transfer-log-time">
                                        {entry.timestamp?.toLocaleTimeString(locale === 'es' ? 'es' : 'en', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                    </span>
                                </div>
                            ))}
                        </div>
                        </>
                    )}
                    </div>
                )}
            </div>

            <AppDialog
                headerTitle={t('fileExplorer.newFolder')}
                headerIcon="pi pi-folder"
                visible={createDialogVisible}
                onHide={() => {
                    if (!globalLoading) {
                        setCreateDialogVisible(false);
                        setNewFolderName('');
                        setPendingBaseDir(null);
                    }
                }}
                dismissableMask
                closable={!globalLoading}
                size="sm"
                confirmLabel={t('fileExplorer.create')}
                confirmIcon="pi pi-check"
                onConfirm={handleCreateFolder}
                loading={globalLoading}
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div>
                        <span style={{ fontSize: '0.75rem', opacity: 0.75 }}>{t('fileExplorer.baseDir')}</span>
                        <div style={{ fontSize: '0.8rem', marginTop: '0.25rem', wordBreak: 'break-all' }}>
                            {pendingBaseDir}
                        </div>
                    </div>
                    <InputText
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        placeholder={t('fileExplorer.folderName')}
                        autoFocus
                    />
                </div>
            </AppDialog>

            <AppDialog
                headerTitle={t('fileExplorer.enterPassword')}
                headerIcon="pi pi-key"
                visible={passwordPromptVisible}
                onHide={() => setPasswordPromptVisible(false)}
                dismissableMask
                size="sm"
                confirmLabel={t('fileExplorer.connect')}
                confirmIcon="pi pi-check"
                confirmDisabled={!promptPassword}
                onConfirm={() => {
                    setPasswordPromptVisible(false);
                    handlePasswordSubmit(promptPassword);
                }}
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div style={{ fontSize: '0.85rem', opacity: 0.8 }}>
                        {t('fileExplorer.passwordFailed', { host: sshConfig?.host })}
                    </div>
                    <Password
                        value={promptPassword}
                        onChange={(e) => setPromptPassword(e.target.value)}
                        placeholder={t('fileExplorer.passwordPlaceholder')}
                        feedback={false}
                        toggleMask
                        autoFocus
                        onKeyPress={(e) => {
                            if (e.key === 'Enter' && promptPassword) {
                                setPasswordPromptVisible(false);
                                handlePasswordSubmit(promptPassword);
                            }
                        }}
                        style={{ width: '100%' }}
                        inputStyle={{ width: '100%' }}
                    />
                </div>
            </AppDialog>

        </div >
    );
};

export default FileExplorer;
