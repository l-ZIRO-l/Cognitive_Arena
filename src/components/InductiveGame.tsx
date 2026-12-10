import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { createGameSession } from '../engine/gameAdapters';
import {
  INDUCTIVE_TIER_META,
  type InductiveGridData,
  type InductivePuzzle,
  type InductiveTier,
} from '../engine/inductiveEngine';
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
import { INDUCTIVE_SYMBOL_NAMES, InductiveSymbol } from './InductiveSymbol';

type InductivePhase = 'PLAYING' | 'FEEDBACK' | 'PAUSED' | 'SUMMARY';

interface FeedbackInfo {
  outcome: 'correct' | 'wrong';
  selectedIds: number[];
  deltaPoints: number;
}

interface InductiveGameProps {
  account: UserAccountProfile;
  isMuted: boolean;
  onToggleMute: () => void;
  onAccountUpdated: (account: UserAccountProfile) => void;
  onBackToHub: () => void;
}

function tierRank(tier: InductiveTier | null): number {
  if (tier === 'hard') return 3;
  if (tier === 'medium') return 2;
  if (tier === 'easy') return 1;
  return 0;
}

function parseTierMilestoneRank(label: string): number {
  if (label.startsWith('Hard')) return 3;
  if (label.startsWith('Medium')) return 2;
  if (label.startsWith('Easy')) return 1;
  return 0;
}

function formatTierMilestone(tier: InductiveTier | null): string {
  if (!tier) return 'Unranked';
  const m = INDUCTIVE_TIER_META[tier];
  return `${m.label} ${m.gridLabel}`;
}

interface MiniSymbolGridProps {
  grid: InductiveGridData;
  highlightPattern: boolean;
  highlightTone?: 'blue' | 'green';
  compact?: boolean;
}

const MiniSymbolGrid: React.FC<MiniSymbolGridProps> = ({
  grid,
  highlightPattern,
  highlightTone = 'green',
  compact = false,
}) => {
  const patternKeySet = useMemo(() => {
    const s = new Set<string>();
    if (highlightPattern) {
      for (const c of grid.patternCells) {
        s.add(`${c.row},${c.col}`);
      }
    }
    return s;
  }, [grid.patternCells, highlightPattern]);

  const cellDim =
    grid.size === 4
      ? compact
        ? 'w-9 h-9 sm:w-10 sm:h-10'
        : 'w-10 h-10 sm:w-11 sm:h-11'
      : compact
        ? 'w-11 h-11 sm:w-12 sm:h-12'
        : 'w-12 h-12 sm:w-13 sm:h-13';

  const iconSize = grid.size === 4 ? (compact ? 18 : 20) : compact ? 22 : 24;

  return (
    <div
      className="inline-grid gap-1.5"
      style={{ gridTemplateColumns: `repeat(${grid.size}, minmax(0, 1fr))` }}
    >
      {grid.cells.map((rowArr, r) =>
        rowArr.map((sym, c) => {
          const isPatternCell = patternKeySet.has(`${r},${c}`);
          const highlightClasses = isPatternCell
            ? highlightTone === 'green'
              ? 'bg-[#E6F4EA] border-[#34A853] ring-1 ring-[#34A853]/40'
              : 'bg-[#E8F0FE] border-[#1A73E8] ring-1 ring-[#1A73E8]/35'
            : 'bg-white border-[#E4E7EC]';

          return (
            <div
              key={`${r}-${c}`}
              className={`${cellDim} rounded-lg border flex items-center justify-center transition-colors duration-150 ${highlightClasses}`}
            >
              <InductiveSymbol symbol={sym} size={iconSize} />
            </div>
          );
        })
      )}
    </div>
  );
};

export const InductiveGame: React.FC<InductiveGameProps> = ({
  account,
  isMuted,
  onToggleMute,
  onAccountUpdated,
  onBackToHub,
}) => {
  const sessionRef = useRef(createGameSession('inductive', account.email));
  const questionStartRef = useRef<number>(Date.now());

  const [phase, setPhase] = useState<InductivePhase>('PLAYING');
  const [questionNum, setQuestionNum] = useState<number>(1);
  const [tier, setTier] = useState<InductiveTier>(() => sessionRef.current.getTier());
  const [puzzle, setPuzzle] = useState<InductivePuzzle>(() => sessionRef.current.drawNext());
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [netPoints, setNetPoints] = useState<number>(0);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [wrongCount, setWrongCount] = useState<number>(0);
  const [currentStreak, setCurrentStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [peakTier, setPeakTier] = useState<InductiveTier | null>(null);
  const [timeLeftSec, setTimeLeftSec] = useState<number>(LOGIC_SPRINT_SECONDS);
  const [feedback, setFeedback] = useState<FeedbackInfo | null>(null);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);

  const advanceTimerRef = useRef<number | null>(null);
  const finishedRef = useRef<boolean>(false);
  const latestMetricsRef = useRef<{
    netPoints: number;
    correctCount: number;
    wrongCount: number;
    peakTier: InductiveTier | null;
  }>({ netPoints: 0, correctCount: 0, wrongCount: 0, peakTier: null });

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
      peakTier: null,
    };
    sessionRef.current.reset();
    questionStartRef.current = Date.now();
    setQuestionNum(1);
    setTier(sessionRef.current.getTier());
    setPuzzle(sessionRef.current.drawNext());
    setSelectedIds([]);
    setNetPoints(0);
    setCorrectCount(0);
    setWrongCount(0);
    setCurrentStreak(0);
    setBestStreak(0);
    setPeakTier(null);
    setTimeLeftSec(LOGIC_SPRINT_SECONDS);
    setFeedback(null);
    setIsNewBest(false);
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
      peakTier: finalPeak,
    } = latestMetricsRef.current;

    const evalResult = computeAccuracyGatedScore(finalNet, finalCorrect, finalWrong);
    const { account: updated, isNewBest: broke } = recordGameRun(account.email, 'inductive', {
      score: evalResult.score,
      milestone: formatTierMilestone(finalPeak),
      milestoneRank: tierRank(finalPeak),
      prevMilestoneRankFn: parseTierMilestoneRank,
      primaryMetricLabel: 'Accuracy',
      primaryMetricValue: `${evalResult.accuracyPct}% (${finalCorrect}✓/${finalWrong}✗)`,
      secondaryMetricLabel: 'Peak',
      secondaryMetricValue: finalPeak ? INDUCTIVE_TIER_META[finalPeak].label : 'None',
    });
    onAccountUpdated(updated);
    setIsNewBest(broke);
    setPhase('SUMMARY');
  }, [account.email, clearAdvanceTimer, onAccountUpdated]);

  const evaluateSelection = useCallback(
    (chosenIds: number[]) => {
      if (phase !== 'PLAYING') return;

      const uniqueChosen = Array.from(new Set(chosenIds));
      const isCorrect =
        uniqueChosen.length === 2 &&
        uniqueChosen.every(
          (id) => puzzle.options[id]?.isCorrect === true && puzzle.correctIndices.includes(id)
        );

      const responseTimeMs = Math.max(0, Date.now() - questionStartRef.current);
      const deltaPoints = isCorrect
        ? ADAPTIVE_POINTS_BY_TIER[puzzle.tier]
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
        peakTier: diffResult.peakTier,
      };

      setNetPoints(nextNetPoints);
      setCorrectCount(nextCorrect);
      setWrongCount(nextWrong);
      setCurrentStreak(diffResult.streak);
      setBestStreak(diffResult.bestStreak);
      setPeakTier(diffResult.peakTier);
      setFeedback({
        outcome: isCorrect ? 'correct' : 'wrong',
        selectedIds: uniqueChosen,
        deltaPoints,
      });
      setPhase('FEEDBACK');

      if (isCorrect) {
        soundEngine.playCorrect();
      } else {
        soundEngine.playWrong();
      }

      const delayMs = isCorrect ? 850 : 1350;
      advanceTimerRef.current = window.setTimeout(() => {
        if (finishedRef.current) return;
        setQuestionNum((q) => q + 1);
        setTier(diffResult.tier);
        setPuzzle(sessionRef.current.drawNext());
        questionStartRef.current = Date.now();
        setSelectedIds([]);
        setFeedback(null);
        setPhase('PLAYING');
      }, delayMs);
    },
    [
      phase,
      puzzle,
      netPoints,
      correctCount,
      wrongCount,
    ]
  );

  const handleToggleOption = useCallback(
    (optionId: number) => {
      if (phase !== 'PLAYING') return;

      if (selectedIds.includes(optionId)) {
        soundEngine.playSelect();
        setSelectedIds((prev) => prev.filter((id) => id !== optionId));
        return;
      }

      const nextSelected = [...selectedIds, optionId];
      setSelectedIds(nextSelected);

      if (nextSelected.length === 1) {
        soundEngine.playSelect();
      } else if (nextSelected.length === 2) {
        evaluateSelection(nextSelected);
      }
    },
    [phase, selectedIds, evaluateSelection]
  );

  // Global 4-minute sprint countdown timer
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

  // End session cleanly when the 4-minute clock expires
  useEffect(() => {
    if (timeLeftSec === 0 && (phase === 'PLAYING' || phase === 'FEEDBACK')) {
      finishSession();
    }
  }, [timeLeftSec, phase, finishSession]);

  // Keyboard shortcuts: Escape pause, 1–4 toggle options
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
      if (digit >= 1 && digit <= 4) {
        e.preventDefault();
        handleToggleOption(digit - 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleToggleOption]);

  const tierMeta = INDUCTIVE_TIER_META[puzzle.tier];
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

  const stats = account.games.inductive;
  const liveEval = computeAccuracyGatedScore(netPoints, correctCount, wrongCount);
  const showPatternReveal = feedback !== null;

  return (
    <div className="min-h-screen w-full bg-[#F8F9FA] flex flex-col">
      {/* Sleek Dark Top HUD Bar */}
      <div className="w-full shrink-0 select-none">
        <header className="w-full bg-[#202124] text-white px-4 sm:px-6 lg:px-10 py-2.5">
          <div className="w-full max-w-[2000px] mx-auto flex items-center justify-between gap-2 sm:gap-4">
            {/* Left controls */}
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

            {/* Center 4-slot metrics */}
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
                  {Array.from({ length: tierMeta.stars }).map((_, i) => (
                    <Star key={i} className="w-3 h-3 fill-current" />
                  ))}
                </span>
                <span className="text-white font-semibold hidden sm:inline">{tierMeta.label}</span>
              </div>
            </div>

            {/* Right: Game title & Hub button */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="hidden lg:flex flex-col items-end leading-tight">
                <span className="text-sm font-semibold tracking-tight text-white whitespace-nowrap">
                  Inductive Game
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

        {/* Smooth GPU-scaled countdown progress bar */}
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

      {/* Main Centered Split Arena */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-5 sm:py-7">
        {/* Clean White Elevated Split Card matching reference layout */}
        <div className="w-full max-w-[940px] bg-white border border-[#DADCE0] rounded-2xl shadow-[0_1px_2px_rgba(60,64,67,0.06),0_10px_28px_rgba(60,64,67,0.06)] p-5 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-0 items-center">
          {/* LEFT PANEL: Two Pattern Examples */}
          <section className="md:col-span-5 md:pr-7 md:border-r border-[#E8EAED] flex flex-col items-center">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-[#E37400]">
              Pattern Examples
            </h1>
            <p className="mt-0.5 text-xs text-[#5F6368] font-mono tabular-nums">
              {tierMeta.label} · {puzzle.size}×{puzzle.size} grid
            </p>

            <div className="mt-4 flex flex-row md:flex-col items-center justify-center gap-4">
              {puzzle.examples.map((ex, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-[#F8F9FA] border border-[#E8EAED] flex flex-col items-center"
                >
                  <MiniSymbolGrid
                    grid={ex}
                    highlightPattern={showPatternReveal}
                    highlightTone="blue"
                  />
                </div>
              ))}
            </div>

            <p className="mt-3.5 text-xs text-[#5F6368] text-center">
              Both examples share one exact symbol pattern
            </p>
          </section>

          {/* RIGHT PANEL: Four Selectable Option Grids */}
          <section className="md:col-span-7 md:pl-7 flex flex-col items-center">
            <div className="text-center">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#E37400]">
                Which 2 follow the pattern?
              </h2>
              <p className="mt-0.5 text-xs text-[#5F6368] font-mono tabular-nums">
                {selectedIds.length}/2 selected
                {currentStreak >= 2 ? ` · ${currentStreak} streak` : ''}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3.5 sm:gap-4 w-full max-w-[480px]">
              {puzzle.options.map((opt) => {
                const isSelected = selectedIds.includes(opt.id);
                const isEvaluated = feedback !== null;
                const isPickedCorrect = isEvaluated && isSelected && opt.isCorrect;
                const isMissedCorrect = isEvaluated && !isSelected && opt.isCorrect;
                const isWrongSelection = isEvaluated && isSelected && !opt.isCorrect;
                const isUnselectedWrong = isEvaluated && !isSelected && !opt.isCorrect;

                let cardStyle =
                  'bg-[#F8F9FA] border-[#DADCE0] hover:border-[#8AB4F8] hover:bg-white';
                if (isPickedCorrect) {
                  cardStyle = 'bg-[#E6F4EA] border-[#1E8E3E] ring-2 ring-[#34A853]/35 shadow-sm';
                } else if (isMissedCorrect) {
                  cardStyle =
                    'bg-[#E6F4EA]/55 border-[#34A853] border-dashed ring-2 ring-[#34A853]/20';
                } else if (isWrongSelection) {
                  cardStyle = 'bg-[#FCE8E6] border-[#D93025] ring-2 ring-[#EA4335]/35 shadow-sm';
                } else if (isUnselectedWrong) {
                  cardStyle = 'bg-[#F8F9FA] border-[#E8EAED] opacity-45';
                } else if (isSelected) {
                  cardStyle = 'bg-[#E8F0FE]/55 border-[#1A73E8] ring-2 ring-[#1A73E8]/25';
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={phase !== 'PLAYING'}
                    onClick={() => handleToggleOption(opt.id)}
                    aria-pressed={isSelected}
                    aria-label={`Option ${opt.id + 1}`}
                    className={`relative rounded-xl border-2 p-3 flex flex-col items-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-2 ${
                      phase === 'PLAYING' ? 'active:scale-[0.98]' : 'cursor-default'
                    } ${cardStyle}`}
                  >
                    {/* Header row inside option card */}
                    <div className="w-full flex items-center justify-between mb-2 px-0.5 gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-[#3C4043] whitespace-nowrap">
                          Option {opt.id + 1}
                        </span>
                        {isPickedCorrect && (
                          <span className="text-[11px] font-semibold text-[#1E8E3E]">Right</span>
                        )}
                        {isMissedCorrect && (
                          <span className="text-[11px] font-semibold text-[#1E8E3E]">Missed</span>
                        )}
                        {isWrongSelection && (
                          <span className="text-[11px] font-semibold text-[#D93025]">Wrong</span>
                        )}
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono tabular-nums font-semibold shrink-0 ${
                          isPickedCorrect || isMissedCorrect
                            ? 'bg-[#1E8E3E] text-white'
                            : isWrongSelection
                              ? 'bg-[#D93025] text-white'
                              : isSelected
                                ? 'bg-[#1A73E8] text-white'
                                : 'bg-white border border-[#DADCE0] text-[#80868B]'
                        }`}
                      >
                        {isWrongSelection ? (
                          <X className="w-3 h-3" strokeWidth={3} aria-hidden="true" />
                        ) : isPickedCorrect || isMissedCorrect || isSelected ? (
                          <Check className="w-3 h-3" strokeWidth={3} aria-hidden="true" />
                        ) : (
                          opt.id + 1
                        )}
                      </span>
                    </div>

                    <MiniSymbolGrid
                      grid={opt}
                      highlightPattern={isPickedCorrect || isMissedCorrect}
                      highlightTone="green"
                      compact
                    />
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* High-Contrast Guidance & Reveal Banner */}
        <div
          className={`mt-5 rounded-xl px-5 py-2.5 text-center text-[13px] sm:text-sm font-semibold max-w-[640px] w-full transition-colors duration-200 ${
            feedback?.outcome === 'correct'
              ? 'bg-[#1E8E3E] text-white shadow-sm'
              : feedback
                ? 'bg-[#D93025] text-white shadow-sm'
                : 'bg-white border border-[#DADCE0] text-[#3C4043] font-medium shadow-[0_1px_3px_rgba(60,64,67,0.08)]'
          }`}
          role="status"
          aria-live="polite"
        >
          {feedback ? (
            <div className="inline-flex items-center justify-center gap-2 flex-wrap">
              {feedback.outcome === 'correct' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {feedback.outcome === 'correct'
                  ? `Correct · +${feedback.deltaPoints} pts — ${puzzle.ruleLabel} (${INDUCTIVE_SYMBOL_NAMES[puzzle.targetSymbol]})`
                  : `Wrong · ${feedback.deltaPoints} pt — Pattern: ${puzzle.ruleLabel} (${INDUCTIVE_SYMBOL_NAMES[puzzle.targetSymbol]})`}
              </span>
            </div>
          ) : (
            <span>
              {selectedIds.length === 0
                ? 'Click or press keys 1–4 to select 2 options that follow the same pattern'
                : 'Select 1 more option grid to lock in your pair'}
            </span>
          )}
        </div>
      </main>

      {/* Pause Shield */}
      {phase === 'PAUSED' && (
        <div
          className="fixed inset-0 z-50 bg-[#202124]/45 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inductive-pause-title"
        >
          <div className="w-full max-w-[380px] bg-white rounded-2xl border border-[#DADCE0] shadow-xl p-7 text-center">
            <div className="text-xs font-medium text-[#5F6368] font-mono tabular-nums">
              Q{questionNum} · {formatSprintClock(timeLeftSec)} left · {tierMeta.label} ({puzzle.size}×{puzzle.size})
            </div>
            <h2
              id="inductive-pause-title"
              className="mt-1.5 text-2xl font-bold text-[#202124] tracking-tight"
            >
              Challenge Paused
            </h2>
            <p className="mt-2 text-sm text-[#5F6368]">
              The timer is paused and the pattern grids are hidden until you resume.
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
          aria-labelledby="inductive-summary-title"
        >
          <div className="w-full max-w-[520px] bg-white rounded-2xl border border-[#DADCE0] shadow-2xl overflow-hidden my-auto">
            <div className="px-7 pt-7 pb-5 border-b border-[#F1F3F4]">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#5F6368]">{account.email}</div>
                  <h2
                    id="inductive-summary-title"
                    className="mt-0.5 text-2xl font-bold text-[#202124] tracking-tight"
                  >
                    Inductive Challenge Complete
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
                  <div className={`mt-0.5 text-[11px] font-semibold ${getCapabilityBand(liveEval.score).colorClass}`}>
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
                    {peakTier ? INDUCTIVE_TIER_META[peakTier].label : 'None'}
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
