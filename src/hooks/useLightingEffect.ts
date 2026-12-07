import { useEffect, useRef } from 'react';
import type { PerKeyColors } from '../models/LightingCodec';

interface LightingEffectParams {
  /** Runs the loop while true; flipping to false stops it after the frame in flight. */
  enabled: boolean;
  /** Delay between the end of one write and the start of the next. */
  frameIntervalMs: number;
  /** Advances the animation and returns the keymap for the next frame. */
  nextFrame: () => PerKeyColors;
  /** Writes one frame to the keyboard. */
  apply: (colors: PerKeyColors) => Promise<void>;
  /** Called once if a write fails, after the loop has given up. */
  onError?: (error: unknown) => void;
}

/**
 * Drives an animated per-key lighting effect.
 *
 * Each frame is a 7-buffer HID write, so frames are chained rather than put on
 * a timer: the next one is scheduled only once the previous write resolves.
 * A fixed interval would queue writes faster than the keyboard drains them.
 */
export function useLightingEffect({
  enabled,
  frameIntervalMs,
  nextFrame,
  apply,
  onError,
}: LightingEffectParams): void {
  // Read the callbacks and interval through refs so a re-render with a new
  // function identity or speed does not restart the loop mid-animation.
  const nextFrameRef = useRef(nextFrame);
  const applyRef = useRef(apply);
  const intervalRef = useRef(frameIntervalMs);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    nextFrameRef.current = nextFrame;
    applyRef.current = apply;
    intervalRef.current = frameIntervalMs;
    onErrorRef.current = onError;
  }, [nextFrame, apply, frameIntervalMs, onError]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      try {
        await applyRef.current(nextFrameRef.current());
      } catch (error) {
        // A failed write usually means the device went away; stop rather than
        // hammering it with the rest of the animation.
        onErrorRef.current?.(error);
        return;
      }

      if (stopped) {
        return;
      }

      timer = setTimeout(() => void tick(), intervalRef.current);
    };

    void tick();

    return () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [enabled]);
}
