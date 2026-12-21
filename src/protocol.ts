export type CombatPace = 'calm' | 'normal' | 'intense';

export type MoveSequence =
  | 'standoff'
  | 'rush_combo'
  | 'z_vanish_duel'
  | 'aerial_chase'
  | 'flurry_clash'
  | 'ki_volley'
  | 'melee'
  | 'powerup'
  | 'kamehameha'
  | 'instant_kame'
  | 'final_flash'
  | 'galick'
  | 'big_bang'
  | 'barrage'
  | 'beam_struggle';

export interface ArenaSettings {
  combatPace: CombatPace;
  targetFps: 30 | 60;
  auraOpacity: number;
  reactToCoding: boolean;
}

export interface SpriteFrameMeta {
  x: number;
  y: number;
  w: number;
  h: number;
  contentX: number;
  contentY: number;
  contentW: number;
  contentH: number;
  anchorX: number;
  anchorY: number;
  muzzleX?: number;
  muzzleY?: number;
}

export type PoseName = 'idle' | 'dash' | 'punch' | 'kick' | 'charge' | 'beam';

export interface SpriteSheetMeta {
  name: string;
  form: string;
  cellSize: number;
  columns: number;
  rows: number;
  facing: 'right';
  paletteColors: number;
  frames: Record<PoseName, SpriteFrameMeta>;
}

export interface SpriteAssetUrls {
  goku: string;
  vegeta: string;
  auraDark: string;
  auraLight: string;
  kameDark: string;
  kameLight: string;
  ffDark: string;
  ffLight: string;
  galickDark: string;
  galickLight: string;
  clashDark: string;
  clashLight: string;
}

export type ExtensionToWebviewMessage =
  | {
      type: 'init';
      assets: SpriteAssetUrls;
      gokuMeta: SpriteSheetMeta;
      vegetaMeta: SpriteSheetMeta;
      settings: ArenaSettings;
      paused: boolean;
    }
  | {
      type: 'settings';
      settings: ArenaSettings;
    }
  | {
      type: 'triggerMove';
      move: MoveSequence | 'random';
    }
  | {
      type: 'setPaused';
      paused: boolean;
    }
  | {
      type: 'setVisible';
      visible: boolean;
    };

export type WebviewToExtensionMessage =
  | { type: 'ready' }
  | { type: 'error'; message: string };
