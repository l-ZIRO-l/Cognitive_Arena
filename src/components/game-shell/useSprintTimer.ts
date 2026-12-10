import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from '../../utils/sound';

interface UseSprintTimerOptions {
  durationSec: number;
  isRunning: boolean;
  onExpire: () => void;
}

/**
 * Shared countdown clock used across all timed cognitive sprints.
 * Handles 1-second ticks, final-10-second audio ticks, pause freezing,
 * and firing `onExpire` once when time hits zero.
 */
export function useSprintTimer({
  durationSec,
  isRunning,
  onExpire,
}: UseSprintTimerOptions) {
  const [timeLeftSec, setTimeLeftSec] = useState<number>(durationSec);
  const expiredRef = useRef<boolean>(false);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (!isRunning) return;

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
  }, [isRunning]);

  useEffect(() => {
    if (timeLeftSec === 0 && isRunning && !expiredRef.current) {
      expiredRef.current = true;
      onExpireRef.current();
    }
  }, [timeLeftSec, isRunning]);

  const resetTimer = useCallback(
    (nextDurationSec: number = durationSec) => {
      expiredRef.current = false;
      setTimeLeftSec(nextDurationSec);
    },
    [durationSec]
  );

  return { timeLeftSec, resetTimer };
}

/**
 * Shared Escape-key pause toggle shortcut used across all games.
 */
export function usePauseShortcut(disabled: boolean, onTogglePause: () => void): void {
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onTogglePause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, onTogglePause]);
}
