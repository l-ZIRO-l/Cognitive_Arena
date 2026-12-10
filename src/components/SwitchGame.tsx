import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  LayoutGrid,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { createGameSession } from '../engine/gameAdapters';
import {
  applyPermutation,
  permToSpacedString,
  rowsEqual,
  SWITCH_DIFFICULTY_META,
  type SwitchDifficulty,
  type SwitchPuzzle,
} from '../engine/switchEngine';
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
import { SwitchShape } from './SwitchShape';

type SwitchPhase = 'PLAYING' | 'FEEDBACK' | 'PAUSED' | 'SUMMARY';

interface SwitchFeedback {
  outcome: 'correct' | 'wrong';
  deltaPoints: number;
}

interface SwitchGameProps {
  account: UserAccountProfile;
  isMuted: boolean;
  onToggleMute: () => void;
  onAccountUpdated: (account: UserAccountProfile) => void;
  onBackToHub: () => void;
}

function diffRank(d: SwitchDifficulty | null): number {
  if (d === 'hard') return 3;
  if (d === 'medium') return 2;
  if (d === 'easy') return 1;
  return 0;
}

function parseMilestoneRank(label: string): number {
  if (label.startsWith('Hard')) return 3;
  if (label.startsWith('Medium')) return 2;
  if (label.startsWith('Easy')) return 1;
  return 0;
}

function formatMilestone(d: SwitchDifficulty | null): string {
  if (!d) return 'Unranked';
  const m = SWITCH_DIFFICULTY_META[d];
  return `${m.label} · ${m.layersCount} ${m.layersCount === 1 ? 'Layer' : 'Layers'}`;
}

function initSelectionsForPuzzle(puzzle: SwitchPuzzle): Record<number, number | null> {
  const map: Record<number, number | null> = {};
  for (const layer of puzzle.layers) {
    map[layer.layerIndex] = layer.isLocked ? layer.correctOptionIdx : null;
  }
  return map;
}

export const SwitchGame: React.FC<SwitchGameProps> = ({
  account,
  isMuted,
  onToggleMute,
  onAccountUpdated,
  onBackToHub,
}) => {
  const sessionRef = useRef(createGameSession('switch', account.email));
  const questionStartRef = useRef<number>(Date.now());

  const [phase, setPhase] = useState<SwitchPhase>('PLAYING');
  const [questionNum, setQuestionNum] = useState<number>(1);
  const [difficulty, setDifficulty] = useState<SwitchDifficulty>(() =>
    sessionRef.current.getTier()
  );
  const [peakDifficulty, setPeakDifficulty] = useState<SwitchDifficulty | null>(null);
  const [puzzle, setPuzzle] = useState<SwitchPuzzle>(() => sessionRef.current.drawNext());
  const [selections, setSelections] = useState<Record<number, number | null>>(() =>
    initSelectionsForPuzzle(puzzle)
  );

  const [netPoints, setNetPoints] = useState<number>(0);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [wrongCount, setWrongCount] = useState<number>(0);
  const [currentStreak, setCurrentStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [timeLeftSec, setTimeLeftSec] = useState<number>(LOGIC_SPRINT_SECONDS);
  const [feedback, setFeedback] = useState<SwitchFeedback | null>(null);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);

  const advanceTimerRef = useRef<number | null>(null);
  const finishedRef = useRef<boolean>(false);
  const latestMetricsRef = useRef<{
    netPoints: number;
    correctCount: number;
    wrongCount: number;
    peakDifficulty: SwitchDifficulty | null;
  }>({ netPoints: 0, correctCount: 0, wrongCount: 0, peakDifficulty: null });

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
    const first = sessionRef.current.drawNext();
    setQuestionNum(1);
    setDifficulty(sessionRef.current.getTier());
    setPeakDifficulty(null);
    setPuzzle(first);
    setSelections(initSelectionsForPuzzle(first));
    setNetPoints(0);
    setCorrectCount(0);
    setWrongCount(0);
    setCurrentStreak(0);
    setBestStreak(0);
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
      peakDifficulty: finalPeak,
    } = latestMetricsRef.current;

    const evalResult = computeAccuracyGatedScore(finalNet, finalCorrect, finalWrong);
    const { account: updated, isNewBest: broke } = recordGameRun(account.email, 'switch', {
      score: evalResult.score,
      milestone: formatMilestone(finalPeak),
      milestoneRank: diffRank(finalPeak),
      prevMilestoneRankFn: parseMilestoneRank,
      primaryMetricLabel: 'Accuracy',
      primaryMetricValue: `${evalResult.accuracyPct}% (${finalCorrect}✓/${finalWrong}✗)`,
      secondaryMetricLabel: 'Peak',
      secondaryMetricValue: finalPeak ? SWITCH_DIFFICULTY_META[finalPeak].label : 'None',
    });
    onAccountUpdated(updated);
    setIsNewBest(broke);
    setPhase('SUMMARY');
  }, [account.email, clearAdvanceTimer, onAccountUpdated]);

  const evaluateRound = useCallback(
    (finalSelections: Record<number, number | null>) => {
      if (phase !== 'PLAYING') return;

      let curr = puzzle.topRow;
      let allSelected = true;
      for (const layer of puzzle.layers) {
        const chosenIdx = finalSelections[layer.layerIndex];
        if (chosenIdx === null || chosenIdx === undefined) {
          allSelected = false;
          break;
        }
        curr = applyPermutation(curr, layer.options[chosenIdx]);
      }
      const isCorrect = allSelected && rowsEqual(curr, puzzle.bottomRow);

      const responseTimeMs = Math.max(0, Date.now() - questionStartRef.current);
      const deltaPoints = isCorrect
        ? ADAPTIVE_POINTS_BY_TIER[puzzle.difficulty]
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
        deltaPoints,
      });
      setPhase('FEEDBACK');

      if (isCorrect) {
        soundEngine.playCorrect();
      } else {
        soundEngine.playWrong();
      }

      const delayMs = isCorrect ? 720 : 1250;
      advanceTimerRef.current = window.setTimeout(() => {
        if (finishedRef.current) return;
        const nextPuzzle = sessionRef.current.drawNext();
        setQuestionNum((q) => q + 1);
        setDifficulty(diffResult.tier);
        setPuzzle(nextPuzzle);
        setSelections(initSelectionsForPuzzle(nextPuzzle));
        questionStartRef.current = Date.now();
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

  const handleSelectOption = useCallback(
    (layerIndex: number, optionIdx: number) => {
      if (phase !== 'PLAYING') return;
      const layer = puzzle.layers[layerIndex];
      if (!layer || layer.isLocked) return;

      const currentChoice = selections[layerIndex];
      if (currentChoice === optionIdx) {
        soundEngine.playSelect();
        setSelections((prev) => ({ ...prev, [layerIndex]: null }));
        return;
      }

      const nextSelections = { ...selections, [layerIndex]: optionIdx };
      setSelections(nextSelections);

      const allComplete = puzzle.layers.every(
        (l) => nextSelections[l.layerIndex] !== null && nextSelections[l.layerIndex] !== undefined
      );

      if (allComplete) {
        evaluateRound(nextSelections);
      } else {
        soundEngine.playSelect();
      }
    },
    [phase, puzzle.layers, selections, evaluateRound]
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

  // Finish session cleanly when the 4-minute clock expires
  useEffect(() => {
    if (timeLeftSec === 0 && (phase === 'PLAYING' || phase === 'FEEDBACK')) {
      finishSession();
    }
  }, [timeLeftSec, phase, finishSession]);

  // Keyboard shortcuts: Escape pause; 1-3 select on first unfilled unlocked layer!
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
      if (digit >= 1 && digit <= 3) {
        const targetLayer = puzzle.layers.find(
          (l) => !l.isLocked && selections[l.layerIndex] === null
        );
        if (targetLayer) {
          e.preventDefault();
          handleSelectOption(targetLayer.layerIndex, digit - 1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, puzzle.layers, selections, handleSelectOption]);

  const diffMeta = SWITCH_DIFFICULTY_META[puzzle.difficulty];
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

  const unlockedCount = useMemo(
    () => puzzle.layers.filter((l) => !l.isLocked).length,
    [puzzle.layers]
  );
  const unlockedChosenCount = useMemo(
    () => puzzle.layers.filter((l) => !l.isLocked && selections[l.layerIndex] !== null).length,
    [puzzle.layers, selections]
  );

  const stats = account.games.switch;
  const liveEval = computeAccuracyGatedScore(netPoints, correctCount, wrongCount);
  const compactRows = puzzle.layers.length === 3;

  return (
    <div className="min-h-screen w-full bg-[#F8F9FA] flex flex-col">
      {/* Sleek Dark Top HUD Bar */}
      <div className="w-full shrink-0 select-none">
        <header className="w-full bg-[#202124] text-white px-4 sm:px-6 lg:px-10 py-2.5">
          <div className="w-full max-w-[2000px] mx-auto flex items-center justify-between gap-2 sm:gap-4">
            {/* Left: Pause & Mute */}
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

            {/* Center 4-slot telemetry metrics */}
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
                    <Star key={i} className="w-3 h-3 fill-current" />
                  ))}
                </span>
                <span className="text-white font-semibold hidden sm:inline">{diffMeta.label}</span>
              </div>
            </div>

            {/* Right: Game title & Hub button */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="hidden lg:flex flex-col items-end leading-tight">
                <span className="text-sm font-semibold tracking-tight text-white whitespace-nowrap">
                  Switch Challenge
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

      {/* Main Signal-Flow Switch Arena */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-5 sm:py-7">
        {/* Quiet top context metadata */}
        <div className="mb-4 flex items-center justify-center gap-2 text-xs text-[#5F6368]">
          <span>
            {puzzle.layers.length === 1
              ? '1 Switch Layer'
              : puzzle.layers.length === 2
                ? '2 Switch Layers'
                : '3 Switch Layers (1 Pre-Locked)'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">+{diffMeta.pointsReward} pts on solve</span>
          {currentStreak >= 2 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#1E8E3E] font-mono tabular-nums">
                {currentStreak} streak
              </span>
            </>
          )}
        </div>

        {/* Sleek Elevated Precision Signal-Router Card */}
        <div className="relative w-full max-w-[660px] bg-white border border-[#DADCE0] rounded-2xl shadow-[0_1px_2px_rgba(60,64,67,0.06),0_12px_32px_rgba(60,64,67,0.07)] px-5 sm:px-9 py-6 sm:py-7 flex flex-col items-center">
          {/* 1. INPUT SOURCE ROW */}
          <div className="w-full flex flex-col items-center">
            <span className="text-[11px] font-medium text-[#5F6368] mb-2">Input Sequence</span>
            <div className="flex items-center justify-center gap-2.5 sm:gap-4">
              {puzzle.topRow.map((shape, idx) => (
                <div key={`top-${idx}`} className="flex flex-col items-center gap-1.5">
                  <div
                    className={`${
                      compactRows ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-16 h-16 sm:w-[74px] sm:h-[74px]'
                    } rounded-xl bg-[#F8F9FA] border border-[#DADCE0] shadow-[0_1px_2px_rgba(60,64,67,0.06)] flex items-center justify-center`}
                  >
                    <SwitchShape shape={shape} size={compactRows ? 32 : 38} />
                  </div>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-[#80868B]">
                    {idx + 1}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 2. DYNAMIC SIGNAL FLOW CONNECTOR & SWITCH LAYERS */}
          <div className="w-full flex flex-col items-center my-2">
            {puzzle.layers.map((layer, idx) => {
              const selectedOpt = selections[layer.layerIndex];
              const isEvaluated = feedback !== null;
              const isLayerResolved = selectedOpt !== null;

              const connectorColor =
                isEvaluated && feedback.outcome === 'correct'
                  ? 'text-[#34A853] bg-[#34A853]'
                  : layer.isLocked
                    ? 'text-[#9334E6] bg-[#9334E6]'
                    : isLayerResolved
                      ? 'text-[#1A73E8] bg-[#1A73E8]'
                      : 'text-[#BDC1C6] bg-[#DADCE0]';

              const lineBg = connectorColor.split(' ')[1];
              const iconTxt = connectorColor.split(' ')[0];

              return (
                <React.Fragment key={layer.layerIndex}>
                  {/* Precision Signal Flow Node */}
                  <div className="flex flex-col items-center py-0.5" aria-hidden="true">
                    <div className={`w-[2px] ${compactRows ? 'h-2.5' : 'h-3.5'} ${lineBg} transition-colors duration-200`} />
                    <ChevronDown
                      className={`w-4 h-4 -my-1 ${iconTxt} transition-colors duration-200`}
                      strokeWidth={2.5}
                    />
                    <div className={`w-[2px] ${compactRows ? 'h-2' : 'h-2.5'} ${lineBg} transition-colors duration-200`} />
                  </div>

                  {/* Layer Rail */}
                  <div
                    className={`w-full rounded-xl border px-3 sm:px-4 ${
                      compactRows ? 'py-2' : 'py-3'
                    } transition-colors duration-150 ${
                      layer.isLocked
                        ? 'bg-[#F3E8FD]/45 border-[#D7AEFB]'
                        : 'bg-[#F8F9FA] border-[#E8EAED]'
                    }`}
                  >
                    {puzzle.layers.length > 1 && (
                      <div className="flex items-center justify-between mb-2 px-0.5">
                        <span className="text-[11px] font-medium text-[#5F6368] font-mono tabular-nums">
                          Layer {idx + 1}
                        </span>
                        {layer.isLocked ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7627BB]">
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            <span>Pre-selected</span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-[#80868B]">
                            {selectedOpt !== null ? 'Selected' : 'Choose 1'}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
                      {layer.options.map((perm, optIdx) => {
                        const isChosen = selectedOpt === optIdx;
                        const isTrueAnswer = optIdx === layer.correctOptionIdx;
                        const isLockedPicked = layer.isLocked && isChosen;

                        let btnClasses =
                          'bg-white border-[#DADCE0] text-[#202124] hover:border-[#8AB4F8] hover:shadow-sm';

                        if (isEvaluated) {
                          if (isTrueAnswer) {
                            btnClasses =
                              'bg-[#34A853] border-[#1E8E3E] text-white shadow-sm';
                          } else if (isChosen && !isTrueAnswer) {
                            btnClasses =
                              'bg-[#EA4335] border-[#C5221F] text-white shadow-sm';
                          } else {
                            btnClasses = 'bg-white/60 border-[#E8EAED] text-[#9AA0A6]';
                          }
                        } else if (isLockedPicked) {
                          btnClasses =
                            'bg-[#9334E6] border-[#7627BB] text-white shadow-sm cursor-default';
                        } else if (layer.isLocked) {
                          btnClasses =
                            'bg-white/55 border-[#E8EAED] text-[#9AA0A6] cursor-default';
                        } else if (isChosen) {
                          btnClasses =
                            'bg-[#1A73E8] border-[#1557B0] text-white shadow-sm';
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={phase !== 'PLAYING' || layer.isLocked}
                            onClick={() => handleSelectOption(layer.layerIndex, optIdx)}
                            aria-pressed={isChosen}
                            aria-label={`Layer ${idx + 1}, sequence ${permToSpacedString(perm)}`}
                            className={`relative ${
                              compactRows ? 'h-11' : 'h-12 sm:h-13'
                            } rounded-xl border-2 font-mono tabular-nums text-sm sm:text-base font-bold tracking-[0.16em] flex items-center justify-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-1 ${
                              phase === 'PLAYING' && !layer.isLocked ? 'active:scale-[0.97]' : ''
                            } ${btnClasses}`}
                          >
                            <span>{permToSpacedString(perm)}</span>
                            {isLockedPicked && !isEvaluated && (
                              <Lock
                                className="w-3.5 h-3.5 absolute right-2.5 opacity-85"
                                aria-hidden="true"
                              />
                            )}
                            {isEvaluated && isTrueAnswer && (
                              <Check
                                className="w-4 h-4 absolute right-2.5"
                                strokeWidth={3}
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </React.Fragment>
              );
            })}

            {/* Final Output Signal Flow Node */}
            <div className="flex flex-col items-center py-0.5" aria-hidden="true">
              <div
                className={`w-[2px] ${compactRows ? 'h-2.5' : 'h-3.5'} transition-colors duration-200 ${
                  feedback?.outcome === 'correct'
                    ? 'bg-[#34A853]'
                    : unlockedChosenCount === unlockedCount
                      ? 'bg-[#1A73E8]'
                      : 'bg-[#DADCE0]'
                }`}
              />
              <ChevronDown
                className={`w-4 h-4 -my-1 transition-colors duration-200 ${
                  feedback?.outcome === 'correct'
                    ? 'text-[#34A853]'
                    : unlockedChosenCount === unlockedCount
                      ? 'text-[#1A73E8]'
                      : 'text-[#BDC1C6]'
                }`}
                strokeWidth={2.5}
              />
              <div
                className={`w-[2px] ${compactRows ? 'h-2' : 'h-2.5'} transition-colors duration-200 ${
                  feedback?.outcome === 'correct'
                    ? 'bg-[#34A853]'
                    : unlockedChosenCount === unlockedCount
                      ? 'bg-[#1A73E8]'
                      : 'bg-[#DADCE0]'
                }`}
              />
            </div>
          </div>

          {/* 3. TARGET OUTPUT ROW */}
          <div className="w-full flex flex-col items-center">
            <div className="flex items-center justify-center gap-2.5 sm:gap-4">
              {puzzle.bottomRow.map((shape, idx) => (
                <div
                  key={`bot-${idx}`}
                  className={`${
                    compactRows ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-16 h-16 sm:w-[74px] sm:h-[74px]'
                  } rounded-xl bg-[#F8F9FA] border border-[#DADCE0] shadow-[0_1px_2px_rgba(60,64,67,0.06)] flex items-center justify-center`}
                >
                  <SwitchShape shape={shape} size={compactRows ? 32 : 38} />
                </div>
              ))}
            </div>
            <span className="text-[11px] font-medium text-[#5F6368] mt-2">Target Output</span>
          </div>

          {/* Crisp Elevated Correct Checkmark Overlay (refined upgrade of reference Screenshot 3!) */}
          {feedback?.outcome === 'correct' && (
            <div className="absolute inset-0 rounded-2xl bg-white/70 backdrop-blur-[2px] flex flex-col items-center justify-center pointer-events-none">
              <div className="w-14 h-14 rounded-full bg-[#34A853] text-white shadow-lg flex items-center justify-center">
                <Check className="w-8 h-8" strokeWidth={3} aria-hidden="true" />
              </div>
              <div className="mt-2.5 text-lg font-bold tracking-tight text-[#1E8E3E]">
                Correct · +{feedback.deltaPoints} {feedback.deltaPoints === 1 ? 'pt' : 'pts'}
              </div>
            </div>
          )}
        </div>

        {/* Clean Bottom Guidance & Status Strip */}
        <div
          className="mt-4 bg-white border border-[#DADCE0] rounded-xl shadow-[0_1px_3px_rgba(60,64,67,0.08)] px-5 py-2.5 text-center text-[13px] sm:text-sm font-medium max-w-[540px] w-full"
          role="status"
          aria-live="polite"
        >
          {feedback ? (
            <div
              className={`inline-flex items-center justify-center gap-2 ${
                feedback.outcome === 'correct' ? 'text-[#1E8E3E]' : 'text-[#D93025]'
              }`}
            >
              {feedback.outcome === 'correct' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {feedback.outcome === 'correct'
                  ? `Matched! +${feedback.deltaPoints} pts`
                  : `Not quite · ${feedback.deltaPoints} pt — correct switch highlighted in green`}
              </span>
            </div>
          ) : (
            <span className="text-[#3C4043]">
              {unlockedCount === 1
                ? 'Select the 4-digit switch code (or press 1–3) that produces the target row'
                : `Select ${unlockedCount - unlockedChosenCount} ${
                    unlockedCount - unlockedChosenCount === 1 ? 'more layer' : 'layers'
                  } to complete the switch chain`}
            </span>
          )}
        </div>
      </main>

      {/* Pause Privacy Shield */}
      {phase === 'PAUSED' && (
        <div
          className="fixed inset-0 z-50 bg-[#202124]/45 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="switch-pause-title"
        >
          <div className="w-full max-w-[380px] bg-white rounded-2xl border border-[#DADCE0] shadow-xl p-7 text-center">
            <div className="text-xs font-medium text-[#5F6368] font-mono tabular-nums">
              Q{questionNum} · {formatSprintClock(timeLeftSec)} left · {diffMeta.label} ({diffMeta.layersCount}{' '}
              {diffMeta.layersCount === 1 ? 'Layer' : 'Layers'})
            </div>
            <h2
              id="switch-pause-title"
              className="mt-1.5 text-2xl font-bold text-[#202124] tracking-tight"
            >
              Challenge Paused
            </h2>
            <p className="mt-2 text-sm text-[#5F6368]">
              The timer is paused and the switch board is hidden until you resume.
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
          aria-labelledby="switch-summary-title"
        >
          <div className="w-full max-w-[520px] bg-white rounded-2xl border border-[#DADCE0] shadow-2xl overflow-hidden my-auto">
            <div className="px-7 pt-7 pb-5 border-b border-[#F1F3F4]">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#5F6368]">{account.email}</div>
                  <h2
                    id="switch-summary-title"
                    className="mt-0.5 text-2xl font-bold text-[#202124] tracking-tight"
                  >
                    Switch Challenge Complete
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
                    {peakDifficulty ? SWITCH_DIFFICULTY_META[peakDifficulty].label : 'None'}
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
