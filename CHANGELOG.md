# Changelog

Todos los cambios notables de este proyecto serán documentados en este archivo.

El formato está basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.0.0/),
y este proyecto adhiere a [Semantic Versioning](https://semver.org/spec/v2.0.0.html).


## [Unreleased]

### UI
- La letra, los iconos y la vista previa de la barra de estado escalan con la altura elegida.

### Dependencias y runtime
- Electron 45.8.0 (Chromium 156) en lugar de Electron 40, ya sin soporte. Se fija 45.8.0 porque 45.8.1 y 45.8.2 cierran el renderer con SIGTRAP al combinar `content-visibility` y container queries.
- electron-builder 26.18.1, electron-updater 6.8.11 y rebuild nativo alineado con Electron 45.
- better-sqlite3 13 (N-API) para poder cargar el addon en Electron 45.
- Override de `node-abi` 4.45 para recompilar nativos contra Electron 45.
- Portapapeles del proceso principal adaptado a la API asíncrona de Electron 44+.
- Parches de seguridad y minors compatibles (DOMPurify, ws, systeminformation, TipTap, React 19.3, etc.).
- `react-icons` se mantiene en 5.6.0: 5.7 elimina `SiOpenai`.
- `engines.node` admite Node 24 y 26; CI y `.nvmrc` siguen en Node 24.
- `safeStorage` del proceso principal usa las APIs asíncronas de Electron 45, con migración de secretos antiguos en KWallet.
- En KWallet se conserva el ciphertext síncrono de `safeStorage` para que NodeTerm 1.8.3 siga desbloqueando el vault sin pedir la clave.
- Limpieza de avisos de arranque: iconos Font Awesome inexistentes, `console-message` y doble start de MCP.
- `tar` 8.2.1 para el import Joplin y el empaquetado; el aviso high de tar 7 queda cerrado. El rebuild nativo usa `node-gyp` 13.2.0, compatible con tar 8.
- El import Joplin rechaza enlaces simbólicos y hard links dentro del `.jex`.
- Overrides de build para cerrar el `npm audit` completo: `css-what` 8.1, `css-select` 7, `htmlparser2` 12, `domutils` 4.1.2 y `minimatch` 11.0.26 donde el rango era 9 o 10.

## [1.8.3] - 2026-12-25

### UI y sistema de diseño
- Sistema de tokens `--nt-*`, iconos Lucide y rediseño de las sidebars de ajustes y herramientas.
- Primitivas de ajustes; migración de 14 páginas y eliminación de CSS heredado.
- Selectores de temas, terminal, barra de estado y usuarios unificados.
- Shell, barra de estado, diálogos, estados vacíos y accesibilidad refinados.
- El botón de TitleBar muestra u oculta la barra de pestañas.
- Color de letra global en Tipografía de Interfaz.
- Radios de menús y diálogos alineados al estilo activo; menús contextuales ya no se cortan por abajo.
- Botones de diálogo unificados y aviso de salida al cerrar con sesiones abiertas.
- Calculador CVSS alineado al tema oscuro de la UI.

### Sidebar y favoritos
- Rail colapsado unificado como activity bar; acento del tema en el estado activo.
- Botón conectar en las filas del árbol; búsqueda rápida de conexiones.
- Duplicar conexiones en carpeta principal, raíz o subcarpetas.
- Crear carpetas y editar iconos en un solo diálogo.
- Favoritos: iconos de carpeta, badges, smart folders, lanzar grupo, acciones al hover y drop en el rail.
- Tema de árbol Protocolos con badges, guías curvas y conectores unificados.
- Ajuste para no saltar al explorador remoto al conectar por SSH.
- Rango de redimensionado más amplio; el ancho se reclampa al salir de fullscreen.

### Contraseñas y Home
- Preview de color, portapapeles inteligente, generador Diceware, historial y auditoría de salud del vault.
- Ficha de detalle centrada; la lista ya no se abre sola.
- Doble clic abre la pestaña de contraseña aunque Home esté activa.
- Arrastre fluido de paneles; pestañas nuevas a la derecha de la activa.

### Notas
- Abrir notas en pestaña y acción desde Home.
- Copiar formato tipo pincel en el editor.
- El pegado hereda el color del tema; la IA respeta los apartados.
- Las notas rápidas de la TitleBar se insertan en el grupo anidado.

### SSH y terminal
- Eco local predictivo con reconciliación del remoto; tecleo más instantáneo en LAN.
- Caret estable en sesiones SSH y en TUIs de Antigravity, sin estrobo ni flash al Enter.
- El completado con Tab ya no solapa letras.
- Atlas WebGL se sana al reactivar pestañas keepWarm.

### RDP
- Progressive más fluido a 4K y selector Moderno / Progressive / Clásico.
- Menos lag de arrastre Progressive, blit atómico al EndFrame y menos tearing.

### Herramientas, red y forense
- Catálogo de herramientas como índice a ancho completo.
- Network tools: UI unificada, ejecución y opciones avanzadas (incluida Conectividad).
- El análisis forense se abre en el hub como el resto de herramientas.
- Status bar: preferir IPv4 y uptime en una sola unidad.

### Wallix, sync y presets
- Persistencia de ediciones en conexiones Wallix importadas.
- Refresh: prune de conexiones borradas, actualización de duplicados, contraseñas y `rdpClientType`.
- Backups de Nextcloud y `.nodeterm` incluyen herramientas y forense.
- Preset Nord alineado a la apariencia actual; Pro Ocean usa layout de pestañas minimal.

### Rendimiento
- Panel de apariencia y sesiones embebidas fuera del primer paint.
- Menos UI muerta y dependencias lazy fuera del bundle inicial.

## [1.8.2] - 2026-11-27

### Vaults
- Bloquear y desbloquear cualquier vault desde el selector de la TitleBar.
- Vaults adicionales activos por defecto; alerta en TitleBar; launcher de sidebar minimizada.
- «Gestionar vaults» abre Seguridad > Vaults.

### Home, desbloqueo y primer arranque
- Primer arranque limpio: flujo de clave maestra, terminal minimizado y sidebar colapsada.
- Desbloqueo no bloqueante en panel Home a pantalla completa (sidebar cifrada hasta unlock; terminal y pestañas usables).
- Wipe completo del vault (sidecars + blobs) y creación de clave en Home sin bloquear la UI.
- Panel de desbloqueo alineado al tema UI; chip ENCRYPTED más discreto y foco del campo sin outline violeta.

### Linux y terminal local
- Empaquetar `pty.node` en AppImage; no tratar perfiles Ubuntu sincronizados como WSL fuera de Windows.
- Rebuild de `node-pty` para Electron en postinstall; no cargar WSL fuera de win32.
- Detach de pestañas al salir del viewport en Wayland (drag HTML5).

### SSH
- Crear el directorio de `known_hosts` en el primer contacto (evita Host denied por ENOENT).

### CI
- GitHub Actions actualizado a runtimes Node 24 (actions v7).

## [1.8.1] - 2026-11-22

### Instalador más ligero (Windows)
- Causa del Setup 1.8.0 (~176 MB): se empaquetaba `dist/win-unpacked` dentro del asar + basura nativa `node-pty/build`.
- Filtro de `dist/` sin unpacked/artefactos; excluidos build nativos y deps ya en webpack; compresión `maximum`; prune en CI.
- Setup medido con Cygwin LITE: **~97 MB** (vs ~88 MB en 1.7.9 sin Cygwin / ~176 MB en 1.8.0).
- CSS unlock/splash fuera del critical path; previews unlock recomprimidas.

### Cygwin LITE embebido (Windows)
- Runtime LITE (bash, coreutils, ssh, curl) vuelve al instalador Windows (~36 MB en disco, ~16 MB comprimido).
- Activado por defecto; sin descarga para uso básico.
- Apps > Cygwin permite ampliar a Medium/Full en AppData (prioridad sobre el embebido).
- Generar antes de `npm run dist`: `npm run cygwin:portable`.

### Pestañas en ventana aparte
- Arrastrar pestañas a una ventana separada sin matar la sesión (SSH, shell, RDP/VNC).
- Scrollback y sesión vivos al desacoplar; reattach a la ventana principal sin ventanas extra.
- Status bar, layout y foco preservados; cursor de mover al arrastrar fuera/reattach.
- Menos coste residual al desacoplar; title bar de ventanas detach limpia.

### Notas — vista Cuaderno
- Vista Cuaderno con secciones y páginas al estilo OneNote.
- Selector de libretas/vaults, divisor y tipografía más compacta.
- Botón de nota rápida en la TitleBar.

### TitleBar, layouts y apariencia
- Menú estilo “Customize Layout”: vistas, vaults y estilos desde la TitleBar.
- Shell rápida y buscador centrado en la TitleBar.
- Layout Unified Compacto con title bar densa; vistas reorganizadas al estilo Cursor.
- Pro Ocean por defecto con Victor Mono; catálogo de presets/tipografía ampliado.
- Menús contextuales unificados (glassmorphism, iconos semánticos).
- Sidebar: ancho en píxeles, IconRail, drag izquierdo y auto-colapso en fullscreen.

### Vaults
- Selector de vaults en la TitleBar; iconografía tipo Termius.
- Importaciones con vault destino; menos tono “experimental” en ajustes.
- Fixes: wipe del Principal, persistencia Wallix, sync multi-instancia, hijos en vault-root.

### RDP (IronRDP)
- Negociación H.264 alineada a mstsc; gráficos unificados Moderno/Clásico.
- Modo rellenar pantalla y selector de escala en sesión.
- Sesiones vivas en inactividad; puntero KRDP alineado al conectar.

### Marca y herramientas
- Terminal embebida y pestaña etiquetadas como NodeTerm (antes Cygwin en UI).
- CVSS: CVE lookup y panel de auditoría más legibles; scroll del calculador.

### Rendimiento y estabilidad
- Linux/Wayland: cambio de pestaña casi instantáneo.
- Arranque: no recrear `~/.nodeterm` ni repetir migración en cada inicio.
- Ajustes MCP: layout y scroll de la pestaña de integraciones.

## [1.8.0] - 2026-11-10

### Vaults independientes
- **Selector tipo Termius**: Vaults de conexiones independientes y experimentales; varios visibles a la vez con arrastre entre raíces.
- **Alcance**: Vaults independientes también para contraseñas y documentos; menú temático con lock/rename (incluye Principal).
- **Favoritos**: Ocultar favoritos de vaults no visibles o bloqueados.

### SSH post-cuántico y explorador remoto
- **KEX PQC**: Handshake híbrido automático ML-KEM-768/sntrup761 con modo de compatibilidad legacy; corrección Keccak para OpenSSH/Dropbear.
- **Robustez SSH**: Fallback automático a handshake legacy, prioridad de tipos en known_hosts y chequeo del agent en Windows; evitar corrupción UTF-8 en shells pooled.
- **tmux**: Sesiones persistentes opcionales en SSH directo.
- **Explorador remoto**: Toggle en sidebar, ruta editable, iconos del tema, subida por arrastre, home vía SFTP `realPath` (estilo WinSCP) y listado SFTP (evita fish/CachyOS vacío).

### Apariencia, layouts y temas
- **Unlock**: Temas de pantalla de desbloqueo con previews fotográficos alineados al estilo elegido.
- **Layouts**: Islas, Dock, Tablero y Studio; picker de layout restaurado en la TitleBar; estilos clásicos primero.
- **Sidebars**: Layouts alternativos para conexiones, notas y vault; temas de árbol por sección (Circuito, Terminal, packs VS Code / Ghost / Futurist).
- **Quick Panel**: Pestañas Frames, Presets, Tipografía, General y Seguridad; ocho perfiles de color; marco del terminal aplicable a la title bar.
- **Tabs**: Estilo Termius con grupos segmentados; grupos integrables en una sola línea de barra.
- **Chrome**: Ocultar title bar desde chrome; restaurar title/tab bar con un clic cuando el chrome queda oculto; sidebar solo se oculta del todo desde TitleBar.

### Library, Home y herramientas
- **Library**: Notas convertidas en biblioteca personal on-site; menú unificado de alta y viewers Nextcloud.
- **Home**: Panel de grabaciones recientes para replay rápido; estilo de marco independiente en paneles; reloj/clima redimensionable.
- **Búsqueda**: TitleBar indexa conexiones, contraseñas y notas.
- **DFIR**: Triage forense para Linux, Windows, hosts locales y de red.
- **Network tools**: Catálogo reorganizado con herramientas agrupadas.
- **Backup**: Exportar vaults a elección y sincronizar extras en Nextcloud.

### Terminal y splits
- **Password mode**: Bloquea broadcast y grabación inseguros.
- **Búsqueda**: Scrollback embebido con Ctrl+F.
- **Splits**: Hasta 8 paneles, splits de terminal local; broadcast solo entre miembros y controles de foco.

### RDP, GPU y Linux
- **RDP**: RemoteFX Progressive por defecto, selector dinámico de codec; pipeline GPU/H.264 (FIFO damage, present/ACK, blit directo); menos lag en teclado/terminales.
- **Linux**: VA-API, buffers DRM/Wayland, selección de GPU discreta/PRIME; Vulkan desactivado en Wayland para evitar errores de surface; arranque sin freeze inicial.

### Seguridad, rendimiento y fixes
- **PQC vault**: Migración automática de vaults/notas locales a KDF post-cuántico; cifrado de backups `.nodeterm` reforzado; sidecars NTV2 para salt-32.
- **Telemetría local**: Opción de desactivarla; muestreo Windows sin PowerShell; stats solo con UI visible.
- **Sidebar**: Carpetas de cualquier árbol como favoritas; ruta remota predeterminada; rail de Conexiones vuelve al árbol al colapsar.
- **Estabilidad**: Updater IPC antes del renderer; modo minimalista Esc / Ctrl+Shift+M; tipografía de status bar alineada al terminal.

## [1.7.9] - 2026-10-25

### Seguridad
- **Hardening Phases 1–3**: IPC, Guacamole, secretos SSH, webviews, SSRF, Joplin/notas, grabaciones, vault, Docker loopback, MCP y TLS.
- **Master key**: Restaurar auto-unlock tras la rotura por preload sandboxed.

### Arranque y vault
- **Cold/warm start**: CSS diferido, chunks lazy de iconos/temas, Dialogs y sidebars on-demand; sync del vault solo si el blob local falta o es mínimo.
- **Vault**: Evitar doble decrypt; no borrar sidecars/localStorage con saves vacíos; historial sync más ligero; menos trabajo IPC en arranques calientes.

### UI
- **Marcos**: Seis variantes synthwave más para bordes de terminal.
- **Actualizaciones**: Icono de update estilo Discord en la TitleBar.

### Fixes y CI
- **MCP**: Auto-start del API server al boot si está habilitado.
- **Antigravity**: Evitar frames TUI rotos al hacer scroll a mitad de respuesta.
- **Cygwin**: Omitir cleanup ruidoso al salir sin sesiones.
- **Historial**: Alinear tests con omisión/redacción de secretos.
- **CI**: Tests unit/RDP/VNC en `main` antes de releases.

## [1.7.8] - 2026-10-23

### Home y paneles flotantes
- **Paneles cyber**: Vault, detalle de conexion, notas y herramientas de red como paneles flotantes desde Home/sidebar.
- **Sesiones embebidas**: Abrir sesiones desde el detalle de conexion; acciones ir/cerrar; barras de estado SSH y tipografia ajustada.
- **Notas in-panel**: Edicion desde la vista previa cyber; TipTap estilo Joplin con negrita/cursiva fiables.
- **Estabilidad Home**: No duplicar al editar recientes; paneles que permanecen al cambiar sidebar o pestana.

### Apariencia y TitleBar
- **Quick Panel**: Studio visual a dos columnas, secciones mas compactas, colores del tema UI, redimensionable con tamano persistido.
- **Barra de pestanas**: Interruptor para ocultar la barra de sesiones (TitleBar y ajustes).
- **TitleBar**: Chrome estilo Cursor, engranaje de apariencia, modo minimalista mejorado; Home usable en minimalista.
- **Marcos**: Variantes de color synthwave para bordes de ventana.

### Fuentes y tipografia
- **Offline**: Familias UI y mono embebidas; builds de produccion mas ligeros.
- **Nerd Font**: Symbols Nerd Font Mono para iconos de terminal; celdas dobles para no pegar nombres.
- **SSH**: Tema y tipografia unificados en el menu de apariencia del terminal.

### Layouts, apps y UI
- **Layouts**: Mux (multiplexor TTY) y Atelier con superficie compartida.
- **Browser**: Cliente integrado activable/desactivable desde Apps.
- **Dialogos**: AppDialog compartido para tema y layout coherentes.
- **Sidebar**: Hover a ancho completo, menos flicker al expandir, toggler Classic mas compacto.

### RDP IronRDP y clipboard
- **EGFX por defecto**: Sesiones IronRDP con graficos EGFX; anuncio V10.7 sin thin-client.
- **Clipboard**: File-clip CLIPRDR alineado a mstsc en bastion; paste APP tras format-list OK; UX KRdp mas clara.
- **Estabilidad**: Multitransport/clipboard; JoinConfirms WASM en bastion; WASM como binario aparte del glue JS; menos ruido de diagnostico.

### Terminal, SSH y rendimiento
- **Logs**: URLs completas y timestamps de locale en el colorizer; htop tras hibernacion.
- **PTY / AI CLI**: PTYs locales mas robustos; redibujados TUI/AI CLI estables; mount compartido.
- **SSH**: Stats via `/bin/sh` para no romper fish.
- **Rendimiento**: Pausa de pestanas ocultas, pintados mas baratos; perfil GPU mas ligero en Linux.

### Seguridad, limpieza y CI
- **Vault / historial**: Restaurar credenciales RDP/VNC desde favoritos y al reconectar; secretos redactados en historial.
- **Limpieza**: Codigo muerto, deps y CSS/IPC huerfanos retirados.
- **CI**: Extraccion estable de release notes desde CHANGELOG para GitHub Releases.

## [1.7.7] - 2026-10-16

### RDP IronRDP, EGFX y Wallix
- **EGFX opt-in**: Renderizado Enhanced Graphics (H.264/WebGPU, Progressive, audio rdpsnd) con soft-fail a RFX; interruptor unico por conexion.
- **Canales virtuales**: Capa alineada con mstsc por defecto; CS_NET/cliprdr del selector Wallix al baseline; DynVC aislado por sesion.
- **Bastion Wallix**: Cold-start endurecido (Session Probe, hop post-banner, RLE24); sin FIN por flush cliprdr; sin promover selector en el menu.
- **Clipboard CLIPRDR**: Stream de descargas a disco con cancelacion; sync APP/RDP via bastion; limite de texto para no cerrar el WebSocket.
- **Display y HiDPI**: DisplayControl al redimensionar; opcion Ajuste HiDPI para bastion y directo; canvas EGFX 1:1 sin huecos negros.
- **Rendimiento RDP**: Latest-wins/RLE, coalescing WS, backpressure en bridge, cursores remotos; liberacion GPU/workers al ocultar o desconectar.
- **WASM**: IronRDP congelado en `third_party/ironrdp`; precarga en idle; eleccion de cliente RDP al importar/refrescar Wallix.

### HomeTab, launcher y UI
- **Home**: Fondos personalizados, blur/opacidad unificada, widget reloj/fecha/clima (estilo Overdrop), buscador en recientes.
- **Launcher**: Acciones rapidas configurables, selector de terminal por defecto al pulsar +, Notas en el menu.
- **Tabs y favoritos**: Grupos como segunda fila de tabs; subcarpetas anidadas en favoritos; notas reutilizan pestana en foco.
- **Temas**: 8 temas premium de iconos de accion; tamano de letra de interfaz unificado.

### Passwords, vault y seguridad
- **Vault**: Vista detalle Modern Vault; importacion universal CSV de contrasenas.
- **Master key**: Unlock vault-first con reparacion de `security.json`; cifrado con safeStorage y verifier PBKDF2; multi-instancia con sync de safeStorage.
- **Hardening**: Confinamiento navegacion/webviews (H-08), path traversal impresion RDP (H-10), import async (H-09), IP injection (H-15), process kill (H-16/17), clipboard auto-clear 30s (H-12), deps/overrides (H-20), polyfills (H-19).

### Herramientas, SSL y browser
- **SSL Checker**: Score/grado estilo SSL Labs, confianza del certificado, ciphers en uso y export PDF.
- **HTTP Headers**: Resultados compactos, cabeceras reales y informe PDF.
- **Tools**: Historial automatico de escaneos; pestana de herramientas reutilizable como notas.
- **Browser**: Ventana minima sin chrome para enlaces; boton en sidebar.

### Terminal, SSH y arranque
- **Logs**: Resaltado de tokens (email, puerto, git, journalctl) sin romper vim/htop/fish/URLs; enriquecimiento en WSL/PowerShell.
- **Clipboard local**: Copiar/pegar y menu contextual en terminales locales y HomeTab.
- **Startup**: UI sin esperar app-data; telemetria/WSL/IronRDP diferidos al primer frame; menos presion de RAM en PCs justos.
- **IPC**: Micro-batching de terminales; cache O(1) de favoritos; limpieza de listeners/timers huerfanos.

### Build, licencia y apps
- **Linux**: Zsync embebido en AppImage para actualizaciones.
- **Licencia**: De ISC a GPL-3.0 con aviso comercial.
- **Apps**: Gemini CLI retirado; Cygwin/Guacamole no se cargan si estan desactivados.

## [1.7.6] - 2026-09-23

### 🏠 Dashboard HomeTab
- **Cockpit**: widgets, paleta de lanzamiento y panel Acciones (import/export, sync y stats).
- **Paneles flotantes tipo OS**: arrastre, anti-colision, multi-pantalla y terminal fijo.
- **Recientes y favoritos**: busqueda, filtros por protocolo y widget Novedades desde el changelog.

### 🖥️ RDP y VNC nativos
- **IronRDP por defecto**: cliente nativo al crear e importar; Wallix directo/cadena y CyberArk PAM.
- **Portapapeles y sesion**: clipboard cliprdr estable via bastion; la sesion no se corta al redimensionar.
- **VNC nativo**: cliente noVNC con calidad, compresion y reconexion automatica.

### 🎨 UI, temas y editor
- **Marcos y tipografia**: estilo sin marco, temas holograficos/cyberpunk y selector de tamano 8-32.
- **Editor y sidebar**: barra de acciones, copiar contrasena, host Wallix real y menus contextuales estables.

### ⚡ Rendimiento, seguridad y CI
- **Rendimiento**: aceleracion GPU, telemetria reactiva, chunks xterm y explorador en paralelo.
- **Seguridad**: vault, IPC, MCP timing-safe, host SSH, CSP y safeStorage.
- **CI**: SignPath retirado; `npm ci` con legacy-peer-deps para xterm 6.

## [1.7.5] - 2026-08-31

### 🖥️ RDP Nativo HTML5 (IronRDP WASM)
- **Motor 100% Nativo**: Conexión RDP en pestaña web sin dependencias de `guacd`, WSL ni Docker.
- **Bastiones y Wallix**: Soporte para TLS Direct, auto-logon, filtrado de canales y normalización de renderizado.
- **Portapapeles y Archivos**: Sincronización continua de texto/archivos y transferencia bidireccional.
- **Impresora Virtual**: Redirección de impresión remota a archivos PDF locales.
- **Control de Pantalla**: Selector dinámico de resolución, presets rápidos y auto-ajuste.

### 📊 Dashboard de Inicio Modular
- **Paneles Reorganizables**: Grid interactivo drag-and-drop para conexiones, favoritos y telemetría de sistema.
- **Monitor en Tiempo Real**: Visualización de métricas de CPU, RAM, Red y GPU.

### 🥑 Guacamole y Optimizaciones
- **Gestión Limpia**: Desacoplamiento de `guacd` para evitar procesos en segundo plano cuando no está en uso.
- **Rendimiento**: Aceleración gráfica en canvas, soporte mejorado en Wayland/Linux y optimización de pestañas.

## [1.7.4] - 2026-07-31

### Hotfix clipboard (release)
- **Causa**: en el paquete de produccion faltaba `tar`; al cargar `system-handlers` fallaba el `require` de Joplin y no se registraba `clipboard:writeText` (en dev si funcionaba).
- **Clipboard IPC aislado**: nuevo `clipboard-handlers.js` registrado en bootstrap, sin dependencias pesadas.
- **Joplin**: lazy require para no tumbar el arranque de handlers del sistema.
- **Fallback renderer**: si el IPC falla, se usa `navigator.clipboard` / `execCommand`.
- **Dependencia**: `tar` anadido a `dependencies` para import Joplin en builds empaquetados.

## [1.7.3] - 2026-07-31

### Rendimiento
- **Motor Xterm (write batching a 60 FPS)**: acumulacion y vuelco de `stdout` con `requestAnimationFrame` en rafagas masivas (SSH directo, Bastion Wallix y PowerShell), evitando bloqueos del hilo UI.
- **Splitter**: micro-lag y congelamiento del puntero corregidos con captura global de eventos e inhabilitacion de `pointer-events` en canvas, webviews e iframes durante el arrastre.
- **Telemetria adaptativa**: sondeo CPU/RAM segun estado de ventana (2s activa, 5s segundo plano, 10s minimizada).
- **Persistencia**: debounce de 500 ms en historial y favoritos (`ConnectionHistoryService`).
- **UI**: dialogos secundarios con `React.lazy()`; `StandaloneStatusBar` memoizado; cleanup estricto de terminales, listeners IPC y suscripciones al cerrar pestanas.
- **Arbol**: virtualizacion y limpieza de props del Tree.

### UX unificada
- **AppDialog / AppConfirm** y tokens `--ui-*` para dialogos y confirmaciones coherentes con el tema.
- **Formularios**: encabezados y orden estandarizados en SSH, RDP, FTP/SFTP, VNC y Tunel SSH; autenticacion integrada en pestanas generales.
- **Settings**: contraste de titulos de seccion; tamano de fuente unificado en Configuracion y Herramientas.
- **Sidebar**: ancho maximo ajustado a 480px (28%).

### Cygwin
- Instalacion bajo demanda desde Ajustes > Apps; Cygwin fuera del instalador principal.
- Opcion de terminal oculta si Cygwin no esta activado.
- Evitado falso error de bash tras setup oficial.

### Sidebar y conexiones
- Nueva conexion desde sidebar y desde pestanas del editor; insercion al inicio del arbol.
- Import Wallix desde Configuracion con refresco correcto de sidebar.
- Importar/Exportar unificados en menu.
- Boton de cierre en cabeceras de preview.
- Notas: titulos largos con ellipsis; scrollbars adaptados al tema UI.

### Tema e i18n
- Transicion de tema sin retardo en fondo de sidebar y arbol (sync CSS inline + `.theme-transitioning`).
- Auditoria y completado de traducciones en dialogos y componentes.

### Clipboard y MCP
- Copy de UI restaurado con clipboard Electron, aislado del lock de teclado MCP.

### Build y release
- Instalador mas pequeno excluyendo basura del asar.
- macOS: solo arm64; blockmaps omitidos en publicacion.

## [1.7.2] - 2026-07-22

**Proceso de release:** documenta aqui todos los cambios. `npm run release` publica esta seccion en GitHub.
Borrador opcional para usuarios: `docs/RELEASE_NOTES.md` (solo la version en curso). Resumen en `README.md`: ver [docs/release-process.md](docs/release-process.md).

## [1.7.1] - 2026-07-21

### Servidor MCP y agent terminal
- **Terminales abiertos**: API MCP para listar, abrir, enfocar y consultar estado de pestanas PTY visibles (SSH, local y CLIs IA).
- **Buffer y espera**: lectura de salida reciente y `waitForPattern` con soporte de ticket opaco (`promptTicket`) ante prompts de password.
- **Inyeccion segura de secretos**: `inject_secret` por referencia (`connection` / `keepass`), sin devolver el valor; gate de prompt, ticket de un solo uso, correlacion de comando y rate limit.
- **Control de entrada**: bloqueo de teclado humano mientras el agente opera; indicador en cabecera de pestana.
- **list_passwords**: endurecido para devolver solo metadata (nunca valores).

## [1.7.0] - 2026-07-17

### Monitor de sistema SSH
- **Servicios**: acciones por icono, columnas reordenables/redimensionables y visor de logs con colorizado.
- **Estabilidad**: limites de resize e inicializacion ajustados para evitar solapes y bloqueos del monitor.

### Linux, GPU y actualizaciones
- **GPU**: deteccion NVIDIA/memoria, fallback sysfs en integradas, menos overhead de polling y menos congelaciones bajo NVIDIA/Wayland.
- **Escritorio Linux**: icono de ventana, matching Wayland y correccion en GuacdService; barra de estado y retardos del terminal local.
- **Updater**: en Linux se desactivan descargas/instalaciones internas que rompian el icono del escritorio; info de update embebida en el build.
- **Empaquetado**: target `pacman` para Arch/CachyOS; exclusion de builds previos y paquetes frontend no usados del paquete.

## [1.6.9] - 2026-07-16

### 🔌 Servidor MCP Nativo (Model Context Protocol)
- **Seguridad**: Implementación de un servidor MCP nativo con autenticación segura mediante API Key.
- **Recursos**: Exposición segura de conexiones, contraseñas y notas/documentos de la aplicación para consumo externo.
- **Operaciones**: Soporte remoto para consultar, crear y modificar contraseñas y notas directamente a través de MCP.

### 📂 Explorador de Archivos SSH (SSH File Explorer)
- **Rediseño Premium**: Integración de breadcrumbs interactivos, loaders de esqueleto (skeletons), badges de iconos y estación de transferencias en la barra lateral.
- **Navegación**: Barras de dirección editables para navegación directa mediante copiar/pegar y soporte de navegación sincronizada entre paneles.
- **Persistencia**: Rutas por defecto local y remota configurables y opción de guardarlas directamente desde las barras de herramientas.
- **Ajustes**: Integración de selector de temas y opacidad directamente en el explorador SSH.

### 📝 Notas y Documentos
- **Edición**: Soporte para edición de título inline en la cabecera del editor y selector de emojis para iconos personalizados en el documento.
- **Papelera**: Sistema independiente de papelera y flujo completo para mover notas rápidas eliminadas y restaurarlas.
- **Favoritos**: Permitido añadir notas, documentos, contraseñas y secretos a la sección unificada de favoritos.
- **UX**: Cierre automático del panel lateral de notas al abrir un documento y refactorización de dropdowns a React para corregir cierres erráticos.

### 🔐 Gestión de Contraseñas
- **Vistas**: Implementación de un grid de tarjetas moderno y una vista de lista tipo tabla interactiva con ordenación de columnas y filas alternas (zebra-striping).
- **Detalles**: Rediseño de botones a formato circular sin bordes y visibilidad mejorada de tarjetas en todos los temas del sistema.

### 🧭 Sidebar, Temas y Apariencia
- **Tipografía y Fuentes**: Integración de selector de fuentes, tamaño y colores directamente en la barra lateral con menú de apariencia dinámico.
- **Layouts**: Incorporación de los estilos de layout `unified-rounded` (Moderno Personalizado) y `unified-app-rounded`.
- **Iconografía**: Actualización de los iconos de rail, soporte para tema PrimeIcons (Original) y corrección en la selección y clickabilidad en cascada.

### ⚡ Rendimiento y Núcleo
- **Recursos**: Corrección de fugas de memoria en `DockerTerminal` y eliminación de bucles busy-wait en `ConnectionHistoryService`.
- **Gráficos**: Optimización de aceleración por GPU, control de estrangulamiento en segundo plano y renderizado del terminal sin stutters visuales.
- **Guacamole (RDP/VNC)**: Mejora del rendimiento de renderizado RDP mediante imágenes WebP, compresión optimizada sin `perMessageDeflate` y limitación de eventos de ratón.

### 📝 Documentación
- **Captura**: Sustituida la captura principal (`screenshot-main.png`) en el `README.md`.
- **Versión**: Actualizada la versión del proyecto a `1.6.9` en `package.json`, `package-lock.json` y `README.md`.

## [1.6.8] - 2026-05-21

### 🤖 IA y clientes
- **Eliminado**: Chat de IA integrado en NodeTerm (`AIService`, historial de conversaciones, subida de archivos para RAG local y UI asociada en Home/sidebar).
- **Eliminado**: MCP nativo de NodeTerm (`MCPManagerTab`, catálogo MCP, procesos `filesystem`/`ssh-terminal` en main y explorador de archivos MCP en la sidebar).
- **Conservado**: Configuración MCP de **AnythingLLM** desde la pestaña del cliente (diálogo con servidores populares, personalizado, diagnóstico y editor JSON); también configurable en la UI web (Agent Skills → MCP Servers → Refresh).
- **Barra de estado**: Sin sondeo periódico a Ollama (`localhost:11434`); menos ruido en consola en desarrollo.
- **Clientes IA**: Sin cambios en Docker/CLI (Open WebUI, LibreChat, Claude Code, OpenCode, etc.) ni en la pestaña **Clientes IA** de ajustes.

### 🔄 Multi-instancia y sincronización
- **Sync**: Dejan de sincronizarse `aichat_history`, `aichat_model_config`, `nodeterm_ai_provider` y `nodeterm_ai_model` (datos del chat integrado retirado).

### ⚡ Rendimiento y arranque
- **Bundle y main**: Menos código en renderer (~30k líneas) y sin registro de handlers/procesos MCP nativos al arrancar.

## [1.6.7] - 2026-05-21

### 🧭 Sidebar y navegación
- **Rediseño de la sidebar**: Pestañas superiores por sección, toolbar contextual unificada y nueva organización de Herramientas.
- **Vista Favoritos**: Árbol virtual de favoritos con reordenación y asignación a carpetas desde la sidebar.
- **Rendimiento del árbol**: Lazy loading de chunks, caché de iconos, chunking progresivo en carpetas grandes, virtual scroll y búsquedas con debounce.
- **Sesión y estética**: Indicador de sesión activa, resize más suave, tema opcional estilo Cursor, iconos del árbol editables desde Apariencia y escalado dinámico en modo colapsado.
- **Búsqueda en sidebar**: Auto-expansión de rutas coincidentes desde Home y barra de título; scroll suave al arrastrar nodos.

### 📝 Notas
- **Editor Tiptap**: Plantillas, reproductor TTS, métricas, Zen Mode y toolbar modernizado.
- **Gestión alineada con conexiones**: Sidebar de notas con apertura en un clic; UI renombrada de Documentos a Notas.
- **Sync y backup**: Notas en export/import y Nextcloud (`nodeterm-documents.json`); bundles Nextcloud para favoritos y meta de contraseñas.

### 🔌 Conexiones (SSH, RDP, VNC)
- **Diálogo SSH renovado**: Layout tipo terminal-pro, redimensionable, acordeón/pestañas en opciones avanzadas, carpeta destino en sidebar.
- **SSH avanzado**: ProxyJump, política de host keys, X11, agent forwarding, grabación automática por conexión y verificación de `known_hosts`.
- **RDP y VNC**: Diálogos unificados con SSH; opciones de pantalla y seguridad compactadas; ayudas contextuales en opciones avanzadas.
- **Selector de nueva conexión**: Badges de contexto, iconos alineados al tema y categorías SSH SVG de alta calidad.

### 🤖 IA y clientes
- **Eliminado**: Chat de IA local legacy y componentes asociados obsoletos.
- **Nuevos CLIs locales**: Claude Code, Gemini CLI, OpenCode, Codex CLI y Antigravity CLI como terminales gestionados en pestañas.
- **Open Notebook**: Cliente Docker nativo integrado en la pestaña de clientes de IA.
- **Pestaña AI Clients**: Rediseño con categorías, búsqueda y UI glassmorphism; actualizaciones Docker centralizadas por cliente.
- **Launcher y visibilidad**: Grid/cyber launcher, sincronización de visibilidad entre instancias e iconos oficiales en historial y sidebar colapsada.

### 🏠 Home, layouts y terminal local
- **Layouts y estilos**: Nuevos estilos de marco, menú unificado de pestañas de configuración y selector de apariencia rápido (temas/presets).
- **Modo minimalista**: Toggle en menú de apariencia; Home y terminal integrado adaptados al modo compacto.
- **Terminal local**: Launcher agrupado por grid, pestañas compactas en Home, subpestaña de monitor en sesiones SSH y corrección de arranque con una sola pestaña.

### 🔐 Seguridad
- **Endurecimiento de servicios**: Mitigación de RCE e inyección de comandos en Docker/AnythingLLM y handlers IPC.
- **Superficie Electron**: Lista blanca de canales IPC, preload sin duplicados y DOMPurify reforzado en chat.
- **Credenciales**: Enmascaramiento en logs y manejo más seguro de secretos.
- **Calculadora CVSS**: Flujo completo de métricas y puntuación en herramientas de seguridad.

### 📡 SSH, transferencias e importación
- **Estación de transferencias**: UI en grid, historial persistente por host, `fastGet`/`fastPut` paralelos y toggle de estación en explorador SSH.
- **Wallix API**: Importación de inventario con refresh inteligente y prioridad de session rights.
- **Import wizard**: Barra de progreso en vista previa; correcciones en iconos Wallix y semántica RDP.

### 🔄 Multi-instancia y sincronización
- **Ventanas múltiples**: Sync de `app-data`, auto-unlock, favoritos/carpetas y orden de miembros entre instancias.
- **Nube cifrada**: Vaults cifrados en restauración Nextcloud y diálogo de clave maestra tras import.

### ⚡ Rendimiento y arranque
- **Arranque**: Splash temprano, registro diferido de handlers pesados, lazy loading en App y TabbedTerminal.
- **Race conditions**: Handlers Guacamole, clientes IA y registro IPC antes de `ready-to-show`.
- **Sidebar**: Menos flash al expandir por primera vez; primera pestaña sin retardo tras lazy loading.

### 📊 Status bar y búsqueda global
- **Paneles en hover**: Detalle de SO en IP local y bastiones; popovers de GPU, red, disco y gráficos de sesión.
- **Monitor SSH**: Subpestaña de servicios en el monitor integrado.
- **Búsqueda global**: Atajo configurable y palette/buscador en el marco de sesiones.

### 🎨 Tema y titlebar
- **Titlebar personalizable**: Selector de color con rejilla popover; configuración en una línea; reset al cambiar de tema.
- **Layout unificado**: Chrome de cabeceras con paleta del tema; sin separador inferior en titlebar; splitter vertical eliminado en layout unificado.
- **Presets**: `forceSync` y propagación de borrados de `localStorage` a `app-data.json`.

### 🛠️ Otros
- **Pestaña de actualizaciones**: Nueva `AppUpdateTab` para gestionar actualizaciones de la app.
- **macOS**: Menús Edit, Window y Help estándar para atajos de copiar/pegar.
- **Pestañas**: Iconos y colores en herramientas de red; cierre correcto de notas y network tools.
- **Cierre de app**: Salida instantánea desde la X del sistema.

### 🔧 Correcciones destacadas
- **Build Windows / IPC**: `sync-keys` movido a `src/main/utils` (siempre empaquetado); registro bootstrap de `appdata:*` y `get-system-stats` en `app.ready` antes de la ventana, con pasos aislados para que un fallo en Guacamole no deje la sidebar sin handlers.
- Referencias indefinidas en ajustes Docker (`dockerFontFamily` / `dockerFontSize`).
- Sincronización de temas del terminal local y persistencia vía Electron.
- Docker: terminal de contenedor, prioridad en TabbedTerminal y limpieza de imagen tras actualizar.
- Favoritos, drag & drop del árbol, nodos de carpeta y inserción al tope de carpetas.
- ConPTY habilitado para OpenCode (colores TUI).

## [1.6.6] - 2026-04-20

### 🚧 En preparación
- Release branch creada y versión base actualizada a `1.6.6`.
- Pendiente completar los cambios finales de esta versión antes de publicar.

## [1.6.5] - 2026-03-21

### 🎨 Presets, tema y barra lateral
- **Presets de tema e iconos**: Configuración de presets desde la barra lateral (scroll, mejoras progresivas v1.0–v1.4).
- **Acciones rápidas en la sidebar**: Barra de acciones rápidas con separadores y acceso al gestor de contraseñas integrado.
- **Opción de marco colapsado (Ocean Pro)**: Estilo de marco para la barra lateral en estado colapsado.
- **Tema del terminal**: Ajustes de procesamiento de tema, sombras e iconos por defecto.
- **Cambio preset ↔ temas**: Corrección al alternar entre presets y temas personalizados.
- **Rendimiento y estética del sidebar**: Reducción de lag, corrección de color difuminado y mejoras al redimensionar.

### 🚀 Release y dependencias
- **Scripts de release**: Correcciones en rutas y flujo del asistente de release.
- **Despliegue**: Ajustes relacionados con `cpu-features` en builds.
- **Seguridad**: Actualización de dependencias por vulnerabilidades reportadas.

## [1.6.4] - 2026-02-16

### 🚀 Mejoras de Release y GitHub
- **GitHub Release Notes**: Implementado script `post-release.js` para forzar la publicación de notas de release vía API de GitHub.
- **Automatización**: Mejora en el proceso de release con verificación de tags y ramas.

### 🔐 Seguridad y Conexiones
- **SSH Password Saving**: Corregido el error que impedía guardar la contraseña SSH cuando se introducía tras un fallo inicial de autenticación.
- **SecureStorage**: Mejoras en la persistencia de credenciales durante el reintento.

### 🎨 UI/UX y Estética
- **Iconos Modernos**: Sustitución de iconos de colapso/expansión del sidebar por versiones premium con mejor outline.
- **Protocol Tags**: Ajuste de posición y tamaño de los indicadores de protocolo (SSH, RDP) en los iconos de favoritos.
- **Drag & Drop Sidebar**: Fix del error que impedía soltar conexiones dentro de carpetas en la barra lateral.

### 🔧 Correcciones y Sistema
- **Tab Flash Bug**: Solucionado el parpadeo visual que mostraba brevemente la primera pestaña al abrir terminales locales adicionales.
- **Detección de Hardware**: Mejora en la detección de gráficas integradas Intel en la barra de estado para usuarios no administradores.

## [1.6.3] - 2026-02-10

### 🔌 Mejoras de Túneles SSH
- **Verificación de Puertos**: Verificación automática de puertos libres antes de crear túneles
- **Limpieza Automática**: Cierre automático de túneles anteriores que usen el mismo puerto
- **Limpieza al Cerrar App**: Todos los túneles SSH se cierran correctamente al cerrar la aplicación
- **Gestión de Recursos**: Prevención de puertos ocupados y túneles huérfanos
- **Mensajes de Error Mejorados**: Mensajes claros cuando un puerto está ocupado

### 🚀 Optimizaciones de Arranque
- **Arranque Más Rápido**: Optimizaciones significativas que reducen el tiempo de inicio de la aplicación
- **Lazy Loading de Módulos**: Carga diferida de módulos pesados (SSH2, Docker, Guacamole, etc.) solo cuando se necesitan
- **Inicialización Diferida**: Servicios pesados (Guacamole, AnythingLLM, OpenWebUI) se inicializan después de mostrar la ventana
- **Registro Progresivo de Handlers**: Handlers críticos se registran inmediatamente, secundarios después de 50ms
- **Profiler de Arranque**: Sistema de medición de tiempos de carga para identificar cuellos de botella
- **Optimización de Desarrollo**: electron-reloader solo se carga en modo desarrollo

### 🖥️ Mejoras de Terminales SSH - Splits
- **Selección de Orientación en Primer Split**: Al hacer el primer split de un terminal SSH, se muestra opciones para elegir entre división vertical u horizontal
- **Fix de Split Horizontal**: Corrección del problema donde el split horizontal no funcionaba correctamente y siempre se abría como vertical
- **Apertura Automática en Splits Subsecuentes**: El 3er y 4to split se abren automáticamente sin pedir orientación para una experiencia más fluida

## [1.6.1] - 2025-11-19

### 🐛 Correcciones de Bugs
- **Fix de Conexión WALLIX**: Corrección de problemas con conexiones a través de Bastion Wallix

## [1.6.0] - 2025-11-19

### 🤖 Nuevas Características - Sistema Completo de IA y Chat
- **Chat de IA Integrado**: Sistema completo de chat con múltiples proveedores (OpenAI GPT, Anthropic Claude, Google Gemini, Ollama)
- **Soporte Multi-Proveedor**: Integración nativa con OpenAI GPT, Anthropic Claude, Google Gemini, y modelos locales Ollama
- **Gestión de Conversaciones**: Sistema completo de historial con carpetas, favoritos y búsqueda avanzada
- **Análisis de Código con IA**: Análisis inteligente de archivos de código con soporte para múltiples lenguajes de programación
- **Adjuntos de Archivos**: Soporte completo para adjuntar y analizar archivos (PDF, DOCX, JSON, XML, CSV, TXT, código fuente)
- **Detección Inteligente de Archivos**: Sistema avanzado de detección de tipos de archivo y lenguajes de programación
- **Formateo Markdown**: Renderizado completo de markdown con resaltado de sintaxis profesional
- **Gestión de Tokens**: Sistema de gestión de tokens con contadores en tiempo real y configuración por modelo
- **Rendimiento Optimizado**: Configuración de tokens por modelo (LOW/MEDIUM/HIGH) para máximo rendimiento
- **Interfaz Moderna de Chat**: Diseño moderno y responsive para el chat de IA
- **Vista de Historial**: Panel lateral con historial completo de conversaciones
- **Búsqueda Avanzada**: Búsqueda rápida en conversaciones y archivos
- **Motor de Análisis de Código**: Motor avanzado de análisis de código con soporte multi-lenguaje

### 🔌 Integración MCP (Model Context Protocol)
- **Sistema MCP Completo**: Integración nativa con Model Context Protocol para extender capacidades de IA
- **MCP con Modelos Locales**: Soporte para usar MCP tools con modelos locales (Ollama, DeepSeek, Llama) mediante System Prompt
- **MCP SSH/Terminal Nativo**: Servidor MCP nativo para ejecutar comandos localmente (WSL, Ubuntu, Kali, Cygwin, PowerShell) y remotamente (SSH)
- **MCP Filesystem**: Acceso completo al sistema de archivos a través de MCP
- **MCP Web Search Nativo**: Búsqueda web integrada con JavaScript nativo
- **MCP Tenable**: Integración con Tenable para seguridad y auditoría
- **Gestión de MCPs**: Interfaz completa para configurar, activar y gestionar servidores MCP
- **Catálogo de MCPs**: Catálogo integrado con información detallada de servidores MCP disponibles
- **Tools Orchestrator**: Sistema inteligente para orquestar múltiples herramientas MCP
- **Indicadores Visuales**: Indicadores en tiempo real de ejecución de herramientas MCP
- **MCPService**: Servicio completo para gestión de servidores MCP
- **MCPClientService**: Cliente robusto para comunicación con servidores MCP
- **Servidores MCP Nativos**: SSH/Terminal, Filesystem, Web Search, Tenable
- **Gestión de Estado**: Sistema centralizado para estado de servidores MCP

### 🌐 Integración AnythingLLM
- **AnythingLLM Integrado**: Integración completa con AnythingLLM para RAG (Retrieval Augmented Generation)
- **MCP Filesystem para AnythingLLM**: Acceso al sistema de archivos desde AnythingLLM
- **Configuración Docker**: Gestión automática de contenedores Docker para AnythingLLM
- **Guía Completa**: Documentación detallada para configuración y uso

### 🌐 Integración OpenWebUI
- **OpenWebUI Integrado**: Interfaz web moderna para interactuar con modelos de lenguaje
- **Gestión Automática de Docker**: Inicio y gestión automática de contenedores OpenWebUI
- **Webview Embebido**: Interfaz integrada directamente en NodeTerm
- **Configuración Flexible**: Variables de entorno personalizables

### 🐳 Conexiones Docker
- **Terminales Docker**: Conexión directa a contenedores Docker con terminales interactivas
- **Listado de Contenedores**: Visualización de contenedores en ejecución
- **Status Bar para Docker**: Información en tiempo real de recursos del contenedor
- **Gestión de Sesiones**: Múltiples sesiones Docker simultáneas

### 🖥️ Mejoras de Terminales
- **Terminales Mejorados**: Mejoras significativas en todos los tipos de terminales
- **Cygwin Mejorado**: Mejor integración y ejecución automática de comandos locales
- **Status Bar Standalone**: Barra de estado independiente para terminales locales
- **Switch de Terminales**: Cambio fluido entre diferentes tipos de terminales
- **Auto-detección de Comandos**: Detección inteligente de tipo de comando (Linux/Windows)
- **Splits de Terminales SSH Mejorados**: 
  - Selección de orientación (vertical/horizontal) al hacer el primer split
  - Apertura automática sin preguntar en el 3er y 4to split

### 🔄 Sistema de Actualización Automática
- **Actualizaciones desde GitHub Releases**: Sistema completo de actualización automática
- **Configuración Avanzada**: Control completo sobre cuándo y cómo actualizar
- **Canales Stable/Beta**: Elige entre versiones estables o beta
- **Notificaciones Inteligentes**: Recibe avisos de nuevas versiones sin interrupciones
- **Actualizaciones Seguras**: Todas las actualizaciones están firmadas y verificadas
- **Descarga en Background**: Sin interrumpir tu flujo de trabajo

### 🎨 Mejoras de UI/UX
- **Nueva Pestaña de Actualizaciones**: Interfaz dedicada en configuración
- **Interfaz de Chat IA**: Interfaz moderna y responsive para el chat de IA
- **Indicadores Visuales**: Estado claro de actualizaciones disponibles y ejecución de herramientas
- **Proceso Transparente**: Información detallada del progreso de actualización
- **Configuración Flexible**: Personaliza intervalos y canales de actualización
- **Mejoras de Layout**: Correcciones y mejoras en el diseño general

### 🔧 Mejoras Técnicas
- **Integración electron-updater**: Sistema robusto de actualización automática
- **Gestión de Versiones**: Control avanzado de versiones y compatibilidad
- **Seguridad Reforzada**: Verificación de firmas y checksums
- **Arquitectura Mejorada**: Mejor separación de responsabilidades
- **Sistema de Memoria de Modelos**: Gestión inteligente de memoria para modelos Ollama
- **Refactorización Completa**: Refactorización del sistema de IA con proveedores modulares
- **Gestión de Contexto**: Sistema avanzado de gestión de contexto para conversaciones largas
- **Cache de Ejecución de Tools**: Sistema de caché para optimizar ejecución de herramientas
- **Arquitectura Modular de IA**: Refactorización completa del sistema de IA con proveedores modulares (BaseProvider, OpenAIProvider, AnthropicProvider, GoogleProvider, OllamaProvider)
- **Nuevos Servicios**: AIService, MCPService, ConversationService, FileAnalysisService, ModelMemoryService
- **Componentes Modulares**: AIChatPanel, AIConfigDialog, MCPManagerTab, AnythingLLMTab, OpenWebUITab
- **Estado Centralizado**: Mejor gestión del estado de conversaciones y MCPs
- **Encriptación de Conversaciones**: Almacenamiento seguro de conversaciones

### 🎥 Sistema de Auditoría y Grabación de Sesiones
- **Grabación de Sesiones SSH**: Captura completa de entrada/salida en tiempo real
  - Formato estándar asciicast v2 (compatible con asciinema)
  - Soporte para conexiones SSH directas y con Bastion/Wallix
  - Control desde menú contextual del terminal (⏺ Iniciar / ⏹ Detener)
  - Captura automática sin impacto en el rendimiento
- **Panel de Auditoría**: Nueva pestaña para gestionar grabaciones
  - Acceso desde menú contextual de conexión SSH (📼 Auditoría)
  - Lista filtrada por host y usuario
  - Estadísticas: total de grabaciones, duración, tamaño
  - Acciones: Reproducir, Exportar, Eliminar
- **Reproductor Integrado**: Playback profesional de grabaciones
  - Controles completos: Play, Pause, Stop, Reiniciar
  - Velocidad ajustable (0.5x - 3x)
  - Barra de progreso interactiva
  - Renderizado con xterm.js (mismo motor que terminal)
  - Display de tiempo transcurrido / total
- **Exportación y Compatibilidad**: Exportación a archivos `.cast` estándar, compatible con asciinema-player

### 🐛 Correcciones de Bugs

#### 🤖 Correcciones de Chat IA
- **Fix de Conversaciones Mezcladas**: Corrección de problemas con conversaciones que se mezclaban
- **Fix de Conversaciones Antiguas**: Mejoras en la carga de conversaciones antiguas
- **Fix de UI Chat IA**: Múltiples correcciones en la interfaz de chat
- **Fix de Tool Results**: Corrección de problemas con resultados de herramientas MCP
- **Fix de Markdown**: Mejoras en el renderizado de markdown
- **Fix de Mensajes Vacíos**: Corrección de problemas con mensajes sin contenido
- **Fix de Gestión de Contexto**: Mejoras en la gestión de contexto para conversaciones largas

#### 🔄 Correcciones de Actualizaciones
- **Gestión de Versiones**: Corrección de problemas al verificar versiones
- **Descarga de Actualizaciones**: Mejoras en el proceso de descarga
- **Instalación**: Mejor manejo del proceso de instalación
- **Notificaciones**: Corrección de problemas en notificaciones de actualización

#### 🖥️ Correcciones de Terminales
- **Fix de Terminales**: Mejoras en la estabilidad de terminales
- **Fix de Cygwin**: Correcciones en la integración con Cygwin
- **Fix de Switch**: Mejoras en el cambio entre tipos de terminales
- **Fix de Delay de Inicio**: Corrección de problemas de retraso al iniciar
- **Fix de Split Horizontal**: Corrección del problema donde el split horizontal en terminales SSH no funcionaba y siempre se abría como vertical

#### 🐳 Correcciones de Docker
- **Fix de Docker**: Correcciones en la integración con Docker
- **Fix de Conexiones**: Mejoras en la gestión de conexiones Docker
- **Fix de Status Bar**: Correcciones en la barra de estado de Docker

#### 🔧 Correcciones de Rendimiento
- **Gestión de Memoria**: Optimización en el manejo de actualizaciones y modelos IA
- **Carga de Datos**: Mejor rendimiento al verificar actualizaciones y cargar conversaciones
- **Renderizado**: Los componentes se renderizan más eficientemente

#### 🎯 Correcciones Generales
- **Estabilidad General**: Mejoras significativas en la estabilidad de la aplicación
- **UI/UX**: Corrección de problemas visuales en la interfaz
- **Compatibilidad**: Mejor compatibilidad con diferentes sistemas operativos
- **Optimización de Rendimiento**: Mejoras en la carga de componentes

## [1.5.9] - 2025-11-19

### 🔐 Nuevas Características - Password Manager
- **Integración de KeePass**: Sistema completo de gestor de contraseñas
- **Sidebar de Password Manager**: Panel lateral para gestión de credenciales
- **Importación de KeePass**: Importa bases de datos .kdbx
- **Panel de Importación**: Nueva interfaz para importar credenciales
- **Auto-completado de Credenciales**: Relleno automático de formularios SSH/RDP

### 🎨 Mejoras de UI/UX
- **Nueva Sidebar**: Panel lateral para gestión de contraseñas
- **Diálogos Mejorados**: Mejor UX en importación de KeePass
- **Iconos y Temas**: Nuevos iconos para password manager

### 🔧 Mejoras Técnicas
- **Servicios de KeePass**: Integración con kdbxweb
- **Gestión de Estado**: Mejor manejo de credenciales
- **Seguridad Mejorada**: Encriptación de credenciales importadas

### 🐛 Correcciones de Bugs
- **Estabilidad General**: Mejoras en la estabilidad de la aplicación
- **Optimización de Rendimiento**: Mejoras en la carga de componentes

## [1.5.8] - 2025-01-XX (En Desarrollo)

### 🚧 Desarrollo
- **Rama de Desarrollo**: Preparación para nuevas funcionalidades
- **Mejoras de Estabilidad**: Correcciones y optimizaciones internas

## [1.5.7] - 2025-10-02

### 🔧 Correcciones de Bugs
- **Fix de Checksum Final**: Versión definitiva con checksum corregido
- **Actualización de Dependencias**: package-lock.json actualizado
- **Instalador Funcional**: Resuelve problemas de actualización

## [1.5.6] - 2025-10-02

### 🐛 Correcciones de Bugs
- **Fix de Checksum Issue**: Corrección del error "sha512 checksum mismatch"
- **Instalador Corregido**: Nuevo instalador con checksum válido
- **Mejor Manejo de Errores**: Enhanced error handling para futuros problemas de checksum
- **Nota Importante**: Usuarios deben actualizar de v1.5.4 → v1.5.6 (saltar v1.5.5)


---

## [1.5.5] - 2024-12-21

### 🎨 Mejoras de Temas y Personalización
- **Sistema de Temas Avanzado**: Nuevo gestor de temas para pestañas con mayor flexibilidad
- **Temas Personalizados**: Soporte para temas personalizados con configuración granular
- **Selector de Temas Mejorado**: Interfaz más intuitiva para selección de temas
- **Persistencia de Temas**: Los temas seleccionados se mantienen entre sesiones

### 🔧 Mejoras Técnicas
- **Gestión de Temas Optimizada**: Mejor rendimiento en la carga y aplicación de temas
- **Código Más Modular**: Refactorización del sistema de temas para mejor mantenibilidad
- **Mejor Organización**: Estructura más clara para la gestión de temas

### 🐛 Correcciones de Bugs
- **Corrección de Temas**: Mejor aplicación de temas en pestañas
- **Fix de Persistencia**: Los temas se mantienen correctamente al reiniciar
- **Corrección de Rendimiento**: Mejoras en la carga de temas personalizados

## [1.5.4] - 2024-12-20

### 🚀 Optimizaciones de Rendimiento
- **Optimización del main.js**: Refactorización completa del archivo principal de Electron
- **Mejor Gestión de Memoria**: Optimización de la gestión de recursos del sistema
- **Reducción de Tiempo de Inicio**: Mejoras en el tiempo de arranque de la aplicación
- **Optimización de IPC**: Mejor comunicación entre procesos principal y renderer

### 🔧 Mejoras Técnicas
- **Código Más Limpio**: Refactorización de funciones y mejor organización del código
- **Mejor Manejo de Errores**: Mejores mensajes de error y logging
- **Optimización de Dependencias**: Mejor gestión de módulos nativos
- **Preparación para Escalabilidad**: Arquitectura más robusta para futuras funcionalidades

### 🐛 Correcciones de Bugs
- **Corrección de Memory Leaks**: Eliminación de fugas de memoria en el proceso principal
- **Mejor Estabilidad**: Corrección de crashes ocasionales durante el inicio
- **Fix de Reconexión**: Mejor manejo de reconexiones automáticas
- **Corrección de Timeouts**: Mejor gestión de timeouts en conexiones SSH

### 📁 Cambios en Estructura
- **Reorganización de main.js**: Mejor estructura y modularidad
- **Optimización de Handlers**: Mejor organización de manejadores de eventos
- **Mejor Separación de Responsabilidades**: Código más mantenible

## [1.5.3] - 2024-12-19

### ✨ Nuevas Características
- **Sistema de Importación de Sesiones**: Importa conexiones desde archivos XML (mRemoteNG, etc.)
- **Selector de Colores Avanzado**: Personalización completa de temas con paleta de colores
- **Sidebar Colapsable Inteligente**: Mejor gestión del espacio y experiencia de usuario
- **Duplicación de Conexiones**: Duplica carpetas y conexiones fácilmente
- **Modo Vinculado**: Importación automática desde archivos externos
- **Opciones Avanzadas en Diálogos**: Mejor UX en formularios SSH/RDP

### 🎨 Mejoras de UI/UX
- **Refactor Completo de Estilos CSS**: Nueva estructura organizada y modular
- **Temas Mejorados**: Iconos y colores más elegantes
- **UI Responsiva**: Mejor adaptación a diferentes tamaños de pantalla
- **Diálogos Mejorados**: Mejor experiencia en formularios de conexión
- **Sidebar con Transiciones Suaves**: Animaciones elegantes al colapsar/expandir

### 🔧 Mejoras Técnicas
- **Nueva Estructura de Estilos**: Organización modular en `src/styles/`
- **Componentes CSS Separados**: Mejor mantenibilidad del código
- **Optimización de Rendimiento**: Mejoras en la gestión de memoria
- **Mejor Gestión de Estado**: Optimización de re-renders

### 🐛 Correcciones de Bugs
- **Corrección de Scroll en Sidebar**: Eliminado scroll innecesario
- **Fix de Reconexión PowerShell**: Mejor estabilidad en terminales locales
- **Corrección de Tamaños**: Mejor gestión de dimensiones en sidebar
- **Fix de Menús Contextuales**: Mejor funcionamiento de menús
- **Corrección de Formularios**: Desbloqueo correcto de formularios

### 📁 Cambios en Estructura
- **Nueva Organización CSS**:
  - `src/styles/base/` - Estilos base
  - `src/styles/components/` - Componentes específicos
  - `src/styles/layout/` - Layouts y estructura
  - `src/styles/pages/` - Páginas específicas
  - `src/styles/themes/` - Temas y personalización

### 🔄 Cambios en Funcionalidad
- **Importación de Sesiones**: Soporte para múltiples formatos XML
- **Gestión de Carpetas**: Mejor organización de conexiones
- **Sincronización**: Mejoras en la sincronización de configuraciones
- **Temas**: Mayor flexibilidad en personalización

## [1.5.2] - 2024-12-15

### ✨ Nuevas Características
- **Major Performance Optimization**: React Re-render Optimization
- **Memoización de Componentes**: TabHeader, TabContentRenderer, Sidebar
- **Refactor de App.js**: Extracción de MainContentArea

### 🚀 Mejoras de Rendimiento
- **Reducción de 30-40%** en re-renders innecesarios
- **Optimización de Props**: Uso de useCallback y useMemo
- **Mejor Arquitectura**: Componentes más modulares
- **App.js Reducido**: De ~1100 a ~900 líneas

### 🎨 Mejoras de UI
- **Drag & Drop Más Fluido**: Mejor respuesta de la interfaz
- **Mejor Respuesta de UI**: Interfaz más responsiva
- **Código Más Modular**: Mejor mantenibilidad

### 🧪 Preparación para Testing
- **Arquitectura Mejorada**: Preparación para testing automatizado
- **Código Más Limpio**: Mejor estructura para mantenimiento

## [1.5.1] - 2024-12-10

### ✨ Nuevas Características
- **Favoritos y Conexiones Recientes**: Sistema de favoritos implementado
- **Estado de NodeTerm**: Información del sistema en tiempo real
- **Iconos para Distribuciones**: Detección automática de distros Linux
- **Status Bar para Terminales Locales**: PowerShell y WSL

### 🎨 Mejoras de UI
- **Iconos para Unidades de Red**: Mejor identificación visual
- **Estado Visual**: Indicadores de estado del sistema
- **Mejor Organización**: Agrupación de conexiones

### 🔧 Mejoras Técnicas
- **Mejor Gestión de Estado**: Optimización de componentes
- **Iconos Dinámicos**: Detección automática de sistemas
- **Status Bar Inteligente**: Información contextual

## [1.4.1] - 2024-12-05

### ✨ Nuevas Características
- **Soporte Completo RDP**: Conexiones RDP con smart sizing
- **Mejoras de Estabilidad**: Mejor rendimiento general

### 🐛 Correcciones de Bugs
- **Corrección de Errores RDP**: Mejor funcionamiento desde sidebar
- **Mejoras de Estabilidad**: Corrección de bugs menores

### 🎨 Mejoras de UI
- **UI Refinada**: Interfaz más moderna
- **Sincronización Mejorada**: Mejor sync entre escritorio y web

## [1.4.0] - 2024-12-01

### ✨ Nuevas Características
- **Exportación/Importación**: Sistema de configuración
- **Sincronización Mejorada**: Entre escritorio y web

### 🎨 Mejoras de UI
- **UI Refinada**: Interfaz más moderna
- **Mejoras de Estabilidad**: Mejor rendimiento

### 🐛 Correcciones de Bugs
- **Corrección de Bugs**: Varias correcciones menores
- **Optimizaciones**: Mejoras de rendimiento

## [1.3.0] - 2024-11-25

### ✨ Nuevas Características
- **Menús Contextuales**: Para explorador de sesiones
- **Menú Contextual en Área Vacía**: Mejor UX

### 🎨 Mejoras de UI
- **Interface Más Limpia**: Sin botones inline
- **Mejor Experiencia**: Menús más intuitivos

## [1.2.0] - 2024-11-20

### ✨ Nuevas Características
- **Sistema de Versionado**: Implementado completamente
- **Diálogo "Acerca de"**: Información completa de la aplicación
- **Versión en Status Bar**: Información de versión visible

### 🎨 Mejoras de UI
- **Interfaz Mejorada**: Diseño más profesional
- **Mejor Información**: Datos de versión accesibles

## [1.1.0] - 2024-11-15

### ✨ Nuevas Características
- **Panel Lateral Optimizado**: Mejor organización
- **Iconos Automáticos**: Por distribución Linux
- **Sistema de Overflow Inteligente**: Mejor gestión de espacio
- **Funcionalidad Move-to-Front**: Mejor navegación

### 🐛 Correcciones de Bugs
- **Corrección de Memory Leaks**: Mejor gestión de memoria
- **Mejoras de Estabilidad**: Corrección de bugs menores

---

## Tipos de Cambios

- **✨ Nuevas Características**: Para nuevas funcionalidades
- **🎨 Mejoras de UI/UX**: Para cambios en la interfaz de usuario
- **🔧 Mejoras Técnicas**: Para mejoras en el código y arquitectura
- **🐛 Correcciones de Bugs**: Para corrección de errores
- **📁 Cambios en Estructura**: Para cambios en la organización del proyecto
- **🔄 Cambios en Funcionalidad**: Para modificaciones en funcionalidades existentes
- **🚀 Mejoras de Rendimiento**: Para optimizaciones de rendimiento
- **🧪 Preparación para Testing**: Para cambios relacionados con testing
