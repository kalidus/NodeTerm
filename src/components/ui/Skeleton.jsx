import React from 'react';
import { translate } from '../../i18n/translate';
import '../../styles/components/ui/feedback.css';

const TREE_PRESET = [
  { indent: 0, width: '68%' },
  { indent: 14, width: '52%' },
  { indent: 28, width: '60%' },
  { indent: 14, width: '46%' },
  { indent: 0, width: '62%' },
  { indent: 14, width: '50%' }
];

/**
 * Placeholder skeleton unificado para árboles laterales y tarjetas de contenido.
 */
const Skeleton = ({
  variant = 'line',
  rows = 4,
  surface = 'content',
  className = '',
  style
}) => {
  const groupCls = [
    'nt-skeleton-group',
    surface === 'sidebar' ? 'nt-skeleton-group--sidebar' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');

  if (variant === 'tree') {
    const items = TREE_PRESET.slice(0, Math.max(1, rows));
    return (
      <div className={groupCls} style={style} aria-busy="true" aria-label={translate('common.labels.loading')}>
        {items.map((row, idx) => (
          <div key={idx} className="nt-skeleton-tree-row" style={{ paddingLeft: row.indent }}>
            <div className="nt-skeleton-bone nt-skeleton-bone--icon" />
            <div className="nt-skeleton-bone nt-skeleton-bone--line" style={{ width: row.width }} />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'card') {
    return (
      <div className={groupCls} style={style} aria-busy="true" aria-label={translate('common.labels.loading')}>
        {Array.from({ length: Math.max(1, rows) }).map((_, idx) => (
          <div key={idx} className="nt-skeleton-card">
            <div className="nt-skeleton-bone nt-skeleton-card__avatar" />
            <div className="nt-skeleton-card__body">
              <div className="nt-skeleton-bone nt-skeleton-bone--line" style={{ width: idx % 2 === 0 ? '42%' : '54%' }} />
              <div className="nt-skeleton-bone nt-skeleton-bone--line" style={{ width: idx % 2 === 0 ? '72%' : '64%', opacity: 0.65 }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={groupCls} style={style} aria-busy="true" aria-label={translate('common.labels.loading')}>
      {Array.from({ length: Math.max(1, rows) }).map((_, idx) => (
        <div
          key={idx}
          className="nt-skeleton-bone nt-skeleton-bone--line"
          style={{ width: idx === rows - 1 ? '55%' : '88%' }}
        />
      ))}
    </div>
  );
};

export default Skeleton;
