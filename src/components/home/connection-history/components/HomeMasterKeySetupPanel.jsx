import React from 'react';
import MasterKeySetupForm from '../../../MasterKeySetupForm';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

/**
 * Panel Home: crear clave maestra sin bloquear terminal/pestañas.
 */
export default function HomeMasterKeySetupPanel({
  secureStorage,
  onSuccess
}) {
  const { t } = useTranslation('home');
  if (!secureStorage) {
    return (
      <div className="home-widget-empty">
        {t('widgets.noSecureStore')}
      </div>
    );
  }

  return (
    <div className="home-master-key-setup">
      <MasterKeySetupForm
        secureStorage={secureStorage}
        onSuccess={onSuccess}
        variant="panel"
        autoFocus={false}
      />
    </div>
  );
}
