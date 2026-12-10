import { ECHO_DELAY } from '../core/echoEvents';
import { REVEAL } from '../core/market/crackSequence';
import { persist } from '../game/persist';

/** The game's sound setting: `chagy.muted` is "1" when the player turned sound off (Game.toggleSound). */
export const gameSoundMuted = (): boolean => persist.getItem('chagy.muted') === '1';

/**
 * Procedural sound for cracking a Stasis Bubble. Nothing is sampled. Like the game's sounds it
 * trails a half-second echo, and it follows the game's sound setting: the setting is read at
 * every sound, so changing it in the game takes effect here at once.
 */
export class BubbleAudio {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private echo!: GainNode;
  private noiseBuf!: AudioBuffer;

  constructor(private readonly isMuted: () => boolean = gameSoundMuted) {}

  /** Call from a user gesture (a press). Safe to call repeatedly. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0.7;
    this.out.connect(ctx.destination);
    // the world echoes you at the same lag as your shadow
    const delay = ctx.createDelay(1);
    delay.delayTime.value = ECHO_DELAY;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.3;
    this.echo = ctx.createGain();
    this.echo.gain.value = 1;
    this.echo.connect(delay);
    delay.connect(feedback).connect(delay);
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    delay.connect(wet).connect(this.out);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  private tone(freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0, echo = 0.4): void {
    const ctx = this.ctx;
    if (!ctx || this.isMuted()) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(end, 1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(this.out);
    if (echo > 0) {
      const e = ctx.createGain();
      e.gain.value = echo;
      g.connect(e).connect(this.echo);
    }
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, freq: number, vol: number, type: BiquadFilterType, sweepTo?: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || this.isMuted()) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random());
    s.stop(t + dur + 0.02);
  }

  /** One charge tick; the pitch rises with the charge (0 to 1). */
  charge(level: number): void {
    const f = 260 + level * 620;
    this.tone(f, f * 1.08, 0.07, 'triangle', 0.14, 0, 0.2);
  }

  /** The surface cracks. `n` is the crack number: each one is a little brighter. */
  crack(n: number): void {
    this.noise(0.09, 3200 + n * 500, 0.16, 'highpass');
    this.tone(900 + n * 140, 300, 0.1, 'square', 0.05, 0, 0.3);
  }

  /** The 120 ms freeze: a dull thud and a held breath. */
  freeze(): void {
    this.tone(90, 40, 0.18, 'sine', 0.34, 0, 0);
    this.noise(0.12, 600, 0.08, 'lowpass');
  }

  /** The bubble shatters: a burst of noise and a scatter of pings. */
  shatter(): void {
    this.noise(0.35, 5200, 0.34, 'highpass', 2400);
    this.tone(180, 55, 0.3, 'triangle', 0.24);
    for (let i = 0; i < 8; i++) {
      const f = 1800 + Math.random() * 5000;
      this.tone(f, f * 0.7, 0.12 + Math.random() * 0.2, 'sine', 0.045, Math.random() * 0.22, 0.5);
    }
  }

  /** One heartbeat (lub-dub) for the last seconds of a call. */
  heartbeat(): void {
    this.tone(70, 42, 0.14, 'sine', 0.42, 0, 0);
    this.tone(62, 40, 0.16, 'sine', 0.34, 0.17, 0);
  }

  /** The Memory rises. The higher the rarity, the longer and fuller the chime. */
  reveal(rarity: number): void {
    const profile = REVEAL[Math.min(rarity, REVEAL.length - 1)];
    profile.notes.forEach((semi, i) => {
      const f = 880 * Math.pow(2, semi / 12);
      this.tone(f, f, 0.9 + rarity * 0.35, 'sine', 0.09, i * 0.09, 0.7);
    });
    if (rarity >= 2) this.tone(110, 70, 1.2, 'sine', 0.2, 0, 0.2);
    if (rarity >= 3) this.noise(1.2, 1500, 0.07, 'bandpass', 7000);
  }
}
