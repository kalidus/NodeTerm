import React, { useState, useEffect, useCallback, memo } from 'react';
import { applyUILayoutFromStorage, setUILayout } from '../utils/appearanceLayout';
import {
  SettingsPage,
  SettingsSection,
  notifySettingSaved
} from './ui/SettingsPage';
import Icon from './ui/Icon';
import '../styles/components/ui/theme-pickers.css';

const LAYOUTS = [
  {
    id: 'unified',
    name: 'Unificado',
    description: 'Superficies continuas con divisores de 1px entre barra superior, panel lateral y contenido.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#0a0f1d' }}>
        <div style={{ height: '14px', backgroundColor: '#111827', borderBottom: '1px solid rgba(255,255,255,0.07)' }} />
        <div style={{ display: 'flex', flex: 1 }}>
          <div style={{ width: '26%', backgroundColor: '#111827', borderRight: '1px solid rgba(255,255,255,0.07)', padding: '5px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
            <div style={{ width: '80%', height: '4px', backgroundColor: 'var(--nt-color-accent, #3b82f6)', borderRadius: '1px' }} />
            <div style={{ width: '65%', height: '3px', backgroundColor: 'rgba(255,255,255,0.18)' }} />
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <div style={{ height: '10px', backgroundColor: '#111827', borderBottom: '1px solid rgba(255,255,255,0.06)' }} />
            <div style={{ flex: 1, backgroundColor: '#0a0f1d' }} />
          </div>
        </div>
      </div>
    )
  },
  {
    id: 'atelier',
    name: 'Atelier',
    description: 'Consola sobria con radios suaves, un único acento y superficies homogéneas en toda la app.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#0e1116' }}>
        <div style={{ height: '11px', backgroundColor: '#161b22', borderBottom: '1px solid rgba(255,255,255,0.08)' }} />
        <div style={{ display: 'flex', flex: 1 }}>
          <div style={{ width: '28%', backgroundColor: '#161b22', padding: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ height: '6px', width: '80%', borderRadius: '2px', backgroundColor: 'rgba(61,190,182,0.35)', boxShadow: 'inset 2px 0 0 #3dbeb6' }} />
            <div style={{ height: '4px', width: '62%', borderRadius: '2px', backgroundColor: 'rgba(255,255,255,0.16)' }} />
          </div>
          <div style={{ flex: 1, padding: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ flex: 1, borderRadius: '6px', border: '1px solid rgba(255,255,255,0.08)', backgroundColor: '#12171e' }} />
          </div>
        </div>
      </div>
    )
  },
  {
    id: 'default',
    name: 'Moderno redondeado',
    description: 'Paneles con márgenes sutiles, esquinas redondeadas y separación flotante.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#0a0f1d', padding: '6px', gap: '5px', boxSizing: 'border-box' }}>
        <div style={{ height: '12px', backgroundColor: '#111827', borderRadius: '4px' }} />
        <div style={{ display: 'flex', flex: 1, gap: '5px' }}>
          <div style={{ width: '28%', backgroundColor: '#111827', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.06)' }} />
          <div style={{ flex: 1, backgroundColor: '#1f2937', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.06)' }} />
        </div>
      </div>
    )
  },
  {
    id: 'unified-rounded',
    name: 'Continuo con marco redondeado',
    description: 'Integra cabecera y lateral, redondeando únicamente el área central de sesiones.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#0a0f1d' }}>
        <div style={{ height: '13px', backgroundColor: '#111827', borderBottom: '1px solid rgba(255,255,255,0.06)' }} />
        <div style={{ display: 'flex', flex: 1 }}>
          <div style={{ width: '25%', backgroundColor: '#111827', borderRight: '1px solid rgba(255,255,255,0.06)' }} />
          <div style={{ flex: 1, padding: '5px', display: 'flex' }}>
            <div style={{ flex: 1, backgroundColor: '#111827', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.06)' }} />
          </div>
        </div>
      </div>
    )
  },
  {
    id: 'unified-app-rounded',
    name: 'Ventana redondeada',
    description: 'Diseño continuo sin márgenes interiores y con esquinas exteriores suaves en la ventana.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', padding: '4px', backgroundColor: '#060912', boxSizing: 'border-box', display: 'flex' }}>
        <div style={{ flex: 1, borderRadius: '8px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.12)', display: 'flex', flexDirection: 'column', backgroundColor: '#0a0f1d' }}>
          <div style={{ height: '12px', backgroundColor: '#111827' }} />
          <div style={{ display: 'flex', flex: 1 }}>
            <div style={{ width: '26%', backgroundColor: '#111827', borderRight: '1px solid rgba(255,255,255,0.06)' }} />
            <div style={{ flex: 1 }} />
          </div>
        </div>
      </div>
    )
  },
  {
    id: 'studio',
    name: 'Studio',
    description: 'Barra lateral situada a la derecha del espacio de trabajo, al estilo de editores técnicos.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#101216' }}>
        <div style={{ height: '10px', backgroundColor: '#1a1d24', borderBottom: '1px solid rgba(255,255,255,0.08)' }} />
        <div style={{ display: 'flex', flex: 1 }}>
          <div style={{ flex: 1, backgroundColor: '#12151a' }} />
          <div style={{ width: '28%', backgroundColor: '#1a1d24', borderLeft: '1px solid rgba(255,255,255,0.1)' }} />
        </div>
      </div>
    )
  },
  {
    id: 'mux',
    name: 'Mux',
    description: 'Inspirado en multiplexores de consola (tmux/zellij): paneles limpios con bordes definidos.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#0a0c0f', gap: '3px', padding: '4px', boxSizing: 'border-box' }}>
        <div style={{ height: '10px', backgroundColor: '#101418', border: '1px solid rgba(125,206,160,0.28)', borderRadius: '2px' }} />
        <div style={{ display: 'flex', flex: 1, gap: '3px' }}>
          <div style={{ width: '28%', backgroundColor: '#101418', border: '1px solid rgba(125,206,160,0.28)', borderRadius: '2px' }} />
          <div style={{ flex: 1, backgroundColor: '#101418', border: '1px solid rgba(125,206,160,0.28)', borderRadius: '2px' }} />
        </div>
      </div>
    )
  },
  {
    id: 'islas',
    name: 'Islas',
    description: 'Cada región flota como una tarjeta independiente con separación amplia sobre el lienzo.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', gap: '5px', padding: '5px', backgroundColor: '#07080a', boxSizing: 'border-box' }}>
        <div style={{ height: '10px', borderRadius: '6px', backgroundColor: '#1c1f26' }} />
        <div style={{ display: 'flex', flex: 1, gap: '5px' }}>
          <div style={{ width: '28%', borderRadius: '6px', backgroundColor: '#1c1f26' }} />
          <div style={{ flex: 1, borderRadius: '6px', backgroundColor: '#1c1f26' }} />
        </div>
      </div>
    )
  },
  {
    id: 'dock',
    name: 'Dock',
    description: 'Cabecera minimalista y barra inferior prominente con pestañas y acciones en píldora.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#12141a' }}>
        <div style={{ display: 'flex', flex: 1 }}>
          <div style={{ width: '26%', backgroundColor: '#181b22' }} />
          <div style={{ flex: 1 }} />
        </div>
        <div style={{ height: '13px', margin: '0 6px 5px', borderRadius: '99px', backgroundColor: 'rgba(59,130,246,0.28)', border: '1px solid rgba(59,130,246,0.45)' }} />
      </div>
    )
  },
  {
    id: 'tablero',
    name: 'Tablero',
    description: 'Banda superior sólida y tarjetas estructuradas sobre un lienzo plano.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#1a1c1e' }}>
        <div style={{ height: '11px', backgroundColor: '#1e3a8a' }} />
        <div style={{ display: 'flex', flex: 1 }}>
          <div style={{ width: '24%', backgroundColor: '#141618' }} />
          <div style={{ flex: 1, padding: '6px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
            <div style={{ borderRadius: '4px', backgroundColor: '#243056' }} />
            <div style={{ borderRadius: '4px', backgroundColor: '#243056' }} />
          </div>
        </div>
      </div>
    )
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk angular',
    description: 'Esquinas rectas y alto contraste con bordes acentuados.',
    preview: () => (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#05070f', padding: '5px', gap: '4px', boxSizing: 'border-box' }}>
        <div style={{ height: '11px', backgroundColor: '#0d1117', border: '1px solid #00f0ff' }} />
        <div style={{ display: 'flex', flex: 1, gap: '4px' }}>
          <div style={{ width: '28%', backgroundColor: '#0d1117', border: '1px solid #ff0055' }} />
          <div style={{ flex: 1, backgroundColor: '#0d1117', border: '1px solid #00f0ff' }} />
        </div>
      </div>
    )
  }
];

const LayoutThemeSelector = () => {
  const [currentLayout, setCurrentLayout] = useState('unified');

  const syncLayoutFromStorage = useCallback(() => {
    setCurrentLayout(applyUILayoutFromStorage());
  }, []);

  useEffect(() => {
    syncLayoutFromStorage();
    window.addEventListener('localstorage-sync-ready', syncLayoutFromStorage);
    window.addEventListener('settings-updated', syncLayoutFromStorage);
    window.addEventListener('layout-changed', syncLayoutFromStorage);
    return () => {
      window.removeEventListener('localstorage-sync-ready', syncLayoutFromStorage);
      window.removeEventListener('settings-updated', syncLayoutFromStorage);
      window.removeEventListener('layout-changed', syncLayoutFromStorage);
    };
  }, [syncLayoutFromStorage]);

  const handleLayoutChange = useCallback((layoutId) => {
    setCurrentLayout(layoutId);
    setUILayout(layoutId);
    notifySettingSaved();
  }, []);

  return (
    <SettingsPage
      wide
      title="Estilos de disposición"
      description="Define cómo se ensamblan la barra superior, el panel lateral y el espacio central de sesiones."
    >
      <SettingsSection title="Disposiciones de ventana">
        <div className="nt-picker-grid" style={{ '--nt-picker-cols': 3 }}>
          {LAYOUTS.map((layout) => {
            const isActive = currentLayout === layout.id;
            return (
              <button
                key={layout.id}
                type="button"
                className={`nt-picker-card ${isActive ? 'is-active' : ''}`}
                onClick={() => handleLayoutChange(layout.id)}
              >
                <div className="nt-picker-card__thumb">
                  {isActive && (
                    <span className="nt-picker-card__check">
                      <Icon name="Check" size={12} />
                    </span>
                  )}
                  {layout.preview()}
                </div>
                <div className="nt-picker-card__foot">
                  <div className="nt-picker-card__foot-row">
                    <span className="nt-picker-card__title">{layout.name}</span>
                  </div>
                  <p className="nt-picker-card__subtitle">{layout.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </SettingsSection>
    </SettingsPage>
  );
};

export default memo(LayoutThemeSelector);
