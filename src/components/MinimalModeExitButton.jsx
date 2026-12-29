import React, { useState } from 'react';
import { useTranslation } from '../i18n/hooks/useTranslation';

function exitMinimalMode() {
  try {
    window.dispatchEvent(new CustomEvent('toggle-minimal-mode'));
  } catch {
    /* noop */
  }
}

export default function MinimalModeExitButton({ isMinimalMode }) {
  const { t } = useTranslation('home');
  const { t: tCommon } = useTranslation('common');
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);

  if (!isMinimalMode) {
    return null;
  }

  const isVisible = isPinned || isHovered;

  return (
    <div
      className={`minimal-mode-toolbar-wrapper ${isVisible ? 'is-visible' : 'is-hidden'}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="minimal-mode-toolbar-bar">
        <span className="minimal-mode-toolbar-badge" title={t('titleBar.minimalModeActive')}>
          <i className="pi pi-eye-slash" />
          <span>{t('titleBar.minimalMode')}</span>
        </span>

        <span className="minimal-mode-toolbar-divider" aria-hidden="true" />

        <button
          type="button"
          className="minimal-mode-toolbar-btn"
          onClick={exitMinimalMode}
          title={t('titleBar.minimalModeExitHint')}
          aria-label={t('titleBar.minimalModeExit')}
        >
          <i className="pi pi-window-maximize" />
          <span>{tCommon('appMenu.exit')}</span>
        </button>

        <button
          type="button"
          className={`minimal-mode-toolbar-btn minimal-mode-toolbar-btn-pin${isPinned ? ' is-active' : ''}`}
          onClick={() => setIsPinned((prev) => !prev)}
          title={isPinned ? t('titleBar.minimalModeUnpin') : t('titleBar.minimalModePin')}
          aria-label={isPinned ? t('titleBar.minimalModeUnpin') : t('titleBar.minimalModePin')}
          aria-pressed={isPinned}
        >
          <i className={isPinned ? 'pi pi-bookmark-fill' : 'pi pi-bookmark'} />
        </button>
      </div>

      {!isVisible && (
        <button
          type="button"
          className="minimal-mode-toolbar-handle"
          onClick={() => setIsPinned(true)}
          title={t('titleBar.minimalModeShowBar')}
          aria-label={t('titleBar.minimalModeShowBar')}
        >
          <i className="pi pi-chevron-down" />
        </button>
      )}
    </div>
  );
}
