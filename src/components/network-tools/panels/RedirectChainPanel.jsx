import React, { useMemo, useState } from 'react';
import Badge from '../../ui/Badge';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import { findToolMetadata } from '../toolRegistry';
import { useNetworkToolHistory } from '../../../hooks/useNetworkToolHistory';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolInput,
  ToolNumber,
  ToolSelect,
  ToolSwitch,
  ToolResultHead,
  ToolStatGrid,
  ToolSection,
  ToolCard,
  ToolKeyValue,
  ToolAlert,
  ToolEmpty,
  CopyButton,
  useToolRun,
  useToolOptions,
  formatDuration
} from '../kit';
import UserAgentField, { resolveUserAgent } from './web/UserAgentField';
import HeadersEditor, { hasHeaders, headersToObject } from './web/HeadersEditor';
import { badgeVariant, normalizeUrl, statusTone } from './web/webUtils';
import '../../../styles/components/network-tools-web.css';

const DEFAULTS = {
  maxHops: 10,
  method: 'GET',
  timeout: 10,
  verifyTls: false,
  uaPreset: 'nodeterm',
  uaCustom: '',
  headers: []
};

/** Solo se envían las opciones que difieren del comportamiento actual. */
const buildPayload = (url, o) => {
  const payload = { url };
  if (o.maxHops && o.maxHops !== DEFAULTS.maxHops) payload.maxHops = o.maxHops;
  if (o.method && o.method !== DEFAULTS.method) payload.method = o.method;
  if (o.timeout && o.timeout !== DEFAULTS.timeout) payload.timeout = Math.round(o.timeout * 1000);
  if (o.verifyTls) payload.verifyTls = true;
  const ua = resolveUserAgent(o.uaPreset, o.uaCustom);
  if (ua) payload.userAgent = ua;
  if (hasHeaders(o.headers)) payload.headers = headersToObject(o.headers);
  return payload;
};

const isChainError = (r) => !r || (!r.success && !(r.hops && r.hops.length));

/** El backend informa `time`; versiones anteriores usaban `elapsed`. */
const hopTime = (hop) => (hop?.time != null ? hop.time : hop?.elapsed);

const RedirectChainPanel = ({ isMobile = false, views = null }) => {
  const { t } = useTranslation('tools');
  const tool = findToolMetadata('redirect-chain');
  const history = useNetworkToolHistory('redirect-chain');
  const run = useToolRun({ tool: 'redirect-chain', channel: 'network-tools:redirect-chain', history });
  const { options, set, reset, changed } = useToolOptions('redirect-chain', DEFAULTS);
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState(false);

  const execute = async (overrides) => {
    const target = normalizeUrl(overrides?.url ?? url);
    if (!target) {
      setUrlError(true);
      return;
    }
    setUrl(target);
    setUrlError(false);
    const eff = overrides ? { ...options, ...overrides } : options;
    await run.execute(buildPayload(target, eff), {
      target,
      historyParams: { url: target },
      summary: (r) => (r?.hops ? t('redirect.hops', { count: r.hops.length }) : t('kit.error')),
      isError: isChainError
    });
  };

  const result = run.result;
  const hops = useMemo(() => result?.hops || [], [result]);
  const totalTime = useMemo(() => {
    if (result?.totalTime != null) return result.totalTime;
    const times = hops.map(hopTime).filter((time) => typeof time === 'number');
    return times.length ? times.reduce((a, b) => a + b, 0) : null;
  }, [result, hops]);
  const lastHop = hops[hops.length - 1];
  const redirectCount = hops.filter((h) => h.location && h.statusCode >= 300 && h.statusCode < 400).length;

  const query = (
    <>
      {views}
      <ToolQueryBar
        onRun={() => execute()}
        running={run.running}
        runLabel={t('redirect.follow')}
        runningLabel={t('redirect.following')}
        runIcon="Route"
      >
        <ToolField label={t('common.url')} grow>
          <ToolInput
            value={url}
            onChange={(v) => { setUrl(v); setUrlError(false); }}
            placeholder={t('http.exampleUrl')}
            error={urlError}
            autoFocus
          />
        </ToolField>
      </ToolQueryBar>
    </>
  );

  const advanced = (
    <ToolAdvanced toolId="redirect-chain" changed={changed} onReset={reset}>
      <ToolField label={t('redirect.maxHops')}>
        <ToolNumber value={options.maxHops} onChange={(v) => set('maxHops', v ?? DEFAULTS.maxHops)} min={1} max={30} />
      </ToolField>
      <ToolField label={t('common.method')}>
        <ToolSelect
          value={options.method}
          onChange={(v) => set('method', v)}
          options={[
            { label: 'GET', value: 'GET' },
            { label: 'HEAD', value: 'HEAD' }
          ]}
        />
      </ToolField>
      <ToolField label={t('redirect.timeoutHop')}>
        <ToolNumber value={options.timeout} onChange={(v) => set('timeout', v ?? DEFAULTS.timeout)} min={1} max={120} />
      </ToolField>
      <UserAgentField
        preset={options.uaPreset}
        custom={options.uaCustom}
        onPreset={(v) => set('uaPreset', v)}
        onCustom={(v) => set('uaCustom', v)}
      />
      <ToolSwitch
        checked={options.verifyTls}
        onChange={(v) => set('verifyTls', v)}
        label={t('common.verifyTls')}
        hint={t('common.verifyTlsFail')}
      />
      <HeadersEditor rows={options.headers} onChange={(rows) => set('headers', rows)} />
    </ToolAdvanced>
  );

  const actions = result ? (
    <>
      <CopyButton text={() => JSON.stringify(result, null, 2)} title={t('kit.copyJson')} />
      <Button variant="ghost" size="sm" iconOnly icon="Trash2" title={t('kit.clearResults')} onClick={() => run.reset()} />
    </>
  ) : null;

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setUrl(entry.params?.url || entry.target);
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => execute(entry.params)}
      actions={actions}
      query={query}
      advanced={advanced}
      run={run}
      runLabel={url.trim()}
    >
      {!result && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon="Route"
          title={t('redirect.emptyTitle')}
          description={t('redirect.emptyDesc')}
        />
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon={result.success ? 'CircleCheck' : 'TriangleAlert'}
            tone={result.success ? 'success' : 'warning'}
            title={hops.length === 1 ? t('redirect.hopOne', { count: hops.length }) : t('redirect.hops', { count: hops.length })}
            badges={[
              { label: result.success ? t('redirect.fullChain') : t('redirect.incomplete'), tone: result.success ? 'success' : 'warning' }
            ]}
            meta={totalTime != null ? t('redirect.total', { duration: formatDuration(totalTime) }) : null}
          />

          {!result.success && result.error ? (
            <ToolAlert tone="warning" title={t('redirect.interrupted')}>{result.error}</ToolAlert>
          ) : null}

          <ToolStatGrid
            items={[
              { label: t('redirect.hopsLabel'), value: hops.length },
              { label: t('redirect.redirects'), value: redirectCount, tone: redirectCount > 0 ? 'info' : undefined },
              { label: t('redirect.totalTime'), value: totalTime != null ? formatDuration(totalTime) : '—', tone: 'accent' },
              {
                label: t('redirect.finalStatus'),
                value: lastHop?.statusCode || '—',
                tone: lastHop?.statusCode ? statusTone(lastHop.statusCode) : undefined
              }
            ]}
          />

          <ToolSection title={t('redirect.chain')}>
            <ToolCard>
              <div className="nt-web-hops">
                {hops.map((hop, index) => {
                  const tone = hop.error ? 'danger' : statusTone(hop.statusCode);
                  const time = hopTime(hop);
                  return (
                    <div className={`nt-web-hop nt-web-tone--${tone}`} key={`${hop.url}-${index}`}>
                      <span className="nt-web-hop__idx">{index + 1}</span>
                      <div className="nt-web-hop__body">
                        <div className="nt-web-hop__line">
                          <Badge variant={badgeVariant(tone)}>{hop.statusCode || t('kit.error')}</Badge>
                          <span className="nt-web-hop__url">{hop.url}</span>
                        </div>
                        {hop.location ? (
                          <div className="nt-web-hop__loc">
                            <Icon name="ArrowRight" size={12} />
                            <span>{hop.location}</span>
                          </div>
                        ) : null}
                        {hop.error ? <span className="nt-tone--danger">{hop.error}</span> : null}
                      </div>
                      <span className="nt-web-hop__time">{time != null ? `${time} ms` : ''}</span>
                    </div>
                  );
                })}
              </div>
            </ToolCard>
          </ToolSection>

          {result.finalUrl ? (
            <ToolKeyValue rows={[{ label: t('redirect.finalDest'), value: result.finalUrl, mono: true, copy: true }]} />
          ) : null}
        </>
      ) : null}
    </ToolPage>
  );
};

export default RedirectChainPanel;
