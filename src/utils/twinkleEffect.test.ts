import { test, expect } from 'bun:test';
import { TwinkleEffect, twinkleFrameInterval, TWINKLE_DEFAULT_SPEED } from './twinkleEffect';
import { rainFrameInterval } from './rainEffect';
import { EFFECT_SPEED_MAX, EFFECT_SPEED_MIN } from '../types/lightingEffect';
import type { Key } from '../types/keyboard';
import type { KeyInfo } from '../types/keycode';

const KEY_SIZE = 40;
const COLUMNS = 6;
const ROWS = 5;

const keyInfo = { vk: 0, label: 'X' } as unknown as KeyInfo;

type Rgb = { r: number; g: number; b: number };

/** A plain grid board: COLUMNS wide, ROWS tall, bIndex running row by row. */
function buildGrid(): Key[] {
  const keys: Key[] = [];

  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const left = column * KEY_SIZE;
      const top = row * KEY_SIZE;
      keys.push({
        bIndex: row * COLUMNS + column,
        keyInfo,
        rect: [left, top, left + KEY_SIZE, top + KEY_SIZE],
      });
    }
  }

  return keys;
}

/**
 * Deterministic stand-in for Math.random. Holds the last value once the list
 * runs out, so a list ending above the spawn chance lights exactly one star.
 */
function scriptedRng(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

/** Lights one star on the first frame, then nothing further. */
const ONE_STAR_RNG = [0.1, 0.5, 0.5, 0.5, 0.9];
const ONE_STAR_INDEX = Math.floor(0.5 * COLUMNS * ROWS);

function isLit(color: Rgb): boolean {
  return color.r > 0 || color.g > 0 || color.b > 0;
}

function brightness(color: Rgb): number {
  return color.r + color.g + color.b;
}

function litIndices(colors: Record<number, Rgb>): number[] {
  return Object.entries(colors)
    .filter(([, color]) => isLit(color))
    .map(([bIndex]) => Number(bIndex));
}

test('every key gets a color, with unlit keys written black', () => {
  const keys = buildGrid();
  const twinkle = new TwinkleEffect(keys, { rng: scriptedRng(ONE_STAR_RNG) });

  const frame = twinkle.nextFrame();

  expect(Object.keys(frame).length).toBe(keys.length);
  for (const key of keys) {
    expect(frame[key.bIndex]).toBeDefined();
  }
  expect(Object.values(frame).some(color => !isLit(color))).toBe(true);
});

test('a star swells to a peak and fades back out', () => {
  const twinkle = new TwinkleEffect(buildGrid(), { rng: scriptedRng(ONE_STAR_RNG) });

  const curve: number[] = [];
  for (let i = 0; i < 60; i++) {
    curve.push(brightness(twinkle.nextFrame()[ONE_STAR_INDEX]));
  }

  const peak = Math.max(...curve);
  const peakAt = curve.indexOf(peak);

  expect(peak).toBeGreaterThan(0);
  // Peak sits in the middle of the life, not at either end.
  expect(peakAt).toBeGreaterThan(0);
  expect(peakAt).toBeLessThan(curve.length - 1);
  // Rising before the peak, falling after it.
  expect(curve[peakAt - 1]).toBeLessThan(peak);
  expect(curve[curve.length - 1]).toBeLessThan(peak);
});

test('stars burn out instead of staying lit', () => {
  const twinkle = new TwinkleEffect(buildGrid(), { rng: scriptedRng(ONE_STAR_RNG) });

  let frame = twinkle.nextFrame();
  for (let i = 0; i < 120; i++) {
    frame = twinkle.nextFrame();
  }

  expect(Object.values(frame).every(color => !isLit(color))).toBe(true);
});

test('only one star lights per key', () => {
  const twinkle = new TwinkleEffect(buildGrid(), {
    rng: scriptedRng([0.1, 0.5, 0.5, 0.5, 0.1, 0.5, 0.5, 0.5, 0.9]),
  });

  for (let i = 0; i < 10; i++) {
    const lit = litIndices(twinkle.nextFrame());
    expect(new Set(lit).size).toBe(lit.length);
  }
});

test('stars take the configured color', () => {
  const twinkle = new TwinkleEffect(buildGrid(), {
    color: { r: 0, g: 0, b: 255 },
    rng: scriptedRng(ONE_STAR_RNG),
  });

  // A star ignites dark and is first visible on the following frame.
  twinkle.nextFrame();
  const lit = Object.values(twinkle.nextFrame()).filter(isLit);

  expect(lit.length).toBeGreaterThan(0);
  for (const color of lit) {
    // Pure blue stays blue-dominant; the peak's white wash lifts red and
    // green by the same amount, so they stay equal to each other.
    expect(color.b).toBeGreaterThanOrEqual(color.r);
    expect(color.r).toBe(color.g);
  }
});

test('random color mode gives stars more than one hue', () => {
  const twinkle = new TwinkleEffect(buildGrid(), {
    randomColor: true,
    speed: EFFECT_SPEED_MAX,
    rng: scriptedRng([0.1, 0.2, 0.5, 0.1, 0.1, 0.8, 0.5, 0.7, 0.1, 0.4, 0.5, 0.3]),
  });

  const hues = new Set<string>();
  for (let i = 0; i < 20; i++) {
    for (const color of Object.values(twinkle.nextFrame()).filter(isLit)) {
      hues.add(`${color.r},${color.g},${color.b}`);
    }
  }

  expect(hues.size).toBeGreaterThan(1);
});

test('setOptions recolors stars already lit', () => {
  const twinkle = new TwinkleEffect(buildGrid(), {
    color: { r: 0, g: 0, b: 255 },
    rng: scriptedRng(ONE_STAR_RNG),
  });

  twinkle.nextFrame();
  twinkle.nextFrame();
  twinkle.setOptions({ color: { r: 0, g: 255, b: 0 } });
  const lit = Object.values(twinkle.nextFrame()).filter(isLit);

  expect(lit.length).toBeGreaterThan(0);
  for (const color of lit) {
    expect(color.g).toBeGreaterThanOrEqual(color.r);
    expect(color.r).toBe(color.b);
  }
});

test('same seed produces the same frames', () => {
  const seed = [0.1, 0.42, 0.73, 0.2, 0.25, 0.9, 0.3, 0.15];
  const first = new TwinkleEffect(buildGrid(), { rng: scriptedRng(seed) });
  const second = new TwinkleEffect(buildGrid(), { rng: scriptedRng(seed) });

  for (let i = 0; i < 15; i++) {
    expect(first.nextFrame()).toEqual(second.nextFrame());
  }
});

test('higher speed makes a star live for fewer frames', () => {
  const framesAlive = (speed: number) => {
    const twinkle = new TwinkleEffect(buildGrid(), { speed, rng: scriptedRng(ONE_STAR_RNG) });
    let frames = 0;
    for (let i = 0; i < 200; i++) {
      if (isLit(twinkle.nextFrame()[ONE_STAR_INDEX])) frames++;
    }
    return frames;
  };

  expect(framesAlive(EFFECT_SPEED_MAX)).toBeLessThan(framesAlive(EFFECT_SPEED_MIN));
});

test('twinkle runs slower than rain at every speed', () => {
  for (let speed = EFFECT_SPEED_MIN; speed <= EFFECT_SPEED_MAX; speed++) {
    expect(twinkleFrameInterval(speed)).toBeGreaterThan(rainFrameInterval(speed));
  }
});

test('default speed is slower than the middle of the scale', () => {
  expect(TWINKLE_DEFAULT_SPEED).toBeLessThan(3);
  expect(twinkleFrameInterval(0)).toBe(twinkleFrameInterval(EFFECT_SPEED_MIN));
  expect(twinkleFrameInterval(99)).toBe(twinkleFrameInterval(EFFECT_SPEED_MAX));
});
