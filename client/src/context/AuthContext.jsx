// Login state for the whole React app: current user, login, register and logout.
// The JWT is kept in localStorage and checked with /api/auth/me when the app starts.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiRequestError, TOKEN_KEY } from '../lib/api.js';
import { adminPortalUrl, publicSiteUrl, roleAllowedOnCurrentPortal } from '../lib/portal.js';

const AuthContext = createContext(null);

export const DASHBOARD_PATHS = {
  customer: '/customer',
  technician: '/technician',
  admin: '/admin',
};

// Home page of each role after login.
export function dashboardPathFor(role) {
  return DASHBOARD_PATHS[role] || '/';
}

// Provides user, loading, login, register and logout to the whole app.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }, []);

  // Restore the session from a saved token on first load.
  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    let cancelled = false;
    api('/auth/me')
      .then((data) => {
        if (cancelled) return;
        if (!roleAllowedOnCurrentPortal(data.user.role)) {
          logout();
          return;
        }
        setUser(data.user);
      })
      .catch(() => !cancelled && logout())
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [logout]);

  // The API helper fires this event when the server rejects the token.
  useEffect(() => {
    window.addEventListener('auth:expired', logout);
    return () => window.removeEventListener('auth:expired', logout);
  }, [logout]);

  const startSession = useCallback((data) => {
    localStorage.setItem(TOKEN_KEY, data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    if (!roleAllowedOnCurrentPortal(data.user.role)) {
      const admin = data.user.role === 'admin';
      const error = new ApiRequestError(
        admin ? 'Administrator accounts must use the Admin Portal.' : 'This portal is for administrator accounts only.',
        403,
      );
      error.portalUrl = admin ? adminPortalUrl('/login') : publicSiteUrl('/login');
      error.portalLabel = admin ? 'Open Admin Portal' : 'Open customer website';
      throw error;
    }
    return startSession(data);
  }, [startSession]);

  const register = useCallback(
    async (form) => startSession(await api('/auth/register', { method: 'POST', body: form })),
    [startSession],
  );

  const googleLogin = useCallback(
    async (credential) => {
      const data = await api('/auth/google', { method: 'POST', body: { credential } });
      if (!roleAllowedOnCurrentPortal(data.user.role)) {
        const error = new ApiRequestError('Customer Google sign-in is available on the customer website only.', 403);
        error.portalUrl = publicSiteUrl('/login');
        error.portalLabel = 'Open customer website';
        throw error;
      }
      return startSession(data);
    },
    [startSession],
  );

  // Reloads the current account after profile changes so the whole dashboard stays in sync.
  const refreshUser = useCallback(async () => {
    const data = await api('/auth/me');
    setUser(data.user);
    return data;
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, googleLogin, logout, refreshUser }),
    [user, loading, login, register, googleLogin, logout, refreshUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Hook to read the auth state in any component.
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
