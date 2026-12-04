import { describe, expect, it } from 'vitest';
import { CINE, CinematicDirector } from '../src/core/cinematics';

function run(d: CinematicDirector, seconds: number, step = 1 / 60): void {
  for (let t = 0; t < seconds; t += step) d.update(step);
}

describe('CinematicDirector (K4 to K8)', () => {
  it('plays each summit once per run, and again after a reset', () => {
    const d = new CinematicDirector();
    expect(d.onSummit('ember-peak', 'EMBER PEAK', 62, -12)?.kind).toBe('summit');
    run(d, CINE.summitDur + 0.1);
    expect(d.active).toBeNull();
    expect(d.onSummit('ember-peak', 'EMBER PEAK', 62, -12)).toBeNull();
    expect(d.onSummit('dome-watch', 'DOME WATCH', -52, -28)).not.toBeNull();
    d.reset();
    expect(d.onSummit('ember-peak', 'EMBER PEAK', 62, -12)).not.toBeNull();
  });

  it('a long shot needs range or drop, slows time, then lets go', () => {
    const d = new CinematicDirector();
    expect(d.onSniperKill(12, 2, 0, 0)).toBeNull();
    const m = d.onSniperKill(41, 2, 0, 0);
    expect(m?.title).toBe('LONG SHOT');
    expect(m?.sub).toBe('41 M');
    run(d, CINE.longShotDur * 0.3);
    expect(d.timeScale()).toBeCloseTo(CINE.longShotScale, 5);
    expect(d.letterbox()).toBeGreaterThan(0.9);
    run(d, CINE.longShotDur);
    expect(d.timeScale()).toBe(1);
    expect(d.letterbox()).toBe(0);
  });

  it('a drop alone earns a long shot, with the drop in the callout', () => {
    const d = new CinematicDirector();
    expect(d.onSniperKill(18, 20.4, 0, 0)?.sub).toBe('18 M · 20 M DROP');
  });

  it('long shots have a cooldown so a streak does not crawl', () => {
    const d = new CinematicDirector();
    expect(d.onSniperKill(40, 0, 0, 0)).not.toBeNull();
    run(d, CINE.longShotDur + 0.2);
    expect(d.onSniperKill(40, 0, 0, 0)).toBeNull();
    run(d, CINE.longShotCooldown);
    expect(d.onSniperKill(40, 0, 0, 0)).not.toBeNull();
  });

  it('a dive starts only from real height and ends with the glide', () => {
    const d = new CinematicDirector();
    expect(d.onGlideStart(4, 0, 0)).toBeNull();
    expect(d.onGlideStart(20, 0, 0)?.kind).toBe('dive');
    run(d, 1);
    expect(d.camera().fov).toBeGreaterThan(5);
    d.onGlideEnd();
    expect(d.active).toBeNull();
    expect(d.camera()).toEqual({ orbit: 0, zoom: 1, fov: 0, punch: 0 });
  });

  it('a splash needs the pool and a real fall', () => {
    const d = new CinematicDirector();
    expect(d.onLand(false, 10, 0, 0)).toBeNull();
    expect(d.onLand(true, 1, 0, 0)).toBeNull();
    expect(d.onLand(true, 9, 0, 0)?.kind).toBe('splash');
    expect(d.timeScale()).toBeLessThan(1);
  });

  it('higher-priority moments interrupt lower ones, not the reverse', () => {
    const d = new CinematicDirector();
    d.onGlideStart(20, 0, 0);
    expect(d.onSummit('ember-peak', 'EMBER PEAK', 0, 0)?.kind).toBe('summit');
    expect(d.onGlideStart(20, 0, 0)).toBeNull();
    expect(d.onSniperKill(50, 0, 0, 0)?.kind).toBe('longShot');
    // the interrupted summit was already shown, so it does not replay
    expect(d.onSummit('ember-peak', 'EMBER PEAK', 0, 0)).toBeNull();
  });

  it('reduced motion keeps the callouts but never moves the camera or the clock', () => {
    const d = new CinematicDirector(true);
    expect(d.onSniperKill(60, 0, 0, 0)?.title).toBe('LONG SHOT');
    for (let i = 0; i < 60; i++) {
      d.update(1 / 60);
      expect(d.timeScale()).toBe(1);
      expect(d.camera()).toEqual({ orbit: 0, zoom: 1, fov: 0, punch: 0 });
    }
  });

  it('ignores bad time steps', () => {
    const d = new CinematicDirector();
    d.onSniperKill(60, 0, 0, 0);
    d.update(Number.NaN);
    d.update(-1);
    expect(d.active?.t).toBe(0);
  });
});
