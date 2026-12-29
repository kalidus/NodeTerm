import React from 'react';
import UnlockDialog from '../../../UnlockDialog';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

/**
 * Panel Home: desbloquear el vault sin bloquear terminal ni pestañas.
 */
export default function HomeUnlockPanel({
  secureStorage,
  onSuccess,
  hint = ''
}) {
  const { t } = useTranslation('home');
  if (!secureStorage) {
    return <div className="home-widget-empty">{t('widgets.noSecureStore')}</div>;
  }

  return (
    <div className="home-unlock-panel">
      <UnlockDialog
        visible
        embedded
        secureStorage={secureStorage}
        onSuccess={onSuccess}
        hint={hint}
      />
    </div>
  );
}
