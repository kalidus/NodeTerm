import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { Slider } from 'primereact/slider';
import { themes } from '../themes';
import { getTerminalScrollback, DEFAULT_SCROLLBACK_LINES } from '../utils/xtermRenderer';
import { resolveTerminalFontFamily } from '../utils/resolveTerminalFontFamily';
import {
  SettingsPage,
  SettingsSection,
  SettingRow,
  notifySettingSaved
} from './ui/SettingsPage';
import Toggle from './ui/Toggle';
import Icon from './ui/Icon';
import '../styles/components/ui/theme-pickers.css';

const STORAGE_KEYS = {
  CURSOR_STYLE: 'nodeterm_cursor_style',
  CURSOR_BLINK: 'nodeterm_cursor_blink',
  SCROLLBACK_LINES: 'nodeterm_scrollback_lines',
  SSH_LOCAL_ECHO: 'nodeterm_ssh_local_echo',
  SSH_LOG_HIGHLIGHT: 'nodeterm_ssh_log_highlight',
  POWERSHELL_FONT_FAMILY: 'basicapp_local_terminal_font_family',
  POWERSHELL_FONT_SIZE: 'basicapp_local_terminal_font_size',
  POWERSHELL_THEME: 'localPowerShellTheme',
  LINUX_FONT_FAMILY: 'nodeterm_linux_font_family',
  LINUX_FONT_SIZE: 'nodeterm_linux_font_size',
  LINUX_THEME: 'localLinuxTerminalTheme',
  DOCKER_FONT_FAMILY: 'nodeterm_docker_font_family',
  DOCKER_FONT_SIZE: 'nodeterm_docker_font_size',
  DOCKER_THEME: 'localDockerTerminalTheme'
};

const CURSOR_STYLES = [
  { id: 'bar', label: 'Barra' },
  { id: 'block', label: 'Bloque' },
  { id: 'underline', label: 'Subrayado' }
];

const SCROLLBACK_OPTIONS = [
  { label: '1.000 líneas', value: 1000 },
  { label: '2.000 líneas', value: 2000 },
  { label: '5.000 líneas', value: 5000 },
  { label: '10.000 líneas', value: 10000 },
  { label: '20.000 líneas', value: 20000 },
  { label: '50.000 líneas (alto consumo)', value: 50000 },
  { label: '100.000 líneas (alto consumo)', value: 100000 },
  { label: '200.000 líneas (alto consumo)', value: 200000 }
];

const TERMINAL_TYPES = [
  { id: 'ssh', name: 'SSH', icon: 'Server' },
  { id: 'powershell', name: 'PowerShell', icon: 'SquareTerminal' },
  { id: 'linux', name: 'Linux / WSL', icon: 'Terminal' },
  { id: 'docker', name: 'Docker', icon: 'HardDrive' }
];

const PREVIEW_CONTENT = {
  ssh: {
    prompt: 'user@host:~$',
    cmd: 'ls -la',
    out: [
      'total 24',
      'drwxr-xr-x  3 user user 4096 Nov 27 .',
      'drwxr-xr-x 18 user user 4096 Nov 26 ..',
      '-rw-r--r--  1 user user  220 Nov 27 .bashrc'
    ]
  },
  powershell: {
    prompt: 'PS C:\\Users\\admin>',
    cmd: 'Get-Process | Select -First 3',
    out: [
      'Handles  NPM(K)    PM(K)  CPU(s)   Id  ProcessName',
      '-------  ------    -----  ------   --  -----------',
      '    234      12    15432    2.53 1234  nodeterm',
      '    156       8     8234    0.31 5678  pwsh'
    ]
  },
  linux: {
    prompt: 'kalidus@wsl:~$',
    cmd: 'uname -srmo',
    out: [
      'Linux 6.8.0-generic x86_64 GNU/Linux',
      'Shell: zsh 5.9 · UTF-8'
    ]
  },
  docker: {
    prompt: 'root@container:/#',
    cmd: 'docker ps --format "table {{.Names}}\\t{{.Status}}"',
    out: [
      'NAMES          STATUS',
      'nginx-proxy    Up 4 hours',
      'postgres-db    Up 4 hours'
    ]
  }
};

const TerminalSettingsTab = ({
  fontFamily,
  setFontFamily,
  fontSize,
  setFontSize,
  terminalTheme,
  setTerminalTheme,
  availableFonts,
  localFontFamily,
  setLocalFontFamily,
  localFontSize,
  setLocalFontSize,
  localPowerShellTheme,
  setLocalPowerShellTheme,
  localLinuxTerminalTheme,
  setLocalLinuxTerminalTheme,
  localDockerTerminalTheme,
  setLocalDockerTerminalTheme,
  localDockerFontFamily,
  setLocalDockerFontFamily,
  localDockerFontSize,
  setLocalDockerFontSize
}) => {
  const [cursorStyle, setCursorStyle] = useState(
    () => localStorage.getItem(STORAGE_KEYS.CURSOR_STYLE) || 'bar'
  );
  const [cursorBlink, setCursorBlink] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.CURSOR_BLINK);
    return saved !== null ? saved === 'true' : true;
  });
  const [scrollbackLines, setScrollbackLines] = useState(() => getTerminalScrollback());
  const [sshLocalEcho, setSshLocalEcho] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.SSH_LOCAL_ECHO);
    return saved !== null ? saved === 'true' : false;
  });
  const [sshLogHighlight, setSshLogHighlight] = useState(
    () => localStorage.getItem(STORAGE_KEYS.SSH_LOG_HIGHLIGHT) !== 'false'
  );

  const [linuxFontFamily, setLinuxFontFamily] = useState(
    () => localStorage.getItem(STORAGE_KEYS.LINUX_FONT_FAMILY) || localFontFamily || 'Consolas'
  );
  const [linuxFontSize, setLinuxFontSize] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.LINUX_FONT_SIZE);
    return saved ? parseInt(saved, 10) : localFontSize || 14;
  });

  const [activeProfile, setActiveProfile] = useState('ssh');

  useEffect(() => {
    if (!localStorage.getItem(STORAGE_KEYS.SCROLLBACK_LINES)) {
      localStorage.setItem(STORAGE_KEYS.SCROLLBACK_LINES, String(DEFAULT_SCROLLBACK_LINES));
    }
    import('../styles/fonts.css').catch(() => {});
  }, []);

  const terminalThemeOptions = useMemo(
    () => Object.keys(themes).map((name) => ({ label: name, value: name })),
    []
  );

  const handleCursorStyleChange = useCallback((style) => {
    setCursorStyle(style);
    localStorage.setItem(STORAGE_KEYS.CURSOR_STYLE, style);
    window.dispatchEvent(new CustomEvent('terminal-settings-changed', { detail: { cursorStyle: style } }));
    notifySettingSaved();
  }, []);

  const handleCursorBlinkChange = useCallback((value) => {
    setCursorBlink(value);
    localStorage.setItem(STORAGE_KEYS.CURSOR_BLINK, value.toString());
    window.dispatchEvent(new CustomEvent('terminal-settings-changed', { detail: { cursorBlink: value } }));
    notifySettingSaved();
  }, []);

  const handleScrollbackChange = useCallback((val) => {
    let parsed = typeof val === 'string' ? parseInt(val.replace(/[.,]/g, ''), 10) : val;
    setScrollbackLines(parsed);
    if (!isNaN(parsed) && parsed >= 1000 && parsed <= 200000) {
      localStorage.setItem(STORAGE_KEYS.SCROLLBACK_LINES, parsed.toString());
      window.dispatchEvent(new CustomEvent('terminal-settings-changed', { detail: { scrollback: parsed } }));
      notifySettingSaved();
    }
  }, []);

  const handleScrollbackBlur = useCallback(() => {
    let finalVal = scrollbackLines;
    if (isNaN(finalVal) || finalVal < 1000) finalVal = 1000;
    else if (finalVal > 200000) finalVal = 200000;
    setScrollbackLines(finalVal);
    localStorage.setItem(STORAGE_KEYS.SCROLLBACK_LINES, finalVal.toString());
    window.dispatchEvent(new CustomEvent('terminal-settings-changed', { detail: { scrollback: finalVal } }));
  }, [scrollbackLines]);

  const handleSshLocalEchoChange = useCallback((value) => {
    setSshLocalEcho(value);
    localStorage.setItem(STORAGE_KEYS.SSH_LOCAL_ECHO, value.toString());
    window.dispatchEvent(new CustomEvent('terminal-settings-changed', { detail: { sshLocalEcho: value } }));
    notifySettingSaved();
  }, []);

  const handleSshLogHighlightChange = useCallback((value) => {
    setSshLogHighlight(value);
    localStorage.setItem(STORAGE_KEYS.SSH_LOG_HIGHLIGHT, value.toString());
    window.dispatchEvent(new CustomEvent('terminal-settings-changed', { detail: { sshLogHighlight: value } }));
    notifySettingSaved();
  }, []);

  const getFontForType = useCallback((type) => {
    switch (type) {
      case 'ssh': return fontFamily || 'Consolas';
      case 'powershell': return localFontFamily || 'Consolas';
      case 'linux': return linuxFontFamily || 'Consolas';
      case 'docker': return localDockerFontFamily || 'Consolas';
      default: return 'Consolas';
    }
  }, [fontFamily, localFontFamily, linuxFontFamily, localDockerFontFamily]);

  const getFontSizeForType = useCallback((type) => {
    switch (type) {
      case 'ssh': return fontSize || 14;
      case 'powershell': return localFontSize || 14;
      case 'linux': return linuxFontSize || 14;
      case 'docker': return localDockerFontSize || 14;
      default: return 14;
    }
  }, [fontSize, localFontSize, linuxFontSize, localDockerFontSize]);

  const getThemeForType = useCallback((type) => {
    switch (type) {
      case 'ssh': return terminalTheme?.name || 'Default Dark';
      case 'powershell': return localPowerShellTheme || 'Default Dark';
      case 'linux': return localLinuxTerminalTheme || 'Default Dark';
      case 'docker': return localDockerTerminalTheme || 'Default Dark';
      default: return 'Default Dark';
    }
  }, [terminalTheme, localPowerShellTheme, localLinuxTerminalTheme, localDockerTerminalTheme]);

  const publishStorageChange = (key, value) => {
    window.dispatchEvent(new CustomEvent('localStorageChange', { detail: { key, value } }));
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }));
  };

  const handleFontChange = useCallback((type, font) => {
    switch (type) {
      case 'ssh':
        setFontFamily?.(font);
        break;
      case 'powershell':
        setLocalFontFamily?.(font);
        localStorage.setItem(STORAGE_KEYS.POWERSHELL_FONT_FAMILY, font);
        break;
      case 'linux':
        setLinuxFontFamily(font);
        localStorage.setItem(STORAGE_KEYS.LINUX_FONT_FAMILY, font);
        break;
      case 'docker':
        setLocalDockerFontFamily?.(font);
        localStorage.setItem(STORAGE_KEYS.DOCKER_FONT_FAMILY, font);
        publishStorageChange(STORAGE_KEYS.DOCKER_FONT_FAMILY, font);
        break;
      default: break;
    }
    notifySettingSaved();
  }, [setFontFamily, setLocalFontFamily, setLocalDockerFontFamily]);

  const handleFontSizeChange = useCallback((type, size) => {
    if (size < 8 || size > 32) return;
    switch (type) {
      case 'ssh':
        setFontSize?.(size);
        break;
      case 'powershell':
        setLocalFontSize?.(size);
        localStorage.setItem(STORAGE_KEYS.POWERSHELL_FONT_SIZE, size.toString());
        break;
      case 'linux':
        setLinuxFontSize(size);
        localStorage.setItem(STORAGE_KEYS.LINUX_FONT_SIZE, size.toString());
        break;
      case 'docker':
        setLocalDockerFontSize?.(size);
        localStorage.setItem(STORAGE_KEYS.DOCKER_FONT_SIZE, size.toString());
        publishStorageChange(STORAGE_KEYS.DOCKER_FONT_SIZE, size.toString());
        break;
      default: break;
    }
  }, [setFontSize, setLocalFontSize, setLocalDockerFontSize]);

  const handleThemeChange = useCallback((type, themeName) => {
    const selected = themes[themeName];
    if (!selected) return;
    switch (type) {
      case 'ssh':
        setTerminalTheme?.(selected);
        break;
      case 'powershell':
        setLocalPowerShellTheme?.(themeName);
        localStorage.setItem(STORAGE_KEYS.POWERSHELL_THEME, themeName);
        publishStorageChange(STORAGE_KEYS.POWERSHELL_THEME, themeName);
        break;
      case 'linux':
        setLocalLinuxTerminalTheme?.(themeName);
        localStorage.setItem(STORAGE_KEYS.LINUX_THEME, themeName);
        publishStorageChange(STORAGE_KEYS.LINUX_THEME, themeName);
        break;
      case 'docker':
        setLocalDockerTerminalTheme?.(themeName);
        localStorage.setItem(STORAGE_KEYS.DOCKER_THEME, themeName);
        publishStorageChange(STORAGE_KEYS.DOCKER_THEME, themeName);
        break;
      default: break;
    }
    notifySettingSaved();
  }, [setTerminalTheme, setLocalPowerShellTheme, setLocalLinuxTerminalTheme, setLocalDockerTerminalTheme]);

  const activeThemeName = getThemeForType(activeProfile);
  const previewPalette = themes[activeThemeName]?.theme || themes['Default Dark'].theme;
  const previewContent = PREVIEW_CONTENT[activeProfile] || PREVIEW_CONTENT.ssh;
  const currentFont = getFontForType(activeProfile);
  const currentFontSize = getFontSizeForType(activeProfile);

  return (
    <SettingsPage
      title="Terminal"
      description="Configura el cursor, el historial y la apariencia tipográfica de cada entorno de terminal."
    >
      <SettingsSection title="Perfiles por entorno">
        <div className="nt-catalog-toolbar">
          <div className="nt-segmented" role="tablist" aria-label="Tipo de terminal">
            {TERMINAL_TYPES.map((type) => (
              <button
                key={type.id}
                type="button"
                role="tab"
                aria-selected={activeProfile === type.id}
                className={`nt-segmented__btn ${activeProfile === type.id ? 'is-active' : ''}`}
                onClick={() => setActiveProfile(type.id)}
              >
                <Icon name={type.icon} size={14} />
                <span>{type.name}</span>
              </button>
            ))}
          </div>
          <span style={{ fontSize: 'var(--nt-text-xs)', color: 'var(--nt-color-text-subtle)', fontFamily: 'var(--nt-font-mono)' }}>
            {activeThemeName} · {currentFont} {currentFontSize}px
          </span>
        </div>

        <div className="nt-settings-preview">
          <div
            className="nt-term-preview"
            style={{
              background: previewPalette.background,
              fontFamily: resolveTerminalFontFamily(`"${currentFont}", monospace`),
              fontSize: `${currentFontSize}px`
            }}
          >
            <div className="nt-term-preview__line">
              <span style={{ color: previewPalette.green || '#22c55e' }}>{previewContent.prompt}</span>
              <span style={{ color: previewPalette.foreground }}> {previewContent.cmd}</span>
            </div>
            {previewContent.out.map((line, idx) => (
              <div key={idx} className="nt-term-preview__line">
                <span style={{ color: previewPalette.foreground, opacity: 0.86 }}>{line}</span>
              </div>
            ))}
            <div className="nt-term-preview__line">
              <span style={{ color: previewPalette.green || '#22c55e' }}>{previewContent.prompt}</span>
              <span
                className="nt-term-preview__cursor"
                style={{
                  background: previewPalette.cursor || previewPalette.foreground,
                  width: cursorStyle === 'bar' ? '2px' : '9px',
                  height: cursorStyle === 'underline' ? '2px' : `${Math.round(currentFontSize * 1.15)}px`,
                  marginTop: cursorStyle === 'underline' ? `${Math.round(currentFontSize * 0.9)}px` : '0',
                  animation: cursorBlink ? 'nt-cursor-blink 1s step-end infinite' : 'none'
                }}
              />
            </div>
          </div>
        </div>

        <SettingRow
          icon="Palette"
          label={`Esquema de color (${TERMINAL_TYPES.find(t => t.id === activeProfile)?.name})`}
          description="Paleta ANSI y colores de fondo/texto aplicados a este tipo de sesión."
          control={
            <Dropdown
              value={activeThemeName}
              options={terminalThemeOptions}
              onChange={(e) => handleThemeChange(activeProfile, e.value)}
              style={{ minWidth: '220px' }}
              itemTemplate={(opt) => {
                const pal = themes[opt.value]?.theme;
                return (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {pal ? (
                      <span
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: 4,
                          background: pal.background,
                          border: `2px solid ${pal.green || pal.foreground || '#888'}`,
                          flexShrink: 0
                        }}
                      />
                    ) : null}
                    <span>{opt.label}</span>
                  </span>
                );
              }}
            />
          }
        />

        <SettingRow
          icon="Code"
          label="Familia tipográfica"
          description="Fuente monoespaciada utilizada para renderizar los caracteres del terminal."
          control={
            <Dropdown
              value={currentFont}
              options={availableFonts || ['Consolas', 'JetBrains Mono', 'Fira Code', 'Cascadia Code']}
              onChange={(e) => handleFontChange(activeProfile, e.value)}
              style={{ minWidth: '220px' }}
              itemTemplate={(opt) => {
                const val = opt?.value || opt;
                const lbl = opt?.label || opt;
                return <span style={{ fontFamily: `"${val}", monospace` }}>{lbl}</span>;
              }}
            />
          }
        />

        <SettingRow
          icon="SlidersHorizontal"
          label={`Tamaño de fuente: ${currentFontSize}px`}
          description="Ajusta la escala del texto entre 8px y 32px para este entorno."
          modified={currentFontSize !== 14}
          onReset={() => {
            handleFontSizeChange(activeProfile, 14);
            notifySettingSaved();
          }}
        >
          <Slider
            value={currentFontSize}
            onChange={(e) => handleFontSizeChange(activeProfile, e.value)}
            onSlideEnd={() => notifySettingSaved()}
            min={8}
            max={32}
            step={1}
            style={{ width: '100%' }}
          />
        </SettingRow>
      </SettingsSection>

      <SettingsSection title="Comportamiento global">
        <SettingRow
          icon="Terminal"
          label="Forma del cursor"
          description="Aspecto visual del cursor en todas las sesiones interactivas."
          modified={cursorStyle !== 'bar'}
          onReset={() => handleCursorStyleChange('bar')}
          control={
            <div className="nt-segmented">
              {CURSOR_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`nt-segmented__btn ${cursorStyle === s.id ? 'is-active' : ''}`}
                  onClick={() => handleCursorStyleChange(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          }
        />

        <SettingRow
          icon="Sparkles"
          label="Parpadeo del cursor"
          description="Anima el cursor cuando la ventana del terminal tiene el foco."
          modified={cursorBlink !== true}
          onReset={() => handleCursorBlinkChange(true)}
          onRowClick={() => handleCursorBlinkChange(!cursorBlink)}
          control={<Toggle checked={cursorBlink} onChange={handleCursorBlinkChange} />}
        />

        <SettingRow
          icon="History"
          label="Líneas de historial (scrollback)"
          description="Cantidad máxima de líneas conservadas en memoria por pestaña (valores muy altos usan más RAM)."
          modified={scrollbackLines !== DEFAULT_SCROLLBACK_LINES}
          onReset={() => handleScrollbackChange(DEFAULT_SCROLLBACK_LINES)}
          control={
            <Dropdown
              value={scrollbackLines}
              options={SCROLLBACK_OPTIONS}
              onChange={(e) => handleScrollbackChange(e.value)}
              onBlur={handleScrollbackBlur}
              editable
              placeholder={String(DEFAULT_SCROLLBACK_LINES)}
              style={{ width: '210px' }}
            />
          }
        />

        <SettingRow
          icon="Activity"
          label="Eco local en SSH"
          description="Pinta la tecla al instante y quita el eco remoto coincidente (WAN). Se desactiva solo en contraseña, TUI (vim/htop) y Antigravity pensando."
          modified={sshLocalEcho !== false}
          onReset={() => handleSshLocalEchoChange(false)}
          onRowClick={() => handleSshLocalEchoChange(!sshLocalEcho)}
          control={<Toggle checked={sshLocalEcho} onChange={handleSshLocalEchoChange} />}
        />

        <SettingRow
          icon="Eye"
          label="Resaltado automático de logs"
          description="Colorea niveles WARN/ERROR, direcciones IP y marcas de tiempo sin alterar programas TUI como vim o htop."
          modified={sshLogHighlight !== true}
          onReset={() => handleSshLogHighlightChange(true)}
          onRowClick={() => handleSshLogHighlightChange(!sshLogHighlight)}
          control={<Toggle checked={sshLogHighlight} onChange={handleSshLogHighlightChange} />}
        />
      </SettingsSection>
    </SettingsPage>
  );
};

export default TerminalSettingsTab;
