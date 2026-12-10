import React from 'react';
import type { InductiveSymbolId } from '../engine/inductiveEngine';

export const INDUCTIVE_SYMBOL_NAMES: Record<InductiveSymbolId, string> = {
  0: 'Blue Square',
  1: 'Orange Circle',
  2: 'Amber Cross',
  3: 'Teal Equals',
  4: 'Pink Divide',
  5: 'Green Plus',
  6: 'Violet Triangle',
  7: 'Slate Minus',
};

interface InductiveSymbolProps {
  symbol: InductiveSymbolId;
  size?: number;
  className?: string;
}

/**
 * Eight high-contrast geometric and operator inline SVG symbols
 * engineered for instant pattern recognition with zero external assets.
 */
export const InductiveSymbol: React.FC<InductiveSymbolProps> = ({
  symbol,
  size = 24,
  className = '',
}) => {
  switch (symbol) {
    case 0:
      // Blue Square
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-label="Blue square">
          <rect x="6" y="6" width="20" height="20" rx="3.5" fill="#4285F4" />
        </svg>
      );
    case 1:
      // Orange Circle
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-label="Orange circle">
          <circle cx="16" cy="16" r="10.5" fill="#FA7B17" />
        </svg>
      );
    case 2:
      // Amber Cross (×)
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-label="Amber cross">
          <path
            d="M8.5 8.5L23.5 23.5M23.5 8.5L8.5 23.5"
            stroke="#F9AB00"
            strokeWidth="4.6"
            strokeLinecap="round"
          />
        </svg>
      );
    case 3:
      // Teal Equals (=)
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-label="Teal equals">
          <rect x="6" y="10" width="20" height="4.2" rx="2.1" fill="#12B5CB" />
          <rect x="6" y="17.8" width="20" height="4.2" rx="2.1" fill="#12B5CB" />
        </svg>
      );
    case 4:
      // Rose Divide (÷)
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-label="Pink divide">
          <circle cx="16" cy="8.2" r="2.7" fill="#EC4899" />
          <rect x="6" y="14" width="20" height="4" rx="2" fill="#EC4899" />
          <circle cx="16" cy="23.8" r="2.7" fill="#EC4899" />
        </svg>
      );
    case 5:
      // Emerald Plus (+)
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-label="Green plus">
          <rect x="13.8" y="5.5" width="4.4" height="21" rx="2.2" fill="#34A853" />
          <rect x="5.5" y="13.8" width="21" height="4.4" rx="2.2" fill="#34A853" />
        </svg>
      );
    case 6:
      // Violet Triangle (▲)
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-label="Violet triangle">
          <path d="M16 5.5L27 25.5H5L16 5.5Z" fill="#9334E6" stroke="#9334E6" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
    case 7:
      // Slate Minus (−)
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-label="Slate minus">
          <rect x="6" y="13.5" width="20" height="5" rx="2.5" fill="#5F6368" />
        </svg>
      );
  }
};
