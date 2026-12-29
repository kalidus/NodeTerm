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
  ToolSwitch,
  ToolSection,
  ToolCard,
  ToolResultHead,
  ToolAlert,
  ToolCode,
  ToolEmpty,
  ToolActions,
  useToolRun,
  useToolOptions
} from '../kit';
import {
  DEFAULT_RESOLVER_OPTIONS,
  ResolverFields,
  ViewsSlot,
  ValueLines,
  buildResolver,
  formatResolver,
  splitList
} from '../domain/shared';
import '../../../styles/components/network-tools-domain.css';

const DEFAULTS = {
  ...DEFAULT_RESOLVER_OPTIONS,
  checkMtaSts: false,
  checkBimi: false,
  checkTlsRpt: false
};

const COMMON_SELECTORS = ['default', 'google', 'selector1', 'selector2', 'k1', 's1', 'mail', 'dkim'];

const STATUS_META = {
  ok: { label: 'OK', variant: 'success', icon: 'CircleCheck' },
  warn: { labelKey: 'mail.warn', variant: 'warning', icon: 'TriangleAlert' },
  missing: { labelKey: 'mail.missing', variant: 'danger', icon: 'CircleX' },
  optional: { labelKey: 'mail.missing', variant: 'neutral', icon: 'CircleAlert' }
};

/* --------------------------- normalización de datos --------------------------- */

const toLines = (x) => {
  if (x == null) return [];
  if (typeof x === 'string') return x ? [x] : [];
  if (Array.isArray(x)) return x.flatMap(toLines);
  if (typeof x === 'object') {
    for (const key of ['records', 'txt', 'values', 'value', 'record']) {
      if (x[key] != null) return toLines(x[key]);
    }
    return [];
  }
  return [String(x)];
};

const pick = (obj, keys) => {
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return undefined;
};

const parseTags = (text) => {
  const tags = {};
  String(text || '').split(';').map((p) => p.trim()).filter(Boolean).forEach((part) => {
    const i = part.indexOf('=');
    if (i < 0) tags[part.toLowerCase()] = '';
    else tags[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  });
  return tags;
};

/** Sección opcional (MTA-STS, BIMI, TLS-RPT): admite string, array u objeto {txt/records, policy, error}. */
const normalizeSection = (data, top, prefix, t) => {
  const obj = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const policyRaw = obj.policy ?? obj.policyText ?? top[`${prefix}Policy`];
  let policy = '';
  let policyError = obj.policyError ?? top[`${prefix}PolicyError`] ?? null;
  if (typeof policyRaw === 'string') {
    policy = policyRaw;
  } else if (policyRaw && typeof policyRaw === 'object') {
    // Backend: policy = { url, success, error, raw, mode, mx[], maxAge }
    policy = policyRaw.raw ?? policyRaw.text ?? (policyRaw.success === false ? '' : JSON.stringify(policyRaw, null, 2));
    if (policyRaw.success === false && !policyError) policyError = policyRaw.error || t('mail.policyFailed');
  }
  return {
    values: toLines(data),
    policy,
    error: obj.error ?? obj.txtError ?? top[`${prefix}Error`] ?? null,
    policyError
  };
};

/** DKIM: un único selector (dkim = string[]) o varios (dkim = [{selector, records|values, error}]). */
const dkimEntries = (r) => {
  const d = r.dkim;
  if (Array.isArray(r.dkimResults) && r.dkimResults.length) {
    return r.dkimResults.map((item) => ({
      selector: item.selector ?? '',
      values: toLines(item.records),
      error: item.error ?? null
    }));
  }
  if (Array.isArray(d) && d.length && d.every((item) => item && typeof item === 'object' && !Array.isArray(item))) {
    return d.map((item) => ({
      selector: item.selector ?? item.name ?? '',
      values: toLines(item.records ?? item.values ?? item.txt ?? item.dkim ?? item.value),
      error: item.error ?? item.dkimError ?? null
    }));
  }
  if (r.dkimSelector) {
    return [{ selector: r.dkimSelector, values: toLines(d), error: r.dkimError ?? null }];
  }
  return [];
};

/* --------------------------------- evaluación --------------------------------- */

const evalMx = (r, t) => {
  const values = (r.mx || []).map((m) => `${m.priority ?? ''} ${m.value}`.trim());
  if (!values.length) return { status: 'missing', values, note: r.mxError || t('mail.mxNone') };
  if ((r.mx || []).every((m) => !m.value || m.value === '.')) {
    return { status: 'warn', values, note: t('mail.mxNull') };
  }
  return { status: 'ok', values, note: values.length === 1 ? t('mail.mxServers', { count: values.length }) : t('mail.mxServersPlural', { count: values.length }) };
};

const evalSpf = (r, t) => {
  const values = toLines(r.spf);
  if (!values.length) return { status: 'missing', values, note: r.txtError || t('mail.spfNone') };
  if (values.length > 1) return { status: 'warn', values, note: t('mail.spfMany') };
  const match = values[0].match(/(?:^|\s)([+\-~?]?)all\b/i);
  const qualifier = match ? (match[1] || '+') : null;
  if (qualifier === '-') return { status: 'ok', values, note: t('mail.spfReject') };
  if (qualifier === '~') return { status: 'ok', values, note: t('mail.spfSoft') };
  if (!match && /\bredirect=/i.test(values[0])) return { status: 'ok', values, note: t('mail.spfRedirect') };
  return { status: 'warn', values, note: qualifier ? t('mail.spfPermissive', { qualifier }) : t('mail.spfNoAll') };
};

const evalDmarc = (r, t) => {
  const values = toLines(r.dmarc);
  if (!values.length) return { status: 'missing', values, note: r.dmarcError || t('mail.dmarcNone') };
  const tags = parseTags(values[0]);
  const policy = (tags.p || '').toLowerCase();
  const reports = tags.rua ? t('mail.withReports') : t('mail.withoutReports');
  if (policy === 'reject' || policy === 'quarantine') return { status: 'ok', values, note: `p=${policy} · ${reports}` };
  if (policy === 'none') return { status: 'warn', values, note: t('mail.dmarcMonitor', { reports }) };
  return { status: 'warn', values, note: t('mail.dmarcInvalid') };
};

const evalDkim = (entry, t) => {
  const { selector, values, error } = entry;
  const base = { title: selector ? `DKIM · ${selector}` : 'DKIM', values };
  if (!values.length) {
    return { ...base, status: 'missing', note: error || t('mail.dkimNoTxt', { selector: selector || 'selector' }) };
  }
  const tags = parseTags(values.join(''));
  if ('p' in tags && tags.p === '') return { ...base, status: 'warn', note: t('mail.dkimRevoked') };
  if (!('p' in tags)) return { ...base, status: 'warn', note: t('mail.dkimNoKey') };
  return { ...base, status: 'ok', note: tags.k ? t('mail.dkimKey', { alg: tags.k.toUpperCase() }) : t('mail.dkimPresent') };
};

const evalMtaSts = (section, t) => {
  const { values, policy, error, policyError } = section;
  const txt = values.find((v) => /v=STSv1/i.test(v));
  if (!txt) return { status: 'optional', values, note: error || t('mail.mtaNone') };
  if (policyError || (!policy && error)) return { status: 'warn', values, policy, note: policyError || error || t('mail.mtaHttpsFailed') };
  if (!policy) return { status: 'warn', values, policy, note: t('mail.mtaUnchecked') };
  const mode = (policy.match(/^\s*mode:\s*(\S+)/im) || [])[1];
  return {
    status: mode && mode.toLowerCase() === 'enforce' ? 'ok' : 'warn',
    values,
    policy,
    note: mode ? t('mail.mtaPublishedMode', { mode }) : t('mail.mtaPublished')
  };
};

const evalBimi = (section, t) => {
  const txt = section.values.find((v) => /v=BIMI1/i.test(v));
  if (!txt) return { status: 'optional', values: section.values, note: section.error || t('mail.bimiNone') };
  const tags = parseTags(txt);
  if (!tags.l) return { status: 'warn', values: section.values, note: t('mail.bimiNoLogo') };
  return { status: 'ok', values: section.values, note: tags.a ? t('mail.bimiVmc') : t('mail.bimiNoVmc') };
};

const evalTlsRpt = (section, t) => {
  const txt = section.values.find((v) => /v=TLSRPTv1/i.test(v));
  if (!txt) return { status: 'optional', values: section.values, note: section.error || t('mail.tlsNone') };
  const tags = parseTags(txt);
  return tags.rua
    ? { status: 'ok', values: section.values, note: t('mail.tlsOk') }
    : { status: 'warn', values: section.values, note: t('mail.tlsNoRua') };
};

const buildCards = (r, t) => {
  const cards = [
    { id: 'mx', title: 'MX', icon: 'Server', ...evalMx(r, t) },
    { id: 'spf', title: 'SPF', icon: 'ShieldCheck', ...evalSpf(r, t) },
    { id: 'dmarc', title: 'DMARC', icon: 'Shield', ...evalDmarc(r, t) }
  ];
  dkimEntries(r).forEach((entry, i) => cards.push({ id: `dkim-${i}`, icon: 'KeyRound', ...evalDkim(entry, t) }));
  const mta = pick(r, ['mtaSts', 'mta_sts', 'mtasts']);
  if (mta !== undefined) cards.push({ id: 'mta-sts', title: 'MTA-STS', icon: 'Lock', ...evalMtaSts(normalizeSection(mta, r, 'mtaSts', t), t) });
  const bimi = pick(r, ['bimi']);
  if (bimi !== undefined) cards.push({ id: 'bimi', title: 'BIMI', icon: 'Image', ...evalBimi(normalizeSection(bimi, r, 'bimi', t), t) });
  const tls = pick(r, ['tlsRpt', 'tlsrpt', 'tls_rpt']);
  if (tls !== undefined) cards.push({ id: 'tls-rpt', title: 'TLS-RPT', icon: 'FileText', ...evalTlsRpt(normalizeSection(tls, r, 'tlsRpt', t), t) });
  return cards;
};

/* ----------------------------------- panel ----------------------------------- */

const MailDnsPanel = ({ isMobile = false, views }) => {
  const { t, locale } = useTranslation('tools');
  const tool = findToolMetadata('mail-dns');
  const history = useNetworkToolHistory('mail-dns');
  const run = useToolRun({ tool: 'mail-dns', channel: 'network-tools:mail-dns', history });
  const { options, set, reset, changed } = useToolOptions('mail-dns', DEFAULTS);
  const [domain, setDomain] = useState('');
  const [selector, setSelector] = useState('');
  const [formError, setFormError] = useState(null);

  const addSelector = (name) => {
    const current = splitList(selector);
    if (!current.includes(name)) setSelector([...current, name].join(', '));
  };

  const execute = async (overrides) => {
    const target = String(overrides?.domain ?? domain).trim();
    const selectors = splitList(overrides?.selector ?? selector).join(',');
    if (overrides?.domain != null) setDomain(target);
    if (overrides?.selector != null) setSelector(splitList(overrides.selector).join(', '));
    if (!target) {
      setFormError(t('common.needDomain'));
      return;
    }
    setFormError(null);

    const fromHistory = overrides && 'resolver' in overrides;
    const flag = (key) => (fromHistory ? !!overrides[key] : !!options[key]);
    const resolver = fromHistory ? (overrides.resolver || undefined) : buildResolver(options);
    const payload = { domain: target };
    if (selectors) payload.selector = selectors;
    if (flag('checkMtaSts')) payload.checkMtaSts = true;
    if (flag('checkBimi')) payload.checkBimi = true;
    if (flag('checkTlsRpt')) payload.checkTlsRpt = true;
    if (resolver) payload.resolver = resolver;

    await run.execute(payload, {
      target,
      historyParams: {
        domain: target,
        selector: selectors,
        checkMtaSts: !!payload.checkMtaSts,
        checkBimi: !!payload.checkBimi,
        checkTlsRpt: !!payload.checkTlsRpt,
        resolver: resolver || ''
      },
      summary: (r) => [
        r.mx?.length ? `${r.mx.length} MX` : t('mail.noMx'),
        r.spf?.length ? 'SPF' : t('mail.noSpf'),
        r.dmarc?.length ? 'DMARC' : t('mail.noDmarc')
      ].join(' · ')
    });
  };

  const result = run.result;
  const cards = useMemo(() => (result ? buildCards(result, t) : []), [result, t, locale]);
  const counts = useMemo(() => ({
    ok: cards.filter((c) => c.status === 'ok').length,
    warn: cards.filter((c) => c.status === 'warn').length,
    missing: cards.filter((c) => c.status === 'missing').length
  }), [cards]);
  const selectorsInUse = splitList(selector);

  const query = (
    <ToolQueryBar onRun={() => execute()} running={run.running} runLabel={t('kit.query')} runningLabel={t('kit.querying')} runIcon="Mail">
      <ViewsSlot views={views} />
      <ToolField label={t('common.domain')} grow>
        <ToolInput
          value={domain}
          onChange={(v) => { setDomain(v); setFormError(null); }}
          placeholder={t('common.exampleDomain')}
          error={!!formError}
          autoFocus
        />
      </ToolField>
      <ToolField label={t('mail.selectors')} hint={t('mail.selectorsHint')} grow>
        <ToolInput
          mono
          value={selector}
          onChange={setSelector}
          placeholder="default, google, selector1"
        />
      </ToolField>
    </ToolQueryBar>
  );

  const advanced = (
    <ToolAdvanced toolId="mail-dns" changed={changed} onReset={reset}>
      <ToolSwitch
        checked={options.checkMtaSts}
        onChange={(v) => set('checkMtaSts', v)}
        label={t('mail.checkMtaSts')}
        hint={t('mail.mtaStsHint')}
      />
      <ToolSwitch
        checked={options.checkBimi}
        onChange={(v) => set('checkBimi', v)}
        label={t('mail.checkBimi')}
        hint="default._bimi"
      />
      <ToolSwitch
        checked={options.checkTlsRpt}
        onChange={(v) => set('checkTlsRpt', v)}
        label={t('mail.checkTlsRpt')}
        hint="_smtp._tls"
      />
      <ResolverFields options={options} set={set} hint={t('common.emptyResolver')} />
      <div className="nt-adv__full nt-domain-presets">
        <span className="nt-field__label">{t('mail.commonSelectors')}</span>
        {COMMON_SELECTORS.map((name) => (
          <Button
            key={name}
            variant="ghost"
            size="sm"
            icon={selectorsInUse.includes(name) ? 'Check' : 'Plus'}
            disabled={selectorsInUse.includes(name)}
            onClick={() => addSelector(name)}
          >
            {name}
          </Button>
        ))}
      </div>
    </ToolAdvanced>
  );

  const renderCard = (card) => {
    const meta = STATUS_META[card.status] || STATUS_META.optional;
    const label = meta.labelKey ? t(meta.labelKey) : meta.label;
    return (
      <ToolCard key={card.id} className={`nt-domain-item nt-domain-item--${card.status === 'optional' ? 'none' : card.status}`}>
        <div className="nt-domain-card__head">
          <Icon name={card.icon} size={15} className="nt-tone--muted" />
          <span className="nt-domain-card__title">{card.title}</span>
          <Badge variant={meta.variant} icon={meta.icon}>{label}</Badge>
        </div>
        {card.values && card.values.length ? <ValueLines lines={card.values.map((text) => ({ text }))} /> : null}
        {card.note ? <div className="nt-domain-note">{card.note}</div> : null}
        {card.policy ? <ToolCode maxHeight="160px">{card.policy}</ToolCode> : null}
      </ToolCard>
    );
  };

  return (
    <ToolPage
      tool={tool}
      isMobile={isMobile}
      history={history}
      onViewHistory={(entry) => {
        setDomain(entry.params?.domain || '');
        setSelector(splitList(entry.params?.selector).join(', '));
        setFormError(null);
        run.reset();
        run.setResult(entry.result || null);
      }}
      onRerunHistory={(entry) => execute(entry.params)}
      actions={result ? <ToolActions data={result} onClear={run.reset} /> : null}
      query={query}
      advanced={advanced}
      run={run}
      runLabel={domain.trim()}
      error={formError}
    >
      {!result && !run.running && run.status !== 'error' ? (
        <ToolEmpty
          icon="Mail"
          title={t('mail.emptyTitle')}
          description={t('mail.emptyDesc')}
        />
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon="Mail"
            title={result.domain}
            meta={result.resolver ? t('mail.resolverMeta', { resolver: formatResolver(result.resolver) }) : null}
            badges={[
              counts.ok ? { label: counts.ok === 1 ? t('mail.okCount', { count: counts.ok }) : t('mail.okCountPlural', { count: counts.ok }), tone: 'success' } : null,
              counts.warn ? { label: counts.warn === 1 ? t('mail.warnCount', { count: counts.warn }) : t('mail.warnCountPlural', { count: counts.warn }), tone: 'warning' } : null,
              counts.missing ? { label: counts.missing === 1 ? t('mail.missingCount', { count: counts.missing }) : t('mail.missingCountPlural', { count: counts.missing }), tone: 'danger' } : null
            ]}
          />
          <ToolSection title={t('mail.domainStatus')}>
            <div className="nt-domain-grid">{cards.map(renderCard)}</div>
          </ToolSection>
          {dkimEntries(result).length === 0 ? (
            <ToolAlert tone="info">
              {t('mail.dkimSkipped')}
            </ToolAlert>
          ) : null}
        </>
      ) : null}
    </ToolPage>
  );
};

export default MailDnsPanel;
