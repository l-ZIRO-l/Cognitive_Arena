import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowLeft, ArrowRight, Mail } from 'lucide-react';
import type { ThemeMode } from '../types/platform';
import { getAccountByEmail, isValidEmail, normalizeEmail } from '../utils/storage';
import { BrandLogo } from './BrandLogo';
import { ThemeToggleButton } from './ThemeToggleButton';

interface EmailLoginScreenProps {
  initialEmail?: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBackToLanding: () => void;
  onLogin: (email: string) => void;
}


export const EmailLoginScreen: React.FC<EmailLoginScreenProps> = ({
  initialEmail,
  theme,
  onToggleTheme,
  onBackToLanding,
  onLogin,
}) => {
  const [emailInput, setEmailInput] = useState(initialEmail ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isFocused, setIsFocused] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const inputWrapRef = useRef<HTMLDivElement | null>(null);
  const ctaRef = useRef<HTMLButtonElement | null>(null);

  const normalized = normalizeEmail(emailInput);
  const existingAccount = useMemo(
    () => (isValidEmail(normalized) ? getAccountByEmail(normalized) : null),
    [normalized]
  );

  const accountSummary = useMemo(() => {
    if (!existingAccount) return null;
    const entries = Object.values(existingAccount.games);
    const totalRuns = entries.reduce((sum, g) => sum + g.runsPlayed, 0);
    if (totalRuns === 0) return null;
    const playedGames = entries.filter((g) => g.runsPlayed > 0).length;
    const topScore = entries.reduce((max, g) => Math.max(max, g.bestScore), 0);
    return { totalRuns, playedGames, topScore };
  }, [existingAccount]);

  // Entrance & subtle ambient motion choreography
  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.from('.login-emblem', { y: 14, scale: 0.86, opacity: 0, duration: 0.5, ease: 'back.out(1.6)' })
        .from('.login-stagger', { y: 16, opacity: 0, duration: 0.52, stagger: 0.06 }, '-=0.28')
        .from(
          ['.login-ambient-left', '.login-ambient-right'],
          { y: 20, scale: 0.94, opacity: 0, duration: 0.7, stagger: 0.1 },
          '-=0.38'
        );

      gsap.to('.login-bob', {
        y: -7,
        duration: 3.1,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        stagger: 0.45,
      });

      gsap.to('.login-matrix-dot', {
        opacity: 0.22,
        scale: 0.82,
        duration: 1.5,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        stagger: { amount: 1.6, from: 'random' },
      });

      gsap.to('.login-clock-hand', {
        rotation: 360,
        transformOrigin: '50% 50%',
        duration: 14,
        repeat: -1,
        ease: 'none',
      });
    }, root);

    return () => ctx.revert();
  }, []);

  // Subtle pointer depth parallax on desktop ambient tiles & emblem
  const handleStagePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (!stage || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = stage.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;

    gsap.to('.login-ambient-left', { x: nx * -16, y: ny * -12, duration: 0.65, ease: 'power2.out', overwrite: 'auto' });
    gsap.to('.login-ambient-right', { x: nx * 16, y: ny * 12, duration: 0.65, ease: 'power2.out', overwrite: 'auto' });
    gsap.to('.login-emblem', { x: nx * 6, y: ny * 6, duration: 0.5, ease: 'power2.out', overwrite: 'auto' });
  }, []);

  const handleStagePointerLeave = useCallback(() => {
    gsap.to(['.login-ambient-left', '.login-ambient-right', '.login-emblem'], {
      x: 0,
      y: 0,
      duration: 0.65,
      ease: 'power3.out',
      overwrite: 'auto',
    });
  }, []);

  // Tactile magnetic hover on primary CTA
  const handleCtaPointerMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    const btn = ctaRef.current;
    if (!btn || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = btn.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 8;
    const dy = ((e.clientY - rect.top) / rect.height - 0.5) * 5;
    gsap.to(btn, { x: dx, y: dy, duration: 0.25, ease: 'power2.out', overwrite: 'auto' });
  }, []);

  const handleCtaPointerLeave = useCallback(() => {
    const btn = ctaRef.current;
    if (!btn) return;
    gsap.to(btn, { x: 0, y: 0, duration: 0.45, ease: 'elastic.out(1, 0.5)', overwrite: 'auto' });
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidEmail(emailInput)) {
      setError('Enter a valid email address.');
      if (inputWrapRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        gsap.fromTo(
          inputWrapRef.current,
          { x: -6 },
          { x: 0, duration: 0.36, ease: 'elastic.out(1, 0.25)' }
        );
      }
      return;
    }
    setError(null);
    onLogin(normalized);
  };

  return (
    <div
      ref={rootRef}
      className="min-h-screen w-full bg-white dark:bg-[#1A1A1A] text-[#111315] dark:text-[#F1F3F4] flex flex-col transition-colors duration-300"
    >
      {/* Clean 3-zone minimal top header matching LandingPage */}
      <header className="w-full h-16 px-4 sm:px-6 lg:px-10 shrink-0">
        <div className="w-full max-w-[2000px] mx-auto h-full flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2.5 text-[17px] font-semibold tracking-tight text-[#111315] dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded-lg"
          >
            <BrandLogo size="sm" />
            <span>Cognitive Arena</span>
          </button>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Home</span>
            </button>
            <ThemeToggleButton theme={theme} onToggleTheme={onToggleTheme} />
          </div>
        </div>
      </header>

      {/* Framed Architectural Dot-Grid Studio Canvas */}
      <main className="flex-1 flex flex-col px-4 sm:px-6 lg:px-10 pb-6 pt-1">
        <div
          ref={stageRef}
          onPointerMove={handleStagePointerMove}
          onPointerLeave={handleStagePointerLeave}
          className="relative flex-1 w-full max-w-[2000px] mx-auto min-h-[580px] rounded-[28px] border border-[#E8EAED] dark:border-white/[0.11] bg-[#FAFAFB] dark:bg-[#222222] overflow-hidden flex flex-col items-center justify-center px-5 sm:px-8 py-14 shadow-[0_1px_3px_rgba(17,19,21,0.03)]"
        >
          {/* Crisp Architectural Dot-Grid Surface */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-75 dark:opacity-65"
            style={{
              backgroundImage:
                theme === 'dark'
                  ? 'radial-gradient(rgba(255,255,255,0.20) 1px, transparent 1px)'
                  : 'radial-gradient(rgba(17,19,21,0.12) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          />

          {/* Soft Center Radial Glow + Subtle Edge Gradient Blend */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="w-[min(600px,90vw)] h-[360px] rounded-full bg-white/90 dark:bg-[#222222]/90 blur-3xl" />
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-b from-transparent to-[#FAFAFB] dark:to-[#222222]"
          />

          {/* Subtle Left Kinetic Accent Artifact (desktop only — keeps wide viewport balanced, zero clutter) */}
          <div
            aria-hidden="true"
            className="login-ambient-left hidden lg:block pointer-events-none absolute left-12 xl:left-24 2xl:left-40 top-1/2 -translate-y-1/2 select-none"
          >
            <div className="login-bob w-[164px] -rotate-6 rounded-2xl bg-white/85 dark:bg-[#282828]/90 border border-[#E8EAED] dark:border-white/[0.12] backdrop-blur-md p-5 shadow-[0_16px_36px_rgba(17,19,21,0.06)] dark:shadow-none">
              <div className="grid grid-cols-4 gap-2.5 place-items-center">
                {[1, 0, 0, 1, 0, 2, 1, 0, 0, 1, 0, 0, 1, 0, 2, 1].map((cell, i) => (
                  <span
                    key={i}
                    className={`login-matrix-dot w-3 h-3 rounded-full ${
                      cell === 2
                        ? 'bg-[#1A73E8]'
                        : cell === 1
                        ? 'bg-[#111315]/75 dark:bg-white/75'
                        : 'bg-[#DADCE0] dark:bg-white/14'
                    }`}
                  />
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#80868B] dark:text-[#A0A0A0]">
                <span>01 — 05</span>
                <span>L1–15</span>
              </div>
            </div>
          </div>

          {/* Subtle Right Kinetic Accent Artifact (desktop only) */}
          <div
            aria-hidden="true"
            className="login-ambient-right hidden lg:block pointer-events-none absolute right-12 xl:right-24 2xl:right-40 top-1/2 -translate-y-1/2 select-none"
          >
            <div className="login-bob w-[164px] rotate-6 rounded-2xl bg-white/85 dark:bg-[#282828]/90 border border-[#E8EAED] dark:border-white/[0.12] backdrop-blur-md p-5 shadow-[0_16px_36px_rgba(17,19,21,0.06)] dark:shadow-none flex flex-col items-center">
              <svg className="w-12 h-12" viewBox="0 0 48 48" fill="none">
                <rect
                  x="20.5"
                  y="4"
                  width="7"
                  height="3"
                  rx="1.5"
                  className="fill-[#111315] dark:fill-white"
                />
                <circle
                  cx="24"
                  cy="27"
                  r="14.5"
                  strokeWidth="2.2"
                  className="stroke-[#111315]/85 dark:stroke-white/85"
                />
                <line
                  x1="24"
                  y1="27"
                  x2="24"
                  y2="17"
                  stroke="#1A73E8"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  className="login-clock-hand"
                />
                <circle cx="24" cy="27" r="2.2" className="fill-[#111315] dark:fill-white" />
              </svg>
              <div className="mt-3.5 text-[11px] font-mono tabular-nums text-[#80868B] dark:text-[#7E8590]">
                Timed · Adaptive
              </div>
            </div>
          </div>

          {/* Single Focused Centered Studio Sign-In Card */}
          <div className="relative z-10 w-full max-w-[420px]">
            <div className="rounded-[24px] bg-white/95 dark:bg-[#282828]/95 border border-[#E8EAED] dark:border-white/[0.12] backdrop-blur-xl p-8 sm:p-10 shadow-[0_16px_44px_rgba(17,19,21,0.06)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.40)]">
              {/* Elevated 3D App Emblem */}
              <div className="flex flex-col items-center text-center">
                <div className="login-emblem w-14 h-14 rounded-2xl bg-white dark:bg-white/95 border border-[#E8EAED] dark:border-white/20 shadow-[0_10px_24px_rgba(17,19,21,0.08)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.40)] flex items-center justify-center mb-6">
                  <BrandLogo size="lg" inSurface />
                </div>

                <h1 className="login-stagger text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#111315] dark:text-white text-balance">
                  {accountSummary ? 'Welcome back' : 'Sign in'}
                </h1>

                <p className="login-stagger mt-2 text-sm text-[#5F6368] dark:text-[#A8A8A8]">
                  {accountSummary
                    ? 'Your local scores are ready.'
                    : 'Enter your email. No password needed.'}
                </p>
              </div>

              {/* Clean Minimal Form */}
              <form onSubmit={handleSubmit} className="login-stagger mt-8 space-y-4" noValidate>
                <div>
                  <label htmlFor="player-email" className="sr-only">
                    Email address
                  </label>
                  <div
                    ref={inputWrapRef}
                    className={`relative rounded-xl transition-all duration-200 ${
                      isFocused && !error
                        ? 'ring-4 ring-[#1A73E8]/15'
                        : error
                        ? 'ring-4 ring-[#D93025]/15'
                        : ''
                    }`}
                  >
                    <Mail
                      className={`w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                        error
                          ? 'text-[#D93025]'
                          : isFocused
                          ? 'text-[#1A73E8]'
                          : 'text-[#80868B]'
                      }`}
                      aria-hidden="true"
                    />
                    <input
                      id="player-email"
                      type="email"
                      autoComplete="email"
                      autoFocus
                      value={emailInput}
                      onFocus={() => setIsFocused(true)}
                      onBlur={() => setIsFocused(false)}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="you@example.com"
                      className={`w-full h-12 pl-11 pr-4 rounded-xl border text-[15px] text-[#111315] dark:text-white placeholder:text-[#9AA0A6] dark:placeholder:text-[#7E7E7E] bg-[#FAFAFB] dark:bg-[#1E1E1E] transition-colors focus:outline-none ${
                        error
                          ? 'border-[#D93025]'
                          : 'border-[#DADCE0] dark:border-white/15 hover:border-[#BDC1C6] dark:hover:border-white/28 focus:border-[#1A73E8] focus:bg-white dark:focus:bg-[#222222]'
                      }`}
                    />
                  </div>
                  {error && (
                    <p className="mt-2 text-xs text-[#D93025] pl-1" role="alert">
                      {error}
                    </p>
                  )}
                </div>

                {/* Ultra-clean single-line returning player summary (unboxed, tabular) */}
                {accountSummary && (
                  <div className="pt-1 pb-0.5 flex items-center justify-center gap-2 text-xs font-mono tabular-nums text-[#5F6368] dark:text-[#A8A8A8]">
                    <span>
                      {accountSummary.totalRuns}{' '}
                      {accountSummary.totalRuns === 1 ? 'run' : 'runs'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{accountSummary.playedGames}/5 games</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#111315] dark:text-white font-semibold">
                      Best {accountSummary.topScore.toLocaleString()}
                    </span>
                  </div>
                )}

                <button
                  ref={ctaRef}
                  type="submit"
                  onPointerMove={handleCtaPointerMove}
                  onPointerLeave={handleCtaPointerLeave}
                  className="group w-full h-12 px-6 rounded-xl bg-[#1A73E8] hover:bg-[#1565D8] active:bg-[#1255B8] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(26,115,232,0.26)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#282828] whitespace-nowrap"
                >
                  <span>Continue</span>
                  <ArrowRight
                    className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>
              </form>
            </div>

            {/* Quiet unboxed module strip below card */}
            <div className="login-stagger mt-7 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-[#80868B] dark:text-[#7E8590]">
              <span>Motion</span>
              <span aria-hidden="true">·</span>
              <span>Grid</span>
              <span aria-hidden="true">·</span>
              <span>Deductive</span>
              <span aria-hidden="true">·</span>
              <span>Inductive</span>
              <span aria-hidden="true">·</span>
              <span>Switch</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
