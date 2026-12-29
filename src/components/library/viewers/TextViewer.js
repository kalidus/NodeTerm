import React, { useEffect, useState } from 'react';
import { useTranslation } from '../../../i18n/hooks/useTranslation';

/** Visor de texto plano y código, con ajuste de línea conmutable. */
const TextViewer = ({ text, onControlsChange }) => {
  const { t } = useTranslation('notes');
  const [wrapped, setWrapped] = useState(false);

  useEffect(() => {
    if (typeof onControlsChange !== 'function') return undefined;
    onControlsChange([
      {
        id: 'wrap',
        icon: 'pi pi-align-left',
        title: t('viewer.wrapLines'),
        active: wrapped,
        onClick: () => setWrapped((w) => !w)
      }
    ]);
    return () => onControlsChange([]);
  }, [onControlsChange, wrapped, t]);

  return <pre className={`library-viewer__text${wrapped ? ' is-wrapped' : ''}`}>{text}</pre>;
};

export default React.memo(TextViewer);
