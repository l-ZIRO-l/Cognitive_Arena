import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Check, Play, RotateCcw, X } from 'lucide-react';
import type { GameId, ThemeMode } from '../types/platform';
import { DeductiveSymbol } from './DeductiveSymbol';
import { InductiveSymbol } from './InductiveSymbol';
import { SwitchShape } from './SwitchShape';

interface InteractiveBriefingDemoProps {
  gameId: GameId;
  theme: ThemeMode;
  activeStep: number;
  onStepChange: (step: number) => void;
}

/* ============================================================================
   1. SWITCH CHALLENGE SANDBOX — Live Wire-Routing Permutation Visualizer
   ============================================================================ */
const SWITCH_INPUT: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3]; // Triangle, Square, Hex, Plus
const SWITCH_OPTIONS: { code: string; perm: [number, number, number, number]; isCorrect: boolean }[] = [
  { code: '1 3 4 2', perm: [0, 2, 3, 1], isCorrect: false },
  { code: '2 1 3 4', perm: [1, 0, 2, 3], isCorrect: true },
  { code: '4 2 3 1', perm: [3, 1, 2, 0], isCorrect: false },
];

const SwitchSandbox: React.FC<{ onStepChange: (step: number) => void }> = ({ onStepChange }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const wireGroupRef = useRef<SVGSVGElement | null>(null);

  const previewIdx = hoveredIdx ?? selectedIdx;
  const activeOption = previewIdx !== null ? SWITCH_OPTIONS[previewIdx] : null;
  const solved = selectedIdx !== null && SWITCH_OPTIONS[selectedIdx].isCorrect;
  const wrongSelected = selectedIdx !== null && !SWITCH_OPTIONS[selectedIdx].isCorrect;

  // Target output is [1, 0, 2, 3] (Square, Triangle, Hex, Plus)
  const targetOutput: (0 | 1 | 2 | 3)[] = [1, 0, 2, 3];
  const liveOutput = activeOption
    ? activeOption.perm.map((srcIdx) => SWITCH_INPUT[srcIdx])
    : targetOutput;

  useEffect(() => {
    const svg = wireGroupRef.current;
    if (!svg || !activeOption || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const paths = svg.querySelectorAll('path');
    paths.forEach((p) => {
      const len = p.getTotalLength();
      gsap.fromTo(
        p,
        { strokeDasharray: len, strokeDashoffset: len },
        { strokeDashoffset: 0, duration: 0.34, ease: 'power2.out' }
      );
    });
  }, [previewIdx, activeOption]);

  const slotX = [28, 84, 140, 196];
  const wireColors = ['#F9AB00', '#EA4335', '#E37400', '#1A73E8'];

  return (
    <div className="w-full flex flex-col items-center">
      {/* Top Input Row with Position Numbers 1-4 */}
      <div className="flex items-center gap-3">
        {SWITCH_INPUT.map((shape, idx) => (
          <div key={idx} className="flex flex-col items-center gap-1.5">
            <span className="text-[11px] font-mono tabular-nums font-semibold text-[#80868B] dark:text-[#A0A0A0]">
              {idx + 1}
            </span>
            <div className="w-11 h-11 rounded-xl bg-white dark:bg-[#222222] border border-[#DADCE0] dark:border-white/14 shadow-xs flex items-center justify-center">
              <SwitchShape shape={shape} size={22} />
            </div>
          </div>
        ))}
      </div>

      {/* Live SVG Fiber Wires routing top positions -> output positions */}
      <div className="relative w-[224px] h-[54px] flex items-center justify-center my-0.5">
        <svg
          ref={wireGroupRef}
          viewBox="0 0 224 54"
          className="w-full h-full overflow-visible"
          aria-hidden="true"
        >
          {activeOption ? (
            activeOption.perm.map((srcIdx, outIdx) => {
              const x1 = slotX[srcIdx];
              const x2 = slotX[outIdx];
              const moved = srcIdx !== outIdx;
              return (
                <path
                  key={`${srcIdx}-${outIdx}`}
                  d={`M ${x1} 2 C ${x1} 28, ${x2} 26, ${x2} 52`}
                  fill="none"
                  stroke={
                    solved
                      ? '#1E8E3E'
                      : wrongSelected && hoveredIdx === null
                      ? '#D93025'
                      : moved
                      ? wireColors[srcIdx]
                      : '#9AA0A6'
                  }
                  strokeWidth={moved ? 2.6 : 1.6}
                  strokeOpacity={moved ? 0.95 : 0.45}
                  strokeLinecap="round"
                />
              );
            })
          ) : (
            slotX.map((x, idx) => (
              <line
                key={idx}
                x1={x}
                y1={6}
                x2={x}
                y2={48}
                stroke="currentColor"
                strokeWidth="1.5"
                strokeDasharray="3 4"
                className="text-[#BDC1C6] dark:text-white/20"
              />
            ))
          )}
        </svg>
      </div>

      {/* Clickable Interactive Switch Codes */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {SWITCH_OPTIONS.map((opt, idx) => {
          const isPicked = selectedIdx === idx;
          const isHovered = hoveredIdx === idx;
          return (
            <button
              key={opt.code}
              type="button"
              onMouseEnter={() => {
                setHoveredIdx(idx);
                onStepChange(1);
              }}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => {
                setSelectedIdx(idx);
                onStepChange(opt.isCorrect ? 2 : 1);
              }}
              className={`h-9 px-3.5 rounded-lg font-mono tabular-nums text-xs font-bold tracking-wider border transition-all duration-150 ${
                isPicked && opt.isCorrect
                  ? 'bg-[#1E8E3E] text-white border-[#1E8E3E] shadow-sm scale-105'
                  : isPicked && !opt.isCorrect
                  ? 'bg-[#D93025] text-white border-[#D93025]'
                  : isHovered
                  ? 'bg-[#1A73E8] text-white border-[#1A73E8] shadow-xs -translate-y-0.5'
                  : 'bg-white dark:bg-[#222222] text-[#202124] dark:text-[#F1F3F4] border-[#DADCE0] dark:border-white/15 hover:border-[#1A73E8]'
              }`}
            >
              {opt.code}
            </button>
          );
        })}
      </div>

      {/* Connector stem */}
      <div className="h-4 w-px bg-[#DADCE0] dark:bg-white/15 my-1" />

      {/* Target Bottom Row (shows live preview comparison) */}
      <div className="flex items-center gap-3">
        {targetOutput.map((targetShape, idx) => {
          const previewShape = liveOutput[idx];
          const matchesTarget = previewShape === targetShape;
          return (
            <div
              key={idx}
              className={`relative w-11 h-11 rounded-xl border-2 flex items-center justify-center transition-all duration-200 ${
                activeOption
                  ? matchesTarget
                    ? 'bg-[#E6F4EA] dark:bg-[#1E8E3E]/20 border-[#34A853]'
                    : 'bg-[#FCE8E6] dark:bg-[#D93025]/20 border-[#EA4335]'
                  : 'bg-white dark:bg-[#222222] border-[#DADCE0] dark:border-white/14'
              }`}
            >
              <SwitchShape shape={targetShape} size={22} />
            </div>
          );
        })}
      </div>

      {/* Compact Live Prompt / Solved Status */}
      <div className="mt-5 h-7 flex items-center justify-center gap-3 text-xs">
        {solved ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E8E3E] dark:text-[#81C995]">
              <Check className="w-3.5 h-3.5 stroke-[2.8]" aria-hidden="true" />
              <span>Code 2 1 3 4 swaps positions 1 &amp; 2</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedIdx(null);
                setHoveredIdx(null);
                onStepChange(0);
              }}
              className="text-[#5F6368] dark:text-[#A8A8A8] hover:text-[#111315] dark:hover:text-white inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </>
        ) : wrongSelected ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-[#D93025] dark:text-[#F28B82]">
            <X className="w-3.5 h-3.5 stroke-[2.8]" aria-hidden="true" />
            <span>Follow the wires — try 2 1 3 4 to swap ▲ and ■</span>
          </span>
        ) : (
          <span className="text-[#5F6368] dark:text-[#A8A8A8]">
            Hover a code to trace wires · Click the matching switch
          </span>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   2. MOTION CHALLENGE SANDBOX — Playable 3x3 Mini Sliding Board
   ============================================================================ */
const MotionSandbox: React.FC<{ onStepChange: (step: number) => void }> = ({ onStepChange }) => {
  const [blockMoved, setBlockMoved] = useState(false);
  const [ballScored, setBallScored] = useState(false);
  const blockRef = useRef<HTMLButtonElement | null>(null);
  const ballRef = useRef<HTMLButtonElement | null>(null);
  const holeRingRef = useRef<HTMLSpanElement | null>(null);

  const handleSlideBlock = () => {
    if (blockMoved) return;
    setBlockMoved(true);
    onStepChange(1);
    if (blockRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.to(blockRef.current, { x: -64, duration: 0.36, ease: 'power3.out' });
    }
  };

  const handleMoveBall = () => {
    if (!blockMoved) {
      if (ballRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        gsap.fromTo(ballRef.current, { y: 0 }, { y: -6, duration: 0.1, yoyo: true, repeat: 1 });
      }
      return;
    }
    if (ballScored) return;
    setBallScored(true);
    onStepChange(2);
    if (ballRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.to(ballRef.current, { y: -128, duration: 0.45, ease: 'power2.inOut' });
    }
    if (holeRingRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.fromTo(
        holeRingRef.current,
        { scale: 0.8, opacity: 0.9 },
        { scale: 1.5, opacity: 0, duration: 0.65, delay: 0.35, ease: 'power2.out' }
      );
    }
  };

  const handleReset = () => {
    setBlockMoved(false);
    setBallScored(false);
    onStepChange(0);
    if (blockRef.current) gsap.set(blockRef.current, { x: 0 });
    if (ballRef.current) gsap.set(ballRef.current, { y: 0 });
  };

  return (
    <div className="w-full flex flex-col items-center">
      <div className="relative w-[208px] h-[208px] p-2.5 rounded-2xl bg-[#E5E7EB] dark:bg-[#333333] border border-[#DADCE0] dark:border-white/12 shadow-sm">
        {/* 3x3 Empty Tiles */}
        <div className="grid grid-cols-3 gap-2 w-full h-full">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-xl bg-[#F4F5F7] dark:bg-[#242424] border border-dashed border-[#C7CCD1] dark:border-white/12"
            />
          ))}
        </div>

        {/* Fixed X Wall (top-left) */}
        <div className="absolute top-[10px] left-[10px] w-[56px] h-[56px] rounded-xl bg-[#5F6368] flex items-center justify-center shadow-xs">
          <X className="w-5 h-5 text-white stroke-[3]" aria-hidden="true" />
        </div>

        {/* Fixed X Wall (bottom-left) */}
        <div className="absolute top-[138px] left-[10px] w-[56px] h-[56px] rounded-xl bg-[#5F6368] flex items-center justify-center shadow-xs">
          <X className="w-5 h-5 text-white stroke-[3]" aria-hidden="true" />
        </div>

        {/* Black Hole Target (top-right) */}
        <div className="absolute top-[10px] left-[138px] w-[56px] h-[56px] rounded-xl bg-[#7E8794] flex items-center justify-center">
          <span
            ref={holeRingRef}
            className="absolute inset-1 rounded-full border-2 border-[#FBBC04] opacity-0 pointer-events-none"
          />
          <span className="w-6 h-6 rounded-full bg-[#111827] shadow-inner" />
        </div>

        {/* Clickable Movable Green 2x1 Block (row 1, col 1-2 -> slides left to col 0-1) */}
        <button
          ref={blockRef}
          type="button"
          onClick={handleSlideBlock}
          aria-label="Slide green block left"
          className={`absolute top-[74px] left-[74px] w-[120px] h-[56px] rounded-xl bg-[#34A853] hover:bg-[#2D9649] text-white text-xs font-semibold flex items-center justify-center shadow-md transition-shadow ${
            !blockMoved ? 'ring-3 ring-[#34A853]/40 animate-pulse' : ''
          }`}
        >
          {!blockMoved ? '← Tap to slide' : ''}
        </button>

        {/* Clickable Yellow Ball (row 2, col 2 -> rolls up to hole) */}
        <button
          ref={ballRef}
          type="button"
          onClick={handleMoveBall}
          aria-label="Move yellow ball to black hole"
          className={`absolute top-[138px] left-[138px] w-[56px] h-[56px] rounded-xl flex items-center justify-center z-10 ${
            blockMoved && !ballScored ? 'ring-3 ring-[#FBBC04]/60 bg-[#FBBC04]/15' : ''
          }`}
        >
          <span className="w-8 h-8 rounded-full bg-[#FBBC04] shadow-[0_4px_12px_rgba(251,188,4,0.55)]" />
        </button>
      </div>

      {/* Compact Live Step Prompt */}
      <div className="mt-5 h-7 flex items-center justify-center gap-3 text-xs">
        {ballScored ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E8E3E] dark:text-[#81C995]">
              <Check className="w-3.5 h-3.5 stroke-[2.8]" aria-hidden="true" />
              <span>Cleared in 2 moves!</span>
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="text-[#5F6368] dark:text-[#A8A8A8] hover:text-[#111315] dark:hover:text-white inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Replay</span>
            </button>
          </>
        ) : !blockMoved ? (
          <span className="text-[#5F6368] dark:text-[#A8A8A8]">
            Step 1: Click the green block to open the vertical lane
          </span>
        ) : (
          <span className="font-medium text-[#E37400] dark:text-[#FDD663]">
            Step 2: Now click the yellow ball to roll into the hole
          </span>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   3. DEDUCTIVE CHALLENGE SANDBOX — Live Row/Column Laser Eliminator
   ============================================================================ */
const DeductiveSandbox: React.FC<{ onStepChange: (step: number) => void }> = ({ onStepChange }) => {
  // 3x3 Latin square mini-puzzle: target is (2, 0). Row 2 has [?, Square(2), _], Col 0 has [Circle(0), Square(2), ?] -> Answer is Triangle(1)!
  const [chosen, setChosen] = useState<number | null>(null);
  const [showGuide, setShowGuide] = useState(true);
  const correctSym = 1; // Triangle
  const solved = chosen === correctSym;

  const grid: (0 | 1 | 2 | null)[][] = [
    [0, 1, 2],
    [2, null, 0],
    [null, 2, null],
  ];

  return (
    <div className="w-full flex flex-col items-center">
      {/* 3x3 Interactive Grid */}
      <div
        onMouseEnter={() => setShowGuide(true)}
        className={`inline-grid grid-cols-3 gap-2 p-3 rounded-2xl border-2 transition-colors duration-200 ${
          solved
            ? 'bg-[#E6F4EA] dark:bg-[#1E8E3E]/20 border-[#34A853]'
            : chosen !== null
            ? 'bg-[#FCE8E6] dark:bg-[#D93025]/20 border-[#EA4335]'
            : 'bg-[#EEF0F3] dark:bg-[#333333] border-[#DADCE0] dark:border-white/12'
        }`}
      >
        {grid.map((row, r) =>
          row.map((sym, c) => {
            const isTarget = r === 2 && c === 0;
            const inLine = showGuide && !isTarget && (r === 2 || c === 0);
            return (
              <div
                key={`${r}-${c}`}
                className={`relative w-14 h-14 rounded-xl flex items-center justify-center transition-all ${
                  isTarget
                    ? solved
                      ? 'bg-white dark:bg-[#222222] border-2 border-[#1E8E3E]'
                      : 'bg-[#FEF7E0] dark:bg-[#3A3012] border-2 border-[#F9AB00]'
                    : sym !== null
                    ? inLine
                      ? 'bg-white dark:bg-[#262626] border-2 border-[#1A73E8]/60 shadow-xs'
                      : 'bg-white dark:bg-[#222222] border border-[#E0E3E7] dark:border-white/10 opacity-75'
                    : 'bg-[#F5F6F8] dark:bg-[#262626] border border-dashed border-[#D2D6DC] dark:border-white/12'
                }`}
              >
                {isTarget ? (
                  solved ? (
                    <DeductiveSymbol symbol={1} size={30} />
                  ) : (
                    <span className="text-2xl font-bold text-[#1A73E8] dark:text-[#FDD663]">?</span>
                  )
                ) : sym !== null ? (
                  <DeductiveSymbol symbol={sym} size={30} />
                ) : null}
              </div>
            );
          })
        )}
      </div>

      {/* Interactive 3-Symbol Picker */}
      <div className="mt-4 bg-[#2A2A2A] p-2 rounded-xl flex items-center gap-2">
        {([0, 1, 2] as const).map((sym) => {
          const isPicked = chosen === sym;
          const isRight = sym === correctSym;
          return (
            <button
              key={sym}
              type="button"
              onClick={() => {
                setChosen(sym);
                onStepChange(isRight ? 2 : 1);
              }}
              className={`w-12 h-12 rounded-lg bg-white flex items-center justify-center transition-all ${
                isPicked && isRight
                  ? 'ring-3 ring-[#34A853] bg-[#E6F4EA] -translate-y-0.5'
                  : isPicked
                  ? 'ring-3 ring-[#EA4335] bg-[#FCE8E6]'
                  : 'hover:-translate-y-0.5'
              }`}
            >
              <DeductiveSymbol symbol={sym} size={26} />
            </button>
          );
        })}
      </div>

      <div className="mt-4 h-7 flex items-center justify-center gap-3 text-xs">
        {solved ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E8E3E] dark:text-[#81C995]">
              <Check className="w-3.5 h-3.5 stroke-[2.8]" aria-hidden="true" />
              <span>Triangle completes the column with zero repeats</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setChosen(null);
                onStepChange(0);
              }}
              className="text-[#5F6368] dark:text-[#A8A8A8] hover:text-[#111315] dark:hover:text-white inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </>
        ) : chosen !== null ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-[#D93025] dark:text-[#F28B82]">
            <X className="w-3.5 h-3.5 stroke-[2.8]" aria-hidden="true" />
            <span>Already in that row or column — try Triangle</span>
          </span>
        ) : (
          <span className="text-[#5F6368] dark:text-[#A8A8A8]">
            Column 1 already has Circle &amp; Square — tap the missing symbol
          </span>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   4. INDUCTIVE CHALLENGE SANDBOX — Live 2-of-3 Pattern Matcher
   ============================================================================ */
const IND_EXAMPLES: (0 | 1 | 2 | 3 | 4 | 5)[][] = [
  [0, 2, 4, 3, 0, 5, 1, 2, 0], // Main diagonal of symbol 0 (Blue Square)
  [1, 3, 0, 5, 0, 2, 0, 4, 1], // Anti-diagonal of symbol 0 (Blue Square)
];

const IND_OPTIONS: { cells: (0 | 1 | 2 | 3 | 4 | 5)[]; matches: boolean }[] = [
  { cells: [0, 4, 1, 2, 0, 3, 5, 1, 0], matches: true }, // Diagonal of 0
  { cells: [2, 1, 4, 0, 3, 0, 5, 2, 1], matches: false }, // Random distractor
  { cells: [3, 5, 0, 1, 0, 4, 0, 2, 3], matches: true }, // Anti-diagonal of 0
];

const MiniIndGrid: React.FC<{
  cells: (0 | 1 | 2 | 3 | 4 | 5)[];
  highlightZero?: boolean;
}> = ({ cells, highlightZero }) => (
  <div className="grid grid-cols-3 gap-1">
    {cells.map((sym, i) => (
      <div
        key={i}
        className={`w-6 h-6 rounded flex items-center justify-center border ${
          highlightZero && sym === 0
            ? 'bg-[#E8F0FE] dark:bg-[#1A73E8]/25 border-[#8AB4F8]'
            : 'bg-[#F8F9FA] dark:bg-[#2B2B2B] border-[#E8EAED] dark:border-white/10'
        }`}
      >
        <InductiveSymbol symbol={sym} size={13} />
      </div>
    ))}
  </div>
);

const InductiveSandbox: React.FC<{ onStepChange: (step: number) => void }> = ({ onStepChange }) => {
  const [picked, setPicked] = useState<number[]>([]);
  const solved = picked.length === 2 && picked.every((i) => IND_OPTIONS[i].matches);
  const hasWrong = picked.some((i) => !IND_OPTIONS[i].matches);

  const toggleOption = (idx: number) => {
    setPicked((prev) => {
      const next = prev.includes(idx)
        ? prev.filter((i) => i !== idx)
        : prev.length >= 2
        ? [prev[1], idx]
        : [...prev, idx];
      const nextSolved = next.length === 2 && next.every((i) => IND_OPTIONS[i].matches);
      onStepChange(nextSolved ? 2 : 1);
      return next;
    });
  };

  return (
    <div className="w-full flex flex-col items-center">
      {/* Example Pair */}
      <div className="text-[11px] font-mono text-[#80868B] dark:text-[#A0A0A0] mb-2">
        Examples · Shared diagonal rule
      </div>
      <div className="flex items-center gap-3">
        {IND_EXAMPLES.map((cells, idx) => (
          <div
            key={idx}
            className="p-2 rounded-xl bg-white dark:bg-[#222222] border border-[#DADCE0] dark:border-white/14 shadow-xs"
          >
            <MiniIndGrid cells={cells} highlightZero />
          </div>
        ))}
      </div>

      <div className="h-4 w-px bg-[#DADCE0] dark:bg-white/15 my-2" />

      {/* Pick 2 Options */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        {IND_OPTIONS.map((opt, idx) => {
          const isSelected = picked.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => toggleOption(idx)}
              className={`p-2 rounded-xl border-2 transition-all duration-150 ${
                isSelected
                  ? opt.matches
                    ? 'bg-[#E6F4EA] dark:bg-[#1E8E3E]/20 border-[#34A853] -translate-y-0.5 shadow-sm'
                    : 'bg-[#FCE8E6] dark:bg-[#D93025]/20 border-[#EA4335]'
                  : 'bg-white dark:bg-[#222222] border-[#DADCE0] dark:border-white/14 hover:border-[#9334E6]'
              }`}
            >
              <MiniIndGrid cells={opt.cells} highlightZero={isSelected && opt.matches} />
            </button>
          );
        })}
      </div>

      <div className="mt-4 h-7 flex items-center justify-center gap-3 text-xs">
        {solved ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E8E3E] dark:text-[#81C995]">
              <Check className="w-3.5 h-3.5 stroke-[2.8]" aria-hidden="true" />
              <span>Both diagonal matches found (2/2)</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setPicked([]);
                onStepChange(0);
              }}
              className="text-[#5F6368] dark:text-[#A8A8A8] hover:text-[#111315] dark:hover:text-white inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </>
        ) : hasWrong ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-[#D93025] dark:text-[#F28B82]">
            <X className="w-3.5 h-3.5 stroke-[2.8]" aria-hidden="true" />
            <span>Middle grid breaks the diagonal — pick the outer two</span>
          </span>
        ) : (
          <span className="text-[#5F6368] dark:text-[#A8A8A8]">
            Tap the 2 grids below that share the blue-square diagonal ({picked.length}/2)
          </span>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   5. GRID CHALLENGE SANDBOX — Live Flash -> Verify -> Recall Mini-Round
   ============================================================================ */
const DEMO_DOTS = [
  { x: 24, y: 26 },
  { x: 74, y: 28 },
  { x: 50, y: 54 },
  { x: 26, y: 78 },
  { x: 76, y: 76 },
];
const TARGET_SEQ = [0, 4]; // Top-left -> Bottom-right

const GridSandbox: React.FC<{ onStepChange: (step: number) => void }> = ({ onStepChange }) => {
  const [stage, setStage] = useState<'ready' | 'flashing' | 'verify' | 'recall' | 'done'>('ready');
  const [litDot, setLitDot] = useState<number | null>(null);
  const [verifyFeedback, setVerifyFeedback] = useState<'right' | 'wrong' | null>(null);
  const [recalled, setRecalled] = useState<number[]>([]);
  const [recallError, setRecallError] = useState(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => clearTimers, []);

  const startDemo = () => {
    clearTimers();
    setRecalled([]);
    setRecallError(false);
    setVerifyFeedback(null);
    setStage('flashing');
    onStepChange(0);

    setLitDot(TARGET_SEQ[0]);
    const t1 = window.setTimeout(() => setLitDot(null), 650);
    const t2 = window.setTimeout(() => setLitDot(TARGET_SEQ[1]), 900);
    const t3 = window.setTimeout(() => {
      setLitDot(null);
      setStage('verify');
      onStepChange(1);
    }, 1600);
    timersRef.current = [t1, t2, t3];
  };

  const handleVerify = (isSym: boolean) => {
    if (verifyFeedback) return;
    setVerifyFeedback(isSym ? 'right' : 'wrong');
    const t = window.setTimeout(() => {
      setStage('recall');
      onStepChange(2);
    }, 550);
    timersRef.current.push(t);
  };

  const handleDotClick = (idx: number) => {
    if (stage !== 'recall') return;
    const expected = TARGET_SEQ[recalled.length];
    if (idx === expected) {
      const next = [...recalled, idx];
      setRecalled(next);
      setRecallError(false);
      if (next.length === TARGET_SEQ.length) {
        setStage('done');
      }
    } else {
      setRecallError(true);
    }
  };

  return (
    <div className="w-full flex flex-col items-center">
      {stage === 'verify' ? (
        /* Step 2: Live Mirror Symmetry Distractor Check */
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-[#222222] border border-[#DADCE0] dark:border-white/14 shadow-xs">
            <div className="grid grid-cols-3 gap-1.5">
              {[1, 0, 0, 1, 1, 0, 0, 1, 1].map((on, i) => (
                <span
                  key={i}
                  className={`w-3.5 h-3.5 rounded-full ${
                    on ? 'bg-[#00897B]' : 'bg-[#E8EAED] dark:bg-white/12'
                  }`}
                />
              ))}
            </div>
            <div className="h-12 border-l-2 border-dashed border-[#00897B]/65" />
            <div className="grid grid-cols-3 gap-1.5">
              {[0, 0, 1, 0, 1, 1, 1, 1, 0].map((on, i) => (
                <span
                  key={i}
                  className={`w-3.5 h-3.5 rounded-full ${
                    on ? 'bg-[#00897B]' : 'bg-[#E8EAED] dark:bg-white/12'
                  }`}
                />
              ))}
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleVerify(true)}
              className="h-9 px-4 rounded-lg bg-[#1E8E3E] hover:bg-[#187A35] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5 stroke-[2.6]" aria-hidden="true" />
              <span>Symmetrical</span>
            </button>
            <button
              type="button"
              onClick={() => handleVerify(false)}
              className="h-9 px-4 rounded-lg bg-[#D93025] hover:bg-[#C5221F] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5 stroke-[2.6]" aria-hidden="true" />
              <span>Not Symmetrical</span>
            </button>
          </div>
        </div>
      ) : (
        /* Constellation Plot for Ready / Flashing / Recall / Done */
        <div className="relative w-[196px] h-[196px] rounded-2xl bg-white dark:bg-[#222222] border border-[#DADCE0] dark:border-white/14 shadow-xs overflow-hidden">
          {stage === 'done' && (
            <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100">
              <line
                x1={DEMO_DOTS[0].x}
                y1={DEMO_DOTS[0].y}
                x2={DEMO_DOTS[4].x}
                y2={DEMO_DOTS[4].y}
                stroke="#1A73E8"
                strokeWidth="2"
                strokeDasharray="3 3"
              />
            </svg>
          )}

          {DEMO_DOTS.map((d, i) => {
            const isLit = litDot === i;
            const recallOrder = recalled.indexOf(i);
            const isRecalled = recallOrder !== -1;
            return (
              <button
                key={i}
                type="button"
                disabled={stage !== 'recall'}
                onClick={() => handleDotClick(i)}
                aria-label={`Dot ${i + 1}`}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-mono font-bold transition-all duration-200 ${
                  isLit
                    ? 'bg-[#FBBC04] border-[#E37400] text-[#111315] scale-125 shadow-[0_0_20px_rgba(251,188,4,0.75)]'
                    : isRecalled
                    ? 'bg-[#1A73E8] border-[#1557B0] text-white scale-105'
                    : stage === 'recall'
                    ? 'bg-[#ECEFF3] dark:bg-[#333333] border-[#9AA0A6] dark:border-white/25 hover:border-[#1A73E8] hover:scale-110'
                    : 'bg-[#ECEFF3] dark:bg-[#333333] border-[#9AA0A6] dark:border-white/20 cursor-default'
                }`}
                style={{ left: `${d.x}%`, top: `${d.y}%` }}
              >
                {isRecalled ? recallOrder + 1 : ''}
              </button>
            );
          })}

          {stage === 'ready' && (
            <div className="absolute inset-0 bg-white/65 dark:bg-[#222222]/75 backdrop-blur-[2px] flex items-center justify-center">
              <button
                type="button"
                onClick={startDemo}
                className="h-10 px-4 rounded-xl bg-[#00897B] hover:bg-[#00796B] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Try 3s Mini-Round</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Compact Live Prompt */}
      <div className="mt-5 h-7 flex items-center justify-center gap-3 text-xs">
        {stage === 'ready' && (
          <span className="text-[#5F6368] dark:text-[#A8A8A8]">
            Watch 2 dots flash, verify symmetry, then recall in order
          </span>
        )}
        {stage === 'flashing' && (
          <span className="font-semibold text-[#E37400] dark:text-[#FDD663]">
            Memorize the order of the glowing dots...
          </span>
        )}
        {stage === 'verify' && (
          <span className="text-[#5F6368] dark:text-[#A8A8A8]">
            {verifyFeedback === 'right'
              ? 'Yes — mirrored across the center axis!'
              : verifyFeedback === 'wrong'
              ? 'They were mirrored! Now recall your dots...'
              : 'Quick check: Are both grids mirror-symmetrical?'}
          </span>
        )}
        {stage === 'recall' && (
          <span
            className={
              recallError
                ? 'font-medium text-[#D93025] dark:text-[#F28B82]'
                : 'font-medium text-[#1A73E8] dark:text-[#8AB4F8]'
            }
          >
            {recallError
              ? 'Tap top-left first, then bottom-right'
              : `Tap dot ${recalled.length + 1} of 2 in exact flash order`}
          </span>
        )}
        {stage === 'done' && (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E8E3E] dark:text-[#81C995]">
              <Check className="w-3.5 h-3.5 stroke-[2.8]" aria-hidden="true" />
              <span>Exact sequence recalled!</span>
            </span>
            <button
              type="button"
              onClick={startDemo}
              className="text-[#5F6368] dark:text-[#A8A8A8] hover:text-[#111315] dark:hover:text-white inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Replay</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export const InteractiveBriefingDemo: React.FC<InteractiveBriefingDemoProps> = ({
  gameId,
  onStepChange,
}) => {
  if (gameId === 'switch') return <SwitchSandbox onStepChange={onStepChange} />;
  if (gameId === 'motion') return <MotionSandbox onStepChange={onStepChange} />;
  if (gameId === 'deductive') return <DeductiveSandbox onStepChange={onStepChange} />;
  if (gameId === 'inductive') return <InductiveSandbox onStepChange={onStepChange} />;
  return <GridSandbox onStepChange={onStepChange} />;
};
