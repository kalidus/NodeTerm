import React from 'react';
import { useTranslation } from '../i18n/hooks/useTranslation';

function showTitleBar() {
  try {
    window.dispatchEvent(new CustomEvent('toggle-titlebar'));
  } catch {
    /* noop */
  }
}

export default function TabBarRestoreButton({ visible }) {
  const { t } = useTranslation('session');
  if (!visible) {
    return null;
  }

  return (
    <div className="tab-bar-restore-root">
      <button
        type="button"
        className="tab-bar-restore-btn"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          showTitleBar();
        }}
        title={t('tabs.showTitleBar')}
        aria-label={t('tabs.showTitleBar')}
      >
        <i className="pi pi-window-maximize" />
      </button>
    </div>
  );
}
