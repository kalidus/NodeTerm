import React, { useState } from 'react';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import NetworkToolHistoryMenu from '../common/NetworkToolHistoryMenu';
import ToolRunStatus from './ToolRunStatus';
import { ToolAlert } from './ToolResults';
import { ToolSwitch } from './ToolFields';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import '../../../styles/components/network-tools.css';

const isToolSwitch = (child) => (
  React.isValidElement(child)
  && (child.type === ToolSwitch || child.type?.displayName === 'ToolSwitch')
);

/** Aplana fragmentos para que campos e interruptores entren bien en la rejilla. */
const flattenAdvancedChildren = (children) => {
  const out = [];
  React.Children.forEach(children, (child) => {
    if (child == null || child === false) return;
    if (React.isValidElement(child) && child.type === React.Fragment) {
      out.push(...flattenAdvancedChildren(child.props.children));
      return;
    }
    out.push(child);
  });
  return out;
};

/** Agrupa interruptores consecutivos en una fila a ancho completo. */
const groupAdvancedChildren = (children) => {
  const out = [];
  let switches = [];
  const flush = () => {
    if (!switches.length) return;
    out.push(
      <div key={`nt-adv-sw-${out.length}`} className="nt-adv__switches">
        {switches}
      </div>
    );
    switches = [];
  };
  flattenAdvancedChildren(children).forEach((child) => {
    if (isToolSwitch(child)) {
      switches.push(child);
      return;
    }
    flush();
    out.push(child);
  });
  flush();
  return out;
};

/**
 * Layout único de una herramienta:
 *   cabecera (icono, título, descripción, historial, acciones)
 *   barra de consulta (query) + opciones avanzadas (advanced)
 *   cuerpo con estado de ejecución, error y resultados (children)
 */
const ToolPage = ({
  tool,
  isMobile = false,
  history,
  onViewHistory,
  onRerunHistory,
  actions,
  query,
  advanced,
  run,
  runLabel,
  persistentStatus = false,
  error,
  flush = false,
  hideHeader = false,
  children
}) => {
  const { t } = useTranslation('tools');
  const categoryColor = tool?.categoryColor || 'var(--nt-color-accent)';
  const shownError = error || (run && run.status === 'error' ? run.error : null);

  return (
    <div
      className={`nt-tool ${isMobile ? 'nt-tool--compact' : ''}`}
      style={{ '--nt-category-color': categoryColor }}
    >
      {!hideHeader ? (
        <div className="nt-tool__header">
          <div className="nt-tool__title-block">
            <div className="nt-tool__icon">
              <Icon name={tool?.lucideIcon || tool?.icon || 'Settings'} size={16} />
            </div>
            <div className="nt-tool__title">
              <h4>{tool?.label}</h4>
              {!isMobile && tool?.description ? <span>{tool.description}</span> : null}
            </div>
          </div>
          {(history || actions) ? (
            <div className="nt-tool__actions">
              {history ? (
                <NetworkToolHistoryMenu
                  items={history.items}
                  onView={onViewHistory}
                  onRerun={onRerunHistory}
                  onPin={history.togglePin}
                  onDelete={history.remove}
                />
              ) : null}
              {actions}
            </div>
          ) : null}
        </div>
      ) : null}

      {query}
      {advanced}

      <div className={`nt-tool__body ${flush ? 'nt-tool__body--flush' : ''}`}>
        {run ? <ToolRunStatus run={run} label={runLabel} persistent={persistentStatus} /> : null}
        {shownError ? <ToolAlert tone="danger" title={t('kit.errorColon')}>{shownError}</ToolAlert> : null}
        {children}
      </div>
    </div>
  );
};

/**
 * Barra de consulta: campos + botón principal.
 * Enter dentro de cualquier campo lanza la ejecución (submit del formulario).
 */
export const ToolQueryBar = ({
  children,
  onRun,
  running = false,
  runLabel,
  runningLabel,
  runIcon = 'Play',
  disabled = false,
  extra,
  hideRun = false
}) => {
  const { t } = useTranslation('tools');
  const resolvedRun = runLabel ?? t('kit.run');
  const resolvedRunning = runningLabel ?? t('kit.running');
  return (
  <form
    className="nt-tool__query"
    onSubmit={(e) => {
      e.preventDefault();
      if (!running && !disabled && onRun) onRun();
    }}
  >
    {children}
    {!hideRun || extra ? (
      <div className="nt-tool__query-actions">
        {extra}
        {!hideRun ? (
          <Button type="submit" variant="primary" icon={runIcon} loading={running} disabled={disabled}>
            {running ? resolvedRunning : resolvedRun}
          </Button>
        ) : null}
      </div>
    ) : null}
  </form>
  );
};

/**
 * Sección plegable de opciones avanzadas. El estado abierto/cerrado se recuerda por herramienta.
 */
export const ToolAdvanced = ({ toolId, children, changed = 0, onReset, title }) => {
  const { t } = useTranslation('tools');
  const resolvedTitle = title ?? t('kit.advanced');
  const storageKey = `nodeterm_tool_adv_open:${toolId}`;
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(storageKey) === '1'; } catch { return false; }
  });

  const toggle = () => {
    setOpen((prev) => {
      const next = !prev;
      try { localStorage.setItem(storageKey, next ? '1' : '0'); } catch { /* noop */ }
      return next;
    });
  };

  return (
    <div className="nt-adv">
      <button type="button" className="nt-adv__toggle" onClick={toggle} aria-expanded={open}>
        <Icon name="ChevronRight" size={13} className={`nt-adv__chevron ${open ? 'is-open' : ''}`} />
        <Icon name="SlidersHorizontal" size={13} />
        <span>{resolvedTitle}</span>
        {changed > 0 ? <span className="nt-badge nt-badge--accent">{changed > 1 ? t('kit.modifiedMany', { count: changed }) : t('kit.modifiedOne', { count: changed })}</span> : null}
        <span className="nt-adv__spacer" />
        {open && onReset && changed > 0 ? (
          <span
            role="button"
            tabIndex={0}
            className="nt-tone--muted"
            style={{ fontSize: 'var(--nt-text-xs)' }}
            onClick={(e) => { e.stopPropagation(); onReset(); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onReset(); } }}
          >
            {t('kit.reset')}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="nt-adv__panel">
          {groupAdvancedChildren(children)}
        </div>
      ) : null}
    </div>
  );
};

export default ToolPage;
