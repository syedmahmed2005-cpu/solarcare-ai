import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// Light/dark theme. Default follows the OS setting; an explicit choice is saved.
// localStorage can throw (private mode, blocked storage), so every access is guarded.
const STORAGE_KEY = 'solarcare_theme';
const ThemeContext = createContext(null);

function readSaved() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function save(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Storage unavailable: the choice simply lasts for this visit.
  }
}

const systemTheme = () =>
  window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

export function ThemeProvider({ children }) {
  const [saved, setSaved] = useState(readSaved);
  const [system, setSystem] = useState(systemTheme);
  const theme = saved || system;

  // Follow OS changes while the user has not picked a theme.
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    if (!mq) return undefined;
    const onChange = () => setSystem(mq.matches ? 'light' : 'dark');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#FFFBF5' : '#0B1A2B');
  }, [theme]);

  const setTheme = useCallback((value) => {
    setSaved(value);
    save(value);
  }, []);

  const toggleTheme = useCallback(() => setTheme(theme === 'light' ? 'dark' : 'light'), [theme, setTheme]);

  const value = useMemo(() => ({ theme, setTheme, toggleTheme }), [theme, setTheme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
