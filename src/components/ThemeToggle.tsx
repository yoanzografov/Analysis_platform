import React, { useEffect, useState } from 'react';
import { Sun, Moon } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

export default function ThemeToggle() {
  const { tx } = useLanguage();
  const [isDark, setIsDark] = useState(true); // Default to dark based on initial theme

  useEffect(() => {
    // Check local storage or system preference on mount
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    
    // We default to dark if not set, or if set to dark
    if (savedTheme === 'light') {
      setIsDark(false);
      document.documentElement.classList.remove('dark');
    } else {
      setIsDark(true);
      document.documentElement.classList.add('dark');
      if (!savedTheme) localStorage.setItem('theme', 'dark');
    }
  }, []);

  const toggleTheme = () => {
    if (isDark) {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
      setIsDark(false);
    } else {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
      setIsDark(true);
    }
  };

  return (
    <button
      onClick={toggleTheme}
      className="h-9 w-9 rounded-xl bg-card border border-border hover:bg-card-hover hover:border-indigo-500/30 text-ink-muted hover:text-ink transition-all duration-150 focus:outline-none inline-flex items-center justify-center cursor-pointer shadow-xs shrink-0"
      aria-label="Toggle theme"
      title={isDark ? tx('Превключи към светла тема', 'Switch to light theme') : tx('Превключи към тъмна тема', 'Switch to dark theme')}
    >
      {isDark ? (
        <Sun className="w-3.5 h-3.5 text-amber-400" />
      ) : (
        <Moon className="w-3.5 h-3.5 text-indigo-400" />
      )}
    </button>
  );
}
