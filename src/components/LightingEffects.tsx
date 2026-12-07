import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Key } from '../types/keyboard';
import type { PerKeyColors } from '../models/LightingCodec';
import {
  EFFECT_SPEED_MAX,
  EFFECT_SPEED_MIN,
  type EffectDefinition,
  type Rgb,
} from '../types/lightingEffect';
import { useLightingEffect } from '../hooks/useLightingEffect';
import { SPEED_LABELS } from '../constants/lighting';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';

/** Shared presets, offered after the running effect's own default color. */
const COLOR_PRESETS = [
  { name: 'Rain', r: 0, g: 140, b: 255 },
  { name: 'Starlight', r: 255, g: 230, b: 180 },
  { name: 'Cyan', r: 0, g: 255, b: 255 },
  { name: 'Matrix', r: 0, g: 255, b: 47 },
  { name: 'Violet', r: 178, g: 0, b: 255 },
  { name: 'Pink', r: 255, g: 79, b: 163 },
  { name: 'White', r: 255, g: 255, b: 255 },
];

function sameColor(a: Rgb, b: Rgb): boolean {
  return a.r === b.r && a.g === b.g && a.b === b.b;
}

interface LightingEffectsProps {
  keys: Key[];
  /** The running effect. Mount this with key={effect.id} so settings reset. */
  effect: EffectDefinition;
  /** Writes one frame to the keyboard; owns mode switching and error reporting. */
  onApplyFrame: (colors: PerKeyColors) => Promise<void>;
  /** Called when a write fails and the animation has given up. */
  onFailure: () => void;
}

/**
 * Settings for the running animated effect. The effect itself is picked from
 * the mode list, next to the keyboard's own modes.
 */
export function LightingEffects({ keys, effect, onApplyFrame, onFailure }: LightingEffectsProps) {
  const [speed, setSpeed] = useState(effect.defaultSpeed);
  const [color, setColor] = useState<Rgb>(effect.defaultColor);
  const [randomColor, setRandomColor] = useState(false);

  // One animation per effect and layout. Drops and stars in flight survive
  // setting changes, so tweaking speed or color doesn't restart the show.
  const animation = useMemo(() => effect.create(keys), [effect, keys]);

  useEffect(() => {
    animation.setOptions({ color, speed, randomColor });
  }, [animation, color, speed, randomColor]);

  const nextFrame = useCallback(() => animation.nextFrame(), [animation]);

  useLightingEffect({
    enabled: true,
    frameIntervalMs: effect.frameInterval(speed),
    nextFrame,
    apply: onApplyFrame,
    onError: onFailure,
  });

  const swatches = sameColor(effect.defaultColor, COLOR_PRESETS[0])
    ? COLOR_PRESETS
    : [{ name: 'Default', ...effect.defaultColor }, ...COLOR_PRESETS];

  return (
    <div className="space-y-3">
      <div>
        <span className="text-sm font-medium text-foreground block">{effect.label}</span>
        <span className="text-xs text-muted-foreground">{effect.description}</span>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label htmlFor="effect-speed" className="text-sm font-medium text-foreground">
            Effect Speed
          </label>
          <span className="text-sm text-muted-foreground">{SPEED_LABELS[speed - 1]}</span>
        </div>
        <Slider
          id="effect-speed"
          value={[speed]}
          onValueChange={(value) => setSpeed(value[0])}
          min={EFFECT_SPEED_MIN}
          max={EFFECT_SPEED_MAX}
          step={1}
          aria-label="Effect speed"
        />
      </div>

      <div
        className={`space-y-2 transition-opacity ${randomColor ? 'opacity-40 pointer-events-none' : ''}`}
        aria-disabled={randomColor}
      >
        <span id="effect-color-label" className="text-sm font-medium text-foreground block">
          Effect Color
        </span>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby="effect-color-label">
          {swatches.map((preset) => (
            <button
              key={preset.name}
              onClick={() => setColor({ r: preset.r, g: preset.g, b: preset.b })}
              aria-pressed={sameColor(preset, color)}
              className={`w-7 h-7 rounded border-2 transition-colors ${
                sameColor(preset, color) ? 'border-primary' : 'border-border hover:border-primary'
              }`}
              style={{ backgroundColor: `rgb(${preset.r}, ${preset.g}, ${preset.b})` }}
              title={preset.name}
              aria-label={`Effect color ${preset.name}`}
            />
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-4">
        <label htmlFor="effect-random-color" className="text-sm font-medium text-foreground">
          Random colors
        </label>
        <Switch
          id="effect-random-color"
          checked={randomColor}
          onCheckedChange={setRandomColor}
          aria-label="Random colors"
        />
      </div>

      <p className="text-xs text-muted-foreground">
        This mode is animated by the page, so it runs only while the tab is open
        and streams a keymap to the keyboard several times a second.
      </p>
    </div>
  );
}
