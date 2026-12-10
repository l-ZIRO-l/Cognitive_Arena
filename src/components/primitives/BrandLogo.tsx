import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'lg';
  /** Set true when already placed inside a light squircle card (hero / login emblem). */
  inSurface?: boolean;
  className?: string;
}

const LOGO_SRC = '/assets/aistudio/Cognitive_areana_b7ad300a.png';

/**
 * Shared Cognitive Arena brand emblem rendered cleanly across light and dark themes.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'sm',
  inSurface = false,
  className = '',
}) => {
  const boxClass =
    size === 'lg'
      ? 'w-11 h-11 sm:w-12 sm:h-12 rounded-xl'
      : 'w-7 h-7 rounded-[7px]';

  const surfaceClass = inSurface
    ? ''
    : 'dark:bg-white/95 dark:p-[2px] dark:shadow-[0_1px_4px_rgba(0,0,0,0.45)]';

  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 select-none ${boxClass} ${surfaceClass} ${className}`}
      aria-hidden="true"
    >
      <img
        src={LOGO_SRC}
        alt=""
        draggable={false}
        className={`w-full h-full object-contain scale-[1.22] ${
          inSurface ? 'mix-blend-multiply' : 'mix-blend-multiply dark:mix-blend-normal'
        }`}
      />
    </span>
  );
};
