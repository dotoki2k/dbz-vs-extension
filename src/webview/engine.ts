import { ArenaSettings, MoveSequence, SpriteSheetMeta } from '../protocol';
import {
  ActiveBeam,
  Afterimage,
  BigBangOrb,
  FighterState,
  ImpactRing,
  KiBlast,
  LoadedAssets,
  Particle,
} from './types';
import {
  drawAnimeBeam,
  drawAnimeClash,
  drawBigBangOrb,
  drawImpactRing,
  drawKiBlast,
  drawSSJ2AuraSprite,
  drawSSJ2BioLightning,
} from './vfx';

// Weighted random skill pool: strong emphasis on fast melee, Z-Vanish & mutual Ki Volley
const WEIGHTED_SKILLS: Array<{ move: MoveSequence; weight: number }> = [
  { move: 'rush_combo', weight: 3.2 },
  { move: 'z_vanish_duel', weight: 3.4 },
  { move: 'aerial_chase', weight: 3.0 },
  { move: 'flurry_clash', weight: 3.0 },
  { move: 'ki_volley', weight: 3.2 },
  { move: 'beam_struggle', weight: 1.4 },
  { move: 'instant_kame', weight: 1.2 },
  { move: 'kamehameha', weight: 0.9 },
  { move: 'final_flash', weight: 0.9 },
  { move: 'galick', weight: 0.8 },
  { move: 'big_bang', weight: 0.9 },
];

interface Point {
  x: number;
  y: number;
}

export class DbzArenaEngine {
  private readonly ctx: CanvasRenderingContext2D;
  private cssW = 280;
  private cssH = 240;
  private dpr = 1;
  private isLightTheme = false;
  private settings: ArenaSettings;
  private paused = false;
  private visible = true;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private accumulator = 0;

  private time = 0;
  private seqName: MoveSequence = 'rush_combo';
  private seqTimer = 0;
  private seqDuration = 2.0;
  private lastPhase = -1;
  private lastVolleyTick = -1;
  private hitstopTimer = 0;
  private shake = 0;
  private lerpSpeed = 16;

  // Randomized per-sequence map anchors so every fight plays across the full viewport
  private seqAnchor: Point = { x: 140, y: 180 };
  private seqSpotG: Point = { x: 80, y: 180 };
  private seqSpotV: Point = { x: 200, y: 180 };
  private seqSide: 1 | -1 = 1;

  private readonly goku: FighterState = {
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
    pose: 'idle',
    facing: 1,
    auraSurging: false,
    boltIntensity: 1,
  };

  private readonly vegeta: FighterState = {
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
    pose: 'idle',
    facing: -1,
    auraSurging: false,
    boltIntensity: 1,
  };

  private readonly afterimages: Afterimage[] = [];
  private readonly particles: Particle[] = [];
  private readonly rings: ImpactRing[] = [];
  private readonly blasts: KiBlast[] = [];
  private beam: ActiveBeam | null = null;
  private bigBang: BigBangOrb | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly assets: LoadedAssets,
    initialSettings: ArenaSettings
  ) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.settings = { ...initialSettings };
    this.resize(canvas.clientWidth || 280, canvas.clientHeight || 240);
    this.resetPositions();
    // Launch directly into a random high-speed SSJ2 move with zero startup delay
    this.startSequence(this.pickNextRandomMove());
  }

  public start(): void {
    this.syncLoopState();
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public setTheme(isLight: boolean): void {
    this.isLightTheme = isLight;
    this.render();
  }

  public setSettings(next: ArenaSettings): void {
    this.settings = { ...next };
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncLoopState();
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.syncLoopState();
  }

  public resize(width: number, height: number): void {
    const prevW = this.cssW;
    const prevH = this.cssH;
    this.cssW = Math.max(120, Math.floor(width));
    this.cssH = Math.max(90, Math.floor(height));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);

    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;

    if (Math.abs(this.cssW - prevW) > 24 || Math.abs(this.cssH - prevH) > 24) {
      this.clampTargetsInsideViewport();
    }
    this.render();
  }

  public triggerMove(move: MoveSequence | 'random'): void {
    if (move === 'random') {
      this.startSequence(this.pickNextRandomMove());
      return;
    }
    if (move === 'melee') {
      this.startSequence('z_vanish_duel');
      return;
    }
    if (move === 'barrage') {
      this.startSequence('ki_volley');
      return;
    }
    this.startSequence(move);
  }

  private syncLoopState(): void {
    const shouldRun = this.visible && !this.paused;
    if (shouldRun && this.rafId === null) {
      this.lastFrameMs = performance.now();
      this.accumulator = 0;
      this.rafId = requestAnimationFrame(this.tick);
    } else if (!shouldRun && this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
      this.render();
    }
  }

  private isNarrowLayout(): boolean {
    return this.cssW < 380;
  }

  private isTallEditorTab(): boolean {
    return this.cssW >= 420 && this.cssH >= 360;
  }

  private spriteScale(): number {
    if (this.isNarrowLayout()) {
      const byWidth = this.cssW / 215;
      const byHeight = this.cssH / 185;
      return Math.max(0.55, Math.min(1.65, Math.min(byWidth, byHeight)));
    }
    const byWidth = this.cssW / 360;
    const byHeight = this.cssH / (this.isTallEditorTab() ? 220 : 132);
    return Math.max(0.75, Math.min(2.6, Math.min(byWidth, byHeight)));
  }

  private groundY(): number {
    return this.cssH - Math.max(12, Math.round(this.spriteScale() * 10));
  }

  private playableBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    const sc = this.spriteScale();
    const padX = Math.max(30, 36 * sc);
    const minY = Math.min(this.groundY() - 10, Math.max(66, 76 * sc));
    const maxY = this.groundY();
    return {
      minX: Math.min(this.cssW * 0.45, padX),
      maxX: Math.max(this.cssW * 0.55, this.cssW - padX),
      minY,
      maxY,
    };
  }

  private clampPoint(x: number, y: number): Point {
    const b = this.playableBounds();
    return {
      x: Math.min(b.maxX, Math.max(b.minX, x)),
      y: Math.min(b.maxY, Math.max(b.minY, y)),
    };
  }

  private randomSpot(extraPadX = 0): Point {
    const b = this.playableBounds();
    const minX = Math.min(this.cssW * 0.48, b.minX + extraPadX);
    const maxX = Math.max(this.cssW * 0.52, b.maxX - extraPadX);
    return {
      x: minX + Math.random() * Math.max(1, maxX - minX),
      y: b.minY + Math.random() * Math.max(1, b.maxY - b.minY),
    };
  }

  /**
   * Pick two well-separated random spots anywhere across the full 2D map
   * (horizontal, diagonal high-to-low, low-to-high, and randomly swapped left/right sides).
   */
  private randomDuelPair(): { g: Point; v: Point; side: 1 | -1 } {
    const b = this.playableBounds();
    const sc = this.spriteScale();
    const spanX = Math.max(40, b.maxX - b.minX);
    const spanY = Math.max(10, b.maxY - b.minY);
    const side: 1 | -1 = Math.random() < 0.5 ? 1 : -1;

    // Pick a random horizontal corridor within the full width, keeping crisp combat distance
    const desiredDist = Math.min(spanX * 0.88, Math.max(spanX * 0.52, 165 * sc));
    const maxStart = Math.max(b.minX, b.maxX - desiredDist);
    const leftX = b.minX + Math.random() * Math.max(0, maxStart - b.minX);
    const rightX = Math.min(b.maxX, leftX + desiredDist);

    const leftY = b.minY + Math.random() * spanY;
    // Allow both horizontal and dramatic diagonal heights across the map
    const rightY = b.minY + Math.random() * spanY;

    const leftPt = this.clampPoint(leftX, leftY);
    const rightPt = this.clampPoint(rightX, rightY);

    return side === 1
      ? { g: leftPt, v: rightPt, side }
      : { g: rightPt, v: leftPt, side };
  }

  private resetPositions(): void {
    const pair = this.randomDuelPair();
    this.goku.x = this.goku.tx = pair.g.x;
    this.goku.y = this.goku.ty = pair.g.y;
    this.goku.facing = pair.side;
    this.vegeta.x = this.vegeta.tx = pair.v.x;
    this.vegeta.y = this.vegeta.ty = pair.v.y;
    this.vegeta.facing = pair.side === 1 ? -1 : 1;
  }

  private clampTargetsInsideViewport(): void {
    for (const f of [this.goku, this.vegeta]) {
      const t = this.clampPoint(f.tx, f.ty);
      const cur = this.clampPoint(f.x, f.y);
      f.tx = t.x;
      f.ty = t.y;
      f.x = cur.x;
      f.y = cur.y;
    }
  }

  private getMuzzleWorld(fighter: FighterState, meta: SpriteSheetMeta): Point {
    const sc = this.spriteScale();
    const cell = meta.cellSize;
    const f = meta.frames.beam;
    const localX = (f.muzzleX ?? cell - 4) - cell / 2;
    const localY = (f.muzzleY ?? cell / 2) - (cell - 2);
    return {
      x: fighter.x + localX * sc * fighter.facing,
      y: fighter.y + localY * sc,
    };
  }

  private paceScale(): number {
    if (this.settings.combatPace === 'calm') {
      return 1.25;
    }
    if (this.settings.combatPace === 'intense') {
      return 0.8;
    }
    return 1.0;
  }

  private pickNextRandomMove(): MoveSequence {
    const candidates = WEIGHTED_SKILLS.filter((s) => s.move !== this.seqName);
    const total = candidates.reduce((acc, s) => acc + s.weight, 0);
    let roll = Math.random() * total;
    for (const entry of candidates) {
      roll -= entry.weight;
      if (roll <= 0) {
        return entry.move;
      }
    }
    return candidates[0].move;
  }

  /** Instant Transmission (Z-Vanish) teleport with crisp vanish flash & afterimage — zero delay! */
  private vanishTo(who: 'goku' | 'vegeta', x: number, y: number, facing: 1 | -1): void {
    const f = who === 'goku' ? this.goku : this.vegeta;
    const sc = this.spriteScale();
    const dest = this.clampPoint(x, y);

    this.addAfterimage(who);
    this.rings.push({
      x: f.x,
      y: f.y - 36 * sc,
      maxR: 25 * sc,
      color: '#fff3b0',
      life: 0.14,
      maxLife: 0.14,
      kind: 'vanish',
    });

    f.x = f.tx = dest.x;
    f.y = f.ty = dest.y;
    f.facing = facing;
    this.rings.push({
      x: dest.x,
      y: dest.y - 36 * sc,
      maxR: 21 * sc,
      color: '#bfeaff',
      life: 0.13,
      maxLife: 0.13,
      kind: 'vanish',
    });
  }

  private spawnHitImpact(x: number, y: number, heavy = false): void {
    const sc = this.spriteScale();
    this.rings.push({
      x,
      y,
      maxR: (heavy ? 30 : 21) * sc,
      color: heavy ? '#ffe066' : '#80dcff',
      life: heavy ? 0.19 : 0.14,
      maxLife: heavy ? 0.19 : 0.14,
      kind: 'hit',
    });
    this.spawnParticles(x, y, '#ffe066', heavy ? 9 : 5, heavy ? 170 : 130);
    this.spawnParticles(x, y, '#4cc9ff', heavy ? 6 : 4, heavy ? 140 : 105);
    this.hitstopTimer = heavy ? 0.036 : 0.02;
    this.shake = Math.max(this.shake, heavy ? 1.8 : 1.1);
  }

  private spawnOrbCancelExplosion(x: number, y: number): void {
    const sc = this.spriteScale();
    this.rings.push({
      x,
      y,
      maxR: 18 * sc,
      color: '#fff08a',
      life: 0.16,
      maxLife: 0.16,
      kind: 'hit',
    });
    this.spawnParticles(x, y, '#66e0ff', 5, 135);
    this.spawnParticles(x, y, '#ffe066', 5, 135);
    this.shake = Math.max(this.shake, 0.45);
  }

  private spawnParticles(
    x: number,
    y: number,
    color: string,
    count = 8,
    speed = 120,
    upward = false
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = upward
        ? -Math.PI / 2 + (Math.random() - 0.5) * 1.0
        : Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2 + Math.floor(Math.random() * 2),
        color,
        life: 0.18 + Math.random() * 0.24,
        maxLife: 0.42,
      });
    }
  }

  private addAfterimage(who: 'goku' | 'vegeta'): void {
    const f = who === 'goku' ? this.goku : this.vegeta;
    this.afterimages.push({
      who,
      x: f.x,
      y: f.y,
      pose: f.pose,
      facing: f.facing,
      life: 0.19,
      maxLife: 0.19,
    });
  }

  private faceEachOther(): void {
    if (this.goku.x <= this.vegeta.x) {
      this.goku.facing = 1;
      this.vegeta.facing = -1;
    } else {
      this.goku.facing = -1;
      this.vegeta.facing = 1;
    }
  }

  private startSequence(name: MoveSequence): void {
    const normalized: MoveSequence =
      name === 'melee' ? 'z_vanish_duel' : name === 'barrage' ? 'ki_volley' : name;

    this.seqName = normalized;
    this.seqTimer = 0;
    this.lastPhase = -1;
    this.lastVolleyTick = -1;
    this.lerpSpeed = 18;
    this.beam = null;
    this.bigBang = null;
    // Note: keep any residual mid-air Ki blasts alive so they finish naturally!
    this.goku.auraSurging = true;
    this.vegeta.auraSurging = true;
    this.goku.boltIntensity = 2.2;
    this.vegeta.boltIntensity = 2.2;

    const sc = this.spriteScale();
    const ps = this.paceScale();
    const pair = this.randomDuelPair();
    this.seqSpotG = pair.g;
    this.seqSpotV = pair.v;
    this.seqSide = pair.side;
    this.seqAnchor = this.randomSpot(28 * sc);

    switch (this.seqName) {
      case 'standoff':
        this.seqDuration = 0.6 * ps;
        this.goku.auraSurging = false;
        this.vegeta.auraSurging = false;
        this.goku.boltIntensity = 1;
        this.vegeta.boltIntensity = 1;
        this.goku.pose = 'idle';
        this.vegeta.pose = 'idle';
        break;

      case 'rush_combo': {
        this.seqDuration = 2.1 * ps;
        // Start slightly spaced on either side of the random clash anchor and rush in immediately!
        const startGap = Math.min(this.cssW * 0.32, 95 * sc);
        this.vanishTo('goku', this.seqAnchor.x - startGap * this.seqSide, this.seqAnchor.y, this.seqSide);
        this.vanishTo(
          'vegeta',
          this.seqAnchor.x + startGap * this.seqSide,
          this.seqAnchor.y,
          this.seqSide === 1 ? -1 : 1
        );
        break;
      }

      case 'z_vanish_duel':
        this.seqDuration = 2.25 * ps;
        this.goku.boltIntensity = 2.6;
        this.vegeta.boltIntensity = 2.6;
        break;

      case 'aerial_chase':
        this.seqDuration = 2.15 * ps;
        this.goku.boltIntensity = 2.5;
        this.vegeta.boltIntensity = 2.5;
        break;

      case 'flurry_clash':
        this.seqDuration = 1.75 * ps;
        this.goku.boltIntensity = 2.6;
        this.vegeta.boltIntensity = 2.6;
        break;

      case 'ki_volley':
        // Mutual multi-orb Ki Blast Volley — both vanish to random map spots & fire immediately!
        this.seqDuration = 2.4 * ps;
        this.vanishTo('goku', pair.g.x, pair.g.y, pair.side);
        this.vanishTo('vegeta', pair.v.x, pair.v.y, pair.side === 1 ? -1 : 1);
        this.faceEachOther();
        this.goku.pose = 'beam';
        this.vegeta.pose = 'beam';
        break;

      case 'powerup':
        this.seqDuration = 1.2 * ps;
        this.vanishTo('goku', pair.g.x, pair.g.y, pair.side);
        this.vanishTo('vegeta', pair.v.x, pair.v.y, pair.side === 1 ? -1 : 1);
        this.faceEachOther();
        this.goku.pose = 'charge';
        this.vegeta.pose = 'charge';
        this.goku.boltIntensity = 3;
        this.vegeta.boltIntensity = 3;
        break;

      case 'kamehameha':
      case 'final_flash':
      case 'galick':
        // Instant beam launch at random map positions — ZERO charge delay!
        this.seqDuration = 1.85 * ps;
        this.vanishTo('goku', pair.g.x, pair.g.y, pair.side);
        this.vanishTo('vegeta', pair.v.x, pair.v.y, pair.side === 1 ? -1 : 1);
        this.faceEachOther();
        break;

      case 'instant_kame': {
        // Instant Transmission right behind Vegeta at a random map spot & fire immediately!
        this.seqDuration = 1.85 * ps;
        const targetSpot = this.randomSpot(46 * sc);
        const side: 1 | -1 = targetSpot.x < this.cssW * 0.5 ? 1 : -1;
        this.vanishTo('vegeta', targetSpot.x, targetSpot.y, side);
        const behindX = targetSpot.x - side * Math.min(this.cssW * 0.34, 92 * sc);
        this.vanishTo('goku', behindX, targetSpot.y, side);
        this.vegeta.facing = side === 1 ? -1 : 1;
        break;
      }

      case 'big_bang':
        this.seqDuration = 1.85 * ps;
        this.vanishTo('goku', pair.g.x, pair.g.y, pair.side);
        this.vanishTo('vegeta', pair.v.x, pair.v.y, pair.side === 1 ? -1 : 1);
        this.faceEachOther();
        break;

      case 'beam_struggle':
        // Instant Beam Struggle at random map spots (horizontal, diagonal, swapped sides) — ZERO windup!
        this.seqDuration = 2.35 * ps;
        this.vanishTo('goku', pair.g.x, pair.g.y, pair.side);
        this.vanishTo('vegeta', pair.v.x, pair.v.y, pair.side === 1 ? -1 : 1);
        this.faceEachOther();
        this.goku.boltIntensity = 2.8;
        this.vegeta.boltIntensity = 2.8;
        break;
    }

    this.clampTargetsInsideViewport();
  }

  private fireVolleyOrb(
    owner: 'goku' | 'vegeta',
    targetX: number,
    targetY: number,
    flightTime: number
  ): void {
    const sc = this.spriteScale();
    const shooter = owner === 'goku' ? this.goku : this.vegeta;
    const meta = owner === 'goku' ? this.assets.gokuMeta : this.assets.vegetaMeta;
    const m = this.getMuzzleWorld(shooter, meta);

    const dx = targetX - m.x;
    const dy = targetY - m.y;
    const dist = Math.hypot(dx, dy) || 1;
    const spd = Math.max(240, Math.min(580, dist / Math.max(0.14, flightTime)));

    this.blasts.push({
      owner,
      x: m.x,
      y: m.y,
      vx: (dx / dist) * spd,
      vy: (dy / dist) * spd,
      r: 5.4 * sc,
    });
  }

  private updateSequence(): void {
    const t = this.seqTimer;
    const sc = this.spriteScale();
    const meleeGap = 23 * sc;

    // 1. RUSH COMBO at random map anchor (instant dash -> 5 crisp strikes -> knockback kick!)
    if (this.seqName === 'rush_combo') {
      const ax = this.seqAnchor.x;
      const ay = this.seqAnchor.y;
      const side = this.seqSide;
      if (t < 0.24) {
        if (this.lastPhase !== 0) {
          this.lastPhase = 0;
          this.lerpSpeed = 22;
          this.goku.pose = 'dash';
          this.vegeta.pose = 'dash';
          this.goku.tx = ax - meleeGap * side;
          this.goku.ty = ay;
          this.vegeta.tx = ax + meleeGap * side;
          this.vegeta.ty = ay;
          this.goku.facing = side;
          this.vegeta.facing = side === 1 ? -1 : 1;
          this.addAfterimage('goku');
          this.addAfterimage('vegeta');
        }
      } else if (t < this.seqDuration - 0.35) {
        const beat = Math.floor((t - 0.24) / 0.26);
        const phase = 10 + beat;
        if (this.lastPhase !== phase) {
          this.lastPhase = phase;
          this.lerpSpeed = 26;
          const shift = (beat % 2 === 0 ? 1 : -1) * 14 * sc * side;
          const lift = (beat % 3 === 1 ? -14 : beat % 3 === 2 ? 10 : 0) * sc;
          const gPt = this.clampPoint(ax - meleeGap * side + shift, ay + lift);
          const vPt = this.clampPoint(ax + meleeGap * side + shift, ay - lift * 0.5);
          this.goku.tx = gPt.x;
          this.goku.ty = gPt.y;
          this.vegeta.tx = vPt.x;
          this.vegeta.ty = vPt.y;
          this.faceEachOther();

          const gPoses: Array<'punch' | 'kick' | 'dash'> = ['punch', 'kick', 'dash', 'punch', 'kick'];
          const vPoses: Array<'punch' | 'kick' | 'dash'> = ['dash', 'punch', 'kick', 'dash', 'punch'];
          this.goku.pose = gPoses[beat % gPoses.length];
          this.vegeta.pose = vPoses[beat % vPoses.length];
          this.addAfterimage(beat % 2 === 0 ? 'goku' : 'vegeta');
          this.spawnHitImpact((gPt.x + vPt.x) * 0.5, (gPt.y + vPt.y) * 0.5 - 34 * sc, beat % 3 === 2);
        }
      } else if (this.lastPhase !== 90) {
        this.lastPhase = 90;
        this.lerpSpeed = 16;
        const knock = this.clampPoint(ax + 78 * sc * side, ay);
        this.goku.pose = 'kick';
        this.vegeta.pose = 'dash';
        this.vegeta.tx = knock.x;
        this.vegeta.ty = knock.y;
        this.addAfterimage('vegeta');
        this.spawnHitImpact(ax + 10 * sc * side, ay - 36 * sc, true);
      }
      return;
    }

    // 2. Z-VANISH DUEL: Every beat teleports to a fresh random coordinate across the entire map!
    if (this.seqName === 'z_vanish_duel') {
      const beat = Math.floor(t / 0.42);
      if (beat !== this.lastPhase) {
        this.lastPhase = beat;
        const spot = this.randomSpot(32 * sc);
        const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
        const gokuBehind = beat % 2 === 0;

        if (beat % 5 === 4) {
          this.vanishTo('goku', spot.x - meleeGap * dir, spot.y, dir);
          this.vanishTo('vegeta', spot.x + meleeGap * dir, spot.y, dir === 1 ? -1 : 1);
          this.goku.pose = 'punch';
          this.vegeta.pose = 'punch';
          this.spawnHitImpact(spot.x, spot.y - 36 * sc, true);
        } else if (gokuBehind) {
          this.vanishTo('vegeta', spot.x, spot.y, dir);
          this.vegeta.pose = 'dash';
          this.vanishTo('goku', spot.x - 32 * sc * dir, spot.y, dir);
          this.goku.pose = beat % 4 === 0 ? 'kick' : 'punch';
          this.spawnHitImpact(spot.x - 10 * sc * dir, spot.y - 36 * sc, false);
        } else {
          this.vanishTo('goku', spot.x, spot.y, dir);
          this.goku.pose = 'dash';
          this.vanishTo('vegeta', spot.x - 32 * sc * dir, spot.y, dir);
          this.vegeta.pose = beat % 3 === 0 ? 'punch' : 'kick';
          this.spawnHitImpact(spot.x - 10 * sc * dir, spot.y - 36 * sc, false);
        }
      }
      return;
    }

    // 3. AERIAL CHASE: Launch -> mid-air Z-Vanish chase -> knock across random corners of the map!
    if (this.seqName === 'aerial_chase') {
      const beat = Math.floor(t / 0.48);
      if (beat !== this.lastPhase) {
        this.lastPhase = beat;
        this.lerpSpeed = 20;
        if (beat === 0) {
          const p1 = this.seqSpotG;
          const p2 = this.seqSpotV;
          const dir: 1 | -1 = p1.x <= p2.x ? 1 : -1;
          this.vanishTo('goku', p1.x, p1.y, dir);
          this.goku.pose = 'kick';
          this.vanishTo('vegeta', p1.x + 26 * sc * dir, p1.y, dir === 1 ? -1 : 1);
          this.vegeta.pose = 'dash';
          this.vegeta.tx = p2.x;
          this.vegeta.ty = p2.y;
          this.addAfterimage('vegeta');
          this.spawnHitImpact(p1.x + 14 * sc * dir, p1.y - 36 * sc, false);
        } else if (beat === 1) {
          const v = { x: this.vegeta.tx, y: this.vegeta.ty };
          const dir: 1 | -1 = v.x < this.cssW * 0.5 ? -1 : 1;
          this.vanishTo('goku', v.x - 30 * sc * dir, v.y, dir);
          this.goku.pose = 'punch';
          this.vegeta.pose = 'kick';
          this.vegeta.facing = dir === 1 ? -1 : 1;
          this.spawnHitImpact(v.x - 10 * sc * dir, v.y - 34 * sc, false);
        } else if (beat === 2) {
          const nextDest = this.randomSpot(30 * sc);
          const dir: 1 | -1 = this.goku.x <= nextDest.x ? 1 : -1;
          this.vanishTo('vegeta', this.goku.x - 30 * sc * dir, this.goku.y, dir);
          this.vegeta.pose = 'kick';
          this.goku.pose = 'dash';
          this.goku.tx = nextDest.x;
          this.goku.ty = nextDest.y;
          this.goku.facing = dir === 1 ? -1 : 1;
          this.addAfterimage('goku');
          this.spawnHitImpact(this.goku.x - 8 * sc * dir, this.goku.y - 34 * sc, true);
        } else {
          const dest = { x: this.goku.tx, y: this.goku.ty };
          const dir: 1 | -1 = dest.x < this.cssW * 0.5 ? -1 : 1;
          this.vanishTo('vegeta', dest.x - 28 * sc * dir, dest.y, dir);
          this.vegeta.pose = 'punch';
          this.goku.pose = 'kick';
          this.goku.facing = dir === 1 ? -1 : 1;
          this.spawnHitImpact(dest.x - 10 * sc * dir, dest.y - 34 * sc, true);
        }
      }
      return;
    }

    // 4. FLURRY CLASH: Rapid center exchange at any random map coordinate!
    if (this.seqName === 'flurry_clash') {
      const ax = this.seqAnchor.x;
      const ay = this.seqAnchor.y;
      const side = this.seqSide;
      const beat = Math.floor(t / 0.2);
      if (beat !== this.lastPhase) {
        this.lastPhase = beat;
        if (beat === 0) {
          this.vanishTo('goku', ax - meleeGap * side, ay, side);
          this.vanishTo('vegeta', ax + meleeGap * side, ay, side === 1 ? -1 : 1);
        }
        const jitterX = (beat % 2 === 0 ? 1 : -1) * 5 * sc;
        this.goku.tx = this.clampPoint(ax - meleeGap * side + jitterX, ay).x;
        this.vegeta.tx = this.clampPoint(ax + meleeGap * side + jitterX, ay).x;
        this.goku.pose = beat % 2 === 0 ? 'punch' : 'kick';
        this.vegeta.pose = beat % 2 === 0 ? 'kick' : 'punch';
        this.spawnHitImpact(
          ax + (Math.random() - 0.5) * 14 * sc,
          ay - (26 + (beat % 3) * 10) * sc,
          beat % 3 === 2
        );
      }
      return;
    }

    // 5. KI BLAST VOLLEY: Both fire rapid streams of energy orbs directly at each other — orbs collide & cancel mid-air!
    if (this.seqName === 'ki_volley') {
      this.faceEachOther();
      const tick = Math.floor(t / 0.13);
      if (tick !== this.lastVolleyTick) {
        this.lastVolleyTick = tick;
        const gm = this.getMuzzleWorld(this.goku, this.assets.gokuMeta);
        const vm = this.getMuzzleWorld(this.vegeta, this.assets.vegetaMeta);

        // Both fire at the exact same beat along the clash line so orbs reliably intercept & cancel mid-air!
        // Alternate crisp punch/beam firing hands without dead pauses
        this.goku.pose = tick % 2 === 0 ? 'beam' : 'punch';
        this.vegeta.pose = tick % 2 === 0 ? 'punch' : 'beam';

        // Dynamic cancellation point across the central corridor (36%-64% + lateral weave)
        const along = 0.36 + Math.random() * 0.28;
        const dx = vm.x - gm.x;
        const dy = vm.y - gm.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const weave = (Math.sin(tick * 1.9) * 15 + (Math.random() - 0.5) * 10) * sc;
        const meetX = gm.x + dx * along + nx * weave;
        const meetY = gm.y + dy * along + ny * weave;
        const flightTime = Math.max(0.18, Math.min(0.42, (len * 0.5) / 380));

        this.fireVolleyOrb('goku', meetX, meetY, flightTime);
        this.fireVolleyOrb('vegeta', meetX, meetY, flightTime);
      }
      return;
    }

    // 6. POWER UP (only when triggered manually)
    if (this.seqName === 'powerup') {
      this.shake = Math.max(this.shake, 0.5);
      if (Math.random() < 0.45) {
        this.spawnParticles(this.goku.x + (Math.random() - 0.5) * 34 * sc, this.goku.y - 4, '#ffca28', 1, 90, true);
        this.spawnParticles(this.vegeta.x + (Math.random() - 0.5) * 34 * sc, this.vegeta.y - 4, '#ffca28', 1, 90, true);
      }
      return;
    }

    // 7. INSTANT KAMEHAMEHA: Instant teleport + immediate fire (ZERO charge delay, gentle shake!)
    if (this.seqName === 'instant_kame') {
      this.goku.pose = 'beam';
      this.vegeta.pose = 'charge';
      const m = this.getMuzzleWorld(this.goku, this.assets.gokuMeta);
      const prog = Math.min(1, t / 0.14);
      const tx = this.vegeta.x;
      const ty = this.vegeta.y - 36 * sc;
      this.beam = {
        type: 'single',
        style: 'kame',
        x1: m.x,
        y1: m.y,
        x2: m.x + (tx - m.x) * prog,
        y2: m.y + (ty - m.y) * prog,
        thickness: 43 * sc,
      };
      this.shake = 0.65;
      if (prog >= 1 && Math.random() < 0.45) {
        this.spawnParticles(tx, ty, '#52c4ff', 2, 145);
      }
      return;
    }

    // 8. SINGLE BEAMS (Super Kamehameha / Final Flash / Galick Gun) — instant fire, low shake!
    if (this.seqName === 'kamehameha' || this.seqName === 'galick' || this.seqName === 'final_flash') {
      const isGoku = this.seqName === 'kamehameha';
      const isFF = this.seqName === 'final_flash';
      const atk = isGoku ? this.goku : this.vegeta;
      const def = isGoku ? this.vegeta : this.goku;
      const meta = isGoku ? this.assets.gokuMeta : this.assets.vegetaMeta;
      this.faceEachOther();
      atk.pose = 'beam';
      def.pose = 'charge';

      const m = this.getMuzzleWorld(atk, meta);
      const prog = Math.min(1, t / 0.15);
      const tx = def.x;
      const ty = def.y - 36 * sc;
      this.beam = {
        type: 'single',
        style: isGoku ? 'kame' : isFF ? 'ff' : 'galick',
        x1: m.x,
        y1: m.y,
        x2: m.x + (tx - m.x) * prog,
        y2: m.y + (ty - m.y) * prog,
        thickness: 44 * sc * (isFF ? 1.08 : 1.0),
      };
      this.shake = isFF ? 0.75 : 0.6;
      if (prog >= 1 && Math.random() < 0.45) {
        this.spawnParticles(tx, ty, isGoku ? '#52c4ff' : isFF ? '#ffd44d' : '#c084ff', 2, 145);
      }
      return;
    }

    // 9. BIG BANG ATTACK: Instant sphere launch at random map positions!
    if (this.seqName === 'big_bang') {
      this.faceEachOther();
      const m = this.getMuzzleWorld(this.vegeta, this.assets.vegetaMeta);
      const flyDur = Math.max(0.7, this.seqDuration - 0.35);
      if (t < flyDur) {
        this.vegeta.pose = 'beam';
        this.goku.pose = 'dash';
        const k = t / flyDur;
        const ex = this.goku.x;
        const ey = this.goku.y - 34 * sc;
        this.bigBang = {
          x: m.x + (ex - m.x) * k,
          y: m.y + (ey - m.y) * k,
          r: (11 + Math.min(1, t * 4) * 7) * sc,
        };
      } else {
        if (this.bigBang) {
          this.spawnHitImpact(this.goku.x, this.goku.y - 34 * sc, true);
          this.shake = 1.4;
        }
        this.bigBang = null;
        this.goku.pose = 'charge';
      }
      return;
    }

    // 10. BEAM STRUGGLE: Instant clash across two random map spots (any angle, gentle vibration!)
    if (this.seqName === 'beam_struggle') {
      this.faceEachOther();
      this.goku.pose = 'beam';
      this.vegeta.pose = 'beam';
      const gm = this.getMuzzleWorld(this.goku, this.assets.gokuMeta);
      const vm = this.getMuzzleWorld(this.vegeta, this.assets.vegetaMeta);
      const push = 0.5 + Math.sin(t * 3.6) * 0.12 + Math.sin(t * 8.5) * 0.025;
      const mx = gm.x + (vm.x - gm.x) * push;
      const my = gm.y + (vm.y - gm.y) * push;
      this.beam = {
        type: 'struggle',
        gx: gm.x,
        gy: gm.y,
        vx: vm.x,
        vy: vm.y,
        cx: mx,
        cy: my,
        thickness: 44 * sc,
      };
      this.shake = 0.75;
      if (Math.random() < 0.55) {
        this.spawnParticles(mx, my, Math.random() < 0.5 ? '#38b6ff' : '#ffb800', 2, 155);
      }
    }
  }

  private updateBlastsAndCancellations(dt: number): void {
    const sc = this.spriteScale();

    // Advance all active Ki blasts
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < -40 || b.x > this.cssW + 40 || b.y < -40 || b.y > this.cssH + 40) {
        this.blasts.splice(i, 1);
      }
    }

    // Mutual orb-vs-orb cancellation (Goku orbs collide with Vegeta orbs & neutralize each other!)
    const cancelled = new Set<number>();
    for (let i = 0; i < this.blasts.length; i++) {
      if (cancelled.has(i)) {
        continue;
      }
      const a = this.blasts[i];
      for (let j = i + 1; j < this.blasts.length; j++) {
        if (cancelled.has(j)) {
          continue;
        }
        const b = this.blasts[j];
        if (a.owner === b.owner) {
          continue;
        }
        const hitDist = (a.r + b.r) * 2.1;
        if (Math.hypot(a.x - b.x, a.y - b.y) <= hitDist) {
          cancelled.add(i);
          cancelled.add(j);
          this.spawnOrbCancelExplosion((a.x + b.x) * 0.5, (a.y + b.y) * 0.5);
          break;
        }
      }
    }

    if (cancelled.size > 0) {
      const sorted = Array.from(cancelled).sort((x, y) => y - x);
      for (const idx of sorted) {
        this.blasts.splice(idx, 1);
      }
    }

    // Any stray orb reaching the opposing fighter cleanly bursts into sparks
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      const target = b.owner === 'goku' ? this.vegeta : this.goku;
      if (Math.hypot(b.x - target.x, b.y - (target.y - 34 * sc)) < 20 * sc) {
        this.spawnOrbCancelExplosion(b.x, b.y);
        this.blasts.splice(i, 1);
      }
    }
  }

  private drawFighterSprite(
    img: HTMLImageElement,
    meta: SpriteSheetMeta,
    fighter: Pick<FighterState, 'x' | 'y' | 'pose' | 'facing'>,
    alpha = 1
  ): void {
    const sc = this.spriteScale();
    const frame = meta.frames[fighter.pose] || meta.frames.idle;
    const drawW = frame.w * sc;
    const drawH = frame.h * sc;
    const bob =
      fighter.pose === 'idle'
        ? Math.sin(this.time * 6.5 + (fighter.facing > 0 ? 0 : 1.7)) * 1.1
        : 0;

    this.ctx.save();
    this.ctx.globalAlpha = alpha;
    this.ctx.translate(Math.round(fighter.x), Math.round(fighter.y + bob));
    this.ctx.scale(fighter.facing, 1);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(
      img,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      -drawW / 2,
      -drawH + 2 * sc,
      drawW,
      drawH
    );
    this.ctx.restore();
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (this.shake > 0.15) {
      ctx.translate(
        Math.round((Math.random() - 0.5) * this.shake * 2),
        Math.round((Math.random() - 0.5) * this.shake * 2)
      );
    }

    const sc = this.spriteScale();
    const gy = this.groundY();

    // Subtle transparent ground shadow only when near floor
    const shadowAlpha = this.isLightTheme ? 0.15 : 0.34;
    for (const f of [this.goku, this.vegeta]) {
      const alt = Math.max(0, gy - f.y);
      const ratio = Math.max(0.18, 1 - alt / 220);
      ctx.fillStyle = `rgba(0, 0, 0, ${(shadowAlpha * ratio).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(f.x, gy + 1, 21 * sc * ratio, 4 * sc * ratio, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Z-Vanish & Rush Afterimages
    for (const a of this.afterimages) {
      const img = a.who === 'goku' ? this.assets.goku : this.assets.vegeta;
      const meta = a.who === 'goku' ? this.assets.gokuMeta : this.assets.vegetaMeta;
      this.drawFighterSprite(img, meta, a, (a.life / a.maxLife) * 0.42);
    }

    // Back translucent anime SSJ2 flame auras
    drawSSJ2AuraSprite(
      ctx,
      this.assets,
      this.goku,
      sc,
      this.time,
      this.isLightTheme,
      this.settings.auraOpacity,
      0,
      false
    );
    drawSSJ2AuraSprite(
      ctx,
      this.assets,
      this.vegeta,
      sc,
      this.time,
      this.isLightTheme,
      this.settings.auraOpacity,
      1,
      false
    );

    // 32-bit SSJ2 Fighters
    this.drawFighterSprite(this.assets.goku, this.assets.gokuMeta, this.goku);
    this.drawFighterSprite(this.assets.vegeta, this.assets.vegetaMeta, this.vegeta);

    // Subtle front Ki rim sheen + razor-thin SSJ2 bio-lightning
    drawSSJ2AuraSprite(
      ctx,
      this.assets,
      this.goku,
      sc,
      this.time,
      this.isLightTheme,
      this.settings.auraOpacity,
      0,
      true
    );
    drawSSJ2AuraSprite(
      ctx,
      this.assets,
      this.vegeta,
      sc,
      this.time,
      this.isLightTheme,
      this.settings.auraOpacity,
      1,
      true
    );
    drawSSJ2BioLightning(ctx, this.goku, sc, this.time, this.isLightTheme, 1);
    drawSSJ2BioLightning(ctx, this.vegeta, sc, this.time, this.isLightTheme, 2);

    // Z-Vanish Flashes & Melee/Orb-Cancellation Shockwaves
    for (const r of this.rings) {
      drawImpactRing(ctx, r, this.isLightTheme);
    }

    // Mutual Ki Blast Volley orbs (Blue Goku vs Gold Vegeta)
    for (const b of this.blasts) {
      drawKiBlast(ctx, b, this.isLightTheme);
    }

    // Big Bang Attack Sphere
    if (this.bigBang) {
      drawBigBangOrb(ctx, this.bigBang, this.time, this.isLightTheme);
    }

    // Anime Beams & Collision Vortex
    if (this.beam) {
      if (this.beam.type === 'single') {
        drawAnimeBeam(
          ctx,
          this.assets,
          this.beam.style,
          this.beam.x1,
          this.beam.y1,
          this.beam.x2,
          this.beam.y2,
          this.beam.thickness,
          this.time,
          this.isLightTheme,
          false
        );
      } else {
        const b = this.beam;
        const axisAng = Math.atan2(b.vy - b.gy, b.vx - b.gx);
        drawAnimeBeam(
          ctx,
          this.assets,
          'kame',
          b.gx,
          b.gy,
          b.cx,
          b.cy,
          b.thickness,
          this.time,
          this.isLightTheme,
          true
        );
        drawAnimeBeam(
          ctx,
          this.assets,
          'ff',
          b.vx,
          b.vy,
          b.cx,
          b.cy,
          b.thickness,
          this.time,
          this.isLightTheme,
          true
        );
        drawAnimeClash(
          ctx,
          this.assets,
          b.cx,
          b.cy,
          b.thickness * 1.62,
          axisAng,
          this.time,
          this.isLightTheme
        );
      }
    }

    // Energy Sparks & Pixel Particles
    for (const p of this.particles) {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private readonly tick = (now: number): void => {
    const rawDt = Math.min(0.05, Math.max(0, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    const frameStep = 1 / this.settings.targetFps;
    this.accumulator += rawDt;

    if (this.accumulator >= frameStep * 0.92) {
      const dt = Math.min(0.05, this.accumulator);
      this.accumulator = 0;
      this.stepSimulation(dt);
      this.render();
    }

    if (this.visible && !this.paused) {
      this.rafId = requestAnimationFrame(this.tick);
    } else {
      this.rafId = null;
    }
  };

  private stepSimulation(dt: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.shake *= Math.pow(0.04, dt);
      return;
    }

    this.time += dt;
    this.seqTimer += dt;
    this.shake *= Math.pow(0.02, dt);

    const lerp = Math.min(1, dt * this.lerpSpeed);
    this.goku.x += (this.goku.tx - this.goku.x) * lerp;
    this.goku.y += (this.goku.ty - this.goku.y) * lerp;
    this.vegeta.x += (this.vegeta.tx - this.vegeta.x) * lerp;
    this.vegeta.y += (this.vegeta.ty - this.vegeta.y) * lerp;

    this.updateSequence();
    this.updateBlastsAndCancellations(dt);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].life -= dt;
      if (this.rings[i].life <= 0) {
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) {
        this.afterimages.splice(i, 1);
      }
    }

    // Immediate zero-delay transition straight into the next random skill!
    if (this.seqTimer >= this.seqDuration) {
      this.startSequence(this.pickNextRandomMove());
    }
  }
}
