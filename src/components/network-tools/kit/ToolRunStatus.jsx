import React, { useEffect, useRef, useState } from 'react';
import Icon from '../../ui/Icon';
import Button from '../../ui/Button';
import { formatDuration } from './ToolResults';
import { useTranslation } from '../../../i18n/hooks/useTranslation';

const STATUS_META = {
  running: { icon: 'LoaderCircle', spin: true, labelKey: 'kit.statusRunning', tone: 'accent' },
  cancelling: { icon: 'LoaderCircle', spin: true, labelKey: 'kit.statusCancelling', tone: 'warning' },
  success: { icon: 'CircleCheck', labelKey: 'kit.statusSuccess', tone: 'success' },
  error: { icon: 'CircleX', labelKey: 'kit.statusError', tone: 'danger' },
  cancelled: { icon: 'Ban', labelKey: 'kit.statusCancelled', tone: 'warning' }
};

/**
 * Panel de estado de ejecución común (progreso, cronómetro, salida en vivo, cancelar).
 * Se alimenta del objeto devuelto por useToolRun().
 *
 * Por defecto solo se muestra mientras corre o si hay un resultado de error/cancelado
 * (el resultado correcto lo pinta cada herramienta). `persistent` lo mantiene al terminar.
 */
const ToolRunStatus = ({ run, label, persistent = false, showLog = true }) => {
  const { t } = useTranslation('tools');
  const [logOpen, setLogOpen] = useState(true);
  const logRef = useRef(null);
  const { status, running, logs, percent, stage, elapsed, duration } = run;

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logs.length, logOpen]);

  const meta = STATUS_META[status];
  if (!meta) return null;
  if (!running && !persistent && status === 'success') return null;

  const time = running ? elapsed : duration;
  const hasLog = showLog && logs.length > 0;
  const determinate = percent != null && percent < 100 && running;

  return (
    <div className={`nt-run nt-run--${status}`} role="status" aria-live="polite">
      <div className="nt-run__row">
        <span className={`nt-run__status nt-tone--${meta.tone}`}>
          <Icon name={meta.icon} size={16} className={meta.spin ? 'nt-spin' : ''} />
          {t(meta.labelKey)}
          {determinate ? ` ${Math.round(percent)}%` : ''}
        </span>
        <span className="nt-run__label">{stage || label || ''}</span>
        {time != null ? <span className="nt-run__time">{formatDuration(time)}</span> : null}
        {running ? (
          <Button
            variant="danger"
            size="sm"
            icon="Square"
            onClick={run.cancel}
            disabled={status === 'cancelling'}
          >
            {t('kit.cancel')}
          </Button>
        ) : null}
      </div>
      {running ? (
        <div className={`nt-run__bar ${determinate ? '' : 'nt-run__bar--indeterminate'}`}>
          <div className="nt-run__bar-fill" style={determinate ? { width: `${percent}%` } : undefined} />
        </div>
      ) : null}
      {hasLog ? (
        <>
          <button type="button" className="nt-run__log-toggle" onClick={() => setLogOpen((v) => !v)}>
            <Icon name="ChevronRight" size={12} className={`nt-adv__chevron ${logOpen ? 'is-open' : ''}`} />
            {t('kit.liveLog', { count: logs.length })}
          </button>
          {logOpen ? <pre className="nt-run__log" ref={logRef}>{logs.join('\n')}</pre> : null}
        </>
      ) : null}
    </div>
  );
};

export default ToolRunStatus;
