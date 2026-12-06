// API client for the React app (all interfaces): a fetch wrapper that adds the JWT,
// parses JSON and throws readable errors, plus the useApiData hook that pages use to load data.
import { useCallback, useEffect, useState } from 'react';

// VITE_API_URL is baked in at build time (Vercel: https://api.solarcares.tech/api). Only the local
// dev server falls back to the local API.
const BASE_URL = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api')).replace(/\/$/, '');
if (!import.meta.env.VITE_API_URL && !import.meta.env.DEV) console.error('VITE_API_URL was not set for this build; API calls will fail.');
export const TOKEN_KEY = 'solarcare_token';

// Error thrown for failed API calls; carries the HTTP status and per-field messages.
export class ApiRequestError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details || [];
  }

  // Maps server validation details to { field: message } for forms (first message per field).
  get fieldErrors() {
    const out = {};
    for (const d of this.details) if (d.field && !(d.field in out)) out[d.field] = d.message;
    return out;
  }
}

// Calls the API and returns the JSON body; throws ApiRequestError on failure.
export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const isForm = body instanceof FormData;

  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
  } catch {
    throw new ApiRequestError('Cannot reach the SolarCare server. Please check that the API is running.', 0);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    // Tell the auth context when a stored token is rejected so it can log out.
    if (res.status === 401 && token) window.dispatchEvent(new Event('auth:expired'));
    throw new ApiRequestError(data.message || `Request failed (${res.status})`, res.status, data.details);
  }
  return data;
}

// React hook: loads `path` from the API and returns { data, error, loading, reload }.
// Pass null as path to skip loading.
export function useApiData(path) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(path) });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) return undefined;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    api(path)
      .then((data) => !cancelled && setState({ data, error: null, loading: false }))
      .catch((error) => !cancelled && setState({ data: null, error, loading: false }));
    return () => {
      cancelled = true;
    };
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
