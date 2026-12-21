/**
 * Informe imprimible (PDF) de la auditoría de seguridad web.
 * Documento autónomo para impresión: usa colores con nombre CSS (sin hex/rgb).
 */
const escapeHtml = (value = '') =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function formatDate(value) {
  if (!value) return '';
  try {
    return new Date(value).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' });
  } catch {
    return String(value);
  }
}

/** A/B éxito, C aviso, D/E/F peligro. */
const gradeTone = (grade) => {
  const letter = String(grade || '').charAt(0).toUpperCase();
  if (letter === 'A' || letter === 'B') return 'ok';
  if (letter === 'C') return 'warn';
  return 'bad';
};

const statusTone = (status) => {
  if (status === 'PASS') return 'ok';
  if (status === 'FAIL') return 'bad';
  return 'warn';
};

const STATUS_LABEL = { PASS: 'Correcto', FAIL: 'Fallo', WARN: 'Aviso' };

const CATEGORIES = ['SSL/TLS', 'Headers', 'Cookies', 'CORS', 'Information Disclosure'];

export const webSecurityReportService = {
  createHtml(report) {
    const summary = report?.summary || {};
    const tone = gradeTone(summary.grade);
    const issues = summary.issues || {};
    const checks = Array.isArray(report?.checks) ? report.checks : [];
    const categories = [
      ...CATEGORIES,
      ...checks.map((c) => c.category).filter((c) => c && !CATEGORIES.includes(c))
    ].filter((c, i, arr) => arr.indexOf(c) === i);

    const checkSections = categories.map((category) => {
      const list = checks.filter((c) => c.category === category);
      if (!list.length) return '';
      const passed = list.filter((c) => c.status === 'PASS').length;
      return `<div class="card">
        <h2>${escapeHtml(category)} <span class="muted">(${passed}/${list.length} correctos)</span></h2>
        <table>
          <thead><tr><th>Comprobación</th><th>Estado</th><th>Severidad</th><th>Detalle</th></tr></thead>
          <tbody>${list.map((c) => `<tr>
            <td><strong>${escapeHtml(c.check)}</strong></td>
            <td><span class="chip chip-${statusTone(c.status)}">${escapeHtml(STATUS_LABEL[c.status] || c.status)}</span></td>
            <td>${escapeHtml(String(c.severity || '').toUpperCase())}</td>
            <td>${escapeHtml(c.details || '')}${c.recommendation && c.status !== 'PASS'
    ? `<div class="reco">Recomendación: ${escapeHtml(c.recommendation)}</div>` : ''}</td>
          </tr>`).join('')}</tbody>
        </table>
      </div>`;
    }).join('');

    const recommendations = Array.isArray(report?.recommendations) ? report.recommendations : [];
    const recoBlock = recommendations.length ? `<div class="card">
      <h2>Recomendaciones prioritarias</h2>
      <ul>${recommendations.map((r) => `<li><span class="chip chip-${r.priority === 'CRITICAL' ? 'bad' : 'warn'}">${escapeHtml(r.priority)}</span> <strong>${escapeHtml(r.check)}:</strong> ${escapeHtml(r.text)}</li>`).join('')}</ul>
    </div>` : '';

    const technologies = Array.isArray(report?.technologies) ? report.technologies : [];
    const techBlock = technologies.length ? `<div class="card">
      <h2>Tecnologías detectadas</h2>
      <p>${technologies.map((t) => `<span class="chip chip-neutral">${escapeHtml(t.type)}: ${escapeHtml(t.value)}</span>`).join(' ')}</p>
    </div>` : '';

    const cookies = Array.isArray(report?.cookies) ? report.cookies : [];
    const cookieBlock = cookies.length ? `<div class="card">
      <h2>Cookies detectadas (${cookies.length})</h2>
      <table>
        <thead><tr><th>Nombre</th><th>HttpOnly</th><th>Secure</th><th>SameSite</th></tr></thead>
        <tbody>${cookies.map((c) => `<tr>
          <td class="mono">${escapeHtml(c.name)}</td>
          <td>${c.flags?.httpOnly ? 'Sí' : 'No'}</td>
          <td>${c.flags?.secure ? 'Sí' : 'No'}</td>
          <td>${escapeHtml(c.flags?.sameSite || 'No')}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>` : '';

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8"/>
  <title>Informe de seguridad web - ${escapeHtml(report?.url || '')}</title>
  <style>
    :root { --ok: seagreen; --warn: darkorange; --bad: crimson; --ink: black; --muted: dimgray; --line: lightgray; --paper: whitesmoke; }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', Arial, sans-serif; background: var(--paper); color: var(--ink); }
    .page { max-width: 860px; margin: 0 auto; padding: 1.6rem 1.4rem 2.4rem; }
    .report-header { background: var(--ink); color: white; border-radius: 12px; padding: 1.4rem 1.6rem; margin-bottom: 1.2rem; }
    .report-header h1 { font-size: 1.35rem; margin-bottom: 0.3rem; }
    .report-meta { font-size: 0.82rem; line-height: 1.7; color: lightgray; word-break: break-all; }
    .score-card { background: white; border: 2px solid var(--${tone}); border-radius: 12px; padding: 1.1rem 1.3rem; margin-bottom: 1.1rem; display: flex; justify-content: space-between; gap: 1rem; flex-wrap: wrap; align-items: center; }
    .grade { font-size: 3rem; font-weight: 800; color: var(--${tone}); line-height: 1; }
    .score-num { font-size: 2rem; font-weight: 800; color: var(--${tone}); line-height: 1; }
    .score-num span { font-size: 0.9rem; opacity: 0.7; font-weight: 600; }
    .counts { display: flex; gap: 1.2rem; flex-wrap: wrap; font-size: 0.8rem; color: var(--muted); }
    .counts strong { display: block; font-size: 1.2rem; color: var(--ink); }
    .card { background: white; border: 1px solid var(--line); border-radius: 12px; padding: 1rem 1.15rem; margin-bottom: 1rem; }
    .card h2 { font-size: 0.95rem; margin-bottom: 0.7rem; border-bottom: 1px solid var(--line); padding-bottom: 0.4rem; }
    table { width: 100%; border-collapse: collapse; font-size: 0.8rem; }
    th, td { text-align: left; padding: 0.38rem 0.3rem; vertical-align: top; border-bottom: 1px solid var(--paper); }
    th { color: var(--muted); font-weight: 600; }
    ul { padding-left: 1.1rem; font-size: 0.82rem; line-height: 1.7; }
    .mono { font-family: Consolas, 'Courier New', monospace; font-size: 0.74rem; word-break: break-all; }
    .muted { color: var(--muted); font-weight: 400; font-size: 0.8rem; }
    .reco { color: var(--muted); font-style: italic; font-size: 0.74rem; margin-top: 0.2rem; }
    .chip { display: inline-block; font-weight: 700; font-size: 0.68rem; border-radius: 999px; padding: 0.1rem 0.5rem; border: 1px solid currentColor; }
    .chip-ok { color: var(--ok); }
    .chip-warn { color: var(--warn); }
    .chip-bad { color: var(--bad); }
    .chip-neutral { color: var(--muted); }
    .report-footer { text-align: center; color: var(--muted); font-size: 0.75rem; margin-top: 0.5rem; }
  </style>
</head>
<body>
  <div class="page">
    <div class="report-header">
      <h1>Informe de seguridad web</h1>
      <div class="report-meta">
        <strong>URL:</strong> ${escapeHtml(report?.url || 'N/A')}<br>
        <strong>Generado:</strong> ${escapeHtml(formatDate(report?.generatedAt || new Date().toISOString()))}<br>
        <strong>Duración:</strong> ${escapeHtml(((report?.scanTime || 0) / 1000).toFixed(2))} s<br>
        <strong>Herramienta:</strong> NodeTerm Auditoría de seguridad web
      </div>
    </div>

    <div class="score-card">
      <div class="grade">${escapeHtml(summary.grade || 'F')}</div>
      <div>
        <div class="score-num">${escapeHtml(String(summary.score ?? 0))}<span>/100</span></div>
        <div class="muted">Puntuación global</div>
      </div>
      <div class="counts">
        <div><strong>${escapeHtml(String(summary.passed || 0))}</strong>Correctos</div>
        <div><strong>${escapeHtml(String(summary.failed || 0))}</strong>Fallidos</div>
        <div><strong>${escapeHtml(String(issues.critical || 0))}</strong>Críticos</div>
        <div><strong>${escapeHtml(String(issues.high || 0))}</strong>Altos</div>
        <div><strong>${escapeHtml(String(issues.medium || 0))}</strong>Medios</div>
        <div><strong>${escapeHtml(String(issues.low || 0))}</strong>Bajos</div>
      </div>
    </div>

    ${report?.error ? `<div class="card"><h2>Aviso</h2><p class="muted">${escapeHtml(report.error)}</p></div>` : ''}
    ${recoBlock}
    ${checkSections}
    ${techBlock}
    ${cookieBlock}

    <div class="report-footer">Generado por NodeTerm</div>
  </div>
</body>
</html>`;
  }
};

export default webSecurityReportService;
