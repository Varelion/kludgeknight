import type { Key } from '../types/keyboard';
import type { PerKeyColors } from '../models/LightingCodec';
import {
  clampEffectSpeed,
  type AnimatedEffect,
  type EffectOptions,
  type Rgb,
} from '../types/lightingEffect';
import { hsvToRgb } from './colorConversion';

/**
 * Stars Twinkle: scattered keys swell to full brightness and fade back out.
 *
 * The firmware has a mode of this name, but its slowest setting still blinks
 * faster than a night sky ought to, so this runs the same idea at a quarter
 * of the pace. Each star lives for a few seconds on a dark board.
 *
 *   frame n     frame n+4    frame n+8     one star's life
 *   [ ][·][ ]   [ ][▪][ ]    [ ][ ][ ]     fades in, peaks, fades out
 *   [█][ ][ ]   [▪][ ][·]    [·][ ][▪]     others are mid-cycle
 */

/** Fraction of the board lit at any moment. Sparse reads as stars, not noise. */
const STAR_DENSITY = 0.12;
const MIN_STARS = 2;

/**
 * Life advanced per frame, indexed by the 1-5 speed setting. A star's life
 * runs 0 to 1, so 0.02 is 50 frames: several seconds at these intervals.
 */
const LIFE_PER_FRAME = [0.012, 0.02, 0.032, 0.05, 0.075];

/** Per-star jitter, as a multiplier of the configured rate. */
const RATE_JITTER_MIN = 0.65;
const RATE_JITTER_MAX = 1.35;

/** Chance of lighting a new star on a frame below the star target. */
const SPAWN_CHANCE = 0.3;

/** Brightness floor a star must reach to be worth writing, 0-1. */
const MIN_VISIBLE = 0.02;

/** Fraction of a star's peak brightness that comes through as white. */
const PEAK_WHITE_BLEND = 0.35;

/** Peak brightness above which the white wash starts, 0-1. */
const PEAK_INTENSITY = 0.85;

/** Default star color: a warm white, the way a real sky reads. */
export const TWINKLE_DEFAULT_COLOR: Rgb = { r: 255, g: 230, b: 180 };

/** Slow by default: this effect exists because the firmware's is too quick. */
export const TWINKLE_DEFAULT_SPEED = 2;

const MAX_CHANNEL = 255;
const FULL_SATURATION = 1;
const FULL_VALUE = 1;
const HUE_DEGREES = 360;

interface Star {
  bIndex: number;
  /** 0 at ignition, 1 when burnt out. */
  life: number;
  /** Life advanced per frame. */
  rate: number;
  /** Hue drawn at ignition, used only while random colors are on. */
  randomHue: Rgb;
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

/**
 * Brightness over a star's life: up from dark, down again, peaking halfway.
 * A sine arc rather than a triangle, so the ends ease instead of snapping on.
 */
function brightnessAt(life: number): number {
  return Math.sin(life * Math.PI);
}

export class TwinkleEffect implements AnimatedEffect {
  private readonly bIndices: number[];
  private readonly targetStars: number;

  private stars: Star[] = [];
  private options: EffectOptions;

  constructor(keys: Key[], options: Partial<EffectOptions> = {}) {
    this.options = {
      color: TWINKLE_DEFAULT_COLOR,
      speed: TWINKLE_DEFAULT_SPEED,
      randomColor: false,
      rng: Math.random,
      ...options,
    };

    this.bIndices = keys.map(key => key.bIndex);
    this.targetStars = Math.max(MIN_STARS, Math.round(this.bIndices.length * STAR_DENSITY));
  }

  setOptions(options: Partial<EffectOptions>): void {
    this.options = { ...this.options, ...options };
  }

  nextFrame(): PerKeyColors {
    this.advanceStars();
    this.igniteStar();

    return this.render();
  }

  private advanceStars(): void {
    const kept: Star[] = [];

    for (const star of this.stars) {
      star.life += star.rate;

      if (star.life < 1) {
        kept.push(star);
      }
    }

    this.stars = kept;
  }

  private igniteStar(): void {
    const { rng, speed } = this.options;
    if (this.stars.length >= this.targetStars || rng() >= SPAWN_CHANCE) {
      return;
    }

    const bIndex = this.bIndices[Math.floor(rng() * this.bIndices.length)];

    // One star per key: a key lighting twice over would beat rather than fade.
    if (bIndex === undefined || this.stars.some(star => star.bIndex === bIndex)) {
      return;
    }

    const jitter = RATE_JITTER_MIN + rng() * (RATE_JITTER_MAX - RATE_JITTER_MIN);

    this.stars.push({
      bIndex,
      life: 0,
      rate: LIFE_PER_FRAME[clampEffectSpeed(speed) - 1] * jitter,
      randomHue: hsvToRgb(rng() * HUE_DEGREES, FULL_SATURATION, FULL_VALUE),
    });
  }

  private render(): PerKeyColors {
    const colors: PerKeyColors = {};

    // Unlit keys must be written black: custom RGB mode shows exactly the
    // frame it was given, so anything omitted would keep its previous color.
    for (const bIndex of this.bIndices) {
      colors[bIndex] = { r: 0, g: 0, b: 0 };
    }

    for (const star of this.stars) {
      const brightness = brightnessAt(star.life);
      if (brightness < MIN_VISIBLE) {
        continue;
      }

      // Color is resolved per frame, not at ignition, so changing it in the UI
      // recolors the stars already lit instead of only the next ones.
      const base = this.options.randomColor ? star.randomHue : this.options.color;
      const lit = scale(base, brightness);

      colors[star.bIndex] = brightness >= PEAK_INTENSITY
        ? whiten(lit, PEAK_WHITE_BLEND * brightness)
        : lit;
    }

    return colors;
  }
}

/**
 * Frame interval per speed setting. Longer than rain's: brightness moves in
 * small steps here, so frames can be further apart without looking stepped,
 * and fewer writes per second is easier on the keyboard.
 */
const FRAME_INTERVAL_MS = [320, 260, 200, 160, 120];

export function twinkleFrameInterval(speed: number): number {
  return FRAME_INTERVAL_MS[clampEffectSpeed(speed) - 1];
}
