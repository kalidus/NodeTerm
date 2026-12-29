import React, { useRef } from 'react';
import { OverlayPanel } from 'primereact/overlaypanel';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import { useTranslation } from '../../../i18n/hooks/useTranslation';

function formatWhen(ts) {
  if (!ts) return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString();
}

const NetworkToolHistoryMenu = ({ items = [], onView, onRerun, onPin, onDelete }) => {
  const { t } = useTranslation('tools');
  const panelRef = useRef(null);

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        iconOnly
        icon="History"
        title={items.length ? t('history.titleCount', { count: items.length }) : t('history.title')}
        onClick={(e) => panelRef.current && panelRef.current.toggle(e)}
      />
      <OverlayPanel ref={panelRef} className="app-surface nt-hist-panel" style={{ width: '340px', maxWidth: '92vw' }}>
        <div className="nt-hist">
          <div className="nt-hist__title">{t('history.title')}</div>
          {items.length === 0 ? (
            <div className="nt-hist__empty">{t('history.empty')}</div>
          ) : (
            <div className="nt-hist__list">
              {items.map((item) => (
                <div key={item.id} className="nt-hist__item">
                  <div className="nt-hist__main">
                    <div className="nt-hist__target">
                      {item.pinned ? <Icon name="Pin" size={12} /> : null}
                      <span>{item.target}</span>
                    </div>
                    {item.summary ? <div className="nt-hist__summary">{item.summary}</div> : null}
                    <div className="nt-hist__when">{formatWhen(item.createdAt)}</div>
                  </div>
                  <div className="nt-hist__actions">
                    <Button variant="ghost" size="sm" iconOnly icon="Eye" title={t('history.view')} onClick={() => onView && onView(item)} />
                    <Button variant="ghost" size="sm" iconOnly icon="RotateCcw" title={t('history.rerun')} onClick={() => onRerun && onRerun(item)} />
                    <Button variant="ghost" size="sm" iconOnly icon={item.pinned ? 'PinOff' : 'Pin'} title={item.pinned ? t('history.unpin') : t('history.pin')} onClick={() => onPin && onPin(item.id)} />
                    <Button variant="ghost" size="sm" iconOnly icon="Trash2" title={t('history.delete')} onClick={() => onDelete && onDelete(item.id)} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </OverlayPanel>
    </>
  );
};

export default NetworkToolHistoryMenu;
