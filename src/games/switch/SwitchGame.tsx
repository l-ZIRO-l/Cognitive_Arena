import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, ChevronDown, Lock, XCircle } from 'lucide-react';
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
import { SwitchShape } from '../../components/primitives';
import {
  applyPermutation,
  permToSpacedString,
  rowsEqual,
  SWITCH_DIFFICULTY_META,
  type SwitchDifficulty,
  type SwitchPuzzle,
} from '../../engine/gameAdapters';
import { formatSprintClock } from '../../utils/scoring';
import { soundEngine } from '../../utils/sound';

function formatSwitchMilestone(d: SwitchDifficulty | null): string {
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

export const SwitchGame: React.FC<GameRuntimeProps> = ({
  account,
  isMuted,
  onToggleMute,
  onAccountUpdated,
  onBackToHub,
}) => {
  const getTierForPuzzle = useCallback((p: { difficulty: SwitchDifficulty }) => p.difficulty, []);
  const getTierLabel = useCallback((t: SwitchDifficulty) => SWITCH_DIFFICULTY_META[t].label, []);

  const resetSelectionsRef = useRef<(nextPuzzle: SwitchPuzzle) => void>(() => {});

  const handlePuzzleLoaded = useCallback((nextPuzzle: SwitchPuzzle) => {
    resetSelectionsRef.current(nextPuzzle);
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
  } = useLogicSprint<'switch'>({
    gameId: 'switch',
    account,
    getTierForPuzzle,
    formatMilestone: formatSwitchMilestone,
    getTierLabel,
    onAccountUpdated,
    onPuzzleLoaded: handlePuzzleLoaded,
  });

  const [selections, setSelections] = useState<Record<number, number | null>>(() =>
    initSelectionsForPuzzle(puzzle)
  );
  resetSelectionsRef.current = (nextPuzzle: SwitchPuzzle) => {
    setSelections(initSelectionsForPuzzle(nextPuzzle));
  };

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
        let curr = puzzle.topRow;
        for (const l of puzzle.layers) {
          const chosenIdx = nextSelections[l.layerIndex];
          if (chosenIdx === null || chosenIdx === undefined) return;
          curr = applyPermutation(curr, l.options[chosenIdx]);
        }
        const isCorrect = rowsEqual(curr, puzzle.bottomRow);
        submitAnswer({
          isCorrect,
          extraFeedback: {},
          correctDelayMs: 720,
          wrongDelayMs: 1250,
        });
      } else {
        soundEngine.playSelect();
      }
    },
    [phase, puzzle, selections, submitAnswer]
  );

  // Keyboard shortcuts: 1–3 select on first unfilled unlocked layer
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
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
  const unlockedCount = useMemo(
    () => puzzle.layers.filter((l) => !l.isLocked).length,
    [puzzle.layers]
  );
  const unlockedChosenCount = useMemo(
    () =>
      puzzle.layers.filter(
        (l) => !l.isLocked && selections[l.layerIndex] !== null && selections[l.layerIndex] !== undefined
      ).length,
    [puzzle.layers, selections]
  );
  const compactRows = puzzle.layers.length === 3;

  return (
    <div className="min-h-screen w-full bg-[#F8F9FA] flex flex-col">
      <SprintHud
        gameTitle="Switch Challenge"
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

      {/* Main Signal-Flow Switch Arena */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-5 sm:py-7">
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

        {/* Precision Signal-Router Card */}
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
              const selectedOpt = selections[layer.layerIndex] ?? null;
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
                  <div className="flex flex-col items-center py-0.5" aria-hidden="true">
                    <div
                      className={`w-[2px] ${compactRows ? 'h-2.5' : 'h-3.5'} ${lineBg} transition-colors duration-200`}
                    />
                    <ChevronDown
                      className={`w-4 h-4 -my-1 ${iconTxt} transition-colors duration-200`}
                      strokeWidth={2.5}
                    />
                    <div
                      className={`w-[2px] ${compactRows ? 'h-2' : 'h-2.5'} ${lineBg} transition-colors duration-200`}
                    />
                  </div>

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
                            btnClasses = 'bg-[#34A853] border-[#1E8E3E] text-white shadow-sm';
                          } else if (isChosen && !isTrueAnswer) {
                            btnClasses = 'bg-[#EA4335] border-[#C5221F] text-white shadow-sm';
                          } else {
                            btnClasses = 'bg-white/60 border-[#E8EAED] text-[#9AA0A6]';
                          }
                        } else if (isLockedPicked) {
                          btnClasses =
                            'bg-[#9334E6] border-[#7627BB] text-white shadow-sm cursor-default';
                        } else if (layer.isLocked) {
                          btnClasses = 'bg-white/55 border-[#E8EAED] text-[#9AA0A6] cursor-default';
                        } else if (isChosen) {
                          btnClasses = 'bg-[#1A73E8] border-[#1557B0] text-white shadow-sm';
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

        {/* Bottom Guidance & Status Strip */}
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

      {phase === 'PAUSED' && (
        <SprintPauseModal
          titleId="switch-pause-title"
          contextLine={`Q${questionNum} · ${formatSprintClock(timeLeftSec)} left · ${diffMeta.label} (${diffMeta.layersCount} ${diffMeta.layersCount === 1 ? 'Layer' : 'Layers'})`}
          description="The timer is paused and the switch board is hidden until you resume."
          onResume={resume}
          onRestart={restart}
          onBackToHub={onBackToHub}
        />
      )}

      {phase === 'SUMMARY' && (
        <SprintSummaryModal
          titleId="switch-summary-title"
          title="Switch Challenge Complete"
          subtitle={account.email}
          score={liveEval.score}
          isNewBest={isNewBest}
          gameStats={account.games.switch}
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
              value: peakDifficulty ? SWITCH_DIFFICULTY_META[peakDifficulty].label : 'None',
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
