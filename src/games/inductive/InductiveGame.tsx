import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { INDUCTIVE_SYMBOL_NAMES, InductiveSymbol } from '../../components/primitives';
import {
  INDUCTIVE_TIER_META,
  type InductiveGridData,
  type InductiveTier,
} from '../../engine/gameAdapters';
import { formatSprintClock } from '../../utils/scoring';
import { soundEngine } from '../../utils/sound';

interface InductiveFeedbackExtra {
  selectedIds: number[];
}

function formatInductiveMilestone(tier: InductiveTier | null): string {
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

export const InductiveGame: React.FC<GameRuntimeProps> = ({
  account,
  isMuted,
  onToggleMute,
  onAccountUpdated,
  onBackToHub,
}) => {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const getTierForPuzzle = useCallback((p: { tier: InductiveTier }) => p.tier, []);
  const getTierLabel = useCallback((t: InductiveTier) => INDUCTIVE_TIER_META[t].label, []);
  const handlePuzzleLoaded = useCallback(() => {
    setSelectedIds([]);
  }, []);

  const {
    phase,
    questionNum,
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
  } = useLogicSprint<'inductive', InductiveFeedbackExtra>({
    gameId: 'inductive',
    account,
    getTierForPuzzle,
    formatMilestone: formatInductiveMilestone,
    getTierLabel,
    onAccountUpdated,
    onPuzzleLoaded: handlePuzzleLoaded,
  });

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
        const uniqueChosen = Array.from(new Set(nextSelected));
        const isCorrect =
          uniqueChosen.length === 2 &&
          uniqueChosen.every(
            (id) => puzzle.options[id]?.isCorrect === true && puzzle.correctIndices.includes(id)
          );
        submitAnswer({
          isCorrect,
          extraFeedback: { selectedIds: uniqueChosen },
          correctDelayMs: 850,
          wrongDelayMs: 1350,
        });
      }
    },
    [phase, selectedIds, puzzle.options, puzzle.correctIndices, submitAnswer]
  );

  // Keyboard shortcuts: 1–4 toggle options
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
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
  const showPatternReveal = feedback !== null;

  return (
    <div className="min-h-screen w-full bg-[#F8F9FA] flex flex-col">
      <SprintHud
        gameTitle="Inductive Game"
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
          <HudDifficultySlot key="diff" stars={tierMeta.stars} label={tierMeta.label} />,
        ]}
      />

      {/* Main Centered Split Arena */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-5 sm:py-7">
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

      {phase === 'PAUSED' && (
        <SprintPauseModal
          titleId="inductive-pause-title"
          contextLine={`Q${questionNum} · ${formatSprintClock(timeLeftSec)} left · ${tierMeta.label} (${puzzle.size}×${puzzle.size})`}
          description="The timer is paused and the pattern grids are hidden until you resume."
          onResume={resume}
          onRestart={restart}
          onBackToHub={onBackToHub}
        />
      )}

      {phase === 'SUMMARY' && (
        <SprintSummaryModal
          titleId="inductive-summary-title"
          title="Inductive Challenge Complete"
          subtitle={account.email}
          score={liveEval.score}
          isNewBest={isNewBest}
          gameStats={account.games.inductive}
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
              value: peakDifficulty ? INDUCTIVE_TIER_META[peakDifficulty].label : 'None',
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
