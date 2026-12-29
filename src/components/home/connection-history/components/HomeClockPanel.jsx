import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../../../../styles/components/home-clock.css';
import {
  clockFromIso,
  dayOfYear,
  daysInYear,
  formatClockTime,
  formatLongDate,
  formatUpdatedAgo,
  formatVisibility,
  formatWeekday,
  greetingForHour,
  hourLabel,
  isoWeekNumber,
  loadClockConfig,
  moonPhase,
  normalizeClockConfig,
  parseTimezoneList,
  roundMetric,
  saveClockConfig,
  tempSuffix,
  timezoneLabel,
  weatherCodeInfo,
  upcomingHourly,
  hourlyForDate,
  weekdayShortFromDate,
  wantsWeather,
  windDirectionLabel,
  windSuffix,
  zoneShortName
} from '../../../../utils/homeClock';
import { fetchHomeWeather } from '../../../../services/HomeClockWeatherService';
import HomeWeatherIcon from './HomeWeatherIcon';
import { weatherVisualKind } from '../../../../utils/homeClockWeatherIcons';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';
import { translateOr } from '../../../../i18n/translate';
import i18n from '../../../../i18n';

function dateFromDailyKey(dateStr) {
  const parts = String(dateStr || '').split('-');
  if (parts.length >= 3) {
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function buildNowDetailLines(ctx) {
  const {
    current, today, unit, windUnit, moon, weather, now, config
  } = ctx;
  const lines = [];
  if (!current) return lines;

  if (roundMetric(current.temperature) != null) {
    lines.push({ k: translateOr('home.clock.temperature', 'Temperatura'), v: `${roundMetric(current.temperature)} ${unit}` });
  }
  if (roundMetric(current.feelsLike) != null) {
    lines.push({ k: translateOr('home.clock.feelsLike', 'Sensacion'), v: `${roundMetric(current.feelsLike)} ${unit}` });
  }
  if (today && roundMetric(today.min) != null && roundMetric(today.max) != null) {
    lines.push({ k: translateOr('home.clock.minMaxToday', 'Min / max hoy'), v: `${roundMetric(today.min)} / ${roundMetric(today.max)} ${unit}` });
  }
  if (roundMetric(current.humidity) != null) {
    lines.push({ k: translateOr('home.clock.humidity', 'Humedad'), v: `${roundMetric(current.humidity)}%` });
  }
  if (roundMetric(current.windSpeed) != null) {
    const dir = windDirectionLabel(current.windDirection);
    lines.push({
      k: translateOr('home.clock.wind', 'Viento'),
      v: `${roundMetric(current.windSpeed)} ${windUnit}${dir ? ` ${dir}` : ''}`
    });
  }
  if (roundMetric(current.pressure) != null) {
    lines.push({ k: translateOr('home.clock.pressure', 'Presion'), v: `${roundMetric(current.pressure)} hPa` });
  }
  const vis = formatVisibility(current.visibility);
  if (vis) lines.push({ k: translateOr('home.clock.visibility', 'Visibilidad'), v: vis });
  if (roundMetric(current.precip) != null) {
    lines.push({ k: translateOr('home.clock.precipChance', 'Prob. lluvia'), v: `${roundMetric(current.precip)}%` });
  }
  if (today && Number.isFinite(Number(today.uv))) {
    lines.push({ k: translateOr('home.clock.uvMax', 'UV max'), v: Number(today.uv).toFixed(1) });
  }
  if (today && (today.sunrise || today.sunset)) {
    const rise = clockFromIso(today.sunrise);
    const set = clockFromIso(today.sunset);
    if (rise || set) lines.push({ k: translateOr('home.clock.sun', 'Sol'), v: `${rise || '--'} / ${set || '--'}` });
  }
  if (config.showMoon && moon && moon.name) {
    lines.push({ k: translateOr('home.clock.moon', 'Luna'), v: moon.name });
  }
  if (config.showUpdated && weather && weather.fetchedAt) {
    lines.push({ k: translateOr('home.clock.updated', 'Actualizado'), v: formatUpdatedAgo(weather.fetchedAt, now) });
  }
  return lines;
}

function hourBarPercent(value, min, max) {
  const v = Number(value);
  const lo = Number(min);
  const hi = Number(max);
  if (!Number.isFinite(v)) return 0;
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return 70;
  const pct = ((v - lo) / (hi - lo)) * 100;
  return Math.round(Math.max(12, Math.min(100, pct)));
}

function buildDayDetailLines(row, unit) {
  const lines = [];
  const info = weatherCodeInfo(row.code, true);
  lines.push({ k: translateOr('home.clock.condition', 'Condicion'), v: info.label });
  if (roundMetric(row.max) != null && roundMetric(row.min) != null) {
    lines.push({ k: translateOr('home.clock.maxMin', 'Max / min'), v: `${roundMetric(row.max)} / ${roundMetric(row.min)} ${unit}` });
  }
  if (roundMetric(row.precip) != null) {
    lines.push({ k: translateOr('home.clock.precipChance', 'Prob. lluvia'), v: `${roundMetric(row.precip)}%` });
  }
  if (Number.isFinite(Number(row.uv))) {
    lines.push({ k: translateOr('home.clock.uvMax', 'UV max'), v: Number(row.uv).toFixed(1) });
  }
  if (row.sunrise || row.sunset) {
    const rise = clockFromIso(row.sunrise);
    const set = clockFromIso(row.sunset);
    if (rise || set) lines.push({ k: translateOr('home.clock.sun', 'Sol'), v: `${rise || '--'} / ${set || '--'}` });
  }
  return lines;
}

const TOGGLE_GROUPS = [
  {
    id: 'reloj',
    labelKey: 'clock.groupClock',
    items: [
      { key: 'showTime', labelKey: 'clock.hour' },
      { key: 'showSeconds', labelKey: 'clock.seconds' },
      { key: 'hour12', labelKey: 'clock.hour12' },
      { key: 'showGreeting', labelKey: 'clock.greeting' },
      { key: 'showTimezone', labelKey: 'clock.timezone' }
    ]
  },
  {
    id: 'fecha',
    labelKey: 'clock.groupDate',
    items: [
      { key: 'showLongDate', labelKey: 'clock.longDate' },
      { key: 'showWeekday', labelKey: 'clock.weekday' },
      { key: 'showIsoWeek', labelKey: 'clock.isoWeek' },
      { key: 'showDayOfYear', labelKey: 'clock.dayOfYear' }
    ]
  },
  {
    id: 'clima',
    labelKey: 'clock.groupWeather',
    items: [
      { key: 'showCity', labelKey: 'clock.city' },
      { key: 'showCondition', labelKey: 'clock.condition' },
      { key: 'showTemperature', labelKey: 'clock.temperature' },
      { key: 'showFeelsLike', labelKey: 'clock.feelsLikeLong' },
      { key: 'showMinMax', labelKey: 'clock.minMax' },
      { key: 'showHumidity', labelKey: 'clock.humidity' },
      { key: 'showWind', labelKey: 'clock.wind' },
      { key: 'showPressure', labelKey: 'clock.pressure' },
      { key: 'showUv', labelKey: 'clock.uvIndex' },
      { key: 'showVisibility', labelKey: 'clock.visibility' },
      { key: 'showPrecip', labelKey: 'clock.precipLong' },
      { key: 'showSun', labelKey: 'clock.sunriseSunset' },
      { key: 'showMoon', labelKey: 'clock.moonPhase' },
      { key: 'showUpdated', labelKey: 'clock.lastUpdate' }
    ]
  },
  {
    id: 'prevision',
    labelKey: 'clock.groupForecast',
    items: [
      { key: 'showHourly', labelKey: 'clock.next12Hours' },
      { key: 'showDaily', labelKey: 'clock.nextDays' }
    ]
  }
];

export const HomeClockPanel = () => {
  const { t } = useTranslation('home');
  const rootRef = useRef(null);
  const hourStripRef = useRef(null);
  const [now, setNow] = useState(() => new Date());
  const [config, setConfig] = useState(() => loadClockConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cityDraft, setCityDraft] = useState(() => loadClockConfig().city);
  const [zonesDraft, setZonesDraft] = useState(() => loadClockConfig().extraTimezones.join(', '));
  const [weather, setWeather] = useState(null);
  const [weatherError, setWeatherError] = useState('');
  const [loading, setLoading] = useState(false);
  const [overlayDetailKey, setOverlayDetailKey] = useState(null);
  const configRef = useRef(config);
  configRef.current = config;
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const updateConfig = useCallback((patch) => {
    setConfig((prev) => saveClockConfig(normalizeClockConfig({ ...prev, ...patch })));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (cityDraft.trim() !== config.city) {
        updateConfig({ city: cityDraft });
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [cityDraft, config.city, updateConfig]);

  const weatherSig = [
    config.city,
    config.useIpLocation ? '1' : '0',
    config.tempUnit,
    config.windUnit,
    String(config.refreshMinutes),
    wantsWeather(config) ? '1' : '0'
  ].join('|');

  useEffect(() => {
    const current = configRef.current;
    if (!wantsWeather(current)) {
      setLoading(false);
      setWeatherError('');
      return undefined;
    }
    if (!current.city && !current.useIpLocation) {
      setWeather(null);
      setWeatherError('');
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    const run = async () => {
      const cfg = configRef.current;
      setLoading(true);
      const data = await fetchHomeWeather(cfg);
      if (cancelled) return;
      setLoading(false);
      if (!data || data.ok === false) {
        if (data && data.reason === 'no-location') {
          setWeather(null);
          setWeatherError('');
          return;
        }
        setWeather(null);
        setWeatherError((data && data.message) || t('clock.weatherFailed'));
        return;
      }
      setWeather(data);
      setWeatherError(data.stale ? (data.message || t('clock.staleWeather')) : '');
    };

    run();
    const timer = setInterval(run, current.refreshMinutes * 60000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [weatherSig]);

  useEffect(() => {
    if (!settingsOpen) return undefined;
    const onDown = (event) => {
      const target = event.target;
      if (target && target.closest && (target.closest('.home-clock-settings') || target.closest('.home-clock-gear'))) {
        return;
      }
      setSettingsOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [settingsOpen]);

  const localZone = useMemo(() => timezoneLabel(now), [now]);
  const moon = useMemo(() => moonPhase(now), [now]);
  const unit = tempSuffix(config.tempUnit);
  const windUnit = windSuffix(config.windUnit);
  const current = weather && weather.current ? weather.current : null;
  const condition = current ? weatherCodeInfo(current.code, current.isDay !== 0) : null;
  const today = weather && Array.isArray(weather.daily) ? weather.daily[0] : null;
  const hours = useMemo(
    () => upcomingHourly(
      weather && weather.hourly,
      weather && weather.location && weather.location.timezone,
      12,
      now
    ),
    [weather, now]
  );
  const days = weather && Array.isArray(weather.daily)
    ? weather.daily.slice(0, config.dailyDays)
    : [];

  const metaBits = [];
  if (config.showIsoWeek) metaBits.push(t('clock.week', { week: isoWeekNumber(now) }));
  if (config.showDayOfYear) metaBits.push(t('clock.dayOfYearValue', { day: dayOfYear(now), total: daysInYear(now) }));

  const showWeatherBlock = !!(weather && weather.location && (
    config.showCity || config.showCondition || config.showTemperature
  ));
  const weatherKind = current ? weatherVisualKind(current.code) : 'cloud';

  const heroStats = [];
  if (current && config.showFeelsLike && roundMetric(current.feelsLike) != null) {
    heroStats.push(t('clock.feelsLikeValue', { value: roundMetric(current.feelsLike), unit }));
  }
  if (current && config.showWind && roundMetric(current.windSpeed) != null) {
    const dir = windDirectionLabel(current.windDirection);
    heroStats.push(`${t('clock.windValue', { value: roundMetric(current.windSpeed), unit: windUnit })}${dir ? ` ${dir}` : ''}`);
  }
  if (current && config.showPrecip && roundMetric(current.precip) != null) {
    heroStats.push(t('clock.rainValue', { value: roundMetric(current.precip) }));
  }

  const chips = [];
  if (config.showMinMax && today && roundMetric(today.min) != null && roundMetric(today.max) != null) {
    chips.push(`${roundMetric(today.min)} / ${roundMetric(today.max)} ${unit}`);
  }
  if (current && config.showHumidity && roundMetric(current.humidity) != null) {
    chips.push(t('clock.humidityValue', { value: roundMetric(current.humidity) }));
  }
  if (current && config.showPressure && roundMetric(current.pressure) != null) {
    chips.push(`${roundMetric(current.pressure)} hPa`);
  }
  if (config.showUv && today && Number.isFinite(Number(today.uv))) {
    chips.push(`UV ${Number(today.uv).toFixed(1)}`);
  }
  if (current && config.showVisibility && formatVisibility(current.visibility)) {
    chips.push(formatVisibility(current.visibility));
  }
  if (config.showSun && today && (today.sunrise || today.sunset)) {
    const rise = clockFromIso(today.sunrise);
    const set = clockFromIso(today.sunset);
    if (rise || set) chips.push(`${t('clock.sun')} ${rise || '--'} / ${set || '--'}`);
  }

  const needsLocation = wantsWeather(config) && !config.city && !config.useIpLocation;

  const showClockBlock = config.showTime || config.showLongDate || config.showWeekday || config.showGreeting;
  const showHero = showClockBlock || (showWeatherBlock && current);
  const canExpandHero = !!(weather && weather.location && current);

  const nowDetailLines = useMemo(
    () => buildNowDetailLines({
      current, today, unit, windUnit, moon, weather, now, config
    }),
    [current, today, unit, windUnit, moon, weather, now, config]
  );

  const overlayDayRow = useMemo(() => {
    if (!overlayDetailKey || overlayDetailKey === 'now') return null;
    return days.find((row) => row.date === overlayDetailKey) || null;
  }, [overlayDetailKey, days]);

  const overlayDayHours = useMemo(() => {
    if (!overlayDayRow || !weather) return [];
    return hourlyForDate(
      weather.hourly,
      overlayDayRow.date,
      now,
      weather.location && weather.location.timezone
    );
  }, [overlayDayRow, weather, now]);

  const overlayDayMeta = useMemo(() => {
    if (!overlayDayRow) return [];
    return buildDayDetailLines(overlayDayRow, unit).filter((line) => (
      line.k === t('clock.precipChance') || line.k === t('clock.uvMax') || line.k === t('clock.sun')
    ));
  }, [overlayDayRow, unit]);

  const overlayDetailLines = useMemo(() => {
    if (overlayDetailKey === 'now') return nowDetailLines;
    if (overlayDayRow) return buildDayDetailLines(overlayDayRow, unit);
    return [];
  }, [overlayDetailKey, overlayDayRow, nowDetailLines, unit]);

  const overlayDetailHeader = useMemo(() => {
    if (overlayDetailKey === 'now' && weather && weather.location) {
      return {
        primary: weather.location.label || weather.location.name,
        secondary: condition ? condition.label : ''
      };
    }
    if (overlayDayRow) {
      const idx = days.findIndex((row) => row.date === overlayDayRow.date);
      const info = weatherCodeInfo(overlayDayRow.code, true);
      const weekday = formatWeekday(dateFromDailyKey(overlayDayRow.date));
      const weekdayLabel = weekday ? weekday.charAt(0).toUpperCase() + weekday.slice(1) : '';
      const monthText = new Intl.DateTimeFormat(i18n.getLocale?.() === 'en' ? 'en-US' : 'es-ES', {
        day: 'numeric',
        month: 'long'
      }).format(dateFromDailyKey(overlayDayRow.date));
      return {
        primary: idx === 0 ? t('clock.today') : weekdayLabel,
        secondary: monthText,
        condition: info.label
      };
    }
    return null;
  }, [overlayDetailKey, weather, condition, overlayDayRow, days, t]);

  const closeDetailSheet = useCallback(() => {
    setOverlayDetailKey(null);
  }, []);

  const openNowDetail = useCallback((event) => {
    if (!canExpandHero) return;
    event.stopPropagation();
    setOverlayDetailKey((prev) => (prev === 'now' ? null : 'now'));
  }, [canExpandHero]);

  const openDayDetail = useCallback((event, dateKey) => {
    event.stopPropagation();
    setOverlayDetailKey((prev) => (prev === dateKey ? null : dateKey));
  }, []);

  useEffect(() => {
    if (!overlayDetailKey) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') closeDetailSheet();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [overlayDetailKey, closeDetailSheet]);

  useEffect(() => {
    if (!overlayDayRow) return undefined;
    const frame = requestAnimationFrame(() => {
      const strip = hourStripRef.current;
      if (!strip) return;
      const node = strip.querySelector('[data-hour-now="1"]');
      if (!node) return;
      const left = node.offsetLeft - ((strip.clientWidth - node.offsetWidth) / 2);
      strip.scrollLeft = Math.max(0, left);
    });
    return () => cancelAnimationFrame(frame);
  }, [overlayDetailKey, overlayDayRow, overlayDayHours.length]);

  const handleHeroKey = useCallback((event) => {
    if (!canExpandHero) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openNowDetail(event);
  }, [canExpandHero, openNowDetail]);

  const cardWeatherKind = current ? weatherKind : 'cloud';
  const cardClockOnly = showClockBlock && !(showWeatherBlock && current);
  const showDetailSheet = !!(
    overlayDetailKey
    && overlayDetailHeader
    && (overlayDetailKey === 'now' ? overlayDetailLines.length > 0 : true)
  );
  const clockTimeLabel = config.showTime
    ? formatClockTime(now, { hour12: config.hour12, showSeconds: config.showSeconds })
    : '';
  const clockDateLabel = config.showLongDate
    ? formatLongDate(now)
    : (config.showWeekday ? formatWeekday(now) : '');

  return (
    <div className="home-clock" ref={rootRef}>
      {showHero && (
        <div
          className={`home-clock-card${cardClockOnly ? ' home-clock-card--clock-only' : ''}`}
          data-weather-kind={cardWeatherKind}
        >
          <button
            type="button"
            className={`home-clock-gear home-clock-card-gear no-drag${settingsOpen ? ' is-open' : ''}`}
            title={t('clock.settings')}
            aria-expanded={settingsOpen}
            onClick={(event) => {
              event.stopPropagation();
              setSettingsOpen((open) => !open);
            }}
          >
            <i className="pi pi-cog" />
          </button>

          <div
            className={`home-clock-card-hero${canExpandHero ? ' home-clock-card-hero--interactive no-drag' : ''}`}
            role={canExpandHero ? 'button' : undefined}
            tabIndex={canExpandHero ? 0 : undefined}
            title={canExpandHero ? t('clock.moreDetail') : undefined}
            onClick={canExpandHero ? openNowDetail : undefined}
            onKeyDown={canExpandHero ? handleHeroKey : undefined}
          >
            <div className="home-clock-card-primary">
              {config.showGreeting && (
                <div className="home-clock-greeting home-clock-greeting--in-card">
                  {greetingForHour(now.getHours())}
                </div>
              )}
              {showWeatherBlock && current && config.showTemperature && roundMetric(current.temperature) != null && (
                <div className="home-clock-card-temp">
                  {roundMetric(current.temperature)}
                  <span className="home-clock-temp-unit">{unit}</span>
                </div>
              )}
              {cardClockOnly && config.showTime && (
                <div className="home-clock-time home-clock-time--card-primary">
                  {formatClockTime(now, { hour12: config.hour12, showSeconds: config.showSeconds })}
                </div>
              )}
              {showWeatherBlock && weather && weather.location && config.showCity && (
                <div
                  className="home-clock-weather-city home-clock-weather-city--in-card"
                  title={weather.location.label || weather.location.name}
                >
                  {weather.location.label || weather.location.name}
                </div>
              )}
              <div className="home-clock-card-extra">
                {showWeatherBlock && config.showCondition && condition && (
                  <div className="home-clock-weather-condition home-clock-weather-condition--in-card" title={condition.label}>
                    {condition.label}
                  </div>
                )}
                {!cardClockOnly && clockTimeLabel && (
                  <div className="home-clock-card-clockline" title={clockTimeLabel}>{clockTimeLabel}</div>
                )}
                <div className="home-clock-card-extra-more">
                  {!cardClockOnly && clockDateLabel && (
                    <div className="home-clock-card-date" title={clockDateLabel}>{clockDateLabel}</div>
                  )}
                  {cardClockOnly && clockDateLabel && (
                    <div className="home-clock-date home-clock-date--in-card" title={clockDateLabel}>
                      {clockDateLabel}
                    </div>
                  )}
                  {heroStats.length > 0 && (
                    <div className="home-clock-card-stats">
                      {heroStats.map((stat) => (
                        <span key={stat} className="home-clock-card-stat">{stat}</span>
                      ))}
                    </div>
                  )}
                  {chips.length > 0 && (
                    <div className="home-clock-chips home-clock-chips--in-card">
                      {chips.map((chip) => <span key={chip} className="home-clock-chip">{chip}</span>)}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {showWeatherBlock && current && (
              <div className="home-clock-card-aside">
                <HomeWeatherIcon
                  code={current.code}
                  isDay={current.isDay}
                  size="hero"
                  title={condition ? condition.label : undefined}
                />
              </div>
            )}
          </div>

          {config.showDaily && days.length > 0 && (
            <div className="home-clock-card-forecast-band" aria-label={t('clock.upcomingDays')}>
              <div
                className="home-clock-forecast home-clock-forecast--in-card"
                style={{ '--day-count': days.length }}
              >
                {days.map((row) => {
                  const info = weatherCodeInfo(row.code, true);
                  const daySelected = overlayDetailKey === row.date;
                  return (
                    <button
                      key={row.date}
                      type="button"
                      className={`home-clock-slot home-clock-slot--btn home-clock-slot--in-card no-drag${daySelected ? ' is-selected' : ''}`}
                      title={t('clock.dayHoursHint', { label: info.label })}
                      onClick={(event) => openDayDetail(event, row.date)}
                    >
                      <span className="home-clock-slot-label">{weekdayShortFromDate(row.date)}</span>
                      <HomeWeatherIcon code={row.code} isDay size="forecast" title={info.label} />
                      <span className="home-clock-slot-temp">
                        {roundMetric(row.max) != null ? roundMetric(row.max) : '--'}
                        {' / '}
                        {roundMetric(row.min) != null ? roundMetric(row.min) : '--'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {showDetailSheet && (
            <div
              className="home-clock-detail-sheet no-drag"
              role="dialog"
              aria-modal="true"
              aria-labelledby="home-clock-detail-title"
            >
              <button
                type="button"
                className="home-clock-detail-sheet__scrim"
                aria-label={t('clock.closeDetail')}
                onClick={closeDetailSheet}
              />
              <div className="home-clock-detail-sheet__panel">
                <div className="home-clock-detail-sheet__head">
                  {overlayDayRow && (
                    <div className="home-clock-detail-sheet__icon">
                      <HomeWeatherIcon
                        code={overlayDayRow.code}
                        isDay
                        size="forecast"
                        title={overlayDetailHeader.condition || undefined}
                      />
                    </div>
                  )}
                  <div id="home-clock-detail-title" className="home-clock-detail-sheet__title">
                    <span className="home-clock-detail-sheet__title-main">{overlayDetailHeader.primary}</span>
                    {overlayDetailHeader.secondary && (
                      <span className="home-clock-detail-sheet__title-sub">{overlayDetailHeader.secondary}</span>
                    )}
                    {overlayDetailHeader.condition && (
                      <span className="home-clock-detail-sheet__title-sub">{overlayDetailHeader.condition}</span>
                    )}
                    {overlayDayRow && roundMetric(overlayDayRow.max) != null && roundMetric(overlayDayRow.min) != null && (
                      <span className="home-clock-detail-sheet__range">
                        {roundMetric(overlayDayRow.max)} / {roundMetric(overlayDayRow.min)} {unit}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="home-clock-detail-sheet__close"
                    aria-label={t('titleBar.close')}
                    onClick={closeDetailSheet}
                  >
                    <i className="pi pi-times" />
                  </button>
                </div>
                {overlayDayRow && overlayDayHours.length > 0 && (
                  <div
                    className="home-clock-hour-strip"
                    ref={hourStripRef}
                    aria-label={t('clock.hoursOfDay')}
                  >
                    {overlayDayHours.map((row) => {
                      const isDay = row.isDay !== 0;
                      const info = weatherCodeInfo(row.code, isDay);
                      const precip = roundMetric(row.precip);
                      return (
                        <div
                          key={row.time}
                          className={`home-clock-hour${row.past ? ' is-past' : ''}${row.now ? ' is-now' : ''}`}
                          data-hour-now={row.now ? '1' : undefined}
                          title={info.label}
                        >
                          <span className="home-clock-hour-label">{hourLabel(row.time)}</span>
                          <span className="home-clock-hour-bar" aria-hidden="true">
                            <span style={{ height: `${hourBarPercent(row.temperature, overlayDayRow.min, overlayDayRow.max)}%` }} />
                          </span>
                          <HomeWeatherIcon code={row.code} isDay={isDay} size="forecast" title={info.label} />
                          <span className="home-clock-hour-temp">
                            {roundMetric(row.temperature) != null ? `${roundMetric(row.temperature)}°` : '--'}
                          </span>
                          <span className="home-clock-hour-precip">{precip > 0 ? `${precip}%` : ''}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
                {overlayDayRow && overlayDayMeta.length > 0 && (
                  <div className="home-clock-detail-sheet__meta">
                    {overlayDayMeta.map((line) => (
                      <div key={line.k} className="home-clock-detail-sheet__cell">
                        <span className="home-clock-detail-sheet__cell-k">{line.k}</span>
                        <span className="home-clock-detail-sheet__cell-v">{line.v}</span>
                      </div>
                    ))}
                  </div>
                )}
                {overlayDetailKey === 'now' && (
                  <div className="home-clock-detail-sheet__grid">
                    {overlayDetailLines.map((line) => (
                      <div key={line.k} className="home-clock-detail-sheet__cell">
                        <span className="home-clock-detail-sheet__cell-k">{line.k}</span>
                        <span className="home-clock-detail-sheet__cell-v">{line.v}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {metaBits.length > 0 && <div className="home-clock-meta">{metaBits.join(' · ')}</div>}
      {config.showTimezone && (
        <div className="home-clock-meta">{localZone.id}{localZone.offset ? ` · ${localZone.offset}` : ''}</div>
      )}

      {config.extraTimezones.length > 0 && (
        <div className="home-clock-zones">
          {config.extraTimezones.map((zone) => (
            <div key={zone} className="home-clock-zone">
              <span>{zoneShortName(zone)}</span>
              <strong>{formatClockTime(now, { hour12: config.hour12, showSeconds: false, timeZone: zone })}</strong>
            </div>
          ))}
        </div>
      )}

      {config.showHourly && hours.length > 0 && (
        <>
          <div className="home-clock-section-label">{t('clock.upcomingHours')}</div>
          <div className="home-clock-forecast">
            {hours.map((row) => {
              const isDay = row.isDay !== 0;
              const info = weatherCodeInfo(row.code, isDay);
              return (
                <div key={row.time} className="home-clock-slot">
                  <span className="home-clock-slot-label">{hourLabel(row.time)}</span>
                  <HomeWeatherIcon code={row.code} isDay={isDay} size="forecast" title={info.label} />
                  <span className="home-clock-slot-temp">
                    {roundMetric(row.temperature) != null ? `${roundMetric(row.temperature)}` : '--'}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}

      {config.showMoon && (
        <div className="home-clock-moon">
          <HomeWeatherIcon size="moon" moonPhaseIndex={moon.index} title={moon.name} />
          <span>{moon.name}</span>
        </div>
      )}

      {loading && !weather && <div className="home-clock-hint">{t('clock.loadingWeather')}</div>}
      {needsLocation && <div className="home-clock-hint">{t('clock.enterCity')}</div>}
      {weatherError && <div className="home-clock-error">{weatherError}</div>}
      {config.showUpdated && weather && weather.fetchedAt && (
        <div className="home-clock-meta">{formatUpdatedAgo(weather.fetchedAt, now)}</div>
      )}

      {settingsOpen && (
        <div className="home-clock-settings no-drag">
          <div className="home-clock-field">
            <span>{t('clock.city')}</span>
            <input
              type="text"
              value={cityDraft}
              placeholder="Madrid"
              maxLength={80}
              onChange={(event) => setCityDraft(event.target.value)}
            />
          </div>
          <label>
            <input
              type="checkbox"
              checked={!!config.useIpLocation}
              onChange={(event) => updateConfig({ useIpLocation: event.target.checked })}
            />
            {t('clock.useIpIfEmpty')}
          </label>
          <div className="home-clock-field">
            <span>{t('clock.otherZones')}</span>
            <input
              type="text"
              value={zonesDraft}
              placeholder="UTC, America/New_York"
              onChange={(event) => setZonesDraft(event.target.value)}
              onBlur={() => {
                const zones = parseTimezoneList(zonesDraft);
                setZonesDraft(zones.join(', '));
                updateConfig({ extraTimezones: zones });
              }}
            />
          </div>
          <div className="home-clock-field">
            <span>{t('clock.temperature')}</span>
            <select value={config.tempUnit} onChange={(event) => updateConfig({ tempUnit: event.target.value })}>
              <option value="c">{t('clock.celsius')}</option>
              <option value="f">{t('clock.fahrenheit')}</option>
            </select>
          </div>
          <div className="home-clock-field">
            <span>{t('clock.wind')}</span>
            <select value={config.windUnit} onChange={(event) => updateConfig({ windUnit: event.target.value })}>
              <option value="kmh">km/h</option>
              <option value="ms">m/s</option>
            </select>
          </div>
          <div className="home-clock-field">
            <span>{t('clock.refresh')}</span>
            <select
              value={String(config.refreshMinutes)}
              onChange={(event) => updateConfig({ refreshMinutes: Number(event.target.value) })}
            >
              <option value="15">15 min</option>
              <option value="30">30 min</option>
              <option value="60">60 min</option>
            </select>
          </div>
          {config.showDaily && (
            <div className="home-clock-field">
              <span>{t('clock.forecastDays')}</span>
              <select
                value={String(config.dailyDays)}
                onChange={(event) => updateConfig({ dailyDays: Number(event.target.value) })}
              >
                <option value="3">3</option>
                <option value="5">5</option>
                <option value="7">7</option>
              </select>
            </div>
          )}
          {TOGGLE_GROUPS.map((group) => (
            <div key={group.id} className="home-clock-settings-group">
              <div className="home-clock-section-label">{t(group.labelKey)}</div>
              {group.items.map((item) => (
                <label key={item.key}>
                  <input
                    type="checkbox"
                    checked={!!config[item.key]}
                    onChange={(event) => updateConfig({ [item.key]: event.target.checked })}
                  />
                  {t(item.labelKey)}
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default HomeClockPanel;
