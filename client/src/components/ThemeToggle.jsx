import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';

export default function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';
  const label = isLight ? 'Switch to dark theme' : 'Switch to light theme';
  return (
    <button type="button" onClick={toggleTheme} className={`btn-ghost px-3 ${className}`} aria-label={label} title={label}>
      {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-solar-fg" />}
    </button>
  );
}
