import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowLeft, Award, Play } from 'lucide-react';
import { getGameById } from '../data/gameCatalog';
import type { GameId, ThemeMode, UserAccountProfile } from '../types/platform';
import { InteractiveBriefingDemo } from './InteractiveBriefingDemo';
import { ThemeToggleButton } from './ThemeToggleButton';

interface GameBriefingScreenProps {
  gameId: GameId;
  account: UserAccountProfile;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBackToHub: () => void;
  onStartGame: () => void;
}

interface VisualStep {
  title: string;
  caption: string;
}

interface BriefingBlueprint {
  oneLiner: string;
  steps: [VisualStep, VisualStep, VisualStep];
  specs: [
    { label: string; value: string },
    { label: string; value: string },
    { label: string; value: string },
  ];
}

const BRIEFING_BLUEPRINTS: Record<GameId, BriefingBlueprint> = {
  motion: {
    oneLiner: 'Slide blocks around X walls. Guide the yellow ball home.',
    steps: [
      { title: 'Slide blocks', caption: 'Drag or tap colored pieces across open tiles.' },
      { title: 'Open a path', caption: 'Clear an orthogonal lane to the black hole.' },
      { title: 'Beat par', caption: 'Fewer moves earn higher efficiency bonuses.' },
    ],
    specs: [
      { label: 'Clock', value: '4:00 sprint' },
      { label: 'Score', value: '0–100 max' },
      { label: 'Bank', value: '150 puzzles' },
    ],
  },
  deductive: {
    oneLiner: 'Find the one symbol missing from the question mark.',
    steps: [
      { title: 'Scan row & col', caption: 'No symbol repeats in any row or column.' },
      { title: 'Eliminate', caption: 'Rule out every symbol already in line.' },
      { title: 'Stay accurate', caption: 'Score blends speed & accuracy (wrong −1).' },
    ],
    specs: [
      { label: 'Clock', value: '4:00 sprint' },
      { label: 'Score', value: '0–100 max' },
      { label: 'Bank', value: '150 grids' },
    ],
  },
  inductive: {
    oneLiner: 'Match the hidden rule shared by both example grids.',
    steps: [
      { title: 'Inspect examples', caption: 'Find the shared shape & geometric pattern.' },
      { title: 'Pick 2 matches', caption: 'Select the two option grids obeying that rule.' },
      { title: 'Scale to 4×4', caption: 'Patterns grow denser as your streak climbs.' },
    ],
    specs: [
      { label: 'Clock', value: '4:00 sprint' },
      { label: 'Score', value: '0–100 max' },
      { label: 'Bank', value: '150 puzzles' },
    ],
  },
  switch: {
    oneLiner: 'Pick the 4-digit code that routes top symbols to bottom.',
    steps: [
      { title: 'Read slots 1–4', caption: 'Top symbols sit in positions 1, 2, 3, and 4.' },
      { title: 'Trace the code', caption: 'Code 2 1 3 4 routes slot 2 first, slot 1 second.' },
      { title: 'Chain layers', caption: 'Scales from 1 layer up to 3-layer chains.' },
    ],
    specs: [
      { label: 'Clock', value: '4:00 sprint' },
      { label: 'Score', value: '0–100 max' },
      { label: 'Bank', value: '150 chains' },
    ],
  },
  grid: {
    oneLiner: 'Hold glowing dot positions while solving quick visual checks.',
    steps: [
      { title: 'Watch the flash', caption: 'Track each glowing yellow dot in sequence.' },
      { title: 'Verify check', caption: 'Alternates Mirror Symmetry & Matrix +/−.' },
      { title: 'Recall in order', caption: 'Dot span adapts 3→7 as your accuracy climbs.' },
    ],
    specs: [
      { label: 'Clock', value: '5:00 sprint' },
      { label: 'Score', value: '0–100 max' },
      { label: 'Bank', value: '150 checks' },
    ],
  },
};

export const GameBriefingScreen: React.FC<GameBriefingScreenProps> = ({
  gameId,
  account,
  theme,
  onToggleTheme,
  onBackToHub,
  onStartGame,
}) => {
  const game = getGameById(gameId);
  const stats = account.games[gameId];
  const blueprint = BRIEFING_BLUEPRINTS[gameId];

  const [activeStep, setActiveStep] = useState<number>(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const ctaRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setActiveStep(0);
  }, [gameId]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.from('.brief-stagger', { y: 16, opacity: 0, duration: 0.48, stagger: 0.055 }).from(
        '.brief-stage',
        { y: 20, scale: 0.97, opacity: 0, duration: 0.56 },
        '-=0.32'
      );
    }, root);

    return () => ctx.revert();
  }, [gameId]);

  const handleCtaPointerMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    const btn = ctaRef.current;
    if (!btn || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = btn.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 9;
    const dy = ((e.clientY - rect.top) / rect.height - 0.5) * 6;
    gsap.to(btn, { x: dx, y: dy, duration: 0.24, ease: 'power2.out' });
  }, []);

  const handleCtaPointerLeave = useCallback(() => {
    const btn = ctaRef.current;
    if (!btn) return;
    gsap.to(btn, { x: 0, y: 0, duration: 0.45, ease: 'elastic.out(1, 0.5)' });
  }, []);

  return (
    <div
      ref={rootRef}
      className="min-h-screen w-full bg-white dark:bg-[#1A1A1A] text-[#111315] dark:text-[#F1F3F4] flex flex-col transition-colors duration-300"
    >
      {/* Clean Minimal Top Bar */}
      <header className="w-full h-16 px-4 sm:px-6 lg:px-10 shrink-0">
        <div className="w-full max-w-[2000px] mx-auto h-full flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToHub}
            className="h-9 px-3 -ml-3 rounded-xl hover:bg-[#F1F3F4] dark:hover:bg-white/[0.08] text-sm font-medium text-[#3C4043] dark:text-[#E8EAED] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 text-[#5F6368] dark:text-[#A8A8A8]" aria-hidden="true" />
            <span>Games Hub</span>
          </button>

          <div className="flex items-center gap-3">
            <span className="text-xs text-[#5F6368] dark:text-[#A8A8A8] truncate max-w-[220px] hidden sm:inline">
              {account.email}
            </span>
            <ThemeToggleButton theme={theme} onToggleTheme={onToggleTheme} />
          </div>
        </div>
      </header>

      {/* Framed Architectural Dot-Grid Briefing Stage */}
      <main className="flex-1 flex flex-col px-4 sm:px-6 lg:px-10 pb-6 pt-1">
        <div className="relative flex-1 w-full max-w-[2000px] mx-auto rounded-[28px] border border-[#E8EAED] dark:border-white/[0.12] bg-[#FAFAFB] dark:bg-[#222222] overflow-hidden flex items-center px-6 sm:px-10 lg:px-14 py-8 sm:py-10 shadow-[0_1px_3px_rgba(17,19,21,0.03)]">
          {/* Crisp Architectural Dot-Grid Texture */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-70 dark:opacity-55"
            style={{
              backgroundImage:
                theme === 'dark'
                  ? 'radial-gradient(rgba(255,255,255,0.20) 1px, transparent 1px)'
                  : 'radial-gradient(rgba(17,19,21,0.11) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          />

          {/* Soft Dynamic Game-Colored Radial Aura on Right Side */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-[10%] -translate-y-1/2 w-[520px] h-[520px] rounded-full blur-3xl opacity-80"
            style={{
              background: `radial-gradient(circle, ${game.accentColor}${
                theme === 'dark' ? '26' : '1A'
              } 0%, transparent 68%)`,
            }}
          />

          <div className="relative z-10 w-full max-w-[1480px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* LEFT COLUMN: Ultra-Minimal Visual Briefing & Launch Controls */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <div>
                <div className="brief-stagger text-xs text-[#5F6368] dark:text-[#A8A8A8] font-medium">
                  {game.category}
                </div>

                <h1 className="brief-stagger mt-1.5 text-[32px] sm:text-[40px] font-semibold tracking-[-0.035em] leading-[1.06] text-[#111315] dark:text-white text-balance">
                  {game.title}
                </h1>

                <p className="brief-stagger mt-2.5 text-[15px] text-[#5F6368] dark:text-[#A8A8A8] leading-relaxed">
                  {blueprint.oneLiner}
                </p>
              </div>

              {/* 3 Synced Visual Micro-Steps (Zero Text Walls) */}
              <div className="brief-stagger divide-y divide-[#E8EAED] dark:divide-white/[0.10] border-y border-[#E8EAED] dark:border-white/[0.10]">
                {blueprint.steps.map((step, idx) => {
                  const isCurrent = activeStep === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveStep(idx)}
                      className="w-full py-3.5 text-left flex items-start gap-3.5 group focus-visible:outline-none"
                    >
                      <span
                        className={`font-mono tabular-nums text-xs font-bold mt-0.5 transition-colors ${
                          isCurrent
                            ? ''
                            : 'text-[#9AA0A6] dark:text-[#787878] group-hover:text-[#5F6368] dark:group-hover:text-[#B5B5B5]'
                        }`}
                        style={isCurrent ? { color: game.accentColor } : undefined}
                      >
                        0{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold transition-colors ${
                            isCurrent
                              ? 'text-[#111315] dark:text-white'
                              : 'text-[#5F6368] dark:text-[#A8A8A8] group-hover:text-[#111315] dark:group-hover:text-white'
                          }`}
                        >
                          {step.title}
                        </div>
                        <div className="mt-0.5 text-xs text-[#5F6368] dark:text-[#989898]">
                          {step.caption}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Crisp 3-Column Tabular Specs Strip */}
              <div className="brief-stagger grid grid-cols-3 gap-4">
                {blueprint.specs.map((spec) => (
                  <div key={spec.label}>
                    <div className="text-[11px] text-[#80868B] dark:text-[#909090]">
                      {spec.label}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-[#111315] dark:text-white">
                      {spec.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Quiet Inline Personal Record + Single Magnetic Primary CTA */}
              <div className="brief-stagger pt-2 flex flex-col gap-4">
                <div className="flex items-center gap-2 text-xs text-[#5F6368] dark:text-[#A8A8A8] font-mono tabular-nums">
                  <Award className="w-3.5 h-3.5 text-[#E37400] shrink-0" aria-hidden="true" />
                  {stats.runsPlayed > 0 ? (
                    <span>
                      Best{' '}
                      <strong className="text-[#111315] dark:text-white">
                        {stats.bestScore}/100
                      </strong>{' '}
                      · {stats.highestMilestone} · {stats.runsPlayed}{' '}
                      {stats.runsPlayed === 1 ? 'run' : 'runs'}
                    </span>
                  ) : (
                    <span className="font-sans">First run · Ready to set your benchmark</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    ref={ctaRef}
                    type="button"
                    onClick={onStartGame}
                    onPointerMove={handleCtaPointerMove}
                    onPointerLeave={handleCtaPointerLeave}
                    className="h-12 px-7 rounded-xl bg-[#1A73E8] hover:bg-[#1565D8] active:bg-[#1255B8] text-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 shadow-[0_10px_24px_rgba(26,115,232,0.28)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#222222] whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Start {game.shortTitle}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onBackToHub}
                    className="h-12 px-5 rounded-xl bg-white/90 dark:bg-[#282828] hover:bg-[#F1F3F4] dark:hover:bg-[#323232] border border-[#DADCE0] dark:border-white/14 text-sm font-medium text-[#3C4043] dark:text-[#E8EAED] transition-colors whitespace-nowrap"
                  >
                    Change Game
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Immersive Hands-On Playable Tutorial Sandbox */}
            <div className="brief-stage lg:col-span-7">
              <div
                className="rounded-[24px] bg-white/95 dark:bg-[#282828]/95 border border-[#DADCE0] dark:border-white/[0.14] backdrop-blur-xl p-6 sm:p-8 min-h-[420px] flex flex-col justify-between shadow-[0_18px_46px_rgba(17,19,21,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_24px_56px_rgba(0,0,0,0.38)]"
                style={theme === 'dark' ? { borderColor: `${game.accentColor}55` } : undefined}
              >
                {/* Sandbox Header Bar */}
                <div className="flex items-center justify-between gap-4 text-xs pb-4 border-b border-[#F1F3F4] dark:border-white/[0.09]">
                  <span className="font-semibold text-[#111315] dark:text-white">
                    Interactive Warm-Up
                  </span>
                  <span className="font-mono tabular-nums text-[#80868B] dark:text-[#A0A0A0]">
                    Step 0{activeStep + 1} / 03
                  </span>
                </div>

                {/* Live Playable Game Sandbox */}
                <div className="flex-1 flex items-center justify-center py-7">
                  <InteractiveBriefingDemo
                    key={gameId}
                    gameId={gameId}
                    theme={theme}
                    activeStep={activeStep}
                    onStepChange={setActiveStep}
                  />
                </div>

                {/* Quiet Footer Cue */}
                <div className="pt-3.5 border-t border-[#F1F3F4] dark:border-white/[0.09] flex items-center justify-between text-[11px] text-[#80868B] dark:text-[#989898]">
                  <span>Try directly above — no timer running</span>
                  <span className="font-mono tabular-nums" style={{ color: game.accentColor }}>
                    {game.shortTitle}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
