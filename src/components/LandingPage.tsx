import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, Check } from 'lucide-react';
import { GAME_CATALOG } from '../data/gameCatalog';
import type { GameId, ThemeMode, UserAccountProfile } from '../types/platform';
import { isValidEmail, normalizeEmail } from '../utils/storage';
import { AdaptivePlaygroundBand } from './AdaptivePlaygroundBand';
import { BrandLogo } from './BrandLogo';
import { ChallengeSpotlightShowcase } from './ChallengeSpotlightShowcase';
import { SwitchShape } from './SwitchShape';
import { ThemeToggleButton } from './ThemeToggleButton';

gsap.registerPlugin(ScrollTrigger);

interface LandingPageProps {
  theme: ThemeMode;
  account: UserAccountProfile | null;
  onToggleTheme: () => void;
  onLaunchArena: () => void;
  onSelectChallenge: (gameId: GameId) => void;
  onQuickEmailLogin: (email: string) => void;
}

const TYPING_PHRASES = [
  'all in one arena',
  'across five games',
  'faster every round',
  'with pure precision',
];


/**
 * Smooth typewriter hook cycling through crisp short phrases with realistic typing/deleting rhythm.
 */
function useTypewriter(phrases: string[]): string {
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [charCount, setCharCount] = useState(phrases[0].length);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhraseIdx(0);
      setCharCount(phrases[0].length);
      return;
    }

    const currentPhrase = phrases[phraseIdx];
    let delay = isDeleting ? 34 : 62;

    if (!isDeleting && charCount === currentPhrase.length) {
      delay = 1900;
    } else if (isDeleting && charCount === 0) {
      delay = 320;
    }

    const timer = window.setTimeout(() => {
      if (!isDeleting) {
        if (charCount < currentPhrase.length) {
          setCharCount((c) => c + 1);
        } else {
          setIsDeleting(true);
        }
      } else {
        if (charCount > 0) {
          setCharCount((c) => c - 1);
        } else {
          setIsDeleting(false);
          setPhraseIdx((i) => (i + 1) % phrases.length);
        }
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [phrases, phraseIdx, charCount, isDeleting]);

  return phrases[phraseIdx].slice(0, charCount);
}

/**
 * Tactile GSAP magnetic button (subtle spring pull on hover, crisp native cursor).
 */
const MagneticButton: React.FC<{
  children: React.ReactNode;
  onClick?: () => void;
  href?: string;
  className: string;
}> = ({ children, onClick, href, className }) => {
  const ref = useRef<HTMLElement | null>(null);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = el.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 10;
    const dy = ((e.clientY - rect.top) / rect.height - 0.5) * 8;
    gsap.to(el, { x: dx, y: dy, duration: 0.28, ease: 'power2.out' });
  }, []);

  const handlePointerLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    gsap.to(el, { x: 0, y: 0, duration: 0.45, ease: 'elastic.out(1, 0.5)' });
  }, []);

  if (href) {
    return (
      <a
        ref={ref as React.RefObject<HTMLAnchorElement>}
        href={href}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={className}
      >
        {children}
      </a>
    );
  }

  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={className}
    >
      {children}
    </button>
  );
};

export const LandingPage: React.FC<LandingPageProps> = ({
  theme,
  account,
  onToggleTheme,
  onLaunchArena,
  onSelectChallenge,
  onQuickEmailLogin,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const heroStageRef = useRef<HTMLDivElement | null>(null);
  const [quickEmail, setQuickEmail] = useState(account?.email ?? '');
  const [emailError, setEmailError] = useState<string | null>(null);

  const typedLine = useTypewriter(TYPING_PHRASES);

  // Subtle depth parallax on the 4 ChronoTask-style floating hero widgets
  const handleHeroPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const stage = heroStageRef.current;
    if (!stage || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = stage.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;

    gsap.to('.hero-float-tl', { x: nx * -18, y: ny * -14, duration: 0.65, ease: 'power2.out', overwrite: 'auto' });
    gsap.to('.hero-float-tr', { x: nx * 20, y: ny * -14, duration: 0.65, ease: 'power2.out', overwrite: 'auto' });
    gsap.to('.hero-float-bl', { x: nx * -16, y: ny * 16, duration: 0.65, ease: 'power2.out', overwrite: 'auto' });
    gsap.to('.hero-float-br', { x: nx * 18, y: ny * 16, duration: 0.65, ease: 'power2.out', overwrite: 'auto' });
    gsap.to('.hero-center-badge', { x: nx * 8, y: ny * 8, duration: 0.55, ease: 'power2.out', overwrite: 'auto' });
  }, []);

  const handleHeroPointerLeave = useCallback(() => {
    gsap.to(
      ['.hero-float-tl', '.hero-float-tr', '.hero-float-bl', '.hero-float-br', '.hero-center-badge'],
      { x: 0, y: 0, duration: 0.7, ease: 'power3.out', overwrite: 'auto' }
    );
  }, []);

  // Master GSAP + ScrollTrigger choreography
  useEffect(() => {
    const root = pageRef.current;
    if (!root) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      // 1. Top spectrum scroll progress rail
      gsap.to('.gsap-scroll-bar', {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: root,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 0.2,
        },
      });

      // 2. Hero Studio Entrance Timeline
      const heroTl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      heroTl
        .from('.hero-center-badge', { y: 20, scale: 0.86, opacity: 0, duration: 0.6, ease: 'back.out(1.6)' })
        .from('.hero-headline', { y: 24, opacity: 0, duration: 0.7 }, '-=0.35')
        .from('.hero-sub', { y: 14, opacity: 0, duration: 0.5 }, '-=0.4')
        .from('.hero-cta', { y: 14, scale: 0.94, opacity: 0, duration: 0.5 }, '-=0.32')
        .from(
          ['.hero-float-tl', '.hero-float-tr', '.hero-float-bl', '.hero-float-br'],
          { y: 28, scale: 0.92, opacity: 0, duration: 0.75, stagger: 0.08, ease: 'power3.out' },
          '-=0.45'
        );

      // Gentle ambient levitation on the floating 3D badges & stopwatch needle
      gsap.to('.hero-bob-slow', {
        y: -7,
        duration: 2.8,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        stagger: 0.35,
      });

      gsap.to('.hero-stopwatch-hand', {
        rotation: 360,
        transformOrigin: '50% 50%',
        duration: 12,
        repeat: -1,
        ease: 'none',
      });

      // Animate progress bars inside bottom-left Live Progress card
      gsap.from('.hero-progress-fill', {
        scaleX: 0,
        duration: 1.2,
        delay: 0.55,
        stagger: 0.16,
        ease: 'power3.out',
      });

      // Gentle scroll-scrubbed drift for the 4 corner cards (keeps every card safely inside frame)
      gsap.to('.hero-float-tl', {
        yPercent: -6,
        xPercent: -4,
        ease: 'none',
        scrollTrigger: { trigger: '#top', start: 'top 64px', end: 'bottom top', scrub: 1 },
      });
      gsap.to('.hero-float-tr', {
        yPercent: -6,
        xPercent: 4,
        ease: 'none',
        scrollTrigger: { trigger: '#top', start: 'top 64px', end: 'bottom top', scrub: 1 },
      });
      gsap.to('.hero-float-bl', {
        yPercent: 6,
        xPercent: -4,
        ease: 'none',
        scrollTrigger: { trigger: '#top', start: 'top 64px', end: 'bottom top', scrub: 1 },
      });
      gsap.to('.hero-float-br', {
        yPercent: 6,
        xPercent: 4,
        ease: 'none',
        scrollTrigger: { trigger: '#top', start: 'top 64px', end: 'bottom top', scrub: 1 },
      });

      // 3. Smooth ScrollTrigger reveal for the interactive Spotlight Showcase
      gsap.from('.gsap-spotlight-wrap', {
        y: 36,
        opacity: 0,
        duration: 0.78,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '#challenges',
          start: 'top 78%',
          once: true,
        },
      });

      // 4. Interactive Adaptive Playground reveal
      gsap.from('.gsap-playground-band', {
        y: 38,
        scale: 0.98,
        opacity: 0,
        duration: 0.78,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '#rhythm',
          start: 'top 80%',
          once: true,
        },
      });

      // 5. Monumental Footer wordmark smooth masked reveal
      gsap.from('.gsap-footer-wordmark', {
        yPercent: 95,
        opacity: 0,
        duration: 0.95,
        ease: 'power4.out',
        scrollTrigger: {
          trigger: '#site-footer',
          start: 'top 86%',
          once: true,
        },
      });
    }, root);

    return () => ctx.revert();
  }, []);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeEmail(quickEmail);
    if (!isValidEmail(cleaned)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailError(null);
    onQuickEmailLogin(cleaned);
  };

  return (
    <div
      ref={pageRef}
      className="min-h-screen w-full bg-white dark:bg-[#1A1A1A] text-[#111315] dark:text-[#F1F3F4] transition-colors duration-300"
    >
      {/* Razor-thin GSAP scroll-scrubbed progress bar */}
      <div
        aria-hidden="true"
        className="gsap-scroll-bar fixed top-0 left-0 right-0 z-50 h-[2px] origin-left scale-x-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, #1A73E8 0%, #00897B 50%, #F9AB00 100%)',
        }}
      />

      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 w-full h-16 bg-white/85 dark:bg-[#1A1A1A]/85 backdrop-blur-xl px-4 sm:px-6 lg:px-10">
        <div className="w-full max-w-[2000px] mx-auto h-full flex items-center justify-between gap-3 sm:gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 text-[16px] sm:text-[17px] font-semibold tracking-tight text-[#111315] dark:text-white whitespace-nowrap shrink-0"
          >
            <BrandLogo size="sm" />
            <span>Cognitive Arena</span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-[#5F6368] dark:text-[#9AA0A6]"
          >
            <a
              href="#challenges"
              className="hover:text-[#111315] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Challenges
            </a>
            <a
              href="#rhythm"
              className="hover:text-[#111315] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Mechanics
            </a>
            <a
              href="#site-footer"
              className="hover:text-[#111315] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Directory
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <ThemeToggleButton theme={theme} onToggleTheme={onToggleTheme} />
            <MagneticButton
              onClick={onLaunchArena}
              className="h-9 px-4 sm:px-5 rounded-xl bg-[#1A73E8] hover:bg-[#1565D8] active:bg-[#1255B8] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-[0_6px_16px_rgba(26,115,232,0.26)] transition-colors whitespace-nowrap shrink-0"
            >
              <span>{account ? 'Open Hub' : 'Sign In'}</span>
            </MagneticButton>
          </div>
        </div>
      </header>

      {/* HERO SECTION: Framed Dot-Grid Tactile Studio Canvas + 4 Floating Widgets + Live Typing */}
      <section
        id="top"
        className="relative w-full bg-gradient-to-b from-white via-white to-[#F8F9FA] dark:from-[#1A1A1A] dark:via-[#1A1A1A] dark:to-[#1F1F1F] px-4 sm:px-6 lg:px-10 pt-2 pb-14"
      >
        <div
          ref={heroStageRef}
          onPointerMove={handleHeroPointerMove}
          onPointerLeave={handleHeroPointerLeave}
          className="relative w-full max-w-[2000px] mx-auto min-h-[640px] lg:min-h-[calc(100dvh-92px)] lg:max-h-[920px] rounded-[28px] border border-[#E8EAED] dark:border-white/[0.11] bg-[#FAFAFB] dark:bg-[#222222] overflow-hidden flex items-center justify-center px-6 py-24 shadow-[0_1px_3px_rgba(17,19,21,0.03)]"
        >
          {/* Crisp Architectural Micro Dot-Grid Pattern */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-75 dark:opacity-65"
            style={{
              backgroundImage:
                theme === 'dark'
                  ? 'radial-gradient(rgba(255,255,255,0.20) 1px, transparent 1px)'
                  : 'radial-gradient(rgba(17,19,21,0.13) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          />

          {/* Soft radial light bloom at center so headline pops with zero visual noise */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="w-[min(720px,90vw)] h-[380px] rounded-full bg-white/85 dark:bg-[#222222]/85 blur-3xl" />
          </div>

          {/* Seamless bottom gradient feather inside the rounded stage */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 inset-x-0 h-28 bg-gradient-to-b from-transparent to-[#F8F9FA]/90 dark:to-[#1F1F1F]/90 z-[2]"
          />

          {/* TOP-LEFT FLOATING WIDGET: Tilted Sticky Note + 3D Blue Checkmark Tile */}
          <button
            type="button"
            onClick={() => onSelectChallenge('grid')}
            aria-label="Open Grid Challenge"
            className="hero-float-tl hidden lg:block absolute top-14 left-10 xl:left-16 2xl:left-28 z-10 text-left focus-visible:outline-none group"
          >
            <div className="hero-bob-slow relative w-[205px] -rotate-6 group-hover:-rotate-3 transition-transform duration-300">
              {/* Subtle translucent backing card */}
              <div className="absolute -bottom-10 left-5 w-[160px] h-[120px] rounded-2xl bg-white/75 dark:bg-white/[0.06] border border-[#E8EAED] dark:border-white/10 backdrop-blur-sm rotate-12 shadow-sm" />

              {/* Tactile yellow sticky note */}
              <div className="relative rounded-md bg-[#FFF3A1] dark:bg-[#FDE272] text-[#202124] p-5 pt-6 shadow-[0_14px_30px_rgba(17,19,21,0.10)]">
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#EA4335] shadow-xs ring-2 ring-white/80" />
                <p className="text-[13px] font-medium leading-[1.5] italic tracking-tight">
                  Remember every glowing dot, verify the matrix, beat the 5-minute clock.
                </p>
              </div>

              {/* Overlapping 3D Blue Check Squircle */}
              <div className="absolute -bottom-8 left-7 w-14 h-14 rounded-2xl bg-white dark:bg-[#323232] border border-[#E8EAED] dark:border-white/15 shadow-[0_14px_28px_rgba(17,19,21,0.14)] flex items-center justify-center rotate-6 group-hover:scale-105 transition-transform">
                <span className="w-8 h-8 rounded-lg bg-[#1A73E8] text-white flex items-center justify-center shadow-xs">
                  <Check className="w-4.5 h-4.5 stroke-[2.8]" aria-hidden="true" />
                </span>
              </div>
            </div>
          </button>

          {/* TOP-RIGHT FLOATING WIDGET: 3D Stopwatch Squircle + Tilted Session Card */}
          <button
            type="button"
            onClick={() => onSelectChallenge('motion')}
            aria-label="Open Motion Challenge"
            className="hero-float-tr hidden lg:block absolute top-12 right-10 xl:right-16 2xl:right-28 z-10 text-left focus-visible:outline-none group"
          >
            <div className="hero-bob-slow relative w-[235px] rotate-6 group-hover:rotate-3 transition-transform duration-300">
              {/* Tilted Glass Session Folder Card */}
              <div className="ml-8 rounded-2xl bg-white/92 dark:bg-[#282828]/95 border border-[#E8EAED] dark:border-white/12 backdrop-blur-md p-4 shadow-[0_16px_34px_rgba(17,19,21,0.09)]">
                <div className="text-[11px] font-semibold text-[#111315] dark:text-white">
                  Active Run
                </div>
                <div className="mt-2.5 p-3 rounded-xl bg-[#F8F9FA] dark:bg-white/[0.05] border border-[#E8EAED] dark:border-white/[0.08]">
                  <div className="text-xs font-semibold text-[#202124] dark:text-white">
                    Motion Challenge
                  </div>
                  <div className="text-[11px] text-[#5F6368] dark:text-[#A8A8A8] mt-0.5">
                    Spatial pathfinding sprint
                  </div>
                  <div className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#E8F0FE] dark:bg-[#1A73E8]/20 text-[#1A73E8] dark:text-[#8AB4F8] font-mono tabular-nums text-[11px] font-semibold">
                    <span>04:00 · Level 1 → 15</span>
                  </div>
                </div>
              </div>

              {/* Overlapping 3D Animated Stopwatch Squircle */}
              <div className="absolute top-7 -left-2 w-14 h-14 rounded-2xl bg-white dark:bg-[#323232] border border-[#E8EAED] dark:border-white/15 shadow-[0_14px_28px_rgba(17,19,21,0.14)] flex items-center justify-center -rotate-12 group-hover:scale-105 transition-transform">
                <svg className="w-8 h-8" viewBox="0 0 36 36" fill="none" aria-hidden="true">
                  <rect x="15.5" y="3" width="5" height="2.5" rx="1" className="fill-[#111315] dark:fill-white" />
                  <circle cx="18" cy="20" r="11" strokeWidth="2.2" className="stroke-[#111315] dark:stroke-white" />
                  <line
                    x1="18"
                    y1="20"
                    x2="18"
                    y2="13"
                    stroke="#EA4335"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    className="hero-stopwatch-hand"
                  />
                  <circle cx="18" cy="20" r="1.8" className="fill-[#111315] dark:fill-white" />
                </svg>
              </div>
            </div>
          </button>

          {/* BOTTOM-LEFT FLOATING WIDGET: Tilted Live Progress Card */}
          <button
            type="button"
            onClick={() => onSelectChallenge('switch')}
            aria-label="Open Switch Challenge"
            className="hero-float-bl hidden lg:block absolute bottom-10 left-10 xl:left-16 2xl:left-28 z-10 text-left focus-visible:outline-none group"
          >
            <div className="w-[248px] -rotate-3 group-hover:-rotate-1 transition-transform duration-300 rounded-2xl bg-white/95 dark:bg-[#282828]/95 border border-[#E8EAED] dark:border-white/12 backdrop-blur-md p-4 pb-5 shadow-[0_18px_38px_rgba(17,19,21,0.09)]">
              <div className="text-xs font-semibold text-[#111315] dark:text-white mb-3">
                Live progress
              </div>

              <div className="space-y-3">
                <div className="p-2.5 rounded-xl bg-[#F8F9FA] dark:bg-white/[0.05] border border-[#E8EAED] dark:border-white/[0.08]">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#202124] dark:text-white">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded bg-[#EA4335] text-white text-[9px] font-mono font-bold flex items-center justify-center">
                        1
                      </span>
                      <span>Deductive Grid</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#5F6368] dark:text-[#A8A8A8]">
                      72%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-[#E8EAED] dark:bg-white/10 overflow-hidden">
                    <div className="hero-progress-fill h-full w-[72%] origin-left rounded-full bg-[#1A73E8]" />
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[#F8F9FA] dark:bg-white/[0.05] border border-[#E8EAED] dark:border-white/[0.08]">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#202124] dark:text-white">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded bg-[#0F9D58] text-white text-[9px] font-mono font-bold flex items-center justify-center">
                        2
                      </span>
                      <span>Switch Layers</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#5F6368] dark:text-[#A8A8A8]">
                      94%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-[#E8EAED] dark:bg-white/10 overflow-hidden">
                    <div className="hero-progress-fill h-full w-[94%] origin-left rounded-full bg-[#0F9D58]" />
                  </div>
                </div>
              </div>
            </div>
          </button>

          {/* BOTTOM-RIGHT FLOATING WIDGET: 5 Live Games + 3 Elevated 3D Emblem Squircle Tiles */}
          <a
            href="#challenges"
            aria-label="Explore all 5 live games"
            className="hero-float-br hidden lg:block absolute bottom-10 right-10 xl:right-16 2xl:right-28 z-10 text-left focus-visible:outline-none group"
          >
            <div className="w-[242px] rotate-3 group-hover:rotate-1 transition-transform duration-300 rounded-2xl bg-white/95 dark:bg-[#282828]/95 border border-[#E8EAED] dark:border-white/12 backdrop-blur-md p-4 pb-6 shadow-[0_18px_38px_rgba(17,19,21,0.09)]">
              <div className="text-xs font-semibold text-[#111315] dark:text-white mb-4">
                5 Live Modules
              </div>
              <div className="flex items-center justify-center gap-2.5">
                {/* Tile 1: Motion Ball */}
                <div className="w-14 h-14 rounded-2xl bg-white dark:bg-[#333333] border border-[#E8EAED] dark:border-white/12 shadow-[0_10px_22px_rgba(17,19,21,0.10)] flex items-center justify-center -rotate-8 group-hover:-rotate-3 transition-transform">
                  <span className="w-6 h-6 rounded-full bg-[#FBBC04] ring-4 ring-[#FBBC04]/25" />
                </div>
                {/* Tile 2: Grid Dot Matrix */}
                <div className="w-14 h-14 rounded-2xl bg-white dark:bg-[#333333] border border-[#E8EAED] dark:border-white/12 shadow-[0_12px_26px_rgba(17,19,21,0.12)] flex items-center justify-center -translate-y-1.5 group-hover:-translate-y-2.5 transition-transform">
                  <div className="grid grid-cols-3 gap-1">
                    {[1, 0, 1, 0, 1, 0, 1, 0, 1].map((on, i) => (
                      <span
                        key={i}
                        className={`w-1.5 h-1.5 rounded-full ${
                          on ? 'bg-[#00897B]' : 'bg-[#DADCE0] dark:bg-white/15'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {/* Tile 3: Switch Shape */}
                <div className="w-14 h-14 rounded-2xl bg-white dark:bg-[#333333] border border-[#E8EAED] dark:border-white/12 shadow-[0_10px_22px_rgba(17,19,21,0.10)] flex items-center justify-center rotate-8 group-hover:rotate-3 transition-transform">
                  <SwitchShape shape={1} size={22} />
                </div>
              </div>
            </div>
          </a>

          {/* CENTER FOCAL HERO CONTENT */}
          <div className="relative z-10 max-w-[680px] mx-auto text-center flex flex-col items-center">
            {/* Elevated 3D Squircle Center App Icon */}
            <div className="hero-center-badge w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-[20px] bg-white dark:bg-white/95 border border-[#E8EAED] dark:border-white/20 shadow-[0_14px_34px_rgba(17,19,21,0.10)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.45)] flex items-center justify-center mb-7">
              <BrandLogo size="lg" inSurface />
            </div>

            {/* Iconic Two-Tone Display Headline with Live Typewriter Line 2 */}
            <h1 className="hero-headline text-[clamp(2.45rem,5.2vw,4.35rem)] font-semibold tracking-[-0.038em] leading-[1.08] text-[#111315] dark:text-white text-balance">
              <span className="block">Think, solve and adapt</span>
              <span className="block text-[#8A919C] dark:text-[#8E95A0] min-h-[1.15em]">
                <span>{typedLine}</span>
                <span
                  aria-hidden="true"
                  className="inline-block w-[3px] h-[0.82em] ml-1 align-[-0.06em] rounded-full bg-[#1A73E8] animate-pulse"
                />
              </span>
            </h1>

            {/* Crisp 1-Line Subtitle */}
            <p className="hero-sub mt-5 text-[15px] sm:text-base text-[#5F6368] dark:text-[#9AA0A6] max-w-[440px]">
              Sharpen spatial, logical, pattern, switch, and working-memory speed.
            </p>

            {/* Vibrant Primary Electric-Blue CTA */}
            <div className="hero-cta mt-8 flex flex-wrap items-center justify-center gap-3">
              <MagneticButton
                onClick={onLaunchArena}
                className="h-12 px-7 rounded-xl bg-[#1A73E8] hover:bg-[#1565D8] active:bg-[#1255B8] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(26,115,232,0.28)] transition-colors whitespace-nowrap"
              >
                <span>{account ? 'Open Games Hub' : 'Start training free'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </MagneticButton>

              <MagneticButton
                href="#challenges"
                className="h-12 px-6 rounded-xl bg-white/90 dark:bg-white/[0.06] hover:bg-[#F1F3F4] dark:hover:bg-white/[0.12] border border-[#DADCE0] dark:border-white/15 text-[#202124] dark:text-white text-sm font-medium inline-flex items-center justify-center transition-colors whitespace-nowrap"
              >
                Explore 5 games
              </MagneticButton>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: INTERACTIVE SPLIT-STAGE CHALLENGE SPOTLIGHT */}
      <section
        id="challenges"
        className="relative w-full bg-gradient-to-b from-[#F8F9FA] via-[#F8F9FA] to-[#F3F5F8] dark:from-[#1F1F1F] dark:via-[#1F1F1F] dark:to-[#1C1C1C] pt-10 pb-28 px-4 sm:px-6 lg:px-10"
      >
        <div className="gsap-spotlight-wrap w-full max-w-[2000px] mx-auto">
          <h2 className="text-3xl sm:text-[42px] font-semibold tracking-[-0.03em] text-[#202124] dark:text-white leading-[1.08]">
            Five live challenges.
          </h2>

          <ChallengeSpotlightShowcase
            theme={theme}
            onSelectChallenge={onSelectChallenge}
          />
        </div>
      </section>

      {/* SECTION 3: LIVE INTERACTIVE ADAPTIVE PLAYGROUND (HIGH-CONTRAST STUDIO BAND) */}
      <section
        id="rhythm"
        className="relative w-full bg-gradient-to-b from-[#F3F5F8] via-white to-white dark:from-[#1C1C1C] dark:via-[#1A1A1A] dark:to-[#1A1A1A] pt-12 pb-24 px-4 sm:px-6 lg:px-10"
      >
        <div className="w-full max-w-[2000px] mx-auto">
          <AdaptivePlaygroundBand onLaunchArena={onLaunchArena} />
        </div>
      </section>

      {/* FULL-VIEWPORT MONUMENTAL EDITORIAL FOOTER */}
      <footer
        id="site-footer"
        className="relative w-full min-h-[100dvh] flex flex-col border-t border-[#E8EAED] dark:border-white/[0.08] bg-gradient-to-b from-white via-[#F9FAFB] to-white dark:from-[#1A1A1A] dark:via-[#202020] dark:to-[#1A1A1A] pt-24 sm:pt-28 lg:pt-32 pb-8 sm:pb-10 px-4 sm:px-6 lg:px-10 overflow-hidden"
      >
        <div className="w-full max-w-[2000px] mx-auto flex-1 flex flex-col justify-between gap-12 lg:gap-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-start">
            <div className="lg:col-span-5 max-w-[400px]">
              <h2 className="text-[26px] sm:text-[32px] font-bold tracking-[-0.03em] leading-[1.08] text-[#111315] dark:text-white">
                Join the Cognitive
                <br />
                Arena movement
              </h2>

              {account ? (
                <div className="mt-8">
                  <button
                    type="button"
                    onClick={onLaunchArena}
                    className="group w-full pb-2.5 border-b-2 border-[#111315] dark:border-white flex items-center justify-between text-xs font-semibold tracking-wider text-[#111315] dark:text-white hover:text-[#1A73E8] dark:hover:text-[#8AB4F8] hover:border-[#1A73E8] dark:hover:border-[#8AB4F8] transition-colors"
                  >
                    <span className="truncate">{account.email}</span>
                    <span className="inline-flex items-center gap-1 shrink-0 ml-3">
                      <span>OPEN HUB</span>
                      <ArrowRight
                        className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleQuickSubmit} noValidate className="mt-8">
                  <div className="flex items-center border-b-2 border-[#111315] dark:border-white/85 pb-2 focus-within:border-[#1A73E8] dark:focus-within:border-[#8AB4F8] transition-colors">
                    <input
                      type="email"
                      value={quickEmail}
                      onChange={(e) => {
                        setQuickEmail(e.target.value);
                        if (emailError) setEmailError(null);
                      }}
                      placeholder="Email address"
                      aria-label="Email address"
                      className="flex-1 bg-transparent text-sm text-[#111315] dark:text-white placeholder:text-[#80868B] focus:outline-none min-w-0"
                    />
                    <button
                      type="submit"
                      className="ml-3 text-xs font-bold tracking-wider text-[#111315] dark:text-white hover:text-[#1A73E8] dark:hover:text-[#8AB4F8] transition-colors whitespace-nowrap shrink-0"
                    >
                      OK
                    </button>
                  </div>
                  {emailError && (
                    <p className="mt-2 text-xs text-[#D93025]" role="alert">
                      {emailError}
                    </p>
                  )}
                </form>
              )}

              <div className="mt-4 inline-flex items-center gap-2 px-2.5 py-1 bg-[#FBBC04] text-[#111315] text-[11px] font-bold tracking-wide">
                <span>5 ADAPTIVE GAMES · INSTANT ACCESS</span>
              </div>
            </div>

            <div className="lg:col-span-6 lg:col-start-7 grid grid-cols-2 sm:grid-cols-3 gap-8 text-left">
              <div>
                <div className="text-xs font-bold tracking-wide text-[#111315] dark:text-white mb-4">
                  Challenges
                </div>
                <ul className="space-y-2.5 text-sm sm:text-[15px] text-[#5F6368] dark:text-[#9AA0A6]">
                  {GAME_CATALOG.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => onSelectChallenge(g.id)}
                        className="hover:text-[#111315] dark:hover:text-white transition-colors"
                      >
                        {g.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="text-xs font-bold tracking-wide text-[#111315] dark:text-white mb-4">
                  Explore
                </div>
                <ul className="space-y-2.5 text-sm sm:text-[15px] text-[#5F6368] dark:text-[#9AA0A6]">
                  <li>
                    <a
                      href="#top"
                      className="hover:text-[#111315] dark:hover:text-white transition-colors"
                    >
                      Overview
                    </a>
                  </li>
                  <li>
                    <a
                      href="#challenges"
                      className="hover:text-[#111315] dark:hover:text-white transition-colors"
                    >
                      Live Previews
                    </a>
                  </li>
                  <li>
                    <a
                      href="#rhythm"
                      className="hover:text-[#111315] dark:hover:text-white transition-colors"
                    >
                      Adaptive Tiers
                    </a>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={onLaunchArena}
                      className="hover:text-[#111315] dark:hover:text-white transition-colors"
                    >
                      {account ? 'Games Hub' : 'Sign In'}
                    </button>
                  </li>
                </ul>
              </div>

              <div className="col-span-2 sm:col-span-1">
                <div className="text-xs font-bold tracking-wide text-[#111315] dark:text-white mb-4">
                  Display
                </div>
                <ul className="space-y-2.5 text-sm sm:text-[15px] text-[#5F6368] dark:text-[#9AA0A6]">
                  <li>
                    <button
                      type="button"
                      onClick={onToggleTheme}
                      className="hover:text-[#111315] dark:hover:text-white transition-colors"
                    >
                      {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
                    </button>
                  </li>
                  <li className="text-xs text-[#80868B] pt-1">Local Profiles</li>
                  <li className="text-xs text-[#80868B]">Keyboard Ready</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Monumental Full-Width Editorial Brand Wordmark */}
          <div className="@container my-auto py-8 sm:py-12 overflow-hidden">
            <div
              className="gsap-footer-wordmark w-full text-center font-extrabold italic tracking-[-0.055em] leading-[0.88] text-[#111315] dark:text-white select-none whitespace-nowrap pr-[0.06em]"
              style={{ fontSize: 'clamp(1.25rem, 11.3cqi, 13.5rem)' }}
            >
              COGNITIVE ARENA
            </div>
          </div>

          <div className="pt-6 border-t border-[#E8EAED] dark:border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
            <div className="flex items-center gap-3 font-medium">
              <span>Spatial</span>
              <span aria-hidden="true">·</span>
              <span>Deductive</span>
              <span aria-hidden="true">·</span>
              <span>Inductive</span>
              <span aria-hidden="true">·</span>
              <span>Switch</span>
              <span aria-hidden="true">·</span>
              <span>Memory</span>
            </div>

            <div className="flex items-center gap-4">
              <span>© {new Date().getFullYear()} Cognitive Arena</span>
              <ThemeToggleButton theme={theme} onToggleTheme={onToggleTheme} showLabel />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
