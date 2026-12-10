class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delaySec = 0,
    endFreq?: number
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Already disconnected
        }
      };
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Fail silently if audio output is blocked
    }
  }

  playSelect(): void {
    this.playTone(520, 0.055, 'sine', 0.05, 0, 620);
  }

  playBlockSlide(): void {
    this.playTone(260, 0.075, 'triangle', 0.07, 0, 340);
  }

  playBallMove(): void {
    this.playTone(440, 0.07, 'sine', 0.06, 0, 560);
  }

  playBlocked(): void {
    this.playTone(170, 0.09, 'sine', 0.05, 0, 125);
  }

  playUndo(): void {
    this.playTone(380, 0.07, 'sine', 0.05, 0, 300);
  }

  playLevelClear(): void {
    // Crisp ascending Google-like triad chime
    this.playTone(523.25, 0.14, 'sine', 0.08, 0);
    this.playTone(659.25, 0.14, 'sine', 0.08, 0.075);
    this.playTone(783.99, 0.22, 'sine', 0.09, 0.15);
    this.playTone(1046.5, 0.28, 'sine', 0.07, 0.22);
  }

  playCorrect(): void {
    this.playTone(587.33, 0.1, 'sine', 0.08, 0);
    this.playTone(880, 0.16, 'sine', 0.085, 0.065);
  }

  playWrong(): void {
    this.playTone(230, 0.11, 'triangle', 0.075, 0, 185);
    this.playTone(175, 0.16, 'triangle', 0.07, 0.09, 140);
  }

  playTimerTick(): void {
    this.playTone(880, 0.04, 'sine', 0.035, 0);
  }

  playTimeUp(): void {
    this.playTone(440, 0.16, 'triangle', 0.08, 0);
    this.playTone(349.23, 0.18, 'triangle', 0.08, 0.14);
    this.playTone(293.66, 0.28, 'triangle', 0.08, 0.28);
  }
}

export const soundEngine = new SoundEngine();
