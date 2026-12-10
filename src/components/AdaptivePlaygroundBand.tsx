import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowRight, Check, CheckCircle2, RotateCw, X, XCircle } from 'lucide-react';
import {
  generateSymmetryQuestion,
  type DotMatrix,
  type SymmetryValidationQuestion,
} from '../engine/gridChallengeEngine';

interface AdaptivePlaygroundBandProps {
  onLaunchArena: () => void;
}

interface TierSpec {
  level: number;
  label: string;
  matrixSize: 3 | 4 | 5;
  flashSec: string;
  mutationRange: [number, number];
  accent: string;
}

const TIER_SPECS: TierSpec[] = [
  { level: 1, label: 'Warm-Up', matrixSize: 3, flashSec: '2.5s', mutationRange: [2, 2], accent: '#34A853' },
  { level: 2, label: 'Foundation', matrixSize: 3, flashSec: '2.4s', mutationRange: [1, 2], accent: '#00897B' },
  { level: 3, label: 'Intermediate', matrixSize: 4, flashSec: '2.2s', mutationRange: [1, 2], accent: '#1A73E8' },
  { level: 4, label: 'Advanced', matrixSize: 4, flashSec: '2.1s', mutationRange: [1, 1], accent: '#9334E6' },
  { level: 5, label: 'Master', matrixSize: 5, flashSec: '2.0s', mutationRange: [1, 1], accent: '#F9AB00' },
];

function makeQuestionForTier(spec: TierSpec, seedIdx: number): SymmetryValidationQuestion {
  const shouldBeSym = Math.random() < 0.5;
  return generateSymmetryQuestion(
    spec.level,
    seedIdx,
    spec.matrixSize,
    shouldBeSym,
    spec.mutationRange
  );
}

const DarkMiniMatrix: React.FC<{ matrix: DotMatrix; accent: string }> = ({ matrix, accent }) => {
  const n = matrix.length;
  const dotCls =
    n === 5
      ? 'w-3 h-3 sm:w-3.5 sm:h-3.5'
      : n === 4
        ? 'w-3.5 h-3.5 sm:w-4 sm:h-4'
        : 'w-4 h-4 sm:w-5 sm:h-5';
  const gapCls = n === 5 ? 'gap-1.5' : 'gap-2';

  return (
    <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.05] border border-white/[0.10] flex items-center justify-center">
      <div
        className={`grid ${gapCls}`}
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
      >
        {matrix.map((row, r) =>
          row.map((on, c) => (
            <span
              key={`${r}-${c}`}
              className={`pg-dot ${dotCls} rounded-full transition-transform duration-200 ${
                on ? 'scale-100' : 'bg-white/[0.12] scale-75'
              }`}
              style={
                on
                  ? {
                      backgroundColor: accent,
                      boxShadow: `0 0 12px ${accent}66`,
                    }
                  : undefined
              }
            />
          ))
        )}
      </div>
    </div>
  );
};

export const AdaptivePlaygroundBand: React.FC<AdaptivePlaygroundBandProps> = ({
  onLaunchArena,
}) => {
  const [tierIdx, setTierIdx] = useState<number>(0);
  const [questionCounter, setQuestionCounter] = useState<number>(0);
  const [question, setQuestion] = useState<SymmetryValidationQuestion>(() =>
    makeQuestionForTier(TIER_SPECS[0], 0)
  );
  const [streak, setStreak] = useState<number>(0);
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const spec = TIER_SPECS[tierIdx];

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  // Crisp GSAP dot pop whenever a new matrix pattern renders
  useEffect(() => {
    const el = stageRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.fromTo(
      el.querySelectorAll('.pg-dot'),
      { scale: 0.45, opacity: 0 },
      {
        scale: 1,
        opacity: 1,
        duration: 0.3,
        stagger: { amount: 0.16, from: 'center' },
        ease: 'back.out(1.6)',
      }
    );
  }, [question.id, questionCounter]);

  const loadTierQuestion = useCallback((nextTierIdx: number, nextCount: number) => {
    setTierIdx(nextTierIdx);
    setQuestionCounter(nextCount);
    setQuestion(makeQuestionForTier(TIER_SPECS[nextTierIdx], nextCount));
    setFeedback(null);
  }, []);

  const handleSelectTier = useCallback(
    (idx: number) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      loadTierQuestion(idx, questionCounter + 1);
    },
    [loadTierQuestion, questionCounter]
  );

  const handleAnswer = useCallback(
    (answer: boolean) => {
      if (feedback) return;
      const isRight = answer === question.isCorrect;
      setFeedback(isRight ? 'correct' : 'wrong');

      const nextStreak = isRight ? streak + 1 : 0;
      setStreak(nextStreak);

      // Auto-escalate tier on correct answer, step down slightly on wrong
      const nextTierIdx = isRight
        ? Math.min(TIER_SPECS.length - 1, tierIdx + 1)
        : Math.max(0, tierIdx - 1);

      timerRef.current = window.setTimeout(() => {
        loadTierQuestion(nextTierIdx, questionCounter + 1);
      }, 620);
    },
    [feedback, question.isCorrect, streak, tierIdx, questionCounter, loadTierQuestion]
  );

  return (
    <div className="gsap-playground-band relative rounded-[28px] bg-[#1F1F1F] dark:bg-[#262626] border border-black/10 dark:border-white/[0.12] text-white overflow-hidden p-5 sm:p-11 shadow-[0_24px_70px_rgba(17,19,21,0.16)] dark:shadow-none">
      {/* Dynamic subtle radial glow synced to active difficulty tier */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-all duration-700"
        style={{
          background: `radial-gradient(circle at 75% 35%, ${spec.accent}24, transparent 58%)`,
        }}
      />

      {/* Subtle architectural dot texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.28) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      />

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* LEFT COLUMN: Interactive Level Dial + Live Scaling Telemetry */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-8">
          <div>
            <div className="text-xs font-mono tabular-nums text-[#9AA0A6]">
              Interactive Warm-Up · Try It Live
            </div>
            <h2 className="mt-2 text-3xl sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.06] text-white text-balance">
              Feel the difficulty scale.
            </h2>
            <p className="mt-3 text-sm text-[#9AA0A6] leading-relaxed max-w-sm">
              Answer correctly on the right to auto-escalate from 3×3 to 5×5, or click any tier
              below.
            </p>
          </div>

          {/* Interactive 5-Level Segmented Tier Selector */}
          <div>
            <div className="flex items-center justify-between text-xs text-[#9AA0A6] mb-2.5">
              <span>Difficulty Tier</span>
              <span
                className="font-mono tabular-nums font-semibold"
                style={{ color: spec.accent }}
              >
                L{spec.level} · {spec.label}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5 p-1.5 rounded-2xl bg-white/[0.06] border border-white/[0.08]">
              {TIER_SPECS.map((t, idx) => {
                const active = idx === tierIdx;
                return (
                  <button
                    key={t.level}
                    type="button"
                    onClick={() => handleSelectTier(idx)}
                    className={`h-10 rounded-xl font-mono tabular-nums text-xs font-semibold transition-all ${
                      active
                        ? 'bg-white text-[#111315] shadow-sm'
                        : 'text-[#9AA0A6] hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    L{t.level}
                  </button>
                );
              })}
            </div>

            {/* Clean Live Numeric Spec Bar */}
            <div className="mt-5 grid grid-cols-3 gap-3 pt-5 border-t border-white/[0.09]">
              <div>
                <div className="text-[11px] text-[#9AA0A6]">Matrix</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-white">
                  {spec.matrixSize}×{spec.matrixSize}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9AA0A6]">Flash Speed</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-white">
                  {spec.flashSec}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9AA0A6]">Live Streak</div>
                <div
                  className="mt-0.5 text-lg font-bold font-mono tabular-nums"
                  style={{ color: streak > 0 ? '#81C995' : '#FFFFFF' }}
                >
                  {streak}
                </div>
              </div>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={onLaunchArena}
              className="h-11 px-6 rounded-xl bg-white hover:bg-[#E8EAED] text-[#111315] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <span>Enter Full Arena</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: Real Playable Live Mirror-Symmetry Micro-Drill */}
        <div className="lg:col-span-7">
          <div
            ref={stageRef}
            className="rounded-2xl bg-white/[0.04] border border-white/[0.10] backdrop-blur-md p-4 sm:p-8 flex flex-col items-center"
          >
            {/* Header row */}
            <div className="w-full flex items-center justify-between gap-3 text-xs text-[#9AA0A6] mb-6">
              <span>Are these dot patterns mirror-symmetrical?</span>
              <button
                type="button"
                onClick={() => loadTierQuestion(tierIdx, questionCounter + 1)}
                aria-label="New pattern"
                className="inline-flex items-center gap-1.5 text-[#BDC1C6] hover:text-white transition-colors shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Shuffle</span>
              </button>
            </div>

            {/* Side-by-Side Live Matrices */}
            <div className="flex items-center justify-center gap-3 sm:gap-8 py-2">
              <DarkMiniMatrix matrix={question.leftMatrix} accent={spec.accent} />

              <div className="flex flex-col items-center self-stretch py-2 gap-1.5" aria-hidden="true">
                <div className="flex-1 w-0 border-l-2 border-dashed border-white/25" />
                <span className="text-[10px] font-mono text-[#9AA0A6]">AXIS</span>
                <div className="flex-1 w-0 border-l-2 border-dashed border-white/25" />
              </div>

              <DarkMiniMatrix matrix={question.rightMatrix} accent={spec.accent} />
            </div>

            {/* Interactive Playable Answer Buttons */}
            <div className="mt-7 w-full max-w-[400px] grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                disabled={Boolean(feedback)}
                onClick={() => handleAnswer(true)}
                className="min-w-0 w-full h-11 px-3 sm:px-4 rounded-xl bg-[#1E8E3E] hover:bg-[#187A35] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors disabled:opacity-65 whitespace-nowrap"
              >
                <Check className="w-4 h-4 stroke-[2.5] shrink-0" aria-hidden="true" />
                <span>Symmetrical</span>
              </button>
              <button
                type="button"
                disabled={Boolean(feedback)}
                onClick={() => handleAnswer(false)}
                className="min-w-0 w-full h-11 px-3 sm:px-4 rounded-xl bg-[#D93025] hover:bg-[#C5221F] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors disabled:opacity-65 whitespace-nowrap"
              >
                <X className="w-4 h-4 stroke-[2.5] shrink-0" aria-hidden="true" />
                <span>Not Symmetrical</span>
              </button>
            </div>

            {/* Instant Feedback Line */}
            <div className="mt-4 h-5 flex items-center justify-center text-xs">
              {feedback === 'correct' ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#81C995]">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    Correct — {tierIdx < TIER_SPECS.length - 1 ? 'scaling up a level' : 'Master tier held'}
                  </span>
                </span>
              ) : feedback === 'wrong' ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#F28B82]">
                  <XCircle className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {question.isCorrect ? 'They were symmetrical' : 'Not mirror-symmetrical'} — adjusting tier
                  </span>
                </span>
              ) : (
                <span className="text-[#80868B]">
                  Try answering live — watch the grid adapt in real time
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
