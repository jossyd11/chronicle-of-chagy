import { afterEach, describe, expect, it, vi } from 'vitest';
import { BubbleAudio, gameSoundMuted } from '../src/audio/bubbleAudio';
import { persist, usePersistBackend, type PersistBackend } from '../src/game/persist';

// the node test environment has no localStorage: give the game's storage a memory backend
const data = new Map<string, string>();
const memory: PersistBackend = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
usePersistBackend(memory);

/** A fake Web Audio graph that counts the sources it is asked to make. */
function fakeAudio(): { counts: { oscillators: number; noises: number }; install: () => void } {
  const counts = { oscillators: 0, noises: 0 };
  const param = () => ({ value: 0, setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined });
  const node = (): Record<string, unknown> => {
    const n: Record<string, unknown> = { gain: param(), frequency: param(), delayTime: param(), Q: param(), connect: (to: unknown) => to ?? n, start: () => undefined, stop: () => undefined };
    return n;
  };
  class FakeContext {
    state = 'running';
    currentTime = 0;
    sampleRate = 100;
    destination = node();
    createGain = node;
    createDelay = node;
    createBiquadFilter = node;
    createOscillator = () => (counts.oscillators++, node());
    createBufferSource = () => (counts.noises++, node());
    createBuffer = () => ({ getChannelData: () => new Float32Array(100) });
    resume = () => Promise.resolve();
  }
  return { counts, install: () => vi.stubGlobal('window', { AudioContext: FakeContext }) };
}

const playAll = (audio: BubbleAudio): void => {
  audio.unlock();
  audio.charge(0.5);
  audio.crack(2);
  audio.freeze();
  audio.shatter();
  for (let rarity = 0; rarity < 4; rarity++) audio.reveal(rarity);
};

afterEach(() => {
  vi.unstubAllGlobals();
  persist.removeItem('chagy.muted');
});

describe('bubble audio follows the game sound setting', () => {
  it("reads the game's saved flag", () => {
    expect(gameSoundMuted()).toBe(false);
    persist.setItem('chagy.muted', '1');
    expect(gameSoundMuted()).toBe(true);
    persist.setItem('chagy.muted', '0');
    expect(gameSoundMuted()).toBe(false);
  });

  it('makes no sound while the game is muted', () => {
    const fake = fakeAudio();
    fake.install();
    persist.setItem('chagy.muted', '1');
    playAll(new BubbleAudio());
    expect(fake.counts).toEqual({ oscillators: 0, noises: 0 });
  });

  it('makes sound when the game is not muted, and notices a change at once', () => {
    const fake = fakeAudio();
    fake.install();
    const audio = new BubbleAudio();
    playAll(audio);
    const loud = { ...fake.counts };
    expect(loud.oscillators).toBeGreaterThan(20);
    expect(loud.noises).toBeGreaterThan(2);
    persist.setItem('chagy.muted', '1');
    playAll(audio);
    expect(fake.counts).toEqual(loud);
  });

  it('plays a longer chime for a higher rarity', () => {
    const count = (rarity: number): number => {
      const fake = fakeAudio();
      fake.install();
      const audio = new BubbleAudio();
      audio.unlock();
      audio.reveal(rarity);
      return fake.counts.oscillators;
    };
    expect(count(1)).toBeGreaterThan(count(0));
    expect(count(2)).toBeGreaterThan(count(1));
    expect(count(3)).toBeGreaterThan(count(2));
  });

  it('is silent before the first gesture', () => {
    const fake = fakeAudio();
    fake.install();
    const audio = new BubbleAudio();
    audio.charge(0.5);
    audio.reveal(3);
    expect(fake.counts).toEqual({ oscillators: 0, noises: 0 });
  });
});
