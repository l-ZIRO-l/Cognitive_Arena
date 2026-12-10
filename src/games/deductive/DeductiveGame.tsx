import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Check, CheckCircle2, X, XCircle } from 'lucide-react';
import {
  HudAccuracySlot,
  HudDifficultySlot,
  HudScoreSlot,
  HudTimerSlot,
  SprintHud,
  SprintPauseModal,
  SprintSummaryModal,
  useLogicSprint,
  type GameRuntimeProps,
} from '../../components/game-shell';
import { DeductiveSymbol, SYMBOL_LABELS } from '../../components/primitives';
import { DIFFICULTY_META, type DeductiveDifficulty } from '../../engine/gameAdapters';
import type { SymbolId } from '../../types/primitives';
import { formatSprintClock } from '../../utils/scoring';

interface DeductiveFeedbackExtra {
  chosenSymbol: SymbolId;
  correctSymbol: SymbolId;
}

function formatDeductiveMilestone(diff: DeductiveDifficulty | null): string {
  if (!diff) return 'Unranked';
  const m = DIFFICULTY_META[diff];
  return `${m.label} ${m.size}×${m.size}`;
}

export const DeductiveGame: React.FC<GameRuntimeProps> = ({
  account,
  isMuted,
  onToggleMute,
  onAccountUpdated,
  onBackToHub,
}) => {
  const [highlightCrosshair, setHighlightCrosshair] = useState<boolean>(false);
  const gridBoardRef = useRef<HTMLDivElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const deltaFloatRef = useRef<HTMLSpanElement | null>(null);

  const getTierForPuzzle = useCallback(
    (p: { difficulty: DeductiveDifficulty }) => p.difficulty,
    []
  );
  const getTierLabel = useCallback((t: DeductiveDifficulty) => DIFFICULTY_META[t].label, []);

  const {
    phase,
    questionNum,
    difficulty,
    peakDifficulty,
    puzzle,
    correctCount,
    wrongCount,
    currentStreak,
    bestStreak,
    timeLeftSec,
    totalTimeSec,
    feedback,
    isNewBest,
    liveEval,
    togglePause,
    resume,
    restart,
    submitAnswer,
  } = useLogicSprint<'deductive', DeductiveFeedbackExtra>({
    gameId: 'deductive',
    account,
    getTierForPuzzle,
    formatMilestone: formatDeductiveMilestone,
    getTierLabel,
    onAccountUpdated,
  });

  const handleChooseSymbol = useCallback(
    (chosenSymbol: SymbolId) => {
      submitAnswer({
        isCorrect: chosenSymbol === puzzle.answer,
        extraFeedback: {
          chosenSymbol,
          correctSymbol: puzzle.answer,
        },
        correctDelayMs: 720,
        wrongDelayMs: 1150,
      });
    },
    [puzzle.answer, submitAnswer]
  );

  // Rapid desktop keyboard shortcuts (1–5)
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const digit = Number(e.key);
      if (digit >= 1 && digit <= puzzle.options.length) {
        e.preventDefault();
        handleChooseSymbol(puzzle.options[digit - 1]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, puzzle.options, handleChooseSymbol]);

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

  const { cellSize, symbolSize } = useMemo(() => {
    if (puzzle.size === 3) return { cellSize: 88, symbolSize: 48 };
    if (puzzle.size === 4) return { cellSize: 78, symbolSize: 44 };
    return { cellSize: 66, symbolSize: 36 };
  }, [puzzle.size]);

  return (
    <div className="min-h-screen w-full bg-[#F8F9FA] flex flex-col">
      <SprintHud
        gameTitle="Deductive Game"
        playerEmail={account.email}
        timeLeftSec={timeLeftSec}
        totalTimeSec={totalTimeSec}
        isPaused={phase === 'PAUSED'}
        isMuted={isMuted}
        pauseDisabled={phase === 'SUMMARY'}
        onTogglePause={togglePause}
        onToggleMute={onToggleMute}
        onBackToHub={onBackToHub}
        slots={[
          <HudAccuracySlot key="acc" correctCount={correctCount} wrongCount={wrongCount} />,
          <HudScoreSlot
            key="score"
            score={liveEval.score}
            feedbackOutcome={feedback?.outcome ?? null}
            deltaPoints={feedback?.deltaPoints}
          />,
          <HudTimerSlot key="timer" timeLeftSec={timeLeftSec} />,
          <HudDifficultySlot key="diff" stars={diffMeta.stars} label={diffMeta.label} />,
        ]}
      />

      {/* Main Centered Logic Arena */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-6 sm:py-8">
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

        {/* Crisp Symbol Grid */}
        <div
          ref={gridBoardRef}
          className={`inline-grid gap-2.5 sm:gap-3 p-3.5 sm:p-4 rounded-2xl border-2 transition-all duration-200 ${
            feedback?.outcome === 'correct'
              ? 'bg-[#E6F4EA] border-[#34A853] ring-4 ring-[#34A853]/20 shadow-[0_12px_32px_rgba(52,168,83,0.18)]'
              : feedback
                ? 'bg-[#FCE8E6] border-[#EA4335] ring-4 ring-[#EA4335]/20 shadow-[0_12px_32px_rgba(234,67,53,0.18)]'
                : 'bg-[#EEF0F3] border-[#DADCE0] shadow-[0_1px_2px_rgba(60,64,67,0.06),0_10px_26px_rgba(60,64,67,0.06)]'
          }`}
          style={{ gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))` }}
        >
          {puzzle.grid.map((rowArr, r) =>
            rowArr.map((cellSym, c) => {
              const isTarget = r === puzzle.target.row && c === puzzle.target.col;
              const isInTargetLine =
                !isTarget && (r === puzzle.target.row || c === puzzle.target.col);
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

        {/* Fixed-height Verdict Banner */}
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

        {/* Dark Symbol Picker Dock */}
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
                onClick={() => handleChooseSymbol(sym)}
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

      {phase === 'PAUSED' && (
        <SprintPauseModal
          titleId="deductive-pause-title"
          contextLine={`Q${questionNum} · ${formatSprintClock(timeLeftSec)} left · ${diffMeta.label} (${puzzle.size}×${puzzle.size})`}
          description="The timer is paused and the logic grid is hidden until you resume."
          onResume={resume}
          onRestart={restart}
          onBackToHub={onBackToHub}
        />
      )}

      {phase === 'SUMMARY' && (
        <SprintSummaryModal
          titleId="deductive-summary-title"
          title="Deductive Challenge Complete"
          subtitle={account.email}
          score={liveEval.score}
          isNewBest={isNewBest}
          gameStats={account.games.deductive}
          kpis={[
            {
              label: 'Accuracy',
              value: `${liveEval.accuracyPct}%`,
              subtext: `${correctCount}✓ / ${wrongCount}✗`,
              valueClassName: 'mt-1 text-2xl font-bold font-mono tabular-nums text-[#1A73E8]',
            },
            {
              label: 'Solved',
              value: correctCount,
              subtext: `${bestStreak} best streak`,
            },
            {
              label: 'Peak Tier',
              value: peakDifficulty ? DIFFICULTY_META[peakDifficulty].label : 'None',
              valueClassName: 'mt-1 text-lg font-bold text-[#202124] leading-8',
            },
          ]}
          tableConfig={{ primaryHeader: 'Accuracy', secondaryHeader: 'Peak', secondarySans: true }}
          onPlayAgain={restart}
          onBackToHub={onBackToHub}
        />
      )}
    </div>
  );
};
