import React from 'react';
import { useTranslation } from '../../../i18n/hooks/useTranslation';

/**
 * Mini gráfica de línea (SVG) para series numéricas (latencias, etc.).
 * values: number[] (null/NaN = pérdida, se pinta como marca roja).
 */
const ToolSparkline = ({ values = [], height = 56, ariaLabel }) => {
  const { t } = useTranslation('tools');
  const resolvedLabel = ariaLabel ?? t('kit.sparkline');
  const width = 400;
  const pad = 4;
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (values.length < 2 || nums.length === 0) return null;
  const max = Math.max(...nums);
  const min = Math.min(...nums);
  const range = max - min || 1;
  const step = (width - pad * 2) / (values.length - 1);
  const y = (v) => height - pad - ((v - min) / range) * (height - pad * 2);

  let path = '';
  let pen = false;
  const lost = [];
  values.forEach((v, i) => {
    const x = pad + i * step;
    if (typeof v === 'number' && Number.isFinite(v)) {
      path += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y(v).toFixed(1)} `;
      pen = true;
    } else {
      pen = false;
      lost.push(x);
    }
  });

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      role="img"
      aria-label={resolvedLabel}
      style={{ display: 'block' }}
    >
      <path d={path} fill="none" stroke="var(--nt-color-accent)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {lost.map((x) => (
        <line key={x} x1={x} x2={x} y1={pad} y2={height - pad} stroke="var(--nt-color-danger)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
};

export default ToolSparkline;
