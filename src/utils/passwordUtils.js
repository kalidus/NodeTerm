import React from 'react';
import { writeText as clipboardWriteText } from './clipboard';
import { translateOr } from '../i18n/translate';

// Curated Diceware-style word list (easy to type, high-contrast, no accents)
const DICEWARE_WORDS = [
  'rio', 'taza', 'nube', 'faro', 'pino', 'lago', 'viento', 'roca',
  'sol', 'luna', 'mar', 'tren', 'mapa', 'llave', 'puerta', 'torre',
  'verde', 'azul', 'rojo', 'gris', 'oro', 'plata', 'cobre', 'hierro',
  'gato', 'lobo', 'oso', 'halcon', 'zorro', 'tigre', 'puma', 'leon',
  'casa', 'mesa', 'silla', 'libro', 'papel', 'pluma', 'tinta', 'reloj',
  'cafe', 'te', 'pan', 'sal', 'miel', 'uva', 'pera', 'lima',
  'norte', 'sur', 'este', 'oeste', 'cielo', 'tierra', 'fuego', 'agua',
  'brisa', 'nieve', 'lluvia', 'trueno', 'rayo', 'bosque', 'valle', 'monte',
  'campo', 'flor', 'hoja', 'raiz', 'rama', 'fruto', 'semilla', 'tronco',
  'barco', 'vela', 'ancla', 'puerto', 'isla', 'playa', 'arena', 'ola',
  'dato', 'codigo', 'red', 'nodo', 'clave', 'cifra', 'pulso', 'eco',
  'forma', 'linea', 'punto', 'arco', 'cubo', 'esfera', 'prisma', 'plano',
  'salto', 'paso', 'ruta', 'senda', 'puente', 'tunel', 'muro', 'techo',
  'canto', 'ritmo', 'nota', 'tono', 'acorde', 'aroma', 'sabor', 'luz'
];

let activeClipboardTimer = null;

/**
 * Copies a secret to the clipboard and automatically clears it after `clearAfterMs`.
 */
export async function copySecretWithAutoClear(text, { clearAfterMs = 20000 } = {}) {
  await clipboardWriteText(text);

  if (activeClipboardTimer) {
    clearTimeout(activeClipboardTimer);
    activeClipboardTimer = null;
  }

  if (clearAfterMs > 0) {
    activeClipboardTimer = setTimeout(async () => {
      activeClipboardTimer = null;
      try {
        await clipboardWriteText('');
      } catch {
        // Ignore clipboard clear errors when window is unfocused/closed
      }
    }, clearAfterMs);
  }
}

/**
 * Generates a Diceware-style passphrase (e.g. "rio-taza-nube-42").
 */
export function generateDicewarePassphrase({ wordCount = 4, separator = '-', includeNumber = true } = {}) {
  const words = [];
  const array = new Uint32Array(wordCount + (includeNumber ? 1 : 0));
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(array);
  } else {
    for (let i = 0; i < array.length; i++) {
      array[i] = Math.floor(Math.random() * 0xffffffff);
    }
  }

  for (let i = 0; i < wordCount; i++) {
    words.push(DICEWARE_WORDS[array[i] % DICEWARE_WORDS.length]);
  }

  if (includeNumber) {
    const num = (array[wordCount] % 90) + 10; // 10..99
    words.push(String(num));
  }

  return words.join(separator);
}

/**
 * Renders a password with syntax-colored characters (digits, symbols, letters)
 * using a monospace font so 0/O and 1/l/I are immediately distinguishable.
 */
export function renderColoredPassword(password) {
  if (!password) return null;
  return Array.from(password).map((char, idx) => {
    let color = 'inherit';
    if (/\d/.test(char)) {
      color = '#38bdf8'; // cyan-400 for digits
    } else if (/[^a-zA-Z0-9]/.test(char)) {
      color = '#f59e0b'; // amber-500 for symbols
    }
    return (
      <span key={idx} style={{ color, fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)' }}>
        {char}
      </span>
    );
  });
}

/**
 * Evaluates password strength on a 0..4 scale.
 */
export function evaluatePasswordStrength(password) {
  if (!password) return { score: 0, label: translateOr('vault.tab.strengthNone', 'Sin contraseña'), color: '#6b7280' };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (password.length >= 16) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^a-zA-Z0-9]/.test(password)) score += 1;

  if (score <= 2) return { score: 1, label: translateOr('vault.tab.strengthWeak', 'Débil'), color: '#ef4444' };
  if (score <= 4) return { score: 2, label: translateOr('vault.tab.strengthGood', 'Media'), color: '#f59e0b' };
  if (score === 5) return { score: 3, label: translateOr('vault.tab.strengthGood', 'Fuerte'), color: '#22c55e' };
  return { score: 4, label: translateOr('vault.tab.strengthExcellent', 'Muy fuerte'), color: '#10b981' };
}

/**
 * Audits all password nodes in the vault for weak, reused, old, or 2FA-missing entries.
 */
export function auditVaultHealth(nodes = []) {
  const flatSecrets = [];
  const traverse = (list) => {
    for (const node of list) {
      if (node?.data && ['password', 'crypto_wallet', 'api_key', 'secure_note'].includes(node.data.type)) {
        if (!node.data.deletedAt) {
          flatSecrets.push(node);
        }
      }
      if (Array.isArray(node?.children) && node.children.length > 0) {
        traverse(node.children);
      }
    }
  };
  traverse(nodes);

  const passwordCounts = new Map();
  for (const node of flatSecrets) {
    const pwd = node.data?.password;
    if (pwd) {
      passwordCounts.set(pwd, (passwordCounts.get(pwd) || 0) + 1);
    }
  }

  const now = Date.now();
  const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

  const weak = [];
  const reused = [];
  const old = [];
  const noTotp = [];

  for (const node of flatSecrets) {
    const data = node.data || {};
    if (data.type === 'password') {
      const strength = evaluatePasswordStrength(data.password);
      if (data.password && strength.score <= 1) {
        weak.push(node);
      }
      if (data.password && (passwordCounts.get(data.password) || 0) > 1) {
        reused.push(node);
      }
      const updatedAt = data.updatedAt || data.createdAt;
      if (updatedAt && now - updatedAt > ONE_YEAR_MS) {
        old.push(node);
      }
      if (!data.totpSecret) {
        noTotp.push(node);
      }
    }
  }

  return {
    total: flatSecrets.length,
    weak,
    reused,
    old,
    noTotp
  };
}
