import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { getSavedTheme, toggleTheme } from '../lib/theme.js';

export function ThemeToggle({ className = '', showLabel = false }) {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : getSavedTheme() === 'dark'
  );

  useEffect(() => {
    const onChange = (e) => setIsDark(e.detail === 'dark');
    window.addEventListener('kiga-theme-change', onChange);
    return () => window.removeEventListener('kiga-theme-change', onChange);
  }, []);

  const handleToggle = () => {
    const next = toggleTheme();
    setIsDark(next === 'dark');
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      className={`h-9 ${showLabel ? 'px-3' : 'w-9'} rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-amber-400" />
      ) : (
        <Moon className="h-4 w-4 text-slate-600" />
      )}
      {showLabel && <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>}
    </button>
  );
}
