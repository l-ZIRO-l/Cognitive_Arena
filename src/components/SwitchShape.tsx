import React from 'react';
import type { SwitchShapeId } from '../engine/switchEngine';

export const SWITCH_SHAPE_NAMES: Record<SwitchShapeId, string> = {
  0: 'Triangle',
  1: 'Square',
  2: 'Hexagon',
  3: 'Plus',
  4: 'Circle',
};

interface SwitchShapeProps {
  shape: SwitchShapeId;
  size?: number;
  className?: string;
}

/**
 * Five crisp geometric SVG shapes with distinct silhouettes and high-contrast fills
 * engineered for rapid visual tracking across multi-layer Switch permutations.
 */
export const SwitchShape: React.FC<SwitchShapeProps> = ({
  shape,
  size = 38,
  className = '',
}) => {
  switch (shape) {
    case 0:
      // Amber Triangle
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" className={className} aria-label="Amber triangle">
          <path
            d="M22 6.5L38.5 35.5H5.5L22 6.5Z"
            fill="#F9AB00"
            stroke="#E37400"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 1:
      // Coral Red Square
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" className={className} aria-label="Red square">
          <rect
            x="8"
            y="8"
            width="28"
            height="28"
            rx="5"
            fill="#EA4335"
            stroke="#C5221F"
            strokeWidth="1.4"
          />
        </svg>
      );
    case 2:
      // Deep Orange Hexagon
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" className={className} aria-label="Orange hexagon">
          <path
            d="M22 6L35.856 14V30L22 38L8.144 30V14L22 6Z"
            fill="#E8710A"
            stroke="#C25900"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 3:
      // Google Blue Plus
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" className={className} aria-label="Blue plus">
          <path
            d="M18.2 7H25.8V18.2H37V25.8H25.8V37H18.2V25.8H7V18.2H18.2V7Z"
            fill="#1A73E8"
            stroke="#1557B0"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 4:
      // Emerald Circle
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" className={className} aria-label="Green circle">
          <circle cx="22" cy="22" r="14.5" fill="#34A853" stroke="#1E8E3E" strokeWidth="1.4" />
        </svg>
      );
  }
};
