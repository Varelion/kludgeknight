import { test, expect } from 'bun:test';
import { LIGHTING_EFFECTS, findEffect } from './lightingEffects';
import { EFFECT_SPEED_MAX, EFFECT_SPEED_MIN } from '../types/lightingEffect';
import type { Key } from '../types/keyboard';
import type { KeyInfo } from '../types/keycode';

const keyInfo = { vk: 0, label: 'X' } as unknown as KeyInfo;

function buildGrid(): Key[] {
  const keys: Key[] = [];

  for (let row = 0; row < 5; row++) {
    for (let column = 0; column < 6; column++) {
      keys.push({
        bIndex: row * 6 + column,
        keyInfo,
        rect: [column * 40, row * 40, column * 40 + 40, row * 40 + 40],
      });
    }
  }

  return keys;
}

test('rain and twinkle are both listed', () => {
  expect(LIGHTING_EFFECTS.map(effect => effect.id)).toEqual(['rain', 'twinkle']);
});

test('every effect has a unique id and a label', () => {
  const ids = LIGHTING_EFFECTS.map(effect => effect.id);

  expect(new Set(ids).size).toBe(ids.length);
  for (const effect of LIGHTING_EFFECTS) {
    expect(effect.label.length).toBeGreaterThan(0);
    expect(effect.description.length).toBeGreaterThan(0);
  }
});

test('every effect produces a full keymap and respects the speed range', () => {
  const keys = buildGrid();

  for (const effect of LIGHTING_EFFECTS) {
    const animation = effect.create(keys, { rng: () => 0.1 });
    const frame = animation.nextFrame();

    expect(Object.keys(frame).length).toBe(keys.length);
    expect(effect.defaultSpeed).toBeGreaterThanOrEqual(EFFECT_SPEED_MIN);
    expect(effect.defaultSpeed).toBeLessThanOrEqual(EFFECT_SPEED_MAX);
    expect(effect.frameInterval(effect.defaultSpeed)).toBeGreaterThan(0);
  }
});

test('findEffect resolves ids and rejects anything else', () => {
  expect(findEffect('rain')?.label).toBe('Rain');
  expect(findEffect('twinkle')?.id).toBe('twinkle');
  expect(findEffect(null)).toBeUndefined();
  expect(findEffect('nope')).toBeUndefined();
});
