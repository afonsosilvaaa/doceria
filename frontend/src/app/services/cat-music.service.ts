import { Injectable, OnDestroy, signal } from '@angular/core';

interface NoteStep {
  melody?: number;
  bass?: number;
  sparkle?: number;
  dur: number;
}

// Melodia fofa em estilo caixinha de música / cat café (Fá maior / pentatônica suave)
const F3 = 174.61;
const G3 = 196.0;
const A3 = 220.0;
const Bb3 = 233.08;
const C4 = 261.63;
const D4 = 293.66;
const F4 = 349.23;
const G4 = 392.0;
const A4 = 440.0;
const Bb4 = 466.16;
const C5 = 523.25;
const D5 = 587.33;
const F5 = 698.46;
const G5 = 783.99;

const MELODY_SEQUENCE: NoteStep[] = [
  // Frase A — leve e aconchegante
  { melody: A4, bass: F3, dur: 0.42 },
  { melody: C5, dur: 0.42 },
  { melody: F5, sparkle: C5, dur: 0.62 },
  { melody: D5, dur: 0.32 },

  { melody: C5, bass: C4, dur: 0.42 },
  { melody: A4, dur: 0.42 },
  { melody: G4, sparkle: C5, dur: 0.72 },
  { dur: 0.24 },

  // Frase B — delicada, saltitante como patinhas
  { melody: Bb4, bass: Bb3, dur: 0.36 },
  { melody: A4, dur: 0.36 },
  { melody: G4, dur: 0.36 },
  { melody: F4, dur: 0.48 },

  { melody: G4, bass: C4, dur: 0.36 },
  { melody: A4, dur: 0.36 },
  { melody: C5, sparkle: F5, dur: 0.74 },
  { dur: 0.28 },

  // Frase C — doce e brincalhona
  { melody: F5, bass: F3, dur: 0.38 },
  { melody: D5, dur: 0.38 },
  { melody: C5, sparkle: A4, dur: 0.56 },
  { melody: A4, dur: 0.36 },

  { melody: Bb4, bass: G3, dur: 0.38 },
  { melody: D5, dur: 0.38 },
  { melody: G5, sparkle: Bb4, dur: 0.58 },
  { melody: F5, dur: 0.36 },

  // Frase D — encerramento calmo
  { melody: D5, bass: A3, dur: 0.42 },
  { melody: C5, dur: 0.42 },
  { melody: A4, bass: C4, dur: 0.42 },
  { melody: G4, dur: 0.42 },

  { melody: F4, bass: F3, sparkle: C5, dur: 0.95 },
  { dur: 0.45 },
];

@Injectable({ providedIn: 'root' })
export class CatMusicService implements OnDestroy {
  readonly isPlaying = signal(false);
  readonly isMuted = signal(false);

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private stepTimer: ReturnType<typeof setTimeout> | null = null;
  private stepIndex = 0;
  private started = false;
  private gestureCleanup: (() => void) | null = null;

  initAutoplay(): void {
    if (this.started || typeof window === 'undefined') return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    // Tenta iniciar automaticamente; se o navegador bloquear até o primeiro clique,
    // aguarda a primeira interação do usuário para começar suavemente.
    const tryStart = async () => {
      if (this.isMuted()) return;
      const ok = await this.ensureStarted();
      if (ok) {
        this.detachGestureListeners();
      }
    };

    void tryStart();
    this.attachGestureListeners(() => {
      void tryStart();
    });
  }

  async toggleMute(): Promise<void> {
    if (!this.started) {
      this.isMuted.set(false);
      await this.ensureStarted();
      this.detachGestureListeners();
      return;
    }

    const nextMuted = !this.isMuted();
    this.isMuted.set(nextMuted);
    this.isPlaying.set(!nextMuted);

    if (this.ctx && this.masterGain) {
      if (!nextMuted && this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(nextMuted ? 0 : 0.16, now, 0.08);
    }
  }

  ngOnDestroy(): void {
    this.detachGestureListeners();
    if (this.stepTimer) {
      clearTimeout(this.stepTimer);
      this.stepTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  private async ensureStarted(): Promise<boolean> {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 2400;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.16;

        filter.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.filterNode = filter;
      }

      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      if (this.ctx.state !== 'running') {
        return false;
      }

      if (!this.started) {
        this.started = true;
        this.isPlaying.set(true);
        this.scheduleNextNote();
      } else if (!this.isMuted()) {
        this.isPlaying.set(true);
      }

      return true;
    } catch {
      return false;
    }
  }

  private filterNode: BiquadFilterNode | null = null;

  private scheduleNextNote(): void {
    const step = MELODY_SEQUENCE[this.stepIndex];
    if (this.ctx && this.filterNode && !this.isMuted() && this.ctx.state === 'running') {
      const now = this.ctx.currentTime;
      if (step.melody) {
        this.playBell(step.melody, now, step.dur * 1.4, 0.34);
      }
      if (step.bass) {
        this.playPad(step.bass, now, step.dur * 2.4, 0.2);
      }
      if (step.sparkle) {
        this.playBell(step.sparkle, now + 0.09, step.dur * 1.1, 0.12);
      }
    }

    this.stepIndex = (this.stepIndex + 1) % MELODY_SEQUENCE.length;
    this.stepTimer = setTimeout(() => this.scheduleNextNote(), step.dur * 1000);
  }

  private playBell(freq: number, start: number, duration: number, volume: number): void {
    if (!this.ctx || !this.filterNode) return;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, start);

    const overtoneGain = this.ctx.createGain();
    overtoneGain.gain.value = 0.14;

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(this.filterNode);

    osc.start(start);
    overtone.start(start);
    osc.stop(start + duration + 0.05);
    overtone.stop(start + duration + 0.05);
  }

  private playPad(freq: number, start: number, duration: number, volume: number): void {
    if (!this.ctx || !this.filterNode) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(this.filterNode);

    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  private attachGestureListeners(handler: () => void): void {
    const events = ['pointerdown', 'keydown'];
    const listener = () => handler();
    events.forEach((ev) => window.addEventListener(ev, listener, { passive: true }));
    this.gestureCleanup = () => {
      events.forEach((ev) => window.removeEventListener(ev, listener));
      this.gestureCleanup = null;
    };
  }

  private detachGestureListeners(): void {
    if (this.gestureCleanup) {
      this.gestureCleanup();
    }
  }
}
