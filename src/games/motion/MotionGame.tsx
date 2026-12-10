import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Undo2 } from 'lucide-react';
import {
  HudScoreSlot,
  HudTimerSlot,
  SprintHud,
  SprintPauseModal,
  SprintSummaryModal,
  usePauseShortcut,
  useSprintTimer,
  type GameRuntimeProps,
} from '../../components/game-shell';
import {
  calculateLevelScore,
  cloneBlocks,
  coordKey,
  coordsEqual,
  createGameSession,
  getBallReachablePaths,
  getBlockReachableOffsets,
  translateBlock,
} from '../../engine/gameAdapters';
import type {
  Coord,
  LevelClearSummary,
  LevelDefinition,
  MoveSnapshot,
  PolyominoBlock,
  SelectedPiece,
} from '../../types/game';
import { clampNormalizedScore } from '../../utils/scoring';
import { soundEngine } from '../../utils/sound';
import { recordGameRun } from '../../utils/storage';
import { LevelClearBanner } from './LevelClearBanner';
import { PuzzleBoard } from './PuzzleBoard';

const CHALLENGE_DURATION_SEC = 240; // 4:00 timed challenge

type MotionPhase = 'PLAYING' | 'PAUSED' | 'LEVEL_CLEAR' | 'GAME_OVER';

function parseMotionLevelRank(label: string): number {
  const match = label.match(/(\d+)/);
  return match ? Number(match[1]) : 1;
}

export const MotionGame: React.FC<GameRuntimeProps> = ({
  account,
  isMuted,
  onToggleMute,
  onAccountUpdated,
  onBackToHub,
}) => {
  const sessionRef = useRef(createGameSession('motion', account.email));
  const initialLevelRef = useRef<LevelDefinition | null>(null);
  if (!initialLevelRef.current) {
    initialLevelRef.current = {
      ...sessionRef.current.drawNext(),
      id: 1,
    };
  }

  const [phase, setPhase] = useState<MotionPhase>('PLAYING');
  const [levelNumber, setLevelNumber] = useState<number>(1);
  const [level, setLevel] = useState<LevelDefinition>(() => initialLevelRef.current!);
  const [ballPos, setBallPos] = useState<Coord>(() => initialLevelRef.current!.initialBall);
  const [ballDisplayPos, setBallDisplayPos] = useState<Coord>(
    () => initialLevelRef.current!.initialBall
  );
  const [blocks, setBlocks] = useState<PolyominoBlock[]>(() =>
    cloneBlocks(initialLevelRef.current!.blocks)
  );
  const [moveHistory, setMoveHistory] = useState<MoveSnapshot[]>([]);
  const [selectedPiece, setSelectedPiece] = useState<SelectedPiece>(null);
  const [selectedAnchorCell, setSelectedAnchorCell] = useState<Coord | null>(null);
  const [isAnimatingBall, setIsAnimatingBall] = useState<boolean>(false);

  const [score, setScore] = useState<number>(0);
  const [levelMoves, setLevelMoves] = useState<number>(0);
  const [totalMoves, setTotalMoves] = useState<number>(0);
  const [levelsCleared, setLevelsCleared] = useState<number>(0);
  const [clearedParSum, setClearedParSum] = useState<number>(0);
  const [clearedMovesSum, setClearedMovesSum] = useState<number>(0);

  const [levelClearSummary, setLevelClearSummary] = useState<LevelClearSummary | null>(null);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);

  const timersRef = useRef<number[]>([]);
  const runRecordedRef = useRef<boolean>(false);

  const clearManagedTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => clearManagedTimers, [clearManagedTimers]);

  const loadLevel = useCallback(
    (num: number) => {
      clearManagedTimers();
      const drawn = sessionRef.current.drawNext();
      const next: LevelDefinition = { ...drawn, id: num };
      setLevelNumber(num);
      setLevel(next);
      setBallPos({ ...next.initialBall });
      setBallDisplayPos({ ...next.initialBall });
      setBlocks(cloneBlocks(next.blocks));
      setMoveHistory([]);
      setLevelMoves(0);
      setSelectedPiece(null);
      setSelectedAnchorCell(null);
      setIsAnimatingBall(false);
    },
    [clearManagedTimers]
  );

  const handleTimeExpire = useCallback(() => {
    if (runRecordedRef.current) return;
    runRecordedRef.current = true;
    clearManagedTimers();
    setIsAnimatingBall(false);
    soundEngine.playTimeUp();

    const peakLevel = levelsCleared + 1;
    const { account: updated, isNewBest: brokeRecord } = recordGameRun(account.email, 'motion', {
      score,
      milestone: `Level ${peakLevel}`,
      milestoneRank: peakLevel,
      prevMilestoneRankFn: parseMotionLevelRank,
      primaryMetricLabel: 'Levels',
      primaryMetricValue: String(levelsCleared),
      secondaryMetricLabel: 'Moves',
      secondaryMetricValue: String(totalMoves),
    });
    onAccountUpdated(updated);
    setIsNewBest(brokeRecord);
    setPhase('GAME_OVER');
  }, [account.email, clearManagedTimers, levelsCleared, onAccountUpdated, score, totalMoves]);

  const { timeLeftSec, resetTimer } = useSprintTimer({
    durationSec: CHALLENGE_DURATION_SEC,
    isRunning: phase === 'PLAYING',
    onExpire: handleTimeExpire,
  });

  const handleTogglePause = useCallback(() => {
    setPhase((prev) => (prev === 'PLAYING' ? 'PAUSED' : prev === 'PAUSED' ? 'PLAYING' : prev));
  }, []);

  usePauseShortcut(phase === 'GAME_OVER', handleTogglePause);

  const startFreshRun = useCallback(() => {
    clearManagedTimers();
    runRecordedRef.current = false;
    sessionRef.current.reset();
    setScore(0);
    setTotalMoves(0);
    setLevelsCleared(0);
    setClearedParSum(0);
    setClearedMovesSum(0);
    resetTimer(CHALLENGE_DURATION_SEC);
    setLevelClearSummary(null);
    setIsNewBest(false);
    loadLevel(1);
    setPhase('PLAYING');
  }, [clearManagedTimers, loadLevel, resetTimer]);

  const efficiencyPct = useMemo(() => {
    if (levelsCleared === 0 || clearedMovesSum === 0) return 0;
    return Math.min(100, Math.round((clearedParSum / clearedMovesSum) * 100));
  }, [levelsCleared, clearedParSum, clearedMovesSum]);

  const handleSelectPiece = useCallback((piece: SelectedPiece, anchorCell?: Coord | null) => {
    if (piece !== null) {
      soundEngine.playSelect();
    }
    setSelectedPiece(piece);
    setSelectedAnchorCell(anchorCell ?? null);
  }, []);

  const handleCommitBlockMove = useCallback(
    (blockId: string, dr: number, dc: number) => {
      if (phase !== 'PLAYING' || isAnimatingBall) return;
      if (dr === 0 && dc === 0) return;

      const reachable = getBlockReachableOffsets(level, ballPos, blocks, blockId, false);
      if (!reachable.has(`${dr},${dc}`)) {
        soundEngine.playBlocked();
        return;
      }

      setMoveHistory((prev) => [...prev, { ballPos: { ...ballPos }, blocks: cloneBlocks(blocks) }]);
      const nextBlocks = blocks.map((b) => (b.id === blockId ? translateBlock(b, dr, dc) : b));
      setBlocks(nextBlocks);
      setLevelMoves((m) => m + 1);
      setTotalMoves((m) => m + 1);
      setSelectedPiece(null);
      setSelectedAnchorCell(null);
      soundEngine.playBlockSlide();
    },
    [phase, isAnimatingBall, level, ballPos, blocks]
  );

  const handleCommitBallMove = useCallback(
    (target: Coord, path: Coord[]) => {
      if (phase !== 'PLAYING' || isAnimatingBall || path.length === 0) return;

      const nextLevelMoves = levelMoves + 1;
      setMoveHistory((prev) => [...prev, { ballPos: { ...ballPos }, blocks: cloneBlocks(blocks) }]);
      setLevelMoves(nextLevelMoves);
      setTotalMoves((m) => m + 1);
      setSelectedPiece(null);
      setSelectedAnchorCell(null);
      setIsAnimatingBall(true);
      soundEngine.playBallMove();

      const stepDelayMs = Math.min(55, Math.max(24, Math.floor(200 / path.length)));

      path.forEach((stepCoord, idx) => {
        const tId = window.setTimeout(() => {
          setBallDisplayPos(stepCoord);
        }, idx * stepDelayMs);
        timersRef.current.push(tId);
      });

      const finishTimer = window.setTimeout(() => {
        setBallPos(target);
        setBallDisplayPos(target);
        setIsAnimatingBall(false);

        if (coordsEqual(target, level.hole)) {
          soundEngine.playLevelClear();
          const { points, isOptimal } = calculateLevelScore(
            levelNumber,
            nextLevelMoves,
            level.parMoves,
            level.tier
          );
          const ratio = level.parMoves / Math.max(1, nextLevelMoves);
          const struggled = nextLevelMoves > level.parMoves * 3;
          const quality = isOptimal ? 1 : Math.max(0, Math.min(1, (ratio - 0.35) / 0.65));
          sessionRef.current.recordResponse({
            correct: !struggled,
            quality,
          });
          setScore((s) => clampNormalizedScore(s + points));
          setLevelsCleared((c) => c + 1);
          setClearedParSum((p) => p + level.parMoves);
          setClearedMovesSum((m) => m + nextLevelMoves);
          setLevelClearSummary({
            levelNumber,
            levelName: level.name,
            movesTaken: nextLevelMoves,
            parMoves: level.parMoves,
            pointsAwarded: points,
            isOptimal,
          });
          setPhase('LEVEL_CLEAR');

          const advanceTimer = window.setTimeout(() => {
            setLevelClearSummary(null);
            loadLevel(levelNumber + 1);
            setPhase('PLAYING');
          }, 880);
          timersRef.current.push(advanceTimer);
        }
      }, path.length * stepDelayMs + 20);

      timersRef.current.push(finishTimer);
    },
    [phase, isAnimatingBall, levelMoves, ballPos, blocks, level, levelNumber, loadLevel]
  );

  const handleUndo = useCallback(() => {
    if (phase !== 'PLAYING' || isAnimatingBall || moveHistory.length === 0) return;
    const prev = moveHistory[moveHistory.length - 1];
    setMoveHistory((h) => h.slice(0, -1));
    setBallPos(prev.ballPos);
    setBallDisplayPos(prev.ballPos);
    setBlocks(prev.blocks);
    setSelectedPiece(null);
    setSelectedAnchorCell(null);
    soundEngine.playUndo();
  }, [phase, isAnimatingBall, moveHistory]);

  const handleResetLevel = useCallback(() => {
    if (phase !== 'PLAYING' || isAnimatingBall || moveHistory.length === 0) return;
    setBallPos({ ...level.initialBall });
    setBallDisplayPos({ ...level.initialBall });
    setBlocks(cloneBlocks(level.blocks));
    setMoveHistory([]);
    setSelectedPiece(null);
    setSelectedAnchorCell(null);
    soundEngine.playUndo();
  }, [phase, isAnimatingBall, moveHistory.length, level]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase !== 'PLAYING' || isAnimatingBall) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (e.key.toLowerCase() === 'u' && !e.ctrlKey && !e.metaKey) {
        handleUndo();
        return;
      }

      if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) {
        handleResetLevel();
        return;
      }

      const deltaMap: Record<string, { dr: number; dc: number }> = {
        ArrowUp: { dr: -1, dc: 0 },
        w: { dr: -1, dc: 0 },
        W: { dr: -1, dc: 0 },
        ArrowDown: { dr: 1, dc: 0 },
        s: { dr: 1, dc: 0 },
        S: { dr: 1, dc: 0 },
        ArrowLeft: { dr: 0, dc: -1 },
        a: { dr: 0, dc: -1 },
        A: { dr: 0, dc: -1 },
        ArrowRight: { dr: 0, dc: 1 },
        d: { dr: 0, dc: 1 },
        D: { dr: 0, dc: 1 },
      };

      const delta = deltaMap[e.key];
      if (!delta || !selectedPiece) return;

      e.preventDefault();

      if (selectedPiece === 'BALL') {
        const reach = getBallReachablePaths(level, ballPos, blocks);
        const target = { row: ballPos.row + delta.dr, col: ballPos.col + delta.dc };
        const path = reach.get(coordKey(target));
        if (path && path.length > 0) {
          handleCommitBallMove(target, path);
        } else {
          soundEngine.playBlocked();
        }
      } else {
        const reach = getBlockReachableOffsets(level, ballPos, blocks, selectedPiece, false);
        if (reach.has(`${delta.dr},${delta.dc}`)) {
          handleCommitBlockMove(selectedPiece, delta.dr, delta.dc);
        } else {
          soundEngine.playBlocked();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    isAnimatingBall,
    selectedPiece,
    level,
    ballPos,
    blocks,
    handleUndo,
    handleResetLevel,
    handleCommitBallMove,
    handleCommitBlockMove,
  ]);

  const holeOpenNow = useMemo(() => {
    const reach = getBallReachablePaths(level, ballPos, blocks);
    return reach.has(coordKey(level.hole));
  }, [level, ballPos, blocks]);

  const guidanceText = useMemo(() => {
    if (holeOpenNow && selectedPiece === 'BALL') {
      return 'Path to the hole is clear — click the hole or drag the ball in';
    }
    if (holeOpenNow) {
      return 'The path is open — select or drag the yellow ball into the black hole';
    }
    if (selectedPiece === 'BALL') {
      return 'Click any highlighted square to move the ball, or shift colored blocks';
    }
    if (selectedPiece) {
      return 'Click a highlighted square, drag the block, or use arrow keys to slide';
    }
    return 'Click or drag the ball or a colored block to move it';
  }, [holeOpenNow, selectedPiece]);

  return (
    <div className="min-h-screen w-full bg-[#F8F9FA] flex flex-col">
      <SprintHud
        gameTitle="Motion Game"
        playerEmail={account.email}
        timeLeftSec={timeLeftSec}
        totalTimeSec={CHALLENGE_DURATION_SEC}
        warningThresholdSec={60}
        criticalThresholdSec={20}
        isPaused={phase === 'PAUSED'}
        isMuted={isMuted}
        pauseDisabled={phase === 'GAME_OVER'}
        onTogglePause={handleTogglePause}
        onToggleMute={onToggleMute}
        onBackToHub={onBackToHub}
        slots={[
          <div
            key="level"
            className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center text-xs sm:text-sm font-medium whitespace-nowrap"
          >
            <span className="text-[#BDC1C6] mr-1 hidden sm:inline">Level</span>
            <span className="font-mono tabular-nums font-semibold text-white">
              <span className="sm:hidden text-[#BDC1C6] mr-0.5">L</span>
              {levelNumber}
            </span>
          </div>,
          <HudScoreSlot key="score" score={score} />,
          <div
            key="moves"
            className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center text-xs sm:text-sm font-medium whitespace-nowrap"
          >
            <span className="text-[#BDC1C6] mr-1.5 hidden sm:inline">Moves:</span>
            <span className="font-mono tabular-nums font-semibold text-white">{totalMoves}</span>
          </div>,
          <HudTimerSlot
            key="timer"
            timeLeftSec={timeLeftSec}
            warningThresholdSec={60}
            criticalThresholdSec={20}
          />,
        ]}
      />

      <main className="flex-1 flex flex-col items-center justify-center px-4 py-5 sm:py-7">
        <div className="text-center mb-4 sm:mb-5">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#E37400]">
            {level.name}
          </h1>
          <div className="mt-0.5 flex items-center justify-center gap-2 text-xs text-[#5F6368]">
            <span>{level.tier}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {level.cols}×{level.rows} grid
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Par {level.parMoves} moves</span>
          </div>
        </div>

        <PuzzleBoard
          level={level}
          ballPos={ballPos}
          blocks={blocks}
          selectedPiece={selectedPiece}
          selectedAnchorCell={selectedAnchorCell}
          ballDisplayPos={ballDisplayPos}
          isAnimatingBall={isAnimatingBall}
          disabled={phase !== 'PLAYING'}
          onSelectPiece={handleSelectPiece}
          onCommitBallMove={handleCommitBallMove}
          onCommitBlockMove={handleCommitBlockMove}
        />

        <div className="mt-5 max-w-[460px] w-full flex flex-col items-center gap-3">
          <div
            className="bg-white border border-[#DADCE0] rounded-xl shadow-[0_1px_3px_rgba(60,64,67,0.08)] px-4 sm:px-5 py-2.5 text-center text-[13px] sm:text-sm text-[#3C4043] font-medium"
            role="status"
            aria-live="polite"
          >
            {guidanceText}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={moveHistory.length === 0 || phase !== 'PLAYING' || isAnimatingBall}
              className="h-9 px-3.5 rounded-lg border border-[#DADCE0] bg-white hover:bg-[#F1F3F4] disabled:opacity-45 disabled:hover:bg-white disabled:cursor-not-allowed text-xs font-medium text-[#3C4043] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="Undo last move (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={handleResetLevel}
              disabled={moveHistory.length === 0 || phase !== 'PLAYING' || isAnimatingBall}
              className="h-9 px-3.5 rounded-lg border border-[#DADCE0] bg-white hover:bg-[#F1F3F4] disabled:opacity-45 disabled:hover:bg-white disabled:cursor-not-allowed text-xs font-medium text-[#3C4043] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="Reset current level (R)"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Level</span>
            </button>
          </div>
        </div>
      </main>

      {levelClearSummary && <LevelClearBanner summary={levelClearSummary} />}

      {phase === 'PAUSED' && (
        <SprintPauseModal
          titleId="motion-pause-title"
          contextLine={`Level ${levelNumber} · ${level.name}`}
          description="The timer is paused and the puzzle board is hidden until you resume."
          restartLabel="Restart 4-Minute Run"
          onResume={handleTogglePause}
          onRestart={startFreshRun}
          onBackToHub={onBackToHub}
        />
      )}

      {phase === 'GAME_OVER' && (
        <SprintSummaryModal
          titleId="motion-summary-title"
          title="Time's Up — Challenge Complete"
          subtitle={account.email}
          score={score}
          isNewBest={isNewBest}
          gameStats={account.games.motion}
          kpis={[
            { label: 'Levels Cleared', value: levelsCleared },
            { label: 'Total Moves', value: totalMoves },
            {
              label: 'Efficiency',
              value: `${efficiencyPct}%`,
              valueClassName: 'mt-1 text-2xl font-bold font-mono tabular-nums text-[#1A73E8]',
            },
          ]}
          tableConfig={{ primaryHeader: 'Levels', secondaryHeader: 'Moves' }}
          onPlayAgain={startFreshRun}
          onBackToHub={onBackToHub}
        />
      )}
    </div>
  );
};
