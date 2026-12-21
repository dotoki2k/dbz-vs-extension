import { PoseName, SpriteSheetMeta } from '../protocol';

export type BeamStyle = 'kame' | 'ff' | 'galick';

export interface FighterState {
  x: number;
  y: number;
  tx: number;
  ty: number;
  pose: PoseName;
  facing: 1 | -1;
  auraSurging: boolean;
  boltIntensity: number;
}

export interface Afterimage {
  who: 'goku' | 'vegeta';
  x: number;
  y: number;
  pose: PoseName;
  facing: 1 | -1;
  life: number;
  maxLife: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface ImpactRing {
  x: number;
  y: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
  kind: 'hit' | 'vanish';
}

export interface KiBlast {
  owner: 'goku' | 'vegeta';
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export interface BigBangOrb {
  x: number;
  y: number;
  r: number;
}

export type ActiveBeam =
  | {
      type: 'single';
      style: BeamStyle;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      thickness: number;
    }
  | {
      type: 'struggle';
      gx: number;
      gy: number;
      vx: number;
      vy: number;
      cx: number;
      cy: number;
      thickness: number;
    };

export interface LoadedAssets {
  goku: HTMLImageElement;
  vegeta: HTMLImageElement;
  gokuMeta: SpriteSheetMeta;
  vegetaMeta: SpriteSheetMeta;
  aura: { dark: HTMLImageElement; light: HTMLImageElement; frames: number; frameW: number; frameH: number };
  beams: {
    kame: { dark: HTMLImageElement; light: HTMLImageElement };
    ff: { dark: HTMLImageElement; light: HTMLImageElement };
    galick: { dark: HTMLImageElement; light: HTMLImageElement };
    clash: { dark: HTMLImageElement; light: HTMLImageElement };
  };
}
