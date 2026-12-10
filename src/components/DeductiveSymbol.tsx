import React from 'react';
import type { SymbolId } from '../engine/deductiveEngine';

export const SYMBOL_LABELS: Record<SymbolId, string> = {
  0: 'Circle',
  1: 'Triangle',
  2: 'Square',
  3: 'Plus',
  4: 'Diamond',
};

interface DeductiveSymbolProps {
  symbol: SymbolId;
  size?: number;
  className?: string;
}

/**
 * Crisp inline SVG geometric symbols with maximally distinct silhouettes AND colors
 * so every row/column deduction is effortless and color-blind accessible.
 */
export const DeductiveSymbol: React.FC<DeductiveSymbolProps> = ({
  symbol,
  size = 44,
  className = '',
}) => {
  switch (symbol) {
    case 0:
      // Circle — Vivid Amber Yellow
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 48 48"
          fill="none"
          className={className}
          aria-label="Circle"
        >
          <circle cx="24" cy="24" r="16.5" fill="#FBBC04" />
          <circle cx="24" cy="24" r="16.5" stroke="#E3A000" strokeWidth="1.5" />
        </svg>
      );
    case 1:
      // Triangle — Crisp Vermilion Red-Orange
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 48 48"
          fill="none"
          className={className}
          aria-label="Triangle"
        >
          <path
            d="M24 7.5L41.5 38.5H6.5L24 7.5Z"
            fill="#EA4335"
            stroke="#C5221F"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 2:
      // Square — Clean Google Blue
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 48 48"
          fill="none"
          className={className}
          aria-label="Square"
        >
          <rect
            x="9"
            y="9"
            width="30"
            height="30"
            rx="4.5"
            fill="#4285F4"
            stroke="#1A73E8"
            strokeWidth="1.5"
          />
        </svg>
      );
    case 3:
      // Plus — Sharp Emerald Green (replaces broken "add" image from reference)
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 48 48"
          fill="none"
          className={className}
          aria-label="Plus"
        >
          <path
            d="M20 8.5H28V20H39.5V28H28V39.5H20V28H8.5V20H20V8.5Z"
            fill="#34A853"
            stroke="#1E8E3E"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 4:
      // Diamond — Distinct Royal Violet (for 5x5 Hard grids)
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 48 48"
          fill="none"
          className={className}
          aria-label="Diamond"
        >
          <path
            d="M24 6.5L41.5 24L24 41.5L6.5 24L24 6.5Z"
            fill="#9334E6"
            stroke="#7627BB"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
};
