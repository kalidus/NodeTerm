import React from 'react';
import { gradeTone, scoreTone } from '../web/webUtils';
import { SCORE_BREAKDOWN } from './sslMeta';

const RADIUS = 30;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Anillo de puntuación (SVG; el color sale de la clase de tono, sin degradados). */
export const ScoreRing = ({ score }) => {
  const numeric = Math.min(100, Math.max(0, Number(score) || 0));
  return (
    <div className={`nt-web-ring nt-web-tone--${scoreTone(numeric)}`}>
      <svg viewBox="0 0 72 72" aria-hidden="true">
        <circle className="nt-web-ring__track" cx="36" cy="36" r={RADIUS} />
        <circle
          className="nt-web-ring__value"
          cx="36"
          cy="36"
          r={RADIUS}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - numeric / 100)}
        />
      </svg>
      <span className={`nt-web-ring__num nt-tone--${scoreTone(numeric)}`}>{numeric}</span>
    </div>
  );
};

const BreakdownRow = ({ label, hint, title, value }) => {
  const numeric = Math.min(100, Math.max(0, Number(value) || 0));
  const tone = scoreTone(numeric);
  return (
    <div className="nt-web-bd__row">
      <div className="nt-web-bd__head">
        <span title={title}>{label}</span>
        <span className={`nt-tone--${tone}`}>{numeric}</span>
      </div>
      <div className={`nt-web-meter nt-web-tone--${tone}`}>
        <span style={{ width: `${numeric}%` }} />
      </div>
      <span className="nt-web-bd__hint">{hint}</span>
    </div>
  );
};

/** Nota de cifrado (anillo + letra + desglose por protocolo/clave/cifrado). */
const SslScoreCard = ({ score, grade, breakdown, gradeReason }) => {
  const tone = gradeTone(grade);
  return (
    <div className="nt-web-stack">
      <div className="nt-web-gauge nt-web-tone--accent">
        <ScoreRing score={score} />
        <div className="nt-web-gauge__text">
          <div>
            {grade ? (
              <span
                className={`nt-web-grade nt-tone--${tone}`}
                title="El score mide protocolo, clave y cifrado. La letra baja si falla la confianza."
              >
                {grade}
              </span>
            ) : null}
            <span className="nt-web-muted"> /100</span>
          </div>
          <span className="nt-web-gauge__sub">Nota de cifrado</span>
          {gradeReason ? <span className={`nt-web-gauge__sub nt-tone--${tone}`}>{gradeReason}</span> : null}
        </div>
      </div>
      {breakdown ? (
        <div className="nt-web-bd">
          {SCORE_BREAKDOWN.map((item) => (
            <BreakdownRow key={item.key} label={item.label} hint={item.hint} title={item.title} value={breakdown[item.key]} />
          ))}
        </div>
      ) : null}
    </div>
  );
};

export default SslScoreCard;
