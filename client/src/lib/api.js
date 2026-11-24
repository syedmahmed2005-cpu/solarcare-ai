// Small fetch wrapper for the SolarCare API.
// Adds the JWT, parses JSON and throws ApiRequestError with the server's message.
const BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
export const TOKEN_KEY = 'solarcare_token';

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
