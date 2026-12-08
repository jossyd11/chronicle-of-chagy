import type { WeaponId } from '../core/weapons';
import { ECHO_DELAY } from '../core/echoEvents';
import { WaterAudio } from './waterAudio';

type Ctx = AudioContext;

/**
 * Fully procedural sound. Nothing is sampled, so there is nothing to license.
 * Every sound effect is also sent through a 0.5 s feedback delay: the world echoes
 * you at the same lag as your shadow.
 */
export class AudioEngine {
  private ctx: Ctx | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private echoSend!: GainNode;
  private noiseBuf!: AudioBuffer;
  private droneFilter!: BiquadFilterNode;
  private droneOscs: OscillatorNode[] = [];
  private dissonance!: GainNode;
  private riftFilter!: BiquadFilterNode;
  private riftAmount = 0;
  private nextSwell = 0;
  private nextBeat = 0;
  private nextNote = 0;
  private stage = 0;
  private lowHp = false;
  muted = false;
  /** 0..1: how open the ground is around the player. Gunfire echoes across the savanna. */
  openness = 0.5;
  private engineOsc: OscillatorNode[] = [];
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private station = 0;
  private radioNext = 0;
  private radioStep = 0;
  private duckUntil = 0;
  private waterAudio: WaterAudio | null = null;

  /** Silences everything while the app is in the background; `unlock()` (from a gesture) resumes. */
  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    const comp = ctx.createDynamicsCompressor();
    // inside a time rift the whole mix goes underwater
    this.riftFilter = ctx.createBiquadFilter();
    this.riftFilter.type = 'lowpass';
    this.riftFilter.frequency.value = 20000;
    this.riftFilter.Q.value = 0.8;
    this.master.connect(comp).connect(this.riftFilter).connect(ctx.destination);

    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.8;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = 0.5;
    this.music.connect(this.master);

    // The echo bus: 0.5 s delay with feedback and a darkening filter.
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = ECHO_DELAY;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 1800;
    this.echoSend = ctx.createGain();
    this.echoSend.gain.value = 1;
    this.echoSend.connect(delay);
    delay.connect(damp).connect(fb).connect(delay);
    const wet = ctx.createGain();
    wet.gain.value = 0.38;
    damp.connect(wet).connect(this.master);

    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this.startDrone();
    this.nextBeat = ctx.currentTime + 1;
    this.nextNote = ctx.currentTime + 2;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }

  private startDrone(): void {
    const ctx = this.ctx!;
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 220;
    this.droneFilter.Q.value = 4;
    const g = ctx.createGain();
    g.gain.value = 0.22;
    this.droneFilter.connect(g).connect(this.music);
    for (const [f, type, detune] of [[55, 'sawtooth', -7], [55, 'sawtooth', 7], [82.4, 'triangle', 0]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = detune;
      o.connect(this.droneFilter);
      o.start();
      this.droneOscs.push(o);
    }
    // slow breathing of the filter
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lg = ctx.createGain();
    lg.gain.value = 90;
    lfo.connect(lg).connect(this.droneFilter.frequency);
    lfo.start();
    // dissonant tritone that fades in with debt
    this.dissonance = ctx.createGain();
    this.dissonance.gain.value = 0;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 77.8;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    o.connect(f).connect(this.dissonance).connect(this.music);
    o.start();
  }

  /** Call every frame. Drives the generative score from Time Debt. */
  update(stage: number, lowHp: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.stage = stage;
    this.lowHp = lowHp;
    this.updateRadio();
    this.droneFilter.frequency.setTargetAtTime(220 + stage * 260, ctx.currentTime, 0.4);
    this.dissonance.gain.setTargetAtTime([0, 0.02, 0.08, 0.16][stage], ctx.currentTime, 0.5);
    for (const [i, o] of this.droneOscs.entries()) o.detune.setTargetAtTime((i === 0 ? -7 : i === 1 ? 7 : 0) * (1 + stage * 2.5) - this.riftAmount * 700, ctx.currentTime, 0.4);
    this.riftFilter.frequency.setTargetAtTime(600 + 19400 * Math.pow(1 - this.riftAmount, 2), ctx.currentTime, 0.12);
    if (this.riftAmount > 0.5 && ctx.currentTime > this.nextSwell) {
      this.swell();
      this.nextSwell = ctx.currentTime + 1.3;
    }

    // pulse: slow at rest, a heartbeat when debt is high or HP is low
    const interval = lowHp ? 0.55 : [1.6, 1.3, 0.95, 0.65][stage];
    while (this.nextBeat < ctx.currentTime + 0.1) {
      this.thump(this.nextBeat, lowHp || stage >= 2 ? 0.5 : 0.28);
      this.nextBeat += interval;
    }
    // sparse minor-pentatonic notes, detuned further as debt rises
    while (this.nextNote < ctx.currentTime + 0.1) {
      const scale = [0, 3, 5, 7, 10, 12, 15];
      const n = scale[Math.floor(Math.random() * scale.length)];
      const wob = stage >= 2 ? (Math.random() - 0.5) * 0.9 * stage : 0;
      this.note(this.nextNote, 220 * Math.pow(2, (n + wob) / 12), 0.05 + 0.02 * stage);
      this.nextNote += 1.4 + Math.random() * (3.5 - stage * 0.8);
    }
  }

  private thump(at: number, vol: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(90, at);
    o.frequency.exponentialRampToValueAtTime(34, at + 0.18);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
    o.connect(g).connect(this.music);
    o.start(at);
    o.stop(at + 0.3);
  }

  private note(at: number, freq: number, vol: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, at + 2.2);
    o.connect(g);
    g.connect(this.music);
    g.connect(this.echoSend);
    o.start(at);
    o.stop(at + 2.3);
  }

  // ---------- SFX helpers ----------
  private tone(freq: number, end: number, dur: number, type: OscillatorType, vol: number, echo = 0.5, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(end, 1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g);
    g.connect(this.sfx);
    if (echo > 0) {
      const e = ctx.createGain();
      e.gain.value = echo;
      g.connect(e).connect(this.echoSend);
    }
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = 'bandpass', sweepTo?: number, echo = 0.3, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    if (echo > 0) {
      const e = ctx.createGain();
      e.gain.value = echo;
      g.connect(e).connect(this.echoSend);
    }
    s.start(t, Math.random());
    s.stop(t + dur + 0.02);
  }

  shoot(id: WeaponId, echo: boolean): void {
    if (!echo && this.ctx) {
      // layered gunfire: a sharp crack on top, a body thump under it, and a tail that rolls off
      // across open ground (a long, late echo) or slaps back between buildings (a short one)
      const big = id === 'scatter' || id === 'lance';
      this.noise(0.05, 4200, 0.9, id === 'laser' ? 0.02 : 0.1, 'highpass', undefined, 0);
      if (id !== 'laser') this.tone(big ? 70 : 110, 38, big ? 0.22 : 0.12, 'sine', big ? 0.34 : 0.2, 0);
      if (id !== 'laser') {
        this.noise(0.7, 520, 0.6, 0.05 * this.openness, 'lowpass', 110, 0, 0.32 + 0.3 * this.openness);
        this.noise(0.2, 1500, 0.8, 0.04 * (1 - this.openness), 'bandpass', undefined, 0, 0.1);
      }
    }
    const v = echo ? 0.5 : 1;
    const detune = echo ? 0.5 : 1; // echoes sound an octave-ish lower and hollow
    switch (id) {
      case 'pistol': this.tone(880 * detune, 180 * detune, 0.13, 'square', 0.1 * v, echo ? 0.2 : 0.5); break;
      case 'scatter': this.noise(0.2, 1400 * detune, 0.8, 0.28 * v); this.tone(150 * detune, 50, 0.18, 'sawtooth', 0.14 * v); break;
      case 'lance': this.tone(300 * detune, 1600 * detune, 0.35, 'sawtooth', 0.11 * v); this.tone(90, 40, 0.4, 'sine', 0.3 * v); break;
      case 'laser': this.tone(1500 * detune, 1100 * detune, 0.07, 'sawtooth', 0.035 * v, 0.2); break;
      case 'hammer': this.tone(90 * detune, 30, 0.4, 'sine', 0.3 * v, 0.1); this.noise(0.3, 260, 0.6, 0.22 * v, 'lowpass', 90); break;
      case 'seeker': this.tone(240 * detune, 520 * detune, 0.3, 'sine', 0.12 * v, 0.3); this.noise(0.15, 2200 * detune, 0.9, 0.06 * v); break;
      // a hard crack, a rail whine and a long rolling tail that carries across the valley
      case 'sniper': this.noise(0.09, 3600 * detune, 1.1, 0.34 * v, 'highpass'); this.tone(1900 * detune, 260 * detune, 0.22, 'sawtooth', 0.08 * v, 0.4); this.noise(1.4, 380, 0.6, 0.16 * v, 'lowpass', 70, 0.4, 0.04); break;
    }
  }

  echoPing(): void { this.tone(1320, 660, 0.35, 'sine', 0.07, 0.8); }
  hit(): void { this.noise(0.06, 2400, 1.2, 0.12, 'bandpass', undefined, 0.1); }
  kill(): void { this.tone(220, 40, 0.28, 'sawtooth', 0.14); this.noise(0.25, 900, 0.7, 0.16, 'lowpass', 150); }
  hurt(): void { this.tone(140, 45, 0.3, 'sawtooth', 0.28, 0.2); this.noise(0.25, 500, 0.5, 0.22, 'lowpass'); }
  dash(): void { this.noise(0.22, 600, 1.5, 0.2, 'bandpass', 3200, 0.5); }
  pickup(): void { this.tone(660, 1320, 0.15, 'sine', 0.12); this.tone(990, 1980, 0.2, 'sine', 0.08, 0.5, 0.06); }
  spawn(): void { this.tone(120, 400, 0.4, 'sine', 0.05, 0.3); }
  telegraph(): void { this.tone(220, 330, 0.5, 'triangle', 0.07, 0.2); }
  /**
   * Thunder `delay` seconds from now. Near strikes crack and boom, far ones are a low, long rumble:
   * the high end dies with distance, the tail lengthens.
   */
  thunder(distance: number, delay: number): void {
    const near = 1 / (1 + distance / 55);
    this.noise(2.2 + distance / 55, 420 / (1 + distance / 160), 0.6, 0.12 + 0.5 * near, 'lowpass', 55, 0.5, delay);
    if (distance < 70) this.noise(0.14, 3200, 0.9, 0.32 * near, 'highpass', undefined, 0.1, delay);
  }

  /** A low tornado roar, called every second or so while one is close. `near` is 0..1. */
  rumble(near: number): void {
    this.noise(1.3, 160, 0.8, 0.05 + 0.32 * near, 'lowpass', 90, 0.4);
  }

  slam(): void { this.tone(80, 28, 0.5, 'sine', 0.5, 0.3); this.noise(0.4, 300, 0.5, 0.3, 'lowpass', 60); }
  melee(): void { this.noise(0.1, 2600, 1.3, 0.16, 'highpass', undefined, 0.05); this.tone(180, 70, 0.1, 'triangle', 0.14); }
  jumpUp(): void { this.tone(260, 640, 0.14, 'sine', 0.09, 0.1); }
  land(): void { this.tone(140, 70, 0.12, 'sine', 0.12, 0.18); this.noise(0.1, 520, 0.9, 0.12, 'lowpass', undefined, 0.03); }

  materialize(id: WeaponId): void {
    const base = { pistol: 520, scatter: 380, lance: 260, laser: 700, hammer: 180, seeker: 440, sniper: 330 }[id];
    this.tone(base, base * 3.2, 0.32, 'sine', 0.13, 0.7);
    this.tone(base * 1.5, base * 5, 0.28, 'triangle', 0.06, 0.5, 0.05);
    this.noise(0.3, 1200, 2, 0.08, 'bandpass', 5000);
  }

  /** 0..1: how deep inside a time rift the player is. */
  setRift(v: number): void {
    this.riftAmount = v;
  }

  /** A rift tears open: a rising, glassy chord over a reversed-sounding hiss. */
  riftOpen(): void {
    this.tone(110, 330, 0.9, 'sine', 0.08, 0.6);
    this.tone(165, 660, 0.8, 'triangle', 0.035, 0.6, 0.06);
    this.noise(0.7, 300, 1.8, 0.05, 'bandpass', 3200, 0.5);
  }

  /** A rift collapses: a falling tone and a soft low thump as the air rushes in. */
  riftCollapse(): void {
    this.tone(520, 70, 0.45, 'sine', 0.07, 0.5);
    this.noise(0.35, 2400, 1.2, 0.05, 'bandpass', 180, 0.3);
    this.tone(70, 40, 0.3, 'sine', 0.1, 0.2, 0.32);
  }

  private hum: { g: GainNode; pan: StereoPannerNode; f: BiquadFilterNode } | null = null;

  /**
   * The nearest rift's hum: two detuned low tones and a breathing band of noise, built once and
   * left running at zero. `level` 0..1 (the game fades it with distance), `pan` -1..1.
   */
  riftHum(level: number, pan: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.hum) {
      if (level <= 0.001) return;
      const pn = ctx.createStereoPanner();
      pn.connect(this.sfx);
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(pn);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 500;
      f.connect(g);
      for (const [hz, v] of [[55, 0.5], [82.6, 0.3], [110.4, 0.12]] as const) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = hz;
        const og = ctx.createGain();
        og.gain.value = v;
        o.connect(og).connect(f);
        o.start();
      }
      const s = ctx.createBufferSource();
      s.buffer = this.noiseBuf;
      s.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 420;
      bp.Q.value = 3;
      const ng = ctx.createGain();
      ng.gain.value = 0.25;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.35;
      const lg = ctx.createGain();
      lg.gain.value = 0.18;
      lfo.connect(lg).connect(ng.gain);
      lfo.start();
      s.connect(bp).connect(ng).connect(f);
      s.start();
      this.hum = { g, pan: pn, f };
    }
    const t = ctx.currentTime;
    const l = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0));
    this.hum.g.gain.setTargetAtTime(l * 0.16, t, 0.25);
    this.hum.f.frequency.setTargetAtTime(300 + l * 700, t, 0.3);
    this.hum.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, Number.isFinite(pan) ? pan : 0)), t, 0.2);
  }

  /** A reversed-sounding swell: noise that grows and is cut off, as if time ran backwards. */
  private swell(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(260, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + 0.9);
    f.Q.value = 2.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.88);
    g.gain.linearRampToValueAtTime(0, t + 0.92);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random());
    s.stop(t + 1);
  }

  /** Glass bursting: a crack of noise and a scatter of high pings. */
  glassBreak(): void {
    this.noise(0.35, 5200, 0.7, 0.32, 'highpass', 2400, 0.4);
    this.tone(180, 55, 0.3, 'triangle', 0.25, 0.3);
    for (let i = 0; i < 9; i++) {
      const f = 1800 + Math.random() * 5200;
      this.tone(f, f * 0.7, 0.12 + Math.random() * 0.2, 'sine', 0.05, 0.6, Math.random() * 0.25);
    }
  }

  /** Glass stitching itself together. */
  glassChime(): void {
    [0, 4, 7, 12, 16].forEach((st, i) => this.tone(880 * Math.pow(2, st / 12), 880 * Math.pow(2, st / 12), 0.9, 'sine', 0.08, 0.8, i * 0.09));
    this.noise(0.4, 3000, 2, 0.05, 'bandpass', 7000, 0.5);
  }

  /** The swarm of light: a rising shimmer. */
  swarmShimmer(): void {
    this.tone(500, 3600, 0.5, 'sine', 0.07, 0.7);
    this.noise(0.5, 1500, 3, 0.07, 'bandpass', 7000, 0.5);
  }

  /** ...that resolves in a crisp click. */
  weaponClick(): void {
    this.tone(2200, 900, 0.05, 'square', 0.12, 0.2);
    this.tone(120, 70, 0.08, 'sine', 0.2, 0.1);
  }

  /** The Mend Dome breathes out across the city. */
  domePulse(): void {
    this.tone(90, 40, 1.8, 'sine', 0.4, 0.8);
    [0, 7, 12, 16, 19].forEach((st, i) => this.tone(330 * Math.pow(2, st / 12), 330 * Math.pow(2, st / 12), 1.6, 'triangle', 0.07, 0.8, 0.1 + i * 0.12));
    this.noise(1.2, 800, 1, 0.1, 'bandpass', 5000, 0.7);
  }

  pizza(): void {
    [0, 4, 7, 12, 7, 12, 16].forEach((st, i) => this.tone(523 * Math.pow(2, st / 12), 523 * Math.pow(2, st / 12), 0.2, 'square', 0.06, 0.3, i * 0.07));
  }

  /** Finishing blow. */
  finisher(): void {
    this.tone(110, 36, 0.4, 'sine', 0.4, 0.5);
    this.noise(0.25, 1200, 0.8, 0.14, 'lowpass', 120, 0.4);
  }

  /** Rising arpeggio, different for each power-up. */
  powerUp(id: string): void {
    const root = { echo: 440, dilation: 196, overclock: 330, aegis: 262, slipstream: 392, nova: 147 }[id] ?? 330;
    const steps = id === 'dilation' ? [0, 7, 12, 19] : id === 'nova' ? [0, 12, 7, 19] : [0, 4, 7, 12, 16];
    steps.forEach((st, i) => this.tone(root * Math.pow(2, st / 12), root * Math.pow(2, st / 12), 0.5, id === 'overclock' ? 'square' : 'triangle', 0.09, 0.7, i * 0.06));
    this.noise(0.35, 800, 1.5, 0.08, 'bandpass', 6000, 0.4);
  }

  powerDown(): void {
    this.tone(660, 110, 0.5, 'sine', 0.1, 0.6);
  }

  /** Aegis absorbed a hit. */
  shieldHit(): void {
    this.tone(1200, 300, 0.18, 'triangle', 0.12, 0.5);
    this.noise(0.12, 3000, 2, 0.1, 'bandpass', 800, 0.3);
  }

  nova(): void {
    this.tone(70, 24, 0.9, 'sawtooth', 0.45, 0.6);
    this.tone(300, 2400, 0.6, 'sine', 0.14, 0.7);
    this.noise(0.8, 5000, 0.6, 0.3, 'lowpass', 120, 0.6);
  }

  /** Dash through danger. */
  phase(): void {
    this.tone(1800, 600, 0.22, 'sine', 0.12, 0.8);
    this.tone(2400, 900, 0.25, 'sine', 0.07, 0.8, 0.04);
  }

  /** Streak milestone; pitch climbs with the streak. */
  flowTick(n: number): void {
    const f = 440 * Math.pow(2, Math.min(n, 18) / 12);
    this.tone(f, f * 1.5, 0.12, 'triangle', 0.07, 0.4);
  }

  empty(): void { this.tone(180, 90, 0.08, 'square', 0.05, 0); }

  waveStart(boss: boolean): void {
    if (boss) {
      this.tone(55, 38, 1.8, 'sawtooth', 0.35, 0.6);
      this.tone(58, 40, 1.8, 'sawtooth', 0.3, 0.6);
    } else {
      this.tone(110, 220, 0.9, 'sawtooth', 0.14, 0.7);
      this.tone(165, 330, 0.9, 'triangle', 0.1, 0.7);
    }
  }

  waveClear(): void {
    [0, 4, 7, 12].forEach((s, i) => this.tone(330 * Math.pow(2, s / 12), 330 * Math.pow(2, s / 12), 0.9, 'triangle', 0.1, 0.7, i * 0.1));
  }

  backlash(): void {
    this.tone(60, 20, 1.6, 'sawtooth', 0.55, 0.7);
    this.noise(1.2, 4000, 0.5, 0.4, 'lowpass', 80, 0.7);
    this.tone(1200, 100, 0.9, 'square', 0.12, 0.7);
  }

  bossPhase(): void {
    this.tone(70, 25, 1.4, 'sawtooth', 0.4, 0.7);
    this.noise(1, 2000, 0.6, 0.25, 'bandpass', 150, 0.6);
  }

  win(): void {
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone(262 * Math.pow(2, s / 12), 262 * Math.pow(2, s / 12), 1.6, 'triangle', 0.12, 0.7, i * 0.18));
  }

  lose(): void {
    this.tone(220, 30, 2.2, 'sawtooth', 0.3, 0.8);
    this.tone(233, 31, 2.2, 'sawtooth', 0.25, 0.8);
  }

  /** A breathy, formant-like voice from filtered noise. */
  whisper(intensity: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const g = ctx.createGain();
    const dur = 1.1 + Math.random() * 0.8;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.1 + 0.12 * intensity, t + dur * 0.4);
    g.gain.linearRampToValueAtTime(0, t + dur);
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 2 - 1;
    for (const [f, q] of [[700, 9], [1800, 12], [2900, 14]] as const) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f * (0.8 + Math.random() * 0.4), t);
      bp.frequency.linearRampToValueAtTime(f * (0.7 + Math.random() * 0.6), t + dur);
      bp.Q.value = q;
      s.connect(bp).connect(g);
    }
    g.connect(pan).connect(this.sfx);
    const e = ctx.createGain();
    e.gain.value = 0.6;
    g.connect(e).connect(this.echoSend);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  get currentStage(): number { return this.stage; }
  get isLowHp(): boolean { return this.lowHp; }

  // ---------- the open world ----------

  /** Briefly pull the music down under a big sound, then let it breathe back. */
  duck(depth = 0.45, secs = 0.6): void {
    const ctx = this.ctx;
    if (!ctx || ctx.currentTime < this.duckUntil - secs * 0.5) return;
    this.duckUntil = ctx.currentTime + secs;
    this.music.gain.cancelScheduledValues(ctx.currentTime);
    this.music.gain.setTargetAtTime(0.5 * (1 - depth), ctx.currentTime, 0.02);
    this.music.gain.setTargetAtTime(0.5, ctx.currentTime + secs * 0.6, 0.35);
  }

  /** The hover-buggy's engine: a whine that climbs with speed, with a growl under it. */
  engine(on: boolean, speed01: number, boost: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.engineGain) {
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 600;
      this.engineFilter.connect(this.engineGain).connect(this.sfx);
      for (const [f, t] of [[48, 'sawtooth'], [96, 'square'], [190, 'triangle']] as const) {
        const o = ctx.createOscillator();
        o.type = t;
        o.frequency.value = f;
        o.connect(this.engineFilter);
        o.start();
        this.engineOsc.push(o);
      }
    }
    const t = ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(on ? 0.1 + 0.08 * speed01 : 0, t, 0.12);
    const k = 1 + speed01 * 2.4 + (boost ? 0.5 : 0);
    this.engineOsc.forEach((o, i) => o.frequency.setTargetAtTime([48, 96, 190][i] * k, t, 0.08));
    this.engineFilter!.frequency.setTargetAtTime(500 + speed01 * 2600, t, 0.1);
  }

  crash(power: number): void {
    this.noise(0.3, 900, 0.7, 0.12 + 0.2 * power, 'lowpass', 120, 0.2);
    this.tone(120, 40, 0.28, 'square', 0.18 * power, 0.2);
    this.duck(0.35, 0.5);
  }

  /** Rain hiss and wind, scaled by the weather where the player stands. */
  weather(rain: number, dust: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.rainGain) {
      const mk = (type: BiquadFilterType, f: number, q: number): { g: GainNode; flt: BiquadFilterNode } => {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        src.loop = true;
        const flt = ctx.createBiquadFilter();
        flt.type = type;
        flt.frequency.value = f;
        flt.Q.value = q;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(flt).connect(g).connect(this.sfx);
        src.start();
        return { g, flt };
      };
      this.rainGain = mk('highpass', 3200, 0.5).g;
      const w = mk('bandpass', 420, 0.8);
      this.windGain = w.g;
      this.windFilter = w.flt;
    }
    const t = ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(rain * 0.1, t, 0.4);
    this.windGain!.gain.setTargetAtTime(dust * 0.16 + 0.015, t, 0.5);
    this.windFilter!.frequency.setTargetAtTime(300 + dust * 500 + Math.sin(t * 0.4) * 60, t, 0.5);
  }

  private ensureWater(): WaterAudio | null {
    if (!this.ctx) return null;
    this.waterAudio ??= new WaterAudio(this.ctx, this.sfx, this.noiseBuf, this.echoSend);
    return this.waterAudio;
  }

  /** Waterfall roar (gain 0..1, pan -1..1, low-pass Hz) and wading speed (m/s, 0 when dry). */
  water(gain: number, pan: number, lowpass: number, wadeSpeed: number): void {
    // silence never needs the graph built
    if (!this.waterAudio && gain <= 0 && wadeSpeed <= 0) return;
    this.ensureWater()?.update(gain, pan, lowpass, wadeSpeed);
  }

  /** A splash in the water; size 0..1 (a small kick while wading up to a high dive). */
  splash(size: number): void {
    this.ensureWater()?.splash(size);
  }

  /** 0 off, 1 afrobeat, 2 synthwave, 3 lore broadcast. */
  setStation(n: number): void {
    this.station = n;
    this.radioStep = 0;
    if (this.ctx) this.radioNext = this.ctx.currentTime + 0.05;
    if (n > 0) this.noise(0.25, 2400, 0.6, 0.08, 'bandpass', 400, 0);
  }

  /** Schedule the radio a little ahead of the clock. Call every frame. */
  updateRadio(): void {
    const ctx = this.ctx;
    if (!ctx || this.station === 0) return;
    const n = this.station;
    const spb = 60 / (n === 1 ? 104 : n === 2 ? 98 : 70) / 4; // seconds per sixteenth
    while (this.radioNext < ctx.currentTime + 0.12) {
      const i = this.radioStep % 16;
      const bar = Math.floor(this.radioStep / 16) % 4;
      const at = this.radioNext;
      const vol = 0.5;
      if (n === 1) {
        // afrobeat: syncopated kick, shaker on every step, a bright pentatonic marimba line
        if ([0, 6, 10].includes(i)) this.sched(at, 120, 45, 0.16, 'sine', vol * 0.9, 0);
        if (i % 2 === 0) this.schedNoise(at, 0.04, 7000, 0.03 + (i % 4 === 0 ? 0.015 : 0));
        if ([4, 12].includes(i)) this.schedNoise(at, 0.08, 1800, 0.07);
        const marimba = [0, 3, 5, 7, 10, 12, 10, 7, 5, 3, 7, 5, 3, 0, 3, 5];
        if (i % 2 === 0 || i % 5 === 0) this.sched(at, 330 * Math.pow(2, (marimba[(i + bar * 3) % 16] + (bar === 3 ? 2 : 0)) / 12), 0, 0.28, 'triangle', vol * 0.16, 0.25);
      } else if (n === 2) {
        // synthwave: pulsing bass, a bright saw arpeggio, a steady gated snare
        const roots = [41.2, 41.2, 55, 49];
        if (i % 2 === 0) this.sched(at, roots[bar] * 2, 0, 0.2, 'sawtooth', vol * 0.16, 0);
        if (i % 4 === 0) this.sched(at, 70, 40, 0.14, 'sine', vol * 0.8, 0);
        if (i === 4 || i === 12) this.schedNoise(at, 0.16, 2200, 0.1);
        const arp = [0, 7, 12, 16, 19, 16, 12, 7];
        this.sched(at, 220 * Math.pow(2, (arp[i % 8] + [0, 0, 5, 3][bar]) / 12), 0, 0.12, 'sawtooth', vol * 0.07, 0.4);
      } else {
        // lore broadcast: static, a slow carrier tone and coded beeps between the words
        if (i % 4 === 0) this.schedNoise(at, 0.12, 3000, 0.035);
        if (i === 0 && bar % 2 === 0) this.sched(at, 440, 0, 0.5, 'sine', vol * 0.05, 0.3);
        if ([3, 7].includes(i) && bar === 1) this.sched(at, 1760, 1760, 0.05, 'square', vol * 0.04, 0);
      }
      this.radioNext += spb;
      this.radioStep++;
    }
  }

  private sched(at: number, f0: number, f1: number, dur: number, type: OscillatorType, vol: number, echo: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    if (f1 > 0) o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0005, at + dur);
    o.connect(g).connect(this.music);
    if (echo > 0) { const e = ctx.createGain(); e.gain.value = echo; g.connect(e).connect(this.echoSend); }
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private schedNoise(at: number, dur: number, freq: number, vol: number): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = freq * 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0005, at + dur);
    s.connect(f).connect(g).connect(this.music);
    s.start(at, Math.random());
    s.stop(at + dur + 0.02);
  }

  /** A gunship passing overhead: a low rotor throb and a rising roar. */
  gunship(): void {
    this.noise(5.5, 120, 0.8, 0.28, 'lowpass', 420, 0.4);
    for (let i = 0; i < 14; i++) this.tone(58, 40, 0.3, 'sawtooth', 0.14, 0.3, i * 0.38);
  }

  sparkCrunch(): void { this.noise(0.12, 3000, 1, 0.1, 'bandpass', 800, 0.1); }
  cache(r: number): void { this.tone(500 + r * 220, 1000 + r * 440, 0.25, 'sine', 0.13); this.tone(900 + r * 300, 1800 + r * 600, 0.3, 'triangle', 0.07, 0.5, 0.08); }
  scrub(): void { this.tone(900, 120, 0.7, 'sawtooth', 0.12, 0.6); this.noise(0.7, 400, 1.5, 0.12, 'bandpass', 3000); }
  enterVehicle(): void { this.tone(180, 420, 0.25, 'square', 0.08); this.noise(0.15, 1200, 1, 0.08); }
}
