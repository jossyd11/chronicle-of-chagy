import { CAMPUS, CITY_BOX, COAST_X, DOME, LAIR, WORLD_HALF, riverZ, type Layout } from '../core/map';

export interface MinimapState {
  px: number;
  pz: number;
  heading: number;
  enemies: readonly { x: number; z: number; boss: boolean }[];
  vehicles: readonly { x: number; z: number }[];
  caches: readonly { x: number; z: number; rarity: number }[];
  bossAlive: boolean;
  night: number;
  /** Active, unbound Rift Cages — drawn as a pulsing violet marker (the Paradox radar). */
  cages: readonly { x: number; z: number }[];
  squad: readonly { x: number; z: number }[];
}

/** The whole 260 m world on a small canvas: districts, streets, and what is near you. */
export class Minimap {
  private readonly canvas = document.getElementById('minimap') as HTMLCanvasElement;
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly base = document.createElement('canvas');
  private readonly size: number;
  private frame = 0;

  constructor(layout: Layout) {
    this.size = this.canvas.width;
    this.base.width = this.base.height = this.size;
    this.paintBase(layout);
  }

  private tx(x: number): number {
    return ((x + WORLD_HALF) / (WORLD_HALF * 2)) * this.size;
  }

  private paintBase(layout: Layout): void {
    const g = this.base.getContext('2d')!;
    const S = this.size;
    const k = S / (WORLD_HALF * 2);
    g.fillStyle = '#2b1d0e';
    g.fillRect(0, 0, S, S);
    // coast
    g.fillStyle = '#27434f';
    g.fillRect(this.tx(COAST_X), 0, S, S);
    // river
    g.strokeStyle = '#4b3a22';
    g.lineWidth = 7 * k;
    g.beginPath();
    for (let x = -WORLD_HALF; x <= WORLD_HALF; x += 4) {
      const px = this.tx(x);
      const py = this.tx(riverZ(x));
      if (x === -WORLD_HALF) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
    // city
    g.fillStyle = '#18212b';
    g.fillRect(this.tx(CITY_BOX.x0), this.tx(CITY_BOX.z0), (CITY_BOX.x1 - CITY_BOX.x0) * k, (CITY_BOX.z1 - CITY_BOX.z0) * k);
    g.fillStyle = '#3d5a6e';
    for (const b of layout.buildings) g.fillRect(this.tx(b.x - b.hw), this.tx(b.z - b.hd), b.hw * 2 * k, b.hd * 2 * k);
    // campus
    g.fillStyle = '#4a4d52';
    g.beginPath();
    g.arc(this.tx(CAMPUS.x), this.tx(CAMPUS.z), CAMPUS.r * k, 0, Math.PI * 2);
    g.fill();
    // dome
    g.fillStyle = 'rgba(255,193,90,0.55)';
    g.strokeStyle = '#ffc15a';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(this.tx(DOME.x), this.tx(DOME.z), DOME.r * k, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // lair
    g.strokeStyle = '#ff3b5c';
    g.beginPath();
    g.arc(this.tx(LAIR.x), this.tx(LAIR.z), LAIR.r * k, 0, Math.PI * 2);
    g.stroke();
  }

  draw(s: MinimapState): void {
    if ((this.frame++ & 1) === 1) return;
    const g = this.ctx;
    const S = this.size;
    g.clearRect(0, 0, S, S);
    g.drawImage(this.base, 0, 0);
    if (s.night > 0.01) {
      g.fillStyle = `rgba(4,6,30,${s.night * 0.4})`;
      g.fillRect(0, 0, S, S);
    }
    for (const c of s.caches) {
      g.fillStyle = ['#ffd27a', '#6ff7ff', '#ff4da6'][c.rarity];
      g.fillRect(this.tx(c.x) - 1.5, this.tx(c.z) - 1.5, 3, 3);
    }
    g.fillStyle = '#6ff7ff';
    for (const v of s.vehicles) g.fillRect(this.tx(v.x) - 3, this.tx(v.z) - 3, 6, 6);
    // Paradox radar: active cages pulse so they always stand out from the static map
    const pulse = 3 + Math.sin(this.frame * 0.15) * 1.2;
    for (const cg of s.cages) {
      g.strokeStyle = '#b24ae0';
      g.fillStyle = 'rgba(178,74,224,0.35)';
      g.beginPath();
      g.arc(this.tx(cg.x), this.tx(cg.z), pulse + 3, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.fillStyle = '#e04ab2';
    for (const q of s.squad) {
      g.beginPath();
      g.arc(this.tx(q.x), this.tx(q.z), 2.2, 0, Math.PI * 2);
      g.fill();
    }
    for (const e of s.enemies) {
      g.fillStyle = e.boss ? '#ff3b5c' : '#ff6a4d';
      g.beginPath();
      g.arc(this.tx(e.x), this.tx(e.z), e.boss ? 4.5 : 2, 0, Math.PI * 2);
      g.fill();
    }
    if (s.bossAlive) {
      g.strokeStyle = '#ff3b5c';
      g.lineWidth = 1;
      g.strokeRect(this.tx(LAIR.x) - 6, this.tx(LAIR.z) - 6, 12, 12);
    }
    // the player: a bright arrow
    g.save();
    g.translate(this.tx(s.px), this.tx(s.pz));
    g.rotate(-s.heading);
    g.fillStyle = '#ffffff';
    g.shadowColor = '#6ff7ff';
    g.shadowBlur = 6;
    g.beginPath();
    g.moveTo(0, 6);
    g.lineTo(4.5, -4);
    g.lineTo(0, -2);
    g.lineTo(-4.5, -4);
    g.closePath();
    g.fill();
    g.restore();
  }
}
