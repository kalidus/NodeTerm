/**
 * ImportWizardDialog - Diálogo de importación unificado con wizard de pasos
 * 
 * Características:
 * - 4 pasos: Seleccionar Fuente → Configurar → Vista Previa → Importar
 * - Fuentes: NodeTerm (.nodeterm), mRemoteNG (.xml), KeePass (.kdbx)
 * - Diseño moderno con glassmorphism
 * - Vista previa antes de importar
 * - Carpetas destino automáticas por tipo
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Dialog } from 'primereact/dialog';
import { AppDialogHeader } from './ui/AppDialog';
import { Button } from 'primereact/button';
import { Steps } from 'primereact/steps';
import { Toast } from 'primereact/toast';
import { ProgressBar } from 'primereact/progressbar';
import { Password } from 'primereact/password';
import { InputText } from 'primereact/inputtext';
import { Checkbox } from 'primereact/checkbox';
import { Dropdown } from 'primereact/dropdown';
import { Message } from 'primereact/message';
import { Tree } from 'primereact/tree';
import ImportService from '../services/ImportService';
import exportImportService from '../services/ExportImportService';
import { mapBrowserEntriesToNodes } from '../utils/passwordImportMapper';
import { parsePasswordCsv } from '../utils/csvPasswordParser';
import { useTranslation } from '../i18n/hooks/useTranslation';
import { isPlatformWindows, resolveRdpClientType } from '../utils/rdpClientType';
import {
    getActiveConnectionVaultId,
    DEFAULT_VAULT_ID
} from '../utils/activeConnectionVault';
import vaultKeyring from '../services/VaultKeyring';
import { isMultiVaultEnabled } from '../utils/multiVaultFlag';

// Definición de fuentes de importación
const IMPORT_SOURCES = {
    // Exportar
    export_nodeterm: {
        id: 'export_nodeterm',
        category: 'export',
        label: 'Exportar Copia de Seguridad',
        description: 'Crea una copia cifrada local de tus datos',
        icon: 'pi pi-download',
        extension: '.nodeterm',
        implemented: true,
        defaultFolder: ''
    },
    // NodeTerm (Importar)
    nodeterm: {
        id: 'nodeterm',
        category: 'nodeterm',
        label: 'Restaurar Copia de Seguridad',
        description: 'Restaura tus datos desde una copia local',
        icon: 'pi pi-upload',
        extension: '.nodeterm',
        implemented: true,
        defaultFolder: 'Importados/NodeTerm'
    },
    // Gestores SSH
    mremoteng: {
        id: 'mremoteng',
        category: 'ssh',
        label: 'mRemoteNG',
        description: 'Archivo confCons.xml',
        icon: 'pi pi-server',
        extension: '.xml',
        implemented: true,
        defaultFolder: 'Importados/mRemoteNG'
    },
    putty: {
        id: 'putty',
        category: 'ssh',
        label: 'PuTTY',
        description: 'Sesiones del registro',
        icon: 'pi pi-desktop',
        extension: '.reg',
        implemented: false,
        defaultFolder: 'Importados/PuTTY'
    },
    securecrt: {
        id: 'securecrt',
        category: 'ssh',
        label: 'SecureCRT',
        description: 'Sesiones exportadas',
        icon: 'pi pi-lock',
        extension: '.xml',
        implemented: false,
        defaultFolder: 'Importados/SecureCRT'
    },
    mobaxterm: {
        id: 'mobaxterm',
        category: 'ssh',
        label: 'MobaXterm',
        description: 'Configuración exportada',
        icon: 'pi pi-tablet',
        extension: '.mxtpro',
        implemented: false,
        defaultFolder: 'Importados/MobaXterm'
    },
    // Gestores de contraseñas
    keepass: {
        id: 'keepass',
        category: 'passwords',
        label: 'KeePass',
        description: 'Base de datos .kdbx',
        icon: 'pi pi-key',
        extension: '.kdbx',
        implemented: true,
        defaultFolder: 'Importados/KeePass'
    },
    browser: {
        id: 'browser',
        category: 'passwords',
        label: 'Navegador web',
        description: 'Chrome, Edge, Brave o Firefox',
        icon: 'pi pi-globe',
        extension: '',
        implemented: true,
        defaultFolder: 'Importados/Navegador'
    },
    password_csv: {
        id: 'password_csv',
        category: 'passwords',
        label: 'Contraseñas CSV',
        description: 'Chrome, Edge, Firefox, Bitwarden (.csv)',
        icon: 'pi pi-file-excel',
        extension: '.csv',
        implemented: true,
        defaultFolder: 'Importados/CSV'
    },
    onepassword: {
        id: 'onepassword',
        category: 'passwords',
        label: '1Password',
        description: 'Exportación CSV',
        icon: 'pi pi-shield',
        extension: '.csv',
        implemented: false,
        defaultFolder: 'Importados/1Password'
    },
    bitwarden: {
        id: 'bitwarden',
        category: 'passwords',
        label: 'Bitwarden',
        description: 'JSON o CSV exportado',
        icon: 'pi pi-lock',
        extension: '.json',
        implemented: false,
        defaultFolder: 'Importados/Bitwarden'
    },
    // Notas y documentos
    joplin: {
        id: 'joplin',
        category: 'documents',
        label: 'Joplin / Markdown',
        description: 'Importar notas desde archivos Markdown o Joplin JEX (tar)',
        icon: 'pi pi-file-edit',
        extension: '.jex,.md,.txt,.enex',
        implemented: true,
        defaultFolder: 'Importados/Notas'
    },
    // APIs externas
    wallix: {
        id: 'wallix',
        category: 'api',
        label: 'Wallix API',
        description: 'Descargar sesiones desde Wallix Bastion',
        icon: 'pi pi-cloud-download',
        extension: '',
        implemented: true,
        defaultFolder: 'Importados/Wallix'
    }
};

// Componente de pasos estilo cyberpunk de neón
const CyberpunkStepper = ({ steps, activeIndex }) => {
    return (
        <div className="cyberpunk-stepper" style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'relative',
            width: '100%',
            marginBottom: '25px',
            padding: '10px 0'
        }}>
            {/* Línea de fondo */}
            <div style={{
                position: 'absolute',
                top: '50%',
                left: '20px',
                right: '20px',
                height: '2px',
                background: 'rgba(255, 255, 255, 0.08)',
                transform: 'translateY(-50%)',
                zIndex: 0
            }} />
            
            {/* Línea de progreso de neón */}
            <div style={{
                position: 'absolute',
                top: '50%',
                left: '20px',
                width: `calc(${(activeIndex / (steps.length - 1)) * 100}% - 20px)`,
                height: '2px',
                background: 'linear-gradient(90deg, var(--cyan-400, #00f2fe) 0%, var(--green-400, #10b981) 100%)',
                boxShadow: '0 0 10px var(--cyan-400, #00f2fe)',
                transform: 'translateY(-50%)',
                transition: 'width 0.4s ease',
                zIndex: 0
            }} />

            {steps.map((step, idx) => {
                const isActive = idx === activeIndex;
                const isCompleted = idx < activeIndex;
                
                let badgeBg = 'rgba(30, 30, 30, 0.8)';
                let badgeBorder = 'rgba(255, 255, 255, 0.1)';
                let iconColor = 'var(--text-color-secondary, #9ca3af)';
                let labelColor = 'var(--text-color-secondary, #9ca3af)';
                let glow = 'none';
                
                if (isActive) {
                    badgeBg = 'rgba(0, 242, 254, 0.08)';
                    badgeBorder = 'var(--cyan-400, #00f2fe)';
                    iconColor = 'var(--cyan-400, #00f2fe)';
                    labelColor = 'var(--cyan-400, #00f2fe)';
                    glow = '0 0 12px rgba(0, 242, 254, 0.4)';
                } else if (isCompleted) {
                    badgeBg = 'rgba(16, 185, 129, 0.06)';
                    badgeBorder = 'var(--green-500, #10b981)';
                    iconColor = 'var(--green-500, #10b981)';
                    labelColor = '#ffffff';
                    glow = '0 0 8px rgba(16, 185, 129, 0.3)';
                }

                return (
                    <div key={idx} style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '8px',
                        zIndex: 1,
                        position: 'relative'
                    }}>
                        {/* Nodo hexagonal/tecnológico */}
                        <div style={{
                            width: '32px',
                            height: '32px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: badgeBg,
                            border: `2px solid ${badgeBorder}`,
                            borderRadius: '8px',
                            boxShadow: glow,
                            transition: 'all 0.3s ease',
                            cursor: 'default'
                        }}>
                            <i className={step.icon} style={{ fontSize: '13px', color: iconColor, transition: 'all 0.3s ease' }} />
                        </div>
                        
                        {/* Etiqueta */}
                        <span style={{
                            fontFamily: 'Consolas, Monaco, monospace',
                            fontSize: '11px',
                            fontWeight: isActive ? '700' : '500',
                            letterSpacing: '0.5px',
                            color: labelColor,
                            transition: 'all 0.3s ease',
                            textTransform: 'uppercase'
                        }}>
                            {step.label}
                        </span>
                    </div>
                );
            })}
        </div>
    );
};

const ImportWizardDialog = ({
    visible,
    onHide,
    onImportComplete,
    onImportPasswordsComplete,
    showToast,
    targetFolderOptions = [],
    documentFolderOptions = [],
    defaultTargetFolderKey,
    isEmbedded = false,
    initialSource = null,
    initialStep = 0
}) => {
    const { t } = useTranslation('dialogs');
    const isWindows = isPlatformWindows();
    const toast = useRef(null);

    // Estado del wizard
    const [currentStep, setCurrentStep] = useState(0);
    const [selectedSource, setSelectedSource] = useState(null);

    // Estado de archivo
    const [selectedFile, setSelectedFile] = useState(null);
    const [selectedKeyFile, setSelectedKeyFile] = useState(null);
    const [isDragOver, setIsDragOver] = useState(false);

    // Configuración de importación
    const [password, setPassword] = useState('');
    const [targetFolder, setTargetFolder] = useState(defaultTargetFolderKey || 'ROOT');
    const [createContainerFolder, setCreateContainerFolder] = useState(true);
    const [containerFolderName, setContainerFolderName] = useState('');
    const [importMode, setImportMode] = useState('merge'); // 'merge' | 'replace'

    // Opciones específicas para Wallix
    const [wallixUrl, setWallixUrl] = useState('');
    const [wallixUsername, setWallixUsername] = useState('');
    const [wallixRdpClientType, setWallixRdpClientType] = useState('web-rdp');

    // Importación desde navegador
    const [browserProfiles, setBrowserProfiles] = useState([]);
    const [selectedBrowserProfileId, setSelectedBrowserProfileId] = useState(null);
    const [firefoxMasterPassword, setFirefoxMasterPassword] = useState('');

    // Opciones específicas para NodeTerm
    const [nodetermOptions, setNodeTermOptions] = useState({
        connections: true,
        passwords: true,
        conversations: false,
        config: true,
        documents: true,
        recordings: false
    });

    // Estados de exportación
    const [fileName, setFileName] = useState(`nodeterm-backup-${new Date().toISOString().split('T')[0]}`);
    const [useEncryption, setUseEncryption] = useState(false);
    const [encryptPassword, setEncryptPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [exportVaultIds, setExportVaultIds] = useState(['default']);
    const [exportVaultOptions, setExportVaultOptions] = useState([
        { id: 'default', name: 'Vault principal' }
    ]);
    const [importTargetVaultId, setImportTargetVaultId] = useState(DEFAULT_VAULT_ID);
    const [importAsNewVault, setImportAsNewVault] = useState(false);
    const [importIsAllVaultsBackup, setImportIsAllVaultsBackup] = useState(false);

    // Ejecutar redirección al abrir/cambiar props iniciales
    useEffect(() => {
        if (visible) {
            if (initialSource) {
                setSelectedSource(initialSource);
                setCurrentStep(initialStep !== undefined ? initialStep : 1);
            } else {
                setSelectedSource(null);
                setCurrentStep(0);
            }
            setImportAsNewVault(false);
            setImportIsAllVaultsBackup(false);
            const activeVault = getActiveConnectionVaultId() || DEFAULT_VAULT_ID;
            setImportTargetVaultId(activeVault);
            (async () => {
                const opts = [{ id: 'default', name: 'Vault principal' }];
                try {
                    if (
                        isMultiVaultEnabled() &&
                        window.electron?.vaults?.list
                    ) {
                        const res = await window.electron.vaults.list();
                        for (const v of res?.vaults || []) {
                            opts.push({ id: v.id, name: v.name || v.id });
                        }
                    }
                } catch (_) {
                    /* noop */
                }
                setExportVaultOptions(opts);
                setExportVaultIds(opts.map((v) => v.id));
                const stillValid = opts.some((v) => v.id === activeVault);
                setImportTargetVaultId(stillValid ? activeVault : DEFAULT_VAULT_ID);
            })();
        }
    }, [visible, initialSource, initialStep]);

    // Vista previa
    const [previewData, setPreviewData] = useState(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewStatus, setPreviewStatus] = useState('');
    const [previewError, setPreviewError] = useState(null);

    // Estado de importación
    const [importing, setImporting] = useState(false);
    const [importProgress, setImportProgress] = useState(0);
    const [importStatus, setImportStatus] = useState('');
    const [importResult, setImportResult] = useState(null);

    // Refs para inputs de archivo
    const fileInputRef = useRef(null);
    const keyFileInputRef = useRef(null);

    const isExport = selectedSource === 'export_nodeterm';
    const sourceLabel = (id) => t(`importWizard.sources.${id}.label`);

    // Pasos del wizard dinámicos
    const steps = [
        { label: isExport ? t('importWizard.steps.action') : t('importWizard.steps.source'), icon: 'pi pi-box' },
        { label: t('importWizard.steps.configure'), icon: 'pi pi-cog' },
        { label: isExport ? t('importWizard.steps.analysis') : t('importWizard.steps.preview'), icon: 'pi pi-eye' },
        { label: isExport ? t('importWizard.steps.download') : t('importWizard.steps.import'), icon: 'pi pi-check' }
    ];

    // Resetear estado al cerrar
    const resetState = useCallback(() => {
        setCurrentStep(0);
        setSelectedSource(null);
        setSelectedFile(null);
        setSelectedKeyFile(null);
        setPassword('');
        setTargetFolder(defaultTargetFolderKey || 'ROOT');
        setCreateContainerFolder(true);
        setContainerFolderName('');
        setImportMode('merge');
        setWallixUrl('');
        setWallixUsername('');
        setWallixRdpClientType('web-rdp');
        setBrowserProfiles([]);
        setSelectedBrowserProfileId(null);
        setFirefoxMasterPassword('');
        setNodeTermOptions({
            connections: true,
            passwords: true,
            conversations: false,
            config: true,
            documents: true,
            recordings: false
        });
        setPreviewData(null);
        setPreviewLoading(false);
        setPreviewStatus('');
        setPreviewError(null);
        setImporting(false);
        setImportProgress(0);
        setImportStatus('');
        setImportResult(null);
        setImportAsNewVault(false);
        setImportIsAllVaultsBackup(false);
        setExportVaultIds(['default']);
        setImportTargetVaultId(getActiveConnectionVaultId() || DEFAULT_VAULT_ID);
        setIsDragOver(false);
    }, [defaultTargetFolderKey]);

    // Cerrar diálogo
    const handleClose = useCallback(() => {
        if (!importing) {
            resetState();
            onHide && onHide();
        }
    }, [importing, resetState, onHide]);

    // Helper para mostrar toasts
    const showToastSafe = useCallback((opts) => {
        if (showToast) {
            showToast(opts);
        } else if (toast.current?.show) {
            toast.current.show({ life: 4000, ...opts });
        }
    }, [showToast]);

    // Actualizar nombre de carpeta cuando cambia la fuente
    useEffect(() => {
        if (selectedSource) {
            const source = IMPORT_SOURCES[selectedSource];
            if (source) {
                setContainerFolderName(`${sourceLabel(selectedSource)} - ${new Date().toLocaleDateString()}`);
            }
        }
    }, [selectedSource, t]);

    // Manejar selección de fuente
    const loadBrowserProfiles = useCallback(async () => {
        if (!window.electron?.browserImport?.listProfiles) {
            setBrowserProfiles([]);
            return;
        }
        try {
            const res = await window.electron.browserImport.listProfiles();
            const list = res?.profiles || [];
            setBrowserProfiles(list);
            if (list.length) setSelectedBrowserProfileId(list[0].id);
        } catch {
            setBrowserProfiles([]);
        }
    }, []);

    const handleSourceSelect = (sourceId) => {
        const source = IMPORT_SOURCES[sourceId];
        if (source && source.implemented) {
            setSelectedSource(sourceId);
            if (sourceId === 'browser') {
                loadBrowserProfiles();
            }
        }
    };

    const selectedBrowserProfile = browserProfiles.find((p) => p.id === selectedBrowserProfileId) || null;

    // Drag & Drop handlers
    const handleDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!e.currentTarget.contains(e.relatedTarget)) {
            setIsDragOver(false);
        }
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);

        const files = e.dataTransfer.files;
        if (files.length > 0) {
            handleFileSelected(files[0]);
        }
    };

    const handleFileSelected = (file) => {
        if (!file) return;

        const source = IMPORT_SOURCES[selectedSource];
        if (!source) return;

        // Validar extensión
        const allowedExtensions = source.extension.toLowerCase().split(',');
        const fileName = file.name.toLowerCase();

        const isAllowed = allowedExtensions.some(ext => fileName.endsWith(ext.trim()));

        if (!isAllowed) {
            showToastSafe({
                severity: 'error',
                summary: t('importWizard.error'),
                detail: t('importWizard.onlyExtensions', { extensions: source.extension }),
                life: 3000
            });
            return;
        }

        setSelectedFile(file);
        setPreviewData(null);
        setPreviewError(null);
        setImportIsAllVaultsBackup(false);
        setImportAsNewVault(false);
        if (selectedSource === 'nodeterm' && file) {
            (async () => {
                try {
                    const text = await readFileAsText(file);
                    const data = JSON.parse(text);
                    const all =
                        data?.vault?.scope === 'all-vaults' ||
                        data?.vault?.scope === 'selected-vaults' ||
                        data?.version === '1.1' ||
                        (Array.isArray(data?.data?.extraVaults) && data.data.extraVaults.length > 0);
                    setImportIsAllVaultsBackup(!!all);
                } catch (_) {
                    setImportIsAllVaultsBackup(false);
                }
            })();
        }
    };

    const handleChooseFile = () => {
        fileInputRef.current?.click();
    };

    const handleFileInputChange = (e) => {
        const file = e.target.files?.[0];
        if (file) {
            handleFileSelected(file);
        }
        e.target.value = '';
    };

    const handleKeyFileInputChange = (e) => {
        const file = e.target.files?.[0];
        if (file) {
            setSelectedKeyFile(file);
        }
        e.target.value = '';
    };

    // Navegar entre pasos
    const canGoNext = () => {
        switch (currentStep) {
            case 0: // Seleccionar fuente
                return selectedSource !== null;
            case 1: // Configurar
                if (selectedSource === 'export_nodeterm') {
                    const hasSelectedOption = Object.values(nodetermOptions).some(v => v === true);
                    if (!hasSelectedOption) return false;
                    if (!fileName) return false;
                    if (!exportVaultIds.length) return false;
                    if (useEncryption) {
                        return encryptPassword.length >= 8 && encryptPassword === confirmPassword;
                    }
                    return true;
                }
                if (selectedSource === 'wallix') {
                    return wallixUrl && wallixUsername && password;
                }
                if (selectedSource === 'browser') {
                    return !!selectedBrowserProfileId;
                }
                if (!selectedFile) return false;
                // Para KeePass, necesita contraseña o key file
                if (selectedSource === 'keepass' && !password && !selectedKeyFile) return false;
                return true;
            case 2: // Vista previa / Análisis
                if (selectedSource === 'export_nodeterm') return exportVaultIds.length > 0;
                return previewData !== null && !previewError;
            case 3: // Importar / Exportar completado
                return importResult !== null;
            default:
                return false;
        }
    };

    const ensureImportTargetVaultUnlocked = useCallback(() => {
        if (selectedSource === 'export_nodeterm' || selectedSource === 'nodeterm') {
            return true;
        }
        if (!isMultiVaultEnabled() || exportVaultOptions.length <= 1) {
            return true;
        }
        const vaultId = importTargetVaultId || DEFAULT_VAULT_ID;
        if (!vaultId || vaultId === DEFAULT_VAULT_ID) {
            return true;
        }
        if (vaultKeyring.isUnlocked(vaultId)) {
            return true;
        }
        const name = exportVaultOptions.find((v) => v.id === vaultId)?.name || vaultId;
        showToastSafe({
            severity: 'warn',
            summary: t('importWizard.vaultLocked'),
            detail: t('importWizard.unlockVault', { name }),
            life: 5000
        });
        return false;
    }, [selectedSource, exportVaultOptions, importTargetVaultId, showToastSafe, t]);

    const handleNext = async () => {
        if (currentStep === 1) {
            if (selectedSource === 'export_nodeterm') {
                // Para exportar, no necesitamos generar preview remoto
                setCurrentStep(2);
                return;
            }
            if (!ensureImportTargetVaultUnlocked()) {
                return;
            }
            // Pasar inmediatamente a Vista Previa para mostrar estado de carga
            // y evitar la sensación de UI bloqueada.
            setCurrentStep(2);
            await generatePreview();
            return;
        }
        if (currentStep < 3) {
            setCurrentStep(currentStep + 1);
        }
    };

    const handleBack = () => {
        if (currentStep > 0) {
            setCurrentStep(currentStep - 1);
            // Limpiar estados según el paso
            if (currentStep === 2) {
                setPreviewData(null);
                setPreviewError(null);
            }
            if (currentStep === 3) {
                setImportResult(null);
                setImporting(false);
                setImportProgress(0);
            }
        }
    };

    // Generar vista previa
    const generatePreview = async () => {
        if (selectedSource !== 'wallix' && selectedSource !== 'browser' && !selectedFile) return;
        if (!selectedSource) return;

        setPreviewLoading(true);
        setPreviewStatus(t('importWizard.startingAnalysis'));
        setPreviewError(null);

        try {
            switch (selectedSource) {
                case 'nodeterm':
                    await generateNodeTermPreview();
                    break;
                case 'mremoteng':
                    await generateMRemoteNGPreview();
                    break;
                case 'keepass':
                    await generateKeePassPreview();
                    break;
                case 'browser':
                    await generateBrowserPreview();
                    break;
                case 'password_csv':
                    await generatePasswordCsvPreview();
                    break;
                case 'wallix':
                    await generateWallixPreview();
                    break;
                case 'joplin':
                    await generateJoplinPreview();
                    break;
                default:
                    throw new Error(t('importWizard.unsupportedSource'));
            }
        } catch (error) {
            console.error('[ImportWizard] Error generando preview:', error);
            setPreviewError(error.message || t('importWizard.processFileError'));
        } finally {
            setPreviewLoading(false);
        }
    };

    const generateNodeTermPreview = async () => {
        try {
            setPreviewStatus(t('importWizard.readingNodeTerm'));
            const text = await readFileAsText(selectedFile);
            let data = JSON.parse(text);

            // Si está encriptado, intentar desencriptar
            if (data.encrypted && data.encryptedData) {
                if (!password) {
                    throw new Error(t('importWizard.encryptedNeedPassword'));
                }
                setPreviewStatus(t('importWizard.decrypting'));
                data = await exportImportService.decryptData(data.encryptedData, password);
            }

            // Validar estructura
            setPreviewStatus(t('importWizard.validatingStructure'));
            const validation = await exportImportService.validateExportFile(data);
            if (!validation.valid) {
                throw new Error(validation.error || t('importWizard.invalidFile'));
            }

            // Generar preview
            setPreviewStatus(t('importWizard.generatingPreview'));
            const preview = await exportImportService.getExportPreview(data);
            setPreviewData({
                type: 'nodeterm',
                summary: preview,
                data: data,
                vaultScope: preview.vaultScope || data.vault?.scope || 'primary',
                stats: {
                    connections: preview.stats?.connections || 0,
                    passwords: preview.stats?.passwords || 0,
                    documents: preview.stats?.documents || 0,
                    extraVaults: preview.stats?.extraVaults || 0,
                    config: preview.stats?.configItems > 0 ? 1 : 0
                }
            });
        } catch (error) {
            throw error;
        }
    };

    const generateMRemoteNGPreview = async () => {
        try {
            setPreviewStatus(t('importWizard.parsingMremote'));
            const result = await ImportService.importFromMRemoteNG(selectedFile);

            if (!result.success) {
                throw new Error(result.error || t('importWizard.xmlProcessError'));
            }

            // Convertir estructura a árbol para preview
            const treeNodes = convertStructureToTree(result.structure?.nodes || []);

            setPreviewData({
                type: 'mremoteng',
                structure: result.structure,
                metadata: result.metadata,
                treeNodes: treeNodes,
                stats: {
                    connections: result.structure?.connectionCount || result.count || 0,
                    folders: result.structure?.folderCount || 0,
                    sshCount: countByType(result.structure?.nodes, 'ssh'),
                    rdpCount: countByType(result.structure?.nodes, 'rdp')
                }
            });
        } catch (error) {
            throw error;
        }
    };

    const generateBrowserPreview = async () => {
        if (!selectedBrowserProfile) {
            throw new Error(t('importWizard.selectBrowserProfile'));
        }
        setPreviewStatus(t('importWizard.readingBrowser'));
        let res;
        if (selectedBrowserProfile.type === 'firefox') {
            res = await window.electron.browserImport.importFirefox({
                profilePath: selectedBrowserProfile.profilePath,
                masterPassword: firefoxMasterPassword
            });
        } else {
            res = await window.electron.browserImport.importChromium({
                browserId: selectedBrowserProfile.browserId,
                userDataPath: selectedBrowserProfile.userDataPath,
                profileDir: selectedBrowserProfile.profileDir
            });
        }
        if (!res?.ok) {
            throw new Error(res?.error || t('importWizard.browserReadError'));
        }
        const entries = res.entries || [];
        const stats = res.stats || { imported: entries.length, skipped: 0 };
        setPreviewData({
            type: 'browser',
            entries,
            stats: {
                entries: stats.imported ?? entries.length,
                skipped: stats.skipped ?? 0,
                skippedAbe: stats.skippedAbe ?? 0
            },
            sampleUrls: entries.slice(0, 5).map((e) => e.url).filter(Boolean)
        });
    };

    const generatePasswordCsvPreview = async () => {
        if (!selectedFile) {
            throw new Error(t('importWizard.selectCsv'));
        }
        setPreviewStatus(t('importWizard.readingCsv'));
        const text = await readFileAsText(selectedFile);

        setPreviewStatus(t('importWizard.analyzingCsv'));
        const parsed = parsePasswordCsv(text, { defaultGroup: containerFolderName || 'CSV' });
        if (!parsed.ok) {
            throw new Error(parsed.error || t('importWizard.csvProcessError'));
        }
        if (!parsed.entries || parsed.entries.length === 0) {
            throw new Error(t('importWizard.noValidPasswords'));
        }

        setPreviewData({
            type: 'password_csv',
            entries: parsed.entries,
            nodes: parsed.nodes,
            stats: parsed.stats,
            sampleUrls: parsed.entries.slice(0, 5).map(e => `${e.title}${e.username ? ` (${e.username})` : ''}`).filter(Boolean)
        });
    };

    const generateKeePassPreview = async () => {
        try {
            setPreviewStatus(t('importWizard.loadingKeePass'));
            // Cargar kdbxweb si no está cargado
            const kdbxweb = await ensureKdbxwebLoaded();

            setPreviewStatus(t('importWizard.readingKeePass'));
            const ab = await readFileAsArrayBuffer(selectedFile);
            const keyAb = selectedKeyFile ? await readFileAsArrayBuffer(selectedKeyFile) : null;

            const credentials = new kdbxweb.Credentials(
                password ? kdbxweb.ProtectedValue.fromString(password) : null,
                keyAb ? new Uint8Array(keyAb) : null
            );

            setPreviewStatus(t('importWizard.decryptingKeePass'));
            const db = await kdbxweb.Kdbx.load(ab, credentials);

            // Contar entradas
            let entryCount = 0;
            let groupCount = 0;

            const countEntries = (groups) => {
                for (const group of groups) {
                    groupCount++;
                    if (group.entries) entryCount += group.entries.length;
                    if (group.groups) countEntries(group.groups);
                }
            };

            if (db.groups) countEntries(db.groups);

            setPreviewData({
                type: 'keepass',
                db: db,
                stats: {
                    entries: entryCount,
                    groups: groupCount
                }
            });
        } catch (error) {
            const rawMsg = error?.message || error?.toString() || '';
            if (/InvalidKey/i.test(rawMsg)) {
                throw new Error(t('importWizard.invalidKeePass'));
            }
            throw error;
        }
    };

    const generateWallixPreview = async () => {
        try {
            setPreviewStatus(t('importWizard.connectingWallix'));
            const result = await ImportService.importFromWallix(wallixUrl, wallixUsername, password, {
                rdpClientType: resolveRdpClientType(wallixRdpClientType)
            });

            if (!result.success) {
                throw new Error(result.error || t('importWizard.wallixApiError'));
            }

            setPreviewStatus(t('importWizard.buildingWallix'));
            const treeNodes = convertStructureToTree(result.structure?.nodes || []);

            setPreviewData({
                type: 'wallix',
                structure: result.structure,
                metadata: result.metadata,
                treeNodes: treeNodes,
                stats: {
                    connections: result.structure?.connectionCount || result.count || 0,
                    folders: result.structure?.folderCount || 0,
                    sshCount: countByType(result.structure?.nodes, 'ssh'),
                    rdpCount: countByType(result.structure?.nodes, 'rdp')
                }
            });
        } catch (error) {
            throw error;
        }
    };

    const generateJoplinPreview = async () => {
        try {
            setPreviewStatus(t('importWizard.parsingJoplin'));
            let filePath = window.electron?.fileUtils?.getPathForFile(selectedFile);
            if (!filePath) {
                setPreviewStatus(t('importWizard.savingTemp'));
                const ab = await readFileAsArrayBuffer(selectedFile);
                const tempRes = await window.electron?.fileUtils?.saveTempFile(selectedFile.name, ab);
                if (tempRes && tempRes.ok) {
                    filePath = tempRes.path;
                }
            }
            if (!filePath) {
                throw new Error(t('importWizard.pathUnknown'));
            }
            
            const res = await window.electron.import.importJoplinJex(filePath);
            if (!res || !res.ok) {
                throw new Error(res?.error || t('importWizard.joplinImportError'));
            }

            const result = res.result;
            const treeNodes = convertStructureToTree(result.structure?.nodes || []);

            setPreviewData({
                type: 'joplin',
                structure: result.structure,
                metadata: result.metadata,
                treeNodes: treeNodes,
                stats: {
                    notes: result.structure?.noteCount || 0,
                    folders: result.structure?.folderCount || 0
                }
            });
        } catch (error) {
            throw error;
        }
    };

    // Ejecutar importación
    const handleImport = async () => {
        if (!previewData && selectedSource !== 'export_nodeterm') return;
        if (!ensureImportTargetVaultUnlocked()) return;

        setImporting(true);
        setImportProgress(0);
        setImportStatus(selectedSource === 'export_nodeterm' ? t('importWizard.startingPack') : t('importWizard.startingImport'));
        setCurrentStep(3);

        try {
            switch (selectedSource) {
                case 'export_nodeterm':
                    await exportNodeTerm();
                    break;
                case 'nodeterm':
                    await importNodeTerm();
                    break;
                case 'mremoteng':
                    await importMRemoteNG();
                    break;
                case 'keepass':
                    await importKeePass();
                    break;
                case 'browser':
                    await importBrowser();
                    break;
                case 'password_csv':
                    await importPasswordCsv();
                    break;
                case 'wallix':
                    await importWallix();
                    break;
                case 'joplin':
                    await importJoplin();
                    break;
                default:
                    throw new Error(t('importWizard.unsupportedSource'));
            }
        } catch (error) {
            console.error('[ImportWizard] Error procesando:', error);
            setImportResult({
                success: false,
                error: error.message || t('importWizard.operationError')
            });
            showToastSafe({
                severity: 'error',
                summary: t('importWizard.error'),
                detail: error.message || t('importWizard.operationError'),
                life: 5000
            });
        } finally {
            setImporting(false);
        }
    };

    const exportNodeTerm = async () => {
        setImportStatus(t('importWizard.preparingPack'));
        setImportProgress(20);

        try {
            // Exportar datos usando el servicio
            setImportProgress(40);
            setImportStatus(t('importWizard.packingEncrypted'));

            if (!exportVaultIds.length) {
                throw new Error(t('importWizard.selectVault'));
            }
            const includesPrimary = exportVaultIds.includes('default');
            const onlySingleExtra =
                !includesPrimary &&
                exportVaultIds.length === 1 &&
                exportVaultIds[0] !== 'default';
            const selectedNames = exportVaultIds.map((id) => {
                const meta = exportVaultOptions.find((v) => v.id === id);
                return meta?.name || id;
            });
            const exportData = await exportImportService.exportAllData({
                connections: nodetermOptions.connections,
                passwords: onlySingleExtra ? false : nodetermOptions.passwords,
                conversations: false,
                config: onlySingleExtra || !includesPrimary ? false : nodetermOptions.config,
                documents: onlySingleExtra ? false : nodetermOptions.documents,
                recordings: onlySingleExtra || !includesPrimary ? false : nodetermOptions.recordings,
                encryptPassword: useEncryption ? encryptPassword : null,
                connectionsVaultIds: exportVaultIds,
                connectionsVaultName: selectedNames.join(', '),
                availableVaults: exportVaultOptions
            });

            setImportProgress(70);
            setImportStatus(t('importWizard.savingEncrypted'));

            const cleanFileName = fileName.endsWith('.nodeterm') ? fileName : `${fileName}.nodeterm`;
            const jsonString = JSON.stringify(exportData, null, 2);
            
            const result = await window.electron?.import?.saveFile({
                fileName: cleanFileName,
                fileContent: jsonString
            });

            setImportProgress(100);

            if (result && result.success) {
                setImportResult({
                    success: true,
                    stats: {
                        [t('importWizard.vaults')]: selectedNames.join(', '),
                        [t('importWizard.connections')]: nodetermOptions.connections ? t('importWizard.saved') : t('importWizard.skipped'),
                        [t('importWizard.passwords')]: nodetermOptions.passwords ? t('importWizard.saved') : t('importWizard.skipped'),
                        [t('importWizard.config')]: nodetermOptions.config ? t('importWizard.saved') : t('importWizard.skipped'),
                        [t('importWizard.notes')]: nodetermOptions.documents ? t('importWizard.saved') : t('importWizard.skipped')
                    }
                });
                showToastSafe({
                    severity: 'success',
                    summary: t('importWizard.exportDone'),
                    detail: t('importWizard.backupSaved'),
                    life: 5000
                });
            } else if (result && result.canceled) {
                // Cancelado
                setImportResult({
                    success: false,
                    error: t('importWizard.exportCancelled')
                });
            } else {
                throw new Error(t('importWizard.backupSaveError'));
            }
        } catch (error) {
            console.error('[ImportWizard] Error exportando:', error);
            setImportResult({
                success: false,
                error: error.message || t('importWizard.exportErrorDuring')
            });
            showToastSafe({
                severity: 'error',
                summary: t('importWizard.exportError'),
                detail: error.message || t('importWizard.exportErrorDuring'),
                life: 5000
            });
        }
    };

    const importNodeTerm = async () => {
        setImportStatus(t('importWizard.processingData'));
        setImportProgress(20);

        const data = previewData.data;

        // Importar usando el servicio
        setImportProgress(40);
        setImportStatus(t('importWizard.importing'));

        const result = await exportImportService.importAllData(data, {
            merge: importMode === 'merge',
            replace: importMode === 'replace',
            categories: Object.entries(nodetermOptions)
                .filter(([_, enabled]) => enabled)
                .map(([key]) => key),
            decryptPassword: password || null,
            importConnectionsAsNewVault: !!importAsNewVault && !importIsAllVaultsBackup,
            newVaultName: data?.vault?.name || data?.data?.connections?.vaultName || null
        });

        setImportProgress(100);
        setImportStatus(t('importWizard.completed'));

        setImportResult({
            success: true,
            stats: {
                connections: result.connections || 0,
                passwords: result.passwords || 0,
                conversations: result.conversations || 0,
                config: result.config ? 1 : 0,
                ...(result.newVault
                    ? { vault: result.newVault.name || result.newVault.id }
                    : {})
            }
        });

        showToastSafe({
            severity: 'success',
            summary: t('importWizard.importSuccess'),
            detail: result.newVault
                ? t('importWizard.importedAsVault', { name: result.newVault.name || result.newVault.id })
                : t('importWizard.importedNodeTerm'),
            life: 5000
        });

        // Refrescar arbol de conexiones / notas tras restaurar backup a localStorage
        window.dispatchEvent(new CustomEvent('nodeterm-backup-imported', {
            detail: { stats: result }
        }));
    };

    const importMRemoteNG = async () => {
        setImportStatus(t('importWizard.processingSessions'));
        setImportProgress(30);

        const result = await ImportService.importFromMRemoteNG(selectedFile);

        if (!result.success) {
            throw new Error(result.error || t('importWizard.processFileError'));
        }

        setImportProgress(60);
        setImportStatus(t('importWizard.creatingStructure'));

        if (onImportComplete) {
            await onImportComplete({
                ...result,
                createContainerFolder: createContainerFolder,
                containerFolderName: containerFolderName,
                overwrite: importMode === 'replace',
                linkFile: false,
                targetBaseFolderKey: targetFolder,
                linkedTargetFolderKey: targetFolder,
                targetVaultId: importTargetVaultId || DEFAULT_VAULT_ID
            });
        } else {
            throw new Error(t('importWizard.sidebarCallbackMissing'));
        }

        setImportProgress(100);
        setImportStatus(t('importWizard.completed'));

        setImportResult({
            success: true,
            stats: {
                connections: result.structure?.connectionCount || result.count || 0,
                folders: result.structure?.folderCount || 0
            }
        });

        showToastSafe({
            severity: 'success',
            summary: t('importWizard.importSuccess'),
            detail: t('importWizard.importedConnections', { count: result.structure?.connectionCount || result.count }),
            life: 5000
        });
    };

    const importWallix = async () => {
        setImportStatus(t('importWizard.processingWallix'));
        setImportProgress(30);

        setImportProgress(60);
        setImportStatus(t('importWizard.creatingStructure'));

        if (onImportComplete) {
            await onImportComplete({
                ...previewData,
                createContainerFolder: createContainerFolder,
                containerFolderName: containerFolderName,
                overwrite: importMode === 'replace',
                linkFile: false,
                targetBaseFolderKey: targetFolder,
                linkedTargetFolderKey: targetFolder,
                targetVaultId: importTargetVaultId || DEFAULT_VAULT_ID
            });
        } else {
            throw new Error(t('importWizard.sidebarCallbackMissing'));
        }

        setImportProgress(100);
        setImportStatus(t('importWizard.completed'));

        setImportResult({
            success: true,
            stats: {
                connections: previewData.stats.connections,
                folders: previewData.stats.folders
            }
        });

        showToastSafe({
            severity: 'success',
            summary: t('importWizard.importSuccess'),
            detail: t('importWizard.importedWallix', { count: previewData.stats.connections }),
            life: 5000
        });
    };

    const importJoplin = async () => {
        setImportStatus(t('importWizard.processingJoplinNotes'));
        setImportProgress(30);

        let filePath = window.electron?.fileUtils?.getPathForFile(selectedFile);
        if (!filePath) {
            setImportStatus(t('importWizard.savingTemp'));
            const ab = await readFileAsArrayBuffer(selectedFile);
            const tempRes = await window.electron?.fileUtils?.saveTempFile(selectedFile.name, ab);
            if (tempRes && tempRes.ok) {
                filePath = tempRes.path;
            }
        }
        if (!filePath) {
            throw new Error(t('importWizard.pathUnknown'));
        }

        const res = await window.electron.import.importJoplinJex(filePath);
        if (!res || !res.ok) {
            throw new Error(res?.error || t('importWizard.processFileError'));
        }

        const result = res.result;

        setImportProgress(60);
        setImportStatus(t('importWizard.savingNotes'));

        if (onImportComplete) {
            await onImportComplete({
                ...result,
                createContainerFolder: createContainerFolder,
                containerFolderName: containerFolderName,
                overwrite: importMode === 'replace',
                linkFile: false,
                targetBaseFolderKey: targetFolder,
                linkedTargetFolderKey: targetFolder,
                targetVaultId: importTargetVaultId || DEFAULT_VAULT_ID
            });
        } else {
            throw new Error(t('importWizard.sidebarCallbackMissing'));
        }

        setImportProgress(100);
        setImportStatus(t('importWizard.completed'));

        setImportResult({
            success: true,
            stats: {
                notes: result.structure?.noteCount || 0,
                folders: result.structure?.folderCount || 0
            }
        });

        showToastSafe({
            severity: 'success',
            summary: t('importWizard.importSuccess'),
            detail: t('importWizard.importedJoplin', { count: result.structure?.noteCount || 0 }),
            life: 5000
        });
    };

    const importBrowser = async () => {
        setImportStatus(t('importWizard.processingBrowser'));
        setImportProgress(40);

        const nodes = mapBrowserEntriesToNodes(previewData.entries || []);

        setImportProgress(70);
        setImportStatus(t('importWizard.saving'));

        const payload = {
            nodes,
            createContainerFolder: createContainerFolder,
            containerFolderName: containerFolderName,
            vaultId: importTargetVaultId || DEFAULT_VAULT_ID
        };

        if (onImportPasswordsComplete) {
            onImportPasswordsComplete(payload);
        } else {
            window.dispatchEvent(new CustomEvent('import-passwords-to-manager', { detail: payload }));
        }

        setImportProgress(100);
        setImportStatus(t('importWizard.completed'));

        setImportResult({
            success: true,
            stats: {
                entries: previewData.stats?.entries ?? nodes.length,
                skipped: previewData.stats?.skipped ?? 0
            }
        });

        showToastSafe({
            severity: 'success',
            summary: t('importWizard.importSuccess'),
            detail: t('importWizard.importedBrowser', { count: nodes.length }),
            life: 5000
        });
    };

    const importPasswordCsv = async () => {
        setImportStatus(t('importWizard.processingCsv'));
        setImportProgress(40);

        const nodes = previewData.nodes || [];

        setImportProgress(70);
        setImportStatus(t('importWizard.saving'));

        const payload = {
            nodes,
            createContainerFolder: createContainerFolder,
            containerFolderName: containerFolderName || 'Importados CSV',
            vaultId: importTargetVaultId || DEFAULT_VAULT_ID
        };

        if (onImportPasswordsComplete) {
            onImportPasswordsComplete(payload);
        } else {
            window.dispatchEvent(new CustomEvent('import-passwords-to-manager', { detail: payload }));
        }

        setImportProgress(100);
        setImportStatus(t('importWizard.completed'));

        setImportResult({
            success: true,
            stats: {
                total: previewData.stats?.total ?? nodes.length,
                withPassword: previewData.stats?.withPassword ?? 0,
                withUsername: previewData.stats?.withUsername ?? 0
            }
        });

        showToastSafe({
            severity: 'success',
            summary: t('importWizard.importSuccess'),
            detail: t('importWizard.importedCsv', { count: nodes.length }),
            life: 5000
        });
    };

    const importKeePass = async () => {
        setImportStatus(t('importWizard.processingPasswords'));
        setImportProgress(30);

        const db = previewData.db;
        const nodes = await mapKeePassToNodes(db);

        setImportProgress(70);
        setImportStatus(t('importWizard.saving'));

        const payload = {
            nodes,
            createContainerFolder: createContainerFolder,
            containerFolderName: containerFolderName,
            vaultId: importTargetVaultId || DEFAULT_VAULT_ID
        };

        if (onImportPasswordsComplete) {
            onImportPasswordsComplete(payload);
        } else {
            window.dispatchEvent(new CustomEvent('import-passwords-to-manager', { detail: payload }));
        }

        setImportProgress(100);
        setImportStatus(t('importWizard.completed'));

        setImportResult({
            success: true,
            stats: {
                entries: previewData.stats.entries,
                groups: previewData.stats.groups
            }
        });

        showToastSafe({
            severity: 'success',
            summary: t('importWizard.importSuccess'),
            detail: t('importWizard.importedPasswords', { count: previewData.stats.entries }),
            life: 5000
        });
    };

    // Utilidades
    const readFileAsText = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error(t('importWizard.readError')));
        reader.readAsText(file);
    });

    const readFileAsArrayBuffer = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error(t('importWizard.readError')));
        reader.readAsArrayBuffer(file);
    });

    const ensureKdbxwebLoaded = () => new Promise((resolve, reject) => {
        if (window.kdbxweb) return resolve(window.kdbxweb);
        const script = document.createElement('script');
        script.src = 'vendor/kdbxweb.min.js';
        script.async = true;
        script.onload = () => window.kdbxweb ? resolve(window.kdbxweb) : reject(new Error(t('importWizard.kdbxLoadFailed')));
        script.onerror = () => reject(new Error(t('importWizard.kdbxLoadError')));
        document.head.appendChild(script);
    });

    const mapKeePassToNodes = async (db) => {
        const genKey = (prefix) => `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

        const protectedToString = async (val) => {
            if (!val) return '';
            if (typeof val === 'string') return val;
            if (typeof val.getText === 'function') {
                try { return val.getText() || ''; } catch { return ''; }
            }
            return String(val || '');
        };

        const getEntryField = (entry, key) => {
            if (!entry?.fields) return null;
            if (typeof entry.fields.get === 'function') return entry.fields.get(key);
            return entry.fields[key];
        };

        const toPasswordNode = async (entry, groupPath) => {
            const title = await protectedToString(getEntryField(entry, 'Title'));
            const username = await protectedToString(getEntryField(entry, 'UserName') || getEntryField(entry, 'Username'));
            const password = await protectedToString(getEntryField(entry, 'Password'));
            const url = await protectedToString(getEntryField(entry, 'URL'));
            const notes = await protectedToString(getEntryField(entry, 'Notes'));

            const key = genKey('password');
            return {
                key,
                label: title || username || url || t('importWizard.untitled'),
                data: { type: 'password', username, password, url, notes, group: groupPath },
                uid: key,
                createdAt: new Date().toISOString(),
                isUserCreated: true,
                draggable: true,
                droppable: false
            };
        };

        const toFolderNode = (label) => {
            const key = genKey('password_folder');
            return {
                key,
                label,
                droppable: true,
                children: [],
                uid: key,
                createdAt: new Date().toISOString(),
                isUserCreated: true,
                data: { type: 'password-folder' }
            };
        };

        const processGroup = async (group, path = []) => {
            const currentPath = [...path, group.name].filter(Boolean);
            const folder = toFolderNode(group.name || t('importWizard.folder'));

            if (Array.isArray(group.entries)) {
                for (const entry of group.entries) {
                    folder.children.push(await toPasswordNode(entry, currentPath.join(' / ')));
                }
            }
            if (Array.isArray(group.groups)) {
                for (const sub of group.groups) {
                    folder.children.push(await processGroup(sub, currentPath));
                }
            }
            return folder;
        };

        const result = [];
        for (const root of db.groups) {
            result.push(await processGroup(root, []));
        }
        return result;
    };

    const convertStructureToTree = (nodes) => {
        return nodes.map(node => ({
            key: node.key,
            label: node.label,
            icon: node.type === 'document-folder' || node.children ? 'pi pi-folder' : (node.type === 'document' ? 'pi pi-file' : getConnectionIcon(node.data?.type)),
            children: node.children ? convertStructureToTree(node.children) : undefined
        }));
    };

    const getConnectionIcon = (type) => {
        switch (type) {
            case 'ssh': return 'pi pi-desktop';
            case 'rdp': return 'pi pi-microsoft';
            case 'vnc': return 'pi pi-eye';
            default: return 'pi pi-link';
        }
    };

    const countByType = (nodes, type) => {
        if (!nodes) return 0;
        let count = 0;
        for (const node of nodes) {
            if (node.data?.type === type) count++;
            if (node.children) count += countByType(node.children, type);
        }
        return count;
    };

    const showImportVaultSelector =
        !isExport &&
        selectedSource !== 'nodeterm' &&
        isMultiVaultEnabled() &&
        exportVaultOptions.length > 1;

    // Opciones de carpeta destino (filtradas por vault seleccionado cuando aplica)
    const rawFolderOptions = selectedSource && IMPORT_SOURCES[selectedSource]?.category === 'documents'
        ? (documentFolderOptions || [])
        : (targetFolderOptions || []);
    const filteredFolderOptions = showImportVaultSelector
        ? rawFolderOptions.filter((opt) => {
            if (!opt || opt.value === 'ROOT') return false;
            if (opt.vaultId == null || opt.vaultId === '') {
                return importTargetVaultId === DEFAULT_VAULT_ID;
            }
            return String(opt.vaultId) === String(importTargetVaultId || DEFAULT_VAULT_ID);
        })
        : rawFolderOptions;
    const folderOptions = [
        { label: t('importWizard.root'), value: 'ROOT' },
        ...filteredFolderOptions
    ];

    // Renderizar contenido según el paso actual
    const renderStepContent = () => {
        switch (currentStep) {
            case 0:
                return renderSourceSelection();
            case 1:
                return renderConfiguration();
            case 2:
                return renderPreview();
            case 3:
                return renderImport();
            default:
                return null;
        }
    };

    // STEP 0: Selección de fuente
    const renderSourceSelection = () => {
        return (
            <div className="import-wizard-sources" style={{ padding: '0' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '20px', marginBottom: '15px' }}>
                    
                    {/* Columna Izquierda: Exportar */}
                    <div style={{
                        background: 'rgba(255, 255, 255, 0.01)',
                        border: '1px solid rgba(255, 255, 255, 0.05)',
                        borderRadius: '10px',
                        padding: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px'
                    }}>
                        <h5 style={{
                            margin: 0,
                            fontSize: '11px',
                            fontWeight: '700',
                            textTransform: 'uppercase',
                            letterSpacing: '1px',
                            color: 'var(--green-400, #10b981)',
                            borderBottom: '1px solid rgba(16, 185, 129, 0.15)',
                            paddingBottom: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                        }}>
                            <i className="pi pi-download" /> {t('importWizard.exportData')}
                        </h5>
                        <SourceCard
                            source={IMPORT_SOURCES.export_nodeterm}
                            selected={selectedSource === 'export_nodeterm'}
                            onSelect={() => handleSourceSelect('export_nodeterm')}
                        />
                        <div style={{ fontSize: '11px', color: 'var(--text-color-secondary)', padding: '5px', lineHeight: '1.4' }}>
                            {t('importWizard.exportHint')}
                        </div>
                    </div>

                    {/* Columna Derecha: Importar */}
                    <div style={{
                        background: 'rgba(255, 255, 255, 0.01)',
                        border: '1px solid rgba(255, 255, 255, 0.05)',
                        borderRadius: '10px',
                        padding: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px'
                    }}>
                        <h5 style={{
                            margin: 0,
                            fontSize: '11px',
                            fontWeight: '700',
                            textTransform: 'uppercase',
                            letterSpacing: '1px',
                            color: 'var(--cyan-400, #00f2fe)',
                            borderBottom: '1px solid rgba(0, 242, 254, 0.15)',
                            paddingBottom: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                        }}>
                            <i className="pi pi-upload" /> {t('importWizard.importRestore')}
                        </h5>
                        
                        {/* Sub-Secciones de Importación */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                            
                            {/* Grupo 1: Copias Locales */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--green-400)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                    ● {t('importWizard.localCopies')}
                                </div>
                                <SourceCard
                                    source={IMPORT_SOURCES.nodeterm}
                                    selected={selectedSource === 'nodeterm'}
                                    onSelect={() => handleSourceSelect('nodeterm')}
                                />
                            </div>

                            {/* Grupo 2: Sesiones SSH/RDP */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--blue-400)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                    ● {t('importWizard.sshRdpSessions')}
                                </div>
                                <SourceCard
                                    source={IMPORT_SOURCES.mremoteng}
                                    selected={selectedSource === 'mremoteng'}
                                    onSelect={() => handleSourceSelect('mremoteng')}
                                />
                            </div>

                            {/* Grupo 3: Seguridad y Navegador */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--primary-color)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                    ● {t('importWizard.securityBrowser')}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    <SourceCard
                                        source={IMPORT_SOURCES.keepass}
                                        selected={selectedSource === 'keepass'}
                                        onSelect={() => handleSourceSelect('keepass')}
                                    />
                                    <SourceCard
                                        source={IMPORT_SOURCES.browser}
                                        selected={selectedSource === 'browser'}
                                        onSelect={() => handleSourceSelect('browser')}
                                    />
                                    <SourceCard
                                        source={IMPORT_SOURCES.password_csv}
                                        selected={selectedSource === 'password_csv'}
                                        onSelect={() => handleSourceSelect('password_csv')}
                                    />
                                </div>
                            </div>

                            {/* Grupo 4: APIs y Notas */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--orange-400)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                    ● {t('importWizard.apisNotes')}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    <SourceCard
                                        source={IMPORT_SOURCES.wallix}
                                        selected={selectedSource === 'wallix'}
                                        onSelect={() => handleSourceSelect('wallix')}
                                    />
                                    <SourceCard
                                        source={IMPORT_SOURCES.joplin}
                                        selected={selectedSource === 'joplin'}
                                        onSelect={() => handleSourceSelect('joplin')}
                                    />
                                </div>
                            </div>

                        </div>
                    </div>
                </div>

                <div style={{ padding: '8px 12px', background: 'rgba(255, 255, 255, 0.02)', border: '1px solid rgba(255, 255, 255, 0.05)', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <i className="pi pi-info-circle" style={{ color: 'var(--cyan-400, #00f2fe)', fontSize: '0.9rem', flexShrink: 0 }}></i>
                    <span style={{ fontSize: '11px', color: 'var(--text-color-secondary)' }}>
                        <strong>{t('importWizard.futureIntegrations')}</strong> {t('importWizard.futureIntegrationsBody')}
                    </span>
                </div>
            </div>
        );
    };

    const renderExportConfiguration = (source) => {
        return (
            <div className="import-wizard-config" style={{ padding: '0' }}>
                <h4 className="import-wizard-section-title" style={{ marginBottom: '15px', fontSize: '14px', fontWeight: '600' }}>
                    <i className={source.icon} style={{ marginRight: '8px' }} />
                    {sourceLabel(source.id)}
                </h4>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                    {/* Columna Izquierda: Selección de datos */}
                    <div>
                        <h5 style={{ margin: '0 0 12px 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-color)' }}>
                            📦 {t('importWizard.exportCategories')}
                        </h5>

                        {exportVaultOptions.length > 1 && (
                            <div style={{ marginBottom: '12px' }}>
                                <div
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        marginBottom: 6,
                                        gap: 8
                                    }}
                                >
                                    <label
                                        style={{
                                            fontSize: '11px',
                                            color: 'var(--text-color-secondary)',
                                            display: 'block'
                                        }}
                                    >
                                        {t('importWizard.vaultsToExport')}
                                    </label>
                                    <span style={{ fontSize: 11, display: 'flex', gap: 8 }}>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setExportVaultIds(exportVaultOptions.map((v) => v.id))
                                            }
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                color: 'var(--ui-button-primary, var(--primary-color))',
                                                cursor: 'pointer',
                                                padding: 0,
                                                fontSize: 11
                                            }}
                                        >
                                            {t('importWizard.selectAll')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setExportVaultIds([])}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                color: 'var(--text-color-secondary)',
                                                cursor: 'pointer',
                                                padding: 0,
                                                fontSize: 11
                                            }}
                                        >
                                            {t('importWizard.none')}
                                        </button>
                                    </span>
                                </div>
                                <div
                                    className="import-wizard-vault-list"
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: 6,
                                        padding: '8px 10px',
                                        borderRadius: 8,
                                        border: '1px solid var(--ui-dialog-border, var(--surface-border))',
                                        background: 'var(--ui-content-bg, rgba(255, 255, 255, 0.02))',
                                        color: 'var(--ui-dialog-text, var(--text-color))',
                                        maxHeight: 140,
                                        overflowY: 'auto'
                                    }}
                                >
                                    {exportVaultOptions.map((v) => {
                                        const checked = exportVaultIds.includes(v.id);
                                        return (
                                            <div
                                                key={v.id}
                                                className="p-field-checkbox"
                                                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                                            >
                                                <Checkbox
                                                    inputId={`exp-vault-${v.id}`}
                                                    checked={checked}
                                                    onChange={(e) => {
                                                        const on = !!e.checked;
                                                        setExportVaultIds((prev) => {
                                                            if (on) {
                                                                return prev.includes(v.id)
                                                                    ? prev
                                                                    : [...prev, v.id];
                                                            }
                                                            return prev.filter((id) => id !== v.id);
                                                        });
                                                    }}
                                                />
                                                <label
                                                    htmlFor={`exp-vault-${v.id}`}
                                                    style={{
                                                        margin: 0,
                                                        cursor: 'pointer',
                                                        fontSize: '12.5px',
                                                        fontWeight: 600,
                                                        color: 'var(--ui-dialog-text, var(--text-color))'
                                                    }}
                                                >
                                                    {v.name}
                                                </label>
                                            </div>
                                        );
                                    })}
                                </div>
                                {!exportVaultIds.includes('default') && exportVaultIds.length > 0 && (
                                    <small style={{ display: 'block', marginTop: 6, opacity: 0.8 }}>
                                        {t('importWizard.noMainVault')}
                                    </small>
                                )}
                                {exportVaultIds.length === 1 &&
                                    exportVaultIds[0] !== 'default' && (
                                    <small style={{ display: 'block', marginTop: 6, opacity: 0.8 }}>
                                        {t('importWizard.onlyThisVault')}
                                    </small>
                                )}
                                {exportVaultIds.length === 0 && (
                                    <small style={{ display: 'block', marginTop: 6, color: 'var(--red-400)' }}>
                                        {t('importWizard.selectOneVault')}
                                    </small>
                                )}
                            </div>
                        )}
                        
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 15px' }}>
                            {[
                                { key: 'connections', label: t('importWizard.optConnections'), icon: 'pi pi-desktop', desc: t('importWizard.optConnectionsDesc') },
                                { key: 'passwords', label: t('importWizard.optPasswords'), icon: 'pi pi-key', desc: t('importWizard.optPasswordsDesc') },
                                { key: 'config', label: t('importWizard.optConfig'), icon: 'pi pi-cog', desc: t('importWizard.optConfigDesc') },
                                { key: 'documents', label: t('importWizard.optNotes'), icon: 'pi pi-file-edit', desc: t('importWizard.optNotesDesc') },
                                { key: 'recordings', label: t('importWizard.optRecordings'), icon: 'pi pi-video', desc: t('importWizard.optRecordingsDesc') }
                            ].map(opt => (
                                <div key={opt.key} className="p-field-checkbox" style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                                    <Checkbox
                                        inputId={`exp-${opt.key}`}
                                        checked={nodetermOptions[opt.key]}
                                        onChange={(e) => setNodeTermOptions(prev => ({ ...prev, [opt.key]: e.checked }))}
                                    />
                                    <label htmlFor={`exp-${opt.key}`} style={{ margin: 0, cursor: 'pointer', lineHeight: '1.2' }}>
                                        <span style={{ fontSize: '12.5px', fontWeight: '600', display: 'block', color: 'var(--text-color)' }}>{opt.label}</span>
                                        <span style={{ fontSize: '11px', color: 'var(--text-color-secondary)' }}>{opt.desc}</span>
                                    </label>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Columna Derecha: Configuración de archivo */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                        <div>
                            <h5 style={{ margin: '0 0 8px 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-color)' }}>
                                📄 {t('importWizard.fileName')}
                            </h5>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                <InputText
                                    value={fileName}
                                    onChange={(e) => setFileName(e.target.value)}
                                    style={{ flex: 1, padding: '8px 12px' }}
                                    placeholder="nodeterm-backup"
                                />
                                <span style={{ color: 'var(--text-color-secondary)', fontSize: '13px', fontWeight: '600' }}>.nodeterm</span>
                            </div>
                        </div>

                        <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '12px' }}>
                            <div className="p-field-checkbox" style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                                <Checkbox
                                    inputId="exp-use-encryption"
                                    checked={useEncryption}
                                    onChange={(e) => setUseEncryption(e.checked)}
                                />
                                <label htmlFor="exp-use-encryption" style={{ margin: 0, cursor: 'pointer', lineHeight: '1.2' }}>
                                    <span style={{ fontSize: '12.5px', fontWeight: '600', display: 'block', color: 'var(--text-color)' }}>{t('importWizard.extraPassword')}</span>
                                    <span style={{ fontSize: '11px', color: 'var(--text-color-secondary)' }}>{t('importWizard.aesHint')}</span>
                                </label>
                            </div>

                            {useEncryption && (
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '12px' }}>
                                    <div>
                                        <label htmlFor="exp-encrypt-pwd" style={{ fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '4px', display: 'block' }}>
                                            {t('importWizard.password')}
                                        </label>
                                        <Password
                                            id="exp-encrypt-pwd"
                                            value={encryptPassword}
                                            onChange={(e) => setEncryptPassword(e.target.value)}
                                            feedback={false}
                                            toggleMask
                                            style={{ width: '100%' }}
                                            inputStyle={{ width: '100%', padding: '6px 10px' }}
                                            placeholder={t('importWizard.min8')}
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="exp-confirm-pwd" style={{ fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '4px', display: 'block' }}>
                                            {t('importWizard.confirm')}
                                        </label>
                                        <Password
                                            id="exp-confirm-pwd"
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            feedback={false}
                                            toggleMask
                                            style={{ width: '100%' }}
                                            inputStyle={{ width: '100%', padding: '6px 10px' }}
                                            placeholder={t('importWizard.repeatPassword')}
                                        />
                                    </div>
                                </div>
                            )}
                            
                            {useEncryption && encryptPassword && confirmPassword && encryptPassword !== confirmPassword && (
                                <div style={{ marginTop: '5px' }}>
                                    <small style={{ color: 'var(--red-500)', fontSize: '11px' }}>
                                        ⚠️ {t('importWizard.passwordsMismatch')}
                                    </small>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    // STEP 1: Configuración
    const renderConfiguration = () => {
        const source = IMPORT_SOURCES[selectedSource];
        if (!source) return null;

        if (selectedSource === 'export_nodeterm') {
            return renderExportConfiguration(source);
        }

        return (
            <div className="import-wizard-config" style={{ padding: '0' }}>
                <h4 className="import-wizard-section-title" style={{ marginBottom: '15px', fontSize: '14px', fontWeight: '600' }}>
                    <i className={source.icon} style={{ marginRight: '8px' }} />
                    {t('importWizard.importFrom', { source: sourceLabel(source.id) })}
                </h4>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                    {/* Columna Izquierda: Origen / Archivo / Credenciales */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <h5 style={{ margin: '0 0 5px 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-color)' }}>
                            📁 {t('importWizard.dataOrigin')}
                        </h5>
                        
                        {/* Dropzone si requiere archivo */}
                        {selectedSource !== 'wallix' && selectedSource !== 'browser' && (
                            <>
                                <div
                                    className={`import-wizard-dropzone ${isDragOver ? 'drag-over' : ''} ${selectedFile ? 'has-file' : ''}`}
                                    onDragOver={handleDragOver}
                                    onDragEnter={handleDragOver}
                                    onDragLeave={handleDragLeave}
                                    onDrop={handleDrop}
                                    onClick={!selectedFile ? handleChooseFile : undefined}
                                    style={{
                                        border: '2px dashed rgba(255,255,255,0.15)',
                                        borderRadius: '8px',
                                        padding: '15px',
                                        textAlign: 'center',
                                        cursor: selectedFile ? 'default' : 'pointer',
                                        background: isDragOver ? 'rgba(var(--primary-color-rgb), 0.05)' : 'rgba(0,0,0,0.1)'
                                    }}
                                >
                                    {!selectedFile ? (
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
                                            <i className="pi pi-cloud-upload" style={{ fontSize: '1.5rem', color: 'var(--primary-color)' }} />
                                            <span style={{ fontSize: '12px', color: 'var(--text-color)' }}>
                                                {t('importWizard.dropFile', { extension: source.extension })}
                                            </span>
                                        </div>
                                    ) : (
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '2px 5px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                                <i className={source.icon} style={{ fontSize: '1.2rem', color: 'var(--primary-color)' }} />
                                                <div style={{ textAlign: 'left', minWidth: 0 }}>
                                                    <div style={{ fontSize: '12px', fontWeight: '600', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{selectedFile.name}</div>
                                                    <div style={{ fontSize: '10px', color: 'var(--text-color-secondary)' }}>{(selectedFile.size / 1024).toFixed(1)} KB</div>
                                                </div>
                                            </div>
                                            <div style={{ display: 'flex', gap: '5px' }}>
                                                <Button
                                                    icon="pi pi-refresh"
                                                    className="p-button-outlined p-button-sm"
                                                    style={{ padding: '4px', width: '28px', height: '28px' }}
                                                    onClick={(e) => { e.stopPropagation(); handleChooseFile(); }}
                                                    tooltip={t('common.change')}
                                                />
                                                <Button
                                                    icon="pi pi-times"
                                                    className="p-button-outlined p-button-danger p-button-sm"
                                                    style={{ padding: '4px', width: '28px', height: '28px' }}
                                                    onClick={(e) => { e.stopPropagation(); setSelectedFile(null); }}
                                                    tooltip={t('common.remove')}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept={source.extension}
                                    style={{ display: 'none' }}
                                    onChange={handleFileInputChange}
                                />
                            </>
                        )}

                        {selectedSource === 'password_csv' && (
                            <div style={{ padding: '10px 12px', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '6px', fontSize: '11px', lineHeight: '1.4' }}>
                                <div style={{ fontWeight: '600', color: 'var(--green-400)', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                                    <i className="pi pi-check-circle" /> {t('importWizard.csvCompatible')}
                                </div>
                                <span style={{ color: 'var(--text-color-secondary)' }}>
                                    {t('importWizard.csvHint')}
                                </span>
                            </div>
                        )}

                        {/* Campos específicos de descifrado/perfiles/APIs */}
                        {selectedSource === 'nodeterm' && (
                            <div className="import-wizard-field">
                                <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '5px' }}>
                                    <i className="pi pi-lock" style={{ marginRight: '4px' }} /> {t('importWizard.passwordIfEncrypted')}
                                </label>
                                <Password
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    toggleMask
                                    feedback={false}
                                    placeholder={t('importWizard.filePassword')}
                                    style={{ width: '100%' }}
                                    inputStyle={{ width: '100%', padding: '6px 10px' }}
                                />
                            </div>
                        )}

                        {selectedSource === 'keepass' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                <div className="import-wizard-field">
                                    <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '5px' }}>
                                        <i className="pi pi-lock" style={{ marginRight: '4px' }} /> {t('importWizard.keepassMaster')}
                                    </label>
                                    <Password
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        toggleMask
                                        feedback={false}
                                        placeholder={t('importWizard.dbPassword')}
                                        style={{ width: '100%' }}
                                        inputStyle={{ width: '100%', padding: '6px 10px' }}
                                    />
                                </div>
                                <div className="import-wizard-field">
                                    <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '5px' }}>
                                        <i className="pi pi-key" style={{ marginRight: '4px' }} /> {t('importWizard.keyFileOptional')}
                                    </label>
                                    {!selectedKeyFile ? (
                                        <Button
                                            label={t('importWizard.selectKeyFile')}
                                            icon="pi pi-plus"
                                            className="p-button-outlined p-button-sm"
                                            style={{ width: '100%', padding: '6px 12px' }}
                                            onClick={() => keyFileInputRef.current?.click()}
                                        />
                                    ) : (
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', background: 'rgba(255,255,255,0.05)', borderRadius: '6px' }}>
                                            <span style={{ fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><i className="pi pi-file" /> {selectedKeyFile.name}</span>
                                            <Button
                                                icon="pi pi-times"
                                                className="p-button-text p-button-danger p-button-sm"
                                                style={{ padding: '0', width: '20px', height: '20px' }}
                                                onClick={() => setSelectedKeyFile(null)}
                                            />
                                        </div>
                                    )}
                                    <input
                                        ref={keyFileInputRef}
                                        type="file"
                                        accept=".key,.bin,.txt,*"
                                        style={{ display: 'none' }}
                                        onChange={handleKeyFileInputChange}
                                    />
                                </div>
                            </div>
                        )}

                        {selectedSource === 'browser' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                <div className="import-wizard-field">
                                    <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '5px' }}>
                                        <i className="pi pi-user" style={{ marginRight: '4px' }} /> {t('importWizard.browserProfile')}
                                    </label>
                                    <Dropdown
                                        value={selectedBrowserProfileId}
                                        options={browserProfiles.map(p => ({ label: `${p.browserLabel} — ${p.profileLabel}`, value: p.id }))}
                                        onChange={(e) => setSelectedBrowserProfileId(e.value)}
                                        placeholder={browserProfiles.length ? t('importWizard.selectProfile') : t('importWizard.noProfiles')}
                                        style={{ width: '100%' }}
                                    />
                                    <Button
                                        icon="pi pi-refresh"
                                        className="p-button-text p-button-sm"
                                        style={{ padding: '4px 0', marginTop: '4px' }}
                                        onClick={loadBrowserProfiles}
                                        label={t('importWizard.refreshProfiles')}
                                    />
                                </div>
                                {browserProfiles.find(p => p.id === selectedBrowserProfileId)?.type === 'firefox' && (
                                    <div className="import-wizard-field">
                                        <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '5px' }}>
                                            <i className="pi pi-lock" style={{ marginRight: '4px' }} /> {t('importWizard.firefoxMaster')}
                                        </label>
                                        <Password
                                            value={firefoxMasterPassword}
                                            onChange={(e) => setFirefoxMasterPassword(e.target.value)}
                                            toggleMask
                                            feedback={false}
                                            placeholder={t('importWizard.firefoxMasterPlaceholder')}
                                            style={{ width: '100%' }}
                                            inputStyle={{ width: '100%', padding: '6px 10px' }}
                                        />
                                    </div>
                                )}
                                <div style={{ marginTop: '8px', padding: '8px 10px', background: 'rgba(56, 189, 248, 0.06)', border: '1px solid rgba(56, 189, 248, 0.2)', borderRadius: '6px', fontSize: '11px', lineHeight: '1.4' }}>
                                    <div style={{ fontWeight: '600', color: 'var(--cyan-400, #38bdf8)', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '3px' }}>
                                        <i className="pi pi-info-circle" /> {t('importWizard.appBoundTitle')}
                                    </div>
                                    <span style={{ color: 'var(--text-color-secondary)' }}>
                                        {t('importWizard.appBoundBody')}
                                    </span>
                                    <div style={{ marginTop: '6px' }}>
                                        <Button
                                            label={t('importWizard.importCsv')}
                                            icon="pi pi-file-excel"
                                            className="p-button-sm p-button-outlined"
                                            style={{ fontSize: '11px', padding: '3px 8px' }}
                                            onClick={() => handleSourceSelect('password_csv')}
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        {selectedSource === 'wallix' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <div className="import-wizard-field">
                                    <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '4px' }}>
                                        <i className="pi pi-link" /> {t('importWizard.wallixUrl')}
                                    </label>
                                    <InputText
                                        value={wallixUrl}
                                        onChange={(e) => setWallixUrl(e.target.value)}
                                        placeholder="https://wallix.example.com"
                                        style={{ width: '100%', padding: '6px 10px' }}
                                    />
                                </div>
                                <div className="import-wizard-field">
                                    <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '4px' }}>
                                        <i className="pi pi-user" /> {t('importWizard.user')}
                                    </label>
                                    <InputText
                                        value={wallixUsername}
                                        onChange={(e) => setWallixUsername(e.target.value)}
                                        placeholder={t('importWizard.apiUser')}
                                        style={{ width: '100%', padding: '6px 10px' }}
                                    />
                                </div>
                                <div className="import-wizard-field">
                                    <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '4px' }}>
                                        <i className="pi pi-lock" /> {t('importWizard.password')}
                                    </label>
                                    <Password
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        toggleMask
                                        feedback={false}
                                        placeholder={t('importWizard.apiPassword')}
                                        style={{ width: '100%' }}
                                        inputStyle={{ width: '100%', padding: '6px 10px' }}
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Columna Derecha: Configuración Destino / Selección de datos */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <h5 style={{ margin: '0 0 5px 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-color)' }}>
                            ⚙️ {t('importWizard.importOptions')}
                        </h5>

                        {selectedSource === 'nodeterm' ? (
                            <div className="import-wizard-field">
                                <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '8px' }}>
                                    <i className="pi pi-list" style={{ marginRight: '4px' }} /> {t('importWizard.selectItems')}
                                </label>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 15px' }}>
                                    {[
                                        { key: 'connections', label: t('importWizard.optConnections'), icon: 'pi pi-desktop' },
                                        { key: 'passwords', label: t('importWizard.optPasswords'), icon: 'pi pi-key' },
                                        { key: 'config', label: t('importWizard.settings'), icon: 'pi pi-cog' },
                                        { key: 'documents', label: t('importWizard.optNotes'), icon: 'pi pi-file-edit' },
                                        { key: 'recordings', label: t('importWizard.optRecordings'), icon: 'pi pi-video' }
                                    ].map(opt => (
                                        <div key={opt.key} className="p-field-checkbox" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <Checkbox
                                                inputId={`opt-${opt.key}`}
                                                checked={nodetermOptions[opt.key]}
                                                onChange={(e) => setNodeTermOptions(prev => ({ ...prev, [opt.key]: e.checked }))}
                                            />
                                            <label htmlFor={`opt-${opt.key}`} style={{ fontSize: '12px', cursor: 'pointer', margin: 0, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                <i className={opt.icon} style={{ fontSize: '10px', opacity: 0.8 }} />
                                                {opt.label}
                                            </label>
                                        </div>
                                    ))}
                                </div>
                                {isMultiVaultEnabled() &&
                                    nodetermOptions.connections &&
                                    !importIsAllVaultsBackup && (
                                    <div
                                        className="p-field-checkbox"
                                        style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginTop: 12 }}
                                    >
                                        <Checkbox
                                            inputId="import-as-new-vault"
                                            checked={importAsNewVault}
                                            onChange={(e) => setImportAsNewVault(!!e.checked)}
                                        />
                                        <label htmlFor="import-as-new-vault" style={{ margin: 0, cursor: 'pointer', lineHeight: 1.3 }}>
                                            <span style={{ fontSize: '12.5px', fontWeight: 600, display: 'block' }}>
                                                {t('importWizard.importAsNewVault')}
                                            </span>
                                            <span style={{ fontSize: '11px', color: 'var(--text-color-secondary)' }}>
                                                {t('importWizard.importAsNewVaultHint')}
                                            </span>
                                        </label>
                                    </div>
                                )}
                                {importIsAllVaultsBackup && (
                                    <small style={{ display: 'block', marginTop: 10, opacity: 0.85 }}>
                                        {t('importWizard.allVaultsBackup')}
                                    </small>
                                )}
                            </div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                {showImportVaultSelector && (
                                    <div className="import-wizard-field">
                                        <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '5px' }}>
                                            <i className="pi pi-lock" /> {t('importWizard.targetVault')}
                                        </label>
                                        <Dropdown
                                            value={importTargetVaultId}
                                            options={exportVaultOptions.map((v) => ({
                                                label: v.name || v.id,
                                                value: v.id
                                            }))}
                                            onChange={(e) => {
                                                setImportTargetVaultId(e.value);
                                                setTargetFolder('ROOT');
                                            }}
                                            placeholder={t('importWizard.selectVaultPlaceholder')}
                                            style={{ width: '100%' }}
                                        />
                                    </div>
                                )}

                                {/* Carpeta destino */}
                                <div className="import-wizard-field">
                                    <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '5px' }}>
                                        <i className="pi pi-folder" /> {t('importWizard.targetFolder')}
                                    </label>
                                    <Dropdown
                                        value={targetFolder}
                                        options={folderOptions}
                                        onChange={(e) => setTargetFolder(e.value)}
                                        placeholder={t('importWizard.selectFolder')}
                                        style={{ width: '100%' }}
                                    />
                                </div>

                                {/* Crear carpeta contenedora */}
                                <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '10px' }}>
                                    <div className="p-field-checkbox" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                                        <Checkbox
                                            inputId="create-container"
                                            checked={createContainerFolder}
                                            onChange={(e) => setCreateContainerFolder(e.checked)}
                                        />
                                        <label htmlFor="create-container" style={{ fontSize: '12px', cursor: 'pointer', margin: 0, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                            <i className="pi pi-folder-open" />
                                            {t('importWizard.createContainer')}
                                        </label>
                                    </div>

                                    {createContainerFolder && (
                                        <div className="import-wizard-field">
                                            <InputText
                                                value={containerFolderName}
                                                onChange={(e) => setContainerFolderName(e.target.value)}
                                                placeholder={t('importWizard.newFolderName')}
                                                style={{ width: '100%', padding: '6px 10px' }}
                                            />
                                        </div>
                                    )}
                                </div>

                                {selectedSource === 'wallix' && (
                                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '10px' }}>
                                        <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-color-secondary)', marginBottom: '6px' }}>
                                            <i className="pi pi-desktop" style={{ marginRight: '4px' }} />
                                            {t('wallix.rdpClient')}
                                        </label>
                                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                            {[
                                                { value: 'web-rdp', icon: 'pi-globe', short: 'IronRDP' },
                                                { value: 'mstsc', icon: 'pi-desktop', short: 'MSTSC', windowsOnly: true },
                                                { value: 'guacamole', icon: 'pi-server', short: 'Guacamole' }
                                            ].map((opt) => {
                                                const disabled = opt.windowsOnly && !isWindows;
                                                const active = wallixRdpClientType === opt.value;
                                                return (
                                                    <button
                                                        key={opt.value}
                                                        type="button"
                                                        disabled={disabled}
                                                        title={disabled ? t('wallix.mstscWindowsOnly') : undefined}
                                                        onClick={() => {
                                                            if (!disabled) setWallixRdpClientType(opt.value);
                                                        }}
                                                        style={{
                                                            flex: '1 1 30%',
                                                            minWidth: '90px',
                                                            padding: '6px 8px',
                                                            fontSize: '11px',
                                                            cursor: disabled ? 'not-allowed' : 'pointer',
                                                            opacity: disabled ? 0.4 : 1,
                                                            borderRadius: '4px',
                                                            border: active
                                                                ? '1px solid color-mix(in srgb, var(--primary-color, #6366f1) 50%, transparent)'
                                                                : '1px solid rgba(255,255,255,0.1)',
                                                            background: active
                                                                ? 'color-mix(in srgb, var(--primary-color, #6366f1) 18%, transparent)'
                                                                : 'transparent',
                                                            color: active
                                                                ? 'var(--primary-color, #6366f1)'
                                                                : 'var(--text-color-secondary)',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            gap: '4px'
                                                        }}
                                                    >
                                                        <i className={`pi ${opt.icon}`} aria-hidden="true" />
                                                        {opt.short}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <small style={{ display: 'block', marginTop: '6px', fontSize: '10px', color: 'var(--text-color-secondary)' }}>
                                            {t(wallixRdpClientType === 'web-rdp' ? 'rdp.clientTypes.web-rdp' : (wallixRdpClientType === 'mstsc' ? 'rdp.clientTypes.mstsc' : 'rdp.clientTypes.guacamole'))}
                                        </small>
                                    </div>
                                )}

                                {selectedSource === 'keepass' && (
                                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '10px' }}>
                                        <div className="p-field-checkbox" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <Checkbox
                                                inputId="kp-create-container"
                                                checked={createContainerFolder}
                                                onChange={(e) => setCreateContainerFolder(e.checked)}
                                                disabled
                                                style={{ display: 'none' }}
                                            />
                                        </div>
                                        <small className="import-wizard-hint" style={{ fontSize: '11px', color: 'var(--text-color-secondary)' }}>
                                            ℹ️ {t('importWizard.keepassStructure')}
                                        </small>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    // STEP 2: Vista previa
    const renderPreview = () => {
        if (selectedSource === 'export_nodeterm') {
            // Estimar tamaño
            let size = 0;
            if (nodetermOptions.connections) size += 100;
            if (nodetermOptions.passwords) size += 50;
            if (nodetermOptions.config) size += 20;
            if (nodetermOptions.documents) size += 80;
            if (nodetermOptions.recordings) size += 1000;
            if (exportVaultIds.length > 1) {
                size += Math.max(0, exportVaultIds.filter((id) => id !== 'default').length) * 80;
            }
            const selectedVaultLabels = exportVaultIds
                .map((id) => exportVaultOptions.find((v) => v.id === id)?.name || id)
                .join(', ') || '—';
            
            const sizeStr = size < 1024 ? `~${size} KB` : `~${(size / 1024).toFixed(1)} MB`;

            return (
                <div className="import-wizard-preview">
                    <h4 className="import-wizard-section-title">
                        <i className="pi pi-eye" />
                        {t('importWizard.exportAnalysis')}
                    </h4>
                    
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginTop: '10px' }}>
                        {/* Resumen técnico */}
                        <div style={{ background: 'rgba(0, 0, 0, 0.25)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '10px', padding: '15px' }}>
                            <h5 style={{ margin: '0 0 12px 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--green-400)' }}>
                                📑 {t('importWizard.configSheet')}
                            </h5>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12.5px' }}>
                                <div>{t('importWizard.nameLabel')} <strong style={{ color: '#fff' }}>{fileName}.nodeterm</strong></div>
                                <div>{t('importWizard.vaultsLabel')} <strong style={{ color: '#fff' }}>{selectedVaultLabels}</strong></div>
                                <div>{t('importWizard.aesLabel')} <strong style={{ color: useEncryption ? 'var(--green-500)' : 'var(--red-500)' }}>{useEncryption ? t('importWizard.active') : t('importWizard.inactive')}</strong></div>
                                <div>{t('importWizard.estimatedSize')} <strong style={{ color: 'var(--cyan-400)' }}>{sizeStr}</strong></div>
                                <div>{t('importWizard.destination')} <strong style={{ color: 'var(--text-color-secondary)' }}>{t('importWizard.systemDialog')}</strong></div>
                            </div>
                        </div>

                        {/* Desglose de elementos */}
                        <div style={{ background: 'rgba(0, 0, 0, 0.25)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '10px', padding: '15px' }}>
                            <h5 style={{ margin: '0 0 12px 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--cyan-400)' }}>
                                📊 {t('importWizard.selectedModules')}
                            </h5>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 15px' }}>
                                {[
                                    { key: 'connections', label: t('importWizard.optConnections') },
                                    { key: 'passwords', label: t('importWizard.optPasswords') },
                                    { key: 'config', label: t('importWizard.optConfig') },
                                    { key: 'documents', label: t('importWizard.optNotes') },
                                    { key: 'recordings', label: t('importWizard.optRecordings') }
                                ].map(opt => {
                                    const isSelected = nodetermOptions[opt.key];
                                    return (
                                        <div key={opt.key} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', opacity: isSelected ? 1 : 0.4 }}>
                                            <i className={isSelected ? 'pi pi-check-circle' : 'pi pi-times-circle'} style={{ color: isSelected ? 'var(--green-500)' : 'var(--text-color-secondary)' }} />
                                            <span style={{ color: isSelected ? '#fff' : 'var(--text-color-secondary)' }}>{opt.label}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>
            );
        }

        if (previewLoading) {
            return (
                <div className="import-wizard-loading">
                    <i className="pi pi-spin pi-spinner" style={{ fontSize: '2rem' }} />
                    <p>{previewStatus || t('importWizard.processingFile')}</p>
                    <ProgressBar mode="indeterminate" style={{ height: '6px', marginTop: '0.75rem' }} />
                </div>
            );
        }

        if (previewError) {
            return (
                <div className="import-wizard-error">
                    <Message severity="error" text={previewError} />
                    <Button
                        label={t('common.retry')}
                        icon="pi pi-refresh"
                        className="p-button-outlined"
                        onClick={generatePreview}
                        style={{ marginTop: '1rem' }}
                    />
                </div>
            );
        }

        if (!previewData) {
            return (
                <div className="import-wizard-loading">
                    <p>{t('importWizard.loadingPreview')}</p>
                </div>
            );
        }

        return (
            <div className="import-wizard-preview">
                <h4 className="import-wizard-section-title">
                    <i className="pi pi-eye" />
                    {t('importWizard.importPreview')}
                </h4>

                {/* Resumen estadístico */}
                <div className="import-wizard-stats">
                    {renderPreviewStats()}
                </div>

                {(previewData.type === 'browser' || previewData.type === 'password_csv') && previewData.sampleUrls?.length > 0 && (
                    <div className="import-wizard-tree" style={{ marginTop: '1rem' }}>
                        <h5>{previewData.type === 'password_csv' ? t('importWizard.sampleAccounts') : t('importWizard.sampleUrls')}</h5>
                        <ul style={{ fontSize: 13, marginLeft: 16, color: 'var(--text-color-secondary)' }}>
                            {previewData.sampleUrls.map((url, i) => (
                                <li key={i} style={{ wordBreak: 'break-all' }}>{url}</li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* Árbol de estructura (para mRemoteNG, Wallix y Joplin) */}
                {(previewData.type === 'mremoteng' || previewData.type === 'wallix' || previewData.type === 'joplin') && previewData.treeNodes && (
                    <div className="import-wizard-tree">
                        <h5>{t('importWizard.importStructure')}</h5>
                        <div className="import-wizard-tree-container">
                            <Tree
                                value={previewData.treeNodes}
                                selectionMode={null}
                            />
                        </div>
                    </div>
                )}

                {/* Configuración final */}
                <div className="import-wizard-final-config">
                    <div className="import-wizard-field">
                        <label>
                            <i className="pi pi-folder" />
                            {t('importWizard.destinationValue', { name: containerFolderName || t('importWizard.root') })}
                        </label>
                    </div>
                </div>
            </div>
        );
    };

    const renderPreviewStats = () => {
        if (!previewData) return null;

        switch (previewData.type) {
            case 'nodeterm':
                return (
                    <div className="import-wizard-stats-grid">
                        <StatCard icon="pi pi-desktop" label={t('importWizard.connections')} value={previewData.stats.connections} />
                        <StatCard icon="pi pi-key" label={t('importWizard.passwords')} value={previewData.stats.passwords} />
                        <StatCard
                            icon="pi pi-lock"
                            label={t('importWizard.extraVaults')}
                            value={previewData.stats.extraVaults || 0}
                        />
                        <StatCard icon="pi pi-cog" label={t('importWizard.config')} value={previewData.stats.config ? t('importWizard.yes') : t('importWizard.no')} />
                    </div>
                );
            case 'mremoteng':
                return (
                    <div className="import-wizard-stats-grid">
                        <StatCard icon="pi pi-desktop" label="SSH" value={previewData.stats.sshCount} color="var(--green-500)" />
                        <StatCard icon="pi pi-microsoft" label="RDP" value={previewData.stats.rdpCount} color="var(--blue-500)" />
                        <StatCard icon="pi pi-folder" label={t('importWizard.folders')} value={previewData.stats.folders} color="var(--orange-500)" />
                        <StatCard icon="pi pi-link" label={t('importWizard.total')} value={previewData.stats.connections} color="var(--primary-color)" />
                    </div>
                );
            case 'keepass':
                return (
                    <div className="import-wizard-stats-grid">
                        <StatCard icon="pi pi-key" label={t('importWizard.passwords')} value={previewData.stats.entries} color="var(--green-500)" />
                        <StatCard icon="pi pi-folder" label={t('importWizard.groups')} value={previewData.stats.groups} color="var(--orange-500)" />
                    </div>
                );
            case 'browser':
                return (
                    <div className="import-wizard-stats-grid">
                        <StatCard icon="pi pi-key" label={t('importWizard.passwords')} value={previewData.stats.entries} color="var(--green-500)" />
                        <StatCard icon="pi pi-ban" label={t('importWizard.skippedStat')} value={previewData.stats.skipped} color="var(--orange-500)" />
                        {(previewData.stats.skippedAbe ?? 0) > 0 && (
                            <StatCard icon="pi pi-shield" label="App-Bound" value={previewData.stats.skippedAbe} color="var(--red-500)" />
                        )}
                    </div>
                );
            case 'password_csv':
                return (
                    <div className="import-wizard-stats-grid">
                        <StatCard icon="pi pi-key" label={t('importWizard.passwords')} value={previewData.stats?.total || previewData.stats?.entries || 0} color="var(--green-500)" />
                        <StatCard icon="pi pi-user" label={t('importWizard.withUser')} value={previewData.stats?.withUsername || 0} color="var(--blue-500)" />
                        <StatCard icon="pi pi-globe" label={t('importWizard.withUrl')} value={previewData.stats?.withUrl || 0} color="var(--cyan-400)" />
                        <StatCard icon="pi pi-lock" label={t('importWizard.withPassword')} value={previewData.stats?.withPassword || 0} color="var(--purple-400)" />
                    </div>
                );
            case 'wallix':
                return (
                    <div className="import-wizard-stats-grid">
                        <StatCard icon="pi pi-desktop" label="SSH" value={previewData.stats.sshCount} color="var(--green-500)" />
                        <StatCard icon="pi pi-microsoft" label="RDP" value={previewData.stats.rdpCount} color="var(--blue-500)" />
                        <StatCard icon="pi pi-folder" label={t('importWizard.folders')} value={previewData.stats.folders} color="var(--orange-500)" />
                        <StatCard icon="pi pi-link" label={t('importWizard.total')} value={previewData.stats.connections} color="var(--primary-color)" />
                    </div>
                );
            case 'joplin':
                return (
                    <div className="import-wizard-stats-grid">
                        <StatCard icon="pi pi-file" label={t('importWizard.notes')} value={previewData.stats.notes} color="var(--green-500)" />
                        <StatCard icon="pi pi-folder" label={t('importWizard.notebooks')} value={previewData.stats.folders} color="var(--orange-500)" />
                    </div>
                );
            default:
                return null;
        }
    };

    // STEP 3: Importación
    const renderImport = () => {
        if (importing) {
            return (
                <div className="import-wizard-importing" style={{ textAlign: 'center', padding: '10px 0' }}>
                    <h4 className="import-wizard-section-title" style={{ marginBottom: '15px', fontSize: '14px', fontWeight: '600' }}>
                        <i className="pi pi-spin pi-spinner" style={{ marginRight: '8px', color: 'var(--cyan-400, #00f2fe)' }} />
                        {t('importWizard.processingImport')}
                    </h4>
                    
                    {/* Cyberpunk Progress Bar */}
                    <div style={{
                        position: 'relative',
                        height: '14px',
                        background: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(0, 242, 254, 0.25)',
                        borderRadius: '4px',
                        overflow: 'hidden',
                        marginBottom: '15px',
                        boxShadow: 'inset 0 0 5px rgba(0,0,0,0.8)'
                    }}>
                        <div style={{
                            width: `${importProgress}%`,
                            height: '100%',
                            background: 'linear-gradient(90deg, var(--cyan-400, #00f2fe) 0%, var(--green-400, #10b981) 100%)',
                            boxShadow: '0 0 10px var(--cyan-400, #00f2fe)',
                            transition: 'width 0.3s ease'
                        }} />
                    </div>

                    {/* Monospace Tech Terminal Console Logger */}
                    <div style={{
                        fontFamily: 'Consolas, Monaco, monospace',
                        fontSize: '11px',
                        color: 'var(--cyan-400, #00f2fe)',
                        background: 'rgba(0, 0, 0, 0.65)',
                        border: '1px solid rgba(255, 255, 255, 0.06)',
                        padding: '12px',
                        borderRadius: '8px',
                        minHeight: '90px',
                        maxHeight: '120px',
                        overflowY: 'auto',
                        textAlign: 'left',
                        boxShadow: 'inset 0 0 8px rgba(0,0,0,0.5)',
                        lineHeight: '1.5'
                    }}>
                        <div style={{ color: '#10b981' }}>{t('importWizard.initImport')}</div>
                        <div style={{ color: '#4facfe' }}>{t('importWizard.sourceDetected', { source: sourceLabel(selectedSource) })}</div>
                        <div style={{ color: 'var(--text-color-secondary)' }}>[STATUS] {importStatus || t('importWizard.loadingBuffers')}</div>
                        <div style={{ color: 'var(--cyan-400)' }}>{t('importWizard.progress', { progress: importProgress })}</div>
                        {importProgress >= 100 && <div style={{ color: '#10b981', fontWeight: 'bold' }}>{t('importWizard.writeDone')}</div>}
                    </div>
                </div>
            );
        }

        if (importResult) {
            return (
                <div className={`import-wizard-result ${importResult.success ? 'success' : 'error'}`} style={{
                    padding: '20px',
                    textAlign: 'center',
                    background: importResult.success ? 'rgba(16, 185, 129, 0.05)' : 'rgba(239, 68, 68, 0.05)',
                    border: `1px solid ${importResult.success ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)'}`,
                    borderRadius: '10px',
                    marginBottom: '10px'
                }}>
                    <div className="import-wizard-result-icon" style={{ marginBottom: '15px' }}>
                        <i className={importResult.success ? 'pi pi-check-circle' : 'pi pi-times-circle'} style={{ fontSize: '2.5rem', color: importResult.success ? 'var(--green-500)' : 'var(--red-500)' }} />
                    </div>
                    <h4 style={{ margin: '0 0 10px 0', fontSize: '15px', fontWeight: '700' }}>
                        {importResult.success ? t('importWizard.importCompleted') : t('importWizard.importFailed')}
                    </h4>

                    {importResult.success && importResult.stats && (
                        <div className="import-wizard-result-stats" style={{
                            display: 'inline-flex',
                            flexWrap: 'wrap',
                            justifyContent: 'center',
                            gap: '10px 20px',
                            marginTop: '15px',
                            padding: '10px 20px',
                            background: 'rgba(0, 0, 0, 0.2)',
                            borderRadius: '6px'
                        }}>
                            {Object.entries(importResult.stats).map(([key, value]) => (
                                <div key={key} className="import-wizard-result-stat" style={{ fontSize: '12px' }}>
                                    <span className="label" style={{ color: 'var(--text-color-secondary)', marginRight: '6px' }}>{key}:</span>
                                    <span className="value" style={{ fontWeight: '700', color: 'var(--text-color)' }}>{value}</span>
                                </div>
                            ))}
                        </div>
                    )}

                    {importResult.error && (
                        <div style={{ marginTop: '15px' }}>
                            <Message severity="error" text={importResult.error} style={{ width: '100%' }} />
                        </div>
                    )}
                </div>
            );
        }

        return null;
    };

    // Footer del diálogo
    const renderFooter = () => (
        <div className="app-dialog-footer">
            <div className="app-dialog-footer-extra">
                {currentStep > 0 && currentStep < 3 && (
                    <Button
                        label={t('importWizard.back')}
                        icon="pi pi-arrow-left"
                        className="p-button-text"
                        onClick={handleBack}
                        disabled={importing}
                    />
                )}
            </div>
            <div className="app-dialog-footer-actions">
                {currentStep < 2 && (
                    <Button
                        label={t('importWizard.next')}
                        icon="pi pi-arrow-right"
                        iconPos="right"
                        className="p-button-primary app-dialog-btn-confirm"
                        onClick={handleNext}
                        disabled={!canGoNext()}
                    />
                )}
                {currentStep === 2 && (
                    <Button
                        label={selectedSource === 'export_nodeterm' ? t('importWizard.export') : t('importWizard.import')}
                        icon="pi pi-download"
                        className="p-button-primary app-dialog-btn-confirm"
                        onClick={handleImport}
                        disabled={selectedSource === 'export_nodeterm' ? !canGoNext() : (!previewData || previewError)}
                    />
                )}
                {currentStep === 3 && importResult && (
                    <Button
                        label={t('importWizard.close')}
                        icon="pi pi-check"
                        className="p-button-primary app-dialog-btn-confirm"
                        onClick={handleClose}
                    />
                )}
                <Button
                    label={t('importWizard.cancel')}
                    icon="pi pi-times"
                    className="p-button-text app-dialog-btn-cancel"
                    onClick={handleClose}
                    disabled={importing}
                />
            </div>
        </div>
    );

    if (isEmbedded) {
        return (
            <div className="import-wizard-embedded" style={{ padding: '0', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <Toast ref={toast} />
                <div className="import-wizard-content" style={{ flex: 1 }}>
                    {/* Indicador de pasos */}
                    <CyberpunkStepper
                        steps={steps}
                        activeIndex={currentStep}
                    />

                    {/* Contenido del paso actual */}
                    <div className="import-wizard-step-content" style={{ marginTop: '20px', maxHeight: 'calc(100vh - 350px)', overflowY: 'auto' }}>
                        {renderStepContent()}
                    </div>
                </div>
                <div style={{ borderTop: '1px solid var(--border-color, rgba(255,255,255,0.1))', paddingTop: '15px', marginTop: '15px' }}>
                    {renderFooter()}
                </div>
            </div>
        );
    }

    return (
        <>
            <Toast ref={toast} />
            <Dialog
                visible={visible}
                onHide={handleClose}
                header={<AppDialogHeader icon="pi pi-download" title={t('importWizard.title')} />}
                footer={renderFooter()}
                style={{ width: '700px', maxWidth: '95vw' }}
                modal
                draggable={false}
                resizable={false}
                closable={!importing}
                className="app-dialog import-wizard-dialog"
            >
                <div className="import-wizard-content">
                    {/* Indicador de pasos */}
                    <CyberpunkStepper
                        steps={steps}
                        activeIndex={currentStep}
                    />

                    {/* Contenido del paso actual */}
                    <div className="import-wizard-step-content">
                        {renderStepContent()}
                    </div>
                </div>
            </Dialog>
        </>
    );
};

// Componente auxiliar: Tarjeta de fuente
const SourceCard = ({ source, selected, onSelect }) => {
    const { t } = useTranslation('dialogs');
    const isDisabled = !source.implemented;

    return (
        <div
            className={`import-source-card ${selected ? 'selected' : ''} ${isDisabled ? 'disabled' : ''}`}
            onClick={!isDisabled ? onSelect : undefined}
        >
            <div className="import-source-card-icon">
                <i className={source.icon} />
            </div>
            <div className="import-source-card-content">
                <div className="import-source-card-label">{t(`importWizard.sources.${source.id}.label`)}</div>
                <div className="import-source-card-desc">
                    {isDisabled ? `🔜 ${t('importWizard.comingSoon')}` : t(`importWizard.sources.${source.id}.description`)}
                </div>
            </div>
            {selected && (
                <div className="import-source-card-check">
                    <i className="pi pi-check" />
                </div>
            )}
        </div>
    );
};

// Componente auxiliar: Tarjeta de estadística
const StatCard = ({ icon, label, value, color }) => (
    <div className="import-wizard-stat-card">
        <div className="import-wizard-stat-icon" style={{ color: color || 'var(--primary-color)' }}>
            <i className={icon} />
        </div>
        <div className="import-wizard-stat-value">{value}</div>
        <div className="import-wizard-stat-label">{label}</div>
    </div>
);

export default ImportWizardDialog;
