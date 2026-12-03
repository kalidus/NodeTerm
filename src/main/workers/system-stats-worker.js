// system-stats-worker.js
// ⚠️  SIN SUBPROCESOS EXTERNOS: nvidia-smi, sensors, df, wmic y PowerShell se
// evitan. En Linux usamos /proc y /sys; en Windows os.cpus() + fs.statfsSync.

const os = require('os');
const fs = require('fs');

let lastCpuTimes = null;
let lastCpuPerCore = null;

let detectedOsPrettyName = '';
if (process.platform === 'linux') {
  try {
    const osRelease = fs.readFileSync('/etc/os-release', 'utf8');
    const match = osRelease.match(/^PRETTY_NAME="?([^"\n]+)"?/m);
    if (match) {
      detectedOsPrettyName = match[1];
    }
  } catch (_) {}
} else if (process.platform === 'darwin') {
  detectedOsPrettyName = 'macOS';
} else if (process.platform === 'win32') {
  detectedOsPrettyName = 'Windows';
}

let lastNetStats = null;
let lastNetTime = null;
let lastDiskSampleAt = 0;
const DISK_SAMPLE_INTERVAL_MS = process.platform === 'win32' ? 60000 : 15000;

function readCpuLoadFromOs() {
  const cpus = os.cpus() || [];
  if (!cpus.length) {
    return { usage: 0, cores: 0, model: 'CPU', perCpuLoad: [] };
  }

  const totals = cpus.map((cpu) => {
    const t = cpu.times || {};
    const idle = Number(t.idle) || 0;
    const total = Object.values(t).reduce((acc, v) => acc + (Number(v) || 0), 0);
    return { idle, total, model: cpu.model || 'CPU' };
  });

  let usage = 0;
  let perCpuLoad = [];
  if (lastCpuTimes && lastCpuPerCore && lastCpuPerCore.length === totals.length) {
    let idleDelta = 0;
    let totalDelta = 0;
    perCpuLoad = totals.map((cur, idx) => {
      const prev = lastCpuPerCore[idx];
      const dIdle = Math.max(0, cur.idle - prev.idle);
      const dTotal = Math.max(0, cur.total - prev.total);
      idleDelta += dIdle;
      totalDelta += dTotal;
      if (dTotal <= 0) return 0;
      return Math.round((1 - dIdle / dTotal) * 1000) / 10;
    });
    usage = totalDelta > 0 ? Math.round((1 - idleDelta / totalDelta) * 1000) / 10 : 0;
  }

  lastCpuTimes = Date.now();
  lastCpuPerCore = totals;

  return {
    usage,
    cores: totals.length,
    model: totals[0]?.model || 'CPU',
    perCpuLoad
  };
}

function readWindowsSystemDiskSync() {
  try {
    if (typeof fs.statfsSync !== 'function') return [];
    const drive = String(process.env.SystemDrive || 'C:').replace(/\\+$/, '');
    const root = /:$/.test(drive) ? `${drive}\\` : `${drive}\\`;
    const stat = fs.statfsSync(root);
    const total = Number(stat.blocks) * Number(stat.bsize);
    const free = Number(stat.bfree) * Number(stat.bsize);
    const used = total - free;
    if (!(total > 0)) return [];
    return [{
      name: drive,
      mount: root,
      used: Math.round(used / (1024 ** 3) * 10) / 10,
      total: Math.round(total / (1024 ** 3) * 10) / 10,
      percentage: Math.round((used / total) * 100),
      isNetwork: false
    }];
  } catch (_) {
    return [];
  }
}
let lastValidStats = {
  cpu: { usage: 0, cores: 0, model: 'Iniciando...', perCpuLoad: [] },
  memory: { used: 0, total: 0, free: 0, percentage: 0 },
  disks: [],
  network: { download: 0, upload: 0 },
  networkInterfaces: [],
  hostname: '',
  ip: '',
  temperature: { cpu: 0, gpu: 0 },
  platform: process.platform,
  arch: os.arch(),
  kernel: os.release(),
  osVersion: (typeof os.version === 'function' ? os.version() : ''),
  osPrettyName: detectedOsPrettyName,
  uptime: ''
};

// ── Temperatura CPU desde /sys/class/thermal (sin subprocesos) ──
function readCpuTempSync() {
  try {
    const base = '/sys/class/thermal';
    const zones = fs.readdirSync(base).filter(z => z.startsWith('thermal_zone'));
    const temps = [];
    for (const zone of zones) {
      try {
        const type = fs.readFileSync(`${base}/${zone}/type`, 'utf8').trim();
        if (/cpu|acpi|x86_pkg|coretemp|tdie|tccd/i.test(type)) {
          const raw = parseInt(fs.readFileSync(`${base}/${zone}/temp`, 'utf8').trim(), 10);
          if (!isNaN(raw) && raw > 0) temps.push(raw / 1000);
        }
      } catch (_) {}
    }
    return temps.length > 0 ? Math.round(Math.max(...temps) * 10) / 10 : 0;
  } catch (_) { return 0; }
}

// ── Discos desde /proc/mounts + statfsSync (sin subprocesos) ──
function readDisksSync() {
  try {
    const lines = fs.readFileSync('/proc/mounts', 'utf8').split('\n').filter(Boolean);
    const results = [];
    const seen = new Set();
    const SKIP_FS = /^(proc|sysfs|devtmpfs|devpts|tmpfs|cgroup|cgroup2|pstore|bpf|tracefs|debugfs|securityfs|autofs|hugetlbfs|mqueue|fusectl|configfs|efivarfs|nsfs|overlay|squashfs|ramfs|udev|fuse\.gvfsd|fuse\.portal)$/i;
    for (const line of lines) {
      const parts = line.split(' ');
      if (parts.length < 3) continue;
      const [dev, mount, fstype] = parts;
      if (SKIP_FS.test(fstype)) continue;
      if (/^\/(?:sys|proc|dev\/pts|run)/.test(mount)) continue;
      if (seen.has(mount)) continue;
      seen.add(mount);
      try {
        const stat = fs.statfsSync(mount);
        const total = stat.blocks * stat.bsize;
        const free = stat.bfree * stat.bsize;
        const used = total - free;
        if (total < 1024 * 1024) continue;
        const isNetwork = /\b(cifs|smb|nfs|sshfs|fuse\.sshfs|davfs)\b/i.test(fstype) || dev.startsWith('//') || dev.startsWith('\\\\');
        results.push({
          name: dev,
          mount,
          used: Math.round(used / (1024 ** 3) * 10) / 10,
          total: Math.round(total / (1024 ** 3) * 10) / 10,
          percentage: total > 0 ? Math.round((used / total) * 100) : 0,
          isNetwork
        });
      } catch (_) {}
    }
    if (process.platform === 'darwin') {
      const root = results.find(d => d.mount === '/');
      return root ? [{ ...root, name: 'Macintosh HD' }] : results;
    }
    return results;
  } catch (_) { return []; }
}

// ── Red desde /proc/net/dev (sin subprocesos) ──
function readNetRaw() {
  try {
    const lines = fs.readFileSync('/proc/net/dev', 'utf8').split('\n');
    const ifaces = [];
    for (const line of lines) {
      const t = line.trim();
      if (!t || t.startsWith('Inter') || t.startsWith('face')) continue;
      const ci = t.indexOf(':');
      if (ci < 0) continue;
      const name = t.substring(0, ci).trim();
      if (name === 'lo') continue;
      const vals = t.substring(ci + 1).trim().split(/\s+/);
      if (vals.length < 10) continue;
      ifaces.push({ iface: name, rx_bytes: parseInt(vals[0], 10) || 0, tx_bytes: parseInt(vals[8], 10) || 0 });
    }
    return ifaces;
  } catch (_) { return []; }
}

function isIpv4Family(addr) {
  return !!addr && (addr.family === 'IPv4' || addr.family === 4);
}

function isIpv6Family(addr) {
  return !!addr && (addr.family === 'IPv6' || addr.family === 6);
}

function ifacePriorityPenalty(name) {
  const n = String(name || '').toLowerCase();
  if (n === 'lo' || n === 'loopback') return 100;
  if (/(docker|veth|virbr|br-|cni|flannel|cali|podman|vbox|vmnet|virtualbox|vmware|hyper-v|vethernet|wsl|tailscale|zerotier|^zt|tun|tap|^wg|ppp|bluetooth)/.test(n)) {
    return 40;
  }
  return 0;
}

// Interfaz de la ruta por defecto (métrica más baja). Solo Linux, sin subprocesos.
function readDefaultRouteIface() {
  if (process.platform !== 'linux') return '';
  try {
    const lines = fs.readFileSync('/proc/net/route', 'utf8').split('\n').slice(1);
    let bestName = '';
    let bestMetric = Infinity;
    for (const line of lines) {
      const cols = line.trim().split(/\s+/);
      if (cols.length < 7 || cols[1] !== '00000000') continue;
      const metric = parseInt(cols[6], 10);
      if (!Number.isFinite(metric) || metric >= bestMetric) continue;
      bestMetric = metric;
      bestName = cols[0];
    }
    return bestName;
  } catch (_) {
    return '';
  }
}

function pickPrimaryIp(ifaces, preferredIface) {
  let bestIp = '';
  let bestScore = -Infinity;
  for (const iface of ifaces) {
    const ip4 = iface.ip4 && iface.ip4 !== '0.0.0.0' && !iface.ip4.startsWith('169.254.') ? iface.ip4 : '';
    const ip6raw = String(iface.ip6 || '').toLowerCase();
    const ip6 = iface.ip6 && ip6raw !== '::1' && !ip6raw.startsWith('fe80:') ? iface.ip6 : '';
    const ip = ip4 || ip6;
    if (!ip) continue;
    let score = ip4 ? 100 : 10;
    if (preferredIface && iface.iface === preferredIface && ip4) score += 50;
    score -= ifacePriorityPenalty(iface.iface);
    if (score > bestScore) {
      bestScore = score;
      bestIp = ip;
    }
  }
  return bestIp;
}

function formatUptimeSeconds(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const days = Math.floor(s / 86400);
  if (days > 0) return `${days}d`;
  const hours = Math.floor((s % 86400) / 3600);
  if (hours > 0) return `${hours}h`;
  return `${Math.floor((s % 3600) / 60)}m`;
}

// ── IPs desde os.networkInterfaces() (sin subprocesos) ──
function readNetIfaces() {
  try {
    return Object.entries(os.networkInterfaces() || {}).reduce((acc, [name, addrs]) => {
      if (!addrs) return acc;
      const ip4 = addrs.find(a => isIpv4Family(a) && !a.internal)?.address || '';
      const ip6 = addrs.find(a => isIpv6Family(a) && !a.internal && !String(a.address || '').toLowerCase().startsWith('fe80:'))?.address || '';
      if (ip4 || ip6) {
        const mac = addrs.find(a => a.mac && a.mac !== '00:00:00:00:00:00')?.mac || '';
        acc.push({ iface: name, ip4, ip6, mac, operstate: 'unknown', rx_speed: 0, tx_speed: 0 });
      }
      return acc;
    }, []);
  } catch (_) { return []; }
}

async function getSystemStats() {
  // Uptime
  let uptime = '';
  try {
    uptime = formatUptimeSeconds(os.uptime());
  } catch (_) {}

  const stats = {
    cpu: { ...lastValidStats.cpu },
    memory: { ...lastValidStats.memory },
    disks: [...lastValidStats.disks],
    network: { ...lastValidStats.network },
    networkInterfaces: Array.isArray(lastValidStats.networkInterfaces) ? [...lastValidStats.networkInterfaces] : [],
    hostname: os.hostname(),
    ip: lastValidStats.ip || '',
    temperature: { ...lastValidStats.temperature },
    platform: process.platform,
    arch: os.arch(),
    kernel: os.release(),
    osVersion: (typeof os.version === 'function' ? os.version() : ''),
    osPrettyName: detectedOsPrettyName || lastValidStats.osPrettyName || '',
    uptime
  };

  // ── Memoria (os.* — sin subprocesos) ──
  try {
    const total = os.totalmem(), free = os.freemem(), used = total - free;
    if (total > 0) {
      stats.memory.total = Math.round(total / (1024 ** 3) * 10) / 10;
      stats.memory.used = Math.round(used / (1024 ** 3) * 10) / 10;
      stats.memory.free = Math.round(free / (1024 ** 3) * 10) / 10;
      stats.memory.percentage = Math.round((used / total) * 1000) / 10;
    }
  } catch (_) {}

  // ── CPU load (os.cpus().times — sin subprocesos en Windows/Linux/macOS) ──
  try {
    const cpuData = readCpuLoadFromOs();
    stats.cpu.usage = cpuData.usage;
    stats.cpu.cores = cpuData.cores;
    stats.cpu.model = cpuData.model;
    stats.cpu.perCpuLoad = cpuData.perCpuLoad;
  } catch (_) {}

  // ── Discos ──
  // Windows: solo SystemDrive vía statfsSync (sin PowerShell/WMI).
  // Linux/macOS: /proc/mounts + statfsSync, throttled.
  const nowDisk = Date.now();
  const needDisk = !lastDiskSampleAt || (nowDisk - lastDiskSampleAt) >= DISK_SAMPLE_INTERVAL_MS;
  if (needDisk) {
    if (process.platform === 'win32') {
      const disks = readWindowsSystemDiskSync();
      if (disks.length > 0) {
        stats.disks = disks;
        lastDiskSampleAt = nowDisk;
      }
    } else {
      const disks = readDisksSync();
      if (disks.length > 0) {
        stats.disks = disks;
        lastDiskSampleAt = nowDisk;
      }
    }
  } else {
    stats.disks = Array.isArray(lastValidStats.disks) ? [...lastValidStats.disks] : [];
  }

  // ── Red (/proc/net/dev — sin subprocesos) ──
  try {
    const now = Date.now();
    const ifaceAddrs = readNetIfaces();
    const netRaw = readNetRaw();
    if (lastNetStats && lastNetTime && netRaw.length > 0) {
      const dt = (now - lastNetTime) / 1000;
      if (dt > 0) {
        let rx = 0, tx = 0;
        const speeds = [];
        for (const iface of netRaw) {
          const prev = lastNetStats.find(p => p.iface === iface.iface);
          if (prev) {
            const rxD = Math.max(0, iface.rx_bytes - prev.rx_bytes);
            const txD = Math.max(0, iface.tx_bytes - prev.tx_bytes);
            rx += rxD; tx += txD;
            const meta = ifaceAddrs.find(a => a.iface === iface.iface) || {};
            speeds.push({ iface: iface.iface, ip4: meta.ip4 || '', ip6: meta.ip6 || '', mac: meta.mac || '', operstate: 'unknown', rx_speed: rxD / dt, tx_speed: txD / dt });
          }
        }
        stats.network.download = Math.round((rx * 8 / 1e6) / dt * 10) / 10;
        stats.network.upload = Math.round((tx * 8 / 1e6) / dt * 10) / 10;
        if (speeds.length > 0) stats.networkInterfaces = speeds;
      }
    } else {
      stats.networkInterfaces = ifaceAddrs;
    }
    lastNetStats = netRaw;
    lastNetTime = now;
    const primaryIp = pickPrimaryIp(ifaceAddrs, readDefaultRouteIface());
    if (primaryIp) stats.ip = primaryIp;
  } catch (_) {}

  // ── Temperatura CPU (/sys/class/thermal — sin subprocesos) ──
  // ❌ NO usar nvidia-smi ni sensors: se bloquean en estado D en CachyOS/NVIDIA
  try {
    const t = readCpuTempSync();
    if (t > 0) stats.temperature.cpu = t;
  } catch (_) {}
  // stats.temperature.gpu permanece en 0 — nvidia-smi no es llamado

  lastValidStats = {
    cpu: { ...stats.cpu }, memory: { ...stats.memory }, disks: [...stats.disks],
    network: { ...stats.network },
    networkInterfaces: Array.isArray(stats.networkInterfaces) ? [...stats.networkInterfaces] : [],
    hostname: stats.hostname, ip: stats.ip, temperature: { ...stats.temperature },
    platform: stats.platform, arch: stats.arch, kernel: stats.kernel,
    osVersion: stats.osVersion, osPrettyName: stats.osPrettyName || detectedOsPrettyName, uptime: stats.uptime
  };

  return stats;
}

let shouldGenerateStats = false;
let latestStats = { ...lastValidStats };
let isUpdating = false;
let updateTimer = null;
let currentPollIntervalMs = 2000;

async function updateStatsLoop() {
  if (updateTimer) {
    clearTimeout(updateTimer);
    updateTimer = null;
  }

  if (!shouldGenerateStats) return;

  if (isUpdating) {
    updateTimer = setTimeout(updateStatsLoop, currentPollIntervalMs);
    return;
  }

  isUpdating = true;
  try {
    const stats = await getSystemStats();
    latestStats = stats;
  } catch (error) {
    // Ignorar para mantener el bucle activo
  } finally {
    isUpdating = false;
    if (shouldGenerateStats) {
      updateTimer = setTimeout(updateStatsLoop, currentPollIntervalMs);
    }
  }
}

function shutdownWorker() {
  shouldGenerateStats = false;
  if (updateTimer) {
    clearTimeout(updateTimer);
    updateTimer = null;
  }
  process.exit(0);
}

// Si Electron muere (SIGKILL, cierre de terminal, crash), el canal IPC se cierra
// y este proceso no debe quedarse en bucle como node.exe huérfano.
process.on('disconnect', shutdownWorker);

// El bucle no arranca al fork: solo con resume-stats (hay un consumidor visible).
process.on('message', async (msg) => {
  if (typeof msg === 'object' && msg !== null) {
    if (msg.type === 'set-interval') {
      const newInterval = parseInt(msg.interval, 10);
      if (!isNaN(newInterval) && newInterval >= 500) {
        currentPollIntervalMs = newInterval;
      }
    }
    return;
  }

  if (msg === 'get-stats') {
    if (process.connected) {
      process.send({ type: 'stats', data: latestStats });
    }
  } else if (msg === 'pause-stats') {
    shouldGenerateStats = false;
    if (updateTimer) {
      clearTimeout(updateTimer);
      updateTimer = null;
    }
  } else if (msg === 'resume-stats') {
    shouldGenerateStats = true;
    if (!updateTimer && !isUpdating) {
      updateStatsLoop();
    }
  }
});
