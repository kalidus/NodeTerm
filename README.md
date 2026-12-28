<div align="center">

  <img src="src/assets/app-icon.png" alt="NodeTerm Logo" width="80" style="border-radius:16px;"/>

  # NodeTerm

  <b>Cliente de acceso remoto all-in-one: SSH, RDP, VNC y SFTP, con bóveda cifrada, herramientas de red y agentes MCP en un espacio multipestaña.</b>

  <p align="center">
    <a href="README.md"><img src="https://img.shields.io/badge/Language-🇪🇸_Español-blue?style=flat-square" alt="Español"/></a>
    <a href="docs/README.en.md"><img src="https://img.shields.io/badge/Language-🇬🇧_English-lightgrey?style=flat-square" alt="English"/></a>
  </p>

  <p align="center">
    <a href="https://github.com/kalidus/NodeTerm/releases"><img src="https://img.shields.io/github/v/release/kalidus/NodeTerm?style=flat-square&color=2eb85c&logo=github&label=Versi%C3%B3n" alt="Última Release"/></a>
    <a href="https://github.com/kalidus/NodeTerm/releases"><img src="https://img.shields.io/badge/Plataformas-Windows%20%7C%20Linux%20%7C%20macOS-blue?style=flat-square&logo=electron" alt="Plataformas"/></a>
    <a href="#agentes-mcp"><img src="https://img.shields.io/badge/IA-MCP-8a2be2?style=flat-square" alt="MCP Server"/></a>
    <a href="https://github.com/kalidus/NodeTerm/releases"><img src="https://img.shields.io/github/downloads/kalidus/NodeTerm/total?style=flat-square&color=007acc&logo=github&label=Descargas" alt="Descargas Totales"/></a>
    <a href="https://github.com/kalidus/NodeTerm/stargazers"><img src="https://img.shields.io/github/stars/kalidus/NodeTerm?style=flat-square&color=ffb900&logo=github&label=Stars" alt="GitHub Stars"/></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/Licencia-GPL--3.0-blue?style=flat-square" alt="Licencia GPL-3.0"/></a>
    <a href="#donar"><img src="https://img.shields.io/badge/Donar-☕-FFDD00?style=flat-square&logo=buy-me-a-coffee&logoColor=black" alt="Donar"/></a>
  </p>

  <p align="center">
    <a href="https://github.com/kalidus/NodeTerm/releases/latest">
      <img src="https://img.shields.io/badge/Descargar_NodeTerm-238636?style=for-the-badge&logo=github" alt="Descargar NodeTerm"/>
    </a>
    &nbsp;
    <a href="https://kalidus.github.io/NodeTerm/">
      <img src="https://img.shields.io/badge/Web-kalidus.github.io%2FNodeTerm-0d47a1?style=for-the-badge" alt="Web de NodeTerm"/>
    </a>
    &nbsp;
    <a href="#descargas">
      <img src="https://img.shields.io/badge/Ver_paquetes-1f6feb?style=for-the-badge" alt="Ver paquetes"/>
    </a>
  </p>

  <img src="website/assets/screenshot-home.jpg" alt="Pantalla de inicio de NodeTerm" width="85%"/>

</div>

---

## Características

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Gestor de sesiones</h3>
      <p>
        <img src="https://img.shields.io/badge/SSH-1f6feb?style=flat-square" alt="SSH"/>
        <img src="https://img.shields.io/badge/RDP-238636?style=flat-square" alt="RDP"/>
        <img src="https://img.shields.io/badge/VNC-d97706?style=flat-square" alt="VNC"/>
        <img src="https://img.shields.io/badge/SFTP-0891b2?style=flat-square" alt="SFTP"/>
        <img src="https://img.shields.io/badge/PAM-Wallix%20%7C%20CyberArk-6f42c1?style=flat-square" alt="PAM Wallix y CyberArk"/>
      </p>
      SSH, RDP, VNC y SFTP en pestañas, con splits, túneles y explorador de archivos.<br/><br/>
      Compatible con sistemas <b>PAM</b>: <b>Wallix</b> y <b>CyberArk</b>. SSH con intercambio de claves postcuántico.
    </td>
    <td width="50%" valign="top">
      <h3>Notas y biblioteca</h3>
      <p>
        <img src="https://img.shields.io/badge/Notas-TipTap-0f766e?style=flat-square" alt="Notas"/>
        <img src="https://img.shields.io/badge/PDF-b91c1c?style=flat-square" alt="PDF"/>
        <img src="https://img.shields.io/badge/Joplin-1071D3?style=flat-square" alt="Joplin"/>
        <img src="https://img.shields.io/badge/Nextcloud-0082C9?style=flat-square" alt="Nextcloud"/>
      </p>
      Editor de notas, carpetas, vistas de cuaderno y visores de PDF, imagen y Markdown.<br/><br/>
      Importación desde Joplin y sincronización Nextcloud.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Gestor de contraseñas</h3>
      <p>
        <img src="https://img.shields.io/badge/PQC-AES--256--GCM-7c3aed?style=flat-square" alt="Bóveda postcuántica"/>
        <img src="https://img.shields.io/badge/KeePass-6CAC4D?style=flat-square" alt="KeePass"/>
        <img src="https://img.shields.io/badge/Vaults-334155?style=flat-square" alt="Vaults"/>
      </p>
      Bóveda <b>postcuántica</b> AES-256-GCM, clave maestra y varios vaults.<br/><br/>
      Contraseñas, API keys, wallets y notas seguras. Importación <b>KeePass</b>, navegadores y CSV.
    </td>
    <td width="50%" valign="top">
      <h3>Herramientas de auditoría</h3>
      <p>
        <img src="https://img.shields.io/badge/Red-0369a1?style=flat-square" alt="Red"/>
        <img src="https://img.shields.io/badge/SSL-b45309?style=flat-square" alt="SSL"/>
        <img src="https://img.shields.io/badge/CVSS-be123c?style=flat-square" alt="CVSS"/>
        <img src="https://img.shields.io/badge/DFIR-111827?style=flat-square" alt="Forense"/>
      </p>
      Grabación de sesiones, ping, traceroute, puertos, DNS, WHOIS, certificados SSL y seguridad web.<br/><br/>
      Escáner de vulnerabilidades, CVSS, red local y análisis forense en vivo.
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <a id="agentes-mcp"></a>
      <h3>Agentes MCP</h3>
      <p>
        <img src="https://img.shields.io/badge/MCP-8a2be2?style=flat-square" alt="MCP"/>
        <img src="https://img.shields.io/badge/Cursor-111827?style=flat-square" alt="Cursor"/>
        <img src="https://img.shields.io/badge/Claude-d97706?style=flat-square" alt="Claude"/>
        <img src="https://img.shields.io/badge/promptTicket-0f766e?style=flat-square" alt="promptTicket"/>
      </p>
      Servidor MCP local para Cursor, Claude y otros agentes. Pueden abrir terminales, consultar conexiones, notas y grabaciones. Los secretos se inyectan con <code>promptTicket</code> y no se muestran al modelo.
    </td>
  </tr>
</table>

---

## Descargas

Elige el paquete de tu sistema en la [última release](https://github.com/kalidus/NodeTerm/releases/latest).

<p align="center">
  <a href="https://github.com/kalidus/NodeTerm/releases/latest"><img src="https://img.shields.io/badge/Windows-Setup_.exe-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="Descargar para Windows"/></a>
  <a href="https://github.com/kalidus/NodeTerm/releases/latest"><img src="https://img.shields.io/badge/Linux-AppImage%20%7C%20deb%20%7C%20rpm-FCC624?style=for-the-badge&logo=linux&logoColor=black" alt="Descargar para Linux"/></a>
  <a href="https://github.com/kalidus/NodeTerm/releases/latest"><img src="https://img.shields.io/badge/macOS-dmg_arm64-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Descargar para macOS"/></a>
</p>

| Sistema | Paquetes |
| :--- | :--- |
| **Windows** | Instalador `NodeTerm-Setup-*.exe` y portable `NodeTerm-*.exe` |
| **Linux** | AppImage, `.deb`, `.rpm`, pacman y `.tar.xz` |
| **macOS** | `.dmg` para Apple silicon (arm64) |

<p align="center">
  <a href="https://github.com/kalidus/NodeTerm/releases/latest"><img src="https://img.shields.io/github/v/release/kalidus/NodeTerm?style=flat-square&color=2eb85c&logo=github&label=Release" alt="Última Release"/></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/Changelog-Historial_completo-blue?style=flat-square&logo=markdown" alt="Changelog"/></a>
</p>

Historial completo en **[CHANGELOG.md](CHANGELOG.md)**.

<details>
<summary><strong>Desarrollo local</strong></summary>

```sh
git clone https://github.com/kalidus/NodeTerm.git
cd NodeTerm

# Node.js 24 LTS recomendado (nvm: nvm install && nvm use). Node 26 también está permitido en desarrollo.
# Linux (Arch/CachyOS): sudo pacman -S --needed base-devel python

npm install
npm run dev

# Empaquetar para el sistema actual
npm run dist
```

En Linux, `npm install` repara el binario de Electron si la descarga quedó incompleta. No uses `sudo npm install` dentro del proyecto.

</details>

---

## Arquitectura

<details>
<summary><strong>Stack y estructura</strong></summary>

**Stack**
```
UI:        React 19.3 + PrimeReact 10 + Lucide
Editor:    TipTap 3
Desktop:   Electron 45.8 + Node.js 24 LTS
SSH/SFTP:  ssh2 1.17 + ssh2-sftp-client 12
RDP / VNC: IronRDP WASM (EGFX) + noVNC 1.7
Terminal:  xterm.js 6 + node-pty
Vault:     AES-256-GCM PQC + kdbxweb
MCP:       API local + cliente externo
Build:     Webpack 5 + Babel 7 + electron-builder 26
```

**Estructura**
```
NodeTerm/
├── src/
│   ├── components/     # UI: pestañas, Home, ajustes, herramientas
│   ├── services/       # SSH, SFTP, IronRDP, VNC y vault
│   ├── main/           # Proceso principal, IPC y servidor MCP
│   ├── mcp-servers/    # Servidores MCP adicionales
│   └── assets/         # Iconos y recursos gráficos
├── docs/               # MCP, seguridad y notas de la web
├── main.js             # Arranque de Electron
└── preload.js          # Puente seguro (context isolation)
```

Integración de agentes: [docs/MCP_INTEGRATION.md](docs/MCP_INTEGRATION.md).

</details>

---

<a id="donar"></a>
## Apoyar el proyecto

NodeTerm es un proyecto independiente de código abierto. Si te resulta útil en el día a día:

- Deja una estrella en GitHub para dar visibilidad al proyecto.
- Comparte ideas, reporta fallos o recomienda la herramienta a tu equipo.
- Si quieres apoyar el tiempo de desarrollo, puedes donar.

<p align="left">
  <a href="https://github.com/sponsors/kalidus"><img src="https://img.shields.io/badge/GitHub_Sponsors-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white" height="32" alt="GitHub Sponsors"/></a>
  <a href="https://paypal.me/k4lidus"><img src="https://img.shields.io/badge/PayPal-00457C?style=for-the-badge&logo=paypal&logoColor=white" height="32" alt="PayPal"/></a>
  <a href="https://ko-fi.com/kalidus"><img src="https://img.shields.io/badge/Ko--fi-FF5E5B?style=for-the-badge&logo=ko-fi&logoColor=white" height="32" alt="Ko-fi"/></a>
  <a href="https://buymeacoffee.com/kalidus"><img src="https://img.shields.io/badge/Buy_Me_A_Coffee-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black" height="32" alt="Buy Me A Coffee"/></a>
</p>

<table>
  <tr>
    <td valign="top">
      <details>
        <summary>
          <img src="https://img.shields.io/badge/Ethereum-3C3C3D?style=for-the-badge&logo=ethereum&logoColor=white" height="32" alt="Ethereum"/>
          <img src="https://img.shields.io/badge/QR-238636?style=for-the-badge&logo=qrcode&logoColor=white" height="32" alt="QR"/>
        </summary>
        <p align="center">
          <b>Ethereum / EVM</b> (ETH, Polygon, Arbitrum, BSC)<br/>
          <img src="https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=ethereum:0x7D18e60b2717edA94e6a48d05e6d09038dCf9342" width="130" alt="QR Ethereum"/><br/>
          <sub>Escanea con MetaMask / Rabby / Trust</sub><br/>
          <code>0x7D18e60b2717edA94e6a48d05e6d09038dCf9342</code>
        </p>
      </details>
    </td>
    <td valign="top">
      <details>
        <summary>
          <img src="https://img.shields.io/badge/Solana-9945FF?style=for-the-badge&logo=solana&logoColor=white" height="32" alt="Solana"/>
          <img src="https://img.shields.io/badge/QR-238636?style=for-the-badge&logo=qrcode&logoColor=white" height="32" alt="QR"/>
        </summary>
        <p align="center">
          <b>Solana</b> (SOL, USDC)<br/>
          <img src="https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=solana:DAP3efj9Fvp1uvf8eVse3dMTxxyw2bWLh4snA891iNZh" width="130" alt="QR Solana"/><br/>
          <sub>Escanea con Phantom / Solflare</sub><br/>
          <code>DAP3efj9Fvp1uvf8eVse3dMTxxyw2bWLh4snA891iNZh</code>
        </p>
      </details>
    </td>
  </tr>
</table>

---

## Contribuciones

- Fallos: [Bug report](https://github.com/kalidus/NodeTerm/issues/new?template=bug_report.yml). Incluye sistema operativo, versión de NodeTerm y pasos para reproducir.
- Ideas: [Discussions / Ideas](https://github.com/kalidus/NodeTerm/discussions/new?category=ideas) o [Feature request](https://github.com/kalidus/NodeTerm/issues/new?template=feature_request.yml).
- Dudas de uso: [Discussions / Q&A](https://github.com/kalidus/NodeTerm/discussions/new?category=q-a).

Si quieres enviar código: fork, rama, commit, push y Pull Request.

---

## Licencia

GPL-3.0. Licencia comercial: ver [LICENSE-COMMERCIAL.md](docs/legal/LICENSE-COMMERCIAL.md). Las versiones 1.7.6 e inferiores siguen en ISC. Hecho por [kalidus](https://github.com/kalidus).
