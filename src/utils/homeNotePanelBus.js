let pending = null;

/**
 * Open a note in the Home floating ~/notes panel.
 * Focuses Home first and keeps a pending payload so NotesCyberPanels
 * can pick it up if it was unmounted when the event fired.
 */
export function requestOpenHomeNotePanel(detail) {
  if (!detail || (detail.key == null && !detail.label)) return;
  pending = {
    key: detail.key,
    label: detail.label,
    data: detail.data
  };
  try {
    window.dispatchEvent(new CustomEvent('focus-home-tab'));
  } catch {
    /* noop */
  }
  try {
    window.dispatchEvent(new CustomEvent('open-home-note-panel', { detail: pending }));
  } catch {
    /* noop */
  }
}

export function takePendingHomeNote() {
  const next = pending;
  pending = null;
  return next;
}

export function peekPendingHomeNote() {
  return pending;
}
