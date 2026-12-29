import React from 'react';
import { FaLinux, FaUbuntu, FaRedhat, FaCentos, FaFedora, FaWindows } from 'react-icons/fa';
import { SiDebian } from 'react-icons/si';
import Icon from '../ui/Icon';
import { getVisibleStatusBarOrder } from '../../config/statusBarItems';
import { translateOr } from '../../i18n/translate';

function thresholdClass(pct, warnAt = 78, critAt = 90) {
  const n = Number(pct);
  if (!Number.isFinite(n)) return '';
  if (n >= critAt) return ' is-crit';
  if (n >= warnAt) return ' is-warn';
  return '';
}

export const CpuSparkline = ({ history }) => {
  if (!Array.isArray(history) || history.length < 2) return null;
  return (
    <div className="sparkline-container" aria-hidden="true">
      <div className="sparkline-bars">
        {history.map((value, index) => (
          <div
            key={index}
            className="sparkline-bar"
            style={{ height: `${Math.max(Number(value) || 0, 4)}%` }}
          />
        ))}
      </div>
    </div>
  );
};

export const DistroIcon = ({ distro }) => {
  const id = String(distro || '').toLowerCase();
  switch (id) {
    case 'windows':
    case 'win':
    case 'win32':
      return <FaWindows />;
    case 'ubuntu':
    case 'ubuntu-core':
    case 'ubuntu_server':
      return <FaUbuntu />;
    case 'debian':
      return <SiDebian />;
    case 'rhel':
    case 'redhat':
    case 'red hat enterprise linux':
      return <FaRedhat />;
    case 'centos':
      return <FaCentos />;
    case 'fedora':
      return <FaFedora />;
    case 'rocky':
    case 'rockylinux':
    case 'alma':
    case 'almalinux':
    case 'oracle':
    case 'ol':
    case 'opensuse':
    case 'opensuse-leap':
    case 'opensuse-tumbleweed':
    case 'suse':
    case 'sles':
    case 'arch':
    case 'archlinux':
    case 'manjaro':
    case 'alpine':
    case 'alpinelinux':
    case 'kali':
    case 'kalilinux':
    case 'gentoo':
    case 'linuxmint':
    case 'amazon':
    case 'amzn':
    case 'pop':
    case 'pop_os':
    case 'pop-os':
    case 'elementary':
    case 'elementaryos':
    case 'zorin':
      return <FaLinux />;
    default:
      return <FaLinux />;
  }
};

const LOADING_PLACEHOLDERS = {
  cpu: (currentIconTheme) => (
    <div className="status-bar-section loading-section" key="loading-cpu">
      <span className="status-bar-icon cpu loading" style={{ color: currentIconTheme.colors.cpu }}>
        {currentIconTheme.icons.cpu}
      </span>
      <span className="loading-text">--%</span>
      <div className="sparkline-container loading">
        <div className="sparkline-bars">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="sparkline-bar loading" />
          ))}
        </div>
      </div>
    </div>
  ),
  memory: (currentIconTheme) => (
    <div className="status-bar-section loading-section" key="loading-memory">
      <span className="status-bar-icon mem loading" style={{ color: currentIconTheme.colors.memory }}>
        {currentIconTheme.icons.memory}
      </span>
      <span className="loading-text">-- / --</span>
    </div>
  ),
  network: (currentIconTheme) => (
    <div className="status-bar-section loading-section" key="loading-network">
      <span className="status-bar-icon net-down loading" style={{ color: currentIconTheme.colors.networkDown }}>
        {currentIconTheme.icons.networkDown}
      </span>
      <span className="loading-text">-- B/s</span>
      <span
        className="status-bar-icon net-up loading"
        style={{ color: currentIconTheme.colors.networkUp, marginLeft: '5px' }}
      >
        {currentIconTheme.icons.networkUp}
      </span>
      <span className="loading-text">-- B/s</span>
    </div>
  )
};

export function renderStatusBarLoadingItems(layout, currentIconTheme) {
  return getVisibleStatusBarOrder(layout)
    .map((id) => LOADING_PLACEHOLDERS[id]?.(currentIconTheme))
    .filter(Boolean);
}

export function createStatusBarItemRenderers(ctx) {
  const {
    stats,
    currentIconTheme,
    makeHoverProps,
    formatBytes,
    formatSpeed,
    gpuStats,
    GPUIcon,
    getGPUColor,
    localDisks,
    networkDisks,
    localDiskAvgUse,
    networkDiskAvgUse,
    appVersion,
    versionId,
    op
  } = ctx;

  const {
    cpu,
    mem,
    cpuHistory,
    uptime,
    network,
    hostname,
    distro,
    ip
  } = stats;

  return {
    host: () => {
      if (!(hostname || distro || ip)) return null;
      return (
        <div
          key="host"
          className="status-bar-section hostname-section sbpop-trigger"
          title={`Host: ${hostname || ip || 'Unknown'} | IP: ${ip || 'N/A'} | Platform: ${distro || 'linux'}`}
          {...makeHoverProps('host')}
        >
          <DistroIcon distro={distro} />
          <span>{(hostname && hostname !== 'unknown' && hostname !== 'localhost') ? hostname : (ip || hostname || 'Unknown')}</span>
        </div>
      );
    },
    cpu: () => {
      if (cpu === undefined) return null;
      const alertCls = thresholdClass(cpu, 75, 90);
      return (
        <div key="cpu" className={`status-bar-section cpu-section sbpop-trigger${alertCls}`} {...makeHoverProps('cpu')}>
          <span className="status-bar-icon cpu" style={currentIconTheme.colors.cpu ? { color: currentIconTheme.colors.cpu } : undefined}>
            {currentIconTheme.icons.cpu}
          </span>
          <span>{cpu}%</span>
          <CpuSparkline history={cpuHistory || []} />
        </div>
      );
    },
    memory: () => {
      if (!mem || mem.total <= 0) return null;
      const memPct = (mem.used / mem.total) * 100;
      const alertCls = thresholdClass(memPct, 80, 92);
      return (
        <div key="memory" className={`status-bar-section sbpop-trigger${alertCls}`} {...makeHoverProps('mem')}>
          <span className="status-bar-icon mem" style={currentIconTheme.colors.memory ? { color: currentIconTheme.colors.memory } : undefined}>
            {currentIconTheme.icons.memory}
          </span>
          <span>{formatBytes(mem.used)} / {formatBytes(mem.total)}</span>
        </div>
      );
    },
    gpu: () => {
      if (!gpuStats || !gpuStats.ok || !gpuStats.type) return null;
      const tempAlertCls = gpuStats.temperature !== null ? thresholdClass(gpuStats.temperature, 75, 85) : '';
      return (
        <div
          key="gpu"
          className={`status-bar-section gpu-section sbpop-trigger${tempAlertCls}`}
          title={gpuStats.name || `${gpuStats.type.toUpperCase()} GPU`}
          {...makeHoverProps('gpu')}
        >
          <span
            className="status-bar-icon gpu"
            style={{
              color: getGPUColor(gpuStats.type),
              display: 'inline-flex',
              alignItems: 'center',
              fontSize: '1.1em',
              lineHeight: '1'
            }}
          >
            {GPUIcon}
          </span>
          {gpuStats.totalMB && gpuStats.usedMB !== null ? (
            <span>{(gpuStats.usedMB / 1024).toFixed(1)}GB / {(gpuStats.totalMB / 1024).toFixed(1)}GB</span>
          ) : gpuStats.totalMB ? (
            <span>{(gpuStats.totalMB / 1024).toFixed(1)}GB {gpuStats.type && gpuStats.type.toUpperCase()}</span>
          ) : (
            <span>{gpuStats.type && gpuStats.type.toUpperCase()}</span>
          )}
          {gpuStats.temperature !== null && (
            <span style={{ marginLeft: '4px' }}>{gpuStats.temperature}°C</span>
          )}
        </div>
      );
    },
    network: () => {
      if (!network) return null;
      return (
        <div key="network" className="status-bar-section network-section sbpop-trigger" {...makeHoverProps('net')}>
          <span className="status-bar-icon net-down" style={currentIconTheme.colors.networkDown ? { color: currentIconTheme.colors.networkDown } : undefined}>
            {currentIconTheme.icons.networkDown}
          </span>
          <span>{formatSpeed(network.rx_speed)}</span>
          <span
            className="status-bar-icon net-up"
            style={{ ...(currentIconTheme.colors.networkUp ? { color: currentIconTheme.colors.networkUp } : {}), marginLeft: '4px' }}
          >
            {currentIconTheme.icons.networkUp}
          </span>
          <span>{formatSpeed(network.tx_speed)}</span>
        </div>
      );
    },
    diskLocal: () => {
      if (localDisks.length === 0) return null;
      const alertCls = thresholdClass(localDiskAvgUse, 80, 90);
      return (
        <div
          key="diskLocal"
          className={`status-bar-section disk-section disk-local-section${alertCls}`}
        >
          <div className="disk-info-item sbpop-trigger" {...makeHoverProps('disk-local-summary')}>
            <span className="status-bar-icon disk" style={currentIconTheme.colors.disk ? { color: currentIconTheme.colors.disk } : undefined}>
              {currentIconTheme.icons.disk}
            </span>
            <span className="disk-info-text">Local {localDiskAvgUse}%</span>
          </div>
        </div>
      );
    },
    diskNetwork: () => {
      if (networkDisks.length === 0) return null;
      const alertCls = thresholdClass(networkDiskAvgUse, 80, 90);
      return (
        <div
          key="diskNetwork"
          className={`status-bar-section disk-section disk-network-section${alertCls}`}
        >
          <div className="disk-info-item sbpop-trigger" {...makeHoverProps('disk-network-summary')}>
            <span className="status-bar-icon disk" style={currentIconTheme.colors.networkDown ? { color: currentIconTheme.colors.networkDown } : undefined}>
              {currentIconTheme.icons.disk}
            </span>
            <span className="disk-info-text">{translateOr('home.statusBar.networkDisks', `Red ${networkDiskAvgUse}%`, { value: networkDiskAvgUse })}</span>
          </div>
        </div>
      );
    },
    uptime: () => {
      if (!uptime) return null;
      return (
        <div key="uptime" className="status-bar-section" title={translateOr('home.statusBar.uptime', 'Tiempo de actividad')}>
          <span className="status-bar-icon" style={currentIconTheme.colors.uptime ? { color: currentIconTheme.colors.uptime } : undefined}>
            {currentIconTheme.icons.uptime}
          </span>
          <span>{uptime}</span>
        </div>
      );
    },
    ip: () => {
      if (!ip || !hostname || ip === hostname || hostname === 'unknown' || hostname === 'localhost') {
        return null;
      }
      return (
        <div key="ip" className="status-bar-section ip-section sbpop-trigger" {...makeHoverProps('host-net')}>
          <span className="status-bar-icon" style={currentIconTheme.colors.server ? { color: currentIconTheme.colors.server } : undefined}>
            {currentIconTheme.icons.server}
          </span>
          <span className="status-bar-mono">{ip}</span>
        </div>
      );
    },
    version: () => {
      if (!appVersion || appVersion === '0.0.0') return null;
      return (
        <div
          key="version"
          className="status-bar-section version-info-section"
          style={{ opacity: 0.5, fontSize: '0.85em', display: 'flex', alignItems: 'center' }}
        >
          <span title={versionId && versionId !== '0.0.0' ? `OS Version: ${versionId}` : undefined}>
            v{appVersion}
          </span>
        </div>
      );
    },
    settings: () => (
      <button
        key="settings"
        type="button"
        className="status-bar-section settings-section status-bar-settings-btn"
        title={translateOr('home.statusBar.settings', 'Temas y opciones de barra de estado')}
        aria-label={translateOr('home.statusBar.settings', 'Temas y opciones de barra de estado')}
        onClick={(e) => op.current.toggle(e)}
      >
        <Icon name="SlidersHorizontal" size="1.1em" />
      </button>
    )
  };
}
