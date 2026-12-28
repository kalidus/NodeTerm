/**
 * Claves de localStorage sincronizadas entre instancias (app-data.json compartido).
 * Usado por main (appdata-handlers) y renderer (LocalStorageSyncService).
 */
const SYNC_KEYS = [
  // Conexiones encriptadas
  'connections_encrypted',
  'passwords_encrypted',
  'nodeterm_secure_sessions',

  // Historial y favoritos
  'nodeterm_connection_history',
  'nodeterm_favorite_connections',

  // Árbol en claro (basicapp2_tree_data): NO sincronizar — con vault vive en sidecars;
  // sin vault queda solo en localStorage de la instancia.

  // Configuración de sincronización
  'nodeterm_sync_config',

  // Temas y configuración visual
  'ui_theme',
  'ui_layout',
  'nodeterm_tree_theme',
  'sidebarSectionAppearance',
  'nodeterm_active_preset',
  'titlebar_color_mode',
  'custom_titlebar_color',
  'use_primary_colors_titlebar',
  'basicapp_statusbar_theme',
  'basicapp_terminal_theme',
  'iconTheme',
  'iconThemeSidebar',
  'sessionActionIconTheme',
  'iconThemeColorMode',
  'iconThemeColor',
  'iconThemeSidebarColorMode',
  'iconThemeSidebarColor',
  'sessionActionIconColorMode',
  'sessionActionIconColor',
  'nodeterm_tab_theme',
  'nodeterm_tab_layout',
  'nodeterm_groups_inline',
  'nodeterm_expanded_keys',
  'uiFont',
  'uiFontSize',
  'explorerFont',
  'explorerFontSize',
  'explorerColorTheme',
  'sidebarFont',
  'sidebarFontSize',
  'uiFontColor',
  'sidebarFontColor',
  'sidebarFontColorSource',
  'iconSize',
  'folderIconSize',
  'connectionIconSize',
  'nodeterm_interactive_icon',

  // Fuentes y terminal
  'basicapp_font_family',
  'basicapp_font_size',
  'basicapp_terminal_font_family',
  'basicapp_terminal_font_size',
  'basicapp_statusbar_height',
  'basicapp_statusbar_layout',
  'basicapp_local_terminal_font_family',
  'basicapp_local_terminal_font_size',
  'basicapp_local_powershell_theme',
  'basicapp_local_linux_terminal_theme',
  'localPowerShellTheme',
  'localLinuxTerminalTheme',

  // Grupos de favoritos
  'nodeterm_favorite_groups',
  'nodeterm_favorite_group_assignments',
  'nodeterm_favorite_member_order',
  'nodeterm_filter_config',

  // Terminales Docker/Linux
  'localDockerTerminalTheme',
  'nodeterm_docker_font_family',
  'nodeterm_docker_font_size',
  'nodeterm_linux_font_family',
  'nodeterm_linux_font_size',

  // Auth y configuración de sesión (la clave maestra NUNCA se sincroniza en plano)
  'nodeterm_remember_password',
  'nodeterm_unlock_style',

  // Configuración general y UI
  'lock_home_button',
  'home_tab_icon',
  'sidebar_start_collapsed',
  'nodeterm_main_frame_header_start_collapsed',
  'nodeterm_connection_search_shortcut',
  'nodeterm_default_local_terminal',
  'nodeterm_ui_anim_speed',
  'nodeterm_language',
  'nodeterm_guacd_preferred_method',
  'rdp_freeze_timeout_ms',
  'update_auto_check',
  'update_channel',

  // Auditoría
  'audit_auto_recording',
  'audit_recording_quality',
  'audit_encrypt_recordings',
  'audit_auto_cleanup',
  'audit_retention_days',
  'audit_max_storage_size',
  'audit_cleanup_on_startup',
  'audit_cleanup_frequency',

  // HomeTab
  'homeTab_localTerminalVisible',
  'homeTab_localTerminalTabsVisible',
  'homeTab_localTerminalWorkspace',
  'homeTab_statusBarVisible',
  'homeTab_cardVisible',
  'homeTab_rightColumnVisible',
  'homeTab_rightColumnCollapsed',
  'homeTab_rightColumn_sections',
  'homeTab_hideNonTerminalHeaders',
  'nodeterm_home_dock_pins',
  'nodeterm_home_jump_pins',
  'nodeterm_launcher_action_pins',
  'nodeterm_home_panels_layout',
  'nodeterm_home_user_presets',
  'nodeterm_home_monitor_layouts',
  'homeTabFont',
  'homeTabFontSize',
  'homeTab_wallpaper',
  'actionBarIconTheme',
  'nodeterm_terminal_opacity',
  'nodeterm_home_backdrop_blur',
  'nodeterm_terminal_frame_style',
  'nodeterm_home_frame_style',
  'nodeterm_minimal_mode',

  // RDP/Guacamole
  'rdp_idle_timeout_minutes',
  'rdp_session_activity_minutes',
  'rdp_resize_debounce_ms',
  'rdp_resize_ack_timeout_ms',
  'rdp_guacd_inactivity_ms',

  // Clientes IA (Docker/CLI)
  'ai_clients_enabled',

  // Notas / documentos
  'documents_encrypted',
  'documentManagerNodes',
  'documents_expanded_keys',
  'passwords_expanded_keys',

  // Herramientas de red y auditorías guardadas (Wake on LAN, escaneos, historial, CVSS)
  'nodeterm_wol_devices',
  'nodeterm_saved_network_scans',
  'nodeterm_network_tools_history',
  'nodeterm_cvss_templates_v1',
  'nodeterm_cvss_history_v1',
  'nodeterm_tools_recent',

  // Multi-vault (flag + visibles; necesario en instancias secundarias con LS vacío)
  'nodeterm_experimental_multi_vault',
  'nodeterm_visible_connection_vaults',
  'nodeterm_active_connection_vault'
];

/** Mismas claves que deben ir en el backup .nodeterm y en Nextcloud (nodeterm-tools.json). */
const TOOL_BACKUP_KEYS = [
  'nodeterm_wol_devices',
  'nodeterm_saved_network_scans',
  'nodeterm_network_tools_history',
  'nodeterm_cvss_templates_v1',
  'nodeterm_cvss_history_v1',
  'nodeterm_tools_recent'
];

module.exports = { SYNC_KEYS, TOOL_BACKUP_KEYS };
