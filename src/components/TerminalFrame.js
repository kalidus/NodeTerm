import React, { useEffect, useState } from 'react';
import { STORAGE_KEYS } from '../utils/constants';
import { useTranslation } from '../i18n/hooks/useTranslation';
import '../styles/components/terminal-frame.css';

const TerminalFrame = ({
    children,
    title = '',
    headerExtra = null,
    showFloatingHeaderExtra = true,
    showControls = true,
    hideHeader = false,
    className = '',
    contentClassName = '',
    id,
    style = {},
    isDraggable = false,
    isMaximized = false,
    onHeaderDoubleClick = null,
    onClose = () => {},
    onMinimize = () => {},
    onMaximize = () => {}
}) => {
    const { t } = useTranslation('home');
    const [frameStyle, setFrameStyle] = useState(() => {
        try {
            return localStorage.getItem(STORAGE_KEYS.TERMINAL_FRAME_STYLE) || 'default';
        } catch {
            return 'default';
        }
    });

    useEffect(() => {
        const handleFrameStyleChange = () => {
            try {
                const stored = localStorage.getItem(STORAGE_KEYS.TERMINAL_FRAME_STYLE);
                if (stored && stored !== frameStyle) {
                    setFrameStyle(stored);
                }
            } catch {
                // Ignorar errores de lectura de localStorage
            }
        };

        window.addEventListener('terminal-frame-style-changed', handleFrameStyleChange);
        window.addEventListener('storage', handleFrameStyleChange);

        return () => {
            window.removeEventListener('terminal-frame-style-changed', handleFrameStyleChange);
            window.removeEventListener('storage', handleFrameStyleChange);
        };
    }, [frameStyle]);

    const frameStyleClass = frameStyle ? `terminal-frame-${frameStyle}` : '';

    return (
        <div className={`terminal-frame ${frameStyleClass} ${className}`} id={id} style={style}>
            {!hideHeader && (
                <div 
                    className="terminal-frame-header"
                    style={isDraggable ? { WebkitAppRegion: 'drag' } : {}}
                    onDoubleClick={(e) => {
                        if (e.target.closest('.no-drag, button, input, select, textarea, .terminal-frame-controls, .terminal-frame-dot')) return;
                        if (onHeaderDoubleClick) {
                            onHeaderDoubleClick(e);
                        } else if (onMaximize) {
                            onMaximize(e);
                        }
                    }}
                >
                    {(() => {
                        const renderControls = () => (
                            showControls && frameStyle !== 'minimal' && (
                                frameStyle === 'macos' ? (
                                    <div className="terminal-frame-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={isDraggable ? { WebkitAppRegion: 'no-drag' } : {}}>
                                        <div className="terminal-frame-dot red" onClick={onClose} title={t('titleBar.close')} />
                                        <div className="terminal-frame-dot yellow" onClick={onMinimize} title={t('titleBar.minimize')} />
                                        <div className="terminal-frame-dot green" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')} />
                                    </div>
                                ) : frameStyle === 'gnome' ? (
                                    <div className="terminal-frame-controls gnome-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="gnome-dot minimize" onClick={onMinimize} title={t('titleBar.minimize')}>
                                            <span style={{ fontSize: 10 }}>−</span>
                                        </div>
                                        <div className="gnome-dot maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>
                                            <span style={{ fontSize: 10 }}>{isMaximized ? "❐" : "□"}</span>
                                        </div>
                                        <div className="gnome-dot close" onClick={onClose} title={t('titleBar.close')}>
                                            <span style={{ fontSize: 10 }}>×</span>
                                        </div>
                                    </div>
                                ) : frameStyle === 'kde' ? (
                                    <div className="terminal-frame-controls kde-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="kde-dot minimize" onClick={onMinimize} title={t('titleBar.minimize')}>
                                            <div className="custom-icon icon-min" />
                                        </div>
                                        <div className="kde-dot maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>
                                            <div className={`custom-icon ${isMaximized ? 'icon-restore' : 'icon-max'}`} />
                                        </div>
                                        <div className="kde-dot close" onClick={onClose} title={t('titleBar.close')}>
                                            <div className="custom-icon icon-close" />
                                        </div>
                                    </div>
                                ) : frameStyle === 'windows' ? (
                                    <div className="terminal-frame-controls windows-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="win-dot minimize" onClick={onMinimize} title={t('titleBar.minimize')}>
                                            <div className="custom-icon icon-min" />
                                        </div>
                                        <div className="win-dot maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>
                                            <div className={`custom-icon ${isMaximized ? 'icon-restore' : 'icon-max'}`} />
                                        </div>
                                        <div className="win-dot close" onClick={onClose} title={t('titleBar.close')}>
                                            <div className="custom-icon icon-close" />
                                        </div>
                                    </div>
                                ) : frameStyle === 'matcha' ? (
                                    <div className="terminal-frame-controls matcha-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="matcha-dot minimize" onClick={onMinimize} title={t('titleBar.minimize')}>
                                            <span style={{ fontSize: 11 }}>−</span>
                                        </div>
                                        <div className="matcha-dot maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>
                                            <span style={{ fontSize: 11 }}>{isMaximized ? "❐" : "□"}</span>
                                        </div>
                                        <div className="matcha-dot close" onClick={onClose} title={t('titleBar.close')}>
                                            <span style={{ fontSize: 11 }}>✕</span>
                                        </div>
                                    </div>
                                ) : frameStyle === 'futuristic' ? (
                                    <div className="terminal-frame-controls futuristic-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="cyber-dot minimize" onClick={onMinimize} title={t('titleBar.minimize')}>MIN</div>
                                        <div className="cyber-dot maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>{isMaximized ? "RST" : "MAX"}</div>
                                        <div className="cyber-dot close" onClick={onClose} title={t('titleBar.close')}>EXE</div>
                                    </div>
                                ) : frameStyle === 'modern' ? (
                                    <div className="terminal-frame-controls modern-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="glass-dot minimize" onClick={onMinimize} title={t('titleBar.minimize')}>
                                            <span style={{ fontSize: 10 }}>−</span>
                                        </div>
                                        <div className="glass-dot maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>
                                            <span style={{ fontSize: 10 }}>{isMaximized ? "❐" : "□"}</span>
                                        </div>
                                        <div className="glass-dot close" onClick={onClose} title={t('titleBar.close')}>
                                            <span style={{ fontSize: 10 }}>✕</span>
                                        </div>
                                    </div>
                                ) : frameStyle === 'retro' ? (
                                    <div className="terminal-frame-controls retro-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="retro-switch minimize" onClick={onMinimize} title={t('titleBar.minimize')} />
                                        <div className="retro-switch maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')} />
                                        <div className="retro-switch on close" onClick={onClose} title={t('titleBar.close')} />
                                    </div>
                                ) : frameStyle === 'cyberpunk-pro' ? (
                                    <div className="terminal-frame-controls cyberpunk-pro-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <span className="cyber-pro-tag">SYS</span>
                                        <div className="cyber-pro-btn minimize" onClick={onMinimize} title={t('titleBar.minimize')}>_</div>
                                        <div className="cyber-pro-btn maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>{isMaximized ? "⬡" : "◈"}</div>
                                        <div className="cyber-pro-btn close" onClick={onClose} title={t('titleBar.close')}>✕</div>
                                    </div>
                                ) : ['hologram', 'holo-amber', 'holo-emerald', 'holo-crimson', 'holo-violet', 'plasma-cyan'].includes(frameStyle) ? (
                                    <div className={`terminal-frame-controls ${frameStyle === 'hologram' ? 'hologram-controls' : `${frameStyle}-controls`} no-drag`} onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="holo-btn minimize" onClick={onMinimize} title={t('titleBar.minimize')}>─</div>
                                        <div className="holo-btn maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>{isMaximized ? "◈" : "⬡"}</div>
                                        <div className="holo-btn close" onClick={onClose} title={t('titleBar.close')}>✕</div>
                                    </div>
                                ) : ['synthwave', 'synthwave-sunset', 'synthwave-ocean', 'synthwave-emerald', 'synthwave-crimson', 'synthwave-arctic', 'synthwave-violet', 'synthwave-toxic', 'synthwave-copper', 'synthwave-sakura', 'synthwave-lemon', 'synthwave-lagoon'].includes(frameStyle) ? (
                                    <div className="terminal-frame-controls synthwave-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="synth-dot min" onClick={onMinimize} title={t('titleBar.minimize')} />
                                        <div className="synth-dot max" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')} />
                                        <div className="synth-dot close" onClick={onClose} title={t('titleBar.close')} />
                                    </div>
                                ) : frameStyle === 'matrix' ? (
                                    <div className="terminal-frame-controls matrix-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="matrix-btn minimize" onClick={onMinimize} title={t('titleBar.minimize')}>[01]</div>
                                        <div className="matrix-btn maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>{isMaximized ? "[00]" : "[10]"}</div>
                                        <div className="matrix-btn close" onClick={onClose} title={t('titleBar.close')}>[11]</div>
                                    </div>
                                ) : frameStyle === 'aurora-glass' ? (
                                    <div className="terminal-frame-controls aurora-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="aurora-pill minimize" onClick={onMinimize} title={t('titleBar.minimize')}>
                                            <span style={{ fontSize: 10 }}>−</span>
                                        </div>
                                        <div className="aurora-pill maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>
                                            <span style={{ fontSize: 10 }}>{isMaximized ? "❐" : "□"}</span>
                                        </div>
                                        <div className="aurora-pill close" onClick={onClose} title={t('titleBar.close')}>
                                            <span style={{ fontSize: 10 }}>✕</span>
                                        </div>
                                    </div>
                                ) : frameStyle === 'stealth' ? (
                                    <div className="terminal-frame-controls stealth-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="stealth-btn minimize" onClick={onMinimize} title={t('titleBar.minimize')}>—</div>
                                        <div className="stealth-btn maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>{isMaximized ? "—" : "□"}</div>
                                        <div className="stealth-btn close" onClick={onClose} title={t('titleBar.close')}>✕</div>
                                    </div>
                                ) : frameStyle === 'frameless' ? (
                                    <div className="terminal-frame-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={isDraggable ? { WebkitAppRegion: 'no-drag' } : {}}>
                                        <div className="terminal-frame-dot red" onClick={onClose} title={t('titleBar.close')} />
                                        <div className="terminal-frame-dot yellow" onClick={onMinimize} title={t('titleBar.minimize')} />
                                        <div className="terminal-frame-dot green" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')} />
                                    </div>
                                ) : frameStyle === 'minimal' ? (
                                    null
                                ) : (
                                    <div className="terminal-frame-controls no-drag" onMouseDown={(e) => e.stopPropagation()} style={{ marginRight: 0, marginLeft: '8px', ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) }}>
                                        <div className="terminal-frame-window-btn minimize" onClick={onMinimize} title={t('titleBar.minimize')}>
                                            <span className="window-icon window-icon-min" />
                                        </div>
                                        <div className="terminal-frame-window-btn maximize" onClick={onMaximize} title={isMaximized ? t('titleBar.restore') : t('titleBar.maximize')}>
                                            <span className={`window-icon ${isMaximized ? 'window-icon-restore' : 'window-icon-max'}`} />
                                        </div>
                                        <div className="terminal-frame-window-btn close" onClick={onClose} title={t('titleBar.close')}>
                                            <span className="window-icon window-icon-close" />
                                        </div>
                                    </div>
                                )
                            )
                        );

                        return (
                            <>
                                {frameStyle === 'macos' && renderControls()}

                                {/* Título - actúa como espaciador si no hay título pero sí extra */}
                                <div className="terminal-frame-title" style={{ flex: title ? '1' : '1', visibility: title ? 'visible' : 'hidden' }}>
                                    {title}
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: 'auto' }}>
                                    {headerExtra && (
                                        <div className="terminal-frame-header-extra" style={{ 
                                            display: 'flex', 
                                            alignItems: 'center',
                                            zIndex: 10,
                                            ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) 
                                        }}>
                                            {headerExtra}
                                        </div>
                                    )}
                                    {frameStyle !== 'macos' && renderControls()}
                                </div>
                            </>
                        );
                    })()}
                </div>
            )}

            {headerExtra && hideHeader && showFloatingHeaderExtra && (
                <div className="terminal-frame-header-extra floating" style={{ 
                    position: 'absolute',
                    top: 6,
                    right: 14,
                    display: 'flex', 
                    alignItems: 'center',
                    zIndex: 2000,
                    opacity: 0,
                    transition: 'opacity 0.2s ease',
                    ...(isDraggable ? { WebkitAppRegion: 'no-drag' } : {}) 
                }}
                onMouseEnter={(e) => { e.currentTarget.style.opacity = '1'; }}
                onMouseLeave={(e) => { e.currentTarget.style.opacity = '0'; }}
                >
                    {headerExtra}
                </div>
            )}

            <div className={`terminal-frame-content ${contentClassName}`}>
                {children}
            </div>
        </div>
    );
};

export default TerminalFrame;

