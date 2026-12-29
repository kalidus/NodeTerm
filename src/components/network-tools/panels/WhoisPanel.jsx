import React, { useMemo, useState } from 'react';
import { findToolMetadata } from '../toolRegistry';
import { useNetworkToolHistory } from '../../../hooks/useNetworkToolHistory';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import {
  ToolPage,
  ToolQueryBar,
  ToolAdvanced,
  ToolField,
  ToolInput,
  ToolSwitch,
  ToolSegmented,
  ToolSection,
  ToolResultHead,
  ToolStatGrid,
  ToolKeyValue,
  ToolCode,
  ToolEmpty,
  ToolActions,
  CopyButton,
  useToolRun,
  useToolOptions
} from '../kit';
import { ViewsSlot } from '../domain/shared';
import '../../../styles/components/network-tools-domain.css';

const DEFAULTS = {
  server: '',
  followReferral: true
};

const FIELD_LABEL_KEYS = {
  registrar: null,
  registrantName: 'whois.registrant',
  registrantOrg: 'whois.registrantOrg',
  creationDate: 'whois.created',
  expirationDate: 'whois.expires',
  updatedDate: 'whois.updated',
  nameServers: 'whois.nameServers',
  status: 'common.status'
};

const KNOWN_ORDER = ['registrar', 'registrantName', 'registrantOrg', 'creationDate', 'updatedDate', 'expirationDate', 'nameServers', 'status'];

const daysUntil = (value) => {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  return Math.round((time - Date.now()) / 86400000);
};

const expirationInfo = (value, t) => {
  const days = daysUntil(value);
  if (days == null) return { tone: undefined, hint: null };
  if (days < 0) return { tone: 'danger', hint: t('whois.expiredAgo', { days: Math.abs(days) }) };
  if (days <= 30) return { tone: 'warning', hint: t('whois.expiresIn', { days }) };
  return { tone: 'success', hint: t('whois.daysLeft', { days }) };
};

const WhoisPanel = ({ isMobile = false, views }) => {
  const { t, locale } = useTranslation('tools');
  const tool = findToolMetadata('whois');
  const history = useNetworkToolHistory('whois');
  const run = useToolRun({ tool: 'whois', channel: 'network-tools:whois', history });
  const { options, set, reset, changed } = useToolOptions('whois', DEFAULTS);
  const [domain, setDomain] = useState('');
  const [outputView, setOutputView] = useState('parsed');
  const [formError, setFormError] = useState(null);

  const OUTPUT_VIEWS = useMemo(() => [
    { id: 'parsed', label: t('whois.parsed'), icon: 'ListChecks' },
    { id: 'raw', label: t('whois.raw'), icon: 'FileText' }
  ], [t, locale]);

  const execute = async (overrides) => {
    const target = String(overrides?.domain ?? domain).trim();
    if (overrides?.domain != null) setDomain(target);
    if (!target) {
      setFormError(t('whois.needTarget'));
      return;
    }
    setFormError(null);

    const fromHistory = overrides && 'server' in overrides;
    const server = String(fromHistory ? overrides.server : options.server).trim();
    const followReferral = fromHistory && 'followReferral' in overrides ? !!overrides.followReferral : options.followReferral !== false;
    const payload = { domain: target, followReferral };
    if (server) payload.server = server;

    await run.execute(payload, {
      target,
      historyParams: { domain: target, server, followReferral },
      summary: (r) => r.parsed?.registrar || r.registrar || 'WHOIS'
    });
  };

  const result = run.result;
  const parsed = result?.parsed && typeof result.parsed === 'object' ? result.parsed : {};
  const parsedKeys = useMemo(() => {
    const keys = Object.keys(parsed).filter((k) => parsed[k] != null && parsed[k] !== '' && !(Array.isArray(parsed[k]) && !parsed[k].length));
    return [...KNOWN_ORDER.filter((k) => keys.includes(k)), ...keys.filter((k) => !KNOWN_ORDER.includes(k))];
  }, [parsed]);
  const hasParsed = parsedKeys.length > 0;
  const shownView = hasParsed ? outputView : 'raw';

  const fieldLabel = (key) => {
    if (key === 'registrar') return 'Registrar';
    const labelKey = FIELD_LABEL_KEYS[key];
    return labelKey ? t(labelKey) : key;
  };

  const query = (
    <ToolQueryBar onRun={() => execute()} running={run.running} runLabel={t('kit.search')} runningLabel={t('kit.querying')} runIcon="Search">
      <ViewsSlot views={views} />
      <ToolField label={t('whois.domainIp')} grow>
        <ToolInput
          value={domain}
          onChange={(v) => { setDomain(v); setFormError(null); }}
          placeholder={t('common.exampleHostIp')}
          error={!!formError}
          autoFocus
        />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="whois" changed={changed} onReset={reset}>
      <ToolField label={t('whois.server')} hint={t('whois.serverHint')}>
        <ToolInput
          mono
          value={options.server}
          onChange={(v) => set('server', v)}
          placeholder="whois.verisign-grs.com"
        />
      </ToolField>
      <ToolSwitch
        checked={options.followReferral}
        onChange={(v) => set('followReferral', v)}
        label={t('whois.follow')}
        hint={t('whois.followHint')}
      />
    </ToolAdvanced>
  );

  const renderParsed = () => {
    const rows = parsedKeys.map((key) => {
      const value = parsed[key];
      const label = fieldLabel(key);
      if (Array.isArray(value)) {
        return {
          label,
          value: (
            <span className="nt-domain-lines">
              {value.map((item, i) => <span className="nt-domain-line__text" key={`${item}-${i}`}>{String(item)}</span>)}
            </span>
          ),
          copy: value.join('\n')
        };
      }
      return {
        label,
        value: typeof value === 'object' ? JSON.stringify(value) : String(value),
        mono: key.toLowerCase().includes('date'),
        copy: true
      };
    });
    return <ToolKeyValue rows={rows} />;
  };

  const exp = hasParsed ? expirationInfo(parsed.expirationDate, t) : { tone: undefined, hint: null };
  const nameServers = Array.isArray(parsed.nameServers) ? parsed.nameServers : [];
  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setDomain(entry.params?.domain || entry.target);
        setFormError(null);
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => execute(entry.params)}
      actions={result ? (
        <ToolActions
          data={result}
          onClear={run.reset}
          extra={result.rawData ? <CopyButton text={result.rawData} title={t('whois.copyRaw')} /> : null}
        />
      ) : null}
      query={query}
      advanced={advanced}
      run={run}
      runLabel={domain.trim()}
      error={formError}
    >
      {!result && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon="FileSearch"
          title={t('whois.emptyTitle')}
          description={t('whois.emptyDesc')}
        />
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon="FileSearch"
            tone="success"
            title={result.domain}
            badges={[
              parsed.registrar ? { label: parsed.registrar, tone: 'accent' } : null,
              result.server ? { label: result.server } : null
            ]}
          />
          {hasParsed ? (
            <ToolStatGrid
              items={[
                { label: 'Registrar', value: parsed.registrar },
                { label: t('whois.createdShort'), value: parsed.creationDate },
                { label: t('whois.expiresShort'), value: parsed.expirationDate, tone: exp.tone, hint: exp.hint },
                { label: t('whois.nameServers'), value: nameServers.length || null }
              ]}
            />
          ) : null}

          <ToolSection
            title={shownView === 'raw' ? t('whois.rawTitle') : t('whois.parsedTitle')}
            actions={hasParsed ? <ToolSegmented items={OUTPUT_VIEWS} value={shownView} onChange={setOutputView} /> : null}
          >
            {shownView === 'raw' ? (
              result.rawData
                ? <ToolCode maxHeight="480px">{result.rawData}</ToolCode>
                : <ToolEmpty icon="FileText" title={t('whois.noRaw')} description={t('whois.noRawDesc')} />
            ) : renderParsed()}
          </ToolSection>
        </>
      ) : null}
    </ToolPage>
  );
};

export default WhoisPanel;
