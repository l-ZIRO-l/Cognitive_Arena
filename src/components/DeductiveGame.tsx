import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  Award,
  Check,
  CheckCircle2,
  LayoutGrid,
  Pause,
  Play,
  RotateCcw,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import {
  DIFFICULTY_META,
  type DeductiveDifficulty,
  type DeductivePuzzle,
  type SymbolId,
} from '../engine/deductiveEngine';
import { createGameSession } from '../engine/gameAdapters';
import type { UserAccountProfile } from '../types/platform';
import {
  ADAPTIVE_POINTS_BY_TIER,
  ADAPTIVE_WRONG_PENALTY,
  computeAccuracyGatedScore,
  formatSprintClock,
  getCapabilityBand,
  LOGIC_SPRINT_SECONDS,
} from '../utils/scoring';
import { soundEngine } from '../utils/sound';
import { recordGameRun } from '../utils/storage';
import { DeductiveSymbol, SYMBOL_LABELS } from './DeductiveSymbol';

type DeductivePhase = 'PLAYING' | 'FEEDBACK' | 'PAUSED' | 'SUMMARY';

interface FeedbackState {
  outcome: 'correct' | 'wrong';
  chosenSymbol: SymbolId | null;
  correctSymbol: SymbolId;
  deltaPoints: number;
}

interface DeductiveGameProps {
  account: UserAccountProfile;
  isMuted: boolean;
  onToggleMute: () => void;
  onAccountUpdated: (account: UserAccountProfile) => void;
  onBackToHub: () => void;
}

function difficultyRank(diff: DeductiveDifficulty | null): number {
  if (diff === 'hard') return 3;
  if (diff === 'medium') return 2;
  if (diff === 'easy') return 1;
  return 0;
}

function parseMilestoneRank(label: string): number {
  if (label.startsWith('Hard')) return 3;
  if (label.startsWith('Medium')) return 2;
  if (label.startsWith('Easy')) return 1;
  return 0;
}

function milestoneLabel(diff: DeductiveDifficulty | null): string {
  if (!diff) return 'Unranked';
  const m = DIFFICULTY_META[diff];
  return `${m.label} ${m.size}×${m.size}`;
}

export const DeductiveGame: React.FC<DeductiveGameProps> = ({
  account,
  isMuted,
  onToggleMute,
  onAccountUpdated,
  onBackToHub,
}) => {
  const sessionRef = useRef(createGameSession('deductive', account.email));
  const questionStartRef = useRef<number>(Date.now());

  const [phase, setPhase] = useState<DeductivePhase>('PLAYING');
  const [questionNum, setQuestionNum] = useState<number>(1);
  const [difficulty, setDifficulty] = useState<DeductiveDifficulty>(() =>
    sessionRef.current.getTier()
  );
  const [peakDifficulty, setPeakDifficulty] = useState<DeductiveDifficulty | null>(null);

  const [puzzle, setPuzzle] = useState<DeductivePuzzle>(() => sessionRef.current.drawNext());
  const [netPoints, setNetPoints] = useState<number>(0);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [wrongCount, setWrongCount] = useState<number>(0);
  const [currentStreak, setCurrentStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [timeLeftSec, setTimeLeftSec] = useState<number>(LOGIC_SPRINT_SECONDS);

  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);
  const [highlightCrosshair, setHighlightCrosshair] = useState<boolean>(false);

  const advanceTimerRef = useRef<number | null>(null);
  const finishedRef = useRef<boolean>(false);
  const latestMetricsRef = useRef<{
    netPoints: number;
    correctCount: number;
    wrongCount: number;
    peakDifficulty: DeductiveDifficulty | null;
  }>({ netPoints: 0, correctCount: 0, wrongCount: 0, peakDifficulty: null });
  const gridBoardRef = useRef<HTMLDivElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const deltaFloatRef = useRef<HTMLSpanElement | null>(null);

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearAdvanceTimer, [clearAdvanceTimer]);

  const startFreshSession = useCallback(() => {
    clearAdvanceTimer();
    finishedRef.current = false;
    latestMetricsRef.current = {
      netPoints: 0,
      correctCount: 0,
      wrongCount: 0,
      peakDifficulty: null,
    };
    sessionRef.current.reset();
    questionStartRef.current = Date.now();
    setQuestionNum(1);
    setDifficulty(sessionRef.current.getTier());
    setPeakDifficulty(null);
    setNetPoints(0);
    setCorrectCount(0);
    setWrongCount(0);
    setCurrentStreak(0);
    setBestStreak(0);
    setTimeLeftSec(LOGIC_SPRINT_SECONDS);
    setFeedback(null);
    setIsNewBest(false);
    setPuzzle(sessionRef.current.drawNext());
    setPhase('PLAYING');
  }, [clearAdvanceTimer]);

  const finishSession = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearAdvanceTimer();
    soundEngine.playTimeUp();

    const {
      netPoints: finalNet,
      correctCount: finalCorrect,
      wrongCount: finalWrong,
      peakDifficulty: finalPeak,
    } = latestMetricsRef.current;

    const evalResult = computeAccuracyGatedScore(finalNet, finalCorrect, finalWrong);
    const { account: updated, isNewBest: broke } = recordGameRun(account.email, 'deductive', {
      score: evalResult.score,
      milestone: milestoneLabel(finalPeak),
      milestoneRank: difficultyRank(finalPeak),
      prevMilestoneRankFn: parseMilestoneRank,
      primaryMetricLabel: 'Accuracy',
      primaryMetricValue: `${evalResult.accuracyPct}% (${finalCorrect}✓/${finalWrong}✗)`,
      secondaryMetricLabel: 'Peak',
      secondaryMetricValue: finalPeak ? DIFFICULTY_META[finalPeak].label : 'None',
    });
    onAccountUpdated(updated);
    setIsNewBest(broke);
    setPhase('SUMMARY');
  }, [account.email, clearAdvanceTimer, onAccountUpdated]);

  const resolveRound = useCallback(
    (chosenSymbol: SymbolId) => {
      if (phase !== 'PLAYING') return;

      const isCorrect = chosenSymbol === puzzle.answer;
      const responseTimeMs = Math.max(0, Date.now() - questionStartRef.current);
      const deltaPoints = isCorrect
        ? ADAPTIVE_POINTS_BY_TIER[difficulty]
        : ADAPTIVE_WRONG_PENALTY;
      const nextNetPoints = Math.max(0, netPoints + deltaPoints);
      const nextCorrect = correctCount + (isCorrect ? 1 : 0);
      const nextWrong = wrongCount + (isCorrect ? 0 : 1);

      const diffResult = sessionRef.current.recordResponse({
        correct: isCorrect,
        responseTimeMs,
      });

      latestMetricsRef.current = {
        netPoints: nextNetPoints,
        correctCount: nextCorrect,
        wrongCount: nextWrong,
        peakDifficulty: diffResult.peakTier,
      };

      setNetPoints(nextNetPoints);
      setCorrectCount(nextCorrect);
      setWrongCount(nextWrong);
      setCurrentStreak(diffResult.streak);
      setBestStreak(diffResult.bestStreak);
      setPeakDifficulty(diffResult.peakTier);
      setFeedback({
        outcome: isCorrect ? 'correct' : 'wrong',
        chosenSymbol,
        correctSymbol: puzzle.answer,
        deltaPoints,
      });
      setPhase('FEEDBACK');

      if (isCorrect) {
        soundEngine.playCorrect();
      } else {
        soundEngine.playWrong();
      }

      const delayMs = isCorrect ? 720 : 1150;
      advanceTimerRef.current = window.setTimeout(() => {
        if (finishedRef.current) return;
        setQuestionNum((q) => q + 1);
        setDifficulty(diffResult.tier);
        setFeedback(null);
        setPuzzle(sessionRef.current.drawNext());
        questionStartRef.current = Date.now();
        setPhase('PLAYING');
      }, delayMs);
    },
    [
      phase,
      puzzle.answer,
      netPoints,
      correctCount,
      wrongCount,
      difficulty,
    ]
  );

  // Global 4-minute sprint countdown timer (ticks during PLAYING & FEEDBACK, pauses on PAUSED/SUMMARY)
  useEffect(() => {
    if (phase !== 'PLAYING' && phase !== 'FEEDBACK') return;

    const intervalId = window.setInterval(() => {
      setTimeLeftSec((prev) => {
        if (prev <= 1) return 0;
        const next = prev - 1;
        if (next <= 10 && next > 0) {
          soundEngine.playTimerTick();
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [phase]);

  // Finish session cleanly when the 4-minute clock expires
  useEffect(() => {
    if (timeLeftSec === 0 && (phase === 'PLAYING' || phase === 'FEEDBACK')) {
      finishSession();
    }
  }, [timeLeftSec, phase, finishSession]);

  // Keyboard shortcuts: Escape to pause, 1–5 to pick symbols rapidly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase === 'SUMMARY') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        setPhase((prev) => (prev === 'PLAYING' ? 'PAUSED' : prev === 'PAUSED' ? 'PLAYING' : prev));
        return;
      }

      if (phase !== 'PLAYING') return;

      const digit = Number(e.key);
      if (digit >= 1 && digit <= puzzle.options.length) {
        e.preventDefault();
        resolveRound(puzzle.options[digit - 1]);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, puzzle.options, resolveRound]);

  // GSAP tactile board & banner micro-animations on answer verdict
  useEffect(() => {
    if (!feedback) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const board = gridBoardRef.current;
    const banner = bannerRef.current;
    const deltaEl = deltaFloatRef.current;

    if (board) {
      gsap.killTweensOf(board);
      if (feedback.outcome === 'correct') {
        gsap.fromTo(
          board,
          { scale: 1 },
          { scale: 1.022, duration: 0.14, yoyo: true, repeat: 1, ease: 'power2.out' }
        );
      } else {
        gsap.fromTo(
          board,
          { x: 0 },
          {
            keyframes: [
              { x: -9, duration: 0.055 },
              { x: 8, duration: 0.055 },
              { x: -6, duration: 0.055 },
              { x: 4, duration: 0.055 },
              { x: 0, duration: 0.06 },
            ],
            ease: 'power2.inOut',
          }
        );
      }
    }

    if (banner) {
      gsap.fromTo(
        banner,
        { y: 6, scale: 0.94, opacity: 0 },
        { y: 0, scale: 1, opacity: 1, duration: 0.22, ease: 'back.out(1.7)' }
      );
    }

    if (deltaEl) {
      gsap.fromTo(
        deltaEl,
        { y: 4, scale: 0.8, opacity: 0 },
        {
          keyframes: [
            { y: -12, scale: 1.08, opacity: 1, duration: 0.22, ease: 'back.out(1.8)' },
            { y: -26, scale: 1, opacity: 0, duration: 0.55, delay: 0.25, ease: 'power2.in' },
          ],
        }
      );
    }
  }, [feedback]);

  const diffMeta = DIFFICULTY_META[difficulty];
  const timerRatio = Math.max(0, Math.min(1, timeLeftSec / LOGIC_SPRINT_SECONDS));
  const isCritical = timeLeftSec <= 15;
  const isWarning = !isCritical && timeLeftSec <= 45;

  const barColor = isCritical
    ? 'bg-[#EA4335]'
    : isWarning
      ? 'bg-[#FBBC04]'
      : 'bg-[#34A853]';

  const timeColor = isCritical
    ? 'text-[#F28B82]'
    : isWarning
      ? 'text-[#FDD663]'
      : 'text-white';

  // Responsive tile sizing for 3x3, 4x4, and 5x5 grids so everything stays above the fold cleanly
  const { cellSize, symbolSize } = useMemo(() => {
    if (puzzle.size === 3) return { cellSize: 88, symbolSize: 48 };
    if (puzzle.size === 4) return { cellSize: 78, symbolSize: 44 };
    return { cellSize: 66, symbolSize: 36 };
  }, [puzzle.size]);

  const stats = account.games.deductive;
  const liveEval = computeAccuracyGatedScore(netPoints, correctCount, wrongCount);

  return (
    <div className="min-h-screen w-full bg-[#F8F9FA] flex flex-col">
      {/* Sleek Google-Standard Dark Top HUD matching reference layout */}
      <div className="w-full shrink-0 select-none">
        <header className="w-full bg-[#202124] text-white px-4 sm:px-6 lg:px-10 py-2.5">
          <div className="w-full max-w-[2000px] mx-auto flex items-center justify-between gap-2 sm:gap-4">
            {/* Left controls: Pause & Mute */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setPhase((prev) =>
                    prev === 'PLAYING' ? 'PAUSED' : prev === 'PAUSED' ? 'PLAYING' : prev
                  )
                }
                aria-label={phase === 'PAUSED' ? 'Resume game' : 'Pause game'}
                title={phase === 'PAUSED' ? 'Resume (Esc)' : 'Pause (Esc)'}
                className="w-10 h-10 rounded-lg bg-[#303134] hover:bg-[#3C4043] text-[#E8EAED] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8AB4F8]"
              >
                {phase === 'PAUSED' ? (
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                ) : (
                  <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
                title={isMuted ? 'Unmute sound' : 'Mute sound'}
                className="w-10 h-10 rounded-lg bg-[#303134] hover:bg-[#3C4043] text-[#E8EAED] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8AB4F8]"
              >
                {isMuted ? (
                  <VolumeX className="w-4 h-4 text-[#F28B82]" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Center 4-slot metrics matching reference: Level, Points, Time, Difficulty */}
            <div className="flex-1 grid grid-cols-4 gap-1.5 sm:gap-3 max-w-[920px]">
              <div className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-medium whitespace-nowrap font-mono tabular-nums">
                <span className="text-[#81C995] font-semibold">{correctCount}✓</span>
                <span className="text-[#9AA0A6]">/</span>
                <span className="text-[#F28B82] font-semibold">{wrongCount}✗</span>
              </div>

              <div
                className={`h-10 rounded-lg px-2 sm:px-4 flex items-center justify-center text-xs sm:text-sm font-medium whitespace-nowrap transition-colors duration-200 ${
                  feedback?.outcome === 'correct'
                    ? 'bg-[#1E8E3E]/30 ring-1 ring-[#34A853]/70'
                    : feedback
                      ? 'bg-[#D93025]/30 ring-1 ring-[#EA4335]/70'
                      : 'bg-[#303134]'
                }`}
              >
                <span className="text-[#BDC1C6] mr-1.5 hidden sm:inline">Score:</span>
                <span className="font-mono tabular-nums font-semibold text-white">
                  {liveEval.score}
                  <span className="text-[#9AA0A6] font-normal">/100</span>
                </span>
                {feedback && (
                  <span
                    className={`ml-1.5 font-mono tabular-nums text-xs font-bold ${
                      feedback.outcome === 'correct' ? 'text-[#81C995]' : 'text-[#F28B82]'
                    }`}
                  >
                    {feedback.deltaPoints > 0 ? `+${feedback.deltaPoints}` : feedback.deltaPoints}
                  </span>
                )}
              </div>

              <div className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center text-xs sm:text-sm font-medium whitespace-nowrap">
                <span className="text-[#BDC1C6] mr-1.5 hidden sm:inline">Time:</span>
                <span className={`font-mono tabular-nums font-semibold ${timeColor}`}>
                  {formatSprintClock(timeLeftSec)}
                </span>
              </div>

              <div className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-medium whitespace-nowrap">
                <span className="inline-flex items-center gap-0.5 text-[#FBBC04]" aria-hidden="true">
                  {Array.from({ length: diffMeta.stars }).map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-current" />
                  ))}
                </span>
                <span className="text-white font-semibold hidden sm:inline">
                  {diffMeta.label}
                </span>
              </div>
            </div>

            {/* Right: Game title & Hub button */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="hidden lg:flex flex-col items-end leading-tight">
                <span className="text-sm font-semibold tracking-tight text-white whitespace-nowrap">
                  Deductive Game
                </span>
                <span className="text-[11px] text-[#9AA0A6] max-w-[170px] truncate">
                  {account.email}
                </span>
              </div>
              <button
                type="button"
                onClick={onBackToHub}
                aria-label="Back to games hub"
                title="Back to Games Hub"
                className="w-10 h-10 rounded-lg bg-[#303134] hover:bg-[#3C4043] text-[#BDC1C6] hover:text-white flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8AB4F8]"
              >
                <LayoutGrid className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {/* Smooth GPU-scaled timer progress bar */}
        <div
          className="w-full h-[5px] bg-[#E8EAED] overflow-hidden"
          role="progressbar"
          aria-label="Remaining session time"
          aria-valuemin={0}
          aria-valuemax={LOGIC_SPRINT_SECONDS}
          aria-valuenow={timeLeftSec}
        >
          <div
            className={`h-full w-full origin-left ${barColor}`}
            style={{
              transform: `scaleX(${timerRatio})`,
              transitionProperty: 'transform, background-color',
              transitionDuration: '280ms, 300ms',
              transitionTimingFunction: 'linear, ease',
            }}
          />
        </div>
      </div>

      {/* Main Centered Logic Arena */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-6 sm:py-8">
        {/* Subtle inline context line */}
        <div className="mb-5 text-center">
          <div className="flex items-center justify-center gap-2 text-xs text-[#5F6368]">
            <span>No symbol repeats in any row or column</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {puzzle.size}×{puzzle.size} grid
            </span>
            {currentStreak >= 2 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#1E8E3E] font-mono tabular-nums">
                  {currentStreak} streak
                </span>
              </>
            )}
          </div>
        </div>

        {/* Crisp Symbol Grid with Unmistakable Outcome Rim & Shake/Pop */}
        <div
          ref={gridBoardRef}
          className={`inline-grid gap-2.5 sm:gap-3 p-3.5 sm:p-4 rounded-2xl border-2 transition-all duration-200 ${
            feedback?.outcome === 'correct'
              ? 'bg-[#E6F4EA] border-[#34A853] ring-4 ring-[#34A853]/20 shadow-[0_12px_32px_rgba(52,168,83,0.18)]'
              : feedback
                ? 'bg-[#FCE8E6] border-[#EA4335] ring-4 ring-[#EA4335]/20 shadow-[0_12px_32px_rgba(234,67,53,0.18)]'
                : 'bg-[#EEF0F3] border-[#DADCE0] shadow-[0_1px_2px_rgba(60,64,67,0.06),0_10px_26px_rgba(60,64,67,0.06)]'
          }`}
          style={{
            gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
          }}
        >
          {puzzle.grid.map((rowArr, r) =>
            rowArr.map((cellSym, c) => {
              const isTarget = r === puzzle.target.row && c === puzzle.target.col;
              const isInTargetLine = !isTarget && (r === puzzle.target.row || c === puzzle.target.col);
              const isInTargetCrosshair = highlightCrosshair && isInTargetLine;

              const showRevealedAnswer = isTarget && feedback !== null;

              let tileClasses =
                'relative rounded-xl flex items-center justify-center transition-all duration-150 select-none ';

              if (isTarget) {
                if (feedback?.outcome === 'correct') {
                  tileClasses +=
                    'bg-white border-[3px] border-[#1E8E3E] shadow-[0_4px_14px_rgba(30,142,62,0.22)]';
                } else if (feedback) {
                  tileClasses +=
                    'bg-white border-[3px] border-[#D93025] shadow-[0_4px_14px_rgba(217,48,37,0.22)]';
                } else {
                  tileClasses +=
                    'bg-[#FEF7E0] border-2 border-[#F9AB00] shadow-[0_2px_8px_rgba(249,171,0,0.18)] cursor-help';
                }
              } else if (cellSym !== null) {
                tileClasses +=
                  feedback && isInTargetLine
                    ? feedback.outcome === 'correct'
                      ? 'bg-white border border-[#34A853]/45 shadow-xs'
                      : 'bg-white border border-[#EA4335]/35 shadow-xs'
                    : isInTargetCrosshair
                      ? 'bg-white border-2 border-[#1A73E8]/45 shadow-xs'
                      : 'bg-white border border-[#E0E3E7] shadow-[0_1px_2px_rgba(60,64,67,0.06)]';
              } else {
                tileClasses += isInTargetCrosshair
                  ? 'bg-[#E8F0FE]/60 border border-dashed border-[#8AB4F8]'
                  : 'bg-[#F5F6F8]/90 border border-dashed border-[#D2D6DC]';
              }

              return (
                <div
                  key={`${r}-${c}`}
                  onMouseEnter={isTarget ? () => setHighlightCrosshair(true) : undefined}
                  onMouseLeave={isTarget ? () => setHighlightCrosshair(false) : undefined}
                  className={tileClasses}
                  style={{
                    width: `min(${cellSize}px, calc((100vw - 96px) / ${puzzle.size}))`,
                    height: `min(${cellSize}px, calc((100vw - 96px) / ${puzzle.size}))`,
                  }}
                >
                  {showRevealedAnswer ? (
                    <>
                      <DeductiveSymbol symbol={feedback.correctSymbol} size={symbolSize} />
                      {/* Unmistakable High-Contrast Corner Verdict Icon */}
                      <span
                        className={`absolute -top-2.5 -right-2.5 w-6 h-6 rounded-full flex items-center justify-center text-white ring-2 ring-white shadow-md z-10 ${
                          feedback.outcome === 'correct' ? 'bg-[#1E8E3E]' : 'bg-[#D93025]'
                        }`}
                        aria-hidden="true"
                      >
                        {feedback.outcome === 'correct' ? (
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        ) : (
                          <X className="w-3.5 h-3.5 stroke-[3]" />
                        )}
                      </span>
                      {/* Floating Score Delta (+1 / -1) */}
                      <span
                        ref={deltaFloatRef}
                        className={`pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 font-mono tabular-nums text-sm font-extrabold tracking-tight px-2 py-0.5 rounded-md shadow-sm z-20 whitespace-nowrap ${
                          feedback.outcome === 'correct'
                            ? 'bg-[#1E8E3E] text-white'
                            : 'bg-[#D93025] text-white'
                        }`}
                        aria-hidden="true"
                      >
                        {feedback.deltaPoints > 0
                          ? `+${feedback.deltaPoints}`
                          : `${feedback.deltaPoints}`}
                      </span>
                    </>
                  ) : isTarget ? (
                    <span
                      className="font-bold text-[#1A73E8] leading-none"
                      style={{ fontSize: Math.round(symbolSize * 0.88) }}
                      aria-label="Missing symbol question mark"
                    >
                      ?
                    </span>
                  ) : cellSym !== null ? (
                    <DeductiveSymbol symbol={cellSym} size={symbolSize} />
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        {/* Fixed-height High-Contrast Verdict Banner (zero layout shift!) */}
        <div
          className="h-12 mt-4 flex items-center justify-center"
          role="status"
          aria-live="polite"
        >
          {feedback ? (
            <div
              ref={bannerRef}
              className={`inline-flex items-center gap-2.5 px-4 py-2 rounded-xl text-sm font-semibold shadow-sm ${
                feedback.outcome === 'correct'
                  ? 'bg-[#1E8E3E] text-white'
                  : 'bg-[#D93025] text-white'
              }`}
            >
              {feedback.outcome === 'correct' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {feedback.outcome === 'correct'
                  ? `Correct · ${SYMBOL_LABELS[feedback.correctSymbol]} (+${feedback.deltaPoints})`
                  : `Wrong · Answer: ${SYMBOL_LABELS[feedback.correctSymbol]} (${feedback.deltaPoints})`}
              </span>
            </div>
          ) : (
            <span className="text-xs text-[#5F6368]">
              Select the missing symbol below or press keys 1–{puzzle.options.length}
            </span>
          )}
        </div>

        {/* Sleek Dark Symbol Picker Dock with Spotlight Dimming & Corner Verdict Icons */}
        <div className="mt-2 bg-[#303134] p-2.5 sm:p-3 rounded-2xl shadow-[0_6px_22px_rgba(32,33,36,0.16)] flex items-center justify-center gap-2.5 sm:gap-3">
          {puzzle.options.map((sym, idx) => {
            const isChosenWrong =
              feedback && feedback.outcome === 'wrong' && feedback.chosenSymbol === sym;
            const isCorrectReveal = feedback && feedback.correctSymbol === sym;
            const isDimmed = Boolean(feedback && !isCorrectReveal && !isChosenWrong);

            return (
              <button
                key={sym}
                type="button"
                disabled={phase !== 'PLAYING'}
                onClick={() => resolveRound(sym)}
                aria-label={`Choose ${SYMBOL_LABELS[sym]} (shortcut ${idx + 1})`}
                className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl flex items-center justify-center transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8AB4F8] ${
                  phase === 'PLAYING'
                    ? 'bg-white hover:-translate-y-0.5 hover:shadow-md active:scale-95'
                    : 'cursor-default'
                } ${
                  isCorrectReveal
                    ? 'bg-[#E6F4EA] ring-[3px] ring-[#34A853] -translate-y-1 shadow-[0_6px_16px_rgba(52,168,83,0.35)]'
                    : isChosenWrong
                      ? 'bg-[#FCE8E6] ring-[3px] ring-[#EA4335] shadow-[0_4px_14px_rgba(234,67,53,0.3)]'
                      : isDimmed
                        ? 'bg-white/90 opacity-30 scale-95'
                        : 'bg-white'
                }`}
              >
                <DeductiveSymbol symbol={sym} size={34} />

                {/* Crisp corner badge on chosen wrong or revealed right option */}
                {isCorrectReveal && (
                  <span
                    className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-[#1E8E3E] text-white ring-2 ring-[#303134] flex items-center justify-center shadow-sm"
                    aria-hidden="true"
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                )}
                {isChosenWrong && (
                  <span
                    className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-[#D93025] text-white ring-2 ring-[#303134] flex items-center justify-center shadow-sm"
                    aria-hidden="true"
                  >
                    <X className="w-3 h-3 stroke-[3]" />
                  </span>
                )}

                <span className="absolute bottom-1 right-1.5 text-[10px] font-mono tabular-nums text-[#9AA0A6] font-semibold pointer-events-none">
                  {idx + 1}
                </span>
              </button>
            );
          })}
        </div>
      </main>

      {/* Pause Privacy Veil */}
      {phase === 'PAUSED' && (
        <div
          className="fixed inset-0 z-50 bg-[#202124]/45 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deductive-pause-title"
        >
          <div className="w-full max-w-[380px] bg-white rounded-2xl border border-[#DADCE0] shadow-xl p-7 text-center">
            <div className="text-xs font-medium text-[#5F6368] font-mono tabular-nums">
              Q{questionNum} · {formatSprintClock(timeLeftSec)} left · {diffMeta.label} ({puzzle.size}×{puzzle.size})
            </div>
            <h2
              id="deductive-pause-title"
              className="mt-1.5 text-2xl font-bold text-[#202124] tracking-tight"
            >
              Challenge Paused
            </h2>
            <p className="mt-2 text-sm text-[#5F6368]">
              The timer is paused and the logic grid is hidden until you resume.
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setPhase('PLAYING')}
                className="w-full h-11 px-5 rounded-lg bg-[#1A73E8] hover:bg-[#1765CC] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Resume Challenge</span>
              </button>
              <button
                type="button"
                onClick={startFreshSession}
                className="w-full h-11 px-5 rounded-lg bg-white hover:bg-[#F8F9FA] text-[#3C4043] border border-[#DADCE0] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Restart Session</span>
              </button>
              <button
                type="button"
                onClick={onBackToHub}
                className="w-full h-10 px-4 rounded-lg text-xs font-medium text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] transition-colors whitespace-nowrap"
              >
                Back to Games Hub
              </button>
            </div>
          </div>
        </div>
      )}

      {/* End-of-Session Summary Modal */}
      {phase === 'SUMMARY' && (
        <div
          className="fixed inset-0 z-50 bg-[#202124]/45 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deductive-summary-title"
        >
          <div className="w-full max-w-[520px] bg-white rounded-2xl border border-[#DADCE0] shadow-2xl overflow-hidden my-auto">
            <div className="px-7 pt-7 pb-5 border-b border-[#F1F3F4]">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#5F6368]">{account.email}</div>
                  <h2
                    id="deductive-summary-title"
                    className="mt-0.5 text-2xl font-bold text-[#202124] tracking-tight"
                  >
                    Deductive Challenge Complete
                  </h2>
                </div>
                {isNewBest && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E8E3E] shrink-0">
                    <Trophy className="w-4 h-4" aria-hidden="true" />
                    <span>New Best</span>
                  </div>
                )}
              </div>
            </div>

            <div className="px-7 py-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <div className="text-xs text-[#5F6368]">Score</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#202124]">
                    {liveEval.score}
                    <span className="text-sm font-normal text-[#5F6368]">/100</span>
                  </div>
                  <div className={`text-[11px] font-semibold mt-0.5 ${getCapabilityBand(liveEval.score).colorClass}`}>
                    {getCapabilityBand(liveEval.score).label}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#5F6368]">Accuracy</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#1A73E8]">
                    {liveEval.accuracyPct}%
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5F6368]">
                    {correctCount}✓ / {wrongCount}✗
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#5F6368]">Solved</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#202124]">
                    {correctCount}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5F6368]">
                    {bestStreak} best streak
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#5F6368]">Peak Tier</div>
                  <div className="mt-1 text-lg font-bold text-[#202124] leading-8">
                    {peakDifficulty ? DIFFICULTY_META[peakDifficulty].label : 'None'}
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-[#F1F3F4] flex items-center justify-between text-xs text-[#5F6368]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#3C4043]">
                  <Award className="w-4 h-4 text-[#E37400]" aria-hidden="true" />
                  Personal Best:{' '}
                  <strong className="font-mono tabular-nums">{stats.bestScore}/100</strong>
                </span>
                <span className="font-mono tabular-nums">
                  Peak {stats.highestMilestone} · {stats.runsPlayed}{' '}
                  {stats.runsPlayed === 1 ? 'run' : 'runs'}
                </span>
              </div>

              {stats.recentRuns.length > 0 && (
                <div className="mt-5">
                  <div className="text-xs font-semibold text-[#3C4043] mb-2">Recent Runs</div>
                  <div className="border border-[#E8EAED] rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F8F9FA] text-[#5F6368] border-b border-[#E8EAED]">
                        <tr>
                          <th className="py-2 px-3 font-medium">Date</th>
                          <th className="py-2 px-3 font-medium text-right">Accuracy</th>
                          <th className="py-2 px-3 font-medium text-right">Peak</th>
                          <th className="py-2 px-3 font-medium text-right">Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F3F4] font-mono tabular-nums">
                        {stats.recentRuns.slice(0, 4).map((r) => (
                          <tr key={r.id} className="text-[#202124]">
                            <td className="py-2 px-3 font-sans text-[#5F6368]">
                              {new Date(r.completedAt).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="py-2 px-3 text-right">{r.primaryMetricValue}</td>
                            <td className="py-2 px-3 text-right font-sans">
                              {r.secondaryMetricValue}
                            </td>
                            <td className="py-2 px-3 text-right font-semibold">{r.score}/100</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={startFreshSession}
                  className="flex-1 h-11 px-5 rounded-lg bg-[#1A73E8] hover:bg-[#1765CC] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Play Again</span>
                </button>
                <button
                  type="button"
                  onClick={onBackToHub}
                  className="h-11 px-5 rounded-lg bg-white hover:bg-[#F8F9FA] text-[#3C4043] border border-[#DADCE0] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <LayoutGrid className="w-4 h-4" aria-hidden="true" />
                  <span>Games Hub</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
