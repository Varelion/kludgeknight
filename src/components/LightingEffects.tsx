import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Key } from '../types/keyboard';
import type { PerKeyColors } from '../models/LightingCodec';
import { RainEffect, rainFrameInterval, RAIN_SPEED_MIN, RAIN_SPEED_MAX } from '../utils/rainEffect';
import { useLightingEffect } from '../hooks/useLightingEffect';
import { SPEED_LABELS } from '../constants/lighting';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

/**
 * Animated lighting modes the app drives itself, frame by frame, over the
 * keyboard's custom RGB mode. The firmware has a fixed set of modes and no
 * rain among them, so these exist outside the hardware mode list.
 */
export const LIGHTING_EFFECTS = [
  { id: 'rain', label: 'Rain' },
] as const;

export type LightingEffectId = typeof LIGHTING_EFFECTS[number]['id'];

/** Select value standing in for "no effect": Radix Select rejects an empty one. */
const NO_EFFECT = 'off';

const DEFAULT_SPEED = 3;

const DROP_COLORS = [
  { name: 'Rain', r: 0, g: 140, b: 255 },
  { name: 'Cyan', r: 0, g: 255, b: 255 },
  { name: 'Matrix', r: 0, g: 255, b: 47 },
  { name: 'Violet', r: 178, g: 0, b: 255 },
  { name: 'Pink', r: 255, g: 79, b: 163 },
  { name: 'White', r: 255, g: 255, b: 255 },
];

interface LightingEffectsProps {
  keys: Key[];
  /** Null while no effect is running. Owned by the parent so it can stop one. */
  activeEffectId: LightingEffectId | null;
  onSelect: (id: LightingEffectId | null) => void;
  /** Writes one frame to the keyboard; owns mode switching and error reporting. */
  onApplyFrame: (colors: PerKeyColors) => Promise<void>;
}

export function LightingEffects({
  keys,
  activeEffectId,
  onSelect,
  onApplyFrame,
}: LightingEffectsProps) {
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const [color, setColor] = useState(DROP_COLORS[0]);
  const [randomColor, setRandomColor] = useState(false);

  // One simulation per keyboard layout: drops in flight are kept across
  // setting changes so tweaking speed or color doesn't restart the shower.
  const rain = useMemo(() => new RainEffect(keys), [keys]);

  useEffect(() => {
    rain.setOptions({ color, speed, randomColor });
  }, [rain, color, speed, randomColor]);

  const nextFrame = useCallback(() => rain.nextFrame(), [rain]);

  const stop = useCallback(() => onSelect(null), [onSelect]);

  useLightingEffect({
    enabled: activeEffectId === 'rain',
    frameIntervalMs: rainFrameInterval(speed),
    nextFrame,
    apply: onApplyFrame,
    onError: stop,
  });

  const isRunning = activeEffectId !== null;

  return (
    <div className="space-y-3">
      <label htmlFor="lighting-effect" className="text-sm font-medium text-foreground block">
        Animated Effects
      </label>

      <Select
        value={activeEffectId ?? NO_EFFECT}
        onValueChange={(value) => onSelect(value === NO_EFFECT ? null : value as LightingEffectId)}
      >
        <SelectTrigger id="lighting-effect" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_EFFECT}>Off</SelectItem>
          {LIGHTING_EFFECTS.map((effect) => (
            <SelectItem key={effect.id} value={effect.id}>{effect.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      {isRunning && (
        <>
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
              min={RAIN_SPEED_MIN}
              max={RAIN_SPEED_MAX}
              step={1}
              aria-label="Effect speed"
            />
          </div>

          <div
            className={`space-y-2 transition-opacity ${randomColor ? 'opacity-40 pointer-events-none' : ''}`}
            aria-disabled={randomColor}
          >
            <span id="drop-color-label" className="text-sm font-medium text-foreground block">
              Drop Color
            </span>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="drop-color-label">
              {DROP_COLORS.map((preset) => (
                <button
                  key={preset.name}
                  onClick={() => setColor(preset)}
                  aria-pressed={preset.name === color.name}
                  className={`w-7 h-7 rounded border-2 transition-colors ${
                    preset.name === color.name ? 'border-primary' : 'border-border hover:border-primary'
                  }`}
                  style={{ backgroundColor: `rgb(${preset.r}, ${preset.g}, ${preset.b})` }}
                  title={preset.name}
                  aria-label={`Drop color ${preset.name}`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <label htmlFor="effect-random-color" className="text-sm font-medium text-foreground">
              Random drop colors
            </label>
            <Switch
              id="effect-random-color"
              checked={randomColor}
              onCheckedChange={setRandomColor}
              aria-label="Random drop colors"
            />
          </div>

          <p className="text-xs text-muted-foreground">
            Rain is animated by this page, so it only runs while the tab is open and
            streams a keymap to the keyboard several times a second.
          </p>
        </>
      )}
    </div>
  );
}
