import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createGameSession,
  difficultyToRank,
  type GamePuzzleTypeMap,
} from '../../engine/gameAdapters';
import type { UserAccountProfile } from '../../types/platform';
import {
  ADAPTIVE_POINTS_BY_TIER,
  ADAPTIVE_WRONG_PENALTY,
  computeAccuracyGatedScore,
  LOGIC_SPRINT_SECONDS,
  type StandardDifficulty,
} from '../../utils/scoring';
import { submitGameRun } from '../../utils/api';
import { soundEngine } from '../../utils/sound';
import { applyRunOptimistically } from '../../utils/storage';
import { usePauseShortcut, useSprintTimer } from './useSprintTimer';

export type LogicSprintGameId = 'deductive' | 'inductive' | 'switch';
export type LogicSprintPhase = 'PLAYING' | 'FEEDBACK' | 'PAUSED' | 'SUMMARY';

export type LogicSprintFeedback<TExtra> = TExtra & {
  outcome: 'correct' | 'wrong';
  deltaPoints: number;
};

interface UseLogicSprintOptions<K extends LogicSprintGameId> {
  gameId: K;
  account: UserAccountProfile;
  durationSec?: number;
  getTierForPuzzle: (puzzle: GamePuzzleTypeMap[K]) => StandardDifficulty;
  formatMilestone: (tier: StandardDifficulty | null) => string;
  getTierLabel: (tier: StandardDifficulty) => string;
  onAccountUpdated: (account: UserAccountProfile) => void;
  onPuzzleLoaded?: (puzzle: GamePuzzleTypeMap[K]) => void;
}

function parseTierMilestoneRank(label: string): number {
  if (label.startsWith('Hard')) return 3;
  if (label.startsWith('Medium')) return 2;
  if (label.startsWith('Easy')) return 1;
  return 0;
}

/**
 * Unified adaptive Q&A sprint controller shared by Deductive, Inductive, and Switch
 * (and any future timed adaptive logic challenge).
 *
 * Manages CognitiveSession draws, equal Easy start, fluency-timed adaptive updates,
 * anti-spam accuracy-gated 0–100 scoring, global countdown, Escape pause, and run persistence.
 */
export function useLogicSprint<K extends LogicSprintGameId, TFeedbackExtra = Record<string, never>>({
  gameId,
  account,
  durationSec = LOGIC_SPRINT_SECONDS,
  getTierForPuzzle,
  formatMilestone,
  getTierLabel,
  onAccountUpdated,
  onPuzzleLoaded,
}: UseLogicSprintOptions<K>) {
  const sessionRef = useRef(createGameSession(gameId, account.email));
  const questionStartRef = useRef<number>(Date.now());
  const pauseStartedAtRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const finishedRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const onPuzzleLoadedRef = useRef(onPuzzleLoaded);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    onPuzzleLoadedRef.current = onPuzzleLoaded;
  }, [onPuzzleLoaded]);

  const [phase, setPhase] = useState<LogicSprintPhase>('PLAYING');
  const [questionNum, setQuestionNum] = useState<number>(1);
  const [difficulty, setDifficulty] = useState<StandardDifficulty>(() =>
    sessionRef.current.getTier()
  );
  const [peakDifficulty, setPeakDifficulty] = useState<StandardDifficulty | null>(null);
  const [puzzle, setPuzzle] = useState<GamePuzzleTypeMap[K]>(() =>
    sessionRef.current.drawNext()
  );

  const [netPoints, setNetPoints] = useState<number>(0);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [wrongCount, setWrongCount] = useState<number>(0);
  const [currentStreak, setCurrentStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [feedback, setFeedback] = useState<LogicSprintFeedback<TFeedbackExtra> | null>(null);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);

  const latestMetricsRef = useRef<{
    netPoints: number;
    correctCount: number;
    wrongCount: number;
    peakDifficulty: StandardDifficulty | null;
  }>({ netPoints: 0, correctCount: 0, wrongCount: 0, peakDifficulty: null });

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearAdvanceTimer, [clearAdvanceTimer]);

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
    const milestone = formatMilestone(finalPeak);
    const primaryMetricLabel = 'Accuracy';
    const primaryMetricValue = `${evalResult.accuracyPct}% (${finalCorrect}✓/${finalWrong}✗)`;
    const secondaryMetricLabel = 'Peak';
    const secondaryMetricValue = finalPeak ? getTierLabel(finalPeak) : 'None';

    const { account: optimistic, isNewBest: broke } = applyRunOptimistically(account, gameId, {
      score: evalResult.score,
      milestone,
      milestoneRank: difficultyToRank(finalPeak),
      prevMilestoneRankFn: parseTierMilestoneRank,
      primaryMetricLabel,
      primaryMetricValue,
      secondaryMetricLabel,
      secondaryMetricValue,
    });

    onAccountUpdated(optimistic);
    setIsNewBest(broke);
    setPhase('SUMMARY');

    void submitGameRun({
      gameId,
      score: evalResult.score,
      milestone,
      primaryMetricLabel,
      primaryMetricValue,
      secondaryMetricLabel,
      secondaryMetricValue,
    })
      .then((res) => {
        onAccountUpdated(res.profile);
        if (isMountedRef.current) {
          setIsNewBest(res.isNewBest);
        }
      })
      .catch(() => {
        // Optimistic summary remains displayed if network is temporarily unreachable
      });
  }, [
    account,
    clearAdvanceTimer,
    formatMilestone,
    gameId,
    getTierLabel,
    onAccountUpdated,
  ]);

  const { timeLeftSec, resetTimer } = useSprintTimer({
    durationSec,
    isRunning: phase === 'PLAYING' || phase === 'FEEDBACK',
    onExpire: finishSession,
  });

  const togglePause = useCallback(() => {
    setPhase((prev) => {
      if (prev === 'PLAYING') {
        pauseStartedAtRef.current = Date.now();
        return 'PAUSED';
      }
      if (prev === 'PAUSED') {
        if (pauseStartedAtRef.current !== null) {
          questionStartRef.current += Math.max(0, Date.now() - pauseStartedAtRef.current);
          pauseStartedAtRef.current = null;
        }
        return 'PLAYING';
      }
      return prev;
    });
  }, []);

  const resume = useCallback(() => {
    setPhase((prev) => {
      if (prev === 'PAUSED') {
        if (pauseStartedAtRef.current !== null) {
          questionStartRef.current += Math.max(0, Date.now() - pauseStartedAtRef.current);
          pauseStartedAtRef.current = null;
        }
        return 'PLAYING';
      }
      return prev;
    });
  }, []);

  usePauseShortcut(phase === 'SUMMARY', togglePause);

  const restart = useCallback(() => {
    clearAdvanceTimer();
    finishedRef.current = false;
    latestMetricsRef.current = {
      netPoints: 0,
      correctCount: 0,
      wrongCount: 0,
      peakDifficulty: null,
    };
    sessionRef.current.reset();
    pauseStartedAtRef.current = null;
    questionStartRef.current = Date.now();
    const first = sessionRef.current.drawNext();
    setQuestionNum(1);
    setDifficulty(sessionRef.current.getTier());
    setPeakDifficulty(null);
    setPuzzle(first);
    setNetPoints(0);
    setCorrectCount(0);
    setWrongCount(0);
    setCurrentStreak(0);
    setBestStreak(0);
    setFeedback(null);
    setIsNewBest(false);
    resetTimer(durationSec);
    onPuzzleLoadedRef.current?.(first);
    setPhase('PLAYING');
  }, [clearAdvanceTimer, durationSec, resetTimer]);

  const submitAnswer = useCallback(
    (params: {
      isCorrect: boolean;
      extraFeedback: TFeedbackExtra;
      correctDelayMs?: number;
      wrongDelayMs?: number;
    }) => {
      if (phase !== 'PLAYING') return;

      const { isCorrect, extraFeedback, correctDelayMs = 720, wrongDelayMs = 1200 } = params;
      const itemTier = getTierForPuzzle(puzzle);
      const responseTimeMs = Math.max(0, Date.now() - questionStartRef.current);
      const deltaPoints = isCorrect ? ADAPTIVE_POINTS_BY_TIER[itemTier] : ADAPTIVE_WRONG_PENALTY;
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
        ...extraFeedback,
        outcome: isCorrect ? 'correct' : 'wrong',
        deltaPoints,
      });
      setPhase('FEEDBACK');

      if (isCorrect) {
        soundEngine.playCorrect();
      } else {
        soundEngine.playWrong();
      }

      const delayMs = isCorrect ? correctDelayMs : wrongDelayMs;
      advanceTimerRef.current = window.setTimeout(() => {
        if (finishedRef.current) return;
        const nextPuzzle = sessionRef.current.drawNext();
        setQuestionNum((q) => q + 1);
        setDifficulty(diffResult.tier);
        setPuzzle(nextPuzzle);
        setFeedback(null);
        pauseStartedAtRef.current = null;
        questionStartRef.current = Date.now();
        onPuzzleLoadedRef.current?.(nextPuzzle);
        setPhase('PLAYING');
      }, delayMs);
    },
    [phase, puzzle, getTierForPuzzle, netPoints, correctCount, wrongCount]
  );

  const liveEval = computeAccuracyGatedScore(netPoints, correctCount, wrongCount);

  return {
    phase,
    questionNum,
    difficulty,
    peakDifficulty,
    puzzle,
    netPoints,
    correctCount,
    wrongCount,
    currentStreak,
    bestStreak,
    timeLeftSec,
    totalTimeSec: durationSec,
    feedback,
    isNewBest,
    liveEval,
    togglePause,
    resume,
    restart,
    submitAnswer,
  };
}
