import React, { useMemo, useState } from 'react';
import Badge from '../../ui/Badge';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import { findToolMetadata } from '../toolRegistry';
import { useNetworkToolHistory } from '../../../hooks/useNetworkToolHistory';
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
  warn: { label: 'Aviso', variant: 'warning', icon: 'TriangleAlert' },
  missing: { label: 'Falta', variant: 'danger', icon: 'CircleX' },
  optional: { label: 'Falta', variant: 'neutral', icon: 'CircleAlert' }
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
const normalizeSection = (data, top, prefix) => {
  const obj = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const policyRaw = obj.policy ?? obj.policyText ?? top[`${prefix}Policy`];
  let policy = '';
  let policyError = obj.policyError ?? top[`${prefix}PolicyError`] ?? null;
  if (typeof policyRaw === 'string') {
    policy = policyRaw;
  } else if (policyRaw && typeof policyRaw === 'object') {
    // Backend: policy = { url, success, error, raw, mode, mx[], maxAge }
    policy = policyRaw.raw ?? policyRaw.text ?? (policyRaw.success === false ? '' : JSON.stringify(policyRaw, null, 2));
    if (policyRaw.success === false && !policyError) policyError = policyRaw.error || 'No se pudo obtener la política';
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

const evalMx = (r) => {
  const values = (r.mx || []).map((m) => `${m.priority ?? ''} ${m.value}`.trim());
  if (!values.length) return { status: 'missing', values, note: r.mxError || 'Sin registros MX: el dominio no recibe correo.' };
  if ((r.mx || []).every((m) => !m.value || m.value === '.')) {
    return { status: 'warn', values, note: 'MX nulo: el dominio declara que no recibe correo.' };
  }
  return { status: 'ok', values, note: `${values.length} servidor${values.length === 1 ? '' : 'es'} de correo` };
};

const evalSpf = (r) => {
  const values = toLines(r.spf);
  if (!values.length) return { status: 'missing', values, note: r.txtError || 'Sin registro SPF.' };
  if (values.length > 1) return { status: 'warn', values, note: 'Hay varios registros SPF: no es válido (RFC 7208).' };
  const match = values[0].match(/(?:^|\s)([+\-~?]?)all\b/i);
  const qualifier = match ? (match[1] || '+') : null;
  if (qualifier === '-') return { status: 'ok', values, note: '-all: rechaza remitentes no autorizados.' };
  if (qualifier === '~') return { status: 'ok', values, note: '~all: softfail para remitentes no autorizados.' };
  if (!match && /\bredirect=/i.test(values[0])) return { status: 'ok', values, note: 'Delega en otro dominio con redirect=.' };
  return { status: 'warn', values, note: qualifier ? `${qualifier}all es demasiado permisivo.` : 'No termina en un mecanismo "all".' };
};

const evalDmarc = (r) => {
  const values = toLines(r.dmarc);
  if (!values.length) return { status: 'missing', values, note: r.dmarcError || 'Sin registro DMARC.' };
  const tags = parseTags(values[0]);
  const policy = (tags.p || '').toLowerCase();
  const reports = tags.rua ? 'con informes (rua)' : 'sin informes (rua)';
  if (policy === 'reject' || policy === 'quarantine') return { status: 'ok', values, note: `p=${policy} · ${reports}` };
  if (policy === 'none') return { status: 'warn', values, note: `p=none: solo monitoriza · ${reports}` };
  return { status: 'warn', values, note: 'Política "p" ausente o no válida.' };
};

const evalDkim = (entry) => {
  const { selector, values, error } = entry;
  const base = { title: selector ? `DKIM · ${selector}` : 'DKIM', values };
  if (!values.length) {
    return { ...base, status: 'missing', note: error || `Sin TXT en ${selector || 'selector'}._domainkey.` };
  }
  const tags = parseTags(values.join(''));
  if ('p' in tags && tags.p === '') return { ...base, status: 'warn', note: 'Clave pública vacía (p=): clave revocada.' };
  if (!('p' in tags)) return { ...base, status: 'warn', note: 'El registro no contiene clave pública (p=).' };
  return { ...base, status: 'ok', note: tags.k ? `Clave ${tags.k.toUpperCase()}` : 'Clave pública presente.' };
};

const evalMtaSts = (section) => {
  const { values, policy, error, policyError } = section;
  const txt = values.find((v) => /v=STSv1/i.test(v));
  if (!txt) return { status: 'optional', values, note: error || 'Sin registro _mta-sts.' };
  if (policyError || (!policy && error)) return { status: 'warn', values, policy, note: policyError || error || 'No se pudo obtener la política HTTPS.' };
  if (!policy) return { status: 'warn', values, policy, note: 'Registro TXT presente, política no comprobada.' };
  const mode = (policy.match(/^\s*mode:\s*(\S+)/im) || [])[1];
  return {
    status: mode && mode.toLowerCase() === 'enforce' ? 'ok' : 'warn',
    values,
    policy,
    note: mode ? `Política publicada · mode: ${mode}` : 'Política publicada.'
  };
};

const evalBimi = (section) => {
  const txt = section.values.find((v) => /v=BIMI1/i.test(v));
  if (!txt) return { status: 'optional', values: section.values, note: section.error || 'Sin registro BIMI.' };
  const tags = parseTags(txt);
  if (!tags.l) return { status: 'warn', values: section.values, note: 'Falta el logotipo (l=).' };
  return { status: 'ok', values: section.values, note: tags.a ? 'Logotipo y certificado (VMC) declarados.' : 'Logotipo declarado, sin certificado VMC.' };
};

const evalTlsRpt = (section) => {
  const txt = section.values.find((v) => /v=TLSRPTv1/i.test(v));
  if (!txt) return { status: 'optional', values: section.values, note: section.error || 'Sin registro TLS-RPT.' };
  const tags = parseTags(txt);
  return tags.rua
    ? { status: 'ok', values: section.values, note: 'Informes TLS configurados.' }
    : { status: 'warn', values: section.values, note: 'Falta el destino de informes (rua=).' };
};

const buildCards = (r) => {
  const cards = [
    { id: 'mx', title: 'MX', icon: 'Server', ...evalMx(r) },
    { id: 'spf', title: 'SPF', icon: 'ShieldCheck', ...evalSpf(r) },
    { id: 'dmarc', title: 'DMARC', icon: 'Shield', ...evalDmarc(r) }
  ];
  dkimEntries(r).forEach((entry, i) => cards.push({ id: `dkim-${i}`, icon: 'KeyRound', ...evalDkim(entry) }));
  const mta = pick(r, ['mtaSts', 'mta_sts', 'mtasts']);
  if (mta !== undefined) cards.push({ id: 'mta-sts', title: 'MTA-STS', icon: 'Lock', ...evalMtaSts(normalizeSection(mta, r, 'mtaSts')) });
  const bimi = pick(r, ['bimi']);
  if (bimi !== undefined) cards.push({ id: 'bimi', title: 'BIMI', icon: 'Image', ...evalBimi(normalizeSection(bimi, r, 'bimi')) });
  const tls = pick(r, ['tlsRpt', 'tlsrpt', 'tls_rpt']);
  if (tls !== undefined) cards.push({ id: 'tls-rpt', title: 'TLS-RPT', icon: 'FileText', ...evalTlsRpt(normalizeSection(tls, r, 'tlsRpt')) });
  return cards;
};

/* ----------------------------------- panel ----------------------------------- */

const MailDnsPanel = ({ isMobile = false, views }) => {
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
      setFormError('Introduce un dominio.');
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
        r.mx?.length ? `${r.mx.length} MX` : 'sin MX',
        r.spf?.length ? 'SPF' : 'sin SPF',
        r.dmarc?.length ? 'DMARC' : 'sin DMARC'
      ].join(' · ')
    });
  };

  const result = run.result;
  const cards = useMemo(() => (result ? buildCards(result) : []), [result]);
  const counts = useMemo(() => ({
    ok: cards.filter((c) => c.status === 'ok').length,
    warn: cards.filter((c) => c.status === 'warn').length,
    missing: cards.filter((c) => c.status === 'missing').length
  }), [cards]);
  const selectorsInUse = splitList(selector);

  const query = (
    <ToolQueryBar onRun={() => execute()} running={run.running} runLabel="Consultar" runningLabel="Consultando…" runIcon="Mail">
      <ViewsSlot views={views} />
      <ToolField label="Dominio" grow>
        <ToolInput
          value={domain}
          onChange={(v) => { setDomain(v); setFormError(null); }}
          placeholder="ejemplo.com"
          error={!!formError}
          autoFocus
        />
      </ToolField>
      <ToolField label="Selectores DKIM" hint="Opcional · separados por coma" grow>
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
        label="Comprobar MTA-STS"
        hint="TXT _mta-sts y política HTTPS"
      />
      <ToolSwitch
        checked={options.checkBimi}
        onChange={(v) => set('checkBimi', v)}
        label="Comprobar BIMI"
        hint="default._bimi"
      />
      <ToolSwitch
        checked={options.checkTlsRpt}
        onChange={(v) => set('checkTlsRpt', v)}
        label="Comprobar TLS-RPT"
        hint="_smtp._tls"
      />
      <ResolverFields options={options} set={set} hint="Vacío = resolver del sistema" />
      <div className="nt-adv__full nt-domain-presets">
        <span className="nt-field__label">Selectores DKIM comunes</span>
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
    return (
      <ToolCard key={card.id} className={`nt-domain-item nt-domain-item--${card.status === 'optional' ? 'none' : card.status}`}>
        <div className="nt-domain-card__head">
          <Icon name={card.icon} size={15} className="nt-tone--muted" />
          <span className="nt-domain-card__title">{card.title}</span>
          <Badge variant={meta.variant} icon={meta.icon}>{meta.label}</Badge>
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
          title="Revisa la configuración de correo"
          description="Muestra MX, SPF y DMARC, y DKIM si indicas uno o varios selectores. En opciones avanzadas puedes comprobar también MTA-STS, BIMI y TLS-RPT."
        />
      ) : null}

      {result ? (
        <>
          <ToolResultHead
            icon="Mail"
            title={result.domain}
            meta={result.resolver ? `Resolver: ${formatResolver(result.resolver)}` : null}
            badges={[
              counts.ok ? { label: `${counts.ok} correcto${counts.ok === 1 ? '' : 's'}`, tone: 'success' } : null,
              counts.warn ? { label: `${counts.warn} aviso${counts.warn === 1 ? '' : 's'}`, tone: 'warning' } : null,
              counts.missing ? { label: `${counts.missing} falta${counts.missing === 1 ? '' : 'n'}`, tone: 'danger' } : null
            ]}
          />
          <ToolSection title="Estado del dominio">
            <div className="nt-domain-grid">{cards.map(renderCard)}</div>
          </ToolSection>
          {dkimEntries(result).length === 0 ? (
            <ToolAlert tone="info">
              No se ha comprobado DKIM: indica uno o varios selectores en la barra de consulta (p. ej. «default» o «google»).
            </ToolAlert>
          ) : null}
        </>
      ) : null}
    </ToolPage>
  );
};

export default MailDnsPanel;
