import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Button from '../../ui/Button';
import Badge from '../../ui/Badge';
import { findToolMetadata } from '../toolRegistry';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolSelect,
  ToolSwitch,
  ToolSegmented,
  ToolTable,
  ToolAlert,
  ToolEmpty,
  TableLoading,
  CopyButton,
  useToolOptions
} from '../kit';

const VIEWS = [
  { id: 'interfaces', label: 'Interfaces', tool: 'my-network', channel: 'network-tools:get-interfaces', key: 'interfaces' },
  { id: 'neighbors', label: 'Vecinos', tool: 'neighbors', channel: 'network-tools:neighbors', key: 'neighbors' },
  { id: 'routes', label: 'Rutas', tool: 'routes', channel: 'network-tools:routes', key: 'routes' }
];

const VIRTUAL_KEYWORDS = ['virtual', 'vbox', 'vmware', 'wsl', 'docker', 'vethernet', 'tap', 'tun', 'vpn', 'loopback', 'br-', 'veth', 'host-only', 'virbr', 'lxc'];
const isVirtualName = (name = '') => VIRTUAL_KEYWORDS.some((kw) => name.toLowerCase().includes(kw));

const DEFAULTS = { ipFamily: 'all', hideVirtual: false, autoRefresh: 0 };

const EMPTY_TEXT = {
  interfaces: 'No hay interfaces de red externas activas.',
  neighbors: 'La tabla ARP de este equipo está vacía.',
  routes: 'No hay rutas que mostrar.'
};

const LocalHostPanel = ({ isMobile = false, initialView = 'interfaces' }) => {
  const start = VIEWS.some((v) => v.id === initialView) ? initialView : 'interfaces';
  const [view, setView] = useState(start);
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [pings, setPings] = useState({});
  const { options, set, reset, changed } = useToolOptions('local-host', DEFAULTS);
  const viewRef = useRef(view);
  viewRef.current = view;

  const current = VIEWS.find((v) => v.id === view);
  const tool = findToolMetadata(current.tool);

  const load = useCallback(async (targetView, { silent = false } = {}) => {
    const def = VIEWS.find((v) => v.id === targetView);
    if (!silent) setLoading(true);
    setError(null);
    try {
      const ipc = window?.electron?.ipcRenderer;
      if (!ipc) throw new Error('IPC no disponible');
      const response = await ipc.invoke(def.channel);
      if (!response?.success) {
        setError(response?.error || 'No se pudo leer la información');
        setData((prev) => ({ ...prev, [def.id]: [] }));
        return;
      }
      setData((prev) => ({ ...prev, [def.id]: response[def.key] || [] }));
    } catch (err) {
      setError(err.message || 'Error al leer los datos locales');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { load(view); }, [view, load]);

  useEffect(() => {
    if (!options.autoRefresh) return undefined;
    const timer = setInterval(() => load(viewRef.current, { silent: true }), options.autoRefresh * 1000);
    return () => clearInterval(timer);
  }, [options.autoRefresh, load]);

  const rows = useMemo(() => {
    let list = data[view] || [];
    if (view === 'interfaces') {
      if (options.ipFamily !== 'all') list = list.filter((r) => r.family === options.ipFamily);
      if (options.hideVirtual) list = list.filter((r) => !isVirtualName(r.name));
    } else if (view === 'neighbors' && options.ipFamily !== 'all') {
      list = list.filter((r) => (options.ipFamily === 'IPv6' ? String(r.ip).includes(':') : !String(r.ip).includes(':')));
    } else if (view === 'routes' && options.ipFamily !== 'all') {
      list = list.filter((r) => (options.ipFamily === 'IPv6' ? String(r.destination).includes(':') : !String(r.destination).includes(':')));
    }
    return list;
  }, [data, view, options.ipFamily, options.hideVirtual]);

  const pingRow = async (ip) => {
    setPings((prev) => ({ ...prev, [ip]: { state: 'running' } }));
    try {
      const response = await window.electron.ipcRenderer.invoke('network-tools:ping', { host: ip, count: 1, timeout: 2 });
      const avg = response?.avg ?? response?.avgTime ?? response?.times?.[0];
      setPings((prev) => ({
        ...prev,
        [ip]: response?.success ? { state: 'ok', ms: avg != null ? Number(avg).toFixed(1) : null } : { state: 'down' }
      }));
    } catch {
      setPings((prev) => ({ ...prev, [ip]: { state: 'down' } }));
    }
  };

  const wakeRow = async (row) => {
    setNotice(null);
    try {
      const response = await window.electron.ipcRenderer.invoke('network-tools:wake-on-lan', { mac: row.mac });
      setNotice(response?.success
        ? { tone: 'success', text: `Paquete mágico enviado a ${row.mac}.` }
        : { tone: 'danger', text: response?.error || 'No se pudo enviar el paquete.' });
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message || 'No se pudo enviar el paquete.' });
    }
  };

  const copyCell = (value) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <span>{value || '—'}</span>
      {value ? <CopyButton text={value} /> : null}
    </span>
  );

  const columns = useMemo(() => {
    if (view === 'interfaces') {
      return [
        { field: 'name', header: 'Interfaz', sortable: true },
        { field: 'address', header: 'Dirección', sortable: true, mono: true, body: (r) => copyCell(r.address) },
        { field: 'netmask', header: 'Máscara', mono: true },
        { field: 'mac', header: 'MAC', mono: true, body: (r) => copyCell(r.mac) },
        { field: 'cidr', header: 'CIDR', mono: true },
        {
          field: 'family',
          header: 'Familia',
          width: '90px',
          sortable: true,
          body: (r) => <Badge variant={r.family === 'IPv4' ? 'accent' : 'neutral'}>{r.family}</Badge>
        }
      ];
    }
    if (view === 'neighbors') {
      return [
        { field: 'ip', header: 'IP', sortable: true, mono: true, body: (r) => copyCell(r.ip) },
        { field: 'mac', header: 'MAC', mono: true, body: (r) => copyCell(r.mac) },
        {
          field: 'ping',
          header: 'Ping',
          width: '110px',
          exportValue: () => '',
          body: (r) => {
            const p = pings[r.ip];
            if (!p) return <Button size="sm" variant="ghost" icon="Activity" onClick={() => pingRow(r.ip)}>Ping</Button>;
            if (p.state === 'running') return <Badge variant="accent">…</Badge>;
            if (p.state === 'ok') return <Badge variant="success">{p.ms ? `${p.ms} ms` : 'Activo'}</Badge>;
            return <Badge variant="danger">Sin respuesta</Badge>;
          }
        },
        {
          field: 'wol',
          header: '',
          width: '120px',
          exportValue: () => '',
          body: (r) => (
            <Button size="sm" variant="ghost" icon="Power" title="Enviar Wake on LAN a esta MAC" onClick={() => wakeRow(r)}>
              WoL
            </Button>
          )
        }
      ];
    }
    return [
      { field: 'destination', header: 'Destino', sortable: true, mono: true },
      { field: 'gateway', header: 'Puerta de enlace', mono: true },
      { field: 'interface', header: 'Interfaz', sortable: true },
      { field: 'metric', header: 'Métrica', width: '90px', sortable: true, body: (r) => (r.metric == null ? '—' : r.metric) }
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, pings]);

  const query = (
    <ToolQueryBar
      onRun={() => load(view)}
      running={loading}
      runLabel="Actualizar"
      runningLabel="Actualizando…"
      runIcon="RefreshCw"
    >
      <ToolSegmented
        items={VIEWS.map((v) => ({ id: v.id, label: v.label }))}
        value={view}
        onChange={(id) => { setView(id); setNotice(null); setError(null); }}
      />
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="local-host" changed={changed} onReset={reset}>
      <ToolField label="Familia de direcciones">
        <ToolSelect
          value={options.ipFamily}
          onChange={(v) => set('ipFamily', v)}
          options={[
            { label: 'Todas', value: 'all' },
            { label: 'Solo IPv4', value: 'IPv4' },
            { label: 'Solo IPv6', value: 'IPv6' }
          ]}
        />
      </ToolField>
      <ToolField label="Actualización automática">
        <ToolSelect
          value={options.autoRefresh}
          onChange={(v) => set('autoRefresh', Number(v))}
          options={[
            { label: 'Desactivada', value: 0 },
            { label: 'Cada 5 s', value: 5 },
            { label: 'Cada 15 s', value: 15 },
            { label: 'Cada 60 s', value: 60 }
          ]}
        />
      </ToolField>
      {view === 'interfaces' ? (
        <ToolSwitch
          checked={options.hideVirtual}
          onChange={(v) => set('hideVirtual', v)}
          label="Ocultar interfaces virtuales"
          hint="Docker, VMs, VPN, WSL…"
        />
      ) : null}
    </ToolAdvanced>
  );

  const hasData = Array.isArray(data[view]);

  return (
    <ToolPage tool={tool} isMobile={isMobile} query={query} advanced={advanced} error={error}>
      {notice ? <ToolAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</ToolAlert> : null}
      {!hasData && loading ? <TableLoading text="Leyendo datos locales…" /> : null}
      {hasData && rows.length === 0 && !loading && !error ? (
        <ToolEmpty icon="Monitor" title="Sin datos" description={EMPTY_TEXT[view]} />
      ) : null}
      {rows.length > 0 ? (
        <ToolTable
          value={rows}
          columns={columns}
          filter
          exportName={`nodeterm-${view}`}
          pageSize={50}
        />
      ) : null}
    </ToolPage>
  );
};

export default LocalHostPanel;
