// Host-aware portal helpers. Production uses separate origins for customer and admin
// sessions, while localhost keeps every role on one origin for simple development.
const env = import.meta.env || {};
const configuredAdminUrl = String(env.VITE_ADMIN_URL || '').trim().replace(/\/$/, '');
const configuredPublicUrl = String(env.VITE_PUBLIC_URL || '').trim().replace(/\/$/, '');

function configuredHostname(url) {
  try {
    return url ? new URL(url).hostname.toLowerCase() : '';
  } catch {
    return '';
  }
}

const configuredAdminHostname = configuredHostname(configuredAdminUrl);

// True for the configured admin host and for conventional admin.* deployment hosts.
export function isAdminHostname(hostname) {
  const host = String(hostname || '').toLowerCase();
  return Boolean(host && (host === configuredAdminHostname || host.startsWith('admin.')));
}

export function isAdminPortal() {
  return typeof window !== 'undefined' && isAdminHostname(window.location.hostname);
}

// A dedicated host is enforced only in a deployment that configured VITE_ADMIN_URL.
// Localhost therefore keeps /admin available without DNS or a second dev server.
export function hasDedicatedAdminPortal() {
  return Boolean(configuredAdminUrl);
}

// Prevents a wrong-role token from ever being stored on either production origin.
export function roleAllowedOnCurrentPortal(role) {
  if (!hasDedicatedAdminPortal()) return true;
  return isAdminPortal() ? role === 'admin' : role !== 'admin';
}

function withPath(base, path = '/') {
  if (!base) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function adminPortalUrl(path = '/admin') {
  return withPath(configuredAdminUrl, path);
}

export function publicSiteUrl(path = '/') {
  return withPath(configuredPublicUrl, path);
}
