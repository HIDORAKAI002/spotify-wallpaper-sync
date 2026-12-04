import { interpolate, spring } from "remotion";
import { theme } from "../theme";

export type EasingFn = (t: number) => number;

/**
 * Clamped eased interpolation — enforces the non-negotiable rule: never un-eased linear motion.
 */
export function easeInterpolate(
  value: number,
  inputRange: readonly number[],
  outputRange: readonly number[],
  easing: EasingFn = theme.ease.expoOut
): number {
  return interpolate(value, inputRange, outputRange, {
    easing,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

/**
 * Clamped Remotion spring helper with start delay.
 */
export function springAt(
  frame: number,
  fps: number,
  delay = 0,
  config: (typeof theme.spring)[keyof typeof theme.spring] = theme.spring.snappy
): number {
  return spring({
    frame: frame - delay,
    fps,
    config,
  });
}

/**
 * Keyframed piecewise eased value across non-uniform frame stops.
 */
export interface MotionKeyframe {
  frame: number;
  value: number;
  easing?: EasingFn;
}

export function sampleKeyframes(frame: number, keyframes: MotionKeyframe[]): number {
  if (keyframes.length === 0) return 0;
  if (frame <= keyframes[0].frame) return keyframes[0].value;
  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (frame <= b.frame) {
      return interpolate(frame, [a.frame, b.frame], [a.value, b.value], {
        easing: b.easing ?? theme.ease.expoInOut,
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
    }
  }
  return keyframes[keyframes.length - 1].value;
}
