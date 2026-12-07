import type { Key } from '../types/keyboard';
import type { PerKeyColors } from '../models/LightingCodec';
import { groupKeysByRow } from './keyGrid';
import { hsvToRgb } from './colorConversion';

/**
 * Rain: an animated per-key effect driven by the app, not the firmware.
 *
 * Drops fall down the board and leave a fading tail behind them. The firmware
 * has no rain mode, so each frame is a full custom-RGB keymap pushed to the
 * keyboard; this module only computes frames and holds no I/O.
 *
 *   col x ->          a drop at x = 210, head on row 2
 *   row 0  [ ][ ][ ][·][ ][ ]   · tail, nearly dark
 *   row 1  [ ][ ][ ][▪][ ][ ]   ▪ tail, mid
 *   row 2  [ ][ ][ ][█][ ][ ]   █ head, brightest (washed toward white)
 *   row 3  [ ][ ][ ][ ][ ][ ]
 */

type Rgb = { r: number; g: number; b: number };

/** Rows a drop's tail spans behind its head. */
const TRAIL_ROWS = 4;

/** Tail falloff exponent: above 1 keeps the head bright and darkens the tail fast. */
const TRAIL_FALLOFF = 2;

/** Intensity at or above which a key counts as the drop's head. */
const HEAD_INTENSITY = 0.8;

/** How far the head is washed toward white, 0-1, for a wet highlight. */
const HEAD_WHITE_BLEND = 0.5;

/** Rows advanced per frame, indexed by the 1-5 speed setting. */
const ROWS_PER_FRAME = [0.15, 0.25, 0.4, 0.6, 0.85];

/** Per-drop speed jitter, as a multiplier of the configured speed. */
const SPEED_JITTER_MIN = 0.7;
const SPEED_JITTER_MAX = 1.3;

/** Chance of spawning a drop on a frame that is below its drop target. */
const SPAWN_CHANCE = 0.5;

/** Rows above the board a drop can start on, so entries are staggered. */
const SPAWN_LEAD_ROWS = 2;

/** Concurrent drops per key column, kept low so the board never fills up. */
const DROPS_PER_COLUMN = 0.25;
const MIN_DROPS = 3;

/** Default drop color: a cold cyan-blue, the most rain-like the LEDs render. */
const DEFAULT_COLOR: Rgb = { r: 0, g: 140, b: 255 };

const MAX_CHANNEL = 255;
const FULL_SATURATION = 1;
const FULL_VALUE = 1;
const HUE_DEGREES = 360;

export const RAIN_SPEED_MIN = 1;
export const RAIN_SPEED_MAX = ROWS_PER_FRAME.length;

export interface RainOptions {
  /** Drop color, ignored when randomColor is set. */
  color: Rgb;
  /** 1 (very slow) to 5 (very fast). */
  speed: number;
  /** Give every drop its own random hue instead of a single color. */
  randomColor: boolean;
  /** Injectable randomness, so frames can be made deterministic in tests. */
  rng: () => number;
}

interface Drop {
  /** Image-space x the drop falls down; picks out one key per row. */
  x: number;
  /** Row index of the leading key, fractional between rows. */
  head: number;
  /** Rows advanced per frame. */
  speed: number;
  /** Hue drawn at spawn, used only while random colors are on. */
  randomHue: Rgb;
}

/** Row index of each key, plus the horizontal span a drop must cross to light it. */
interface KeyCell {
  bIndex: number;
  row: number;
  left: number;
  right: number;
}

function clampSpeed(speed: number): number {
  return Math.min(RAIN_SPEED_MAX, Math.max(RAIN_SPEED_MIN, Math.round(speed)));
}

function scale(color: Rgb, factor: number): Rgb {
  return {
    r: Math.round(color.r * factor),
    g: Math.round(color.g * factor),
    b: Math.round(color.b * factor),
  };
}

/** Mixes toward white by amount, 0 = unchanged, 1 = white. */
function whiten(color: Rgb, amount: number): Rgb {
  return {
    r: Math.round(color.r + (MAX_CHANNEL - color.r) * amount),
    g: Math.round(color.g + (MAX_CHANNEL - color.g) * amount),
    b: Math.round(color.b + (MAX_CHANNEL - color.b) * amount),
  };
}

/** Median key width, used to guess how many columns the board has. */
function medianKeyWidth(keys: Key[]): number {
  const widths = keys.map(key => key.rect[2] - key.rect[0]).sort((a, b) => a - b);
  return widths[Math.floor(widths.length / 2)] || 1;
}

export class RainEffect {
  private readonly cells: KeyCell[];
  private readonly rowCount: number;
  private readonly left: number;
  private readonly width: number;
  private readonly targetDrops: number;

  private drops: Drop[] = [];
  private options: RainOptions;

  constructor(keys: Key[], options: Partial<RainOptions> = {}) {
    this.options = {
      color: DEFAULT_COLOR,
      speed: 3,
      randomColor: false,
      rng: Math.random,
      ...options,
    };

    const rows = groupKeysByRow(keys);
    this.rowCount = rows.length;
    this.cells = rows.flatMap((rowKeys, row) =>
      rowKeys.map(key => ({
        bIndex: key.bIndex,
        row,
        left: key.rect[0],
        right: key.rect[2],
      })),
    );

    const lefts = keys.map(key => key.rect[0]);
    const rights = keys.map(key => key.rect[2]);
    this.left = Math.min(...lefts);
    this.width = Math.max(...rights) - this.left || 1;

    // Scale density with the board so a 60% and a full-size keyboard both end
    // up looking like the same shower rather than a drizzle or a downpour.
    const columns = Math.max(1, Math.round(this.width / medianKeyWidth(keys)));
    this.targetDrops = Math.max(MIN_DROPS, Math.round(columns * DROPS_PER_COLUMN));
  }

  /** Updates look and speed without resetting drops already in flight. */
  setOptions(options: Partial<RainOptions>): void {
    this.options = { ...this.options, ...options };
  }

  /** Advances the simulation one frame and returns the keymap to write. */
  nextFrame(): PerKeyColors {
    this.advanceDrops();
    this.spawnDrop();

    return this.render();
  }

  private advanceDrops(): void {
    const kept: Drop[] = [];

    for (const drop of this.drops) {
      drop.head += drop.speed;

      // Alive until the whole tail has cleared the bottom row.
      if (drop.head - TRAIL_ROWS <= this.rowCount - 1) {
        kept.push(drop);
      }
    }

    this.drops = kept;
  }

  private spawnDrop(): void {
    const { rng, speed } = this.options;
    if (this.drops.length >= this.targetDrops || rng() >= SPAWN_CHANCE) {
      return;
    }

    const jitter = SPEED_JITTER_MIN + rng() * (SPEED_JITTER_MAX - SPEED_JITTER_MIN);

    this.drops.push({
      x: this.left + rng() * this.width,
      head: -rng() * SPAWN_LEAD_ROWS,
      speed: ROWS_PER_FRAME[clampSpeed(speed) - 1] * jitter,
      randomHue: hsvToRgb(rng() * HUE_DEGREES, FULL_SATURATION, FULL_VALUE),
    });
  }

  private render(): PerKeyColors {
    const colors: PerKeyColors = {};

    // Unlit keys must be written black: custom RGB mode shows exactly the
    // frame it was given, so anything omitted would keep its previous color.
    for (const cell of this.cells) {
      colors[cell.bIndex] = { r: 0, g: 0, b: 0 };
    }

    for (const drop of this.drops) {
      for (const cell of this.cells) {
        if (drop.x < cell.left || drop.x >= cell.right) {
          continue;
        }

        const distance = drop.head - cell.row;
        if (distance < 0 || distance > TRAIL_ROWS) {
          continue;
        }

        // Color is resolved per frame, not at spawn, so changing it in the UI
        // recolors the drops already falling instead of only the next ones.
        const base = this.options.randomColor ? drop.randomHue : this.options.color;
        const intensity = (1 - distance / TRAIL_ROWS) ** TRAIL_FALLOFF;
        const lit = intensity >= HEAD_INTENSITY
          ? whiten(scale(base, intensity), HEAD_WHITE_BLEND)
          : scale(base, intensity);

        // Overlapping drops take the brighter channel rather than adding, so
        // a crossing never blows out to white.
        const current = colors[cell.bIndex];
        colors[cell.bIndex] = {
          r: Math.max(current.r, lit.r),
          g: Math.max(current.g, lit.g),
          b: Math.max(current.b, lit.b),
        };
      }
    }

    return colors;
  }
}

/** Frame interval per speed setting, matched to how far a drop moves per frame. */
const FRAME_INTERVAL_MS = [220, 180, 140, 110, 80];

export function rainFrameInterval(speed: number): number {
  return FRAME_INTERVAL_MS[clampSpeed(speed) - 1];
}
