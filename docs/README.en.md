<div align="center">

  <img src="../src/assets/app-icon.png" alt="NodeTerm Logo" width="80" style="border-radius:16px;"/>

  # NodeTerm

  <b>All-in-one remote access client: SSH, RDP, VNC, and SFTP, with an encrypted vault, network tools, and MCP agents in a multi-tab workspace.</b>

  <p align="center">
    <a href="../README.md"><img src="https://img.shields.io/badge/Language-🇪🇸_Español-lightgrey?style=flat-square" alt="Español"/></a>
    <a href="README.en.md"><img src="https://img.shields.io/badge/Language-🇬🇧_English-blue?style=flat-square" alt="English"/></a>
  </p>

  <p align="center">
    <a href="https://github.com/kalidus/NodeTerm/releases"><img src="https://img.shields.io/github/v/release/kalidus/NodeTerm?style=flat-square&color=2eb85c&logo=github&label=Version" alt="Latest Release"/></a>
    <a href="https://github.com/kalidus/NodeTerm/releases"><img src="https://img.shields.io/badge/Platforms-Windows%20%7C%20Linux%20%7C%20macOS-blue?style=flat-square&logo=electron" alt="Platforms"/></a>
    <a href="#mcp-agents"><img src="https://img.shields.io/badge/AI-MCP-8a2be2?style=flat-square" alt="MCP Server"/></a>
    <a href="https://github.com/kalidus/NodeTerm/releases"><img src="https://img.shields.io/github/downloads/kalidus/NodeTerm/total?style=flat-square&color=007acc&logo=github&label=Downloads" alt="Total Downloads"/></a>
    <a href="https://github.com/kalidus/NodeTerm/stargazers"><img src="https://img.shields.io/github/stars/kalidus/NodeTerm?style=flat-square&color=ffb900&logo=github&label=Stars" alt="GitHub Stars"/></a>
    <a href="../LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="GPL-3.0 License"/></a>
    <a href="#donate"><img src="https://img.shields.io/badge/Donate-☕-FFDD00?style=flat-square&logo=buy-me-a-coffee&logoColor=black" alt="Donate"/></a>
  </p>

  <p align="center">
    <a href="https://github.com/kalidus/NodeTerm/releases/latest">
      <img src="https://img.shields.io/badge/Download_NodeTerm-238636?style=for-the-badge&logo=github" alt="Download NodeTerm"/>
    </a>
    &nbsp;
    <a href="https://kalidus.github.io/NodeTerm/">
      <img src="https://img.shields.io/badge/Website-kalidus.github.io%2FNodeTerm-0d47a1?style=for-the-badge" alt="NodeTerm website"/>
    </a>
    &nbsp;
    <a href="#downloads">
      <img src="https://img.shields.io/badge/See_packages-1f6feb?style=for-the-badge" alt="See packages"/>
    </a>
  </p>

  <img src="../website/assets/screenshot-home.jpg" alt="NodeTerm home screen" width="85%"/>

</div>

---

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Session manager</h3>
      <p>
        <img src="https://img.shields.io/badge/SSH-1f6feb?style=flat-square" alt="SSH"/>
        <img src="https://img.shields.io/badge/RDP-238636?style=flat-square" alt="RDP"/>
        <img src="https://img.shields.io/badge/VNC-d97706?style=flat-square" alt="VNC"/>
        <img src="https://img.shields.io/badge/SFTP-0891b2?style=flat-square" alt="SFTP"/>
        <img src="https://img.shields.io/badge/PAM-Wallix%20%7C%20CyberArk-6f42c1?style=flat-square" alt="PAM Wallix and CyberArk"/>
      </p>
      SSH, RDP, VNC, and SFTP in tabs, with splits, tunnels, and a file explorer.<br/><br/>
      Compatible with <b>PAM</b> systems: <b>Wallix</b> and <b>CyberArk</b>. SSH with post-quantum key exchange.
    </td>
    <td width="50%" valign="top">
      <h3>Notes and library</h3>
      <p>
        <img src="https://img.shields.io/badge/Notes-TipTap-0f766e?style=flat-square" alt="Notes"/>
        <img src="https://img.shields.io/badge/PDF-b91c1c?style=flat-square" alt="PDF"/>
        <img src="https://img.shields.io/badge/Joplin-1071D3?style=flat-square" alt="Joplin"/>
        <img src="https://img.shields.io/badge/Nextcloud-0082C9?style=flat-square" alt="Nextcloud"/>
      </p>
      Notes editor, folders, notebook views, and PDF, image, and Markdown viewers.<br/><br/>
      Import from Joplin and Nextcloud sync.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Password manager</h3>
      <p>
        <img src="https://img.shields.io/badge/PQC-AES--256--GCM-7c3aed?style=flat-square" alt="Post-quantum vault"/>
        <img src="https://img.shields.io/badge/KeePass-6CAC4D?style=flat-square" alt="KeePass"/>
        <img src="https://img.shields.io/badge/Vaults-334155?style=flat-square" alt="Vaults"/>
      </p>
      <b>Post-quantum</b> AES-256-GCM vault, master password, and multiple vaults.<br/><br/>
      Passwords, API keys, wallets, and secure notes. Import from <b>KeePass</b>, browsers, and CSV.
    </td>
    <td width="50%" valign="top">
      <h3>Audit tools</h3>
      <p>
        <img src="https://img.shields.io/badge/Network-0369a1?style=flat-square" alt="Network"/>
        <img src="https://img.shields.io/badge/SSL-b45309?style=flat-square" alt="SSL"/>
        <img src="https://img.shields.io/badge/CVSS-be123c?style=flat-square" alt="CVSS"/>
        <img src="https://img.shields.io/badge/DFIR-111827?style=flat-square" alt="Forensics"/>
      </p>
      Session recording, ping, traceroute, ports, DNS, WHOIS, SSL certificates, and web security.<br/><br/>
      Vulnerability scanner, CVSS, local network, and live forensic analysis.
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <a id="mcp-agents"></a>
      <h3>MCP agents</h3>
      <p>
        <img src="https://img.shields.io/badge/MCP-8a2be2?style=flat-square" alt="MCP"/>
        <img src="https://img.shields.io/badge/Cursor-111827?style=flat-square" alt="Cursor"/>
        <img src="https://img.shields.io/badge/Claude-d97706?style=flat-square" alt="Claude"/>
        <img src="https://img.shields.io/badge/promptTicket-0f766e?style=flat-square" alt="promptTicket"/>
      </p>
      Local MCP server for Cursor, Claude, and other agents. They can open terminals and query connections, notes, and recordings. Secrets are injected with <code>promptTicket</code> and never shown to the model.
    </td>
  </tr>
</table>

---

## Downloads

Pick the package for your system from the [latest release](https://github.com/kalidus/NodeTerm/releases/latest).

<p align="center">
  <a href="https://github.com/kalidus/NodeTerm/releases/latest"><img src="https://img.shields.io/badge/Windows-Setup_.exe-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows"/></a>
  <a href="https://github.com/kalidus/NodeTerm/releases/latest"><img src="https://img.shields.io/badge/Linux-AppImage%20%7C%20deb%20%7C%20rpm-FCC624?style=for-the-badge&logo=linux&logoColor=black" alt="Download for Linux"/></a>
  <a href="https://github.com/kalidus/NodeTerm/releases/latest"><img src="https://img.shields.io/badge/macOS-dmg_arm64-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Download for macOS"/></a>
</p>

| System | Packages |
| :--- | :--- |
| **Windows** | Installer `NodeTerm-Setup-*.exe` and portable `NodeTerm-*.exe` |
| **Linux** | AppImage, `.deb`, `.rpm`, pacman, and `.tar.xz` |
| **macOS** | `.dmg` for Apple silicon (arm64) |

<p align="center">
  <a href="https://github.com/kalidus/NodeTerm/releases/latest"><img src="https://img.shields.io/github/v/release/kalidus/NodeTerm?style=flat-square&color=2eb85c&logo=github&label=Release" alt="Latest Release"/></a>
  <a href="../CHANGELOG.md"><img src="https://img.shields.io/badge/Changelog-Full_history-blue?style=flat-square&logo=markdown" alt="Changelog"/></a>
</p>

Full history in **[CHANGELOG.md](../CHANGELOG.md)**.

<details>
<summary><strong>Local development</strong></summary>

```sh
git clone https://github.com/kalidus/NodeTerm.git
cd NodeTerm

# Node.js 24 LTS recommended (nvm: nvm install && nvm use). Node 26 is also allowed for development.
# Linux (Arch/CachyOS): sudo pacman -S --needed base-devel python

npm install
npm run dev

# Package for the current system
npm run dist
```

On Linux, `npm install` repairs the Electron binary if the download was interrupted. Do not run `sudo npm install`.

</details>

---

## Architecture

<details>
<summary><strong>Stack and structure</strong></summary>

**Stack**
```
UI:        React 19.3 + PrimeReact 10 + Lucide
Editor:    TipTap 3
Desktop:   Electron 45.8 + Node.js 24 LTS
SSH/SFTP:  ssh2 1.17 + ssh2-sftp-client 12
RDP / VNC: IronRDP WASM (EGFX) + noVNC 1.7
Terminal:  xterm.js 6 + node-pty
Vault:     AES-256-GCM PQC + kdbxweb
MCP:       Local API + external client
Build:     Webpack 5 + Babel 7 + electron-builder 26
```

**Structure**
```
NodeTerm/
├── src/
│   ├── components/     # UI: tabs, Home, settings, tools
│   ├── services/       # SSH, SFTP, IronRDP, VNC, and vault
│   ├── main/           # Main process, IPC, and MCP server
│   ├── mcp-servers/    # Additional MCP servers
│   └── assets/         # Icons and graphic assets
├── docs/               # MCP, security, and website notes
├── main.js             # Electron startup
└── preload.js          # Secure bridge (context isolation)
```

Agent integration: [MCP_INTEGRATION.md](MCP_INTEGRATION.md).

</details>

---

<a id="donate"></a>
## Support the project

NodeTerm is an independent open-source project. If it helps your daily work:

- Star the repo on GitHub to give the project more visibility.
- Share ideas, report bugs, or recommend it to your team.
- If you want to support development time, you can donate.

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
          <img src="https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=ethereum:0x7D18e60b2717edA94e6a48d05e6d09038dCf9342" width="130" alt="Ethereum QR"/><br/>
          <sub>Scan with MetaMask / Rabby / Trust</sub><br/>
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
          <img src="https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=solana:DAP3efj9Fvp1uvf8eVse3dMTxxyw2bWLh4snA891iNZh" width="130" alt="Solana QR"/><br/>
          <sub>Scan with Phantom / Solflare</sub><br/>
          <code>DAP3efj9Fvp1uvf8eVse3dMTxxyw2bWLh4snA891iNZh</code>
        </p>
      </details>
    </td>
  </tr>
</table>

---

## Contributions

- Bugs: [Bug report](https://github.com/kalidus/NodeTerm/issues/new?template=bug_report.yml). Include operating system, NodeTerm version, and steps to reproduce.
- Ideas: [Discussions / Ideas](https://github.com/kalidus/NodeTerm/discussions/new?category=ideas) or [Feature request](https://github.com/kalidus/NodeTerm/issues/new?template=feature_request.yml).
- Usage questions: [Discussions / Q&A](https://github.com/kalidus/NodeTerm/discussions/new?category=q-a).

To send code: fork, branch, commit, push, and open a Pull Request.

---

## License

GPL-3.0. Commercial licensing: see [LICENSE-COMMERCIAL.md](legal/LICENSE-COMMERCIAL.md). Versions 1.7.6 and earlier remain under ISC. Made by [kalidus](https://github.com/kalidus).
