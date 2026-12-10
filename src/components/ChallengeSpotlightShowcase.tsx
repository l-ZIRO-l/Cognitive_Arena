import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { GAME_CATALOG } from '../data/gameCatalog';
import type { GameId, ThemeMode } from '../types/platform';
import { KineticGamePreview } from './KineticGamePreview';

interface ChallengeSpotlightShowcaseProps {
  theme: ThemeMode;
  onSelectChallenge: (gameId: GameId) => void;
}

const SHORT_TAGLINES: Record<GameId, string> = {
  motion: 'Slide Tetris blocks to clear a path for the ball.',
  grid: 'Memorize glowing dots while alternating symmetry & matrix checks.',
  deductive: 'Deduce the unique missing symbol with zero repeats.',
  inductive: 'Spot the 2 option grids sharing the hidden pattern.',
  switch: 'Route 4 symbols through layered permutation switches.',
};

const DISPLAY_ORDER: GameId[] = ['motion', 'grid', 'deductive', 'inductive', 'switch'];

export const ChallengeSpotlightShowcase: React.FC<ChallengeSpotlightShowcaseProps> = ({
  theme,
  onSelectChallenge,
}) => {
  const orderedGames = DISPLAY_ORDER.map((id) => GAME_CATALOG.find((g) => g.id === id)).filter(
    (g): g is NonNullable<typeof g> => Boolean(g)
  );

  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isUserInteracting, setIsUserInteracting] = useState<boolean>(false);
  const stageVisualRef = useRef<HTMLDivElement | null>(null);
  const pedestalRef = useRef<HTMLDivElement | null>(null);

  const activeGame = orderedGames[activeIndex] ?? orderedGames[0];

  // Gentle auto-advance every 5.2s when user isn't actively hovering/clicking
  useEffect(() => {
    if (isUserInteracting) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % orderedGames.length);
    }, 5200);

    return () => window.clearInterval(timer);
  }, [isUserInteracting, orderedGames.length]);

  // Crisp GSAP morph entrance whenever active challenge changes
  useEffect(() => {
    const el = stageVisualRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    gsap.fromTo(
      el,
      { y: 18, scale: 0.92, opacity: 0 },
      { y: 0, scale: 1, opacity: 1, duration: 0.45, ease: 'power3.out' }
    );
  }, [activeIndex]);

  // Subtle 3D tilt on the live studio pedestal
  const handleStagePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const el = pedestalRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    gsap.to(el, {
      rotateX: ny * -9,
      rotateY: nx * 10,
      transformPerspective: 900,
      duration: 0.35,
      ease: 'power2.out',
    });
  }, []);

  const handleStagePointerLeave = useCallback(() => {
    const el = pedestalRef.current;
    if (!el) return;
    gsap.to(el, {
      rotateX: 0,
      rotateY: 0,
      duration: 0.55,
      ease: 'power3.out',
    });
  }, []);

  const handleStep = useCallback(
    (delta: number) => {
      setIsUserInteracting(true);
      setActiveIndex((prev) => (prev + delta + orderedGames.length) % orderedGames.length);
    },
    [orderedGames.length]
  );

  return (
    <div
      className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch"
      onMouseEnter={() => setIsUserInteracting(true)}
      onMouseLeave={() => setIsUserInteracting(false)}
    >
      {/* LEFT COLUMN: Editorial Interactive Index Rail */}
      <div className="lg:col-span-5 flex flex-col justify-between">
        <div className="divide-y divide-[#E8EAED] dark:divide-white/[0.08] border-y border-[#E8EAED] dark:border-white/[0.08]">
          {orderedGames.map((game, idx) => {
            const isActive = idx === activeIndex;
            return (
              <div
                key={game.id}
                onMouseEnter={() => setActiveIndex(idx)}
                className="relative transition-colors duration-200"
              >
                {/* Animated active left indicator dot/line */}
                <button
                  type="button"
                  onClick={() => {
                    setIsUserInteracting(true);
                    if (isActive) {
                      onSelectChallenge(game.id);
                    } else {
                      setActiveIndex(idx);
                    }
                  }}
                  className="w-full py-5 px-2 text-left flex items-start justify-between gap-4 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded-lg"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <span
                      className={`font-mono tabular-nums text-xs font-semibold mt-1.5 transition-colors ${
                        isActive
                          ? 'text-[#111315] dark:text-white'
                          : 'text-[#9AA0A6] dark:text-[#5F6368] group-hover:text-[#5F6368] dark:group-hover:text-[#9AA0A6]'
                      }`}
                    >
                      0{idx + 1}
                    </span>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <h3
                          className={`text-xl sm:text-[22px] font-semibold tracking-tight transition-colors ${
                            isActive
                              ? 'text-[#111315] dark:text-white'
                              : 'text-[#80868B] dark:text-[#6E7580] group-hover:text-[#3C4043] dark:group-hover:text-[#BDC1C6]'
                          }`}
                        >
                          {game.title}
                        </h3>
                      </div>

                      {/* Expandable crisp description only for the active challenge */}
                      <div
                        className={`grid transition-all duration-300 ease-out ${
                          isActive ? 'grid-rows-[1fr] opacity-100 mt-2' : 'grid-rows-[0fr] opacity-0'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <p className="text-sm text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed pr-2">
                            {SHORT_TAGLINES[game.id]}
                          </p>
                          <div className="mt-2.5 flex items-center gap-2 text-xs text-[#80868B] dark:text-[#8E95A0] font-mono tabular-nums">
                            <span>{game.sessionFormat}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Crisp color accent indicator & arrow */}
                  <span
                    className={`mt-1.5 w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 ${
                      isActive
                        ? 'text-white scale-100 shadow-xs'
                        : 'text-[#9AA0A6] dark:text-[#5F6368] opacity-40 group-hover:opacity-100 scale-90'
                    }`}
                    style={isActive ? { backgroundColor: game.accentColor } : undefined}
                  >
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Clean Previous / Next Steppers + Index Counter */}
        <div className="mt-5 flex items-center justify-between">
          <span className="text-xs font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
            0{activeIndex + 1} / 0{orderedGames.length} · {activeGame.category}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              aria-label="Previous challenge"
              className="w-9 h-9 rounded-full border border-[#DADCE0] dark:border-white/15 bg-white dark:bg-white/[0.05] hover:bg-[#F1F3F4] dark:hover:bg-white/[0.12] text-[#202124] dark:text-white flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleStep(1)}
              aria-label="Next challenge"
              className="w-9 h-9 rounded-full border border-[#DADCE0] dark:border-white/15 bg-white dark:bg-white/[0.05] hover:bg-[#F1F3F4] dark:hover:bg-white/[0.12] text-[#202124] dark:text-white flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Dramatic Interactive Floating Studio Spotlight Stage */}
      <div
        onPointerMove={handleStagePointerMove}
        onPointerLeave={handleStagePointerLeave}
        className="lg:col-span-7 relative min-h-[430px] sm:min-h-[490px] rounded-[28px] border border-[#E8EAED] dark:border-white/[0.12] bg-white dark:bg-[#262626] overflow-hidden flex flex-col justify-between p-6 sm:p-8 shadow-[0_12px_40px_rgba(17,19,21,0.05)] dark:shadow-none"
      >
        {/* Subtle fine dot-grid texture */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-65 dark:opacity-55"
          style={{
            backgroundImage:
              theme === 'dark'
                ? 'radial-gradient(rgba(255,255,255,0.20) 1px, transparent 1px)'
                : 'radial-gradient(rgba(17,19,21,0.11) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        />

        {/* Smooth per-game ambient radial aura */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-all duration-700"
          style={{
            background: `radial-gradient(circle at 55% 45%, ${activeGame.accentColor}${
              theme === 'dark' ? '26' : '18'
            }, transparent 62%)`,
          }}
        />

        {/* Top Quiet Metadata Line */}
        <div className="relative z-10 flex items-center justify-between gap-4 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
          <span className="font-mono tabular-nums font-semibold text-[#111315] dark:text-white">
            0{activeIndex + 1} · {activeGame.shortTitle}
          </span>
          <span className="font-mono tabular-nums truncate">
            {activeGame.difficultyRange}
          </span>
        </div>

        {/* Center Oversized Live Kinetic Simulation on 3D-Tilting Pedestal */}
        <div className="relative z-10 flex-1 flex items-center justify-center py-8">
          <div
            ref={pedestalRef}
            style={{ transformStyle: 'preserve-3d' }}
            className="rounded-3xl bg-white/85 dark:bg-[#2F2F2F]/90 backdrop-blur-md border border-[#E8EAED] dark:border-white/14 px-10 py-9 shadow-[0_24px_60px_rgba(17,19,21,0.09)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.38)]"
          >
            <div ref={stageVisualRef} className="scale-110 sm:scale-125 origin-center">
              <KineticGamePreview key={activeGame.id} gameId={activeGame.id} />
            </div>
          </div>
        </div>

        {/* Bottom Spotlight Bar with Direct Play Action */}
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-[#E8EAED]/80 dark:border-white/[0.08]">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#111315] dark:text-white">
              {activeGame.title}
            </div>
            <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6] truncate">
              {activeGame.category} · {activeGame.sessionFormat}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectChallenge(activeGame.id)}
            className="h-11 px-6 rounded-xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-transform hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap shrink-0"
            style={{ backgroundColor: activeGame.accentColor }}
          >
            <span>Play {activeGame.shortTitle}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
