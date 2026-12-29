'use strict';

const STRINGS = {
  es: {
    oomTitle: 'Error de memoria',
    oomMessage: 'La aplicación se quedó sin memoria',
    oomDetail: 'Esto puede ocurrir cuando hay demasiadas sesiones o paneles abiertos. La aplicación se recargará automáticamente.',
    reload: 'Recargar',
    viewMenu: 'Ver',
    saveCvssReport: 'Guardar reporte CVSS (HTML)',
    importIocs: 'Importar IOCs (JSON, CSV o TXT)',
    saveForensicReport: 'Guardar informe forense',
    exportEvidence: 'Exportar paquete de evidencias',
    selectToolBinary: 'Seleccionar binario/script de la herramienta',
    savePdfReport: 'Guardar informe PDF',
    saveCvssPdfReport: 'Guardar reporte CVSS (PDF)',
    operationCancelled: 'Operación cancelada.',
    saveHtmlFailed: 'Error al guardar el reporte HTML.',
    savePdfFailed: 'Error al guardar el reporte PDF.',
    bastionForwardingWarning: 'El reenvío X11/Agent no se aplica en conexiones Bastion/Wallix en esta versión.'
  },
  en: {
    oomTitle: 'Memory error',
    oomMessage: 'The application ran out of memory',
    oomDetail: 'This can happen when too many sessions or panels are open. The application will reload automatically.',
    reload: 'Reload',
    viewMenu: 'View',
    saveCvssReport: 'Save CVSS report (HTML)',
    importIocs: 'Import IOCs (JSON, CSV, or TXT)',
    saveForensicReport: 'Save forensic report',
    exportEvidence: 'Export evidence package',
    selectToolBinary: 'Select tool binary/script',
    savePdfReport: 'Save PDF report',
    saveCvssPdfReport: 'Save CVSS report (PDF)',
    operationCancelled: 'Operation cancelled.',
    saveHtmlFailed: 'Failed to save the HTML report.',
    savePdfFailed: 'Failed to save the PDF report.',
    bastionForwardingWarning: 'X11/Agent forwarding is not applied on Bastion/Wallix connections in this version.'
  }
};

let currentLocale = 'en';

function detectSystemLocale() {
  try {
    const { app } = require('electron');
    const raw = String(app?.getLocale?.() || '').toLowerCase();
    return raw.startsWith('es') ? 'es' : 'en';
  } catch {
    return 'en';
  }
}

currentLocale = detectSystemLocale();

function setAppLocale(locale) {
  currentLocale = locale === 'es' ? 'es' : 'en';
  return currentLocale;
}

function getAppLocale() {
  return currentLocale;
}

function nativeT(key) {
  return STRINGS[currentLocale]?.[key] || STRINGS.en[key] || key;
}

module.exports = {
  setAppLocale,
  getAppLocale,
  nativeT
};
