import React from 'react';
import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../../types/platform';

interface ThemeToggleButtonProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  showLabel?: boolean;
}

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({
  theme,
  onToggleTheme,
  showLabel = false,
}) => {
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={onToggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={`h-9 ${
        showLabel ? 'px-3.5 gap-2' : 'w-9 justify-center'
      } rounded-full border border-[#DADCE0] dark:border-white/15 bg-white/90 dark:bg-white/[0.06] hover:bg-[#F1F3F4] dark:hover:bg-white/[0.12] text-[#3C4043] dark:text-[#E8EAED] text-xs font-medium inline-flex items-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#090B0E] whitespace-nowrap shrink-0`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-[#FDD663]" aria-hidden="true" />
      ) : (
        <Moon className="w-4 h-4 text-[#5F6368]" aria-hidden="true" />
      )}
      {showLabel && <span>{isDark ? 'Light' : 'Dark'}</span>}
    </button>
  );
};
