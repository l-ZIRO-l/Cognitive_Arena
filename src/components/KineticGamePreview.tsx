import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import type { GameId } from '../types/platform';
import { DeductiveSymbol } from './DeductiveSymbol';
import { InductiveSymbol } from './InductiveSymbol';
import { SwitchShape } from './SwitchShape';

interface KineticGamePreviewProps {
  gameId: GameId;
}

/**
 * Live GSAP-choreographed miniature game simulations for the landing page.
 * Objects genuinely slide, pulse, route, and solve in continuous loops.
 */
export const KineticGamePreview: React.FC<KineticGamePreviewProps> = ({ gameId }) => {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      if (gameId === 'motion') {
        const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.9, defaults: { ease: 'power3.inOut' } });
        tl.to('.k-blue-block', { x: -46, duration: 0.6 })
          .to('.k-green-block', { y: -46, duration: 0.6 }, '-=0.15')
          .to('.k-ball', { y: -92, duration: 0.72, ease: 'power2.inOut' }, '-=0.1')
          .to('.k-hole-ring', { scale: 1.35, opacity: 0.85, duration: 0.25 }, '-=0.15')
          .to('.k-hole-ring', { scale: 1, opacity: 0, duration: 0.35 })
          .to('.k-ball', { opacity: 0, scale: 0.6, duration: 0.2 }, '-=0.3')
          .set('.k-ball', { y: 0, scale: 1 })
          .to(['.k-blue-block', '.k-green-block'], { x: 0, y: 0, duration: 0.55 }, '+=0.15')
          .to('.k-ball', { opacity: 1, duration: 0.3 }, '-=0.25');
      } else if (gameId === 'grid') {
        const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.7 });
        tl.to('.k-grid-dot-0', { scale: 1.24, backgroundColor: '#FBBC04', borderColor: '#E37400', duration: 0.28 })
          .to('.k-grid-dot-0', { scale: 1, backgroundColor: '#1A73E8', borderColor: '#1557B0', duration: 0.28 }, '+=0.45')
          .to('.k-grid-dot-1', { scale: 1.24, backgroundColor: '#FBBC04', borderColor: '#E37400', duration: 0.28 }, '-=0.05')
          .to('.k-grid-dot-1', { scale: 1, backgroundColor: '#1A73E8', borderColor: '#1557B0', duration: 0.28 }, '+=0.45')
          .to('.k-grid-dot-2', { scale: 1.24, backgroundColor: '#FBBC04', borderColor: '#E37400', duration: 0.28 }, '-=0.05')
          .to('.k-grid-dot-2', { scale: 1, backgroundColor: '#1A73E8', borderColor: '#1557B0', duration: 0.28 }, '+=0.45')
          .to('.k-grid-path', { opacity: 1, duration: 0.35 })
          .to('.k-grid-path', { opacity: 0, duration: 0.35 }, '+=0.75')
          .to(
            ['.k-grid-dot-0', '.k-grid-dot-1', '.k-grid-dot-2'],
            { backgroundColor: '#ECEFF3', borderColor: '#9AA0A6', duration: 0.3 },
            '-=0.2'
          );

        gsap.to('.k-mirror-axis', {
          scaleY: 1.12,
          opacity: 1,
          duration: 1.1,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
        });
      } else if (gameId === 'deductive') {
        const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.8 });
        tl.to('.k-ded-scan', { scale: 1.08, duration: 0.22, stagger: 0.08, yoyo: true, repeat: 1 })
          .to('.k-ded-q', { scale: 0.85, opacity: 0, duration: 0.2 })
          .to('.k-ded-ans', { scale: 1, opacity: 1, duration: 0.32, ease: 'back.out(1.8)' }, '-=0.05')
          .to('.k-ded-ans', { scale: 0.85, opacity: 0, duration: 0.22 }, '+=1.0')
          .to('.k-ded-q', { scale: 1, opacity: 1, duration: 0.26 });
      } else if (gameId === 'inductive') {
        const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.7 });
        tl.to('.k-ind-match', {
          scale: 1.1,
          borderColor: '#1A73E8',
          duration: 0.35,
          stagger: 0.08,
          ease: 'power2.out',
        }).to(
          '.k-ind-match',
          {
            scale: 1,
            borderColor: '#8AB4F8',
            duration: 0.4,
            stagger: 0.06,
          },
          '+=0.65'
        );
      } else if (gameId === 'switch') {
        const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.65 });
        tl.fromTo(
          '.k-sw-pulse',
          { y: -14, opacity: 0 },
          { y: 14, opacity: 1, duration: 0.55, ease: 'power2.inOut' }
        )
          .to('.k-sw-pill', { scale: 1.08, duration: 0.2, yoyo: true, repeat: 1 }, '-=0.25')
          .to('.k-sw-out-0', { x: 42, duration: 0.45, ease: 'power3.inOut' })
          .to('.k-sw-out-1', { x: -42, duration: 0.45, ease: 'power3.inOut' }, '<')
          .to('.k-sw-out-0', { x: 0, duration: 0.45, ease: 'power3.inOut' }, '+=0.9')
          .to('.k-sw-out-1', { x: 0, duration: 0.45, ease: 'power3.inOut' }, '<');
      }
    }, el);

    return () => ctx.revert();
  }, [gameId]);

  if (gameId === 'motion') {
    return (
      <div
        ref={rootRef}
        className="relative w-[156px] h-[156px] p-2.5 rounded-2xl bg-[#E5E7EB] dark:bg-[#333333] border border-[#DADCE0] dark:border-white/10"
      >
        {/* Background 3x3 static grid slots */}
        <div className="grid grid-cols-3 gap-1.5 w-full h-full">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-lg bg-[#F1F3F4] dark:bg-[#242424] border border-dashed border-[#C7CCD1] dark:border-white/10"
            />
          ))}
        </div>

        {/* Fixed X walls */}
        <div className="absolute top-[56px] left-[10px] w-[40px] h-[40px] rounded-lg bg-[#5F6368] flex items-center justify-center">
          <svg className="w-4 h-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
            <line x1="6" y1="6" x2="18" y2="18" />
            <line x1="18" y1="6" x2="6" y2="18" />
          </svg>
        </div>

        {/* Target black hole (top-right) */}
        <div className="absolute top-[10px] left-[102px] w-[40px] h-[40px] rounded-lg bg-[#7E8794] flex items-center justify-center">
          <span className="k-hole-ring absolute inset-1 rounded-full border-2 border-[#FBBC04] opacity-0" />
          <span className="w-4 h-4 rounded-full bg-[#111827]" />
        </div>

        {/* Sliding Blue 1x1 Block (row 0 col 1 -> slides left to col 0) */}
        <div className="k-blue-block absolute top-[10px] left-[56px] w-[40px] h-[40px] rounded-lg bg-[#42A5F5] shadow-sm" />

        {/* Sliding Green 2x1 Block (row 2 col 0-1 -> slides up) */}
        <div className="k-green-block absolute top-[102px] left-[10px] w-[86px] h-[40px] rounded-lg bg-[#34A853] shadow-sm" />

        {/* Moving Yellow Ball (bottom-right -> glides up to top-right hole) */}
        <div className="k-ball absolute top-[102px] left-[102px] w-[40px] h-[40px] flex items-center justify-center z-10">
          <span className="w-5 h-5 rounded-full bg-[#FBBC04] shadow-[0_2px_8px_rgba(251,188,4,0.55)]" />
        </div>
      </div>
    );
  }

  if (gameId === 'grid') {
    const dots = [
      { x: 24, y: 24, cls: 'k-grid-dot-0' },
      { x: 72, y: 26, cls: '' },
      { x: 52, y: 52, cls: 'k-grid-dot-1' },
      { x: 24, y: 74, cls: '' },
      { x: 76, y: 74, cls: 'k-grid-dot-2' },
    ];
    return (
      <div ref={rootRef} className="inline-flex items-center gap-4">
        <div className="w-[132px] h-[132px] rounded-2xl bg-white dark:bg-[#222222] border border-[#DADCE0] dark:border-white/10 shadow-xs relative overflow-hidden">
          <svg
            className="k-grid-path absolute inset-0 w-full h-full opacity-0 pointer-events-none"
            viewBox="0 0 100 100"
            aria-hidden="true"
          >
            <polyline
              fill="none"
              stroke="#1A73E8"
              strokeWidth="1.6"
              strokeDasharray="3 3"
              strokeOpacity="0.6"
              points="24,24 52,52 76,74"
            />
          </svg>
          {dots.map((d, i) => (
            <div
              key={i}
              className={`${d.cls} absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#ECEFF3] border-2 border-[#9AA0A6]`}
              style={{ left: `${d.x}%`, top: `${d.y}%` }}
            />
          ))}
        </div>

        {/* Synchronized mini mirror matrix */}
        <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-white dark:bg-[#222222] border border-[#DADCE0] dark:border-white/10 shadow-xs">
          <div className="grid grid-cols-3 gap-1.5">
            {[1, 0, 0, 1, 1, 0, 0, 1, 1].map((on, idx) => (
              <span
                key={idx}
                className={`w-2.5 h-2.5 rounded-full ${
                  on ? 'bg-[#00897B]' : 'bg-[#E8EAED] dark:bg-white/10'
                }`}
              />
            ))}
          </div>
          <div className="k-mirror-axis h-9 border-l-2 border-dashed border-[#00897B]/65 opacity-70" />
          <div className="grid grid-cols-3 gap-1.5">
            {[0, 0, 1, 0, 1, 1, 1, 1, 0].map((on, idx) => (
              <span
                key={idx}
                className={`w-2.5 h-2.5 rounded-full ${
                  on ? 'bg-[#00897B]' : 'bg-[#E8EAED] dark:bg-white/10'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (gameId === 'deductive') {
    return (
      <div
        ref={rootRef}
        className="inline-grid grid-cols-3 gap-1.5 p-2.5 rounded-2xl bg-[#EEF0F3] dark:bg-[#333333] border border-[#DADCE0] dark:border-white/10"
      >
        <div className="k-ded-scan w-11 h-11 rounded-lg bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/10 flex items-center justify-center">
          <DeductiveSymbol symbol={2} size={22} />
        </div>
        <div className="k-ded-scan w-11 h-11 rounded-lg bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/10 flex items-center justify-center">
          <DeductiveSymbol symbol={3} size={22} />
        </div>
        <div className="k-ded-scan w-11 h-11 rounded-lg bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/10 flex items-center justify-center">
          <DeductiveSymbol symbol={1} size={22} />
        </div>

        <div className="w-11 h-11 rounded-lg bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/10 flex items-center justify-center">
          <DeductiveSymbol symbol={3} size={22} />
        </div>
        <div className="w-11 h-11 rounded-lg bg-[#F8F9FA] dark:bg-[#242424] border border-dashed border-[#DADCE0] dark:border-white/10" />
        <div className="w-11 h-11 rounded-lg bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/10 flex items-center justify-center">
          <DeductiveSymbol symbol={2} size={22} />
        </div>

        <div className="relative w-11 h-11 rounded-lg bg-[#FEF7E0] dark:bg-[#33290A] border-2 border-[#F9AB00] flex items-center justify-center">
          <span className="k-ded-q font-bold text-base text-[#1A73E8] dark:text-[#FDD663]">?</span>
          <span className="k-ded-ans absolute inset-0 flex items-center justify-center opacity-0 scale-75">
            <DeductiveSymbol symbol={1} size={22} />
          </span>
        </div>
        <div className="w-11 h-11 rounded-lg bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/10 flex items-center justify-center">
          <DeductiveSymbol symbol={2} size={22} />
        </div>
        <div className="w-11 h-11 rounded-lg bg-[#F8F9FA] dark:bg-[#242424] border border-dashed border-[#DADCE0] dark:border-white/10" />
      </div>
    );
  }

  if (gameId === 'inductive') {
    return (
      <div ref={rootRef} className="inline-flex items-center gap-3">
        <div className="grid grid-cols-3 gap-1 p-2 rounded-xl bg-white dark:bg-[#222222] border border-[#DADCE0] dark:border-white/10 shadow-xs">
          {[0, 1, 3, 5, 0, 2, 4, 1, 0].map((sym, idx) => {
            const match = idx === 0 || idx === 4 || idx === 8;
            return (
              <div
                key={idx}
                className={`${match ? 'k-ind-match bg-[#E8F0FE] dark:bg-[#1A73E8]/20 border-[#8AB4F8]' : 'bg-[#F8F9FA] dark:bg-[#2B2B2B] border-[#E8EAED] dark:border-white/10'} w-8 h-8 rounded-md border flex items-center justify-center`}
              >
                <InductiveSymbol symbol={sym as 0 | 1 | 2 | 3 | 4 | 5} size={17} />
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-3 gap-1 p-2 rounded-xl bg-white dark:bg-[#222222] border border-[#1A73E8]/60 shadow-xs">
          {[2, 4, 0, 3, 0, 5, 0, 1, 3].map((sym, idx) => {
            const match = idx === 2 || idx === 4 || idx === 6;
            return (
              <div
                key={idx}
                className={`${match ? 'k-ind-match bg-[#E8F0FE] dark:bg-[#1A73E8]/20 border-[#8AB4F8]' : 'bg-[#F8F9FA] dark:bg-[#2B2B2B] border-[#E8EAED] dark:border-white/10'} w-8 h-8 rounded-md border flex items-center justify-center`}
              >
                <InductiveSymbol symbol={sym as 0 | 1 | 2 | 3 | 4 | 5} size={17} />
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Switch Challenge animated permutation router
  return (
    <div ref={rootRef} className="inline-flex flex-col items-center gap-2">
      <div className="flex items-center gap-1.5">
        {([0, 1, 2, 3] as const).map((s) => (
          <div
            key={s}
            className="w-9 h-9 rounded-lg bg-white dark:bg-[#222222] border border-[#DADCE0] dark:border-white/10 shadow-xs flex items-center justify-center"
          >
            <SwitchShape shape={s} size={19} />
          </div>
        ))}
      </div>

      <div className="relative h-4 w-px bg-[#BDC1C6] dark:bg-white/20 overflow-visible flex items-center justify-center">
        <span className="k-sw-pulse w-2 h-2 rounded-full bg-[#1A73E8]" />
      </div>

      <span className="k-sw-pill px-3 py-1 rounded-md bg-[#1A73E8] text-white font-mono text-[11px] font-semibold shadow-xs">
        2 1 3 4
      </span>

      <div className="h-3 w-px bg-[#1A73E8]/60" />

      <div className="flex items-center gap-1.5">
        <div className="k-sw-out-0 w-9 h-9 rounded-lg bg-white dark:bg-[#222222] border border-[#1A73E8]/50 shadow-xs flex items-center justify-center">
          <SwitchShape shape={0} size={19} />
        </div>
        <div className="k-sw-out-1 w-9 h-9 rounded-lg bg-white dark:bg-[#222222] border border-[#1A73E8]/50 shadow-xs flex items-center justify-center">
          <SwitchShape shape={1} size={19} />
        </div>
        <div className="w-9 h-9 rounded-lg bg-white dark:bg-[#222222] border border-[#DADCE0] dark:border-white/10 shadow-xs flex items-center justify-center">
          <SwitchShape shape={2} size={19} />
        </div>
        <div className="w-9 h-9 rounded-lg bg-white dark:bg-[#222222] border border-[#DADCE0] dark:border-white/10 shadow-xs flex items-center justify-center">
          <SwitchShape shape={3} size={19} />
        </div>
      </div>
    </div>
  );
};
