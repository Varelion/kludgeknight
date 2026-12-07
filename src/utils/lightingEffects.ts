import type { EffectDefinition } from '../types/lightingEffect';
import { RainEffect, rainFrameInterval, RAIN_DEFAULT_COLOR, RAIN_DEFAULT_SPEED } from './rainEffect';
import {
  TwinkleEffect,
  twinkleFrameInterval,
  TWINKLE_DEFAULT_COLOR,
  TWINKLE_DEFAULT_SPEED,
} from './twinkleEffect';

/**
 * The animated modes this app drives itself, in the order they appear under
 * the keyboard's own modes. Adding one here is enough to list it in the UI.
 */
export const LIGHTING_EFFECTS: EffectDefinition[] = [
  {
    id: 'rain',
    label: 'Rain',
    description: 'Drops falling down the board, each with a fading tail',
    defaultSpeed: RAIN_DEFAULT_SPEED,
    defaultColor: RAIN_DEFAULT_COLOR,
    create: (keys, options) => new RainEffect(keys, options),
    frameInterval: rainFrameInterval,
  },
  {
    id: 'twinkle',
    label: 'Stars Twinkle (Slow)',
    description: 'Scattered keys swelling and fading, slower than the firmware mode',
    defaultSpeed: TWINKLE_DEFAULT_SPEED,
    defaultColor: TWINKLE_DEFAULT_COLOR,
    create: (keys, options) => new TwinkleEffect(keys, options),
    frameInterval: twinkleFrameInterval,
  },
];

export function findEffect(id: string | null): EffectDefinition | undefined {
  if (!id) {
    return undefined;
  }

  return LIGHTING_EFFECTS.find(effect => effect.id === id);
}
