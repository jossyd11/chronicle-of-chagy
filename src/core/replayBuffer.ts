import { lerp, lerpAngle } from './math';

/** What the Echo Shadow needs to reproduce the player's body at a past instant. */
export interface Pose {
  x: number;
  z: number;
  facing: number;
  speed: number;
  dashing: boolean;
}

interface Sample {
  t: number;
  pose: Pose;
}

/**
 * Time-stamped ring of player poses. The Echo Shadow reads it with `readDelayed(0.5)`.
 * Reads between samples are interpolated; reads older than the retained window clamp to
 * the oldest sample, reads newer than the latest clamp to the latest.
 */
export class ReplayBuffer {
  private samples: Sample[] = [];

  constructor(
    public readonly capacitySeconds = 2.5,
    public readonly maxSamples = 600,
  ) {}

  get size(): number {
    return this.samples.length;
  }

  get latestTime(): number {
    return this.samples.length ? this.samples[this.samples.length - 1].t : 0;
  }

  get oldestTime(): number {
    return this.samples.length ? this.samples[0].t : 0;
  }

  /** Record a pose. Timestamps must not go backwards; an equal timestamp overwrites. */
  push(t: number, pose: Pose): void {
    const n = this.samples.length;
    if (n > 0) {
      const last = this.samples[n - 1];
      if (t < last.t) return;
      if (t === last.t) {
        last.pose = { ...pose };
        return;
      }
    }
    this.samples.push({ t, pose: { ...pose } });
    while (
      this.samples.length > this.maxSamples ||
      (this.samples.length > 1 && t - this.samples[0].t > this.capacitySeconds)
    ) {
      this.samples.shift();
    }
  }

  /** Pose at absolute time t (interpolated, clamped to retained range). */
  readAt(t: number): Pose | null {
    const s = this.samples;
    const n = s.length;
    if (n === 0) return null;
    if (t <= s[0].t) return { ...s[0].pose };
    if (t >= s[n - 1].t) return { ...s[n - 1].pose };
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (s[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const a = s[lo];
    const b = s[hi];
    const k = (t - a.t) / (b.t - a.t);
    return {
      x: lerp(a.pose.x, b.pose.x, k),
      z: lerp(a.pose.z, b.pose.z, k),
      facing: lerpAngle(a.pose.facing, b.pose.facing, k),
      speed: lerp(a.pose.speed, b.pose.speed, k),
      dashing: k < 0.5 ? a.pose.dashing : b.pose.dashing,
    };
  }

  /** Pose as it was `delay` seconds before the latest recorded time. */
  readDelayed(delay: number): Pose | null {
    return this.readAt(this.latestTime - delay);
  }

  clear(): void {
    this.samples.length = 0;
  }
}
