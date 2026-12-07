import type { Key } from './keyboard';
import type { PerKeyColors } from '../models/LightingCodec';

/**
 * Animated lighting modes the app drives itself, one frame at a time, over the
 * keyboard's custom per-key mode. The firmware's mode list is fixed and these
 * are not in it, so they live alongside it rather than inside it.
 */

export type Rgb = { r: number; g: number; b: number };

export interface EffectOptions {
  /** Base color, ignored while randomColor is set. */
  color: Rgb;
  /** 1 (very slow) to 5 (very fast). */
  speed: number;
  /** Give each drop or star its own hue instead of a single color. */
  randomColor: boolean;
  /** Injectable randomness, so frames can be made deterministic in tests. */
  rng: () => number;
}

export const EFFECT_SPEED_MIN = 1;
export const EFFECT_SPEED_MAX = 5;

/** A running animation. Holds its own state and performs no I/O. */
export interface AnimatedEffect {
  /** Updates look and speed without resetting the animation in flight. */
  setOptions(options: Partial<EffectOptions>): void;
  /** Advances one frame and returns the keymap to write. */
  nextFrame(): PerKeyColors;
}

export interface EffectDefinition {
  id: string;
  label: string;
  /** One-line description for the mode list. */
  description: string;
  defaultSpeed: number;
  defaultColor: Rgb;
  create(keys: Key[], options?: Partial<EffectOptions>): AnimatedEffect;
  /** Delay between frames at a given speed, in milliseconds. */
  frameInterval(speed: number): number;
}

export function clampEffectSpeed(speed: number): number {
  return Math.min(EFFECT_SPEED_MAX, Math.max(EFFECT_SPEED_MIN, Math.round(speed)));
}
