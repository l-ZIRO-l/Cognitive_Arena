import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowRight, Building2, LogOut, ShieldCheck, Shuffle } from 'lucide-react';
import { GAME_CATALOG } from '../data/gameCatalog';
import type { AuthSessionUser, GameId, ThemeMode, UserAccountProfile } from '../types/platform';
import { KineticGamePreview } from './KineticGamePreview';
import { BrandLogo, ThemeToggleButton } from './primitives';

interface GameHubScreenProps {
  account: UserAccountProfile;
  authUser?: AuthSessionUser | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBackToLanding: () => void;
  onSelectGame: (gameId: GameId) => void;
  onOpenOwnerConsole?: () => void;
  onOpenOrgPortal?: () => void;
  onSignOut: () => void;
}

type HubFilter = 'all' | 'spatial' | 'logic';

interface ModuleMeta {
  index: string;
  shortName: string;
  microPitch: string;
  timing: string;
  tierLabel: string;
  group: 'spatial' | 'logic';
  accent: string;
  glowLight: string;
  glowDark: string;
}

const MODULE_META: Record<GameId, ModuleMeta> = {
  motion: {
    index: '01',
    shortName: 'Motion',
    microPitch: 'Slide blocks. Clear the path.',
    timing: '4 min sprint',
    tierLabel: '3×5 → 7×7',
    group: 'spatial',
    accent: '#E37400',
    glowLight: 'rgba(249, 171, 0, 0.16)',
    glowDark: 'rgba(251, 188, 4, 0.16)',
  },
  deductive: {
    index: '02',
    shortName: 'Deductive',
    microPitch: 'Eliminate rows. Find the symbol.',
    timing: '4 min sprint',
    tierLabel: '3×3 → 5×5',
    group: 'logic',
    accent: '#1A73E8',
    glowLight: 'rgba(26, 115, 232, 0.14)',
    glowDark: 'rgba(66, 133, 244, 0.18)',
  },
  inductive: {
    index: '03',
    shortName: 'Inductive',
    microPitch: 'Spot the rule. Match the pair.',
    timing: '4 min sprint',
    tierLabel: '3×3 → 4×4',
    group: 'logic',
    accent: '#9334E6',
    glowLight: 'rgba(147, 52, 230, 0.13)',
    glowDark: 'rgba(161, 66, 244, 0.18)',
  },
  switch: {
    index: '04',
    shortName: 'Switch',
    microPitch: 'Trace codes. Route every layer.',
    timing: '4 min sprint',
    tierLabel: '1 → 3 layers',
    group: 'logic',
    accent: '#0F9D58',
    glowLight: 'rgba(15, 157, 88, 0.14)',
    glowDark: 'rgba(52, 168, 83, 0.18)',
  },
  grid: {
    index: '05',
    shortName: 'Grid',
    microPitch: 'Flash, verify, recall in order.',
    timing: '5 min sprint',
    tierLabel: '3 → 7 dots',
    group: 'spatial',
    accent: '#00897B',
    glowLight: 'rgba(0, 137, 123, 0.15)',
    glowDark: 'rgba(0, 191, 165, 0.17)',
  },
};

const FILTER_TABS: { id: HubFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'spatial', label: 'Spatial & Memory' },
  { id: 'logic', label: 'Logic & Pattern' },
];


function formatRoleContext(authUser?: AuthSessionUser | null): string | null {
  if (!authUser) return null;
  if (authUser.role === 'owner') return 'Owner';
  if (authUser.role === 'org_admin') {
    return authUser.orgName ? `${authUser.orgName} · Admin` : 'Org Admin';
  }
  if (authUser.role === 'demo') return 'Demo Trial';
  return authUser.orgName ?? 'Member';
}

export const GameHubScreen: React.FC<GameHubScreenProps> = ({
  account,
  authUser,
  theme,
  onToggleTheme,
  onBackToLanding,
  onSelectGame,
  onOpenOwnerConsole,
  onOpenOrgPortal,
  onSignOut,
}) => {
  const roleContext = formatRoleContext(authUser);
  const [filter, setFilter] = useState<HubFilter>('all');
  const [activeId, setActiveId] = useState<GameId>('motion');
  const [isShuffling, setIsShuffling] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const ctaRef = useRef<HTMLButtonElement | null>(null);
  const shuffleIconRef = useRef<SVGSVGElement | null>(null);
  const shuffleTimerRef = useRef<number | null>(null);

  const visibleGames = useMemo(() => {
    if (filter === 'all') return GAME_CATALOG;
    return GAME_CATALOG.filter((g) => MODULE_META[g.id].group === filter);
  }, [filter]);

  // Keep activeId within the currently filtered slice
  useEffect(() => {
    if (!visibleGames.some((g) => g.id === activeId) && visibleGames.length > 0) {
      setActiveId(visibleGames[0].id);
    }
  }, [visibleGames, activeId]);

  const activeGame = useMemo(
    () => visibleGames.find((g) => g.id === activeId) ?? visibleGames[0] ?? GAME_CATALOG[0],
    [visibleGames, activeId]
  );
  const activeMeta = MODULE_META[activeGame.id];
  const activeStats = account.games[activeGame.id];

  const totalRuns = useMemo(
    () => Object.values(account.games).reduce((acc, g) => acc + g.runsPlayed, 0),
    [account.games]
  );
  const playedCount = useMemo(
    () => Object.values(account.games).filter((g) => g.runsPlayed > 0).length,
    [account.games]
  );
  const averageBestScore = useMemo(() => {
    if (playedCount === 0) return 0;
    const sum = Object.values(account.games).reduce(
      (acc, g) => acc + (g.runsPlayed > 0 ? g.bestScore : 0),
      0
    );
    return Math.round(sum / playedCount);
  }, [account.games, playedCount]);

  // Cleanup any shuffle timer on unmount
  useEffect(() => {
    return () => {
      if (shuffleTimerRef.current !== null) {
        window.clearTimeout(shuffleTimerRef.current);
      }
    };
  }, []);

  // GSAP entrance choreography on mount
  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.from('.hub-header-el', { y: 14, opacity: 0, duration: 0.5, stagger: 0.06 })
        .from('.hub-blade', { y: 24, opacity: 0, duration: 0.58, stagger: 0.065 }, '-=0.28')
        .from('.hub-dock', { y: 14, opacity: 0, duration: 0.48 }, '-=0.25');
    }, root);

    return () => ctx.revert();
  }, []);

  // Crisp GSAP kinetic reveal whenever the focused blade changes
  useEffect(() => {
    const stage = previewStageRef.current;
    if (!stage || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.hub-active-preview',
        { scale: 0.9, opacity: 0, y: 12 },
        { scale: 1, opacity: 1, y: 0, duration: 0.42, ease: 'back.out(1.45)' }
      );
      gsap.fromTo(
        '.hub-active-copy',
        { y: 10, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.34, stagger: 0.04, ease: 'power2.out' }
      );
    }, stage);

    return () => ctx.revert();
  }, [activeGame.id]);

  // Keyboard navigation: Left/Right arrows browse modules, Enter opens active briefing
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (isShuffling) return;

      const idx = visibleGames.findIndex((g) => g.id === activeGame.id);
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = visibleGames[(idx + 1) % visibleGames.length];
        if (next) setActiveId(next.id);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = visibleGames[(idx - 1 + visibleGames.length) % visibleGames.length];
        if (prev) setActiveId(prev.id);
      } else if (e.key === 'Enter' && target === document.body) {
        e.preventDefault();
        onSelectGame(activeGame.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visibleGames, activeGame.id, isShuffling, onSelectGame]);

  // Subtle 3D tilt on active simulation stage
  const handlePreviewPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const stage = previewStageRef.current;
    if (!stage || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = stage.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    gsap.to(stage.querySelector('.hub-active-preview'), {
      rotateY: nx * 12,
      rotateX: -ny * 10,
      x: nx * 8,
      y: ny * 6,
      duration: 0.35,
      ease: 'power2.out',
      transformPerspective: 800,
    });
  }, []);

  const handlePreviewPointerLeave = useCallback(() => {
    const stage = previewStageRef.current;
    if (!stage) return;
    gsap.to(stage.querySelector('.hub-active-preview'), {
      rotateY: 0,
      rotateX: 0,
      x: 0,
      y: 0,
      duration: 0.55,
      ease: 'power3.out',
    });
  }, []);

  // Magnetic spring pull on primary launch CTA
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

  // Playful GSAP roulette shuffle across the blades
  const handleShuffle = useCallback(() => {
    if (isShuffling || visibleGames.length <= 1) return;
    setIsShuffling(true);

    if (shuffleIconRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.fromTo(
        shuffleIconRef.current,
        { rotation: 0 },
        { rotation: 360, duration: 0.6, ease: 'power2.out' }
      );
    }

    const candidates = visibleGames.filter((g) => g.id !== activeGame.id);
    const target = candidates[Math.floor(Math.random() * candidates.length)] ?? visibleGames[0];

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setActiveId(target.id);
      setIsShuffling(false);
      return;
    }

    let step = 0;
    const totalSteps = 6;
    const runStep = () => {
      step += 1;
      if (step >= totalSteps) {
        setActiveId(target.id);
        setIsShuffling(false);
        return;
      }
      const nextGame = visibleGames[step % visibleGames.length];
      setActiveId(nextGame.id);
      shuffleTimerRef.current = window.setTimeout(runStep, 70 + step * 24);
    };

    runStep();
  }, [isShuffling, visibleGames, activeGame.id]);

  return (
    <div
      ref={rootRef}
      className="min-h-screen w-full bg-white dark:bg-[#1A1A1A] text-[#111315] dark:text-[#F1F3F4] flex flex-col transition-colors duration-300"
    >
      {/* Clean 3-Zone Google-Standard Top Bar */}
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

          <div className="hidden md:flex items-center gap-2.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] min-w-0">
            <span className="truncate max-w-[220px] text-[#202124] dark:text-[#E8EAED] font-medium">
              {authUser?.name || account.email}
            </span>
            {roleContext && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[180px]">{roleContext}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums whitespace-nowrap">
              {totalRuns} {totalRuns === 1 ? 'session' : 'sessions'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {onOpenOwnerConsole && (
              <button
                type="button"
                onClick={onOpenOwnerConsole}
                className="h-9 px-3.5 rounded-full bg-gradient-to-r from-[#0F9D58] to-[#16A34A] hover:brightness-105 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-[0_6px_16px_rgba(15,157,88,0.28)] transition-all whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Owner Console</span>
              </button>
            )}
            {onOpenOrgPortal && (
              <button
                type="button"
                onClick={onOpenOrgPortal}
                className="h-9 px-3.5 rounded-full bg-gradient-to-r from-[#0F9D58] to-[#16A34A] hover:brightness-105 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-[0_6px_16px_rgba(15,157,88,0.28)] transition-all whitespace-nowrap shrink-0"
              >
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Org Portal</span>
              </button>
            )}
            <ThemeToggleButton theme={theme} onToggleTheme={onToggleTheme} />
            <button
              type="button"
              onClick={onSignOut}
              className="h-9 px-3.5 rounded-xl border border-[#DADCE0] dark:border-white/14 bg-white dark:bg-white/[0.05] hover:bg-[#F8F9FA] dark:hover:bg-white/[0.10] text-xs font-medium text-[#3C4043] dark:text-[#E8EAED] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 text-[#5F6368] dark:text-[#9AA0A6]" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Framed Studio Arena */}
      <main className="flex-1 flex flex-col px-4 sm:px-6 lg:px-10 pb-6 pt-1">
        <div className="relative flex-1 w-full max-w-[2000px] mx-auto rounded-[28px] border border-[#E8EAED] dark:border-white/[0.12] bg-[#FAFAFB] dark:bg-[#222222] overflow-hidden flex flex-col justify-between px-5 sm:px-9 lg:px-12 py-7 sm:py-9 shadow-[0_1px_3px_rgba(17,19,21,0.03)]">
          {/* Architectural Dot-Grid Canvas */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-70 dark:opacity-60"
            style={{
              backgroundImage:
                theme === 'dark'
                  ? 'radial-gradient(rgba(255,255,255,0.20) 1px, transparent 1px)'
                  : 'radial-gradient(rgba(17,19,21,0.11) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          />

          {/* Ambient Per-Game Dynamic Color Aura */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[min(780px,95vw)] h-[420px] rounded-full blur-3xl transition-all duration-700"
            style={{
              background: `radial-gradient(circle, ${
                theme === 'dark' ? activeMeta.glowDark : activeMeta.glowLight
              } 0%, transparent 70%)`,
            }}
          />

          {/* Top Hub Header + Functional Category Filter Tabs + Shuffle */}
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div className="hub-header-el">
              <h1 className="text-[28px] sm:text-[36px] font-semibold tracking-[-0.035em] leading-[1.06] text-[#111315] dark:text-white">
                Games Hub
              </h1>
              <div className="mt-1.5 flex items-center gap-2 text-xs text-[#5F6368] dark:text-[#9AA0A6] font-mono tabular-nums">
                <span>{visibleGames.length} modules</span>
                <span aria-hidden="true">·</span>
                <span>{playedCount}/5 played</span>
                {playedCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Avg score {averageBestScore}/100</span>
                  </>
                )}
              </div>
            </div>

            <div className="hub-header-el flex flex-wrap items-center gap-2.5">
              {/* Segmented Filter Control */}
              <div
                role="tablist"
                aria-label="Filter challenges"
                className="inline-flex items-center p-1 rounded-xl bg-white/90 dark:bg-[#282828] border border-[#E8EAED] dark:border-white/[0.13]"
              >
                {FILTER_TABS.map((tab) => {
                  const selected = filter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setFilter(tab.id)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 whitespace-nowrap shrink-0 ${
                        selected
                          ? 'bg-[#111315] dark:bg-[#3A3A3A] text-white dark:text-white dark:ring-1 dark:ring-white/15 shadow-xs'
                          : 'text-[#5F6368] dark:text-[#A8A8A8] hover:text-[#111315] dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Playful Randomizer Trigger */}
              <button
                type="button"
                onClick={handleShuffle}
                disabled={isShuffling || visibleGames.length <= 1}
                className="h-9 px-3.5 rounded-xl bg-white/90 dark:bg-[#282828] border border-[#E8EAED] dark:border-white/[0.13] hover:border-[#BDC1C6] dark:hover:border-white/28 dark:hover:bg-[#323232] text-xs font-medium text-[#202124] dark:text-[#E8EAED] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Shuffle ref={shuffleIconRef} className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Shuffle</span>
              </button>
            </div>
          </div>

          {/* CENTERPIECE: HORIZONTAL KINETIC EXPANDING STUDIO BLADES (DESKTOP) */}
          <div className="relative z-10 mt-6 flex-1 flex flex-col justify-center">
            {/* Desktop Expanding Panorama Deck */}
            <div className="hidden lg:flex items-stretch gap-3 h-[460px] w-full">
              {visibleGames.map((game) => {
                const meta = MODULE_META[game.id];
                const stats = account.games[game.id];
                const isActive = game.id === activeGame.id;

                return (
                  <div
                    key={game.id}
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'mouse' && !isShuffling && !isActive) {
                        setActiveId(game.id);
                      }
                    }}
                    onClick={() => {
                      if (isShuffling) return;
                      if (!isActive) {
                        setActiveId(game.id);
                      }
                    }}
                    className={`hub-blade relative rounded-[22px] border overflow-hidden transition-[flex-grow,background-color,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      isActive
                        ? 'flex-[3.8] bg-white/95 dark:bg-[#2C2C2C] border-[#DADCE0] dark:border-white/[0.22] shadow-[0_20px_50px_rgba(17,19,21,0.08)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_60px_rgba(0,0,0,0.40)]'
                        : 'flex-[0.72] bg-white/75 dark:bg-[#272727] border-[#E8EAED] dark:border-white/[0.13] hover:bg-white/95 dark:hover:bg-[#313131] hover:border-[#BDC1C6] dark:hover:border-white/[0.26] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] cursor-pointer'
                    }`}
                    style={
                      isActive && theme === 'dark'
                        ? { borderColor: `${meta.accent}70` }
                        : undefined
                    }
                  >
                    {isActive ? (
                      /* EXPANDED ACTIVE LIVE STUDIO STAGE */
                      <div
                        ref={previewStageRef}
                        onPointerMove={handlePreviewPointerMove}
                        onPointerLeave={handlePreviewPointerLeave}
                        className="relative h-full w-full p-7 xl:p-8 flex flex-col justify-between"
                      >
                        {/* Soft Per-Module Ambient Spotlight inside the Active Blade */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 opacity-90"
                          style={{
                            background: `radial-gradient(circle at 55% 42%, ${
                              theme === 'dark' ? meta.glowDark : meta.glowLight
                            } 0%, transparent 65%)`,
                          }}
                        />

                        {/* Top Metadata Row (Zero Pills — Clean Unboxed Text) */}
                        <div className="hub-active-copy relative z-10 flex items-center justify-between gap-4 text-xs">
                          <div className="flex items-center gap-2.5 text-[#5F6368] dark:text-[#9AA0A6]">
                            <span
                              className="font-mono font-semibold tabular-nums"
                              style={{ color: meta.accent }}
                            >
                              {meta.index}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{game.category}</span>
                          </div>
                          <div className="font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                            {meta.timing}
                          </div>
                        </div>

                        {/* Centerpiece Live GSAP Simulation */}
                        <div className="relative z-10 flex-1 flex items-center justify-center py-4">
                          <div className="hub-active-preview scale-[1.15] xl:scale-[1.22] will-change-transform">
                            <KineticGamePreview gameId={game.id} />
                          </div>
                        </div>

                        {/* Bottom Title + Record + Single Primary Launch CTA */}
                        <div className="hub-active-copy relative z-10 pt-5 border-t border-[#F1F3F4] dark:border-white/[0.11] flex items-end justify-between gap-6">
                          <div className="min-w-0">
                            <h2 className="text-2xl xl:text-[26px] font-semibold tracking-[-0.025em] text-[#111315] dark:text-white leading-tight truncate">
                              {game.title}
                            </h2>
                            <div className="mt-1.5 flex items-center gap-2 text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                              <span className="truncate">{meta.microPitch}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums text-xs whitespace-nowrap">
                                {stats.runsPlayed > 0
                                  ? `Best ${stats.bestScore}/100`
                                  : meta.tierLabel}
                              </span>
                            </div>
                          </div>

                          <button
                            ref={ctaRef}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectGame(game.id);
                            }}
                            onPointerMove={handleCtaPointerMove}
                            onPointerLeave={handleCtaPointerLeave}
                            className="group h-11 px-5 rounded-xl bg-[#1A73E8] hover:bg-[#1565D8] active:bg-[#1255B8] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-[0_10px_24px_rgba(26,115,232,0.28)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#131822]"
                          >
                            <span>Open</span>
                            <ArrowRight
                              className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5"
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* COLLAPSED RESTING STUDIO SPINE */
                      <button
                        type="button"
                        onClick={() => setActiveId(game.id)}
                        aria-label={`Preview ${game.title}`}
                        className="h-full w-full py-7 px-4 flex flex-col items-center justify-between text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A73E8]"
                      >
                        {/* Top Index + Signature Accent Hairline */}
                        <div className="flex flex-col items-center gap-3">
                          <span className="font-mono text-xs font-semibold tabular-nums text-[#80868B] dark:text-[#A4ACB8]">
                            {meta.index}
                          </span>
                          <span
                            className="w-5 h-1 rounded-full transition-transform duration-300"
                            style={{ backgroundColor: meta.accent }}
                          />
                        </div>

                        {/* Center Vertical Studio Label */}
                        <span
                          className="text-[15px] font-semibold tracking-tight text-[#202124] dark:text-[#F1F3F4] whitespace-nowrap select-none"
                          style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                        >
                          {meta.shortName}
                        </span>

                        {/* Bottom Personal Record Indicator */}
                        <span className="font-mono text-[11px] tabular-nums text-[#80868B] dark:text-[#9AA0A6] whitespace-nowrap">
                          {stats.runsPlayed > 0 ? `${stats.bestScore}/100` : '—'}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Mobile & Tablet Responsive Interactive Stage */}
            <div className="lg:hidden flex flex-col gap-4">
              {/* Compact Horizontal Selector Strip */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {visibleGames.map((game) => {
                  const meta = MODULE_META[game.id];
                  const isActive = game.id === activeGame.id;
                  return (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => setActiveId(game.id)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-2 ${
                        isActive
                          ? 'bg-[#111315] dark:bg-[#3A3A3A] text-white dark:text-white border-transparent dark:border-white/20 shadow-xs'
                          : 'bg-white/85 dark:bg-[#282828] text-[#5F6368] dark:text-[#A8A8A8] border-[#E8EAED] dark:border-white/[0.13]'
                      }`}
                    >
                      <span
                        className="font-mono tabular-nums"
                        style={{ color: isActive && theme !== 'dark' ? undefined : meta.accent }}
                      >
                        {meta.index}
                      </span>
                      <span>{meta.shortName}</span>
                    </button>
                  );
                })}
              </div>

              {/* Active Mobile Live Preview Card */}
              <div
                className="rounded-[22px] bg-white/95 dark:bg-[#2C2C2C] border border-[#DADCE0] dark:border-white/[0.18] p-6 flex flex-col gap-6 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                style={theme === 'dark' ? { borderColor: `${activeMeta.accent}66` } : undefined}
              >
                <div className="flex items-center justify-between text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                  <span>{activeGame.category}</span>
                  <span className="font-mono tabular-nums">{activeMeta.timing}</span>
                </div>

                <div className="min-h-[210px] flex items-center justify-center">
                  <KineticGamePreview gameId={activeGame.id} />
                </div>

                <div className="pt-4 border-t border-[#F1F3F4] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight text-[#111315] dark:text-white">
                      {activeGame.title}
                    </h2>
                    <p className="mt-1 text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                      {activeMeta.microPitch}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectGame(activeGame.id)}
                    className="h-11 px-5 rounded-xl bg-[#1A73E8] hover:bg-[#1565D8] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <span>Open</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* BOTTOM STUDIO MASTERY BAR & KEYBOARD HINT (100% Real Data, Zero Noise) */}
          <div className="hub-dock relative z-10 mt-6 pt-5 border-t border-[#E8EAED] dark:border-white/[0.11] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {/* 5-Segment Google-Spectrum Mastery Progress Bar */}
            <div className="flex items-center gap-3.5">
              <div className="flex items-center gap-1.5" aria-label={`${playedCount} of 5 games played`}>
                {GAME_CATALOG.map((g) => {
                  const played = account.games[g.id].runsPlayed > 0;
                  const meta = MODULE_META[g.id];
                  const isFocused = g.id === activeGame.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        if (filter !== 'all' && meta.group !== filter) {
                          setFilter('all');
                        }
                        setActiveId(g.id);
                      }}
                      title={`${g.title}${played ? ` · Best ${account.games[g.id].bestScore}/100` : ''}`}
                      className="group py-1.5 focus-visible:outline-none"
                    >
                      <span
                        className={`block h-1.5 rounded-full transition-all duration-300 ${
                          isFocused ? 'w-9' : 'w-5 group-hover:w-7'
                        }`}
                        style={{
                          backgroundColor:
                            played || isFocused
                              ? meta.accent
                              : theme === 'dark'
                              ? 'rgba(255,255,255,0.14)'
                              : '#DADCE0',
                          opacity: played ? 1 : isFocused ? 0.85 : 0.7,
                        }}
                      />
                    </button>
                  );
                })}
              </div>
              <span className="text-xs font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                {activeStats.runsPlayed > 0
                  ? `${activeMeta.shortName}: ${activeStats.runsPlayed} ${
                      activeStats.runsPlayed === 1 ? 'run' : 'runs'
                    } · ${activeStats.highestMilestone}`
                  : `${activeMeta.shortName} · ${activeMeta.tierLabel}`}
              </span>
            </div>

            {/* Quiet Keyboard Hint */}
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#80868B] dark:text-[#7E8590]">
              <span className="font-mono">← →</span>
              <span>Browse</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Enter</span>
              <span>Open</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
