import { test, expect } from 'bun:test';
import { RainEffect, rainFrameInterval } from './rainEffect';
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
 * runs out, so a list ending above the spawn chance yields exactly one drop.
 */
function scriptedRng(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

/** Spawns one drop in the middle column, then nothing further. */
const ONE_DROP_RNG = [0.1, 0.5, 0.5, 0.5, 0.9];

function isLit(color: Rgb): boolean {
  return color.r > 0 || color.g > 0 || color.b > 0;
}

function litEntries(colors: Record<number, Rgb>): { bIndex: number; color: Rgb }[] {
  return Object.entries(colors)
    .filter(([, color]) => isLit(color))
    .map(([bIndex, color]) => ({ bIndex: Number(bIndex), color }));
}

function maxLitRow(colors: Record<number, Rgb>): number {
  const rows = litEntries(colors).map(entry => Math.floor(entry.bIndex / COLUMNS));
  return rows.length > 0 ? Math.max(...rows) : -1;
}

/** Runs frames and returns the last one. */
function runFrames(rain: RainEffect, count: number): Record<number, Rgb> {
  let frame: Record<number, Rgb> = {};
  for (let i = 0; i < count; i++) {
    frame = rain.nextFrame();
  }
  return frame;
}

test('every key gets a color, with unlit keys written black', () => {
  const keys = buildGrid();
  const rain = new RainEffect(keys, { rng: scriptedRng(ONE_DROP_RNG) });

  const frame = runFrames(rain, 4);

  expect(Object.keys(frame).length).toBe(keys.length);
  for (const key of keys) {
    expect(frame[key.bIndex]).toBeDefined();
  }
  // One drop occupies a single column, so most of the board stays dark.
  expect(Object.values(frame).some(color => !isLit(color))).toBe(true);
});

test('drops fall downward over successive frames', () => {
  const rain = new RainEffect(buildGrid(), {
    speed: EFFECT_SPEED_MAX,
    rng: scriptedRng(ONE_DROP_RNG),
  });

  const first = maxLitRow(runFrames(rain, 3));
  const later = maxLitRow(runFrames(rain, 3));

  expect(first).toBeGreaterThanOrEqual(0);
  expect(later).toBeGreaterThan(first);
});

test('a drop lights one column and fades behind its head', () => {
  const rain = new RainEffect(buildGrid(), {
    speed: EFFECT_SPEED_MAX,
    rng: scriptedRng(ONE_DROP_RNG),
  });

  // Far enough in that the head has left the top row and a full tail shows.
  const lit = litEntries(runFrames(rain, 6));

  const columns = new Set(lit.map(entry => entry.bIndex % COLUMNS));
  expect(columns.size).toBe(1);
  expect(lit.length).toBeGreaterThan(1);

  // Head sits on the highest row; brightness falls off going up the tail.
  const headFirst = [...lit].sort((a, b) => b.bIndex - a.bIndex);
  const sum = (color: Rgb) => color.r + color.g + color.b;
  for (let i = 1; i < headFirst.length; i++) {
    expect(sum(headFirst[i].color)).toBeLessThan(sum(headFirst[i - 1].color));
  }
});

test('drops die off once their tail clears the board', () => {
  const rain = new RainEffect(buildGrid(), {
    speed: EFFECT_SPEED_MAX,
    rng: scriptedRng(ONE_DROP_RNG),
  });

  const frame = runFrames(rain, 20);

  expect(Object.values(frame).every(color => !isLit(color))).toBe(true);
});

test('drops take the configured color, brightened toward white at the head', () => {
  const rain = new RainEffect(buildGrid(), {
    color: { r: 0, g: 0, b: 255 },
    rng: scriptedRng(ONE_DROP_RNG),
  });

  const lit = litEntries(runFrames(rain, 6)).map(entry => entry.color);

  expect(lit.length).toBeGreaterThan(0);
  for (const color of lit) {
    // Pure blue stays blue-dominant; the head's white wash lifts red and
    // green by the same amount, so they stay equal to each other.
    expect(color.b).toBeGreaterThanOrEqual(color.r);
    expect(color.r).toBe(color.g);
  }
});

test('random color mode gives drops more than one hue', () => {
  const rain = new RainEffect(buildGrid(), {
    color: { r: 0, g: 140, b: 255 },
    randomColor: true,
    rng: scriptedRng([0.1, 0.5, 0.9, 0.5, 0.2, 0.4, 0.7, 0.3, 0.1, 0.8, 0.2, 0.6]),
  });

  const hues = new Set<string>();
  for (const color of litEntries(runFrames(rain, 12)).map(entry => entry.color)) {
    hues.add(`${color.r},${color.g},${color.b}`);
  }

  expect(hues.size).toBeGreaterThan(1);
});

test('same seed produces the same frames', () => {
  const seed = [0.1, 0.42, 0.73, 0.2, 0.55, 0.9, 0.3, 0.15];
  const first = new RainEffect(buildGrid(), { rng: scriptedRng(seed) });
  const second = new RainEffect(buildGrid(), { rng: scriptedRng(seed) });

  for (let i = 0; i < 10; i++) {
    expect(first.nextFrame()).toEqual(second.nextFrame());
  }
});

test('setOptions recolors drops already in flight', () => {
  const rain = new RainEffect(buildGrid(), {
    color: { r: 0, g: 0, b: 255 },
    rng: scriptedRng(ONE_DROP_RNG),
  });

  const before = litEntries(runFrames(rain, 4));
  rain.setOptions({ color: { r: 0, g: 255, b: 0 } });
  const after = litEntries(rain.nextFrame());

  expect(before.length).toBeGreaterThan(0);
  expect(after.length).toBeGreaterThan(0);
  for (const entry of after) {
    expect(entry.color.g).toBeGreaterThanOrEqual(entry.color.r);
    expect(entry.color.r).toBe(entry.color.b);
  }
});

test('out of range speeds clamp instead of producing dead frames', () => {
  const rain = new RainEffect(buildGrid(), { speed: 99, rng: scriptedRng(ONE_DROP_RNG) });

  expect(litEntries(runFrames(rain, 4)).length).toBeGreaterThan(0);
});

test('frame interval shortens as speed rises and clamps out of range', () => {
  expect(rainFrameInterval(EFFECT_SPEED_MAX)).toBeLessThan(rainFrameInterval(EFFECT_SPEED_MIN));
  expect(rainFrameInterval(0)).toBe(rainFrameInterval(EFFECT_SPEED_MIN));
  expect(rainFrameInterval(99)).toBe(rainFrameInterval(EFFECT_SPEED_MAX));
});
