// Keeps a guest's estimate inputs while they log in or register, so the quote
// can be saved to their account afterwards. Storage access can throw, so it is guarded.
const KEY = 'solarcare_pending_quote';
let memory = null;

export function setPendingQuote(inputs) {
  memory = inputs;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(inputs));
  } catch {
    // Fall back to memory only.
  }
}

// Returns the pending inputs and clears them (so they are saved only once).
export function takePendingQuote() {
  let value = memory;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) value = JSON.parse(raw);
    sessionStorage.removeItem(KEY);
  } catch {
    // Ignore storage errors.
  }
  memory = null;
  return value;
}

export function hasPendingQuote() {
  if (memory) return true;
  try {
    return Boolean(sessionStorage.getItem(KEY));
  } catch {
    return false;
  }
}
