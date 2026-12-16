// Light/dark theme for the whole React app. Light is the first-visit default; a theme
// selected with the toggle is saved in localStorage (guarded with try/catch).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'solarcare_theme';
const ThemeContext = createContext(null);

// Reads the saved theme ("light"/"dark") or null; storage errors are ignored.
function readSaved() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

// Saves the chosen theme; storage errors are ignored.
function save(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Storage unavailable: the choice simply lasts for this visit.
  }
}

// Provides theme, setTheme and toggleTheme and sets data-theme on <html>.
export function ThemeProvider({ children }) {
  const [saved, setSaved] = useState(readSaved);
  const theme = saved || 'light';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#F4F7FB' : '#0A0A0A');
  }, [theme]);

  const setTheme = useCallback((value) => {
    setSaved(value);
    save(value);
  }, []);

  const toggleTheme = useCallback(() => setTheme(theme === 'light' ? 'dark' : 'light'), [theme, setTheme]);

  const value = useMemo(() => ({ theme, setTheme, toggleTheme }), [theme, setTheme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// Hook to read or change the theme in any component.
export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
