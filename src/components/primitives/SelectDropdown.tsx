import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface SelectDropdownOption {
  value: string;
  label: string;
  subtitle?: string;
  meta?: string;
  dotColor?: string;
  disabled?: boolean;
}

interface SelectDropdownProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectDropdownOption[];
  placeholder?: string;
  icon?: React.ReactNode;
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  shape?: 'pill' | 'rounded';
  className?: string;
  menuClassName?: string;
  ariaLabel?: string;
}

/**
 * Curved, theme-native custom dropdown replacing outdated browser <select> menus.
 * Supports optional inline search, secondary subtitles, right-aligned metadata,
 * keyboard navigation, and automatic dark/light theme blending.
 */
export const SelectDropdown: React.FC<SelectDropdownProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  icon,
  searchable,
  searchPlaceholder = 'Search...',
  disabled = false,
  align = 'left',
  size = 'md',
  shape = 'pill',
  className = '',
  menuClassName = '',
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const shouldSearch = searchable ?? options.length > 7;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subtitle && opt.subtitle.toLowerCase().includes(q)) ||
        (opt.meta && opt.meta.toLowerCase().includes(q))
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(-1);
      return;
    }

    const currentIdx = filteredOptions.findIndex((o) => o.value === value);
    setActiveIndex(currentIdx >= 0 ? currentIdx : 0);

    if (shouldSearch) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, shouldSearch]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelect = (opt: SelectDropdownOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
  };

  const handleKeyNavigation = (event: React.KeyboardEvent) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!disabled) setOpen(true);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) =>
        filteredOptions.length === 0 ? -1 : (prev + 1) % filteredOptions.length
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) =>
        filteredOptions.length === 0
          ? -1
          : (prev - 1 + filteredOptions.length) % filteredOptions.length
      );
    } else if (event.key === 'Enter' && activeIndex >= 0 && filteredOptions[activeIndex]) {
      event.preventDefault();
      handleSelect(filteredOptions[activeIndex]);
    }
  };

  const triggerHeight = size === 'sm' ? 'h-9 px-3.5 text-xs' : 'h-11 px-4 text-sm';
  const triggerRadius = shape === 'pill' ? 'rounded-full' : 'rounded-2xl';

  return (
    <div
      ref={rootRef}
      className={`relative ${className}`}
      onKeyDown={handleKeyNavigation}
    >
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`w-full ${triggerHeight} ${triggerRadius} border bg-[#F8F9FB] dark:bg-[#1B1B1B] text-[#111315] dark:text-white inline-flex items-center justify-between gap-2.5 transition-all outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
          open
            ? 'border-[#10B981] ring-2 ring-[#10B981]/20 bg-white dark:bg-[#222222]'
            : 'border-[#E5E8EE] dark:border-white/[0.1] hover:border-[#CFD6E0] dark:hover:border-white/[0.2]'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {icon && <span className="shrink-0 text-[#10B981]">{icon}</span>}
          {selectedOption?.dotColor && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: selectedOption.dotColor }}
            />
          )}
          <span className="truncate font-medium">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          {selectedOption?.meta && size === 'md' && (
            <span className="hidden sm:inline text-[11px] font-mono text-[#6B7280] dark:text-[#9AA0A6] shrink-0">
              · {selectedOption.meta}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-[#6B7280] dark:text-[#9AA0A6] transition-transform duration-150 ${
            open ? 'rotate-180 text-[#10B981]' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute ${
            align === 'right' ? 'right-0' : 'left-0'
          } mt-2 min-w-full w-max max-w-[min(24rem,calc(100vw-2rem))] rounded-2xl bg-white/98 dark:bg-[#242424]/98 backdrop-blur-md border border-[#E5E8EE] dark:border-white/[0.12] shadow-[0_18px_42px_rgba(17,19,21,0.16)] dark:shadow-[0_20px_48px_rgba(0,0,0,0.45)] p-1.5 z-50 ${menuClassName}`}
        >
          {shouldSearch && (
            <div className="relative px-1 pt-0.5 pb-1.5 mb-1 border-b border-[#EEF2F6] dark:border-white/[0.08]">
              <Search className="w-3.5 h-3.5 text-[#8A94A6] absolute left-3.5 top-[13px] pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder={searchPlaceholder}
                className="w-full h-8 pl-8 pr-3 rounded-xl bg-[#F4F6F9] dark:bg-[#1B1B1B] border border-transparent focus:border-[#10B981] text-xs text-[#111315] dark:text-white placeholder:text-[#8A94A6] outline-none"
              />
            </div>
          )}

          <div className="max-h-60 overflow-y-auto space-y-0.5 pr-0.5">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-[#6B7280] dark:text-[#9AA0A6]">
                No matching options
              </div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === activeIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(opt)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-[#10B981]/12 text-[#059669] dark:text-[#34D399]'
                        : isHighlighted
                        ? 'bg-[#F4F6F9] dark:bg-white/[0.07] text-[#111315] dark:text-white'
                        : 'text-[#111315] dark:text-[#E5E7EB] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {opt.dotColor && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: opt.dotColor }}
                        />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`text-xs truncate ${
                            isSelected ? 'font-semibold' : 'font-medium'
                          }`}
                        >
                          {opt.label}
                        </div>
                        {opt.subtitle && (
                          <div className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] truncate">
                            {opt.subtitle}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {opt.meta && (
                        <span className="text-[11px] font-mono tabular-nums text-[#6B7280] dark:text-[#9AA0A6]">
                          {opt.meta}
                        </span>
                      )}
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-[#10B981] dark:text-[#34D399]" />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
