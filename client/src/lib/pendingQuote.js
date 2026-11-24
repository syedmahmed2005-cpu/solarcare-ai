// Public → customer handoff: keeps a guest's estimate while they log in or register,
// so the Quote & Order page can save it to their account afterwards.
const KEY = 'solarcare_pending_quote';
let memory = null;

// Saves a guest's estimate inputs until they log in.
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

// True when a guest estimate is waiting to be saved.
export function hasPendingQuote() {
  if (memory) return true;
  try {
    return Boolean(sessionStorage.getItem(KEY));
  } catch {
    return false;
  }
}
