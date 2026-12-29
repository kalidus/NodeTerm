import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { getFavorites, onUpdate, clearRecents, isFavorite } from '../utils/connectionStore';
import { themes } from '../themes';
import { themeManager } from '../utils/themeManager';
import {
	uiThemes,
	CLASSIC_UI_KEYS,
	FUTURISTIC_UI_KEYS,
	MODERN_UI_KEYS,
	ANIMATED_UI_KEYS,
	NATURE_UI_KEYS
} from '../themes/ui-themes';
import { FaWindows, FaUbuntu, FaLinux } from 'react-icons/fa';
import { SiAnthropic, SiDebian, SiDocker, SiGooglegemini, SiOpenai } from 'react-icons/si';
import AIClientBrandIcon from './AIClientBrandIcon';
import HomePanelWrapper from './HomePanelWrapper';
import { HOME_BACKDROP_BLUR_DEFAULT, homeBackdropFilter } from '../utils/homeTabSync';
import { allocHomePanelZ } from '../utils/homePanelStack';
import { getSidebarView, subscribeSidebarView } from '../utils/sidebarViewBus';
import VaultCyberPanels from './home/VaultCyberPanels';
import ConnectionCyberPanels from './home/ConnectionCyberPanels';
import HomeSessionHost from './home/HomeSessionHost';
import NotesCyberPanels from './home/NotesCyberPanels';
import ToolsCyberPanels from './home/ToolsCyberPanels';
import HomeTelemetryPanel from './HomeTelemetryPanel';
import HomeDock from './home/HomeDock';
import NodeTermAppIcon from './NodeTermAppIcon';
import { useTranslation } from '../i18n/hooks/useTranslation';

// Modular connection-history package
import {
	ConnectionHistoryStyles,
	HomeIntegratedTerminalShell,
	HomeSearchPanel,
	HomeRecentsPanel,
	HomeFavoritesPanel,
	HomeFilterPanel,
	HomeTerminalSplitPanel,
	HomeSessionsPanel,
	HomeVaultPanel,
	HomeNotesPanel,
	HomeGroupWorkspacePanel,
	HomeReleaseNotesPanel,
	HomeRecordingsPanel,
	ConnectionHistoryDialogs,
	ConnectionHistoryOverlays,
	useConnectionSearch,
	useFavoriteGroupsManager,
	homePanelSurface
} from './home/connection-history';

const MIN_SEARCH_CHARS = 2;

const LazyHomeMasterKeySetupPanel = React.lazy(() => import('./home/connection-history/components/HomeMasterKeySetupPanel'));
const LazyHomeUnlockPanel = React.lazy(() => import('./home/connection-history/components/HomeUnlockPanel'));
const LazyHomeClockPanel = React.lazy(() => import('./home/connection-history/components/HomeClockPanel'));

function DeferredHomePanel({ children }) {
	return <React.Suspense fallback={null}>{children}</React.Suspense>;
}

const ConnectionHistory = ({
	onConnectToHistory,
	recentConnections = [],
	activeIds = new Set(),
	onEdit,
	themeColors = {},
	sidebarNodes = null,
	masterKey = null,
	secureStorage = null,
	needsMasterKeySetup = false,
	onMasterKeySetupSuccess = null,
	needsUnlock = false,
	onVaultUnlockSuccess = null,
	unlockHint = '',
	terminalView = false,
	onTerminalToggle = null,
	localLinuxTerminalTheme,
	setLocalLinuxTerminalTheme,
	terminalTheme = {},
	terminalTitle = '/local',
	onOpenSettings = null,
	terminalFrameStyle = 'default',
	terminalOpacity = 1.0,
	homeBackdropBlur = HOME_BACKDROP_BLUR_DEFAULT,
	onTerminalOpacityChange = () => { },
	onToggleTerminalVisibility,
	onOpenHomeOptions = null,
	onSwitchTerminal,
	statusBarVisible = true,
	localFontFamily,
	homeCardVisible = true,
	hideNonTerminalHeaders = false,
	flushRightQuickBar = false,
	rightQuickBar = null,
	localTerminalMaximized = false,
	onToggleLocalTerminalMaximized = () => { },
	onLoadGroup = null,
	// Props para layout modular y paneles arrastrables
	panelsLayout = null,
	onLayoutChange = null,
	onBringToFront = null,
	onClosePanel = null,
	onToggleMaximizePanel = null,
	onToggleMinimizePanel = null,
	onTogglePanelVisibility = null,
	snapToGrid = true,
	smartSnap = true,
	onPanelDragging = null,
	onPanelDragEnd = null,
	onPanelResizing = null,
	onPanelResizeEnd = null,
	isActiveTab = false,
	children
}) => {
	const { t } = useTranslation('home');
	const canvasRef = useRef(null);

	const panelFrameBg = useMemo(() => homePanelSurface([
		themeColors.sidebarBackground,
		themeColors.cardBackground,
		terminalTheme.background,
		'#0d1117'
	], terminalOpacity), [themeColors.sidebarBackground, themeColors.cardBackground, terminalTheme.background, terminalOpacity]);

	const localTerminalBg = useMemo(() => homePanelSurface([
		themes[localLinuxTerminalTheme]?.theme?.background,
		terminalTheme.background,
		'#0c0c0c'
	], terminalOpacity), [localLinuxTerminalTheme, terminalTheme.background, terminalOpacity]);

	const [favoriteConnections, setFavoriteConnections] = useState([]);
	const [passwordNodes, setPasswordNodes] = useState([]);
	const [vaultLocked, setVaultLocked] = useState(false);
	const [sidebarView, setSidebarView] = useState(getSidebarView);
	const [documentNodes, setDocumentNodes] = useState([]);
	const [activeBottomView, setActiveBottomView] = useState('all');

	// Split panel dentro del marco del terminal integrado
	const [splitOpen, setSplitOpen] = useState(false);
	const [splitView, setSplitView] = useState('recent'); // 'recent' | 'favorites'
	const [splitWidth, setSplitWidth] = useState(null); // px o null (= 25% dinámico)
	const splitBodyRef = useRef(null);

	const handleSplitDragStart = useCallback((e) => {
		e.preventDefault();
		const container = splitBodyRef.current;
		if (!container) return;
		const startX = e.clientX;
		const containerW = container.getBoundingClientRect().width;
		const startW = splitWidth !== null ? splitWidth : containerW * 0.25;
		const onMove = (mv) => {
			const delta = startX - mv.clientX;
			setSplitWidth(Math.min(containerW * 0.6, Math.max(160, startW + delta)));
		};
		const onUp = () => {
			window.removeEventListener('mousemove', onMove);
			window.removeEventListener('mouseup', onUp);
		};
		window.addEventListener('mousemove', onMove);
		window.addEventListener('mouseup', onUp);
	}, [splitWidth]);

	const handleToggleSplit = useCallback((view) => {
		setSplitOpen(prev => {
			if (!prev) return true;
			if (splitView === view) return false;
			return true;
		});
		setSplitView(view);
	}, [splitView]);

	const themePickerRef = useRef(null);
	const uiThemePickerRef = useRef(null);
	const terminalSwitcherOverlayRef = useRef(null);
	const [currentUITheme, setCurrentUITheme] = useState(() => localStorage.getItem('ui_theme') || 'Light');
	const [availableTerminals, setAvailableTerminals] = useState([]);
	const [isDetectingTerminals, setIsDetectingTerminals] = useState(false);
	const [dockerContainers, setDockerContainers] = useState([]);
	const [collapsedLauncherSections, setCollapsedLauncherSections] = useState({
		Containers: true
	});

	const groupedTerminalOptions = useMemo(() => {
		const shellValues = new Set([
			'powershell',
			'linux-terminal',
			'wsl',
			'cygwin',
			'ubuntu',
			'debian',
			'wsl-distro'
		]);
		const aiCliValues = new Set(['claude', 'opencode', 'codexcli', 'antigravitycli', 'hermescli']);

		const groups = [
			{ label: 'Shells', icon: 'pi pi-desktop', items: [] },
			{ label: 'AI CLIs', icon: 'pi pi-bolt', items: [] },
			{ label: 'Containers', icon: 'pi pi-box', items: [] },
			{ label: t('history.otherTerminals'), icon: 'pi pi-th-large', items: [] }
		];

		availableTerminals.forEach((terminal) => {
			const terminalValue = terminal.type || terminal.value;
			const valueLower = (terminalValue || '').toLowerCase();
			const isWslDistro =
				terminal.type === 'ubuntu' ||
				terminal.type === 'debian' ||
				terminal.type === 'wsl-distro' ||
				(valueLower && valueLower.startsWith('wsl-'));

			if (shellValues.has(valueLower) || isWslDistro) {
				groups[0].items.push(terminal);
			} else if (aiCliValues.has(valueLower)) {
				groups[1].items.push(terminal);
			} else if (valueLower.startsWith('docker-')) {
				groups[2].items.push(terminal);
			} else {
				groups[3].items.push(terminal);
			}
		});

		return groups.filter((group) => group.items.length > 0);
	}, [availableTerminals, t]);

	const activeViewName = useMemo(() => {
		if (terminalView) return 'terminal';
		if (activeBottomView === 'favorites') return t('history.pathFavorites');
		return t('history.pathRecents');
	}, [terminalView, activeBottomView, t]);

	const handleThemeSelect = (themeName) => {
		if (setLocalLinuxTerminalTheme) {
			setLocalLinuxTerminalTheme(themeName);
			localStorage.setItem('localLinuxTerminalTheme', themeName);
		}
		window.dispatchEvent(new Event('storage'));
		window.dispatchEvent(new CustomEvent('terminal-theme-changed', { detail: { theme: themeName } }));
		themePickerRef.current?.hide();
	};

	const handleUIThemeSelect = (themeName) => {
		setCurrentUITheme(themeName);
		themeManager.applyTheme(themeName);
		uiThemePickerRef.current?.hide();
	};

	const UI_CATEGORIES = [
		{ id: 'classic', name: t('history.classic'), keys: CLASSIC_UI_KEYS },
		{ id: 'futuristic', name: t('history.futuristic'), keys: FUTURISTIC_UI_KEYS },
		{ id: 'modern', name: t('history.modern'), keys: MODERN_UI_KEYS },
		{ id: 'animated', name: t('history.animated'), keys: ANIMATED_UI_KEYS },
		{ id: 'nature', name: t('history.nature'), keys: NATURE_UI_KEYS }
	];

	// Permitir que otros componentes abran el selector de temas de interfaz
	useEffect(() => {
		const handleOpenUiThemePicker = (e) => {
			try {
				const originEvent = e?.detail?.originEvent;
				if (originEvent && uiThemePickerRef.current?.toggle) {
					uiThemePickerRef.current.toggle(originEvent);
				} else if (uiThemePickerRef.current?.toggle) {
					uiThemePickerRef.current.toggle(e);
				}
			} catch (err) {
				console.warn('[ConnectionHistory] Error manejando open-ui-theme-picker:', err);
			}
		};

		window.addEventListener('open-ui-theme-picker', handleOpenUiThemePicker);
		return () => {
			window.removeEventListener('open-ui-theme-picker', handleOpenUiThemePicker);
		};
	}, []);

	// Cargar passwords desde localStorage
	useEffect(() => {
		let cancelled = false;
		const loadPasswords = async () => {
			try {
				const encryptedData = localStorage.getItem('passwords_encrypted');
				if (!masterKey && encryptedData) {
					if (!cancelled) {
						setPasswordNodes([]);
						setVaultLocked(true);
					}
					return;
				}
				if (masterKey && secureStorage && encryptedData) {
					const decrypted = await secureStorage.decryptStorageKeyCached(
						'passwords_encrypted',
						masterKey
					);
					if (!cancelled) {
						setPasswordNodes(Array.isArray(decrypted) ? decrypted : []);
						setVaultLocked(false);
					}
					return;
				}
				const plainData = localStorage.getItem('passwordManagerNodes');
				const parsed = plainData ? JSON.parse(plainData) : [];
				if (!cancelled) {
					setPasswordNodes(Array.isArray(parsed) ? parsed : []);
					setVaultLocked(false);
				}
			} catch (error) {
				console.error('Error loading passwords for home search:', error);
				if (!cancelled) {
					setPasswordNodes([]);
					setVaultLocked(Boolean(!masterKey && localStorage.getItem('passwords_encrypted')));
				}
			}
		};

		loadPasswords();
		const handleStorageChange = (e) => {
			if (e.key === 'passwordManagerNodes' || e.key === 'passwords_encrypted') {
				loadPasswords();
			}
		};
		const handleVaultChanged = () => loadPasswords();
		window.addEventListener('storage', handleStorageChange);
		window.addEventListener('password-vault-changed', handleVaultChanged);
		return () => {
			cancelled = true;
			window.removeEventListener('storage', handleStorageChange);
			window.removeEventListener('password-vault-changed', handleVaultChanged);
		};
	}, [masterKey, secureStorage]);

	useEffect(() => subscribeSidebarView(setSidebarView), []);

	// Cargar notas / documentos: idle para no competir con unlock; eventos recargan ya
	useEffect(() => {
		let cancelled = false;
		const loadDocuments = async () => {
			try {
				if (masterKey && secureStorage) {
					const encryptedData = localStorage.getItem('documents_encrypted');
					if (encryptedData) {
						const decrypted = await secureStorage.decryptStorageKeyCached(
							'documents_encrypted',
							masterKey
						);
						if (!cancelled) {
							setDocumentNodes(Array.isArray(decrypted) ? decrypted : []);
						}
						return;
					}
				}
				const plainData = localStorage.getItem('documentManagerNodes');
				if (!cancelled) {
					setDocumentNodes(plainData ? JSON.parse(plainData) || [] : []);
				}
			} catch (error) {
				console.error('Error loading documents for home notes:', error);
				if (!cancelled) setDocumentNodes([]);
			}
		};

		const scheduleIdle = (fn, timeout) => {
			if (typeof requestIdleCallback === 'function') {
				return requestIdleCallback(fn, { timeout });
			}
			return setTimeout(fn, timeout);
		};
		const idleId = scheduleIdle(() => {
			loadDocuments();
		}, 1500);

		const handleStorageChange = (e) => {
			if (e.key === 'documentManagerNodes' || e.key === 'documents_encrypted') {
				loadDocuments();
			}
		};
		const handleContentUpdated = () => loadDocuments();
		window.addEventListener('storage', handleStorageChange);
		window.addEventListener('document-content-updated', handleContentUpdated);
		window.addEventListener('document-title-updated', handleContentUpdated);
		return () => {
			cancelled = true;
			if (typeof cancelIdleCallback === 'function') {
				try { cancelIdleCallback(idleId); } catch (_) { /* noop */ }
			} else {
				clearTimeout(idleId);
			}
			window.removeEventListener('storage', handleStorageChange);
			window.removeEventListener('document-content-updated', handleContentUpdated);
			window.removeEventListener('document-title-updated', handleContentUpdated);
		};
	}, [masterKey, secureStorage]);

	// Detectar terminales disponibles para el selector
	useEffect(() => {
		if (!terminalView) return;

		const detectTerminals = async () => {
			setIsDetectingTerminals(true);
			try {
				const platform = window.electron?.platform || 'unknown';
				const shells = [];
				let aiClientsCfg = {};
				try {
					aiClientsCfg = JSON.parse(localStorage.getItem('ai_clients_enabled') || '{}');
				} catch {
					aiClientsCfg = {};
				}

				if (platform === 'win32') {
					shells.push({ label: 'PowerShell', value: 'powershell', icon: <FaWindows style={{ color: '#0078D4' }} /> });
					if (aiClientsCfg.claude === true) {
						shells.push({ label: 'Claude Code', value: 'claude', icon: <SiAnthropic style={{ color: '#D97706' }} /> });
					}
					if (aiClientsCfg.opencode === true) {
						shells.push({ label: 'OpenCode', value: 'opencode', icon: <AIClientBrandIcon tabType="opencode" size={18} /> });
					}
					if (aiClientsCfg.codexcli === true) {
						shells.push({ label: 'Codex CLI', value: 'codexcli', icon: <SiOpenai style={{ color: '#10A37F' }} /> });
					}
					if (aiClientsCfg.antigravitycli === true) {
						shells.push({ label: 'Antigravity CLI', value: 'antigravitycli', icon: <SiGooglegemini style={{ color: '#4285F4' }} /> });
					}
					if (aiClientsCfg.hermescli === true) {
						shells.push({ label: 'Hermes Agent', value: 'hermescli', icon: <AIClientBrandIcon tabType="hermescli" size={14} /> });
					}

					// WSL
					if (window.electron && window.electron.ipcRenderer) {
						const distributions = await window.electron.ipcRenderer.invoke('detect-wsl-distributions');
						if (Array.isArray(distributions)) {
							distributions.forEach(d => {
								let icon = <FaLinux style={{ color: '#8ae234' }} />;
								if (d.category === 'ubuntu' || (d.label || '').toLowerCase().includes('ubuntu')) {
									icon = <FaUbuntu style={{ color: '#E95420' }} />;
								} else if (d.category === 'debian' || (d.label || '').toLowerCase().includes('debian')) {
									icon = <SiDebian style={{ color: '#D70A53' }} />;
								} else if ((d.label || '').toLowerCase().includes('kali')) {
									icon = <FaLinux style={{ color: '#2196F3' }} />;
								}
								shells.push({
									label: d.label || d.name,
									value: d.name,
									type: d.category === 'ubuntu' ? 'ubuntu' : 'wsl-distro',
									distroInfo: d,
									icon
								});
							});
						}
					}

					// Cygwin solo si está activado en Apps
					if (aiClientsCfg.cygwin === true) {
						try {
							const result = await window.electronAPI.invoke('cygwin:detect');
							if (result && result.available) {
								shells.push({
									label: 'NodeTerm',
									value: 'cygwin',
									icon: <NodeTermAppIcon size={14} />
								});
							}
						} catch (e) { /* ignore */ }
					}
				} else {
					shells.push({
						label: platform === 'darwin' ? 'macOS Terminal' : 'Linux Terminal',
						value: 'powershell',
						icon: <FaLinux style={{ color: '#FCC624' }} />
					});
					if (aiClientsCfg.claude === true) {
						shells.push({ label: 'Claude Code', value: 'claude', icon: <SiAnthropic style={{ color: '#D97706' }} /> });
					}
					if (aiClientsCfg.opencode === true) {
						shells.push({ label: 'OpenCode', value: 'opencode', icon: <AIClientBrandIcon tabType="opencode" size={18} /> });
					}
					if (aiClientsCfg.codexcli === true) {
						shells.push({ label: 'Codex CLI', value: 'codexcli', icon: <SiOpenai style={{ color: '#10A37F' }} /> });
					}
					if (aiClientsCfg.antigravitycli === true) {
						shells.push({ label: 'Antigravity CLI', value: 'antigravitycli', icon: <SiGooglegemini style={{ color: '#4285F4' }} /> });
					}
					if (aiClientsCfg.hermescli === true) {
						shells.push({ label: 'Hermes Agent', value: 'hermescli', icon: <AIClientBrandIcon tabType="hermescli" size={14} /> });
					}
				}

				if (Array.isArray(dockerContainers)) {
					dockerContainers.forEach(container => {
						shells.push({
							label: container.name,
							value: `docker-${container.name}`,
							type: 'docker',
							distroInfo: container,
							icon: <SiDocker style={{ color: '#2496ED' }} />
						});
					});
				}

				setAvailableTerminals(shells);
			} catch (err) {
				console.error('Error detecting terminals:', err);
			} finally {
				setIsDetectingTerminals(false);
			}
		};

		detectTerminals();
		window.addEventListener('ai-clients-config-changed', detectTerminals);
		window.addEventListener('storage', detectTerminals);
		return () => {
			window.removeEventListener('ai-clients-config-changed', detectTerminals);
			window.removeEventListener('storage', detectTerminals);
		};
	}, [terminalView, dockerContainers]);

	// Detectar contenedores Docker
	useEffect(() => {
		let mounted = true;
		const timer = setTimeout(() => {
			const detectDocker = async () => {
				try {
					if (window.electron && window.electronAPI && mounted) {
						const result = await window.electronAPI.invoke('docker:list');
						if (mounted && result && result.success && Array.isArray(result.containers)) {
							setDockerContainers(result.containers);
						} else if (mounted) {
							setDockerContainers([]);
						}
					}
				} catch {
					if (mounted) setDockerContainers([]);
				}
			};
			detectDocker();
		}, 700);
		return () => {
			mounted = false;
			clearTimeout(timer);
		};
	}, []);

	const [typeFilter, setTypeFilter] = useState(() => {
		const saved = localStorage.getItem('nodeterm_fav_type');
		if (saved === 'explorer') return 'sftp';
		return saved || 'all';
	});

	const loadConnectionHistory = useCallback(() => {
		try {
			const favs = getFavorites();
			const recentById = new Map(recentConnections.map(r => [r.id, r]));
			const syncedFavs = favs.map(fav => {
				const recent = recentById.get(fav.id);
				if (recent && recent.lastConnected) {
					return { ...fav, lastConnected: recent.lastConnected, isFavorite: true };
				}
				return { ...fav, isFavorite: true };
			});
			syncedFavs.sort((a, b) => {
				const timeA = a.lastConnected ? new Date(a.lastConnected).getTime() : 0;
				const timeB = b.lastConnected ? new Date(b.lastConnected).getTime() : 0;
				return timeB - timeA;
			});
			setFavoriteConnections(syncedFavs);
		} catch (e) {
			console.error('Error cargando favoritos:', e);
		}
	}, [recentConnections]);

	useEffect(() => {
		loadConnectionHistory();
		const off = onUpdate(loadConnectionHistory);
		return () => off && off();
	}, [loadConnectionHistory]);

	useEffect(() => {
		loadConnectionHistory();
	}, [recentConnections, loadConnectionHistory]);

	// Hook modular de grupos y filtros
	const favoriteGroupsMgr = useFavoriteGroupsManager({
		recentConnections,
		favoriteConnections,
		loadConnectionHistory,
		activeIds,
		typeFilter,
		setTypeFilter
	});

	// Hook modular de búsqueda y teclado
	const searchMgr = useConnectionSearch({
		sidebarNodes,
		passwordNodes,
		filteredRecentsForDisplay: favoriteGroupsMgr.filteredRecentsForDisplay,
		recentConnections,
		filteredFavorites: favoriteGroupsMgr.filteredFavorites,
		favoriteConnections,
		onConnectToHistory,
		minSearchChars: MIN_SEARCH_CHARS
	});

	// Renderizador de controles de ventana Legacy para compatibilidad
	const renderLegacyControls = () => {
		if (terminalFrameStyle === 'macos') {
			return (
				<div className="traffic-lights">
					<div className="traffic-dot red" onClick={() => onTogglePanelVisibility?.('search', false)} title={t('titleBar.close')} />
					<div className="traffic-dot yellow" onClick={() => onToggleMinimizePanel?.('search')} title={t('titleBar.minimize')} />
					<div className="traffic-dot green" onClick={() => onToggleMaximizePanel?.('search')} title={t('titleBar.maximize')} />
				</div>
			);
		}
		if (terminalFrameStyle === 'gnome') {
			return (
				<div className="gnome-controls" style={{ display: 'flex', gap: '4px' }}>
					<div className="gnome-dot minimize" title={t('titleBar.minimize')} onClick={() => onToggleMinimizePanel?.('search')}><i className="pi pi-minus" style={{ fontSize: '8px' }} /></div>
					<div className="gnome-dot maximize" title={t('titleBar.maximize')} onClick={() => onToggleMaximizePanel?.('search')}><i className="pi pi-stop" style={{ fontSize: '8px' }} /></div>
					<div className="gnome-dot close" title={t('titleBar.close')} onClick={() => onTogglePanelVisibility?.('search', false)}><i className="pi pi-times" /></div>
				</div>
			);
		}
		if (terminalFrameStyle === 'kde') {
			return (
				<div className="kde-controls" style={{ display: 'flex', gap: '2px' }}>
					<div className="kde-dot minimize" title={t('titleBar.minimize')} onClick={() => onToggleMinimizePanel?.('search')}><div className="custom-icon icon-min" /></div>
					<div className="kde-dot maximize" title={t('titleBar.maximize')} onClick={() => onToggleMaximizePanel?.('search')}><div className="custom-icon icon-max" /></div>
					<div className="kde-dot close" title={t('titleBar.close')} onClick={() => onTogglePanelVisibility?.('search', false)}><div className="custom-icon icon-close" /></div>
				</div>
			);
		}
		if (terminalFrameStyle === 'windows') {
			return (
				<div className="windows-controls" style={{ display: 'flex' }}>
					<div className="win-dot minimize" title={t('titleBar.minimize')} onClick={() => onToggleMinimizePanel?.('search')}><div className="custom-icon icon-min" /></div>
					<div className="win-dot maximize" title={t('titleBar.maximize')} onClick={() => onToggleMaximizePanel?.('search')}><div className="custom-icon icon-max" /></div>
					<div className="win-dot close" title={t('titleBar.close')} onClick={() => onTogglePanelVisibility?.('search', false)}><div className="custom-icon icon-close" /></div>
				</div>
			);
		}
		if (terminalFrameStyle === 'matcha') {
			return (
				<div className="matcha-controls" style={{ display: 'flex', gap: '4px' }}>
					<div className="matcha-dot minimize" onClick={() => onToggleMinimizePanel?.('search')} title={t('titleBar.minimize')}><i className="pi pi-minus" style={{ fontSize: '9px' }} /></div>
					<div className="matcha-dot maximize" onClick={() => onToggleMaximizePanel?.('search')} title={t('titleBar.maximize')}><i className="pi pi-stop" style={{ fontSize: '9px' }} /></div>
					<div className="matcha-dot close" onClick={() => onTogglePanelVisibility?.('search', false)} title={t('titleBar.close')}><i className="pi pi-times" /></div>
				</div>
			);
		}
		if (terminalFrameStyle === 'futuristic') {
			return (
				<div className="futuristic-controls" style={{ display: 'flex', gap: '6px' }}>
					<div className="cyber-dot minimize" title={t('titleBar.minimize')} onClick={() => onToggleMinimizePanel?.('search')}>MIN</div>
					<div className="cyber-dot maximize" title={t('titleBar.maximize')} onClick={() => onToggleMaximizePanel?.('search')}>MAX</div>
					<div className="cyber-dot close" title={t('titleBar.close')} onClick={() => onTogglePanelVisibility?.('search', false)}>EXE</div>
				</div>
			);
		}
		if (terminalFrameStyle === 'modern') {
			return (
				<div className="modern-controls" style={{ display: 'flex', gap: '5px' }}>
					<div className="glass-dot minimize" title={t('titleBar.minimize')} onClick={() => onToggleMinimizePanel?.('search')}><i className="pi pi-minus" style={{ fontSize: '9px' }} /></div>
					<div className="glass-dot maximize" title={t('titleBar.maximize')} onClick={() => onToggleMaximizePanel?.('search')}><i className="pi pi-stop" style={{ fontSize: '9px' }} /></div>
					<div className="glass-dot close" title={t('titleBar.close')} onClick={() => onTogglePanelVisibility?.('search', false)}><i className="pi pi-times" /></div>
				</div>
			);
		}
		if (terminalFrameStyle === 'cyberpunk-pro') {
			return (
				<div className="cyberpunk-pro-controls" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
					<span className="cyber-pro-tag">SYS</span>
					<div className="cyber-pro-btn minimize" title={t('titleBar.minimize')} onClick={() => onToggleMinimizePanel?.('search')}>_</div>
					<div className="cyber-pro-btn maximize" title={t('titleBar.maximize')} onClick={() => onToggleMaximizePanel?.('search')}>⬡</div>
					<div className="cyber-pro-btn close" title={t('titleBar.close')} onClick={() => onTogglePanelVisibility?.('search', false)}><i className="pi pi-times" /></div>
				</div>
			);
		}
		return (
			<div className="retro-controls" style={{ display: 'flex', gap: '6px' }}>
				<div className="retro-switch minimize" title="MIN" onClick={() => onToggleMinimizePanel?.('search')} />
				<div className="retro-switch maximize" title="MAX" onClick={() => onToggleMaximizePanel?.('search')} />
				<div className="retro-switch on" title="OFF" onClick={() => onTogglePanelVisibility?.('search', false)} />
			</div>
		);
	};

	// Contenido común del buscador
	const renderSearchPanel = () => (
		<HomeSearchPanel
			searchTerm={searchMgr.searchTerm}
			setSearchTerm={searchMgr.setSearchTerm}
			handleSearchKeyDown={searchMgr.handleSearchKeyDown}
			isSearching={searchMgr.isSearching}
			activeIndex={searchMgr.activeIndex}
			setActiveIndex={searchMgr.setActiveIndex}
			onTogglePanelVisibility={onTogglePanelVisibility}
			onToggleMinimizePanel={onToggleMinimizePanel}
			onToggleTerminalVisibility={onToggleTerminalVisibility}
			panelsLayout={panelsLayout}
			searchPanelMode={searchMgr.searchPanelMode}
			setSearchPanelMode={searchMgr.setSearchPanelMode}
			searchProtocolFilter={searchMgr.searchProtocolFilter}
			setSearchProtocolFilter={searchMgr.setSearchProtocolFilter}
			showProtocolFilterBar={searchMgr.showProtocolFilterBar}
			setShowProtocolFilterBar={searchMgr.setShowProtocolFilterBar}
			filteredSearchResults={searchMgr.filteredSearchResults}
			filteredRecentsForDisplay={favoriteGroupsMgr.filteredRecentsForDisplay}
			filteredFavorites={favoriteGroupsMgr.filteredFavorites}
			protocolMatches={searchMgr.protocolMatches}
			handleDirectConnect={searchMgr.handleDirectConnect}
			handleSelectSearchResult={searchMgr.handleSelectSearchResult}
			handleToggleFavoriteWithGroup={favoriteGroupsMgr.handleToggleFavoriteWithGroup}
			onConnectToHistory={onConnectToHistory}
			onEdit={onEdit}
			sidebarNodes={sidebarNodes}
			terminalTheme={terminalTheme}
			minSearchChars={MIN_SEARCH_CHARS}
		/>
	);

	// Contenido común del terminal split
	const renderTerminalSplit = () => (
		<HomeTerminalSplitPanel
			splitOpen={splitOpen}
			setSplitOpen={setSplitOpen}
			splitView={splitView}
			setSplitView={setSplitView}
			splitWidth={splitWidth}
			handleSplitDragStart={handleSplitDragStart}
			splitBodyRef={splitBodyRef}
			filteredFavorites={favoriteGroupsMgr.filteredFavorites}
			filteredRecentsForDisplay={favoriteGroupsMgr.filteredRecentsForDisplay}
			activeFavFilters={favoriteGroupsMgr.activeFavFilters}
			activeRecentFilters={favoriteGroupsMgr.activeRecentFilters}
			getActiveFilterCount={favoriteGroupsMgr.getActiveFilterCount}
			getFilterLabel={favoriteGroupsMgr.getFilterLabel}
			getFilterColor={favoriteGroupsMgr.getFilterColor}
			getFilterIcon={favoriteGroupsMgr.getFilterIcon}
			handleRemoveFilter={favoriteGroupsMgr.handleRemoveFilter}
			onOpenFilter={toggleFilterPanel}
			filterOpen={!!(panelsLayout?.filters?.visible && favoriteGroupsMgr.filterContext === (splitView === 'favorites' ? 'favorites' : 'recents'))}
			clearRecents={clearRecents}
			isFavorite={isFavorite}
			activeIds={activeIds}
			onConnectToHistory={onConnectToHistory}
			onEdit={onEdit}
			handleToggleFavoriteWithGroup={favoriteGroupsMgr.handleToggleFavoriteWithGroup}
			statusBarVisible={statusBarVisible}
			isActiveTab={isActiveTab}
			fontFamily={localFontFamily}
			terminalTheme={terminalTheme}
		>
			{children}
		</HomeTerminalSplitPanel>
	);

	const toggleFilterPanel = (context, triggerElementOrEvent = null) => {
		const isVisible = !!panelsLayout?.filters?.visible;
		if (isVisible && favoriteGroupsMgr.filterContext === context) {
			onTogglePanelVisibility?.('filters', false);
			favoriteGroupsMgr.setFilterPanelOpen(false);
			return;
		}
		favoriteGroupsMgr.setFilterContext(context);
		favoriteGroupsMgr.setFilterPanelOpen(true);

		// Posicionamiento inteligente cerca del botón disparador o del panel correspondiente
		const currentFilters = panelsLayout?.filters || {};
		const filterW = currentFilters.width || 380;
		const filterH = currentFilters.height || 380;
		let targetX = currentFilters.x;
		let targetY = currentFilters.y;

		const targetEl = triggerElementOrEvent?.currentTarget || triggerElementOrEvent?.target || triggerElementOrEvent;
		if (targetEl?.getBoundingClientRect && canvasRef.current) {
			const btnRect = targetEl.getBoundingClientRect();
			const canvasRect = canvasRef.current.getBoundingClientRect();
			const btnRelRight = btnRect.right - canvasRect.left;
			const btnRelBottom = btnRect.bottom - canvasRect.top;
			const btnRelTop = btnRect.top - canvasRect.top;

			targetX = btnRelRight - filterW;
			targetY = btnRelBottom + 6;

			if (targetY + filterH > canvasRect.height - 12) {
				targetY = Math.max(12, btnRelTop - filterH - 6);
			}
			targetX = Math.max(12, Math.min(canvasRect.width - filterW - 12, targetX));
			targetY = Math.max(12, Math.min(canvasRect.height - filterH - 12, targetY));
		} else if (panelsLayout?.[context]) {
			const p = panelsLayout[context];
			const canvasRect = canvasRef.current?.getBoundingClientRect();
			const maxW = canvasRect ? canvasRect.width : 1200;
			const maxH = canvasRect ? canvasRect.height : 800;
			targetX = Math.max(12, Math.min(maxW - filterW - 12, (p.x || 0) + (p.width || 340) - filterW));
			targetY = Math.max(12, Math.min(maxH - filterH - 12, (p.y || 0) + 40));
		}

		const layoutUpdates = {
			visible: true,
			zIndex: allocHomePanelZ()
		};
		if (Number.isFinite(targetX) && Number.isFinite(targetY)) {
			layoutUpdates.x = Math.round(targetX);
			layoutUpdates.y = Math.round(targetY);
			layoutUpdates.width = filterW;
			layoutUpdates.height = filterH;
		}

		onTogglePanelVisibility?.('filters', true, layoutUpdates);
		onBringToFront?.('filters');
	};

	const closeFilterPanel = () => {
		favoriteGroupsMgr.setFilterPanelOpen(false);
		if (onClosePanel) onClosePanel('filters');
		else onTogglePanelVisibility?.('filters', false);
	};

	useEffect(() => {
		if (!panelsLayout?.filters?.visible) return undefined;

		const isInsideFiltersPanel = (target) => {
			if (!target || !target.closest) return false;
			return Boolean(
				target.closest('.home-panel-filters') ||
				target.closest('[data-home-panel="filters"]') ||
				target.closest('.filters-terminal-frame') ||
				target.closest('.cyber-sessions-filter-btn') ||
				target.closest('.split-header-filter-btn') ||
				target.closest('.create-group-overlay') ||
				target.closest('.app-dialog') ||
				target.closest('.p-dialog') ||
				target.closest('.p-component-overlay') ||
				target.closest('.p-dropdown-panel') ||
				target.closest('.p-overlaypanel')
			);
		};

		let closed = false;
		const handlePointerDown = (event) => {
			if (closed) return;
			if (isInsideFiltersPanel(event.target)) return;
			closed = true;
			closeFilterPanel();
		};

		const handleKeyDown = (event) => {
			if (event.key === 'Escape') {
				closeFilterPanel();
			}
		};

		document.addEventListener('pointerdown', handlePointerDown, true);
		document.addEventListener('mousedown', handlePointerDown, true);
		window.addEventListener('keydown', handleKeyDown, true);

		return () => {
			document.removeEventListener('pointerdown', handlePointerDown, true);
			document.removeEventListener('mousedown', handlePointerDown, true);
			window.removeEventListener('keydown', handleKeyDown, true);
		};
	}, [panelsLayout?.filters?.visible]);

	const renderHomeFilterPanel = () => (
		<HomeFilterPanel
			isOpen
			onClose={closeFilterPanel}
			context={favoriteGroupsMgr.filterContext || 'recents'}
			onContextChange={(nextContext) => favoriteGroupsMgr.setFilterContext(nextContext)}
			activeFavFilters={favoriteGroupsMgr.activeFavFilters}
			activeRecentFilters={favoriteGroupsMgr.activeRecentFilters}
			onApplyFilters={(filters) => {
				favoriteGroupsMgr.handleApplyFilters(filters);
				closeFilterPanel();
			}}
			recentConnections={recentConnections}
			favoriteConnections={favoriteConnections}
			favoriteGroups={favoriteGroupsMgr.favoriteGroups}
			countByType={favoriteGroupsMgr.countByType}
			themeColors={themeColors}
			onCreateGroup={() => favoriteGroupsMgr.setShowCreateGroupDialog(true)}
			onDeleteGroup={favoriteGroupsMgr.handleDeleteGroup}
		/>
	);

	// Contenido común de la tabla de recientes
	const renderRecentsPanel = () => (
		<HomeRecentsPanel
			activeRecentFilters={favoriteGroupsMgr.activeRecentFilters}
			getActiveFilterCount={favoriteGroupsMgr.getActiveFilterCount}
			getFilterLabel={favoriteGroupsMgr.getFilterLabel}
			getFilterColor={favoriteGroupsMgr.getFilterColor}
			getFilterIcon={favoriteGroupsMgr.getFilterIcon}
			handleRemoveFilter={favoriteGroupsMgr.handleRemoveFilter}
			filteredRecentsForDisplay={favoriteGroupsMgr.filteredRecentsForDisplay}
			activeIds={activeIds}
			onConnectToHistory={onConnectToHistory}
			onEdit={onEdit}
			handleToggleFavoriteWithGroup={favoriteGroupsMgr.handleToggleFavoriteWithGroup}
			filterOpen={!!(panelsLayout?.filters?.visible && favoriteGroupsMgr.filterContext === 'recents')}
			onOpenFilter={(e) => toggleFilterPanel('recents', e)}
		/>
	);

	// Contenido común de la tabla de favoritos
	const renderFavoritesPanel = () => (
		<HomeFavoritesPanel
			activeFavFilters={favoriteGroupsMgr.activeFavFilters}
			getActiveFilterCount={favoriteGroupsMgr.getActiveFilterCount}
			getFilterLabel={favoriteGroupsMgr.getFilterLabel}
			getFilterColor={favoriteGroupsMgr.getFilterColor}
			getFilterIcon={favoriteGroupsMgr.getFilterIcon}
			handleRemoveFilter={favoriteGroupsMgr.handleRemoveFilter}
			filteredFavorites={favoriteGroupsMgr.filteredFavorites}
			activeIds={activeIds}
			onConnectToHistory={onConnectToHistory}
			onEdit={onEdit}
			handleToggleFavoriteWithGroup={favoriteGroupsMgr.handleToggleFavoriteWithGroup}
			filterOpen={!!(panelsLayout?.filters?.visible && favoriteGroupsMgr.filterContext === 'favorites')}
			onOpenFilter={(e) => toggleFilterPanel('favorites', e)}
		/>
	);

	const wrapHomePanel = (id, title, path, content, opts = {}) => {
		const state = panelsLayout?.[id];
		if (!state || !state.visible) return null;
		return (
			<HomePanelWrapper
				id={id}
				title={title}
				path={path}
				titleIcon={opts.titleIcon}
				panelState={state}
				onLayoutChange={onLayoutChange}
				onBringToFront={onBringToFront}
				onClose={() => (onClosePanel ? onClosePanel(id) : onTogglePanelVisibility?.(id, false))}
				onToggleMaximize={() => (onToggleMaximizePanel ? onToggleMaximizePanel(id) : null)}
				onToggleMinimize={() => (onToggleMinimizePanel ? onToggleMinimizePanel(id) : null)}
				terminalFrameStyle={terminalFrameStyle}
				snapToGrid={snapToGrid}
				smartSnap={smartSnap}
				onDragging={onPanelDragging}
				onDragEnd={onPanelDragEnd}
				onResizing={onPanelResizing}
				onResizeEnd={onPanelResizeEnd}
				minWidth={opts.minWidth || 220}
				minHeight={opts.minHeight || 140}
				hideHeader={opts.hideHeader != null ? opts.hideHeader : hideNonTerminalHeaders}
				className={opts.className || ''}
				frameBackground={opts.frameBackground != null ? opts.frameBackground : panelFrameBg}
			>
				{content}
			</HomePanelWrapper>
		);
	};

	// Los cyber panels se mantienen montados aunque Inicio no sea la pestaña activa
	// (p. ej. al abrir otra pestaña); el contenedor ya oculta el DOM inactivo.
	const vaultAutoShowList = sidebarView === 'passwords';

	return (
		<div
			className={`connection-history-root${terminalView ? ' is-terminal-view' : ''}${flushRightQuickBar ? ' has-flush-right-quick-bar' : ''}${localTerminalMaximized ? ' is-terminal-maximized' : ''}`}
			style={{
				position: 'relative',
				background: 'transparent',
				'--ch-text': themeColors.textPrimary || '#fff',
				'--ch-text-secondary': themeColors.textSecondary || 'rgba(255,255,255,0.45)',
				'--ch-green': terminalTheme.green || '#27c93f',
				'--ch-fg': terminalTheme.foreground || '#c9d1d9',
				'--ch-bg': terminalTheme.background || '#0d1117',
				'--ch-primary': themeColors.primaryColor || '#4fc3f7',
				'--home-backdrop-filter': homeBackdropFilter(homeBackdropBlur),
				'--home-backdrop-filter-glass': homeBackdropFilter(homeBackdropBlur, 180)
			}}
		>
			{/* Dynamic CSS Styles */}
			<ConnectionHistoryStyles themeColors={themeColors} terminalTheme={terminalTheme} terminalOpacity={terminalOpacity} backdropBlurPx={homeBackdropBlur} />

			{/* ========================================================= */}
			{/* RENDER PRINCIPAL: CANVAS MODULAR O LAYOUT LEGACY          */}
			{/* ========================================================= */}
			{panelsLayout ? (
				<div
					ref={canvasRef}
					className="home-panels-canvas"
					style={{
						position: 'relative',
						width: '100%',
						height: '100%',
						minHeight: 0,
						flex: 1,
						overflow: 'hidden'
					}}
				>
					{/* 1. Panel Buscador y Conexión */}
					{panelsLayout.search && panelsLayout.search.visible !== false && (
						<HomePanelWrapper
							id="search"
							title="~/home · terminal"
							path={`home · ${activeViewName || 'terminal'}`}
							panelState={panelsLayout.search}
							onLayoutChange={onLayoutChange}
							onBringToFront={onBringToFront}
							onClose={() => (onClosePanel ? onClosePanel('search') : onTogglePanelVisibility?.('search', false))}
							onToggleMaximize={() => (onToggleMaximizePanel ? onToggleMaximizePanel('search') : null)}
							onToggleMinimize={() => (onToggleMinimizePanel ? onToggleMinimizePanel('search') : null)}
							terminalFrameStyle={terminalFrameStyle}
							snapToGrid={snapToGrid}
							smartSnap={smartSnap}
							onDragging={onPanelDragging}
							onDragEnd={onPanelDragEnd}
							onResizing={onPanelResizing}
							onResizeEnd={onPanelResizeEnd}
							minWidth={220}
							minHeight={128}
							hideHeader={hideNonTerminalHeaders}
							className="top-terminal-frame search-terminal-frame"
							frameBackground={panelFrameBg}
						>
							{renderSearchPanel()}
						</HomePanelWrapper>
					)}

					{/* 2. Panel Terminal Integrado */}
					{panelsLayout.terminal && (
						<HomePanelWrapper
							id="terminal"
							title={terminalTitle}
							path={terminalTitle ? terminalTitle.replace(/^\/?(local\s*·\s*)?/, 'local · ') : 'local'}
							panelState={panelsLayout.terminal}
							onLayoutChange={onLayoutChange}
							onBringToFront={onBringToFront}
							closable={false}
							hideHeader={false}
							onClose={() => (onToggleMinimizePanel ? onToggleMinimizePanel('terminal') : null)}
							onToggleMaximize={() => {
								if (onToggleMaximizePanel) onToggleMaximizePanel('terminal');
								else if (onToggleLocalTerminalMaximized) onToggleLocalTerminalMaximized();
							}}
							onToggleMinimize={() => (onToggleMinimizePanel ? onToggleMinimizePanel('terminal') : null)}
							terminalFrameStyle={terminalFrameStyle}
							snapToGrid={snapToGrid}
							smartSnap={smartSnap}
							onDragging={onPanelDragging}
							onDragEnd={onPanelDragEnd}
							onResizing={onPanelResizing}
							onResizeEnd={onPanelResizeEnd}
							minWidth={380}
							minHeight={200}
							frameBackground={localTerminalBg}
							headerRight={
								<>
									<i
										className="pi pi-clock"
										style={{
											fontSize: '0.86rem',
											color: splitOpen && splitView === 'recent' ? (terminalTheme.green || '#3fb950') : (terminalTheme.foreground || '#c9d1d9'),
											opacity: splitOpen && splitView === 'recent' ? 1 : 0.7,
											cursor: 'pointer',
											padding: '4px',
											borderRadius: '4px',
											transition: 'all 0.15s ease'
										}}
										onClick={(e) => {
											e.stopPropagation();
											handleToggleSplit('recent');
										}}
										title={t('history.splitRecents')}
									/>
									<div aria-hidden="true" style={{ width: '1px', height: '14px', background: 'rgba(255,255,255,0.20)', margin: '0 4px' }} />
									<i
										className="pi pi-sliders-h"
										style={{
											fontSize: '0.9rem',
											color: terminalTheme.foreground || '#c9d1d9',
											opacity: 0.65,
											cursor: 'pointer',
											padding: '4px',
											transition: 'all 0.2s'
										}}
										title={t('history.homeOptions')}
										onClick={(e) => {
											e.stopPropagation();
											if (onOpenHomeOptions) onOpenHomeOptions(e);
										}}
									/>
									<i
										className="pi pi-th-large"
										style={{
											fontSize: '0.9rem',
											color: terminalTheme.foreground || '#c9d1d9',
											opacity: isDetectingTerminals ? 0.3 : 0.65,
											cursor: isDetectingTerminals ? 'wait' : 'pointer',
											padding: '4px',
											transition: 'all 0.2s'
										}}
										title={t('history.switchTerminal')}
										onClick={(e) => {
											e.stopPropagation();
											terminalSwitcherOverlayRef.current?.toggle(e);
										}}
									/>
								</>
							}
						>
							{renderTerminalSplit()}
						</HomePanelWrapper>
					)}

					{/* 3. Panel Conexiones Recientes */}
					{panelsLayout.recents && panelsLayout.recents.visible !== false && panelsLayout.recents.visible && (
						<HomePanelWrapper
							id="recents"
							title="~/recent"
							path={`recent · ${t('history.connectionsCount', { count: favoriteGroupsMgr.filteredRecentsForDisplay.length })}`}
							panelState={panelsLayout.recents}
							onLayoutChange={onLayoutChange}
							onBringToFront={onBringToFront}
							onClose={() => (onClosePanel ? onClosePanel('recents') : onTogglePanelVisibility?.('recents', false))}
							onToggleMaximize={() => (onToggleMaximizePanel ? onToggleMaximizePanel('recents') : null)}
							onToggleMinimize={() => (onToggleMinimizePanel ? onToggleMinimizePanel('recents') : null)}
							terminalFrameStyle={terminalFrameStyle}
							snapToGrid={snapToGrid}
							smartSnap={smartSnap}
							onDragging={onPanelDragging}
							onDragEnd={onPanelDragEnd}
							onResizing={onPanelResizing}
							onResizeEnd={onPanelResizeEnd}
							minWidth={250}
							minHeight={140}
							hideHeader={hideNonTerminalHeaders}
							frameBackground={panelFrameBg}
						>
							{renderRecentsPanel()}
						</HomePanelWrapper>
					)}

					{/* 4. Panel Favoritos */}
					{panelsLayout.favorites && panelsLayout.favorites.visible && (
						<HomePanelWrapper
							id="favorites"
							title="~/favorites"
							path={`favorites · ${t('history.connectionsCount', { count: favoriteGroupsMgr.filteredFavorites.length })}`}
							panelState={panelsLayout.favorites}
							onLayoutChange={onLayoutChange}
							onBringToFront={onBringToFront}
							onClose={() => (onClosePanel ? onClosePanel('favorites') : onTogglePanelVisibility?.('favorites', false))}
							onToggleMaximize={() => (onToggleMaximizePanel ? onToggleMaximizePanel('favorites') : null)}
							onToggleMinimize={() => (onToggleMinimizePanel ? onToggleMinimizePanel('favorites') : null)}
							terminalFrameStyle={terminalFrameStyle}
							snapToGrid={snapToGrid}
							smartSnap={smartSnap}
							onDragging={onPanelDragging}
							onDragEnd={onPanelDragEnd}
							onResizing={onPanelResizing}
							onResizeEnd={onPanelResizeEnd}
							minWidth={250}
							minHeight={140}
							hideHeader={hideNonTerminalHeaders}
							className="favorites-terminal-frame"
							frameBackground={panelFrameBg}
						>
							{renderFavoritesPanel()}
						</HomePanelWrapper>
					)}

					{wrapHomePanel('quickbar', '~/acciones', `${t('history.pathActions')} · nodeterm`, (
						<HomeDock
							variant="panel"
							visible
							themeColors={themeColors}
							onOpenSettings={onOpenSettings}
							onConnectToHost={onConnectToHistory}
						/>
					), { minWidth: 200, minHeight: 180, titleIcon: <i className="pi pi-ellipsis-h" style={{ color: themeColors.primaryColor || '#4fc3f7', fontSize: '0.8rem' }} /> })}

					{/* 6. Panel Monitor de Sistema (Telemetría Cyberpunk) */}
					{panelsLayout.sysmon && panelsLayout.sysmon.visible && (
						<HomePanelWrapper
							id="sysmon"
							title="~/sysmon · telemetry"
							path="sysmon · hardware"
							titleIcon={<i className="pi pi-bolt" style={{ color: themeColors.primaryColor || '#00f2ff', fontSize: '0.8rem' }} />}
							panelState={panelsLayout.sysmon}
							onLayoutChange={onLayoutChange}
							onBringToFront={onBringToFront}
							onClose={() => (onClosePanel ? onClosePanel('sysmon') : onTogglePanelVisibility?.('sysmon', false))}
							onToggleMaximize={() => (onToggleMaximizePanel ? onToggleMaximizePanel('sysmon') : null)}
							onToggleMinimize={() => (onToggleMinimizePanel ? onToggleMinimizePanel('sysmon') : null)}
							terminalFrameStyle={terminalFrameStyle}
							snapToGrid={snapToGrid}
							smartSnap={smartSnap}
							onDragging={onPanelDragging}
							onDragEnd={onPanelDragEnd}
							onResizing={onPanelResizing}
							onResizeEnd={onPanelResizeEnd}
							minWidth={180}
							minHeight={90}
							hideHeader={hideNonTerminalHeaders}
							className="sysmon-terminal-frame"
							frameBackground={panelFrameBg}
						>
							<HomeTelemetryPanel
								themeColors={themeColors}
								terminalTheme={terminalTheme}
								isActiveTab={isActiveTab}
							/>
						</HomePanelWrapper>
					)}

					{/* 7. Panel Filtros */}
					{panelsLayout.filters && panelsLayout.filters.visible && (
						<HomePanelWrapper
							id="filters"
							title="~/filters"
							path={`filters · ${favoriteGroupsMgr.filterContext === 'favorites' ? t('history.pathFavorites') : t('history.pathRecents')}`}
							titleIcon={<i className="pi pi-filter" style={{ color: themeColors.primaryColor || '#4fc3f7', fontSize: '0.8rem' }} />}
							panelState={panelsLayout.filters}
							onLayoutChange={onLayoutChange}
							onBringToFront={onBringToFront}
							onClose={closeFilterPanel}
							onToggleMaximize={() => (onToggleMaximizePanel ? onToggleMaximizePanel('filters') : null)}
							onToggleMinimize={() => (onToggleMinimizePanel ? onToggleMinimizePanel('filters') : null)}
							terminalFrameStyle={terminalFrameStyle}
							snapToGrid={snapToGrid}
							smartSnap={smartSnap}
							onDragging={onPanelDragging}
							onDragEnd={onPanelDragEnd}
							onResizing={onPanelResizing}
							onResizeEnd={onPanelResizeEnd}
							minWidth={320}
							minHeight={280}
							hideHeader={hideNonTerminalHeaders}
							className="filters-terminal-frame"
							frameBackground={panelFrameBg}
						>
							{renderHomeFilterPanel()}
						</HomePanelWrapper>
					)}

					{wrapHomePanel('sessions', '~/sessions', `sessions · ${t('history.pathLive')}`, <HomeSessionsPanel />, { minWidth: 220, minHeight: 140, titleIcon: <i className="pi pi-circle-fill" style={{ color: '#27c93f', fontSize: '0.7rem' }} /> })}
					{wrapHomePanel('vault', '~/vault', `vault · ${t('history.pathSecrets')}`, (
						<HomeVaultPanel
							passwordNodes={passwordNodes}
							needsMasterKeySetup={needsMasterKeySetup}
						/>
					), { minWidth: 220, minHeight: 140, titleIcon: <i className="pi pi-lock" style={{ color: '#f59e0b', fontSize: '0.8rem' }} /> })}
					{wrapHomePanel(
						'masterKey',
						'~/security',
						`security · ${t('history.pathMasterKey')}`,
						(
							<DeferredHomePanel>
								<LazyHomeMasterKeySetupPanel
									secureStorage={secureStorage}
									onSuccess={onMasterKeySetupSuccess}
								/>
							</DeferredHomePanel>
						),
						{
							minWidth: 420,
							minHeight: 520,
							titleIcon: <i className="pi pi-shield" style={{ color: '#34d399', fontSize: '0.8rem' }} />
						}
					)}
					{wrapHomePanel(
						'unlock',
						'~/unlock',
						`security · ${t('history.pathUnlock')}`,
						(
							<DeferredHomePanel>
								<LazyHomeUnlockPanel
									secureStorage={secureStorage}
									onSuccess={onVaultUnlockSuccess}
									hint={unlockHint}
								/>
							</DeferredHomePanel>
						),
						{
							minWidth: 420,
							minHeight: 520,
							hideHeader: true,
							frameBackground: 'transparent',
							className: 'home-panel-unlock',
							titleIcon: <i className="pi pi-lock" style={{ color: '#38bdf8', fontSize: '0.8rem' }} />
						}
					)}
					{wrapHomePanel('notes', '~/notes', `notes · ${t('history.pathQuick')}`, <HomeNotesPanel documentNodes={documentNodes} />, { minWidth: 220, minHeight: 140, titleIcon: <i className="pi pi-file" style={{ color: '#64b5f6', fontSize: '0.8rem' }} /> })}
					{wrapHomePanel('groups', '~/groups', 'groups · workspace', (
						<HomeGroupWorkspacePanel
							customGroups={favoriteGroupsMgr.customGroups}
							favoriteConnections={favoriteConnections}
							onLoadGroup={onLoadGroup}
							onConnectToHistory={onConnectToHistory}
						/>
					), { minWidth: 220, minHeight: 140, titleIcon: <i className="pi pi-th-large" style={{ color: '#a855f7', fontSize: '0.8rem' }} /> })}
					{wrapHomePanel('releaseNotes', '~/releases', `releases · ${t('history.pathNews')}`, <HomeReleaseNotesPanel />, { minWidth: 480, minHeight: 280, titleIcon: <i className="pi pi-book" style={{ color: '#67e8f9', fontSize: '0.8rem' }} /> })}
					{wrapHomePanel('clock', '~/clock', `clock · ${t('history.pathTime')}`, <DeferredHomePanel><LazyHomeClockPanel /></DeferredHomePanel>, { minWidth: 220, minHeight: 120, titleIcon: <i className="pi pi-clock" style={{ color: '#fbbf24', fontSize: '0.8rem' }} /> })}
					{wrapHomePanel('recordings', '~/recordings', `recordings · ${t('history.pathRecents')}`, <HomeRecordingsPanel isActiveTab={isActiveTab} />, { minWidth: 280, minHeight: 180, titleIcon: <i className="pi pi-video" style={{ color: '#c084fc', fontSize: '0.8rem' }} /> })}
					<VaultCyberPanels
						passwordNodes={passwordNodes}
						vaultLocked={vaultLocked}
						autoShowList={vaultAutoShowList}
						terminalFrameStyle={terminalFrameStyle}
						snapToGrid={snapToGrid}
						smartSnap={smartSnap}
						frameBackground={panelFrameBg}
					/>
					<ConnectionCyberPanels
						sidebarNodes={sidebarNodes}
						onConnectToHistory={onConnectToHistory}
						onEdit={onEdit}
						terminalFrameStyle={terminalFrameStyle}
						snapToGrid={snapToGrid}
						smartSnap={smartSnap}
						frameBackground={panelFrameBg}
					/>
					<NotesCyberPanels
						documentNodes={documentNodes}
						terminalFrameStyle={terminalFrameStyle}
						snapToGrid={snapToGrid}
						smartSnap={smartSnap}
						frameBackground={panelFrameBg}
					/>
					<ToolsCyberPanels
						terminalFrameStyle={terminalFrameStyle}
						snapToGrid={snapToGrid}
						smartSnap={smartSnap}
						frameBackground={panelFrameBg}
					/>
					<HomeSessionHost
						terminalFrameStyle={terminalFrameStyle}
						snapToGrid={snapToGrid}
						smartSnap={smartSnap}
						frameBackground={panelFrameBg}
					/>
				</div>
			) : (
				<>
					{/* Layout Legacy para retrocompatibilidad */}
					<div className="hero-splash-header" style={{ paddingBottom: '8px' }}>
						{homeCardVisible && (
							<div className={`top-terminal-frame ${terminalFrameStyle}`}>
								{!hideNonTerminalHeaders && (
									<div className="top-terminal-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
										{terminalFrameStyle === 'macos' ? renderLegacyControls() : <div style={{ width: '12px' }} />}
										<div className="header-path">
											<span style={{ fontWeight: 'bold' }}>
												<span className="path-tilde">~</span>/home
											</span>
											<span style={{ opacity: 0.5 }}>·</span>
											<span style={{ opacity: 0.9 }}>{activeViewName}</span>
										</div>
										{terminalFrameStyle !== 'macos' ? (
											<div className="traffic-lights" style={{ marginLeft: 'auto' }}>
												{renderLegacyControls()}
											</div>
										) : (
											<div style={{ width: '12px' }} />
										)}
									</div>
								)}
								{renderSearchPanel()}
							</div>
						)}
					</div>

					{/* FAVORITES TABLE */}
					{!terminalView && activeBottomView === 'favorites' && (
						<HomeIntegratedTerminalShell
							enabled={flushRightQuickBar && !!rightQuickBar}
							visible
							rightQuickBar={rightQuickBar}
							frameClassName={`recents-terminal-frame favorites-terminal-frame ${terminalFrameStyle}`}
							terminalFrameStyle={terminalFrameStyle}
						>
							{!hideNonTerminalHeaders && (
								<div className="recents-terminal-header">
									<div className="traffic-lights">
										<div className="traffic-dot red" onClick={() => setActiveBottomView('all')} title={t('history.closeFavorites')} />
										<div className="traffic-dot yellow" />
										<div className="traffic-dot green" />
									</div>
									<div className="header-path">
										<span className="path-tilde">~</span>/favorites &nbsp;·&nbsp; {t('history.connectionsCount', { count: favoriteGroupsMgr.filteredFavorites.length })}
									</div>
								</div>
							)}
							{renderFavoritesPanel()}
						</HomeIntegratedTerminalShell>
					)}

					{/* RECIENTES TABLE */}
					{!terminalView && (activeBottomView === 'all' || activeBottomView === 'recent') && (
						<HomeIntegratedTerminalShell
							enabled={flushRightQuickBar && !!rightQuickBar}
							visible
							rightQuickBar={rightQuickBar}
							frameClassName={`recents-terminal-frame ${terminalFrameStyle}`}
							terminalFrameStyle={terminalFrameStyle}
						>
							{!hideNonTerminalHeaders && (
								<div className="recents-terminal-header">
									<div className="traffic-lights">
										<div className="traffic-dot red" onClick={() => setActiveBottomView('all')} title={t('history.closeRecents')} />
										<div className="traffic-dot yellow" />
										<div className="traffic-dot green" />
									</div>
									<div className="header-path">
										<span className="path-tilde">~</span>/recent &nbsp;·&nbsp; {t('history.connectionsCount', { count: favoriteGroupsMgr.filteredRecentsForDisplay.length })}
									</div>
								</div>
							)}
							{renderRecentsPanel()}
						</HomeIntegratedTerminalShell>
					)}

					{/* EMBEDDED TERMINAL */}
					<HomeIntegratedTerminalShell
						enabled={flushRightQuickBar && !!rightQuickBar}
						visible={terminalView}
						rightQuickBar={rightQuickBar}
						frameClassName={`recents-terminal-frame ${terminalFrameStyle}`}
						frameBackground={localTerminalBg}
						terminalFrameStyle={terminalFrameStyle}
					>
						<div className="recents-terminal-header" onDoubleClick={onToggleLocalTerminalMaximized} style={{ cursor: 'pointer' }}>
							<div className="traffic-lights">
								<div className="traffic-dot red" onClick={() => { if (onToggleMinimizePanel) onToggleMinimizePanel('terminal'); }} title={t('history.minimizeTerminal')} />
								<div className="traffic-dot yellow" />
								<div className="traffic-dot green" onClick={onToggleLocalTerminalMaximized} title={localTerminalMaximized ? t('history.restoreSize') : t('history.maximizeTerminal')} />
							</div>
							<div className="header-path">
								<span className="path-tilde">~</span>{terminalTitle}
							</div>
						</div>
						{renderTerminalSplit()}
					</HomeIntegratedTerminalShell>
					<HomeSessionHost
						terminalFrameStyle={terminalFrameStyle}
						snapToGrid={snapToGrid}
						smartSnap={smartSnap}
						frameBackground={panelFrameBg}
					/>
				</>
			)}

			{/* Dialogs and Modals */}
			<ConnectionHistoryDialogs
				handleDeleteGroup={favoriteGroupsMgr.handleDeleteGroup}
				showFilterConfig={favoriteGroupsMgr.showFilterConfig}
				setShowFilterConfig={favoriteGroupsMgr.setShowFilterConfig}
				allFilters={favoriteGroupsMgr.allFilters}
				setAllFilters={favoriteGroupsMgr.setAllFilters}
				showCreateGroupDialog={favoriteGroupsMgr.showCreateGroupDialog}
				setShowCreateGroupDialog={favoriteGroupsMgr.setShowCreateGroupDialog}
				newGroupName={favoriteGroupsMgr.newGroupName}
				setNewGroupName={favoriteGroupsMgr.setNewGroupName}
				newGroupColor={favoriteGroupsMgr.newGroupColor}
				setNewGroupColor={favoriteGroupsMgr.setNewGroupColor}
				handleCreateGroup={favoriteGroupsMgr.handleCreateGroup}
				editingGroup={favoriteGroupsMgr.editingGroup}
				setEditingGroup={favoriteGroupsMgr.setEditingGroup}
				showGroupSelector={favoriteGroupsMgr.showGroupSelector}
				setShowGroupSelector={favoriteGroupsMgr.setShowGroupSelector}
				connectionToFavorite={favoriteGroupsMgr.connectionToFavorite}
				setConnectionToFavorite={favoriteGroupsMgr.setConnectionToFavorite}
				customGroups={favoriteGroupsMgr.customGroups}
				selectedGroupsForFav={favoriteGroupsMgr.selectedGroupsForFav}
				toggleGroupForFavorite={favoriteGroupsMgr.toggleGroupForFavorite}
				handleRemoveFavoriteFromDialog={favoriteGroupsMgr.handleRemoveFavoriteFromDialog}
				handleConfirmAddFavorite={favoriteGroupsMgr.handleConfirmAddFavorite}
				toggleFavorite={favoriteGroupsMgr.handleToggleFavoriteWithGroup}
				loadConnectionHistory={loadConnectionHistory}
				isFavorite={isFavorite}
				showEditFavGroups={favoriteGroupsMgr.showEditFavGroups}
				setShowEditFavGroups={favoriteGroupsMgr.setShowEditFavGroups}
				editingFavorite={favoriteGroupsMgr.editingFavorite}
				editSelectedGroups={favoriteGroupsMgr.editSelectedGroups}
				toggleEditGroup={favoriteGroupsMgr.toggleEditGroup}
				handleSaveEditGroups={favoriteGroupsMgr.handleSaveEditGroups}
			/>

			{/* Theme and Terminal Switcher Overlays */}
			<ConnectionHistoryOverlays
				themePickerRef={themePickerRef}
				uiThemePickerRef={uiThemePickerRef}
				terminalSwitcherOverlayRef={terminalSwitcherOverlayRef}
				themes={themes}
				localLinuxTerminalTheme={localLinuxTerminalTheme}
				handleThemeSelect={handleThemeSelect}
				onOpenSettings={onOpenSettings}
				UI_CATEGORIES={UI_CATEGORIES}
				uiThemes={uiThemes}
				currentUITheme={currentUITheme}
				handleUIThemeSelect={handleUIThemeSelect}
				availableTerminals={availableTerminals}
				isDetectingTerminals={isDetectingTerminals}
				groupedTerminalOptions={groupedTerminalOptions}
				collapsedLauncherSections={collapsedLauncherSections}
				setCollapsedLauncherSections={setCollapsedLauncherSections}
				onSwitchTerminal={onSwitchTerminal}
			/>
		</div>
	);
};

export default ConnectionHistory;
