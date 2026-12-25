const { ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile, exec } = require('child_process');
const { getNodeTermDataDir } = require('./file-utils');
const {
  isSafeStorageEncryptionAvailable,
  encryptSafeStorageString,
  decryptSafeStorageString
} = require('./safe-storage');

function getConfigDir() {
  return getNodeTermDataDir();
}

function getSecurityConfigPath() {
  return path.join(getConfigDir(), 'security.json');
}

function ensureConfigDir() {
  const dir = getConfigDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readJsonFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return {};
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return {};
  }
}

function writeJsonFile(filePath, data) {
  ensureConfigDir();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  try { fs.chmodSync(filePath, 0o600); } catch (_) { /* win */ }
}

async function readSecuritySecret(security, field) {
  if (!security || !field) return '';
  const encField = `${field}Encrypted`;
  if (security[encField] && await isSafeStorageEncryptionAvailable(safeStorage)) {
    try {
      const { result, shouldReEncrypt } = await decryptSafeStorageString(Buffer.from(security[encField], 'base64'), safeStorage);
      if (shouldReEncrypt && result) {
        await writeSecuritySecret(security, field, result);
        security.updatedAt = new Date().toISOString();
        writeJsonFile(getSecurityConfigPath(), security);
      }
      return result || '';
    } catch (e) {
      console.warn(`[AI-CLI] No se pudo descifrar ${field}:`, e?.message || e);
    }
  }
  return typeof security[field] === 'string' ? security[field] : '';
}

async function writeSecuritySecret(security, field, value) {
  const encField = `${field}Encrypted`;
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    delete security[field];
    delete security[encField];
    return;
  }
  if (await isSafeStorageEncryptionAvailable(safeStorage)) {
    try {
      const encrypted = await encryptSafeStorageString(trimmed, safeStorage);
      security[encField] = encrypted.toString('base64');
      delete security[field];
      return;
    } catch (e) {
      console.warn(`[AI-CLI] safeStorage falló para ${field}:`, e?.message || e);
    }
  }
  security[field] = trimmed;
  delete security[encField];
}

function execFileAsync(command, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    execFile(command, args, options, (error, stdout, stderr) => {
      if (error) {
        reject({
          ...error,
          stdout: stdout || '',
          stderr: stderr || ''
        });
        return;
      }
      resolve({ stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

async function runWindowsCommand(command) {
  const errors = [];
  const cmdExe = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe';
  try {
    return await execFileAsync(
      cmdExe,
      ['/d', '/s', '/c', command],
      {
        windowsHide: true,
        timeout: 8 * 60 * 1000,
        maxBuffer: 10 * 1024 * 1024
      }
    );
  } catch (err) {
    errors.push(`cmd.exe: ${err?.message || err}`);
  }

  const powershellExe = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  try {
    return await execFileAsync(
      powershellExe,
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
      {
        windowsHide: true,
        timeout: 8 * 60 * 1000,
        maxBuffer: 10 * 1024 * 1024
      }
    );
  } catch (err) {
    errors.push(`powershell.exe: ${err?.message || err}`);
  }

  try {
    return await new Promise((resolve, reject) => {
      exec(
        command,
        {
          windowsHide: true,
          timeout: 8 * 60 * 1000,
          maxBuffer: 10 * 1024 * 1024
        },
        (error, stdout, stderr) => {
          if (error) {
            reject({
              ...error,
              stdout: stdout || '',
              stderr: stderr || ''
            });
            return;
          }
          resolve({ stdout: stdout || '', stderr: stderr || '' });
        }
      );
    });
  } catch (err) {
    errors.push(`exec fallback: ${err?.message || err}`);
  }

  throw new Error(`No se pudo ejecutar comando en Windows. Detalle: ${errors.join(' | ')}`);
}

function createAiCliHandler(options) {
  const {
    channelPrefix,
    configFileName,
    securityKeyField = null,
    securityKeyOutputName = null,
    npmPackage = null,
    binaryNamesWin = [`${channelPrefix}.cmd`, `${channelPrefix}.exe`, channelPrefix],
    binaryNamesUnix = [channelPrefix],
    hasDefaultModel = false,
    versionFlag = '--version',
    installPs1Url = null,
    installShUrl = null,
    installScriptBasename = null,
    getDefaultBinaryCandidates = null,
    uninstallMessage = null,
    persistDiscoveredPath = false
  } = options;

  const configFilePath = () => path.join(getConfigDir(), configFileName);

  function persistBinaryPath(binaryPath) {
    if (!persistDiscoveredPath || !binaryPath || !fs.existsSync(binaryPath)) return;
    const current = readJsonFile(configFilePath());
    if (String(current.binaryPath || '').trim()) return;
    writeJsonFile(configFilePath(), {
      ...current,
      binaryPath,
      updatedAt: new Date().toISOString()
    });
  }

  async function getConfig() {
    const config = readJsonFile(configFilePath());
    const security = securityKeyField ? readJsonFile(getSecurityConfigPath()) : {};

    const result = {
      binaryPath: config.binaryPath || '',
      extraArgs: config.extraArgs || ''
    };

    if (hasDefaultModel) {
      result.defaultModel = config.defaultModel || '';
    }

    if (securityKeyField && securityKeyOutputName) {
      // Main process (ClaudeProcessManager, etc.) necesita el secreto en claro
      result[securityKeyOutputName] = await readSecuritySecret(security, securityKeyField);
    }

    return result;
  }

  function sanitizeConfig(inputConfig = {}) {
    const sanitized = {
      binaryPath: String(inputConfig.binaryPath || '').trim(),
      extraArgs: String(inputConfig.extraArgs || '').trim()
    };

    if (hasDefaultModel) {
      sanitized.defaultModel = String(inputConfig.defaultModel || '').trim();
    }

    return sanitized;
  }

  function validateConfig(inputConfig = {}) {
    const normalized = sanitizeConfig(inputConfig);
    if (normalized.binaryPath && !fs.existsSync(normalized.binaryPath)) {
      return {
        valid: false,
        error: `No existe el binario en la ruta configurada: ${normalized.binaryPath}`
      };
    }
    return { valid: true };
  }

  async function findBinaryPath() {
    const config = await getConfig();
    const customPath = String(config.binaryPath || '').trim();
    if (customPath && fs.existsSync(customPath)) {
      return customPath;
    }

    if (typeof getDefaultBinaryCandidates === 'function') {
      for (const candidate of getDefaultBinaryCandidates() || []) {
        if (candidate && fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }

    const isWin = process.platform === 'win32';
    const names = isWin ? binaryNamesWin : binaryNamesUnix;
    const lookupCmd = isWin ? 'where' : 'which';

    for (const name of names) {
      try {
        const result = await execFileAsync(lookupCmd, [name], { windowsHide: true });
        const firstLine = String(result.stdout || '').split(/\r?\n/).find(Boolean);
        if (firstLine && firstLine.trim()) {
          return firstLine.trim();
        }
      } catch {
        // continuar buscando el siguiente candidato
      }
    }

    return null;
  }

  async function getCliStatus() {
    const binaryPath = await findBinaryPath();
    if (!binaryPath) {
      return {
        installed: false,
        binaryPath: null,
        version: null
      };
    }

    persistBinaryPath(binaryPath);

    try {
      const { stdout } = await execFileAsync(binaryPath, [versionFlag], { windowsHide: true });
      return {
        installed: true,
        binaryPath,
        version: String(stdout || '').trim() || 'unknown'
      };
    } catch {
      return {
        installed: true,
        binaryPath,
        version: 'unknown'
      };
    }
  }

  async function installFromUrl() {
    ensureConfigDir();
    const base = installScriptBasename || `${channelPrefix}-install`;
    const timeoutMs = 20 * 60 * 1000;

    if (process.platform === 'win32') {
      if (!installPs1Url) throw new Error(`No hay URL de instalación Windows para ${channelPrefix}`);
      const scriptPath = path.join(getConfigDir(), `_${base}.ps1`);
      const powershellExe = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
      const safeOut = scriptPath.replace(/'/g, "''");
      await execFileAsync(
        powershellExe,
        [
          '-NoProfile',
          '-ExecutionPolicy', 'Bypass',
          '-Command',
          `Invoke-WebRequest -Uri '${installPs1Url}' -OutFile '${safeOut}'`
        ],
        { windowsHide: true, timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }
      );
      await execFileAsync(
        powershellExe,
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        { windowsHide: true, timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }
      );
      return;
    }

    if (!installShUrl) throw new Error(`No hay URL de instalación Unix para ${channelPrefix}`);
    const scriptPath = path.join(getConfigDir(), `_${base}.sh`);
    await execFileAsync(
      'curl',
      ['-fsSL', installShUrl, '-o', scriptPath],
      { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }
    );
    await execFileAsync(
      'bash',
      [scriptPath],
      { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }
    );
  }

  async function installCli() {
    if (installPs1Url || installShUrl) {
      await installFromUrl();
      const binaryPath = await findBinaryPath();
      if (binaryPath) {
        persistBinaryPath(binaryPath);
        return getCliStatus();
      }
      const expected = typeof getDefaultBinaryCandidates === 'function'
        ? (getDefaultBinaryCandidates() || []).join(', ')
        : '(PATH)';
      throw new Error(
        `La instalación terminó pero no se encontró el binario de ${channelPrefix}. ` +
        `Ruta esperada: ${expected}.`
      );
    }

    if (!npmPackage) {
      throw new Error(`No hay método de instalación configurado para ${channelPrefix}`);
    }

    if (process.platform === 'win32') {
      await runWindowsCommand(`npm install -g ${npmPackage}`);
    } else {
      await execFileAsync(
        'npm',
        ['install', '-g', npmPackage],
        {
          windowsHide: true,
          timeout: 8 * 60 * 1000,
          maxBuffer: 10 * 1024 * 1024
        }
      );
    }

    const status = await getCliStatus();
    if (!status.installed) {
      throw new Error(`La instalación terminó pero no se encontró el binario de ${channelPrefix} en PATH`);
    }
    return status;
  }

  async function uninstallCli() {
    if (uninstallMessage) {
      throw new Error(uninstallMessage);
    }
    if (!npmPackage) {
      throw new Error(`${channelPrefix} no ofrece desinstalación automática desde NodeTerm.`);
    }
    if (process.platform === 'win32') {
      await runWindowsCommand(`npm uninstall -g ${npmPackage}`);
    } else {
      await execFileAsync(
        'npm',
        ['uninstall', '-g', npmPackage],
        {
          windowsHide: true,
          timeout: 8 * 60 * 1000,
          maxBuffer: 10 * 1024 * 1024
        }
      );
    }
  }

  function registerHandlers() {
    ipcMain.handle(`${channelPrefix}:get-config`, async () => {
      const config = await getConfig();
      if (securityKeyOutputName && config[securityKeyOutputName]) {
        return {
          ...config,
          [securityKeyOutputName]: '********'
        };
      }
      return config;
    });

    ipcMain.handle(`${channelPrefix}:set-config`, async (event, payload = {}) => {
      try {
        let secValue = undefined;
        const rest = { ...payload };

        if (securityKeyOutputName && securityKeyOutputName in payload) {
          secValue = payload[securityKeyOutputName];
          delete rest[securityKeyOutputName];
        }

        const normalized = sanitizeConfig(rest);
        const validation = validateConfig(normalized);
        if (!validation.valid) {
          return { success: false, error: validation.error };
        }

        const current = readJsonFile(configFilePath());
        writeJsonFile(configFilePath(), {
          ...current,
          ...normalized,
          updatedAt: new Date().toISOString()
        });

        if (securityKeyField && typeof secValue === 'string' && secValue !== '********') {
          const security = readJsonFile(getSecurityConfigPath());
          await writeSecuritySecret(security, securityKeyField, secValue);
          security.updatedAt = new Date().toISOString();
          writeJsonFile(getSecurityConfigPath(), security);
        }

        return { success: true };
      } catch (error) {
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle(`${channelPrefix}:validate-config`, async (event, payload = {}) => {
      const merged = {
        ...(await getConfig()),
        ...payload
      };
      return validateConfig(merged);
    });

    ipcMain.handle(`${channelPrefix}:cli-status`, async () => {
      try {
        const status = await getCliStatus();
        return { success: true, ...status };
      } catch (error) {
        return { success: false, error: error.message || `No se pudo verificar ${channelPrefix} CLI` };
      }
    });

    ipcMain.handle(`${channelPrefix}:cli-install`, async () => {
      try {
        const status = await installCli();
        return { success: true, ...status };
      } catch (error) {
        const details = (error.stderr || error.stdout || error.message || 'Error desconocido').toString();
        return { success: false, error: details };
      }
    });

    ipcMain.handle(`${channelPrefix}:cli-uninstall`, async () => {
      try {
        await uninstallCli();
        return { success: true };
      } catch (error) {
        const details = (error.stderr || error.stdout || error.message || 'Error desconocido').toString();
        return { success: false, error: details };
      }
    });
  }

  return {
    getConfig,
    sanitizeConfig,
    validateConfig,
    findBinaryPath,
    getCliStatus,
    installCli,
    uninstallCli,
    registerHandlers
  };
}

module.exports = {
  createAiCliHandler,
  execFileAsync,
  runWindowsCommand
};
