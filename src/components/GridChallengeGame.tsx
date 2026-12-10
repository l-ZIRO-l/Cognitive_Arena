import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  LayoutGrid,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { createGameSession } from '../engine/gameAdapters';
import {
  evaluateGridRound,
  generateGridRound,
  GRID_ROUND_CONFIGS,
  PASS_BENCHMARK_PCT,
  TOTAL_GRID_TIME_SEC,
  type DotMatrix,
  type GridRoundData,
  type GridRoundResult,
} from '../engine/gridChallengeEngine';
import type { UserAccountProfile } from '../types/platform';
import { clampNormalizedScore, getCapabilityBand } from '../utils/scoring';
import { soundEngine } from '../utils/sound';
import { recordGameRun } from '../utils/storage';

type GridPhase = 'FLASH' | 'VALIDATE' | 'RECALL' | 'ROUND_REVIEW' | 'SUMMARY';

interface ValidationFeedbackState {
  pickedCorrect: boolean;
  userAnswer: boolean;
  explanation: string;
}

interface GridChallengeGameProps {
  account: UserAccountProfile;
  isMuted: boolean;
  onToggleMute: () => void;
  onAccountUpdated: (account: UserAccountProfile) => void;
  onBackToHub: () => void;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function parseMilestoneRank(label: string): number {
  const spanMatch = label.match(/(\d+)\s*Dots/i);
  if (spanMatch) return parseInt(spanMatch[1], 10);
  const roundMatch = label.match(/Round\s+(\d+)/i);
  if (roundMatch) return parseInt(roundMatch[1], 10);
  return 0;
}

/**
 * Reusable crisp dot-matrix visualizer (3x3, 4x4, or 5x5) used for both
 * Mirror Symmetry and Matrix-Dot Addition/Subtraction stages.
 */
const DotMatrixCard: React.FC<{
  matrix: DotMatrix;
  label?: string;
  accent?: 'teal' | 'blue' | 'slate';
  compact?: boolean;
}> = ({ matrix, label, accent = 'teal', compact = false }) => {
  const n = matrix.length;
  const dotSizeClass = compact
    ? n === 5
      ? 'w-3 h-3 sm:w-3.5 sm:h-3.5'
      : n === 4
        ? 'w-3.5 h-3.5 sm:w-4 sm:h-4'
        : 'w-4 h-4 sm:w-5 sm:h-5'
    : n === 5
      ? 'w-4 h-4 sm:w-5 sm:h-5'
      : n === 4
        ? 'w-5 h-5 sm:w-6 sm:h-6'
        : 'w-6 h-6 sm:w-7 sm:h-7';

  const gapClass = compact
    ? n === 5
      ? 'gap-1.5'
      : 'gap-2'
    : n === 5
      ? 'gap-2'
      : 'gap-2.5';

  const activeColor =
    accent === 'blue'
      ? 'bg-[#1A73E8] border-[#1557B0] shadow-[0_1px_3px_rgba(26,115,232,0.35)]'
      : accent === 'slate'
        ? 'bg-[#202124] border-[#202124]'
        : 'bg-[#00897B] border-[#00695C] shadow-[0_1px_3px_rgba(0,137,123,0.32)]';

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className={`rounded-xl bg-[#F8F9FA] border ${
          accent === 'blue' ? 'border-[#8AB4F8] bg-[#F8FBFF]' : 'border-[#DADCE0]'
        } ${compact ? 'p-3 sm:p-4' : 'p-4 sm:p-5'} flex items-center justify-center`}
      >
        <div
          className={`grid ${gapClass}`}
          style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
        >
          {matrix.map((row, r) =>
            row.map((active, c) => (
              <div
                key={`${r}-${c}`}
                className={`${dotSizeClass} rounded-full border transition-transform duration-150 ${
                  active
                    ? `${activeColor} scale-100`
                    : 'bg-[#E8EAED]/80 border-[#D2D6DC] scale-75'
                }`}
              />
            ))
          )}
        </div>
      </div>
      {label && (
        <span className="text-xs font-medium text-[#5F6368] tracking-tight">{label}</span>
      )}
    </div>
  );
};

export const GridChallengeGame: React.FC<GridChallengeGameProps> = ({
  account,
  isMuted,
  onToggleMute,
  onAccountUpdated,
  onBackToHub,
}) => {
  const sessionRef = useRef(createGameSession('grid', account.email));
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const [spanLevel, setSpanLevel] = useState<number>(() => sessionRef.current.getSubLevel(5));
  const [pendingNextSpan, setPendingNextSpan] = useState<number>(() =>
    sessionRef.current.getSubLevel(5)
  );
  const [roundData, setRoundData] = useState<GridRoundData>(() =>
    generateGridRound(1, sessionRef.current, sessionRef.current.getSubLevel(5))
  );
  const [phase, setPhase] = useState<GridPhase>('FLASH');
  const [cycleIndex, setCycleIndex] = useState<number>(0);

  // Flash sub-timer (pauses cleanly when isPaused is true)
  const [flashRemainingMs, setFlashRemainingMs] = useState<number>(
    GRID_ROUND_CONFIGS[0].flashMs
  );

  // Validation tracking within current round
  const [roundValidationCorrect, setRoundValidationCorrect] = useState<number>(0);
  const [validationFeedback, setValidationFeedback] =
    useState<ValidationFeedbackState | null>(null);

  // Recall selection within current round (ordered dot IDs)
  const [selectedSequence, setSelectedSequence] = useState<number[]>([]);

  // Completed rounds & cumulative score
  const [roundResults, setRoundResults] = useState<GridRoundResult[]>([]);
  const [currentRoundResult, setCurrentRoundResult] = useState<GridRoundResult | null>(null);
  const [totalScore, setTotalScore] = useState<number>(0);

  // Shared 5-minute global timer + pause & summary state
  const [timeLeftSec, setTimeLeftSec] = useState<number>(TOTAL_GRID_TIME_SEC);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);

  const feedbackTimerRef = useRef<number | null>(null);
  const finishedRef = useRef<boolean>(false);
  const flashRemainingRef = useRef<number>(GRID_ROUND_CONFIGS[0].flashMs);

  useEffect(() => {
    flashRemainingRef.current = flashRemainingMs;
  }, [flashRemainingMs]);

  const clearFeedbackTimer = useCallback(() => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearFeedbackTimer, [clearFeedbackTimer]);

  const finalizeSession = useCallback(
    (finalResults: GridRoundResult[], finalScore: number) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      clearFeedbackTimer();
      setIsPaused(false);
      setPhase('SUMMARY');
      soundEngine.playTimeUp();

      const completedCount = finalResults.length;
      const totalExact = finalResults.reduce((sum, r) => sum + r.exactMatches, 0);
      const totalTargets = finalResults.reduce((sum, r) => sum + r.totalTargets, 0);
      const recallPct =
        totalTargets > 0 ? Math.round((totalExact / totalTargets) * 100) : 0;
      const totalValRight = finalResults.reduce((sum, r) => sum + r.validationCorrect, 0);
      const totalValWrong = finalResults.reduce((sum, r) => sum + r.validationWrong, 0);
      const peakDots = finalResults.reduce(
        (max, r) => (r.passedBenchmark ? Math.max(max, r.totalTargets) : max),
        0
      );

      const milestoneLabel =
        peakDots > 0
          ? `${peakDots} Dots · ${completedCount} ${completedCount === 1 ? 'rd' : 'rds'}`
          : `${completedCount} ${completedCount === 1 ? 'Round' : 'Rounds'}`;

      const { account: updated, isNewBest: best } = recordGameRun(account.email, 'grid', {
        score: clampNormalizedScore(finalScore),
        milestone: milestoneLabel,
        milestoneRank: peakDots,
        prevMilestoneRankFn: parseMilestoneRank,
        primaryMetricLabel: 'Checks',
        primaryMetricValue: `${totalValRight}✓/${totalValWrong}✗`,
        secondaryMetricLabel: 'Recall',
        secondaryMetricValue: `${recallPct}%`,
      });
      setIsNewBest(best);
      onAccountUpdated(updated);
    },
    [account.email, clearFeedbackTimer, onAccountUpdated]
  );

  // Global 5-minute countdown timer (runs continuously while active; pauses only on Pause/Summary)
  useEffect(() => {
    if (isPaused || phase === 'SUMMARY') return;

    const interval = window.setInterval(() => {
      setTimeLeftSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        if (prev <= 11) {
          soundEngine.playTimerTick();
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [isPaused, phase]);

  // Trigger session end cleanly if global 5-minute timer hits 0
  useEffect(() => {
    if (timeLeftSec === 0 && phase !== 'SUMMARY' && !finishedRef.current) {
      finalizeSession(roundResults, totalScore);
    }
  }, [timeLeftSec, phase, roundResults, totalScore, finalizeSession]);

  // Smooth flash timer during FLASH phase (ticks at 40ms intervals without side effects inside state updaters)
  useEffect(() => {
    if (phase !== 'FLASH' || isPaused) return;

    soundEngine.playSelect();
    let lastTick = performance.now();
    let remaining = flashRemainingRef.current > 0 ? flashRemainingRef.current : roundData.config.flashMs;

    const timer = window.setInterval(() => {
      const now = performance.now();
      const delta = now - lastTick;
      lastTick = now;
      remaining -= delta;

      if (remaining <= 0) {
        window.clearInterval(timer);
        flashRemainingRef.current = 0;
        setFlashRemainingMs(0);
        setPhase('VALIDATE');
      } else {
        flashRemainingRef.current = remaining;
        setFlashRemainingMs(remaining);
      }
    }, 40);

    return () => window.clearInterval(timer);
  }, [phase, cycleIndex, roundNumber, isPaused, roundData.config.flashMs]);

  const startFreshSession = useCallback(() => {
    clearFeedbackTimer();
    finishedRef.current = false;
    sessionRef.current.reset();
    const initialSpan = sessionRef.current.getSubLevel(5);
    const r1 = generateGridRound(1, sessionRef.current, initialSpan);
    setRoundNumber(1);
    setSpanLevel(initialSpan);
    setPendingNextSpan(initialSpan);
    setRoundData(r1);
    setPhase('FLASH');
    setCycleIndex(0);
    setFlashRemainingMs(r1.config.flashMs);
    setRoundValidationCorrect(0);
    setValidationFeedback(null);
    setSelectedSequence([]);
    setRoundResults([]);
    setCurrentRoundResult(null);
    setTotalScore(0);
    setTimeLeftSec(TOTAL_GRID_TIME_SEC);
    setIsPaused(false);
    setIsNewBest(false);
  }, [clearFeedbackTimer]);

  const currentQuestion = roundData.questions[cycleIndex];
  const activeFlashDotId =
    phase === 'FLASH' ? roundData.targetSequence[cycleIndex] : null;

  const handleValidationAnswer = useCallback(
    (answer: boolean) => {
      if (phase !== 'VALIDATE' || isPaused || validationFeedback || !currentQuestion) return;

      const isRight = answer === currentQuestion.isCorrect;
      if (isRight) {
        soundEngine.playCorrect();
        setRoundValidationCorrect((c) => c + 1);
      } else {
        soundEngine.playWrong();
      }

      setValidationFeedback({
        pickedCorrect: isRight,
        userAnswer: answer,
        explanation: currentQuestion.explanation,
      });

      clearFeedbackTimer();
      feedbackTimerRef.current = window.setTimeout(() => {
        setValidationFeedback(null);
        const nextCycle = cycleIndex + 1;
        if (nextCycle < roundData.config.cycles) {
          setCycleIndex(nextCycle);
          setFlashRemainingMs(roundData.config.flashMs);
          setPhase('FLASH');
        } else {
          setSelectedSequence([]);
          setPhase('RECALL');
        }
      }, 420);
    },
    [phase, isPaused, validationFeedback, currentQuestion, clearFeedbackTimer, cycleIndex, roundData]
  );

  const handleToggleRecallDot = useCallback(
    (dotId: number) => {
      if (phase !== 'RECALL' || isPaused) return;
      setSelectedSequence((prev) => {
        const existingIdx = prev.indexOf(dotId);
        if (existingIdx !== -1) {
          soundEngine.playUndo();
          return prev.filter((id) => id !== dotId);
        }
        if (prev.length >= roundData.config.cycles) {
          soundEngine.playBlocked();
          return prev;
        }
        soundEngine.playSelect();
        return [...prev, dotId];
      });
    },
    [phase, isPaused, roundData.config.cycles]
  );

  const handleUndoRecall = useCallback(() => {
    if (phase !== 'RECALL' || isPaused) return;
    setSelectedSequence((prev) => {
      if (prev.length === 0) return prev;
      soundEngine.playUndo();
      return prev.slice(0, -1);
    });
  }, [phase, isPaused]);

  const handleClearRecall = useCallback(() => {
    if (phase !== 'RECALL' || isPaused) return;
    setSelectedSequence((prev) => {
      if (prev.length === 0) return prev;
      soundEngine.playUndo();
      return [];
    });
  }, [phase, isPaused]);

  const handleSubmitRecall = useCallback(() => {
    if (phase !== 'RECALL' || isPaused || selectedSequence.length === 0) return;

    const result = evaluateGridRound(
      roundData,
      selectedSequence,
      roundValidationCorrect
    );

    if (result.passedBenchmark) {
      soundEngine.playLevelClear();
    } else {
      soundEngine.playCorrect();
    }

    const roundQuality = result.passedBenchmark
      ? Math.max(
          0,
          Math.min(1, (result.combinedPct - PASS_BENCHMARK_PCT) / (100 - PASS_BENCHMARK_PCT))
        )
      : 0;
    const diffUpdate = sessionRef.current.recordResponse(
      {
        correct: result.passedBenchmark,
        quality: roundQuality,
        weight: 1.25,
      },
      5
    );

    setPendingNextSpan(diffUpdate.subLevel);
    setCurrentRoundResult(result);
    setRoundResults((prev) => [...prev, result]);
    setTotalScore((prev) => clampNormalizedScore(prev + result.pointsEarned));
    setPhase('ROUND_REVIEW');
  }, [phase, isPaused, selectedSequence, roundData, roundValidationCorrect]);

  const handleAdvanceAfterReview = useCallback(() => {
    if (phase !== 'ROUND_REVIEW') return;

    const nextNum = roundNumber + 1;
    const nextSpan = pendingNextSpan;
    const nextRound = generateGridRound(nextNum, sessionRef.current, nextSpan);
    setRoundNumber(nextNum);
    setSpanLevel(nextSpan);
    setRoundData(nextRound);
    setCycleIndex(0);
    setFlashRemainingMs(nextRound.config.flashMs);
    setRoundValidationCorrect(0);
    setValidationFeedback(null);
    setSelectedSequence([]);
    setCurrentRoundResult(null);
    setPhase('FLASH');
  }, [phase, roundNumber, pendingNextSpan]);

  // Keyboard shortcuts for crisp desktop speed
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase !== 'SUMMARY') {
        e.preventDefault();
        setIsPaused((p) => !p);
        return;
      }
      if (isPaused) return;

      if (phase === 'VALIDATE' && !validationFeedback) {
        const lower = e.key.toLowerCase();
        if (lower === '1' || lower === 'y' || lower === 'arrowleft') {
          e.preventDefault();
          handleValidationAnswer(true);
        } else if (lower === '2' || lower === 'n' || lower === 'arrowright') {
          e.preventDefault();
          handleValidationAnswer(false);
        }
      } else if (phase === 'RECALL') {
        if (e.key === 'Backspace') {
          e.preventDefault();
          handleUndoRecall();
        } else if (
          e.key === 'Enter' &&
          selectedSequence.length === roundData.config.cycles
        ) {
          e.preventDefault();
          handleSubmitRecall();
        }
      } else if (phase === 'ROUND_REVIEW' && e.key === 'Enter') {
        e.preventDefault();
        handleAdvanceAfterReview();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    isPaused,
    validationFeedback,
    selectedSequence.length,
    roundData.config.cycles,
    handleValidationAnswer,
    handleUndoRecall,
    handleSubmitRecall,
    handleAdvanceAfterReview,
  ]);

  // Summary metrics
  const summaryStats = useMemo(() => {
    const completed = roundResults.length;
    const avgCombined =
      completed > 0
        ? Math.round(roundResults.reduce((s, r) => s + r.combinedPct, 0) / completed)
        : 0;
    const totalExact = roundResults.reduce((s, r) => s + r.exactMatches, 0);
    const totalTargets = roundResults.reduce((s, r) => s + r.totalTargets, 0);
    const overallRecallPct =
      totalTargets > 0 ? Math.round((totalExact / totalTargets) * 100) : 0;

    const symRounds = roundResults.filter((r) => r.validationMode === 'symmetry');
    const symCorrect = symRounds.reduce((s, r) => s + r.validationCorrect, 0);
    const symTotal = symRounds.reduce((s, r) => s + r.totalValidations, 0);
    const symPct = symTotal > 0 ? Math.round((symCorrect / symTotal) * 100) : null;

    const arithRounds = roundResults.filter((r) => r.validationMode === 'arithmetic');
    const arithCorrect = arithRounds.reduce((s, r) => s + r.validationCorrect, 0);
    const arithTotal = arithRounds.reduce((s, r) => s + r.totalValidations, 0);
    const arithPct = arithTotal > 0 ? Math.round((arithCorrect / arithTotal) * 100) : null;

    const totalValRight = roundResults.reduce((s, r) => s + r.validationCorrect, 0);
    const totalValWrong = roundResults.reduce((s, r) => s + r.validationWrong, 0);
    const passedCount = roundResults.filter((r) => r.passedBenchmark).length;
    const peakDots = roundResults.reduce(
      (max, r) => (r.passedBenchmark ? Math.max(max, r.totalTargets) : max),
      0
    );

    return {
      completed,
      avgCombined,
      overallRecallPct,
      totalExact,
      totalTargets,
      totalValRight,
      totalValWrong,
      symPct,
      arithPct,
      passedCount,
      peakDots,
    };
  }, [roundResults]);

  const timeFraction = timeLeftSec / TOTAL_GRID_TIME_SEC;
  const timeBarColor =
    timeLeftSec <= 20
      ? 'bg-[#D93025]'
      : timeLeftSec <= 60
        ? 'bg-[#F9AB00]'
        : 'bg-[#00897B]';

  const flashFraction = Math.max(
    0,
    Math.min(1, flashRemainingMs / roundData.config.flashMs)
  );

  const modeHumanLabel =
    roundData.config.validationMode === 'symmetry'
      ? 'Mirror Symmetry'
      : 'Matrix Arithmetic';

  const nextSpanPreviewLevel = currentRoundResult ? pendingNextSpan : spanLevel;
  const nextRoundConfig = {
    ...GRID_ROUND_CONFIGS[nextSpanPreviewLevel - 1],
    round: roundNumber + 1,
    validationMode: (roundNumber + 1) % 2 === 1 ? ('symmetry' as const) : ('arithmetic' as const),
  };

  return (
    <div className="min-h-screen w-full bg-[#F8F9FA] flex flex-col select-none">
      {/* Dark Charcoal Google-Style Assessment HUD */}
      <header className="w-full bg-[#202124] text-white px-4 sm:px-6 lg:px-10 h-16 shrink-0">
        <div className="w-full max-w-[2000px] mx-auto h-full flex items-center justify-between gap-3">
          {/* Left: Game Identity & Round Counter */}
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-[#00897B] flex items-center justify-center">
                <span className="w-3 h-3 rounded-full bg-[#FBBC04]" />
              </div>
              <span className="text-sm sm:text-[15px] font-semibold tracking-tight whitespace-nowrap">
                Grid Challenge
              </span>
            </div>

            <span className="hidden md:inline text-[#5F6368]" aria-hidden="true">
              |
            </span>

            <div className="hidden sm:flex items-center gap-2 text-xs text-[#BDC1C6] whitespace-nowrap">
              <span className="font-mono tabular-nums font-semibold text-white">
                Round {roundNumber} · {roundData.config.cycles} Dots
              </span>
              <span aria-hidden="true">·</span>
              <span>{modeHumanLabel}</span>
            </div>
          </div>

          {/* Center: 6-Minute Countdown & Score */}
          <div className="flex items-center gap-4 sm:gap-6 shrink-0">
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline text-[11px] text-[#9AA0A6]">Time</span>
              <span
                className={`font-mono tabular-nums text-sm sm:text-base font-semibold ${
                  timeLeftSec <= 20
                    ? 'text-[#F28B82]'
                    : timeLeftSec <= 60
                      ? 'text-[#FDD663]'
                      : 'text-white'
                }`}
              >
                {formatClock(timeLeftSec)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden sm:inline text-[11px] text-[#9AA0A6]">Score</span>
              <span className="font-mono tabular-nums text-sm sm:text-base font-semibold text-[#81C995]">
                {totalScore}
                <span className="text-[#9AA0A6] font-normal">/100</span>
              </span>
            </div>
          </div>

          {/* Right: Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
              className="w-9 h-9 rounded-lg hover:bg-white/10 text-[#DADCE0] hover:text-white flex items-center justify-center transition-colors"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsPaused(true)}
              disabled={phase === 'SUMMARY'}
              aria-label="Pause game"
              className="h-9 px-2.5 sm:px-3 rounded-lg hover:bg-white/10 text-[#DADCE0] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Pause</span>
            </button>

            <button
              type="button"
              onClick={onBackToHub}
              className="h-9 px-2.5 sm:px-3 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Hub</span>
            </button>
          </div>
        </div>
      </header>

      {/* Smooth Global Time Progress Rail */}
      <div className="w-full h-1.5 bg-[#E8EAED] overflow-hidden shrink-0">
        <div
          className={`h-full origin-left transition-transform duration-300 ease-out ${timeBarColor}`}
          style={{ transform: `scaleX(${timeFraction})` }}
        />
      </div>

      {/* Main Arena Stage */}
      <main className="flex-1 w-full max-w-[1040px] mx-auto px-4 sm:px-8 py-6 sm:py-8 flex flex-col items-center justify-center">
        {/* PHASE 1: MEMORY FLASH */}
        {phase === 'FLASH' && (
          <div className="w-full max-w-[440px] flex flex-col items-center">
            <div className="text-center mb-5">
              <div className="text-xs text-[#5F6368] flex items-center justify-center gap-2">
                <span>Round {roundNumber}</span>
                <span aria-hidden="true">·</span>
                <span>{roundData.config.tierLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{modeHumanLabel}</span>
              </div>
              <h1 className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-[#202124]">
                Memorize Position {cycleIndex + 1} of {roundData.config.cycles}
              </h1>
              <p className="mt-1 text-sm text-[#5F6368]">
                Remember this dot&apos;s location and exact step in the sequence.
              </p>
            </div>

            {/* Locked Square Constellation Plot */}
            <div className="w-full max-w-[400px] aspect-square bg-white border border-[#DADCE0] rounded-2xl shadow-[0_1px_2px_rgba(60,64,67,0.08),0_10px_28px_rgba(60,64,67,0.06)] relative overflow-hidden">
              {/* Subtle spatial reference hairlines */}
              <div
                className="absolute inset-0 pointer-events-none"
                aria-hidden="true"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(60,64,67,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(60,64,67,0.04) 1px, transparent 1px)',
                  backgroundSize: '25% 25%',
                }}
              />

              {roundData.dots.map((dot) => {
                const isTarget = dot.id === activeFlashDotId;
                return (
                  <div
                    key={dot.id}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-150 ${
                      isTarget
                        ? 'w-11 h-11 sm:w-12 sm:h-12 bg-[#FBBC04] border-[2.5px] border-[#E37400] shadow-[0_0_0_9px_rgba(251,188,4,0.22),0_4px_14px_rgba(227,116,0,0.32)] scale-110 z-10'
                        : 'w-9 h-9 sm:w-10 sm:h-10 bg-[#ECEFF3] border-2 border-[#9AA0A6] z-0'
                    }`}
                    style={{
                      left: `${dot.x * 100}%`,
                      top: `${dot.y * 100}%`,
                    }}
                  />
                );
              })}
            </div>

            {/* Smooth Flash Countdown Bar */}
            <div className="w-full max-w-[400px] mt-4">
              <div className="flex items-center justify-between text-xs text-[#5F6368] mb-1.5">
                <span>Position flash</span>
                <span className="font-mono tabular-nums font-medium text-[#202124]">
                  {(flashRemainingMs / 1000).toFixed(1)}s
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#E8EAED] overflow-hidden">
                <div
                  className="h-full bg-[#F9AB00] origin-left"
                  style={{ transform: `scaleX(${flashFraction})` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* PHASE 2: ALTERNATING VISUAL VALIDATION */}
        {phase === 'VALIDATE' && currentQuestion && (
          <div className="w-full max-w-[760px] flex flex-col items-center">
            <div className="text-center mb-6">
              <div className="text-xs text-[#5F6368] flex items-center justify-center gap-2">
                <span>Round {roundNumber}</span>
                <span aria-hidden="true">·</span>
                <span>{modeHumanLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Check {cycleIndex + 1} of {roundData.config.cycles}
                </span>
              </div>
              <h1 className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-[#202124] text-balance">
                {currentQuestion.mode === 'symmetry'
                  ? 'Are these two dot patterns mirror-symmetrical?'
                  : 'Is this dot-matrix equation valid?'}
              </h1>
              <p className="mt-1 text-sm text-[#5F6368] max-w-xl mx-auto">
                {currentQuestion.mode === 'symmetry'
                  ? 'Check if the right figure is an exact horizontal reflection of the left figure across the center line.'
                  : currentQuestion.operator === '+'
                    ? 'Addition (+): Matrix C must combine every active dot from Matrix A and Matrix B.'
                    : 'Subtraction (−): Matrix C must keep Matrix A dots after removing every dot in Matrix B.'}
              </p>
            </div>

            {/* Validation Stage Surface */}
            <div className="w-full bg-white border border-[#DADCE0] rounded-2xl shadow-[0_1px_2px_rgba(60,64,67,0.08),0_10px_28px_rgba(60,64,67,0.06)] p-6 sm:p-8 flex flex-col items-center">
              {currentQuestion.mode === 'symmetry' ? (
                <div className="flex items-center justify-center gap-5 sm:gap-10 py-2">
                  <DotMatrixCard
                    matrix={currentQuestion.leftMatrix}
                    label="Left Pattern"
                    accent="teal"
                  />

                  {/* Vertical Mirror Axis */}
                  <div
                    className="flex flex-col items-center justify-center gap-2 self-stretch py-2"
                    aria-hidden="true"
                  >
                    <div className="flex-1 w-0 border-l-2 border-dashed border-[#00897B]/50" />
                    <span className="text-[11px] font-medium text-[#00897B] tracking-tight">
                      Axis
                    </span>
                    <div className="flex-1 w-0 border-l-2 border-dashed border-[#00897B]/50" />
                  </div>

                  <DotMatrixCard
                    matrix={currentQuestion.rightMatrix}
                    label="Right Pattern"
                    accent="teal"
                  />
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-5 py-2">
                  <DotMatrixCard
                    matrix={currentQuestion.matrixA}
                    label="Matrix A"
                    accent="teal"
                    compact
                  />

                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 mb-5 ${
                      currentQuestion.operator === '+'
                        ? 'bg-[#E0F2F1] text-[#00695C] border border-[#80CBC4]'
                        : 'bg-[#FEF7E0] text-[#B06000] border border-[#FDD663]'
                    }`}
                    aria-label={
                      currentQuestion.operator === '+' ? 'Plus' : 'Minus'
                    }
                  >
                    {currentQuestion.operator === '+' ? (
                      <Plus className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
                    ) : (
                      <Minus className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
                    )}
                  </div>

                  <DotMatrixCard
                    matrix={currentQuestion.matrixB}
                    label="Matrix B"
                    accent="teal"
                    compact
                  />

                  <div
                    className="text-2xl font-bold font-mono text-[#5F6368] px-1 mb-5"
                    aria-hidden="true"
                  >
                    =
                  </div>

                  <DotMatrixCard
                    matrix={currentQuestion.matrixC}
                    label="Result C"
                    accent="blue"
                    compact
                  />
                </div>
              )}

              {/* Answer Controls */}
              <div className="mt-7 w-full max-w-[460px] grid grid-cols-2 gap-3.5">
                <button
                  type="button"
                  disabled={Boolean(validationFeedback)}
                  onClick={() => handleValidationAnswer(true)}
                  className={`h-12 px-5 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E8E3E] focus-visible:ring-offset-2 whitespace-nowrap ${
                    validationFeedback && validationFeedback.userAnswer === true
                      ? validationFeedback.pickedCorrect
                        ? 'bg-[#1E8E3E] text-white shadow-sm'
                        : 'bg-[#D93025] text-white shadow-sm'
                      : 'bg-[#1E8E3E] hover:bg-[#187A35] active:bg-[#13652B] text-white shadow-xs disabled:opacity-60'
                  }`}
                >
                  <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  <span>
                    {currentQuestion.mode === 'symmetry' ? 'Symmetrical' : 'Valid'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(validationFeedback)}
                  onClick={() => handleValidationAnswer(false)}
                  className={`h-12 px-5 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D93025] focus-visible:ring-offset-2 whitespace-nowrap ${
                    validationFeedback && validationFeedback.userAnswer === false
                      ? validationFeedback.pickedCorrect
                        ? 'bg-[#1E8E3E] text-white shadow-sm'
                        : 'bg-[#D93025] text-white shadow-sm'
                      : 'bg-[#D93025] hover:bg-[#C5221F] active:bg-[#A50E0E] text-white shadow-xs disabled:opacity-60'
                  }`}
                >
                  <X className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  <span>
                    {currentQuestion.mode === 'symmetry' ? 'Not Symmetrical' : 'Not Valid'}
                  </span>
                </button>
              </div>

              {/* Brief Non-Blocking Feedback or Keyboard Hint */}
              <div className="mt-4 h-6 flex items-center justify-center">
                {validationFeedback ? (
                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      validationFeedback.pickedCorrect
                        ? 'text-[#1E8E3E]'
                        : 'text-[#D93025]'
                    }`}
                  >
                    {validationFeedback.pickedCorrect ? (
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>
                      {validationFeedback.pickedCorrect
                        ? 'Correct validation'
                        : 'Incorrect validation'}
                    </span>
                  </div>
                ) : (
                  <span className="text-xs text-[#80868B]">
                    Shortcuts: press 1 / Y for{' '}
                    {currentQuestion.mode === 'symmetry' ? 'Symmetrical' : 'Valid'} · 2 / N for{' '}
                    {currentQuestion.mode === 'symmetry' ? 'Not Symmetrical' : 'Not Valid'}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* PHASE 3: EXACT-SEQUENCE RECALL */}
        {phase === 'RECALL' && (
          <div className="w-full max-w-[440px] flex flex-col items-center">
            <div className="text-center mb-5">
              <div className="text-xs text-[#5F6368] flex items-center justify-center gap-2">
                <span>Round {roundNumber}</span>
                <span aria-hidden="true">·</span>
                <span>Sequence Recall</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums font-medium text-[#202124]">
                  Selected {selectedSequence.length} / {roundData.config.cycles}
                </span>
              </div>
              <h1 className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-[#202124]">
                Click the highlighted dots in exact order
              </h1>
              <p className="mt-1 text-sm text-[#5F6368]">
                Select position 1 through {roundData.config.cycles} in the order they appeared.
              </p>
            </div>

            {/* Identical Locked Square Constellation Plot */}
            <div className="w-full max-w-[400px] aspect-square bg-white border border-[#DADCE0] rounded-2xl shadow-[0_1px_2px_rgba(60,64,67,0.08),0_10px_28px_rgba(60,64,67,0.06)] relative overflow-hidden">
              {/* Subtle spatial reference hairlines */}
              <div
                className="absolute inset-0 pointer-events-none"
                aria-hidden="true"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(60,64,67,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(60,64,67,0.04) 1px, transparent 1px)',
                  backgroundSize: '25% 25%',
                }}
              />

              {/* Subtle dashed path linking selected dots in order */}
              {selectedSequence.length >= 2 && (
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <polyline
                    fill="none"
                    stroke="#1A73E8"
                    strokeOpacity="0.32"
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                    points={selectedSequence
                      .map((id) => {
                        const d = roundData.dots.find((dot) => dot.id === id);
                        return d ? `${d.x * 100},${d.y * 100}` : '';
                      })
                      .filter(Boolean)
                      .join(' ')}
                  />
                </svg>
              )}

              {roundData.dots.map((dot) => {
                const orderIdx = selectedSequence.indexOf(dot.id);
                const isSelected = orderIdx !== -1;
                return (
                  <button
                    key={dot.id}
                    type="button"
                    onClick={() => handleToggleRecallDot(dot.id)}
                    aria-label={
                      isSelected
                        ? `Selected as step ${orderIdx + 1}. Click to deselect.`
                        : `Select dot as step ${selectedSequence.length + 1}`
                    }
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center font-mono tabular-nums font-bold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-2 ${
                      isSelected
                        ? 'w-11 h-11 sm:w-12 sm:h-12 bg-[#1A73E8] border-2 border-[#1557B0] text-white text-sm sm:text-base shadow-[0_0_0_5px_rgba(26,115,232,0.18)] scale-105 z-10'
                        : 'w-10 h-10 sm:w-11 sm:h-11 bg-[#ECEFF3] hover:bg-[#E8F0FE] border-2 border-[#9AA0A6] hover:border-[#1A73E8] text-transparent z-0'
                    }`}
                    style={{
                      left: `${dot.x * 100}%`,
                      top: `${dot.y * 100}%`,
                    }}
                  >
                    {isSelected ? orderIdx + 1 : ''}
                  </button>
                );
              })}
            </div>

            {/* Action Bar */}
            <div className="w-full max-w-[400px] mt-5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUndoRecall}
                  disabled={selectedSequence.length === 0}
                  className="h-11 px-3.5 rounded-xl bg-white hover:bg-[#F1F3F4] border border-[#DADCE0] text-xs sm:text-sm font-medium text-[#3C4043] inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap"
                >
                  <Undo2 className="w-4 h-4 text-[#5F6368]" aria-hidden="true" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearRecall}
                  disabled={selectedSequence.length === 0}
                  className="h-11 px-3.5 rounded-xl bg-white hover:bg-[#F1F3F4] border border-[#DADCE0] text-xs sm:text-sm font-medium text-[#3C4043] transition-colors disabled:opacity-40 whitespace-nowrap"
                >
                  Clear
                </button>
              </div>

              <button
                type="button"
                onClick={handleSubmitRecall}
                disabled={selectedSequence.length === 0}
                className={`h-11 px-6 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-2 whitespace-nowrap ${
                  selectedSequence.length === roundData.config.cycles
                    ? 'bg-[#1A73E8] hover:bg-[#1765CC] text-white shadow-sm'
                    : 'bg-[#1A73E8]/85 hover:bg-[#1765CC] text-white disabled:bg-[#DADCE0] disabled:text-[#80868B]'
                }`}
              >
                <span>Submit Sequence</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* PHASE 4: INSTANT ROUND REVIEW */}
        {phase === 'ROUND_REVIEW' && currentRoundResult && (
          <div className="w-full max-w-[860px] bg-white border border-[#DADCE0] rounded-2xl shadow-[0_1px_2px_rgba(60,64,67,0.08),0_10px_28px_rgba(60,64,67,0.06)] overflow-hidden grid grid-cols-1 md:grid-cols-12">
            {/* Left: Visual Sequence Comparison Map */}
            <div className="md:col-span-6 p-6 sm:p-7 bg-[#F8F9FA] border-b md:border-b-0 md:border-r border-[#E8EAED] flex flex-col items-center justify-center">
              <div className="w-full max-w-[320px] aspect-square bg-white border border-[#DADCE0] rounded-2xl relative overflow-hidden">
                {/* Expected sequence path */}
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <polyline
                    fill="none"
                    stroke="#1E8E3E"
                    strokeOpacity="0.32"
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                    points={currentRoundResult.targetSequence
                      .map((id) => {
                        const d = roundData.dots.find((dot) => dot.id === id);
                        return d ? `${d.x * 100},${d.y * 100}` : '';
                      })
                      .filter(Boolean)
                      .join(' ')}
                  />
                </svg>

                {roundData.dots.map((dot) => {
                  const expectedIdx = currentRoundResult.targetSequence.indexOf(dot.id);
                  const pickedIdx = currentRoundResult.selectedSequence.indexOf(dot.id);
                  const isExact = expectedIdx !== -1 && expectedIdx === pickedIdx;
                  const isWrongOrder =
                    expectedIdx !== -1 && pickedIdx !== -1 && expectedIdx !== pickedIdx;
                  const isMissed = expectedIdx !== -1 && pickedIdx === -1;
                  const isFalsePick = expectedIdx === -1 && pickedIdx !== -1;

                  let styleClass =
                    'w-8 h-8 bg-[#ECEFF3] border border-[#BDC1C6] text-transparent';
                  let label = '';

                  if (isExact) {
                    styleClass =
                      'w-10 h-10 bg-[#1E8E3E] border-2 border-[#137333] text-white shadow-xs z-10';
                    label = String(expectedIdx + 1);
                  } else if (isWrongOrder) {
                    styleClass =
                      'w-10 h-10 bg-[#FEF7E0] border-2 border-[#E37400] text-[#B06000] z-10';
                    label = String(expectedIdx + 1);
                  } else if (isMissed) {
                    styleClass =
                      'w-10 h-10 bg-[#FCE8E6] border-2 border-dashed border-[#D93025] text-[#C5221F] z-10';
                    label = String(expectedIdx + 1);
                  } else if (isFalsePick) {
                    styleClass =
                      'w-9 h-9 bg-[#FCE8E6] border-2 border-[#D93025] text-[#C5221F] z-10';
                    label = '×';
                  }

                  return (
                    <div
                      key={dot.id}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center font-mono tabular-nums text-xs font-bold ${styleClass}`}
                      style={{
                        left: `${dot.x * 100}%`,
                        top: `${dot.y * 100}%`,
                      }}
                    >
                      {label}
                    </div>
                  );
                })}
              </div>

              {/* Clean unboxed legend */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-[#5F6368]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1E8E3E]" />
                  <span>Exact order</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FEF7E0] border border-[#E37400]" />
                  <span>Wrong order (shows true #)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FCE8E6] border border-dashed border-[#D93025]" />
                  <span>Missed</span>
                </span>
              </div>
            </div>

            {/* Right: Round Score Breakdown & Next Round Action */}
            <div className="md:col-span-6 p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#5F6368]">
                  <span>Round {currentRoundResult.round}</span>
                  <span aria-hidden="true">·</span>
                  <span>{currentRoundResult.tierLabel}</span>
                </div>

                <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-[#202124]">
                  {currentRoundResult.passedBenchmark
                    ? 'Round Complete'
                    : 'Round Recorded'}
                </h2>

                <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold">
                  {currentRoundResult.passedBenchmark ? (
                    <>
                      <CheckCircle2
                        className="w-4 h-4 text-[#1E8E3E]"
                        aria-hidden="true"
                      />
                      <span className="text-[#1E8E3E]">
                        Benchmark met ({currentRoundResult.combinedPct}% ≥ {PASS_BENCHMARK_PCT}%) · Stepping up
                      </span>
                    </>
                  ) : (
                    <>
                      <Award className="w-4 h-4 text-[#E37400]" aria-hidden="true" />
                      <span className="text-[#B06000]">
                        Combined score {currentRoundResult.combinedPct}% · Adapting difficulty
                      </span>
                    </>
                  )}
                </div>

                {/* Clean 3-Metric Breakdown */}
                <div className="mt-6 space-y-3 border-t border-[#F1F3F4] pt-5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#5F6368]">Sequence Recall (60% weight)</span>
                    <span className="font-mono tabular-nums font-semibold text-[#202124]">
                      {currentRoundResult.exactMatches}/{currentRoundResult.totalTargets} exact ·{' '}
                      {currentRoundResult.recallPct}%
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#5F6368]">
                      {currentRoundResult.validationMode === 'symmetry'
                        ? 'Mirror Symmetry'
                        : 'Matrix Arithmetic'}{' '}
                      (40% net)
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#202124]">
                      {currentRoundResult.validationCorrect}✓/{currentRoundResult.validationWrong}✗ ·{' '}
                      {currentRoundResult.validationPct}%
                    </span>
                  </div>

                  <div className="pt-3 border-t border-[#F1F3F4] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#202124]">
                      Points Earned
                    </span>
                    <span className="font-mono tabular-nums text-lg font-bold text-[#00897B]">
                      +{currentRoundResult.pointsEarned} / {currentRoundResult.maxRoundPoints} pts
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <p className="text-xs text-[#5F6368] mb-3 leading-relaxed">
                  Next up: <strong className="text-[#202124]">Round {nextRoundConfig.round}</strong>{' '}
                  — {nextRoundConfig.cycles} memory positions with{' '}
                  <strong className="text-[#202124]">
                    {nextRoundConfig.validationMode === 'symmetry'
                      ? 'Mirror Symmetry'
                      : 'Dot-Matrix Addition & Subtraction'}
                  </strong>
                  .
                </p>

                <button
                  type="button"
                  onClick={handleAdvanceAfterReview}
                  className="w-full h-12 px-6 rounded-xl bg-[#1A73E8] hover:bg-[#1765CC] active:bg-[#1557B0] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors whitespace-nowrap"
                >
                  <span>Start Round {roundNumber + 1}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* PAUSE MODAL */}
      {isPaused && phase !== 'SUMMARY' && (
        <div
          className="fixed inset-0 z-50 bg-[#202124]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grid-pause-title"
        >
          <div className="w-full max-w-[400px] bg-white border border-[#DADCE0] rounded-2xl shadow-xl p-7">
            <h2
              id="grid-pause-title"
              className="text-xl font-bold tracking-tight text-[#202124]"
            >
              Session Paused
            </h2>
            <p className="mt-2 text-sm text-[#5F6368] leading-relaxed">
              Your 5-minute sprint timer and current memory sequence are safely paused at Round{' '}
              {roundNumber}.
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setIsPaused(false)}
                className="w-full h-11 px-5 rounded-xl bg-[#1A73E8] hover:bg-[#1765CC] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Resume Assessment</span>
              </button>
              <button
                type="button"
                onClick={startFreshSession}
                className="w-full h-11 px-5 rounded-xl bg-white hover:bg-[#F1F3F4] border border-[#DADCE0] text-sm font-medium text-[#3C4043] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4 text-[#5F6368]" aria-hidden="true" />
                <span>Restart Run</span>
              </button>
              <button
                type="button"
                onClick={onBackToHub}
                className="w-full h-11 px-5 rounded-xl bg-white hover:bg-[#F1F3F4] text-sm font-medium text-[#5F6368] transition-colors whitespace-nowrap"
              >
                Return to Games Hub
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FINAL SESSION SUMMARY MODAL */}
      {phase === 'SUMMARY' && (
        <div
          className="fixed inset-0 z-50 bg-[#202124]/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grid-summary-title"
        >
          <div className="w-full max-w-[540px] bg-white border border-[#DADCE0] rounded-2xl shadow-2xl p-7 sm:p-8 my-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-[#5F6368]">
                  5-minute adaptive sprint complete · {summaryStats.completed}{' '}
                  {summaryStats.completed === 1 ? 'round' : 'rounds'} finished
                </div>
                <h2
                  id="grid-summary-title"
                  className="mt-1 text-2xl font-bold tracking-tight text-[#202124]"
                >
                  Grid Challenge Summary
                </h2>
              </div>
              <div className="w-11 h-11 rounded-xl bg-[#E0F2F1] text-[#00897B] flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            {isNewBest && (
              <div className="mt-3 text-xs font-semibold text-[#1E8E3E] inline-flex items-center gap-1.5">
                <Award className="w-4 h-4" aria-hidden="true" />
                <span>New personal best saved to {account.email}</span>
              </div>
            )}

            {/* Top Headline Stats */}
            <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-[#E8EAED]">
                <div className="text-[11px] text-[#5F6368]">Score</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#202124]">
                  {totalScore}
                  <span className="text-xs font-normal text-[#5F6368]">/100</span>
                </div>
                <div className={`mt-0.5 text-[11px] font-semibold ${getCapabilityBand(totalScore).colorClass}`}>
                  {getCapabilityBand(totalScore).label}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-[#E8EAED]">
                <div className="text-[11px] text-[#5F6368]">Checks</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#00897B]">
                  {summaryStats.totalValRight}✓
                  <span className="text-sm font-normal text-[#D93025]">/{summaryStats.totalValWrong}✗</span>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-[#E8EAED]">
                <div className="text-[11px] text-[#5F6368]">Exact Recall</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#1A73E8]">
                  {summaryStats.overallRecallPct}%
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-[#E8EAED]">
                <div className="text-[11px] text-[#5F6368]">Peak Span</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#202124]">
                  {summaryStats.peakDots > 0 ? `${summaryStats.peakDots} Dots` : '—'}
                </div>
              </div>
            </div>

            {/* Symmetry vs Matrix Arithmetic Split */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5F6368] font-mono tabular-nums">
              <span>
                Symmetry:{' '}
                <strong className="text-[#202124]">
                  {summaryStats.symPct !== null ? `${summaryStats.symPct}%` : '—'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Matrix +/-:{' '}
                <strong className="text-[#202124]">
                  {summaryStats.arithPct !== null ? `${summaryStats.arithPct}%` : '—'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Benchmarks met:{' '}
                <strong className="text-[#202124]">
                  {summaryStats.passedCount}/{summaryStats.completed}
                </strong>
              </span>
            </div>

            {/* Per-Round Table */}
            {roundResults.length > 0 && (
              <div className="mt-5 border-t border-[#E8EAED] pt-4">
                <div className="text-xs font-semibold text-[#202124] mb-2.5">
                  Round-by-Round Breakdown
                </div>
                <div className="space-y-1.5">
                  {roundResults.map((r) => (
                    <div
                      key={r.round}
                      className="flex items-center justify-between text-xs py-1.5 px-3 rounded-lg bg-[#F8F9FA]"
                    >
                      <div className="flex items-center gap-2 text-[#3C4043]">
                        <span className="font-mono tabular-nums font-semibold text-[#202124]">
                          R{r.round}
                        </span>
                        <span className="text-[#5F6368]">
                          {r.validationMode === 'symmetry'
                            ? 'Mirror Symmetry'
                            : 'Matrix +/−'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        <span className="text-[#5F6368]">
                          Recall {r.exactMatches}/{r.totalTargets}
                        </span>
                        <span className="text-[#5F6368]">
                          Check {r.validationCorrect}/{r.totalValidations}
                        </span>
                        <span
                          className={`font-semibold w-10 text-right ${
                            r.passedBenchmark ? 'text-[#1E8E3E]' : 'text-[#B06000]'
                          }`}
                        >
                          {r.combinedPct}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Primary Actions */}
            <div className="mt-6 flex flex-col sm:flex-row items-center gap-3">
              <button
                type="button"
                onClick={startFreshSession}
                className="w-full sm:flex-1 h-11 px-5 rounded-xl bg-[#1A73E8] hover:bg-[#1765CC] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={onBackToHub}
                className="w-full sm:flex-1 h-11 px-5 rounded-xl bg-white hover:bg-[#F1F3F4] border border-[#DADCE0] text-sm font-medium text-[#3C4043] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <LayoutGrid className="w-4 h-4 text-[#5F6368]" aria-hidden="true" />
                <span>Back to Games Hub</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
