/**
 * WakeOnLanPanel.jsx - Envío de Magic Packets, gestión de equipos WoL y comprobación de arranque
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Button from '../../ui/Button';
import Badge from '../../ui/Badge';
import Icon from '../../ui/Icon';
import { findToolMetadata } from '../toolRegistry';
import { useSyncedJsonArray } from '../../../hooks/useSyncedJsonArray';
import { useNetworkToolHistory } from '../../../hooks/useNetworkToolHistory';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolInput,
  ToolNumber,
  ToolSelect,
  ToolSwitch,
  ToolResultHead,
  ToolKeyValue,
  ToolSection,
  ToolCard,
  ToolAlert,
  ToolEmpty,
  ToolActions,
  CopyButton,
  downloadText,
  useToolRun,
  useToolOptions,
  formatDuration
} from '../kit';
import { broadcastOfCidr } from './subnetMath';
import '../../../styles/components/network-tools-local.css';

const DEFAULT_BROADCAST = '255.255.255.255';
const VERIFY_INTERVAL_MS = 3000;
const VERIFY_MAX_MS = 60000;
const STATUS_REFRESH_MS = 15000;
const DEVICES_KEY = 'nodeterm_wol_devices';

const DEFAULTS = {
  port: 9,
  repeat: 1,
  interfaceAddress: 'auto',
  verify: true
};

const cleanMac = (mac) => String(mac || '').replace(/[:-]/g, '').toUpperCase();
const isValidMac = (mac) => /^[0-9A-F]{12}$/.test(cleanMac(mac));

const clampInt = (value, min, max, def) => {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.trunc(n)));
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const STATUS_META = {
  online: { variant: 'success', label: 'Activo' },
  offline: { variant: 'danger', label: 'Inactivo' },
  checking: { variant: 'accent', label: 'Verificando' }
};

const StatusBadge = ({ status }) => {
  const meta = STATUS_META[status];
  if (!meta) return <span className="nt-local-wol-muted">Sin verificar</span>;
  return (
    <span className={`nt-local-wol-status nt-local-wol-status--${status}`}>
      <Badge variant={meta.variant} dot>{meta.label}</Badge>
    </span>
  );
};

const WakeOnLanPanel = ({ isMobile = false }) => {
  const tool = findToolMetadata('wake-on-lan');
  const history = useNetworkToolHistory('wake-on-lan');
  const run = useToolRun({ tool: 'wake-on-lan', channel: 'network-tools:wake-on-lan', history });
  const { options, set, reset, changed } = useToolOptions('wake-on-lan', DEFAULTS);
  const [wolDevices, setWolDevices] = useSyncedJsonArray(DEVICES_KEY);

  const [wolMac, setWolMac] = useState('');
  const [wolBroadcast, setWolBroadcast] = useState(DEFAULT_BROADCAST);
  const [wolIp, setWolIp] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [deviceStatuses, setDeviceStatuses] = useState({});
  const [localError, setLocalError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [sent, setSent] = useState(null);
  const [verify, setVerify] = useState(null);
  const [interfaces, setInterfaces] = useState([]);
  const [customPort, setCustomPort] = useState(() => ![7, 9].includes(Number(options.port)));
  const [, setTick] = useState(0);

  const mountedRef = useRef(true);
  const verifyTokenRef = useRef(0);
  const fileInputRef = useRef(null);

  const port = clampInt(options.port, 1, 65535, 9);
  const repeat = clampInt(options.repeat, 1, 10, 1);
  const interfaceAddress = options.interfaceAddress && options.interfaceAddress !== 'auto' ? options.interfaceAddress : null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      verifyTokenRef.current += 1;
    };
  }, []);

  // Interfaces locales para elegir la salida
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ipc = window?.electron?.ipcRenderer;
        if (!ipc) return;
        const response = await ipc.invoke('network-tools:get-interfaces');
        if (cancelled || !response?.success) return;
        const seen = new Set();
        const list = (response.interfaces || []).filter((i) => {
          const isV4 = i.family === 'IPv4' || i.family === 4;
          if (!isV4 || !i.address || seen.has(i.address)) return false;
          seen.add(i.address);
          return true;
        });
        setInterfaces(list);
      } catch { /* sin interfaces: solo modo automático */ }
    })();
    return () => { cancelled = true; };
  }, []);

  // --- Estado online/offline de los equipos guardados -----------------------------------
  const resolveIp = useCallback(async (device) => {
    if (device.ip) return device.ip;
    const ipc = window?.electron?.ipcRenderer;
    if (!ipc) return '';
    try {
      const arp = await ipc.invoke('network-tools:resolve-mac-ip', { mac: device.mac });
      if (arp && arp.success && arp.ip) return arp.ip;
    } catch (e) {
      console.warn('Error resolviendo IP por ARP:', e);
    }
    return '';
  }, []);

  const checkDeviceStatus = useCallback(async (device) => {
    if (!mountedRef.current) return;
    setDeviceStatuses((prev) => ({ ...prev, [device.mac]: 'checking' }));
    const ipc = window?.electron?.ipcRenderer;
    const targetIp = await resolveIp(device);
    if (!mountedRef.current) return;
    if (!targetIp || !ipc) {
      setDeviceStatuses((prev) => ({ ...prev, [device.mac]: 'unknown' }));
      return;
    }
    try {
      const pingResult = await ipc.invoke('network-tools:ping', { host: targetIp, count: 1, timeout: 1 });
      const isOnline = !!(pingResult && pingResult.success && pingResult.received > 0);
      if (mountedRef.current) setDeviceStatuses((prev) => ({ ...prev, [device.mac]: isOnline ? 'online' : 'offline' }));
    } catch {
      if (mountedRef.current) setDeviceStatuses((prev) => ({ ...prev, [device.mac]: 'offline' }));
    }
  }, [resolveIp]);

  const checkAllDevicesStatus = useCallback(() => {
    if (wolDevices.length === 0) return;
    wolDevices.forEach((device) => { checkDeviceStatus(device); });
  }, [wolDevices, checkDeviceStatus]);

  useEffect(() => {
    checkAllDevicesStatus();
    const interval = setInterval(checkAllDevicesStatus, STATUS_REFRESH_MS);
    return () => clearInterval(interval);
  }, [checkAllDevicesStatus]);

  // --- Comprobación de que el equipo despierta -----------------------------------------
  const stopVerify = useCallback(() => {
    verifyTokenRef.current += 1;
    setVerify((prev) => (prev && prev.state === 'waking' ? { ...prev, state: 'stopped' } : prev));
  }, []);

  const startVerify = useCallback(async ({ name, mac, ip }) => {
    const ipc = window?.electron?.ipcRenderer;
    if (!ipc) return;
    verifyTokenRef.current += 1;
    const token = verifyTokenRef.current;
    const alive = () => mountedRef.current && verifyTokenRef.current === token;
    const startedAt = Date.now();
    let targetIp = String(ip || '').trim();

    setVerify({ name, mac, state: 'waking', ip: targetIp, startedAt });
    setDeviceStatuses((prev) => ({ ...prev, [mac]: 'checking' }));

    while (alive() && Date.now() - startedAt < VERIFY_MAX_MS) {
      const cycleStart = Date.now();
      if (!targetIp) {
        try {
          const arp = await ipc.invoke('network-tools:resolve-mac-ip', { mac });
          if (arp && arp.success && arp.ip) targetIp = arp.ip;
        } catch { /* se reintenta en el siguiente ciclo */ }
        if (alive() && targetIp) setVerify((prev) => (prev ? { ...prev, ip: targetIp } : prev));
      }
      if (!alive()) return;

      if (targetIp) {
        try {
          const ping = await ipc.invoke('network-tools:ping', { host: targetIp, count: 1, timeout: 2 });
          if (!alive()) return;
          if (ping && ping.success && ping.received > 0) {
            setVerify({ name, mac, state: 'online', ip: targetIp, startedAt, elapsed: Date.now() - startedAt });
            setDeviceStatuses((prev) => ({ ...prev, [mac]: 'online' }));
            return;
          }
        } catch { /* sin respuesta todavía */ }
      }
      if (!alive()) return;
      await sleep(Math.max(0, VERIFY_INTERVAL_MS - (Date.now() - cycleStart)));
    }

    if (!alive()) return;
    setVerify({
      name,
      mac,
      state: targetIp ? 'timeout' : 'noip',
      ip: targetIp,
      startedAt,
      elapsed: Date.now() - startedAt
    });
    setDeviceStatuses((prev) => ({ ...prev, [mac]: targetIp ? 'offline' : 'unknown' }));
  }, []);

  // Reloj para el contador mientras se espera
  const waiting = verify?.state === 'waking';
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  // --- Envío del Magic Packet ----------------------------------------------------------
  const sendWol = async (params) => {
    const mac = String(params.mac ?? wolMac).trim();
    if (!mac) {
      setLocalError('Por favor, introduce una dirección MAC.');
      return;
    }
    const broadcast = String(params.broadcast ?? wolBroadcast).trim() || DEFAULT_BROADCAST;
    const sendPort = clampInt(params.port ?? port, 1, 65535, 9);
    const sendRepeat = clampInt(params.repeat ?? repeat, 1, 10, 1);
    const sendIface = params.interfaceAddress !== undefined ? params.interfaceAddress : interfaceAddress;
    const known = wolDevices.find((d) => cleanMac(d.mac) === cleanMac(mac));
    const ip = String(params.ip ?? wolIp ?? '').trim() || known?.ip || '';
    const name = params.name || known?.name || mac;
    const statusKey = known?.mac || mac;

    setLocalError(null);
    setNotice(null);
    stopVerify();
    setVerify(null);
    setSent(null);

    const payload = { mac, broadcast, port: sendPort };
    if (sendRepeat > 1) payload.repeat = sendRepeat;
    if (sendIface) payload.interfaceAddress = sendIface;

    const response = await run.execute(payload, {
      target: name === mac ? mac : `${name} (${mac})`,
      historyParams: { mac, broadcast, port: sendPort, ip, repeat: sendRepeat, interfaceAddress: sendIface },
      summary: () => `Puerto ${sendPort}${sendRepeat > 1 ? ` · ×${sendRepeat}` : ''} · ${broadcast}`,
      isError: (r) => !r || r.success === false,
      errorMessage: (r) => r?.error || 'No se pudo enviar el magic packet'
    });

    if (response) {
      setSent({ payload, response, name });
      if (options.verify) startVerify({ name, mac: statusKey, ip });
    }
  };

  const executeWol = () => sendWol({});

  // Despertar un dispositivo directamente desde la lista
  const handleQuickWake = (device) => {
    setWolMac(device.mac);
    setWolBroadcast(device.broadcast || DEFAULT_BROADCAST);
    setWolIp(device.ip || '');
    sendWol({
      mac: device.mac,
      broadcast: device.broadcast || DEFAULT_BROADCAST,
      port: device.port || 9,
      ip: device.ip || '',
      name: device.name
    });
  };

  // --- Gestión de equipos --------------------------------------------------------------
  const handleSaveDevice = () => {
    const name = saveName.trim();
    if (!name) {
      setLocalError('Introduce un nombre para el equipo.');
      return;
    }
    if (!isValidMac(wolMac)) {
      setLocalError('Formato de MAC inválido. Use XX:XX:XX:XX:XX:XX');
      setSaving(false);
      return;
    }
    const clean = cleanMac(wolMac);
    const newDevice = {
      name,
      mac: wolMac.trim(),
      broadcast: wolBroadcast.trim() || DEFAULT_BROADCAST,
      ip: wolIp.trim(),
      port
    };
    setWolDevices((prev) => {
      const exists = prev.some((d) => cleanMac(d.mac) === clean);
      return exists
        ? prev.map((d) => (cleanMac(d.mac) === clean ? newDevice : d))
        : [...prev, newDevice];
    });
    setLocalError(null);
    setSaving(false);
    setSaveName('');
    setNotice({ tone: 'success', text: `Equipo «${name}» guardado.` });
  };

  // Cargar un dispositivo guardado en el formulario
  const handleLoadDevice = (device) => {
    setWolMac(device.mac);
    setWolBroadcast(device.broadcast || DEFAULT_BROADCAST);
    setWolIp(device.ip || '');
    const devicePort = clampInt(device.port, 1, 65535, 9);
    set('port', devicePort);
    setCustomPort(![7, 9].includes(devicePort));
    setLocalError(null);
  };

  const handleDeleteDevice = (mac) => {
    setWolDevices((prev) => prev.filter((d) => d.mac !== mac));
    setDeviceStatuses((prev) => {
      const next = { ...prev };
      delete next[mac];
      return next;
    });
  };

  const handleExport = () => {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    downloadText(`nodeterm-wol-equipos-${stamp}.json`, JSON.stringify(wolDevices, null, 2), 'application/json;charset=utf-8');
    setNotice({ tone: 'success', text: `${wolDevices.length} equipos exportados.` });
  };

  const handleImportFile = async (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.devices) ? parsed.devices : null);
      if (!list) throw new Error('el fichero no contiene una lista de equipos');

      const valid = [];
      let skipped = 0;
      list.forEach((item) => {
        if (item && typeof item === 'object' && isValidMac(item.mac)) {
          const mac = String(item.mac).trim();
          valid.push({
            name: String(item.name || '').trim() || mac,
            mac,
            broadcast: String(item.broadcast || '').trim() || DEFAULT_BROADCAST,
            ip: String(item.ip || '').trim(),
            port: clampInt(item.port, 1, 65535, 9)
          });
        } else {
          skipped += 1;
        }
      });
      if (!valid.length) throw new Error('no hay ningún equipo con una MAC válida');

      let updated = 0;
      let added = 0;
      const merged = wolDevices.slice();
      valid.forEach((device) => {
        const idx = merged.findIndex((d) => cleanMac(d.mac) === cleanMac(device.mac));
        if (idx >= 0) {
          merged[idx] = device;
          updated += 1;
        } else {
          merged.push(device);
          added += 1;
        }
      });
      setWolDevices(merged);
      setNotice({
        tone: skipped ? 'warning' : 'success',
        text: `Importados: ${added} nuevos, ${updated} actualizados${skipped ? `, ${skipped} omitidos (MAC inválida)` : ''}.`
      });
    } catch (err) {
      setNotice({ tone: 'danger', text: `No se pudo importar el fichero: ${err.message || 'JSON inválido'}.` });
    }
  };

  const clearAll = () => {
    stopVerify();
    setVerify(null);
    setSent(null);
    setLocalError(null);
    setNotice(null);
    run.reset();
  };

  // --- Opciones de interfaz ------------------------------------------------------------
  const interfaceOptions = [{ label: 'Automático (todas las interfaces)', value: 'auto' }];
  interfaces.forEach((i) => interfaceOptions.push({ label: `${i.name} · ${i.address}`, value: i.address }));
  if (interfaceAddress && !interfaces.some((i) => i.address === interfaceAddress)) {
    interfaceOptions.push({ label: `${interfaceAddress} (no disponible)`, value: interfaceAddress });
  }
  const selectedInterface = interfaces.find((i) => i.address === interfaceAddress);
  const interfaceBroadcast = selectedInterface?.cidr ? broadcastOfCidr(selectedInterface.cidr) : null;

  // --- Barras ---------------------------------------------------------------------------
  const query = saving ? (
    <ToolQueryBar
      onRun={handleSaveDevice}
      runLabel="Guardar"
      runIcon="Check"
      extra={<Button icon="X" variant="ghost" onClick={() => { setSaving(false); setLocalError(null); }}>Cancelar</Button>}
    >
      <ToolField label="Nombre del equipo" grow hint={`MAC: ${wolMac.trim()}`}>
        <ToolInput value={saveName} onChange={setSaveName} placeholder="Ej: Servidor NAS" autoFocus />
      </ToolField>
    </ToolQueryBar>
  ) : (
    <ToolQueryBar
      onRun={executeWol}
      running={run.running}
      runLabel="Despertar"
      runningLabel="Enviando…"
      runIcon="Power"
      extra={(
        <Button
          icon="Save"
          variant="secondary"
          disabled={run.running || !wolMac.trim()}
          onClick={() => { setSaveName(''); setLocalError(null); setSaving(true); }}
        >
          Guardar
        </Button>
      )}
    >
      <ToolField label="MAC" grow>
        <ToolInput
          mono
          value={wolMac}
          onChange={(v) => { setWolMac(v); setLocalError(null); }}
          placeholder="AA:BB:CC:DD:EE:FF"
          autoFocus
        />
      </ToolField>
      <ToolField label="Broadcast" width="160px">
        <ToolInput mono value={wolBroadcast} onChange={setWolBroadcast} placeholder={DEFAULT_BROADCAST} />
      </ToolField>
      <ToolField label="IP (opcional)" width="150px" hint="Para comprobar el arranque">
        <ToolInput mono value={wolIp} onChange={setWolIp} placeholder="192.168.1.50" />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="wake-on-lan" changed={changed} onReset={() => { reset(); setCustomPort(false); }}>
      <ToolField label="Puerto UDP">
        <ToolSelect
          value={customPort ? 'custom' : port}
          onChange={(v) => {
            if (v === 'custom') {
              setCustomPort(true);
            } else {
              setCustomPort(false);
              set('port', Number(v));
            }
          }}
          options={[
            { label: '9 (Discard, habitual)', value: 9 },
            { label: '7 (Echo)', value: 7 },
            { label: 'Personalizado…', value: 'custom' }
          ]}
        />
      </ToolField>
      {customPort ? (
        <ToolField label="Puerto personalizado" hint="1 - 65535">
          <ToolNumber value={options.port} onChange={(v) => set('port', v)} min={1} max={65535} />
        </ToolField>
      ) : null}
      <ToolField label="Repetir envío" hint="1-10 paquetes (pausa de 100 ms)">
        <ToolNumber value={options.repeat} onChange={(v) => set('repeat', v)} min={1} max={10} />
      </ToolField>
      <ToolField label="Interfaz de salida">
        <ToolSelect
          value={options.interfaceAddress || 'auto'}
          onChange={(v) => set('interfaceAddress', v)}
          options={interfaceOptions}
        />
      </ToolField>
      {interfaceBroadcast ? (
        <div className="nt-adv__full nt-local-wol-inline">
          <span className="nt-local-wol-muted">Broadcast de la subred de esta interfaz:</span>
          <code>{interfaceBroadcast}</code>
          <Button size="sm" variant="ghost" onClick={() => setWolBroadcast(interfaceBroadcast)}>Usar</Button>
        </div>
      ) : null}
      <ToolSwitch
        checked={options.verify}
        onChange={(v) => set('verify', v)}
        label="Comprobar que el equipo despierta"
        hint="Ping cada 3 s hasta 60 s tras enviar"
      />
    </ToolAdvanced>
  );

  // --- Render de bloques ---------------------------------------------------------------
  const renderSent = () => {
    const { payload, response, name } = sent;
    return (
      <>
        <ToolResultHead
          icon="CircleCheck"
          tone="success"
          title="Magic Packet enviado"
          badges={[{ label: name, tone: 'accent' }]}
          meta={run.duration ? formatDuration(run.duration) : null}
        />
        <ToolKeyValue
          rows={[
            { label: 'MAC', value: response.mac || payload.mac, mono: true, copy: true },
            { label: 'Broadcast', value: response.broadcast || payload.broadcast, mono: true, copy: true },
            { label: 'Puerto', value: response.port || payload.port, mono: true },
            { label: 'Envíos', value: payload.repeat || 1, mono: true },
            { label: 'Interfaz de salida', value: payload.interfaceAddress || 'Automático', mono: true },
            { label: 'Detalle', value: response.message, hide: !response.message }
          ]}
        />
      </>
    );
  };

  const renderVerify = () => {
    const elapsedMs = verify.state === 'waking' ? Date.now() - verify.startedAt : verify.elapsed || 0;
    const seconds = Math.min(60, Math.round(elapsedMs / 1000));
    const META = {
      waking: {
        icon: 'LoaderCircle',
        spin: true,
        tone: 'accent',
        title: 'Despertando…',
        detail: `${verify.ip ? `Sondeando ${verify.ip}` : 'Resolviendo la IP por ARP'} · ${seconds} s / ${VERIFY_MAX_MS / 1000} s`
      },
      online: {
        icon: 'CircleCheck',
        tone: 'success',
        title: 'En línea',
        detail: `${verify.name} responde a ping en ${verify.ip} (${seconds} s tras el envío).`
      },
      timeout: {
        icon: 'CircleX',
        tone: 'warning',
        title: 'Sin respuesta',
        detail: `${verify.ip} no respondió en ${VERIFY_MAX_MS / 1000} s. Revisa que WoL esté activado en BIOS/NIC y el broadcast/puerto.`
      },
      noip: {
        icon: 'CircleAlert',
        tone: 'warning',
        title: 'Sin respuesta',
        detail: 'No se pudo determinar la IP del equipo (ARP). Indica su IP en el formulario para poder comprobarlo.'
      },
      stopped: {
        icon: 'Ban',
        tone: 'muted',
        title: 'Comprobación detenida',
        detail: 'Has cancelado el sondeo del equipo.'
      }
    };
    const meta = META[verify.state];
    return (
      <ToolCard className="nt-local-wol-verify">
        <Icon name={meta.icon} size={20} className={`nt-tone--${meta.tone} ${meta.spin ? 'nt-spin' : ''}`} />
        <div className="nt-local-wol-verify__text">
          <strong className={`nt-tone--${meta.tone}`}>{meta.title}</strong>
          <span className="nt-local-wol-muted">{meta.detail}</span>
        </div>
        {verify.state === 'waking' ? (
          <Button variant="danger" size="sm" icon="Square" onClick={stopVerify}>Detener</Button>
        ) : null}
      </ToolCard>
    );
  };

  const renderDevice = (device, idx) => (
    <div className="nt-item nt-local-wol-device" key={`${device.mac}-${idx}`}>
      <div className="nt-local-wol-device__head">
        <Icon name="Monitor" size={15} className="nt-tone--accent" />
        <span className="nt-local-wol-device__name" title={device.name}>{device.name}</span>
        <Button variant="ghost" size="sm" iconOnly icon="Pencil" title="Cargar en el formulario" onClick={() => handleLoadDevice(device)} />
        <Button variant="ghost" size="sm" iconOnly icon="Trash2" title="Eliminar" onClick={() => handleDeleteDevice(device.mac)} />
      </div>
      <div className="nt-local-wol-device__status">
        <span className="nt-local-wol-muted">Estado</span>
        <StatusBadge status={deviceStatuses[device.mac]} />
      </div>
      <dl className="nt-local-wol-meta">
        <div className="nt-local-wol-meta__row">
          <dt>MAC</dt>
          <dd>
            <span>{device.mac}</span>
            <CopyButton text={device.mac} title="Copiar MAC" />
          </dd>
        </div>
        {device.ip ? (
          <div className="nt-local-wol-meta__row">
            <dt>IP/Host</dt>
            <dd><span>{device.ip}</span></dd>
          </div>
        ) : null}
        <div className="nt-local-wol-meta__row">
          <dt>Broadcast</dt>
          <dd><span>{device.broadcast || DEFAULT_BROADCAST}</span></dd>
        </div>
        <div className="nt-local-wol-meta__row">
          <dt>Puerto</dt>
          <dd><span>{device.port || 9}</span></dd>
        </div>
      </dl>
      <Button variant="secondary" icon="Power" disabled={run.running} onClick={() => handleQuickWake(device)}>
        Despertar
      </Button>
    </div>
  );

  const hasOutput = !!(sent || verify);

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        const p = entry.params || {};
        setWolMac(p.mac || '');
        setWolBroadcast(p.broadcast || DEFAULT_BROADCAST);
        setWolIp(p.ip || '');
        if (p.port) {
          set('port', p.port);
          setCustomPort(![7, 9].includes(Number(p.port)));
        }
        stopVerify();
        setVerify(null);
        setLocalError(null);
        run.reset();
        run.setResult(entry.result || null);
        setSent(entry.result ? { payload: { mac: p.mac, broadcast: p.broadcast, port: p.port, repeat: p.repeat, interfaceAddress: p.interfaceAddress }, response: entry.result, name: entry.target } : null);
      }}
      onRerunHistory={(entry) => {
        const p = entry.params || {};
        setWolMac(p.mac || '');
        setWolBroadcast(p.broadcast || DEFAULT_BROADCAST);
        setWolIp(p.ip || '');
        sendWol({ ...p, interfaceAddress: p.interfaceAddress || null });
      }}
      actions={hasOutput ? <ToolActions data={sent?.response} onClear={clearAll} /> : null}
      query={query}
      advanced={advanced}
      run={run}
      runLabel={wolMac.trim()}
      error={localError}
    >
      {notice ? <ToolAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</ToolAlert> : null}

      {sent ? renderSent() : null}
      {verify ? renderVerify() : null}

      <ToolSection
        title="Equipos guardados"
        actions={(
          <>
            <Badge variant="accent">{wolDevices.length}</Badge>
            <Button variant="ghost" size="sm" iconOnly icon="RefreshCw" title="Refrescar estados" onClick={checkAllDevicesStatus} disabled={wolDevices.length === 0} />
            <Button variant="ghost" size="sm" icon="Upload" title="Importar equipos desde un fichero JSON" onClick={() => fileInputRef.current && fileInputRef.current.click()}>
              Importar
            </Button>
            <Button variant="ghost" size="sm" icon="Download" title="Exportar equipos a JSON" onClick={handleExport} disabled={wolDevices.length === 0}>
              Exportar
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={handleImportFile}
            />
          </>
        )}
      >
        {wolDevices.length === 0 ? (
          <ToolEmpty
            icon="Server"
            title="No hay equipos guardados"
            description='Introduce una MAC, IP y broadcast arriba y pulsa "Guardar" para conservarlos, o importa una lista JSON.'
          />
        ) : (
          <div className="nt-item-grid">
            {wolDevices.map(renderDevice)}
          </div>
        )}
      </ToolSection>
    </ToolPage>
  );
};

export default WakeOnLanPanel;
